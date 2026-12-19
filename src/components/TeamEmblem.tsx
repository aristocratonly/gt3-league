import type { Team } from "@/lib/types";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Логотип команды (logo_url: абсолютный URL или путь от корня сайта); без него — щит в цветах команды с монограммой. */
export function TeamEmblem({ team, size = 64, className = "" }: { team: Pick<Team, "id" | "name" | "short_name" | "color_primary" | "color_secondary" | "logo_url" | "logo_description">; size?: number; className?: string }) {
  if (team.logo_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={/^https?:/.test(team.logo_url) ? team.logo_url : `${BASE}/${team.logo_url.replace(/^\//, "")}`} alt={team.logo_description || team.name} width={size} height={size} className={`object-contain ${className}`} />;
  }
  const code = (team.short_name ?? team.name).slice(0, 3).toUpperCase();
  const id = `em-${team.id}`;
  return (
    <svg viewBox="0 0 100 112" width={size} height={size * 1.12} className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={team.color_primary} />
          <stop offset="1" stopColor={team.color_primary} stopOpacity=".65" />
        </linearGradient>
        <clipPath id={`${id}-c`}><path d="M50 3 L95 16 V52 C95 80 74 99 50 109 C26 99 5 80 5 52 V16 Z" /></clipPath>
      </defs>
      <path d="M50 3 L95 16 V52 C95 80 74 99 50 109 C26 99 5 80 5 52 V16 Z" fill={`url(#${id}-g)`} />
      <g clipPath={`url(#${id}-c)`}>
        <path d="M-10 70 L110 30 V44 L-10 84 Z" fill={team.color_secondary} opacity=".9" />
        <path d="M-10 90 L110 50 V56 L-10 96 Z" fill={team.color_secondary} opacity=".5" />
      </g>
      <path d="M50 3 L95 16 V52 C95 80 74 99 50 109 C26 99 5 80 5 52 V16 Z" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="2.5" />
      <text x="50" y="58" textAnchor="middle" fontSize="27" fontWeight="900" fontStyle="italic" fill="#fff" style={{ letterSpacing: "-1px" }}>{code}</text>
    </svg>
  );
}
