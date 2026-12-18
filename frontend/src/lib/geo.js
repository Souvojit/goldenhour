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

const routeCache = new Map();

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

/**
 * Generates an evenly spaced straight-line fallback polyline of [lat, lng] coordinates.
 */
export function buildStraightLineLatLngs(startLatLng, endLatLng, steps = 16) {
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    points.push([
      startLatLng[0] + (endLatLng[0] - startLatLng[0]) * t,
      startLatLng[1] + (endLatLng[1] - startLatLng[1]) * t,
    ]);
  }
  return points;
}

/**
 * Resamples a polyline of [lat, lng] coordinates into `count` equidistant points
 * so simulated ambulance movement advances smoothly along road curves.
 */
export function resamplePolylineLatLngs(latLngs, count = 20) {
  if (!Array.isArray(latLngs) || latLngs.length === 0) return [];
  if (latLngs.length === 1) return [latLngs[0]];

  const cumulative = [0];
  let total = 0;
  for (let i = 1; i < latLngs.length; i++) {
    const segLen = distanceMeters(
      [latLngs[i - 1][1], latLngs[i - 1][0]],
      [latLngs[i][1], latLngs[i][0]]
    );
    total += segLen;
    cumulative.push(total);
  }

  if (total === 0) return [latLngs[0], latLngs[latLngs.length - 1]];

  const sampled = [];
  for (let s = 0; s <= count; s++) {
    const targetDist = (total * s) / count;
    let idx = 1;
    while (idx < cumulative.length - 1 && cumulative[idx] < targetDist) {
      idx++;
    }
    const prevDist = cumulative[idx - 1];
    const nextDist = cumulative[idx];
    const segSpan = nextDist - prevDist || 1;
    const localT = Math.max(0, Math.min(1, (targetDist - prevDist) / segSpan));

    const p1 = latLngs[idx - 1];
    const p2 = latLngs[idx];
    sampled.push([
      p1[0] + (p2[0] - p1[0]) * localT,
      p1[1] + (p2[1] - p1[1]) * localT,
    ]);
  }

  return sampled;
}

/**
 * Fetches a real road-snapped driving route from OSRM between two [lat, lng] points.
 * Falls back gracefully to straight-line interpolation if OSRM is unreachable.
 */
export async function fetchRoadRoute(startLatLng, endLatLng) {
  if (!Array.isArray(startLatLng) || !Array.isArray(endLatLng)) {
    return { coordinates: [], distanceMeters: 0, durationSeconds: 0, isFallback: true };
  }

  const [lat1, lng1] = startLatLng;
  const [lat2, lng2] = endLatLng;
  const cacheKey = `${lat1.toFixed(4)},${lng1.toFixed(4)}->${lat2.toFixed(4)},${lng2.toFixed(4)}`;

  if (routeCache.has(cacheKey)) {
    return routeCache.get(cacheKey);
  }

  const fallbackDistance = distanceMeters([lng1, lat1], [lng2, lat2]);
  const fallbackResult = {
    coordinates: buildStraightLineLatLngs(startLatLng, endLatLng, 16),
    distanceMeters: fallbackDistance,
    durationSeconds: estimateEtaSeconds(fallbackDistance),
    isFallback: true,
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return fallbackResult;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4500);

  try {
    const url = `https://routing.openstreetmap.de/routed-car/route/v1/driving/${lng1},${lat1};${lng2},${lat2}?overview=full&geometries=geojson`;
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!response.ok) {
      return fallbackResult;
    }

    const data = await response.json();
    const route = data?.routes?.[0];
    const geoCoords = route?.geometry?.coordinates;

    if (!Array.isArray(geoCoords) || geoCoords.length < 2) {
      return fallbackResult;
    }

    const latLngs = geoCoords.map(([lng, lat]) => [lat, lng]);
    const result = {
      coordinates: latLngs,
      distanceMeters: route.distance ?? fallbackDistance,
      durationSeconds: Math.max(10, Math.round(route.duration ?? estimateEtaSeconds(fallbackDistance))),
      isFallback: false,
    };

    routeCache.set(cacheKey, result);
    return result;
  } catch {
    clearTimeout(timeoutId);
    return fallbackResult;
  }
}
