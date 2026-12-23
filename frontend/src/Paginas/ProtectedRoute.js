import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { obtenerSesion, rutaInicio } from "../auth/sesion";

/**
 * Protege una ruta:
 *  - Sin sesión (o con el token vencido) → al login, recordando a
 *    dónde quería ir para volver después de iniciar sesión.
 *  - Con soloAdmin y un usuario que no es administrador → a su inicio.
 */
const ProtectedRoute = ({ children, soloAdmin = false }) => {
  const location = useLocation();
  const sesion = obtenerSesion();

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
