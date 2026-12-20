import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AmbulancePage from './pages/AmbulancePage';
import HospitalPage from './pages/HospitalPage';
import LandingPage from './pages/LandingPage';
import VictimPage from './pages/VictimPage';

const ROUTE_EASE = [0.22, 1, 0.36, 1];

export default function App() {
  const location = useLocation();

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-light-surface font-body text-light-on-surface">
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: ROUTE_EASE }}
          >
            <Routes location={location}>
              <Route path="/" element={<LandingPage />} />
              <Route path="/victim" element={<VictimPage />} />
              <Route path="/ambulance" element={<AmbulancePage />} />
              <Route path="/hospital" element={<HospitalPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </motion.div>
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
