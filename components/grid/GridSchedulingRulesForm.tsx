"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { authFetch } from "@/lib/client-auth";
import { LocalizedApiError, normalizeApiError } from "@/lib/api-errors";
import { TIER_KEYS } from "@/lib/grid-solver-settings";
import { invalidateGridResource, invalidateGridScreenContext } from "@/lib/screen-context";
import { useI18n } from "@/lib/use-i18n";

type Options = Record<string, unknown>;
type Bounds = { min: string; max: string };
type RuleGrid = { tiers_enabled: boolean; allow_overstaffing: boolean; solver_options: Options; cell_size_min: number };
const inputClass = "w-full rounded-md border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700";
const cardClass = "space-y-4 rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900";
const text = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? String(value) : "";
function tierHours(options: Options, tier: string, kind: "min" | "max", period: "day" | "week", slotMinutes: number) {
  const nested = (options.tier_limits as Record<string, Options> | undefined)?.[tier];
  const slots = nested?.[`${kind}_cells_${period}`] ?? (options[`${kind}_cells_${period}_by_tier`] as Options | undefined)?.[tier];
  const hours = nested?.[`${kind}_hours_${period}`] ?? (options[`${kind}_hours_${period}_by_tier`] as Options | undefined)?.[tier];
  return typeof slots === "number" ? slots * slotMinutes / 60 : hours;
}

export default function GridSchedulingRulesForm({ gridId }: { gridId: number }) {
  const { t } = useI18n();
  const [grid, setGrid] = useState<RuleGrid | null>(null);
  const [tiers, setTiers] = useState(false);
  const [overstaffing, setOverstaffing] = useState(false);
  const [noOverlap, setNoOverlap] = useState(false);
  const [daily, setDaily] = useState("");
  const [rest, setRest] = useState("");
  const [strict, setStrict] = useState(false);
  const [weekly, setWeekly] = useState<Record<string, Bounds>>({});
  const [legacyDaily, setLegacyDaily] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setGrid(null);
    setError("");
    void (async () => {
      try {
        const response = await authFetch(`/api/grids/${gridId}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw await response.json();
        const data: RuleGrid = await response.json();
        if (controller.signal.aborted) return;
        const options = data.solver_options ?? {};
        setGrid(data);
        setTiers(data.tiers_enabled);
        setOverstaffing(data.allow_overstaffing);
        setNoOverlap(options.unit_nooverlap_enabled !== false);
        setRest(text(options.min_rest_hours));
        const oldDaily = TIER_KEYS.map((tier) => tierHours(options, tier, "max", "day", data.cell_size_min)).filter((v): v is number => typeof v === "number");
        setLegacyDaily(options.max_hours_day == null && oldDaily.length > 0);
        setDaily(text(options.max_hours_day ?? (oldDaily.length ? Math.min(...oldDaily) : undefined)));
        const bounds: Record<string, Bounds> = { ALL: { min: text(options.min_hours_week), max: text(options.max_hours_week) } };
        for (const tier of TIER_KEYS) {
          bounds[tier] = { min: "", max: "" };
          for (const kind of ["min", "max"] as const) {
            bounds[tier][kind] = text(tierHours(options, tier, kind, "week", data.cell_size_min));
          }
        }
        setWeekly(bounds);
        const hasMinimum = (data.tiers_enabled ? TIER_KEYS : ["ALL"]).some((row) => Number(bounds[row].min) > 0);
        setStrict(Boolean(options.min_cells_week_hard ?? options.min_hours_week_hard ?? hasMinimum));
        setDirty(false);
      } catch (cause) {
        if (!controller.signal.aborted) setError(normalizeApiError(cause, t("grid_solver_settings.load_failed")));
      }
    })();
    return () => controller.abort();
  }, [gridId, t]);

  async function save() {
    if (!grid) return;
    setError("");
    const options = { ...grid.solver_options };
    const parse = (value: string, aligned = true) => {
      if (!value.trim()) return undefined;
      const number = Number(value);
      if (!Number.isFinite(number) || number < 0) throw new LocalizedApiError(t("grid_settings.hours_invalid"));
      if (aligned && Math.abs(number * 60 / grid.cell_size_min - Math.round(number * 60 / grid.cell_size_min)) > 1e-7) throw new LocalizedApiError(t("grid_settings.hours_slot_alignment", { minutes: grid.cell_size_min }));
      return number;
    };
    try {
      for (const [key, raw] of [["max_hours_day", daily], ["min_rest_hours", rest]]) {
        const value = parse(raw, key !== "min_rest_hours");
        if (value === undefined && key === "min_rest_hours") options[key] = null;
        else if (value === undefined) delete options[key];
        else options[key] = value;
      }
      for (const key of ["max_hours_day_by_tier", "max_cells_day_by_tier", "min_cells_week_hard", "min_hours_week_weight"]) delete options[key];
      // Remove equivalent legacy bounds so clearing a field really removes it.
      if (options.tier_limits && typeof options.tier_limits === "object") {
        options.tier_limits = Object.fromEntries(Object.entries(options.tier_limits).map(([tier, raw]) => {
          const limits = { ...(raw as Options) };
          for (const key of ["max_hours_day", "max_cells_day", ...(tiers ? ["min_hours_week", "max_hours_week", "min_cells_week", "max_cells_week"] : [])]) delete limits[key];
          return [tier, limits];
        }));
      }
      options.unit_nooverlap_enabled = noOverlap;
      options.min_hours_week_hard = strict;
      options.tiers_enabled = tiers;
      if (tiers) {
        const min: Options = {}, max: Options = {};
        for (const tier of TIER_KEYS) {
          const lo = parse(weekly[tier].min), hi = parse(weekly[tier].max);
          if (lo !== undefined && hi !== undefined && lo > hi) throw new LocalizedApiError(t("grid_settings.hours_order_invalid"));
          if (lo !== undefined) min[tier] = lo;
          if (hi !== undefined) max[tier] = hi;
        }
        options.min_hours_week_by_tier = min;
        options.max_hours_week_by_tier = max;
        delete options.min_cells_week_by_tier;
        delete options.max_cells_week_by_tier;
      } else {
        delete options.min_cells_week;
        delete options.max_cells_week;
        const lo = parse(weekly.ALL.min), hi = parse(weekly.ALL.max);
        if (lo !== undefined && hi !== undefined && lo > hi) throw new LocalizedApiError(t("grid_settings.hours_order_invalid"));
        if (lo === undefined) delete options.min_hours_week; else options.min_hours_week = lo;
        if (hi === undefined) delete options.max_hours_week; else options.max_hours_week = hi;
      }
      setSaving(true);
      const response = await authFetch(`/api/grids/${gridId}`, {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ solver_options: options, tiers_enabled: tiers, allow_overstaffing: overstaffing }),
      });
      if (!response.ok) throw await response.json();
      setGrid(await response.json());
      invalidateGridResource(gridId, "grid");
      invalidateGridScreenContext(gridId, "draft");
      setDirty(false);
      setLegacyDaily(false);
      toast.success(t("grid_settings.saved"));
    } catch (cause) {
      setError(normalizeApiError(cause, t("grid_solver_settings.save_failed")));
    } finally { setSaving(false); }
  }

  if (!grid) return <p role="status">{error || t("common.loading")}</p>;
  const rows = tiers ? TIER_KEYS : ["ALL"];
  return <form className="space-y-5" onChange={() => setDirty(true)} onSubmit={(event) => { event.preventDefault(); void save(); }}>
    <fieldset disabled={saving} className="space-y-5">
      <section className={cardClass}>
        <label className="flex items-center gap-2"><input type="checkbox" checked={tiers} onChange={(e) => setTiers(e.target.checked)} />{t("grid_settings.tiers_enabled")}</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={noOverlap} onChange={(e) => setNoOverlap(e.target.checked)} />{t("grid_solver_settings.unit_nooverlap_title")}</label>
        <p className="text-sm text-slate-500">{t("grid_solver_settings.unit_nooverlap_help")}</p>
        <label className="flex items-center gap-2"><input type="checkbox" checked={overstaffing} onChange={(e) => setOverstaffing(e.target.checked)} />{t("grid_settings.allow_overstaffing")}</label>
      </section>
      <section className={cardClass}>
        <h3 className="font-medium">{t("grid_settings.weekly_hours_range")}</h3>
        <p className="text-sm text-slate-500">{t("grid_settings.hours_blank_help")} {t("grid_settings.hours_slot_alignment", { minutes: grid.cell_size_min })}</p>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th /><th className="p-2 text-left">{t("grid_settings.hours_min")}</th><th className="p-2 text-left">{t("grid_settings.hours_max")}</th></tr></thead>
          <tbody>{rows.map((row) => {
            const label = row === "ALL" ? t("grid_settings.all_participants") : t(`tier.${row.toLowerCase()}` as "tier.primary");
            return <tr key={row}><th className="pr-3 text-left font-medium">{label}</th>{(["min", "max"] as const).map((kind) => <td key={kind} className="p-2"><input aria-label={`${label}: ${t(kind === "min" ? "grid_settings.hours_min" : "grid_settings.hours_max")}`} type="number" min={0} step={grid.cell_size_min / 60} className={inputClass} value={weekly[row]?.[kind] ?? ""} onChange={(e) => setWeekly((prev) => ({ ...prev, [row]: { ...prev[row], [kind]: e.target.value } }))} /></td>)}</tr>;
          })}</tbody></table></div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={strict} onChange={(e) => setStrict(e.target.checked)} />{t("grid_settings.min_hours_week_hard")}</label>
        <p className="text-sm text-slate-500">{t("grid_settings.weekly_soft_help")}</p>
      </section>
      <section className={`${cardClass} grid gap-4 sm:grid-cols-2`}>
        <label>{t("grid_settings.max_hours_day")}<input type="number" min={0} step={grid.cell_size_min / 60} className={`${inputClass} mt-2`} value={daily} onChange={(e) => setDaily(e.target.value)} /></label>
        <label>{t("grid_settings.min_rest_hours")}<input type="number" min={0} step="any" className={`${inputClass} mt-2`} value={rest} onChange={(e) => setRest(e.target.value)} /></label>
        {legacyDaily ? <p className="text-sm text-slate-500 sm:col-span-2">{t("grid_settings.legacy_daily_help")}</p> : null}
      </section>
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
      <div className="text-right"><button type="submit" disabled={!dirty} className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50">{t(saving ? "common.saving" : "common.save")}</button></div>
    </fieldset>
  </form>;
}
