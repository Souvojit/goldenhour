import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ambulance as AmbulanceIcon,
  BedDouble,
  Building2,
  Clock,
  Droplets,
  Eye,
  Minus,
  Phone,
  Plus,
  RefreshCw,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import LiveMap from '../components/LiveMap';
import { api } from '../lib/api';
import {
  distanceMeters,
  estimateEtaSeconds,
  fetchRoadRoute,
  formatEta,
  HOWRAH_CENTER,
  toLatLng,
} from '../lib/geo';
import { socket } from '../lib/socket';
import { playDispatchAlert } from '../lib/sound';

const BLOOD_KEYS = [
  { key: 'O_NEG', label: 'O-' },
  { key: 'O_POS', label: 'O+' },
  { key: 'A_POS', label: 'A+' },
  { key: 'B_POS', label: 'B+' },
];

export default function HospitalPage() {
  const [hospitals, setHospitals] = useState([]);
  const [ambulances, setAmbulances] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [etaByIncident, setEtaByIncident] = useState({});
  const [routesByIncident, setRoutesByIncident] = useState({});
  const [reassignmentBanner, setReassignmentBanner] = useState(null);
  const [storageMode, setStorageMode] = useState('...');
  const [selectedHospitalId, setSelectedHospitalId] = useState('');
  const [seeding, setSeeding] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadState = useCallback(async () => {
    try {
      const state = await api.getState();
      setHospitals(state.hospitals || []);
      setAmbulances(state.ambulances || []);
      setIncidents(state.incidents || []);
      setStorageMode(state.mode || 'memory');

      setSelectedHospitalId((prev) => {
        if (prev && state.hospitals.some((h) => h._id === prev)) return prev;
        return state.hospitals?.[0]?._id || '';
      });

      const initialEtas = {};
      for (const inc of state.incidents || []) {
        const ambCoords = inc.assignedAmbulance?.location?.coordinates;
        const targetCoords =
          inc.status === 'PICKED_UP'
            ? inc.targetHospital?.location?.coordinates
            : inc.location?.coordinates;
        if (ambCoords && targetCoords) {
          initialEtas[inc._id] = estimateEtaSeconds(distanceMeters(ambCoords, targetCoords));
        }
      }
      setEtaByIncident(initialEtas);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  // 1-second local ETA countdown tick for active emergencies
  useEffect(() => {
    if (incidents.length === 0) return;
    const timer = setInterval(() => {
      setEtaByIncident((prev) => {
        const next = { ...prev };
        for (const inc of incidents) {
          if (typeof next[inc._id] === 'number' && next[inc._id] > 0) {
            next[inc._id] = next[inc._id] - 1;
          }
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [incidents]);

  // Fetch OSRM road-snapped polylines whenever active incident set, status, or targetHospital changes
  const routeDepsKey = useMemo(
    () =>
      incidents
        .map(
          (i) =>
            `${i._id}:${i.status}:${i.targetHospital?._id || i.targetHospital}:${
              i.assignedAmbulance?._id || i.assignedAmbulance
            }`
        )
        .join('|'),
    [incidents]
  );

  useEffect(() => {
    if (incidents.length === 0) {
      setRoutesByIncident({});
      return;
    }

    let cancelled = false;

    async function resolveRoutes() {
      const nextRoutes = {};
      for (const inc of incidents) {
        const crashPos = toLatLng(inc.location.coordinates);
        const ambId = inc.assignedAmbulance?._id || inc.assignedAmbulance;
        const liveAmb = ambulances.find((a) => a._id === ambId) || inc.assignedAmbulance;
        const ambPos = liveAmb?.location?.coordinates
          ? toLatLng(liveAmb.location.coordinates)
          : null;
        const hospPos = inc.targetHospital?.location?.coordinates
          ? toLatLng(inc.targetHospital.location.coordinates)
          : null;

        let toScene = [];
        let toHospital = [];

        if (ambPos && inc.status !== 'PICKED_UP') {
          const r1 = await fetchRoadRoute(ambPos, crashPos);
          toScene = r1.coordinates;
        }
        if (hospPos) {
          const origin = inc.status === 'PICKED_UP' && ambPos ? ambPos : crashPos;
          const r2 = await fetchRoadRoute(origin, hospPos);
          toHospital = r2.coordinates;
        }

        nextRoutes[inc._id] = { toScene, toHospital };
      }

      if (!cancelled) {
        setRoutesByIncident(nextRoutes);
      }
    }

    resolveRoutes();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeDepsKey]);

  // Real-time Socket.io listeners
  useEffect(() => {
    const onNewEmergency = (payload) => {
      const newIncident = payload?.incident;
      if (!newIncident) return;

      playDispatchAlert();
      setReassignmentBanner(null);
      setIncidents((prev) => [newIncident, ...prev.filter((i) => i._id !== newIncident._id)]);

      if (payload.ambulance) {
        setAmbulances((prev) =>
          prev.map((a) => (a._id === payload.ambulance._id ? payload.ambulance : a))
        );
      }

      if (payload.hospital?._id) {
        setSelectedHospitalId(payload.hospital._id);
      }

      setEtaByIncident((prev) => ({
        ...prev,
        [newIncident._id]: payload.etaToSceneSeconds ?? 120,
      }));
    };

    const onAmbulanceLocation = (payload) => {
      if (!payload?.ambulanceId) return;
      setAmbulances((prev) =>
        prev.map((a) =>
          a._id === payload.ambulanceId
            ? {
                ...a,
                location: { type: 'Point', coordinates: [payload.lng, payload.lat] },
              }
            : a
        )
      );

      if (payload.incidentId && payload.etaSeconds != null) {
        setEtaByIncident((prev) => ({
          ...prev,
          [payload.incidentId]: payload.etaSeconds,
        }));
      }
    };

    const onHospitalUpdated = (updatedHospital) => {
      if (!updatedHospital?._id) return;
      setHospitals((prev) =>
        prev.map((h) => (h._id === updatedHospital._id ? updatedHospital : h))
      );
    };

    const onHospitalReassigned = (payload) => {
      if (!payload?.incident) return;
      playDispatchAlert();
      setIncidents((prev) =>
        prev.map((i) => (i._id === payload.incidentId ? payload.incident : i))
      );
      if (payload.newHospital?._id) {
        setSelectedHospitalId(payload.newHospital._id);
      }
      setReassignmentBanner({
        oldHospitalName: payload.oldHospitalName,
        newHospitalName: payload.newHospital?.name,
        reason: payload.reason || 'ICU capacity reached',
      });
    };

    const onTriageUpdated = (updatedIncident) => {
      if (!updatedIncident?._id) return;
      setIncidents((prev) =>
        prev.map((i) => (i._id === updatedIncident._id ? updatedIncident : i))
      );
    };

    const onStatusUpdated = ({ incident: updated, ambulance: updatedAmb }) => {
      if (updated) {
        setIncidents((prev) => {
          if (updated.status === 'DELIVERED') {
            return prev.filter((i) => i._id !== updated._id);
          }
          return prev.map((i) => (i._id === updated._id ? updated : i));
        });
      }
      if (updatedAmb) {
        setAmbulances((prev) => prev.map((a) => (a._id === updatedAmb._id ? updatedAmb : a)));
      }
    };

    const onReset = (state) => {
      setHospitals(state.hospitals || []);
      setAmbulances(state.ambulances || []);
      setIncidents(state.incidents || []);
      setEtaByIncident({});
      setRoutesByIncident({});
      setReassignmentBanner(null);
      setSelectedHospitalId(state.hospitals?.[0]?._id || '');
    };

    socket.on('new_emergency', onNewEmergency);
    socket.on('ambulance_location_update', onAmbulanceLocation);
    socket.on('hospital_updated', onHospitalUpdated);
    socket.on('hospital_reassigned', onHospitalReassigned);
    socket.on('triage_updated', onTriageUpdated);
    socket.on('incident_status_updated', onStatusUpdated);
    socket.on('state_seeded', onReset);
    socket.on('demo_reset', onReset);

    return () => {
      socket.off('new_emergency', onNewEmergency);
      socket.off('ambulance_location_update', onAmbulanceLocation);
      socket.off('hospital_updated', onHospitalUpdated);
      socket.off('hospital_reassigned', onHospitalReassigned);
      socket.off('triage_updated', onTriageUpdated);
      socket.off('incident_status_updated', onStatusUpdated);
      socket.off('state_seeded', onReset);
      socket.off('demo_reset', onReset);
    };
  }, []);

  const handleAdjustIcuBeds = async (hospital, delta) => {
    const nextBeds = Math.max(0, (hospital.icuBedsAvailable || 0) + delta);
    try {
      const updated = await api.updateHospitalBeds(hospital._id, { icuBedsAvailable: nextBeds });
      setHospitals((prev) => prev.map((h) => (h._id === updated._id ? updated : h)));
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleAdjustBloodUnit = async (hospital, bloodKey, delta) => {
    const currentStock = hospital.bloodBankStock || {};
    const nextVal = Math.max(0, (currentStock[bloodKey] || 0) + delta);
    try {
      const updated = await api.updateHospitalBeds(hospital._id, {
        bloodBankStock: {
          ...currentStock,
          [bloodKey]: nextVal,
        },
      });
      setHospitals((prev) => prev.map((h) => (h._id === updated._id ? updated : h)));
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleReseed = async () => {
    setSeeding(true);
    setErrorMsg('');
    try {
      await api.resetDemo();
      await loadState();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSeeding(false);
    }
  };

  const totalIcuBeds = useMemo(
    () => hospitals.reduce((sum, h) => sum + (h.icuBedsAvailable || 0), 0),
    [hospitals]
  );

  const availableAmbulances = useMemo(
    () => ambulances.filter((a) => a.status === 'AVAILABLE').length,
    [ambulances]
  );

  const selectedHospital = useMemo(
    () => hospitals.find((h) => h._id === selectedHospitalId) || hospitals[0] || null,
    [hospitals, selectedHospitalId]
  );

  const incomingHospitalIds = useMemo(
    () => new Set(incidents.map((i) => i.targetHospital?._id || i.targetHospital).filter(Boolean)),
    [incidents]
  );

  const routeSegments = useMemo(() => {
    const segs = [];
    for (const inc of incidents) {
      const entry = routesByIncident[inc._id];
      if (!entry) continue;

      if (entry.toScene?.length >= 2 && inc.status !== 'PICKED_UP') {
        segs.push({
          id: `${inc._id}-scene`,
          positions: entry.toScene,
          color: '#f43f5e',
          weight: 4,
        });
      }
      if (entry.toHospital?.length >= 2) {
        segs.push({
          id: `${inc._id}-hospital`,
          positions: entry.toHospital,
          color: inc.status === 'PICKED_UP' ? '#f59e0b' : '#38bdf8',
          weight: 4,
          dashArray: inc.status === 'PICKED_UP' ? undefined : '7 6',
        });
      }
    }
    return segs;
  }, [incidents, routesByIncident]);

  return (
    <div className="flex min-h-[calc(100vh-53px)] flex-col bg-slate-950 text-slate-100">
      {/* Command Header Strip */}
      <div className="border-b border-slate-800 bg-slate-900/90 px-4 py-2.5">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-extrabold tracking-tight text-white sm:text-base">
                Hospital Trauma &amp; Command Center
              </h1>
              <div className="text-[11px] text-slate-400">
                Howrah / Kolkata Metro Grid • Store:{' '}
                <span className="font-mono text-sky-400">{storageMode}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-bold ${
                incidents.length > 0
                  ? 'border-rose-500/50 bg-rose-500/15 text-rose-300 animate-pulse'
                  : 'border-slate-800 bg-slate-950 text-slate-300'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Active Alerts: {incidents.length}
            </div>

            <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 font-bold text-emerald-400">
              <AmbulanceIcon className="h-3.5 w-3.5" />
              Ready Fleet: {availableAmbulances}/{ambulances.length}
            </div>

            <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 font-bold text-sky-400">
              <BedDouble className="h-3.5 w-3.5" />
              Total ICU Beds: {totalIcuBeds}
            </div>

            <button
              onClick={handleReseed}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 font-bold text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${seeding ? 'animate-spin' : ''}`} />
              Reseed Grid
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-rose-950/80 px-4 py-2 text-center text-xs font-semibold text-rose-200">
          {errorMsg}
        </div>
      )}

      {reassignmentBanner && (
        <div className="flex items-center justify-between gap-3 border-b border-amber-500/40 bg-amber-950/80 px-4 py-2.5 text-xs text-amber-100">
          <div>
            <strong className="uppercase tracking-wider text-amber-300">
              Zero-Bed Load Balancing ({reassignmentBanner.reason}):
            </strong>{' '}
            <span className="line-through opacity-75">{reassignmentBanner.oldHospitalName}</span> →{' '}
            <strong className="text-white">{reassignmentBanner.newHospitalName}</strong>
          </div>
          <button
            onClick={() => setReassignmentBanner(null)}
            className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/30"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split Command Layout */}
      <div className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-4 p-3 lg:grid-cols-12 lg:p-4">
        {/* Live Leaflet Map */}
        <div className="relative flex min-h-[420px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl lg:col-span-7 xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-4 py-2 text-xs">
            <span className="flex items-center gap-1.5 font-bold text-slate-200">
              <Activity className="h-4 w-4 text-emerald-400" />
              Live Geospatial Fleet &amp; Road-Snapped Trauma Map
            </span>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
              <span className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-sky-500" /> Hospital
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" /> Available
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-rose-500" /> En Route
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-red-300/60" />{' '}
                Crash Site
              </span>
            </div>
          </div>

          <div className="relative flex-1 min-h-[380px]">
            <LiveMap
              hospitals={hospitals}
              ambulances={ambulances}
              incidents={incidents}
              routeSegments={routeSegments}
              center={HOWRAH_CENTER}
              zoom={12}
              className="h-full w-full min-h-[380px]"
            />
          </div>
        </div>

        {/* Right Command Column: Incoming Emergency Alerts + Hospital Capacity Controls */}
        <div className="flex flex-col gap-4 lg:col-span-5 xl:col-span-4">
          {/* Incoming Emergency Alert Panel */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-white">
                <AlertTriangle
                  className={`h-4 w-4 ${
                    incidents.length > 0 ? 'animate-pulse text-rose-500' : 'text-slate-400'
                  }`}
                />
                Incoming Emergency Alerts
              </h2>
              <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-bold text-slate-300">
                {incidents.length} Active
              </span>
            </div>

            {incidents.length === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-5 text-center">
                <p className="text-sm font-semibold text-slate-300">No Active Trauma Alerts</p>
                <p className="mt-1 text-xs text-slate-500">
                  Incoming SOS alerts, live ETA countdowns, blood groups, and paramedic triage tags
                  will flash here in real time.
                </p>
              </div>
            ) : (
              <div className="mt-3 max-h-[340px] space-y-3 overflow-y-auto pr-1">
                {incidents.map((inc) => {
                  const eta = etaByIncident[inc._id];
                  const isBystander = inc.reportedBy === 'BYSTANDER';
                  return (
                    <div
                      key={inc._id}
                      className={`rounded-xl border p-3.5 shadow-lg ${
                        isBystander
                          ? 'border-amber-500/60 bg-gradient-to-b from-amber-950/40 to-slate-950 shadow-amber-950/30'
                          : 'border-rose-500/60 bg-gradient-to-b from-rose-950/60 to-slate-950 shadow-rose-950/40'
                      }`}
                    >
                      {/* Flashing Alert Banner */}
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-rose-600/25 px-2.5 py-1.5 text-xs font-black text-rose-200 animate-pulse-fast">
                        <span className="flex items-center gap-1.5">
                          <ShieldAlert className="h-4 w-4 text-rose-400" />
                          {inc.status === 'PICKED_UP'
                            ? 'INCOMING TRAUMA TRANSFER'
                            : 'CRITICAL SOS DISPATCHED'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {isBystander && (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                              <Eye className="h-2.5 w-2.5" /> BYSTANDER
                            </span>
                          )}
                          <span className="rounded bg-rose-600 px-2 py-0.5 text-[10px] text-white">
                            {inc.severity}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-extrabold text-white">{inc.victimName}</div>
                          <div className="flex items-center gap-1 text-xs text-slate-400">
                            <Phone className="h-3 w-3 text-emerald-400" />
                            {inc.emergencyContact}
                          </div>
                          {inc.bystanderNote && (
                            <div className="mt-1 text-[11px] italic text-amber-300">
                              Witness note: &ldquo;{inc.bystanderNote}&rdquo;
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-center">
                            <div className="text-[9px] font-bold uppercase text-rose-300">
                              Blood
                            </div>
                            <div className="text-sm font-black text-rose-300">{inc.bloodGroup}</div>
                          </div>
                          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-center">
                            <div className="flex items-center justify-center gap-1 text-[9px] font-bold uppercase text-amber-300">
                              <Clock className="h-2.5 w-2.5" /> ETA
                            </div>
                            <div className="font-mono text-sm font-black text-amber-300">
                              {formatEta(eta)}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-lg bg-slate-900/90 px-2.5 py-1.5">
                          <span className="text-slate-400">Unit: </span>
                          <span className="font-bold text-amber-300">
                            {inc.assignedAmbulance?.callSign || 'Assigned'}
                          </span>
                        </div>
                        <div className="truncate rounded-lg bg-slate-900/90 px-2.5 py-1.5">
                          <span className="text-slate-400">Dest: </span>
                          <span className="font-bold text-sky-300">
                            {inc.targetHospital?.name || 'Routing'}
                          </span>
                        </div>
                      </div>

                      {/* Real-time Triage Tags */}
                      <div className="mt-2.5 border-t border-slate-800/80 pt-2">
                        <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          <Stethoscope className="h-3 w-3 text-sky-400" />
                          Live Paramedic &amp; Scene Triage Tags
                        </div>
                        {inc.triageNotes?.length > 0 ? (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {inc.triageNotes.map((tag) => (
                              <span
                                key={tag}
                                className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-200"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div className="mt-1 text-[11px] italic text-slate-500">
                            Awaiting paramedic field triage tags...
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Hospital Capacity Controls */}
          <div className="flex-1 rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-white">
                <BedDouble className="h-4 w-4 text-sky-400" />
                Hospital Capacity Controls
              </h2>
            </div>

            <select
              value={selectedHospital?._id || ''}
              onChange={(e) => setSelectedHospitalId(e.target.value)}
              className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white focus:border-sky-500 focus:outline-none"
            >
              {hospitals.map((h) => (
                <option key={h._id} value={h._id}>
                  {h.name} ({h.icuBedsAvailable} ICU){' '}
                  {incomingHospitalIds.has(h._id) ? '★ INCOMING' : ''}
                </option>
              ))}
            </select>

            {selectedHospital && (
              <div className="mt-3 space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-extrabold text-white">{selectedHospital.name}</div>
                    <div className="text-xs text-slate-400">
                      Trauma Level {selectedHospital.traumaLevel}
                      {incomingHospitalIds.has(selectedHospital._id) && (
                        <span className="ml-2 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                          RECEIVING PATIENT
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* ICU Beds +/- Control */}
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 p-3">
                  <div>
                    <div className="text-xs font-bold text-slate-300">ICU Beds Available</div>
                    <div className="text-[11px] text-slate-500">
                      Auto-reroutes incoming ambulances if dropped to 0
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleAdjustIcuBeds(selectedHospital, -1)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                      aria-label="Decrease ICU beds"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-8 text-center font-mono text-lg font-black text-sky-400">
                      {selectedHospital.icuBedsAvailable}
                    </span>
                    <button
                      onClick={() => handleAdjustIcuBeds(selectedHospital, 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                      aria-label="Increase ICU beds"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Blood Bank Units +/- Controls */}
                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-300">
                    <Droplets className="h-3.5 w-3.5 text-rose-400" />
                    Blood Bank Stock (Units)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {BLOOD_KEYS.map(({ key, label }) => {
                      const units = selectedHospital.bloodBankStock?.[key] ?? 0;
                      return (
                        <div
                          key={key}
                          className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-2"
                        >
                          <span className="text-xs font-extrabold text-rose-300">{label}</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => handleAdjustBloodUnit(selectedHospital, key, -1)}
                              className="flex h-6 w-6 items-center justify-center rounded bg-slate-800 text-slate-300 hover:bg-slate-700"
                              aria-label={`Decrease ${label}`}
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-6 text-center font-mono text-xs font-bold text-white">
                              {units}
                            </span>
                            <button
                              onClick={() => handleAdjustBloodUnit(selectedHospital, key, 1)}
                              className="flex h-6 w-6 items-center justify-center rounded bg-slate-800 text-slate-300 hover:bg-slate-700"
                              aria-label={`Increase ${label}`}
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
