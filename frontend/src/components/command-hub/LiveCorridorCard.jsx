import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Map as MapIcon } from 'lucide-react';
import { EASE_CLINICAL, scaleInCard } from './motion';

// Cubic-bezier helper matching SVG path: M 95 190 C 165 185, 210 125, 285 110 S 360 75, 382 62
// Evaluated across two smooth cubic segments so the ambulance marker rides directly along the road curve.
function sampleCubic(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  const x =
    mt * mt * mt * p0[0] +
    3 * mt * mt * t * p1[0] +
    3 * mt * t * t * p2[0] +
    t * t * t * p3[0];
  const y =
    mt * mt * mt * p0[1] +
    3 * mt * mt * t * p1[1] +
    3 * mt * t * t * p2[1] +
    t * t * t * p3[1];
  return [x, y];
}

function getPointOnCorridor(progress) {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= 0.62) {
    const t = p / 0.62;
    return sampleCubic([95, 190], [165, 185], [210, 125], [285, 110], t);
  }
  const t = (p - 0.62) / 0.38;
  // Smooth S reflection of (210,125) across (285,110) => (360, 95)
  return sampleCubic([285, 110], [360, 95], [360, 75], [382, 62], t);
}

export default function LiveCorridorCard({
  connected,
  coordLabel,
  simActive,
  slaDisplay,
}) {
  // Subtle continuous ambulance transit when active; steady patrol hover when idle
  const [ambProgress, setAmbProgress] = useState(0.42);

  useEffect(() => {
    let rafId;
    let startTime = performance.now();

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setAmbProgress(simActive ? 0.68 : 0.42);
      return undefined;
    }

    const cycleMs = simActive ? 6500 : 11000;

    const tick = (now) => {
      const elapsed = now - startTime;
      const raw = (elapsed % cycleMs) / cycleMs;
      if (simActive) {
        // Dispatch progression: crash site (0.04) -> trauma centre (0.94)
        const eased = raw < 0.85 ? raw / 0.85 : 1;
        setAmbProgress(0.05 + 0.89 * (1 - Math.pow(1 - eased, 2.2)));
      } else {
        // Gentle ambient breathing motion around mid-corridor (0.34 -> 0.56)
        setAmbProgress(0.45 + 0.11 * Math.sin(raw * Math.PI * 2));
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [simActive]);

  const [ambX, ambY] = getPointOnCorridor(ambProgress);

  return (
    <motion.div
      variants={scaleInCard}
      whileHover={{ y: -3 }}
      transition={{ duration: 0.28, ease: EASE_CLINICAL }}
      className="card-elevated-shadow overflow-hidden rounded-rl-lg border border-light-outline bg-light-surface-card transition-shadow duration-card-hover hover:card-elevated-shadow-hover"
    >
      {/* Map Card Header */}
      <div className="flex items-center justify-between border-b border-light-outline px-gutter-lg py-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <MapIcon className="h-[18px] w-[18px] text-operational-teal" aria-hidden="true" />
          <span className="font-title text-title-md text-light-on-surface">
            Live Corridor Telemetry
          </span>
        </div>
        <span className="rounded border border-light-outline bg-light-surface px-2 py-0.5 font-mono text-mono-sm text-light-on-surface-muted">
          OSRM · Leaflet
        </span>
      </div>

      {/* Vector Light OpenStreetMap-inspired Corridor Visualization */}
      <div className="relative h-64 w-full overflow-hidden bg-light-surface">
        <svg
          viewBox="0 0 460 260"
          className="h-full w-full"
          role="img"
          aria-label={`Live ambulance routing corridor map around ${coordLabel}`}
        >
          {/* Subtle map grid & blocks */}
          <rect width="460" height="260" fill="#F7F9FC" />
          <g stroke="#E8EEF5" strokeWidth="1">
            <line x1="0" y1="52" x2="460" y2="52" />
            <line x1="0" y1="104" x2="460" y2="104" />
            <line x1="0" y1="156" x2="460" y2="156" />
            <line x1="0" y1="208" x2="460" y2="208" />
            <line x1="92" y1="0" x2="92" y2="260" />
            <line x1="184" y1="0" x2="184" y2="260" />
            <line x1="276" y1="0" x2="276" y2="260" />
            <line x1="368" y1="0" x2="368" y2="260" />
          </g>

          {/* Secondary roads */}
          <path
            d="M 20 220 Q 140 190 240 140 T 440 40"
            fill="none"
            stroke="#E0E3E6"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <path
            d="M 60 30 L 180 120 L 320 220"
            fill="none"
            stroke="#E0E3E6"
            strokeWidth="4"
            strokeLinecap="round"
          />

          {/* Soft glow halo beneath active OSRM route when dispatching */}
          {simActive && (
            <path
              d="M 95 190 C 165 185, 210 125, 285 110 S 360 75, 382 62"
              fill="none"
              stroke="#0D9488"
              strokeOpacity="0.18"
              strokeWidth="10"
              strokeLinecap="round"
            />
          )}

          {/* Active OSRM Primary Route */}
          <path
            d="M 95 190 C 165 185, 210 125, 285 110 S 360 75, 382 62"
            fill="none"
            stroke="#0D9488"
            strokeWidth="3.5"
            strokeLinecap="round"
            className="rl-route-dash"
          />

          {/* Incident / Crash Node (Left) */}
          <g transform="translate(95, 190)">
            <circle
              r={simActive ? 18 : 14}
              fill="#FFEDEB"
              className="rl-pulse-ring"
            />
            {simActive && (
              <circle
                r="14"
                fill="none"
                stroke="#E5484D"
                strokeOpacity="0.45"
                strokeWidth="1.5"
                className="rl-pulse-ring"
              />
            )}
            <circle r="7" fill="#E5484D" stroke="#FFFFFF" strokeWidth="2" />
          </g>

          {/* Trauma Centre Marker (Destination) */}
          <g transform="translate(382, 62)">
            <circle r="12" fill="#E6F7F5" stroke="#0D9488" strokeWidth="2" />
            <path
              d="M -4 0 H 4 M 0 -4 V 4"
              stroke="#0D9488"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>

          {/* Ambulance Unit Marker (Smoothly rides OSRM path) */}
          <g transform={`translate(${ambX.toFixed(2)}, ${ambY.toFixed(2)})`}>
            {simActive && (
              <circle r="19" fill="#142B4A" fillOpacity="0.12" className="rl-pulse-ring" />
            )}
            <rect
              x="-14"
              y="-11"
              width="28"
              height="22"
              rx="6"
              fill={simActive ? '#E5484D' : '#142B4A'}
              stroke="#FFFFFF"
              strokeWidth="2"
            />
            <path
              d="M -5 0 H 5 M 0 -5 V 5"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
        </svg>

        {/* Active Dispatch Chip (top-right inside map preview when live/sim) */}
        {simActive && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.94 }}
            transition={{ duration: 0.3, ease: EASE_CLINICAL }}
            className="card-elevated-shadow absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-emergency-red/40 bg-status-critical-surface px-2.5 py-1 font-label text-label-sm text-on-emergency-red-surface"
          >
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emergency-red" />
            <span>Unit En Route</span>
          </motion.div>
        )}

        {/* Floating Legend Pill */}
        <div className="card-elevated-shadow absolute bottom-3 left-3 flex items-center gap-gutter-md rounded-rl-btn border border-light-outline bg-light-surface-card px-3 py-1.5">
          <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface">
            <span className="h-2 w-2 rounded-full bg-emergency-red" aria-hidden="true" />
            Crash Site
          </span>
          <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface">
            <span className="h-2 w-2 rounded-full bg-operational-teal" aria-hidden="true" />
            Trauma Centre
          </span>
        </div>
      </div>

      {/* Map Card Footer Metrics */}
      <div className="grid grid-cols-3 gap-gutter-sm border-t border-light-outline bg-light-surface-card px-gutter-lg py-gutter-md">
        <div className="min-w-0">
          <span className="block font-label text-label-sm text-light-on-surface-muted">
            NHAI SLA
          </span>
          <span
            className={`font-mono text-mono-md tabular-nums ${
              simActive ? 'text-on-emergency-red-surface' : 'text-light-on-surface'
            }`}
          >
            {slaDisplay}
          </span>
        </div>
        <div className="min-w-0">
          <span className="block font-label text-label-sm text-light-on-surface-muted">
            Golden Hour
          </span>
          <span className="font-mono text-mono-md tabular-nums text-on-operational-teal-surface">
            60m Window
          </span>
        </div>
        <div className="min-w-0">
          <span className="block font-label text-label-sm text-light-on-surface-muted">
            Socket.io
          </span>
          <span
            className={`font-mono text-mono-md tabular-nums ${
              connected ? 'text-on-status-stable-surface' : 'text-on-emergency-red-surface'
            }`}
          >
            {connected ? 'Connected' : 'Offline'}
          </span>
        </div>
      </div>
    </motion.div>
  );
}
