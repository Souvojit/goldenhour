import { useCallback, useEffect, useRef, useState } from 'react';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  Building2,
  CheckCircle2,
  Clock,
  Edit3,
  HeartPulse,
  MapPin,
  Navigation,
  Phone,
  ShieldAlert,
  Smartphone,
  Volume2,
} from 'lucide-react';
import { api } from '../lib/api';
import { socket } from '../lib/socket';
import { playCountdownBeep } from '../lib/sound';
import {
  DEMO_CRASH_SITES,
  distanceMeters,
  estimateEtaSeconds,
  formatEta,
  toLatLng,
} from '../lib/geo';
import {
  createAmbulanceIcon,
  createCrashIcon,
  createHospitalIcon,
} from '../components/MapMarkers';

const STORAGE_MED_KEY = 'goldenhour_medical_id';
const STORAGE_INCIDENT_KEY = 'goldenhour_victim_incident_id';

const DEFAULT_MEDICAL_ID = {
  victimName: 'Aarav Chatterjee',
  bloodGroup: 'O-',
  emergencyContact: '+91 98300 41290',
};

const BLOOD_GROUPS = ['O-', 'O+', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];

function MapFocusHelper({ center }) {
  const map = useMap();
  useEffect(() => {
    if (center) {
      map.panTo(center, { animate: true });
    }
  }, [center, map]);
  return null;
}

export default function VictimPage() {
  const [medicalId, setMedicalId] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_MED_KEY);
      return saved ? { ...DEFAULT_MEDICAL_ID, ...JSON.parse(saved) } : DEFAULT_MEDICAL_ID;
    } catch {
      return DEFAULT_MEDICAL_ID;
    }
  });
  const [editingId, setEditingId] = useState(false);

  const [selectedSiteId, setSelectedSiteId] = useState(DEMO_CRASH_SITES[0].id);
  const [customCoords, setCustomCoords] = useState(null); // [lng, lat]
  const [gpsStatus, setGpsStatus] = useState('');

  // Accelerometer crash detection state
  const [motionEnabled, setMotionEnabled] = useState(false);
  const [accelMagnitude, setAccelMagnitude] = useState(0);
  const [motionError, setMotionError] = useState('');

  // 15-second SOS countdown state
  const [countdown, setCountdown] = useState(null);
  const [triggering, setTriggering] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Active SOS Incident & Live Tracking state
  const [incident, setIncident] = useState(null);
  const [ambulanceCoords, setAmbulanceCoords] = useState(null); // [lng, lat]
  const [liveEtaSeconds, setLiveEtaSeconds] = useState(null);

  const countdownTimerRef = useRef(null);
  const incidentRef = useRef(null);
  incidentRef.current = incident;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_MED_KEY, JSON.stringify(medicalId));
    } catch {
      // Ignore storage error
    }
  }, [medicalId]);

  // Restore active incident on page load if one is ongoing
  useEffect(() => {
    const savedId = localStorage.getItem(STORAGE_INCIDENT_KEY);
    if (!savedId) return;

    api
      .getState()
      .then((state) => {
        const match = state.incidents.find((i) => i._id === savedId);
        if (match) {
          setIncident(match);
          if (match.assignedAmbulance?.location?.coordinates) {
            const ambCoords = match.assignedAmbulance.location.coordinates;
            setAmbulanceCoords(ambCoords);
            const dist = distanceMeters(ambCoords, match.location.coordinates);
            setLiveEtaSeconds(estimateEtaSeconds(dist));
          }
        } else {
          localStorage.removeItem(STORAGE_INCIDENT_KEY);
        }
      })
      .catch(() => {});
  }, []);

  const getActiveCrashCoords = useCallback(() => {
    if (customCoords) return customCoords;
    const site = DEMO_CRASH_SITES.find((s) => s.id === selectedSiteId) || DEMO_CRASH_SITES[0];
    return site.coordinates;
  }, [customCoords, selectedSiteId]);

  const fireSosDispatch = useCallback(async () => {
    if (triggering) return;
    clearInterval(countdownTimerRef.current);
    countdownTimerRef.current = null;
    setCountdown(null);
    setTriggering(true);
    setErrorMsg('');

    try {
      const coords = getActiveCrashCoords();
      const response = await api.triggerSos({
        victimName: medicalId.victimName,
        bloodGroup: medicalId.bloodGroup,
        emergencyContact: medicalId.emergencyContact,
        coordinates: coords,
        severity: 'CRITICAL',
      });

      setIncident(response.incident);
      localStorage.setItem(STORAGE_INCIDENT_KEY, response.incident._id);
      if (response.ambulance?.location?.coordinates) {
        setAmbulanceCoords(response.ambulance.location.coordinates);
      }
      setLiveEtaSeconds(response.etaToSceneSeconds ?? null);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to dispatch SOS');
    } finally {
      setTriggering(false);
    }
  }, [getActiveCrashCoords, medicalId, triggering]);

  const startCountdown = useCallback(() => {
    if (countdown !== null || incidentRef.current) return;
    setErrorMsg('');
    setCountdown(15);
    playCountdownBeep(true);
  }, [countdown]);

  // Countdown tick effect
  useEffect(() => {
    if (countdown === null) return;

    if (countdown <= 0) {
      fireSosDispatch();
      return;
    }

    countdownTimerRef.current = setTimeout(() => {
      const next = countdown - 1;
      setCountdown(next);
      if (next > 0) {
        playCountdownBeep(next <= 5);
      }
    }, 1000);

    return () => clearTimeout(countdownTimerRef.current);
  }, [countdown, fireSosDispatch]);

  const cancelCountdown = () => {
    clearTimeout(countdownTimerRef.current);
    setCountdown(null);
  };

  // Real DeviceMotionEvent accelerometer crash detection (> 25 m/s^2)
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
      const x = acc.x || 0;
      const y = acc.y || 0;
      const z = acc.z || 0;
      const mag = Math.sqrt(x * x + y * y + z * z);
      setAccelMagnitude(Number(mag.toFixed(1)));

      if (mag > 25 && countdown === null && !incidentRef.current) {
        startCountdown();
      }
    };

    window.addEventListener('devicemotion', handleMotion);
    return () => window.removeEventListener('devicemotion', handleMotion);
  }, [motionEnabled, countdown, startCountdown]);

  // Listen to Socket.io real-time updates for this incident
  useEffect(() => {
    const onAmbulanceLocation = (payload) => {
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
    };

    const onTriageUpdated = (updated) => {
      if (incidentRef.current && updated._id === incidentRef.current._id) {
        setIncident(updated);
      }
    };

    const onStatusUpdated = ({ incident: updated }) => {
      if (incidentRef.current && updated?._id === incidentRef.current._id) {
        setIncident(updated);
        if (updated.status === 'DELIVERED') {
          setLiveEtaSeconds(0);
          localStorage.removeItem(STORAGE_INCIDENT_KEY);
        }
      }
    };

    const onSeeded = () => {
      setIncident(null);
      setAmbulanceCoords(null);
      setLiveEtaSeconds(null);
      localStorage.removeItem(STORAGE_INCIDENT_KEY);
    };

    socket.on('ambulance_location_update', onAmbulanceLocation);
    socket.on('triage_updated', onTriageUpdated);
    socket.on('incident_status_updated', onStatusUpdated);
    socket.on('state_seeded', onSeeded);

    return () => {
      socket.off('ambulance_location_update', onAmbulanceLocation);
      socket.off('triage_updated', onTriageUpdated);
      socket.off('incident_status_updated', onStatusUpdated);
      socket.off('state_seeded', onSeeded);
    };
  }, []);

  const useBrowserGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation unavailable on this device.');
      return;
    }
    setGpsStatus('Acquiring GPS fix...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCustomCoords([pos.coords.longitude, pos.coords.latitude]);
        setGpsStatus(
          `Locked: ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`
        );
      },
      () => {
        setGpsStatus('GPS permission denied — using demo Howrah coordinates.');
        setCustomCoords(null);
      },
      { enableHighAccuracy: true, timeout: 5000 }
    );
  };

  const resetVictimView = () => {
    setIncident(null);
    setAmbulanceCoords(null);
    setLiveEtaSeconds(null);
    setErrorMsg('');
    localStorage.removeItem(STORAGE_INCIDENT_KEY);
  };

  const crashLatLng = incident ? toLatLng(incident.location.coordinates) : null;
  const ambLatLng = ambulanceCoords ? toLatLng(ambulanceCoords) : null;
  const hospLatLng = incident?.targetHospital?.location?.coordinates
    ? toLatLng(incident.targetHospital.location.coordinates)
    : null;

  return (
    <div className="mx-auto max-w-md px-3 py-4 pb-12">
      {/* 15-Second Countdown Overlay */}
      {countdown !== null && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-between bg-rose-950/95 p-6 text-center backdrop-blur-md">
          <div className="mt-4 flex items-center gap-2 rounded-full border border-rose-400/40 bg-rose-500/20 px-4 py-1.5 text-sm font-bold uppercase tracking-wider text-rose-200 animate-pulse">
            <Volume2 className="h-4 w-4" />
            Crash Impact Detected
          </div>

          <div className="my-auto flex flex-col items-center">
            <p className="text-sm font-semibold uppercase tracking-widest text-rose-200">
              Dispatching Ambulance In
            </p>
            <div className="my-4 flex h-44 w-44 items-center justify-center rounded-full border-8 border-rose-400 bg-rose-600/30 text-7xl font-black text-white shadow-[0_0_60px_rgba(244,63,94,0.7)] animate-pulse-fast">
              {countdown}
            </div>
            <p className="max-w-xs text-sm text-rose-100">
              Sending Medical ID ({medicalId.bloodGroup}) &amp; GPS coordinates to nearest Trauma
              Unit and Hospital.
            </p>
          </div>

          <div className="flex w-full max-w-sm flex-col gap-3">
            <button
              onClick={cancelCountdown}
              className="w-full rounded-2xl bg-emerald-500 py-5 text-lg font-black text-slate-950 shadow-xl shadow-emerald-500/30 transition active:scale-95 hover:bg-emerald-400"
            >
              I am Safe — Cancel SOS
            </button>
            <button
              onClick={fireSosDispatch}
              className="w-full rounded-2xl border border-rose-400/50 bg-rose-700/80 py-3.5 text-sm font-bold text-white transition hover:bg-rose-600"
            >
              Send SOS Now
            </button>
          </div>
        </div>
      )}

      {/* Cached Medical ID Card */}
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

      {errorMsg && (
        <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm font-medium text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Either Standby / Trigger Controls OR Live Tracking View */}
      {!incident ? (
        <div className="mt-4 space-y-4">
          {/* Crash Location Selector */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <MapPin className="h-4 w-4 text-rose-400" />
                Crash Location (Howrah / Kolkata)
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
                setCustomCoords(null);
                setGpsStatus('');
                setSelectedSiteId(e.target.value);
              }}
              className="mt-2.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 focus:border-rose-500 focus:outline-none"
            >
              {DEMO_CRASH_SITES.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.label}
                </option>
              ))}
            </select>
            {gpsStatus && <p className="mt-1.5 text-xs text-sky-400">{gpsStatus}</p>}
          </div>

          {/* Real Device Crash Detection Toggle */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">Device Crash Detection</div>
                  <div className="text-xs text-slate-400">Triggers SOS if impact &gt; 25 m/s²</div>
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

          {/* Big Red Simulate Crash Button */}
          <button
            onClick={startCountdown}
            disabled={triggering}
            className="flex w-full flex-col items-center justify-center gap-2 rounded-3xl border-2 border-rose-400/50 bg-gradient-to-b from-rose-500 to-rose-700 px-6 py-7 text-white shadow-[0_12px_40px_rgba(225,29,72,0.45)] transition active:scale-95 hover:from-rose-400 hover:to-rose-600 disabled:opacity-60"
          >
            <ShieldAlert className="h-11 w-11" />
            <span className="text-xl font-black tracking-tight">
              {triggering ? 'DISPATCHING SOS...' : 'Simulate Crash (Demo)'}
            </span>
            <span className="text-xs font-medium text-rose-100">
              Starts 15s emergency countdown &amp; dispatches nearest unit
            </span>
          </button>
        </div>
      ) : (
        /* Live Tracking Screen */
        <div className="mt-4 space-y-3">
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

          {/* Assigned Ambulance & Hospital */}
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

          {/* Triage Notes from Paramedic */}
          {incident.triageNotes?.length > 0 && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-3.5">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Paramedic Triage Updates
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

          {/* Mini Live Map */}
          {crashLatLng && (
            <div className="overflow-hidden rounded-2xl border border-slate-800">
              <div className="h-56 w-full">
                <MapContainer
                  center={ambLatLng || crashLatLng}
                  zoom={13}
                  className="h-full w-full"
                  zoomControl={false}
                >
                  <TileLayer
                    attribution="&copy; OpenStreetMap"
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <MapFocusHelper center={ambLatLng || crashLatLng} />

                  <Marker position={crashLatLng} icon={createCrashIcon()}>
                    <Popup>Crash Location</Popup>
                  </Marker>

                  {ambLatLng && (
                    <Marker
                      position={ambLatLng}
                      icon={createAmbulanceIcon(
                        incident.status === 'DELIVERED' ? 'AVAILABLE' : 'EN_ROUTE',
                        incident.assignedAmbulance?.callSign
                      )}
                    >
                      <Popup>{incident.assignedAmbulance?.callSign || 'Ambulance'}</Popup>
                    </Marker>
                  )}

                  {hospLatLng && (
                    <Marker
                      position={hospLatLng}
                      icon={createHospitalIcon(incident.targetHospital?.icuBedsAvailable)}
                    >
                      <Popup>{incident.targetHospital?.name}</Popup>
                    </Marker>
                  )}

                  {ambLatLng && hospLatLng && (
                    <Polyline
                      positions={
                        incident.status === 'PICKED_UP'
                          ? [ambLatLng, hospLatLng]
                          : [ambLatLng, crashLatLng, hospLatLng]
                      }
                      pathOptions={{ color: '#f43f5e', weight: 4, dashArray: '8 6' }}
                    />
                  )}
                </MapContainer>
              </div>
            </div>
          )}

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
