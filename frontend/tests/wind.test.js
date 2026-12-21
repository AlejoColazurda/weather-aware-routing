import test from "node:test";
import assert from "node:assert/strict";
import { windGrid, renderWind } from "../src/wind.js";

test("wind stays continuous halfway between samples regardless of camera scale", () => {
  for (const step of [10, 25, 50]) {
    const points = [0, 1].map((i) => ({
      lng: -90 + (i * step * 360) / 24901.46,
      lat: 0,
      hourlyWindMph: [0, 55, null],
    }));
    const grid = windGrid(points, step * 1.6);
    const {
      w,
      height,
      coordinates: [[west, north], [east], [, south]],
    } = grid;
    assert.ok(
      west < points[0].lng && east > points[1].lng && north > 0 && south < 0,
    );
    const pixel = 4 * (Math.floor(height / 2) * w + Math.floor(w / 2));
    for (const [hour, color] of [
      [0, [38, 124, 255]],
      [1, [245, 48, 64]],
      [2, [0, 0, 0]],
    ]) {
      const data = new Uint8ClampedArray(w * height * 4);
      renderWind(grid, hour, data);
      assert.deepEqual([...data.slice(pixel, pixel + 3)], color);
      assert.ok(hour === 2 ? data[pixel + 3] === 0 : data[pixel + 3] > 150);
    }
  }
});
