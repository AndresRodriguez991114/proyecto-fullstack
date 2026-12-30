import { auth, soloAdmin } from "../middleware/auth.js";
import { responderError } from "../utils/errores.js";

const POR_PAGINA = 20;

/* Registro de actividad (solo administradores), de lo más nuevo a lo más viejo.
   ?antes=<id> trae la página siguiente. */
export default function registrarRutasActividad(app, { pool }) {
  app.get("/api/actividad", auth, soloAdmin, async (req, res) => {
    const antes = Number(req.query.antes);
    const desde = Number.isInteger(antes) && antes > 0 ? antes : 2147483647;
    try {
      const { rows } = await pool.query(
        `SELECT id, usuario_nombre, accion, detalle, fecha
         FROM actividad WHERE id < $1 ORDER BY id DESC LIMIT ${POR_PAGINA + 1}`,
        [desde]
      );
      res.json({ registros: rows.slice(0, POR_PAGINA), hayMas: rows.length > POR_PAGINA });
    } catch (err) {
      responderError(res, err);
    }
  });
}
