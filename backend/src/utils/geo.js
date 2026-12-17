const EARTH_RADIUS_METERS = 6371000;

const toRadians = (deg) => (deg * Math.PI) / 180;

/**
 * Computes Haversine distance in meters between two GeoJSON [lng, lat] points.
 */
export function haversineDistanceMeters(coordA, coordB) {
  const [lng1, lat1] = coordA;
  const [lng2, lat2] = coordB;

  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

/**
 * Estimates travel time in seconds for an ambulance at urban emergency speed.
 */
export function estimateEtaSeconds(distanceMeters, speedKmh = 42) {
  const metersPerSecond = (speedKmh * 1000) / 3600;
  return Math.max(15, Math.round(distanceMeters / metersPerSecond));
}

/**
 * Picks the item with minimum Haversine distance to target [lng, lat].
 */
export function findNearestByHaversine(items, targetCoords) {
  let nearest = null;
  let minDistance = Infinity;

  for (const item of items) {
    const coords = item?.location?.coordinates;
    if (!Array.isArray(coords) || coords.length !== 2) continue;
    const dist = haversineDistanceMeters(coords, targetCoords);
    if (dist < minDistance) {
      minDistance = dist;
      nearest = item;
    }
  }

  return nearest ? { item: nearest, distanceMeters: minDistance } : null;
}

/**
 * Validates and normalizes input coordinates into [lng, lat].
 */
export function normalizeCoordinates(input) {
  if (Array.isArray(input) && input.length === 2) {
    const lng = Number(input[0]);
    const lat = Number(input[1]);
    if (Number.isFinite(lng) && Number.isFinite(lat)) {
      return [lng, lat];
    }
  }
  if (input && typeof input === 'object') {
    if (Array.isArray(input.coordinates)) {
      return normalizeCoordinates(input.coordinates);
    }
    const lng = Number(input.lng ?? input.longitude);
    const lat = Number(input.lat ?? input.latitude);
    if (Number.isFinite(lng) && Number.isFinite(lat)) {
      return [lng, lat];
    }
  }
  return null;
}
