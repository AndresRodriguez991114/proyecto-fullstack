import React, { useEffect } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  obtenerSesion,
  rutaInicio,
  cerrarSesion,
  marcarSesionVencida,
  msParaVencer,
} from "../auth/sesion";

// El máximo de setTimeout es ~24,8 días; más allá se dispara al instante
const MAX_TIMEOUT = 2 ** 31 - 1;

/* Cierra la sesión justo cuando vence el token (aunque el usuario no
   haga nada) y lo lleva al login con el aviso de sesión vencida. */
const useCierreAlVencer = (activa) => {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!activa) return;
    const restante = msParaVencer(localStorage.getItem("token") || "");
    if (!Number.isFinite(restante) || restante > MAX_TIMEOUT) return;

    const id = setTimeout(() => {
      cerrarSesion();
      marcarSesionVencida();
      navigate("/", { replace: true, state: { from: location.pathname } });
    }, Math.max(restante, 0));

    return () => clearTimeout(id);
  }, [activa, navigate, location.pathname]);
};

/**
 * Protege una ruta:
 *  - Sin sesión (o con el token vencido) → al login, recordando a
 *    dónde quería ir para volver después de iniciar sesión.
 *  - Con soloAdmin y un usuario que no es administrador → a su inicio.
 */
const ProtectedRoute = ({ children, soloAdmin = false }) => {
  const location = useLocation();
  const sesion = obtenerSesion();
  useCierreAlVencer(Boolean(sesion));

  if (!sesion) {
    return <Navigate to="/" replace state={{ from: location.pathname }} />;
  }

  if (soloAdmin && !sesion.admin) {
    return <Navigate to={rutaInicio(sesion.user)} replace />;
  }

  return children;
};

/**
 * Para el login: si ya hay una sesión válida, no tiene sentido
 * mostrar el formulario; se lleva al usuario a su inicio.
 */
export const RutaPublica = ({ children }) => {
  const sesion = obtenerSesion();
  if (sesion) return <Navigate to={rutaInicio(sesion.user)} replace />;
  return children;
};

export default ProtectedRoute;
