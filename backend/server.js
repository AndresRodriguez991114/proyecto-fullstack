// Punto de entrada: valida la configuración, conecta la base y arranca la API.
// Las rutas están en routes/ y la aplicación se arma en app.js.
import dotenv from "dotenv";
import dns from "dns";

dotenv.config({ quiet: true });

// --- VARIABLES DE ENTORNO OBLIGATORIAS ---
// Si falta alguna, el servidor NO arranca y lo dice en los logs.
// (En Render, un despliegue que no arranca no reemplaza al que ya funciona.)
const VARIABLES_OBLIGATORIAS = ["DB_HOST", "DB_USER", "DB_PASS", "DB_NAME", "JWT_SECRET"];
const faltantes = VARIABLES_OBLIGATORIAS.filter((v) => !process.env[v]?.trim());

if (faltantes.length > 0) {
  console.error(
    `❌ Faltan variables de entorno obligatorias: ${faltantes.join(", ")}\n` +
    "   Configúralas en el panel del hosting (Render → Environment) " +
    "o en backend/.env en local (ver backend/.env.example)."
  );
  process.exit(1);
}

// Duración del token: si no está configurada, 8 horas
const JWT_EXPIRES = process.env.JWT_EXPIRES?.trim() || "8h";
if (!process.env.JWT_EXPIRES?.trim()) {
  console.warn('⚠️  JWT_EXPIRES no está configurada: se usa "8h" por defecto.');
}

// --- FORZAR IPv4 ---
dns.setDefaultResultOrder("ipv4first");

// Se importan después de validar el entorno
const { default: pool } = await import("./db.js");
const { crearApp } = await import("./app.js");
const { aplicarMigraciones } = await import("./utils/migraciones.js");

// --- CAMBIOS PENDIENTES EN LA BASE (backend/migraciones/) ---
// Se aplican antes de recibir peticiones: el código nuevo nunca corre
// contra una base vieja. Si fallan, el servidor no arranca.
try {
  await aplicarMigraciones(pool);
} catch (err) {
  console.error("❌ No se pudieron aplicar las migraciones de la base de datos:", err.message);
  process.exit(1);
}

const app = crearApp({ pool, jwtExpires: JWT_EXPIRES });

const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, "0.0.0.0", () => console.log(`API iniciada en puerto ${PORT}`));
