import { AlertOctagon, CheckSquare, Stethoscope } from 'lucide-react';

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
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-200">
          <Stethoscope className="h-4 w-4 text-sky-400" />
          ACS 2021 Field Triage Engine
        </div>
        <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold text-sky-300">
          Deterministic Clinical Rules — Non-LLM
        </span>
      </div>

      {/* ACS 2021 RED Criteria */}
      <div className="mt-3 rounded-xl border border-rose-500/35 bg-rose-950/25 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-rose-300">
            <AlertOctagon className="h-3.5 w-3.5 text-rose-400" />
            ACS 2021 RED Criteria
          </span>
          {isRedTrauma && (
            <span className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-black text-white">
              RED TRAUMA
            </span>
          )}
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {ACS_RED_CRITERIA.map((criterion) => {
            const active = triageNotes.includes(criterion);
            return (
              <button
                key={criterion}
                type="button"
                onClick={() =>
                  onToggleRedCriterion ? onToggleRedCriterion(criterion) : onToggleTag(criterion)
                }
                className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold transition active:scale-95 ${
                  active
                    ? 'border-rose-400 bg-rose-600 text-white shadow'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-rose-500/50 hover:text-white'
                }`}
              >
                {active ? `✓ ${criterion}` : `+ ${criterion}`}
              </button>
            );
          })}
        </div>

        {activeRedCriteria.length > 0 && (
          <div className="mt-3 border-t border-rose-500/25 pt-2.5">
            <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              <CheckSquare className="h-3.5 w-3.5" />
              MoHFW Trauma Action Checklist
            </div>
            <ul className="mt-1.5 grid grid-cols-1 gap-1 text-[11px] text-slate-200">
              {MOHFW_CHECKLIST.map((item) => (
                <li
                  key={item}
                  className="flex items-center gap-1.5 rounded-lg bg-slate-950/75 px-2.5 py-1"
                >
                  <span className="text-emerald-400">▸</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Injury Tags */}
      <div className="mt-3">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Injury &amp; Resource Tags
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {TRIAGE_TAGS.map((tag) => {
            const active = triageNotes.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => onToggleTag(tag)}
                className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold transition active:scale-95 ${
                  active
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200 shadow-sm'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                {active ? `✓ ${tag}` : `+ ${tag}`}
              </button>
            );
          })}
        </div>
      </div>

      {/* Severity Selector */}
      <div className="mt-4">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Trauma Severity
        </div>
        <div className="mt-1.5 grid grid-cols-3 gap-2">
          {SEVERITIES.map((sev) => {
            const selected = severity === sev;
            const activeStyle =
              sev === 'CRITICAL'
                ? 'border-rose-500 bg-rose-600 text-white'
                : sev === 'MODERATE'
                ? 'border-amber-500 bg-amber-600 text-white'
                : 'border-emerald-500 bg-emerald-600 text-white';

            return (
              <button
                key={sev}
                type="button"
                onClick={() => onChangeSeverity(sev)}
                className={`rounded-xl border py-2 text-xs font-extrabold transition ${
                  selected
                    ? activeStyle
                    : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                }`}
              >
                {sev}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
