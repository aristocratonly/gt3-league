// Публичный API лиги IMF GT3. Только чтение, без ключей.
// GET https://otlxsjejgpqekjnjiqay.supabase.co/functions/v1/api?table=all&season=current
//
// table:  all | seasons | drivers | teams | calendar | results | standings | news | press   (по умолчанию all)
// season: current (по умолчанию) | номер сезона по порядку (1, 2, 3…) | id сезона (uuid)
//
// Типы постоянны: каждый раздел всегда массив, даже пустой. Время везде в миллисекундах (…_ms),
// даты в ISO 8601 (UTC). Отставание от лидера и время круга квалификации — разные поля.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const VERSION = "1.1";
const TABLES = ["all", "seasons", "drivers", "teams", "calendar", "results", "standings", "news", "press"] as const;
type Table = typeof TABLES[number];

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "public, max-age=60",
};
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body, null, 2), { status, headers });
const fail = (status: number, code: string, message: string) => out({ ok: false, error: { code, message } }, status);
const num = (v: unknown) => (v == null ? null : Number(v));
const name = (p: any) => [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || p.display_name || p.username;

async function must<T>(q: PromiseLike<{ data: T | null; error: any }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as T;
}

async function siteUrl() {
  const { data } = await db.from("app_settings").select("value").eq("key", "site_url").maybeSingle();
  return String(data?.value ?? "").replace(/\/+$/, "");
}

async function seasonsList() {
  const rows = await must<any[]>(db.from("seasons").select("id, name, is_active, starts_on, ends_on, points_table, points_table_endurance")
    .order("starts_on", { ascending: true, nullsFirst: true }));
  return rows.map((s, i) => ({
    id: s.id, number: i + 1, name: s.name, status: s.is_active ? "active" : (s.ends_on && new Date(s.ends_on) < new Date() ? "finished" : "upcoming"),
    is_current: !!s.is_active, starts_on: s.starts_on, ends_on: s.ends_on,
    points_table: s.points_table ?? [], points_table_endurance: s.points_table_endurance ?? [],
  }));
}

function pickSeason(list: Awaited<ReturnType<typeof seasonsList>>, q: string | null) {
  if (!q || q === "current") return list.find((s) => s.is_current) ?? list[list.length - 1] ?? null;
  if (/^\d+$/.test(q)) return list.find((s) => s.number === Number(q)) ?? null;
  return list.find((s) => s.id === q) ?? null;
}

async function build(table: Table, seasonQ: string | null) {
  const site = await siteUrl();
  const seasons = await seasonsList();
  const season = pickSeason(seasons, seasonQ);
  if (!season) return { error: fail(404, "season_not_found", "Сезон не найден. Используйте season=current, номер сезона или его id.") };
  const want = (t: Table) => table === "all" || table === t;
  const abs = (u: string | null | undefined) => (!u ? null : /^https?:\/\//.test(u) ? u : `${site}/${u.replace(/^\/+/, "")}`);

  const events = await must<any[]>(db.from("events")
    .select("id, round, title, starts_at, status, race_type, format, duration_min, crew_min, crew_max, stream_url, quali_published_at, results_published_at, track:tracks(id, name, country, length_km, kind, image_url)")
    .eq("season_id", season.id).order("round"));
  const order = new Map(events.map((e) => [e.id, e.round as number]));
  const qualiIds = events.filter((e) => e.quali_published_at).map((e) => e.id);

  // результаты: только опубликованные этапы
  const published = events.filter((e) => e.results_published_at || e.status === "finished").map((e) => e.id);
  const [results, crewResults, quali, penalties] = await Promise.all([
    published.length ? must<any[]>(db.from("results").select("*").in("event_id", published)) : [],
    published.length ? must<any[]>(db.from("crew_results").select("*, crew:crews(id, name, car_number), drivers:crew_result_drivers(*)").in("event_id", published)) : [],
    qualiIds.length ? must<any[]>(db.from("qualifying").select("*").in("event_id", qualiIds)) : [],
    published.length ? must<any[]>(db.from("penalties").select("event_id, profile_id, kind, value, reason, created_at").in("event_id", published)) : [],
  ]);

  const teams = await must<any[]>(db.from("teams")
    .select("id, name, short_name, slug, car_brand, color_primary, color_secondary, logo_url, status, description, owner_id").order("name"));
  const profiles = await must<any[]>(db.from("profiles")
    .select("id, username, display_name, first_name, last_name, avatar_url, country, race_number, license, safety_rating, rating, team_id, bio, is_banned, onboarded"));
  const pById = new Map(profiles.map((p) => [p.id, p]));

  // Кто ездил в этом сезоне или сейчас числится в команде
  const seasonDriverIds = new Set<string>([
    ...results.map((r) => r.profile_id),
    ...crewResults.flatMap((c) => (c.drivers ?? []).map((d: any) => d.profile_id)),
    ...(season.is_current ? profiles.filter((p) => p.team_id && !p.is_banned).map((p) => p.id) : []),
  ]);

  // ---- статистика пилотов из тех же данных, что и зачёт (не расходится с ним)
  type Row = { profile_id: string; team_id: string | null; points: number; finish_position: number | null; status: string; best_lap_ms: number | null; incidents: number; event_id: string };
  const rows: Row[] = [
    ...results.map((r) => ({ profile_id: r.profile_id, team_id: r.team_id, points: Number(r.points), finish_position: r.finish_position, status: r.status, best_lap_ms: r.best_lap_ms, incidents: r.incidents ?? 0, event_id: r.event_id })),
    ...crewResults.flatMap((c) => (c.drivers ?? []).map((d: any) => ({
      profile_id: d.profile_id, team_id: c.team_id, points: d.qualified === false ? 0 : Number(c.points), finish_position: c.finish_position,
      status: c.status, best_lap_ms: c.best_lap_ms, incidents: 0, event_id: c.event_id }))),
  ];
  rows.sort((a, b) => (order.get(a.event_id) ?? 0) - (order.get(b.event_id) ?? 0));
  const fastest = new Map<string, string>();   // event_id -> profile_id с лучшим кругом
  for (const e of published) {
    const best = results.filter((r) => r.event_id === e && r.best_lap_ms).sort((a, b) => a.best_lap_ms - b.best_lap_ms)[0];
    if (best) fastest.set(e, best.profile_id);
  }
  const stat = (pid: string) => {
    const my = rows.filter((r) => r.profile_id === pid);
    const fin = my.filter((r) => r.status === "finished");
    return {
      starts: my.filter((r) => r.status !== "dns").length,
      points: my.reduce((s, r) => s + r.points, 0),
      wins: fin.filter((r) => r.finish_position === 1).length,
      podiums: fin.filter((r) => (r.finish_position ?? 99) <= 3).length,
      poles: quali.filter((q) => q.profile_id === pid && q.position === 1).length,
      fastest_laps: [...fastest.values()].filter((x) => x === pid).length,
      dnf: my.filter((r) => r.status === "dnf").length,
      dsq: my.filter((r) => r.status === "dsq").length,
      best_finish: fin.reduce<number | null>((b, r) => (r.finish_position != null && (b == null || r.finish_position < b) ? r.finish_position : b), null),
    };
  };

  const activeTeams = teams.filter((t) => t.status !== "disbanded" || rows.some((r) => r.team_id === t.id));
  const data: Record<string, unknown> = {};
  if (want("seasons")) data.seasons = seasons;

  if (want("drivers")) {
    data.drivers = [...seasonDriverIds].map((id) => pById.get(id)).filter(Boolean).map((p: any) => ({
      id: p.id, name: name(p), username: p.username, number: p.race_number, country: p.country,
      team_id: season.is_current ? p.team_id : (rows.filter((r) => r.profile_id === p.id).at(-1)?.team_id ?? null),
      license: p.license, safety_rating: num(p.safety_rating), rating: num(p.rating),
      avatar_url: abs(p.avatar_url), url: `${site}/drivers/view/?id=${p.id}`,
      season_stats: stat(p.id),
    })).sort((a, b) => b.season_stats.points - a.season_stats.points);
  }

  if (want("teams")) {
    const liveries = await must<any[]>(db.from("team_liveries").select("team_id, name, car, image_url, is_primary"));
    data.teams = activeTeams.map((t) => ({
      id: t.id, name: t.name, short_name: t.short_name, car: t.car_brand,
      colors: { primary: t.color_primary, secondary: t.color_secondary }, logo_url: abs(t.logo_url), status: t.status ?? "active",
      director: t.owner_id && pById.get(t.owner_id)
        ? { id: t.owner_id, name: name(pById.get(t.owner_id)), url: `${site}/drivers/view/?id=${t.owner_id}` } : null,
      description: t.description,
      drivers: season.is_current ? profiles.filter((p) => p.team_id === t.id).map((p) => p.id) : [...new Set(rows.filter((r) => r.team_id === t.id).map((r) => r.profile_id))],
      livery: (() => { const l = liveries.find((x) => x.team_id === t.id && x.is_primary); return l ? { name: l.name, car: l.car, image_url: abs(l.image_url) } : null; })(),
      url: `${site}/teams/view/?id=${t.id}`,
    }));
  }

  if (want("calendar")) {
    data.calendar = events.map((e) => ({
      id: e.id, round: e.round, title: e.title, starts_at: e.starts_at, status: e.status,
      type: e.race_type, format: e.format, duration_min: e.duration_min,
      crew: e.race_type === "endurance" ? { min: e.crew_min, max: e.crew_max } : null,
      track: e.track ? { id: e.track.id, name: e.track.name, country: e.track.country, length_km: num(e.track.length_km), kind: e.track.kind, image_url: abs(e.track.image_url) } : null,
      stream_url: e.stream_url ?? null,
      has_qualifying: !!e.quali_published_at, has_results: published.includes(e.id),
      url: `${site}/events/view/?id=${e.id}`,
    }));
  }

  if (want("results")) {
    data.results = events.filter((e) => published.includes(e.id) || e.quali_published_at).map((e) => {
      const q = quali.filter((x) => x.event_id === e.id).sort((a, b) => (a.position ?? 999) - (b.position ?? 999));
      const pole = q[0]?.lap_ms ?? null;
      const race = e.race_type === "endurance"
        ? crewResults.filter((c) => c.event_id === e.id).sort((a, b) => (a.finish_position ?? 999) - (b.finish_position ?? 999)).map((c, _i, all) => {
            const leader = all[0];
            return {
              crew_id: c.crew?.id ?? c.crew_id, crew_name: c.crew?.name ?? null, car_number: c.crew?.car_number ?? null, team_id: c.team_id,
              driver_ids: (c.drivers ?? []).map((d: any) => d.profile_id),
              start_position: c.grid_position, finish_position: c.finish_position, status: c.status, points: Number(c.points),
              laps_completed: c.laps, total_time_ms: c.total_time_ms, best_lap_ms: c.best_lap_ms,
              gap_to_leader_ms: c.status === "finished" && leader?.total_time_ms && c.total_time_ms && c.laps === leader.laps ? c.total_time_ms - leader.total_time_ms : null,
              laps_down: leader?.laps != null && c.laps != null && c.laps < leader.laps ? leader.laps - c.laps : 0,
            };
          })
        : results.filter((r) => r.event_id === e.id).sort((a, b) => (a.finish_position ?? 999) - (b.finish_position ?? 999)).map((r, _i, all) => {
            const leader = all[0];
            const pen = penalties.filter((p) => p.event_id === e.id && p.profile_id === r.profile_id);
            return {
              driver_id: r.profile_id, team_id: r.team_id,
              start_position: r.grid_position, finish_position: r.finish_position, status: r.status, points: Number(r.points),
              laps_completed: r.laps, total_time_ms: r.total_time_ms, best_lap_ms: r.best_lap_ms,
              fastest_lap: fastest.get(e.id) === r.profile_id,
              gap_to_leader_ms: r.status === "finished" && leader?.total_time_ms && r.total_time_ms && r.laps === leader.laps ? r.total_time_ms - leader.total_time_ms : null,
              laps_down: leader?.laps != null && r.laps != null && r.laps < leader.laps ? leader.laps - r.laps : 0,
              incidents: r.incidents ?? 0,
              penalty_seconds: pen.filter((p) => p.kind === "time").reduce((s, p) => s + Number(p.value ?? 0), 0),
              penalty_points: pen.filter((p) => p.kind === "points").reduce((s, p) => s + Number(p.value ?? 0), 0),
              penalties: pen.map((p) => ({ kind: p.kind, value: num(p.value), reason: p.reason })),
            };
          });
      return {
        event_id: e.id, round: e.round, title: e.title, type: e.race_type,
        qualifying: q.map((x) => ({
          driver_id: x.profile_id, team_id: pById.get(x.profile_id)?.team_id ?? null, position: x.position,
          lap_ms: x.lap_ms, gap_to_pole_ms: x.lap_ms != null && pole != null ? x.lap_ms - pole : null,
        })),
        race,
      };
    });
  }

  if (want("standings")) {
    const drv = new Map<string, { points: number; team_id: string | null; wins: number; podiums: number; best: number | null }>();
    for (const id of seasonDriverIds) drv.set(id, { points: 0, team_id: season.is_current ? pById.get(id)?.team_id ?? null : null, wins: 0, podiums: 0, best: null });
    for (const r of rows) {
      const c = drv.get(r.profile_id) ?? { points: 0, team_id: null, wins: 0, podiums: 0, best: null };
      c.points += r.points; c.team_id = r.team_id ?? c.team_id;
      if (r.status === "finished" && r.finish_position === 1) c.wins++;
      if (r.status === "finished" && (r.finish_position ?? 99) <= 3) c.podiums++;
      if (r.status === "finished" && r.finish_position != null && (c.best == null || r.finish_position < c.best)) c.best = r.finish_position;
      drv.set(r.profile_id, c);
    }
    const cons = await must<any[]>(db.from("constructors_standings").select("*").eq("season_id", season.id));
    const sortStand = <T extends { points: number; wins: number; best: number | null }>(a: T, b: T) =>
      b.points - a.points || b.wins - a.wins || (a.best ?? 999) - (b.best ?? 999);
    data.standings = [{
      kind: "drivers",
      rows: [...drv.entries()].map(([id, c]) => ({ driver_id: id, team_id: c.team_id, points: c.points, wins: c.wins, podiums: c.podiums, best: c.best }))
        .sort(sortStand).map(({ best, ...r }, i) => ({ position: i + 1, ...r, best_finish: best })),
    }, {
      kind: "constructors",
      rows: [...cons, ...activeTeams.filter((t) => !cons.some((c) => c.team_id === t.id)).map((t) => ({ team_id: t.id }))].map((c: any) => ({ team_id: c.team_id, points: Number(c.total_points ?? Number(c.sprint_points ?? 0) + Number(c.endurance_points ?? 0)),
        sprint_points: Number(c.sprint_points ?? 0), endurance_points: Number(c.endurance_points ?? 0), wins: Number(c.wins ?? 0), best: null as number | null }))
        .sort(sortStand).map(({ best: _b, ...r }, i) => ({ position: i + 1, ...r })),
    }];
  }

  if (want("news")) {
    // новости общие для лиги — отдаются один раз, без привязки к сезону
    const news = await must<any[]>(db.from("news").select("id, title, body, cover_url, author_id, published_at")
      .lte("published_at", new Date().toISOString()).order("published_at", { ascending: false }).limit(table === "news" ? 100 : 20));
    data.news = news.map((n) => ({ id: n.id, title: n.title, body: n.body, cover_url: abs(n.cover_url), author: n.author_id ? name(pById.get(n.author_id) ?? { username: null }) : null, published_at: n.published_at, url: `${site}/news/` }));
  }

  if (want("press")) {
    const press = await must<any[]>(db.from("team_press").select("id, team_id, title, body, cover_url, created_at").order("created_at", { ascending: false }).limit(table === "press" ? 100 : 20));
    data.press = press.map((p) => ({ id: p.id, team_id: p.team_id, title: p.title, body: p.body, cover_url: abs(p.cover_url), published_at: p.created_at }));
  }

  return { data, season };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "GET") return fail(405, "method_not_allowed", "API работает только на чтение: используйте GET.");
  const u = new URL(req.url);
  const table = (u.searchParams.get("table") ?? "all") as Table;
  if (!TABLES.includes(table)) return fail(400, "bad_table", `Неизвестный table. Допустимо: ${TABLES.join(", ")}.`);
  try {
    const r = await build(table, u.searchParams.get("season"));
    if ("error" in r) return r.error;
    return out({
      ok: true,
      meta: { league: "IMF GT3", api_version: VERSION, generated_at: new Date().toISOString(), table,
        season: { id: r.season.id, number: r.season.number, name: r.season.name } },
      ...r.data,
    });
  } catch (e) {
    return fail(500, "internal", (e as Error).message);
  }
});
