import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  ArrowRight,
  BedDouble,
  Building2,
  CheckCircle2,
  Database,
  ExternalLink,
  Play,
} from 'lucide-react';
import CommandBar from '../components/command-hub/CommandBar';
import LiveCorridorCard from '../components/command-hub/LiveCorridorCard';
import TraumaReadinessTable from '../components/command-hub/TraumaReadinessTable';
import {
  EASE_CLINICAL,
  SPRING_TACTILE,
  fadeUpItem,
  slideDownBanner,
  staggerContainer,
} from '../components/command-hub/motion';
import { useGoldenHourSocket } from '../hooks/useGoldenHourSocket';
import { api } from '../lib/api';

function formatCountdown(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function AnimatedStatValue({ value, className }) {
  return (
    <div className="relative h-10 overflow-hidden">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.p
          key={String(value)}
          initial={{ y: 14, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -14, opacity: 0 }}
          transition={{ duration: 0.28, ease: EASE_CLINICAL }}
          className={className}
        >
          {value}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

const ROLE_CARDS = [
  {
    id: 'victim-app',
    title: 'Victim / Bystander App',
    path: '/victim',
    routeLabel: '/victim',
    description:
      'Mobile-first SOS trigger with cached Medical ID, 3-gate crash filter, Bystander Sec. 134A mode, offline 112 SMS fallback, and live ETA tracking.',
    bullets: [
      '3-gate false-alarm crash filtering',
      'Offline SMS fallback to 112',
    ],
    iconTileClass: 'bg-emergency-red-surface text-on-emergency-red-surface',
    checkClass: 'text-emergency-red',
    isSosBadge: true,
    delay: 0.05,
  },
  {
    id: 'paramedic-console',
    title: 'Paramedic Console',
    path: '/ambulance',
    routeLabel: '/ambulance',
    description:
      'Responder dispatch console with OSRM road-snapped navigation, crash biomechanics telemetry, ISO 17840 EV/CNG sheets, and ACS 2021 triage.',
    bullets: [
      'ACS 2021 deterministic clinical triage',
      'ISO 17840 EV/CNG rescue instructions',
    ],
    iconTileClass: 'bg-status-high-surface text-status-high',
    checkClass: 'text-status-high',
    Icon: Ambulance,
    delay: 0.12,
  },
  {
    id: 'hospital-command',
    title: 'Hospital Trauma Command',
    path: '/hospital',
    routeLabel: '/hospital',
    description:
      'Full-screen trauma command map with live fleet tracking, NHAI 10m SLA & Golden Hour timers, PM-RAHAT pre-auth, and ABDM FHIR R4 handover.',
    bullets: [
      'ICU bed & blood bank readiness',
      'PM-RAHAT & ABDM FHIR R4 handover',
    ],
    iconTileClass: 'bg-operational-teal-surface text-on-operational-teal-surface',
    checkClass: 'text-operational-teal',
    Icon: Building2,
    delay: 0.19,
  },
];

export default function LandingPage() {
  const {
    hospitals,
    ambulances,
    incidents,
    center,
    connected,
    refreshState,
  } = useGoldenHourSocket();

  const [simPreview, setSimPreview] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [slaSeconds, setSlaSeconds] = useState(522); // 08:42 matching Stitch Command Hub
  const simBannerRef = useRef(null);

  const hasLiveIncident = incidents.length > 0;
  const isAlertActive = simPreview || hasLiveIncident;
  const activeIncident = incidents[0] || null;

  // Live ticking NHAI 10m SLA countdown while alert banner is active
  useEffect(() => {
    if (!isAlertActive) {
      setSlaSeconds(522);
      return undefined;
    }

    const interval = setInterval(() => {
      setSlaSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(interval);
  }, [isAlertActive]);

  const handleLaunchSim = () => {
    setSimPreview(true);
    setSlaSeconds(522);
    requestAnimationFrame(() => {
      simBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const handleClearAlert = () => {
    setSimPreview(false);
  };

  const handleResetDemo = async () => {
    setSeeding(true);
    setSimPreview(false);
    setSlaSeconds(522);
    try {
      await api.resetDemo({ preserveLocation: true });
      await refreshState();
    } catch {
      // Offline mode: local simulation preview already cleared above
    } finally {
      setSeeding(false);
    }
  };

  // Live KPI values with clean Stitch fallback values while backend is offline
  const hasHospitals = hospitals.length > 0;
  const hasFleet = ambulances.length > 0;

  const baseHospitalsCount = hasHospitals ? hospitals.length : 8;
  const baseIcuBeds = hasHospitals
    ? hospitals.reduce((acc, h) => acc + (h.icuBedsAvailable || 0), 0)
    : 32;
  const baseTotalFleet = hasFleet ? ambulances.length : 5;
  const baseAvailableFleet = hasFleet
    ? ambulances.filter((a) => a.status === 'AVAILABLE').length
    : 5;

  const icuBedsDisplay = simPreview && !hasLiveIncident ? Math.max(0, baseIcuBeds - 1) : baseIcuBeds;
  const availableFleetDisplay =
    simPreview && !hasLiveIncident ? Math.max(0, baseAvailableFleet - 1) : baseAvailableFleet;
  const activeAlertsDisplay = hasLiveIncident ? incidents.length : simPreview ? 1 : 0;

  const coordLabel =
    Array.isArray(center) && center.length === 2
      ? `${center[1].toFixed(4)}, ${center[0].toFixed(4)}`
      : '22.6005, 88.3132';

  const slaDisplay = isAlertActive ? formatCountdown(slaSeconds) : '10m 00s';

  const nearestHospitalName =
    hospitals.length > 0 ? hospitals[0].name : 'Apollo Gleneagles Trauma Centre';
  const dispatchedUnitLabel =
    activeIncident?.assignedAmbulanceCallSign ||
    ambulances.find((a) => a.status !== 'AVAILABLE')?.callSign ||
    'WB-02-AMB';

  return (
    <div className="flex min-h-screen flex-col bg-light-surface text-light-on-surface">
      <CommandBar
        connected={connected}
        resetting={seeding}
        onReset={handleResetDemo}
      />

      <main
        id="top"
        className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-section px-page-margin py-gutter-xl"
      >
        {/* Active Simulation / Live Emergency Alert Banner */}
        <AnimatePresence initial={false}>
          {isAlertActive && (
            <motion.div
              ref={simBannerRef}
              key="sim-alert-banner"
              role="alert"
              variants={slideDownBanner}
              initial="hidden"
              animate="visible"
              exit="exit"
              layout
              className="flex flex-wrap items-center justify-between gap-gutter-md rounded-rl-lg border border-emergency-red bg-status-critical-surface p-gutter-md shadow-sm"
            >
              <div className="flex items-center gap-gutter-md">
                <motion.div
                  animate={{ scale: [1, 1.07, 1] }}
                  transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-rl-btn bg-status-critical text-light-on-primary"
                >
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </motion.div>
                <div>
                  <div className="flex flex-wrap items-center gap-gutter-sm">
                    <span className="font-title text-title-md text-on-emergency-red-surface">
                      {hasLiveIncident
                        ? `Active Crash Dispatch · ${activeIncident.severity || 'LIVE SOS'}`
                        : 'Active Crash Dispatch · NH-16 Corridor'}
                    </span>
                    <span className="rounded-full bg-status-critical px-2 py-0.5 font-label text-label-sm text-light-on-primary">
                      Red Trauma
                    </span>
                  </div>
                  <p className="mt-0.5 font-body text-body-md text-on-emergency-red-surface">
                    Unit {dispatchedUnitLabel} dispatched via OSRM · Pre-arrival ABDM FHIR R4 alert
                    sent to {nearestHospitalName}.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-gutter-md">
                <div className="text-right">
                  <span className="block font-label text-label-sm text-on-emergency-red-surface">
                    NHAI 10m SLA
                  </span>
                  <span className="font-mono text-mono-md tabular-nums text-on-emergency-red-surface">
                    {formatCountdown(slaSeconds)}
                  </span>
                </div>
                {!hasLiveIncident ? (
                  <motion.button
                    type="button"
                    onClick={handleClearAlert}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.96 }}
                    transition={SPRING_TACTILE}
                    className="rounded-rl-btn border border-light-outline-strong bg-light-surface-card px-3 py-1.5 font-label text-label-sm text-light-on-surface transition-colors hover:bg-light-surface-muted"
                  >
                    Clear Alert
                  </motion.button>
                ) : (
                  <Link
                    to="/hospital"
                    className="rounded-rl-btn bg-status-critical px-3 py-1.5 font-label text-label-sm text-white transition-opacity hover:opacity-95"
                  >
                    Open Command
                  </Link>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Hero & Live Telemetry Split */}
        <section
          aria-labelledby="hero-heading"
          className="grid grid-cols-1 items-center gap-gutter-xl lg:grid-cols-12"
        >
          {/* Left Column: Narrative, Actions & KPI Strip */}
          <motion.div
            variants={staggerContainer(0.07, 0.05)}
            initial="hidden"
            animate="visible"
            className="flex flex-col gap-gutter-lg lg:col-span-7"
          >
            <motion.div
              variants={fadeUpItem}
              className="card-elevated-shadow inline-flex items-center gap-gutter-sm self-start rounded-full border border-light-outline bg-light-surface-card px-3 py-1.5"
            >
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emergency-red opacity-65" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emergency-red" />
              </span>
              <span className="font-label text-label-sm text-light-on-surface">
                IIT Madras Road Safety Hackathon 2027 · CoERS Theme 03
              </span>
            </motion.div>

            <motion.div variants={fadeUpItem} className="flex flex-col gap-gutter-sm">
              <h1
                id="hero-heading"
                className="text-balance font-display text-display-lg-mobile text-light-on-surface md:text-display-lg"
              >
                Faster Trauma Dispatch Within the Golden Hour.
              </h1>
              <p className="max-w-prose text-pretty font-body text-body-lg text-light-on-surface-muted">
                Rescue Life connects crash victims, bystanders, OSRM-routed paramedics, and trauma
                centres in real time around{' '}
                <span className="rounded bg-light-surface-muted px-1.5 py-0.5 font-mono text-mono-md text-light-on-surface">
                  {coordLabel}
                </span>
                .
              </p>
            </motion.div>

            {/* Primary CTA Row */}
            <motion.div
              variants={fadeUpItem}
              className="flex flex-wrap items-center gap-gutter-md"
            >
              <motion.button
                type="button"
                onClick={handleLaunchSim}
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.96 }}
                transition={SPRING_TACTILE}
                className="inline-flex items-center justify-center gap-gutter-sm rounded-rl-btn bg-light-primary px-gutter-lg py-3 font-label text-label-lg text-light-on-primary shadow-sm transition-colors hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2"
              >
                <Play className="h-[18px] w-[18px] fill-current" aria-hidden="true" />
                <span>Simulate Crash Dispatch</span>
              </motion.button>

              <motion.button
                type="button"
                onClick={handleResetDemo}
                disabled={seeding}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                transition={SPRING_TACTILE}
                className="inline-flex items-center justify-center gap-gutter-sm rounded-rl-btn border border-light-outline-strong bg-light-surface-card px-gutter-md py-3 font-label text-label-lg text-light-on-surface transition-colors hover:bg-light-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 disabled:opacity-60"
              >
                <Database
                  className={`h-[18px] w-[18px] ${seeding ? 'animate-pulse' : ''}`}
                  aria-hidden="true"
                />
                <span>{seeding ? 'Resetting Grid...' : 'Reset & Seed Demo Data'}</span>
              </motion.button>
            </motion.div>

            {/* 4-Card Live Telemetry KPI Strip */}
            <motion.div
              variants={staggerContainer(0.06, 0.08)}
              initial="hidden"
              animate="visible"
              className="grid grid-cols-2 gap-gutter-md pt-gutter-sm sm:grid-cols-4"
            >
              <motion.article
                variants={fadeUpItem}
                whileHover={{ y: -3 }}
                transition={{ duration: 0.22, ease: EASE_CLINICAL }}
                className="card-elevated-shadow rounded-rl-md border border-light-outline bg-light-surface-card p-gutter-md transition-shadow duration-card-hover hover:card-elevated-shadow-hover"
              >
                <header className="mb-1.5 flex items-center justify-between gap-1">
                  <h2 className="font-label text-label-sm text-light-on-surface-muted">
                    Hospitals Online
                  </h2>
                  <Building2 className="h-4 w-4 text-status-info" aria-hidden="true" />
                </header>
                <AnimatedStatValue
                  value={baseHospitalsCount}
                  className="font-headline text-headline-lg tabular-nums text-status-info"
                />
              </motion.article>

              <motion.article
                variants={fadeUpItem}
                whileHover={{ y: -3 }}
                transition={{ duration: 0.22, ease: EASE_CLINICAL }}
                className="card-elevated-shadow rounded-rl-md border border-light-outline bg-light-surface-card p-gutter-md transition-shadow duration-card-hover hover:card-elevated-shadow-hover"
              >
                <header className="mb-1.5 flex items-center justify-between gap-1">
                  <h2 className="font-label text-label-sm text-light-on-surface-muted">
                    ICU Beds Ready
                  </h2>
                  <BedDouble className="h-4 w-4 text-operational-teal" aria-hidden="true" />
                </header>
                <AnimatedStatValue
                  value={icuBedsDisplay}
                  className="font-headline text-headline-lg tabular-nums text-operational-teal"
                />
              </motion.article>

              <motion.article
                variants={fadeUpItem}
                whileHover={{ y: -3 }}
                transition={{ duration: 0.22, ease: EASE_CLINICAL }}
                className="card-elevated-shadow rounded-rl-md border border-light-outline bg-light-surface-card p-gutter-md transition-shadow duration-card-hover hover:card-elevated-shadow-hover"
              >
                <header className="mb-1.5 flex items-center justify-between gap-1">
                  <h2 className="font-label text-label-sm text-light-on-surface-muted">
                    Available Fleet
                  </h2>
                  <Ambulance className="h-4 w-4 text-status-high" aria-hidden="true" />
                </header>
                <AnimatedStatValue
                  value={`${availableFleetDisplay} / ${baseTotalFleet}`}
                  className="font-headline text-headline-lg tabular-nums text-status-high"
                />
              </motion.article>

              <motion.article
                variants={fadeUpItem}
                whileHover={{ y: -3 }}
                transition={{ duration: 0.22, ease: EASE_CLINICAL }}
                className={`card-elevated-shadow rounded-rl-md border p-gutter-md transition-all duration-card-hover hover:card-elevated-shadow-hover ${
                  activeAlertsDisplay > 0
                    ? 'border-emergency-red/50 bg-status-critical-surface/40'
                    : 'border-light-outline bg-light-surface-card'
                }`}
              >
                <header className="mb-1.5 flex items-center justify-between gap-1">
                  <h2 className="font-label text-label-sm text-light-on-surface-muted">
                    Active Alerts
                  </h2>
                  <Activity
                    className={`h-4 w-4 text-emergency-red ${
                      activeAlertsDisplay > 0 ? 'animate-pulse' : ''
                    }`}
                    aria-hidden="true"
                  />
                </header>
                <AnimatedStatValue
                  value={activeAlertsDisplay}
                  className={`font-headline text-headline-lg tabular-nums transition-colors duration-200 ${
                    activeAlertsDisplay > 0 ? 'text-emergency-red' : 'text-light-on-surface'
                  }`}
                />
              </motion.article>
            </motion.div>
          </motion.div>

          {/* Right Column: Live Light-Theme OSRM Corridor Preview Card */}
          <motion.div initial="hidden" animate="visible" className="lg:col-span-5">
            <LiveCorridorCard
              connected={connected}
              coordLabel={coordLabel}
              simActive={isAlertActive}
              slaDisplay={slaDisplay}
            />
          </motion.div>
        </section>

        {/* Three Operational Interfaces Section */}
        <section aria-labelledby="interfaces-heading" className="flex flex-col gap-gutter-lg">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.42, ease: EASE_CLINICAL }}
            className="flex flex-wrap items-end justify-between gap-gutter-md"
          >
            <div>
              <h2
                id="interfaces-heading"
                className="font-headline text-headline-lg text-light-on-surface"
              >
                Operational Role Interfaces
              </h2>
              <p className="mt-1 font-body text-body-md text-light-on-surface-muted">
                Open all three Rescue Life views side-by-side in separate browser tabs for a
                complete live emergency simulation.
              </p>
            </div>
            <span className="font-mono text-mono-sm text-light-on-surface-muted">
              3 Synchronized Workspaces
            </span>
          </motion.div>

          <div className="grid grid-cols-1 items-stretch gap-gutter-lg md:grid-cols-3">
            {ROLE_CARDS.map(
              ({
                id,
                title,
                path,
                routeLabel,
                description,
                bullets,
                iconTileClass,
                checkClass,
                isSosBadge,
                Icon,
                delay,
              }) => (
                <motion.article
                  key={id}
                  id={id}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  whileHover={{ y: -4 }}
                  transition={{ duration: 0.42, delay, ease: EASE_CLINICAL }}
                  className="card-elevated-shadow group flex flex-col justify-between gap-gutter-lg rounded-rl-lg border border-light-outline bg-light-surface-card p-gutter-lg transition-all duration-card-hover ease-card-hover hover:border-light-outline-strong hover:card-elevated-shadow-hover"
                >
                  <div className="flex flex-col gap-gutter-md">
                    <header className="flex items-start justify-between gap-gutter-sm">
                      <motion.div
                        whileHover={{ scale: 1.07 }}
                        transition={SPRING_TACTILE}
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-rl-md ${iconTileClass}`}
                      >
                        {isSosBadge ? (
                          <span className="rounded border-[1.75px] border-current px-1 py-0.5 font-headline text-[11px] font-bold leading-none tracking-tight">
                            SOS
                          </span>
                        ) : (
                          <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
                        )}
                      </motion.div>
                      <span className="rounded-full border border-light-outline bg-light-surface px-2.5 py-1 font-mono text-mono-sm text-light-on-surface-muted">
                        {routeLabel}
                      </span>
                    </header>

                    <div>
                      <h3 className="font-title text-title-lg text-light-on-surface">{title}</h3>
                      <p className="mt-1.5 font-body text-body-md text-light-on-surface-muted">
                        {description}
                      </p>
                    </div>

                    <ul className="flex flex-col gap-2 border-t border-light-outline pt-3">
                      {bullets.map((text) => (
                        <li
                          key={text}
                          className="flex items-center gap-2 font-body text-body-md text-light-on-surface"
                        >
                          <CheckCircle2
                            className={`h-4 w-4 shrink-0 ${checkClass}`}
                            aria-hidden="true"
                          />
                          <span>{text}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <footer className="flex items-center gap-gutter-sm">
                    <motion.div
                      className="flex-1"
                      whileTap={{ scale: 0.97 }}
                      transition={SPRING_TACTILE}
                    >
                      <Link
                        to={path}
                        className="inline-flex w-full items-center justify-center gap-gutter-sm rounded-rl-btn bg-light-primary px-gutter-md py-2.5 font-label text-label-lg text-light-on-primary transition-opacity duration-state-change hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                      >
                        <span>Open View</span>
                        <ArrowRight
                          className="h-4 w-4 transition-transform duration-state-change group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </Link>
                    </motion.div>

                    <motion.a
                      href={path}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${title} in new tab`}
                      whileHover={{ scale: 1.03 }}
                      whileTap={{ scale: 0.95 }}
                      transition={SPRING_TACTILE}
                      className="inline-flex items-center justify-center gap-1 rounded-rl-btn border border-light-outline-strong bg-light-surface-card px-3 py-2.5 font-label text-label-lg text-light-on-surface transition-colors duration-state-change hover:bg-light-surface-muted"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      <span>Tab</span>
                    </motion.a>
                  </footer>
                </motion.article>
              )
            )}
          </div>
        </section>

        {/* Trauma Centre Readiness Table */}
        <TraumaReadinessTable
          hospitals={hospitals}
          center={center}
          simActive={isAlertActive}
        />
      </main>

      {/* Footer */}
      <footer className="mt-auto border-t border-light-outline bg-light-surface-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-gutter-md px-page-margin py-gutter-lg">
          <p className="font-body text-body-md text-light-on-surface-muted">
            Rescue Life · IIT Madras Road Safety Hackathon 2027 (CoERS Theme 03)
          </p>
          <p className="font-mono text-mono-sm text-light-on-surface-muted">
            React 18 · Socket.io · OSRM · ABDM FHIR R4
          </p>
        </div>
      </footer>
    </div>
  );
}
