import { useEffect } from 'react';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import { HOWRAH_CENTER, toLatLng } from '../lib/geo';
import {
  createAmbulanceIcon,
  createCrashIcon,
  createHospitalIcon,
} from './MapMarkers';

function FollowCenter({ center }) {
  const map = useMap();
  useEffect(() => {
    if (center) {
      map.panTo(center, { animate: true });
    }
  }, [center, map]);
  return null;
}

export default function LiveMap({
  hospitals = [],
  ambulances = [],
  incidents = [],
  routeSegments = [],
  center = HOWRAH_CENTER,
  zoom = 13,
  followCenter = null,
  zoomControl = true,
  className = 'h-full w-full',
}) {
  return (
    <MapContainer
      center={center}
      zoom={zoom}
      className={className}
      zoomControl={zoomControl}
    >
      <TileLayer
        attribution="&copy; OpenStreetMap contributors"
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {followCenter && <FollowCenter center={followCenter} />}

      {hospitals.map((h) => (
        <Marker
          key={`hosp-${h._id}`}
          position={toLatLng(h.location?.coordinates)}
          icon={createHospitalIcon(h.icuBedsAvailable)}
        >
          <Popup>
            <div className="min-w-[190px] text-slate-900">
              <div className="font-extrabold">{h.name}</div>
              <div className="mt-1 text-xs">
                Trauma Level {h.traumaLevel} • <strong>{h.icuBedsAvailable}</strong> ICU Beds
              </div>
              {h.bloodBankStock && (
                <div className="mt-1 text-[11px] text-slate-600">
                  O-: {h.bloodBankStock.O_NEG ?? 0} | O+: {h.bloodBankStock.O_POS ?? 0} | A+:{' '}
                  {h.bloodBankStock.A_POS ?? 0} | B+: {h.bloodBankStock.B_POS ?? 0}
                </div>
              )}
            </div>
          </Popup>
        </Marker>
      ))}

      {ambulances.map((amb) => (
        <Marker
          key={`amb-${amb._id}`}
          position={toLatLng(amb.location?.coordinates)}
          icon={createAmbulanceIcon(amb.status, amb.callSign)}
        >
          <Popup>
            <div className="text-slate-900">
              <div className="font-extrabold">{amb.callSign}</div>
              <div className="text-xs">Driver: {amb.driverName}</div>
              <div className="text-xs font-semibold">Status: {amb.status}</div>
            </div>
          </Popup>
        </Marker>
      ))}

      {incidents.map((inc) => (
        <Marker
          key={`crash-${inc._id}`}
          position={toLatLng(inc.location?.coordinates)}
          icon={createCrashIcon()}
        >
          <Popup>
            <div className="text-slate-900">
              <div className="font-extrabold text-rose-700">
                SOS: {inc.victimName} ({inc.bloodGroup})
              </div>
              <div className="text-xs">
                Severity: {inc.severity} • Reported: {inc.reportedBy || 'SELF'}
              </div>
              <div className="text-xs">Status: {inc.status}</div>
            </div>
          </Popup>
        </Marker>
      ))}

      {routeSegments.map(
        (seg) =>
          Array.isArray(seg.positions) &&
          seg.positions.length >= 2 && (
            <Polyline
              key={seg.id}
              positions={seg.positions}
              pathOptions={{
                color: seg.color || '#f43f5e',
                weight: seg.weight || 4,
                opacity: seg.opacity ?? 0.9,
                dashArray: seg.dashArray || undefined,
              }}
            />
          )
      )}
    </MapContainer>
  );
}
