import { Eye, ShieldCheck } from 'lucide-react';

export const BYSTANDER_TAGS = [
  '2-Wheeler Skid',
  'Head-On Collision',
  'Pedestrian Hit',
  'Trapped Inside',
  'Heavy Bleeding',
];

const FIRST_AID_REMINDERS = [
  'Do NOT remove a motorcyclist’s helmet unless the airway is blocked.',
  'Apply firm direct pressure on heavy bleeding; do not move the spine unless fire/traffic threatens.',
  'Keep the victim warm and monitor breathing until Resque Life paramedics arrive.',
];

export default function BystanderForm({
  selectedTags,
  onToggleTag,
  note,
  onChangeNote,
  readOnly = false,
}) {
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-amber-500/40 bg-slate-900 p-4 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Eye className="h-5 w-5 text-amber-400" />
            <h1 className="text-base font-extrabold text-white">Good Samaritan Witness Report</h1>
          </div>
          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
            Instant SOS
          </span>
        </div>
        <p className="mt-1.5 text-xs text-slate-400">
          No countdown delay — dispatches the nearest ambulance &amp; trauma bed immediately.
        </p>

        {!readOnly && (
          <>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {BYSTANDER_TAGS.map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onToggleTag(tag)}
                    className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                      active
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {active ? `✓ ${tag}` : `+ ${tag}`}
                  </button>
                );
              })}
            </div>

            <textarea
              rows={2}
              value={note}
              onChange={(e) => onChangeNote(e.target.value)}
              placeholder="Optional note (e.g. near pillar 42, 2 riders injured)..."
              className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
            />
          </>
        )}
      </div>

      {/* Rah-Veer / Good Samaritan Shield (Motor Vehicles Act Sec. 134A) */}
      <div className="rounded-2xl border border-emerald-500/35 bg-emerald-950/25 p-3.5 text-xs">
        <div className="flex items-center gap-2 font-extrabold text-emerald-300">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
          Rah-Veer / Good Samaritan Shield (Motor Vehicles Act Sec. 134A)
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-emerald-100/85">
          You are legally protected from civil/criminal liability and cannot be forced to share
          personal details or stay at the hospital when helping crash victims.
        </p>
        <ul className="mt-2 space-y-1 border-t border-emerald-500/20 pt-2 text-[11px] text-slate-200">
          {FIRST_AID_REMINDERS.map((tip) => (
            <li key={tip} className="flex items-start gap-1.5">
              <span className="mt-0.5 text-emerald-400">•</span>
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
