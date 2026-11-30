"use client";

import Image from "next/image";
import { useEffect, useRef, type CSSProperties } from "react";
import { t as translate, type I18nKey } from "@/lib/i18n";
import type { PreferredLanguage } from "@/lib/language";
import styles from "./ScheduleStory.module.css";

const activities = [
  { id: "a", label: "workshop", x: 0, y: 0, color: "#d8e6df" },
  { id: "b", label: "review", x: 1, y: 1, color: "#e8d6c9" },
  { id: "c", label: "class", x: 2, y: 0, color: "#cbd9e9" },
  { id: "d", label: "shift", x: 3, y: 2, color: "#e8dfb9" },
  { id: "e", label: "lab", x: 4, y: 0, color: "#d8e6df" },
  { id: "f", label: "meeting", x: 0, y: 3, color: "#e8d6c9" },
  { id: "g", label: "workshop", x: 1, y: 4, color: "#cbd9e9" },
  { id: "h", label: "class", x: 2, y: 3, color: "#e8dfb9" },
  { id: "i", label: "review", x: 3, y: 5, color: "#d8e6df" },
  { id: "j", label: "lab", x: 4, y: 3, color: "#cbd9e9" },
  { id: "k", label: "shift", x: 0, y: 6, color: "#e8dfb9" },
  { id: "l", label: "meeting", x: 2, y: 6, color: "#e8d6c9" },
] as const;

const mobilePositions = [[0, 0], [0, 3], [2, 0], [1, 6], [2, 6]];
const tabletPositions = [[0, 0], [1, 1], [2, 0], [3, 2], [0, 3], [1, 4], [2, 5], [3, 5]];
// Each grid row represents 30 minutes from 08:00; every task lasts two rows.
const durationMinutes = 60;
const finalPositions: Record<number, number[][]> = {
  5: [[1,0],[3,2],[0,2],[2,0],[4,2],[1,2],[3,0],[0,0],[2,2],[4,0],[1,4],[3,4]],
  4: [[1,0],[3,2],[0,2],[2,0],[1,2],[3,0],[0,0],[2,2]],
  3: [[1,0],[2,2],[0,0],[2,0],[1,2]],
};
const clock = (minutes: number) => String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
// Branches follow the same row/column rails as the schedule, in both directions.
const networks = [5, 4, 3].map(columns => {
  const outer = 1000 / columns;
  const inner = Math.floor((columns - 1) / 2) * outer;
  return { columns, routes: [
    { d: `M500 300 H${inner} V120 H${outer} V60`, x: outer, y: 60 },
    { d: `M500 300 H${1000 - inner} V120 H${1000 - outer} V60`, x: 1000 - outer, y: 60 },
    { d: `M500 300 H${outer} V240 H40`, x: 40, y: 240 },
    { d: `M500 300 H${1000 - outer} V240 H960`, x: 960, y: 240 },
    { d: `M500 300 H${inner} V480 H${outer} V540`, x: outer, y: 540 },
    { d: `M500 300 H${1000 - inner} V480 H${1000 - outer} V540`, x: 1000 - outer, y: 540 },
    { d: `M500 300 H${outer} V420 H40`, x: 40, y: 420 },
    { d: `M500 300 H${1000 - outer} V420 H960`, x: 960, y: 420 },
  ].slice(0, columns === 3 ? 6 : 8) };
});

export default function ScheduleStory({ language }: { language: PreferredLanguage }) {
  const root = useRef<HTMLElement>(null);
  const t = (key: string) => translate(language, key as I18nKey);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    // Download the animation engine only as the story approaches the viewport.
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
      if (disposed) return;
      gsap.registerPlugin(ScrollTrigger);
      const media = gsap.matchMedia();
      media.add({ motion: "(prefers-reduced-motion: no-preference)", mobile: "(max-width: 599px)", tablet: "(min-width: 600px) and (max-width: 1023px)", desktop: "(min-width: 1024px)" }, (context) => {
        if (!context.conditions?.motion) return;
        const mobile = context.conditions.mobile;
        const tablet = context.conditions.tablet;
        const board = element.querySelector<HTMLElement>(`.${styles.board}`)!;
        const cards = Array.from(element.querySelectorAll<HTMLElement>("[data-story-card]")).slice(0, mobile ? 5 : tablet ? 8 : 12);
        const captions = Array.from(element.querySelectorAll("[data-caption]"));
        const chip = element.querySelector(`.${styles.processor}`);
        const circuit = element.querySelector(`.${styles.circuit}`);
        const conflict = element.querySelector(`.${styles.conflict}`);
        gsap.set(board, { rotationX: mobile ? 24 : 42, rotationZ: mobile ? -5 : -12, y: 0 });
        gsap.set(cards, { opacity: 0 });
        gsap.set(captions, { autoAlpha: 0 });
        gsap.set(captions[0], { autoAlpha: 1 });
        gsap.set(chip, { z: board.clientWidth * 0.42, autoAlpha: 0 });
        gsap.set([circuit, conflict], { autoAlpha: 0 });
        const timeline = gsap.timeline({ defaults: { ease: "power2.inOut" }, scrollTrigger: {
          trigger: element, start: "top top+=64", end: () => `+=${element.offsetHeight - element.firstElementChild!.clientHeight}`, scrub: 0.65,
          invalidateOnRefresh: true,
        } });
        const updateElectricity = () => {
          element.dataset.electric = String(!document.hidden && timeline.scrollTrigger?.isActive && timeline.time() >= 7.2 && timeline.time() < 11.2);
        };
        timeline.eventCallback("onUpdate", updateElectricity);
        const visibility = new IntersectionObserver(updateElectricity);
        visibility.observe(element);
        document.addEventListener("visibilitychange", updateElectricity);
        timeline.to(board, { rotationX: mobile ? 30 : 48, rotationZ: mobile ? -3 : -7, duration: 4 }, 0);
        const positions = mobile ? mobilePositions : tablet ? tabletPositions : activities.map(card => [card.x, card.y]);
        const conflictIndices = mobile ? [0, 2] : [2, 3];
        const conflicting = conflictIndices.map(index => cards[index]);
        cards.forEach((card, index) => {
          const displaced = index === conflictIndices[1];
          const target = positions[conflictIndices[0]];
          const columns = mobile ? 3 : tablet ? 4 : 5;
          const own = finalPositions[columns][index];
          const initial = displaced ? target : positions[index];
          // Unscheduled positions are independent of the processor and differ from the final assignments.
          gsap.set(card, {
            x: () => (initial[0] - own[0]) * board.clientWidth / columns + (displaced ? board.clientWidth * .035 : index % 2 ? -2 : 2),
            y: () => (initial[1] - own[1]) * board.clientHeight * .1 + (displaced ? board.clientHeight * .06 : 0),
            z: displaced ? 7 : 3, rotationZ: displaced ? 3 : (index % 2 ? -1 : 1),
          });
          timeline.to(card, { opacity: 1, duration: .6 }, 1 + index * .13);
          const begins = 8 + index * .055;
          const duration = card.querySelector('[data-duration]');
          const assigned = card.querySelector('[data-assigned]');
          gsap.set(duration, { autoAlpha: 1 });
          gsap.set(assigned, { autoAlpha: 0 });
          // Lift moving cards above crossings but below the processor; no lateral waypoints.
          timeline.to(card, { z: 14 + index * 2, duration: .15 }, begins);
          timeline.to(duration, { autoAlpha: 0, duration: .18 }, begins + .72);
          timeline.to(assigned, { autoAlpha: 1, duration: .18 }, begins + .82);
          timeline.to(card, { x: 0, y: 0, rotationZ: 0, duration: .9 }, begins);
          timeline.to(card, { z: 3, duration: .15 }, begins + .9);
        });
        timeline.to(conflicting, { backgroundColor: '#f0b4ac', borderColor: '#b84238', duration: .5 }, 3.3)
          .to(conflict, { autoAlpha: 1, duration: .4 }, 3.4)
          .to(board, { rotationX: mobile ? 20 : 32, rotationZ: 0, duration: 2 }, 4.4)
          // Processor depth is independent of every activity's scheduling coordinates.
          .to(chip, { autoAlpha: 1, duration: .2 }, 6.1)
          .to(chip, { z: 55, duration: 1.3 }, 6.1)
          .to(circuit, { autoAlpha: 1, duration: .5 }, 7.2);
        conflicting.forEach((card, i) => timeline.to(card, { backgroundColor: activities[conflictIndices[i]].color, borderColor: '#00000020', duration: .4 }, 9.2));
        timeline.to(conflict, { autoAlpha: 0, duration: .3 }, 9.6)
          .to(circuit, { autoAlpha: 0, duration: 1.2 }, 10)
          .to(chip, { z: () => board.clientWidth * .44 + 55, autoAlpha: 0, duration: 1.3 }, 10.2)
          .to(board, { rotationX: 0, rotationZ: 0, y: 0, duration: 2 }, 10);
        captions.forEach((caption, index) => {
          if (index > 0) timeline.fromTo(caption, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.4 }, index * 2);
          if (index < 5) timeline.to(caption, { autoAlpha: 0, y: -10, duration: 0.3 }, (index + 1) * 2 - 0.35);
        });
        element.dataset.animated = "true";
        return () => {
          visibility.disconnect();
          delete element.dataset.animated;
          delete element.dataset.electric;
          document.removeEventListener("visibilitychange", updateElectricity);
          timeline.scrollTrigger?.kill(); timeline.kill();
        };
      }, element);
      cleanup = () => media.revert();
    }, { rootMargin: "500px" });
    observer.observe(element);
    return () => { disposed = true; observer.disconnect(); cleanup?.(); };
  }, []);

  return (
    <section ref={root} data-schedule-story className={styles.story} aria-label={t("landing.story.week")}>
      <div className={styles.viewport}>
        <div className={styles.captions}>
          {[1, 2, 3, 4, 5, 6].map((scene) => <div key={scene} data-caption className={styles.caption}>
            <span className={styles.index}>0{scene} / 06</span>
            <h2>{t(`landing.story.scene${scene}_title`)}</h2>
            <p>{t(`landing.story.scene${scene}_body`)}</p>
          </div>)}
        </div>
        <div className={styles.stage} aria-hidden="true">
          <div className={styles.board} data-story-board>
            <div className={styles.days}>{["mon", "tue", "wed", "thu", "fri"].map(day => <span key={day}>{t(`day.${day}_short`)}</span>)}</div>
            <div className={styles.slots} />
            <svg className={styles.circuit} viewBox="0 0 1000 600" preserveAspectRatio="none">
              {[60, 120, 180, 240, 300, 360, 420, 480, 540].map(y => <path key={`rail-y-${y}`} d={`M0 ${y} H1000`} stroke="#738c7f" strokeOpacity=".35" fill="none" />)}
              {networks.map(network => <g key={network.columns} data-network={network.columns} className={styles.network}>
              {Array.from({ length: network.columns - 1 }, (_, i) => (i + 1) * 1000 / network.columns).map(x => <path key={x} d={`M${x} 60 V600`} stroke="#738c7f" strokeOpacity=".35" fill="none" />)}
              {network.routes.map((route, i) => <g key={route.d} style={{ "--speed": `${2.2 + i % 3 * 0.45}s`, "--delay": `${-i * 0.37}s`, "--direction": i % 2 ? "reverse" : "normal" } as CSSProperties}>
                <path d={route.d} fill="none" stroke="#9abdaf" strokeWidth="2" strokeOpacity=".65" />
                <path className={styles.trail} d={route.d} pathLength="100" />
                <path data-pulse className={styles.pulse} d={route.d} pathLength="100" />
                <circle className={styles.node} cx={i % 2 ? 500 : route.x} cy={i % 2 ? 300 : route.y} r="5" />
                <circle cx={route.x} cy={route.y} r="3" fill="#9abdaf" />
              </g>)}
              </g>)}
            </svg>
            {activities.map((card, index) => <div key={card.id} data-story-card={card.id} data-mobile={index < 5} data-tablet={index < 8} className={styles.card} style={{ "--x": finalPositions[5][index][0], "--y": finalPositions[5][index][1], "--tablet-x": finalPositions[4][index]?.[0] ?? 0, "--tablet-y": finalPositions[4][index]?.[1] ?? 0, "--mobile-x": finalPositions[3][index]?.[0] ?? 0, "--mobile-y": finalPositions[3][index]?.[1] ?? 0, backgroundColor: card.color } as CSSProperties}>
              <span className={styles.cardMark} /><strong>{t(`landing.story.${card.label}`)}</strong>
              <span className={styles.timeLabel}>
                <span data-duration>{durationMinutes} min</span>
                <span data-assigned>{[5, 4, 3].map(columns => {
                  const start = 8 * 60 + (finalPositions[columns][index]?.[1] ?? 0) * 30;
                  return <span key={columns} data-time={columns}>{clock(start)} &ndash; {clock(start + durationMinutes)}</span>;
                })}</span>
              </span>
            </div>)}
            <div className={styles.processor} data-processor>
              <div className={styles.pins} />
              <div className={styles.chipBase} />
              <div className={styles.chipTop}><Image src="/shift_min.png" alt="" width={70} height={70} /><span>SHIFT</span><small>{t("landing.story.engine_label")}</small></div>
            </div>
            <div className={styles.conflict}><span />{t("landing.story.conflict")}</div>
          </div>
        </div>
        <p className={styles.note}>{t("landing.story.illustration")}</p>
      </div>
    </section>
  );
}
