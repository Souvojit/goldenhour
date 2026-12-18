import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Ambulance,
  Building2,
  ExternalLink,
  HeartPulse,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { api } from '../lib/api';
import { socket } from '../lib/socket';

export default function LandingPage() {
  const [summary, setSummary] = useState({
    hospitals: 0,
    ambulances: 0,
    availableAmbulances: 0,
    icuBeds: 0,
    activeIncidents: 0,
    mode: '...',
  });
  const [seeding, setSeeding] = useState(false);

  const loadState = async () => {
    try {
      const data = await api.getState();
      const icuBeds = data.hospitals.reduce((acc, h) => acc + (h.icuBedsAvailable || 0), 0);
      const availableAmbulances = data.ambulances.filter((a) => a.status === 'AVAILABLE').length;
      setSummary({
        hospitals: data.hospitals.length,
        ambulances: data.ambulances.length,
        availableAmbulances,
        icuBeds,
        activeIncidents: data.incidents.length,
        mode: data.mode,
      });
    } catch {
      // Backend may still be booting
    }
  };

  useEffect(() => {
    loadState();
    const refresh = () => loadState();
    socket.on('new_emergency', refresh);
    socket.on('hospital_updated', refresh);
    socket.on('hospital_reassigned', refresh);
    socket.on('incident_status_updated', refresh);
    socket.on('state_seeded', refresh);
    socket.on('demo_reset', refresh);
    return () => {
      socket.off('new_emergency', refresh);
      socket.off('hospital_updated', refresh);
      socket.off('hospital_reassigned', refresh);
      socket.off('incident_status_updated', refresh);
      socket.off('state_seeded', refresh);
      socket.off('demo_reset', refresh);
    };
  }, []);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await api.seedDemo();
      await loadState();
    } finally {
      setSeeding(false);
    }
  };

  const roles = [
    {
      title: 'Victim / Bystander App',
      path: '/victim',
      icon: ShieldAlert,
      accent: 'from-rose-600/20 to-rose-950/40 border-rose-500/40',
      btn: 'bg-rose-600 hover:bg-rose-500',
      description:
        'Mobile-first SOS trigger with cached Medical ID, real accelerometer crash detection, 15s abort countdown, and live ambulance tracking.',
    },
    {
      title: 'Paramedic / Ambulance Driver',
      path: '/ambulance',
      icon: Ambulance,
      accent: 'from-amber-600/20 to-amber-950/40 border-amber-500/40',
      btn: 'bg-amber-600 hover:bg-amber-500',
      description:
        'Receives instant dispatch alerts, simulates smooth live GPS movement to crash site & hospital, and pushes one-tap trauma triage tags.',
    },
    {
      title: 'Hospital Trauma Command',
      path: '/hospital',
      icon: Building2,
      accent: 'from-sky-600/20 to-sky-950/40 border-sky-500/40',
      btn: 'bg-sky-600 hover:bg-sky-500',
      description:
        'Full-screen command map over Howrah / Kolkata with live fleet tracking, incoming trauma alerts, ETA countdown, and ICU/Blood capacity controls.',
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
      <div className="rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 p-6 shadow-2xl sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-300">
              <Sparkles className="h-3.5 w-3.5" />
              Real-Time Crash Detection &amp; Trauma Dispatch
            </div>
            <h1 className="text-3xl font-black tracking-tight text-white sm:text-5xl">
              Save the <span className="text-rose-500">Golden Hour</span>
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
              Open all three role views side-by-side in separate browser tabs for a complete live
              emergency simulation around Howrah &amp; Kolkata.
            </p>
          </div>

          <button
            onClick={handleSeed}
            disabled={seeding}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${seeding ? 'animate-spin' : ''}`} />
            {seeding ? 'Resetting Grid...' : 'Reset & Seed Demo Data'}
          </button>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="text-xs font-medium text-slate-400">Hospitals Online</div>
            <div className="mt-1 text-2xl font-extrabold text-sky-400">{summary.hospitals}</div>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="text-xs font-medium text-slate-400">ICU Beds Ready</div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-400">{summary.icuBeds}</div>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="text-xs font-medium text-slate-400">Available Fleet</div>
            <div className="mt-1 text-2xl font-extrabold text-amber-400">
              {summary.availableAmbulances} / {summary.ambulances}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="text-xs font-medium text-slate-400">Active Emergencies</div>
            <div className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-rose-400">
              <HeartPulse className="h-5 w-5" />
              {summary.activeIncidents}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-8 grid gap-5 md:grid-cols-3">
        {roles.map(({ title, path, icon: Icon, accent, btn, description }) => (
          <div
            key={path}
            className={`flex flex-col justify-between rounded-2xl border bg-gradient-to-b p-6 shadow-xl ${accent}`}
          >
            <div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-950/70 text-white">
                <Icon className="h-6 w-6" />
              </div>
              <h2 className="text-xl font-bold text-white">{title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">{description}</p>
            </div>

            <div className="mt-6 flex items-center gap-2">
              <Link
                to={path}
                className={`flex-1 rounded-xl px-4 py-2.5 text-center text-sm font-bold text-white transition ${btn}`}
              >
                Open View
              </Link>
              <a
                href={path}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-800"
                title="Open in new tab for side-by-side demo"
              >
                <ExternalLink className="h-4 w-4" />
                Tab
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
