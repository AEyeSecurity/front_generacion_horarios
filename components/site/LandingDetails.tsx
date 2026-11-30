import { MousePointer2, Users, History } from "lucide-react";
import Link from "next/link";
import { t as translate, type I18nKey } from "@/lib/i18n";
import type { PreferredLanguage } from "@/lib/language";

export default function LandingDetails({ language }: { language: PreferredLanguage }) {
  const t = (key: I18nKey) => translate(language, key);
  return <>
    <section className="mx-auto max-w-6xl px-6 py-24">
      <div className="grid gap-12 md:grid-cols-3">
        {([{ topic: "edit", Icon: MousePointer2 }, { topic: "collaborate", Icon: Users }, { topic: "publish", Icon: History }] as const).map(({ topic, Icon }) => (
          <article key={topic} className="flex flex-col items-start">
            <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-black text-white"><Icon className="h-6 w-6" aria-hidden /></div>
            <h2 className="mb-4 text-2xl tracking-tight" style={{ fontFamily: "var(--landing-serif)" }}>{t(`landing.story.${topic}_title`)}</h2>
            <p className="text-sm leading-7 text-neutral-600">{t(`landing.story.${topic}_body`)}</p>
          </article>
        ))}
      </div>
    </section>
    <section className="bg-neutral-950 text-white px-6 py-24">
      <div className="max-w-6xl mx-auto">
        <h2 className="text-4xl md:text-5xl max-w-2xl tracking-tight" style={{ fontFamily: "var(--landing-serif)" }}>{t("landing.story.uses_title")}</h2>
        <div className="grid md:grid-cols-3 gap-10 mt-16">
          {(["academic", "workforce", "spaces"] as const).map((topic, index) => (
            <article key={topic} className="border-t border-neutral-700 pt-6">
              <span className="font-mono text-xs text-neutral-500">0{index + 1}</span>
              <h3 className="text-3xl my-5" style={{ fontFamily: "var(--landing-serif)" }}>{t(`landing.story.${topic}_title`)}</h3>
              <p className="text-sm text-neutral-400 leading-7">{t(`landing.story.${topic}_body`)}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
    <section className="px-6 py-28 text-center">
      <h2 className="text-4xl md:text-6xl tracking-tight max-w-3xl mx-auto" style={{ fontFamily: "var(--landing-serif)" }}>{t("landing.story.closing")}</h2>
      <Link href="/register" className="inline-flex mt-10 px-8 py-4 rounded bg-black text-white">{t("landing.start_now")}</Link>
    </section>
  </>;
}
