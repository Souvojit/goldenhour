import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import { Server } from 'socket.io';
import { createApiRouter } from './routes/api.js';
import {
  connectDatabase,
  getStorageMode,
  updateAmbulanceCoordinates,
} from './services/dataStore.js';

dotenv.config();

const PORT = Number(process.env.PORT) || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/goldenhour';

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
  },
});

app.use(
  cors({
    origin: '*',
  })
);
app.use(express.json());

app.get('/', (_req, res) => {
  res.json({
    service: 'GoldenHour Trauma Dispatch API',
    mode: getStorageMode(),
    endpoints: [
      'GET /api/seed',
      'GET /api/state',
      'POST /api/sos/trigger',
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
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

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
      `[GoldenHour Backend] Listening on http://localhost:${PORT} (storage mode: ${mode})`
    );
  });
}

start().catch((err) => {
  console.error('[GoldenHour Backend] Startup failed:', err);
  process.exit(1);
});
