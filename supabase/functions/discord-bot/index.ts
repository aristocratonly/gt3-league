// Supabase Edge Function: Discord-бот IMF.
// Работает без постоянного подключения: Discord присылает сюда слэш-команды (Interactions Endpoint),
// а база — сигналы «у пилота поменялись данные». Роли и ник бот меняет через REST API Discord.
//
// Деплой:  supabase functions deploy discord-bot --no-verify-jwt
// Секреты: DISCORD_BOT_TOKEN, DISCORD_PUBLIC_KEY, DISCORD_APP_ID, DISCORD_GUILD_ID, SYNC_SECRET, DISCORD_CLIENT_SECRET
// SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY доступны автоматически.

import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const TOKEN = env("DISCORD_BOT_TOKEN"), PUBLIC_KEY = env("DISCORD_PUBLIC_KEY");
const APP_ID = env("DISCORD_APP_ID"), GUILD = env("DISCORD_GUILD_ID"), SYNC_SECRET = env("SYNC_SECRET");
const CLIENT_SECRET = env("DISCORD_CLIENT_SECRET");
const REDIRECT_URI = `${env("SUPABASE_URL")}/functions/v1/discord-bot`;
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function discord(path: string, init: RequestInit = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`https://discord.com/api/v10${path}`, {
      ...init,
      headers: { Authorization: `Bot ${TOKEN}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    });
    if (r.status === 429) { const j = await r.json(); await new Promise((s) => setTimeout(s, (j.retry_after ?? 1) * 1000)); continue; }
    return r;
  }
  throw new Error("Discord rate limit");
}

// ---------- Роли, которыми управляет бот ----------
type RoleDef = { key: string; name: string; color: number; hoist?: boolean };
const hex = (h: string) => parseInt(h.replace("#", ""), 16);

async function roleDefs(): Promise<RoleDef[]> {
  const { data: teams } = await db.from("teams").select("slug, name, color_primary").eq("status", "active").order("name");
  return [
    { key: "staff_executive_director", name: "Исполнительный директор IMF", color: hex("#f5b301"), hoist: true },
    { key: "staff_admin", name: "Администратор", color: hex("#dc2626"), hoist: true },
    { key: "staff_moderator", name: "Модератор", color: hex("#f97316"), hoist: true },
    { key: "staff_race_director", name: "Директор гонки", color: hex("#22c55e"), hoist: true },
    { key: "staff_steward", name: "Стюард", color: hex("#eab308"), hoist: true },
    { key: "staff_journalist", name: "Журналист", color: hex("#38bdf8") },
    ...(teams ?? []).map((t) => ({ key: `team_${t.slug}`, name: t.name, color: hex(t.color_primary ?? "#999999"), hoist: true })),
    { key: "director", name: "Директор команды", color: hex("#e5e7eb") },
    { key: "driver_main", name: "Основной пилот", color: 0 },
    { key: "driver_reserve", name: "Резервный пилот", color: 0 },
    { key: "license_platinum", name: "Platinum", color: hex("#e5e7eb") },
    { key: "license_gold", name: "Gold", color: hex("#eab308") },
    { key: "license_silver", name: "Silver", color: hex("#94a3b8") },
    { key: "license_bronze", name: "Bronze", color: hex("#b45309") },
    { key: "status_factory", name: "Заводской пилот", color: 0 },
    { key: "status_free", name: "Свободный агент", color: hex("#71717a") },
    { key: "award_champion", name: "Чемпион IMF", color: hex("#f5b301") },
    { key: "award_vice_champion", name: "Вице-чемпион", color: hex("#cbd5e1") },
    { key: "award_third_place", name: "Бронзовый призёр", color: hex("#d97706") },
    { key: "award_team_champion", name: "Обладатель Кубка конструкторов", color: hex("#f59e0b") },
    { key: "award_rookie", name: "Новичок года", color: hex("#22c55e") },
    { key: "award_fair_play", name: "Fair Play", color: hex("#a78bfa") },
  ];
}

async function setupRoles() {
  const defs = await roleDefs();
  const r = await discord(`/guilds/${GUILD}/roles`);
  if (!r.ok) throw new Error(`Не удалось прочитать роли сервера: ${r.status} ${await r.text()}`);
  const existing = (await r.json()) as { id: string; name: string }[];
  const { data: map } = await db.from("discord_role_map").select("key, role_id");
  const byKey = new Map((map ?? []).map((m) => [m.key, m.role_id]));
  let created = 0, linked = 0;
  for (const d of defs) {
    const known = byKey.get(d.key);
    let role = known ? existing.find((x) => x.id === known) : undefined;
    role ??= existing.find((x) => x.name.toLowerCase() === d.name.toLowerCase());
    if (!role) {
      const c = await discord(`/guilds/${GUILD}/roles`, { method: "POST", body: JSON.stringify({ name: d.name, color: d.color, hoist: !!d.hoist, mentionable: false }) });
      if (!c.ok) throw new Error(`Не удалось создать роль «${d.name}»: ${c.status} ${await c.text()}`);
      role = await c.json();
      created++;
    } else linked++;
    await db.from("discord_role_map").upsert({ key: d.key, role_id: role!.id, name: d.name, updated_at: new Date().toISOString() });
  }
  return { created, linked, total: defs.length };
}

// ---------- Синхронизация одного пилота ----------
type Profile = { id: string; username: string; display_name: string | null; first_name: string | null; last_name: string | null;
  license: string; roles: string[]; team_id: string | null; discord_id: string | null; onboarded: boolean | null };

const fullName = (p: Profile) => [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || p.display_name || p.username;

async function desiredKeys(p: Profile): Promise<string[]> {
  const keys: string[] = [];
  for (const r of ["executive_director", "admin", "moderator", "race_director", "steward", "journalist"]) if (p.roles?.includes(r)) keys.push(`staff_${r}`);
  if (p.roles?.includes("team_owner")) keys.push("director");
  if (p.license) keys.push(`license_${p.license}`);
  const { data: c } = await db.from("contracts").select("role, teams(slug)").eq("profile_id", p.id).eq("status", "active").maybeSingle();
  if (c) {
    const slug = (c as unknown as { teams: { slug: string } | null }).teams?.slug;
    if (slug) keys.push(`team_${slug}`);
    keys.push("status_factory", c.role === "reserve" ? "driver_reserve" : "driver_main");
  } else if (p.team_id) {
    const { data: t } = await db.from("teams").select("slug").eq("id", p.team_id).maybeSingle();
    if (t?.slug) keys.push(`team_${t.slug}`);
  } else if (p.onboarded) keys.push("status_free");
  const { data: aw } = await db.from("profile_awards").select("award_code").eq("profile_id", p.id)
    .in("award_code", ["champion", "vice_champion", "third_place", "team_champion", "rookie", "fair_play"]);
  for (const a of aw ?? []) keys.push(`award_${a.award_code}`);
  return [...new Set(keys)];
}

async function syncProfile(profileId: string) {
  const { data: p } = await db.from("profiles").select("*").eq("id", profileId).maybeSingle();
  if (!p?.discord_id) return { ok: false, reason: "not_linked" };
  const m = await discord(`/guilds/${GUILD}/members/${p.discord_id}`);
  if (m.status === 404) return { ok: false, reason: "not_in_guild" };
  if (!m.ok) throw new Error(`Discord не отдал участника: ${m.status} ${await m.text()}`);
  const member = (await m.json()) as { roles: string[]; nick: string | null };

  const { data: map } = await db.from("discord_role_map").select("key, role_id");
  const managed = new Set((map ?? []).map((x) => x.role_id));
  const keyToRole = new Map((map ?? []).map((x) => [x.key, x.role_id]));
  const want = (await desiredKeys(p as Profile)).map((k) => keyToRole.get(k)).filter(Boolean) as string[];
  const roles = [...new Set([...member.roles.filter((r) => !managed.has(r)), ...want])];

  const sameRoles = roles.length === member.roles.length && roles.every((r) => member.roles.includes(r));
  if (!sameRoles) {
    const r = await discord(`/guilds/${GUILD}/members/${p.discord_id}`, { method: "PATCH", body: JSON.stringify({ roles }), headers: { "X-Audit-Log-Reason": encodeURIComponent("IMF: роли по данным сайта") } });
    if (!r.ok) throw new Error(`Не удалось выдать роли: ${r.status} ${await r.text()}. Поднимите роль бота выше ролей лиги.`);
  }
  const nick = fullName(p as Profile).slice(0, 32);
  let nickOk = true;
  if (p.onboarded && member.nick !== nick) {
    // владельцу сервера Discord ник поменять не даёт — это не ошибка
    const r = await discord(`/guilds/${GUILD}/members/${p.discord_id}`, { method: "PATCH", body: JSON.stringify({ nick }), headers: { "X-Audit-Log-Reason": encodeURIComponent("IMF: имя пилота") } });
    nickOk = r.ok;
  }
  await db.from("profiles").update({ discord_synced_at: new Date().toISOString() }).eq("id", p.id);
  return { ok: true, roles: want.length, nick: nickOk ? nick : null };
}

async function syncAll() {
  const { data } = await db.from("profiles").select("id, username, first_name, last_name").not("discord_id", "is", null);
  let ok = 0, skipped = 0;
  const problems: string[] = [];
  const why: Record<string, string> = { not_in_guild: "нет на сервере", not_linked: "Discord не привязан" };
  for (const p of data ?? []) {
    const who = [p.first_name, p.last_name].filter(Boolean).join(" ") || p.username;
    try {
      const r = await syncProfile(p.id);
      if (r.ok) ok++; else { skipped++; problems.push(`${who}: ${why[r.reason as string] ?? r.reason}`); }
    } catch (e) { skipped++; problems.push(`${who}: ${(e as Error).message}`); }
  }
  return { ok, skipped, problems };
}

// ---------- Слэш-команды ----------
const COMMANDS = [
  { name: "привязать", description: "Привязать Discord к профилю пилота на сайте IMF", type: 1 },
  { name: "обновить", description: "Обновить свои роли и ник по данным сайта", type: 1 },
  { name: "пилот", description: "Карточка пилота IMF", type: 1,
    options: [{ type: 6, name: "участник", description: "Чья карточка (по умолчанию — ваша)", required: false }] },
  { name: "панель-поиска", description: "Разместить в этом канале сообщение с кнопкой «Ищу команду»", type: 1,
    default_member_permissions: "8" },
];

async function registerCommands() {
  const r = await discord(`/applications/${APP_ID}/guilds/${GUILD}/commands`, { method: "PUT", body: JSON.stringify(COMMANDS) });
  if (!r.ok) throw new Error(`Не удалось зарегистрировать команды: ${r.status} ${await r.text()}`);
  return { commands: COMMANDS.length };
}

async function siteUrl() {
  const { data } = await db.from("app_settings").select("value").eq("key", "site_url").maybeSingle();
  return (data?.value ?? "").replace(/\/+$/, "");
}

const reply = (content: string, embeds?: unknown[]) => json({ type: 4, data: { content, embeds, flags: 64 } });
const LIC: Record<string, string> = { bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum" };

async function pilotCard(discordId: string) {
  const site = await siteUrl();
  const { data: p } = await db.from("profiles").select("*").eq("discord_id", discordId).maybeSingle();
  if (!p) return null;
  const [{ data: team }, { data: pts }, { count: awards }] = await Promise.all([
    p.team_id ? db.from("teams").select("name, color_primary").eq("id", p.team_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from("driver_points").select("points, finish_position, status").eq("profile_id", p.id),
    db.from("profile_awards").select("id", { count: "exact", head: true }).eq("profile_id", p.id),
  ]);
  const rows = (pts ?? []) as { points: number; finish_position: number | null; status: string }[];
  const starts = rows.filter((r) => r.status !== "dns").length;
  const wins = rows.filter((r) => r.status === "finished" && r.finish_position === 1).length;
  const podiums = rows.filter((r) => r.status === "finished" && (r.finish_position ?? 99) <= 3).length;
  const points = rows.reduce((s, r) => s + Number(r.points), 0);
  const name = fullName(p as Profile);
  const lines = [
    team ? `Пилот команды ${team.name}` : "Свободный агент",
    `Лицензия ${LIC[p.license] ?? p.license}, Safety Rating ${Number(p.safety_rating).toFixed(2)}, рейтинг ${p.rating}.`,
    starts ? `В лиге ${starts} стартов, ${points} очков, ${wins} побед и ${podiums} подиумов.` : "Первый старт ещё впереди.",
    awards ? `Наград в профиле: ${awards}.` : "",
  ].filter(Boolean);
  return {
    title: name + (p.race_number != null ? ` · №${p.race_number}` : ""),
    url: `${site}/drivers/view/?id=${p.id}`,
    description: lines.join("\n"),
    color: hex(team?.color_primary ?? "#dc2626"),
    thumbnail: p.avatar_url ? { url: p.avatar_url } : undefined,
    footer: { text: "IMF GT3 · International Motorsport Federation" },
  };
}

async function handleInteraction(body: any) {
  if (body.type === 1) return json({ type: 1 });   // PING
  const user = body.member?.user ?? body.user;
  if (body.type === 3 && body.data?.custom_id === "lfg_open") return lfgOpen(user);
  if (body.type === 5 && body.data?.custom_id === "lfg_submit") return lfgSubmit(user, body.data);
  if (body.type !== 2) return reply("Неизвестное действие.");
  const cmd = body.data?.name;

  if (cmd === "панель-поиска") return json({ type: 4, data: {
    embeds: [{
      title: "Поиск команды",
      description: "Хотите выступать за команду IMF GT3? Нажмите кнопку ниже и расскажите о себе. " +
        "Заявку получат директора всех команд: на сайте и в личных сообщениях. Если кто-то заинтересуется, " +
        "приглашение придёт в ваш профиль на сайте.\n\nПрофиль Discord должен быть привязан к сайту.",
      color: hex("#dc2626"),
      footer: { text: "IMF GT3 · International Motorsport Federation" },
    }],
    components: [{ type: 1, components: [{ type: 2, style: 1, label: "Ищу команду", custom_id: "lfg_open" }] }],
  } });

  if (cmd === "привязать") {
    const { data: already } = await db.from("profiles").select("id").eq("discord_id", user.id).maybeSingle();
    const site0 = await siteUrl();
    if (already) return reply("Этот аккаунт уже привязан к профилю пилота. Если роли устарели, напишите /обновить.");
    if (site0) return reply(`Discord подключается на сайте, одной кнопкой: ${site0}/settings/?tab=discord`);
    const code = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("")
      + "-" + Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
    await db.from("discord_link_codes").delete().eq("discord_id", user.id);
    await db.from("discord_link_codes").insert({ code, discord_id: user.id, discord_name: user.global_name ?? user.username });
    const site = await siteUrl();
    return reply(
      `Чтобы привязать этот аккаунт к профилю пилота, откройте ссылку и подтвердите привязку:\n${site}/settings/?tab=discord&code=${code}\n\n` +
      `Или введите код вручную в настройках профиля, во вкладке Discord: \`${code}\`\nКод действует 15 минут.`);
  }

  if (cmd === "обновить") {
    const { data: p } = await db.from("profiles").select("id").eq("discord_id", user.id).maybeSingle();
    if (!p) return reply("Этот аккаунт ещё не привязан к профилю пилота. Начните с команды /привязать.");
    try {
      const r = await syncProfile(p.id);
      return reply(r.ok ? "Готово: роли и имя обновлены по данным сайта." : "Не получилось найти вас на сервере.");
    } catch (e) { return reply(`Не удалось обновить роли: ${(e as Error).message}`); }
  }

  if (cmd === "пилот") {
    const target = body.data?.options?.[0]?.value ?? user.id;
    const card = await pilotCard(target);
    if (!card) return reply(target === user.id ? "Ваш аккаунт ещё не привязан к профилю пилота. Начните с команды /привязать." : "Этот участник ещё не привязал профиль пилота.");
    return json({ type: 4, data: { embeds: [card] } });
  }
  return reply("Неизвестная команда.");
}

// ---------- Уведомления в личные сообщения ----------
const DM_COLOR: Record<string, string> = { team: "#3b82f6", entry: "#22c55e", penalty: "#dc2626", protest: "#f59e0b", license: "#a855f7" };
const DM_LABEL: Record<string, string> = { team: "Команда", entry: "Этап", penalty: "Решение стюардов", protest: "Протест", license: "Лицензия" };

async function sendDm(id: number) {
  const { data: n } = await db.from("notifications").select("*").eq("id", id).maybeSingle();
  if (!n) return { ok: false, reason: "no notification" };
  const { data: p } = await db.from("profiles").select("discord_id").eq("id", n.profile_id).maybeSingle();
  if (!p?.discord_id) return { ok: false, reason: "not linked" };
  const site = await siteUrl();
  const url = n.link ? site + (n.link.startsWith("/") ? n.link : "/" + n.link) : site;
  const ch = await discord("/users/@me/channels", { method: "POST", body: JSON.stringify({ recipient_id: p.discord_id }) });
  if (!ch.ok) return { ok: false, reason: `channel ${ch.status}` };
  const { id: channel } = await ch.json();
  const r = await discord(`/channels/${channel}/messages`, { method: "POST", body: JSON.stringify({
    embeds: [{
      author: { name: DM_LABEL[n.kind] ?? "IMF GT3" },
      title: String(n.title).slice(0, 250),
      description: n.body ? String(n.body).slice(0, 3900) : undefined,
      url, color: hex(DM_COLOR[n.kind] ?? "#dc2626"),
      footer: { text: "IMF GT3 · отключить можно в настройках сайта, раздел «Уведомления»" },
      timestamp: n.created_at,
    }],
    components: [{ type: 1, components: [{ type: 2, style: 5, label: "Открыть на сайте", url }] }],
  }) });
  return { ok: r.ok, status: r.status };
}

// ---------- Поиск команды ----------
const field = (id: string, label: string, style: 1 | 2, required: boolean, placeholder: string, max: number) =>
  ({ type: 1, components: [{ type: 4, custom_id: id, label, style, required, placeholder, max_length: max }] });

async function lfgOpen(user: any) {
  const { data: p } = await db.from("profiles").select("id, team_id").eq("discord_id", user.id).maybeSingle();
  const site = await siteUrl();
  if (!p) return reply(`Сначала привяжите Discord к профилю на сайте: ${site}/settings/?tab=discord`);
  if (p.team_id) return reply("Вы уже состоите в команде. Если хотите сменить её, сначала договоритесь о выходе с директором.");
  return json({ type: 9, data: {
    custom_id: "lfg_submit",
    title: "Ищу команду",
    components: [
      field("role", "Кем хотите выступать", 1, true, "Основной пилот, резервный, инженер…", 60),
      field("experience", "Опыт", 2, true, "В каких лигах и сериях ездили, сколько гонок", 500),
      field("availability", "Когда можете ездить", 1, true, "Например: будни после 19:00 МСК, выходные", 120),
      field("about", "О себе", 2, false, "Сильные стороны, цели, чем полезны команде", 1000),
    ],
  } });
}

async function lfgSubmit(user: any, data: any) {
  const values: Record<string, string> = {};
  for (const row of data.components ?? []) for (const c of row.components ?? []) values[c.custom_id] = (c.value ?? "").trim();
  const { data: p } = await db.from("profiles").select("*").eq("discord_id", user.id).maybeSingle();
  if (!p) return reply("Профиль на сайте не найден. Привяжите Discord и попробуйте снова.");
  await db.from("team_seekers").update({ status: "closed", updated_at: new Date().toISOString() }).eq("profile_id", p.id).eq("status", "open");
  const { error } = await db.from("team_seekers").insert({
    profile_id: p.id, role: values.role || "Пилот", experience: values.experience || null,
    availability: values.availability || null, about: values.about || null,
  });
  if (error) return reply(`Не удалось сохранить заявку: ${error.message}`);

  const task = notifyDirectors(p as Profile, values).catch((e) => console.error("lfg dm", e));
  // @ts-ignore: EdgeRuntime есть в Supabase Edge Functions
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(task);
  return reply("Заявка отправлена. Её получили директора всех команд. Когда кто-то пригласит вас, приглашение появится в профиле на сайте и в уведомлениях.");
}

async function notifyDirectors(p: Profile, v: Record<string, string>) {
  const site = await siteUrl();
  const { data: teams } = await db.from("teams").select("owner_id").not("owner_id", "is", null);
  const ids = (teams ?? []).map((t: any) => t.owner_id);
  const { data: owners } = ids.length ? await db.from("profiles").select("discord_id").in("id", ids) : { data: [] };
  const card = await pilotCard((p as any).discord_id);
  const embed = {
    title: `${fullName(p)} ищет команду`,
    url: `${site}/drivers/view/?id=${p.id}`,
    color: hex("#dc2626"),
    thumbnail: (p as any).avatar_url ? { url: (p as any).avatar_url } : undefined,
    description: card?.description ?? "",
    fields: [
      { name: "Роль", value: v.role || "Пилот", inline: true },
      { name: "Когда может ездить", value: v.availability || "—", inline: true },
      { name: "Опыт", value: v.experience || "—" },
      ...(v.about ? [{ name: "О себе", value: v.about }] : []),
    ],
    footer: { text: "Пригласить можно в кабинете команды, во вкладке «Свободные пилоты»" },
  };
  const components = [{ type: 1, components: [
    { type: 2, style: 5, label: "Открыть в кабинете команды", url: `${site}/team-panel/?tab=seekers` },
    { type: 2, style: 5, label: "Профиль пилота", url: `${site}/drivers/view/?id=${p.id}` },
  ] }];
  for (const t of (owners ?? []) as any[]) {
    const did = t.discord_id;
    if (!did || did === (p as any).discord_id) continue;
    const ch = await discord("/users/@me/channels", { method: "POST", body: JSON.stringify({ recipient_id: did }) });
    if (!ch.ok) continue;
    const { id } = await ch.json();
    await discord(`/channels/${id}/messages`, { method: "POST", body: JSON.stringify({ embeds: [embed], components }) });
  }
}

// ---------- Проверка подписи Discord ----------
const fromHex = (h: string) => new Uint8Array(h.match(/.{2}/g)!.map((b) => parseInt(b, 16)));
let keyPromise: Promise<CryptoKey> | null = null;
async function verify(req: Request, raw: string) {
  const sig = req.headers.get("x-signature-ed25519"), ts = req.headers.get("x-signature-timestamp");
  if (!sig || !ts || !PUBLIC_KEY) return false;
  keyPromise ??= crypto.subtle.importKey("raw", fromHex(PUBLIC_KEY), { name: "Ed25519" }, false, ["verify"]);
  return crypto.subtle.verify("Ed25519", await keyPromise, fromHex(sig), new TextEncoder().encode(ts + raw));
}

async function userId(req: Request) {
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data } = await db.auth.getUser(jwt);
  return data.user?.id ?? null;
}

async function isAdmin(req: Request) {
  const uid = await userId(req);
  if (!uid) return false;
  const { data: p } = await db.from("profiles").select("roles").eq("id", uid).maybeSingle();
  return !!p?.roles?.some((r: string) => r === "admin" || r === "executive_director");
}

// ---------- Подключение Discord с сайта (OAuth2) ----------
async function oauthStart(req: Request, returnTo: string) {
  const uid = await userId(req);
  if (!uid) return json({ error: "Войдите на сайт" }, 401);
  if (!CLIENT_SECRET) return json({ error: "Не задан секрет DISCORD_CLIENT_SECRET" }, 500);
  const state = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
  const safeReturn = returnTo?.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/settings/?tab=discord";
  await db.from("discord_oauth_states").delete().lt("expires_at", new Date().toISOString());
  await db.from("discord_oauth_states").insert({ state, profile_id: uid, return_to: safeReturn });
  const q = new URLSearchParams({ client_id: APP_ID, response_type: "code", redirect_uri: REDIRECT_URI,
    scope: "identify guilds.join", state, prompt: "none" });
  return json({ url: `https://discord.com/oauth2/authorize?${q}` });
}

async function oauthCallback(url: URL) {
  const site = await siteUrl();
  const back = (path: string, status: string) => {
    const u = new URL(site + path); u.searchParams.set("discord", status);
    return new Response(null, { status: 302, headers: { Location: u.toString() } });
  };
  const state = url.searchParams.get("state") ?? "";
  const { data: st } = await db.from("discord_oauth_states").select("*").eq("state", state).maybeSingle();
  if (!st) return back("/settings/?tab=discord", "expired");
  await db.from("discord_oauth_states").delete().eq("state", state);
  if (new Date(st.expires_at) < new Date()) return back(st.return_to, "expired");
  const code = url.searchParams.get("code");
  if (!code) return back(st.return_to, "denied");

  const tok = await fetch("https://discord.com/api/v10/oauth2/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: APP_ID, client_secret: CLIENT_SECRET, grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI }),
  });
  if (!tok.ok) { console.error("token", tok.status, await tok.text()); return back(st.return_to, "error"); }
  const { access_token } = await tok.json();
  const me = await fetch("https://discord.com/api/v10/users/@me", { headers: { Authorization: `Bearer ${access_token}` } });
  if (!me.ok) return back(st.return_to, "error");
  const user = (await me.json()) as { id: string };

  // один Discord — один пилот
  await db.from("profiles").update({ discord_id: null }).eq("discord_id", user.id).neq("id", st.profile_id);
  await db.from("profiles").update({ discord_id: user.id }).eq("id", st.profile_id);

  // если пилота ещё нет на сервере — бот сам его туда добавит
  const add = await discord(`/guilds/${GUILD}/members/${user.id}`, { method: "PUT", body: JSON.stringify({ access_token }) });
  if (!add.ok) console.error("join", add.status, await add.text());
  try { await syncProfile(st.profile_id); } catch (e) { console.error("sync", e); }
  return back(st.return_to, "ok");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method === "GET") {
    const url = new URL(req.url);
    if (url.searchParams.has("state")) return oauthCallback(url);
    return json({ ok: true });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const raw = await req.text();

  // 1. Discord: слэш-команды
  if (req.headers.has("x-signature-ed25519")) {
    if (!(await verify(req, raw))) return new Response("invalid signature", { status: 401 });
    return handleInteraction(JSON.parse(raw));
  }

  const action = new URL(req.url).searchParams.get("action") ?? (raw ? JSON.parse(raw).action : null);
  const body = raw ? JSON.parse(raw) : {};
  try {
    // 2. База: у пилота поменялись данные
    if (action === "sync") {
      if (!SYNC_SECRET || req.headers.get("x-sync-secret") !== SYNC_SECRET) return json({ error: "forbidden" }, 403);
      return json(await syncProfile(body.profile_id));
    }
    // 2б. База: важное уведомление — в личные сообщения
    if (action === "dm") {
      if (!SYNC_SECRET || req.headers.get("x-sync-secret") !== SYNC_SECRET) return json({ error: "forbidden" }, 403);
      return json(await sendDm(body.notification_id));
    }
    // 3. Пилот: подключить Discord
    if (action === "oauth_start") return await oauthStart(req, body.return_to);
    // 4. Админка сайта
    if (!(await isAdmin(req))) return json({ error: "Только администратор" }, 403);
    if (action === "setup") return json(await setupRoles());
    if (action === "register") return json(await registerCommands());
    if (action === "sync_all") return json(await syncAll());
    if (action === "status") {
      const r = await discord(`/guilds/${GUILD}`);
      return json({ ok: r.ok, guild: r.ok ? (await r.json()).name : null, status: r.status });
    }
    return json({ error: "unknown_action" }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
