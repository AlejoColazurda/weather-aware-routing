// Keep a fixed anchor so multiple short movements can accumulate.
export function nextPosition(
  previous,
  { coords, timestamp },
  now = Date.now(),
) {
  const { latitude: lat, longitude: lng, accuracy, speed } = coords;
  if (
    !Number.isFinite(accuracy) ||
    accuracy < 0 ||
    accuracy > 100 ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    !Number.isFinite(timestamp) ||
    now - timestamp > 30000 ||
    timestamp <= previous?.timestamp
  )
    return null;
  const fix = { lat, lng, accuracy, timestamp };
  if (!previous) return fix;
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat - previous.lat) * rad) / 2) ** 2 +
    Math.cos(lat * rad) *
      Math.cos(previous.lat * rad) *
      Math.sin(((lng - previous.lng) * rad) / 2) ** 2;
  const meters = 12742000 * Math.asin(Math.sqrt(Math.min(a, 1)));
  const threshold = Math.max(10, Math.hypot(previous.accuracy, accuracy));
  if (meters < threshold || (speed === 0 && meters < threshold * 2)) {
    return {
      ...previous,
      timestamp,
      accuracy: Math.min(previous.accuracy, accuracy + meters),
    };
  }
  return fix;
}
