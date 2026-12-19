import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import { Server } from 'socket.io';
import { createApiRouter } from './routes/api.js';
import {
  autoSyncRunningLocation,
  connectDatabase,
  getStorageMode,
  updateAmbulanceCoordinates,
} from './services/dataStore.js';
import { isValidLngLat } from './utils/geo.js';

dotenv.config();

const PORT = Number(process.env.PORT) || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/goldenhour';

function parseAllowedOrigins() {
  const raw = process.env.FRONTEND_URL || process.env.CLIENT_ORIGIN || '';
  const list = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length === 0 || list.includes('*')) {
    return '*';
  }
  return list;
}

const allowedOrigins = parseAllowedOrigins();

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
  },
});

app.use(
  cors({
    origin: allowedOrigins,
  })
);
app.use(express.json());

app.get('/', (_req, res) => {
  res.json({
    service: 'Rescue Life Trauma Dispatch API',
    mode: getStorageMode(),
    endpoints: [
      'GET /api/seed',
      'POST /api/demo/reset',
      'GET /api/state',
      'POST /api/sos/trigger',
      'POST /api/hospitals/sync-nearby',
      'PATCH /api/hospitals/:id/beds',
      'PATCH /api/incidents/:id/triage',
      'PATCH /api/incidents/:id/status',
    ],
  });
});

app.use('/api', createApiRouter(io));

// Error handler
app.use((err, _req, res, _next) => {
  console.error('[API Error]', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

io.on('connection', (socket) => {
  console.log(`[Socket] Client connected: ${socket.id}`);

  socket.on('ambulance_location_update', async (payload) => {
    if (!payload || !payload.ambulanceId) return;

    const lat = Number(payload.lat);
    const lng = Number(payload.lng);
    if (!isValidLngLat(lng, lat)) return;

    try {
      await updateAmbulanceCoordinates(payload.ambulanceId, [lng, lat]);
    } catch (err) {
      console.error('[Socket] Failed to persist ambulance coordinates:', err.message);
    }

    io.emit('ambulance_location_update', {
      ambulanceId: payload.ambulanceId,
      incidentId: payload.incidentId || null,
      lat,
      lng,
      coordinates: [lng, lat],
      etaSeconds: payload.etaSeconds ?? null,
      phase: payload.phase || 'TO_SCENE',
    });
  });

  socket.on('disconnect', () => {
    console.log(`[Socket] Client disconnected: ${socket.id}`);
  });
});

async function start() {
  const mode = await connectDatabase(MONGO_URI);
  server.listen(PORT, () => {
    console.log(
      `[Rescue Life Backend] Listening on http://localhost:${PORT} (storage mode: ${mode})`
    );
  });

  if (process.env.SKIP_AUTO_SYNC !== 'true') {
    autoSyncRunningLocation()
      .then((res) => {
        if (res?.hospitalSource === 'openstreetmap') {
          console.log(
            `[Rescue Life] Auto-synced ${res.hospitals.length} nearby hospitals for ${res.locationLabel}`
          );
          io.emit('hospitals_synced', res);
        }
      })
      .catch(() => {});
  }
}

start().catch((err) => {
  console.error('[Rescue Life Backend] Startup failed:', err);
  process.exit(1);
});
