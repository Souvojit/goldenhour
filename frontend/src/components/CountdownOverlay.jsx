import { AnimatePresence, motion } from 'framer-motion';
import { Volume2 } from 'lucide-react';
import { EASE_CLINICAL, SPRING_TACTILE } from './command-hub/motion';

const RING_RADIUS = 80;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export default function CountdownOverlay({ countdown, bloodGroup, onCancel, onSendNow }) {
  const isOpen = countdown !== null;
  const progress = isOpen ? Math.max(0, Math.min(1, countdown / 15)) : 0;
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progress);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="countdown-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28, ease: EASE_CLINICAL }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-between bg-light-primary/95 p-6 text-center backdrop-blur-md"
        >
          <motion.div
            initial={{ y: -14, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.35, ease: EASE_CLINICAL }}
            className="mt-4 inline-flex items-center gap-2 rounded-full border border-emergency-red/50 bg-status-critical px-4 py-1.5 font-label text-label-sm uppercase tracking-wider text-white shadow-lg"
          >
            <Volume2 className="h-4 w-4 animate-pulse" aria-hidden="true" />
            Crash Impact Detected
          </motion.div>

          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.92, opacity: 0 }}
            transition={{ duration: 0.36, ease: EASE_CLINICAL }}
            className="my-auto flex flex-col items-center"
          >
            <p className="font-label text-label-sm uppercase tracking-widest text-white/80">
              Dispatching Ambulance In
            </p>

            <div className="relative my-5 flex h-48 w-48 items-center justify-center">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 184 184" aria-hidden="true">
                <circle
                  cx="92"
                  cy="92"
                  r={RING_RADIUS}
                  fill="rgba(220, 38, 38, 0.16)"
                  stroke="rgba(255, 255, 255, 0.16)"
                  strokeWidth="10"
                />
                <motion.circle
                  cx="92"
                  cy="92"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="#E5484D"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  animate={{ strokeDashoffset }}
                  transition={{ duration: 0.85, ease: 'linear' }}
                />
              </svg>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={countdown}
                  initial={{ scale: 1.25, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.8, opacity: 0 }}
                  transition={{ duration: 0.22, ease: EASE_CLINICAL }}
                  className="absolute font-mono text-7xl font-bold tabular-nums text-white"
                >
                  {countdown}
                </motion.span>
              </AnimatePresence>
            </div>

            <p className="max-w-xs font-body text-body-md text-white/85">
              Sending Medical ID ({bloodGroup}) &amp; GPS coordinates to the nearest Trauma Unit
              and Hospital Command.
            </p>
          </motion.div>

          <motion.div
            initial={{ y: 18, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.35, ease: EASE_CLINICAL }}
            className="flex w-full max-w-sm flex-col gap-3"
          >
            <motion.button
              type="button"
              onClick={onCancel}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.96 }}
              transition={SPRING_TACTILE}
              className="w-full rounded-rl-btn bg-operational-teal py-4 font-label text-label-lg text-white shadow-lg transition-colors hover:opacity-95"
            >
              I am Safe — Cancel SOS
            </motion.button>
            <motion.button
              type="button"
              onClick={onSendNow}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              transition={SPRING_TACTILE}
              className="w-full rounded-rl-btn border border-white/25 bg-status-critical py-3.5 font-label text-label-lg text-white transition-opacity hover:opacity-95"
            >
              Send SOS Now
            </motion.button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
