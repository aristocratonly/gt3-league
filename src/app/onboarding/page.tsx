"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase, type PastResult } from "@/lib/supabase";
import { countries, TRAITS } from "@/lib/countries";
import { flag } from "@/lib/format";
import { useAuth } from "@/components/AuthProvider";
import { NumberInput } from "@/components/NumberInput";
import { Loading, Page } from "@/components/ui";

const field = "w-full rounded-lg border border-white/10 bg-white/5 px-4 py-3 outline-none focus:border-red-600";

export default function Onboarding() {
  const { profile, loading, refresh } = useAuth();
  const router = useRouter();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [num, setNum] = useState("");
  const [numOk, setNumOk] = useState(false);
  const [country, setCountry] = useState("");
  const [traits, setTraits] = useState<string[]>([]);
  const [personality, setPersonality] = useState("");
  const [past, setPast] = useState<PastResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !profile) router.replace("/");
    if (profile?.onboarded) router.replace("/profile/");
  }, [profile, loading, router]);

  if (loading || !profile || profile.onboarded) return <Page><Loading /></Page>;

  const ok = first.trim() && last.trim() && numOk && country;
  const toggleTrait = (t: string) =>
    setTraits((xs) => xs.includes(t) ? xs.filter((x) => x !== t) : xs.length < 5 ? [...xs, t] : xs);
  const setPastField = (i: number, k: keyof PastResult, v: string) =>
    setPast((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  const submit = async () => {
    setBusy(true); setErr(null);
    const { error } = await supabase.from("profiles").update({
      first_name: first.trim(),
      last_name: last.trim(),
      race_number: Number(num),
      country,
      traits,
      personality: personality.trim() || null,
      past_results: past.filter((p) => p.league.trim()),
      onboarded: true,
    }).eq("id", profile.id);
    setBusy(false);
    if (error) {
      setErr(error.message.includes("race_number") || error.code === "23505" ? "Этот номер только что заняли, выберите другой." : error.message);
      return;
    }
    await refresh();
    router.replace("/profile/");
  };

  return (
    <Page>
      <div className="mx-auto max-w-2xl">
        <div className="mb-10">
          <div className="text-sm font-bold uppercase tracking-widest text-red-500">Регистрация в лиге</div>
          <h1 className="mt-2 text-5xl font-black italic uppercase">Анкета пилота</h1>
          <p className="mt-3 text-white/50">
            Заполните один раз. После отправки имя, национальность и анкету сможет изменить только администрация. Номер можно поменять позже.
          </p>
        </div>

        <Section n={1} title="Имя пилота">
          <div className="grid grid-cols-2 gap-4">
            <input value={first} onChange={(e) => setFirst(e.target.value)} placeholder="Имя" className={field} maxLength={30} />
            <input value={last} onChange={(e) => setLast(e.target.value)} placeholder="Фамилия" className={field} maxLength={30} />
          </div>
        </Section>

        <Section n={2} title="Номер пилота">
          <NumberInput value={num} onChange={setNum} onValidity={setNumOk} />
        </Section>

        <Section n={3} title="Национальность">
          <select value={country} onChange={(e) => setCountry(e.target.value)} className={field}>
            <option value="">Выберите страну</option>
            {countries().map((c) => <option key={c.code} value={c.code}>{flag(c.code)} {c.name}</option>)}
          </select>
        </Section>

        <Section n={4} title="Личные качества" hint="До 5 тегов и пара слов о себе">
          <div className="mb-4 flex flex-wrap gap-2">
            {TRAITS.map((t) => (
              <button key={t} type="button" onClick={() => toggleTrait(t)}
                className={`rounded-full border px-3 py-1.5 text-sm transition ${traits.includes(t) ? "border-red-600 bg-red-600 font-bold" : "border-white/15 hover:border-white/40"}`}>
                {t}
              </button>
            ))}
          </div>
          <textarea value={personality} onChange={(e) => setPersonality(e.target.value)} rows={3} maxLength={500}
            placeholder="Стиль пилотирования, сильные стороны, чего ждёте от лиги" className={field} />
        </Section>

        <Section n={5} title="Прошлые лиги и результаты" hint="Необязательно">
          <div className="space-y-3">
            {past.map((p, i) => (
              <div key={i} className="grid grid-cols-[1fr_8rem_1fr_auto] gap-2">
                <input value={p.league} onChange={(e) => setPastField(i, "league", e.target.value)} placeholder="Лига" className={field} />
                <input value={p.season ?? ""} onChange={(e) => setPastField(i, "season", e.target.value)} placeholder="Сезон" className={field} />
                <input value={p.achievement ?? ""} onChange={(e) => setPastField(i, "achievement", e.target.value)} placeholder="Результат, напр. «2 место, 3 победы»" className={field} />
                <button type="button" onClick={() => setPast((xs) => xs.filter((_, j) => j !== i))} className="px-3 text-white/40 hover:text-red-500">✕</button>
              </div>
            ))}
            {past.length < 10 && (
              <button type="button" onClick={() => setPast((xs) => [...xs, { league: "", season: "", achievement: "" }])}
                className="rounded-lg border border-dashed border-white/20 px-4 py-2 text-sm text-white/60 hover:border-white/50 hover:text-white">
                + Добавить лигу
              </button>
            )}
          </div>
        </Section>

        {err && <p className="mb-4 text-red-400">{err}</p>}
        <button onClick={submit} disabled={!ok || busy}
          className="w-full rounded-lg bg-red-600 py-4 text-lg font-black uppercase italic tracking-wide hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40">
          {busy ? "Отправляем…" : "Вступить в лигу"}
        </button>
      </div>
    </Page>
  );
}

function Section({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="mb-10">
      <div className="mb-4 flex items-baseline gap-3">
        <span className="text-2xl font-black italic text-red-600">{String(n).padStart(2, "0")}</span>
        <h2 className="text-xl font-black uppercase">{title}</h2>
        {hint && <span className="text-sm text-white/40">{hint}</span>}
      </div>
      {children}
    </section>
  );
}
