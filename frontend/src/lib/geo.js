export const HOWRAH_CENTER = [22.583, 88.32];

export const DEMO_CRASH_SITES = [
  {
    id: 'howrah-maidan',
    label: 'Howrah Maidan / GT Road',
    coordinates: [88.3105, 22.5825], // [lng, lat]
  },
  {
    id: 'vidyasagar-setu',
    label: 'Vidyasagar Setu Approach',
    coordinates: [88.3215, 22.5598],
  },
  {
    id: 'kona-expressway',
    label: 'Kona Expressway (Santragachi)',
    coordinates: [88.2636, 22.5958],
  },
  {
    id: 'howrah-bridge',
    label: 'Howrah Bridge (Rabindra Setu)',
    coordinates: [88.3468, 22.5851],
  },
  {
    id: 'esplanade',
    label: 'Esplanade Crossing, Kolkata',
    coordinates: [88.3518, 22.5646],
  },
];

/**
 * Converts GeoJSON [lng, lat] to Leaflet [lat, lng].
 */
export function toLatLng(coords) {
  if (!Array.isArray(coords) || coords.length !== 2) return HOWRAH_CENTER;
  return [coords[1], coords[0]];
}

/**
 * Haversine distance in meters between two GeoJSON [lng, lat] coordinates.
 */
export function distanceMeters(coordA, coordB) {
  if (!coordA || !coordB) return 0;
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const [lng1, lat1] = coordA;
  const [lng2, lat2] = coordB;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateEtaSeconds(distMeters, speedKmh = 42) {
  const mps = (speedKmh * 1000) / 3600;
  return Math.max(5, Math.round(distMeters / mps));
}

export function formatEta(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return '--';
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  if (mins === 0) return `${rem}s`;
  return `${mins}m ${rem.toString().padStart(2, '0')}s`;
}

/**
 * Linear interpolation between two [lng, lat] points for t in [0, 1].
 */
export function interpolateCoords(startLngLat, endLngLat, t) {
  const clamped = Math.max(0, Math.min(1, t));
  return [
    startLngLat[0] + (endLngLat[0] - startLngLat[0]) * clamped,
    startLngLat[1] + (endLngLat[1] - startLngLat[1]) * clamped,
  ];
}
