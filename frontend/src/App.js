import { BrowserRouter, Routes, Route, Navigate, useParams } from "react-router-dom";
import LoginForm from "./Paginas/LoginForm";
import UsuariosPage from "./Paginas/UsuariosPage";
import ProtectedRoute, { RutaPublica } from "./Paginas/ProtectedRoute";
import EquiposPage from "./Paginas/EquiposPage";
import ReportesPage from "./Paginas/ReportesPage";
import DiademasPage from "./Paginas/DiademasPage";
import ReparacionPage from "./Paginas/ReparacionPage";
import EnviosPage from "./Paginas/EnviosPage";
import ConfiguracionPage from "./Paginas/ConfiguracionPage";
import InicioPage from "./Paginas/InicioPage";
import Dashboard from "./Paginas/Dashboard";
import { NotificacionesProvider } from "./components/Notificaciones";
import AvisoServidor from "./components/AvisoServidor";

// Requiere sesión iniciada (cualquier rol)
const conSesion = (pagina) => <ProtectedRoute>{pagina}</ProtectedRoute>;

// Requiere sesión iniciada y rol administrador
const soloAdmin = (pagina) => <ProtectedRoute soloAdmin>{pagina}</ProtectedRoute>;

// Dirección de los QR: abre Equipos con la ficha de ese equipo
const AbrirEquipo = () => {
  const { id } = useParams();
  return <Navigate to="/equipos" replace state={{ verEquipo: Number(id) }} />;
};

function App() {
  return (
    <NotificacionesProvider>
    <AvisoServidor />
    <BrowserRouter>
      <Routes>
        {/* 🔓 Pública: si ya hay sesión, lleva al inicio */}
        <Route path="/" element={<RutaPublica><LoginForm /></RutaPublica>} />

        {/* 🔐 Cualquier usuario con sesión */}
        <Route path="/dashboard" element={conSesion(<Dashboard />)} />
        <Route path="/equipos" element={conSesion(<EquiposPage />)} />
        <Route path="/equipo/:id" element={conSesion(<AbrirEquipo />)} />
        <Route path="/diademas" element={conSesion(<DiademasPage />)} />
        <Route path="/reparacion" element={conSesion(<ReparacionPage />)} />
        <Route path="/envios" element={conSesion(<EnviosPage />)} />
        <Route path="/configuracion" element={conSesion(<ConfiguracionPage />)} />

        {/* 🛡️ Solo administradores */}
        <Route path="/inicio" element={soloAdmin(<InicioPage />)} />
        <Route path="/usuarios" element={soloAdmin(<UsuariosPage />)} />
        <Route path="/reportes" element={soloAdmin(<ReportesPage />)} />

        {/* Ruta antigua de prueba: se redirige al dashboard */}
        <Route path="/adminDashboard" element={<Navigate to="/dashboard" replace />} />

        {/* Cualquier otra dirección: al inicio (o al login si no hay sesión) */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
    </NotificacionesProvider>
  );
}

export default App;
