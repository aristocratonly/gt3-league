import Link from "next/link";
import { fmtDate } from "@/lib/format";
import { coverSrc, NEWS_KIND, type News } from "@/lib/news";

export function NewsCard({ n, big = false }: { n: News; big?: boolean }) {
  const cover = coverSrc(n.cover_url);
  const k = NEWS_KIND[n.kind] ?? NEWS_KIND.post;
  return (
    <Link href={`/news/view/?id=${n.id}`}
      className={`group relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] transition hover:-translate-y-1 hover:border-white/25 ${big ? "md:col-span-2 md:row-span-2" : ""}`}>
      <div className={`relative overflow-hidden ${big ? "h-64" : "h-36"}`}>
        {cover
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={cover} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
          : <div className="h-full w-full bg-[radial-gradient(120%_120%_at_0%_0%,rgba(220,38,38,.45),transparent_55%),repeating-linear-gradient(45deg,rgba(255,255,255,.04)_0_10px,transparent_10px_20px)]" />}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0d0d10] to-transparent" />
        <span className={`absolute left-4 top-4 rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${k.cls}`}>{k.label}</span>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="text-xs text-white/40">{fmtDate(n.published_at)}</div>
        <h3 className={`mt-1 font-black uppercase italic leading-tight ${big ? "text-3xl" : "text-lg"}`}>{n.title}</h3>
        <p className={`mt-2 whitespace-pre-line text-sm text-white/55 ${big ? "line-clamp-6" : "line-clamp-3"}`}>{n.body}</p>
      </div>
    </Link>
  );
}
