import { auth, soloAdmin } from "../middleware/auth.js";
import { responderError } from "../utils/errores.js";
import { registrarActividad } from "../utils/actividad.js";

export const ESTADOS_DIADEMA = ["Buena", "Dañada", "En reparación", "Dada de baja"];
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

// Devuelve { datos } o { error }
const validarDiadema = (body) => {
  const texto = (v) => String(v ?? "").trim() || null;
  const serial = texto(body?.serial);
  const estado = texto(body?.estado) || "Buena";
  const fecha = texto(body?.fecha_recepcion);
  const departamento = body?.departamento_id ? Number(body.departamento_id) : null;

  if (!serial) return { error: "El serial es obligatorio" };
  if (!ESTADOS_DIADEMA.includes(estado)) return { error: "El estado no es válido" };
  if (fecha && !FECHA.test(fecha)) return { error: "La fecha no es válida" };
  if (departamento !== null && !(Number.isInteger(departamento) && departamento > 0)) {
    return { error: "El departamento no es válido" };
  }

  return {
    datos: {
      serial,
      marca: texto(body?.marca),
      modelo: texto(body?.modelo),
      estado,
      departamento_id: departamento,
      entregado_por: texto(body?.entregado_por),
      fecha_recepcion: fecha,
      observaciones: texto(body?.observaciones),
    },
  };
};

// Errores propios de esta tabla
const errorDiadema = (res, err) => {
  if (err.code === "42P01") {
    return res.status(503).json({
      error: "El módulo de diademas aún no está activado: falta crear la tabla en la base de datos.",
    });
  }
  if (err.code === "23505") {
    return res.status(409).json({ error: "Ya existe una diadema con ese serial" });
  }
  return responderError(res, err);
};

const SELECT_DIADEMAS = `
  SELECT d.id, d.serial, d.marca, d.modelo, d.estado, d.departamento_id,
         dep.nombre AS departamento, d.entregado_por, d.fecha_recepcion,
         d.observaciones, u.nombre AS recibido_por, d.creado_en
  FROM diademas d
  LEFT JOIN departamentos dep ON d.departamento_id = dep.id
  LEFT JOIN usuarios u ON d.recibido_por = u.id
`;

/* Recepción de diademas */
export default function registrarDiademas(app, { pool }) {
  // Serial repetido sin importar mayúsculas ni espacios (excluyendo la que se edita)
  const serialOcupado = async (serial, excluir = 0) => {
    const r = await pool.query(
      "SELECT id FROM diademas WHERE LOWER(TRIM(serial)) = LOWER($1) AND id <> $2 LIMIT 1",
      [serial, excluir]
    );
    return r.rows.length > 0;
  };

  app.get("/api/diademas", auth, async (req, res) => {
    try {
      const r = await pool.query(`${SELECT_DIADEMAS} ORDER BY d.fecha_recepcion DESC, d.id DESC`);
      res.json(r.rows);
    } catch (err) {
      errorDiadema(res, err);
    }
  });

  app.post("/api/diademas", auth, async (req, res) => {
    const { datos, error } = validarDiadema(req.body);
    if (error) return res.status(400).json({ error });

    try {
      if (await serialOcupado(datos.serial)) {
        return res.status(409).json({ error: "Ya existe una diadema con ese serial" });
      }
      const r = await pool.query(
        `INSERT INTO diademas
           (serial, marca, modelo, estado, departamento_id, entregado_por,
            fecha_recepcion, observaciones, recibido_por)
         VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::date, CURRENT_DATE), $8, $9)
         RETURNING id`,
        [datos.serial, datos.marca, datos.modelo, datos.estado, datos.departamento_id,
         datos.entregado_por, datos.fecha_recepcion, datos.observaciones, req.user.id]
      );
      res.status(201).json({ msg: "Diadema registrada", id: r.rows[0].id });
    } catch (err) {
      errorDiadema(res, err);
    }
  });

  app.put("/api/diademas/:id", auth, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Diadema inválida" });

    const { datos, error } = validarDiadema(req.body);
    if (error) return res.status(400).json({ error });

    try {
      if (await serialOcupado(datos.serial, id)) {
        return res.status(409).json({ error: "Ya existe una diadema con ese serial" });
      }
      const r = await pool.query(
        `UPDATE diademas
         SET serial = $1, marca = $2, modelo = $3, estado = $4, departamento_id = $5,
             entregado_por = $6, fecha_recepcion = COALESCE($7::date, fecha_recepcion),
             observaciones = $8
         WHERE id = $9
         RETURNING id`,
        [datos.serial, datos.marca, datos.modelo, datos.estado, datos.departamento_id,
         datos.entregado_por, datos.fecha_recepcion, datos.observaciones, id]
      );
      if (r.rows.length === 0) return res.status(404).json({ error: "Diadema no encontrada" });
      res.json({ msg: "Diadema actualizada" });
    } catch (err) {
      errorDiadema(res, err);
    }
  });

  app.delete("/api/diademas/:id", auth, soloAdmin, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Diadema inválida" });

    try {
      const r = await pool.query("DELETE FROM diademas WHERE id = $1 RETURNING id, serial", [id]);
      if (r.rows.length === 0) return res.status(404).json({ error: "Diadema no encontrada" });
      await registrarActividad(pool, req, "Eliminó una diadema", `Serial ${r.rows[0].serial}`);
      res.json({ msg: "Diadema eliminada" });
    } catch (err) {
      errorDiadema(res, err);
    }
  });
}
