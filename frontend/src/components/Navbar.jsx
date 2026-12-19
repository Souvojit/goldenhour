import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  Ambulance,
  Building2,
  ExternalLink,
  HeartPulse,
  Radio,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../lib/api';
import { socket } from '../lib/socket';

const ROLE_LINKS = [
  {
    to: '/victim',
    label: 'Victim SOS',
    icon: ShieldAlert,
    activeClass: 'bg-rose-600 text-white border-rose-500',
  },
  {
    to: '/ambulance',
    label: 'Paramedic',
    icon: Ambulance,
    activeClass: 'bg-amber-600 text-white border-amber-500',
  },
  {
    to: '/hospital',
    label: 'Hospital Command',
    icon: Building2,
    activeClass: 'bg-sky-600 text-white border-sky-500',
  },
];

export default function Navbar() {
  const location = useLocation();
  const [connected, setConnected] = useState(socket.connected);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const confirmTimerRef = useRef(null);

  useEffect(() => {
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      clearTimeout(confirmTimerRef.current);
    };
  }, []);

  const handleResetDemo = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => setConfirmReset(false), 3500);
      return;
    }

    clearTimeout(confirmTimerRef.current);
    setConfirmReset(false);
    setResetting(true);
    try {
      await api.resetDemo({ preserveLocation: true });
    } catch {
      // Ignore transient error; offline state handled by pages
    } finally {
      setResetting(false);
    }
  };

  return (
    <header className="sticky top-0 z-50 border-b border-slate-800 bg-slate-950/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-5">
        <Link to="/" className="flex items-center gap-2 text-white">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-600 shadow-lg shadow-rose-600/30">
            <HeartPulse className="h-5 w-5" />
          </span>
          <div className="leading-tight">
            <div className="text-sm font-extrabold tracking-tight sm:text-base">
              Resque <span className="text-rose-500">Life</span>
            </div>
            <div className="hidden text-[10px] font-medium uppercase tracking-wider text-slate-400 sm:block">
              Trauma Dispatch Network
            </div>
          </div>
        </Link>

        <nav className="flex flex-wrap items-center gap-1.5">
          {ROLE_LINKS.map(({ to, label, icon: Icon, activeClass }) => {
            const isActive = location.pathname === to;
            return (
              <div key={to} className="flex items-center">
                <Link
                  to={to}
                  className={`flex items-center gap-1.5 rounded-l-lg border px-2.5 py-1.5 text-xs font-semibold transition sm:text-sm ${
                    isActive
                      ? activeClass
                      : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  <span>{label}</span>
                </Link>
                <a
                  href={to}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Open ${label} in a new tab`}
                  className="flex items-center justify-center rounded-r-lg border border-l-0 border-slate-800 bg-slate-900 px-1.5 py-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetDemo}
            disabled={resetting}
            title="Reset all active incidents, ambulances, and ICU beds"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
              confirmReset
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200 animate-pulse'
                : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 hover:bg-slate-800 hover:text-white'
            } disabled:opacity-50`}
          >
            <RotateCcw className={`h-3.5 w-3.5 ${resetting ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">
              {resetting ? 'Resetting...' : confirmReset ? 'Confirm Reset?' : 'Reset Demo'}
            </span>
          </button>

          <div
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
              connected
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-400'
            }`}
          >
            {connected ? (
              <Radio className="h-3.5 w-3.5 animate-pulse" />
            ) : (
              <Activity className="h-3.5 w-3.5" />
            )}
            <span>{connected ? 'LIVE' : 'OFFLINE'}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
