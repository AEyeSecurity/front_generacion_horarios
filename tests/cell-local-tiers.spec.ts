import { expect, test } from "@playwright/test";
import { cleanupResources, createMinimalCell, createParticipant, createTestGrid, createTimeRange,
  ensureAuthenticated, newResourceTracker, requestJson } from "./e2e-helpers";

test("cell-local staffing switch preserves eligible participants after saving and reopening", async ({ page }) => {
  test.setTimeout(120_000);
  const resources = newResourceTracker();
  await ensureAuthenticated(page);
  try {
    const grid = await createTestGrid(page, resources);
    const first = await createParticipant(page, resources, grid.id, "PoolPrimary", "Person");
    const second = await createParticipant(page, resources, grid.id, "PoolSecondary", "Person");
    const range = await createTimeRange(page, resources, grid.id);
    const cell = await createMinimalCell(page, resources, {gridId: grid.id,
      participantId: String(first.id), timeRangeId: String(range.id), name: "Mixed pool cell"});
    await requestJson(page, "PATCH", `/api/grids/${grid.id}`, {tiers_enabled: true, allow_overstaffing: true});
    await requestJson(page, "PATCH", `/api/participants/${second.id}`, {tier: "SECONDARY"});
    await page.goto(`/grid/${grid.code}/cells`);
    const dialog = page.getByRole("dialog");
    const toggle = dialog.getByRole("switch", {name: /Require staffing by tier|Exigir/});
    const openStaffing = async () => {
      await page.getByRole("heading", {name: "Mixed pool cell", exact: true}).dblclick();
      await expect(dialog).toBeVisible();
      for (let step = 0; step < 3 && !(await toggle.isVisible()); step++) {
        await dialog.getByRole("button", {name: /Next step|Siguiente paso/}).click();
      }
      await expect(toggle).toBeVisible();
    };
    await openStaffing();
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await dialog.getByRole("button", {name: /PoolSecondary Person/}).click();
    const saveResponse = page.waitForResponse(r => r.request().method() === "PATCH" && new URL(r.url()).pathname === `/api/cells/${cell.id}`);
    await dialog.getByRole("button", {name: /^(Save|Save changes|Guardar|Guardar cambios)$/}).click();
    expect((await saveResponse).ok()).toBeTruthy();
    await expect(dialog).not.toBeVisible();
    const saved = await requestJson<{require_tiers: boolean; eligible_participants: number[]}>(page,"GET",`/api/cells/${cell.id}`);
    expect(saved.require_tiers).toBe(false);
    expect(saved.eligible_participants.map(String).sort()).toEqual([String(first.id), String(second.id)].sort());
    await page.reload();
    await openStaffing();
    await expect(toggle).not.toBeChecked();
    await page.keyboard.press("Escape");
  } finally { await cleanupResources(page, resources); }
});
