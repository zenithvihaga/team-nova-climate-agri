import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import Login from './pages/Login.jsx';
import FarmerRegister from './pages/FarmerRegister.jsx';
import OfficerClaim from './pages/OfficerClaim.jsx';
import FarmerHome from './pages/farmer/FarmerHome.jsx';
import Plots from './pages/farmer/Plots.jsx';
import PlantDoctor from './pages/farmer/PlantDoctor.jsx';
import BeginnerMode from './pages/farmer/BeginnerMode.jsx';
import CropExplorer from './pages/farmer/CropExplorer.jsx';
import SOS from './pages/farmer/SOS.jsx';
import OfficerDashboard from './pages/officer/OfficerDashboard.jsx';

function HomeRedirect() {
  const { token, role } = useAuth();
  if (token && role === 'officer') return <Navigate to="/officer" replace />;
  if (token && role === 'farmer') return <Navigate to="/farmer" replace />;
  return <Navigate to="/login" replace />;
}

/** UX routing only — the backend enforces roles on every request. */
function RoleGuard({ role, children }) {
  const auth = useAuth();
  if (!auth.token || auth.role !== role) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<Login />} />
      <Route path="/officer/claim" element={<OfficerClaim />} />
      <Route path="/farmer/register" element={<FarmerRegister />} />

      <Route
        path="/farmer"
        element={
          <RoleGuard role="farmer">
            <FarmerHome />
          </RoleGuard>
        }
      />
      <Route
        path="/farmer/plots"
        element={
          <RoleGuard role="farmer">
            <Plots />
          </RoleGuard>
        }
      />
      <Route
        path="/farmer/doctor"
        element={
          <RoleGuard role="farmer">
            <PlantDoctor />
          </RoleGuard>
        }
      />
      <Route
        path="/farmer/soil"
        element={
          <RoleGuard role="farmer">
            <BeginnerMode />
          </RoleGuard>
        }
      />
      <Route
        path="/farmer/explorer"
        element={
          <RoleGuard role="farmer">
            <CropExplorer />
          </RoleGuard>
        }
      />
      <Route
        path="/farmer/sos"
        element={
          <RoleGuard role="farmer">
            <SOS />
          </RoleGuard>
        }
      />
      <Route
        path="/farmer/*"
        element={
          <RoleGuard role="farmer">
            <Navigate to="/farmer" replace />
          </RoleGuard>
        }
      />

      <Route
        path="/officer"
        element={
          <RoleGuard role="officer">
            <OfficerDashboard />
          </RoleGuard>
        }
      />
      <Route
        path="/officer/*"
        element={
          <RoleGuard role="officer">
            <Navigate to="/officer" replace />
          </RoleGuard>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
