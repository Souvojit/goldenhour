import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  Building2,
  Car,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  Filter,
  HeartPulse,
  MapPin,
  MessageSquareWarning,
  Navigation,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  User,
  WifiOff,
} from 'lucide-react';
import BystanderForm from '../components/BystanderForm';
import CountdownOverlay from '../components/CountdownOverlay';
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
  DEMO_CRASH_SITES,
  distanceMeters,
  estimateEtaSeconds,
  fetchRoadRoute,
  formatEta,
  toLatLng,
} from '../lib/geo';
import { playCountdownBeep, playDispatchAlert } from '../lib/sound';

const STORAGE_MED_KEY = 'goldenhour_medical_id';
const STORAGE_INCIDENT_KEY = 'goldenhour_victim_incident_id';
const STORAGE_OFFLINE_QUEUE_KEY = 'goldenhour_offline_sos_queue';

const DEFAULT_MEDICAL_ID = {
  victimName: 'Aarav Chatterjee',
  bloodGroup: 'O-',
  emergencyContact: '+91 98300 41290',
};

const BLOOD_GROUPS = ['O-', 'O+', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];

const VEHICLE_PROFILES = [
  { id: 'ICE', label: 'ICE Car' },
  { id: 'EV', label: 'EV Car' },
  { id: 'TWO_WHEELER', label: '2-Wheeler' },
];

const INTAKE_SOURCES = [
  { id: 'SMARTPHONE_SENSOR', label: 'Smartphone' },
  { id: 'BYSTANDER_WEB', label: 'Bystander' },
  { id: 'V_NODE_IOT_SIM', label: 'V-Node Pod' },
];

const FALLBACK_HOSPITALS_PREVIEW = [
  { _id: 'fallback-hdh', name: 'Howrah District Hospital', distKm: '3.2', icuBedsAvailable: 4 },
  { _id: 'fallback-mckv', name: 'MCKV Medical Centre', distKm: '4.2', icuBedsAvailable: 7 },
  {
    _id: 'fallback-wbh',
    name: 'West Bank Hospital & NH Narayana',
    distKm: '4.3',
    icuBedsAvailable: 4,
  },
];

export default function VictimPage() {
  const [reportMode, setReportMode] = useState('SELF');
  const [intakeSource, setIntakeSource] = useState('SMARTPHONE_SENSOR');
  const [propulsionType, setPropulsionType] = useState('ICE');
  const [restraintUsed, setRestraintUsed] = useState(true);
  const [pillionPresent, setPillionPresent] = useState(false);
  const [filterProofVisible, setFilterProofVisible] = useState(false);
  const [dedupNotice, setDedupNotice] = useState(null);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [medicalId, setMedicalId] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_MED_KEY);
      return saved ? { ...DEFAULT_MEDICAL_ID, ...JSON.parse(saved) } : DEFAULT_MEDICAL_ID;
    } catch {
      return DEFAULT_MEDICAL_ID;
    }
  });
  const [editingId, setEditingId] = useState(false);

  const [bystanderTags, setBystanderTags] = useState([]);
  const [bystanderNote, setBystanderNote] = useState('');

  const [selectedSiteId, setSelectedSiteId] = useState('auto-location');
  const [customCoords, setCustomCoords] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('');

  const [motionEnabled, setMotionEnabled] = useState(false);
  const [accelMagnitude, setAccelMagnitude] = useState(0);
  const [motionError, setMotionError] = useState('');

  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [queuedSosList, setQueuedSosList] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_OFFLINE_QUEUE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [retryingQueue, setRetryingQueue] = useState(false);

  const [countdown, setCountdown] = useState(null);
  const [triggering, setTriggering] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [incident, setIncident] = useState(null);
  const [ambulanceCoords, setAmbulanceCoords] = useState(null);
  const [liveEtaSeconds, setLiveEtaSeconds] = useState(null);
  const [reassignmentAlert, setReassignmentAlert] = useState(null);
  const [roadRouteToScene, setRoadRouteToScene] = useState([]);
  const [roadRouteToHospital, setRoadRouteToHospital] = useState([]);

  const countdownTimerRef = useRef(null);
  const incidentRef = useRef(null);
  incidentRef.current = incident;

  const { hospitals, center, locationLabel, hospitalSource, connected, refreshState } =
    useGoldenHourSocket({
      onStateSynced: (state) => {
        if (
          state?.hospitalSource === 'openstreetmap' &&
          Array.isArray(state?.center) &&
          state.center.length === 2
        ) {
          setCustomCoords((prev) => prev || state.center);
          setGpsStatus((prev) => prev || `Auto-detected: ${state.locationLabel}`);
        }
        const savedId = localStorage.getItem(STORAGE_INCIDENT_KEY);
        if (!savedId) return;
        const match = (state.incidents || []).find((i) => i._id === savedId);
        if (match) {
          setIncident(match);
          if (match.assignedAmbulance?.location?.coordinates) {
            const ambCoords = match.assignedAmbulance.location.coordinates;
            setAmbulanceCoords(ambCoords);
            setLiveEtaSeconds(
              estimateEtaSeconds(distanceMeters(ambCoords, match.location.coordinates))
            );
          }
        } else {
          localStorage.removeItem(STORAGE_INCIDENT_KEY);
        }
      },
      onAmbulanceLocation: (payload) => {
        const current = incidentRef.current;
        if (!current) return;
        const assignedId = current.assignedAmbulance?._id || current.assignedAmbulance;
        if (payload.ambulanceId !== assignedId) return;

        const newCoords = [payload.lng, payload.lat];
        setAmbulanceCoords(newCoords);

        if (payload.etaSeconds != null) {
          setLiveEtaSeconds(payload.etaSeconds);
        } else {
          const target =
            current.status === 'PICKED_UP'
              ? current.targetHospital?.location?.coordinates
              : current.location?.coordinates;
          if (target) {
            setLiveEtaSeconds(estimateEtaSeconds(distanceMeters(newCoords, target)));
          }
        }
      },
      onTriageUpdated: (updated) => {
        if (incidentRef.current && updated._id === incidentRef.current._id) {
          setIncident(updated);
        }
      },
      onIncidentStatusUpdated: ({ incident: updated }) => {
        if (incidentRef.current && updated?._id === incidentRef.current._id) {
          setIncident(updated);
          if (updated.status === 'DELIVERED') {
            setLiveEtaSeconds(0);
            localStorage.removeItem(STORAGE_INCIDENT_KEY);
          }
        }
      },
      onHospitalReassigned: (payload) => {
        if (!incidentRef.current || payload.incidentId !== incidentRef.current._id) return;
        playDispatchAlert();
        setIncident(payload.incident);
        setReassignmentAlert({
          oldHospitalName: payload.oldHospitalName,
          newHospitalName: payload.newHospital?.name,
          reason: payload.reason || 'ICU capacity reached',
        });
      },
      onHospitalsSynced: (state) => {
        if (Array.isArray(state?.center) && state.center.length === 2) {
          setCustomCoords(state.center);
          setSelectedSiteId('auto-location');
          setGpsStatus(
            state.fallback
              ? `Locked: ${state.center[1].toFixed(4)}, ${state.center[0].toFixed(4)}`
              : `Synced ${state.hospitals?.length || 0} nearby hospitals (${
                  state.locationLabel || 'Your Location'
                })`
          );
        }
      },
      onReset: () => {
        clearTimeout(countdownTimerRef.current);
        setCountdown(null);
        setIncident(null);
        setAmbulanceCoords(null);
        setLiveEtaSeconds(null);
        setReassignmentAlert(null);
        setDedupNotice(null);
        setFilterProofVisible(false);
        setRoadRouteToScene([]);
        setRoadRouteToHospital([]);
        localStorage.removeItem(STORAGE_INCIDENT_KEY);
      },
      onIncidentCorroborated: (payload) => {
        const updated = payload?.incident || payload;
        if (incidentRef.current && updated?._id === incidentRef.current._id) {
          setIncident(updated);
          setDedupNotice({
            count: updated.corroborationCount || 1,
            sources: updated.sources || [],
          });
        }
      },
    });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_MED_KEY, JSON.stringify(medicalId));
    } catch {
      // Ignore storage error
    }
  }, [medicalId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_OFFLINE_QUEUE_KEY, JSON.stringify(queuedSosList));
    } catch {
      // Ignore storage error
    }
  }, [queuedSosList]);

  const getActiveCrashCoords = useCallback(() => {
    if (customCoords) return customCoords;
    if (selectedSiteId === 'auto-location') {
      return hospitalSource === 'openstreetmap' ? center : DEMO_CRASH_SITES[0].coordinates;
    }
    const site = DEMO_CRASH_SITES.find((s) => s.id === selectedSiteId) || DEMO_CRASH_SITES[0];
    return site.coordinates;
  }, [center, customCoords, hospitalSource, selectedSiteId]);

  const buildSosPayload = useCallback(() => {
    const coords = getActiveCrashCoords();
    const isBystander = reportMode === 'BYSTANDER';
    const severity = isBystander
      ? bystanderTags.includes('Heavy Bleeding') || bystanderTags.includes('Trapped Inside')
        ? 'CRITICAL'
        : 'MODERATE'
      : 'CRITICAL';

    const deltaV = severity === 'CRITICAL' ? 54 : 28;
    const asi = severity === 'CRITICAL' ? 2.25 : 1.35;
    const asiGrade = severity === 'CRITICAL' ? 'Class C - Severe' : 'Class B - Moderate';
    const pdof = propulsionType === 'TWO_WHEELER' ? 'NEARSIDE_LATERAL' : 'FRONT';
    const isTwoWheeler = propulsionType === 'TWO_WHEELER';
    const occupantCount = isTwoWheeler && pillionPresent ? 2 : 1;

    const telemetry = {
      deltaV,
      asi,
      asiGrade,
      pdof,
      rolloverDetected: false,
      restraintUsed,
      propulsionType,
      evThermalAlert: propulsionType === 'EV' && deltaV >= 35,
      hic15: isTwoWheeler ? (restraintUsed ? 310 : 740) : restraintUsed ? 240 : 520,
      rotationalAccelRadS2: isTwoWheeler
        ? restraintUsed
          ? 4200
          : 13800
        : restraintUsed
        ? 2800
        : 6900,
      occupantCount,
    };

    const resolvedIntakeSource =
      isBystander && intakeSource === 'SMARTPHONE_SENSOR' ? 'BYSTANDER_WEB' : intakeSource;
    const triggeredAt = new Date().toISOString();

    if (isBystander) {
      return {
        victimName: 'Crash Victim (Bystander Report)',
        bloodGroup: 'Unknown',
        emergencyContact: medicalId.emergencyContact || '112',
        coordinates: coords,
        severity,
        triageNotes: bystanderTags,
        reportedBy: 'BYSTANDER',
        intakeSource: resolvedIntakeSource,
        bystanderNote: bystanderNote.trim(),
        telemetry,
        triggeredAt,
      };
    }

    return {
      victimName: medicalId.victimName,
      bloodGroup: medicalId.bloodGroup,
      emergencyContact: medicalId.emergencyContact,
      coordinates: coords,
      severity: 'CRITICAL',
      triageNotes: [],
      reportedBy: 'SELF',
      intakeSource: resolvedIntakeSource,
      bystanderNote: '',
      telemetry,
      triggeredAt,
    };
  }, [
    bystanderNote,
    bystanderTags,
    getActiveCrashCoords,
    intakeSource,
    medicalId,
    pillionPresent,
    propulsionType,
    reportMode,
    restraintUsed,
  ]);

  const applyDispatchedResponse = useCallback((response) => {
    setIncident(response.incident);
    setReassignmentAlert(null);
    if (response.deduplicated) {
      setDedupNotice({
        count: response.incident.corroborationCount || 2,
        sources: response.incident.sources || [],
      });
    } else {
      setDedupNotice(null);
    }
    localStorage.setItem(STORAGE_INCIDENT_KEY, response.incident._id);
    if (response.incident?.assignedAmbulance?.location?.coordinates) {
      setAmbulanceCoords(response.incident.assignedAmbulance.location.coordinates);
    } else if (response.ambulance?.location?.coordinates) {
      setAmbulanceCoords(response.ambulance.location.coordinates);
    }
    if (response.etaToSceneSeconds != null) {
      setLiveEtaSeconds(response.etaToSceneSeconds);
    }
  }, []);

  const flushOfflineQueue = useCallback(async () => {
    if (retryingQueue || queuedSosList.length === 0) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    setRetryingQueue(true);
    const remaining = [];
    let lastDispatched = null;

    for (const item of queuedSosList) {
      try {
        lastDispatched = await api.triggerSos(item);
      } catch {
        remaining.push(item);
      }
    }

    setQueuedSosList(remaining);
    if (lastDispatched) {
      setErrorMsg('');
      applyDispatchedResponse(lastDispatched);
    }
    setRetryingQueue(false);
  }, [applyDispatchedResponse, queuedSosList, retryingQueue]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      flushOfflineQueue();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushOfflineQueue]);

  const fireSosDispatch = useCallback(async () => {
    if (triggering) return;
    clearTimeout(countdownTimerRef.current);
    countdownTimerRef.current = null;
    setCountdown(null);
    setTriggering(true);
    setErrorMsg('');

    const payload = buildSosPayload();

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setQueuedSosList((prev) => [...prev, { ...payload, queuedAt: new Date().toISOString() }]);
      setErrorMsg('Offline detected: SOS queued locally. Use Offline SMS Fallback below.');
      setTriggering(false);
      return;
    }

    try {
      const response = await api.triggerSos(payload);
      applyDispatchedResponse(response);
    } catch (err) {
      setQueuedSosList((prev) => [...prev, { ...payload, queuedAt: new Date().toISOString() }]);
      setErrorMsg(
        `${err.message || 'Network unreachable'} — SOS queued for auto-retry. Use Offline SMS Fallback below.`
      );
    } finally {
      setTriggering(false);
    }
  }, [applyDispatchedResponse, buildSosPayload, triggering]);

  const startCountdown = useCallback(() => {
    if (countdown !== null || incidentRef.current) return;
    setErrorMsg('');
    if (reportMode === 'BYSTANDER') {
      fireSosDispatch();
      return;
    }
    setCountdown(15);
    playCountdownBeep(true);
  }, [countdown, fireSosDispatch, reportMode]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      fireSosDispatch();
      return;
    }
    countdownTimerRef.current = setTimeout(() => {
      const next = countdown - 1;
      setCountdown(next);
      if (next > 0) playCountdownBeep(next <= 5);
    }, 1000);
    return () => clearTimeout(countdownTimerRef.current);
  }, [countdown, fireSosDispatch]);

  const toggleMotionSensor = async () => {
    setMotionError('');
    if (motionEnabled) {
      setMotionEnabled(false);
      setAccelMagnitude(0);
      return;
    }
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setMotionError('DeviceMotionEvent is not supported on this browser.');
      return;
    }
    try {
      if (typeof window.DeviceMotionEvent.requestPermission === 'function') {
        const permission = await window.DeviceMotionEvent.requestPermission();
        if (permission !== 'granted') {
          setMotionError('Motion sensor permission denied.');
          return;
        }
      }
      setMotionEnabled(true);
    } catch (err) {
      setMotionError(err.message || 'Could not enable motion sensor.');
    }
  };

  useEffect(() => {
    if (!motionEnabled) return;
    const handleMotion = (event) => {
      const acc = event.accelerationIncludingGravity || event.acceleration;
      if (!acc) return;
      const mag = Math.sqrt((acc.x || 0) ** 2 + (acc.y || 0) ** 2 + (acc.z || 0) ** 2);
      setAccelMagnitude(Number(mag.toFixed(1)));
      if (mag > 25 && countdown === null && !incidentRef.current) {
        startCountdown();
      }
    };
    window.addEventListener('devicemotion', handleMotion);
    return () => window.removeEventListener('devicemotion', handleMotion);
  }, [motionEnabled, countdown, startCountdown]);

  const ambOriginKey = incident?.assignedAmbulance?.location?.coordinates?.join(',') || '';
  const crashKey = incident?.location?.coordinates?.join(',') || '';
  const targetHospitalKey = incident?.targetHospital?.location?.coordinates?.join(',') || '';

  useEffect(() => {
    if (!incident) {
      setRoadRouteToScene([]);
      setRoadRouteToHospital([]);
      return;
    }

    let cancelled = false;
    const crashPos = toLatLng(incident.location.coordinates);
    const currentAmbCoords = ambulanceCoords || incident.assignedAmbulance?.location?.coordinates;
    const ambPos = currentAmbCoords ? toLatLng(currentAmbCoords) : null;
    const hospPos = incident.targetHospital?.location?.coordinates
      ? toLatLng(incident.targetHospital.location.coordinates)
      : null;

    if (ambPos && incident.status !== 'PICKED_UP') {
      fetchRoadRoute(ambPos, crashPos).then((res) => {
        if (!cancelled) setRoadRouteToScene(res.coordinates);
      });
    } else {
      setRoadRouteToScene([]);
    }

    if (hospPos) {
      const legStart = incident.status === 'PICKED_UP' && ambPos ? ambPos : crashPos;
      fetchRoadRoute(legStart, hospPos).then((res) => {
        if (!cancelled) setRoadRouteToHospital(res.coordinates);
      });
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incident?._id, incident?.status, ambOriginKey, crashKey, targetHospitalKey]);

  const useBrowserGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation unavailable on this device.');
      return;
    }
    setGpsStatus('Acquiring GPS fix & syncing nearby hospitals...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = [pos.coords.longitude, pos.coords.latitude];
        setCustomCoords(coords);
        try {
          const synced = await api.syncNearbyHospitals({
            coordinates: coords,
            radiusMeters: 8000,
            limit: 8,
          });
          setGpsStatus(
            synced.fallback
              ? `Locked: ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`
              : `Locked & synced ${synced.hospitals.length} nearby hospitals`
          );
        } catch {
          setGpsStatus(
            `Locked: ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`
          );
        }
      },
      () => {
        setGpsStatus('GPS permission denied — using demo Howrah coordinates.');
        setCustomCoords(null);
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleResetDemo = async () => {
    setResettingDemo(true);
    clearTimeout(countdownTimerRef.current);
    setCountdown(null);
    setFilterProofVisible(false);
    setErrorMsg('');
    try {
      await api.resetDemo({ preserveLocation: true });
      await refreshState();
    } catch {
      // Offline mode: reset local view cleanly
    } finally {
      setIncident(null);
      setAmbulanceCoords(null);
      setLiveEtaSeconds(null);
      setReassignmentAlert(null);
      setDedupNotice(null);
      localStorage.removeItem(STORAGE_INCIDENT_KEY);
      setResettingDemo(false);
    }
  };

  const resetVictimView = () => {
    setIncident(null);
    setAmbulanceCoords(null);
    setLiveEtaSeconds(null);
    setReassignmentAlert(null);
    setErrorMsg('');
    localStorage.removeItem(STORAGE_INCIDENT_KEY);
  };

  const activeCrashCoords = getActiveCrashCoords();
  const coordLabel = `${activeCrashCoords[1].toFixed(4)}, ${activeCrashCoords[0].toFixed(4)}`;

  const nearestHospitalsPreview = useMemo(() => {
    if (hospitals.length > 0) {
      return [...hospitals]
        .filter((h) => h.location?.coordinates)
        .map((h) => ({
          _id: h._id,
          name: h.name,
          distKm: (distanceMeters(activeCrashCoords, h.location.coordinates) / 1000).toFixed(1),
          icuBedsAvailable: h.icuBedsAvailable ?? 0,
        }))
        .sort((a, b) => Number(a.distKm) - Number(b.distKm))
        .slice(0, 3);
    }
    return FALLBACK_HOSPITALS_PREVIEW;
  }, [activeCrashCoords, hospitals]);

  const smsBody = encodeURIComponent(
    `[RESCUE LIFE SOS] ${
      reportMode === 'BYSTANDER' ? 'Bystander Crash Report.' : `Victim: ${medicalId.victimName}.`
    } Blood: ${reportMode === 'BYSTANDER' ? 'Unknown' : medicalId.bloodGroup}. GPS: ${activeCrashCoords[1].toFixed(
      5
    )},${activeCrashCoords[0].toFixed(5)}. ${
      bystanderTags.length > 0 ? `Tags: ${bystanderTags.join(', ')}. ` : ''
    }Need immediate ambulance.`
  );
  const smsUri = `sms:112?body=${smsBody}`;
  const showOfflineFallback = !isOnline || queuedSosList.length > 0;

  const ambLatLng = ambulanceCoords ? toLatLng(ambulanceCoords) : null;
  const crashLatLng = incident ? toLatLng(incident.location.coordinates) : null;

  const liveAmbulanceMarker = useMemo(() => {
    if (!incident?.assignedAmbulance) return [];
    const amb = incident.assignedAmbulance;
    return [
      {
        ...amb,
        status: incident.status === 'DELIVERED' ? 'AVAILABLE' : 'EN_ROUTE',
        location: {
          type: 'Point',
          coordinates: ambulanceCoords || amb.location?.coordinates,
        },
      },
    ];
  }, [ambulanceCoords, incident]);

  const routeSegments = useMemo(() => {
    const segments = [];
    if (roadRouteToScene.length >= 2 && incident?.status !== 'PICKED_UP') {
      segments.push({
        id: 'victim-to-scene',
        positions: roadRouteToScene,
        color: '#E5484D',
        weight: 4,
      });
    }
    if (roadRouteToHospital.length >= 2) {
      segments.push({
        id: 'victim-to-hospital',
        positions: roadRouteToHospital,
        color: incident?.status === 'PICKED_UP' ? '#EA580C' : '#0D9488',
        weight: 4,
        dashArray: incident?.status === 'PICKED_UP' ? undefined : '7 6',
      });
    }
    return segments;
  }, [incident?.status, roadRouteToHospital, roadRouteToScene]);

  const activeMode = incident ? incident.reportedBy || reportMode : reportMode;

  return (
    <div className="flex min-h-screen flex-col bg-light-surface text-light-on-surface">
      <CommandBar
        connected={connected}
        resetting={resettingDemo}
        onReset={handleResetDemo}
      />

      <CountdownOverlay
        countdown={countdown}
        bloodGroup={medicalId.bloodGroup}
        onCancel={() => {
          clearTimeout(countdownTimerRef.current);
          setCountdown(null);
        }}
        onSendNow={fireSosDispatch}
      />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-gutter-lg px-page-margin py-gutter-xl">
        {/* Page Header + Mode Segmented Switcher */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: EASE_CLINICAL }}
          className="flex flex-wrap items-center justify-between gap-gutter-md"
        >
          <div>
            <h1 className="font-headline text-headline-lg text-light-on-surface">
              Victim &amp; Bystander SOS
            </h1>
            <p className="mt-1 font-body text-body-md text-light-on-surface-muted">
              Automated 3-gate crash detection, cached Medical ID, and offline 112 SMS fallback.
            </p>
          </div>

          {!incident && (
            <div
              role="tablist"
              aria-label="Reporting Mode"
              className="card-elevated-shadow inline-flex items-center rounded-rl-btn border border-light-outline bg-light-surface-card p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={reportMode === 'SELF'}
                onClick={() => setReportMode('SELF')}
                className={`relative inline-flex items-center gap-1.5 rounded-lg px-4 py-2 font-label text-label-sm transition-colors duration-state-change ${
                  reportMode === 'SELF'
                    ? 'text-light-on-primary'
                    : 'text-light-on-surface-muted hover:text-light-on-surface'
                }`}
              >
                {reportMode === 'SELF' && (
                  <motion.span
                    layoutId="victim-mode-pill"
                    transition={SPRING_TACTILE}
                    className="absolute inset-0 rounded-lg bg-light-primary shadow-sm"
                  />
                )}
                <User className="relative z-10 h-4 w-4" aria-hidden="true" />
                <span className="relative z-10">My Vehicle / Self</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={reportMode === 'BYSTANDER'}
                onClick={() => setReportMode('BYSTANDER')}
                className={`relative inline-flex items-center gap-1.5 rounded-lg px-4 py-2 font-label text-label-sm transition-colors duration-state-change ${
                  reportMode === 'BYSTANDER'
                    ? 'text-light-on-primary'
                    : 'text-light-on-surface-muted hover:text-light-on-surface'
                }`}
              >
                {reportMode === 'BYSTANDER' && (
                  <motion.span
                    layoutId="victim-mode-pill"
                    transition={SPRING_TACTILE}
                    className="absolute inset-0 rounded-lg bg-light-primary shadow-sm"
                  />
                )}
                <Eye className="relative z-10 h-4 w-4" aria-hidden="true" />
                <span className="relative z-10">Report Crash (Bystander)</span>
              </button>
            </div>
          )}
        </motion.div>

        {/* Bystander Sec. 134A Notice */}
        <AnimatePresence initial={false}>
          {activeMode === 'BYSTANDER' && (
            <motion.div
              key="bystander-sec134a"
              variants={slideDownBanner}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="flex items-center gap-gutter-md rounded-rl-lg border border-operational-teal bg-operational-teal-surface p-gutter-md"
            >
              <ShieldCheck
                className="h-6 w-6 shrink-0 text-on-operational-teal-surface"
                aria-hidden="true"
              />
              <p className="font-body text-body-md text-on-operational-teal-surface">
                <strong>Good Samaritan Protection (Sec. 134A):</strong> Bystander reports are
                anonymous and protected under the Motor Vehicles Amendment Act.
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Inline Error Alert */}
        <AnimatePresence initial={false}>
          {errorMsg && (
            <motion.div
              key="error-banner"
              variants={slideDownBanner}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="flex items-center gap-gutter-sm rounded-rl-md border border-emergency-red/50 bg-status-critical-surface px-gutter-md py-3 font-body text-body-md text-on-emergency-red-surface"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Pre-Dispatch Two-Column Workspace OR Live Active Incident Tracking */}
        <AnimatePresence mode="wait">
          {!incident ? (
            <motion.div
              key="pre-dispatch-grid"
              variants={staggerContainer(0.06, 0.04)}
              initial="hidden"
              animate="visible"
              exit={{ opacity: 0, y: -12, transition: { duration: 0.22 } }}
              className="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-12"
            >
              {/* Left Column: Offline Queue, Medical ID / Bystander Form, Location & Hospitals */}
              <div className="flex flex-col gap-gutter-lg lg:col-span-7">
                {/* Offline SOS Queue Banner */}
                <AnimatePresence initial={false}>
                  {showOfflineFallback && (
                    <motion.section
                      key="offline-queue-card"
                      variants={slideDownBanner}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      aria-labelledby="queue-heading"
                      className="card-elevated-shadow flex flex-col gap-gutter-md rounded-rl-lg border border-status-moderate bg-status-moderate-surface p-gutter-lg"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                        <div className="flex items-center gap-gutter-sm">
                          <WifiOff
                            className="h-5 w-5 text-on-status-moderate-surface"
                            aria-hidden="true"
                          />
                          <h2
                            id="queue-heading"
                            className="font-title text-title-md tabular-nums text-on-status-moderate-surface"
                          >
                            {!isOnline
                              ? 'OFFLINE MODE — NO DATA'
                              : `${queuedSosList.length} SOS QUEUED`}
                          </h2>
                        </div>
                        {isOnline && queuedSosList.length > 0 && (
                          <motion.button
                            type="button"
                            onClick={flushOfflineQueue}
                            disabled={retryingQueue}
                            whileHover={{ y: -1 }}
                            whileTap={{ scale: 0.96 }}
                            transition={SPRING_TACTILE}
                            className="inline-flex items-center gap-1.5 rounded-rl-btn border border-light-outline-strong bg-light-surface-card px-3 py-1.5 font-label text-label-sm text-light-on-surface transition-colors hover:bg-light-surface-muted disabled:opacity-60"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${retryingQueue ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                            <span>Retry Sync</span>
                          </motion.button>
                        )}
                      </div>

                      <p className="font-body text-body-md text-on-status-moderate-surface">
                        {queuedSosList.length > 0
                          ? 'SOS saved locally and will auto-send when data returns. Use SMS immediately:'
                          : 'Internet unavailable. Trigger SOS via SMS with your GPS coordinates:'}
                      </p>

                      <motion.a
                        href={smsUri}
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.98 }}
                        transition={SPRING_TACTILE}
                        className="inline-flex w-full items-center justify-center gap-gutter-sm rounded-rl-btn bg-light-primary px-gutter-lg py-3 font-label text-label-lg text-light-on-primary transition-opacity hover:opacity-95"
                      >
                        <MessageSquareWarning className="h-[18px] w-[18px]" aria-hidden="true" />
                        <span>Send Offline SMS Fallback (112)</span>
                      </motion.a>
                    </motion.section>
                  )}
                </AnimatePresence>

                {/* Emergency Medical ID OR Bystander Form */}
                <motion.div variants={fadeUpItem}>
                  <AnimatePresence mode="wait">
                    {reportMode === 'SELF' ? (
                      <motion.section
                        key="medical-id-card"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.28, ease: EASE_CLINICAL }}
                        aria-labelledby="medical-id-heading"
                        className="card-elevated-shadow rounded-rl-lg border border-light-outline bg-light-surface-card p-gutter-lg"
                      >
                        <header className="mb-gutter-md flex items-center justify-between gap-gutter-sm">
                          <div className="flex items-center gap-gutter-sm">
                            <HeartPulse
                              className="h-5 w-5 text-emergency-red"
                              aria-hidden="true"
                            />
                            <h2
                              id="medical-id-heading"
                              className="font-title text-title-lg text-light-on-surface"
                            >
                              Emergency Medical ID
                            </h2>
                          </div>
                          <motion.button
                            type="button"
                            onClick={() => setEditingId((v) => !v)}
                            whileHover={{ y: -1 }}
                            whileTap={{ scale: 0.96 }}
                            transition={SPRING_TACTILE}
                            className="inline-flex items-center gap-1 rounded-rl-btn border border-light-outline-strong bg-light-surface px-3 py-1.5 font-label text-label-sm text-light-on-surface transition-colors hover:bg-light-surface-muted"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{editingId ? 'Done' : 'Edit'}</span>
                          </motion.button>
                        </header>

                        <AnimatePresence mode="wait">
                          {editingId ? (
                            <motion.div
                              key="med-edit"
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -6 }}
                              transition={{ duration: 0.22, ease: EASE_CLINICAL }}
                              className="space-y-3"
                            >
                              <div>
                                <label className="font-label text-label-sm text-light-on-surface-muted">
                                  Full Name
                                </label>
                                <input
                                  type="text"
                                  value={medicalId.victimName}
                                  onChange={(e) =>
                                    setMedicalId({ ...medicalId, victimName: e.target.value })
                                  }
                                  className="mt-1 w-full rounded-rl-btn border border-light-outline-strong bg-light-surface px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                                />
                              </div>
                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <label className="font-label text-label-sm text-light-on-surface-muted">
                                    Blood Group
                                  </label>
                                  <select
                                    value={medicalId.bloodGroup}
                                    onChange={(e) =>
                                      setMedicalId({ ...medicalId, bloodGroup: e.target.value })
                                    }
                                    className="mt-1 w-full rounded-rl-btn border border-light-outline-strong bg-light-surface px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                                  >
                                    {BLOOD_GROUPS.map((bg) => (
                                      <option key={bg} value={bg}>
                                        {bg}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="font-label text-label-sm text-light-on-surface-muted">
                                    ICE Contact
                                  </label>
                                  <input
                                    type="text"
                                    value={medicalId.emergencyContact}
                                    onChange={(e) =>
                                      setMedicalId({
                                        ...medicalId,
                                        emergencyContact: e.target.value,
                                      })
                                    }
                                    className="mt-1 w-full rounded-rl-btn border border-light-outline-strong bg-light-surface px-3 py-2 font-mono text-mono-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                                  />
                                </div>
                              </div>
                            </motion.div>
                          ) : (
                            <motion.div
                              key="med-view"
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -6 }}
                              transition={{ duration: 0.22, ease: EASE_CLINICAL }}
                              className="flex items-center justify-between gap-gutter-md rounded-rl-md border border-light-outline bg-light-surface p-gutter-md"
                            >
                              <div className="min-w-0">
                                <span className="block font-label text-label-sm text-light-on-surface-muted">
                                  PATIENT NAME
                                </span>
                                <p className="mt-0.5 truncate font-title text-title-lg text-light-on-surface">
                                  {medicalId.victimName}
                                </p>
                                <p className="mt-1 flex items-center gap-1.5 font-mono text-mono-md tabular-nums text-on-operational-teal-surface">
                                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                                  {medicalId.emergencyContact}
                                </p>
                              </div>

                              <div className="shrink-0 rounded-rl-md border border-emergency-red bg-emergency-red-surface px-gutter-lg py-gutter-sm text-center">
                                <span className="block font-label text-label-sm text-on-emergency-red-surface">
                                  BLOOD
                                </span>
                                <span className="font-headline text-headline-md tabular-nums text-on-emergency-red-surface">
                                  {medicalId.bloodGroup}
                                </span>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.section>
                    ) : (
                      <motion.div
                        key="bystander-form-card"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.28, ease: EASE_CLINICAL }}
                      >
                        <BystanderForm
                          selectedTags={bystanderTags}
                          onToggleTag={(tag) =>
                            setBystanderTags((prev) =>
                              prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                            )
                          }
                          note={bystanderNote}
                          onChangeNote={setBystanderNote}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>

                {/* Crash Location & Nearest Ready Hospitals */}
                <motion.section
                  variants={fadeUpItem}
                  aria-labelledby="location-heading"
                  className="card-elevated-shadow flex flex-col gap-gutter-md rounded-rl-lg border border-light-outline bg-light-surface-card p-gutter-lg"
                >
                  <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <div className="flex items-center gap-gutter-sm">
                      <MapPin className="h-5 w-5 text-emergency-red" aria-hidden="true" />
                      <h2
                        id="location-heading"
                        className="font-title text-title-lg text-light-on-surface"
                      >
                        Crash Location
                      </h2>
                    </div>
                    <motion.button
                      type="button"
                      onClick={useBrowserGps}
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.96 }}
                      transition={SPRING_TACTILE}
                      className="inline-flex items-center gap-1.5 rounded-rl-btn bg-light-primary-container px-3 py-1.5 font-label text-label-sm text-light-on-primary-container transition-opacity hover:opacity-90"
                    >
                      <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Use GPS</span>
                    </motion.button>
                  </header>

                  <div>
                    <label htmlFor="location-select" className="sr-only">
                      Crash Location
                    </label>
                    <select
                      id="location-select"
                      value={selectedSiteId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedSiteId(val);
                        if (val === 'auto-location') {
                          setCustomCoords(hospitalSource === 'openstreetmap' ? center : null);
                        } else {
                          setCustomCoords(null);
                          setGpsStatus('');
                        }
                      }}
                      className="w-full rounded-rl-btn border border-light-outline-strong bg-light-surface px-3 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                    >
                      <option value="auto-location">
                        Auto-Detected Running Location ({locationLabel} · {coordLabel})
                      </option>
                      {DEMO_CRASH_SITES.map((site) => (
                        <option key={site.id} value={site.id}>
                          {site.label} ({site.coordinates[1].toFixed(4)},{' '}
                          {site.coordinates[0].toFixed(4)})
                        </option>
                      ))}
                    </select>
                    <p className="mt-1.5 font-mono text-mono-sm tabular-nums text-light-on-surface-muted">
                      {gpsStatus || `Auto-detected: ${coordLabel}`}
                    </p>
                  </div>

                  <div className="border-t border-light-outline pt-gutter-sm">
                    <h3 className="mb-gutter-sm font-label text-label-sm text-light-on-surface-muted">
                      NEAREST READY HOSPITALS
                    </h3>
                    <ul className="divide-y divide-light-outline">
                      {nearestHospitalsPreview.map((h) => (
                        <li
                          key={h._id}
                          className="flex items-center justify-between gap-gutter-md py-2.5 transition-colors hover:bg-light-surface/60"
                        >
                          <span className="truncate font-title text-title-md text-light-on-surface">
                            {h.name}
                          </span>
                          <span className="shrink-0 font-mono text-mono-md tabular-nums text-on-operational-teal-surface">
                            {h.distKm} km · {h.icuBedsAvailable} ICU
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </motion.section>
              </div>

              {/* Right Column: Crash Detection, Vehicle Telemetry & SOS Trigger */}
              <div className="flex flex-col gap-gutter-lg lg:col-span-5">
                {/* Device Crash Detection Card */}
                <AnimatePresence initial={false}>
                  {reportMode === 'SELF' && (
                    <motion.section
                      key="crash-detection-card"
                      variants={fadeUpItem}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      aria-labelledby="crash-detect-heading"
                      className="card-elevated-shadow flex flex-col gap-3 rounded-rl-lg border border-light-outline bg-light-surface-card p-gutter-lg"
                    >
                      <div className="flex items-center justify-between gap-gutter-md">
                        <div className="flex items-center gap-gutter-md">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-rl-btn bg-status-moderate-surface text-on-status-moderate-surface">
                            <Smartphone className="h-5 w-5" aria-hidden="true" />
                          </div>
                          <div>
                            <h2
                              id="crash-detect-heading"
                              className="font-title text-title-md text-light-on-surface"
                            >
                              Device Crash Detection
                            </h2>
                            <p className="font-body text-body-md text-light-on-surface-muted">
                              Triggers SOS if impact &gt; 25 m/s²
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={motionEnabled}
                          aria-label="Toggle Device Crash Detection"
                          onClick={toggleMotionSensor}
                          className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                            motionEnabled ? 'bg-operational-teal' : 'bg-light-outline-strong'
                          }`}
                        >
                          <motion.span
                            layout
                            transition={SPRING_TACTILE}
                            className={`pointer-events-none inline-block h-6 w-6 rounded-full bg-light-surface-card shadow-sm ${
                              motionEnabled ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      <AnimatePresence initial={false}>
                        {motionEnabled && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.24, ease: EASE_CLINICAL }}
                            className="flex items-center justify-between overflow-hidden rounded-rl-btn border border-operational-teal/30 bg-operational-teal-surface px-3 py-2 text-xs"
                          >
                            <span className="flex items-center gap-1.5 font-label text-label-sm text-on-operational-teal-surface">
                              <Activity className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
                              Accelerometer Armed
                            </span>
                            <span className="font-mono text-mono-md tabular-nums text-on-operational-teal-surface">
                              {accelMagnitude} m/s²
                            </span>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {motionError && (
                        <p className="font-body text-xs text-status-high">{motionError}</p>
                      )}
                    </motion.section>
                  )}
                </AnimatePresence>

                {/* Vehicle Profile & Restraint Telemetry */}
                <motion.section
                  variants={fadeUpItem}
                  aria-labelledby="vehicle-heading"
                  className="card-elevated-shadow flex flex-col gap-gutter-md rounded-rl-lg border border-light-outline bg-light-surface-card p-gutter-lg"
                >
                  <header className="flex items-center gap-gutter-sm">
                    <Car className="h-5 w-5 text-status-info" aria-hidden="true" />
                    <h2
                      id="vehicle-heading"
                      className="font-title text-title-lg text-light-on-surface"
                    >
                      Vehicle Profile &amp; Restraint Telemetry
                    </h2>
                  </header>

                  {/* Vehicle Type Selector */}
                  <div className="grid grid-cols-3 gap-gutter-sm" role="group" aria-label="Vehicle Type">
                    {VEHICLE_PROFILES.map((vp) => {
                      const active = propulsionType === vp.id;
                      return (
                        <motion.button
                          key={vp.id}
                          type="button"
                          onClick={() => setPropulsionType(vp.id)}
                          whileHover={{ y: -1 }}
                          whileTap={{ scale: 0.96 }}
                          transition={SPRING_TACTILE}
                          className={`rounded-rl-btn border px-3 py-2 font-label text-label-sm transition-colors duration-state-change ${
                            active
                              ? 'border-light-primary bg-light-primary-container text-light-on-primary-container'
                              : 'border-light-outline-strong bg-light-surface-card text-light-on-surface-muted hover:bg-light-surface'
                          }`}
                        >
                          {vp.label}
                        </motion.button>
                      );
                    })}
                  </div>

                  {/* Seatbelt / Helmet Checkbox Row */}
                  <label className="flex cursor-pointer items-center justify-between gap-gutter-md rounded-rl-btn border border-light-outline bg-light-surface p-3 transition-colors hover:border-light-outline-strong">
                    <span className="font-title text-title-md text-light-on-surface">
                      Seatbelt / Helmet Fastened
                    </span>
                    <input
                      type="checkbox"
                      checked={restraintUsed}
                      onChange={(e) => setRestraintUsed(e.target.checked)}
                      className="h-5 w-5 rounded border-light-outline-strong text-operational-teal accent-operational-teal focus:ring-operational-teal"
                    />
                  </label>

                  <AnimatePresence initial={false}>
                    {propulsionType === 'TWO_WHEELER' && (
                      <motion.label
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.22, ease: EASE_CLINICAL }}
                        className="flex cursor-pointer items-center justify-between gap-gutter-md overflow-hidden rounded-rl-btn border border-status-moderate/60 bg-status-moderate-surface p-3"
                      >
                        <span className="font-label text-label-sm text-on-status-moderate-surface">
                          Pillion Rider Present (2 Occupants)
                        </span>
                        <input
                          type="checkbox"
                          checked={pillionPresent}
                          onChange={(e) => setPillionPresent(e.target.checked)}
                          className="h-4 w-4 accent-status-moderate"
                        />
                      </motion.label>
                    )}
                  </AnimatePresence>

                  {/* Telemetry Intake Source */}
                  <div>
                    <h3 className="mb-gutter-sm font-label text-label-sm text-light-on-surface-muted">
                      TELEMETRY INTAKE SOURCE (MULTI-SOURCE FUSION)
                    </h3>
                    <div
                      className="grid grid-cols-3 gap-gutter-sm"
                      role="group"
                      aria-label="Telemetry Intake Source"
                    >
                      {INTAKE_SOURCES.map((src) => {
                        const active = intakeSource === src.id;
                        return (
                          <motion.button
                            key={src.id}
                            type="button"
                            onClick={() => {
                              setIntakeSource(src.id);
                              if (src.id === 'BYSTANDER_WEB') {
                                setReportMode('BYSTANDER');
                              }
                            }}
                            whileHover={{ y: -1 }}
                            whileTap={{ scale: 0.96 }}
                            transition={SPRING_TACTILE}
                            className={`rounded-rl-btn border px-2.5 py-2 font-label text-label-sm transition-colors duration-state-change ${
                              active
                                ? 'border-operational-teal bg-operational-teal-surface text-on-operational-teal-surface'
                                : 'border-light-outline-strong bg-light-surface-card text-light-on-surface-muted hover:bg-light-surface'
                            }`}
                          >
                            {src.label}
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                </motion.section>

                {/* Primary SOS Trigger & 3-Gate False Alarm Test */}
                <motion.section
                  variants={fadeUpItem}
                  aria-label="Emergency Trigger Controls"
                  className="flex flex-col gap-gutter-md"
                >
                  <motion.button
                    type="button"
                    onClick={startCountdown}
                    disabled={triggering}
                    whileHover={{ y: -2, scale: 1.01 }}
                    whileTap={{ scale: 0.96 }}
                    transition={SPRING_TACTILE}
                    className="rl-sos-pulse flex w-full flex-col items-center justify-center gap-gutter-xs rounded-rl-lg bg-status-critical p-gutter-lg text-center text-light-on-primary transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-status-critical focus-visible:ring-offset-2 disabled:opacity-60"
                  >
                    <ShieldAlert className="h-9 w-9" aria-hidden="true" />
                    <span className="font-headline text-headline-md text-light-on-primary">
                      {triggering
                        ? 'Dispatching SOS...'
                        : reportMode === 'BYSTANDER'
                        ? 'Dispatch Help Now (Bystander)'
                        : 'Simulate Crash (Demo)'}
                    </span>
                    <span className="font-body text-body-md text-white/90">
                      {reportMode === 'BYSTANDER'
                        ? 'Skips countdown and alerts nearest ambulance immediately'
                        : 'Starts 15s emergency countdown & dispatches nearest unit'}
                    </span>
                  </motion.button>

                  <motion.button
                    type="button"
                    onClick={() => setFilterProofVisible((v) => !v)}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.97 }}
                    transition={SPRING_TACTILE}
                    className="inline-flex w-full items-center justify-center gap-gutter-sm rounded-rl-btn border border-operational-teal bg-operational-teal-surface px-gutter-md py-3 font-label text-label-lg text-on-operational-teal-surface transition-opacity hover:opacity-90"
                  >
                    <Filter className="h-[18px] w-[18px]" aria-hidden="true" />
                    <span>Simulate Pothole / Phone Drop (Test Filter)</span>
                  </motion.button>

                  {/* 3-Gate Physics Verification Panel */}
                  <AnimatePresence initial={false}>
                    {filterProofVisible && (
                      <motion.div
                        key="filter-proof-panel"
                        variants={slideDownBanner}
                        initial="hidden"
                        animate="visible"
                        exit="exit"
                        className="card-elevated-shadow rounded-rl-lg border border-operational-teal bg-light-surface-card p-gutter-md"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface">
                            3-Gate Physics Verification Panel
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-status-stable-surface px-2.5 py-0.5 font-label text-label-sm text-on-status-stable-surface">
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            NO SOS SENT
                          </span>
                        </div>

                        <div className="mt-3 space-y-1.5 rounded-rl-md border border-light-outline bg-light-surface p-3 font-mono text-mono-sm">
                          <div className="flex justify-between gap-2">
                            <span className="text-light-on-surface-muted">Gate 1 — Peak Shock:</span>
                            <span className="font-semibold text-on-status-moderate-surface">
                              31.0 g <span className="text-light-on-surface-muted">(&gt; 2.5g)</span>
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-light-on-surface-muted">
                              Gate 2 — Impact Duration:
                            </span>
                            <span className="font-semibold text-on-operational-teal-surface">
                              8 ms <span className="text-light-on-surface-muted">(&lt; 40 ms)</span>
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-light-on-surface-muted">
                              Gate 3 — 250 ms &Delta;v / ASI:
                            </span>
                            <span className="font-semibold text-on-operational-teal-surface">
                              2.4 km/h | 0.31 (Class A)
                            </span>
                          </div>
                        </div>

                        <div className="mt-3 rounded-rl-btn bg-status-stable-surface px-3 py-2 text-center font-label text-label-sm text-on-status-stable-surface">
                          FALSE ALARM REJECTED — Road Jolt / Drop Filtered
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.section>
              </div>
            </motion.div>
          ) : (
            /* Active Incident Live Tracking View (Light Command Design System) */
            <motion.div
              key="active-tracking-view"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.36, ease: EASE_CLINICAL }}
              className="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-12"
            >
              {/* Left Column: Status, Alerts, Unit & Hospital */}
              <div className="flex flex-col gap-gutter-md lg:col-span-5">
                <AnimatePresence initial={false}>
                  {dedupNotice && (
                    <motion.div
                      variants={slideDownBanner}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      className="rounded-rl-lg border border-operational-teal bg-operational-teal-surface p-gutter-md text-on-operational-teal-surface"
                    >
                      <div className="font-title text-title-md">
                        Duplicate SOS Suppressed · Corroborated (x{dedupNotice.count})
                      </div>
                      <p className="mt-1 font-body text-body-md">
                        Merged sources:{' '}
                        <span className="font-mono text-mono-sm font-semibold">
                          {(dedupNotice.sources || []).join(' + ')}
                        </span>
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>

                <AnimatePresence initial={false}>
                  {reassignmentAlert && (
                    <motion.div
                      variants={slideDownBanner}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      className="rounded-rl-lg border border-status-moderate bg-status-moderate-surface p-gutter-md text-on-status-moderate-surface"
                    >
                      <div className="font-title text-title-md">
                        Hospital Re-Routed ({reassignmentAlert.reason})
                      </div>
                      <p className="mt-1 font-body text-body-md">
                        <span className="line-through opacity-75">
                          {reassignmentAlert.oldHospitalName}
                        </span>{' '}
                        → <strong>{reassignmentAlert.newHospitalName}</strong>
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Primary Live Status & ETA Card */}
                <div
                  className={`card-elevated-shadow rounded-rl-lg border p-gutter-lg ${
                    incident.status === 'DELIVERED'
                      ? 'border-status-stable bg-status-stable-surface'
                      : incident.status === 'PICKED_UP'
                      ? 'border-status-moderate bg-status-moderate-surface'
                      : 'border-emergency-red bg-status-critical-surface'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-title text-title-md text-light-on-surface">
                      {incident.status === 'DELIVERED' ? (
                        <CheckCircle2 className="h-5 w-5 text-status-stable" aria-hidden="true" />
                      ) : (
                        <AlertTriangle
                          className="h-5 w-5 animate-pulse text-status-critical"
                          aria-hidden="true"
                        />
                      )}
                      {incident.status === 'ACTIVE' && 'Ambulance En Route to Scene'}
                      {incident.status === 'PICKED_UP' && 'Patient Picked Up — En Route'}
                      {incident.status === 'DELIVERED' && 'Arrived at Trauma Center'}
                    </span>
                    <span className="rounded-full bg-light-surface-card px-2.5 py-0.5 font-label text-label-sm text-on-emergency-red-surface shadow-sm">
                      {incident.severity}
                    </span>
                  </div>

                  <div className="mt-4 flex items-center justify-between rounded-rl-md border border-light-outline bg-light-surface-card px-4 py-3">
                    <div className="flex items-center gap-2 font-body text-body-md text-light-on-surface-muted">
                      <Clock className="h-4 w-4 text-status-high" aria-hidden="true" />
                      <span>Estimated Arrival</span>
                    </div>
                    <div className="font-mono text-2xl font-bold tabular-nums text-light-on-surface">
                      {incident.status === 'DELIVERED' ? 'ARRIVED' : formatEta(liveEtaSeconds)}
                    </div>
                  </div>
                </div>

                {/* Assigned Ambulance */}
                <div className="card-elevated-shadow flex items-center justify-between gap-3 rounded-rl-lg border border-light-outline bg-light-surface-card p-gutter-md">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-rl-md bg-status-high-surface text-status-high">
                      <Ambulance className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="font-label text-label-sm text-light-on-surface-muted">
                        Assigned Ambulance
                      </div>
                      <div className="font-title text-title-md text-light-on-surface">
                        {incident.assignedAmbulance?.callSign || 'Dispatching...'}
                      </div>
                      <div className="font-body text-xs text-light-on-surface-muted">
                        Paramedic: {incident.assignedAmbulance?.driverName || 'Assigned'}
                      </div>
                    </div>
                  </div>
                  <span className="rounded-full bg-emergency-red-surface px-2.5 py-1 font-label text-label-sm text-on-emergency-red-surface">
                    {incident.assignedAmbulance?.status || 'EN_ROUTE'}
                  </span>
                </div>

                {/* Target Trauma Hospital */}
                <div className="card-elevated-shadow flex items-center gap-3 rounded-rl-lg border border-light-outline bg-light-surface-card p-gutter-md">
                  <div className="flex h-11 w-11 items-center justify-center rounded-rl-md bg-operational-teal-surface text-on-operational-teal-surface">
                    <Building2 className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="font-label text-label-sm text-light-on-surface-muted">
                      Target Trauma Hospital
                    </div>
                    <div className="font-title text-title-md text-light-on-surface">
                      {incident.targetHospital?.name || 'Routing...'}
                    </div>
                    <div className="font-mono text-mono-sm tabular-nums text-light-on-surface-muted">
                      Level {incident.targetHospital?.traumaLevel || 1} Trauma ·{' '}
                      {incident.targetHospital?.icuBedsAvailable ?? '-'} ICU Beds
                    </div>
                  </div>
                </div>

                {incident.triageNotes?.length > 0 && (
                  <div className="card-elevated-shadow rounded-rl-lg border border-light-outline bg-light-surface-card p-gutter-md">
                    <div className="font-label text-label-sm text-light-on-surface-muted">
                      Reported &amp; Paramedic Triage Updates
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {incident.triageNotes.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border border-status-moderate/50 bg-status-moderate-surface px-2.5 py-1 font-label text-label-sm text-on-status-moderate-surface"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.97 }}
                  transition={SPRING_TACTILE}
                  onClick={async () => {
                    if (!incident?.location?.coordinates) return;
                    try {
                      const res = await api.triggerSos({
                        ...buildSosPayload(),
                        coordinates: incident.location.coordinates,
                        intakeSource:
                          incident.intakeSource === 'V_NODE_IOT_SIM'
                            ? 'BYSTANDER_WEB'
                            : 'V_NODE_IOT_SIM',
                        reportedBy: 'BYSTANDER',
                      });
                      applyDispatchedResponse(res);
                    } catch (err) {
                      setErrorMsg(err.message);
                    }
                  }}
                  className="w-full rounded-rl-btn border border-operational-teal bg-operational-teal-surface px-4 py-2.5 font-label text-label-sm text-on-operational-teal-surface transition-opacity hover:opacity-90"
                >
                  Simulate 2nd Sensor / Bystander Alert (Test Dedup)
                </motion.button>

                <motion.button
                  type="button"
                  onClick={resetVictimView}
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.97 }}
                  transition={SPRING_TACTILE}
                  className="w-full rounded-rl-btn border border-light-outline-strong bg-light-surface-card px-4 py-3 font-label text-label-sm text-light-on-surface transition-colors hover:bg-light-surface-muted"
                >
                  {incident.status === 'DELIVERED'
                    ? 'Start New SOS Simulation'
                    : 'Clear Tracking View'}
                </motion.button>
              </div>

              {/* Right Column: Live Tracking Map */}
              <div className="lg:col-span-7">
                {crashLatLng && (
                  <div className="card-elevated-shadow overflow-hidden rounded-rl-lg border border-light-outline bg-light-surface-card">
                    <div className="flex items-center justify-between border-b border-light-outline px-gutter-lg py-gutter-md">
                      <span className="font-title text-title-md text-light-on-surface">
                        Live Ambulance &amp; Hospital Route
                      </span>
                      <span className="rounded border border-light-outline bg-light-surface px-2 py-0.5 font-mono text-mono-sm text-light-on-surface-muted">
                        OSRM · Leaflet
                      </span>
                    </div>
                    <div className="h-[460px] w-full">
                      <LiveMap
                        hospitals={incident.targetHospital ? [incident.targetHospital] : []}
                        ambulances={liveAmbulanceMarker}
                        incidents={[incident]}
                        routeSegments={routeSegments}
                        center={ambLatLng || crashLatLng}
                        followCenter={ambLatLng || crashLatLng}
                        zoom={13}
                        zoomControl={false}
                      />
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer (Shell Parity with Command Hub) */}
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
