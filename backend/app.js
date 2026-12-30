import express from "express";
import cors from "cors";
import helmet from "helmet";
import { crearValidadorDeOrigen } from "./utils/cors.js";
import { configurarAuth } from "./middleware/auth.js";
import registrarSistema from "./routes/sistema.routes.js";
import registrarUsuarios from "./routes/usuarios.routes.js";
import registrarCatalogos from "./routes/catalogos.routes.js";
import registrarProcesos from "./routes/procesos.routes.js";
import registrarEquipos from "./routes/equipos.routes.js";
import registrarHistorial from "./routes/historial.routes.js";
import registrarDiademas from "./routes/diademas.routes.js";
import registrarRutasActividad from "./routes/actividad.routes.js";
import registrarCopia from "./routes/copia.routes.js";
import crearReportesRouter from "./routes/reportes.routes.js";
import crearImportarRouter from "./routes/importar.routes.js";

/**
 * Arma la aplicación Express.
 * Recibe el pool de base de datos para poder probarla con una base en memoria.
 */
export function crearApp({ pool, jwtExpires = "8h", origenesExtra } = {}) {
  const app = express();
  // auth revisa en la base que la cuenta siga activa y con qué rol
  configurarAuth({ pool });
  const origenPermitido = crearValidadorDeOrigen(origenesExtra);

  app.disable("x-powered-by");
  // Render pasa la IP real del cliente en X-Forwarded-For
  app.set("trust proxy", 1);

  // Encabezados de seguridad. La API solo devuelve JSON y archivos, y la
  // consume otra página (Vercel): por eso el recurso es "cross-origin".
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

  app.use(
    cors({
      origin: (origen, callback) => {
        if (origenPermitido(origen)) return callback(null, true);
        console.warn(`⚠️  CORS: origen no permitido ${origen} (agrégalo en ALLOWED_ORIGINS si es tuyo)`);
        return callback(null, false);
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    })
  );

  // La importación de Excel (8 MB) y restaurar una copia (30 MB) tienen su
  // propio límite: van antes del parser global
  app.use("/api/importar", crearImportarRouter({ pool }));
  registrarCopia(app, { pool });
  app.use(express.json({ limit: "1mb" }));
  app.use("/api/reportes", crearReportesRouter({ pool }));

  // El orden importa: las rutas fijas como /api/equipos/enviar-masivo
  // deben registrarse antes que /api/equipos/:id
  registrarSistema(app, { pool });
  registrarUsuarios(app, { pool, jwtExpires });
  registrarCatalogos(app, { pool });
  registrarProcesos(app, { pool });
  registrarDiademas(app, { pool });
  registrarEquipos(app, { pool, origenPermitido });
  registrarHistorial(app, { pool });
  registrarRutasActividad(app, { pool });

  // Ruta inexistente
  app.use((req, res) => res.status(404).json({ error: "Ruta no encontrada" }));

  // JSON mal formado u otro error no controlado
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.type === "entity.parse.failed") {
      return res.status(400).json({ error: "El cuerpo de la petición no es JSON válido" });
    }
    if (err.type === "entity.too.large") {
      return res.status(413).json({ error: "La petición es demasiado grande" });
    }
    console.error(`❌ ${req.method} ${req.originalUrl}:`, err);
    res.status(500).json({ error: "Ocurrió un error en el servidor. Intenta de nuevo." });
  });

  return app;
}
