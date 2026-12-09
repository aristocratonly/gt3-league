// Публичный API лиги IMF GT3. Только чтение, без ключей.
// GET https://otlxsjejgpqekjnjiqay.supabase.co/functions/v1/api?table=all&season=current
//
// table:  all | seasons | drivers | teams | calendar | results | standings | news | press   (по умолчанию all)
// season: current (по умолчанию) | номер сезона по порядку (1, 2, 3…) | id сезона (uuid)
// round:  номер этапа — только для calendar и results
// limit, offset: пагинация одного раздела. news и press: limit 1–100, по умолчанию 20.
//                drivers, teams, calendar, results, standings: limit 1–500, без limit — весь список.
//
// Типы постоянны: каждый раздел всегда массив. Время в миллисекундах (…_ms), даты в ISO 8601 (UTC).
// Загружается только то, что нужно запрошенному разделу; round и пагинация этапов сужают выборку в самой базе.
// Ответы кэшируются на 60 секунд в памяти и в общей таблице api_cache (одна на все экземпляры функции).
// ETag зависит только от данных: повторный запрос с If-None-Match получает 304 без тела.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const VERSION = "1.3";
const TABLES = ["all", "seasons", "drivers", "teams", "calendar", "results", "standings", "news", "press"] as const;
type Table = typeof TABLES[number];
const TTL_MS = 60_000, CACHE_MAX = 200, PAGE_DEFAULT = 20, PAGE_MAX = 100, LIST_MAX = 500;

const baseHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, if-none-match",
  "Access-Control-Expose-Headers": "ETag, X-Cache",
  "Content-Type": "application/json; charset=utf-8",
};
const okCache = "public, max-age=60, s-maxage=60, stale-while-revalidate=300";
const fail = (status: number, code: string, message: string) =>
  new Response(JSON.stringify({ ok: false, error: { code, message } }, null, 2), { status, headers: { ...baseHeaders, "Cache-Control": "no-store" } });
const num = (v: unknown) => (v == null ? null : Number(v));
const name = (p: any) => (p ? [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || p.display_name || p.username : null);
const PROFILE_COLS = "id, username, display_name, first_name, last_name, avatar_url, country, race_number, license, safety_rating, rating, team_id, is_banned";

async function must<T>(q: PromiseLike<{ data: T | null; error: any }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as T;
}
/** Ленивая загрузка: запрос уходит, только когда данные кому-то понадобились, и только один раз. */
const lazy = <T,>(f: () => Promise<T>) => { let p: Promise<T> | null = null; return () => (p ??= f()); };
class BadRequest extends Error { constructor(public code: string, msg: string, public status = 400) { super(msg); } }

// ---------- серверный кэш ----------
type Cached = { body: string; etag: string; at: number };
const cache = new Map<string, Cached>();
function cacheGet(k: string) {
  const c = cache.get(k);
  if (!c) return null;
  if (Date.now() - c.at > TTL_MS) { cache.delete(k); return null; }
  return c;
}
function cachePut(k: string, c: Cached) {
  cache.set(k, c);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
}
async function etagOf(s: string) {
  const h = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s));
  return `"${Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("")}"`;
}

// ---------- параметры ----------
function intParam(u: URL, k: string, def: number | null, min: number, max: number): number | null {
  const v = u.searchParams.get(k);
  if (v == null || v === "") return def;
  if (!/^\d+$/.test(v) || Number(v) < min || Number(v) > max) throw new BadRequest("bad_" + k, `Параметр ${k} должен быть целым числом от ${min} до ${max}.`);
  return Number(v);
}

async function build(u: URL) {
  const table = (u.searchParams.get("table") ?? "all") as Table;
  if (!TABLES.includes(table)) throw new BadRequest("bad_table", `Неизвестный table. Допустимо: ${TABLES.join(", ")}.`);
  const round = intParam(u, "round", null, 1, 999);
  if (round != null && !["calendar", "results"].includes(table)) throw new BadRequest("bad_round", "Параметр round работает только с table=calendar и table=results.");
  // limit/offset работают для одного раздела; в table=all — только для news и press
  const isFeed = table === "news" || table === "press";
  const L = intParam(u, "limit", null, 1, isFeed ? PAGE_MAX : LIST_MAX);
  const O = intParam(u, "offset", 0, 0, 1_000_000)!;
  if ((L != null || O > 0) && table === "seasons") throw new BadRequest("bad_limit", "Список сезонов короткий и отдаётся целиком: limit и offset здесь не нужны.");
  const limit = table === "all" || isFeed ? (L ?? PAGE_DEFAULT) : PAGE_DEFAULT;
  const offset = table === "all" || isFeed ? O : 0;
  const paged = (k: Table) => table === k && L != null;
  const pageArr = <T,>(k: Table, arr: T[]) => {
    if (table !== k) return arr;
    pagination[k] = { limit: L, offset: O, total: arr.length, has_more: L != null && O + L < arr.length };
    return L != null ? arr.slice(O, O + L) : arr.slice(O);
  };
  const want = (t: Table) => table === "all" || table === t;
  const data: Record<string, unknown> = {};
  const pagination: Record<string, unknown> = {};

  // ---- источники данных (ленивые)
  const site = lazy(async () => {
    const { data } = await db.from("app_settings").select("value").eq("key", "site_url").maybeSingle();
    return String(data?.value ?? "").replace(/\/+$/, "");
  });
  const seasons = lazy(async () => {
    const rows = await must<any[]>(db.from("seasons").select("id, name, is_active, starts_on, ends_on, points_table, points_table_endurance")
      .order("starts_on", { ascending: true, nullsFirst: true }));
    return rows.map((s, i) => ({
      id: s.id as string, number: i + 1, name: s.name as string,
      status: s.is_active ? "active" : (s.ends_on && new Date(s.ends_on) < new Date() ? "finished" : "upcoming"),
      is_current: !!s.is_active, starts_on: s.starts_on, ends_on: s.ends_on,
      points_table: s.points_table ?? [], points_table_endurance: s.points_table_endurance ?? [],
    }));
  });
  const [list, s] = await Promise.all([seasons(), site()]);
  const sq = u.searchParams.get("season");
  const season = !sq || sq === "current" ? (list.find((s) => s.is_current) ?? list[list.length - 1])
    : /^\d+$/.test(sq) ? list.find((s) => s.number === Number(sq)) : list.find((s) => s.id === sq);
  if (!season) throw new BadRequest("season_not_found", "Сезон не найден. Используйте season=current, номер сезона или его id.", 404);

  const abs = (x: string | null | undefined) => (!x ? null : /^https?:\/\//.test(x) ? x : `${s}/${x.replace(/^\/+/, "")}`);

  // Для calendar и results выборка этапов сужается в самой базе: один этап (round) или страница этапов.
  // Все загрузчики результатов берут id отсюда, поэтому за сезон целиком они не ходят.
  let eventsTotal = 0;
  const events = lazy(async () => {
    let q = db.from("events")
      .select("id, round, title, starts_at, status, race_type, format, duration_min, crew_min, crew_max, stream_url, quali_published_at, results_published_at, track:tracks(id, name, country, length_km, kind, image_url)", { count: "exact" })
      .eq("season_id", season.id).order("round");
    if (round != null) q = q.eq("round", round);
    if (table === "results") q = q.or("quali_published_at.not.is.null,results_published_at.not.is.null,status.eq.finished");
    if (paged("calendar") || paged("results")) q = q.range(O, O + L! - 1);
    else if ((table === "calendar" || table === "results") && O > 0) q = q.range(O, O + LIST_MAX - 1);
    const { data, count, error } = await q;
    if (error) throw new Error(error.message);
    eventsTotal = count ?? 0;
    return data ?? [];
  });
  const published = lazy(async () => (await events()).filter((e) => e.results_published_at || e.status === "finished").map((e) => e.id as string));
  const results = lazy(async () => { const ids = await published(); return ids.length ? must<any[]>(db.from("results").select("*").in("event_id", ids)) : []; });
  const crewResults = lazy(async () => { const ids = await published(); return ids.length ? must<any[]>(db.from("crew_results").select("*, crew:crews(id, name, car_number), drivers:crew_result_drivers(*)").in("event_id", ids)) : []; });
  const penalties = lazy(async () => { const ids = await published(); return ids.length ? must<any[]>(db.from("penalties").select("event_id, profile_id, kind, value, reason").in("event_id", ids)) : []; });
  const quali = lazy(async () => {
    const ids = (await events()).filter((e) => e.quali_published_at).map((e) => e.id);
    return ids.length ? must<any[]>(db.from("qualifying").select("*").in("event_id", ids)) : [];
  });
  const teams = lazy(() => must<any[]>(db.from("teams").select("id, name, short_name, car_brand, color_primary, color_secondary, logo_url, status, description, owner_id").order("name")));
  const members = lazy(() => must<any[]>(db.from("profiles").select(PROFILE_COLS).not("team_id", "is", null).eq("is_banned", false)));
  const profileCache = new Map<string, any>();
  async function profilesById(ids: string[]) {
    const need = [...new Set(ids)].filter((id) => id && !profileCache.has(id));
    for (let i = 0; i < need.length; i += 200) {
      for (const p of await must<any[]>(db.from("profiles").select(PROFILE_COLS).in("id", need.slice(i, i + 200)))) profileCache.set(p.id, p);
    }
    return profileCache;
  }

  // строки «пилот — гонка» в порядке этапов: из них считаются и статистика, и зачёт
  type Row = { profile_id: string; team_id: string | null; points: number; finish_position: number | null; status: string; event_id: string };
  const rows = lazy(async () => {
    const [ev, r, c] = await Promise.all([events(), results(), crewResults()]);
    const order = new Map(ev.map((e) => [e.id, e.round as number]));
    const out: Row[] = [
      ...r.map((x) => ({ profile_id: x.profile_id, team_id: x.team_id, points: Number(x.points), finish_position: x.finish_position, status: x.status, event_id: x.event_id })),
      ...c.flatMap((cr) => (cr.drivers ?? []).map((d: any) => ({ profile_id: d.profile_id, team_id: cr.team_id,
        points: d.qualified === false ? 0 : Number(cr.points), finish_position: cr.finish_position, status: cr.status, event_id: cr.event_id }))),
    ];
    return out.sort((a, b) => (order.get(a.event_id) ?? 0) - (order.get(b.event_id) ?? 0));
  });
  const fastest = lazy(async () => {
    const m = new Map<string, string>();
    for (const x of await results()) {
      if (!x.best_lap_ms) continue;
      const cur = m.get(x.event_id + ":ms");
      if (cur == null || x.best_lap_ms < Number(cur)) { m.set(x.event_id, x.profile_id); m.set(x.event_id + ":ms", String(x.best_lap_ms)); }
    }
    return m;
  });
  const seasonDriverIds = lazy(async () => {
    const ids = new Set((await rows()).map((r) => r.profile_id));
    if (season.is_current) for (const p of await members()) ids.add(p.id);
    return ids;
  });
  const activeTeams = lazy(async () => {
    const t = await teams();
    if (!t.some((x) => x.status === "disbanded")) return t;
    const used = new Set((await rows()).map((r) => r.team_id));
    return t.filter((x) => x.status !== "disbanded" || used.has(x.id));
  });

  const tasks: Promise<void>[] = [];   // разделы собираются параллельно

  if (want("seasons")) data.seasons = list;

  if (want("calendar")) tasks.push((async () => {
    const pub = new Set(await published());
    const ev = await events();
    pagination.calendar = { limit: L, offset: O, total: eventsTotal, has_more: L != null && O + L < eventsTotal };
    if (table !== "calendar") delete pagination.calendar;
    data.calendar = ev.map((e) => ({
      id: e.id, round: e.round, title: e.title, starts_at: e.starts_at, status: e.status,
      type: e.race_type, format: e.format, duration_min: e.duration_min,
      crew: e.race_type === "endurance" ? { min: e.crew_min, max: e.crew_max } : null,
      track: e.track ? { id: e.track.id, name: e.track.name, country: e.track.country, length_km: num(e.track.length_km), kind: e.track.kind, image_url: abs(e.track.image_url) } : null,
      stream_url: e.stream_url ?? null, has_qualifying: !!e.quali_published_at, has_results: pub.has(e.id),
      url: `${s}/events/view/?id=${e.id}`,
    }));
  })());

  if (want("drivers")) tasks.push((async () => {
    const [ids, rs, q, fl] = await Promise.all([seasonDriverIds(), rows(), quali(), fastest()]);
    const by = new Map<string, Row[]>();
    for (const r of rs) by.set(r.profile_id, [...(by.get(r.profile_id) ?? []), r]);
    const flCount = new Map<string, number>();
    for (const [k, v] of fl) if (!k.endsWith(":ms")) flCount.set(v, (flCount.get(v) ?? 0) + 1);
    const pts = (id: string) => (by.get(id) ?? []).reduce((a, r) => a + r.points, 0);
    const sorted = [...ids].sort((a, b) => pts(b) - pts(a) || a.localeCompare(b));
    const pageIds = pageArr("drivers", sorted);
    const pm = await profilesById(pageIds);
    data.drivers = pageIds.map((id) => pm.get(id)).filter(Boolean).map((p: any) => {
      const my = by.get(p.id) ?? [], fin = my.filter((r) => r.status === "finished");
      return {
        id: p.id, name: name(p), username: p.username, number: p.race_number, country: p.country,
        team_id: season.is_current ? p.team_id : (my.at(-1)?.team_id ?? null),
        license: p.license, safety_rating: num(p.safety_rating), rating: num(p.rating),
        avatar_url: abs(p.avatar_url), url: `${s}/drivers/view/?id=${p.id}`,
        season_stats: {
          starts: my.filter((r) => r.status !== "dns").length,
          points: my.reduce((a, r) => a + r.points, 0),
          wins: fin.filter((r) => r.finish_position === 1).length,
          podiums: fin.filter((r) => (r.finish_position ?? 99) <= 3).length,
          poles: q.filter((x) => x.profile_id === p.id && x.position === 1).length,
          fastest_laps: flCount.get(p.id) ?? 0,
          dnf: my.filter((r) => r.status === "dnf").length,
          dsq: my.filter((r) => r.status === "dsq").length,
          best_finish: fin.reduce<number | null>((b, r) => (r.finish_position != null && (b == null || r.finish_position < b) ? r.finish_position : b), null),
        },
      };
    });
  })());

  if (want("teams")) tasks.push((async () => {
    const at = pageArr("teams", await activeTeams());
    const [liveries, roster] = await Promise.all([
      must<any[]>(db.from("team_liveries").select("team_id, name, car, image_url").eq("is_primary", true)),
      season.is_current ? members() : rows(),
    ]);
    const pm = await profilesById(at.map((t) => t.owner_id).filter(Boolean));
    data.teams = at.map((t) => {
      const l = liveries.find((x) => x.team_id === t.id);
      const d = pm.get(t.owner_id);
      return {
        id: t.id, name: t.name, short_name: t.short_name, car: t.car_brand,
        colors: { primary: t.color_primary, secondary: t.color_secondary }, logo_url: abs(t.logo_url), status: t.status ?? "active",
        director: d ? { id: d.id, name: name(d), url: `${s}/drivers/view/?id=${d.id}` } : null,
        description: t.description,
        drivers: season.is_current
          ? (roster as any[]).filter((p) => p.team_id === t.id).map((p) => p.id)
          : [...new Set((roster as Row[]).filter((r) => r.team_id === t.id).map((r) => r.profile_id))],
        livery: l ? { name: l.name, car: l.car, image_url: abs(l.image_url) } : null,
        url: `${s}/teams/view/?id=${t.id}`,
      };
    });
  })());

  if (want("results")) tasks.push((async () => {
    const [ev, pub, r, c, q, pen, fl] = await Promise.all([events(), published(), results(), crewResults(), quali(), penalties(), fastest()]);
    const pubSet = new Set(pub);
    const resultTeam = new Map(r.map((x) => [`${x.event_id}:${x.profile_id}`, x.team_id]));
    if (table === "results") pagination.results = { limit: L, offset: O, total: eventsTotal, has_more: L != null && O + L < eventsTotal };
    data.results = ev.filter((e) => pubSet.has(e.id) || e.quali_published_at).map((e) => {
      const qs = q.filter((x) => x.event_id === e.id).sort((a, b) => (a.position ?? 999) - (b.position ?? 999));
      const pole = qs[0]?.lap_ms ?? null;
      const gap = (x: any, leader: any) => x.status === "finished" && leader?.total_time_ms && x.total_time_ms && x.laps === leader.laps ? Number(x.total_time_ms) - Number(leader.total_time_ms) : null;
      const down = (x: any, leader: any) => leader?.laps != null && x.laps != null && x.laps < leader.laps ? leader.laps - x.laps : 0;
      const race = !pubSet.has(e.id) ? [] : e.race_type === "endurance"
        ? c.filter((x) => x.event_id === e.id).sort((a, b) => (a.finish_position ?? 999) - (b.finish_position ?? 999)).map((x, _i, all) => ({
            crew_id: x.crew?.id ?? x.crew_id, crew_name: x.crew?.name ?? null, car_number: x.crew?.car_number ?? null, team_id: x.team_id,
            driver_ids: (x.drivers ?? []).map((d: any) => d.profile_id),
            start_position: x.grid_position, finish_position: x.finish_position, status: x.status, points: Number(x.points),
            laps_completed: x.laps, total_time_ms: num(x.total_time_ms), best_lap_ms: x.best_lap_ms,
            gap_to_leader_ms: gap(x, all[0]), laps_down: down(x, all[0]),
          }))
        : r.filter((x) => x.event_id === e.id).sort((a, b) => (a.finish_position ?? 999) - (b.finish_position ?? 999)).map((x, _i, all) => {
            const pp = pen.filter((p) => p.event_id === e.id && p.profile_id === x.profile_id);
            return {
              driver_id: x.profile_id, team_id: x.team_id,
              start_position: x.grid_position, finish_position: x.finish_position, status: x.status, points: Number(x.points),
              laps_completed: x.laps, total_time_ms: num(x.total_time_ms), best_lap_ms: x.best_lap_ms,
              fastest_lap: fl.get(e.id) === x.profile_id,
              gap_to_leader_ms: gap(x, all[0]), laps_down: down(x, all[0]),
              incidents: x.incidents ?? 0,
              penalty_seconds: pp.filter((p) => p.kind === "time").reduce((a, p) => a + Number(p.value ?? 0), 0),
              penalty_points: pp.filter((p) => p.kind === "points").reduce((a, p) => a + Number(p.value ?? 0), 0),
              penalties: pp.map((p) => ({ kind: p.kind, value: num(p.value), reason: p.reason })),
            };
          });
      return {
        event_id: e.id, round: e.round, title: e.title, type: e.race_type,
        qualifying: qs.map((x) => ({
          // команда на момент квалификации: сохранённая в записи, иначе из результата той же гонки — не текущая
          driver_id: x.profile_id, team_id: x.team_id ?? resultTeam.get(`${e.id}:${x.profile_id}`) ?? null, position: x.position,
          lap_ms: x.lap_ms, gap_to_pole_ms: x.lap_ms != null && pole != null ? x.lap_ms - pole : null,
        })),
        race,
      };
    });
  })());

  if (want("standings")) tasks.push((async () => {
    const [rs, ids, at, cons] = await Promise.all([rows(), seasonDriverIds(), activeTeams(),
      must<any[]>(db.from("constructors_standings").select("*").eq("season_id", season.id))]);
    const cur = season.is_current ? new Map((await members()).map((p) => [p.id, p.team_id])) : new Map();
    const drv = new Map<string, { points: number; team_id: string | null; wins: number; podiums: number; best: number | null }>();
    for (const id of ids) drv.set(id, { points: 0, team_id: cur.get(id) ?? null, wins: 0, podiums: 0, best: null });
    for (const r of rs) {
      const c = drv.get(r.profile_id) ?? { points: 0, team_id: null, wins: 0, podiums: 0, best: null };
      c.points += r.points; c.team_id = r.team_id ?? c.team_id;
      if (r.status === "finished" && r.finish_position === 1) c.wins++;
      if (r.status === "finished" && (r.finish_position ?? 99) <= 3) c.podiums++;
      if (r.status === "finished" && r.finish_position != null && (c.best == null || r.finish_position < c.best)) c.best = r.finish_position;
      drv.set(r.profile_id, c);
    }
    if (season.is_current) for (const [id, c] of drv) if (cur.has(id)) c.team_id = cur.get(id);
    const sortStand = <T extends { points: number; wins: number; best: number | null }>(a: T, b: T) =>
      b.points - a.points || b.wins - a.wins || (a.best ?? 999) - (b.best ?? 999);
    const win = <T,>(arr: T[]) => (table === "standings" && L != null ? arr.slice(O, O + L) : table === "standings" ? arr.slice(O) : arr);
    const dRows = [...drv.entries()].map(([id, c]) => ({ driver_id: id, team_id: c.team_id, points: c.points, wins: c.wins, podiums: c.podiums, best: c.best }))
        .sort(sortStand).map(({ best, ...r }, i) => ({ position: i + 1, ...r, best_finish: best }));
    const cRows = [...cons, ...at.filter((t) => !cons.some((c) => c.team_id === t.id)).map((t) => ({ team_id: t.id }))].map((c: any) => ({
        team_id: c.team_id, points: Number(c.total_points ?? 0), sprint_points: Number(c.sprint_points ?? 0),
        endurance_points: Number(c.endurance_points ?? 0), wins: Number(c.wins ?? 0), best: null as number | null }))
        .sort(sortStand).map(({ best: _b, ...r }, i) => ({ position: i + 1, ...r }));
    if (table === "standings") pagination.standings = { limit: L, offset: O, total_drivers: dRows.length, total_constructors: cRows.length,
      has_more: L != null && (O + L < dRows.length || O + L < cRows.length) };
    data.standings = [{ kind: "drivers", rows: win(dRows) }, { kind: "constructors", rows: win(cRows) }];
  })());

  if (want("news")) tasks.push((async () => {
    // новости общие для лиги: не зависят от сезона и отдаются одной копией
    const { data: rowsN, count, error } = await db.from("news").select("id, title, body, cover_url, author_id, published_at", { count: "exact" })
      .lte("published_at", new Date().toISOString()).order("published_at", { ascending: false }).range(offset, offset + limit - 1);
    if (error) throw new Error(error.message);
    const pm = await profilesById((rowsN ?? []).map((n) => n.author_id).filter(Boolean));
    data.news = (rowsN ?? []).map((n) => ({ id: n.id, title: n.title, body: n.body, cover_url: abs(n.cover_url),
      author: n.author_id ? name(pm.get(n.author_id)) : null, published_at: n.published_at, url: `${s}/news/` }));
    pagination.news = { limit, offset, total: count ?? 0, has_more: offset + limit < (count ?? 0) };
  })());

  if (want("press")) tasks.push((async () => {
    const { data: rowsP, count, error } = await db.from("team_press").select("id, team_id, title, body, cover_url, created_at", { count: "exact" })
      .order("created_at", { ascending: false }).range(offset, offset + limit - 1);
    if (error) throw new Error(error.message);
    data.press = (rowsP ?? []).map((p) => ({ id: p.id, team_id: p.team_id, title: p.title, body: p.body, cover_url: abs(p.cover_url), published_at: p.created_at }));
    pagination.press = { limit, offset, total: count ?? 0, has_more: offset + limit < (count ?? 0) };
  })());

  await Promise.all(tasks);
  const ordered = Object.fromEntries(TABLES.filter((t) => t in data).map((t) => [t, data[t]]));
  return {
    ok: true,
    meta: {
      league: "IMF GT3", api_version: VERSION, generated_at: new Date().toISOString(), table,
      season: { id: season.id, number: season.number, name: season.name },
      ...(round != null ? { round } : {}),
      ...(Object.keys(pagination).length ? { pagination } : {}),
    },
    ...ordered,
  };
}

// ---------- общий кэш в базе: один на все экземпляры функции ----------
async function sharedGet(k: string): Promise<Cached | null> {
  try {
    const { data } = await db.from("api_cache").select("body, etag, created_at").eq("key", k).maybeSingle();
    if (!data) return null;
    const at = new Date(data.created_at).getTime();
    return Date.now() - at > TTL_MS ? null : { body: data.body, etag: data.etag, at };
  } catch { return null; }   // если таблицы кэша нет, API продолжает работать без неё
}
function sharedPut(k: string, c: Cached) {
  const job = (async () => {
    try {
      await db.from("api_cache").upsert({ key: k, body: c.body, etag: c.etag, created_at: new Date(c.at).toISOString() });
      if (Math.random() < 0.05) await db.from("api_cache").delete().lt("created_at", new Date(Date.now() - 3600_000).toISOString());
    } catch { /* кэш необязателен */ }
  })();
  // @ts-ignore: EdgeRuntime есть в Supabase Edge Functions
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(job);
}

/** Ключ кэша: только известные параметры и со значениями по умолчанию, чтобы мусорные параметры не плодили копии. */
function cacheKey(u: URL) {
  const g = (k: string, d: string) => (u.searchParams.get(k) || d).trim();
  return ["table=" + g("table", "all"), "season=" + g("season", "current"), "round=" + g("round", ""),
    "limit=" + g("limit", ""), "offset=" + g("offset", "0")].join("&");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: baseHeaders });
  if (req.method !== "GET") return fail(405, "method_not_allowed", "API работает только на чтение: используйте GET.");
  const u = new URL(req.url);
  const key = cacheKey(u);
  try {
    let src: "HIT" | "SHARED" | "MISS" = "HIT";
    let c = cacheGet(key);
    if (!c) { c = await sharedGet(key); src = "SHARED"; if (c) cachePut(key, c); }
    if (!c) {
      src = "MISS";
      const payload = await build(u);
      // ETag считается по самим данным, без времени генерации: пока данные те же, тег тот же
      const { generated_at: _g, ...metaStable } = payload.meta as Record<string, unknown>;
      const etag = await etagOf(JSON.stringify({ ...payload, meta: metaStable }));
      c = { body: JSON.stringify(payload, null, 2), etag, at: Date.now() };
      cachePut(key, c);
      sharedPut(key, c);
    }
    const h = { ...baseHeaders, "Cache-Control": okCache, ETag: c.etag, "X-Cache": src };
    // шлюз Supabase помечает ETag как слабый (W/"…"): сравниваем без этой пометки
    const strip = (t: string) => t.trim().replace(/^W\//, "");
    const inm = (req.headers.get("if-none-match") ?? "").split(",").map(strip);
    if (inm.includes(strip(c.etag)) || inm.includes("*")) return new Response(null, { status: 304, headers: h });
    return new Response(c.body, { status: 200, headers: h });
  } catch (e) {
    if (e instanceof BadRequest) return fail(e.status, e.code, e.message);
    return fail(500, "internal", (e as Error).message);
  }
});
