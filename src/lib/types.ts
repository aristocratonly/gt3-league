import type { License, Profile } from "./supabase";

export interface Team {
  id: string;
  name: string;
  short_name: string | null;
  car_brand: string | null;
  color_primary: string;
  color_secondary: string;
  logo_url: string | null;
  logo_description?: string | null;
  owner_id: string | null;
  status?: "active" | "disbanded";
  max_drivers?: number;
  description?: string | null;
  slug?: string | null;
  history?: string | null;
  gt3_impact?: string | null;
}

export interface Season {
  id: string;
  name: string;
  is_active: boolean;
  points_table: number[];
  points_table_endurance: number[];
  starts_on: string | null;
  ends_on: string | null;
  start_budget?: number;
  entry_fee?: number;
  prize_table?: number[];
  prize_table_endurance?: number[];
  max_sponsors?: number;
}

export interface Track {
  id: string;
  name: string;
  country: string | null;
  length_km: number | null;
  image_url: string | null;
  slug?: string | null;
  kind?: "road" | "oval";
  description?: string | null;
}

export interface RaceEvent {
  id: string;
  season_id: string;
  track_id: string | null;
  round: number;
  title: string;
  starts_at: string;
  format: string | null;
  max_entries: number | null;
  server_link: string | null;
  stream_url?: string | null;
  status: "scheduled" | "live" | "finished" | "cancelled";
  race_type: RaceType;
  crew_min: number;
  crew_max: number;
  min_drive_pct: number;
  duration_min: number | null;
  quali_published_at?: string | null;
  results_published_at?: string | null;
  dotd_awarded?: boolean;
  tracks?: Track | null;
}

export interface Result {
  id: number;
  event_id: string;
  profile_id: string;
  team_id: string | null;
  grid_position: number | null;
  quali_time_ms: number | null;
  finish_position: number | null;
  status: "finished" | "dnf" | "dns" | "dsq";
  total_time_ms: number | null;
  best_lap_ms: number | null;
  laps: number | null;
  incidents: number;
  points: number;
}

export type EntryStatus = "pending" | "confirmed" | "rejected";
export const ENTRY_STATUS_LABEL: Record<EntryStatus, string> = { pending: "Ждёт допуска", confirmed: "Допущен", rejected: "Не допущен" };

export interface Protest {
  id: number;
  event_id: string;
  author_id: string;
  accused_id: string | null;
  description: string;
  video_url: string | null;
  lap: number | null;
  race_time: string | null;
  status: "open" | "reviewing" | "accepted" | "rejected";
  decision: string | null;
  steward_id: string | null;
  created_at: string;
}

export const PENALTY_LABEL: Record<string, string> = {
  warning: "Предупреждение", time: "Штраф времени, с", points: "Минус очки", sr: "Минус Safety Rating", fine: "Денежный штраф, €", dsq: "Дисквалификация", ban: "Бан в лиге",
};

export interface Penalty {
  id: number;
  event_id: string;
  profile_id: string;
  protest_id?: number | null;
  kind: string;
  value: number | null;
  reason: string;
  created_at: string;
}

export type RaceType = "sprint" | "endurance";

export const RACE_TYPE_LABEL: Record<RaceType, string> = { sprint: "Спринт", endurance: "Выносливость" };

export interface Contract {
  id: number;
  team_id: string;
  profile_id: string;
  role: "driver" | "reserve";
  can_leave: boolean;
  starts_at: string;
  ends_at: string | null;
  status: "active" | "ended";
  ended_at: string | null;
  ended_reason: string | null;
}

export interface TeamRequest {
  id: number;
  profile_id: string;
  team_id: string;
  direction: "application" | "invite";
  status: "pending" | "accepted" | "rejected" | "cancelled";
  offer_role: "driver" | "reserve";
  offer_can_leave: boolean;
  offer_ends_at: string | null;
  message: string | null;
  created_at: string;
}

export interface TeamApplication {
  id: number;
  applicant_id: string;
  name: string;
  short_name: string | null;
  car_brand: string | null;
  color_primary: string;
  color_secondary: string;
  logo_url: string | null;
  motivation: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  decision_note: string | null;
  created_at: string;
}

export interface Crew {
  id: string;
  team_id: string;
  season_id: string;
  name: string;
  car_number: number | null;
  status: "active" | "archived";
}

export interface CrewMember {
  crew_id: string;
  profile_id: string;
  season_id: string;
  is_lead: boolean;
  is_guest: boolean;
  status: "pending" | "active";
}

export interface ConstructorRow {
  season_id: string;
  team_id: string;
  sprint_points: number;
  endurance_points: number;
  total_points: number;
  wins: number;
  podiums: number;
}

export type { License, Profile };
