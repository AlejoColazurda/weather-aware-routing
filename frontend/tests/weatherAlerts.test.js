import { test } from "node:test";
import assert from "node:assert/strict";
import { approaching, exposures, locateMile } from "../src/weatherAlerts.js";
test("warn once for each continuous high-risk area at the highest severity", () => {
  const points = [
    "LOW",
    "HIGH",
    "SEVERE",
    "HIGH",
    "MODERATE",
    "NO_TRAVEL",
    null,
  ].map((risk, i) => ({ risk, mile: i * 25 }));
  const groups = exposures(points);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0], { start: 25, end: 75, level: 3, index: 2 });
  const seen = new Set();
  assert.equal(approaching(groups, 14, seen), undefined);
  assert.equal(approaching(groups, 15, seen), groups[0]);
  seen.add(groups[0].index);
  assert.equal(approaching(groups, 50, seen), undefined);
  assert.equal(approaching(groups, 115, seen), groups[1]);
  assert.equal(approaching(groups, null, seen), undefined);
  assert.equal(exposures([{ risk: "MODERATE" }, { risk: null }]).length, 0);
});
test("GPS position projected on the planned route ignores off-route fixes", () => {
  const route = {
    geometry: {
      coordinates: [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
    },
    distanceMiles: 140,
  };
  assert.equal(locateMile(route, { lng: 1, lat: 0.5 }), 105);
  assert.equal(locateMile(route, { lng: 1.5, lat: 0.5 }), null);
});
