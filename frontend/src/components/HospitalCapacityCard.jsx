import { BedDouble, Droplets, Minus, Plus } from 'lucide-react';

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
    return ` • ${(m / 1000).toFixed(1)} km`;
  };

  return (
    <div className="flex-1 rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-white">
          <BedDouble className="h-4 w-4 text-sky-400" />
          Hospital Capacity Controls
        </h2>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Nearest First
        </span>
      </div>

      {hospitals.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-4 text-center text-xs text-slate-400">
          No hospitals loaded yet. Ensure the backend API is running on port 5000 or click{' '}
          <strong className="text-slate-200">Reseed Grid</strong>.
        </div>
      ) : (
        <select
          value={selectedHospital?._id || ''}
          onChange={(e) => onSelectHospital(e.target.value)}
          className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white focus:border-sky-500 focus:outline-none"
        >
          {hospitals.map((h) => (
            <option key={h._id} value={h._id}>
              {h.name} ({h.icuBedsAvailable} ICU{formatDist(h._id)}){' '}
              {incomingHospitalIds.has(h._id) ? '★ INCOMING' : ''}
            </option>
          ))}
        </select>
      )}

      {selectedHospital && (
        <div className="mt-3 space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-extrabold text-white">{selectedHospital.name}</div>
              <div className="text-xs text-slate-400">
                Trauma Level {selectedHospital.traumaLevel}
                {formatDist(selectedHospital._id)}
                {incomingHospitalIds.has(selectedHospital._id) && (
                  <span className="ml-2 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                    RECEIVING PATIENT
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {selectedHospital.hasCT && (
                  <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                    CT
                  </span>
                )}
                {selectedHospital.hasNeuro && (
                  <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-bold text-purple-300">
                    Neurosurgery
                  </span>
                )}
                {selectedHospital.pmRahatEmpaneled && (
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                    PM-RAHAT
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 p-3">
            <div>
              <div className="text-xs font-bold text-slate-300">ICU Beds Available</div>
              <div className="text-[11px] text-slate-500">
                Auto-reroutes incoming ambulances if dropped to 0
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onAdjustIcuBeds(selectedHospital, -1)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                aria-label="Decrease ICU beds"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-8 text-center font-mono text-lg font-black text-sky-400">
                {selectedHospital.icuBedsAvailable}
              </span>
              <button
                type="button"
                onClick={() => onAdjustIcuBeds(selectedHospital, 1)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                aria-label="Increase ICU beds"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-300">
              <Droplets className="h-3.5 w-3.5 text-rose-400" />
              Blood Bank Stock (Units)
            </div>
            <div className="grid grid-cols-2 gap-2">
              {BLOOD_KEYS.map(({ key, label }) => {
                const units = selectedHospital.bloodBankStock?.[key] ?? 0;
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-2"
                  >
                    <span className="text-xs font-extrabold text-rose-300">{label}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onAdjustBloodUnit(selectedHospital, key, -1)}
                        className="flex h-6 w-6 items-center justify-center rounded bg-slate-800 text-slate-300 hover:bg-slate-700"
                        aria-label={`Decrease ${label}`}
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-6 text-center font-mono text-xs font-bold text-white">
                        {units}
                      </span>
                      <button
                        type="button"
                        onClick={() => onAdjustBloodUnit(selectedHospital, key, 1)}
                        className="flex h-6 w-6 items-center justify-center rounded bg-slate-800 text-slate-300 hover:bg-slate-700"
                        aria-label={`Increase ${label}`}
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
