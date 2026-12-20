import { motion } from 'framer-motion';
import { Eye, ShieldCheck } from 'lucide-react';
import { SPRING_TACTILE } from './command-hub/motion';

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
  'Keep the victim warm and monitor breathing until Rescue Life paramedics arrive.',
];

export default function BystanderForm({
  selectedTags,
  onToggleTag,
  note,
  onChangeNote,
  readOnly = false,
}) {
  return (
    <div className="flex flex-col gap-gutter-md">
      <div className="card-elevated-shadow rounded-rl-lg border border-light-outline bg-light-surface-card p-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-gutter-sm">
            <span className="flex h-9 w-9 items-center justify-center rounded-rl-btn bg-status-moderate-surface text-on-status-moderate-surface">
              <Eye className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="font-title text-title-lg text-light-on-surface">
              Good Samaritan Witness Report
            </h2>
          </div>
          <span className="rounded-full bg-status-moderate-surface px-2.5 py-1 font-label text-label-sm text-on-status-moderate-surface">
            Instant SOS
          </span>
        </div>
        <p className="mt-2 font-body text-body-md text-light-on-surface-muted">
          No countdown delay — dispatches the nearest ambulance &amp; trauma bed immediately.
        </p>

        {!readOnly && (
          <>
            <div className="mt-4 flex flex-wrap gap-2">
              {BYSTANDER_TAGS.map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <motion.button
                    key={tag}
                    type="button"
                    onClick={() => onToggleTag(tag)}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.95 }}
                    transition={SPRING_TACTILE}
                    className={`rounded-rl-btn border px-3 py-1.5 font-label text-label-sm transition-colors duration-state-change ${
                      active
                        ? 'border-light-primary bg-light-primary-container text-light-on-primary-container'
                        : 'border-light-outline-strong bg-light-surface text-light-on-surface-muted hover:bg-light-surface-muted hover:text-light-on-surface'
                    }`}
                  >
                    {active ? `✓ ${tag}` : `+ ${tag}`}
                  </motion.button>
                );
              })}
            </div>

            <textarea
              rows={2}
              value={note}
              onChange={(e) => onChangeNote(e.target.value)}
              placeholder="Optional note (e.g. near pillar 42, 2 riders injured)..."
              className="mt-3 w-full rounded-rl-btn border border-light-outline-strong bg-light-surface px-3 py-2.5 font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-muted/70 focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
            />
          </>
        )}
      </div>

      {/* First Aid Quick Checklist */}
      <div className="rounded-rl-lg border border-operational-teal/40 bg-operational-teal-surface/70 p-gutter-md">
        <div className="flex items-center gap-2 font-title text-title-md text-on-operational-teal-surface">
          <ShieldCheck className="h-4 w-4 shrink-0 text-operational-teal" aria-hidden="true" />
          First Aid Until Paramedics Arrive
        </div>
        <ul className="mt-2 space-y-1.5 border-t border-operational-teal/20 pt-2 font-body text-body-md text-on-operational-teal-surface">
          {FIRST_AID_REMINDERS.map((tip) => (
            <li key={tip} className="flex items-start gap-2">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-operational-teal" />
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
