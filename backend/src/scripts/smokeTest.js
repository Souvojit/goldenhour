import assert from 'assert/strict';
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(__dirname, '../..');
const TARGET_URL = (process.env.SMOKE_BASE_URL || 'http://127.0.0.1:5000').replace(/\/$/, '');

async function request(baseUrl, route, options = {}) {
  const headers = options.body
    ? { 'Content-Type': 'application/json', ...(options.headers || {}) }
    : options.headers;
  const res = await fetch(`${baseUrl}${route}`, {
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function isServerAlive(baseUrl) {
  try {
    const { status } = await request(baseUrl, '/api/health');
    return status === 200;
  } catch {
    return false;
  }
}

async function ensureServer() {
  if (await isServerAlive(TARGET_URL)) {
    return { baseUrl: TARGET_URL, proc: null };
  }

  const ephemeralPort = 5059;
  const baseUrl = `http://127.0.0.1:${ephemeralPort}`;
  const proc = spawn('node', ['src/server.js'], {
    cwd: BACKEND_ROOT,
    env: { ...process.env, PORT: String(ephemeralPort), SKIP_AUTO_SYNC: 'true' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let procLogs = '';
  proc.stdout.on('data', (d) => {
    procLogs += d.toString();
  });
  proc.stderr.on('data', (d) => {
    procLogs += d.toString();
  });

  for (let i = 0; i < 100; i++) {
    if (proc.exitCode !== null) {
      throw new Error(`GoldenHour backend exited early (${proc.exitCode}):\n${procLogs}`);
    }
    if (await isServerAlive(baseUrl)) {
      return { baseUrl, proc };
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  proc.kill();
  throw new Error(`Failed to start GoldenHour backend for smoke test. Logs:\n${procLogs}`);
}

async function runSmokeTest() {
  const { baseUrl, proc } = await ensureServer();
  console.log(`[SmokeTest] Running against ${baseUrl}`);

  try {
    // 1. POST /api/demo/reset
    const reset1 = await request(baseUrl, '/api/demo/reset', { method: 'POST' });
    assert.equal(reset1.status, 200, 'Expected 200 on POST /api/demo/reset');
    assert.equal(reset1.data.hospitals.length, 5, 'Expected 5 seeded hospitals');
    assert.equal(reset1.data.ambulances.length, 5, 'Expected 5 seeded ambulances');
    assert.equal(reset1.data.incidents.length, 0, 'Expected 0 active incidents after reset');
    console.log(
      `[1/6] POST /api/demo/reset OK (mode=${reset1.data.mode}, H=${reset1.data.hospitals.length}, A=${reset1.data.ambulances.length})`
    );

    // 2. Trigger Critical EV Crash at Howrah Maidan (must bypass Level III clinic -> Level I)
    const evCrash = await request(baseUrl, '/api/sos/trigger', {
      method: 'POST',
      body: JSON.stringify({
        victimName: 'Aarav Chatterjee',
        bloodGroup: 'O-',
        emergencyContact: '+91 98300 41290',
        coordinates: [88.3105, 22.5825],
        severity: 'CRITICAL',
        reportedBy: 'SELF',
        telemetry: {
          deltaV: 54,
          asi: 2.25,
          pdof: 'FRONT',
          propulsionType: 'EV',
          restraintUsed: true,
        },
      }),
    });
    assert.equal(evCrash.status, 201, 'Expected 201 for Critical EV SOS trigger');
    assert.equal(evCrash.data.hospital.traumaLevel, 1, 'Expected Level I trauma hospital match');
    assert.ok(
      evCrash.data.routingReason.includes('Bypassed closer Level III clinic'),
      `Expected routingReason to mention Level III bypass, got: ${evCrash.data.routingReason}`
    );
    assert.equal(evCrash.data.incident.telemetry.propulsionType, 'EV');
    assert.equal(evCrash.data.incident.telemetry.evThermalAlert, true);
    assert.ok(evCrash.data.incident.telemetry.pMais3Plus >= 20);
    console.log(
      `[2/6] Critical EV SOS OK (${evCrash.data.ambulance.callSign} -> ${evCrash.data.hospital.name} | "${evCrash.data.routingReason}" | P(MAIS3+)=${evCrash.data.incident.telemetry.pMais3Plus}%)`
    );

    // 3. Drop assigned hospital ICU beds to 0 -> confirm reassignment
    const oldHospitalId = evCrash.data.hospital._id;
    const oldHospitalName = evCrash.data.hospital.name;
    const zeroBeds = await request(baseUrl, `/api/hospitals/${oldHospitalId}/beds`, {
      method: 'PATCH',
      body: JSON.stringify({ icuBedsAvailable: 0 }),
    });
    assert.equal(zeroBeds.status, 200, 'Expected 200 on PATCH /api/hospitals/:id/beds');
    assert.ok(
      Array.isArray(zeroBeds.data.reassignments) && zeroBeds.data.reassignments.length >= 1,
      'Expected automatic hospital reassignment when ICU beds drop to 0'
    );
    const reassigned = zeroBeds.data.reassignments.find(
      (r) => r.incidentId === evCrash.data.incident._id
    );
    assert.ok(reassigned, 'Expected EV crash incident to be reassigned');
    assert.notEqual(reassigned.newHospital._id, oldHospitalId);
    console.log(
      `[3/6] Zero-bed reassignment OK (${oldHospitalName} -> ${reassigned.newHospital.name}, reason="${reassigned.reason}")`
    );

    // 4. PATCH /api/incidents/:id/triage (ACS 2021 RED criterion) & PM-RAHAT pre-auth
    const triageUpdate = await request(
      baseUrl,
      `/api/incidents/${evCrash.data.incident._id}/triage`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          triageNotes: ['Motor GCS < 6', 'Head Trauma', 'O-Neg Blood Needed'],
          severity: 'CRITICAL',
        }),
      }
    );
    assert.equal(triageUpdate.status, 200);
    assert.deepEqual(triageUpdate.data.triageNotes, [
      'Motor GCS < 6',
      'Head Trauma',
      'O-Neg Blood Needed',
    ]);

    const preAuth = await request(
      baseUrl,
      `/api/incidents/${evCrash.data.incident._id}/preauth`,
      {
        method: 'PATCH',
        body: JSON.stringify({ verified: true }),
      }
    );
    assert.equal(preAuth.status, 200);
    assert.equal(preAuth.data.pmRahatPreAuthVerified, true);
    console.log(
      `[4/6] ACS 2021 Triage & PM-RAHAT Pre-Auth OK (${triageUpdate.data.triageNotes.join(', ')})`
    );

    // 5. PATCH /api/incidents/:id/status -> PICKED_UP -> DELIVERED
    const pickedUp = await request(
      baseUrl,
      `/api/incidents/${evCrash.data.incident._id}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: 'PICKED_UP' }),
      }
    );
    assert.equal(pickedUp.status, 200);
    assert.equal(pickedUp.data.incident.status, 'PICKED_UP');

    const delivered = await request(
      baseUrl,
      `/api/incidents/${evCrash.data.incident._id}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: 'DELIVERED' }),
      }
    );
    assert.equal(delivered.status, 200);
    assert.equal(delivered.data.incident.status, 'DELIVERED');
    assert.equal(
      delivered.data.ambulance.status,
      'AVAILABLE',
      'Expected ambulance to return to AVAILABLE on delivery'
    );
    console.log(
      `[5/6] Incident status lifecycle OK (PICKED_UP -> DELIVERED, ${delivered.data.ambulance.callSign} is ${delivered.data.ambulance.status})`
    );

    // 6. Invalid payloads (400 check) + final POST /api/demo/reset
    const invalidCoords = await request(baseUrl, '/api/sos/trigger', {
      method: 'POST',
      body: JSON.stringify({
        victimName: 'Bad Coords',
        coordinates: [250, 95],
      }),
    });
    assert.equal(invalidCoords.status, 400, 'Expected 400 for out-of-bounds [lng, lat]');

    const negativeBeds = await request(baseUrl, `/api/hospitals/${oldHospitalId}/beds`, {
      method: 'PATCH',
      body: JSON.stringify({ icuBedsAvailable: -2 }),
    });
    assert.equal(negativeBeds.status, 400, 'Expected 400 for negative icuBedsAvailable');

    const resetFinal = await request(baseUrl, '/api/demo/reset', { method: 'POST' });
    assert.equal(resetFinal.status, 200);
    assert.equal(resetFinal.data.incidents.length, 0);
    assert.ok(
      resetFinal.data.ambulances.every((a) => a.status === 'AVAILABLE'),
      'Expected all ambulances AVAILABLE after final reset'
    );
    console.log('[6/6] Invalid payload checks (400) & final POST /api/demo/reset OK');
    console.log('[SmokeTest] ALL CHECKS PASSED');
  } finally {
    if (proc) proc.kill();
  }
}

runSmokeTest().catch((err) => {
  console.error('[SmokeTest] FAILED:', err);
  process.exit(1);
});
