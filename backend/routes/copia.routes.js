import { auth, soloAdmin } from "../middleware/auth.js";
import { responderError } from "../utils/errores.js";

// Qué lleva la copia. De usuarios se nombran las columnas una por una para que
// la contraseña (ni cifrada) ni un dato sensible futuro salgan en el archivo.
const CONSULTAS = {
  estados: "SELECT * FROM estados ORDER BY id",
  tipos: "SELECT * FROM tipos_de_equipos ORDER BY id",
  marcas: "SELECT * FROM marcas ORDER BY id",
  modelos: "SELECT * FROM modelos ORDER BY id",
  departamentos: "SELECT * FROM departamentos ORDER BY id",
  usuarios: "SELECT id, nombre, email, rol, activo FROM usuarios ORDER BY id",
  equipos: "SELECT * FROM equipos ORDER BY id",
  historial: "SELECT * FROM historial ORDER BY id",
  // La fecha sale como texto para que la zona horaria no la mueva de día
  diademas: `SELECT id, serial, marca, modelo, estado, departamento_id, entregado_por,
      to_char(fecha_recepcion, 'YYYY-MM-DD') AS fecha_recepcion,
      observaciones, recibido_por, creado_en
    FROM diademas ORDER BY id`,
};

/* Copia completa del inventario en JSON (solo administradores) */
export default function registrarCopia(app, { pool }) {
  app.get("/api/copia-completa", auth, soloAdmin, async (req, res) => {
    let client;
    try {
      client = await pool.connect();
      // Todas las tablas se leen como estaban en un mismo instante, aunque
      // alguien esté guardando cambios mientras se genera la copia
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");

      const copia = { version: 3, completa: true, fecha: new Date().toISOString() };
      for (const [nombre, sql] of Object.entries(CONSULTAS)) {
        copia[nombre] = (await client.query(sql)).rows;
      }
      await client.query("COMMIT");

      res.set("Cache-Control", "no-store");
      res.json(copia);
    } catch (err) {
      await client?.query("ROLLBACK").catch(() => {});
      responderError(res, err);
    } finally {
      client?.release();
    }
  });
}
