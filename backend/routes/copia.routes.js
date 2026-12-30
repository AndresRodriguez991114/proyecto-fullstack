import { auth, soloAdmin } from "../middleware/auth.js";
import express from "express";
import { responderError } from "../utils/errores.js";
import { registrarActividad } from "../utils/actividad.js";
import { restaurarCopia, ErrorDeCopia } from "../utils/restaurarCopia.js";

// Qué lleva la copia. De usuarios se nombran las columnas una por una para que
// la contraseña (ni cifrada) ni un dato sensible futuro salgan en el archivo.
const CONSULTAS = {
  estados: "SELECT * FROM estados ORDER BY id",
  tipos: "SELECT * FROM tipos_de_equipos ORDER BY id",
  marcas: "SELECT * FROM marcas ORDER BY id",
  modelos: "SELECT * FROM modelos ORDER BY id",
  departamentos: "SELECT * FROM departamentos ORDER BY id",
  usuarios: "SELECT id, nombre, email, rol, activo FROM usuarios ORDER BY id",
  // Las fechas sin hora salen como texto para que la zona horaria no las mueva de día
  equipos: `SELECT id, serial, sn, estado_id, fecha_ingreso, tipo_id, marca_id, modelo_id,
      departamento_id, usuario_asignado, proveedor, observaciones,
      to_char(garantia_hasta, 'YYYY-MM-DD') AS garantia_hasta
    FROM equipos ORDER BY id`,
  historial: "SELECT * FROM historial ORDER BY id",
  diademas: `SELECT id, serial, marca, modelo, estado, departamento_id, entregado_por,
      to_char(fecha_recepcion, 'YYYY-MM-DD') AS fecha_recepcion,
      observaciones, recibido_por, creado_en
    FROM diademas ORDER BY id`,
  actividad: "SELECT * FROM actividad ORDER BY id",
};

/* Copia completa del inventario en JSON (solo administradores).
   Se registra antes del parser global de 1 MB: al restaurar, el archivo
   puede ser mucho más grande y usa su propio límite. */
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

      await registrarActividad(client, req, "Descargó una copia completa");
      res.set("Cache-Control", "no-store");
      res.json(copia);
    } catch (err) {
      await client?.query("ROLLBACK").catch(() => {});
      responderError(res, err);
    } finally {
      client?.release();
    }
  });

  // -------------------------------------------------------------
  //  RESTAURAR   { copia, confirmar }
  //  Sin confirmar hace lo mismo pero lo deshace al final: así el
  //  resumen que se muestra es exactamente lo que va a pasar.
  // -------------------------------------------------------------
  app.post("/api/copia-completa/restaurar", auth, soloAdmin, express.json({ limit: "30mb" }), async (req, res) => {
    const { copia, confirmar } = req.body || {};
    let client;
    try {
      client = await pool.connect();
      await client.query("BEGIN");
      // Nadie registra equipos mientras tanto: evita duplicados
      await client.query("LOCK TABLE equipos IN SHARE ROW EXCLUSIVE MODE");
      const resumen = await restaurarCopia(client, copia);

      if (confirmar !== true) {
        await client.query("ROLLBACK");
        return res.json({ resumen });
      }

      await client.query("COMMIT");
      const n = (k) => resumen[k].nuevos;
      await registrarActividad(client, req, "Restauró una copia completa",
        `Se agregaron ${n("equipos")} equipos, ${n("diademas")} diademas, ${n("usuarios")} usuarios y ${n("historial")} registros de historial`);
      res.json({ resumen });
    } catch (err) {
      await client?.query("ROLLBACK").catch(() => {});
      if (err instanceof ErrorDeCopia) return res.status(400).json({ error: err.message });
      // Clase 22 y 23 de PostgreSQL: datos con formato o valores no permitidos
      if (/^2[23]/.test(err.code || "")) {
        console.error("❌ Copia con datos no válidos:", err.message);
        return res.status(400).json({ error: "La copia tiene datos que no son válidos. No se cambió nada." });
      }
      responderError(res, err);
    } finally {
      client?.release();
    }
  });
}
