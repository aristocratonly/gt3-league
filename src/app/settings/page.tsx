"use client";

import { Suspense, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { supabase, type License, type Profile, type ProfilePrefs } from "@/lib/supabase";
import type { Team, Track } from "@/lib/types";
import { fmtDate } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { computeStats } from "@/lib/stats";
import { TRAITS } from "@/lib/countries";
import { NOTIFY_KINDS } from "@/lib/notifications";
import { useAuth } from "@/components/AuthProvider";
import { NumberInput } from "@/components/NumberInput";
import { DriverCard } from "@/components/DriverCard";
import { DiscordLinkTab } from "@/components/DiscordLinkTab";
import { Empty, LICENSE_LABEL, LicenseBadge, Loading, Page, PageHeader } from "@/components/ui";

const ORDER: License[] = ["bronze", "silver", "gold", "platinum"];
const STATUS = { pending: ["На рассмотрении", "text-amber-400"], approved: ["Одобрено", "text-emerald-400"], rejected: ["Отклонено", "text-red-400"] } as const;
const ACCENTS = ["#dc2626", "#f97316", "#eab308", "#22c55e", "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899", "#ffffff"];
const field = "w-full rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-sm outline-none transition focus:border-red-600";
const primary = "rounded-full bg-red-600 px-6 py-2.5 text-sm font-bold uppercase transition hover:bg-red-500 disabled:opacity-40";

const TABS = [
  { key: "profile", label: "Профиль", icon: "👤" },
  { key: "card", label: "Номер и карточка", icon: "🃏" },
  { key: "license", label: "Лицензия", icon: "🪪" },
  { key: "notifications", label: "Уведомления", icon: "🔔" },
  { key: "discord", label: "Discord", icon: "💬" },
  { key: "account", label: "Аккаунт", icon: "🔐" },
] as const;

interface LicenseRequest {
  id: number; current_license: License; requested_license: License; message: string | null;
  status: keyof typeof STATUS; decision_note: string | null; created_at: string;
}

export default function Wrapper() {
  return <Suspense fallback={<Page><Loading /></Page>}><SettingsPage /></Suspense>;
}

function SettingsPage() {
  const { profile, loading } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = TABS.find((t) => t.key === params.get("tab"))?.key ?? "profile";

  if (loading) return <Page><Loading /></Page>;
  if (!profile) return <Page><Empty>Войдите через Roblox</Empty></Page>;

  return (
    <Page>
      <PageHeader title="Настройки" subtitle="Профиль, карточка, лицензия и уведомления" />
      <div className="grid gap-8 lg:grid-cols-[15rem_1fr]">
        <nav className="-mx-1 flex min-w-0 gap-1 overflow-x-auto px-1 pb-1 lg:sticky lg:top-24 lg:mx-0 lg:flex-col lg:self-start lg:px-0">
          {TABS.map((t) => (
            <button key={t.key} onClick={() => router.replace(`${pathname}?tab=${t.key}`, { scroll: false })}
              className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-4 py-3 text-left text-sm font-bold transition ${tab === t.key ? "bg-white/10 text-white" : "text-white/60 hover:bg-white/5 hover:text-white"}`}>
              <span>{t.icon}</span>{t.label}
            </button>
          ))}
        </nav>
        <div key={tab} className="imf-fade-up min-w-0">
          {tab === "profile" && <ProfileTab profile={profile} />}
          {tab === "card" && <CardTab profile={profile} />}
          {tab === "license" && <LicenseTab profile={profile} />}
          {tab === "notifications" && <NotificationsTab profile={profile} />}
          {tab === "discord" && <DiscordLinkTab profile={profile} />}
          {tab === "account" && <AccountTab profile={profile} />}
        </div>
      </div>
    </Page>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="mb-6 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
      <h2 className="text-lg font-black uppercase">{title}</h2>
      {hint && <p className="mb-4 mt-1 text-sm text-white/50">{hint}</p>}
      {!hint && <div className="mb-4" />}
      {children}
    </section>
  );
}

function Label({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-white/50">{label}</span>{children}</label>;
}

/** Сохранение части профиля + сообщение о результате. */
function useSave(profile: Profile) {
  const { refresh } = useAuth();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const save = async (patch: Partial<Profile>, ok = "Сохранено") => {
    setBusy(true); setMsg(null);
    const { error } = await supabase.from("profiles").update(patch).eq("id", profile.id);
    setMsg(error ? { ok: false, t: error.code === "23505" ? "Номер только что заняли" : error.message } : { ok: true, t: ok });
    if (!error) await refresh();
    setBusy(false);
    return !error;
  };
  const Msg = () => (msg ? <span className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.ok ? "✓ " : ""}{msg.t}</span> : null);
  return { busy, save, Msg };
}

function ProfileTab({ profile }: { profile: Profile }) {
  const { busy, save, Msg } = useSave(profile);
  const [f, setF] = useState({
    bio: profile.bio ?? "", personality: profile.personality ?? "", traits: profile.traits ?? [],
    discord: profile.discord ?? "", youtube: profile.youtube ?? "", twitch: profile.twitch ?? "",
    favorite_track: profile.favorite_track ?? "", favorite_car: profile.favorite_car ?? "",
  });
  const tracks = useQuery(async () => must(supabase.from("tracks").select("id, name").order("name")) as Promise<Pick<Track, "id" | "name">[]>);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const toggleTrait = (t: string) => set("traits", f.traits.includes(t) ? f.traits.filter((x) => x !== t) : f.traits.length < 5 ? [...f.traits, t] : f.traits);
  const clean = (v: string) => v.trim() || null;

  return (
    <>
      <Section title="О себе" hint="Видно всем на вашей странице пилота">
        <div className="space-y-4">
          <Label label="Коротко (под именем)">
            <input className={field} value={f.bio} maxLength={140} onChange={(e) => set("bio", e.target.value)} placeholder="Чемпион Bronze-кубка 2025, люблю ночные гонки" />
          </Label>
          <Label label="Подробнее">
            <textarea className={field} rows={4} value={f.personality} maxLength={1500} onChange={(e) => set("personality", e.target.value)} placeholder="Стиль пилотирования, опыт, цели в лиге" />
          </Label>
          <div>
            <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-white/50">Черты пилота · {f.traits.length}/5</span>
            <div className="flex flex-wrap gap-2">
              {TRAITS.map((t) => (
                <button key={t} type="button" onClick={() => toggleTrait(t)}
                  className={`rounded-full border px-3 py-1.5 text-sm transition ${f.traits.includes(t) ? "border-red-600 bg-red-600 font-bold" : "border-white/15 hover:border-white/40"}`}>{t}</button>
              ))}
            </div>
          </div>
        </div>
      </Section>
      <Section title="Любимое">
        <div className="grid gap-4 sm:grid-cols-2">
          <Label label="Трасса">
            <select className={field} value={f.favorite_track} onChange={(e) => set("favorite_track", e.target.value)}>
              <option value="">Не выбрано</option>
              {tracks.data?.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
            </select>
          </Label>
          <Label label="Машина"><input className={field} value={f.favorite_car} maxLength={60} onChange={(e) => set("favorite_car", e.target.value)} placeholder="Porsche 911 GT3 R" /></Label>
        </div>
      </Section>
      <Section title="Соцсети" hint="Ссылки появятся на странице пилота. Скрыть их можно во вкладке «Аккаунт».">
        <div className="grid gap-4 sm:grid-cols-3">
          <Label label="Discord"><input className={field} value={f.discord} maxLength={40} onChange={(e) => set("discord", e.target.value)} placeholder="nickname" /></Label>
          <Label label="YouTube"><input className={field} value={f.youtube} onChange={(e) => set("youtube", e.target.value)} placeholder="https://youtube.com/@…" /></Label>
          <Label label="Twitch"><input className={field} value={f.twitch} onChange={(e) => set("twitch", e.target.value)} placeholder="https://twitch.tv/…" /></Label>
        </div>
      </Section>
      <div className="flex items-center gap-4">
        <button className={primary} disabled={busy} onClick={() => save({
          bio: clean(f.bio), personality: clean(f.personality), traits: f.traits, discord: clean(f.discord), youtube: clean(f.youtube),
          twitch: clean(f.twitch), favorite_track: clean(f.favorite_track), favorite_car: clean(f.favorite_car),
        })}>Сохранить профиль</button>
        <Msg />
      </div>
      <p className="mt-4 text-xs text-white/35">Имя, фамилию и национальность меняет администрация лиги.</p>
    </>
  );
}

function CardTab({ profile }: { profile: Profile }) {
  const { busy, save, Msg } = useSave(profile);
  const [num, setNum] = useState(String(profile.race_number ?? ""));
  const [numOk, setNumOk] = useState(false);
  const [accent, setAccent] = useState(profile.accent_color ?? "");
  const data = useQuery(async () => {
    const [team, results] = await Promise.all([
      profile.team_id ? must(supabase.from("teams").select("*").eq("id", profile.team_id).maybeSingle()) : null,
      must(supabase.from("results").select("*").eq("profile_id", profile.id)),
    ]);
    return { team: team as Team | null, results };
  }, [profile.id]);

  const preview: Profile = { ...profile, race_number: Number(num) || profile.race_number, accent_color: accent || null };
  const changed = (numOk && Number(num) !== profile.race_number) || (accent || null) !== (profile.accent_color ?? null);

  return (
    <div className="grid gap-8 xl:grid-cols-[1fr_auto]">
      <div>
        <Section title="Номер пилота" hint="Номер на машине и на карточке. Должен быть свободен.">
          <NumberInput value={num} onChange={setNum} onValidity={setNumOk} current={profile.race_number} />
        </Section>
        <Section title="Цвет акцента" hint="Цвет полосы и свечения вашей карточки">
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => setAccent("")} title="Цвет команды"
              className={`grid h-10 w-10 place-items-center rounded-full border text-[10px] font-bold ${!accent ? "border-white ring-2 ring-white/40" : "border-white/20"}`}>авто</button>
            {ACCENTS.map((c) => (
              <button key={c} onClick={() => setAccent(c)} aria-label={c}
                className={`h-10 w-10 rounded-full transition ${accent === c ? "scale-110 ring-2 ring-white ring-offset-2 ring-offset-black" : "hover:scale-105"}`} style={{ background: c }} />
            ))}
          </div>
        </Section>
        <div className="flex items-center gap-4">
          <button className={primary} disabled={busy || !changed || (Number(num) !== profile.race_number && !numOk)}
            onClick={() => save({ ...(numOk && Number(num) !== profile.race_number ? { race_number: Number(num) } : {}), accent_color: accent || null })}>
            Сохранить
          </button>
          <Msg />
        </div>
      </div>
      <div className="flex flex-col items-center gap-3">
        <span className="text-xs font-bold uppercase tracking-widest text-white/40">Предпросмотр</span>
        {data.data
          ? <DriverCard profile={preview} team={data.data.team} stats={computeStats(data.data.results, Number(profile.safety_rating), profile.stat_overrides)} size="lg" link={false} />
          : <div className="h-[30rem] w-80 animate-pulse rounded-3xl bg-white/5" />}
      </div>
    </div>
  );
}

function LicenseTab({ profile }: { profile: Profile }) {
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const reqs = useQuery(async () =>
    must(supabase.from("license_requests").select("*").eq("profile_id", profile.id).order("created_at", { ascending: false })) as Promise<LicenseRequest[]>, [profile.id]);
  const next = ORDER[ORDER.indexOf(profile.license) + 1] as License | undefined;
  const pending = reqs.data?.some((r) => r.status === "pending");

  const request = async () => {
    if (!next) return;
    setErr(null);
    const { error } = await supabase.from("license_requests").insert({ profile_id: profile.id, current_license: profile.license, requested_license: next, message: msg.trim() || null });
    if (error) setErr(error.message); else { setMsg(""); reqs.reload(); }
  };

  return (
    <>
      <Section title="Ваша лицензия">
        <div className="mb-5 flex items-center gap-3">
          {ORDER.map((l, i) => (
            <div key={l} className="flex items-center gap-3">
              <span className={ORDER.indexOf(profile.license) >= i ? "" : "opacity-30"}><LicenseBadge license={l} /></span>
              {i < ORDER.length - 1 && <span className="text-white/20">→</span>}
            </div>
          ))}
        </div>
        <div className="mb-5 grid grid-cols-2 gap-3 sm:max-w-sm">
          <div className="rounded-xl bg-white/5 p-4"><div className="text-[11px] uppercase text-white/50">Safety Rating</div><div className="text-2xl font-black">{Number(profile.safety_rating).toFixed(2)}</div></div>
          <div className="rounded-xl bg-white/5 p-4"><div className="text-[11px] uppercase text-white/50">Рейтинг</div><div className="text-2xl font-black">{profile.rating}</div></div>
        </div>
        {!next ? <p className="text-white/50">У вас максимальная лицензия.</p>
          : pending ? <p className="text-amber-400">Заявка на {LICENSE_LABEL[next]} уже на рассмотрении — придёт уведомление.</p>
          : (
            <>
              <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} maxLength={600}
                placeholder="Почему вы готовы к повышению: результаты, чистота, опыт" className={field} />
              <button onClick={request} className={`${primary} mt-3`}>Подать заявку на {LICENSE_LABEL[next]}</button>
              {err && <p className="mt-2 text-sm text-red-400">{err}</p>}
            </>
          )}
      </Section>
      {!!reqs.data?.length && (
        <Section title="История заявок">
          <div className="space-y-2">
            {reqs.data.map((r) => (
              <div key={r.id} className="rounded-lg bg-white/[0.03] px-4 py-3 text-sm">
                <span className="text-white/40">{fmtDate(r.created_at)}</span>{" · "}
                {LICENSE_LABEL[r.current_license]} → {LICENSE_LABEL[r.requested_license]}{" · "}
                <span className={STATUS[r.status][1]}>{STATUS[r.status][0]}</span>
                {r.decision_note && <div className="mt-1 text-white/50">«{r.decision_note}»</div>}
              </div>
            ))}
          </div>
        </Section>
      )}
    </>
  );
}

function Toggle({ on, onChange, label, hint, icon }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; icon?: string }) {
  return (
    <button type="button" onClick={() => onChange(!on)} className="flex w-full items-center gap-4 rounded-xl px-2 py-3 text-left transition hover:bg-white/[0.03]">
      {icon && <span className="text-xl">{icon}</span>}
      <span className="flex-1"><span className="block font-semibold">{label}</span>{hint && <span className="block text-sm text-white/45">{hint}</span>}</span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-red-600" : "bg-white/15"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[1.375rem]" : "left-0.5"}`} />
      </span>
    </button>
  );
}

function usePrefs(profile: Profile) {
  const { save, Msg } = useSave(profile);
  const [prefs, setPrefs] = useState<ProfilePrefs>(profile.prefs ?? {});
  const set = (k: keyof ProfilePrefs, v: boolean) => {
    const next = { ...prefs, [k]: v };
    setPrefs(next);
    save({ prefs: next }, "Настройка сохранена");
  };
  return { prefs, set, Msg };
}

function NotificationsTab({ profile }: { profile: Profile }) {
  const { prefs, set, Msg } = usePrefs(profile);
  return (
    <Section title="Что присылать" hint="Уведомления приходят в колокольчик в шапке сайта. Объявления лиги приходят всегда.">
      <div className="divide-y divide-white/5">
        {NOTIFY_KINDS.map((k) => {
          const key = `notify_${k.key}` as keyof ProfilePrefs;
          return <Toggle key={k.key} icon={k.icon} label={k.label} hint={k.hint} on={prefs[key] !== false} onChange={(v) => set(key, v)} />;
        })}
      </div>
      <div className="mt-6 border-t border-white/10 pt-4">
        <Toggle label="Дублировать важное в Discord" hint="Бот пришлёт в личные сообщения приглашения и заявки в команду, допуск на этап, напоминание о старте, штрафы, протесты и смену лицензии. Нужен привязанный Discord." on={prefs.discord_dm !== false} onChange={(v) => set("discord_dm", v)} />
      </div>
      <div className="mt-3 h-5"><Msg /></div>
    </Section>
  );
}

function AccountTab({ profile }: { profile: Profile }) {
  const { signOut } = useAuth();
  const { prefs, set, Msg } = usePrefs(profile);
  return (
    <>
      <Section title="Roblox-аккаунт">
        <div className="flex items-center gap-4">
          {profile.avatar_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.avatar_url} alt="" className="h-16 w-16 rounded-full bg-white/10" />
          )}
          <div>
            <div className="font-bold">@{profile.username}</div>
            <div className="text-sm text-white/45">Roblox ID {profile.roblox_id}</div>
          </div>
          <a href={`https://www.roblox.com/users/${profile.roblox_id}/profile`} target="_blank" rel="noreferrer"
            className="ml-auto rounded-full border border-white/15 px-4 py-2 text-xs font-bold uppercase hover:bg-white/10">Открыть в Roblox ↗</a>
        </div>
      </Section>
      <Section title="Приватность и вид">
        <div className="divide-y divide-white/5">
          <Toggle label="Скрыть соцсети" hint="Discord, YouTube и Twitch не будут видны на странице пилота" on={!!prefs.hide_socials} onChange={(v) => set("hide_socials", v)} />
          <Toggle label="3D-наклон карточек" hint="Карточки пилотов поворачиваются за курсором" on={prefs.card_tilt !== false} onChange={(v) => set("card_tilt", v)} />
        </div>
        <div className="mt-3 h-5"><Msg /></div>
      </Section>
      <button onClick={signOut} className="rounded-full border border-red-600/50 px-6 py-2.5 text-sm font-bold uppercase text-red-400 hover:bg-red-600/10">Выйти из аккаунта</button>
    </>
  );
}
