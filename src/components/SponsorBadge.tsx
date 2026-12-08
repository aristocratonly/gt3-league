import { logoSrc, type Sponsor } from "@/lib/economy";

export function SponsorBadge({ s, size = 40 }: { s: Pick<Sponsor, "name" | "logo_url" | "color">; size?: number }) {
  const src = logoSrc(s.logo_url);
  return src
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={src} alt={s.name} width={size} height={size} className="shrink-0 rounded-lg bg-white/5 object-contain p-1" style={{ width: size, height: size }} />
    : <span className="grid shrink-0 place-items-center rounded-lg text-sm font-black text-black" style={{ width: size, height: size, background: s.color }}>{s.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}</span>;
}
