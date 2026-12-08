"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Season, Team } from "@/lib/types";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { eur, GOAL_KINDS, goalLabel, type GoalKind, type Sponsor, type SponsorGoal } from "@/lib/economy";
import { Empty, Loading } from "@/components/ui";
import { SponsorBadge } from "@/components/SponsorBadge";
import { TeamEmblem } from "@/components/TeamEmblem";
import { btn, btnGhost, Drawer, Field, input } from "./common";

type S = Sponsor & { sponsor_goals: SponsorGoal[] };
const parseList = (s: string) => s.split(/[,\s]+/).map((x) => Number(x.replace(/\D/g, ""))).filter((n) => n > 0);

export function EconomyAdmin() {
  const { data, error, reload } = useQuery(async () => {
    const seasons = await must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })) as Season[];
    const season = seasons.find((s) => s.is_active) ?? seasons[0] ?? null;
    const [teams, balances, sponsors, signed] = await Promise.all([
      must(supabase.from("teams").select("*").eq("status", "active").order("name")),
      season ? must(supabase.from("team_balances").select("*").eq("season_id", season.id)) : [],
      must(supabase.from("sponsors").select("*, sponsor_goals(*)").order("name")),
      season ? must(supabase.from("team_sponsors").select("team_id, sponsor_id").eq("season_id", season.id)) : [],
    ]);
    return {
      season, teams: teams as Team[], sponsors: sponsors as S[],
      balances: new Map((balances as { team_id: string; balance: number; income: number; spent: number }[]).map((b) => [b.team_id, b])),
      signed: signed as { team_id: string; sponsor_id: string }[],
    };
  });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [editSp, setEditSp] = useState<S | "new" | null>(null);
  const [adj, setAdj] = useState<Team | null>(null);

  if (error) return <Empty>Ошибка: {error}. Примените миграцию 0010.</Empty>;
  if (!data) return <Loading />;
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try { await fn(); setMsg({ ok: true, t: ok }); reload(); } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
  };

  return (
    <div className="space-y-10">
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</p>}

      {data.season && <SeasonSettings season={data.season} onSave={(patch) => act(() => must(supabase.from("seasons").update(patch).eq("id", data.season!.id)), "Настройки сезона сохранены")}
        onGrant={() => act(async () => { const n = await rpc<number>("grant_start_budgets", { s: data.season!.id }); if (!n) throw new Error("Все команды уже получили стартовый бюджет"); }, "Стартовый бюджет начислен")} />}

      <section>
        <h3 className="mb-3 text-lg font-black uppercase">Бюджеты команд</h3>
        <div className="divide-y divide-white/5 rounded-xl border border-white/10">
          {data.teams.map((t) => {
            const b = data.balances.get(t.id);
            const sp = data.signed.filter((x) => x.team_id === t.id).map((x) => data.sponsors.find((s) => s.id === x.sponsor_id)).filter(Boolean) as S[];
            return (
              <div key={t.id} className="flex flex-wrap items-center gap-4 px-4 py-3">
                <TeamEmblem team={t} size={32} />
                <span className="w-44 font-bold">{t.name}</span>
                <span className="flex gap-1">{sp.map((s) => <span key={s.id} title={s.name}><SponsorBadge s={s} size={24} /></span>)}</span>
                <span className="ml-auto text-xs text-white/40">+{eur(b?.income)} / −{eur(b?.spent)}</span>
                <span className={`w-32 text-right font-black ${Number(b?.balance ?? 0) < 0 ? "text-red-400" : ""}`}>{b ? eur(b.balance) : "—"}</span>
                <button className={btnGhost} onClick={() => setAdj(t)}>± Изменить</button>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-lg font-black uppercase">Спонсоры</h3>
          <button className={btn} onClick={() => setEditSp("new")}>+ Спонсор</button>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {data.sponsors.map((s) => (
            <button key={s.id} onClick={() => setEditSp(s)} className={`flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left hover:border-white/25 ${s.is_active ? "" : "opacity-50"}`}>
              <SponsorBadge s={s} />
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{s.name}{!s.is_active && " · скрыт"}</span>
                <span className="block text-xs text-white/50">{s.sponsor_goals.map((g) => `${goalLabel(g)} ${eur(g.reward, true)}`).join(" · ") || "Нет заданий"}</span>
                <span className="mt-1 block text-xs text-white/35">Команд: {data.signed.filter((x) => x.sponsor_id === s.id).length}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      {editSp && <SponsorEditor sp={editSp === "new" ? null : editSp} onClose={() => setEditSp(null)} onSaved={() => { setEditSp(null); reload(); }} />}
      {adj && (
        <Drawer title={`Баланс: ${adj.name}`} onClose={() => setAdj(null)}>
          <AdjustForm onSubmit={(amount, note) => act(async () => { await rpc("admin_adjust_balance", { t: adj.id, amount, note }); setAdj(null); }, "Операция проведена")} />
        </Drawer>
      )}
    </div>
  );
}

function SeasonSettings({ season, onSave, onGrant }: { season: Season; onSave: (p: Partial<Season>) => void; onGrant: () => void }) {
  const [f, setF] = useState({
    start_budget: String(season.start_budget ?? 100000), entry_fee: String(season.entry_fee ?? 0), max_sponsors: String(season.max_sponsors ?? 2),
    prize: (season.prize_table ?? []).join(", "), prizeE: (season.prize_table_endurance ?? []).join(", "),
  });
  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
      <h3 className="mb-4 text-lg font-black uppercase">Сезон «{season.name}»</h3>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Стартовый бюджет, €"><input className={input} value={f.start_budget} onChange={(e) => setF({ ...f, start_budget: e.target.value.replace(/\D/g, "") })} /></Field>
        <Field label="Взнос за машину на этап, €"><input className={input} value={f.entry_fee} onChange={(e) => setF({ ...f, entry_fee: e.target.value.replace(/\D/g, "") })} /></Field>
        <Field label="Спонсоров на команду"><input className={input} value={f.max_sponsors} onChange={(e) => setF({ ...f, max_sponsors: e.target.value.replace(/\D/g, "") })} /></Field>
        <div className="sm:col-span-3"><Field label="Призовые спринта по местам, € (через запятую: P1, P2, …)"><input className={input} value={f.prize} onChange={(e) => setF({ ...f, prize: e.target.value })} /></Field></div>
        <div className="sm:col-span-3"><Field label="Призовые выносливости по местам, €"><input className={input} value={f.prizeE} onChange={(e) => setF({ ...f, prizeE: e.target.value })} /></Field></div>
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <button className={btn} onClick={() => onSave({ start_budget: Number(f.start_budget), entry_fee: Number(f.entry_fee), max_sponsors: Number(f.max_sponsors) || 1, prize_table: parseList(f.prize), prize_table_endurance: parseList(f.prizeE) })}>Сохранить</button>
        <button className={btnGhost} onClick={() => confirm("Начислить стартовый бюджет командам, которые его ещё не получили?") && onGrant()}>Начислить стартовый бюджет</button>
      </div>
      <p className="mt-2 text-xs text-white/35">Изменения влияют на следующие публикации результатов. Уже начисленное за прошлые этапы пересчитается, только если опубликовать результаты этапа заново.</p>
    </section>
  );
}

function AdjustForm({ onSubmit }: { onSubmit: (amount: number, note: string) => void }) {
  const [sign, setSign] = useState<1 | -1>(1);
  const [amt, setAmt] = useState("");
  const [note, setNote] = useState("");
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button className={sign === 1 ? btn : btnGhost} onClick={() => setSign(1)}>+ Начислить</button>
        <button className={sign === -1 ? btn : btnGhost} onClick={() => setSign(-1)}>− Списать</button>
      </div>
      <Field label="Сумма, €"><input className={input} value={amt} onChange={(e) => setAmt(e.target.value.replace(/\D/g, ""))} /></Field>
      <Field label="Причина (увидят все)"><input className={input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Компенсация за технический сбой сервера" /></Field>
      <button className={btn} disabled={!Number(amt) || !note.trim()} onClick={() => onSubmit(sign * Number(amt), note)}>Провести</button>
    </div>
  );
}

function SponsorEditor({ sp, onClose, onSaved }: { sp: S | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: sp?.name ?? "", description: sp?.description ?? "", logo_url: sp?.logo_url ?? "", color: sp?.color ?? "#ffffff", is_active: sp?.is_active ?? true });
  const [goals, setGoals] = useState<{ kind: GoalKind; param: string; reward: string; race_type: string }[]>(
    sp?.sponsor_goals.map((g) => ({ kind: g.kind, param: g.param != null ? String(g.param) : "", reward: String(g.reward), race_type: g.race_type ?? "" })) ?? [{ kind: "finish_top", param: "5", reward: "5000", race_type: "" }]);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    setErr(null);
    try {
      const row = { name: f.name.trim(), description: f.description.trim() || null, logo_url: f.logo_url.trim() || null, color: f.color, is_active: f.is_active };
      let id = sp?.id;
      if (id) await must(supabase.from("sponsors").update(row).eq("id", id));
      else id = ((await must(supabase.from("sponsors").insert(row).select("id"))) as { id: string }[])[0].id;
      await must(supabase.from("sponsor_goals").delete().eq("sponsor_id", id));
      const rows = goals.filter((g) => Number(g.reward) > 0).map((g) => ({ sponsor_id: id, kind: g.kind, param: g.param ? Number(g.param) : null, reward: Number(g.reward), race_type: g.race_type || null }));
      if (rows.length) await must(supabase.from("sponsor_goals").insert(rows));
      onSaved();
    } catch (e) { setErr((e as Error).message); }
  };
  const remove = async () => {
    if (!sp || !confirm(`Удалить спонсора ${sp.name}? Команды потеряют контракт с ним.`)) return;
    const { error } = await supabase.from("sponsors").delete().eq("id", sp.id);
    if (error) setErr(error.message); else onSaved();
  };

  return (
    <Drawer title={sp ? sp.name : "Новый спонсор"} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center gap-3"><SponsorBadge s={f} size={56} /><span className="text-sm text-white/45">Предпросмотр значка</span></div>
        <Field label="Название"><input className={input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Описание"><input className={input} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <Field label="Логотип (ссылка, необязательно)"><input className={input} value={f.logo_url} onChange={(e) => setF({ ...f, logo_url: e.target.value })} placeholder="https://…" /></Field>
          <Field label="Цвет"><input type="color" className="h-10 w-full cursor-pointer rounded-lg bg-transparent" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Доступен командам</label>

        <div>
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-white/50">Задания и выплаты</div>
          <div className="space-y-2">
            {goals.map((g, i) => {
              const k = GOAL_KINDS.find((x) => x.key === g.kind);
              const set = (p: Partial<typeof g>) => setGoals(goals.map((x, j) => (j === i ? { ...x, ...p } : x)));
              return (
                <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-white/[0.03] p-2">
                  <select className={`${input} w-52`} value={g.kind} onChange={(e) => set({ kind: e.target.value as GoalKind })}>{GOAL_KINDS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
                  {k?.param && <input className={`${input} w-16`} placeholder="N" value={g.param} onChange={(e) => set({ param: e.target.value.replace(/\D/g, "") })} />}
                  <select className={`${input} w-32`} value={g.race_type} onChange={(e) => set({ race_type: e.target.value })}><option value="">Любые гонки</option><option value="sprint">Спринт</option><option value="endurance">Выносливость</option></select>
                  <input className={`${input} w-28`} value={g.reward} onChange={(e) => set({ reward: e.target.value.replace(/\D/g, "") })} /><span className="text-sm text-white/40">€</span>
                  <button className="ml-auto px-2 text-white/40 hover:text-red-400" onClick={() => setGoals(goals.filter((_, j) => j !== i))}>✕</button>
                </div>
              );
            })}
          </div>
          <button className="mt-2 text-sm text-white/50 hover:text-white" onClick={() => setGoals([...goals, { kind: "finish", param: "", reward: "3000", race_type: "" }])}>+ Задание</button>
        </div>

        <div className="flex items-center gap-3 border-t border-white/10 pt-4">
          <button className={btn} disabled={!f.name.trim()} onClick={save}>Сохранить</button>
          {sp && <button className={`${btnGhost} text-red-400`} onClick={remove}>Удалить</button>}
          {err && <span className="text-sm text-red-400">{err}</span>}
        </div>
      </div>
    </Drawer>
  );
}
