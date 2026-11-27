import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { test } from "node:test";
import ts from "typescript";

// Execute the actual auto-split effect from both dialogs, without mounting
// their unrelated API/bootstrap dependencies.
function readAutoSplitEffect(dialog) {
  const source = fs.readFileSync(new URL(`../components/dialogs/${dialog}.tsx`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(dialog, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const matches = [];
  function visit(node) {
    if (ts.isCallExpression(node) && node.expression.getText(ast) === "React.useEffect") {
      const callback = node.arguments[0];
      if (callback && callback.getText(ast).includes("if (requiredSplitDays <= 1) return;")) {
        matches.push(callback.getText(ast));
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.equal(matches.length, 1, `${dialog}: expected the automatic split constraint effect`);
  return matches[0];
}

for (const dialog of ["CreateCellDialog", "EditCellDialog"]) {
  const effect = readAutoSplitEffect(dialog);
  function run({ hours, chosen, slotMinutes = 60, enabledDays = 7, multiDay = true }) {
    const durationCellsSafe = hours * 60 / slotMinutes;
    const requiredSplitDays = Math.ceil(durationCellsSafe / (8 * 60 / slotMinutes));
    const state = { days: chosen, multiDay, normalizedDays: null };
    vm.runInNewContext(`(${effect})()`, {
      canShowMultiDayToggle: enabledDays > 1,
      requiredSplitDays,
      multiDayEnabled: multiDay,
      splitDays: chosen,
      maxSplitByDuration: Math.min(enabledDays, durationCellsSafe),
      durationCellsSafe,
      Math,
      clampInt: (value, min, max) => Math.min(max, Math.max(min, Math.round(value))),
      setMultiDayEnabled: (value) => { state.multiDay = value; },
      setEqualSplit: () => {},
      setSplitOrderFlexible: () => {},
      setSplitDays: (value) => { state.days = value; },
      setSplitBoundaries: (update) => update([]),
      normalizeBoundaries: (_previous, _duration, days) => { state.normalizedDays = days; return []; },
    });
    return state;
  }

  test(`${dialog}: preserves every valid choice around 8-hour multiples`, () => {
    for (const hours of [8, 9, 16, 17, 24, 25, 48, 56]) {
      const minimum = Math.max(2, Math.ceil(hours / 8));
      for (let chosen = minimum; chosen <= 7; chosen++) {
        assert.equal(run({ hours, chosen }).days, chosen, `${hours}h / ${chosen} days`);
      }
    }
  });

  test(`${dialog}: can increase and then decrease days without snapping to the minimum`, () => {
    for (const chosen of [2, 3, 4, 7, 6, 3, 2]) {
      const state = run({ hours: 16, chosen });
      assert.equal(state.days, chosen);
      assert.equal(state.normalizedDays, chosen);
    }
  });

  test(`${dialog}: raises an insufficient choice but preserves larger choices when duration changes`, () => {
    assert.equal(run({ hours: 17, chosen: 2 }).days, 3);
    assert.equal(run({ hours: 25, chosen: 3 }).days, 4);
    assert.equal(run({ hours: 17, chosen: 6 }).days, 6);
    assert.equal(run({ hours: 9, chosen: 6 }).days, 6);
    assert.equal(run({ hours: 16, chosen: 7, enabledDays: 5 }).days, 5);
    assert.equal(run({ hours: 9, chosen: 2, multiDay: false }).multiDay, true);
  });

  test(`${dialog}: the same durations work with 15- and 30-minute slots`, () => {
    for (const slotMinutes of [15, 30]) {
      assert.equal(run({ hours: 16, chosen: 5, slotMinutes }).days, 5);
      assert.equal(run({ hours: 25, chosen: 2, slotMinutes }).days, 4);
    }
  });
}
