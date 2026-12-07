"use client";

import { useState } from "react";
import { supabase, type License } from "@/lib/supabase";
import { fmtDate } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { NumberInput } from "@/components/NumberInput";
import { Empty, LICENSE_LABEL, LicenseBadge, Loading, Page, PageHeader } from "@/components/ui";

const ORDER: License[] = ["bronze", "silver", "gold", "platinum"];
const STATUS = { pending: ["На рассмотрении", "text-amber-400"], approved: ["Одобрено", "text-emerald-400"], rejected: ["Отклонено", "text-red-400"] } as const;

interface LicenseRequest {
  id: number; current_license: License; requested_license: License; message: string | null;
  status: keyof typeof STATUS; decision_note: string | null; created_at: string;
}

export default function SettingsPage() {
  const { profile, loading, refresh } = useAuth();
  const [num, setNum] = useState<string | null>(null);
  const [numOk, setNumOk] = useState(false);
  const [numMsg, setNumMsg] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [lrErr, setLrErr] = useState<string | null>(null);

  const reqs = useQuery(async () => {
    if (!profile) return [] as LicenseRequest[];
    return must(supabase.from("license_requests").select("*").eq("profile_id", profile.id).order("created_at", { ascending: false })) as Promise<LicenseRequest[]>;
  }, [profile?.id]);

  if (loading) return <Page><Loading /></Page>;
  if (!profile) return <Page><Empty>Войдите через Roblox</Empty></Page>;

  const numberValue = num ?? String(profile.race_number ?? "");
  const next = ORDER[ORDER.indexOf(profile.license) + 1] as License | undefined;
  const pending = reqs.data?.some((r) => r.status === "pending");

  const saveNumber = async () => {
    setNumMsg(null);
    const { error } = await supabase.from("profiles").update({ race_number: Number(numberValue) }).eq("id", profile.id);
    setNumMsg(error ? (error.code === "23505" ? "Номер только что заняли." : error.message) : "Номер сохранён.");
    if (!error) { await refresh(); setNum(null); }
  };

  const requestLicense = async () => {
    if (!next) return;
    setLrErr(null);
    const { error } = await supabase.from("license_requests").insert({
      profile_id: profile.id, current_license: profile.license, requested_license: next, message: msg.trim() || null,
    });
    if (error) setLrErr(error.message);
    else { setMsg(""); reqs.reload(); }
  };

  return (
    <Page>
      <PageHeader title="Настройки" subtitle="Остальные данные профиля меняет администрация лиги" />
      <div className="grid gap-8 lg:grid-cols-2">
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
          <h2 className="mb-4 text-xl font-black uppercase">Номер пилота</h2>
          <NumberInput value={numberValue} onChange={setNum} onValidity={setNumOk} current={profile.race_number} />
          <button onClick={saveNumber} disabled={!numOk || Number(numberValue) === profile.race_number}
            className="mt-4 rounded bg-red-600 px-5 py-2 text-sm font-bold uppercase hover:bg-red-500 disabled:opacity-40">
            Сохранить номер
          </button>
          {numMsg && <p className="mt-3 text-sm text-white/60">{numMsg}</p>}
        </section>

        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
          <h2 className="mb-4 text-xl font-black uppercase">Лицензия</h2>
          <div className="mb-4 flex items-center gap-3">
            <span className="text-white/50">Текущая:</span><LicenseBadge license={profile.license} />
            {next && <><span className="text-white/30">→</span><LicenseBadge license={next} /></>}
          </div>
          {!next ? <p className="text-white/50">У вас максимальная лицензия.</p>
            : pending ? <p className="text-amber-400">Заявка на {LICENSE_LABEL[next]} уже на рассмотрении.</p>
            : (
              <>
                <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} maxLength={600}
                  placeholder="Почему вы готовы к повышению: результаты, чистота, опыт"
                  className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-3 text-sm outline-none focus:border-red-600" />
                <button onClick={requestLicense} className="mt-3 rounded bg-red-600 px-5 py-2 text-sm font-bold uppercase hover:bg-red-500">
                  Подать заявку на {LICENSE_LABEL[next]}
                </button>
                {lrErr && <p className="mt-2 text-sm text-red-400">{lrErr}</p>}
              </>
            )}

          {!!reqs.data?.length && (
            <div className="mt-6 space-y-2 border-t border-white/10 pt-4">
              {reqs.data.map((r) => (
                <div key={r.id} className="text-sm">
                  <span className="text-white/40">{fmtDate(r.created_at)}</span>{" "}
                  {LICENSE_LABEL[r.current_license]} → {LICENSE_LABEL[r.requested_license]}{" "}
                  <span className={STATUS[r.status][1]}>{STATUS[r.status][0]}</span>
                  {r.decision_note && <div className="text-white/50">«{r.decision_note}»</div>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </Page>
  );
}
