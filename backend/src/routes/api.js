import express from 'express';
import {
  createSosIncident,
  getStorageMode,
  getSystemState,
  resetDemoState,
  seedAll,
  syncNearbyHospitals,
  updateHospitalBedsAndStock,
  updateIncidentPreAuth,
  updateIncidentStatus,
  updateIncidentTriage,
} from '../services/dataStore.js';
import { normalizeCoordinates } from '../utils/geo.js';

export function createApiRouter(io) {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    const store = getStorageMode();
    res.json({
      status: 'ok',
      ok: true,
      store,
      mode: store,
      timestamp: new Date().toISOString(),
    });
  });

  // GET /api/seed — seeds 5 hospitals and 5 ambulances around Howrah / Kolkata
  router.get('/seed', async (_req, res, next) => {
    try {
      const seeded = await seedAll({ reset: true });
      const state = await getSystemState();
      io.emit('state_seeded', state);
      res.json({
        message: 'Seeded 5 hospitals and 5 ambulances around Howrah / Kolkata.',
        ...seeded,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/demo/reset — clears active incidents & resets fleet/beds
  router.post('/demo/reset', async (req, res, next) => {
    try {
      const preserveLocation = Boolean(req.body?.preserveLocation);
      const state = await resetDemoState({ preserveLocation });
      io.emit('demo_reset', state);
      res.json({
        message: 'Demo state reset.',
        ...state,
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/state — returns all hospitals, ambulances, and active incidents
  router.get('/state', async (_req, res, next) => {
    try {
      const state = await getSystemState();
      res.json(state);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/sos/trigger — nearest ambulance + nearest hospital dispatch
  router.post('/sos/trigger', async (req, res, next) => {
    try {
      const {
        victimName = 'Unknown Victim',
        bloodGroup = 'O+',
        emergencyContact = '112',
        severity = 'CRITICAL',
        triageNotes = [],
        reportedBy = 'SELF',
        intakeSource,
        bystanderNote = '',
        telemetry = {},
        triggeredAt,
        coordinates,
        location,
        lng,
        lat,
      } = req.body || {};

      const normalizedCoords =
        normalizeCoordinates(coordinates) ||
        normalizeCoordinates(location) ||
        normalizeCoordinates({ lng, lat });

      if (!normalizedCoords) {
        return res.status(400).json({
          error: 'Valid [lng, lat] coordinates are required.',
        });
      }

      const result = await createSosIncident({
        victimName: String(victimName).trim() || 'Unknown Victim',
        bloodGroup: String(bloodGroup).trim() || 'O+',
        emergencyContact: String(emergencyContact).trim() || '112',
        coordinates: normalizedCoords,
        severity,
        triageNotes,
        reportedBy,
        intakeSource,
        bystanderNote,
        telemetry,
        triggeredAt,
      });

      if (result.error) {
        return res.status(result.statusCode || 400).json({
          error: result.error,
          ...(result.allHospitalsFull ? { allHospitalsFull: true } : {}),
        });
      }

      if (result.deduplicated) {
        io.emit('incident_corroborated', result);
        return res.status(200).json(result);
      }

      io.emit('new_emergency', result);
      return res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/hospitals/sync-nearby — loads real nearby hospitals via OpenStreetMap Overpass
  router.post('/hospitals/sync-nearby', async (req, res, next) => {
    try {
      const { coordinates, location, lng, lat, radiusMeters, limit } = req.body || {};
      const normalizedCoords =
        normalizeCoordinates(coordinates) ||
        normalizeCoordinates(location) ||
        normalizeCoordinates({ lng, lat });

      if (!normalizedCoords) {
        return res.status(400).json({
          error: 'Valid [lng, lat] coordinates are required to load nearby hospitals.',
        });
      }

      const safeRadius = Math.min(25000, Math.max(1000, Number(radiusMeters) || 8000));
      const safeLimit = Math.min(15, Math.max(1, Number(limit) || 8));
      const result = await syncNearbyHospitals(normalizedCoords, {
        radiusMeters: safeRadius,
        limit: safeLimit,
      });

      io.emit('hospitals_synced', result);
      return res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/hospitals/:id/beds — real-time ICU bed & blood bank capacity updates
  router.patch('/hospitals/:id/beds', async (req, res, next) => {
    try {
      const result = await updateHospitalBedsAndStock(req.params.id, req.body || {});
      if (result?.error) {
        return res.status(result.statusCode || 400).json({ error: result.error });
      }

      io.emit('hospital_updated', result.hospital);
      for (const reassignment of result.reassignments) {
        io.emit('hospital_reassigned', reassignment);
      }

      return res.json({
        ...result.hospital,
        reassignments: result.reassignments,
        warnings: result.warnings,
        allHospitalsFull: result.allHospitalsFull,
      });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/incidents/:id/triage — real-time injury tags & severity updates
  router.patch('/incidents/:id/triage', async (req, res, next) => {
    try {
      const { triageNotes, severity } = req.body || {};
      const result = await updateIncidentTriage(req.params.id, { triageNotes, severity });
      if (result?.error) {
        return res.status(result.statusCode || 400).json({ error: result.error });
      }
      io.emit('triage_updated', result.incident);
      return res.json(result.incident);
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/incidents/:id/preauth — PM-RAHAT cashless pre-authorization verification
  router.patch('/incidents/:id/preauth', async (req, res, next) => {
    try {
      const verified = req.body?.verified ?? true;
      const result = await updateIncidentPreAuth(req.params.id, verified);
      if (result?.error) {
        return res.status(result.statusCode || 400).json({ error: result.error });
      }
      io.emit('triage_updated', result.incident);
      return res.json(result.incident);
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/incidents/:id/status — PICKED_UP / DELIVERED transitions
  router.patch('/incidents/:id/status', async (req, res, next) => {
    try {
      const { status } = req.body || {};
      const result = await updateIncidentStatus(req.params.id, status);
      if (result.error) {
        return res.status(result.statusCode || 400).json({
          error: result.error,
          ...(result.allHospitalsFull ? { allHospitalsFull: true } : {}),
        });
      }
      io.emit('incident_status_updated', result);
      return res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
