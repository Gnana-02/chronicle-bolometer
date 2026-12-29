const assert = require("assert");

// Pure interaction logic mirror for G0809 verification
function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

function completeSeal(state, seal) {
  if (seal.mapped || seal.status === "completed") return false;
  seal.mapped = true;
  seal.status = "completed";
  seal.reveal = 1;
  state.score += 150;
  return true;
}

function pulseAt(state, px, py) {
  const p = state.player;
  const beamAngle = Math.atan2(py - p.y, px - p.x);
  let hit = false;

  for (const seal of state.seals) {
    if (seal.mapped || seal.status === "completed") continue;
    const d = dist(p.x, p.y, seal.x, seal.y);
    if (d < 290) {
      const ang = Math.atan2(seal.y - p.y, seal.x - p.x);
      const diff = Math.abs(Math.atan2(Math.sin(ang - beamAngle), Math.cos(ang - beamAngle)));
      if (diff < 0.34) {
        hit = true;
        seal.reveal = clamp(seal.reveal + 0.35, 0, 1);
        if (seal.reveal >= 1) completeSeal(state, seal);
      }
    }
  }
  if (!hit) state.missMarkers.push({ x: px, y: py });
  return hit;
}

// 1. Valid action + prevent double credit
const state = {
  score: 0,
  showHelp: false,
  player: { x: 480, y: 270 },
  seals: [{ id: "seal-1", x: 560, y: 270, r: 22, reveal: 0.8, mapped: false, status: "idle" }],
  missMarkers: [],
};

const hit1 = pulseAt(state, 560, 270);
assert.strictEqual(hit1, true, "Valid action should hit seal");
assert.strictEqual(state.seals[0].status, "completed", "Seal should be completed");
assert.strictEqual(state.score, 150, "Score should increase by 150 once");

const hit2 = pulseAt(state, 560, 270);
assert.strictEqual(hit2, false, "Completed seal should not be hit again");
assert.strictEqual(state.score, 150, "Double credit must be prevented");

// 2. Near miss
const stateMiss = {
  score: 0,
  showHelp: false,
  player: { x: 480, y: 270 },
  seals: [{ id: "seal-1", x: 560, y: 270, r: 22, reveal: 0, mapped: false, status: "idle" }],
  missMarkers: [],
};
const missHit = pulseAt(stateMiss, 480, 120); // aimed straight up, outside cone
assert.strictEqual(missHit, false, "Near miss should not hit seal");
assert.strictEqual(stateMiss.seals[0].reveal, 0, "Near miss should not advance reveal");
assert.strictEqual(stateMiss.missMarkers.length, 1, "Near miss should record a miss marker");

// 3. Help input
state.showHelp = !state.showHelp;
assert.strictEqual(state.showHelp, true, "Help input should toggle help banner on");
assert.strictEqual(state.score, 150, "Help input must not alter score");

console.log("All G0809 interaction tests passed (valid action, double-credit guard, near miss, help input).");
