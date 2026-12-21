import { test } from "node:test";
import assert from "node:assert/strict";
import { createTrack } from "../src/playback.js";
test("marker follows the bend and uses checkpoint timings", () => {
  const track = createTrack({
    distanceMiles: 20,
    geometry: {
      coordinates: [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
    },
    checkpoints: [0, 1, 4].map((hour, i) => ({
      mile: 10 * i,
      eta: "2026-12-21T0" + hour + ":00:00Z",
    })),
  });
  assert.deepEqual(track(0).coord, [0, 0]);
  assert.deepEqual(track(0.25).coord, [1, 0]);
  assert.deepEqual(track(0.625).coord, [1, 0.5]);
  assert.deepEqual(track(1).coord, [1, 1]);
  assert.equal(track(0.25).next, 2);
});
