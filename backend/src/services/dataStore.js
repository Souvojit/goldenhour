import mongoose from 'mongoose';
import Ambulance from '../models/Ambulance.js';
import Hospital from '../models/Hospital.js';
import Incident from '../models/Incident.js';
import { SEED_AMBULANCES, SEED_HOSPITALS } from '../seed/seedData.js';
import {
  estimateEtaSeconds,
  findNearestByHaversine,
  haversineDistanceMeters,
} from '../utils/geo.js';

let storageMode = 'memory';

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
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: isAtlas ? 8000 : 3000,
    });
    storageMode = 'mongo';
    await Promise.all([
      Ambulance.createIndexes(),
      Hospital.createIndexes(),
      Incident.createIndexes(),
    ]);
    await ensureSeeded();
  } catch (err) {
    console.warn(
      `[GoldenHour] MongoDB unreachable (${err.message}). Using automatic in-memory fallback store.`
    );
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
}

export async function getSystemState() {
  if (storageMode === 'memory') {
    const activeIncidents = memoryStore.incidents
      .filter((i) => i.status === 'ACTIVE' || i.status === 'PICKED_UP')
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map(populateMemoryIncident);

    return {
      mode: storageMode,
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
    hospitals,
    ambulances,
    incidents,
  };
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

async function findNearestHospitalMongo(coordinates, excludeHospitalId = null) {
  const query = {
    icuBedsAvailable: { $gt: 0 },
    ...(excludeHospitalId ? { _id: { $ne: excludeHospitalId } } : {}),
  };

  try {
    const doc = await Hospital.findOne({
      ...query,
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

  const hospitals = await Hospital.find(query);
  const nearest = findNearestByHaversine(hospitals, coordinates);
  return nearest ? nearest.item : null;
}

export async function createSosIncident({
  victimName,
  bloodGroup,
  emergencyContact,
  coordinates,
  severity = 'CRITICAL',
  triageNotes = [],
  reportedBy = 'SELF',
  bystanderNote = '',
}) {
  const normalizedReportedBy = reportedBy === 'BYSTANDER' ? 'BYSTANDER' : 'SELF';
  const cleanNote = String(bystanderNote || '').trim();

  if (storageMode === 'memory') {
    const availableAmbs = memoryStore.ambulances.filter((a) => a.status === 'AVAILABLE');
    const nearestAmb = findNearestByHaversine(availableAmbs, coordinates);
    if (!nearestAmb) {
      return { error: 'No AVAILABLE ambulances in fleet right now.', statusCode: 409 };
    }

    const readyHospitals = memoryStore.hospitals.filter((h) => h.icuBedsAvailable > 0);
    const nearestHosp = findNearestByHaversine(readyHospitals, coordinates);
    if (!nearestHosp) {
      return { error: 'No hospitals with available ICU beds right now.', statusCode: 409 };
    }

    nearestAmb.item.status = 'EN_ROUTE';

    const incidentRecord = {
      _id: makeObjectIdString(),
      victimName,
      bloodGroup,
      emergencyContact,
      location: { type: 'Point', coordinates },
      severity,
      triageNotes: Array.isArray(triageNotes) ? triageNotes : [],
      reportedBy: normalizedReportedBy,
      bystanderNote: cleanNote,
      assignedAmbulance: nearestAmb.item._id,
      targetHospital: nearestHosp.item._id,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };

    memoryStore.incidents.unshift(incidentRecord);

    const ambulanceToSceneMeters = nearestAmb.distanceMeters;
    const sceneToHospitalMeters = nearestHosp.distanceMeters;

    return {
      incident: populateMemoryIncident(incidentRecord),
      ambulance: clone(nearestAmb.item),
      hospital: clone(nearestHosp.item),
      etaToSceneSeconds: estimateEtaSeconds(ambulanceToSceneMeters),
      etaToHospitalSeconds: estimateEtaSeconds(sceneToHospitalMeters),
    };
  }

  const ambulance = await findNearestAmbulanceMongo(coordinates);
  if (!ambulance) {
    return { error: 'No AVAILABLE ambulances in fleet right now.', statusCode: 409 };
  }

  const hospital = await findNearestHospitalMongo(coordinates);
  if (!hospital) {
    return { error: 'No hospitals with available ICU beds right now.', statusCode: 409 };
  }

  ambulance.status = 'EN_ROUTE';
  await ambulance.save();

  const created = await Incident.create({
    victimName,
    bloodGroup,
    emergencyContact,
    location: { type: 'Point', coordinates },
    severity,
    triageNotes: Array.isArray(triageNotes) ? triageNotes : [],
    reportedBy: normalizedReportedBy,
    bystanderNote: cleanNote,
    assignedAmbulance: ambulance._id,
    targetHospital: hospital._id,
    status: 'ACTIVE',
  });

  const populated = await Incident.findById(created._id)
    .populate('assignedAmbulance')
    .populate('targetHospital')
    .lean();

  const ambulanceToSceneMeters = haversineDistanceMeters(
    ambulance.location.coordinates,
    coordinates
  );
  const sceneToHospitalMeters = haversineDistanceMeters(
    coordinates,
    hospital.location.coordinates
  );

  return {
    incident: populated,
    ambulance: ambulance.toObject(),
    hospital: hospital.toObject(),
    etaToSceneSeconds: estimateEtaSeconds(ambulanceToSceneMeters),
    etaToHospitalSeconds: estimateEtaSeconds(sceneToHospitalMeters),
  };
}

export async function updateHospitalBedsAndStock(hospitalId, payload) {
  const applyUpdates = (hospital) => {
    if (typeof payload.icuBedsAvailable === 'number' && Number.isFinite(payload.icuBedsAvailable)) {
      hospital.icuBedsAvailable = Math.max(0, Math.round(payload.icuBedsAvailable));
    } else if (typeof payload.delta === 'number' && Number.isFinite(payload.delta)) {
      hospital.icuBedsAvailable = Math.max(0, hospital.icuBedsAvailable + Math.round(payload.delta));
    }

    if (payload.bloodBankStock && typeof payload.bloodBankStock === 'object') {
      const allowedGroups = ['O_NEG', 'O_POS', 'A_POS', 'B_POS'];
      for (const group of allowedGroups) {
        if (typeof payload.bloodBankStock[group] === 'number') {
          hospital.bloodBankStock[group] = Math.max(0, Math.round(payload.bloodBankStock[group]));
        }
      }
    }
  };

  if (storageMode === 'memory') {
    const hospital = memoryStore.hospitals.find((h) => h._id === hospitalId);
    if (!hospital) return null;
    applyUpdates(hospital);

    const reassignments = [];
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

        const readyOthers = memoryStore.hospitals.filter(
          (h) => h._id !== hospital._id && h.icuBedsAvailable > 0
        );
        const nextHospitalMatch = findNearestByHaversine(readyOthers, searchOrigin);
        if (nextHospitalMatch) {
          inc.targetHospital = nextHospitalMatch.item._id;
          const populatedIncident = populateMemoryIncident(inc);
          reassignments.push({
            incidentId: inc._id,
            incident: populatedIncident,
            oldHospitalId: hospital._id,
            oldHospitalName: hospital.name,
            newHospital: clone(nextHospitalMatch.item),
            reason: 'ICU capacity reached',
          });
        }
      }
    }

    return { hospital: clone(hospital), reassignments };
  }

  const hospital = await Hospital.findById(hospitalId);
  if (!hospital) return null;
  applyUpdates(hospital);
  await hospital.save();

  const reassignments = [];
  if (hospital.icuBedsAvailable === 0) {
    const affectedIncidents = await Incident.find({
      targetHospital: hospital._id,
      status: { $in: ['ACTIVE', 'PICKED_UP'] },
    }).populate('assignedAmbulance');

    for (const inc of affectedIncidents) {
      const searchOrigin =
        inc.status === 'PICKED_UP' && inc.assignedAmbulance?.location?.coordinates
          ? inc.assignedAmbulance.location.coordinates
          : inc.location.coordinates;

      const nextHospital = await findNearestHospitalMongo(searchOrigin, hospital._id);
      if (nextHospital) {
        inc.targetHospital = nextHospital._id;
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
          newHospital: nextHospital.toObject(),
          reason: 'ICU capacity reached',
        });
      }
    }
  }

  return { hospital: hospital.toObject(), reassignments };
}

export async function resetDemoState() {
  await seedAll({ reset: true });
  return getSystemState();
}

export async function updateIncidentTriage(incidentId, { triageNotes, severity }) {
  const allowedSeverities = ['LOW', 'MODERATE', 'CRITICAL'];

  if (storageMode === 'memory') {
    const incident = memoryStore.incidents.find((i) => i._id === incidentId);
    if (!incident) return null;
    if (Array.isArray(triageNotes)) {
      incident.triageNotes = [...new Set(triageNotes.map((t) => String(t).trim()).filter(Boolean))];
    }
    if (allowedSeverities.includes(severity)) {
      incident.severity = severity;
    }
    return populateMemoryIncident(incident);
  }

  const incident = await Incident.findById(incidentId);
  if (!incident) return null;

  if (Array.isArray(triageNotes)) {
    incident.triageNotes = [...new Set(triageNotes.map((t) => String(t).trim()).filter(Boolean))];
  }
  if (allowedSeverities.includes(severity)) {
    incident.severity = severity;
  }

  await incident.save();
  return Incident.findById(incident._id)
    .populate('assignedAmbulance')
    .populate('targetHospital')
    .lean();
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
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;

  if (storageMode === 'memory') {
    const amb = memoryStore.ambulances.find((a) => a._id === ambulanceId);
    if (!amb) return null;
    amb.location = { type: 'Point', coordinates: [lng, lat] };
    return clone(amb);
  }

  return Ambulance.findByIdAndUpdate(
    ambulanceId,
    { location: { type: 'Point', coordinates: [lng, lat] } },
    { new: true }
  ).lean();
}
