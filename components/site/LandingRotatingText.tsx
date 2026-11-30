"use client";
import { useSyncExternalStore } from "react";
import RotatingText, { type RotatingTextProps } from "@/components/animations/RotatingText";

const query = "(prefers-reduced-motion: reduce)";
const subscribe = (notify: () => void) => {
  const media = window.matchMedia(query);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};
const readPreference = () => window.matchMedia(query).matches;
const serverPreference = () => false;

export default function LandingRotatingText(props: RotatingTextProps) {
  const reduce = useSyncExternalStore(subscribe, readPreference, serverPreference);
  if (reduce) return <span className={props.mainClassName}>{props.texts[0]}</span>;
  return <RotatingText {...props} />;
}
