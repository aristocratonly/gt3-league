import { supabase } from "@/lib/supabase";

/** Отправляет пилота в Discord подтвердить вход; вернёт на returnTo с ?discord=ok|denied|expired|error. */
export async function connectDiscord(returnTo: string) {
  const { data, error } = await supabase.functions.invoke("discord-bot", { body: { action: "oauth_start", return_to: returnTo } });
  const url = (data as { url?: string; error?: string } | null)?.url;
  if (error || !url) {
    const ctx = await (error as { context?: Response } | null)?.context?.json?.().catch(() => null);
    throw new Error(ctx?.error ?? (data as { error?: string } | null)?.error ?? "Не удалось связаться с ботом");
  }
  window.location.href = url;
}

export const DISCORD_STATUS: Record<string, { ok: boolean; t: string }> = {
  ok: { ok: true, t: "Discord подключён. Вы на сервере лиги, роли и имя пилота появятся там через несколько секунд." },
  denied: { ok: false, t: "Вход в Discord отменён. Без него зарегистрироваться в лиге нельзя." },
  expired: { ok: false, t: "Ссылка устарела. Нажмите кнопку ещё раз." },
  error: { ok: false, t: "Discord не подтвердил вход. Попробуйте ещё раз чуть позже." },
};
