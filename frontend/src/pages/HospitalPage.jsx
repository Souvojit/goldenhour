import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  FileJson,
  LocateFixed,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import FhirBundleModal from '../components/FhirBundleModal';
import HospitalCapacityCard from '../components/HospitalCapacityCard';
import LiveMap from '../components/LiveMap';
import CommandBar from '../components/command-hub/CommandBar';
import {
  EASE_CLINICAL,
  SPRING_TACTILE,
  fadeUpItem,
  slideDownBanner,
  staggerContainer,
} from '../components/command-hub/motion';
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
    connected,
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
      await api.resetDemo({ preserveLocation: true });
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

  const measuredLatencyMs = incidents[0]?.dispatchLatencyMs ?? lastDispatchLatencyMs;

  const totalIcuBeds = useMemo(
    () => hospitals.reduce((sum, h) => sum + (h.icuBedsAvailable || 0), 0),
    [hospitals]
  );

  const availableAmbulances = useMemo(
    () => ambulances.filter((a) => a.status === 'AVAILABLE').length,
    [ambulances]
  );

  const selectedHospital = useMemo(
    () => sortedHospitals.find((h) => h._id === selectedHospitalId) || sortedHospitals[0] || null,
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
          color: '#E5484D',
          weight: 4,
        });
      }
      if (entry.toHospital?.length >= 2) {
        segs.push({
          id: `${inc._id}-hospital`,
          positions: entry.toHospital,
          color: inc.status === 'PICKED_UP' ? '#EA580C' : '#0D9488',
          weight: 4,
          dashArray: inc.status === 'PICKED_UP' ? undefined : '7 6',
        });
      }
    }
    return segs;
  }, [incidents, routesByIncident]);

  const combinedError = errorMsg || syncError;
  const gridCoordText =
    Array.isArray(center) && center.length === 2
      ? `${center[1].toFixed(4)}, ${center[0].toFixed(4)}`
      : locationLabel;

  return (
    <div className="flex min-h-screen flex-col bg-light-surface text-light-on-surface">
      <CommandBar connected={connected} resetting={seeding} onReset={handleReseed} />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-gutter-lg px-page-margin py-gutter-lg">
        {/* Command Center Sub-Header Bar */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, ease: EASE_CLINICAL }}
          aria-labelledby="hospital-cmd-heading"
          className="card-elevated-shadow flex flex-wrap items-center justify-between gap-gutter-md rounded-rl-lg border border-light-outline bg-light-surface-card p-gutter-md"
        >
          <div className="flex items-center gap-gutter-md">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-rl-md bg-operational-teal-surface text-on-operational-teal-surface">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1
                id="hospital-cmd-heading"
                className="font-headline text-title-lg text-light-on-surface"
              >
                Hospital Trauma &amp; Command Center
              </h1>
              <p className="font-mono text-mono-sm tabular-nums text-light-on-surface-muted">
                {gridCoordText} Grid · Store: {storageMode}
              </p>
            </div>
          </div>

          {/* Telemetry Status Pills */}
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span
              className={`rounded-full px-3 py-1 font-label text-label-sm tabular-nums ${
                incidents.length > 0
                  ? 'bg-emergency-red-surface text-on-emergency-red-surface animate-pulse'
                  : 'bg-light-surface-muted text-light-on-surface-muted'
              }`}
            >
              Active Alerts: {incidents.length}
            </span>
            <span className="rounded-full bg-status-stable-surface px-3 py-1 font-label text-label-sm tabular-nums text-on-status-stable-surface">
              Ready Fleet: {availableAmbulances}/{ambulances.length}
            </span>
            <span className="rounded-full bg-light-primary-container px-3 py-1 font-label text-label-sm tabular-nums text-light-on-primary-container">
              Total ICU Beds: {totalIcuBeds}
            </span>
            <span className="rounded-full bg-operational-teal-surface px-3 py-1 font-mono text-mono-sm tabular-nums text-on-operational-teal-surface">
              LIVE · {measuredLatencyMs != null ? `${measuredLatencyMs} ms` : '-- ms'} ·{' '}
              {dedupSuppressedCount > 0 ? `Dedup ${dedupSuppressedCount} · ` : ''}
              {usingFallbackRoute ? 'Fallback' : 'OSRM'}
            </span>
          </div>

          {/* Grid Actions */}
          <div className="flex items-center gap-gutter-sm">
            <motion.button
              type="button"
              onClick={handleSyncNearbyGps}
              disabled={syncingNearby}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              transition={SPRING_TACTILE}
              className="inline-flex items-center gap-1.5 rounded-rl-btn bg-light-primary-container px-3 py-2 font-label text-label-sm text-light-on-primary-container transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              <LocateFixed
                className={`h-4 w-4 ${syncingNearby ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{syncingNearby ? 'Locating...' : 'Sync Nearby (GPS)'}</span>
            </motion.button>
            <motion.button
              type="button"
              onClick={handleReseed}
              disabled={seeding}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              transition={SPRING_TACTILE}
              className="inline-flex items-center gap-1.5 rounded-rl-btn border border-light-outline-strong bg-light-surface px-3 py-2 font-label text-label-sm text-light-on-surface transition-colors hover:bg-light-surface-muted disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${seeding ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Reseed Grid</span>
            </motion.button>
          </div>
        </motion.section>

        {/* Contextual Notices / Warnings */}
        <AnimatePresence initial={false}>
          {syncNotice && (
            <motion.div
              key="sync-notice"
              variants={slideDownBanner}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="rounded-rl-md border border-operational-teal/40 bg-operational-teal-surface px-4 py-2 text-center font-label text-label-sm text-on-operational-teal-surface"
            >
              {syncNotice}
            </motion.div>
          )}
          {combinedError && (
            <motion.div
              key="combined-error"
              variants={slideDownBanner}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="rounded-rl-md border border-emergency-red/50 bg-status-critical-surface px-4 py-2 text-center font-label text-label-sm text-on-emergency-red-surface"
            >
              {combinedError}
            </motion.div>
          )}
          {capacityWarning && (
            <motion.div
              key="capacity-warning"
              variants={slideDownBanner}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="rounded-rl-md border border-emergency-red bg-emergency-red-surface px-4 py-2 text-center font-label text-label-sm text-on-emergency-red-surface"
            >
              {capacityWarning}
            </motion.div>
          )}
          {reassignmentBanner && (
            <motion.div
              key="reassign-banner"
              variants={slideDownBanner}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="flex flex-wrap items-center justify-between gap-3 rounded-rl-md border border-status-moderate bg-status-moderate-surface px-4 py-2.5 text-on-status-moderate-surface"
            >
              <div className="font-body text-body-md">
                <strong className="font-label text-label-sm uppercase tracking-wider">
                  Zero-Bed Load Balancing ({reassignmentBanner.reason}):
                </strong>{' '}
                <span className="line-through opacity-75">
                  {reassignmentBanner.oldHospitalName}
                </span>{' '}
                → <strong>{reassignmentBanner.newHospitalName}</strong>
              </div>
              <button
                type="button"
                onClick={() => setReassignmentBanner(null)}
                className="rounded-rl-btn border border-status-moderate bg-light-surface-card px-2.5 py-1 font-label text-label-sm text-on-status-moderate-surface hover:bg-light-surface"
              >
                Dismiss
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Two-Column Command Grid: Geospatial Map (7 cols) + Alerts & Capacity (5 cols) */}
        <motion.div
          variants={staggerContainer(0.06, 0.04)}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-12"
        >
          {/* Left Column: Live Geospatial Fleet & Road-Snapped Trauma Map */}
          <motion.section
            variants={fadeUpItem}
            aria-labelledby="map-heading"
            className="card-elevated-shadow overflow-hidden rounded-rl-lg border border-light-outline bg-light-surface-card lg:col-span-7"
          >
            <header className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline px-gutter-lg py-gutter-md">
              <div className="flex items-center gap-gutter-sm">
                <Activity className="h-5 w-5 text-operational-teal" aria-hidden="true" />
                <h2 id="map-heading" className="font-title text-title-md text-light-on-surface">
                  Live Geospatial Fleet &amp; Road-Snapped Trauma Map
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-gutter-md">
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-muted">
                  <span className="h-2.5 w-2.5 rounded-full bg-status-info" aria-hidden="true" />
                  Hospital
                </span>
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-muted">
                  <span className="h-2.5 w-2.5 rounded-full bg-status-stable" aria-hidden="true" />
                  Available
                </span>
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-muted">
                  <span
                    className="h-2.5 w-2.5 rounded-full bg-emergency-red"
                    aria-hidden="true"
                  />
                  Crash Site
                </span>
              </div>
            </header>

            <div className="relative h-[540px] w-full bg-light-surface">
              <LiveMap
                hospitals={hospitals}
                ambulances={ambulances}
                incidents={incidents}
                routeSegments={routeSegments}
                center={toLatLng(center)}
                followCenter={mapCenter}
                zoom={12}
                className="h-[540px] w-full"
              />
            </div>
          </motion.section>

          {/* Right Column: Incoming Alerts + Hospital Capacity Controls */}
          <div className="flex flex-col gap-gutter-lg lg:col-span-5">
            {/* Incoming Emergency Alerts Card */}
            <motion.section
              variants={fadeUpItem}
              aria-labelledby="alerts-heading"
              className={`card-elevated-shadow flex flex-col gap-gutter-md rounded-rl-lg border bg-light-surface-card p-gutter-lg ${
                incidents.length > 0 ? 'border-emergency-red' : 'border-light-outline'
              }`}
            >
              <header className="flex items-center justify-between gap-gutter-sm">
                <div className="flex items-center gap-gutter-sm">
                  <AlertTriangle
                    className={`h-5 w-5 ${
                      incidents.length > 0
                        ? 'animate-pulse text-status-critical'
                        : 'text-light-on-surface-muted'
                    }`}
                    aria-hidden="true"
                  />
                  <h2
                    id="alerts-heading"
                    className="font-title text-title-md text-light-on-surface"
                  >
                    INCOMING EMERGENCY ALERTS
                  </h2>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-label text-label-sm tabular-nums ${
                    incidents.length > 0
                      ? 'bg-emergency-red-surface text-on-emergency-red-surface'
                      : 'bg-light-surface-muted text-light-on-surface-muted'
                  }`}
                >
                  {incidents.length} Active
                </span>
              </header>

              {incidents.length === 0 ? (
                <div className="rounded-rl-md border border-dashed border-light-outline-strong bg-light-surface p-6 text-center">
                  <p className="font-title text-title-md text-light-on-surface">
                    No Active Trauma Alerts
                  </p>
                  <p className="mt-1 font-body text-body-md text-light-on-surface-muted">
                    Incoming SOS alerts, NHAI 10m SLA &amp; Golden Hour timers, blood groups, and
                    paramedic triage tags appear here in real time.
                  </p>
                </div>
              ) : (
                <div className="max-h-[540px] space-y-4 overflow-y-auto pr-1">
                  <AnimatePresence initial={false}>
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
                      const t = inc.telemetry || {};

                      return (
                        <motion.div
                          key={inc._id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -10 }}
                          transition={{ duration: 0.28, ease: EASE_CLINICAL }}
                          className="flex flex-col gap-gutter-sm border-b border-light-outline pb-4 last:border-b-0 last:pb-0"
                        >
                          {/* Alert Sub-header */}
                          <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline pb-2">
                            <div>
                              <span className="block font-title text-title-md text-on-emergency-red-surface">
                                {inc.status === 'PICKED_UP'
                                  ? 'INCOMING TRAUMA TRANSFER'
                                  : 'CRITICAL SOS DISPATCHED'}
                              </span>
                              <span className="font-mono text-mono-sm text-light-on-surface-muted">
                                Intake:{' '}
                                {(inc.sources || [inc.intakeSource || 'SMARTPHONE_SENSOR'])
                                  .filter(Boolean)
                                  .join(' + ')}
                                {inc.dispatchLatencyMs != null
                                  ? ` · ${inc.dispatchLatencyMs} ms`
                                  : ''}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {(inc.corroborationCount || 1) > 1 && (
                                <span className="rounded-full bg-operational-teal-surface px-2 py-0.5 font-label text-[10px] font-semibold text-on-operational-teal-surface">
                                  x{inc.corroborationCount} CORROBORATED
                                </span>
                              )}
                              {isBystander && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-status-moderate-surface px-2 py-0.5 font-label text-[10px] font-semibold text-on-status-moderate-surface">
                                  <Eye className="h-3 w-3" aria-hidden="true" /> BYSTANDER
                                </span>
                              )}
                              <span className="rounded-full bg-status-critical px-3 py-1 font-label text-label-sm text-light-on-primary">
                                {inc.severity}
                              </span>
                            </div>
                          </div>

                          {/* NHAI 10m SLA & Golden Hour Timers */}
                          <div className="grid grid-cols-2 gap-gutter-sm">
                            <div className="flex items-center justify-between rounded-rl-btn border border-status-moderate bg-status-moderate-surface px-3 py-2">
                              <span className="font-label text-label-sm text-on-status-moderate-surface">
                                NHAI 10m SLA
                              </span>
                              <span
                                className={`font-mono text-mono-md tabular-nums ${
                                  inc.status === 'PICKED_UP'
                                    ? 'text-on-operational-teal-surface'
                                    : nhaiRemaining < 120
                                    ? 'text-on-emergency-red-surface'
                                    : 'text-on-status-moderate-surface'
                                }`}
                              >
                                {inc.status === 'PICKED_UP'
                                  ? 'ON SCENE ✓'
                                  : formatEta(nhaiRemaining)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between rounded-rl-btn border border-light-outline bg-light-primary-container px-3 py-2">
                              <span className="font-label text-label-sm text-light-on-primary-container">
                                Golden Hour
                              </span>
                              <span className="font-mono text-mono-md tabular-nums text-light-on-primary-container">
                                {formatEta(goldenHourRemaining)}
                              </span>
                            </div>
                          </div>

                          {/* Victim & Unit Info */}
                          <div className="flex items-center justify-between gap-gutter-sm rounded-rl-md border border-light-outline bg-light-surface p-gutter-md">
                            <div className="min-w-0">
                              <p className="truncate font-title text-title-lg text-light-on-surface">
                                {inc.victimName}
                              </p>
                              <p className="mt-0.5 font-mono text-mono-sm tabular-nums text-on-operational-teal-surface">
                                {inc.emergencyContact}
                              </p>
                              <p className="mt-1 truncate font-mono text-mono-sm text-light-on-surface-muted">
                                Unit: {inc.assignedAmbulance?.callSign || 'Assigned'} →{' '}
                                {inc.targetHospital?.name || 'Routing'}
                              </p>
                              {inc.bystanderNote && (
                                <p className="mt-1 font-body text-xs italic text-on-status-moderate-surface">
                                  Witness: &ldquo;{inc.bystanderNote}&rdquo;
                                </p>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-gutter-xs">
                              <div className="rounded-rl-btn border border-emergency-red bg-emergency-red-surface px-3 py-1.5 text-center">
                                <span className="block font-label text-label-sm text-on-emergency-red-surface">
                                  BLOOD
                                </span>
                                <span className="font-title text-title-md text-on-emergency-red-surface">
                                  {inc.bloodGroup}
                                </span>
                              </div>
                              <div className="rounded-rl-btn border border-status-moderate bg-status-moderate-surface px-3 py-1.5 text-center">
                                <span className="block font-label text-label-sm text-on-status-moderate-surface">
                                  ETA
                                </span>
                                <span className="font-title text-title-md tabular-nums text-on-status-moderate-surface">
                                  {formatEta(eta)}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Compact Biomechanics Strip */}
                          <div className="grid grid-cols-3 gap-gutter-xs">
                            <div className="rounded border border-light-outline bg-light-surface p-2">
                              <span className="block font-label text-label-sm text-light-on-surface-muted">
                                ΔV / PDOF
                              </span>
                              <span className="font-mono text-mono-sm tabular-nums text-light-on-surface">
                                {t.deltaV ?? 54} km/h{' '}
                                {t.pdof === 'NEARSIDE_LATERAL' ? 'LAT' : t.pdof || 'FRONT'}
                              </span>
                            </div>
                            <div className="rounded border border-light-outline bg-light-surface p-2">
                              <span className="block font-label text-label-sm text-light-on-surface-muted">
                                EN 1317 ASI
                              </span>
                              <span className="font-mono text-mono-sm tabular-nums text-on-status-moderate-surface">
                                {t.asi ?? 2.25} ({(t.asiGrade || 'Class C').split(' - ')[0]})
                              </span>
                            </div>
                            <div className="rounded border border-light-outline bg-light-surface p-2">
                              <span className="block font-label text-label-sm text-light-on-surface-muted">
                                P(MAIS 3+)
                              </span>
                              <span className="font-mono text-mono-sm tabular-nums text-on-emergency-red-surface">
                                {t.pMais3Plus ?? 61}%
                              </span>
                            </div>
                          </div>

                          {inc.routingReason && (
                            <div
                              className={`rounded-rl-btn px-3 py-1.5 font-body text-xs font-medium ${
                                inc.capacityWarning
                                  ? 'border border-emergency-red/50 bg-emergency-red-surface text-on-emergency-red-surface'
                                  : 'bg-light-primary-container text-light-on-primary-container'
                              }`}
                            >
                              {inc.routingReason}
                            </div>
                          )}

                          {/* Live Triage Tags */}
                          <div>
                            <div className="flex items-center gap-1 font-label text-label-sm text-light-on-surface-muted">
                              <Stethoscope className="h-3.5 w-3.5 text-status-info" />
                              Paramedic Triage Tags
                            </div>
                            {inc.triageNotes?.length > 0 ? (
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {inc.triageNotes.map((tag) => (
                                  <span
                                    key={tag}
                                    className="rounded-full border border-status-moderate/50 bg-status-moderate-surface px-2.5 py-0.5 font-label text-label-sm text-on-status-moderate-surface"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <p className="mt-1 font-body text-xs italic text-light-on-surface-muted">
                                Awaiting paramedic field triage tags...
                              </p>
                            )}
                          </div>

                          {/* TMS 2.0 & ABDM FHIR R4 Pre-Auth Card */}
                          <div className="flex flex-col gap-2 rounded-rl-btn border border-operational-teal bg-operational-teal-surface p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="block font-label text-label-sm text-on-operational-teal-surface">
                                  TMS 2.0 Cashless Pre-Auth (&#8377;1.5 Lakh / 7 Days)
                                </span>
                                <span className="font-mono text-mono-sm text-on-operational-teal-surface">
                                  GPS: {Number(crashCoords[1]).toFixed(4)},{' '}
                                  {Number(crashCoords[0]).toFixed(4)} · e-DAR Ready
                                </span>
                              </div>
                              {inc.pmRahatPreAuthVerified && (
                                <CheckCircle2
                                  className="h-5 w-5 text-operational-teal"
                                  aria-hidden="true"
                                />
                              )}
                            </div>

                            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                transition={SPRING_TACTILE}
                                onClick={() => handleTogglePreAuth(inc)}
                                className={`inline-flex items-center justify-center gap-1.5 rounded-rl-btn px-2.5 py-1.5 font-label text-label-sm transition-colors ${
                                  inc.pmRahatPreAuthVerified
                                    ? 'bg-operational-teal text-white'
                                    : 'border border-operational-teal bg-light-surface-card text-on-operational-teal-surface hover:bg-light-surface'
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
                                    Approve Pre-Auth
                                  </>
                                )}
                              </motion.button>
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                transition={SPRING_TACTILE}
                                onClick={() => setFhirIncident(inc)}
                                className="inline-flex items-center justify-center gap-1.5 rounded-rl-btn border border-light-outline-strong bg-light-surface-card px-2.5 py-1.5 font-label text-label-sm text-light-on-surface transition-colors hover:bg-light-surface-muted"
                              >
                                <FileJson className="h-3.5 w-3.5 text-status-info" />
                                ABDM FHIR R4
                              </motion.button>
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              )}
            </motion.section>

            {/* Hospital Capacity Controls */}
            <motion.div variants={fadeUpItem}>
              <HospitalCapacityCard
                hospitals={sortedHospitals}
                selectedHospital={selectedHospital}
                incomingHospitalIds={incomingHospitalIds}
                distanceByHospitalId={distanceByHospitalId}
                onSelectHospital={setSelectedHospitalId}
                onAdjustIcuBeds={handleAdjustIcuBeds}
                onAdjustBloodUnit={handleAdjustBloodUnit}
              />
            </motion.div>
          </div>
        </motion.div>
      </main>

      {/* Footer (Shell Parity) */}
      <footer className="mt-auto border-t border-light-outline bg-light-surface-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-gutter-md px-page-margin py-gutter-lg">
          <p className="font-body text-body-md text-light-on-surface-muted">
            Rescue Life · IIT Madras Road Safety Hackathon 2027 (CoERS Theme 03)
          </p>
          <p className="font-mono text-mono-sm text-light-on-surface-muted">
            React 18 · Socket.io · OSRM · ABDM FHIR R4
          </p>
        </div>
      </footer>

      <FhirBundleModal incident={fhirIncident} onClose={() => setFhirIncident(null)} />
    </div>
  );
}
