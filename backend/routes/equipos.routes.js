import { auth, soloAdmin, esAdmin } from "../middleware/auth.js";
import { responderError } from "../utils/errores.js";
import { registrarActividad } from "../utils/actividad.js";
import { diaValido, hoy, sumarDias } from "../utils/fechas.js";
import generarActa from "../utils/generarActa.js";
import generarEtiquetas from "../utils/generarEtiquetas.js";

// Con cuántos días de anticipación se avisa que vence una garantía
const DIAS_AVISO_GARANTIA = 30;
const MAX_ETIQUETAS = 500;
const PAGINA = process.env.FRONTEND_URL?.trim().replace(/\/+$/, "") || "https://inventorycloud.vercel.app";

/* Equipos: estadísticas, consultas y CRUD.
   Las rutas fijas (/estadisticas, /disponibilidad...) van antes que /:id. */
export default function registrarEquipos(app, { pool, origenPermitido = () => false }) {
  // -------------------------------------------------------------
  //     📊 ESTADÍSTICAS PARA EL DASHBOARD
  // -------------------------------------------------------------
  app.get("/api/equipos/estadisticas", auth, async (req, res) => {
    try {
      const contarPor = (tabla, columna) => pool.query(`
        SELECT COALESCE(x.nombre, 'Sin asignar') AS nombre, COUNT(*)::int AS total
        FROM equipos e
        LEFT JOIN ${tabla} x ON e.${columna} = x.id
        GROUP BY 1
        ORDER BY total DESC, nombre ASC
      `);

      const [estados, tipos, marcas, deptos, meses] = await Promise.all([
        contarPor("estados", "estado_id"),
        contarPor("tipos_de_equipos", "tipo_id"),
        contarPor("marcas", "marca_id"),
        contarPor("departamentos", "departamento_id"),
        // Últimos 6 meses (hora de Colombia): entradas a reparación/mantenimiento y envíos
        pool.query(`
          WITH meses AS (
            SELECT generate_series(
              date_trunc('month', NOW() AT TIME ZONE 'America/Bogota') - INTERVAL '5 months',
              date_trunc('month', NOW() AT TIME ZONE 'America/Bogota'),
              INTERVAL '1 month'
            ) AS mes
          ),
          h AS (
            SELECT date_trunc('month', fecha AT TIME ZONE 'America/Bogota') AS mes,
                   UPPER(TRANSLATE(accion, 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')) AS accion
            FROM historial
            WHERE fecha >= NOW() - INTERVAL '7 months'
          )
          SELECT TO_CHAR(m.mes, 'YYYY-MM') AS mes,
                 COUNT(h.*) FILTER (WHERE h.accion IN ('REPARACION', 'MANTENIMIENTO'))::int AS reparaciones,
                 COUNT(h.*) FILTER (WHERE h.accion = 'ENVIO FINALIZADO')::int AS envios
          FROM meses m
          LEFT JOIN h ON h.mes = m.mes
          GROUP BY m.mes
          ORDER BY m.mes
        `),
      ]);

      res.json({
        total: estados.rows.reduce((s, r) => s + r.total, 0),
        porEstado: estados.rows,
        porTipo: tipos.rows,
        porMarca: marcas.rows,
        porDepartamento: deptos.rows,
        porMes: meses.rows,
      });
    } catch (err) {
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🔎 ¿YA EXISTE ESE SERIAL O S/N?
  //     GET /api/equipos/disponibilidad?serial=..&sn=..&excluir=<id>
  //     (excluir = el equipo que se está editando)
  // -------------------------------------------------------------
  app.get("/api/equipos/disponibilidad", auth, async (req, res) => {
    try {
      const serial = String(req.query.serial || "").trim();
      const sn = String(req.query.sn || "").trim();
      const excluir = Number(req.query.excluir) || 0;

      const buscar = async (columna, valor) => {
        if (!valor) return null;
        const r = await pool.query(
          `SELECT id, serial, sn FROM equipos
           WHERE LOWER(TRIM(${columna})) = LOWER($1) AND id <> $2
           ORDER BY id LIMIT 1`,
          [valor, excluir]
        );
        return r.rows[0] || null;
      };

      const [porSerial, porSn] = await Promise.all([buscar("serial", serial), buscar("sn", sn)]);
      res.json({ serial: porSerial, sn: porSn });
    } catch (err) {
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🛡️ GARANTÍAS QUE VENCEN PRONTO
  // -------------------------------------------------------------
  app.get("/api/equipos/garantias-por-vencer", auth, async (req, res) => {
    try {
      const desde = hoy();
      const r = await pool.query(
        `SELECT e.id, e.serial, e.sn, t.nombre AS tipo, m.nombre AS marca, mo.nombre AS modelo,
                TO_CHAR(e.garantia_hasta, 'YYYY-MM-DD') AS garantia_hasta
         FROM equipos e
         LEFT JOIN tipos_de_equipos t ON e.tipo_id = t.id
         LEFT JOIN marcas m ON e.marca_id = m.id
         LEFT JOIN modelos mo ON e.modelo_id = mo.id
         LEFT JOIN estados es ON e.estado_id = es.id
         WHERE e.garantia_hasta >= $1::date AND e.garantia_hasta <= $2::date
           AND COALESCE(es.nombre, '') <> 'Retirado'
         ORDER BY e.garantia_hasta ASC, e.id ASC`,
        [desde, sumarDias(desde, DIAS_AVISO_GARANTIA)]
      );
      res.json({
        aviso: DIAS_AVISO_GARANTIA,
        equipos: r.rows.map((e) => ({
          ...e,
          dias: Math.round((Date.parse(e.garantia_hasta) - Date.parse(desde)) / 86_400_000),
        })),
      });
    } catch (err) {
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🏷️ ETIQUETAS CON QR   { ids: [1, 2, ...] }
  //     El QR abre la ficha del equipo en la página.
  // -------------------------------------------------------------
  app.post("/api/equipos/etiquetas", auth, async (req, res) => {
    const ids = Array.isArray(req.body?.ids)
      ? [...new Set(req.body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
      : [];
    if (ids.length === 0) return res.status(400).json({ error: "No hay equipos para imprimir" });
    if (ids.length > MAX_ETIQUETAS) {
      return res.status(400).json({ error: `Máximo ${MAX_ETIQUETAS} etiquetas a la vez. Usa los filtros para reducir la lista.` });
    }

    try {
      const r = await pool.query(
        `SELECT e.id, e.serial, e.sn, t.nombre AS tipo, m.nombre AS marca, mo.nombre AS modelo
         FROM equipos e
         LEFT JOIN tipos_de_equipos t ON e.tipo_id = t.id
         LEFT JOIN marcas m ON e.marca_id = m.id
         LEFT JOIN modelos mo ON e.modelo_id = mo.id
         WHERE e.id = ANY($1::int[])
         ORDER BY e.id`,
        [ids]
      );
      if (r.rows.length === 0) return res.status(404).json({ error: "Equipo no encontrado" });

      // La dirección desde la que se pide, si es una de las permitidas
      const origen = req.get("origin");
      const base = origen && origenPermitido(origen) ? origen : PAGINA;
      generarEtiquetas(res, r.rows, (e) => `${base}/equipo/${e.id}`);
    } catch (err) {
      responderError(res, err);
    }
  });

  app.get("/api/equipos/resumen-estados", auth, async (req, res) => {
    try {
      const r = await pool.query(`
        SELECT es.nombre, COUNT(*) AS total
        FROM equipos e
        JOIN estados es ON e.estado_id = es.id
        WHERE es.nombre IN ('Reparacion','Mantenimiento')
        GROUP BY es.nombre
      `);

      res.json(
        r.rows.map((row) => ({
          nombre: row.nombre,
          total: parseInt(row.total, 10)
        }))
      );
    } catch (err) {
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 LISTAR EQUIPOS (PROTEGIDO)
  // -------------------------------------------------------------
  app.get("/api/equipos", auth, async (req, res) => {
    try {
      const query = `
        SELECT 
          e.id,
          e.serial,
          e.sn,
          e.fecha_ingreso,
          TO_CHAR(e.garantia_hasta, 'YYYY-MM-DD') AS garantia_hasta,
          e.proveedor,
          e.observaciones,

          -- IDs (IMPORTANTES PARA EDITAR)
          e.tipo_id,
          e.marca_id,
          e.modelo_id,
          e.departamento_id,
          e.usuario_asignado AS usuario_id,
          e.estado_id,

          -- Nombres para mostrar
          t.nombre  AS tipo,
          m.nombre  AS marca,
          mo.nombre AS modelo,
          d.nombre  AS departamento,
          es.nombre AS estado,

          u.nombre AS usuario_nombre,
          u.email  AS usuario_email

        FROM equipos e
        LEFT JOIN tipos_de_equipos t ON e.tipo_id = t.id
        LEFT JOIN marcas m ON e.marca_id = m.id
        LEFT JOIN modelos mo ON e.modelo_id = mo.id
        LEFT JOIN departamentos d ON e.departamento_id = d.id
        LEFT JOIN usuarios u ON e.usuario_asignado = u.id
        LEFT JOIN estados es ON e.estado_id = es.id
        ORDER BY e.id ASC;
      `;

      const result = await pool.query(query);
      res.json(result.rows);

    } catch (err) {
    console.error("❌ ERROR SQL:", err); 
    responderError(res, err);
  }
  });

  // -------------------------------------------------------------
  // 🟢 BUSCAR EQUIPO POR SERIAL O S/N (PROTEGIDO)
  // -------------------------------------------------------------
  app.get("/api/equipos/buscar/:valor", auth, async (req, res) => {
    try {
      const { valor } = req.params;

      const query = `
        SELECT 
          e.id,
          e.serial,
          e.sn,
          e.estado_id,
          es.nombre AS estado,
          e.fecha_ingreso,
          TO_CHAR(e.garantia_hasta, 'YYYY-MM-DD') AS garantia_hasta,
          e.proveedor,
          e.observaciones,

          -- IDs
          e.tipo_id,
          e.marca_id,
          e.modelo_id,
          e.departamento_id,
          e.usuario_asignado AS usuario_id,

          -- Nombres
          t.nombre AS tipo,
          m.nombre AS marca,
          mo.nombre AS modelo,
          d.nombre AS departamento,

          u.nombre AS usuario_nombre,
          u.email AS usuario_email

        FROM equipos e
        LEFT JOIN tipos_de_equipos t ON e.tipo_id = t.id
        LEFT JOIN marcas m ON e.marca_id = m.id
        LEFT JOIN modelos mo ON e.modelo_id = mo.id
        LEFT JOIN estados es ON e.estado_id = es.id
        LEFT JOIN departamentos d ON e.departamento_id = d.id
        LEFT JOIN usuarios u ON e.usuario_asignado = u.id
        WHERE e.serial ILIKE $1 OR e.sn ILIKE $1
        LIMIT 1;
      `;

      const result = await pool.query(query, [`%${valor}%`]);

      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Equipo no encontrado" });
      }

      res.json(result.rows[0]);

    } catch (err) {
      console.error("❌ Error buscando equipo:", err);
      res.status(500).json({ error: "Error buscando equipo" });
    }
  });


  // -------------------------------------------------------------
  //     🟢 CREAR, EDITAR Y ELIMINAR EQUIPOS
  //     Crear y editar dejan registro en el historial (quién y qué cambió).
  // -------------------------------------------------------------

  // Datos del formulario → valores para la base
  const leerEquipo = (body) => ({
    serial: String(body?.serial ?? "").trim(),
    sn: String(body?.sn ?? "").trim(),
    estado_id: body?.estado_id || null,
    fecha_ingreso: body?.fecha_ingreso || null,
    // undefined = no vino en la petición (al editar, se conserva la que tenía)
    garantia_hasta: body?.garantia_hasta === undefined ? undefined : body.garantia_hasta || null,
    tipo_id: body?.tipo_id || null,
    marca_id: body?.marca_id || null,
    modelo_id: body?.modelo_id || null,
    departamento_id: body?.departamento_id || null,
    usuario_asignado: body?.usuario_asignado || null,
    proveedor: String(body?.proveedor ?? "").trim() || null,
    observaciones: String(body?.observaciones ?? "").trim() || null,
  });

  const garantiaInvalida = (e) => Boolean(e.garantia_hasta) && !diaValido(e.garantia_hasta);
  const ERROR_GARANTIA = "La fecha de garantía no es válida";

  // Asignar un equipo a un usuario desactivado no se permite
  // (si el equipo ya lo tenía asignado, se puede seguir editando).
  const usuarioDesactivado = async (db, usuarioId) => {
    if (!usuarioId) return false;
    const r = await db.query("SELECT activo FROM usuarios WHERE id = $1", [usuarioId]);
    return r.rows[0]?.activo === false;
  };
  const ERROR_DESACTIVADO = "El usuario seleccionado está desactivado. Elige otro o deja el equipo sin asignar.";

  // Un equipo con los nombres de sus catálogos (para comparar antes/después)
  const leerConNombres = async (db, id) => {
    const r = await db.query(
      `SELECT e.serial, e.sn, e.proveedor, e.observaciones,
              TO_CHAR(e.fecha_ingreso, 'YYYY-MM-DD') AS fecha_ingreso,
              TO_CHAR(e.garantia_hasta, 'YYYY-MM-DD') AS garantia_hasta, u.email AS usuario_email,
              t.nombre AS tipo, m.nombre AS marca, mo.nombre AS modelo,
              d.nombre AS departamento, es.nombre AS estado, u.nombre AS usuario
       FROM equipos e
       LEFT JOIN tipos_de_equipos t ON e.tipo_id = t.id
       LEFT JOIN marcas m ON e.marca_id = m.id
       LEFT JOIN modelos mo ON e.modelo_id = mo.id
       LEFT JOIN departamentos d ON e.departamento_id = d.id
       LEFT JOIN estados es ON e.estado_id = es.id
       LEFT JOIN usuarios u ON e.usuario_asignado = u.id
       WHERE e.id = $1`,
      [id]
    );
    return r.rows[0] || null;
  };

  const CAMPOS = [
    ["serial", "Serial"], ["sn", "S/N"], ["tipo", "Tipo"], ["marca", "Marca"],
    ["modelo", "Modelo"], ["estado", "Estado"], ["departamento", "Departamento"],
    ["usuario", "Usuario asignado"], ["proveedor", "Proveedor"],
    ["fecha_ingreso", "Fecha de ingreso"], ["garantia_hasta", "Garantía hasta"],
    ["observaciones", "Observaciones"],
  ];

  // "Departamento: Ventas → Sistemas" por cada campo que cambió
  const describirCambios = (antes, despues) =>
    CAMPOS.filter(([k]) => (antes[k] ?? "") !== (despues[k] ?? "")).map(
      ([k, etiqueta]) => `${etiqueta}: ${antes[k] || "(vacío)"} → ${despues[k] || "(vacío)"}`
    );

  // Acciones del historial que solo registran altas y ediciones
  const ACCIONES_ADMINISTRATIVAS = ["EQUIPO REGISTRADO", "EQUIPO IMPORTADO", "EQUIPO EDITADO"];
  const LISTA_ADMINISTRATIVAS = ACCIONES_ADMINISTRATIVAS.map((a) => `'${a}'`).join(", "); // constantes

  app.post("/api/equipos", auth, async (req, res) => {
    const e = leerEquipo(req.body);

    if (!e.serial || !e.sn || !e.estado_id) {
      return res.status(400).json({ error: "serial, sn y estado son obligatorios" });
    }
    if (garantiaInvalida(e)) return res.status(400).json({ error: ERROR_GARANTIA });

    try {
      if (await usuarioDesactivado(pool, e.usuario_asignado)) {
        return res.status(400).json({ error: ERROR_DESACTIVADO });
      }
    } catch (err) {
      return responderError(res, err);
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const result = await client.query(
        `INSERT INTO equipos
           (serial, sn, estado_id, fecha_ingreso, tipo_id, marca_id, modelo_id,
            departamento_id, usuario_asignado, proveedor, observaciones, garantia_hasta)
         VALUES ($1,$2,$3,COALESCE($4, CURRENT_DATE),$5,$6,$7,$8,$9,$10,$11,$12)
         RETURNING *`,
        [e.serial, e.sn, e.estado_id, e.fecha_ingreso, e.tipo_id, e.marca_id, e.modelo_id,
         e.departamento_id, e.usuario_asignado, e.proveedor, e.observaciones, e.garantia_hasta ?? null]
      );
      const equipo = result.rows[0];

      await client.query(
        `INSERT INTO historial (equipo_id, usuario_id, accion, estado_final_id, comentario)
         VALUES ($1, $2, 'EQUIPO REGISTRADO', $3, $4)`,
        [equipo.id, req.user.id, equipo.estado_id, `Serial ${equipo.serial} · S/N ${equipo.sn}`]
      );

      await client.query("COMMIT");
      res.json({ msg: "Equipo creado correctamente", equipo });
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      if (err.code === "23505") {
        return res.status(409).json({ error: "Ya existe un equipo con ese S/N" });
      }
      responderError(res, err);
    } finally {
      client.release();
    }
  });

  app.put("/api/equipos/:id", auth, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Equipo inválido" });
    }

    const e = leerEquipo(req.body);
    if (!e.serial || !e.sn || !e.estado_id) {
      return res.status(400).json({ error: "serial, sn y estado son obligatorios" });
    }
    if (garantiaInvalida(e)) return res.status(400).json({ error: ERROR_GARANTIA });

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const antes = await leerConNombres(client, id);
      if (!antes) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Equipo no encontrado" });
      }

      const actual = await client.query("SELECT usuario_asignado FROM equipos WHERE id = $1", [id]);
      const cambiaUsuario = Number(actual.rows[0]?.usuario_asignado) !== Number(e.usuario_asignado);
      if (cambiaUsuario && (await usuarioDesactivado(client, e.usuario_asignado))) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: ERROR_DESACTIVADO });
      }

      const result = await client.query(
        `UPDATE equipos
         SET serial = $1, sn = $2, estado_id = $3,
             fecha_ingreso = COALESCE($4, fecha_ingreso),
             tipo_id = $5, marca_id = $6, modelo_id = $7, departamento_id = $8,
             usuario_asignado = $9, proveedor = $10, observaciones = $11, garantia_hasta = $12
         WHERE id = $13
         RETURNING *`,
        [e.serial, e.sn, e.estado_id, e.fecha_ingreso, e.tipo_id, e.marca_id, e.modelo_id,
         e.departamento_id, e.usuario_asignado, e.proveedor, e.observaciones,
         e.garantia_hasta === undefined ? antes.garantia_hasta : e.garantia_hasta, id]
      );

      const cambios = describirCambios(antes, await leerConNombres(client, id));

      if (cambios.length > 0) {
        // Ediciones seguidas del mismo usuario (menos de 1 min) se juntan en un
        // solo registro: el historial descarta duplicados dentro de ese tiempo.
        const reciente = await client.query(
          `UPDATE historial
           SET comentario = comentario || E'\\n' || $3, fecha = NOW(), estado_final_id = $4
           WHERE id = (
             SELECT id FROM historial
             WHERE equipo_id = $1 AND usuario_id = $2 AND accion = 'EQUIPO EDITADO'
               AND fecha > NOW() - INTERVAL '60 seconds'
             ORDER BY fecha DESC LIMIT 1
           )
           RETURNING id`,
          [id, req.user.id, cambios.join("\n"), e.estado_id]
        );
        if (reciente.rows.length === 0) {
          await client.query(
            `INSERT INTO historial (equipo_id, usuario_id, accion, estado_final_id, comentario)
             VALUES ($1, $2, 'EQUIPO EDITADO', $3, $4)`,
            [id, req.user.id, e.estado_id, cambios.join("\n")]
          );
        }
      }

      await client.query("COMMIT");
      res.json({ msg: "Equipo actualizado correctamente", equipo: result.rows[0], cambios });
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      if (err.code === "23505") {
        return res.status(409).json({ error: "Ya existe un equipo con ese S/N" });
      }
      responderError(res, err);
    } finally {
      client.release();
    }
  });

  // Acta de entrega en PDF, para imprimir y firmar
  app.get("/api/equipos/:id/acta", auth, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Equipo inválido" });
    try {
      const equipo = await leerConNombres(pool, id);
      if (!equipo) return res.status(404).json({ error: "Equipo no encontrado" });
      generarActa(res, { id, ...equipo }, req.user.nombre);
    } catch (err) {
      responderError(res, err);
    }
  });

  app.delete("/api/equipos/:id", auth, soloAdmin, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Equipo inválido" });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      // Se pueden borrar los registros de alta/edición; si quedan
      // reparaciones o envíos en el historial, el equipo no se elimina.
      const otros = await client.query(
        `SELECT COUNT(*)::int AS n FROM historial
         WHERE equipo_id = $1 AND accion NOT IN (${LISTA_ADMINISTRATIVAS})`,
        [id]
      );
      if (otros.rows[0].n > 0) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "No se puede eliminar: el equipo tiene reparaciones o envíos en su historial.",
        });
      }

      await client.query(
        `DELETE FROM historial WHERE equipo_id = $1 AND accion IN (${LISTA_ADMINISTRATIVAS})`,
        [id]
      );
      const result = await client.query("DELETE FROM equipos WHERE id = $1 RETURNING id, serial, sn", [id]);

      if (result.rowCount === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Equipo no encontrado" });
      }

      await client.query("COMMIT");
      const { serial, sn } = result.rows[0];
      await registrarActividad(client, req, "Eliminó un equipo", `Serial ${serial} · S/N ${sn}`);
      res.json({ msg: "Equipo eliminado correctamente" });
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      responderError(res, err);
    } finally {
      client.release();
    }
  });
}
