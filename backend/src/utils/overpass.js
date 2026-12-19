import { haversineDistanceMeters } from './geo.js';

const USER_AGENT = 'GoldenHour-IITM-Hackathon/1.0';
const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const nearbyCache = new Map();

const BLOOD_DEFAULTS = [
  { O_NEG: 8, O_POS: 16, A_POS: 12, B_POS: 14 },
  { O_NEG: 6, O_POS: 14, A_POS: 10, B_POS: 11 },
  { O_NEG: 12, O_POS: 22, A_POS: 18, B_POS: 20 },
  { O_NEG: 9, O_POS: 19, A_POS: 15, B_POS: 13 },
  { O_NEG: 10, O_POS: 20, A_POS: 16, B_POS: 15 },
];

const AMBULANCE_TEMPLATES = [
  { callSign: 'GH-UNIT-01', driverName: 'Rohan Das', offset: [0.012, 0.008] },
  { callSign: 'GH-UNIT-02', driverName: 'Arjun Sen', offset: [-0.014, 0.006] },
  { callSign: 'GH-UNIT-03', driverName: 'Priya Nair', offset: [0.009, -0.011] },
  { callSign: 'GH-UNIT-04', driverName: 'Vikram Roy', offset: [-0.011, -0.009] },
  { callSign: 'GH-UNIT-05', driverName: 'Meera Ghosh', offset: [0.018, -0.004] },
];

function buildHospitalRecord(name, coords, idx) {
  const lower = name.toLowerCase();
  let traumaLevel = idx < 3 ? 1 : idx < 5 ? 2 : 3;
  if (/(clinic|diagnostic|polyclinic|nursing home|dispensary|health centre|ward)/i.test(lower)) {
    traumaLevel = 3;
  } else if (/(medical college|trauma|superspeciality|apollo|fortis|aiims|sskm|neurosciences)/i.test(lower)) {
    traumaLevel = 1;
  } else if (/(sub-divisional|general|multispeciality)/i.test(lower)) {
    traumaLevel = 2;
  }

  return {
    name,
    location: {
      type: 'Point',
      coordinates: coords,
    },
    icuBedsAvailable: traumaLevel === 3 ? 2 : 4 + ((idx * 3) % 6),
    traumaLevel,
    hasCT: traumaLevel <= 2,
    hasNeuro: traumaLevel === 1,
    pmRahatEmpaneled: true,
    bloodBankStock: { ...BLOOD_DEFAULTS[idx % BLOOD_DEFAULTS.length] },
  };
}

async function fetchNominatimNearbyHospitals([lng, lat], radiusMeters, limit) {
  const latDelta = radiusMeters / 111320;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const lngDelta = radiusMeters / (111320 * cosLat);

  const viewbox = [
    (lng - lngDelta).toFixed(5),
    (lat + latDelta).toFixed(5),
    (lng + lngDelta).toFixed(5),
    (lat - latDelta).toFixed(5),
  ].join(',');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);

  try {
    const url = `${NOMINATIM_SEARCH_URL}?format=jsonv2&q=hospital&bounded=1&viewbox=${viewbox}&limit=${Math.max(
      12,
      limit * 2
    )}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.status === 429 || res.status === 504 || !res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) return null;

    const seenNames = new Set();
    const parsed = [];

    for (const row of rows) {
      const name = (row.name || row.display_name?.split(',')[0] || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seenNames.has(key)) continue;

      const elLat = Number(row.lat);
      const elLng = Number(row.lon);
      if (!Number.isFinite(elLat) || !Number.isFinite(elLng)) continue;

      seenNames.add(key);
      const coords = [elLng, elLat];
      parsed.push({
        name,
        coords,
        distanceMeters: haversineDistanceMeters([lng, lat], coords),
      });
    }

    if (parsed.length === 0) return null;
    parsed.sort((a, b) => a.distanceMeters - b.distanceMeters);
    return parsed.slice(0, limit).map((item, idx) => buildHospitalRecord(item.name, item.coords, idx));
  } catch {
    clearTimeout(timer);
    return null;
  }
}

/**
 * Fetches real nearby hospitals around [lng, lat] from OpenStreetMap (cached by rounded
 * coordinates, 4s AbortController timeout, custom User-Agent, silent fallback on 429/504/offline).
 */
export async function fetchOverpassNearbyHospitals([lng, lat], radiusMeters = 8000, limit = 8) {
  const cacheKey = `${lng.toFixed(2)},${lat.toFixed(2)}:${radiusMeters}:${limit}`;
  if (nearbyCache.has(cacheKey)) {
    return nearbyCache.get(cacheKey);
  }

  const nominatimResults = await fetchNominatimNearbyHospitals([lng, lat], radiusMeters, limit);
  if (nominatimResults && nominatimResults.length > 0) {
    nearbyCache.set(cacheKey, nominatimResults);
    return nominatimResults;
  }

  const query = `
    [out:json][timeout:10];
    (
      node["amenity"="hospital"](around:${radiusMeters},${lat},${lng});
      way["amenity"="hospital"](around:${radiusMeters},${lat},${lng});
    );
    out center 25;
  `;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': USER_AGENT,
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.status === 429 || res.status === 504 || !res.ok) continue;
      const data = await res.json();
      const elements = Array.isArray(data?.elements) ? data.elements : [];

      const seenNames = new Set();
      const parsed = [];

      for (const el of elements) {
        const name = el?.tags?.name?.trim();
        if (!name) continue;
        const normalizedKey = name.toLowerCase();
        if (seenNames.has(normalizedKey)) continue;

        const elLat = Number(el.lat ?? el.center?.lat);
        const elLng = Number(el.lon ?? el.center?.lon);
        if (!Number.isFinite(elLat) || !Number.isFinite(elLng)) continue;

        seenNames.add(normalizedKey);
        const coords = [elLng, elLat];
        parsed.push({
          name,
          coords,
          distanceMeters: haversineDistanceMeters([lng, lat], coords),
        });
      }

      if (parsed.length > 0) {
        parsed.sort((a, b) => a.distanceMeters - b.distanceMeters);
        const result = parsed
          .slice(0, limit)
          .map((item, idx) => buildHospitalRecord(item.name, item.coords, idx));
        nearbyCache.set(cacheKey, result);
        return result;
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return null;
}

/**
 * Detects the approximate [lng, lat] and city of the machine running the backend
 * using keyless public IP-geolocation APIs (used as automatic startup fallback).
 */
export async function detectRunningLocation() {
  const providers = [
    {
      url: 'http://ip-api.com/json/?fields=status,city,regionName,lat,lon',
      parse: (d) =>
        d?.status === 'success' && Number.isFinite(d.lat) && Number.isFinite(d.lon)
          ? {
              coordinates: [Number(d.lon), Number(d.lat)],
              label: [d.city, d.regionName].filter(Boolean).join(', ') || 'Detected Location',
            }
          : null,
    },
    {
      url: 'https://ipwho.is/',
      parse: (d) =>
        d?.success && Number.isFinite(d.latitude) && Number.isFinite(d.longitude)
          ? {
              coordinates: [Number(d.longitude), Number(d.latitude)],
              label: [d.city, d.region].filter(Boolean).join(', ') || 'Detected Location',
            }
          : null,
    },
  ];

  for (const provider of providers) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(provider.url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = await res.json();
      const parsed = provider.parse(data);
      if (parsed) return parsed;
    } catch {
      clearTimeout(timer);
    }
  }

  return null;
}

/**
 * Generates nearby ambulance fleet positions around [lng, lat] so dispatch works in any city.
 */
export function buildNearbyAmbulances([lng, lat]) {
  return AMBULANCE_TEMPLATES.map((tpl) => ({
    callSign: tpl.callSign,
    driverName: tpl.driverName,
    status: 'AVAILABLE',
    location: {
      type: 'Point',
      coordinates: [
        Number((lng + tpl.offset[0]).toFixed(6)),
        Number((lat + tpl.offset[1]).toFixed(6)),
      ],
    },
  }));
}
