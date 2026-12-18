import { useState } from 'react';
import { ChevronDown, ChevronUp, Flame, ShieldAlert, Zap } from 'lucide-react';

export default function Iso17840RescueSheet({ telemetry }) {
  const [open, setOpen] = useState(true);

  if (!telemetry || (telemetry.propulsionType !== 'EV' && telemetry.propulsionType !== 'CNG')) {
    return null;
  }

  const isEv = telemetry.propulsionType === 'EV';

  return (
    <div className="rounded-2xl border border-amber-500/50 bg-amber-950/30 p-3.5 text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between text-left"
      >
        <span className="flex items-center gap-2 font-extrabold uppercase tracking-wider text-amber-300">
          {isEv ? <Zap className="h-4 w-4 text-amber-400" /> : <Flame className="h-4 w-4 text-amber-400" />}
          ISO 17840 Vehicle Rescue Sheet ({telemetry.propulsionType})
        </span>
        {open ? (
          <ChevronUp className="h-4 w-4 text-amber-300" />
        ) : (
          <ChevronDown className="h-4 w-4 text-amber-300" />
        )}
      </button>

      {open && (
        <div className="mt-2.5 space-y-2 border-t border-amber-500/25 pt-2.5 text-[11px] text-amber-100/90">
          {telemetry.evThermalAlert && (
            <div className="flex items-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/20 px-2.5 py-1.5 font-bold text-rose-200">
              <Flame className="h-3.5 w-3.5 shrink-0 text-rose-400" />
              THERMAL RUNAWAY RISK: Monitor for battery off-gassing &amp; maintain 15m safe perimeter.
            </div>
          )}

          <div className="rounded-lg bg-slate-950/75 p-2.5">
            <div className="font-bold text-amber-300">
              {isEv ? 'HV Battery Cut-Off Loop (400V–800V DC)' : 'CNG High-Pressure Cylinder Isolation'}
            </div>
            <p className="mt-0.5 text-slate-300">
              {isEv
                ? 'Pull yellow/orange first-responder cut-off loop under front hood or C-pillar before extrication. Never pierce orange HV conduits.'
                : 'Close manual quarter-turn cylinder valve in rear compartment; vent cabin before hydraulic cutting.'}
            </p>
          </div>

          <div className="flex items-start gap-2 rounded-lg bg-slate-950/75 p-2.5">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
            <div>
              <span className="font-bold text-white">Undeployed Airbag &amp; Pretensioner Zones:</span>{' '}
              <span className="text-slate-300">
                Keep tools clear of A/B/C pillar gas inflators, steering hub, and seat-belt pretensioner canisters.
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
