export const TIER_KEYS = ["PRIMARY", "SECONDARY", "TERTIARY"] as const;
export type TierKey = (typeof TIER_KEYS)[number];
export const OBJECTIVE_WEIGHT_DEFAULTS = {
  weight_availability: 100.0,
  weight_participant_gap: 10.0,
  weight_participant_days: 4.0,
  weight_unit_gap: 6.0,
  weight_unit_days: 2.0,
  weight_soft_window: 1.0,
  weight_min_week_shortfall: 1000.0,
  stability_weight: 0.0,
  weight_day_load_balance: 12.0,
  weight_overstaff_day_balance: 20.0,
  weight_overstaff_cell_balance: 10.0,
  weight_random_tiebreak: 0.0,
  weight_participant_daily_load_balance: 3.0,
  weight_participant_day_spread: 0.0,
  weight_participant_workload_equity: 0.0,
} as const;
export type ObjectiveWeightKey = keyof typeof OBJECTIVE_WEIGHT_DEFAULTS;
export const OBJECTIVE_WEIGHT_KEYS = Object.keys(OBJECTIVE_WEIGHT_DEFAULTS) as ObjectiveWeightKey[];

// Kept for notifications from already-open tabs running the former editor.
export function getGridSolverSettingsKey(gridId: number | string) {
  return `grid:${String(gridId)}:solver-settings`;
}

// Grid.objective_weights uses metric names; the solver uses weight names.
export const OBJECTIVE_METRIC_KEYS: Record<ObjectiveWeightKey, string> = {
  weight_availability: "availability_cost",
  weight_participant_gap: "participant_gap",
  weight_participant_days: "participant_days_used",
  weight_unit_gap: "unit_gap",
  weight_unit_days: "unit_days_used",
  weight_soft_window: "soft_window_penalty",
  weight_min_week_shortfall: "min_week_shortfall",
  stability_weight: "stability_penalty",
  weight_day_load_balance: "day_load_balance",
  weight_overstaff_day_balance: "overstaff_day_balance",
  weight_overstaff_cell_balance: "overstaff_cell_balance",
  weight_random_tiebreak: "random_tiebreak",
  weight_participant_daily_load_balance: "participant_daily_load_balance",
  weight_participant_day_spread: "participant_day_spread",
  weight_participant_workload_equity: "participant_workload_equity",
};
