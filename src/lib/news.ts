export interface News {
  id: string;
  title: string;
  body: string;
  cover_url: string | null;
  author_id: string | null;
  published_at: string;
  event_id: string | null;
  kind: "post" | "recap" | "rules";
}
export const NEWS_KIND: Record<News["kind"], { label: string; cls: string }> = {
  post: { label: "Новость", cls: "bg-white/10 text-white" },
  recap: { label: "Итоги этапа", cls: "bg-red-600/20 text-red-300 ring-1 ring-red-500/40" },
  rules: { label: "Регламент", cls: "bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/40" },
};
export const coverSrc = (u: string | null) => (!u ? null : /^https?:/.test(u) ? u : `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/${u.replace(/^\//, "")}`);
