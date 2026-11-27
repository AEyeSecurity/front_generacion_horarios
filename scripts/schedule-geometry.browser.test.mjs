import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { test } from "node:test";
import { chromium } from "@playwright/test";
import ts from "typescript";

function loadHelpers(name) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(
    fs.readFileSync(new URL(`../lib/${name}.ts`, import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText, { exports });
  return exports;
}

const { buildOverlapGroupMeta, getCellWidthUnits, getDayWidthFactors, getColumnOverlapCardLayout, MIN_CELL_WIDTH } = loadHelpers("schedule-overlap-layout");
const { getScheduleRowHeight, getScheduleTimeLabelSlots, getScheduleFogHeight, SCHEDULE_END_LABEL_HEIGHT } = loadHelpers("schedule-density");
const row = (placementId, dayIndex, startSlot, endSlot, units) => ({
  placementId, dayIndex, startSlot, endSlot, spanWeight: getCellWidthUnits(units),
});
const rows = [
  row("mon-a", 0, 8, 12, 3), row("mon-b", 0, 8, 12, 2), row("mon-later", 0, 12, 16, 2),
  row("tue", 1, 4, 8, 3),
  ...[3, 2, 1, 3].map((units, index) => row(`wed-${index}`, 2, 8, 12, units)),
  row("thu", 3, 10, 14, 3), row("fri", 4, 6, 10, 2),
];

// Exercise the shared geometry in a real browser without credentials/backend.
// This is a CSS geometry fixture, not an end-to-end placement/API test.
async function render(page, placements, viewportWidth, slotCount = 18) {
  const byDay = new Map();
  for (const placement of placements) {
    byDay.set(placement.dayIndex, [...(byDay.get(placement.dayIndex) ?? []), placement]);
  }
  const meta = buildOverlapGroupMeta(byDay);
  const factors = Array.from(getDayWidthFactors(meta, 5));
  const widths = factors.map((factor) => factor * MIN_CELL_WIDTH);
  const contentWidth = 100 + widths.reduce((a, b) => a + b, 0);
  const template = `100px ${widths.map((width) => `${width}px`).join(" ")}`;
  await page.setViewportSize({ width: viewportWidth, height: 700 });
  await page.setContent(`<style>
    * { box-sizing: border-box; }
    body { margin: 0; }
    ::-webkit-scrollbar { width: 16px; height: 16px; }
    .viewport { position: relative; width: ${Math.min(contentWidth, viewportWidth)}px; }
    #scroll { overflow: auto; height: 420px; }
    .content { position: relative; width: ${contentWidth}px; }
    .grid { display: grid; grid-template-columns: ${template}; }
    .day { height: 100%; border-right: 1px solid #ddd; border-bottom: 1px solid #ddd; }
    #header { overflow: hidden; }
    #header .day { height: 48px; }
    .label { position: absolute; width: 100px; font: 11px/12px sans-serif; text-align: center; transform: translateY(-50%); }
    .label:first-child { transform: none; }
    .card { position: absolute; border: 1px solid #ccc; border-radius: 6px; background: #ffcc40; }
    #fog { position: absolute; left: 100px; right: 0; pointer-events: none; }
  </style>
  <div class="viewport">
    <div id="header"><div class="content grid"><div></div>${widths.map((_, i) => `<div class="day" data-day="${i}"></div>`).join("")}</div></div>
    <div id="scroll"><div class="content" id="canvas" style="height:500px"></div></div>
    <div id="fog"></div>
  </div>`);
  const scrollbarHeight = await page.locator("#scroll").evaluate((el) => el.offsetHeight - el.clientHeight);
  const rowHeight = getScheduleRowHeight(30, slotCount, 420, scrollbarHeight);
  const labels = getScheduleTimeLabelSlots(slotCount, rowHeight).map((slot) => {
    const minutes = 720 + slot * 30;
    const label = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    return `<div class="label" style="top:${slot * rowHeight}px">${label}</div>`;
  }).join("");
  const cards = placements.map((placement) => {
    const box = getColumnOverlapCardLayout(placement.dayIndex, 100, factors, meta[placement.placementId]);
    return `<div class="card" data-card="${placement.placementId}" style="left:${box.left};width:${box.width};top:${placement.startSlot * rowHeight}px;height:${(placement.endSlot - placement.startSlot) * rowHeight}px"></div>`;
  }).join("");
  await page.locator("#canvas").evaluate((el, { labels, cards, slotCount, rowHeight, footer }) => {
    el.style.height = `${slotCount * rowHeight + footer}px`;
    el.innerHTML = labels + cards + Array.from({ length: slotCount }, () => `<div class="grid" style="height:${rowHeight}px"><div></div>${Array.from({ length: 5 }, () => '<div class="day"></div>').join("")}</div>`).join("");
  }, { labels, cards, slotCount, rowHeight, footer: SCHEDULE_END_LABEL_HEIGHT });
  await page.locator("#fog").evaluate((el, { height, bottom }) => {
    el.style.height = `${height}px`;
    el.style.bottom = `${bottom}px`;
  }, { height: getScheduleFogHeight(rowHeight), bottom: scrollbarHeight });
  await page.locator("#scroll").evaluate((el) => {
    const header = document.getElementById("header");
    header.style.width = `${el.clientWidth}px`;
    el.addEventListener("scroll", () => { header.scrollLeft = el.scrollLeft; });
  });
  return { widths, rowHeight, contentWidth };
}

test("desktop and mobile: exact card widths, aligned headers, full daily horizon and final labels", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    for (const viewportWidth of [1440, 620, 390]) {
      const { widths, rowHeight, contentWidth } = await render(page, rows, viewportWidth);
      assert.deepEqual(widths.map(Math.round), [237, 129, 438, 129, 108]);
      const metrics = await page.locator("#scroll").evaluate((el) => ({
        height: el.clientHeight, contentHeight: el.scrollHeight,
        width: el.clientWidth, contentWidth: el.scrollWidth,
      }));
      assert.ok(metrics.contentHeight <= metrics.height, "fitting the day must not create vertical overflow");
      assert.equal(metrics.contentWidth > metrics.width, contentWidth > viewportWidth);
      for (const [id, expectedWidth] of [["mon-a", 129], ["mon-b", 108], ["wed-2", 72]]) {
        const box = await page.locator(`[data-card="${id}"]`).boundingBox();
        assert.ok(Math.abs(box.width - expectedWidth) < 0.05);
      }
      const a = await page.locator('[data-card="mon-a"]').boundingBox();
      const b = await page.locator('[data-card="mon-b"]').boundingBox();
      assert.ok(Math.abs(a.x + a.width - b.x) < 0.05, "concurrent cards must touch without overlapping");
      const day = await page.locator('[data-day="0"]').boundingBox();
      assert.ok(Math.abs(a.x - day.x) < 0.05);
      const late = await page.locator('[data-card="mon-later"]').boundingBox();
      assert.ok(Math.abs(late.x + late.width / 2 - (day.x + day.width / 2)) < 0.05);
      const end = await page.getByText("21:00", { exact: true }).boundingBox();
      const penultimate = await page.getByText("20:30", { exact: true }).boundingBox();
      assert.ok(penultimate.y + penultimate.height <= end.y);
      const fog = await page.locator("#fog").boundingBox();
      assert.ok(Math.abs(fog.height - rowHeight * 0.75) < 0.05);
      assert.ok(fog.y + fog.height <= 48 + metrics.height + 0.05, "fog must stop above the scrollbar");
    }
  } finally {
    await browser.close();
  }
});

test("hover expansion preserves card width, cancellation restores days, long horizons still scroll", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const initial = await render(page, rows, 620);
    const before = await page.locator('[data-card="mon-a"]').boundingBox();
    const hover = await render(page, [...rows, row("hover", 0, 8, 12, 3)], 620);
    const after = await page.locator('[data-card="mon-a"]').boundingBox();
    assert.equal(before.width, after.width);
    assert.ok(Math.abs(hover.widths[0] - initial.widths[0] - 129) < 0.05);
    assert.deepEqual(hover.widths.slice(1), initial.widths.slice(1));
    const cancelled = await render(page, rows, 620);
    assert.deepEqual(cancelled.widths, initial.widths);
    await render(page, rows, 620, 96);
    assert.ok(await page.locator("#scroll").evaluate((el) => el.scrollHeight > el.clientHeight));
    await page.locator("#scroll").evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await page.waitForFunction(() => document.getElementById("header").scrollLeft === document.getElementById("scroll").scrollLeft);
    const fridayHeader = await page.locator('[data-day="4"]').boundingBox();
    const fridayCard = await page.locator('[data-card="fri"]').boundingBox();
    assert.ok(Math.abs(fridayHeader.x - fridayCard.x) < 0.05, "headers stay aligned at the far right even with a vertical scrollbar");
  } finally {
    await browser.close();
  }
});
