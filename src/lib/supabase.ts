import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder",
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } },
);

export type Role = "guest" | "driver" | "team_owner" | "steward" | "admin" | "moderator" | "journalist" | "race_director" | "executive_director";
export type License = "bronze" | "silver" | "gold" | "platinum";

export interface Profile {
  id: string;
  roblox_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  roles: Role[];
  license: License;
  race_number: number | null;
  country: string | null;
  team_id: string | null;
  safety_rating: number;
  rating: number;
  stat_overrides?: Record<string, number>;
  is_banned?: boolean;
  first_name?: string | null;
  last_name?: string | null;
  personality?: string | null;
  traits?: string[];
  past_results?: PastResult[];
  onboarded?: boolean;
  bio?: string | null;
  discord?: string | null;
  youtube?: string | null;
  twitch?: string | null;
  favorite_track?: string | null;
  favorite_car?: string | null;
  accent_color?: string | null;
  prefs?: ProfilePrefs;
  discord_id?: string | null;
  discord_synced_at?: string | null;
}

/** Настройки пилота. Отсутствующий ключ = значение по умолчанию (включено). */
export interface ProfilePrefs {
  notify_result?: boolean; notify_entry?: boolean; notify_penalty?: boolean;
  notify_protest?: boolean; notify_license?: boolean; notify_team?: boolean;
  hide_socials?: boolean; card_tilt?: boolean; discord_dm?: boolean;
}

export interface PastResult { league: string; season?: string; achievement?: string }

export const ROLE_LABELS: Record<Role, string> = {
  executive_director: "Исполнительный директор IMF",
  admin: "Администратор",
  moderator: "Модератор",
  team_owner: "Владелец команды",
  race_director: "Директор гонки",
  steward: "Стюард",
  journalist: "Журналист",
  driver: "Пилот",
  guest: "Гость",
};

export const ROLE_ORDER: Role[] = ["executive_director", "admin", "moderator", "team_owner", "race_director", "steward", "journalist", "driver"];
