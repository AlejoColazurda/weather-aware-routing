const levels = ["LOW", "MODERATE", "HIGH", "SEVERE", "NO_TRAVEL"];

// One warning per continuous exposure, identified by its highest-risk sample.
export function exposures(points) {
  const groups = [];
  let group;
  for (const [i, p] of points.entries()) {
    const level = levels.indexOf(p.risk);
    if (level < 2) {
      group = null;
      continue;
    }
    if (!group) {
      group = { start: p.mile, end: p.mile, level, index: i };
      groups.push(group);
    }
    group.end = p.mile;
    if (level > group.level) {
      group.level = level;
      group.index = i;
    }
  }
  return groups;
}

export function approaching(groups, mile, seen) {
  if (mile == null) return;
  return groups.find(
    (g) => !seen.has(g.index) && mile >= g.start - 10 && mile <= g.end + 0.1,
  );
}

// Approximate progress on the planned polyline. Ignore positions off the corridor.
export function locateMile(route, pos) {
  if (!pos) return null;
  const coords = route.geometry.coordinates;
  const scale = Math.cos((pos.lat * Math.PI) / 180);
  let best = Infinity,
    along = 0,
    total = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1],
      b = coords[i];
    const x = (a[0] - pos.lng) * scale,
      y = a[1] - pos.lat;
    const dx = (b[0] - a[0]) * scale,
      dy = b[1] - a[1];
    const square = dx * dx + dy * dy;
    if (!square) continue;
    const t = Math.max(0, Math.min(1, -(x * dx + y * dy) / square));
    const d = (x + t * dx) ** 2 + (y + t * dy) ** 2;
    const len = Math.hypot(
      (b[0] - a[0]) * Math.cos(((a[1] + b[1]) * Math.PI) / 360),
      dy,
    );
    if (d < best) {
      best = d;
      along = total + t * len;
    }
    total += len;
  }
  return total && Math.sqrt(best) * 111 < 0.5
    ? (route.distanceMiles * along) / total
    : null;
}
