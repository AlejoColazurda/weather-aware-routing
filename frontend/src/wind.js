const ramp = [
  [38, 124, 255],
  [0, 189, 241],
  [0, 210, 177],
  [114, 219, 104],
  [255, 218, 57],
  [255, 125, 34],
  [245, 48, 64],
];

const latitude = (y) =>
  (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

// A single Web Mercator texture follows the route independently of the camera.
export function windGrid(points, miles) {
  const samples = points.map((p) => {
    const lat = (p.lat * Math.PI) / 180;
    return {
      p,
      x: (180 + p.lng) / 360,
      y: (1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2,
      r: miles / (24901.46 * Math.cos(lat)),
    };
  });
  const left = Math.min(...samples.map((s) => s.x - s.r)),
    right = Math.max(...samples.map((s) => s.x + s.r));
  const top = Math.min(...samples.map((s) => s.y - s.r)),
    bottom = Math.max(...samples.map((s) => s.y + s.r));
  const scale = Math.min(
    1536 / Math.max(right - left, bottom - top),
    64 / Math.min(...samples.map((s) => s.r)),
  );
  const w = Math.ceil((right - left) * scale),
    height = Math.ceil((bottom - top) * scale);
  const west = left * 360 - 180,
    east = (left + w / scale) * 360 - 180,
    north = latitude(top),
    south = latitude(top + height / scale);
  return {
    w,
    height,
    coordinates: [
      [west, north],
      [east, north],
      [east, south],
      [west, south],
    ],
    samples: samples.map(({ p, x, y, r }) => ({
      p,
      x: (x - left) * scale - 0.5,
      y: (y - top) * scale - 0.5,
      radius: r * scale,
    })),
  };
}

// Average wind speed so overlapping routes never amplify the forecast.
export function renderWind({ w, height, samples }, hour, data) {
  const sum = new Float32Array(w * height),
    weights = new Float32Array(w * height),
    coverage = new Float32Array(w * height);
  for (const { p, x, y, radius } of samples) {
    const value = p.hourlyWindMph?.[hour];
    if (!Number.isFinite(value)) continue;
    for (
      let j = Math.max(0, Math.floor(y - radius));
      j < Math.min(height, y + radius);
      j++
    ) {
      for (
        let i = Math.max(0, Math.floor(x - radius));
        i < Math.min(w, x + radius);
        i++
      ) {
        let f = Math.max(
            0,
            1 - ((x - i) ** 2 + (y - j) ** 2) / (radius * radius),
          ),
          k = j * w + i;
        sum[k] += value * f ** 4;
        weights[k] += f ** 4;
        coverage[k] = Math.max(coverage[k], f * f);
      }
    }
  }
  for (let i = 0; i < sum.length; i++) {
    if (!weights[i]) continue;
    const f = Math.min(6, (sum[i] / weights[i] / 55) * 6),
      a = Math.min(5, Math.floor(f));
    for (let c = 0; c < 3; c++)
      data[4 * i + c] = ramp[a][c] + (ramp[a + 1][c] - ramp[a][c]) * (f - a);
    data[4 * i + 3] = coverage[i] * 205;
  }
}
