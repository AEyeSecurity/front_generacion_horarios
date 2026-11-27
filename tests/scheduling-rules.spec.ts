import { expect, test } from "@playwright/test";
import { cleanupResources, createMinimalCell, createParticipant, createTestGrid, createTimeRange,
  ensureAuthenticated, newResourceTracker, requestJson } from "./e2e-helpers";

test("persisted scheduling rules, tierless limits and objective weights reach the solver", async ({ page }) => {
  test.setTimeout(120_000);
  const resources = newResourceTracker();
  await ensureAuthenticated(page);
  try {
    const grid = await createTestGrid(page, resources);
    await requestJson(page, "PATCH", `/api/grids/${grid.id}`, { unit_nature: "internal" });
    const participant = await createParticipant(page, resources, grid.id);
    const range = await createTimeRange(page, resources, grid.id);
    await createMinimalCell(page, resources, { gridId: grid.id, participantId: String(participant.id), timeRangeId: String(range.id) });
    const settingsUrl = `/grid/${grid.code}/settings`;
    const rules = () => page.getByRole("button", { name: /Scheduling rules|Reglas horarias/ });
    const save = () => page.getByRole("button", { name: /^(Save|Guardar)$/ });
    const noOverlap = () => page.getByRole("checkbox", { name: /Prevent overlap for the same unit|Evitar superposiciones en una misma unidad/ });
    const min = () => page.getByRole("spinbutton", { name: /All participants: Target workload|Todos los participantes: Mínimo/ });
    const max = () => page.getByRole("spinbutton", { name: /All participants: Maximum|Todos los participantes: Máximo/ });
    const daily = () => page.getByRole("spinbutton", { name: /Maximum daily hours per participant|Máximo de horas diarias por participante/ });
    const persist = async () => {
      const response = page.waitForResponse((r) => r.url().endsWith(`/api/grids/${grid.id}`) && r.request().method() === "PATCH");
      await save().click();
      expect((await response).ok()).toBeTruthy();
      await expect(save()).toBeDisabled();
    };
    await page.goto(settingsUrl);
    await rules().click();
    await expect(noOverlap()).not.toBeChecked();
    await expect(save()).toBeDisabled();
    await min().fill("1");
    await max().fill("8");
    await daily().fill("2");
    await page.getByRole("checkbox", { name: /Allow Overstaffing|Permitir sobreasignación/i }).check();
    await persist();
    await page.reload();
    await rules().click();
    await expect(min()).toHaveValue("1");
    await expect(max()).toHaveValue("8");
    await expect(daily()).toHaveValue("2");
    await expect(noOverlap()).not.toBeChecked();
    await min().fill("9");
    await save().click();
    await expect(page.getByRole("alert").filter({ hasText: /target workload cannot exceed|minimum cannot exceed|mínimo semanal no puede superar/ })).toBeVisible();
    await min().fill("1");
    await persist();

    await page.getByRole("button", { name: /^Solver/ }).click();
    await expect(noOverlap()).toHaveCount(0);
    await expect(daily()).toHaveCount(0);
    await page.getByRole("button", { name: /Advanced: Objective Weights|Avanzado: pesos de objetivos/i }).click();
    const weight = page.getByRole("spinbutton", { name: /Target workload shortfall penalty|Min weekly hours shortfall penalty|Penalización por déficit de horas semanales/i });
    await expect(weight).not.toHaveValue("1000"); // The Work profile supplies its own weight.
    await weight.fill("123");
    const weightsPanel = page.getByRole("region", { name: /Advanced: Objective Weights|Avanzado: pesos de objetivos/i });
    const weightsResponse = page.waitForResponse((r) => r.url().endsWith(`/api/grids/${grid.id}`) && r.request().method() === "PATCH");
    await weightsPanel.getByRole("button", { name: /^(Save|Guardar)$/ }).click();
    expect((await weightsResponse).ok()).toBeTruthy();
    const saved = await requestJson<{ solver_options: Record<string, unknown>; objective_weights: Record<string, number> }>(page, "GET", `/api/grids/${grid.id}`);
    expect(saved.objective_weights.min_week_shortfall).toBe(123);
    expect(saved.solver_options).toMatchObject({ unit_nooverlap_enabled: false, min_hours_week: 1, max_hours_week: 8, max_hours_day: 2 });

    // A stale cache from the old editor must not override persisted rules.
    await page.evaluate((id) => localStorage.setItem(`grid:${id}:solver-settings`, JSON.stringify({ unit_nooverlap_enabled: true, max_hours_week: 0 })), grid.id);
    await page.goto(`/grid/${grid.code}`);
    const solveResponse = page.waitForResponse((r) => r.url().includes(`/api/grids/${grid.id}/solve-candidates`) && r.request().method() === "POST");
    await page.getByTestId("solve-dock-button").click();
    const response = await solveResponse;
    expect(response.ok()).toBeTruthy();
    expect(response.request().postDataJSON().solver_params).toEqual({});
    const execution = await response.json();
    expect(execution.preference.base_weights.weight_min_week_shortfall).toBe(123);
    const effective = execution.candidates[0].solver_stats.settings_effective;
    expect(effective.participant_effective_min_week_slots[String(participant.id)]).toBe(1);
    expect(effective.participant_effective_max_week_slots[String(participant.id)]).toBe(8);

    await page.goto(settingsUrl);
    await rules().click();
    await page.getByRole("checkbox", { name: /Tiers enabled|Niveles habilitados/i }).check();
    await expect(min()).toHaveCount(0);
    await expect(daily()).toHaveCount(1);
    const table = page.getByRole("table");
    await expect(table.getByRole("spinbutton")).toHaveCount(6);
    await table.getByRole("spinbutton").nth(0).fill("2");
    await table.getByRole("spinbutton").nth(1).fill("6");
    await persist();
    await page.reload();
    await rules().click();
    await expect(table.getByRole("spinbutton").nth(0)).toHaveValue("2");
    await expect(table.getByRole("spinbutton").nth(1)).toHaveValue("6");
    await expect(daily()).toHaveValue("2");
    await page.getByRole("button", { name: /^Schedule\b|^Horario\b/ }).click();
    await expect(page.getByRole("checkbox", { name: /Allow Overstaffing|Permitir sobreasignación/i })).toHaveCount(0);
  } finally {
    await cleanupResources(page, resources);
  }
});
