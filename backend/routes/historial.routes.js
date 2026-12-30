import { auth, soloAdmin, esAdmin } from "../middleware/auth.js";
import { responderError } from "../utils/errores.js";

/* Historial de un equipo */
export default function registrarHistorial(app, { pool }) {
  // -------------------------------------------------------------
  //                🟢 LISTAR HISTORIAL DE UN EQUIPO
  // -------------------------------------------------------------
  app.get("/api/historial/:equipoId", auth, async (req, res) => {
    const equipoId = Number(req.params.equipoId);

    if (!Number.isInteger(equipoId) || equipoId <= 0) {
      return res.status(400).json({ error: "Id de equipo inválido" });
    }

    try {
      const r = await pool.query(`
        SELECT 
          h.id,
          h.accion,
          h.fecha,
          h.comentario,
          h.acciones,
          h.diagnostico,
          h.tecnico,
          es.nombre AS estado_final,
          u.nombre AS usuario
        FROM historial h
        LEFT JOIN estados es ON h.estado_final_id = es.id
        LEFT JOIN usuarios u ON h.usuario_id = u.id
        WHERE h.equipo_id = $1
        ORDER BY h.fecha DESC, h.id DESC
      `, [equipoId]);

      res.json(r.rows);
    } catch (err) {
      console.error("❌ Error cargando historial:", err);
      responderError(res, err);
    }
  });
}
