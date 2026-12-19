import mongoose from 'mongoose';
import Ambulance from '../models/Ambulance.js';
import Hospital from '../models/Hospital.js';
import Incident from '../models/Incident.js';
import { SEED_AMBULANCES, SEED_HOSPITALS } from '../seed/seedData.js';
import {
  estimateEtaSeconds,
  findNearestByHaversine,
  haversineDistanceMeters,
  isValidLngLat,
} from '../utils/geo.js';
import {
  buildNearbyAmbulances,
  detectRunningLocation,
  fetchOverpassNearbyHospitals,
} from '../utils/overpass.js';

let storageMode = 'memory';
let activeCenterCoords = [88.32, 22.583]; // [lng, lat]
let activeLocationLabel = 'Howrah / Kolkata';
let activeHospitalSource = 'seed';
let gridWriteLock = Promise.resolve();

function withGridLock(fn) {
  const run = gridWriteLock.then(fn, fn);
  gridWriteLock = run.catch(() => {});
  return run;
}

// In-memory fallback collections used when MongoDB is unavailable
const memoryStore = {
  hospitals: [],
  ambulances: [],
  incidents: [],
};

const makeObjectIdString = () => new mongoose.Types.ObjectId().toString();

const clone = (value) => JSON.parse(JSON.stringify(value));

function populateMemoryIncident(incident) {
  if (!incident) return null;
  const assignedAmbulance =
    memoryStore.ambulances.find((a) => a._id === incident.assignedAmbulance) || null;
  const targetHospital =
    memoryStore.hospitals.find((h) => h._id === incident.targetHospital) || null;

  return {
    ...clone(incident),
    assignedAmbulance: assignedAmbulance ? clone(assignedAmbulance) : null,
    targetHospital: targetHospital ? clone(targetHospital) : null,
  };
}

function loadMemorySeed({ reset = false } = {}) {
  if (reset) {
    memoryStore.hospitals = [];
    memoryStore.ambulances = [];
    memoryStore.incidents = [];
  }

  if (memoryStore.hospitals.length === 0) {
    memoryStore.hospitals = SEED_HOSPITALS.map((h) => ({
      _id: makeObjectIdString(),
      ...clone(h),
    }));
  }

  if (memoryStore.ambulances.length === 0) {
    memoryStore.ambulances = SEED_AMBULANCES.map((a) => ({
      _id: makeObjectIdString(),
      ...clone(a),
    }));
  }
}

export function getStorageMode() {
  return storageMode;
}

/**
 * Connects to MongoDB if reachable; otherwise activates the in-memory fallback store.
 */
export async function connectDatabase(mongoUri) {
  if (!mongoUri) {
    storageMode = 'memory';
    loadMemorySeed({ reset: true });
    return storageMode;
  }

  try {
    const isAtlas = mongoUri.startsWith('mongodb+srv://');
    const timeoutMs = isAtlas ? 6000 : 3000;

    await Promise.race([
      mongoose.connect(mongoUri, {
        serverSelectionTimeoutMS: timeoutMs,
        connectTimeoutMS: timeoutMs,
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`Connection timed out after ${timeoutMs}ms`)), timeoutMs)
      ),
    ]);

    storageMode = 'mongo';
    await Promise.all([
      Ambulance.createIndexes(),
      Hospital.createIndexes(),
      Incident.createIndexes(),
    ]);
    await ensureSeeded();
  } catch (err) {
    console.warn(
      `[Rescue Life] MongoDB unreachable (${err.message}). Using automatic in-memory fallback store.`
    );
    mongoose.disconnect().catch(() => {});
    storageMode = 'memory';
    loadMemorySeed({ reset: true });
  }

  return storageMode;
}

export async function ensureSeeded() {
  if (storageMode === 'memory') {
    loadMemorySeed({ reset: false });
    return;
  }

  const [hospitalCount, ambulanceCount] = await Promise.all([
    Hospital.countDocuments(),
    Ambulance.countDocuments(),
  ]);

  if (hospitalCount === 0 || ambulanceCount === 0) {
    await seedAll({ reset: true });
  }
}

export async function seedAll({ reset = true } = {}) {
  return withGridLock(async () => {
    if (storageMode === 'memory') {
      loadMemorySeed({ reset });
      return {
        mode: storageMode,
        hospitals: clone(memoryStore.hospitals),
        ambulances: clone(memoryStore.ambulances),
      };
    }

    if (reset) {
      await Promise.all([
        Incident.deleteMany({}),
        Ambulance.deleteMany({}),
        Hospital.deleteMany({}),
      ]);
    }

    const [hospitals, ambulances] = await Promise.all([
      Hospital.insertMany(SEED_HOSPITALS),
      Ambulance.insertMany(SEED_AMBULANCES),
    ]);

    return {
      mode: storageMode,
      hospitals: hospitals.map((h) => h.toObject()),
      ambulances: ambulances.map((a) => a.toObject()),
    };
  });
}

export async function getSystemState() {
  if (storageMode === 'memory') {
    const activeIncidents = memoryStore.incidents
      .filter((i) => i.status === 'ACTIVE' || i.status === 'PICKED_UP')
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map(populateMemoryIncident);

    return {
      mode: storageMode,
      center: [...activeCenterCoords],
      locationLabel: activeLocationLabel,
      hospitalSource: activeHospitalSource,
      hospitals: clone(memoryStore.hospitals),
      ambulances: clone(memoryStore.ambulances),
      incidents: activeIncidents,
    };
  }

  const [hospitals, ambulances, incidents] = await Promise.all([
    Hospital.find().lean(),
    Ambulance.find().lean(),
    Incident.find({ status: { $in: ['ACTIVE', 'PICKED_UP'] } })
      .sort({ createdAt: -1 })
      .populate('assignedAmbulance')
      .populate('targetHospital')
      .lean(),
  ]);

  return {
    mode: storageMode,
    center: [...activeCenterCoords],
    locationLabel: activeLocationLabel,
    hospitalSource: activeHospitalSource,
    hospitals,
    ambulances,
    incidents,
  };
}

/**
 * Queries OpenStreetMap for real nearby hospitals around [lng, lat] and updates
 * the active hospital & idle ambulance grid (falling back cleanly if unreachable).
 */
export async function syncNearbyHospitals(
  [lng, lat],
  { radiusMeters = 8000, limit = 8, locationLabel = null } = {}
) {
  const nearbyHospitals = await fetchOverpassNearbyHospitals([lng, lat], radiusMeters, limit);

  if (!nearbyHospitals || nearbyHospitals.length === 0) {
    const state = await getSystemState();
    return {
      ...state,
      source: 'fallback',
      fallback: true,
      center: [lng, lat],
      message: 'OpenStreetMap returned no nearby hospitals; kept current hospital grid.',
    };
  }

  return withGridLock(async () => {
    const nearbyAmbulances = buildNearbyAmbulances([lng, lat]);
    activeCenterCoords = [lng, lat];
    activeLocationLabel = locationLabel || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    activeHospitalSource = 'openstreetmap';

    if (storageMode === 'memory') {
      const hasActive = memoryStore.incidents.some(
        (i) => i.status === 'ACTIVE' || i.status === 'PICKED_UP'
      );

      if (!hasActive) {
        memoryStore.hospitals = nearbyHospitals.map((h) => ({
          _id: makeObjectIdString(),
          ...clone(h),
        }));
        memoryStore.ambulances = nearbyAmbulances.map((a) => ({
          _id: makeObjectIdString(),
          ...clone(a),
        }));
      } else {
        const existingNames = new Set(memoryStore.hospitals.map((h) => h.name.toLowerCase()));
        for (const h of nearbyHospitals) {
          if (!existingNames.has(h.name.toLowerCase())) {
            memoryStore.hospitals.push({ _id: makeObjectIdString(), ...clone(h) });
          }
        }
      }

      const state = await getSystemState();
      return {
        ...state,
        source: 'openstreetmap',
        fallback: false,
        center: [lng, lat],
      };
    }

    const activeCount = await Incident.countDocuments({
      status: { $in: ['ACTIVE', 'PICKED_UP'] },
    });

    if (activeCount === 0) {
      await Promise.all([Hospital.deleteMany({}), Ambulance.deleteMany({})]);
      await Promise.all([
        Hospital.insertMany(nearbyHospitals),
        Ambulance.insertMany(nearbyAmbulances),
      ]);
    } else {
      const existing = await Hospital.find({}, { name: 1 }).lean();
      const existingNames = new Set(existing.map((h) => h.name.toLowerCase()));
      const toInsert = nearbyHospitals.filter((h) => !existingNames.has(h.name.toLowerCase()));
      if (toInsert.length > 0) {
        await Hospital.insertMany(toInsert);
      }
    }

    const state = await getSystemState();
    return {
      ...state,
      source: 'openstreetmap',
      fallback: false,
      center: [lng, lat],
    };
  });
}

/**
 * Automatically detects the machine's running location on startup and syncs nearby
 * OpenStreetMap hospitals when no active incidents are in progress.
 */
export async function autoSyncRunningLocation() {
  const state = await getSystemState();
  if (state.incidents.length > 0) return state;

  const detected = await detectRunningLocation();
  if (!detected) return state;

  return syncNearbyHospitals(detected.coordinates, {
    radiusMeters: 8000,
    limit: 8,
    locationLabel: detected.label,
  });
}

async function findNearestAmbulanceMongo(coordinates) {
  try {
    const doc = await Ambulance.findOne({
      status: 'AVAILABLE',
      location: {
        $near: {
          $geometry: { type: 'Point', coordinates },
        },
      },
    });
    if (doc) return doc;
  } catch {
    // Fallback to Haversine below if 2dsphere index is still building
  }

  const available = await Ambulance.find({ status: 'AVAILABLE' });
  const nearest = findNearestByHaversine(available, coordinates);
  return nearest ? nearest.item : null;
}

function computePMais3Plus({ deltaV, restraintUsed, rolloverDetected, pdof }) {
  let logit = -4.2 + deltaV * 0.085;
  if (!restraintUsed) logit += 1.15;
  if (rolloverDetected || pdof === 'ROLLOVER') logit += 0.95;
  if (pdof === 'NEARSIDE_LATERAL') logit += 0.65;
  const prob = 1 / (1 + Math.exp(-logit));
  return Math.max(1, Math.min(99, Math.round(prob * 100)));
}

function normalizeTelemetry(raw = {}, severity = 'CRITICAL') {
  const allowedPdof = ['FRONT', 'NEARSIDE_LATERAL', 'REAR', 'ROLLOVER'];
  const allowedPropulsion = ['ICE', 'EV', 'CNG', 'TWO_WHEELER'];

  const propulsionType = allowedPropulsion.includes(raw.propulsionType)
    ? raw.propulsionType
    : 'ICE';
  const restraintUsed = typeof raw.restraintUsed === 'boolean' ? raw.restraintUsed : true;
  const rolloverDetected = Boolean(raw.rolloverDetected);
  const pdof = allowedPdof.includes(raw.pdof)
    ? raw.pdof
    : rolloverDetected
    ? 'ROLLOVER'
    : 'FRONT';

  const defaultDeltaV = severity === 'CRITICAL' ? 54 : severity === 'MODERATE' ? 28 : 14;
  const deltaV =
    raw.deltaV !== undefined && Number.isFinite(Number(raw.deltaV))
      ? Math.max(0, Math.min(200, Math.round(Number(raw.deltaV))))
      : defaultDeltaV;

  const defaultAsi = severity === 'CRITICAL' ? 2.25 : severity === 'MODERATE' ? 1.35 : 0.6;
  const asi =
    raw.asi !== undefined && Number.isFinite(Number(raw.asi))
      ? Number(Math.max(0, Math.min(10, Number(raw.asi))).toFixed(2))
      : defaultAsi;

  const asiGrade =
    typeof raw.asiGrade === 'string' && raw.asiGrade.trim()
      ? raw.asiGrade.trim()
      : asi >= 1.9
      ? 'Class C - Severe'
      : asi >= 1.4
      ? 'Class B - Moderate'
      : 'Class A - Light';

  const evThermalAlert =
    typeof raw.evThermalAlert === 'boolean'
      ? raw.evThermalAlert
      : propulsionType === 'EV' && deltaV >= 35;

  const pMais3Plus =
    raw.pMais3Plus !== undefined && Number.isFinite(Number(raw.pMais3Plus))
      ? Math.max(0, Math.min(100, Math.round(Number(raw.pMais3Plus))))
      : computePMais3Plus({ deltaV, restraintUsed, rolloverDetected, pdof });

  const defaultHic15 =
    propulsionType === 'TWO_WHEELER'
      ? restraintUsed
        ? 310
        : 740
      : restraintUsed
      ? 240
      : 520;
  const hic15 =
    raw.hic15 !== undefined && Number.isFinite(Number(raw.hic15))
      ? Math.max(0, Math.round(Number(raw.hic15)))
      : defaultHic15;

  const defaultRotAccel =
    propulsionType === 'TWO_WHEELER'
      ? restraintUsed
        ? 4200
        : 13800
      : restraintUsed
      ? 2800
      : 6900;
  const rotationalAccelRadS2 =
    raw.rotationalAccelRadS2 !== undefined && Number.isFinite(Number(raw.rotationalAccelRadS2))
      ? Math.max(0, Math.round(Number(raw.rotationalAccelRadS2)))
      : defaultRotAccel;

  const occupantCount =
    raw.occupantCount !== undefined && Number.isFinite(Number(raw.occupantCount))
      ? Math.max(1, Math.min(6, Math.round(Number(raw.occupantCount))))
      : 1;

  return {
    deltaV,
    asi,
    asiGrade,
    pdof,
    rolloverDetected,
    restraintUsed,
    propulsionType,
    evThermalAlert,
    pMais3Plus,
    hic15,
    rotationalAccelRadS2,
    occupantCount,
  };
}

function formatCapabilitiesLabel(hospital) {
  const caps = [];
  if (hospital.hasCT) caps.push('CT');
  if (hospital.hasNeuro) caps.push('Neuro');
  if (hospital.icuBedsAvailable > 0) caps.push('ICU available');
  return caps.length > 0 ? caps.join(' + ') : 'Trauma Support';
}

function selectCapableHospital(
  allHospitals,
  originCoords,
  { isHighAcuity = true, excludeHospitalId = null } = {}
) {
  const pool = allHospitals.filter((h) => String(h._id) !== String(excludeHospitalId || ''));
  const ready = pool.filter((h) => (h.icuBedsAvailable || 0) > 0);

  if (ready.length > 0) {
    const nearestAny = findNearestByHaversine(ready, originCoords);

    if (isHighAcuity) {
      const level1or2 = ready.filter((h) => (h.traumaLevel ?? 1) <= 2);
      const level1Only = level1or2.filter((h) => (h.traumaLevel ?? 1) === 1);
      const preferredPool = level1Only.length > 0 ? level1Only : level1or2;

      if (preferredPool.length > 0) {
        const chosen = findNearestByHaversine(preferredPool, originCoords);
        const levelRoman = chosen.item.traumaLevel === 1 ? 'I' : 'II';
        const caps = formatCapabilitiesLabel(chosen.item);
        const bypassedLevel3 =
          nearestAny &&
          (nearestAny.item.traumaLevel ?? 1) === 3 &&
          String(nearestAny.item._id) !== String(chosen.item._id);

        return {
          hospital: chosen.item,
          distanceMeters: chosen.distanceMeters,
          capacityWarning: false,
          routingReason: bypassedLevel3
            ? `Bypassed closer Level III clinic (${nearestAny.item.name}) -> Matched Level ${levelRoman} Trauma Center (${caps})`
            : `Matched nearest Level ${levelRoman} Trauma Center (${caps})`,
        };
      }
    }

    const levelRoman =
      nearestAny.item.traumaLevel === 1 ? 'I' : nearestAny.item.traumaLevel === 2 ? 'II' : 'III';
    return {
      hospital: nearestAny.item,
      distanceMeters: nearestAny.distanceMeters,
      capacityWarning: false,
      routingReason: `Matched nearest Level ${levelRoman} facility (${formatCapabilitiesLabel(
        nearestAny.item
      )})`,
    };
  }

  // Edge case: ALL hospitals reached 0 ICU beds -> fallback to nearest Level I hospital
  const fallbackPool = pool.length > 0 ? pool : allHospitals;
  const level1Fallback = fallbackPool.filter((h) => (h.traumaLevel ?? 1) === 1);
  const chosen = findNearestByHaversine(
    level1Fallback.length > 0 ? level1Fallback : fallbackPool,
    originCoords
  );

  if (!chosen) return null;

  return {
    hospital: chosen.item,
    distanceMeters: chosen.distanceMeters,
    capacityWarning: true,
    routingReason:
      'ALL ICU BEDS FULL — Emergency fallback to nearest Level I Trauma Center (diversion alert active)',
  };
}

const DEDUP_RADIUS_METERS = 150;
const DEDUP_WINDOW_MS = 3 * 60 * 1000;
const SEVERITY_RANK = { LOW: 1, MODERATE: 2, CRITICAL: 3 };
const ALLOWED_INTAKE_SOURCES = [
  'SMARTPHONE_SENSOR',
  'BYSTANDER_WEB',
  'V_NODE_IOT_SIM',
  'W_NODE_HELMET_SIM',
];

function findDuplicateActiveIncident(activeIncidents, coordinates, nowMs) {
  for (const inc of activeIncidents) {
    const coords = inc?.location?.coordinates;
    if (!Array.isArray(coords) || coords.length !== 2) continue;
    const createdMs = new Date(inc.createdAt || nowMs).getTime();
    if (nowMs - createdMs > DEDUP_WINDOW_MS) continue;
    const dist = haversineDistanceMeters(coords, coordinates);
    if (dist <= DEDUP_RADIUS_METERS) {
      return inc;
    }
  }
  return null;
}

function mergeCorroboratedFields(existing, { severity, cleanNotes, intakeSource, telemetry }) {
  existing.corroborationCount = (existing.corroborationCount || 1) + 1;
  const currentSources = Array.isArray(existing.sources) && existing.sources.length > 0
    ? existing.sources
    : [existing.intakeSource || 'SMARTPHONE_SENSOR'];
  if (!currentSources.includes(intakeSource)) {
    existing.sources = [...currentSources, intakeSource];
  } else {
    existing.sources = currentSources;
  }

  if ((SEVERITY_RANK[severity] || 0) > (SEVERITY_RANK[existing.severity] || 0)) {
    existing.severity = severity;
  }

  if (cleanNotes.length > 0) {
    existing.triageNotes = [...new Set([...(existing.triageNotes || []), ...cleanNotes])];
  }

  if (telemetry && existing.telemetry) {
    if ((telemetry.pMais3Plus || 0) > (existing.telemetry.pMais3Plus || 0)) {
      existing.telemetry.pMais3Plus = telemetry.pMais3Plus;
    }
    if ((telemetry.hic15 || 0) > (existing.telemetry.hic15 || 0)) {
      existing.telemetry.hic15 = telemetry.hic15;
    }
    if ((telemetry.rotationalAccelRadS2 || 0) > (existing.telemetry.rotationalAccelRadS2 || 0)) {
      existing.telemetry.rotationalAccelRadS2 = telemetry.rotationalAccelRadS2;
    }
    if ((telemetry.occupantCount || 1) > (existing.telemetry.occupantCount || 1)) {
      existing.telemetry.occupantCount = telemetry.occupantCount;
    }
    if (telemetry.evThermalAlert) {
      existing.telemetry.evThermalAlert = true;
    }
  }
}

export async function createSosIncident({
  victimName,
  bloodGroup,
  emergencyContact,
  coordinates,
  severity = 'CRITICAL',
  triageNotes = [],
  reportedBy = 'SELF',
  intakeSource,
  bystanderNote = '',
  telemetry = {},
  triggeredAt = null,
}) {
  const startServerMs = Date.now();
  const allowedSeverities = ['LOW', 'MODERATE', 'CRITICAL'];
  if (!allowedSeverities.includes(severity)) {
    return {
      error: `Invalid severity. Must be one of: ${allowedSeverities.join(', ')}`,
      statusCode: 400,
    };
  }

  const normalizedReportedBy = reportedBy === 'BYSTANDER' ? 'BYSTANDER' : 'SELF';
  const normalizedIntakeSource = ALLOWED_INTAKE_SOURCES.includes(intakeSource)
    ? intakeSource
    : normalizedReportedBy === 'BYSTANDER'
    ? 'BYSTANDER_WEB'
    : 'SMARTPHONE_SENSOR';

  const cleanNote = String(bystanderNote || '').trim();
  const cleanNotes = Array.isArray(triageNotes)
    ? [...new Set(triageNotes.map((t) => String(t).trim()).filter(Boolean))]
    : [];
  const normalizedTelemetry = normalizeTelemetry(telemetry, severity);
  const isHighAcuity =
    severity === 'CRITICAL' ||
    normalizedTelemetry.pMais3Plus >= 20 ||
    cleanNotes.some((t) => t === 'Head Trauma' || t === 'Motor GCS < 6');

  const parsedTrigger = triggeredAt ? new Date(triggeredAt) : null;
  const triggeredDate =
    parsedTrigger && Number.isFinite(parsedTrigger.getTime())
      ? parsedTrigger
      : new Date(startServerMs);

  const computeLatencyMs = (dispatchedDate) => {
    const raw = dispatchedDate.getTime() - triggeredDate.getTime();
    if (raw >= 1 && raw <= 30000) return Math.round(raw);
    return Math.max(1, dispatchedDate.getTime() - startServerMs);
  };

  if (storageMode === 'memory') {
    const activeIncidents = memoryStore.incidents.filter(
      (i) => i.status === 'ACTIVE' || i.status === 'PICKED_UP'
    );
    const duplicate = findDuplicateActiveIncident(activeIncidents, coordinates, startServerMs);
    if (duplicate) {
      mergeCorroboratedFields(duplicate, {
        severity,
        cleanNotes,
        intakeSource: normalizedIntakeSource,
        telemetry: normalizedTelemetry,
      });
      return {
        deduplicated: true,
        incident: populateMemoryIncident(duplicate),
      };
    }

    const availableAmbs = memoryStore.ambulances.filter((a) => a.status === 'AVAILABLE');
    const nearestAmb = findNearestByHaversine(availableAmbs, coordinates);
    if (!nearestAmb) {
      return { error: 'No AVAILABLE ambulances in fleet right now.', statusCode: 409 };
    }

    const match = selectCapableHospital(memoryStore.hospitals, coordinates, { isHighAcuity });
    if (!match) {
      return { error: 'No hospitals configured in grid.', statusCode: 409, allHospitalsFull: true };
    }

    nearestAmb.item.status = 'EN_ROUTE';
    const dispatchedDate = new Date();
    const dispatchLatencyMs = computeLatencyMs(dispatchedDate);

    const incidentRecord = {
      _id: makeObjectIdString(),
      victimName,
      bloodGroup,
      emergencyContact,
      location: { type: 'Point', coordinates },
      severity,
      triageNotes: cleanNotes,
      reportedBy: normalizedReportedBy,
      intakeSource: normalizedIntakeSource,
      corroborationCount: 1,
      sources: [normalizedIntakeSource],
      bystanderNote: cleanNote,
      telemetry: normalizedTelemetry,
      routingReason: match.routingReason,
      capacityWarning: match.capacityWarning,
      pmRahatPreAuthVerified: false,
      assignedAmbulance: nearestAmb.item._id,
      targetHospital: match.hospital._id,
      status: 'ACTIVE',
      triggeredAt: triggeredDate.toISOString(),
      dispatchedAt: dispatchedDate.toISOString(),
      dispatchLatencyMs,
      createdAt: dispatchedDate.toISOString(),
    };

    memoryStore.incidents.unshift(incidentRecord);

    return {
      deduplicated: false,
      incident: populateMemoryIncident(incidentRecord),
      ambulance: clone(nearestAmb.item),
      hospital: clone(match.hospital),
      capacityWarning: match.capacityWarning,
      routingReason: match.routingReason,
      dispatchLatencyMs,
      etaToSceneSeconds: estimateEtaSeconds(nearestAmb.distanceMeters),
      etaToHospitalSeconds: estimateEtaSeconds(match.distanceMeters),
    };
  }

  // Spatial-temporal duplicate detection in MongoDB mode
  const activeIncidents = await Incident.find({
    status: { $in: ['ACTIVE', 'PICKED_UP'] },
    createdAt: { $gte: new Date(startServerMs - DEDUP_WINDOW_MS) },
  });
  const duplicate = findDuplicateActiveIncident(activeIncidents, coordinates, startServerMs);
  if (duplicate) {
    mergeCorroboratedFields(duplicate, {
      severity,
      cleanNotes,
      intakeSource: normalizedIntakeSource,
      telemetry: normalizedTelemetry,
    });
    duplicate.markModified('telemetry');
    await duplicate.save();
    const populatedDup = await Incident.findById(duplicate._id)
      .populate('assignedAmbulance')
      .populate('targetHospital')
      .lean();
    return {
      deduplicated: true,
      incident: populatedDup,
    };
  }

  const ambulance = await findNearestAmbulanceMongo(coordinates);
  if (!ambulance) {
    return { error: 'No AVAILABLE ambulances in fleet right now.', statusCode: 409 };
  }

  const allHospitals = await Hospital.find().lean();
  const match = selectCapableHospital(allHospitals, coordinates, { isHighAcuity });
  if (!match) {
    return { error: 'No hospitals configured in grid.', statusCode: 409, allHospitalsFull: true };
  }

  ambulance.status = 'EN_ROUTE';
  await ambulance.save();

  const dispatchedDate = new Date();
  const dispatchLatencyMs = computeLatencyMs(dispatchedDate);

  const created = await Incident.create({
    victimName,
    bloodGroup,
    emergencyContact,
    location: { type: 'Point', coordinates },
    severity,
    triageNotes: cleanNotes,
    reportedBy: normalizedReportedBy,
    intakeSource: normalizedIntakeSource,
    corroborationCount: 1,
    sources: [normalizedIntakeSource],
    bystanderNote: cleanNote,
    telemetry: normalizedTelemetry,
    routingReason: match.routingReason,
    capacityWarning: match.capacityWarning,
    pmRahatPreAuthVerified: false,
    assignedAmbulance: ambulance._id,
    targetHospital: match.hospital._id,
    status: 'ACTIVE',
    triggeredAt: triggeredDate,
    dispatchedAt: dispatchedDate,
    dispatchLatencyMs,
    createdAt: dispatchedDate,
  });

  const populated = await Incident.findById(created._id)
    .populate('assignedAmbulance')
    .populate('targetHospital')
    .lean();

  const ambulanceToSceneMeters = haversineDistanceMeters(
    ambulance.location.coordinates,
    coordinates
  );

  return {
    deduplicated: false,
    incident: populated,
    ambulance: ambulance.toObject(),
    hospital: clone(match.hospital),
    capacityWarning: match.capacityWarning,
    routingReason: match.routingReason,
    dispatchLatencyMs,
    etaToSceneSeconds: estimateEtaSeconds(ambulanceToSceneMeters),
    etaToHospitalSeconds: estimateEtaSeconds(match.distanceMeters),
  };
}

export async function updateHospitalBedsAndStock(hospitalId, payload = {}) {
  if (payload.icuBedsAvailable !== undefined) {
    const val = Number(payload.icuBedsAvailable);
    if (!Number.isFinite(val) || val < 0) {
      return { error: 'icuBedsAvailable must be a non-negative number.', statusCode: 400 };
    }
  }

  if (payload.delta !== undefined) {
    const deltaVal = Number(payload.delta);
    if (!Number.isFinite(deltaVal)) {
      return { error: 'delta must be a finite number.', statusCode: 400 };
    }
  }

  const allowedGroups = ['O_NEG', 'O_POS', 'A_POS', 'B_POS'];
  if (payload.bloodBankStock !== undefined) {
    if (!payload.bloodBankStock || typeof payload.bloodBankStock !== 'object') {
      return { error: 'bloodBankStock must be an object.', statusCode: 400 };
    }
    for (const group of allowedGroups) {
      if (payload.bloodBankStock[group] !== undefined) {
        const units = Number(payload.bloodBankStock[group]);
        if (!Number.isFinite(units) || units < 0) {
          return {
            error: `bloodBankStock.${group} must be a non-negative number.`,
            statusCode: 400,
          };
        }
      }
    }
  }

  const applyUpdates = (hospital) => {
    if (payload.icuBedsAvailable !== undefined) {
      hospital.icuBedsAvailable = Math.max(0, Math.round(Number(payload.icuBedsAvailable)));
    } else if (payload.delta !== undefined) {
      hospital.icuBedsAvailable = Math.max(
        0,
        hospital.icuBedsAvailable + Math.round(Number(payload.delta))
      );
    }

    if (payload.bloodBankStock && typeof payload.bloodBankStock === 'object') {
      for (const group of allowedGroups) {
        if (payload.bloodBankStock[group] !== undefined) {
          hospital.bloodBankStock[group] = Math.max(
            0,
            Math.round(Number(payload.bloodBankStock[group]))
          );
        }
      }
    }
  };

  if (storageMode === 'memory') {
    const hospital = memoryStore.hospitals.find((h) => h._id === hospitalId);
    if (!hospital) return { error: 'Hospital not found', statusCode: 404 };
    applyUpdates(hospital);

    const reassignments = [];
    const warnings = [];
    let allHospitalsFull = false;

    if (hospital.icuBedsAvailable === 0) {
      const affectedIncidents = memoryStore.incidents.filter(
        (i) =>
          i.targetHospital === hospital._id &&
          (i.status === 'ACTIVE' || i.status === 'PICKED_UP')
      );

      for (const inc of affectedIncidents) {
        const amb = memoryStore.ambulances.find((a) => a._id === inc.assignedAmbulance);
        const searchOrigin =
          inc.status === 'PICKED_UP' && amb?.location?.coordinates
            ? amb.location.coordinates
            : inc.location.coordinates;

        const isHighAcuity =
          inc.severity === 'CRITICAL' ||
          (inc.telemetry?.pMais3Plus ?? 0) >= 20 ||
          (inc.triageNotes || []).some((t) => t === 'Head Trauma' || t === 'Motor GCS < 6');

        const nextMatch = selectCapableHospital(memoryStore.hospitals, searchOrigin, {
          isHighAcuity,
          excludeHospitalId: hospital._id,
        });

        if (nextMatch && !nextMatch.capacityWarning) {
          inc.targetHospital = nextMatch.hospital._id;
          inc.routingReason = `Re-routed (ICU capacity reached): ${nextMatch.routingReason}`;
          inc.capacityWarning = false;
          const populatedIncident = populateMemoryIncident(inc);
          reassignments.push({
            incidentId: inc._id,
            incident: populatedIncident,
            oldHospitalId: hospital._id,
            oldHospitalName: hospital.name,
            newHospital: clone(nextMatch.hospital),
            reason: 'ICU capacity reached',
          });
        } else {
          allHospitalsFull = true;
          inc.capacityWarning = true;
          if (nextMatch?.hospital && nextMatch.hospital._id !== hospital._id) {
            inc.targetHospital = nextMatch.hospital._id;
            inc.routingReason = nextMatch.routingReason;
            const populatedIncident = populateMemoryIncident(inc);
            reassignments.push({
              incidentId: inc._id,
              incident: populatedIncident,
              oldHospitalId: hospital._id,
              oldHospitalName: hospital.name,
              newHospital: clone(nextMatch.hospital),
              capacityWarning: true,
              reason: 'All ICU beds full — Level I fallback',
            });
          } else {
            inc.routingReason =
              'ALL ICU BEDS FULL — Emergency fallback to nearest Level I Trauma Center';
          }
          warnings.push(
            `All hospitals have 0 ICU beds available — emergency Level I fallback active for incident ${inc._id}.`
          );
        }
      }
    }

    return {
      hospital: clone(hospital),
      reassignments,
      warnings,
      allHospitalsFull,
    };
  }

  if (!mongoose.Types.ObjectId.isValid(hospitalId)) {
    return { error: 'Hospital not found', statusCode: 404 };
  }

  const hospital = await Hospital.findById(hospitalId);
  if (!hospital) return { error: 'Hospital not found', statusCode: 404 };
  applyUpdates(hospital);
  await hospital.save();

  const reassignments = [];
  const warnings = [];
  let allHospitalsFull = false;

  if (hospital.icuBedsAvailable === 0) {
    const affectedIncidents = await Incident.find({
      targetHospital: hospital._id,
      status: { $in: ['ACTIVE', 'PICKED_UP'] },
    }).populate('assignedAmbulance');

    const allHospitals = await Hospital.find().lean();

    for (const inc of affectedIncidents) {
      const searchOrigin =
        inc.status === 'PICKED_UP' && inc.assignedAmbulance?.location?.coordinates
          ? inc.assignedAmbulance.location.coordinates
          : inc.location.coordinates;

      const isHighAcuity =
        inc.severity === 'CRITICAL' ||
        (inc.telemetry?.pMais3Plus ?? 0) >= 20 ||
        (inc.triageNotes || []).some((t) => t === 'Head Trauma' || t === 'Motor GCS < 6');

      const nextMatch = selectCapableHospital(allHospitals, searchOrigin, {
        isHighAcuity,
        excludeHospitalId: hospital._id,
      });

      if (nextMatch && !nextMatch.capacityWarning) {
        inc.targetHospital = nextMatch.hospital._id;
        inc.routingReason = `Re-routed (ICU capacity reached): ${nextMatch.routingReason}`;
        inc.capacityWarning = false;
        await inc.save();
        const populatedIncident = await Incident.findById(inc._id)
          .populate('assignedAmbulance')
          .populate('targetHospital')
          .lean();

        reassignments.push({
          incidentId: String(inc._id),
          incident: populatedIncident,
          oldHospitalId: String(hospital._id),
          oldHospitalName: hospital.name,
          newHospital: clone(nextMatch.hospital),
          reason: 'ICU capacity reached',
        });
      } else {
        allHospitalsFull = true;
        inc.capacityWarning = true;
        if (nextMatch?.hospital && String(nextMatch.hospital._id) !== String(hospital._id)) {
          inc.targetHospital = nextMatch.hospital._id;
          inc.routingReason = nextMatch.routingReason;
          await inc.save();
          const populatedIncident = await Incident.findById(inc._id)
            .populate('assignedAmbulance')
            .populate('targetHospital')
            .lean();
          reassignments.push({
            incidentId: String(inc._id),
            incident: populatedIncident,
            oldHospitalId: String(hospital._id),
            oldHospitalName: hospital.name,
            newHospital: clone(nextMatch.hospital),
            capacityWarning: true,
            reason: 'All ICU beds full — Level I fallback',
          });
        } else {
          inc.routingReason =
            'ALL ICU BEDS FULL — Emergency fallback to nearest Level I Trauma Center';
          await inc.save();
        }
        warnings.push(
          `All hospitals have 0 ICU beds available — emergency Level I fallback active for incident ${String(
            inc._id
          )}.`
        );
      }
    }
  }

  return {
    hospital: hospital.toObject(),
    reassignments,
    warnings,
    allHospitalsFull,
  };
}

export async function resetDemoState({ preserveLocation = false } = {}) {
  if (preserveLocation && activeHospitalSource === 'openstreetmap') {
    if (storageMode === 'memory') {
      memoryStore.incidents = [];
    } else {
      await Incident.deleteMany({});
    }
    const synced = await syncNearbyHospitals(activeCenterCoords, {
      locationLabel: activeLocationLabel,
    });
    if (!synced.fallback) return synced;
  }

  activeCenterCoords = [88.32, 22.583];
  activeLocationLabel = 'Howrah / Kolkata';
  activeHospitalSource = 'seed';
  await seedAll({ reset: true });
  return getSystemState();
}

export async function updateIncidentTriage(incidentId, { triageNotes, severity }) {
  const allowedSeverities = ['LOW', 'MODERATE', 'CRITICAL'];
  if (severity !== undefined && !allowedSeverities.includes(severity)) {
    return {
      error: `Invalid severity. Must be one of: ${allowedSeverities.join(', ')}`,
      statusCode: 400,
    };
  }

  if (storageMode === 'memory') {
    const incident = memoryStore.incidents.find((i) => i._id === incidentId);
    if (!incident) return { error: 'Incident not found', statusCode: 404 };
    if (Array.isArray(triageNotes)) {
      incident.triageNotes = [...new Set(triageNotes.map((t) => String(t).trim()).filter(Boolean))];
    }
    if (severity !== undefined) {
      incident.severity = severity;
    }
    return { incident: populateMemoryIncident(incident) };
  }

  if (!mongoose.Types.ObjectId.isValid(incidentId)) {
    return { error: 'Incident not found', statusCode: 404 };
  }

  const incident = await Incident.findById(incidentId);
  if (!incident) return { error: 'Incident not found', statusCode: 404 };

  if (Array.isArray(triageNotes)) {
    incident.triageNotes = [...new Set(triageNotes.map((t) => String(t).trim()).filter(Boolean))];
  }
  if (severity !== undefined) {
    incident.severity = severity;
  }

  await incident.save();
  const populated = await Incident.findById(incident._id)
    .populate('assignedAmbulance')
    .populate('targetHospital')
    .lean();
  return { incident: populated };
}

export async function updateIncidentPreAuth(incidentId, verified = true) {
  if (storageMode === 'memory') {
    const incident = memoryStore.incidents.find((i) => i._id === incidentId);
    if (!incident) return { error: 'Incident not found', statusCode: 404 };
    incident.pmRahatPreAuthVerified = Boolean(verified);
    return { incident: populateMemoryIncident(incident) };
  }

  if (!mongoose.Types.ObjectId.isValid(incidentId)) {
    return { error: 'Incident not found', statusCode: 404 };
  }

  const incident = await Incident.findByIdAndUpdate(
    incidentId,
    { pmRahatPreAuthVerified: Boolean(verified) },
    { new: true }
  )
    .populate('assignedAmbulance')
    .populate('targetHospital')
    .lean();

  if (!incident) return { error: 'Incident not found', statusCode: 404 };
  return { incident };
}

export async function updateIncidentStatus(incidentId, status) {
  const allowedStatuses = ['ACTIVE', 'PICKED_UP', 'DELIVERED'];
  if (!allowedStatuses.includes(status)) {
    return { error: `Invalid status. Must be one of: ${allowedStatuses.join(', ')}`, statusCode: 400 };
  }

  if (storageMode === 'memory') {
    const incident = memoryStore.incidents.find((i) => i._id === incidentId);
    if (!incident) return { error: 'Incident not found', statusCode: 404 };

    incident.status = status;
    let updatedAmbulance = null;

    if (incident.assignedAmbulance) {
      const amb = memoryStore.ambulances.find((a) => a._id === incident.assignedAmbulance);
      if (amb) {
        if (status === 'DELIVERED') {
          amb.status = 'AVAILABLE';
          const hosp = memoryStore.hospitals.find((h) => h._id === incident.targetHospital);
          if (hosp) {
            amb.location.coordinates = [...hosp.location.coordinates];
          }
        } else {
          amb.status = 'EN_ROUTE';
        }
        updatedAmbulance = clone(amb);
      }
    }

    return {
      incident: populateMemoryIncident(incident),
      ambulance: updatedAmbulance,
    };
  }

  if (!mongoose.Types.ObjectId.isValid(incidentId)) {
    return { error: 'Incident not found', statusCode: 404 };
  }

  const incident = await Incident.findById(incidentId);
  if (!incident) return { error: 'Incident not found', statusCode: 404 };

  incident.status = status;
  await incident.save();

  let updatedAmbulance = null;
  if (incident.assignedAmbulance) {
    const amb = await Ambulance.findById(incident.assignedAmbulance);
    if (amb) {
      if (status === 'DELIVERED') {
        amb.status = 'AVAILABLE';
        if (incident.targetHospital) {
          const hosp = await Hospital.findById(incident.targetHospital);
          if (hosp) {
            amb.location.coordinates = [...hosp.location.coordinates];
          }
        }
      } else {
        amb.status = 'EN_ROUTE';
      }
      await amb.save();
      updatedAmbulance = amb.toObject();
    }
  }

  const populated = await Incident.findById(incident._id)
    .populate('assignedAmbulance')
    .populate('targetHospital')
    .lean();

  return {
    incident: populated,
    ambulance: updatedAmbulance,
  };
}

export async function updateAmbulanceCoordinates(ambulanceId, [lng, lat]) {
  if (!isValidLngLat(lng, lat)) return null;

  if (storageMode === 'memory') {
    const amb = memoryStore.ambulances.find((a) => a._id === ambulanceId);
    if (!amb) return null;
    amb.location = { type: 'Point', coordinates: [lng, lat] };
    return clone(amb);
  }

  if (!mongoose.Types.ObjectId.isValid(ambulanceId)) return null;

  return Ambulance.findByIdAndUpdate(
    ambulanceId,
    { location: { type: 'Point', coordinates: [lng, lat] } },
    { new: true }
  ).lean();
}
