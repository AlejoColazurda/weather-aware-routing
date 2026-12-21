// Interpolate distance by checkpoint ETA, then locate that distance along the road.
export function createTrack(route) {
  const path = route.geometry.coordinates;
  const cumulative = [0];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = path[i - 1],
      [x, y] = path[i];
    const length = Math.hypot(
      (x - a) * Math.cos(((y + b) * Math.PI) / 360),
      y - b,
    );
    cumulative.push(cumulative[i - 1] + length);
  }
  const points = route.checkpoints;
  const times = points.map((p) => Date.parse(p.eta));
  function upper(values, v) {
    let l = 0,
      r = values.length - 1;
    while (l < r) {
      const mid = (l + r) >> 1;
      if (values[mid] <= v) l = mid + 1;
      else r = mid;
    }
    return Math.max(1, l);
  }
  function fraction(values, i, value) {
    const width = values[i] - values[i - 1];
    return width ? (value - values[i - 1]) / width : 1;
  }
  return (progress) => {
    const stamp = times[0] + progress * (times.at(-1) - times[0]);
    const next = upper(times, stamp);
    const mile =
      points[next - 1].mile +
      fraction(times, next, stamp) *
        (points[next].mile - points[next - 1].mile);
    const target = (cumulative.at(-1) * mile) / route.distanceMiles;
    const j = upper(cumulative, target),
      ratio = fraction(cumulative, j, target);
    const coord = path[j].map(
      (v, k) => path[j - 1][k] + ratio * (v - path[j - 1][k]),
    );
    return { coord, mile, stamp, next };
  };
}
