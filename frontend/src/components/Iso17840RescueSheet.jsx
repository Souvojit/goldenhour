import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ChevronUp, Flame, ShieldAlert, Zap } from 'lucide-react';
import { EASE_CLINICAL } from './command-hub/motion';

export default function Iso17840RescueSheet({ telemetry }) {
  const [open, setOpen] = useState(true);

  if (!telemetry || (telemetry.propulsionType !== 'EV' && telemetry.propulsionType !== 'CNG')) {
    return null;
  }

  const isEv = telemetry.propulsionType === 'EV';

  return (
    <div className="card-elevated-shadow rounded-rl-lg border border-status-moderate bg-status-moderate-surface/70 p-gutter-md">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between text-left"
      >
        <span className="flex items-center gap-2 font-title text-title-md text-on-status-moderate-surface">
          {isEv ? (
            <Zap className="h-4 w-4 shrink-0 text-status-high" aria-hidden="true" />
          ) : (
            <Flame className="h-4 w-4 shrink-0 text-status-high" aria-hidden="true" />
          )}
          ISO 17840 Vehicle Rescue Sheet ({telemetry.propulsionType})
        </span>
        {open ? (
          <ChevronUp className="h-4 w-4 text-on-status-moderate-surface" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 text-on-status-moderate-surface" aria-hidden="true" />
        )}
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="iso-body"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: EASE_CLINICAL }}
            className="overflow-hidden"
          >
            <div className="mt-3 space-y-2.5 border-t border-status-moderate/30 pt-3">
              {telemetry.evThermalAlert && (
                <div className="flex items-center gap-2 rounded-rl-btn border border-emergency-red bg-emergency-red-surface px-3 py-2 font-label text-label-sm text-on-emergency-red-surface">
                  <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    THERMAL RUNAWAY RISK: Monitor for battery off-gassing &amp; maintain 15m safe
                    perimeter.
                  </span>
                </div>
              )}

              <div className="rounded-rl-btn border border-light-outline bg-light-surface-card p-3">
                <div className="font-title text-title-md text-light-on-surface">
                  {isEv
                    ? 'HV Battery Cut-Off Loop (400V–800V DC)'
                    : 'CNG High-Pressure Cylinder Isolation'}
                </div>
                <p className="mt-1 font-body text-body-md text-light-on-surface-muted">
                  {isEv
                    ? 'Pull yellow/orange first-responder cut-off loop under front hood or C-pillar before extrication. Never pierce orange HV conduits.'
                    : 'Close manual quarter-turn cylinder valve in rear compartment; vent cabin before hydraulic cutting.'}
                </p>
              </div>

              <div className="flex items-start gap-2 rounded-rl-btn border border-light-outline bg-light-surface-card p-3">
                <ShieldAlert
                  className="mt-0.5 h-4 w-4 shrink-0 text-status-critical"
                  aria-hidden="true"
                />
                <div className="font-body text-body-md text-light-on-surface-muted">
                  <span className="font-title text-title-md text-light-on-surface">
                    Undeployed Airbag &amp; Pretensioner Zones:
                  </span>{' '}
                  Keep tools clear of A/B/C pillar gas inflators, steering hub, and seat-belt
                  pretensioner canisters.
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
