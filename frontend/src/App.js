import { BrowserRouter, Routes, Route } from "react-router-dom";
import LoginForm from "./Paginas/LoginForm";
import UsuariosPage from "./Paginas/UsuariosPage";
import ProtectedRoute from "./Paginas/ProtectedRoute";
import EquiposPage from "./Paginas/EquiposPage";
import ReportesPage from "./Paginas/ReportesPage";
import DiademasPage from "./Paginas/DiademasPage";
import ReparacionPage from "./Paginas/ReparacionPage";
import EnviosPage from "./Paginas/EnviosPage";
import ConfiguracionPage from "./Paginas/ConfiguracionPage";
import InicioPage from "./Paginas/InicioPage";
import Dashboard from "./Paginas/Dashboard";
import { NotificacionesProvider } from "./components/Notificaciones";

function App() {
  return (
    <NotificacionesProvider>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LoginForm />} />

        <Route path="/adminDashboard" element={<div>Usuario normal: dashboard</div>} />

        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/equipos" element={<EquiposPage />} />
        <Route path="/diademas" element={<DiademasPage />} />
        <Route path="/reparacion" element={<ReparacionPage />} />
        <Route path="/envios" element={<EnviosPage />} />
        <Route path="/configuracion" element={<ConfiguracionPage />} />

        <Route
          path="/inicio"
          element={
            <ProtectedRoute>
              <InicioPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/usuarios"
          element={
            <ProtectedRoute>
              <UsuariosPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/reportes"
          element={
            <ProtectedRoute>
              <ReportesPage />
            </ProtectedRoute>
          }
        />
      </Routes>
    </BrowserRouter>
    </NotificacionesProvider>
  );
}

export default App;
