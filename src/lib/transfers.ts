import { supabase } from "./supabase";

export interface TransferStatus {
  open: boolean;
  reason: "offseason" | "window" | "preseason" | "closed";
  title?: string; closes_at?: string;
  next_title?: string; next_opens_at?: string; next_closes_at?: string;
}
export interface TransferWindow { id: string; season_id: string; title: string; opens_at: string; closes_at: string }

export async function loadTransferStatus(): Promise<TransferStatus | null> {
  const { data } = await supabase.rpc("transfer_status");
  return (data as TransferStatus) ?? null;
}

const fmt = (d: string) => new Date(d).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export function transferText(s: TransferStatus): { head: string; sub: string } {
  switch (s.reason) {
    case "window": return { head: `Рынок открыт · ${s.title}`, sub: `До ${fmt(s.closes_at!)}` };
    case "preseason": return { head: "Рынок открыт · межсезонье", sub: "До первой гонки сезона переходы свободны" };
    case "offseason": return { head: "Рынок открыт", sub: "Активного сезона нет — переходы свободны" };
    default: return {
      head: "Трансферное окно закрыто",
      sub: s.next_opens_at ? `Следующее: ${s.next_title} · ${fmt(s.next_opens_at)}` : "Новички без стартов в сезоне могут подписаться в любое время",
    };
  }
}
