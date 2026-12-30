import { auth, soloAdmin, esAdmin } from "../middleware/auth.js";
import { responderError } from "../utils/errores.js";
import { momentoDelDia, textoFecha } from "../utils/fechas.js";
import { entradaAlTaller, diasDesde } from "../utils/tiempoEnTaller.js";

/* Reparaciones, mantenimientos y envíos.
   Se registran ANTES que /api/equipos/:id para que rutas como
   /api/equipos/enviar-masivo no se confundan con un id. */
export default function registrarProcesos(app, { pool }) {
  // -------------------------------------------------------------
  // 🟢 REGISTRAR REPARACIÓN / MANTENIMIENTO (HISTORIAL)
  // -------------------------------------------------------------
  app.post("/api/reparaciones", auth, async (req, res) => {
    const {
      equipoId,
      estadoFinalId,
      tipo,
      acciones,
      diagnostico,
      comentario,
      tecnico,
      fecha
    } = req.body;
    const momento = momentoDelDia(fecha);

    if (!equipoId || !estadoFinalId) {
      return res.status(400).json({
        error: "equipoId y estadoFinalId son obligatorios"
      });
    }
    if (!momento) {
      return res.status(400).json({ error: "La fecha no es válida: no puede ser futura" });
    }

    // Cliente dedicado: la transacción debe ir por la MISMA conexión
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      // 1️⃣ Bloquear la fila del equipo: si llegan dos peticiones iguales
      //    (doble clic), la segunda espera a que termine la primera.
      const actual = await client.query(
        "SELECT estado_id FROM equipos WHERE id = $1 FOR UPDATE",
        [equipoId]
      );

      if (actual.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Equipo no encontrado" });
      }

      // 2️⃣ Si ya está en ese estado, no se registra de nuevo (evita duplicados)
      if (Number(actual.rows[0].estado_id) === Number(estadoFinalId)) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "El equipo ya se encuentra en ese estado"
        });
      }

      // 3️⃣ Guardar en historial
      await client.query(
        `INSERT INTO historial
          (equipo_id, usuario_id, accion, comentario, estado_final_id, acciones, diagnostico, tecnico, fecha)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          equipoId,
          req.user.id,
          (tipo || "REPARACIÓN").toUpperCase(),
          comentario || null,
          estadoFinalId,
          acciones || null,
          diagnostico || null,
          String(tecnico ?? "").trim() || null,
          momento
        ]
      );

      // 4️⃣ Actualizar estado actual del equipo
      await client.query(
        "UPDATE equipos SET estado_id = $1 WHERE id = $2",
        [estadoFinalId, equipoId]
      );

      await client.query("COMMIT");
      res.json({ msg: "Reparación registrada correctamente" });

    } catch (err) {
      await client.query("ROLLBACK");
      console.error("❌ Error creando reparación:", err);
      responderError(res, err);
    } finally {
      client.release();
    }
  });

  // -------------------------------------------------------------
  // 🟢 LISTAR EQUIPOS EN REPARACIÓN O MANTENIMIENTO
  //    desde = cuándo entró al taller; dias = días completos que lleva
  //    (null si su historial no lo dice)
  // -------------------------------------------------------------
  app.get("/api/equipos/en-proceso", auth, async (req, res) => {
    try {
      const r = await pool.query(`
        SELECT 
          e.id,
          e.serial,
          e.sn,
          te.nombre AS tipo,
          ma.nombre AS marca,
          mo.nombre AS modelo,
          es.nombre AS estado
        FROM equipos e
        JOIN estados es ON e.estado_id = es.id
        LEFT JOIN tipos_de_equipos te ON e.tipo_id = te.id
        LEFT JOIN marcas ma ON e.marca_id = ma.id
        LEFT JOIN modelos mo ON e.modelo_id = mo.id
        WHERE es.nombre IN ('Reparacion', 'Mantenimiento')
        ORDER BY e.id DESC
      `);

      const historial = r.rows.length === 0 ? { rows: [] } : await pool.query(`
        SELECT h.equipo_id, h.accion, h.fecha, es.nombre AS estado_final
        FROM historial h
        LEFT JOIN estados es ON h.estado_final_id = es.id
        WHERE h.equipo_id = ANY($1::int[])
        ORDER BY h.id DESC
      `, [r.rows.map((e) => e.id)]);

      const porEquipo = new Map();
      for (const h of historial.rows) {
        if (!porEquipo.has(h.equipo_id)) porEquipo.set(h.equipo_id, []);
        porEquipo.get(h.equipo_id).push(h);
      }

      res.json(r.rows.map((e) => {
        const { fecha: desde } = entradaAlTaller(porEquipo.get(e.id) || []);
        return { ...e, desde, dias: diasDesde(desde) };
      }));
    } catch (err) {
      console.error("❌ Error en /equipos/en-proceso:", err);
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  // 🟢 CERRAR REPARACIÓN / MANTENIMIENTO
  // -------------------------------------------------------------
  app.put("/api/equipos/:id/cerrar", auth, async (req, res) => {
    const { id } = req.params;
    const { acciones, diagnostico, comentario, fecha } = req.body;
    const usuario_id = req.user.id;
    let momento = momentoDelDia(fecha);
    if (!momento) {
      return res.status(400).json({ error: "La fecha de cierre no es válida: no puede ser futura" });
    }

    // Cliente dedicado: la transacción debe ir por la MISMA conexión
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      // 1️⃣ Obtener estado actual ANTES de cambiarlo (y bloquear la fila)
      const estadoActual = await client.query(`
        SELECT es.nombre, es.id
        FROM equipos e
        JOIN estados es ON e.estado_id = es.id
        WHERE e.id = $1
        FOR UPDATE OF e
      `, [id]);

      if (estadoActual.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Equipo no encontrado" });
      }

      const tipo = estadoActual.rows[0].nombre; // Reparacion | Mantenimiento

      // Si ya se cerró (doble clic / reintento), no se registra otra vez
      if (!["Reparacion", "Mantenimiento"].includes(tipo)) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "El equipo ya no está en reparación ni mantenimiento"
        });
      }

      // El cierre no puede quedar antes de la entrada, y conserva a su técnico
      const previos = await client.query(`
        SELECT h.accion, h.fecha, h.tecnico, es.nombre AS estado_final
        FROM historial h
        LEFT JOIN estados es ON h.estado_final_id = es.id
        WHERE h.equipo_id = $1
        ORDER BY h.id DESC
      `, [id]);
      const entrada = entradaAlTaller(previos.rows);
      if (entrada.fecha && momento < new Date(entrada.fecha)) {
        const dia = (f) => textoFecha(new Date(f)).slice(0, 10);
        if (dia(momento) !== dia(entrada.fecha)) {
          await client.query("ROLLBACK");
          return res.status(400).json({
            error: `La fecha de cierre no puede ser anterior a la entrada al taller (${dia(entrada.fecha)})`
          });
        }
        // Mismo día: queda un minuto después de la entrada
        momento = new Date(new Date(entrada.fecha).getTime() + 60_000);
      }

      // 2️⃣ Cambiar estado a Listo para envio
      const equipoResult = await client.query(`
        UPDATE equipos
        SET estado_id = 5
        WHERE id = $1
        RETURNING *;
      `, [id]);
      const equipo = equipoResult.rows[0];

      // 3️⃣ Registrar historial
      await client.query(`
        INSERT INTO historial (
          equipo_id,
          usuario_id,
          accion,
          acciones,
          diagnostico,
          comentario,
          estado_final_id,
          tecnico,
          fecha
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `, [
        id,
        usuario_id,
        `FIN ${tipo.toUpperCase()}`,
        acciones || null,
        diagnostico || null,
        comentario || `${tipo.toUpperCase()} finalizado`,
        equipo.estado_id,
        entrada.tecnico,
        momento
      ]);

      await client.query("COMMIT");

      res.json({
        msg: `${tipo} finalizada correctamente`,
        equipo
      });

    } catch (err) {
      await client.query("ROLLBACK");
      console.error("❌ ERROR CERRANDO EQUIPO:", err);
      responderError(res, err);
    } finally {
      client.release();
    }
  });

  // -------------------------------------------------------------
  // 🟢 LISTAR EQUIPOS PARA ENVIO
  // -------------------------------------------------------------
  app.get("/api/equipos/listos-envio", auth, async (req, res) => {
    try {
      const r = await pool.query(`
        SELECT 
          e.id,
          e.serial,
          e.sn,

          te.nombre AS tipo,
          ma.nombre AS marca,
          mo.nombre AS modelo,
          es.nombre AS estado,

          -- 👇 NUEVOS CAMPOS
          d.nombre AS departamento,
          u.nombre AS usuario_nombre

        FROM equipos e
        JOIN estados es ON e.estado_id = es.id

        LEFT JOIN tipos_de_equipos te ON e.tipo_id = te.id
        LEFT JOIN marcas ma ON e.marca_id = ma.id
        LEFT JOIN modelos mo ON e.modelo_id = mo.id

        -- 👇 ESTOS SON CLAVE (igual que en /equipos)
        LEFT JOIN departamentos d ON e.departamento_id = d.id
        LEFT JOIN usuarios u ON e.usuario_asignado = u.id

        WHERE e.estado_id = 5
        ORDER BY e.id DESC
      `);

      res.json(r.rows);

    } catch (err) {
      console.error("❌ Error en /equipos/listos-envio:", err);

      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  // 🟢 ENVÍO MASIVO (todos los equipos en una sola petición)
  // -------------------------------------------------------------
  app.put("/api/equipos/enviar-masivo", auth, async (req, res) => {
    const { ids, comentario } = req.body;
    const usuario_id = req.user.id;

    // Validar y normalizar ids (enteros únicos)
    const idsLimpios = Array.isArray(ids)
      ? [...new Set(ids.map(Number).filter(n => Number.isInteger(n) && n > 0))]
      : [];

    if (idsLimpios.length === 0) {
      return res.status(400).json({ error: "No hay equipos seleccionados" });
    }

    // Cliente dedicado: la transacción debe ir por la MISMA conexión
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      // 1️⃣ Pasar a Activo (1) solo los que están "Listos para envío" (5)
      const actualizados = await client.query(`
        UPDATE equipos
        SET estado_id = 1
        WHERE id = ANY($1::int[])
          AND estado_id = 5
        RETURNING id, estado_id;
      `, [idsLimpios]);

      const enviados = actualizados.rows.map(r => r.id);

      // 2️⃣ Historial de todos en un solo INSERT
      if (enviados.length > 0) {
        await client.query(`
          INSERT INTO historial (
            equipo_id,
            usuario_id,
            accion,
            comentario,
            estado_final_id
          )
          SELECT id, $2::int, $3, $4, 1
          FROM equipos
          WHERE id = ANY($1::int[])
        `, [
          enviados,
          usuario_id,
          "ENVÍO MASIVO",
          comentario || "Envío masivo realizado"
        ]);
      }

      await client.query("COMMIT");

      // Los que no se actualizaron: no existen o no estaban listos para envío
      const omitidos = idsLimpios.filter(id => !enviados.includes(id));

      res.json({
        msg: `Se enviaron ${enviados.length} de ${idsLimpios.length} equipos`,
        enviados,
        omitidos
      });

    } catch (err) {
      await client.query("ROLLBACK");
      console.error("❌ Error envío masivo:", err);
      responderError(res, err);
    } finally {
      client.release();
    }
  });

  // -------------------------------------------------------------
  // 🟢 CERRAR EQUIPO PARA ENVÍO
  // -------------------------------------------------------------
  app.put("/api/equipos/:id/enviar", auth, async (req, res) => {
    const { id } = req.params;
    const { comentario } = req.body; // opcional
    const usuario_id = req.user.id;

    // Cliente dedicado: la transacción debe ir por la MISMA conexión
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      // 1️⃣ Obtener estado actual ANTES de cambiarlo (y bloquear la fila)
      const estadoActual = await client.query(`
        SELECT es.nombre, es.id
        FROM equipos e
        JOIN estados es ON e.estado_id = es.id
        WHERE e.id = $1
        FOR UPDATE OF e
      `, [id]);

      if (estadoActual.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Equipo no encontrado" });
      }

      // Solo se envía si sigue "Listo para envío" (5). Si ya se envió
      // (doble clic / reintento), no se registra otra vez en el historial.
      if (Number(estadoActual.rows[0].id) !== 5) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "El equipo ya fue enviado o no está listo para envío"
        });
      }

      // 2️⃣ Cambiar estado a Activo (id = 1)
      const equipoResult = await client.query(`
        UPDATE equipos
        SET estado_id = 1
        WHERE id = $1
        RETURNING *;
      `, [id]);
      const equipo = equipoResult.rows[0];

      // 3️⃣ Registrar historial
      await client.query(`
        INSERT INTO historial (
          equipo_id,
          usuario_id,
          accion,
          comentario,
          estado_final_id
        )
        VALUES ($1, $2, $3, $4, $5)
      `, [
        id,
        usuario_id,
        `ENVÍO FINALIZADO`,
        comentario || "Equipo enviado y activado",
        equipo.estado_id
      ]);

      await client.query("COMMIT");

      res.json({
        msg: `Equipo enviado y activado correctamente`,
        equipo
      });

    } catch (err) {
      await client.query("ROLLBACK");
      console.error("❌ ERROR ENVIANDO EQUIPO:", err);
      responderError(res, err);
    } finally {
      client.release();
    }
  });
}
