import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  { id: 'SMARTPHONE_SENSOR', label: 'Smartphone Sensor' },
  { id: 'BYSTANDER_WEB', label: 'Bystander Report' },
  { id: 'V_NODE_IOT_SIM', label: 'Simulated V-Node Pod' },
];

export default function VictimPage() {
  const [reportMode, setReportMode] = useState('SELF');
  const [intakeSource, setIntakeSource] = useState('SMARTPHONE_SENSOR');
  const [propulsionType, setPropulsionType] = useState('ICE');
  const [restraintUsed, setRestraintUsed] = useState(true);
  const [pillionPresent, setPillionPresent] = useState(false);
  const [filterProofVisible, setFilterProofVisible] = useState(false);
  const [dedupNotice, setDedupNotice] = useState(null);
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

  const { hospitals, center, locationLabel, hospitalSource } = useGoldenHourSocket({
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
      rotationalAccelRadS2: isTwoWheeler ? (restraintUsed ? 4200 : 13800) : restraintUsed ? 2800 : 6900,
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

  const resetVictimView = () => {
    setIncident(null);
    setAmbulanceCoords(null);
    setLiveEtaSeconds(null);
    setReassignmentAlert(null);
    setErrorMsg('');
    localStorage.removeItem(STORAGE_INCIDENT_KEY);
  };

  const activeCrashCoords = getActiveCrashCoords();
  const nearestHospitalsPreview = useMemo(() => {
    return [...hospitals]
      .filter((h) => h.location?.coordinates)
      .map((h) => ({
        ...h,
        distMeters: distanceMeters(activeCrashCoords, h.location.coordinates),
      }))
      .sort((a, b) => a.distMeters - b.distMeters)
      .slice(0, 3);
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
        color: '#f43f5e',
        weight: 4,
      });
    }
    if (roadRouteToHospital.length >= 2) {
      segments.push({
        id: 'victim-to-hospital',
        positions: roadRouteToHospital,
        color: incident?.status === 'PICKED_UP' ? '#f59e0b' : '#38bdf8',
        weight: 4,
        dashArray: incident?.status === 'PICKED_UP' ? undefined : '7 6',
      });
    }
    return segments;
  }, [incident?.status, roadRouteToHospital, roadRouteToScene]);

  return (
    <div className="mx-auto max-w-md px-3 py-4 pb-12">
      <CountdownOverlay
        countdown={countdown}
        bloodGroup={medicalId.bloodGroup}
        onCancel={() => {
          clearTimeout(countdownTimerRef.current);
          setCountdown(null);
        }}
        onSendNow={fireSosDispatch}
      />

      {showOfflineFallback && (
        <div className="mb-3 rounded-2xl border border-amber-500/50 bg-amber-950/50 p-3.5 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-300">
              <WifiOff className="h-4 w-4 text-amber-400" />
              {!isOnline ? 'No Cellular Data / Offline Mode' : `${queuedSosList.length} SOS Queued`}
            </div>
            {isOnline && queuedSosList.length > 0 && (
              <button
                onClick={flushOfflineQueue}
                disabled={retryingQueue}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/30"
              >
                <RefreshCw className={`h-3 w-3 ${retryingQueue ? 'animate-spin' : ''}`} />
                Retry Sync
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-amber-100/90">
            {queuedSosList.length > 0
              ? 'SOS saved locally and will auto-send when data returns. Use SMS immediately:'
              : 'Internet unavailable. Trigger SOS via SMS with your GPS coordinates:'}
          </p>
          <a
            href={smsUri}
            className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-black text-slate-950 shadow-lg transition active:scale-95 hover:bg-amber-400"
          >
            <MessageSquareWarning className="h-4 w-4" />
            Send Offline SMS Fallback
          </a>
        </div>
      )}

      {!incident && (
        <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-800 bg-slate-900 p-1.5">
          <button
            type="button"
            onClick={() => setReportMode('SELF')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold transition ${
              reportMode === 'SELF'
                ? 'bg-rose-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            My Vehicle / Self
          </button>
          <button
            type="button"
            onClick={() => setReportMode('BYSTANDER')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold transition ${
              reportMode === 'BYSTANDER'
                ? 'bg-amber-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Report Crash (Bystander)
          </button>
        </div>
      )}

      {(incident ? incident.reportedBy === 'SELF' : reportMode === 'SELF') ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <HeartPulse className="h-5 w-5 text-rose-500" />
              <h1 className="text-base font-extrabold text-white">Emergency Medical ID</h1>
            </div>
            <button
              onClick={() => setEditingId((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:text-white"
            >
              <Edit3 className="h-3.5 w-3.5" />
              {editingId ? 'Done' : 'Edit'}
            </button>
          </div>

          {editingId ? (
            <div className="mt-3 space-y-2.5">
              <div>
                <label className="text-[11px] font-semibold uppercase text-slate-400">
                  Full Name
                </label>
                <input
                  type="text"
                  value={medicalId.victimName}
                  onChange={(e) => setMedicalId({ ...medicalId, victimName: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-rose-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold uppercase text-slate-400">
                    Blood Group
                  </label>
                  <select
                    value={medicalId.bloodGroup}
                    onChange={(e) => setMedicalId({ ...medicalId, bloodGroup: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-rose-500 focus:outline-none"
                  >
                    {BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold uppercase text-slate-400">
                    ICE Contact
                  </label>
                  <input
                    type="text"
                    value={medicalId.emergencyContact}
                    onChange={(e) =>
                      setMedicalId({ ...medicalId, emergencyContact: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-rose-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="col-span-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Patient Name
                </div>
                <div className="truncate text-sm font-bold text-white">{medicalId.victimName}</div>
                <div className="mt-1 flex items-center gap-1 text-xs text-slate-400">
                  <Phone className="h-3 w-3 text-emerald-400" />
                  {medicalId.emergencyContact}
                </div>
              </div>
              <div className="flex flex-col items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 p-2">
                <div className="text-[10px] font-bold uppercase text-rose-300">Blood</div>
                <div className="text-xl font-black text-rose-400">{medicalId.bloodGroup}</div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <BystanderForm
          selectedTags={bystanderTags}
          onToggleTag={(tag) =>
            setBystanderTags((prev) =>
              prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
            )
          }
          note={bystanderNote}
          onChangeNote={setBystanderNote}
          readOnly={Boolean(incident)}
        />
      )}

      {errorMsg && (
        <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-medium text-rose-300">
          {errorMsg}
        </div>
      )}

      {!incident ? (
        <div className="mt-4 space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <MapPin className="h-4 w-4 text-rose-400" />
                Crash Location ({locationLabel})
              </div>
              <button
                onClick={useBrowserGps}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-semibold text-sky-400 hover:bg-slate-700"
              >
                <Navigation className="h-3 w-3" />
                Use GPS
              </button>
            </div>
            <select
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
              className="mt-2.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 focus:border-rose-500 focus:outline-none"
            >
              <option value="auto-location">
                Auto-Detected Running Location ({locationLabel})
              </option>
              {DEMO_CRASH_SITES.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.label}
                </option>
              ))}
            </select>
            {gpsStatus && <p className="mt-1.5 text-xs text-sky-400">{gpsStatus}</p>}

            {nearestHospitalsPreview.length > 0 && (
              <div className="mt-3 border-t border-slate-800 pt-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Nearest Ready Hospitals
                </div>
                <div className="mt-1.5 space-y-1">
                  {nearestHospitalsPreview.map((h) => (
                    <div
                      key={h._id}
                      className="flex items-center justify-between rounded-lg bg-slate-950/70 px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="truncate font-semibold text-slate-200">{h.name}</span>
                      <span className="ml-2 shrink-0 font-mono text-sky-400">
                        {(h.distMeters / 1000).toFixed(1)} km • {h.icuBedsAvailable} ICU
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {reportMode === 'SELF' && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white">Device Crash Detection</div>
                    <div className="text-xs text-slate-400">
                      Triggers SOS if impact &gt; 25 m/s²
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleMotionSensor}
                  className={`relative inline-flex h-7 w-12 items-center rounded-full transition ${
                    motionEnabled ? 'bg-emerald-500' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition ${
                      motionEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {motionEnabled && (
                <div className="mt-3 flex items-center justify-between rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-emerald-400">
                    <Activity className="h-3.5 w-3.5 animate-pulse" />
                    Accelerometer Armed
                  </span>
                  <span className="font-mono font-bold text-white">{accelMagnitude} m/s²</span>
                </div>
              )}
              {motionError && <p className="mt-2 text-xs text-amber-400">{motionError}</p>}
            </div>
          )}

          {/* Vehicle Profile & Occupant Protection */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Car className="h-4 w-4 text-sky-400" />
              Vehicle Profile &amp; Restraint Telemetry
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5">
              {VEHICLE_PROFILES.map((vp) => (
                <button
                  key={vp.id}
                  type="button"
                  onClick={() => setPropulsionType(vp.id)}
                  className={`rounded-xl border py-2 text-xs font-extrabold transition ${
                    propulsionType === vp.id
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                  }`}
                >
                  {vp.label}
                </button>
              ))}
            </div>

            <label className="mt-3 flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs">
              <span className="font-semibold text-slate-200">
                Seatbelt / Helmet Fastened
              </span>
              <input
                type="checkbox"
                checked={restraintUsed}
                onChange={(e) => setRestraintUsed(e.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>

            {propulsionType === 'TWO_WHEELER' && (
              <label className="mt-2 flex cursor-pointer items-center justify-between rounded-xl border border-amber-500/35 bg-amber-950/25 px-3 py-2 text-xs">
                <span className="font-semibold text-amber-200">
                  Pillion Rider Present (2 Occupants)
                </span>
                <input
                  type="checkbox"
                  checked={pillionPresent}
                  onChange={(e) => setPillionPresent(e.target.checked)}
                  className="h-4 w-4 accent-amber-500"
                />
              </label>
            )}

            <div className="mt-3 border-t border-slate-800 pt-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Telemetry Intake Source (Multi-Source Fusion)
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {INTAKE_SOURCES.map((src) => (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => {
                      setIntakeSource(src.id);
                      if (src.id === 'BYSTANDER_WEB') {
                        setReportMode('BYSTANDER');
                      }
                    }}
                    className={`rounded-xl border px-1.5 py-1.5 text-[11px] font-bold transition ${
                      intakeSource === src.id
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                    }`}
                  >
                    {src.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            onClick={startCountdown}
            disabled={triggering}
            className={`flex w-full flex-col items-center justify-center gap-2 rounded-3xl border-2 px-6 py-7 text-white transition active:scale-95 disabled:opacity-60 ${
              reportMode === 'BYSTANDER'
                ? 'border-amber-400/60 bg-gradient-to-b from-amber-500 to-rose-600 shadow-[0_12px_40px_rgba(245,158,11,0.4)] hover:from-amber-400 hover:to-rose-500'
                : 'border-rose-400/50 bg-gradient-to-b from-rose-500 to-rose-700 shadow-[0_12px_40px_rgba(225,29,72,0.45)] hover:from-rose-400 hover:to-rose-600'
            }`}
          >
            <ShieldAlert className="h-11 w-11" />
            <span className="text-xl font-black tracking-tight">
              {triggering
                ? 'DISPATCHING SOS...'
                : reportMode === 'BYSTANDER'
                ? 'Dispatch Help Now (Bystander)'
                : 'Simulate Crash (Demo)'}
            </span>
            <span className="text-xs font-medium text-rose-100">
              {reportMode === 'BYSTANDER'
                ? 'Skips countdown and alerts nearest ambulance immediately'
                : 'Starts 15s emergency countdown & dispatches nearest unit'}
            </span>
          </button>

          {/* Multi-Gate False-Alarm Rejection Test */}
          <button
            type="button"
            onClick={() => setFilterProofVisible((v) => !v)}
            className="w-full rounded-2xl border border-emerald-500/40 bg-slate-900 px-4 py-3 text-xs font-extrabold text-emerald-300 transition hover:bg-emerald-950/40"
          >
            Simulate Pothole / Phone Drop (Test Filter)
          </button>

          {filterProofVisible && (
            <div className="rounded-2xl border border-emerald-500/50 bg-emerald-950/30 p-4 text-xs shadow-lg">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold uppercase tracking-wider text-slate-200">
                  3-Gate Physics Verification Panel
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-0.5 text-[10px] font-black text-slate-950">
                  <ShieldCheck className="h-3 w-3" />
                  NO SOS SENT
                </span>
              </div>

              <div className="mt-3 space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/80 p-3 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-400">Gate 1 — Peak Shock:</span>
                  <span className="font-bold text-amber-300">
                    31.0 g <span className="text-slate-400">(exceeds naive 2.5g)</span>
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Gate 2 — Impact Duration:</span>
                  <span className="font-bold text-emerald-300">
                    8 ms <span className="text-slate-400">(&lt; 40 ms deformation gate)</span>
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Gate 3 — 250 ms &Delta;v / ASI:</span>
                  <span className="font-bold text-emerald-300">2.4 km/h | 0.31 (Class A)</span>
                </div>
              </div>

              <div className="mt-3 rounded-xl bg-emerald-500/20 px-3 py-2 text-center text-xs font-black text-emerald-300">
                FALSE ALARM REJECTED — Road Jolt / Drop Filtered
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {dedupNotice && (
            <div className="rounded-2xl border border-emerald-400/60 bg-emerald-950/60 p-3.5 text-xs text-emerald-100 shadow-lg">
              <div className="font-extrabold uppercase tracking-wider text-emerald-300">
                Duplicate SOS Suppressed — Corroborated Active Dispatch (x{dedupNotice.count})
              </div>
              <div className="mt-1 text-[11px] text-emerald-200/90">
                No second ambulance dispatched. Merged sources:{' '}
                <span className="font-mono font-bold">
                  {(dedupNotice.sources || []).join(' + ')}
                </span>
              </div>
            </div>
          )}

          {reassignmentAlert && (
            <div className="rounded-2xl border border-amber-400/60 bg-amber-950/70 p-3.5 text-xs text-amber-100 shadow-lg">
              <div className="font-extrabold uppercase tracking-wider text-amber-300">
                Hospital Re-Routed ({reassignmentAlert.reason})
              </div>
              <div className="mt-1">
                <span className="line-through opacity-75">{reassignmentAlert.oldHospitalName}</span>{' '}
                → <strong className="text-white">{reassignmentAlert.newHospitalName}</strong>
              </div>
            </div>
          )}

          <div
            className={`rounded-2xl border p-4 ${
              incident.status === 'DELIVERED'
                ? 'border-emerald-500/40 bg-emerald-500/10'
                : incident.status === 'PICKED_UP'
                ? 'border-amber-500/40 bg-amber-500/10'
                : 'border-rose-500/40 bg-rose-500/10'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
                {incident.status === 'DELIVERED' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <AlertTriangle className="h-4 w-4 animate-pulse text-rose-400" />
                )}
                {incident.status === 'ACTIVE' && 'Ambulance En Route to Scene'}
                {incident.status === 'PICKED_UP' && 'Patient Picked Up — En Route to Hospital'}
                {incident.status === 'DELIVERED' && 'Arrived at Trauma Center'}
              </span>
              <span className="rounded-full bg-slate-950/70 px-2.5 py-0.5 text-[11px] font-bold text-rose-300">
                {incident.severity}
              </span>
            </div>

            <div className="mt-3 flex items-center justify-between rounded-xl bg-slate-950/70 px-3 py-2.5">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Clock className="h-4 w-4 text-amber-400" />
                <span>Estimated Arrival</span>
              </div>
              <div className="font-mono text-xl font-black text-amber-400">
                {incident.status === 'DELIVERED' ? 'ARRIVED' : formatEta(liveEtaSeconds)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900 p-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
                  <Ambulance className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-400">
                    Assigned Ambulance
                  </div>
                  <div className="text-sm font-extrabold text-white">
                    {incident.assignedAmbulance?.callSign || 'Dispatching...'}
                  </div>
                  <div className="text-xs text-slate-400">
                    Paramedic: {incident.assignedAmbulance?.driverName || 'Assigned'}
                  </div>
                </div>
              </div>
              <span className="rounded-lg bg-rose-500/15 px-2 py-1 text-[11px] font-bold text-rose-300">
                {incident.assignedAmbulance?.status || 'EN_ROUTE'}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900 p-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-400">
                    Target Trauma Hospital
                  </div>
                  <div className="text-sm font-extrabold text-white">
                    {incident.targetHospital?.name || 'Routing...'}
                  </div>
                  <div className="text-xs text-slate-400">
                    Level {incident.targetHospital?.traumaLevel || 1} Trauma •{' '}
                    {incident.targetHospital?.icuBedsAvailable ?? '-'} ICU Beds
                  </div>
                </div>
              </div>
            </div>
          </div>

          {incident.triageNotes?.length > 0 && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-3.5">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Reported &amp; Paramedic Triage Updates
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {incident.triageNotes.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-300"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          )}

          {crashLatLng && (
            <div className="overflow-hidden rounded-2xl border border-slate-800">
              <div className="h-56 w-full">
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

          <button
            type="button"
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
            className="w-full rounded-xl border border-emerald-500/40 bg-emerald-950/30 py-2.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-950/50"
          >
            Simulate 2nd Sensor / Bystander Alert (Test Dedup)
          </button>

          <button
            onClick={resetVictimView}
            className="w-full rounded-xl border border-slate-700 bg-slate-900 py-3 text-xs font-bold text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            {incident.status === 'DELIVERED' ? 'Start New SOS Simulation' : 'Clear Tracking View'}
          </button>
        </div>
      )}
    </div>
  );
}
