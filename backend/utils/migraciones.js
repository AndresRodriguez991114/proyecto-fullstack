// -------------------------------------------------------------
//  Migraciones: cambios a la base de datos que se aplican solos
//  al arrancar el servidor, para no tener que ejecutar SQL a mano
//  en Supabase.
//
//  - Cada archivo de backend/migraciones/ se ejecuta UNA sola vez,
//    en orden por nombre (001_..., 002_..., ...).
//  - Las ya aplicadas quedan anotadas en la tabla migraciones_aplicadas.
//  - Cada archivo va en su propia transacción: si falla, no queda a medias,
//    el servidor no arranca y el error sale en los logs. En Render, un
//    despliegue que no arranca no reemplaza al que ya funciona.
//
//  Para un cambio nuevo: crea el siguiente archivo numerado. Nunca edites
//  uno que ya se aplicó (no se volvería a ejecutar).
// -------------------------------------------------------------
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

export const CARPETA_MIGRACIONES = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "migraciones"
);

// Número fijo para el candado: si arrancan dos servidores a la vez,
// uno espera a que el otro termine. Es un candado de transacción
// (se suelta solo con COMMIT/ROLLBACK), seguro con el pooler de Supabase.
const CANDADO = 7340201;

// Ejecuta fn dentro de una transacción con el candado tomado
async function enTransaccion(client, fn) {
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [CANDADO]);
    const resultado = await fn();
    await client.query("COMMIT");
    return resultado;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  }
}

export async function aplicarMigraciones(pool, { carpeta = CARPETA_MIGRACIONES, log = console.log } = {}) {
  const archivos = (await fs.readdir(carpeta)).filter((f) => f.endsWith(".sql")).sort();

  const client = await pool.connect();
  try {
    await enTransaccion(client, () =>
      client.query(`
        CREATE TABLE IF NOT EXISTS migraciones_aplicadas (
          nombre      TEXT PRIMARY KEY,
          aplicada_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `)
    );

    const aplicadasAhora = [];
    for (const archivo of archivos) {
      const sql = await fs.readFile(path.join(carpeta, archivo), "utf8");
      try {
        const aplicada = await enTransaccion(client, async () => {
          // Se revisa con el candado tomado: otro servidor pudo aplicarla mientras esperábamos
          const ya = await client.query("SELECT 1 FROM migraciones_aplicadas WHERE nombre = $1", [archivo]);
          if (ya.rows.length > 0) return false;

          await client.query(sql);
          await client.query("INSERT INTO migraciones_aplicadas (nombre) VALUES ($1)", [archivo]);
          return true;
        });
        if (aplicada) {
          aplicadasAhora.push(archivo);
          log(`🗄️  Migración aplicada: ${archivo}`);
        }
      } catch (err) {
        err.message = `Migración ${archivo}: ${err.message}`;
        throw err;
      }
    }

    if (aplicadasAhora.length === 0) log("🗄️  Base de datos al día (sin migraciones pendientes)");
    return aplicadasAhora;
  } finally {
    client.release();
  }
}
