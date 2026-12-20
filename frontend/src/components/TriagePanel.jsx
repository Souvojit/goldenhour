import { AnimatePresence, motion } from 'framer-motion';
import { CheckSquare, Stethoscope } from 'lucide-react';
import { EASE_CLINICAL, SPRING_TACTILE } from './command-hub/motion';

const TRIAGE_TAGS = [
  'Head Trauma',
  'Heavy Bleeding',
  'Fracture',
  'Unconscious',
  'O-Neg Blood Needed',
];

export const ACS_RED_CRITERIA = [
  'Motor GCS < 6',
  'SpO2 < 90%',
  'RR < 10 or > 29',
  'SBP < 90 mmHg',
  'Major Hemorrhage',
];

const MOHFW_CHECKLIST = [
  'IV Tranexamic Acid (TXA) 1g within 3h',
  'Apply Pelvic Binder',
  'Avoid glucocorticoids in TBI',
  'Log Tourniquet Time',
];

const SEVERITIES = ['LOW', 'MODERATE', 'CRITICAL'];

export default function TriagePanel({
  triageNotes = [],
  severity = 'CRITICAL',
  onToggleTag,
  onToggleRedCriterion,
  onChangeSeverity,
}) {
  const activeRedCriteria = ACS_RED_CRITERIA.filter((c) => triageNotes.includes(c));
  const isRedTrauma = activeRedCriteria.length > 0 || severity === 'CRITICAL';

  return (
    <section
      aria-labelledby="triage-heading"
      className="card-elevated-shadow flex flex-col gap-gutter-md rounded-rl-lg border border-light-outline bg-light-surface-card p-gutter-lg"
    >
      <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <Stethoscope className="h-5 w-5 text-status-info" aria-hidden="true" />
          <h2 id="triage-heading" className="font-title text-title-lg text-light-on-surface">
            ACS 2021 Field Triage Engine
          </h2>
        </div>
        <span className="rounded-full bg-light-primary-container px-3 py-1 font-label text-label-sm text-light-on-primary-container">
          Deterministic Rules — Non-LLM
        </span>
      </header>

      {/* ACS 2021 RED Criteria */}
      <div className="flex flex-col gap-gutter-sm rounded-rl-md border border-emergency-red bg-emergency-red-surface p-gutter-md">
        <div className="flex items-center justify-between gap-gutter-sm">
          <span className="font-label text-label-sm text-on-emergency-red-surface">
            ACS 2021 RED CRITERIA
          </span>
          {isRedTrauma && (
            <span className="rounded-full bg-status-critical px-2.5 py-0.5 font-label text-label-sm text-light-on-primary">
              RED TRAUMA
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-gutter-sm">
          {ACS_RED_CRITERIA.map((criterion) => {
            const active = triageNotes.includes(criterion);
            return (
              <motion.button
                key={criterion}
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.95 }}
                transition={SPRING_TACTILE}
                onClick={() =>
                  onToggleRedCriterion ? onToggleRedCriterion(criterion) : onToggleTag(criterion)
                }
                className={`rounded-rl-btn border px-3 py-1.5 font-label text-label-sm transition-colors duration-state-change ${
                  active
                    ? 'border-light-primary bg-light-primary text-light-on-primary shadow-sm'
                    : 'border-light-outline-strong bg-light-surface-card text-light-on-surface hover:bg-light-surface'
                }`}
              >
                {active ? `✓ ${criterion}` : `+ ${criterion}`}
              </motion.button>
            );
          })}
        </div>

        <AnimatePresence initial={false}>
          {activeRedCriteria.length > 0 && (
            <motion.div
              key="mohfw-checklist"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.24, ease: EASE_CLINICAL }}
              className="overflow-hidden"
            >
              <div className="mt-2 border-t border-emergency-red/30 pt-2.5">
                <div className="flex items-center gap-1.5 font-label text-label-sm text-on-emergency-red-surface">
                  <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  MoHFW Trauma Action Checklist
                </div>
                <ul className="mt-1.5 grid grid-cols-1 gap-1.5 font-body text-body-md text-light-on-surface">
                  {MOHFW_CHECKLIST.map((item) => (
                    <li
                      key={item}
                      className="flex items-center gap-2 rounded-rl-btn border border-light-outline bg-light-surface-card px-3 py-1.5"
                    >
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-operational-teal" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Injury & Resource Tags */}
      <div>
        <h3 className="mb-gutter-sm font-label text-label-sm text-light-on-surface-muted">
          INJURY &amp; RESOURCE TAGS
        </h3>
        <div className="flex flex-wrap gap-gutter-sm">
          {TRIAGE_TAGS.map((tag) => {
            const active = triageNotes.includes(tag);
            return (
              <motion.button
                key={tag}
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.95 }}
                transition={SPRING_TACTILE}
                onClick={() => onToggleTag(tag)}
                className={`rounded-rl-btn border px-3 py-1.5 font-label text-label-sm transition-colors duration-state-change ${
                  active
                    ? 'border-light-primary bg-light-primary text-light-on-primary shadow-sm'
                    : 'border-light-outline-strong bg-light-surface text-light-on-surface hover:bg-light-surface-muted'
                }`}
              >
                {active ? `✓ ${tag}` : `+ ${tag}`}
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Trauma Severity */}
      <div>
        <h3 className="mb-gutter-sm font-label text-label-sm text-light-on-surface-muted">
          TRAUMA SEVERITY
        </h3>
        <div className="grid grid-cols-3 gap-gutter-sm" role="group" aria-label="Trauma Severity">
          {SEVERITIES.map((sev) => {
            const selected = severity === sev;
            const activeStyle =
              sev === 'CRITICAL'
                ? 'border-status-critical bg-status-critical text-light-on-primary'
                : 'border-light-primary bg-light-primary text-light-on-primary';

            return (
              <motion.button
                key={sev}
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                transition={SPRING_TACTILE}
                onClick={() => onChangeSeverity(sev)}
                className={`rounded-rl-btn border px-3 py-2.5 font-label text-label-sm transition-colors duration-state-change ${
                  selected
                    ? activeStyle
                    : 'border-light-outline-strong bg-light-surface text-light-on-surface-muted hover:bg-light-surface-muted'
                }`}
              >
                {sev}
              </motion.button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
