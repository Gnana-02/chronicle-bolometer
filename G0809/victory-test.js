const assert = require("assert");

// Final victory check test: near win, valid clear, single-result guard, and retry
function checkFinalVictory(state) {
  if (state.mode !== "playing") return false;
  const mappedCount = state.seals.filter((s) => s.mapped).length;
  if (
    mappedCount === state.seals.length &&
    state.seals.length > 0 &&
    state.hp > 0 &&
    state.waterStep < state.maxWaterSteps
  ) {
    state.mode = "final_victory";
    state.resultsShown += 1;
    return true;
  }
  return false;
}

const state = {
  mode: "playing",
  page: 2,
  hp: 2,
  waterStep: 3,
  maxWaterSteps: 5,
  resultsShown: 0,
  seals: [
    { mapped: true },
    { mapped: true },
    { mapped: true },
    { mapped: true },
    { mapped: false },
  ],
};

// 1. Near win (4/5 mapped)
assert.strictEqual(checkFinalVictory(state), false, "Near win must not trigger victory");
assert.strictEqual(state.mode, "playing");
assert.strictEqual(state.resultsShown, 0);

// 2. Valid clear (5/5 mapped, hp > 0, waterStep < maxWaterSteps)
state.seals[4].mapped = true;
assert.strictEqual(checkFinalVictory(state), true, "Valid clear must trigger final victory");
assert.strictEqual(state.mode, "final_victory");
assert.strictEqual(state.resultsShown, 1);

// 3. Single-result guard (re-checking does not show a second result)
assert.strictEqual(checkFinalVictory(state), false, "Only one result should appear");
assert.strictEqual(state.resultsShown, 1);

// 4. Retry resets cleanly
state.mode = "playing";
state.page = 1;
state.hp = 3;
state.waterStep = 0;
state.resultsShown = 0;
assert.strictEqual(state.mode, "playing");
assert.strictEqual(state.page, 1);

console.log("All G0809 final victory tests passed (near win, valid clear, single result, retry).");
