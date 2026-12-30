import { auth, soloAdmin } from "../middleware/auth.js";
import { responderError } from "../utils/errores.js";
import { registrarActividad, cambioDeNombre } from "../utils/actividad.js";

/* Estados, tipos, marcas, modelos y departamentos.
   Crear puede cualquier usuario (se usa al registrar equipos);
   editar y eliminar, solo un administrador. */
export default function registrarCatalogos(app, { pool }) {
  // -------------------------------------------------------------
  //     🟢 LISTAR ESTADOS (PROTEGIDO)
  // -------------------------------------------------------------
  app.get("/api/estados", auth, async (req, res) => {
    try {
      const r = await pool.query(
        "SELECT id, nombre FROM estados ORDER BY id ASC"
      );
      res.json(r.rows);
    } catch (err) {
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 LISTAR TIPOS
  // -------------------------------------------------------------
  app.get("/api/tipos", auth, async (req, res) => {
    try {
      const r = await pool.query("SELECT id, nombre FROM tipos_de_equipos ORDER BY id ASC");
      res.json(r.rows);
    } catch (err) {
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 CREAR TIPO DE EQUIPO
  // -------------------------------------------------------------
  app.post("/api/tipos", auth, async (req, res) => {
    try {
      const nombre = String(req.body?.nombre ?? "").trim();

      if (!nombre) {
        return res.status(400).json({ error: "El nombre del tipo es obligatorio" });
      }

      const existe = await pool.query(
        "SELECT id FROM tipos_de_equipos WHERE LOWER(nombre) = LOWER($1)",
        [nombre]
      );

      if (existe.rows.length > 0) {
        return res.status(409).json({ error: "Ya existe un tipo con ese nombre" });
      }

      const result = await pool.query(
        "INSERT INTO tipos_de_equipos (nombre) VALUES ($1) RETURNING id, nombre",
        [nombre]
      );

      await registrarActividad(pool, req, "Creó el tipo de equipo", result.rows[0].nombre);
      res.status(201).json(result.rows[0]);
    } catch (err) {
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 ACTUALIZAR TIPO DE EQUIPO
  // -------------------------------------------------------------
  app.put("/api/tipos/:id", auth, soloAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const nombre = String(req.body?.nombre ?? "").trim();

      if (!nombre) {
        return res.status(400).json({ error: "El nombre del tipo es obligatorio" });
      }

      const existe = await pool.query(
        "SELECT id FROM tipos_de_equipos WHERE LOWER(nombre) = LOWER($1) AND id != $2",
        [nombre, id]
      );

      if (existe.rows.length > 0) {
        return res.status(409).json({ error: "Ya existe un tipo con ese nombre" });
      }

      const antes = await pool.query("SELECT nombre FROM tipos_de_equipos WHERE id = $1", [id]);
      const result = await pool.query(
        "UPDATE tipos_de_equipos SET nombre = $1 WHERE id = $2 RETURNING id, nombre",
        [nombre, id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Tipo no encontrado" });
      }

      await registrarActividad(pool, req, "Editó el tipo de equipo", cambioDeNombre(antes.rows[0]?.nombre, result.rows[0].nombre));
      res.json(result.rows[0]);
    } catch (err) {
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 ELIMINAR TIPO DE EQUIPO
  // -------------------------------------------------------------
  app.delete("/api/tipos/:id", auth, soloAdmin, async (req, res) => {
    try {
      const { id } = req.params;

      // Se revisa aquí y no solo con la llave foránea, para que nunca
      // queden equipos o modelos sin tipo
      const equipos = await pool.query("SELECT id FROM equipos WHERE tipo_id = $1 LIMIT 1", [id]);
      const modelos = await pool.query("SELECT id FROM modelos WHERE tipo_id = $1 LIMIT 1", [id]);

      if (equipos.rows.length > 0 || modelos.rows.length > 0) {
        return res.status(409).json({
          error: "No se puede eliminar porque hay equipos o modelos de este tipo."
        });
      }

      const result = await pool.query(
        "DELETE FROM tipos_de_equipos WHERE id = $1 RETURNING id, nombre",
        [id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Tipo no encontrado" });
      }

      await registrarActividad(pool, req, "Eliminó el tipo de equipo", result.rows[0].nombre);
      res.json({ msg: "Tipo eliminado correctamente" });
    } catch (err) {
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 LISTAR MARCAS
  // -------------------------------------------------------------
  app.get("/api/marcas", auth, async (req, res) => {
    try {
      const r = await pool.query("SELECT id, nombre FROM marcas ORDER BY id ASC");
      res.json(r.rows);
    } catch (err) {
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 CREAR MARCA
  // -------------------------------------------------------------
  app.post("/api/marcas", auth, async (req, res) => {
    try {
      const nombre = (req.body.nombre || "").trim();

      if (!nombre) {
        return res.status(400).json({ error: "El nombre de la marca es obligatorio" });
      }

      const existe = await pool.query(
        "SELECT id FROM marcas WHERE LOWER(nombre) = LOWER($1)",
        [nombre]
      );

      if (existe.rows.length > 0) {
        return res.status(409).json({ error: "Ya existe una marca con ese nombre" });
      }

      const result = await pool.query(
        "INSERT INTO marcas (nombre) VALUES ($1) RETURNING *",
        [nombre]
      );

      await registrarActividad(pool, req, "Creó la marca", result.rows[0].nombre);
      res.status(201).json(result.rows[0]);
    } catch (err) {
      console.error("❌ Error creando marca:", err);
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 ACTUALIZAR MARCA
  // -------------------------------------------------------------
  app.put("/api/marcas/:id", auth, soloAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const nombre = (req.body.nombre || "").trim();

      if (!nombre) {
        return res.status(400).json({ error: "El nombre de la marca es obligatorio" });
      }

      const existe = await pool.query(
        "SELECT id FROM marcas WHERE LOWER(nombre) = LOWER($1) AND id != $2",
        [nombre, id]
      );

      if (existe.rows.length > 0) {
        return res.status(409).json({ error: "Ya existe una marca con ese nombre" });
      }

      const antes = await pool.query("SELECT nombre FROM marcas WHERE id = $1", [id]);
      const result = await pool.query(
        "UPDATE marcas SET nombre = $1 WHERE id = $2 RETURNING *",
        [nombre, id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Marca no encontrada" });
      }

      await registrarActividad(pool, req, "Editó la marca", cambioDeNombre(antes.rows[0]?.nombre, result.rows[0].nombre));
      res.json(result.rows[0]);
    } catch (err) {
      console.error("❌ Error actualizando marca:", err);
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 ELIMINAR MARCA
  // -------------------------------------------------------------
  app.delete("/api/marcas/:id", auth, soloAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const result = await pool.query(
        "DELETE FROM marcas WHERE id = $1 RETURNING *",
        [id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Marca no encontrada" });
      }

      await registrarActividad(pool, req, "Eliminó la marca", result.rows[0].nombre);
      res.json({ msg: "Marca eliminada correctamente" });
    } catch (err) {
      console.error("❌ Error eliminando marca:", err);
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 LISTAR MODELOS
  // -------------------------------------------------------------
  app.get("/api/modelos", auth, async (req, res) => {
    try {
      const r = await pool.query(`
        SELECT
          mo.id,
          mo.nombre,
          mo.marca_id,
          ma.nombre AS marca,
          mo.tipo_id,
          te.nombre AS tipo
        FROM modelos mo
        LEFT JOIN marcas ma ON mo.marca_id = ma.id
        LEFT JOIN tipos_de_equipos te ON mo.tipo_id = te.id
        ORDER BY mo.nombre ASC
      `);

      res.json(r.rows);

    } catch (err) {
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 CREAR MODELO
  // -------------------------------------------------------------
  app.post("/api/modelos", auth, async (req, res) => {
    try {
      const nombre = (req.body.nombre || "").trim();
      const marca_id = req.body.marca_id;
      const tipo_id = req.body.tipo_id;

      if (!nombre) {
        return res.status(400).json({ error: "El nombre del modelo es obligatorio" });
      }

      if (!marca_id) {
        return res.status(400).json({ error: "Debe seleccionar una marca" });
      }

      const existe = await pool.query(
        "SELECT id FROM modelos WHERE LOWER(nombre) = LOWER($1) AND marca_id = $2",
        [nombre, marca_id]
      );

      if (existe.rows.length > 0) {
        return res.status(409).json({ error: "Ya existe un modelo con ese nombre para esa marca" });
      }

      const result = await pool.query(
        "INSERT INTO modelos (nombre, marca_id, tipo_id) VALUES ($1, $2, $3) RETURNING *",
        [nombre, marca_id, tipo_id || null]
      );

      await registrarActividad(pool, req, "Creó el modelo", result.rows[0].nombre);
      res.status(201).json(result.rows[0]);
    } catch (err) {
      console.error("❌ Error creando modelo:", err);
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 ACTUALIZAR MODELO
  // -------------------------------------------------------------
  app.put("/api/modelos/:id", auth, soloAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const nombre = (req.body.nombre || "").trim();
      const marca_id = req.body.marca_id;
      const tipo_id = req.body.tipo_id;

      if (!nombre) {
        return res.status(400).json({ error: "El nombre del modelo es obligatorio" });
      }

      if (!marca_id) {
        return res.status(400).json({ error: "Debe seleccionar una marca" });
      }

      const existe = await pool.query(
        "SELECT id FROM modelos WHERE LOWER(nombre) = LOWER($1) AND marca_id = $2 AND id != $3",
        [nombre, marca_id, id]
      );

      if (existe.rows.length > 0) {
        return res.status(409).json({ error: "Ya existe un modelo con ese nombre para esa marca" });
      }

      const antes = await pool.query("SELECT nombre FROM modelos WHERE id = $1", [id]);
      const result = await pool.query(
        "UPDATE modelos SET nombre = $1, marca_id = $2, tipo_id = $3 WHERE id = $4 RETURNING *",
        [nombre, marca_id, tipo_id || null, id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Modelo no encontrado" });
      }

      await registrarActividad(pool, req, "Editó el modelo", cambioDeNombre(antes.rows[0]?.nombre, result.rows[0].nombre));
      res.json(result.rows[0]);
    } catch (err) {
      console.error("❌ Error actualizando modelo:", err);
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 ELIMINAR MODELO
  // -------------------------------------------------------------
  app.delete("/api/modelos/:id", auth, soloAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const result = await pool.query(
        "DELETE FROM modelos WHERE id = $1 RETURNING *",
        [id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Modelo no encontrado" });
      }

      await registrarActividad(pool, req, "Eliminó el modelo", result.rows[0].nombre);
      res.json({ msg: "Modelo eliminado correctamente" });
    } catch (err) {
      console.error("❌ Error eliminando modelo:", err);
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 LISTAR DEPARTAMENTOS
  // -------------------------------------------------------------
  app.get("/api/departamentos", auth, async (req, res) => {
    try {
      const r = await pool.query("SELECT id, nombre FROM departamentos ORDER BY id ASC");
      res.json(r.rows);
    } catch (err) {
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 CREAR DEPARTAMENTO
  // -------------------------------------------------------------
  app.post("/api/departamentos", auth, async (req, res) => {
    try {
      const nombre = (req.body.nombre || "").trim();

      if (!nombre) {
        return res.status(400).json({ error: "El nombre del departamento es obligatorio" });
      }

      const existe = await pool.query(
        "SELECT id FROM departamentos WHERE LOWER(nombre) = LOWER($1)",
        [nombre]
      );

      if (existe.rows.length > 0) {
        return res.status(409).json({ error: "Ya existe un departamento con ese nombre" });
      }

      const result = await pool.query(
        "INSERT INTO departamentos (nombre) VALUES ($1) RETURNING *",
        [nombre]
      );

      await registrarActividad(pool, req, "Creó el departamento", result.rows[0].nombre);
      res.status(201).json(result.rows[0]);
    } catch (err) {
      console.error("❌ Error creando departamento:", err);
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 ACTUALIZAR DEPARTAMENTO
  // -------------------------------------------------------------
  app.put("/api/departamentos/:id", auth, soloAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const nombre = (req.body.nombre || "").trim();

      if (!nombre) {
        return res.status(400).json({ error: "El nombre del departamento es obligatorio" });
      }

      const existe = await pool.query(
        "SELECT id FROM departamentos WHERE LOWER(nombre) = LOWER($1) AND id != $2",
        [nombre, id]
      );

      if (existe.rows.length > 0) {
        return res.status(409).json({ error: "Ya existe un departamento con ese nombre" });
      }

      const antes = await pool.query("SELECT nombre FROM departamentos WHERE id = $1", [id]);
      const result = await pool.query(
        "UPDATE departamentos SET nombre = $1 WHERE id = $2 RETURNING *",
        [nombre, id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Departamento no encontrado" });
      }

      await registrarActividad(pool, req, "Editó el departamento", cambioDeNombre(antes.rows[0]?.nombre, result.rows[0].nombre));
      res.json(result.rows[0]);
    } catch (err) {
      console.error("❌ Error actualizando departamento:", err);
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 ELIMINAR DEPARTAMENTO
  // -------------------------------------------------------------
  app.delete("/api/departamentos/:id", auth, soloAdmin, async (req, res) => {
    try {
      const { id } = req.params;

      const result = await pool.query(
        "DELETE FROM departamentos WHERE id = $1 RETURNING *",
        [id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Departamento no encontrado" });
      }

      await registrarActividad(pool, req, "Eliminó el departamento", result.rows[0].nombre);
      res.json({ msg: "Departamento eliminado correctamente" });
    } catch (err) {
      console.error("❌ Error eliminando departamento:", err);
      responderError(res, err);
    }
  });
}
