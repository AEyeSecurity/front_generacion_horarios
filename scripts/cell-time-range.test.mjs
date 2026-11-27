import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { test } from "node:test";
import ts from "typescript";

const exports = {};
vm.runInNewContext(ts.transpileModule(
  fs.readFileSync(new URL("../lib/cell-form-bootstrap.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText, { exports });
const { readCellTimeRangeId, normalizeCellFormBootstrap } = exports;

test("edit restores scalar, nested and configured time ranges after save", () => {
  for (const cell of [
    { time_range: 12 }, { time_range: "12" },
    { time_range: { id: 12, name: "Morning" } },
    { time_range_id: 12 }, { time_range_config: { id: 12 } },
    { time_range: null, time_range_config: { id: 12 } },
  ]) {
    const bootstrap = normalizeCellFormBootstrap({ cell, time_ranges: [{ id: 12 }] });
    assert.equal(readCellTimeRangeId(bootstrap.cell), "12");
  }
});

test("unassigned ranges stay empty instead of producing an invalid select value", () => {
  for (const cell of [null, {}, { time_range: null, time_range_config: null }, { time_range: {} }]) {
    assert.equal(readCellTimeRangeId(cell), "");
  }
});
