import { AlertTriangle, Car, Flame, ShieldCheck, Users } from 'lucide-react';

export default function VehicleTelemetryStrip({ telemetry }) {
  if (!telemetry) return null;

  const {
    deltaV = 54,
    asi = 2.25,
    asiGrade = 'Class C - Severe',
    pdof = 'FRONT',
    restraintUsed = true,
    propulsionType = 'ICE',
    evThermalAlert = false,
    pMais3Plus = 61,
    hic15 = 240,
    rotationalAccelRadS2 = 2800,
    occupantCount = 1,
  } = telemetry;

  const highRotationalTbi = rotationalAccelRadS2 >= 10000;
  const pillionVulnerable = propulsionType === 'TWO_WHEELER' && occupantCount >= 2;
  const propLabel = propulsionType === 'TWO_WHEELER' ? '2W' : propulsionType;

  return (
    <div className="flex flex-col gap-gutter-md rounded-rl-md border border-light-outline bg-light-surface p-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <Car className="h-4 w-4 text-status-info" aria-hidden="true" />
          <h3 className="font-label text-label-lg text-light-on-surface">
            VEHICLE PROTECTION &amp; BIOMECHANICS
          </h3>
        </div>
        <span className="rounded-full bg-emergency-red-surface px-2.5 py-0.5 font-mono text-mono-sm tabular-nums text-on-emergency-red-surface">
          P(MAIS 3+): {pMais3Plus}%
        </span>
      </div>

      <div className="grid grid-cols-2 gap-gutter-sm sm:grid-cols-3">
        <div className="rounded border border-light-outline bg-light-surface-card p-2.5">
          <span className="block font-label text-label-sm text-light-on-surface-muted">
            ΔV / PDOF
          </span>
          <span className="font-mono text-mono-md tabular-nums text-light-on-surface">
            {deltaV} km/h · {pdof === 'NEARSIDE_LATERAL' ? 'LAT' : pdof}
          </span>
        </div>

        <div className="rounded border border-light-outline bg-light-surface-card p-2.5">
          <span className="block font-label text-label-sm text-light-on-surface-muted">
            EN 1317 ASI
          </span>
          <span className="font-mono text-mono-md tabular-nums text-on-status-moderate-surface">
            {asi} ({asiGrade.split(' - ')[0]})
          </span>
        </div>

        <div className="rounded border border-light-outline bg-light-surface-card p-2.5">
          <span className="block font-label text-label-sm text-light-on-surface-muted">
            RESTRAINT
          </span>
          <span
            className={`font-mono text-mono-md tabular-nums ${
              restraintUsed ? 'text-on-operational-teal-surface' : 'text-on-emergency-red-surface'
            }`}
          >
            {propLabel} · {restraintUsed ? 'Fastened' : 'Unrestrained'}
          </span>
        </div>

        <div className="rounded border border-light-outline bg-light-surface-card p-2.5">
          <span className="block font-label text-label-sm text-light-on-surface-muted">HIC15</span>
          <span
            className={`font-mono text-mono-md tabular-nums ${
              hic15 >= 700
                ? 'text-on-emergency-red-surface'
                : hic15 >= 400
                ? 'text-on-status-moderate-surface'
                : 'text-on-operational-teal-surface'
            }`}
          >
            {hic15}
          </span>
        </div>

        <div className="rounded border border-light-outline bg-light-surface-card p-2.5">
          <span className="block font-label text-label-sm text-light-on-surface-muted">
            ROT. TBI RISK
          </span>
          <span
            className={`font-mono text-mono-md tabular-nums ${
              highRotationalTbi ? 'text-on-emergency-red-surface' : 'text-light-on-surface'
            }`}
          >
            {rotationalAccelRadS2} rad/s²
          </span>
        </div>

        <div className="rounded border border-light-outline bg-light-surface-card p-2.5">
          <span className="block font-label text-label-sm text-light-on-surface-muted">
            OCCUPANTS
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-mono-md tabular-nums text-light-on-surface">
            <Users className="h-3.5 w-3.5 text-status-info" aria-hidden="true" />
            {occupantCount}
            {pillionVulnerable ? ' (Pillion)' : ''}
          </span>
        </div>
      </div>

      {highRotationalTbi && (
        <div className="flex items-center gap-1.5 rounded-rl-btn border border-emergency-red/60 bg-emergency-red-surface px-3 py-2 font-label text-label-sm text-on-emergency-red-surface">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            High Rotational TBI Risk ({rotationalAccelRadS2} rad/s² · HIC15 {hic15})
            {pillionVulnerable ? ' — Pillion Rider Vulnerability Flagged' : ''}
          </span>
        </div>
      )}

      {evThermalAlert && (
        <div className="flex items-center gap-1.5 rounded-rl-btn border border-status-moderate bg-status-moderate-surface px-3 py-2 font-label text-label-sm text-on-status-moderate-surface">
          <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>EV Post-Crash HV Battery Off-Gas / Thermal Alert Active</span>
        </div>
      )}

      {!evThermalAlert && !highRotationalTbi && !restraintUsed && (
        <div className="flex items-center gap-1.5 rounded-rl-btn border border-emergency-red/50 bg-emergency-red-surface px-3 py-2 font-label text-label-sm text-on-emergency-red-surface">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Unrestrained Occupant — Elevated High-Energy Trauma Risk</span>
        </div>
      )}

      {!evThermalAlert && !highRotationalTbi && restraintUsed && (
        <p className="flex items-center gap-1.5 font-label text-label-sm text-on-status-stable-surface">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Restraint &amp; sensor telemetry verified
        </p>
      )}
    </div>
  );
}
