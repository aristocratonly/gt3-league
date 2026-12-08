"use client";

import { TransferBanner } from "@/components/TransferBanner";

import Link from "next/link";
import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { Contract } from "@/lib/types";
import { driverName } from "@/lib/name";
import { fmtDate } from "@/lib/format";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { Empty, LicenseBadge, Loading } from "@/components/ui";
import { Field, btn, btnGhost, input } from "@/components/admin/common";
import { ROLE_RU, ReadOnlyNote, Section, fromIsoDate, toIsoDate, type TeamCtx } from "./shared";

type Row = Contract & { profiles: Profile };

export function RosterTab({ ctx }: { ctx: TeamCtx }) {
  const { team, canEdit, isOwner, me } = ctx;
  const [err, setErr] = useState<string | null>(null);
  const { data, error, reload } = useQuery(async () => {
    const [contracts, free] = await Promise.all([
      must(supabase.from("contracts").select("*, profiles!contracts_profile_id_fkey(*)").eq("team_id", team.id).eq("status", "active").order("starts_at")),
      must(supabase.from("profiles").select("id, username, display_name, first_name, last_name, race_number, license, team_id").eq("onboarded", true).eq("is_banned", false).order("display_name")),
    ]);
    return { contracts: contracts as Row[], drivers: free as Profile[] };
  }, [team.id]);

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;

  const run = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try { await fn(); reload(); } catch (e) { setErr((e as Error).message); }
  };
  const ownerHasContract = data.contracts.some((c) => c.profile_id === me.id);
  const slots = team.max_drivers ?? 4;

  return (
    <>
      <TransferBanner link />
      {!canEdit && <ReadOnlyNote />}
      {err && <p className="mb-4 text-sm text-red-400">{err}</p>}

      <Section title={`Состав · ${data.contracts.length} / ${slots}`}
        right={isOwner && !ownerHasContract && !me.team_id && (
          <button className={btnGhost} onClick={() => run(() => rpc("invite_driver", { t: team.id, driver: me.id, role: "driver", can_leave: true }))}>
            Выступать за свою команду
          </button>
        )}>
        {data.contracts.length === 0 ? <Empty>Контрактов пока нет — пригласите пилотов ниже</Empty> : (
          <div className="space-y-2">
            {data.contracts.map((c) => <ContractRow key={c.id} c={c} canEdit={canEdit} onChange={reload} onError={setErr} />)}
          </div>
        )}
      </Section>

      {canEdit && <InviteForm ctx={ctx} drivers={data.drivers.filter((d) => d.id !== me.id && !data.contracts.some((c) => c.profile_id === d.id))}
        full={data.contracts.length >= slots} onDone={reload} />}
    </>
  );
}

function ContractRow({ c, canEdit, onChange, onError }: { c: Row; canEdit: boolean; onChange: () => void; onError: (e: string | null) => void }) {
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ role: c.role, can_leave: c.can_leave, ends_at: toIsoDate(c.ends_at) });
  const p = c.profiles;

  const save = async () => {
    onError(null);
    try { await rpc("update_contract", { c_id: c.id, new_role: f.role, new_can_leave: f.can_leave, new_ends_at: fromIsoDate(f.ends_at) }); setEdit(false); onChange(); }
    catch (e) { onError((e as Error).message); }
  };
  const release = async () => {
    if (!confirm(`Расторгнуть контракт с ${driverName(p)}? Пилот станет свободным агентом.`)) return;
    onError(null);
    try { await rpc("release_driver", { c_id: c.id }); onChange(); } catch (e) { onError((e as Error).message); }
  };

  return (
    <div className="rounded-xl border border-white/10 p-4">
      <div className="flex flex-wrap items-center gap-4">
        <span className="w-12 text-2xl font-black text-white/30">#{p.race_number ?? "—"}</span>
        <Link href={`/drivers/view/?id=${p.id}`} className="font-bold hover:text-red-500">{driverName(p)}</Link>
        <LicenseBadge license={p.license} />
        <span className="rounded bg-white/5 px-2 py-0.5 text-xs uppercase text-white/60">{ROLE_RU[c.role]}</span>
        <span className={`text-xs ${c.can_leave ? "text-emerald-400" : "text-amber-400"}`}>{c.can_leave ? "Может уйти сам" : "Без права ухода"}</span>
        <span className="text-xs text-white/40">с {fmtDate(c.starts_at)} · {c.ends_at ? `до ${fmtDate(c.ends_at)}` : "бессрочно"}</span>
        {canEdit && !edit && (
          <div className="ml-auto flex gap-3 text-sm">
            <button className="text-white/60 hover:text-white" onClick={() => setEdit(true)}>Условия</button>
            <button className="text-red-500 hover:underline" onClick={release}>Расторгнуть</button>
          </div>
        )}
      </div>
      {edit && (
        <div className="mt-4 grid items-end gap-3 md:grid-cols-[10rem_12rem_10rem_auto_auto]">
          <Field label="Роль">
            <select className={input} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Row["role"] })}>
              <option value="driver">Основной</option><option value="reserve">Резервный</option>
            </select>
          </Field>
          <Field label="Право ухода">
            <select className={input} value={f.can_leave ? "1" : "0"} onChange={(e) => setF({ ...f, can_leave: e.target.value === "1" })}>
              <option value="0">Нет</option><option value="1">Да</option>
            </select>
          </Field>
          <Field label="До (пусто — бессрочно)"><input type="date" className={input} value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} /></Field>
          <button className={btn} onClick={save}>Сохранить</button>
          <button className={btnGhost} onClick={() => setEdit(false)}>Отмена</button>
        </div>
      )}
    </div>
  );
}

function InviteForm({ ctx, drivers, full, onDone }: { ctx: TeamCtx; drivers: Profile[]; full: boolean; onDone: () => void }) {
  const [q, setQ] = useState("");
  const [f, setF] = useState({ driver: "", role: "driver", can_leave: false, ends_at: "", msg: "" });
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const list = drivers.filter((d) => !q || `${driverName(d)} ${d.username} ${d.race_number ?? ""}`.toLowerCase().includes(q.toLowerCase())).slice(0, 50);

  const send = async () => {
    if (!f.driver) return setRes({ ok: false, text: "Выберите пилота" });
    try {
      await rpc("invite_driver", { t: ctx.team.id, driver: f.driver, role: f.role, can_leave: f.can_leave, ends_at: fromIsoDate(f.ends_at), msg: f.msg || null });
      setRes({ ok: true, text: "Приглашение отправлено. Пилот увидит его в своём профиле." });
      setF({ ...f, driver: "", msg: "" }); onDone();
    } catch (e) { setRes({ ok: false, text: (e as Error).message }); }
  };

  return (
    <Section title="Пригласить пилота">
      {full ? <Empty>Все места в составе заняты. Лимит меняет администратор.</Empty> : (
        <div className="space-y-3 rounded-xl border border-white/10 p-5">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Поиск"><input className={input} placeholder="Имя, ник или номер" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
            <Field label="Пилот">
              <select className={input} value={f.driver} onChange={(e) => setF({ ...f, driver: e.target.value })}>
                <option value="">— выберите —</option>
                {list.map((d) => <option key={d.id} value={d.id}>{driverName(d)} #{d.race_number ?? "—"}{d.team_id ? " (в другой команде)" : ""}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="Роль">
              <select className={input} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
                <option value="driver">Основной</option><option value="reserve">Резервный</option>
              </select>
            </Field>
            <Field label="Право ухода">
              <select className={input} value={f.can_leave ? "1" : "0"} onChange={(e) => setF({ ...f, can_leave: e.target.value === "1" })}>
                <option value="0">Нет — уйти можно только по решению владельца</option><option value="1">Да — пилот может уйти сам</option>
              </select>
            </Field>
            <Field label="Срок контракта (пусто — бессрочно)"><input type="date" className={input} value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} /></Field>
          </div>
          <Field label="Сообщение пилоту"><input className={input} value={f.msg} onChange={(e) => setF({ ...f, msg: e.target.value })} /></Field>
          <div className="flex items-center gap-4">
            <button className={btn} onClick={send}>Отправить приглашение</button>
            {res && <span className={`text-sm ${res.ok ? "text-emerald-400" : "text-red-400"}`}>{res.text}</span>}
          </div>
          <p className="text-xs text-white/40">Пилот из другой команды сможет принять приглашение, только когда освободится от текущего контракта.</p>
        </div>
      )}
    </Section>
  );
}
