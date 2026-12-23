// -------------------------------------------------------------
//   🚦 LÍMITE DE INTENTOS DE LOGIN
//   10 intentos fallidos por correo y dirección IP cada 15 minutos.
//   Se guarda en memoria: se reinicia si el servidor se reinicia.
// -------------------------------------------------------------
const LOGIN_MAX_FALLOS = 10;
const LOGIN_VENTANA_MS = 15 * 60 * 1000;
export const fallosLogin = new Map(); // "ip|correo" -> { n, desde }

export const claveLogin = (req, email) => `${req.ip}|${email}`;

export const minutosBloqueado = (clave) => {
  const r = fallosLogin.get(clave);
  if (!r) return 0;
  const restante = r.desde + LOGIN_VENTANA_MS - Date.now();
  if (restante <= 0) {
    fallosLogin.delete(clave);
    return 0;
  }
  return r.n >= LOGIN_MAX_FALLOS ? Math.ceil(restante / 60000) : 0;
};

export const registrarFalloLogin = (clave) => {
  const r = fallosLogin.get(clave);
  if (!r || Date.now() - r.desde > LOGIN_VENTANA_MS) {
    fallosLogin.set(clave, { n: 1, desde: Date.now() });
  } else {
    r.n += 1;
  }
};

// Limpieza periódica para que el mapa no crezca sin límite
setInterval(() => {
  const ahora = Date.now();
  for (const [clave, r] of fallosLogin) {
    if (ahora - r.desde > LOGIN_VENTANA_MS) fallosLogin.delete(clave);
  }
}, LOGIN_VENTANA_MS).unref();
