const assert = require("assert");

// Level 2 constraint test: verifies old Level 1 passive tactic fails in Level 2
const TIDE_INTERVAL = 10;
const MAX_WATER_STEPS = 5;

const LEVEL_CONFIGS = {
  1: { tideActive: false, inkCount: 0 },
  2: { tideActive: true, inkCount: 4 },
};

function simulateSeconds(page, seconds, pullLeverAtStep = null) {
  const cfg = LEVEL_CONFIGS[page];
  let waterStep = 0;
  let tideTimer = TIDE_INTERVAL;
  let failed = false;

  for (let s = 0; s < seconds; s++) {
    if (cfg.tideActive) {
      tideTimer -= 1;
      if (tideTimer <= 0) {
        waterStep += 1;
        tideTimer = TIDE_INTERVAL;
        if (pullLeverAtStep !== null && waterStep === pullLeverAtStep) {
          waterStep = Math.max(0, waterStep - 1);
        }
        if (waterStep >= MAX_WATER_STEPS) {
          failed = true;
          break;
        }
      }
    }
  }
  return { waterStep, failed };
}

// 1. Old Level 1 tactic (passive, no lever pulls) succeeds in Level 1
const lvl1 = simulateSeconds(1, 60);
assert.strictEqual(lvl1.failed, false, "Level 1 should remain untimed/unflooded");
assert.strictEqual(lvl1.waterStep, 0, "Level 1 waterStep should stay 0");

// 2. Old Level 1 tactic fails in Level 2 after 50s (5 x 10s rises)
const lvl2Passive = simulateSeconds(2, 50);
assert.strictEqual(lvl2Passive.failed, true, "Passive Level 1 tactic must fail in Level 2");
assert.strictEqual(lvl2Passive.waterStep, MAX_WATER_STEPS, "Level 2 should reach MAX_WATER_STEPS");

// 3. Pulling a lower control lever drains water and prevents flooding
const lvl2Active = simulateSeconds(2, 50, 3);
assert.strictEqual(lvl2Active.failed, false, "Pulling a control lever should prevent flooding");

console.log("All G0809 Level 2 constraint tests passed.");
