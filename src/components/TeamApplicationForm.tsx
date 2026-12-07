"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import type { TeamApplication } from "@/lib/types";
import { must, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { Drawer, Field, btn, btnGhost, input } from "@/components/admin/common";

const STATUS: Record<TeamApplication["status"], string> = {
  pending: "на рассмотрении", approved: "одобрена", rejected: "отклонена", cancelled: "отозвана",
};

/** Кнопка «Создать команду» + анкета. Решение принимает администратор. */
export function TeamApplicationButton() {
  const { profile, hasRole } = useAuth();
  const [open, setOpen] = useState(false);
  const { data: last, reload } = useQuery(async () => {
    if (!profile) return null;
    const rows = await must(supabase.from("team_applications").select("*").eq("applicant_id", profile.id)
      .order("created_at", { ascending: false }).limit(1)) as TeamApplication[];
    return rows[0] ?? null;
  }, [profile?.id]);

  if (!profile?.onboarded || hasRole("team_owner")) return null;

  if (last?.status === "pending") {
    return (
      <div className="flex items-center gap-3 text-sm text-white/60">
        Анкета «{last.name}» {STATUS.pending}
        <button className="text-red-500 hover:underline" onClick={async () => {
          await supabase.from("team_applications").update({ status: "cancelled" }).eq("id", last.id); reload();
        }}>Отозвать</button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-4">
      {last && last.status === "rejected" && (
        <span className="text-sm text-white/50">Прошлая анкета {STATUS.rejected}{last.decision_note ? `: ${last.decision_note}` : ""}</span>
      )}
      <button className={btn} onClick={() => setOpen(true)}>Создать команду</button>
      {open && <Form onClose={() => setOpen(false)} onSent={() => { setOpen(false); reload(); }} />}
    </div>
  );
}

function Form({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const { profile } = useAuth();
  const [f, setF] = useState({ name: "", short_name: "", car_brand: "", color_primary: "#e10600", color_secondary: "#111111", logo_url: "", motivation: "" });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));

  const send = async () => {
    setErr(null);
    if (!f.name.trim()) return setErr("Укажите название команды");
    if (f.motivation.trim().length < 30) return setErr("Расскажите о команде подробнее — хотя бы пару предложений");
    const { error } = await supabase.from("team_applications").insert({
      applicant_id: profile!.id, name: f.name.trim(), short_name: f.short_name || null, car_brand: f.car_brand || null,
      color_primary: f.color_primary, color_secondary: f.color_secondary, logo_url: f.logo_url || null, motivation: f.motivation.trim(),
    });
    if (error) return setErr(error.code === "23505" ? "У вас уже есть анкета на рассмотрении" : error.message);
    onSent();
  };

  return (
    <Drawer title="Анкета команды" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-white/50">Анкету рассматривает администратор. После одобрения команда появится на сайте, а вы получите кабинет владельца.</p>
        <Field label="Название"><input className={input} value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Сокращение (3 буквы)"><input className={input} maxLength={4} value={f.short_name} onChange={(e) => set("short_name", e.target.value.toUpperCase())} /></Field>
          <Field label="Машина"><input className={input} placeholder="Porsche 911 GT3 R" value={f.car_brand} onChange={(e) => set("car_brand", e.target.value)} /></Field>
          <Field label="Основной цвет"><input type="color" className="h-10 w-full rounded" value={f.color_primary} onChange={(e) => set("color_primary", e.target.value)} /></Field>
          <Field label="Второй цвет"><input type="color" className="h-10 w-full rounded" value={f.color_secondary} onChange={(e) => set("color_secondary", e.target.value)} /></Field>
        </div>
        <Field label="Ссылка на логотип"><input className={input} placeholder="https://…" value={f.logo_url} onChange={(e) => set("logo_url", e.target.value)} /></Field>
        <Field label="О команде: цели, состав, опыт">
          <textarea className={`${input} min-h-32`} value={f.motivation} onChange={(e) => set("motivation", e.target.value)} />
        </Field>
        {err && <p className="text-sm text-red-400">{err}</p>}
        <div className="flex gap-3">
          <button className={btn} onClick={send}>Отправить</button>
          <button className={btnGhost} onClick={onClose}>Отмена</button>
        </div>
      </div>
    </Drawer>
  );
}
