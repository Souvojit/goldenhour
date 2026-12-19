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

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-2.5 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 font-bold uppercase tracking-wider text-slate-300">
          <Car className="h-3.5 w-3.5 text-sky-400" />
          Vehicle Protection &amp; Biomechanics
        </span>
        <span className="rounded-full bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-extrabold text-rose-300">
          P(MAIS 3+): {pMais3Plus}%
        </span>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1">
          <div className="text-[9px] uppercase text-slate-400">&Delta;v / PDOF</div>
          <div className="font-mono font-bold text-white">
            {deltaV} km/h • {pdof === 'NEARSIDE_LATERAL' ? 'LAT' : pdof}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1">
          <div className="text-[9px] uppercase text-slate-400">EN 1317 ASI</div>
          <div className="font-mono font-bold text-amber-300">
            {asi} ({asiGrade.split(' - ')[0]})
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1">
          <div className="text-[9px] uppercase text-slate-400">Propulsion / Restraint</div>
          <div className="font-bold text-slate-200">
            {propulsionType === 'TWO_WHEELER' ? '2W' : propulsionType} •{' '}
            <span className={restraintUsed ? 'text-emerald-400' : 'text-rose-400'}>
              {restraintUsed ? 'Fastened' : 'Unrestrained'}
            </span>
          </div>
        </div>
      </div>

      {/* HIC15, Rotational Trauma & Occupant Count */}
      <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1">
          <div className="text-[9px] uppercase text-slate-400">HIC15</div>
          <div
            className={`font-mono font-bold ${
              hic15 >= 700 ? 'text-rose-400' : hic15 >= 400 ? 'text-amber-300' : 'text-emerald-300'
            }`}
          >
            {hic15}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1">
          <div className="text-[9px] uppercase text-slate-400">Rot. TBI Risk</div>
          <div
            className={`font-mono font-bold ${
              highRotationalTbi ? 'text-rose-400' : 'text-slate-200'
            }`}
          >
            {rotationalAccelRadS2} rad/s²
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1">
          <div className="text-[9px] uppercase text-slate-400">Occupants</div>
          <div className="inline-flex items-center justify-center gap-1 font-bold text-slate-200">
            <Users className="h-3 w-3 text-sky-400" />
            {occupantCount}
            {pillionVulnerable ? ' (Pillion)' : ''}
          </div>
        </div>
      </div>

      {highRotationalTbi && (
        <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/15 px-2.5 py-1 text-[10px] font-bold text-rose-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
          High Rotational TBI Risk ({rotationalAccelRadS2} rad/s² • HIC15 {hic15})
          {pillionVulnerable ? ' — Pillion Rider Vulnerability Flagged' : ''}
        </div>
      )}

      {evThermalAlert && (
        <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold text-amber-200">
          <Flame className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          EV Post-Crash HV Battery Off-Gas / Thermal Alert Active
        </div>
      )}
      {!evThermalAlert && !highRotationalTbi && !restraintUsed && (
        <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
          Unrestrained Occupant — Elevated High-Energy Trauma Risk
        </div>
      )}
      {!evThermalAlert && !highRotationalTbi && restraintUsed && (
        <div className="mt-1.5 flex items-center gap-1 text-[10px] text-emerald-400/90">
          <ShieldCheck className="h-3 w-3" />
          Restraint &amp; sensor telemetry verified
        </div>
      )}
    </div>
  );
}
