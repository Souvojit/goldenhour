import { motion } from 'framer-motion';
import { Link, useLocation } from 'react-router-dom';
import {
  Ambulance,
  BriefcaseMedical,
  Building2,
  RefreshCw,
  Shield,
} from 'lucide-react';
import { EASE_CLINICAL, SPRING_TACTILE } from './motion';

const NAV_ITEMS = [
  {
    to: '/victim',
    label: 'Victim SOS',
    icon: Shield,
    iconClass: 'text-emergency-red',
  },
  {
    to: '/ambulance',
    label: 'Paramedic',
    icon: Ambulance,
    iconClass: 'text-status-high',
  },
  {
    to: '/hospital',
    label: 'Hospital Command',
    icon: Building2,
    iconClass: 'text-operational-teal',
  },
];

export default function CommandBar({ connected, resetting, onReset }) {
  const location = useLocation();

  return (
    <motion.header
      initial={{ y: -10, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.36, ease: EASE_CLINICAL }}
      className="sticky top-0 z-30 border-b border-light-outline bg-light-surface-card/95 backdrop-blur-md"
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-gutter-md px-page-margin">
        {/* Brand */}
        <Link
          to="/"
          className="group flex items-center gap-gutter-sm rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
        >
          <motion.div
            whileHover={{ scale: 1.06, rotate: -2 }}
            whileTap={{ scale: 0.95 }}
            transition={SPRING_TACTILE}
            className="flex h-9 w-9 items-center justify-center rounded-rl-btn bg-light-primary text-light-on-primary shadow-sm"
          >
            <BriefcaseMedical className="h-[18px] w-[18px]" aria-hidden="true" />
          </motion.div>
          <div className="flex flex-col">
            <span className="font-headline text-title-md leading-none text-light-on-surface">
              Rescue Life
            </span>
            <span className="mt-0.5 font-label text-label-sm text-light-on-surface-muted">
              Trauma Dispatch Network
            </span>
          </div>
        </Link>

        {/* Role View Navigation */}
        <nav
          aria-label="Operational Interfaces"
          className="hidden items-center gap-gutter-xs rounded-rl-btn border border-light-outline bg-light-surface p-1 md:flex"
        >
          {NAV_ITEMS.map(({ to, label, icon: Icon, iconClass }) => {
            const isActive = location.pathname === to;
            return (
              <Link
                key={to}
                to={to}
                aria-current={isActive ? 'page' : undefined}
                className={`group relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-label text-label-lg transition-colors duration-state-change ${
                  isActive
                    ? 'text-light-on-surface'
                    : 'text-light-on-surface-muted hover:text-light-on-surface'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="commandbar-active-nav"
                    transition={SPRING_TACTILE}
                    className="absolute inset-0 rounded-lg bg-light-surface-card shadow-sm"
                  />
                )}
                <Icon
                  className={`relative z-10 h-4 w-4 transition-transform duration-state-change group-hover:scale-110 ${iconClass}`}
                  aria-hidden="true"
                />
                <span className="relative z-10">{label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Global Controls & Live Status */}
        <div className="flex shrink-0 items-center gap-gutter-sm">
          <motion.button
            type="button"
            onClick={onReset}
            disabled={resetting}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            transition={SPRING_TACTILE}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-rl-btn border border-light-outline-strong bg-light-surface-card px-3 py-2 font-label text-label-sm text-light-on-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${resetting ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{resetting ? 'Resetting...' : 'Reset Demo'}</span>
          </motion.button>

          <span
            role="status"
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-label text-label-sm transition-colors duration-state-change ${
              connected
                ? 'bg-operational-teal-surface text-on-operational-teal-surface'
                : 'bg-emergency-red-surface text-on-emergency-red-surface'
            }`}
          >
            <span className="relative flex h-2 w-2" aria-hidden="true">
              {connected && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-operational-teal opacity-70" />
              )}
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${
                  connected ? 'bg-operational-teal' : 'bg-emergency-red'
                }`}
              />
            </span>
            <span>{connected ? 'LIVE' : 'OFFLINE'}</span>
          </span>
        </div>
      </div>
    </motion.header>
  );
}
