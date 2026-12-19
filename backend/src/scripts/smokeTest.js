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
    const { status, data } = await request(baseUrl, '/api/health');
    return status === 200 && data?.status === 'ok';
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
      throw new Error(`Rescue Life backend exited early (${proc.exitCode}):\n${procLogs}`);
    }
    if (await isServerAlive(baseUrl)) {
      return { baseUrl, proc };
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  proc.kill();
  throw new Error(`Failed to start Rescue Life backend for smoke test. Logs:\n${procLogs}`);
}

async function runSmokeTest() {
  const { baseUrl, proc } = await ensureServer();
  console.log(`[SmokeTest] Running against ${baseUrl}`);

  const kpis = {
    storeMode: 'unknown',
    evDispatchLatencyMs: 0,
    twoWheelerDispatchLatencyMs: 0,
    dedupPassed: false,
    level1BypassPassed: false,
    zeroBedReroutePassed: false,
    hic15PillionPassed: false,
    invalid400Passed: false,
  };

  try {
    // Health check
    const health = await request(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');
    assert.ok(health.data.store === 'mongo' || health.data.store === 'memory');
    kpis.storeMode = health.data.store;

    // 1. POST /api/demo/reset
    const reset1 = await request(baseUrl, '/api/demo/reset', { method: 'POST' });
    assert.equal(reset1.status, 200, 'Expected 200 on POST /api/demo/reset');
    assert.equal(reset1.data.hospitals.length, 5, 'Expected 5 seeded hospitals');
    assert.equal(reset1.data.ambulances.length, 5, 'Expected 5 seeded ambulances');
    assert.equal(reset1.data.incidents.length, 0, 'Expected 0 active incidents after reset');
    console.log(
      `[1/7] POST /api/demo/reset OK (store=${health.data.store}, H=${reset1.data.hospitals.length}, A=${reset1.data.ambulances.length})`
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
        intakeSource: 'SMARTPHONE_SENSOR',
        triggeredAt: new Date().toISOString(),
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
    assert.ok(evCrash.data.dispatchLatencyMs >= 1);
    kpis.evDispatchLatencyMs = evCrash.data.dispatchLatencyMs;
    kpis.level1BypassPassed = true;
    console.log(
      `[2/7] Critical EV SOS + Level I Bypass OK (${evCrash.data.ambulance.callSign} -> ${evCrash.data.hospital.name} | latency=${evCrash.data.dispatchLatencyMs} ms)`
    );

    // 3. Duplicate SOS Suppression (2nd trigger at same coordinates from V_NODE_IOT_SIM)
    const dupTrigger = await request(baseUrl, '/api/sos/trigger', {
      method: 'POST',
      body: JSON.stringify({
        victimName: 'Corroborating Sensor',
        bloodGroup: 'Unknown',
        emergencyContact: '112',
        coordinates: [88.3105, 22.5825],
        severity: 'CRITICAL',
        reportedBy: 'BYSTANDER',
        intakeSource: 'V_NODE_IOT_SIM',
      }),
    });
    assert.equal(dupTrigger.status, 200, 'Expected 200 for deduplicated SOS');
    assert.equal(dupTrigger.data.deduplicated, true, 'Expected deduplicated: true');
    assert.equal(dupTrigger.data.incident._id, evCrash.data.incident._id);
    assert.equal(dupTrigger.data.incident.corroborationCount, 2);
    assert.ok(dupTrigger.data.incident.sources.includes('SMARTPHONE_SENSOR'));
    assert.ok(dupTrigger.data.incident.sources.includes('V_NODE_IOT_SIM'));

    const stateAfterDedup = await request(baseUrl, '/api/state');
    assert.equal(
      stateAfterDedup.data.incidents.length,
      1,
      'Expected only 1 active incident after duplicate suppression'
    );
    kpis.dedupPassed = true;
    console.log(
      `[3/7] Duplicate SOS Suppression OK (corroborationCount=${dupTrigger.data.incident.corroborationCount}, activeIncidents=1)`
    );

    // 4. Two-Wheeler Unhelmeted Pillion Crash (HIC15 + Rotational TBI telemetry)
    const twoWheelerCrash = await request(baseUrl, '/api/sos/trigger', {
      method: 'POST',
      body: JSON.stringify({
        victimName: 'Two-Wheeler Rider & Pillion',
        bloodGroup: 'B+',
        emergencyContact: '+91 98300 99881',
        coordinates: [88.3518, 22.5646],
        severity: 'CRITICAL',
        reportedBy: 'SELF',
        intakeSource: 'W_NODE_HELMET_SIM',
        triggeredAt: new Date().toISOString(),
        telemetry: {
          deltaV: 42,
          asi: 1.95,
          pdof: 'NEARSIDE_LATERAL',
          propulsionType: 'TWO_WHEELER',
          restraintUsed: false,
          hic15: 740,
          rotationalAccelRadS2: 13800,
          occupantCount: 2,
        },
      }),
    });
    assert.equal(twoWheelerCrash.status, 201);
    assert.equal(twoWheelerCrash.data.incident.telemetry.hic15, 740);
    assert.equal(twoWheelerCrash.data.incident.telemetry.rotationalAccelRadS2, 13800);
    assert.equal(twoWheelerCrash.data.incident.telemetry.occupantCount, 2);
    kpis.twoWheelerDispatchLatencyMs = twoWheelerCrash.data.dispatchLatencyMs;
    kpis.hic15PillionPassed = true;
    console.log(
      `[4/7] 2-Wheeler Pillion + HIC15 Telemetry OK (HIC15=740, rot=13800 rad/s2, occupants=2, latency=${twoWheelerCrash.data.dispatchLatencyMs} ms)`
    );

    // 5. Drop assigned hospital ICU beds to 0 -> confirm reassignment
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
    kpis.zeroBedReroutePassed = true;
    console.log(
      `[5/7] Zero-bed reassignment OK (${oldHospitalName} -> ${reassigned.newHospital.name}, reason="${reassigned.reason}")`
    );

    // 6. ACS 2021 Triage, PM-RAHAT pre-auth & PICKED_UP -> DELIVERED lifecycle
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

    const pickedUp = await request(
      baseUrl,
      `/api/incidents/${evCrash.data.incident._id}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: 'PICKED_UP' }),
      }
    );
    assert.equal(pickedUp.status, 200);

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
      `[6/7] ACS 2021 Triage, Pre-Auth & Delivery OK (${delivered.data.ambulance.callSign} is ${delivered.data.ambulance.status})`
    );

    // 7. Invalid payloads (400 check) + final POST /api/demo/reset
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
    kpis.invalid400Passed = true;

    const resetFinal = await request(baseUrl, '/api/demo/reset', { method: 'POST' });
    assert.equal(resetFinal.status, 200);
    assert.equal(resetFinal.data.incidents.length, 0);
    assert.ok(
      resetFinal.data.ambulances.every((a) => a.status === 'AVAILABLE'),
      'Expected all ambulances AVAILABLE after final reset'
    );
    console.log('[7/7] Invalid payload checks (400) & final POST /api/demo/reset OK');

    console.log('\n=== Rescue Life Measured KPI Summary Table ===');
    console.table([
      {
        Metric: 'Storage Backend Mode',
        MeasuredValue: kpis.storeMode,
        Status: 'PASS',
      },
      {
        Metric: 'EV Crash Server Dispatch Latency',
        MeasuredValue: `${kpis.evDispatchLatencyMs} ms`,
        Status: 'PASS',
      },
      {
        Metric: '2W Pillion Crash Dispatch Latency',
        MeasuredValue: `${kpis.twoWheelerDispatchLatencyMs} ms`,
        Status: 'PASS',
      },
      {
        Metric: 'Duplicate SOS Suppression (150m / 3m)',
        MeasuredValue: '2 sources -> 1 ambulance',
        Status: kpis.dedupPassed ? 'PASS' : 'FAIL',
      },
      {
        Metric: 'MoHFW Level I Bypass Routing',
        MeasuredValue: 'Bypassed Level III -> Level I',
        Status: kpis.level1BypassPassed ? 'PASS' : 'FAIL',
      },
      {
        Metric: 'Zero-Bed Dynamic Reassignment',
        MeasuredValue: 'Auto-rerouted on 0 ICU beds',
        Status: kpis.zeroBedReroutePassed ? 'PASS' : 'FAIL',
      },
      {
        Metric: '2W Pillion & HIC15 / Rotational TBI',
        MeasuredValue: 'HIC15=740, 13800 rad/s2, 2 occ',
        Status: kpis.hic15PillionPassed ? 'PASS' : 'FAIL',
      },
      {
        Metric: 'Invalid Input Validation (400)',
        MeasuredValue: 'Bad coords & negative beds rejected',
        Status: kpis.invalid400Passed ? 'PASS' : 'FAIL',
      },
    ]);
    console.log('[SmokeTest] ALL CHECKS PASSED');
  } finally {
    if (proc) proc.kill();
  }
}

runSmokeTest().catch((err) => {
  console.error('[SmokeTest] FAILED:', err);
  process.exit(1);
});
