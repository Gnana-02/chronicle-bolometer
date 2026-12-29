const assert = require("assert");

// Hazard behaviour test: visible warning, active interval, recovery window, and restart reset
const TIDE_INTERVAL = 10;
const WARNING_THRESHOLD = 3.0;

function createHazardState() {
  return {
    waterStep: 0,
    tideTimer: TIDE_INTERVAL,
    tideSurgeActive: 0,
    tideRecovery: 0,
    leverCooldown: 0,
  };
}

function stepHazard(s, dt) {
  if (s.tideSurgeActive > 0) s.tideSurgeActive = Math.max(0, s.tideSurgeActive - dt);
  if (s.tideRecovery > 0) s.tideRecovery = Math.max(0, s.tideRecovery - dt);
  if (s.leverCooldown > 0) s.leverCooldown = Math.max(0, s.leverCooldown - dt);

  s.tideTimer -= dt;
  if (s.tideTimer <= 0) {
    s.waterStep += 1;
    s.tideTimer = TIDE_INTERVAL;
    s.tideSurgeActive = 1.2;
    s.tideRecovery = 2.0;
  }
}

function pullLever(s) {
  if (s.leverCooldown > 0) return false;
  s.waterStep = Math.max(0, s.waterStep - 1);
  s.tideTimer = TIDE_INTERVAL;
  s.leverCooldown = 3.5;
  return true;
}

const s = createHazardState();

// 1. Just before surge (at 8.0s -> tideTimer = 2.0s <= 3.0s warning)
stepHazard(s, 8.0);
assert.strictEqual(s.tideTimer <= WARNING_THRESHOLD, true, "Visible warning should be active before surge");
assert.strictEqual(s.waterStep, 0, "Water should not have risen yet");

// 2. During surge (advance 2.0s -> tideTimer hits 0)
stepHazard(s, 2.0);
assert.strictEqual(s.waterStep, 1, "Water step should increment during active surge");
assert.strictEqual(s.tideSurgeActive > 0, true, "Active surge window should be non-zero");

// 3. After surge (recovery window + lever pull)
assert.strictEqual(s.tideRecovery > 0, true, "Recovery window should be active after surge");
const pulled = pullLever(s);
assert.strictEqual(pulled, true, "Lever pull should succeed");
assert.strictEqual(s.waterStep, 0, "Lever pull should drain water step");
assert.strictEqual(pullLever(s), false, "Lever cooldown should prevent immediate re-pull");

// 4. Restart restores opening state
const resetState = createHazardState();
assert.strictEqual(resetState.waterStep, 0);
assert.strictEqual(resetState.tideTimer, TIDE_INTERVAL);
assert.strictEqual(resetState.tideSurgeActive, 0);

console.log("All G0809 hazard behaviour tests passed (warning, active, recovery, reset).");
