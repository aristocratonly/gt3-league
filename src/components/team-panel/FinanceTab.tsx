"use client";

import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { Contract } from "@/lib/types";
import { driverName } from "@/lib/name";
import { fmtDate } from "@/lib/format";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { eur, goalLabel, TX_KIND, type Sponsor, type SponsorGoal, type TeamTx } from "@/lib/economy";
import { Empty, Loading } from "@/components/ui";
import { SponsorBadge } from "@/components/SponsorBadge";
import { btn, btnGhost, input } from "@/components/admin/common";
import { Section, type TeamCtx } from "./shared";

type S = Sponsor & { sponsor_goals: SponsorGoal[] };

/** Финансы команды: баланс, спонсоры, зарплаты, история операций. */
export function FinanceTab({ ctx }: { ctx: TeamCtx }) {
  const { team, season, canEdit } = ctx;
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const { data, error, reload } = useQuery(async () => {
    if (!season) return null;
    const [tx, sponsors, signed, contracts] = await Promise.all([
      must(supabase.from("team_transactions").select("*").eq("team_id", team.id).eq("season_id", season.id).order("created_at", { ascending: false })),
      must(supabase.from("sponsors").select("*, sponsor_goals(*)").eq("is_active", true).order("name")),
      must(supabase.from("team_sponsors").select("sponsor_id").eq("team_id", team.id).eq("season_id", season.id)),
      must(supabase.from("contracts").select("*, profiles!contracts_profile_id_fkey(*)").eq("team_id", team.id).eq("status", "active")),
    ]);
    return {
      tx: tx as TeamTx[], sponsors: sponsors as S[], signed: new Set((signed as { sponsor_id: string }[]).map((x) => x.sponsor_id)),
      contracts: contracts as (Contract & { salary: number; profiles: Profile })[],
    };
  }, [team.id, season?.id]);

  if (!season) return <Empty>Нет сезона</Empty>;
  if (error) return <Empty>Ошибка: {error}. Примените миграцию 0010.</Empty>;
  if (!data) return <Loading />;

  const balance = data.tx.reduce((s, x) => s + Number(x.amount), 0);
  const income = data.tx.filter((x) => x.amount > 0 && x.kind !== "start").reduce((s, x) => s + Number(x.amount), 0);
  const spent = -data.tx.filter((x) => x.amount < 0).reduce((s, x) => s + Number(x.amount), 0);
  const perRace = data.contracts.reduce((s, c) => s + Number(c.salary), 0);
  const maxSp = (season as { max_sponsors?: number }).max_sponsors ?? 2;
  const mine = data.sponsors.filter((s) => data.signed.has(s.id));
  const others = data.sponsors.filter((s) => !data.signed.has(s.id));

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try { await fn(); setMsg({ ok: true, t: ok }); reload(); } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
  };

  const sponsorCard = (s: S, signed: boolean) => (
    <div key={s.id} className={`flex flex-col rounded-2xl border p-5 ${signed ? "border-emerald-500/30 bg-emerald-500/[0.04]" : "border-white/10 bg-white/[0.03]"}`}>
      <div className="flex items-center gap-3">
        <SponsorBadge s={s} size={44} />
        <div className="min-w-0"><div className="truncate font-black">{s.name}</div>{s.description && <div className="truncate text-xs text-white/45">{s.description}</div>}</div>
      </div>
      <ul className="my-4 flex-1 space-y-1.5 text-sm">
        {s.sponsor_goals.map((g) => (
          <li key={g.id} className="flex items-center justify-between gap-2">
            <span className="text-white/70">{goalLabel(g)}{g.race_type && <span className="text-white/35"> · {g.race_type === "sprint" ? "спринт" : "выносл."}</span>}</span>
            <b className="text-emerald-400">{eur(g.reward, true)}</b>
          </li>
        ))}
      </ul>
      {canEdit && (signed
        ? <button className={btnGhost} onClick={() => confirm(`Расторгнуть контракт с ${s.name}?`) && act(() => rpc("drop_sponsor", { t: team.id, sp: s.id }), "Контракт расторгнут")}>Расторгнуть</button>
        : <button className={btn} disabled={mine.length >= maxSp} onClick={() => act(() => rpc("sign_sponsor", { t: team.id, sp: s.id }), `${s.name} — контракт подписан`)}>Подписать</button>)}
    </div>
  );

  const list = data.tx.filter((x) => filter === "all" || x.kind === filter);

  return (
    <div>
      <div className="mb-8 grid gap-3 sm:grid-cols-4">
        <div className={`rounded-2xl border p-5 sm:col-span-2 ${balance < 0 ? "border-red-500/40 bg-red-500/10" : "border-white/10 bg-gradient-to-br from-emerald-500/10 to-transparent"}`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-white/50">Бюджет · {season.name}</div>
          <div className={`mt-1 text-5xl font-black tracking-tight ${balance < 0 ? "text-red-400" : ""}`}>{eur(balance)}</div>
          {balance < 0 && <div className="mt-1 text-sm text-red-300">Бюджет в минусе</div>}
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5"><div className="text-[11px] font-bold uppercase text-white/50">Заработано</div><div className="mt-1 text-2xl font-black text-emerald-400">{eur(income, true)}</div></div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5"><div className="text-[11px] font-bold uppercase text-white/50">Потрачено</div><div className="mt-1 text-2xl font-black text-red-400">{eur(-spent)}</div></div>
      </div>
      {msg && <p className={`mb-4 text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</p>}

      <Section title={`Спонсоры · ${mine.length} / ${maxSp}`}>
        {mine.length > 0 && <div className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{mine.map((s) => sponsorCard(s, true))}</div>}
        {mine.length < maxSp && (
          <>
            <p className="mb-3 text-sm text-white/50">{canEdit ? "Выберите спонсоров. Если пилот или экипаж выполнит задание на этапе — команда получит выплату." : "Свободные спонсоры"}</p>
            {others.length === 0 ? <Empty>Нет доступных спонсоров</Empty> : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{others.map((s) => sponsorCard(s, false))}</div>}
          </>
        )}
      </Section>

      <Section title="Зарплаты пилотов" right={<span className="text-sm text-white/50">{eur(-perRace)} за этап</span>}>
        {data.contracts.length === 0 ? <Empty>Нет пилотов с контрактом</Empty> : (
          <div className="divide-y divide-white/5 rounded-xl border border-white/10">
            {data.contracts.map((c) => <SalaryRow key={c.id} c={c} canEdit={canEdit} onSave={(v) => act(() => rpc("set_contract_salary", { c_id: c.id, s: v }), "Зарплата сохранена")} />)}
          </div>
        )}
        <p className="mt-2 text-xs text-white/35">Списывается после каждого этапа, на котором пилот вышел на старт, включая сход; за неявку не платится. Потолок по регламенту: 6 000 € одному пилоту и 12 000 € всей команде за этап.</p>
      </Section>

      <Section title="Операции" right={
        <select className={`${input} w-48`} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">Все</option>
          {Object.entries(TX_KIND).map(([k, v]) => <option key={k} value={k}>{v.icon} {v.label}</option>)}
        </select>
      }>
        {list.length === 0 ? <Empty>Операций нет</Empty> : (
          <div className="divide-y divide-white/5 rounded-xl border border-white/10">
            {list.map((x) => (
              <div key={x.id} className="flex items-center gap-4 px-4 py-3 text-sm">
                <span className="w-6 text-center text-lg">{TX_KIND[x.kind]?.icon}</span>
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{x.note ?? TX_KIND[x.kind]?.label}</span><span className="text-xs text-white/40">{TX_KIND[x.kind]?.label} · {fmtDate(x.created_at)}</span></span>
                <span className={`font-mono font-bold ${x.amount >= 0 ? "text-emerald-400" : "text-red-400"}`}>{eur(x.amount, true)}</span>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

function SalaryRow({ c, canEdit, onSave }: { c: Contract & { salary: number; profiles: Profile }; canEdit: boolean; onSave: (v: number) => void }) {
  const [v, setV] = useState(String(Number(c.salary)));
  return (
    <div className="flex items-center gap-4 px-4 py-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={c.profiles.avatar_url ?? undefined} alt="" className="h-8 w-8 rounded-full bg-white/10" />
      <span className="flex-1 font-semibold">{driverName(c.profiles)}<span className="ml-2 text-xs text-white/40">{c.role === "reserve" ? "резерв" : "основной"}</span></span>
      {canEdit ? (
        <>
          <input className={`${input} w-32 text-right`} value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ""))} />
          <span className="text-sm text-white/40">€ / этап</span>
          <button className={btnGhost} disabled={Number(v) === Number(c.salary)} onClick={() => onSave(Number(v))}>OK</button>
        </>
      ) : <b>{eur(c.salary)} / этап</b>}
    </div>
  );
}
