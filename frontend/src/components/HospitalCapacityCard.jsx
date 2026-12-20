import { AnimatePresence, motion } from 'framer-motion';
import { BedDouble, Droplets, Minus, Plus } from 'lucide-react';
import { EASE_CLINICAL, SPRING_TACTILE } from './command-hub/motion';

const BLOOD_KEYS = [
  { key: 'O_NEG', label: 'O-' },
  { key: 'O_POS', label: 'O+' },
  { key: 'A_POS', label: 'A+' },
  { key: 'B_POS', label: 'B+' },
];

export default function HospitalCapacityCard({
  hospitals,
  selectedHospital,
  incomingHospitalIds,
  distanceByHospitalId = {},
  onSelectHospital,
  onAdjustIcuBeds,
  onAdjustBloodUnit,
}) {
  const formatDist = (id) => {
    const m = distanceByHospitalId[id];
    if (typeof m !== 'number' || !Number.isFinite(m)) return '';
    return ` · ${(m / 1000).toFixed(1)} km`;
  };

  return (
    <section
      aria-labelledby="capacity-heading"
      className="card-elevated-shadow flex flex-col gap-gutter-md rounded-rl-lg border border-light-outline bg-light-surface-card p-gutter-lg"
    >
      <header className="flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <BedDouble className="h-5 w-5 text-status-info" aria-hidden="true" />
          <h2 id="capacity-heading" className="font-title text-title-md text-light-on-surface">
            HOSPITAL CAPACITY CONTROLS
          </h2>
        </div>
        <span className="font-label text-label-sm text-light-on-surface-muted">
          NEAREST FIRST
        </span>
      </header>

      {hospitals.length === 0 ? (
        <div className="rounded-rl-md border border-dashed border-light-outline-strong bg-light-surface p-4 text-center font-body text-body-md text-light-on-surface-muted">
          No hospitals loaded yet. Ensure the backend API is running on port 5000 or click{' '}
          <strong className="text-light-on-surface">Reseed Grid</strong>.
        </div>
      ) : (
        <div>
          <label htmlFor="hospital-select" className="sr-only">
            Select Hospital
          </label>
          <select
            id="hospital-select"
            value={selectedHospital?._id || ''}
            onChange={(e) => onSelectHospital(e.target.value)}
            className="w-full rounded-rl-btn border border-light-outline-strong bg-light-surface px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
          >
            {hospitals.map((h) => (
              <option key={h._id} value={h._id}>
                {h.name} ({h.icuBedsAvailable} ICU{formatDist(h._id)}){' '}
                {incomingHospitalIds.has(h._id) ? '★ INCOMING' : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      {selectedHospital && (
        <div className="flex flex-col gap-gutter-md">
          {/* Selected Hospital Summary */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline pb-3">
            <div>
              <h3 className="font-title text-title-md text-light-on-surface">
                {selectedHospital.name}
              </h3>
              <p className="font-mono text-mono-sm text-light-on-surface-muted">
                Trauma Level {selectedHospital.traumaLevel}
                {formatDist(selectedHospital._id)}
                {incomingHospitalIds.has(selectedHospital._id) && (
                  <span className="ml-2 rounded-full bg-emergency-red-surface px-2 py-0.5 font-label text-[10px] font-semibold text-on-emergency-red-surface">
                    RECEIVING PATIENT
                  </span>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {selectedHospital.hasCT && (
                <span className="rounded bg-light-primary-container px-2 py-0.5 font-label text-label-sm text-light-on-primary-container">
                  CT
                </span>
              )}
              {selectedHospital.hasNeuro && (
                <span className="rounded bg-light-primary-container px-2 py-0.5 font-label text-label-sm text-light-on-primary-container">
                  Neurosurgery
                </span>
              )}
              {selectedHospital.pmRahatEmpaneled && (
                <span className="rounded bg-operational-teal-surface px-2 py-0.5 font-label text-label-sm text-on-operational-teal-surface">
                  PM-RAHAT
                </span>
              )}
            </div>
          </div>

          {/* ICU Beds Stepper */}
          <div className="flex items-center justify-between gap-gutter-md rounded-rl-btn border border-light-outline bg-light-surface p-3">
            <div>
              <span className="block font-title text-title-md text-light-on-surface">
                ICU Beds Available
              </span>
              <span
                className={`font-body text-xs ${
                  selectedHospital.icuBedsAvailable === 0
                    ? 'font-semibold text-on-emergency-red-surface'
                    : 'text-light-on-surface-muted'
                }`}
              >
                {selectedHospital.icuBedsAvailable === 0
                  ? '0 beds: Auto-rerouting incoming units'
                  : 'Auto-reroutes if dropped to 0'}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-gutter-sm">
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                transition={SPRING_TACTILE}
                onClick={() => onAdjustIcuBeds(selectedHospital, -1)}
                className="flex h-9 w-9 items-center justify-center rounded-rl-btn border border-light-outline-strong bg-light-surface-card text-light-on-surface transition-colors hover:bg-light-surface-muted"
                aria-label="Decrease ICU beds"
              >
                <Minus className="h-4 w-4" />
              </motion.button>
              <div className="relative flex h-8 w-8 items-center justify-center overflow-hidden">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span
                    key={selectedHospital.icuBedsAvailable}
                    initial={{ y: 10, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: -10, opacity: 0 }}
                    transition={{ duration: 0.2, ease: EASE_CLINICAL }}
                    className={`font-mono text-title-lg tabular-nums ${
                      selectedHospital.icuBedsAvailable === 0
                        ? 'text-on-emergency-red-surface'
                        : 'text-status-info'
                    }`}
                  >
                    {selectedHospital.icuBedsAvailable}
                  </motion.span>
                </AnimatePresence>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                transition={SPRING_TACTILE}
                onClick={() => onAdjustIcuBeds(selectedHospital, 1)}
                className="flex h-9 w-9 items-center justify-center rounded-rl-btn border border-light-outline-strong bg-light-surface-card text-light-on-surface transition-colors hover:bg-light-surface-muted"
                aria-label="Increase ICU beds"
              >
                <Plus className="h-4 w-4" />
              </motion.button>
            </div>
          </div>

          {/* Blood Bank Stock (Units) */}
          <div>
            <h3 className="mb-gutter-sm flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-muted">
              <Droplets className="h-3.5 w-3.5 text-emergency-red" aria-hidden="true" />
              BLOOD BANK STOCK (UNITS)
            </h3>
            <div className="grid grid-cols-2 gap-gutter-sm">
              {BLOOD_KEYS.map(({ key, label }) => {
                const units = selectedHospital.bloodBankStock?.[key] ?? 0;
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between rounded-rl-btn border border-light-outline bg-light-surface px-3 py-2"
                  >
                    <span className="font-title text-title-md text-on-emergency-red-surface">
                      {label}
                    </span>
                    <div className="flex items-center gap-2">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        transition={SPRING_TACTILE}
                        onClick={() => onAdjustBloodUnit(selectedHospital, key, -1)}
                        className="flex h-7 w-7 items-center justify-center rounded border border-light-outline-strong bg-light-surface-card text-light-on-surface transition-colors hover:bg-light-surface-muted"
                        aria-label={`Decrease ${label} units`}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </motion.button>
                      <span className="w-6 text-center font-mono text-mono-md tabular-nums text-light-on-surface">
                        {units}
                      </span>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        transition={SPRING_TACTILE}
                        onClick={() => onAdjustBloodUnit(selectedHospital, key, 1)}
                        className="flex h-7 w-7 items-center justify-center rounded border border-light-outline-strong bg-light-surface-card text-light-on-surface transition-colors hover:bg-light-surface-muted"
                        aria-label={`Increase ${label} units`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </motion.button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
