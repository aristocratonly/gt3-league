import type { Result } from "./types";

/** Что означает каждая ось радара — показывается при наведении. */
export const ATTR_HINT: Record<string, string> = {
  pace: "Средняя позиция на старте: чем выше квалифицируется пилот, тем больше значение",
  racecraft: "Средняя позиция на финише",
  consistency: "Разброс результатов и доля сходов: ровные гонки без DNF дают высокое значение",
  clean: "Safety Rating, пересчитанный в шкалу до 100",
  overtaking: "Сколько позиций пилот в среднем отыгрывает от старта до финиша",
  experience: "Число стартов в лиге",
};

export interface DriverStats {
  starts: number;
  wins: number;
  podiums: number;
  poles: number;
  points: number;
  dnf: number;
  incidents: number;
  ovr: number;
  attrs: { key: string; label: string; value: number }[];
}

const clamp = (n: number) => Math.max(30, Math.min(99, Math.round(n)));

/**
 * Характеристики карточки считаются из результатов.
 * Пока стартов мало, значения тянутся к 50, чтобы новички не получали 99.
 */
export function computeStats(
  results: Result[],
  safetyRating: number,
  overrides: Record<string, number> = {},
): DriverStats {
  const fin = results.filter((r) => r.status === "finished" && r.finish_position);
  const starts = results.filter((r) => r.status !== "dns").length;
  const wins = fin.filter((r) => r.finish_position === 1).length;
  const podiums = fin.filter((r) => (r.finish_position ?? 99) <= 3).length;
  const poles = results.filter((r) => r.grid_position === 1).length;
  const points = results.reduce((s, r) => s + Number(r.points), 0);
  const dnf = results.filter((r) => r.status === "dnf").length;
  const incidents = results.reduce((s, r) => s + r.incidents, 0);

  const weight = Math.min(1, starts / 8);
  const blend = (raw: number) => clamp(50 + (raw - 50) * weight);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

  const avgGrid = avg(results.filter((r) => r.grid_position).map((r) => r.grid_position!));
  const avgFinish = avg(fin.map((r) => r.finish_position!));
  const positions = fin.map((r) => r.finish_position!);
  const sd = positions.length > 1
    ? Math.sqrt(avg(positions.map((p) => (p - avgFinish) ** 2)))
    : 5;
  const gained = avg(fin.filter((r) => r.grid_position).map((r) => r.grid_position! - r.finish_position!));

  const raw = {
    pace: avgGrid ? 100 - (avgGrid - 1) * 4 : 50,
    racecraft: avgFinish ? 100 - (avgFinish - 1) * 4 : 50,
    consistency: 100 - sd * 6 - (starts ? (dnf / starts) * 40 : 0),
    clean: (safetyRating / 4.99) * 100,
    overtaking: 60 + gained * 6,
    experience: 40 + starts * 3,
  };

  const attrs = [
    { key: "pace", label: "Скорость", value: blend(raw.pace) },
    { key: "racecraft", label: "Финиши", value: blend(raw.racecraft) },
    { key: "consistency", label: "Стабильность", value: blend(raw.consistency) },
    { key: "clean", label: "Чистота", value: clamp(raw.clean) },
    { key: "overtaking", label: "Обгоны", value: blend(raw.overtaking) },
    { key: "experience", label: "Опыт", value: clamp(raw.experience) },
  ].map((a) => (overrides[a.key] != null ? { ...a, value: clamp(overrides[a.key]) } : a));

  const ovr = overrides.ovr != null
    ? clamp(overrides.ovr)
    : clamp(attrs.reduce((s, a) => s + a.value, 0) / attrs.length);

  return { starts, wins, podiums, poles, points, dnf, incidents, ovr, attrs };
}
