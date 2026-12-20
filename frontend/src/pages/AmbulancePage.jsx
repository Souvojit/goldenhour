import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  AlertTriangle,
  Ambulance as AmbulanceIcon,
  ArrowRight,
  Building2,
  CheckCircle2,
  Navigation,
  Phone,
  Play,
  Radio,
  Route as RouteIcon,
  UserCheck,
} from 'lucide-react';
import Iso17840RescueSheet from '../components/Iso17840RescueSheet';
import LiveMap from '../components/LiveMap';
import TriagePanel, { ACS_RED_CRITERIA } from '../components/TriagePanel';
import VehicleTelemetryStrip from '../components/VehicleTelemetryStrip';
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
  resamplePolylineLatLngs,
  toLatLng,
} from '../lib/geo';
import { socket } from '../lib/socket';
import { playDispatchAlert } from '../lib/sound';

export default function AmbulancePage() {
  const [selectedAmbId, setSelectedAmbId] = useState('');
  const [autoLock, setAutoLock] = useState(true);
  const [flashAlert, setFlashAlert] = useState(false);

  const [simulating, setSimulating] = useState(false);
  const [simPhase, setSimPhase] = useState(null);
  const [liveCoords, setLiveCoords] = useState(null);
  const [etaSeconds, setEtaSeconds] = useState(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [roadRouteToScene, setRoadRouteToScene] = useState([]);
  const [roadRouteToHospital, setRoadRouteToHospital] = useState([]);
  const [usingFallbackRoute, setUsingFallbackRoute] = useState(false);
  const [reassignmentBanner, setReassignmentBanner] = useState(null);

  const simTimerRef = useRef(null);
  const liveCoordsRef = useRef(null);
  const simStateRef = useRef({ simulating: false, simPhase: null });
  const activeIncidentRef = useRef(null);
  liveCoordsRef.current = liveCoords;
  simStateRef.current = { simulating, simPhase };

  const stopSimulation = useCallback(() => {
    if (simTimerRef.current) {
      clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    setSimulating(false);
  }, []);

  useEffect(() => () => stopSimulation(), [stopSimulation]);

  const startRoadRouteSimulation = useCallback(
    async (fromCoords, toCoords, phase, incidentOverride = null) => {
      const targetIncident = incidentOverride || activeIncidentRef.current;
      if (!selectedAmbId || !targetIncident || !fromCoords || !toCoords) return;

      stopSimulation();
      setSimulating(true);
      setSimPhase(phase);

      const route = await fetchRoadRoute(toLatLng(fromCoords), toLatLng(toCoords));
      setUsingFallbackRoute(Boolean(route.isFallback));
      if (phase === 'TO_SCENE') {
        setRoadRouteToScene(route.coordinates);
      } else {
        setRoadRouteToHospital(route.coordinates);
      }

      const waypoints = resamplePolylineLatLngs(route.coordinates, 18);
      if (waypoints.length === 0) {
        stopSimulation();
        return;
      }

      const baseRouteDuration = route.durationSeconds || estimateEtaSeconds(route.distanceMeters);
      let stepIndex = 0;

      const emitWaypoint = () => {
        const [lat, lng] = waypoints[Math.min(stepIndex, waypoints.length - 1)];
        const remainingFraction = Math.max(
          0,
          (waypoints.length - 1 - stepIndex) / Math.max(1, waypoints.length - 1)
        );
        const remainingDist = distanceMeters([lng, lat], toCoords);
        const computedEta =
          remainingFraction === 0
            ? 0
            : Math.max(
                1,
                Math.round(
                  Math.max(
                    baseRouteDuration * remainingFraction,
                    estimateEtaSeconds(remainingDist) * 0.6
                  )
                )
              );

        setLiveCoords([lng, lat]);
        setEtaSeconds(computedEta);

        socket.emit('ambulance_location_update', {
          ambulanceId: selectedAmbId,
          incidentId: targetIncident._id,
          lng,
          lat,
          etaSeconds: computedEta,
          phase,
        });

        if (stepIndex >= waypoints.length - 1) {
          stopSimulation();
          return;
        }
        stepIndex += 1;
      };

      emitWaypoint();
      simTimerRef.current = setInterval(emitWaypoint, 1000);
    },
    [selectedAmbId, stopSimulation]
  );

  const { ambulances, setAmbulances, incidents, setIncidents, connected, syncError, refreshState } =
    useGoldenHourSocket({
      onStateSynced: (state) => {
        setSelectedAmbId((prev) => {
          if (prev && (state.ambulances || []).some((a) => a._id === prev)) return prev;
          const activeAmb = (state.ambulances || []).find((a) => a.status === 'EN_ROUTE');
          return activeAmb?._id || state.ambulances?.[0]?._id || '';
        });
      },
      onNewEmergency: (payload) => {
        if (!payload?.incident) return;
        playDispatchAlert();
        setFlashAlert(true);
        setReassignmentBanner(null);
        setTimeout(() => setFlashAlert(false), 6000);

        if (payload.ambulance && autoLock) {
          setSelectedAmbId(payload.ambulance._id);
          setLiveCoords(payload.ambulance.location.coordinates);
        }
        setEtaSeconds(payload.etaToSceneSeconds ?? null);
      },
      onHospitalReassigned: (payload) => {
        if (!activeIncidentRef.current || payload.incidentId !== activeIncidentRef.current._id) {
          return;
        }
        playDispatchAlert();
        setReassignmentBanner({
          oldHospitalName: payload.oldHospitalName,
          newHospitalName: payload.newHospital?.name,
          reason: payload.reason || 'ICU capacity reached',
        });

        if (
          simStateRef.current.simulating &&
          simStateRef.current.simPhase === 'TO_HOSPITAL' &&
          payload.newHospital?.location?.coordinates
        ) {
          const fromCoords = liveCoordsRef.current || payload.incident.location.coordinates;
          startRoadRouteSimulation(
            fromCoords,
            payload.newHospital.location.coordinates,
            'TO_HOSPITAL',
            payload.incident
          );
        }
      },
      onHospitalsSynced: (state) => {
        if (!simStateRef.current.simulating && state?.ambulances?.length > 0) {
          setSelectedAmbId((prev) =>
            state.ambulances.some((a) => a._id === prev) ? prev : state.ambulances[0]._id
          );
        }
      },
      onReset: (state) => {
        stopSimulation();
        setSimPhase(null);
        setEtaSeconds(null);
        setReassignmentBanner(null);
        setRoadRouteToScene([]);
        setRoadRouteToHospital([]);
        setSelectedAmbId(state?.ambulances?.[0]?._id || '');
        setLiveCoords(state?.ambulances?.[0]?.location?.coordinates || null);
      },
    });

  const selectedAmbulance = useMemo(
    () => ambulances.find((a) => a._id === selectedAmbId) || null,
    [ambulances, selectedAmbId]
  );

  const activeIncident = useMemo(() => {
    if (!selectedAmbId) return null;
    return (
      incidents.find(
        (i) =>
          (i.assignedAmbulance?._id || i.assignedAmbulance) === selectedAmbId &&
          i.status !== 'DELIVERED'
      ) || null
    );
  }, [incidents, selectedAmbId]);

  activeIncidentRef.current = activeIncident;

  useEffect(() => {
    if (selectedAmbulance && !simulating) {
      setLiveCoords(selectedAmbulance.location?.coordinates || null);
    }
  }, [selectedAmbulance, simulating]);

  const ambOriginKey = selectedAmbulance?.location?.coordinates?.join(',') || '';
  const crashKey = activeIncident?.location?.coordinates?.join(',') || '';
  const hospKey = activeIncident?.targetHospital?.location?.coordinates?.join(',') || '';

  useEffect(() => {
    if (!activeIncident) {
      setRoadRouteToScene([]);
      setRoadRouteToHospital([]);
      return;
    }

    let cancelled = false;
    const crashLatLng = toLatLng(activeIncident.location.coordinates);
    const currentAmbCoords = liveCoordsRef.current || selectedAmbulance?.location?.coordinates;
    const ambLatLngPos = currentAmbCoords ? toLatLng(currentAmbCoords) : null;
    const hospLatLngPos = activeIncident.targetHospital?.location?.coordinates
      ? toLatLng(activeIncident.targetHospital.location.coordinates)
      : null;

    if (ambLatLngPos && activeIncident.status !== 'PICKED_UP') {
      fetchRoadRoute(ambLatLngPos, crashLatLng).then((r) => {
        if (!cancelled) {
          setRoadRouteToScene(r.coordinates);
          setUsingFallbackRoute(Boolean(r.isFallback));
        }
      });
    } else {
      setRoadRouteToScene([]);
    }

    if (hospLatLngPos) {
      const originLatLng =
        activeIncident.status === 'PICKED_UP' && ambLatLngPos ? ambLatLngPos : crashLatLng;
      fetchRoadRoute(originLatLng, hospLatLngPos).then((r) => {
        if (!cancelled) {
          setRoadRouteToHospital(r.coordinates);
          setUsingFallbackRoute(Boolean(r.isFallback));
        }
      });
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIncident?._id, activeIncident?.status, ambOriginKey, crashKey, hospKey]);

  const handleResetDemo = async () => {
    setResettingDemo(true);
    stopSimulation();
    setErrorMsg('');
    try {
      await api.resetDemo({ preserveLocation: true });
      await refreshState();
    } catch {
      // Offline mode: reset local visual states gracefully
    } finally {
      setSimPhase(null);
      setEtaSeconds(null);
      setReassignmentBanner(null);
      setResettingDemo(false);
    }
  };

  const handleAcceptAndStart = () => {
    if (!activeIncident || !selectedAmbulance) return;
    setFlashAlert(false);
    const startCoords = liveCoordsRef.current || selectedAmbulance.location.coordinates;
    const targetCoords =
      activeIncident.status === 'PICKED_UP'
        ? activeIncident.targetHospital?.location?.coordinates
        : activeIncident.location?.coordinates;
    const phase = activeIncident.status === 'PICKED_UP' ? 'TO_HOSPITAL' : 'TO_SCENE';
    startRoadRouteSimulation(startCoords, targetCoords, phase);
  };

  const handleToggleTriageTag = async (tag) => {
    if (!activeIncident) return;
    const current = activeIncident.triageNotes || [];
    const nextNotes = current.includes(tag)
      ? current.filter((t) => t !== tag)
      : [...current, tag];

    const hasRed = ACS_RED_CRITERIA.some((c) => nextNotes.includes(c));
    const nextSeverity = hasRed || tag === 'Head Trauma' ? 'CRITICAL' : activeIncident.severity;

    try {
      const updated = await api.updateIncidentTriage(activeIncident._id, {
        triageNotes: nextNotes,
        severity: nextSeverity,
      });
      setIncidents((prev) => prev.map((i) => (i._id === updated._id ? updated : i)));
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleToggleRedCriterion = async (criterion) => {
    if (!activeIncident) return;
    const current = activeIncident.triageNotes || [];
    const nextNotes = current.includes(criterion)
      ? current.filter((t) => t !== criterion)
      : [...current, criterion];

    const anyRedActive = ACS_RED_CRITERIA.some((c) => nextNotes.includes(c));
    const nextSeverity = anyRedActive ? 'CRITICAL' : activeIncident.severity;

    try {
      const updated = await api.updateIncidentTriage(activeIncident._id, {
        triageNotes: nextNotes,
        severity: nextSeverity,
      });
      setIncidents((prev) => prev.map((i) => (i._id === updated._id ? updated : i)));
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleSeverityChange = async (severity) => {
    if (!activeIncident) return;
    try {
      const updated = await api.updateIncidentTriage(activeIncident._id, {
        triageNotes: activeIncident.triageNotes || [],
        severity,
      });
      setIncidents((prev) => prev.map((i) => (i._id === updated._id ? updated : i)));
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handlePickedUp = async () => {
    if (!activeIncident) return;
    setStatusBusy(true);
    setErrorMsg('');
    try {
      const res = await api.updateIncidentStatus(activeIncident._id, 'PICKED_UP');
      if (res.incident) {
        setIncidents((prev) => prev.map((i) => (i._id === res.incident._id ? res.incident : i)));
      }
      const fromCoords = liveCoordsRef.current || activeIncident.location.coordinates;
      const hospitalCoords =
        res.incident?.targetHospital?.location?.coordinates ||
        activeIncident.targetHospital?.location?.coordinates;
      if (hospitalCoords) {
        startRoadRouteSimulation(fromCoords, hospitalCoords, 'TO_HOSPITAL', res.incident);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setStatusBusy(false);
    }
  };

  const handleDelivered = async () => {
    if (!activeIncident) return;
    setStatusBusy(true);
    setErrorMsg('');
    stopSimulation();
    try {
      const hospitalCoords = activeIncident.targetHospital?.location?.coordinates;
      if (hospitalCoords && selectedAmbulance) {
        socket.emit('ambulance_location_update', {
          ambulanceId: selectedAmbulance._id,
          incidentId: activeIncident._id,
          lng: hospitalCoords[0],
          lat: hospitalCoords[1],
          etaSeconds: 0,
          phase: 'DELIVERED',
        });
      }

      const res = await api.updateIncidentStatus(activeIncident._id, 'DELIVERED');
      if (res.ambulance) {
        setAmbulances((prev) => prev.map((a) => (a._id === res.ambulance._id ? res.ambulance : a)));
        setLiveCoords(res.ambulance.location.coordinates);
      }
      setIncidents((prev) => prev.filter((i) => i._id !== activeIncident._id));
      setSimPhase(null);
      setEtaSeconds(null);
      setReassignmentBanner(null);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setStatusBusy(false);
    }
  };

  const ambLatLng = liveCoords ? toLatLng(liveCoords) : HOWRAH_CENTER;

  const liveAmbulanceMarker = useMemo(() => {
    if (!selectedAmbulance) return [];
    return [
      {
        ...selectedAmbulance,
        status: 'EN_ROUTE',
        location: {
          type: 'Point',
          coordinates: liveCoords || selectedAmbulance.location?.coordinates,
        },
      },
    ];
  }, [liveCoords, selectedAmbulance]);

  const routeSegments = useMemo(() => {
    const segs = [];
    if (roadRouteToScene.length >= 2 && activeIncident?.status !== 'PICKED_UP') {
      segs.push({
        id: 'amb-to-scene',
        positions: roadRouteToScene,
        color: '#E5484D',
        weight: 4,
      });
    }
    if (roadRouteToHospital.length >= 2) {
      segs.push({
        id: 'amb-to-hospital',
        positions: roadRouteToHospital,
        color: '#0D9488',
        weight: 4,
        dashArray: activeIncident?.status === 'PICKED_UP' ? undefined : '7 6',
      });
    }
    return segs;
  }, [activeIncident?.status, roadRouteToHospital, roadRouteToScene]);

  const combinedError = errorMsg || syncError;
  const unitStatusLabel =
    activeIncident?.status === 'PICKED_UP'
      ? 'TRANSPORTING'
      : selectedAmbulance?.status || 'AVAILABLE';

  const isUnitActive = unitStatusLabel !== 'AVAILABLE';

  return (
    <div className="flex min-h-screen flex-col bg-light-surface text-light-on-surface">
      <CommandBar
        connected={connected}
        resetting={resettingDemo}
        onReset={handleResetDemo}
      />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-gutter-lg px-page-margin py-gutter-xl">
        {/* Unit Console Top Bar */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, ease: EASE_CLINICAL }}
          aria-labelledby="console-heading"
          className="card-elevated-shadow flex flex-wrap items-center justify-between gap-gutter-md rounded-rl-lg border border-light-outline bg-light-surface-card p-gutter-lg"
        >
          <div className="flex items-center gap-gutter-md">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-rl-md bg-status-high-surface text-status-high">
              <AmbulanceIcon className="h-[22px] w-[22px]" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <h1 id="console-heading" className="font-headline text-headline-md text-light-on-surface">
                  Paramedic Unit Console
                </h1>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-mono text-mono-sm ${
                    isUnitActive
                      ? 'bg-emergency-red-surface text-on-emergency-red-surface'
                      : 'bg-operational-teal-surface text-on-operational-teal-surface'
                  }`}
                >
                  {unitStatusLabel}
                </span>
              </div>
              <p className="mt-0.5 font-body text-body-md text-light-on-surface-muted">
                Active responder telemetry, crash biomechanics, and deterministic ACS 2021 field
                triage.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-gutter-md">
            <div>
              <label
                htmlFor="unit-select"
                className="mb-1 block font-label text-label-sm text-light-on-surface-muted"
              >
                ACTIVE UNIT CALL SIGN
              </label>
              <select
                id="unit-select"
                value={selectedAmbId}
                onChange={(e) => {
                  stopSimulation();
                  setSelectedAmbId(e.target.value);
                }}
                className="rounded-rl-btn border border-light-outline-strong bg-light-surface px-3 py-2 font-mono text-mono-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
              >
                {ambulances.length === 0 ? (
                  <option value="">No units online (check API)</option>
                ) : (
                  ambulances.map((amb) => (
                    <option key={amb._id} value={amb._id}>
                      {amb.callSign} — {amb.driverName} ({amb.status})
                    </option>
                  ))
                )}
              </select>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-rl-btn border border-light-outline bg-light-surface px-3 py-2.5 transition-colors hover:border-light-outline-strong">
              <input
                type="checkbox"
                checked={autoLock}
                onChange={(e) => setAutoLock(e.target.checked)}
                className="h-4 w-4 rounded border-light-outline-strong accent-operational-teal focus:ring-operational-teal"
              />
              <span className="font-label text-label-sm text-light-on-surface">
                Auto-lock onto newly dispatched unit
              </span>
            </label>
          </div>
        </motion.section>

        {/* Inline Error Alert */}
        <AnimatePresence initial={false}>
          {combinedError && (
            <motion.div
              key="error-banner"
              variants={slideDownBanner}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="flex items-center gap-gutter-sm rounded-rl-md border border-emergency-red/50 bg-status-critical-surface px-gutter-md py-3 font-body text-body-md text-on-emergency-red-surface"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{combinedError}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Content: Standby State OR 2-Column Active Dispatch Console */}
        <AnimatePresence mode="wait">
          {!activeIncident ? (
            <motion.div
              key="standby-card"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.34, ease: EASE_CLINICAL }}
              className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-12"
            >
              <div className="card-elevated-shadow flex flex-col items-center justify-center rounded-rl-lg border border-light-outline bg-light-surface-card p-10 text-center lg:col-span-7">
                <motion.div
                  animate={{ scale: [1, 1.06, 1] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                  className="flex h-16 w-16 items-center justify-center rounded-rl-lg bg-operational-teal-surface text-operational-teal"
                >
                  <Radio className="h-8 w-8" aria-hidden="true" />
                </motion.div>
                <h2 className="mt-4 font-headline text-headline-md text-light-on-surface">
                  Standing By for Dispatch
                </h2>
                <p className="mt-2 max-w-md font-body text-body-md text-light-on-surface-muted">
                  Trigger an SOS from the Victim / Bystander App to receive live crash coordinates,
                  vehicle biomechanics telemetry, ISO 17840 rescue sheets, and victim Medical ID
                  here.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-gutter-sm">
                  <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }} transition={SPRING_TACTILE}>
                    <Link
                      to="/victim"
                      className="inline-flex items-center gap-2 rounded-rl-btn bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary transition-opacity hover:opacity-95"
                    >
                      <span>Open Victim SOS App</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </motion.div>
                </div>
              </div>

              {/* Standby Corridor Preview */}
              <div className="card-elevated-shadow overflow-hidden rounded-rl-lg border border-light-outline bg-light-surface-card lg:col-span-5">
                <div className="flex items-center justify-between border-b border-light-outline px-gutter-lg py-gutter-md">
                  <span className="font-title text-title-md text-light-on-surface">
                    Corridor Readiness Monitor
                  </span>
                  <span className="rounded border border-light-outline bg-light-surface px-2 py-0.5 font-mono text-mono-sm text-light-on-surface-muted">
                    OSRM · Ready
                  </span>
                </div>
                <div className="relative h-64 w-full overflow-hidden bg-light-surface">
                  <svg
                    viewBox="0 0 520 224"
                    className="h-full w-full"
                    role="img"
                    aria-label="OpenStreetMap OSRM corridor standing by"
                  >
                    <rect width="520" height="224" fill="#F7F9FC" />
                    <g stroke="#E8EEF5" strokeWidth="1">
                      <line x1="0" y1="56" x2="520" y2="56" />
                      <line x1="0" y1="112" x2="520" y2="112" />
                      <line x1="0" y1="168" x2="520" y2="168" />
                      <line x1="104" y1="0" x2="104" y2="224" />
                      <line x1="208" y1="0" x2="208" y2="224" />
                      <line x1="312" y1="0" x2="312" y2="224" />
                      <line x1="416" y1="0" x2="416" y2="224" />
                    </g>
                    <path
                      d="M 0 180 Q 150 130 280 120 T 520 65"
                      fill="none"
                      stroke="#E0E3E6"
                      strokeWidth="7"
                      strokeLinecap="round"
                    />
                    <path
                      d="M 140 0 L 210 125 L 250 224"
                      fill="none"
                      stroke="#E0E3E6"
                      strokeWidth="5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M 110 154 C 180 140, 225 125, 290 112 S 380 86, 425 74"
                      fill="none"
                      stroke="#0D9488"
                      strokeWidth="4"
                      strokeLinecap="round"
                      className="rl-route-dash"
                    />
                    <g transform="translate(290, 112)">
                      <circle r="18" fill="#E6F7F5" className="rl-pulse-ring" />
                      <circle r="8" fill="#0D9488" stroke="#FFFFFF" strokeWidth="2.5" />
                    </g>
                    <g transform="translate(155, 138)">
                      <rect
                        x="-13"
                        y="-10"
                        width="26"
                        height="20"
                        rx="5"
                        fill="#142B4A"
                        stroke="#FFFFFF"
                        strokeWidth="2"
                      />
                      <path
                        d="M -4 0 H 4 M 0 -4 V 4"
                        stroke="#FFFFFF"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </g>
                  </svg>
                  <div className="card-elevated-shadow absolute left-3 top-3 rounded-rl-btn border border-light-outline bg-light-surface-card px-2.5 py-1">
                    <span className="font-mono text-mono-sm text-light-on-surface">
                      Haora · SH6 Corridor
                    </span>
                  </div>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="active-dispatch-grid"
              variants={staggerContainer(0.06, 0.04)}
              initial="hidden"
              animate="visible"
              exit={{ opacity: 0, y: -10, transition: { duration: 0.22 } }}
              className="flex flex-col gap-gutter-lg"
            >
              {/* Hospital Reassignment Alert Banner */}
              <AnimatePresence initial={false}>
                {reassignmentBanner && (
                  <motion.div
                    key="reassignment-banner"
                    variants={slideDownBanner}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                    className="flex items-center gap-gutter-md rounded-rl-lg border border-status-moderate bg-status-moderate-surface p-gutter-md text-on-status-moderate-surface"
                  >
                    <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-title text-title-md">
                        Hospital Re-Routed ({reassignmentBanner.reason})
                      </div>
                      <p className="font-body text-body-md">
                        <span className="line-through opacity-75">
                          {reassignmentBanner.oldHospitalName}
                        </span>{' '}
                        → <strong>{reassignmentBanner.newHospitalName}</strong>
                      </p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Main 2-Column Operational Grid */}
              <div className="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-12">
                {/* Left Column: Emergency Dispatch Alert, Biomechanics & ISO 17840 Sheet */}
                <div className="flex flex-col gap-gutter-lg lg:col-span-6">
                  <motion.section
                    variants={fadeUpItem}
                    aria-labelledby="dispatch-heading"
                    className={`card-elevated-shadow flex flex-col gap-gutter-md rounded-rl-lg border bg-light-surface-card p-gutter-lg transition-shadow ${
                      flashAlert
                        ? 'border-status-critical shadow-[0_0_0_4px_rgba(220,38,38,0.18)]'
                        : 'border-emergency-red'
                    }`}
                  >
                    <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
                      <div className="flex items-center gap-gutter-sm">
                        <AlertOctagon
                          className={`h-5 w-5 text-status-critical ${
                            flashAlert ? 'animate-pulse' : ''
                          }`}
                          aria-hidden="true"
                        />
                        <h2
                          id="dispatch-heading"
                          className="font-title text-title-lg text-on-emergency-red-surface"
                        >
                          {activeIncident.status === 'PICKED_UP'
                            ? 'EN ROUTE TO TRAUMA HOSPITAL'
                            : 'EMERGENCY DISPATCH ALERT'}
                        </h2>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {activeIncident.reportedBy === 'BYSTANDER' && (
                          <span className="rounded-full bg-status-moderate-surface px-2.5 py-0.5 font-label text-label-sm text-on-status-moderate-surface">
                            BYSTANDER
                          </span>
                        )}
                        <span className="rounded-full bg-status-critical px-3 py-1 font-label text-label-sm text-light-on-primary">
                          {activeIncident.severity}
                        </span>
                      </div>
                    </header>

                    {/* Victim Summary */}
                    <div className="flex items-center justify-between gap-gutter-md rounded-rl-md border border-light-outline bg-light-surface p-gutter-md">
                      <div className="min-w-0">
                        <span className="block font-label text-label-sm text-light-on-surface-muted">
                          VICTIM
                        </span>
                        <p className="mt-0.5 truncate font-title text-title-lg text-light-on-surface">
                          {activeIncident.victimName}
                        </p>
                        <p className="mt-1 flex items-center gap-1.5 font-mono text-mono-md tabular-nums text-on-operational-teal-surface">
                          <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                          {activeIncident.emergencyContact}
                        </p>
                        {activeIncident.bystanderNote && (
                          <p className="mt-1 font-body text-xs italic text-on-status-moderate-surface">
                            &ldquo;{activeIncident.bystanderNote}&rdquo;
                          </p>
                        )}
                      </div>

                      <div className="shrink-0 rounded-rl-md border border-emergency-red bg-emergency-red-surface px-gutter-lg py-gutter-sm text-center">
                        <span className="block font-label text-label-sm text-on-emergency-red-surface">
                          BLOOD
                        </span>
                        <span className="font-headline text-headline-md tabular-nums text-on-emergency-red-surface">
                          {activeIncident.bloodGroup}
                        </span>
                      </div>
                    </div>

                    {/* Destination Hospital & ETA */}
                    <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline py-2">
                      <div className="flex items-center gap-gutter-sm">
                        <Building2 className="h-5 w-5 text-status-info" aria-hidden="true" />
                        <span className="font-title text-title-md text-light-on-surface">
                          {activeIncident.targetHospital?.name || 'Target Hospital'}
                        </span>
                      </div>
                      <span className="rounded-rl-btn bg-status-moderate-surface px-2.5 py-1 font-mono text-mono-md tabular-nums text-on-status-moderate-surface">
                        ETA: {formatEta(etaSeconds)}
                      </span>
                    </div>

                    {activeIncident.routingReason && (
                      <div className="rounded-rl-btn bg-light-primary-container px-3 py-2 font-body text-body-md text-light-on-primary-container">
                        {activeIncident.routingReason}
                      </div>
                    )}

                    {/* Vehicle Protection & Biomechanics */}
                    <VehicleTelemetryStrip telemetry={activeIncident.telemetry} />

                    {/* Road GPS Live Button */}
                    <div className="flex flex-col items-center gap-1.5">
                      <motion.button
                        type="button"
                        onClick={handleAcceptAndStart}
                        whileHover={{ y: -2, scale: 1.01 }}
                        whileTap={{ scale: 0.96 }}
                        transition={SPRING_TACTILE}
                        className={`inline-flex w-full items-center justify-center gap-gutter-sm rounded-rl-btn px-gutter-lg py-3 font-label text-label-lg text-light-on-primary transition-colors ${
                          simulating ? 'bg-operational-teal' : 'bg-light-primary'
                        }`}
                      >
                        {simulating ? (
                          <>
                            <Navigation className="h-[18px] w-[18px] animate-bounce" aria-hidden="true" />
                            <span>
                              Road GPS Live (
                              {simPhase === 'TO_HOSPITAL' ? 'To Hospital' : 'To Crash Site'})
                            </span>
                          </>
                        ) : (
                          <>
                            <Play className="h-[18px] w-[18px] fill-current" aria-hidden="true" />
                            <span>Accept &amp; Start Route</span>
                          </>
                        )}
                      </motion.button>
                      <span className="inline-flex items-center gap-1 font-mono text-mono-sm text-on-operational-teal-surface">
                        <RouteIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        {usingFallbackRoute
                          ? 'Straight-line fallback active (OSRM offline)'
                          : 'OSRM road-snapped navigation active'}
                      </span>
                    </div>
                  </motion.section>

                  <motion.div variants={fadeUpItem}>
                    <Iso17840RescueSheet telemetry={activeIncident.telemetry} />
                  </motion.div>
                </div>

                {/* Right Column: ACS 2021 Field Triage Engine, Handover Actions & Live Map */}
                <div className="flex flex-col gap-gutter-lg lg:col-span-6">
                  <motion.div variants={fadeUpItem}>
                    <TriagePanel
                      triageNotes={activeIncident.triageNotes || []}
                      severity={activeIncident.severity}
                      onToggleTag={handleToggleTriageTag}
                      onToggleRedCriterion={handleToggleRedCriterion}
                      onChangeSeverity={handleSeverityChange}
                    />
                  </motion.div>

                  {/* Handover Actions */}
                  <motion.div
                    variants={fadeUpItem}
                    className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2"
                  >
                    <motion.button
                      type="button"
                      onClick={handlePickedUp}
                      disabled={statusBusy || activeIncident.status === 'PICKED_UP'}
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.96 }}
                      transition={SPRING_TACTILE}
                      className="inline-flex items-center justify-center gap-gutter-sm rounded-rl-btn border border-status-moderate bg-status-moderate-surface px-gutter-md py-3 font-label text-label-lg text-on-status-moderate-surface transition-opacity hover:opacity-90 disabled:opacity-70"
                    >
                      <UserCheck className="h-[18px] w-[18px]" aria-hidden="true" />
                      <span>
                        {activeIncident.status === 'PICKED_UP'
                          ? 'Picked Up ✓'
                          : 'Patient Picked Up'}
                      </span>
                    </motion.button>

                    <motion.button
                      type="button"
                      onClick={handleDelivered}
                      disabled={statusBusy}
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.96 }}
                      transition={SPRING_TACTILE}
                      className="inline-flex items-center justify-center gap-gutter-sm rounded-rl-btn border border-operational-teal bg-operational-teal-surface px-gutter-md py-3 font-label text-label-lg text-on-operational-teal-surface transition-opacity hover:opacity-90 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-[18px] w-[18px]" aria-hidden="true" />
                      <span>Delivered to Hospital</span>
                    </motion.button>
                  </motion.div>

                  {/* Live OpenStreetMap / OSRM Route Map */}
                  {activeIncident.location?.coordinates && (
                    <motion.section
                      variants={fadeUpItem}
                      aria-label="Live OSRM Navigation Map"
                      className="card-elevated-shadow overflow-hidden rounded-rl-lg border border-light-outline bg-light-surface-card"
                    >
                      <div className="relative h-64 w-full overflow-hidden">
                        <LiveMap
                          hospitals={
                            activeIncident.targetHospital ? [activeIncident.targetHospital] : []
                          }
                          ambulances={liveAmbulanceMarker}
                          incidents={[activeIncident]}
                          routeSegments={routeSegments}
                          center={ambLatLng}
                          followCenter={ambLatLng}
                          zoom={13}
                          zoomControl={false}
                        />
                        <div className="card-elevated-shadow pointer-events-none absolute left-3 top-3 z-[400] rounded-rl-btn border border-light-outline bg-light-surface-card/95 px-2.5 py-1 backdrop-blur">
                          <span className="font-mono text-mono-sm text-light-on-surface">
                            OSRM · Live Corridor
                          </span>
                        </div>
                      </div>
                    </motion.section>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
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
    </div>
  );
}
