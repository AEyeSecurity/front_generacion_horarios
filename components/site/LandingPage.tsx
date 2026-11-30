import Image from "next/image";
import localFont from "next/font/local";
import RotatingText from "./LandingRotatingText";
import ScheduleStory from "./ScheduleStory";
import LandingDetails from "./LandingDetails";

import { t as translate, type I18nKey } from "@/lib/i18n";
import { normalizePreferredLanguage, type PreferredLanguage } from "@/lib/language";

const sourceSerif = localFont({
  src: [
    { path: "../../app/fonts/source-serif/SourceSerif4-Regular.ttf", weight: "400", style: "normal" },
    { path: "../../app/fonts/source-serif/SourceSerif4-SemiBold.ttf", weight: "600", style: "normal" },
    { path: "../../app/fonts/source-serif/SourceSerif4-Bold.ttf", weight: "700", style: "normal" },
  ],
  display: "swap",
  variable: "--landing-serif",
});

type LandingPageProps = {
  language?: PreferredLanguage;
};

export default function LandingPage({ language = "en-US" }: LandingPageProps) {
  const locale = normalizePreferredLanguage(language);
  const t = (key: I18nKey, params?: Record<string, string | number>) => translate(locale, key, params);
  return (
    <div className={`${sourceSerif.variable} min-h-screen flex flex-col bg-white relative text-neutral-950`}>
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none" style={{ backgroundImage: "linear-gradient(#e5e5e555 1px, transparent 1px), linear-gradient(90deg, #e5e5e555 1px, transparent 1px)", backgroundSize: "40px 40px" }} />

      <div className="flex-1 relative z-10">
        <section className="mx-auto max-w-4xl px-4 py-16 sm:py-20 text-center">
          <p className="mb-7 text-[10px] tracking-[.22em] text-neutral-500">{t("landing.story.eyebrow")}</p>
          <h1 className={`${sourceSerif.className} text-4xl sm:text-6xl font-extrabold leading-tight tracking-tight`}>
            <span>{t("landing.manage_your")} </span>
            <RotatingText
              texts={[t("landing.schedules"), t("landing.teams"), t("landing.classes"), t("landing.projects")]}
              mainClassName="inline-flex px-2 sm:px-2 md:px-3 bg-black text-white overflow-hidden py-0.5 sm:py-1 md:py-2 justify-center rounded-lg align-middle"
              staggerFrom="last"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "-120%" }}
              staggerDuration={0.025}
              splitLevelClassName="overflow-hidden pb-0.5 sm:pb-1 md:pb-1"
              transition={{ type: "spring", damping: 30, stiffness: 400 }}
              rotationInterval={2000}
            />
            <br className="hidden sm:block" />
            <span className="block">{t("landing.like_a_pro")}</span>
          </h1>

          <p className="mt-6 text-lg text-gray-700">
            {t("landing.hero_description")}
          </p>


        </section>

        <p className="pb-12 text-center text-xs text-neutral-500">{t("landing.story.scroll")} <span aria-hidden="true">&#8595;</span></p>
        <ScheduleStory language={locale} />

      <LandingDetails language={locale} />
      </div>

      <footer className="relative z-10 overflow-hidden bg-neutral-950 text-white">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,#ffffff12,transparent_65%)]" />
        <div className="relative mx-auto max-w-6xl px-6 pt-16 pb-8">
          <div className="grid items-center gap-10 md:grid-cols-[1fr_2fr]">
            <h2 className="text-left text-4xl tracking-tight" style={{ fontFamily: "var(--landing-serif)" }}>{t("landing.partners")}</h2>
            <div role="region" aria-label={t("landing.partners")} tabIndex={0} className="flex min-w-0 snap-x snap-mandatory gap-4 overflow-x-auto pb-4 focus-visible:outline focus-visible:outline-white">
              {[{ src: "/polo52.png", alt: "landing.polo_52_alt" }, { src: "/ucc.png", alt: "landing.ucc_alt" }].map(partner => <div key={partner.src} className="flex min-w-[220px] flex-1 snap-start items-center justify-center gap-5 rounded-2xl border border-white/15 bg-white/5 px-8 py-8">
                <Image src={partner.src} alt={t(partner.alt as I18nKey)} width={64} height={64} className="h-14 w-16 shrink-0 object-contain" />
              </div>)}
            </div>
          </div>
          <div className="mt-10 flex justify-end border-t border-white/15 pt-7 text-right text-xs text-neutral-400">
            <p>{t("landing.copyright", { year: new Date().getFullYear() })}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
