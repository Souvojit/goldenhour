import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { socket } from '../lib/socket';

let autoGeoSyncedThisSession = false;

/**
 * Centralizes initial API state sync, automatic browser GPS hospital sync,
 * reconnect resync, and Socket.io lifecycle cleanup.
 */
export function useGoldenHourSocket(handlers = {}) {
  const [hospitals, setHospitals] = useState([]);
  const [ambulances, setAmbulances] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [center, setCenter] = useState([88.32, 22.583]);
  const [locationLabel, setLocationLabel] = useState('Howrah / Kolkata');
  const [hospitalSource, setHospitalSource] = useState('seed');
  const [storageMode, setStorageMode] = useState('...');
  const [connected, setConnected] = useState(socket.connected);
  const [syncError, setSyncError] = useState('');

  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const applyMetaFromState = (state) => {
    if (Array.isArray(state?.center) && state.center.length === 2) {
      setCenter(state.center);
    }
    if (state?.locationLabel) {
      setLocationLabel(state.locationLabel);
    }
    if (state?.hospitalSource) {
      setHospitalSource(state.hospitalSource);
    }
  };

  const refreshState = useCallback(async () => {
    try {
      const state = await api.getState();
      setHospitals(state.hospitals || []);
      setAmbulances(state.ambulances || []);
      setIncidents(state.incidents || []);
      setStorageMode(state.mode || 'memory');
      applyMetaFromState(state);
      setSyncError('');
      handlersRef.current.onStateSynced?.(state);
      return state;
    } catch (err) {
      setSyncError(err.message || 'Failed to sync state');
      return null;
    }
  }, []);

  useEffect(() => {
    refreshState().then((state) => {
      if (
        autoGeoSyncedThisSession ||
        !state ||
        (state.incidents && state.incidents.length > 0) ||
        typeof navigator === 'undefined' ||
        !navigator.geolocation
      ) {
        return;
      }

      autoGeoSyncedThisSession = true;
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            const synced = await api.syncNearbyHospitals({
              coordinates: [pos.coords.longitude, pos.coords.latitude],
              radiusMeters: 8000,
              limit: 8,
            });
            setHospitals(synced.hospitals || []);
            setAmbulances(synced.ambulances || []);
            applyMetaFromState(synced);
            handlersRef.current.onHospitalsSynced?.(synced);
          } catch {
            // Keep backend's auto-detected IP/seed grid on error
          }
        },
        () => {
          // GPS denied or unavailable; backend startup IP detection already populated grid
        },
        { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 }
      );
    });

    const onConnect = () => {
      setConnected(true);
      refreshState();
    };

    const onDisconnect = () => {
      setConnected(false);
    };

    const onNewEmergency = (payload) => {
      const newIncident = payload?.incident;
      if (newIncident) {
        setIncidents((prev) => [newIncident, ...prev.filter((i) => i._id !== newIncident._id)]);
      }
      if (payload?.ambulance) {
        setAmbulances((prev) =>
          prev.map((a) => (a._id === payload.ambulance._id ? payload.ambulance : a))
        );
      }
      handlersRef.current.onNewEmergency?.(payload);
    };

    const onAmbulanceLocation = (payload) => {
      if (payload?.ambulanceId && Number.isFinite(payload.lng) && Number.isFinite(payload.lat)) {
        setAmbulances((prev) =>
          prev.map((a) =>
            a._id === payload.ambulanceId
              ? { ...a, location: { type: 'Point', coordinates: [payload.lng, payload.lat] } }
              : a
          )
        );
      }
      handlersRef.current.onAmbulanceLocation?.(payload);
    };

    const onTriageUpdated = (updatedIncident) => {
      if (updatedIncident?._id) {
        setIncidents((prev) =>
          prev.map((i) => (i._id === updatedIncident._id ? updatedIncident : i))
        );
      }
      handlersRef.current.onTriageUpdated?.(updatedIncident);
    };

    const onHospitalUpdated = (updatedHospital) => {
      if (updatedHospital?._id) {
        setHospitals((prev) =>
          prev.map((h) => (h._id === updatedHospital._id ? updatedHospital : h))
        );
      }
      handlersRef.current.onHospitalUpdated?.(updatedHospital);
    };

    const onHospitalReassigned = (payload) => {
      if (payload?.incident) {
        setIncidents((prev) =>
          prev.map((i) => (i._id === payload.incidentId ? payload.incident : i))
        );
      }
      handlersRef.current.onHospitalReassigned?.(payload);
    };

    const onIncidentStatusUpdated = (payload) => {
      const updated = payload?.incident;
      const updatedAmb = payload?.ambulance;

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
      handlersRef.current.onIncidentStatusUpdated?.(payload);
    };

    const onIncidentCorroborated = (payload) => {
      const updated = payload?.incident || payload;
      if (updated?._id) {
        setIncidents((prev) => prev.map((i) => (i._id === updated._id ? updated : i)));
      }
      handlersRef.current.onIncidentCorroborated?.(payload);
    };

    const onReset = (state) => {
      if (state) {
        setHospitals(state.hospitals || []);
        setAmbulances(state.ambulances || []);
        setIncidents(state.incidents || []);
        setStorageMode(state.mode || 'memory');
        applyMetaFromState(state);
      }
      handlersRef.current.onReset?.(state);
    };

    const onHospitalsSynced = (state) => {
      if (state) {
        setHospitals(state.hospitals || []);
        setAmbulances(state.ambulances || []);
        setIncidents(state.incidents || []);
        applyMetaFromState(state);
      }
      handlersRef.current.onHospitalsSynced?.(state);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('new_emergency', onNewEmergency);
    socket.on('ambulance_location_update', onAmbulanceLocation);
    socket.on('triage_updated', onTriageUpdated);
    socket.on('hospital_updated', onHospitalUpdated);
    socket.on('hospital_reassigned', onHospitalReassigned);
    socket.on('incident_status_updated', onIncidentStatusUpdated);
    socket.on('incident_corroborated', onIncidentCorroborated);
    socket.on('hospitals_synced', onHospitalsSynced);
    socket.on('demo_reset', onReset);
    socket.on('state_seeded', onReset);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('new_emergency', onNewEmergency);
      socket.off('ambulance_location_update', onAmbulanceLocation);
      socket.off('triage_updated', onTriageUpdated);
      socket.off('hospital_updated', onHospitalUpdated);
      socket.off('hospital_reassigned', onHospitalReassigned);
      socket.off('incident_status_updated', onIncidentStatusUpdated);
      socket.off('incident_corroborated', onIncidentCorroborated);
      socket.off('hospitals_synced', onHospitalsSynced);
      socket.off('demo_reset', onReset);
      socket.off('state_seeded', onReset);
    };
  }, [refreshState]);

  return {
    hospitals,
    setHospitals,
    ambulances,
    setAmbulances,
    incidents,
    setIncidents,
    center,
    locationLabel,
    hospitalSource,
    storageMode,
    connected,
    syncError,
    refreshState,
  };
}
