import { responderError } from "../utils/errores.js";

/* Rutas sin sesión para comprobar que el servidor y la base responden */
export default function registrarSistema(app, { pool }) {
  // -------------------------------------------------------------
  //              🟢 HEALTH CHECK (SIN AUTENTICACIÓN)
  // -------------------------------------------------------------
  // Commit desplegado (lo inyecta el hosting). Sirve para comprobar que el
  // servidor en línea tiene la última versión del código.
  const VERSION = (
    process.env.RENDER_GIT_COMMIT ||
    process.env.RAILWAY_GIT_COMMIT_SHA ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.GIT_COMMIT ||
    "local"
  ).slice(0, 7);

  app.get("/health", async (req, res) => {
    try {
      await pool.query("SELECT 1");
      res.status(200).json({ ok: true, db: "connected", version: VERSION });
    } catch (err) {
      console.error("❌ /health sin conexión a la base de datos:", err.message);
      res.status(503).json({ ok: false, db: "disconnected", version: VERSION });
    }
  });

  app.get("/api/db-check", async (req, res) => {
    try {
      const r = await pool.query("SELECT NOW()");
      res.json({ status: "ok", time: r.rows[0] });
    } catch (err) {
      responderError(res, err);
    }
  });
}
