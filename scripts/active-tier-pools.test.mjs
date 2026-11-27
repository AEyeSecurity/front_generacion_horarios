import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { test } from "node:test";
import ts from "typescript";

const exports = {};
vm.runInNewContext(ts.transpileModule(
  fs.readFileSync(new URL("../lib/active-tier-pools.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText, { exports });

test("each zero-count tier is inactive without losing its saved form selection", () => {
  const pools = { PRIMARY: ["1"], SECONDARY: ["2"], TERTIARY: ["3"] };
  const original = JSON.stringify(pools);
  for (const tier of Object.keys(pools)) {
    const counts = { PRIMARY: 1, SECONDARY: 1, TERTIARY: 1, [tier]: 0 };
    const inactive = exports.getActiveTierPools(counts, pools);
    assert.equal(inactive[tier].length, 0);
    for (const other of Object.keys(pools).filter((key) => key !== tier)) {
      assert.equal(JSON.stringify(inactive[other]), JSON.stringify(pools[other]));
    }
    counts[tier] = 1;
    assert.equal(JSON.stringify(exports.getActiveTierPools(counts, pools)), original);
    assert.equal(JSON.stringify(pools), original);
  }
});
