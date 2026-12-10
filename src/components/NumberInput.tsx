"use client";
/* eslint-disable react-hooks/set-state-in-effect -- состояние подсказки зависит от введённого номера */

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

/** Поле номера с проверкой «свободен / занят». onValid получает номер или null. */
export function NumberInput({ value, onChange, onValidity, current }: {
  value: string;
  onChange: (v: string) => void;
  onValidity: (ok: boolean) => void;
  current?: number | null;
}) {
  const [state, setState] = useState<"idle" | "checking" | "free" | "taken" | "bad" | "error">("idle");

  useEffect(() => {
    const n = Number(value);
    if (!value) { setState("idle"); onValidity(false); return; }
    if (!Number.isInteger(n) || n < 1 || n > 999) { setState("bad"); onValidity(false); return; }
    if (current === n) { setState("free"); onValidity(true); return; }
    setState("checking");
    onValidity(false);
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc("is_number_free", { n });
      if (error) { setState("error"); onValidity(false); return; }
      setState(data ? "free" : "taken");
      onValidity(!!data);
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, current]);

  const hint = {
    idle: ["", ""],
    checking: ["Проверяем…", "text-white/50"],
    free: ["Номер свободен", "text-emerald-400"],
    taken: ["Номер уже занят", "text-red-400"],
    bad: ["Номер от 1 до 999", "text-red-400"],
    error: ["Не удалось проверить номер: база не обновлена", "text-amber-400"],
  }[state];

  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="text-4xl font-display font-bold text-white/30">#</span>
        <input
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 3))}
          inputMode="numeric"
          placeholder="27"
          className="w-32 rounded-lg border border-line bg-white/5 px-4 py-3 text-3xl font-display font-bold outline-none focus:border-red-600"
        />
      </div>
      <p className={`mt-2 h-5 text-sm ${hint[1]}`}>{hint[0]}</p>
    </div>
  );
}
