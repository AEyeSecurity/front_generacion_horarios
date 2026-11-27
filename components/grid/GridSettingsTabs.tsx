"use client";
import { LocalizedApiError, normalizeApiError } from "@/lib/api-errors";


import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowLeft,
  CalendarClock,
  LayoutGrid,
  Menu,
  ShieldAlert,
  SlidersHorizontal,
  Users2,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/lib/use-i18n";
import {
  fetchGridResource,
  invalidateGridResource,
  invalidateGridScreenContext,
  primeGridResource,
} from "@/lib/screen-context";
import { normalizeAllowedCellSizesFromConfig } from "@/lib/grid-config";
import GridSchedulingRulesForm from "@/components/grid/GridSchedulingRulesForm";
import GridSolverSettingsForm from "@/components/grid/GridSolverSettingsForm";
import { invalidatePlacementPreviewCacheForGrid } from "@/components/grid/SolveOverlay";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

type SectionId = "main" | "schedule" | "solver" | "units" | "danger";
type OrganizationType = "school" | "work" | "gym" | "private_tutor" | "event" | "other" | "";
type UnitNature = "audience" | "internal" | "none" | "space" | "";
type TimeWindowMode = "SOFT" | "HARD";
type DayHeatmapKey = "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun";
type DayHeatmapValues = Record<DayHeatmapKey, 1 | 2 | 3>;
type DayCode = "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";

type GridSettingsResponse = {
  id?: number;
  name?: string;
  description?: string | null;
  organization_type?: string | null;
  unit_nature?: string | null;
  other_context_description?: string | null;
  days_enabled?: number[] | null;
  day_start?: string | null;
  day_end?: string | null;
  cell_size_min?: number | null;
  cell_size_minutes?: number | null;
  allowed_cell_sizes_min?: number[] | null;
  allowed_cell_size_minutes?: number[] | null;
  allowed_cell_sizes?: number[] | null;
  allowed_cell_size_min?: number[] | null;
  allow_overstaffing?: boolean | null;
  time_window_mode?: string | null;
  timezone?: string | null;
  tiers_enabled?: boolean | null;
  tier_enabled?: boolean | null;
  solver_options?: Record<string, unknown> | null;
  objective_weights?: Record<string, number> | null;
  solver_params?: Record<string, unknown> | null;
  solve_preference?: {
    solver_params?: Record<string, unknown> | null;
    base_weights?: Record<string, unknown> | null;
  } | null;
  base_weights?: Record<string, unknown> | null;
  day_heatmap?: Partial<Record<string, number>> | null;
};

type DraftStructurePayload = {
  days: DayCode[];
  start_time: string;
  end_time: string;
  cell_size_minutes: number;
};

type DraftStructurePreviewResponse = {
  can_apply?: boolean;
  requires_confirmation?: boolean;
  blocking_errors?: unknown[];
  errors?: unknown[];
  warnings?: unknown[];
  impact?: Record<string, unknown> | null;
  new_structure?: Partial<{
    days: Array<DayCode | string | number>;
    time_window_mode: TimeWindowMode;
    start_time: string;
    end_time: string;
    cell_size_minutes: number;
    cell_size_min: number;
  }> | null;
  preview_token?: string;
  preview_id?: string | number;
  token?: string;
};

type SectionOption = {
  id: SectionId;
  label: string;
  description: string;
  icon: LucideIcon;
};

const DAY_INDEX_TO_KEY: Record<number, DayHeatmapKey> = {
  0: "Mon",
  1: "Tue",
  2: "Wed",
  3: "Thu",
  4: "Fri",
  5: "Sat",
  6: "Sun",
};
const DAY_INDEX_TO_CODE: Record<number, DayCode> = {
  0: "MON",
  1: "TUE",
  2: "WED",
  3: "THU",
  4: "FRI",
  5: "SAT",
  6: "SUN",
};
const DAY_CODE_TO_INDEX: Record<string, number> = {
  MON: 0,
  TUE: 1,
  WED: 2,
  THU: 3,
  FRI: 4,
  SAT: 5,
  SUN: 6,
};
function normalizeTime(value: string | null | undefined, fallback = "08:00"): string {
  if (!value) return fallback;
  const raw = String(value).trim();
  if (!raw) return fallback;
  if (raw.length >= 5) return raw.slice(0, 5);
  return fallback;
}

function parseClockToMin(value: string): number {
  const [hRaw, mRaw] = String(value ?? "").split(":");
  const h = Number(hRaw);
  const m = Number(mRaw);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

function normalizeDayIndexes(value: unknown, fallback: number[] = [0, 1, 2, 3, 4]): number[] {
  if (!Array.isArray(value)) return fallback;
  const indexes = value
    .map((entry) => {
      if (typeof entry === "number" || (typeof entry === "string" && /^\d+$/.test(entry))) {
        const parsed = Number(entry);
        return Number.isInteger(parsed) && parsed >= 0 && parsed <= 6 ? parsed : null;
      }
      const code = String(entry ?? "").trim().toUpperCase().slice(0, 3);
      return Object.prototype.hasOwnProperty.call(DAY_CODE_TO_INDEX, code) ? DAY_CODE_TO_INDEX[code] : null;
    })
    .filter((entry): entry is number => entry != null);
  const unique = Array.from(new Set(indexes)).sort((a, b) => a - b);
  return unique.length > 0 ? unique : fallback;
}

function dayIndexesToCodes(days: number[]): DayCode[] {
  return Array.from(new Set(days))
    .sort((a, b) => a - b)
    .map((day) => DAY_INDEX_TO_CODE[day])
    .filter((day): day is DayCode => Boolean(day));
}

function normalizeAllowedCellSizes(data: GridSettingsResponse, currentSize: number, config: unknown): number[] {
  const configSizes = normalizeAllowedCellSizesFromConfig(config);
  if (configSizes.length > 0) return configSizes;

  const responseSizes = normalizeAllowedCellSizesFromConfig(data);
  if (responseSizes.length > 0) return responseSizes;

  return Number.isFinite(currentSize) && currentSize > 0 ? [currentSize] : [];
}

function normalizeTimeWindowMode(value: unknown): TimeWindowMode {
  return String(value ?? "").trim().toUpperCase() === "HARD" ? "HARD" : "SOFT";
}

function flattenApiError(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => normalizeApiError(item));
  return value == null ? [] : [normalizeApiError(value)];
}

function parseApiErrorMessage(raw: string, fallback: string): string { return normalizeApiError(raw, fallback); }

function parseGridDeleteErrorMessage(raw: string, fallback: string, protectedFallback: string): string { return normalizeApiError(raw, fallback); }

function parseJsonObject<T extends object>(raw: string): T {
  if (!raw.trim()) return {} as T;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as T) : ({} as T);
  } catch {
    return {} as T;
  }
}

function getImpactItems(preview: DraftStructurePreviewResponse | null, key: string): unknown[] {
  const value = preview?.impact?.[key];
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object" && Array.isArray((value as { results?: unknown[] }).results)) {
    return (value as { results: unknown[] }).results;
  }
  return [];
}

function hasDraftStructureImpact(preview: DraftStructurePreviewResponse | null): boolean {
  if (!preview?.impact || typeof preview.impact !== "object") return false;
  return Object.values(preview.impact).some((value) => {
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === "number") return value > 0;
    return Boolean(value);
  });
}

function formatUnknownValue(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(formatUnknownValue).filter(Boolean).join(", ");
  if (typeof value === "object") {
    const raw = value as Record<string, unknown>;
    const name =
      raw.name ??
      raw.cell_name ??
      raw.cell ??
      raw.source_cell_name ??
      raw.title ??
      ((raw.type || raw.code || raw.detail || raw.message) ? normalizeApiError(raw) : raw.reason);
    const day = raw.day ?? raw.day_label ?? raw.day_name ?? raw.day_index;
    const start = raw.start_time ?? raw.start ?? raw.start_slot;
    const end = raw.end_time ?? raw.end ?? raw.end_slot;
    const nextStart = raw.new_start_time ?? raw.trimmed_start_time ?? raw.next_start_time;
    const nextEnd = raw.new_end_time ?? raw.trimmed_end_time ?? raw.next_end_time;
    const base = [name, day != null ? `day ${day}` : "", start != null && end != null ? `${start} - ${end}` : ""]
      .filter(Boolean)
      .join(" - ");
    if ((nextStart != null || nextEnd != null) && (start != null || end != null)) {
      return `${base || "Item"} -> ${nextStart ?? start} - ${nextEnd ?? end}`;
    }
    if (base) return base;
    const firstValues = Object.entries(raw)
      .filter(([, entry]) => entry == null || ["string", "number", "boolean"].includes(typeof entry))
      .slice(0, 4)
      .map(([key, entry]) => `${key}: ${String(entry)}`);
    if (firstValues.length > 0) return firstValues.join(", ");
  }
  return "";
}

function formatImpactItems(items: unknown[], fallback: string): string[] {
  if (items.length === 0) return [];
  return items.map((item) => formatUnknownValue(item) || fallback);
}

function SettingsSectionCard({
  title,
  description,
  children,
  tone = "default",
}: {
  title: string;
  description?: string;
  children: ReactNode;
  tone?: "default" | "danger";
}) {
  const toneClass =
    tone === "danger"
      ? "border-red-200 bg-red-50/60 dark:border-red-900/50 dark:bg-red-950/30"
      : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";
  return (
    <section className={`rounded-lg border p-5 shadow-sm ${toneClass}`}>
      <div className="mb-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
        {description ? <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

function SettingsSidebar({
  backHref,
  backLabel,
  contextPrefix,
  gridName,
  gridId,
  notAvailableLabel,
  searchValue,
  searchPlaceholder,
  onSearchChange,
  sections,
  activeSection,
  noSectionsMatchLabel,
  onSectionSelect,
}: {
  backHref: string;
  backLabel: string;
  contextPrefix: string;
  gridName: string;
  gridId: number;
  notAvailableLabel: string;
  searchValue: string;
  searchPlaceholder: string;
  onSearchChange: (value: string) => void;
  sections: SectionOption[];
  activeSection: SectionId;
  noSectionsMatchLabel: string;
  onSectionSelect: (id: SectionId) => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-slate-200 px-5 py-5 dark:border-slate-800">
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 text-sm text-slate-700 transition-colors hover:text-slate-950 dark:text-slate-300 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{backLabel}</span>
        </Link>
        <div className="mt-5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {contextPrefix}
          </p>
          <p className="mt-1 truncate text-base font-semibold text-slate-900 dark:text-slate-100">
            {gridName || notAvailableLabel}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        <input
          type="search"
          value={searchValue}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={searchPlaceholder}
          className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-xs outline-none ring-0 transition focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        <nav className="mt-4 space-y-1">
          {sections.length > 0 ? (
            sections.map((section) => {
              const Icon = section.icon;
              const active = section.id === activeSection;
              return (
                <button
                  key={`settings-section-${section.id}`}
                  type="button"
                  onClick={() => onSectionSelect(section.id)}
                  className={[
                    "flex w-full items-start gap-3 rounded-md border px-3 py-2.5 text-left transition-colors",
                    active
                      ? "border-slate-300 bg-slate-100 text-slate-950 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      : "border-transparent text-slate-700 hover:border-slate-200 hover:bg-slate-50 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800/60",
                  ].join(" ")}
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{section.label}</span>
                    <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{section.description}</span>
                  </span>
                </button>
              );
            })
          ) : (
            <div className="rounded-md border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              {noSectionsMatchLabel}
            </div>
          )}
        </nav>
      </div>
    </div>
  );
}

function DraftStructureImpactList({
  title,
  items,
  fallback,
  tone = "default",
}: {
  title: string;
  items: unknown[];
  fallback: string;
  tone?: "default" | "danger" | "warning";
}) {
  if (items.length === 0) return null;
  const toneClass =
    tone === "danger"
      ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
      : tone === "warning"
      ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
      : "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300";
  return (
    <div className={`rounded-md border px-3 py-2 text-sm ${toneClass}`}>
      <div className="font-medium">{title}</div>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {formatImpactItems(items, fallback).map((line, index) => (
          <li key={`${title}-${index}`}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

export default function GridSettingsTabs({
  gridId,
  backHref,
  initialGrid,
}: {
  gridId: number;
  backHref: string;
  initialGrid?: Record<string, unknown> | null;
}) {
  const initialGridPrimedRef = useRef(false);
  if (initialGrid && !initialGridPrimedRef.current) {
    primeGridResource(gridId, "grid", initialGrid);
    initialGridPrimedRef.current = true;
  }
  const { t } = useI18n();
  const router = useRouter();
  const tt = useCallback(
    (key: string, fallback: string, params?: Record<string, string | number>) => {
      const translated = t(key as never, params);
      return translated === key ? fallback : translated;
    },
    [t],
  );

  const [activeSection, setActiveSection] = useState<SectionId>("main");
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingError, setLoadingError] = useState<string | null>(null);

  const [principalSaving, setPrincipalSaving] = useState(false);
  const [schedulePreviewing, setSchedulePreviewing] = useState(false);
  const [scheduleApplying, setScheduleApplying] = useState(false);
  const [tabError, setTabError] = useState<string | null>(null);
  const [tabSaved, setTabSaved] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [organizationType, setOrganizationType] = useState<OrganizationType>("");
  const [unitNature, setUnitNature] = useState<UnitNature>("");
  const [otherContextDescription, setOtherContextDescription] = useState("");
  const [daysEnabled, setDaysEnabled] = useState<number[]>([0, 1, 2, 3, 4]);
  const [dayStart, setDayStart] = useState("08:00");
  const [dayEnd, setDayEnd] = useState("20:00");
  const [cellSizeMin, setCellSizeMin] = useState(60);
  const [allowedCellSizes, setAllowedCellSizes] = useState<number[]>([]);
  const [timeWindowMode, setTimeWindowMode] = useState<TimeWindowMode>("SOFT");
  const [timezone, setTimezone] = useState<string | null>(null);
  const [draftStructurePreview, setDraftStructurePreview] = useState<DraftStructurePreviewResponse | null>(null);
  const [draftStructureDialogOpen, setDraftStructureDialogOpen] = useState(false);
  const clearDraftStructurePreview = useCallback(() => {
    setDraftStructurePreview(null);
    setDraftStructureDialogOpen(false);
  }, []);

  const initialOrganizationRef = useRef<OrganizationType>("");
  const initialUnitNatureRef = useRef<UnitNature>("");
  const initialDaysEnabledRef = useRef<number[]>([0, 1, 2, 3, 4]);
  const initialDayStartRef = useRef("08:00");
  const initialDayEndRef = useRef("20:00");
  const initialCellSizeMinRef = useRef(60);
  const initialTimeWindowModeRef = useRef<TimeWindowMode>("SOFT");
  const persistedGridNameRef = useRef("");

  const [dayHeatmapValues, setDayHeatmapValues] = useState<DayHeatmapValues>({
    Mon: 1,
    Tue: 1,
    Wed: 1,
    Thu: 1,
    Fri: 1,
    Sat: 1,
    Sun: 1,
  });


  const orgOptions = useMemo(
    () => [
      { value: "school" as const, label: tt("solver_wizard.org_type_school", "School") },
      { value: "work" as const, label: tt("solver_wizard.org_type_work", "Work") },
      { value: "gym" as const, label: tt("solver_wizard.org_type_gym", "Gym") },
      { value: "private_tutor" as const, label: tt("solver_wizard.org_type_private_tutor", "Private Tutor") },
      { value: "event" as const, label: tt("solver_wizard.org_type_event", "Event") },
      { value: "other" as const, label: tt("solver_wizard.org_type_other", "Other") },
    ],
    [tt],
  );

  const unitNatureOptions = useMemo(
    () => [
      { value: "audience" as const, label: tt("grid_settings.unit_nature_audience", "Audience") },
      { value: "internal" as const, label: tt("grid_settings.unit_nature_internal", "Internal") },
      { value: "none" as const, label: tt("grid_settings.unit_nature_none", "None") },
      { value: "space" as const, label: tt("grid_settings.unit_nature_space", "Space") },
    ],
    [tt],
  );

  const dayOptions = useMemo(
    () => [
      { value: 0, label: t("day.mon_short") },
      { value: 1, label: t("day.tue_short") },
      { value: 2, label: t("day.wed_short") },
      { value: 3, label: t("day.thu_short") },
      { value: 4, label: t("day.fri_short") },
      { value: 5, label: t("day.sat_short") },
      { value: 6, label: t("day.sun_short") },
    ],
    [t],
  );

  const timeWindowModeOptions = useMemo(
    () => [
      { value: "SOFT" as const, label: tt("grid_settings.time_window_mode_soft", "Soft windows") },
      { value: "HARD" as const, label: tt("grid_settings.time_window_mode_hard", "Hard windows") },
    ],
    [tt],
  );

  const sectionOptions = useMemo<SectionOption[]>(
    () => [
      {
        id: "main",
        label: tt("grid_settings.main_tab", "Main"),
        description: tt("grid_settings.main_tab_desc", "Basic grid identity and context."),
        icon: LayoutGrid,
      },
      {
        id: "schedule",
        label: tt("grid_settings.schedule_tab", "Schedule"),
        description: tt("grid_settings.schedule_tab_desc", "Schedule boundaries, days, and time resolution."),
        icon: CalendarClock,
      },
      {
        id: "solver",
        label: tt("grid_settings.solver_tab", "Solver"),
        description: tt("grid_settings.solver_tab_desc", "Optimization priorities and solver constraints."),
        icon: SlidersHorizontal,
      },
      {
        id: "units",
        label: tt("grid_settings.units_tab", "Units"),
        description: tt("grid_settings.units_tab_desc", "Unit and participant constraint configuration."),
        icon: Users2,
      },
      {
        id: "danger",
        label: tt("grid_settings.danger_tab", "Danger Zone"),
        description: tt("grid_settings.danger_tab_desc", "Destructive actions that permanently affect this grid."),
        icon: ShieldAlert,
      },
    ],
    [tt],
  );

  const filteredSectionOptions = useMemo(() => {
    const query = sidebarSearch.trim().toLowerCase();
    if (!query) return sectionOptions;
    return sectionOptions.filter((section) =>
      `${section.label} ${section.description}`.toLowerCase().includes(query),
    );
  }, [sectionOptions, sidebarSearch]);

  const activeSectionMeta = useMemo(
    () => sectionOptions.find((section) => section.id === activeSection) ?? sectionOptions[0],
    [activeSection, sectionOptions],
  );

  const selectSection = useCallback((section: SectionId) => {
    setActiveSection(section);
    setTabError(null);
    setTabSaved(null);
    setMobileSidebarOpen(false);
  }, []);

  const showRegenerationWarning = useMemo(
    () => organizationType !== initialOrganizationRef.current || unitNature !== initialUnitNatureRef.current,
    [organizationType, unitNature],
  );
  const sortedDaysEnabled = useMemo(
    () => Array.from(new Set(daysEnabled)).sort((a, b) => a - b),
    [daysEnabled],
  );
  const draftStructureChanged = useMemo(
    () =>
      sortedDaysEnabled.join(",") !== initialDaysEnabledRef.current.join(",") ||
      dayStart !== initialDayStartRef.current ||
      dayEnd !== initialDayEndRef.current ||
      Number(cellSizeMin) !== Number(initialCellSizeMinRef.current),
    [cellSizeMin, dayEnd, dayStart, sortedDaysEnabled],
  );
  const timeWindowModeChanged = timeWindowMode !== initialTimeWindowModeRef.current;
  const unsupportedCellSize = !allowedCellSizes.includes(Number(cellSizeMin));
  const scheduleSettingsChanged = draftStructureChanged || timeWindowModeChanged;

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setLoadingError(null);
    setTabError(null);
    setTabSaved(null);
    try {
      const [data, configResponse] = await Promise.all([
        fetchGridResource<GridSettingsResponse>(gridId, "grid", {
          fallback: async () => {
            const response = await fetch(`/api/grids/${encodeURIComponent(String(gridId))}`, { cache: "no-store" });
            if (!response.ok) {
              const raw = await response.text().catch(() => "");
              throw new LocalizedApiError(parseApiErrorMessage(raw, tt("grid_settings.load_failed", "Could not load grid settings.")));
            }
            return response.json().catch(() => ({}));
          },
        }),
        fetch("/api/grids/config/", { cache: "no-store" }).catch(() => null),
      ]);
      const configData = configResponse?.ok ? await configResponse.json().catch(() => ({})) : null;
      const loadedName = String(data.name ?? "");
      setName(loadedName);
      persistedGridNameRef.current = loadedName.trim();
      setDescription(String(data.description ?? ""));
      const org = (String(data.organization_type ?? "").trim() || "") as OrganizationType;
      const unit = (String(data.unit_nature ?? "").trim() || "") as UnitNature;
      setOrganizationType(org);
      setUnitNature(unit);
      setOtherContextDescription(String(data.other_context_description ?? ""));
      const loadedDays = normalizeDayIndexes(data.days_enabled, [0, 1, 2, 3, 4]);
      const loadedDayStart = normalizeTime(data.day_start, "08:00");
      const loadedDayEnd = normalizeTime(data.day_end, "20:00");
      const loadedCellSize = Number.isFinite(Number(data.cell_size_minutes ?? data.cell_size_min))
        ? Number(data.cell_size_minutes ?? data.cell_size_min)
        : 60;
      const loadedTimeWindowMode = normalizeTimeWindowMode(data.time_window_mode);
      setDaysEnabled(loadedDays);
      setDayStart(loadedDayStart);
      setDayEnd(loadedDayEnd);
      setCellSizeMin(loadedCellSize);
      setAllowedCellSizes(normalizeAllowedCellSizes(data, loadedCellSize, configData));
      setTimeWindowMode(loadedTimeWindowMode);
      setTimezone(data.timezone ?? null);

      initialOrganizationRef.current = org;
      initialUnitNatureRef.current = unit;
      initialDaysEnabledRef.current = loadedDays;
      initialDayStartRef.current = loadedDayStart;
      initialDayEndRef.current = loadedDayEnd;
      initialCellSizeMinRef.current = loadedCellSize;
      initialTimeWindowModeRef.current = loadedTimeWindowMode;

      const normalizedHeatmap: DayHeatmapValues = {
        Mon: 1,
        Tue: 1,
        Wed: 1,
        Thu: 1,
        Fri: 1,
        Sat: 1,
        Sun: 1,
      };
      const heatmapSource = data.day_heatmap ?? {};
      for (const [key, rawValue] of Object.entries(heatmapSource)) {
        const idx = Number(key);
        if (!Number.isInteger(idx) || idx < 0 || idx > 6) continue;
        const dayKey = DAY_INDEX_TO_KEY[idx];
        const numeric = Number(rawValue);
        normalizedHeatmap[dayKey] = numeric === 2 ? 2 : numeric === 3 ? 3 : 1;
      }
      setDayHeatmapValues(normalizedHeatmap);
    } catch (error: unknown) {
      setLoadingError(normalizeApiError(error, tt("grid_settings.load_failed", "Could not load grid settings.")));
    } finally {
      setLoading(false);
    }
  }, [gridId, tt]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const patchGrid = useCallback(
    async (payload: Record<string, unknown>, fallbackErrorKey = "grid_settings.save_failed") => {
      const response = await fetch(`/api/grids/${encodeURIComponent(String(gridId))}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const raw = await response.text().catch(() => "");
        throw new LocalizedApiError(parseApiErrorMessage(raw, tt(fallbackErrorKey, "Could not save settings.")));
      }
      const data = await response.json().catch(() => ({}));
      invalidateGridResource(gridId, "grid");
      invalidateGridScreenContext(gridId, "draft");
      return data;
    },
    [gridId, tt],
  );

  const patchScheduleGridSettings = useCallback(async () => {
    const payload: Record<string, unknown> = {};
    if (timeWindowModeChanged) payload.time_window_mode = timeWindowMode;
    if (Object.keys(payload).length === 0) return false;

    await patchGrid(payload, "grid_settings.save_principal_failed");
    if (timeWindowModeChanged) initialTimeWindowModeRef.current = timeWindowMode;
    invalidateGridScreenContext(gridId, "draft");
    invalidateGridScreenContext(gridId, "published");
    invalidatePlacementPreviewCacheForGrid(gridId);
    return true;
  }, [
    gridId,
    patchGrid,
    timeWindowMode,
    timeWindowModeChanged,
  ]);

  const buildDraftStructurePayload = useCallback(
    (): DraftStructurePayload => ({
      days: dayIndexesToCodes(sortedDaysEnabled),
      start_time: dayStart,
      end_time: dayEnd,
      cell_size_minutes: Number(cellSizeMin),
    }),
    [cellSizeMin, dayEnd, dayStart, sortedDaysEnabled],
  );

  const applyStructureToLocalState = useCallback(
    (structure: DraftStructurePreviewResponse["new_structure"] | undefined | null, fallback: DraftStructurePayload) => {
      const nextDays = normalizeDayIndexes(structure?.days, sortedDaysEnabled);
      const nextStart = normalizeTime(structure?.start_time, fallback.start_time);
      const nextEnd = normalizeTime(structure?.end_time, fallback.end_time);
      const nextCellSizeRaw = Number(structure?.cell_size_minutes ?? structure?.cell_size_min ?? fallback.cell_size_minutes);
      const nextCellSize = Number.isFinite(nextCellSizeRaw) ? nextCellSizeRaw : fallback.cell_size_minutes;
      setDaysEnabled(nextDays);
      setDayStart(nextStart);
      setDayEnd(nextEnd);
      setCellSizeMin(nextCellSize);
      initialDaysEnabledRef.current = nextDays;
      initialDayStartRef.current = nextStart;
      initialDayEndRef.current = nextEnd;
      initialCellSizeMinRef.current = nextCellSize;
    },
    [sortedDaysEnabled],
  );

  const applyDraftStructure = useCallback(
    async (preview: DraftStructurePreviewResponse | null) => {
      const payload = buildDraftStructurePayload();
      const applyPayload: Record<string, unknown> = {
        ...payload,
        confirmed: true,
      };
      const previewToken = preview?.preview_token ?? preview?.preview_id ?? preview?.token;
      if (previewToken != null) applyPayload.preview_token = previewToken;

      setScheduleApplying(true);
      setTabError(null);
      setTabSaved(null);
      try {
        const response = await fetch(`/api/grids/${encodeURIComponent(String(gridId))}/draft-structure/apply/`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(applyPayload),
        });
        const rawText = await response.text().catch(() => "");
        if (!response.ok) {
          throw new LocalizedApiError(parseApiErrorMessage(rawText, tt("grid_settings.draft_structure_apply_failed", "Could not update draft structure.")));
        }
        const data = parseJsonObject<Record<string, unknown>>(rawText);

        applyStructureToLocalState(
          ((data.new_structure ?? data.structure) as DraftStructurePreviewResponse["new_structure"]) ??
            preview?.new_structure,
          payload,
        );
        invalidateGridResource(gridId, "grid");
        await patchScheduleGridSettings();
        invalidateGridScreenContext(gridId, "draft");
        invalidatePlacementPreviewCacheForGrid(gridId);
        clearDraftStructurePreview();
        const msg = tt("grid_settings.draft_structure_updated", "Draft structure updated.");
        setTabSaved(
          `${msg} ${tt(
            "grid_settings.draft_structure_publish_note",
            "Published schedule remains unchanged until you publish the draft.",
          )}`,
        );
        toast.success(msg);
        router.refresh();
      } catch (error: unknown) {
        const msg =
          normalizeApiError(error, tt("grid_settings.draft_structure_apply_failed", "Could not update draft structure."));
        setTabError(msg);
        toast.error(msg);
      } finally {
        setScheduleApplying(false);
      }
    },
    [
      applyStructureToLocalState,
      buildDraftStructurePayload,
      clearDraftStructurePreview,
      gridId,
      patchScheduleGridSettings,
      router,
      tt,
    ],
  );

  const previewDraftStructure = async () => {
    setTabSaved(null);
    setTabError(null);
    setDraftStructurePreview(null);
    setDraftStructureDialogOpen(false);
    if (parseClockToMin(dayEnd) <= parseClockToMin(dayStart)) {
      const msg = tt("grid_settings.end_time_after_start", "Day end must be after day start.");
      setTabError(msg);
      toast.error(msg);
      return;
    }
    if (sortedDaysEnabled.length === 0) {
      const msg = tt("grid_settings.days_required", "Select at least one day.");
      setTabError(msg);
      toast.error(msg);
      return;
    }
    if (unsupportedCellSize) {
      const msg = tt("grid_settings.unsupported_cell_size", "This cell size is not supported.");
      setTabError(msg);
      toast.error(msg);
      return;
    }
    if (!draftStructureChanged) {
      if (!timeWindowModeChanged) return;
      setScheduleApplying(true);
      try {
        await patchScheduleGridSettings();
        const msg = tt("grid_settings.saved", "Saved.");
        setTabSaved(msg);
        toast.success(msg);
        router.refresh();
      } catch (error: unknown) {
        const msg = normalizeApiError(error, tt("grid_settings.save_principal_failed", "Could not save principal settings."));
        setTabError(msg);
        toast.error(msg);
      } finally {
        setScheduleApplying(false);
      }
      return;
    }

    const payload = buildDraftStructurePayload();
    setSchedulePreviewing(true);
    try {
      const response = await fetch(`/api/grids/${encodeURIComponent(String(gridId))}/draft-structure/preview/`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const rawText = await response.text().catch(() => "");
      if (!response.ok) {
        throw new LocalizedApiError(parseApiErrorMessage(rawText, tt("grid_settings.draft_structure_preview_failed", "Could not preview draft structure changes.")));
      }
      const data = parseJsonObject<DraftStructurePreviewResponse>(rawText);
      setDraftStructurePreview(data);
      setDraftStructureDialogOpen(true);
    } catch (error: unknown) {
      const msg =
        normalizeApiError(error, tt("grid_settings.draft_structure_preview_failed", "Could not preview draft structure changes."));
      setTabError(msg);
      toast.error(msg);
    } finally {
      setSchedulePreviewing(false);
    }
  };

  const savePrincipal = async () => {
    setTabSaved(null);
    setTabError(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      const msg = tt("grid_settings.name_required", "Name is required.");
      setTabError(msg);
      toast.error(msg);
      return;
    }
    if (parseClockToMin(dayEnd) <= parseClockToMin(dayStart)) {
      const msg = tt("grid_settings.end_time_after_start", "Day end must be after day start.");
      setTabError(msg);
      toast.error(msg);
      return;
    }
    if (daysEnabled.length === 0) {
      const msg = tt("grid_settings.days_required", "Select at least one day.");
      setTabError(msg);
      toast.error(msg);
      return;
    }
    if (organizationType === "other" && otherContextDescription.trim().length === 0) {
      const msg = tt("grid_settings.other_context_required", "Please describe the context for organization type 'other'.");
      setTabError(msg);
      toast.error(msg);
      return;
    }

    setPrincipalSaving(true);
    try {
      await patchGrid(
        {
          name: trimmedName,
          description: description.trim() ? description.trim() : "",
          organization_type: organizationType || null,
          unit_nature: unitNature || null,
          other_context_description: organizationType === "other" ? otherContextDescription.trim() : null,
        },
        "grid_settings.save_principal_failed",
      );

      if (showRegenerationWarning) {
        invalidateGridResource(gridId, "units");
        invalidateGridResource(gridId, "categories");
        invalidateGridResource(gridId, "category_values");
        invalidateGridResource(gridId, "cells");
        invalidateGridResource(gridId, "bundles");
      }

      initialOrganizationRef.current = organizationType;
      initialUnitNatureRef.current = unitNature;
      await loadSettings();
      const msg = tt("grid_settings.saved", "Saved.");
      setTabSaved(msg);
      toast.success(msg);
    } catch (error: unknown) {
      const msg = normalizeApiError(error, tt("grid_settings.save_principal_failed", "Could not save principal settings."));
      setTabError(msg);
      toast.error(msg);
    } finally {
      setPrincipalSaving(false);
    }
  };

  const canConfirmDelete =
    persistedGridNameRef.current.length > 0 && deleteConfirmText.trim() === persistedGridNameRef.current;

  const deleteGrid = async () => {
    if (!canConfirmDelete || deleteBusy) return;
    setDeleteBusy(true);
    setTabError(null);
    setTabSaved(null);
    try {
      const id = encodeURIComponent(String(gridId));
      const response = await fetch(`/api/grids/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const raw = await response.text().catch(() => "");
        throw new LocalizedApiError(
          parseGridDeleteErrorMessage(
            raw,
            tt("grid_settings.delete_grid_failed", "Could not delete grid."),
            tt(
              "grid_settings.delete_grid_protected",
              "The grid could not be deleted because it still has related data.",
            ),
          ),
        );
      }
      toast.success(tt("grid_settings.delete_grid_deleted", "Grid deleted."));
      setDeleteDialogOpen(false);
      setDeleteConfirmText("");
      router.replace("/dashboard");
      router.refresh();
    } catch (error: unknown) {
      const message =
        normalizeApiError(error, tt("grid_settings.delete_grid_failed", "Could not delete grid."));
      setTabError(message);
      toast.error(message);
    } finally {
      setDeleteBusy(false);
    }
  };

  const sidebarProps = {
    backHref,
    backLabel: tt("grid_settings.back_to_app", "Back to app"),
    contextPrefix: tt("grid_settings.context_prefix", "Grid"),
    gridName: name.trim() || persistedGridNameRef.current,
    gridId,
    notAvailableLabel: tt("grid_settings.not_available", "Not available"),
    searchValue: sidebarSearch,
    searchPlaceholder: tt("grid_settings.search_settings", "Search settings..."),
    onSearchChange: setSidebarSearch,
    sections: filteredSectionOptions,
    activeSection,
    noSectionsMatchLabel: tt("grid_settings.no_sections_match", "No sections match your search."),
    onSectionSelect: selectSection,
  };

  const headerTitle = tt("grid_settings.page_heading", "Grid Configuration");
  const sectionCardInputClass =
    "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
  const solverDayHeatmap = useMemo<Partial<Record<string, number>>>(() => {
    const mapped: Partial<Record<string, number>> = {};
    for (const [index, dayKey] of Object.entries(DAY_INDEX_TO_KEY)) {
      mapped[index] = dayHeatmapValues[dayKey];
    }
    return mapped;
  }, [dayHeatmapValues]);
  const draftStructureBlockingErrors = [
    ...flattenApiError(draftStructurePreview?.blocking_errors ?? []),
    ...(draftStructurePreview?.can_apply === false
      ? flattenApiError(draftStructurePreview?.errors ?? [])
      : []),
  ];
  const draftStructureLockedPlacements = getImpactItems(draftStructurePreview, "locked_placements_blocking");
  const draftStructureIncompatibleEntities = getImpactItems(draftStructurePreview, "cell_size_incompatible_entities");
  const draftStructureBlocksApply =
    draftStructurePreview?.can_apply === false ||
    draftStructureBlockingErrors.length > 0 ||
    draftStructureLockedPlacements.length > 0 ||
    draftStructureIncompatibleEntities.length > 0;
  const draftStructureWarnings = flattenApiError(draftStructurePreview?.warnings ?? []);
  const draftStructurePlacementsToUnassign = getImpactItems(draftStructurePreview, "placements_to_unassign");
  const draftStructureBlockagesToDelete = getImpactItems(draftStructurePreview, "blockages_to_delete");
  const draftStructureBlockagesToTrim = getImpactItems(draftStructurePreview, "blockages_to_trim");
  const draftStructureAvailabilityAffected = getImpactItems(draftStructurePreview, "availability_rules_affected");
  const draftStructureTimeRangesAffected = getImpactItems(draftStructurePreview, "time_ranges_affected");

  if (loading) {
    return (
      <div className="min-h-dvh bg-slate-50 dark:bg-slate-950">
        <div className="mx-auto grid min-h-dvh max-w-[1600px] grid-cols-1 md:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="hidden md:block border-r bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="sticky top-0 h-dvh overflow-y-auto p-4">
              <SettingsSidebar {...sidebarProps} />
            </div>
          </aside>
          <main className="min-w-0">
            <div className="px-4 py-6 md:px-8 md:py-8">
              <div className="mx-auto max-w-5xl rounded-lg border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">{headerTitle}</h1>
                <p className="mt-4 text-sm text-slate-600 dark:text-slate-400">
                  {tt("grid_settings.loading", "Loading settings...")}
                </p>
              </div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (loadingError) {
    return (
      <div className="min-h-dvh bg-slate-50 dark:bg-slate-950">
        <div className="mx-auto grid min-h-dvh max-w-[1600px] grid-cols-1 md:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="hidden md:block border-r bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="sticky top-0 h-dvh overflow-y-auto p-4">
              <SettingsSidebar {...sidebarProps} />
            </div>
          </aside>
          <main className="min-w-0">
            <div className="px-4 py-6 md:px-8 md:py-8">
              <div className="mx-auto max-w-5xl rounded-lg border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">{headerTitle}</h1>
                <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {loadingError}
                </div>
              </div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="min-h-dvh bg-slate-50 dark:bg-slate-950">
        <div className="mx-auto grid min-h-dvh max-w-[1600px] grid-cols-1 md:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="hidden md:block border-r bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="sticky top-0 h-dvh overflow-y-auto p-4">
              <SettingsSidebar {...sidebarProps} />
            </div>
          </aside>

          <div className="min-w-0">
            <div className="md:hidden border-b border-slate-200 bg-slate-50/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/80">
              <div className="mx-auto flex w-full max-w-[1040px] items-center gap-3 px-4 py-3 sm:px-6">
                <button
                  type="button"
                  title={tt("grid_settings.open_sections", "Sections")}
                  aria-label={tt("grid_settings.open_sections", "Sections")}
                  onClick={() => setMobileSidebarOpen(true)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{tt("grid_settings.sections_label", "Navigation")}</p>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{activeSectionMeta?.label || ""}</p>
                </div>
              </div>
            </div>

            <main className="px-4 py-6 md:px-8 md:py-8">
              <div className="mx-auto max-w-5xl space-y-6">
                <header>
                  <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">{headerTitle}</h1>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                    {tt("grid_settings.subtitle", "Configure schedule, solver behavior, units, and participants.")}
                  </p>
                </header>

                {tabError ? (
                  <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                    {tabError}
                  </div>
                ) : null}
                {tabSaved ? (
                  <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                    {tabSaved}
                  </div>
                ) : null}

                <div className="space-y-4">
                {activeSection === "main" ? (
                  <SettingsSectionCard
                    title={tt("grid_settings.main_tab", "Main")}
                    description={tt("grid_settings.main_tab_desc", "Basic grid identity and context.")}
                  >
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                          {tt("grid_settings.name", "Name")}
                        </label>
                        <input
                          type="text"
                          maxLength={200}
                          value={name}
                          onChange={(event) => setName(event.target.value)}
                          className={sectionCardInputClass}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                          {tt("grid_settings.description", "Description")}
                        </label>
                        <textarea
                          value={description}
                          onChange={(event) => setDescription(event.target.value)}
                          className={`${sectionCardInputClass} h-24`}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                          {tt("grid_settings.organization_type", "Organization Type")}
                        </label>
                        <select
                          value={organizationType}
                          onChange={(event) => setOrganizationType(event.target.value as OrganizationType)}
                          className={sectionCardInputClass}
                        >
                          <option value="">{tt("grid_settings.select_option", "Select...")}</option>
                          {orgOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                          {tt("grid_settings.unit_nature", "Unit Nature")}
                        </label>
                        <select
                          value={unitNature}
                          onChange={(event) => setUnitNature(event.target.value as UnitNature)}
                          className={sectionCardInputClass}
                        >
                          <option value="">{tt("grid_settings.select_option", "Select...")}</option>
                          {unitNatureOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      {organizationType === "other" ? (
                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                            {tt("grid_settings.other_context_description", "Other Context Description")}
                          </label>
                          <input
                            type="text"
                            maxLength={500}
                            value={otherContextDescription}
                            onChange={(event) => setOtherContextDescription(event.target.value)}
                            className={sectionCardInputClass}
                          />
                        </div>
                      ) : null}
                    </div>

                    {showRegenerationWarning ? (
                      <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-300">
                        {tt(
                          "grid_settings.regeneration_warning",
                          "Changing organization type or unit nature will regenerate solver_profile and objective_weights on backend.",
                        )}
                      </div>
                    ) : null}

                    <div className="mt-5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => void savePrincipal()}
                        disabled={principalSaving}
                        className="rounded-md bg-black px-4 py-2 text-sm text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
                      >
                        {principalSaving ? tt("common.saving", "Saving...") : tt("common.save", "Save")}
                      </button>
                    </div>
                  </SettingsSectionCard>
                ) : null}

                {activeSection === "schedule" ? (
                  <SettingsSectionCard
                    title={tt("grid_settings.schedule_tab", "Schedule")}
                    description={tt("grid_settings.schedule_tab_desc", "Schedule boundaries, days, and time resolution.")}
                  >
                    <div className="mb-4 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300">
                      {tt(
                        "grid_settings.draft_structure_notice",
                        "Structure changes apply to the draft only. Published schedules will not change until the draft is published.",
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <div className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                          {tt("grid_settings.days_enabled", "Days Enabled")}
                        </div>
                        <div className="flex flex-wrap gap-3">
                          {dayOptions.map((day) => (
                            <label key={day.value} className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                              <input
                                type="checkbox"
                                checked={daysEnabled.includes(day.value)}
                                onChange={(event) => {
                                  clearDraftStructurePreview();
                                  setDaysEnabled((prev) => {
                                    if (event.target.checked) {
                                      return Array.from(new Set([...prev, day.value])).sort((a, b) => a - b);
                                    }
                                    return prev.filter((v) => v !== day.value);
                                  });
                                }}
                              />
                              <span>{day.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                          {tt("grid_settings.day_start", "Day Start")}
                        </label>
                        <input
                          type="time"
                          value={dayStart}
                          onChange={(event) => {
                            clearDraftStructurePreview();
                            setDayStart(event.target.value);
                          }}
                          className={sectionCardInputClass}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                          {tt("grid_settings.day_end", "Day End")}
                        </label>
                        <input
                          type="time"
                          value={dayEnd}
                          onChange={(event) => {
                            clearDraftStructurePreview();
                            setDayEnd(event.target.value);
                          }}
                          className={sectionCardInputClass}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                          {tt("grid_settings.cell_size", "Cell Size")}
                        </label>
                        <select
                          value={String(cellSizeMin)}
                          onChange={(event) => {
                            clearDraftStructurePreview();
                            setCellSizeMin(Number(event.target.value) || 60);
                          }}
                          className={sectionCardInputClass}
                        >
                          {allowedCellSizes.map((minutes) => (
                            <option key={minutes} value={minutes}>
                              {minutes} {t("common.minutes_short")}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                          {tt("grid_settings.timezone", "Timezone")}
                        </label>
                        <div className={`${sectionCardInputClass} bg-slate-50 text-slate-700 dark:bg-slate-800 dark:text-slate-200`}>
                          {timezone || tt("grid_settings.not_available", "Not available")}
                        </div>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                          {tt("grid_settings.time_window_mode", "Time window mode")}
                        </label>
                        <select
                          value={timeWindowMode}
                          onChange={(event) => {
                            clearDraftStructurePreview();
                            setTimeWindowMode(normalizeTimeWindowMode(event.target.value));
                          }}
                          className={sectionCardInputClass}
                        >
                          {timeWindowModeOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {tt(
                            "grid_settings.time_window_mode_help",
                            "Soft windows allow backend warnings. Hard windows make backend preview reject out-of-window drops.",
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="mt-5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => void previewDraftStructure()}
                        disabled={
                          schedulePreviewing ||
                          scheduleApplying ||
                          !scheduleSettingsChanged ||
                          unsupportedCellSize
                        }
                        className="rounded-md bg-black px-4 py-2 text-sm text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
                      >
                        {schedulePreviewing
                          ? tt("grid_settings.previewing_changes", "Previewing...")
                          : scheduleApplying
                          ? tt("grid_settings.applying_changes", "Applying...")
                          : draftStructureChanged
                          ? tt("grid_settings.preview_structure_changes", "Preview changes")
                          : tt("common.save", "Save")}
                      </button>
                    </div>
                  </SettingsSectionCard>
                ) : null}

                {activeSection === "solver" ? (
                  <SettingsSectionCard
                    title={tt("grid_settings.solver_tab", "Solver")}
                    description={tt("grid_settings.solver_tab_desc", "Optimization priorities and solver constraints.")}
                  >
                    <GridSolverSettingsForm
                      gridId={gridId}
                      daysEnabled={daysEnabled}
                      horizonStart={dayStart}
                      horizonEnd={dayEnd}
                      initialDayHeatmap={solverDayHeatmap}
                      cellSizeMin={cellSizeMin}
                    />
                  </SettingsSectionCard>
                ) : null}

                {activeSection === "units" ? <GridSchedulingRulesForm gridId={gridId} /> : null}

                {activeSection === "danger" ? (
                  <SettingsSectionCard
                    tone="danger"
                    title={tt("grid_settings.delete_grid_section_title", "Delete grid")}
                    description={tt(
                      "grid_settings.delete_grid_section_help",
                      "Delete this grid permanently. You will be asked to type the grid name to confirm.",
                    )}
                  >
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setDeleteDialogOpen(true)}
                        className="rounded-md bg-red-600 px-4 py-2 text-sm text-white transition-colors hover:bg-red-700"
                      >
                        {tt("grid_settings.delete_grid_button", "Delete grid")}
                      </button>
                    </div>
                  </SettingsSectionCard>
                ) : null}
              </div>
              </div>
            </main>
          </div>
        </div>
      </div>

      <div className="md:hidden">
        <Sheet open={mobileSidebarOpen} onOpenChange={setMobileSidebarOpen}>
          <SheetContent side="left" className="w-[320px] p-0 sm:w-[360px]">
            <SheetHeader className="sr-only">
              <SheetTitle>{tt("grid_settings.sections_label", "Navigation")}</SheetTitle>
            </SheetHeader>
            <div className="h-full overflow-y-auto p-4">
              <SettingsSidebar {...sidebarProps} />
            </div>
          </SheetContent>
        </Sheet>
      </div>

      <Dialog
        open={draftStructureDialogOpen}
        onOpenChange={(open) => {
          if (scheduleApplying) return;
          setDraftStructureDialogOpen(open);
          if (!open) setDraftStructurePreview(null);
        }}
      >
        <DialogContent className="max-w-2xl p-0">
          <div className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col">
          <DialogHeader className="shrink-0 border-b px-6 py-4 pr-12">
            <DialogTitle>
              {tt("grid_settings.draft_structure_dialog_title", "Apply structure changes to draft?")}
            </DialogTitle>
            <DialogDescription>
              {tt(
                "grid_settings.draft_structure_dialog_description",
                "This change will affect the current draft only. The published schedule will not change until you publish the draft.",
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4 space-y-3">
            {draftStructureBlockingErrors.length > 0 ? (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                <div className="font-medium">{tt("grid_settings.draft_structure_blocking_errors", "Blocking errors")}</div>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {draftStructureBlockingErrors.map((line, index) => (
                    <li key={`draft-structure-blocking-${index}`}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {draftStructureWarnings.length > 0 ? (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                <div className="font-medium">{tt("grid_settings.draft_structure_warnings", "Warnings")}</div>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {draftStructureWarnings.map((line, index) => (
                    <li key={`draft-structure-warning-${index}`}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <DraftStructureImpactList
              title={tt(
                "grid_settings.placements_to_unassign",
                "The following draft placements will be unassigned:",
              )}
              items={draftStructurePlacementsToUnassign}
              fallback={tt("grid_settings.placement_item", "Placement")}
            />
            <DraftStructureImpactList
              title={tt(
                "grid_settings.locked_placements_blocking",
                "This change cannot be applied because some locked placements would be affected:",
              )}
              items={draftStructureLockedPlacements}
              fallback={tt("grid_settings.placement_item", "Placement")}
              tone="danger"
            />
            <DraftStructureImpactList
              title={tt(
                "grid_settings.blockages_to_delete",
                "The following blockages will be deleted from the draft:",
              )}
              items={draftStructureBlockagesToDelete}
              fallback={tt("grid_settings.blockage_item", "Blockage")}
              tone="warning"
            />
            <DraftStructureImpactList
              title={tt("grid_settings.blockages_to_trim", "The following blockages will be adapted:")}
              items={draftStructureBlockagesToTrim}
              fallback={tt("grid_settings.blockage_item", "Blockage")}
              tone="warning"
            />
            <DraftStructureImpactList
              title={tt(
                "grid_settings.cell_size_incompatible_entities",
                "This cell size cannot be applied because some entities cannot be represented in the new grid granularity.",
              )}
              items={draftStructureIncompatibleEntities}
              fallback={tt("grid_settings.entity_item", "Entity")}
              tone="danger"
            />

            {draftStructureAvailabilityAffected.length > 0 ? (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                {tt(
                  "grid_settings.availability_rules_affected",
                  "Availability rules will be preserved, but only the part that fits the new draft structure will be rendered.",
                )}
              </div>
            ) : null}
            {draftStructureTimeRangesAffected.length > 0 ? (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                {tt(
                  "grid_settings.time_ranges_affected",
                  "Time ranges will be preserved in structure metadata and adjusted for the current draft view when applicable.",
                )}
              </div>
            ) : null}

            {!draftStructureBlocksApply && !hasDraftStructureImpact(draftStructurePreview) && draftStructureWarnings.length === 0 ? (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                {tt("grid_settings.no_destructive_impact", "No destructive impact was reported by the preview.")}
              </div>
            ) : null}
          </div>

          <DialogFooter className="shrink-0 items-center justify-between gap-3 border-t px-6 py-4 sm:justify-between">
            <button
              type="button"
              className="rounded border px-4 py-2 text-sm hover:bg-gray-50"
              disabled={scheduleApplying}
              onClick={() => {
                setDraftStructureDialogOpen(false);
                setDraftStructurePreview(null);
              }}
            >
              {tt("common.cancel", "Cancel")}
            </button>
            <button
              type="button"
              disabled={scheduleApplying || draftStructureBlocksApply}
              onClick={() => void applyDraftStructure(draftStructurePreview)}
              className="rounded bg-black px-4 py-2 text-sm text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {scheduleApplying
                ? tt("grid_settings.applying_changes", "Applying...")
                : tt("grid_settings.apply_to_draft", "Apply to draft")}
            </button>
          </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteDialogOpen}
        onOpenChange={(open) => {
          setDeleteDialogOpen(open);
          if (!open) setDeleteConfirmText("");
        }}
      >
        <DialogContent className="max-w-xl p-0">
          <div className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col">
          <DialogHeader className="shrink-0 border-b px-6 py-4 pr-12">
            <DialogTitle>{tt("grid_settings.delete_grid_dialog_title", "Delete Grid")}</DialogTitle>
            <DialogDescription>
              {tt(
                "grid_settings.delete_grid_dialog_description",
                "This action is permanent. Type the grid name to confirm deletion.",
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4 space-y-2">
            <label className="text-sm font-medium">{tt("grid_settings.delete_grid_name_label", "Grid name confirmation")}</label>
            <div className="rounded-md border bg-gray-50 px-3 py-2 text-sm text-gray-700">
              {persistedGridNameRef.current || tt("grid_settings.not_available", "Not available")}
            </div>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(event) => setDeleteConfirmText(event.target.value)}
              placeholder={tt("grid_settings.delete_grid_name_placeholder", "Type grid name to confirm")}
              className="w-full rounded-md border px-3 py-2 text-sm"
            />
          </div>

          <DialogFooter className="shrink-0 items-center justify-between gap-3 border-t px-6 py-4 sm:justify-between">
            <button
              type="button"
              className="rounded border px-4 py-2 text-sm hover:bg-gray-50"
              onClick={() => {
                setDeleteDialogOpen(false);
                setDeleteConfirmText("");
              }}
            >
              {tt("common.cancel", "Cancel")}
            </button>
            <button
              type="button"
              disabled={!canConfirmDelete || deleteBusy}
              onClick={() => void deleteGrid()}
              className="rounded bg-red-600 px-4 py-2 text-sm text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {deleteBusy
                ? tt("grid_settings.delete_grid_deleting", "Deleting...")
                : tt("grid_settings.delete_grid_confirm_button", "Delete grid")}
            </button>
          </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
