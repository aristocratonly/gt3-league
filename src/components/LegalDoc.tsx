import { Page, PageHeader } from "@/components/ui";

export type LegalSection = { h: string; p: string[] };

/** Юридическая страница: английский текст (для проверки Roblox) и русский перевод. */
export function LegalDoc({ title, updated, en, ru }: { title: string; updated: string; en: LegalSection[]; ru: LegalSection[] }) {
  const block = (lang: string, items: LegalSection[]) => (
    <div lang={lang} className="space-y-6">
      {items.map((s) => (
        <section key={s.h}>
          <h2 className="mb-2 text-lg font-semibold text-chalk">{s.h}</h2>
          {s.p.map((t, i) => <p key={i} className="mb-2 leading-relaxed text-dim">{t}</p>)}
        </section>
      ))}
    </div>
  );
  return (
    <Page>
      <PageHeader title={title} subtitle={`International Motorsport Federation (IMF) · ${updated}`} />
      <div className="max-w-3xl">
        {block("en", en)}
        <hr className="my-10 border-line" />
        {block("ru", ru)}
      </div>
    </Page>
  );
}
