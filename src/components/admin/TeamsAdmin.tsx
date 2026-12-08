"use client";

import { driverName } from "@/lib/name";

import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { Team } from "@/lib/types";
import { must, useQuery } from "@/lib/useQuery";
import { Empty, Loading } from "@/components/ui";
import { AdminTeamCabinet } from "./AdminTeamCabinet";
import { Drawer, Field, btn, btnGhost, input, logAction } from "./common";

type Draft = Partial<Team> & { name: string };

export function TeamsAdmin() {
  const { data, error, reload } = useQuery(async () => {
    const [teams, profiles] = await Promise.all([
      must(supabase.from("teams").select("*").order("name")),
      must(supabase.from("profiles").select("id, username, display_name, team_id, roles").order("display_name")),
    ]);
    return { teams: teams as Team[], profiles: profiles as Profile[] };
  });
  const [editing, setEditing] = useState<Draft | null>(null);
  const [open, setOpen] = useState<Team | null>(null);

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;
  if (open) return <AdminTeamCabinet team={open} onBack={() => setOpen(null)} />;

  return (
    <>
      <button className={`${btn} mb-6`} onClick={() => setEditing({ name: "", color_primary: "#e10600", color_secondary: "#111111" })}>+ Новая команда</button>
      {data.teams.length === 0 ? <Empty>Команд пока нет</Empty> : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.teams.map((t) => {
            const owner = data.profiles.find((p) => p.id === t.owner_id);
            const n = data.profiles.filter((p) => p.team_id === t.id).length;
            return (
              <div key={t.id} className="flex items-center gap-4 rounded-xl border border-white/10 p-4">
                <span className="h-10 w-2 rounded" style={{ background: t.color_primary }} />
                <div className="min-w-0 flex-1">
                  <div className="font-black uppercase">{t.name}</div>
                  <div className="text-xs text-white/50">{t.car_brand ?? "—"} · {n} пилотов · Владелец: {owner ? driverName(owner) : "не назначен"}</div>
                </div>
                <button onClick={() => setOpen(t)} className="rounded-full bg-white/10 px-3 py-1 text-sm font-bold hover:bg-white/20">Кабинет</button>
                <button onClick={() => setEditing(t)} className="text-sm text-white/60 hover:text-white">Изменить</button>
              </div>
            );
          })}
        </div>
      )}
      {editing && <TeamEditor draft={editing} profiles={data.profiles} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}

function TeamEditor({ draft, profiles, onClose, onSaved }: { draft: Draft; profiles: Profile[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Draft>(draft);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof Team, v: string | null) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    setErr(null);
    const row = {
      name: f.name.trim(), short_name: f.short_name || null, car_brand: f.car_brand || null,
      color_primary: f.color_primary, color_secondary: f.color_secondary, logo_url: f.logo_url || null,
      owner_id: f.owner_id || null, max_drivers: Number(f.max_drivers ?? 4) || 4,
    };
    if (!row.name) return setErr("Укажите название");
    const res = f.id
      ? await supabase.from("teams").update(row).eq("id", f.id).select().single()
      : await supabase.from("teams").insert(row).select().single();
    if (res.error) return setErr(res.error.code === "23505" ? (res.error.message.includes("owner") ? "Этот человек уже владеет другой командой" : "Команда с таким названием уже есть") : res.error.message);

    // роль team_owner выдаёт/снимает триггер в БД (0004)
    await logAction(f.id ? "team.update" : "team.create", res.data.id, row);
    onSaved();
  };

  const remove = async () => {
    if (!f.id || !confirm(`Удалить команду «${f.name}»? Пилоты останутся без команды.`)) return;
    const { error } = await supabase.from("teams").delete().eq("id", f.id);
    if (error) return setErr(error.message);
    await logAction("team.delete", f.id, { name: f.name });
    onSaved();
  };

  return (
    <Drawer title={f.id ? f.name : "Новая команда"} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Название"><input className={input} value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Сокращение (3 буквы)"><input className={input} maxLength={4} value={f.short_name ?? ""} onChange={(e) => set("short_name", e.target.value.toUpperCase())} /></Field>
          <Field label="Машина"><input className={input} placeholder="Porsche 911 GT3 R" value={f.car_brand ?? ""} onChange={(e) => set("car_brand", e.target.value)} /></Field>
          <Field label="Основной цвет"><input type="color" className="h-10 w-full rounded" value={f.color_primary ?? "#e10600"} onChange={(e) => set("color_primary", e.target.value)} /></Field>
          <Field label="Второй цвет"><input type="color" className="h-10 w-full rounded" value={f.color_secondary ?? "#111111"} onChange={(e) => set("color_secondary", e.target.value)} /></Field>
        </div>
        <Field label="Ссылка на логотип"><input className={input} placeholder="https://…" value={f.logo_url ?? ""} onChange={(e) => set("logo_url", e.target.value)} /></Field>
        <Field label="Мест в составе"><input className={input} type="number" min={1} max={20} value={f.max_drivers ?? 4} onChange={(e) => setF((x) => ({ ...x, max_drivers: Number(e.target.value) }))} /></Field>
        <Field label="Владелец команды">
          <select className={input} value={f.owner_id ?? ""} onChange={(e) => set("owner_id", e.target.value || null)}>
            <option value="">Не назначен</option>
            {profiles.map((p) => <option key={p.id} value={p.id}>{driverName(p)} (@{p.username})</option>)}
          </select>
        </Field>
        {err && <p className="text-sm text-red-400">{err}</p>}
        <div className="flex gap-3">
          <button className={btn} onClick={save}>Сохранить</button>
          <button className={btnGhost} onClick={onClose}>Отмена</button>
          {f.id && <button className="ml-auto text-sm text-red-500 hover:underline" onClick={remove}>Удалить</button>}
        </div>
      </div>
    </Drawer>
  );
}
