/* =============================================================
   🌐 ORÍGENES PERMITIDOS (CORS)
   Qué páginas web pueden llamar a la API desde el navegador.
   - Producción: https://inventorycloud.vercel.app
   - Vistas previas de Vercel de ese mismo proyecto
     (inventorycloud-<algo>.vercel.app)
   - Desarrollo local: localhost y red local
   - Extra: ALLOWED_ORIGINS en el hosting, separados por coma
   (Las peticiones sin Origin, como curl o el health check, no
   pasan por aquí: CORS solo lo aplica el navegador.)
   ============================================================= */

const POR_DEFECTO = [
  "https://inventorycloud.vercel.app",
  "http://localhost:3000",
  "http://localhost:3001",
  "http://127.0.0.1:3000",
];

const VISTAS_PREVIAS_VERCEL = /^https:\/\/inventorycloud-[a-z0-9-]+\.vercel\.app$/i;
const RED_LOCAL =
  /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(?::\d+)?$/i;

const normalizar = (origen) => {
  try {
    return new URL(origen).origin;
  } catch {
    return origen;
  }
};

export const crearValidadorDeOrigen = (extra = process.env.ALLOWED_ORIGINS || "") => {
  const permitidos = new Set(
    [...POR_DEFECTO, ...extra.split(",")].map((o) => o.trim()).filter(Boolean).map(normalizar)
  );

  return (origen) => {
    if (!origen) return true;
    const o = normalizar(origen);
    return permitidos.has(o) || VISTAS_PREVIAS_VERCEL.test(o) || RED_LOCAL.test(o);
  };
};
