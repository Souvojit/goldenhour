import { Volume2 } from 'lucide-react';

export default function CountdownOverlay({ countdown, bloodGroup, onCancel, onSendNow }) {
  if (countdown === null) return null;

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-between bg-rose-950/95 p-6 text-center backdrop-blur-md">
      <div className="mt-4 flex items-center gap-2 rounded-full border border-rose-400/40 bg-rose-500/20 px-4 py-1.5 text-sm font-bold uppercase tracking-wider text-rose-200 animate-pulse">
        <Volume2 className="h-4 w-4" />
        Crash Impact Detected
      </div>

      <div className="my-auto flex flex-col items-center">
        <p className="text-sm font-semibold uppercase tracking-widest text-rose-200">
          Dispatching Ambulance In
        </p>
        <div className="my-4 flex h-44 w-44 items-center justify-center rounded-full border-8 border-rose-400 bg-rose-600/30 text-7xl font-black text-white shadow-[0_0_60px_rgba(244,63,94,0.7)] animate-pulse-fast">
          {countdown}
        </div>
        <p className="max-w-xs text-sm text-rose-100">
          Sending Medical ID ({bloodGroup}) &amp; GPS coordinates to nearest Trauma Unit and
          Hospital.
        </p>
      </div>

      <div className="flex w-full max-w-sm flex-col gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="w-full rounded-2xl bg-emerald-500 py-5 text-lg font-black text-slate-950 shadow-xl shadow-emerald-500/30 transition active:scale-95 hover:bg-emerald-400"
        >
          I am Safe — Cancel SOS
        </button>
        <button
          type="button"
          onClick={onSendNow}
          className="w-full rounded-2xl border border-rose-400/50 bg-rose-700/80 py-3.5 text-sm font-bold text-white transition hover:bg-rose-600"
        >
          Send SOS Now
        </button>
      </div>
    </div>
  );
}
