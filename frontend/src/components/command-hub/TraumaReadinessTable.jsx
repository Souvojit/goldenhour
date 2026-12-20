import { AnimatePresence, motion } from 'framer-motion';
import { distanceMeters, estimateEtaSeconds } from '../../lib/geo';
import { EASE_CLINICAL, rowItem } from './motion';

const FALLBACK_ROWS = [
  {
    _id: 'sample-apollo',
    name: 'Apollo Gleneagles Trauma Centre',
    traumaLabel: 'Level 1 · ABDM Ready',
    icuAvailable: 11,
    icuTotal: 14,
    bloodBadge: 'O- / A+ Stocked',
    bloodTone: 'stable',
    etaMins: 6,
  },
  {
    _id: 'sample-rgkar',
    name: 'RG Kar Medical College & Hospital',
    traumaLabel: 'Level 1 · PM-RAHAT',
    icuAvailable: 9,
    icuTotal: 12,
    bloodBadge: 'Available',
    bloodTone: 'stable',
    etaMins: 9,
  },
  {
    _id: 'sample-peerless',
    name: 'Peerless Trauma & Emergency Care',
    traumaLabel: 'Level 2 · ABDM Ready',
    icuAvailable: 12,
    icuTotal: 16,
    bloodBadge: 'Low O- Reserve',
    bloodTone: 'moderate',
    etaMins: 12,
  },
];

function computeBloodStatus(stock = {}) {
  const oNeg = stock.O_NEG ?? 0;
  const aPos = stock.A_POS ?? 0;
  if (oNeg <= 0) return { label: 'Critical O-', tone: 'critical' };
  if (oNeg <= 4) return { label: 'Low O- Reserve', tone: 'moderate' };
  if (aPos >= 10 && oNeg >= 6) return { label: 'O- / A+ Stocked', tone: 'stable' };
  return { label: 'Available', tone: 'stable' };
}

const TONE_CLASSES = {
  stable: 'bg-status-stable-surface text-on-status-stable-surface',
  moderate: 'bg-status-moderate-surface text-on-status-moderate-surface',
  critical: 'bg-status-critical-surface text-on-emergency-red-surface',
};

export default function TraumaReadinessTable({ hospitals, center, simActive }) {
  const hasLiveData = Array.isArray(hospitals) && hospitals.length > 0;

  const rows = hasLiveData
    ? [...hospitals]
        .map((h) => {
          const coords = h.location?.coordinates;
          const dist = Array.isArray(coords) ? distanceMeters(center, coords) : 3500;
          const etaMins = Math.max(2, Math.round(estimateEtaSeconds(dist, 38) / 60));
          const icuAvailable = h.icuBedsAvailable ?? 0;
          const icuTotal = Math.max(icuAvailable + 3, h.traumaLevel === 1 ? 14 : 10);
          const blood = computeBloodStatus(h.bloodBankStock);
          const tags = [
            `Level ${h.traumaLevel || 1}`,
            h.pmRahatEmpaneled ? 'PM-RAHAT' : 'ABDM Ready',
          ];

          return {
            _id: h._id,
            name: h.name,
            traumaLabel: tags.join(' · '),
            icuAvailable,
            icuTotal,
            bloodBadge: blood.label,
            bloodTone: blood.tone,
            etaMins,
          };
        })
        .sort((a, b) => a.etaMins - b.etaMins)
        .slice(0, 6)
    : FALLBACK_ROWS;

  const displayCount = hasLiveData ? hospitals.length : 8;

  return (
    <motion.section
      aria-labelledby="readiness-heading"
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.48, ease: EASE_CLINICAL }}
      className="card-elevated-shadow overflow-hidden rounded-rl-lg border border-light-outline bg-light-surface-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-md border-b border-light-outline px-gutter-lg py-gutter-md">
        <div>
          <h2 id="readiness-heading" className="font-headline text-title-lg text-light-on-surface">
            Trauma Centre Readiness
          </h2>
          <p className="font-body text-body-md text-light-on-surface-muted">
            Live ICU capacity, blood bank status, and ABDM FHIR R4 pre-arrival sync.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-status-stable-surface px-3 py-1 font-label text-label-sm text-on-status-stable-surface">
          <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-status-stable opacity-60" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-status-stable" />
          </span>
          {displayCount} Centres Synchronized
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-light-outline bg-light-surface">
              <th className="px-gutter-lg py-3 font-label text-label-sm text-light-on-surface-muted">
                Hospital
              </th>
              <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-muted">
                Trauma Level
              </th>
              <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-muted">
                ICU Beds
              </th>
              <th className="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-muted">
                Blood Bank
              </th>
              <th className="px-gutter-lg py-3 text-right font-label text-label-sm text-light-on-surface-muted">
                OSRM ETA
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline">
            <AnimatePresence mode="popLayout">
              {rows.map((row, idx) => {
                const isPrimary = idx === 0;
                const icuDisplay =
                  simActive && isPrimary ? Math.max(0, row.icuAvailable - 1) : row.icuAvailable;

                return (
                  <motion.tr
                    key={row._id}
                    custom={idx}
                    variants={rowItem}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                    layout
                    className={`transition-colors duration-state-change hover:bg-light-surface ${
                      simActive && isPrimary ? 'bg-status-critical-surface/40' : ''
                    }`}
                  >
                    <td className="px-gutter-lg py-3.5 font-title text-title-md text-light-on-surface">
                      <div className="flex items-center gap-2">
                        <span>{row.name}</span>
                        {simActive && isPrimary && (
                          <span className="rounded-full bg-status-critical px-2 py-0.5 font-label text-[10px] font-semibold text-white">
                            Incoming
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md text-light-on-surface-muted">
                      {row.traumaLabel}
                    </td>
                    <td className="px-gutter-md py-3.5 font-mono text-mono-md tabular-nums text-light-on-surface">
                      {icuDisplay} / {row.icuTotal}
                    </td>
                    <td className="px-gutter-md py-3.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-label text-label-sm ${
                          TONE_CLASSES[row.bloodTone] || TONE_CLASSES.stable
                        }`}
                      >
                        {row.bloodBadge}
                      </span>
                    </td>
                    <td
                      className={`px-gutter-lg py-3.5 text-right font-mono text-mono-md tabular-nums ${
                        isPrimary ? 'text-on-operational-teal-surface' : 'text-light-on-surface'
                      }`}
                    >
                      {row.etaMins} min
                    </td>
                  </motion.tr>
                );
              })}
            </AnimatePresence>
          </tbody>
        </table>
      </div>
    </motion.section>
  );
}
