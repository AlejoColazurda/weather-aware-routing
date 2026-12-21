import test from "node:test";
import assert from "node:assert/strict";
import { nextPosition } from "../src/motion.js";
const fix = (meters, timestamp, accuracy = 4, speed = null) => ({
  timestamp,
  coords: { latitude: meters / 111195, longitude: 0, accuracy, speed },
});
test("GPS noise stays anchored until displacement accumulates", () => {
  const start = nextPosition(null, fix(0, 1), 1);
  const idle = nextPosition(start, fix(6, 2), 2);
  assert.equal(idle.lat, start.lat);
  assert.equal(nextPosition(idle, fix(12, 3, 4, 0), 3).lat, start.lat);
  assert.equal(nextPosition(idle, fix(25, 3, 30), 3).lat, start.lat);
  assert.ok(nextPosition(idle, fix(12, 4), 4).lat > 0);
});
test("old, out-of-order and inaccurate readings cannot move the truck", () => {
  const start = nextPosition(null, fix(0, 10), 10);
  for (const reading of [fix(100, 9), fix(100, 11, 200), fix(100, 12)]) {
    assert.equal(
      nextPosition(start, reading, reading.timestamp === 12 ? 40000 : 13),
      null,
    );
  }
});
