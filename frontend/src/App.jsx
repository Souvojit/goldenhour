import { Navigate, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar';
import AmbulancePage from './pages/AmbulancePage';
import HospitalPage from './pages/HospitalPage';
import LandingPage from './pages/LandingPage';
import VictimPage from './pages/VictimPage';

export default function App() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Navbar />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/victim" element={<VictimPage />} />
        <Route path="/ambulance" element={<AmbulancePage />} />
        <Route path="/hospital" element={<HospitalPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}
