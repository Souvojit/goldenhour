import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import {
  AlertOctagon,
  Ambulance as AmbulanceIcon,
  Building2,
  CheckCircle2,
  Droplets,
  Lock,
  Navigation,
  Phone,
  Play,
  Radio,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import { api } from '../lib/api';
import { socket } from '../lib/socket';
import { playDispatchAlert } from '../lib/sound';
import {
  distanceMeters,
  estimateEtaSeconds,
  formatEta,
  HOWRAH_CENTER,
  interpolateCoords,
  toLatLng,
} from '../lib/geo';
import {
  createAmbulanceIcon,
  createCrashIcon,
  createHospitalIcon,
} from '../components/MapMarkers';

const TRIAGE_TAGS = [
  'Head Trauma',
  'Heavy Bleeding',
  'Fracture',
  'Unconscious',
  'O-Neg Blood Needed',
];

const SEVERITIES = ['LOW', 'MODERATE', 'CRITICAL'];

function AutoCenter({ center }) {
  const map = useMap();
  useEffect(() => {
    if (center) map.panTo(center, { animate: true });
  }, [center, map]);
  return null;
}

export default function AmbulancePage() {
  const [ambulances, setAmbulances] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [selectedAmbId, setSelectedAmbId] = useState('');
  const [autoLock, setAutoLock] = useState(true);
  const [flashAlert, setFlashAlert] = useState(false);

  const [simulating, setSimulating] = useState(false);
  const [simPhase, setSimPhase] = useState(null); // 'TO_SCENE' | 'TO_HOSPITAL'
  const [liveCoords, setLiveCoords] = useState(null); // [lng, lat]
  const [etaSeconds, setEtaSeconds] = useState(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const simTimerRef = useRef(null);
  const liveCoordsRef = useRef(null);
  liveCoordsRef.current = liveCoords;

  const stopSimulation = useCallback(() => {
    if (simTimerRef.current) {
      clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    setSimulating(false);
  }, []);

  const loadState = useCallback(async () => {
    try {
      const state = await api.getState();
      setAmbulances(state.ambulances);
      setIncidents(state.incidents);

      setSelectedAmbId((prev) => {
        if (prev && state.ambulances.some((a) => a._id === prev)) return prev;
        const activeAmb = state.ambulances.find((a) => a.status === 'EN_ROUTE');
        return activeAmb?._id || state.ambulances[0]?._id || '';
      });
    } catch (err) {
      setErrorMsg(err.message);
    }
  }, []);

  useEffect(() => {
    loadState();
    return () => stopSimulation();
  }, [loadState, stopSimulation]);

  // Socket subscriptions
  useEffect(() => {
    const onNewEmergency = (payload) => {
      const newIncident = payload?.incident;
      if (!newIncident) return;

      playDispatchAlert();
      setFlashAlert(true);
      setTimeout(() => setFlashAlert(false), 6000);

      setIncidents((prev) => [newIncident, ...prev.filter((i) => i._id !== newIncident._id)]);
      if (payload.ambulance) {
        setAmbulances((prev) =>
          prev.map((a) => (a._id === payload.ambulance._id ? payload.ambulance : a))
        );
        if (autoLock) {
          setSelectedAmbId(payload.ambulance._id);
          setLiveCoords(payload.ambulance.location.coordinates);
        }
      }
      setEtaSeconds(payload.etaToSceneSeconds ?? null);
    };

    const onTriageUpdated = (updated) => {
      setIncidents((prev) => prev.map((i) => (i._id === updated._id ? updated : i)));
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

    const onSeeded = (state) => {
      stopSimulation();
      setSimPhase(null);
      setEtaSeconds(null);
      setAmbulances(state.ambulances || []);
      setIncidents(state.incidents || []);
      setSelectedAmbId(state.ambulances?.[0]?._id || '');
      setLiveCoords(state.ambulances?.[0]?.location?.coordinates || null);
    };

    socket.on('new_emergency', onNewEmergency);
    socket.on('triage_updated', onTriageUpdated);
    socket.on('incident_status_updated', onStatusUpdated);
    socket.on('state_seeded', onSeeded);

    return () => {
      socket.off('new_emergency', onNewEmergency);
      socket.off('triage_updated', onTriageUpdated);
      socket.off('incident_status_updated', onStatusUpdated);
      socket.off('state_seeded', onSeeded);
    };
  }, [autoLock, stopSimulation]);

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

  useEffect(() => {
    if (selectedAmbulance && !simulating) {
      setLiveCoords(selectedAmbulance.location?.coordinates || null);
    }
  }, [selectedAmbulance, simulating]);

  // Smoothly interpolates ambulance GPS coordinates every 1 second via Socket.io
  const startRouteSegment = useCallback(
    (fromCoords, toCoords, phase, totalSteps = 12) => {
      if (!selectedAmbulance || !activeIncident || !fromCoords || !toCoords) return;

      stopSimulation();
      setSimulating(true);
      setSimPhase(phase);

      let step = 0;

      const emitStep = () => {
        step += 1;
        const progress = Math.min(1, step / totalSteps);
        const coords = interpolateCoords(fromCoords, toCoords, progress);
        const remainingMeters = distanceMeters(coords, toCoords);
        const remainingSteps = Math.max(0, totalSteps - step);
        // Use visual step countdown blended with realistic distance ETA
        const computedEta =
          remainingSteps === 0 ? 0 : Math.max(remainingSteps, Math.min(estimateEtaSeconds(remainingMeters), remainingSteps * 8));

        setLiveCoords(coords);
        setEtaSeconds(computedEta);

        socket.emit('ambulance_location_update', {
          ambulanceId: selectedAmbulance._id,
          incidentId: activeIncident._id,
          lng: coords[0],
          lat: coords[1],
          etaSeconds: computedEta,
          phase,
        });

        if (step >= totalSteps) {
          stopSimulation();
        }
      };

      emitStep();
      simTimerRef.current = setInterval(emitStep, 1000);
    },
    [activeIncident, selectedAmbulance, stopSimulation]
  );

  const handleAcceptAndStart = () => {
    if (!activeIncident || !selectedAmbulance) return;
    setFlashAlert(false);
    const startCoords = liveCoordsRef.current || selectedAmbulance.location.coordinates;
    const targetCoords =
      activeIncident.status === 'PICKED_UP'
        ? activeIncident.targetHospital?.location?.coordinates
        : activeIncident.location?.coordinates;
    const phase = activeIncident.status === 'PICKED_UP' ? 'TO_HOSPITAL' : 'TO_SCENE';
    startRouteSegment(startCoords, targetCoords, phase, 12);
  };

  const handleToggleTriageTag = async (tag) => {
    if (!activeIncident) return;
    const current = activeIncident.triageNotes || [];
    const nextNotes = current.includes(tag)
      ? current.filter((t) => t !== tag)
      : [...current, tag];

    try {
      const updated = await api.updateIncidentTriage(activeIncident._id, {
        triageNotes: nextNotes,
        severity: activeIncident.severity,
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
      const fromCoords =
        liveCoordsRef.current || activeIncident.location.coordinates;
      const hospitalCoords = activeIncident.targetHospital?.location?.coordinates;
      if (hospitalCoords) {
        startRouteSegment(fromCoords, hospitalCoords, 'TO_HOSPITAL', 14);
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
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setStatusBusy(false);
    }
  };

  const ambLatLng = liveCoords ? toLatLng(liveCoords) : HOWRAH_CENTER;
  const crashLatLng = activeIncident?.location?.coordinates
    ? toLatLng(activeIncident.location.coordinates)
    : null;
  const hospLatLng = activeIncident?.targetHospital?.location?.coordinates
    ? toLatLng(activeIncident.targetHospital.location.coordinates)
    : null;

  return (
    <div className="mx-auto max-w-md px-3 py-4 pb-12">
      {/* Unit Selection & Auto-Lock Header */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AmbulanceIcon className="h-5 w-5 text-amber-400" />
            <h1 className="text-base font-extrabold text-white">Paramedic Unit Console</h1>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              selectedAmbulance?.status === 'EN_ROUTE'
                ? 'bg-rose-500/20 text-rose-300'
                : 'bg-emerald-500/20 text-emerald-300'
            }`}
          >
            {selectedAmbulance?.status || 'AVAILABLE'}
          </span>
        </div>

        <div className="mt-3">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Active Unit Call Sign
          </label>
          <select
            value={selectedAmbId}
            onChange={(e) => {
              stopSimulation();
              setSelectedAmbId(e.target.value);
            }}
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-bold text-white focus:border-amber-500 focus:outline-none"
          >
            {ambulances.map((amb) => (
              <option key={amb._id} value={amb._id}>
                {amb.callSign} — {amb.driverName} ({amb.status})
              </option>
            ))}
          </select>
        </div>

        <label className="mt-3 flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
          <span className="flex items-center gap-1.5 font-medium text-slate-300">
            <Lock className="h-3.5 w-3.5 text-amber-400" />
            Auto-lock onto newly dispatched unit
          </span>
          <input
            type="checkbox"
            checked={autoLock}
            onChange={(e) => setAutoLock(e.target.checked)}
            className="h-4 w-4 accent-amber-500"
          />
        </label>
      </div>

      {errorMsg && (
        <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-medium text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Standby State vs Dispatched Incident */}
      {!activeIncident ? (
        <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-400">
            <Radio className="h-7 w-7 animate-pulse" />
          </div>
          <h2 className="mt-3 text-base font-bold text-white">Standing By for Dispatch</h2>
          <p className="mt-1 text-xs text-slate-400">
            Trigger an SOS from the Victim app to receive live crash coordinates and victim Medical
            ID here.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {/* Incoming Emergency Alert Card */}
          <div
            className={`rounded-2xl border p-4 transition ${
              flashAlert
                ? 'border-rose-400 bg-rose-950/80 shadow-[0_0_30px_rgba(244,63,94,0.5)] animate-pulse-fast'
                : 'border-rose-500/50 bg-rose-950/30'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-rose-300">
                <AlertOctagon className="h-4 w-4 text-rose-400" />
                {activeIncident.status === 'PICKED_UP'
                  ? 'En Route to Trauma Hospital'
                  : 'Emergency Dispatch Alert'}
              </span>
              <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-black text-white">
                {activeIncident.severity}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-rose-500/20 bg-slate-950/80 p-3">
              <div className="col-span-2">
                <div className="text-[10px] font-semibold uppercase text-slate-400">Victim</div>
                <div className="truncate text-sm font-extrabold text-white">
                  {activeIncident.victimName}
                </div>
                <div className="mt-1 flex items-center gap-1 text-xs text-slate-300">
                  <Phone className="h-3 w-3 text-emerald-400" />
                  {activeIncident.emergencyContact}
                </div>
              </div>
              <div className="flex flex-col items-center justify-center rounded-xl border border-rose-500/40 bg-rose-500/15 p-2">
                <Droplets className="h-3.5 w-3.5 text-rose-400" />
                <div className="text-lg font-black text-rose-300">{activeIncident.bloodGroup}</div>
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between rounded-xl bg-slate-950/70 px-3 py-2 text-xs">
              <span className="flex items-center gap-1.5 text-slate-300">
                <Building2 className="h-3.5 w-3.5 text-sky-400" />
                {activeIncident.targetHospital?.name || 'Target Hospital'}
              </span>
              <span className="font-mono font-bold text-amber-400">
                ETA: {formatEta(etaSeconds)}
              </span>
            </div>

            {/* Accept & Start Route Button */}
            <button
              onClick={handleAcceptAndStart}
              className={`mt-3 flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-black text-white shadow-lg transition active:scale-95 ${
                simulating
                  ? 'bg-amber-600/80 hover:bg-amber-600'
                  : 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/25'
              }`}
            >
              {simulating ? (
                <>
                  <Navigation className="h-4 w-4 animate-bounce" />
                  GPS Streaming Live ({simPhase === 'TO_HOSPITAL' ? 'To Hospital' : 'To Crash Site'}
                  )
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  Accept &amp; Start Route
                </>
              )}
            </button>
          </div>

          {/* Quick-Tap Triage Buttons & Severity */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-200">
                <Stethoscope className="h-4 w-4 text-sky-400" />
                Quick-Tap Field Triage
              </div>
              <span className="text-[11px] text-slate-400">Pushes live to Hospital</span>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {TRIAGE_TAGS.map((tag) => {
                const active = (activeIncident.triageNotes || []).includes(tag);
                return (
                  <button
                    key={tag}
                    onClick={() => handleToggleTriageTag(tag)}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition active:scale-95 ${
                      active
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200 shadow-sm'
                        : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500 hover:text-white'
                    }`}
                  >
                    {active ? `✓ ${tag}` : `+ ${tag}`}
                  </button>
                );
              })}
            </div>

            <div className="mt-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Trauma Severity
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {SEVERITIES.map((sev) => {
                  const selected = activeIncident.severity === sev;
                  const activeStyle =
                    sev === 'CRITICAL'
                      ? 'border-rose-500 bg-rose-600 text-white'
                      : sev === 'MODERATE'
                      ? 'border-amber-500 bg-amber-600 text-white'
                      : 'border-emerald-500 bg-emerald-600 text-white';

                  return (
                    <button
                      key={sev}
                      onClick={() => handleSeverityChange(sev)}
                      className={`rounded-xl border py-2 text-xs font-extrabold transition ${
                        selected
                          ? activeStyle
                          : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                      }`}
                    >
                      {sev}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Patient Picked Up -> Delivered Controls */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={handlePickedUp}
              disabled={statusBusy || activeIncident.status === 'PICKED_UP'}
              className={`flex items-center justify-center gap-1.5 rounded-2xl py-3.5 text-xs font-black transition active:scale-95 ${
                activeIncident.status === 'PICKED_UP'
                  ? 'border border-amber-500/40 bg-amber-500/20 text-amber-300'
                  : 'bg-amber-600 text-white hover:bg-amber-500'
              } disabled:opacity-70`}
            >
              <UserCheck className="h-4 w-4" />
              {activeIncident.status === 'PICKED_UP' ? 'Picked Up ✓' : 'Patient Picked Up'}
            </button>

            <button
              onClick={handleDelivered}
              disabled={statusBusy}
              className="flex items-center justify-center gap-1.5 rounded-2xl bg-sky-600 py-3.5 text-xs font-black text-white transition active:scale-95 hover:bg-sky-500 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              Delivered to Hospital
            </button>
          </div>

          {/* Mini Route Map */}
          {crashLatLng && (
            <div className="overflow-hidden rounded-2xl border border-slate-800">
              <div className="h-48 w-full">
                <MapContainer
                  center={ambLatLng}
                  zoom={13}
                  className="h-full w-full"
                  zoomControl={false}
                >
                  <TileLayer
                    attribution="&copy; OpenStreetMap"
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <AutoCenter center={ambLatLng} />

                  <Marker
                    position={ambLatLng}
                    icon={createAmbulanceIcon('EN_ROUTE', selectedAmbulance?.callSign)}
                  >
                    <Popup>{selectedAmbulance?.callSign}</Popup>
                  </Marker>

                  <Marker position={crashLatLng} icon={createCrashIcon()}>
                    <Popup>Crash Site</Popup>
                  </Marker>

                  {hospLatLng && (
                    <Marker
                      position={hospLatLng}
                      icon={createHospitalIcon(activeIncident.targetHospital?.icuBedsAvailable)}
                    >
                      <Popup>{activeIncident.targetHospital?.name}</Popup>
                    </Marker>
                  )}

                  {hospLatLng && (
                    <Polyline
                      positions={
                        activeIncident.status === 'PICKED_UP'
                          ? [ambLatLng, hospLatLng]
                          : [ambLatLng, crashLatLng, hospLatLng]
                      }
                      pathOptions={{ color: '#f59e0b', weight: 4, dashArray: '8 6' }}
                    />
                  )}
                </MapContainer>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
