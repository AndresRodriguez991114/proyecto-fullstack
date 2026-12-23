/* =========================================================
   🔐 SESIÓN DEL USUARIO (lado del cliente)
   Nota: esto solo controla la navegación. La seguridad real la
   aplica el backend, que exige el token en cada petición.
   ========================================================= */

const ROLES_ADMIN = ["administrador", "admin"];

export const esAdmin = (user) =>
  ROLES_ADMIN.includes(
    (user?.rol || user?.role || user?.tipo || "").toString().toLowerCase()
  );

// Lee la fecha de vencimiento (exp) del JWT sin validarlo.
const tokenVencido = (token) => {
  try {
    const payload = token.split(".")[1];
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const { exp } = JSON.parse(atob(base64));
    // Sin exp = el token no vence
    return typeof exp === "number" && exp * 1000 <= Date.now();
  } catch {
    // Token con formato inválido
    return true;
  }
};

export const cerrarSesion = () => {
  localStorage.removeItem("token");
  localStorage.removeItem("user");
};

/**
 * Devuelve { user, admin } si hay una sesión válida, o null si no hay
 * sesión, faltan datos o el token ya venció (en ese caso la limpia).
 */
export const obtenerSesion = () => {
  const token = localStorage.getItem("token");
  const raw = localStorage.getItem("user");

  if (!token || !raw) return null;

  let user;
  try {
    user = JSON.parse(raw);
  } catch {
    cerrarSesion();
    return null;
  }

  if (!user || tokenVencido(token)) {
    cerrarSesion();
    return null;
  }

  return { user, admin: esAdmin(user) };
};

// Página de inicio según el rol
export const rutaInicio = (user) => (esAdmin(user) ? "/inicio" : "/dashboard");

// Rutas que solo puede ver un administrador
export const RUTAS_ADMIN = ["/inicio", "/reportes", "/usuarios"];
