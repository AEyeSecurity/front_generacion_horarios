import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { test } from "node:test";
import ts from "typescript";

const exports = {};
vm.runInNewContext(ts.transpileModule(
  fs.readFileSync(new URL("../lib/schedule-density.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText, { exports });
const { getScheduleRowHeight, getScheduleTimeLabelStride, getScheduleTimeLabelSlots, getScheduleFogHeight, SCHEDULE_END_LABEL_HEIGHT } = exports;

test("a ten-hour half-hour timetable fits in 600px instead of 1280px", () => {
  assert.equal(getScheduleRowHeight(30), 30);
  assert.equal(20 * getScheduleRowHeight(30), 600);
});

test("density follows time duration, with usable bounds for small and large slots", () => {
  assert.equal(getScheduleRowHeight(15), 16);
  assert.equal(getScheduleRowHeight(60), 60);
  assert.equal(getScheduleRowHeight(5), 16);
  assert.equal(getScheduleRowHeight(120), 60);
  assert.equal(getScheduleRowHeight(NaN), 30);
  assert.equal(getScheduleRowHeight(0), 30);
});

test("long horizons still overflow and drag coordinates retain the exact slot", () => {
  const height = getScheduleRowHeight(15);
  assert.ok(96 * height > 600);
  for (let slot = 0; slot < 96; slot++) {
    assert.equal(Math.floor((slot * height + height / 2) / height), slot);
  }
});

test("time labels never overlap at compact densities", () => {
  for (const minutes of [5, 15, 30, 60, 120]) {
    const height = getScheduleRowHeight(minutes);
    assert.ok(height * getScheduleTimeLabelStride(height) >= 18);
  }
});

test("12:00-21:00 fits its viewport including horizontal scrollbar and end label", () => {
  for (const viewport of [420, 480, 540]) {
    for (const scrollbar of [0, 15, 17]) {
      const row = getScheduleRowHeight(30, 18, viewport, scrollbar);
      assert.ok(18 * row + SCHEDULE_END_LABEL_HEIGHT <= viewport - scrollbar);
      assert.equal(getScheduleTimeLabelStride(row), 1);
      const labels = getScheduleTimeLabelSlots(18, row).map((slot) => 12 * 60 + slot * 30);
      assert.ok(labels.includes(20 * 60 + 30), "20:30 must not be replaced by the end label");
      assert.ok(labels.includes(21 * 60));
    }
  }
});

test("long or small-screen schedules retain usable slots and vertical scroll", () => {
  assert.equal(getScheduleRowHeight(15, 96, 420, 17), 16);
  assert.ok(96 * getScheduleRowHeight(15, 96, 420, 17) > 420);
});

test("fog is always three quarters of a row, including fitted fractional heights", () => {
  for (const height of [16, 23.4375, 30, 60]) {
    assert.equal(getScheduleFogHeight(height), height * 0.75);
  }
});
