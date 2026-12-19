import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ambulance as AmbulanceIcon,
  BedDouble,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  FileJson,
  LocateFixed,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import FhirBundleModal from '../components/FhirBundleModal';
import HospitalCapacityCard from '../components/HospitalCapacityCard';
import LiveMap from '../components/LiveMap';
import VehicleTelemetryStrip from '../components/VehicleTelemetryStrip';
import { useGoldenHourSocket } from '../hooks/useGoldenHourSocket';
import { api } from '../lib/api';
import {
  distanceMeters,
  estimateEtaSeconds,
  fetchRoadRoute,
  formatEta,
  HOWRAH_CENTER,
  toLatLng,
} from '../lib/geo';
import { playDispatchAlert } from '../lib/sound';

export default function HospitalPage() {
  const [etaByIncident, setEtaByIncident] = useState({});
  const [routesByIncident, setRoutesByIncident] = useState({});
  const [reassignmentBanner, setReassignmentBanner] = useState(null);
  const [capacityWarning, setCapacityWarning] = useState('');
  const [selectedHospitalId, setSelectedHospitalId] = useState('');
  const [referenceCoords, setReferenceCoords] = useState([HOWRAH_CENTER[1], HOWRAH_CENTER[0]]);
  const [mapCenter, setMapCenter] = useState(null);
  const [syncingNearby, setSyncingNearby] = useState(false);
  const [syncNotice, setSyncNotice] = useState('');
  const [fhirIncident, setFhirIncident] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [usingFallbackRoute, setUsingFallbackRoute] = useState(false);
  const [lastDispatchLatencyMs, setLastDispatchLatencyMs] = useState(null);
  const [seeding, setSeeding] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const {
    hospitals,
    setHospitals,
    ambulances,
    incidents,
    setIncidents,
    center,
    locationLabel,
    storageMode,
    syncError,
    refreshState,
  } = useGoldenHourSocket({
    onStateSynced: (state) => {
      if (Array.isArray(state?.center) && state.center.length === 2) {
        setReferenceCoords(state.center);
        setMapCenter(toLatLng(state.center));
      }
      setSelectedHospitalId((prev) => {
        if (prev && (state.hospitals || []).some((h) => h._id === prev)) return prev;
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
    },
    onNewEmergency: (payload) => {
      if (!payload?.incident) return;
      playDispatchAlert();
      setReassignmentBanner(null);
      setCapacityWarning('');
      if (payload.hospital?._id) {
        setSelectedHospitalId(payload.hospital._id);
      }
      if (payload.dispatchLatencyMs != null) {
        setLastDispatchLatencyMs(payload.dispatchLatencyMs);
      }
      setEtaByIncident((prev) => ({
        ...prev,
        [payload.incident._id]: payload.etaToSceneSeconds ?? 120,
      }));
    },
    onAmbulanceLocation: (payload) => {
      if (payload?.incidentId && payload.etaSeconds != null) {
        setEtaByIncident((prev) => ({
          ...prev,
          [payload.incidentId]: payload.etaSeconds,
        }));
      }
    },
    onHospitalReassigned: (payload) => {
      if (!payload?.incident) return;
      playDispatchAlert();
      if (payload.newHospital?._id) {
        setSelectedHospitalId(payload.newHospital._id);
      }
      setReassignmentBanner({
        oldHospitalName: payload.oldHospitalName,
        newHospitalName: payload.newHospital?.name,
        reason: payload.reason || 'ICU capacity reached',
      });
    },
    onReset: (state) => {
      setEtaByIncident({});
      setRoutesByIncident({});
      setReassignmentBanner(null);
      setCapacityWarning('');
      setSyncNotice('');
      setUsingFallbackRoute(false);
      setLastDispatchLatencyMs(null);
      const nextCenter =
        Array.isArray(state?.center) && state.center.length === 2
          ? state.center
          : [HOWRAH_CENTER[1], HOWRAH_CENTER[0]];
      setReferenceCoords(nextCenter);
      setMapCenter(toLatLng(nextCenter));
      setSelectedHospitalId(state?.hospitals?.[0]?._id || '');
    },
    onHospitalsSynced: (state) => {
      if (Array.isArray(state?.center) && state.center.length === 2) {
        setReferenceCoords(state.center);
        setMapCenter(toLatLng(state.center));
      }
      if (state?.hospitals?.[0]?._id) {
        setSelectedHospitalId(state.hospitals[0]._id);
      }
      if (state?.source && !state.fallback) {
        setSyncNotice(`Loaded ${state.hospitals.length} nearby hospitals from OpenStreetMap.`);
      } else if (state?.fallback) {
        setSyncNotice(state.message || 'OpenStreetMap unreachable — kept current hospital grid.');
      }
    },
  });

  useEffect(() => {
    if (incidents.length === 0) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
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
      let anyFallback = false;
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
          if (r1.isFallback) anyFallback = true;
        }
        if (hospPos) {
          const origin = inc.status === 'PICKED_UP' && ambPos ? ambPos : crashPos;
          const r2 = await fetchRoadRoute(origin, hospPos);
          toHospital = r2.coordinates;
          if (r2.isFallback) anyFallback = true;
        }

        nextRoutes[inc._id] = { toScene, toHospital };
      }

      if (!cancelled) {
        setRoutesByIncident(nextRoutes);
        setUsingFallbackRoute(anyFallback);
      }
    }

    resolveRoutes();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeDepsKey]);

  const handleAdjustIcuBeds = async (hospital, delta) => {
    const nextBeds = Math.max(0, (hospital.icuBedsAvailable || 0) + delta);
    try {
      const updated = await api.updateHospitalBeds(hospital._id, { icuBedsAvailable: nextBeds });
      setHospitals((prev) => prev.map((h) => (h._id === updated._id ? updated : h)));
      setCapacityWarning(
        updated.allHospitalsFull && updated.warnings?.length > 0 ? updated.warnings[0] : ''
      );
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

  const handleTogglePreAuth = async (inc) => {
    try {
      const updated = await api.updateIncidentPreAuth(inc._id, !inc.pmRahatPreAuthVerified);
      setIncidents((prev) => prev.map((i) => (i._id === updated._id ? updated : i)));
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleReseed = async () => {
    setSeeding(true);
    setErrorMsg('');
    try {
      await api.resetDemo();
      await refreshState();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSeeding(false);
    }
  };

  const handleSyncNearbyGps = () => {
    if (!navigator.geolocation) {
      setErrorMsg('Browser geolocation is unavailable.');
      return;
    }

    setSyncingNearby(true);
    setErrorMsg('');
    setSyncNotice('');

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = [pos.coords.longitude, pos.coords.latitude];
        try {
          const result = await api.syncNearbyHospitals({
            coordinates: coords,
            radiusMeters: 8000,
            limit: 8,
          });
          setReferenceCoords(coords);
          setMapCenter([pos.coords.latitude, pos.coords.longitude]);
          if (result.hospitals?.[0]?._id) {
            setSelectedHospitalId(result.hospitals[0]._id);
          }
          setSyncNotice(
            result.fallback
              ? result.message || 'Overpass unavailable — kept existing hospital grid.'
              : `Synced ${result.hospitals.length} real nearby hospitals around your GPS.`
          );
        } catch (err) {
          setErrorMsg(err.message);
        } finally {
          setSyncingNearby(false);
        }
      },
      () => {
        setSyncingNearby(false);
        setErrorMsg('GPS permission denied — allow location access to load nearby hospitals.');
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  const activeReferenceCoords = useMemo(() => {
    if (incidents[0]?.location?.coordinates) {
      return incidents[0].location.coordinates;
    }
    return referenceCoords;
  }, [incidents, referenceCoords]);

  const { sortedHospitals, distanceByHospitalId } = useMemo(() => {
    const distMap = {};
    for (const h of hospitals) {
      if (h.location?.coordinates) {
        distMap[h._id] = distanceMeters(activeReferenceCoords, h.location.coordinates);
      }
    }
    const sorted = [...hospitals].sort(
      (a, b) => (distMap[a._id] ?? Infinity) - (distMap[b._id] ?? Infinity)
    );
    return { sortedHospitals: sorted, distanceByHospitalId: distMap };
  }, [activeReferenceCoords, hospitals]);

  const dedupSuppressedCount = useMemo(
    () => incidents.reduce((sum, inc) => sum + Math.max(0, (inc.corroborationCount || 1) - 1), 0),
    [incidents]
  );

  const measuredLatencyMs =
    incidents[0]?.dispatchLatencyMs ?? lastDispatchLatencyMs;

  const totalIcuBeds = useMemo(
    () => hospitals.reduce((sum, h) => sum + (h.icuBedsAvailable || 0), 0),
    [hospitals]
  );

  const availableAmbulances = useMemo(
    () => ambulances.filter((a) => a.status === 'AVAILABLE').length,
    [ambulances]
  );

  const selectedHospital = useMemo(
    () =>
      sortedHospitals.find((h) => h._id === selectedHospitalId) || sortedHospitals[0] || null,
    [sortedHospitals, selectedHospitalId]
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

  const combinedError = errorMsg || syncError;

  return (
    <div className="flex min-h-[calc(100vh-53px)] flex-col bg-slate-950 text-slate-100">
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
                {locationLabel} Grid • Store:{' '}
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

            {/* Live PoC Telemetry Badge */}
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/30 px-3 py-1.5 text-[11px] font-semibold text-emerald-200">
              <span className="font-extrabold uppercase tracking-wider text-emerald-400">
                Live PoC Telemetry
              </span>
              <span className="font-mono text-white">
                {measuredLatencyMs != null ? `${measuredLatencyMs} ms` : '-- ms'}
              </span>
              <span className="text-slate-400">•</span>
              <span>Dedup Suppressed: {dedupSuppressedCount}</span>
              <span className="text-slate-400">•</span>
              <span className={usingFallbackRoute ? 'text-amber-300' : 'text-sky-300'}>
                {usingFallbackRoute ? 'Offline Fallback' : 'OSRM Road-Snapped'}
              </span>
            </div>

            <button
              onClick={handleSyncNearbyGps}
              disabled={syncingNearby}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 font-bold text-sky-300 transition hover:bg-sky-500/25 disabled:opacity-50"
            >
              <LocateFixed className={`h-3.5 w-3.5 ${syncingNearby ? 'animate-spin' : ''}`} />
              {syncingNearby ? 'Locating...' : 'Sync Nearby Hospitals (GPS)'}
            </button>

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

      {syncNotice && (
        <div className="border-b border-sky-500/30 bg-sky-950/60 px-4 py-2 text-center text-xs font-semibold text-sky-200">
          {syncNotice}
        </div>
      )}

      {combinedError && (
        <div className="bg-rose-950/80 px-4 py-2 text-center text-xs font-semibold text-rose-200">
          {combinedError}
        </div>
      )}

      {capacityWarning && (
        <div className="bg-rose-950/90 px-4 py-2 text-center text-xs font-bold text-rose-200 border-b border-rose-500/40">
          {capacityWarning}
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

      <div className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-4 p-3 lg:grid-cols-12 lg:p-4">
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
              center={toLatLng(center)}
              followCenter={mapCenter}
              zoom={12}
              className="h-full w-full min-h-[380px]"
            />
          </div>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5 xl:col-span-4">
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
              <div className="mt-3 max-h-[520px] space-y-3 overflow-y-auto pr-1">
                {incidents.map((inc) => {
                  const eta = etaByIncident[inc._id];
                  const isBystander = inc.reportedBy === 'BYSTANDER';
                  const elapsedSec = Math.max(
                    0,
                    Math.floor((nowMs - new Date(inc.createdAt || nowMs).getTime()) / 1000)
                  );
                  const nhaiRemaining = Math.max(0, 600 - elapsedSec);
                  const goldenHourRemaining = Math.max(0, 3600 - elapsedSec);
                  const crashCoords = inc.location?.coordinates || [0, 0];

                  return (
                    <div
                      key={inc._id}
                      className={`rounded-xl border p-3.5 shadow-lg ${
                        isBystander
                          ? 'border-amber-500/60 bg-gradient-to-b from-amber-950/40 to-slate-950 shadow-amber-950/30'
                          : 'border-rose-500/60 bg-gradient-to-b from-rose-950/60 to-slate-950 shadow-rose-950/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-rose-600/25 px-2.5 py-1.5 text-xs font-black text-rose-200 animate-pulse-fast">
                        <span className="flex items-center gap-1.5">
                          <ShieldAlert className="h-4 w-4 text-rose-400" />
                          {inc.status === 'PICKED_UP'
                            ? 'INCOMING TRAUMA TRANSFER'
                            : 'CRITICAL SOS DISPATCHED'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {(inc.corroborationCount || 1) > 1 && (
                            <span className="rounded bg-emerald-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                              x{inc.corroborationCount} CORROBORATED
                            </span>
                          )}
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

                      {(inc.sources?.length > 0 || inc.dispatchLatencyMs != null) && (
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-400">
                          <span>
                            Intake:{' '}
                            <strong className="font-mono text-slate-200">
                              {(inc.sources || [inc.intakeSource]).filter(Boolean).join(' + ')}
                            </strong>
                          </span>
                          {inc.dispatchLatencyMs != null && (
                            <span className="font-mono text-emerald-300">
                              Dispatch: {inc.dispatchLatencyMs} ms
                            </span>
                          )}
                        </div>
                      )}

                      {/* Dual NHAI 10-min SLA & Golden Hour Countdown */}
                      <div className="mt-2 grid grid-cols-2 gap-1.5 text-[10px]">
                        <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/85 px-2.5 py-1.5">
                          <span className="font-bold text-slate-400">NHAI 10m SLA</span>
                          <span
                            className={`font-mono font-black ${
                              inc.status === 'PICKED_UP'
                                ? 'text-emerald-400'
                                : nhaiRemaining < 120
                                ? 'text-rose-400'
                                : 'text-amber-300'
                            }`}
                          >
                            {inc.status === 'PICKED_UP' ? 'ON SCENE ✓' : formatEta(nhaiRemaining)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/85 px-2.5 py-1.5">
                          <span className="font-bold text-slate-400">Golden Hour</span>
                          <span className="font-mono font-black text-sky-300">
                            {formatEta(goldenHourRemaining)}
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

                      {inc.routingReason && (
                        <div
                          className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                            inc.capacityWarning
                              ? 'border-rose-500/50 bg-rose-500/15 text-rose-200'
                              : 'border-sky-500/35 bg-sky-500/10 text-sky-200'
                          }`}
                        >
                          {inc.routingReason}
                        </div>
                      )}

                      <div className="mt-2">
                        <VehicleTelemetryStrip telemetry={inc.telemetry} />
                      </div>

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

                      {/* PM-RAHAT Cashless & e-DAR Verification Card */}
                      <div className="mt-2.5 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-2.5 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-extrabold text-emerald-300">
                            TMS 2.0 Cashless Pre-Auth (&#8377;1.5 Lakh / 7 Days)
                          </span>
                          <span className="rounded bg-slate-950/80 px-2 py-0.5 font-mono text-[10px] text-sky-300">
                            e-DAR / CCTNS Packet Ready
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-[10px] text-slate-400">
                          GPS Proof: {Number(crashCoords[1]).toFixed(4)},{' '}
                          {Number(crashCoords[0]).toFixed(4)}
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleTogglePreAuth(inc)}
                            className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
                              inc.pmRahatPreAuthVerified
                                ? 'bg-emerald-500 text-slate-950'
                                : 'border border-emerald-500/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                            }`}
                          >
                            {inc.pmRahatPreAuthVerified ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Pre-Auth Approved
                              </>
                            ) : (
                              <>
                                <ShieldCheck className="h-3.5 w-3.5" />
                                Verify &amp; Approve Pre-Auth
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setFhirIncident(inc)}
                            className="inline-flex items-center justify-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2 py-1.5 text-[11px] font-bold text-sky-200 transition hover:bg-sky-500/25"
                          >
                            <FileJson className="h-3.5 w-3.5" />
                            View ABDM HL7 FHIR R4
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <HospitalCapacityCard
            hospitals={sortedHospitals}
            selectedHospital={selectedHospital}
            incomingHospitalIds={incomingHospitalIds}
            distanceByHospitalId={distanceByHospitalId}
            onSelectHospital={setSelectedHospitalId}
            onAdjustIcuBeds={handleAdjustIcuBeds}
            onAdjustBloodUnit={handleAdjustBloodUnit}
          />
        </div>
      </div>

      <FhirBundleModal incident={fhirIncident} onClose={() => setFhirIncident(null)} />
    </div>
  );
}
