"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";

export interface Notification {
  id: number;
  profile_id: string;
  kind: "result" | "penalty" | "license" | "entry" | "protest" | "team" | "system";
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export const NOTIFY_KINDS: { key: Notification["kind"]; label: string; hint: string; icon: string }[] = [
  { key: "result", label: "Результаты гонок", hint: "Место, очки, изменение SR и рейтинга", icon: "🏁" },
  { key: "entry", label: "Допуск на этап", hint: "Когда вас допустили или отклонили", icon: "🎟️" },
  { key: "penalty", label: "Штрафы", hint: "Решения стюардов против вас", icon: "⚠️" },
  { key: "protest", label: "Протесты", hint: "Решения по вашим протестам", icon: "⚖️" },
  { key: "license", label: "Лицензия", hint: "Ответ на заявку о повышении", icon: "🪪" },
  { key: "team", label: "Команда", hint: "Приглашения и ответы на заявки", icon: "🤝" },
];
export const KIND_ICON: Record<string, string> = { ...Object.fromEntries(NOTIFY_KINDS.map((k) => [k.key, k.icon])), system: "📣" };

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "только что";
  if (s < 3600) return `${Math.floor(s / 60)} мин назад`;
  if (s < 86400) return `${Math.floor(s / 3600)} ч назад`;
  if (s < 604800) return `${Math.floor(s / 86400)} дн назад`;
  return new Date(iso).toLocaleDateString("ru-RU");
}

/** Входящие уведомления текущего пилота: realtime + опрос раз в минуту на случай обрыва. */
export function useNotifications(profileId: string | undefined, limit = 30) {
  const [items, setItems] = useState<Notification[]>([]);
  const load = useCallback(async () => {
    if (!profileId) return setItems([]);
    const { data } = await supabase.from("notifications").select("*").eq("profile_id", profileId)
      .order("created_at", { ascending: false }).limit(limit);
    setItems((data as Notification[]) ?? []);
  }, [profileId, limit]);

  useEffect(() => {
    if (!profileId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    // у каждого подписчика свой канал: шапка и страница уведомлений слушают одновременно,
    // а повторное .on() на уже подписанном канале с тем же именем роняет страницу
    const ch = supabase.channel(`notif-${profileId}-${limit}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `profile_id=eq.${profileId}` }, () => load())
      .subscribe();
    const t = setInterval(load, 60000);
    return () => { clearInterval(t); supabase.removeChannel(ch); };
  }, [profileId, load]);

  const markRead = async (id: number) => {
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, read_at: new Date().toISOString() } : x)));
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
  };
  const markAll = async () => {
    setItems((xs) => xs.map((x) => ({ ...x, read_at: x.read_at ?? new Date().toISOString() })));
    await supabase.rpc("mark_all_notifications_read");
  };
  const remove = async (id: number) => {
    setItems((xs) => xs.filter((x) => x.id !== id));
    await supabase.from("notifications").delete().eq("id", id);
  };
  return { items, unread: items.filter((x) => !x.read_at).length, markRead, markAll, remove, reload: load };
}
