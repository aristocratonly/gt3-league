"use client";

import { driverName } from "@/lib/name";

import { useMemo, useState } from "react";
import { supabase, ROLE_LABELS, ROLE_ORDER, type License, type Profile, type Role } from "@/lib/supabase";
import type { Team } from "@/lib/types";
import { countries } from "@/lib/countries";
import { flag } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { Empty, LICENSE_LABEL, LicenseBadge, Loading } from "@/components/ui";
import { Drawer, Field, btn, btnGhost, input, logAction } from "./common";

const ATTRS = [["pace", "Темп"], ["racecraft", "Гонка"], ["consistency", "Стабильность"], ["clean", "Чистота"], ["overtaking", "Обгоны"], ["experience", "Опыт"], ["ovr", "OVR"]] as const;

export function DriversAdmin() {
  const { data, error, reload } = useQuery(async () => {
    const [profiles, teams] = await Promise.all([
      must(supabase.from("profiles").select("*").order("created_at", { ascending: false })),
      must(supabase.from("teams").select("*").order("name")),
    ]);
    return { profiles: profiles as Profile[], teams: teams as Team[] };
  });
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Profile | null>(null);

  const rows = useMemo(() => (data?.profiles ?? []).filter((p) =>
    !q || `${p.display_name} ${p.username} ${p.race_number ?? ""}`.toLowerCase().includes(q.toLowerCase())), [data, q]);

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;
  const teamName = (id: string | null) => data.teams.find((t) => t.id === id)?.name ?? "—";

  return (
    <>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск" className={`${input} mb-4 max-w-sm`} />
      <div className="overflow-x-auto"><table className="w-full text-sm">
        <thead className="text-left text-xs uppercase text-white/40">
          <tr><th className="py-2">Пилот</th><th>№</th><th>Лицензия</th><th>Роли</th><th>Команда</th><th>SR</th><th>Рейтинг</th><th></th></tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id} className={`border-t border-white/5 hover:bg-white/5 ${p.is_banned ? "opacity-40" : ""}`}>
              <td className="py-2">
                <div className="flex items-center gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.avatar_url ?? undefined} alt="" className="h-7 w-7 rounded-full bg-white/10" />
                  <div>
                    <div className="font-semibold">{flag(p.country)} {driverName(p)} {p.is_banned && <span className="text-red-500">БАН</span>}</div>
                    <div className="text-xs text-white/40">@{p.username}{!p.onboarded && " · анкета не заполнена"}</div>
                  </div>
                </div>
              </td>
              <td>{p.race_number ?? "—"}</td>
              <td><LicenseBadge license={p.license} /></td>
              <td className="text-xs text-white/60">{ROLE_ORDER.filter((r) => p.roles?.includes(r)).map((r) => ROLE_LABELS[r]).join(", ")}</td>
              <td className="text-white/60">{teamName(p.team_id)}</td>
              <td>{Number(p.safety_rating).toFixed(2)}</td>
              <td>{p.rating}</td>
              <td className="text-right"><button onClick={() => setEditing(p)} className="text-red-500 hover:underline">Изменить</button></td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {editing && <DriverEditor p={editing} teams={data.teams} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}

function DriverEditor({ p, teams, onClose, onSaved }: { p: Profile; teams: Team[]; onClose: () => void; onSaved: () => void }) {
  const { hasRole } = useAuth();
  const isAdmin = hasRole("admin");
  const [f, setF] = useState({
    first_name: p.first_name ?? "", last_name: p.last_name ?? "", race_number: String(p.race_number ?? ""),
    country: p.country ?? "", license: p.license, team_id: p.team_id ?? "", roles: p.roles ?? ["driver"],
    safety_rating: String(p.safety_rating), rating: String(p.rating), is_banned: !!p.is_banned,
    personality: p.personality ?? "", overrides: Object.fromEntries(ATTRS.map(([k]) => [k, p.stat_overrides?.[k]?.toString() ?? ""])),
  });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const toggleRole = (r: Role) => set("roles", f.roles.includes(r) ? f.roles.filter((x) => x !== r) : [...f.roles, r]);

  const save = async () => {
    setBusy(true); setErr(null);
    const overrides = Object.fromEntries(Object.entries(f.overrides).filter(([, v]) => v !== "").map(([k, v]) => [k, Number(v)]));
    const patch: Record<string, unknown> = {
      first_name: f.first_name || null, last_name: f.last_name || null,
      display_name: [f.first_name, f.last_name].filter(Boolean).join(" ") || p.display_name,
      race_number: f.race_number ? Number(f.race_number) : null, country: f.country || null,
      personality: f.personality || null, is_banned: f.is_banned,
    };
    if (isAdmin) Object.assign(patch, {
      license: f.license, roles: f.roles.length ? f.roles : ["driver"],
      safety_rating: Number(f.safety_rating), rating: Number(f.rating), stat_overrides: overrides,
    });
    const { error } = await supabase.from("profiles").update(patch).eq("id", p.id);
    setBusy(false);
    if (error) return setErr(error.code === "23505" ? "Этот номер уже занят." : error.message);
    await logAction("profile.update", p.id, patch);
    onSaved();
  };

  return (
    <Drawer title={driverName(p)} onClose={onClose}>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Имя"><input className={input} value={f.first_name} onChange={(e) => set("first_name", e.target.value)} /></Field>
          <Field label="Фамилия"><input className={input} value={f.last_name} onChange={(e) => set("last_name", e.target.value)} /></Field>
          <Field label="Номер"><input className={input} value={f.race_number} onChange={(e) => set("race_number", e.target.value.replace(/\D/g, "").slice(0, 3))} /></Field>
          <Field label="Национальность">
            <select className={input} value={f.country} onChange={(e) => set("country", e.target.value)}>
              <option value="">—</option>
              {countries().map((c) => <option key={c.code} value={c.code}>{flag(c.code)} {c.name}</option>)}
            </select>
          </Field>
        </div>

        <fieldset disabled={!isAdmin} className="space-y-5">
          {!isAdmin && <p className="text-xs text-amber-400">Лицензию, роли, команду и рейтинги меняет только администратор.</p>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Лицензия">
              <select className={input} value={f.license} onChange={(e) => set("license", e.target.value as License)}>
                {(Object.keys(LICENSE_LABEL) as License[]).map((l) => <option key={l} value={l}>{LICENSE_LABEL[l]}</option>)}
              </select>
            </Field>
            <Field label="Команда">
              <div className={`${input} opacity-60`} title="Состав меняется через контракты в кабинете команды">
                {teams.find((t) => t.id === f.team_id)?.name ?? "Без команды"}
              </div>
            </Field>
            <Field label="Safety Rating"><input className={input} type="number" step="0.01" min="0" max="4.99" value={f.safety_rating} onChange={(e) => set("safety_rating", e.target.value)} /></Field>
            <Field label="Рейтинг"><input className={input} type="number" value={f.rating} onChange={(e) => set("rating", e.target.value)} /></Field>
          </div>
          <Field label="Роли">
            <div className="flex flex-wrap gap-2">
              {ROLE_ORDER.map((r) => (
                <button type="button" key={r} onClick={() => toggleRole(r)}
                  className={`rounded-full border px-3 py-1 text-xs ${f.roles.includes(r) ? "border-red-600 bg-red-600 font-bold" : "border-white/15"}`}>
                  {ROLE_LABELS[r]}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Характеристики карточки (пусто = считать автоматически)">
            <div className="grid grid-cols-4 gap-2">
              {ATTRS.map(([k, l]) => (
                <div key={k}>
                  <div className="text-[10px] uppercase text-white/40">{l}</div>
                  <input className={input} value={f.overrides[k]} placeholder="авто"
                    onChange={(e) => set("overrides", { ...f.overrides, [k]: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
                </div>
              ))}
            </div>
          </Field>
        </fieldset>

        <Field label="О себе">
          <textarea className={input} rows={3} value={f.personality} onChange={(e) => set("personality", e.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.is_banned} onChange={(e) => set("is_banned", e.target.checked)} /> Заблокирован в лиге
        </label>

        {err && <p className="text-sm text-red-400">{err}</p>}
        <div className="flex gap-3">
          <button className={btn} onClick={save} disabled={busy}>{busy ? "Сохраняем…" : "Сохранить"}</button>
          <button className={btnGhost} onClick={onClose}>Отмена</button>
        </div>
      </div>
    </Drawer>
  );
}
