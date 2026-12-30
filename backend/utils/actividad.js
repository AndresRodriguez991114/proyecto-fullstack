// Registro de actividad: quién hizo qué (usuarios, catálogos, borrados, copias).
// Si falla, se anota en los logs pero no se interrumpe lo que hizo la persona.
// Llamar después de guardar (nunca dentro de una transacción abierta). db es el
// pool, o el cliente si aún no se ha soltado: pedir otra conexión teniendo una
// puede agotar el pool.
export async function registrarActividad(db, req, accion, detalle = null) {
  try {
    await db.query(
      "INSERT INTO actividad (usuario_id, usuario_nombre, accion, detalle) VALUES ($1, $2, $3, $4)",
      [req.user.id, req.user.nombre || req.user.email || null, accion, detalle]
    );
  } catch (err) {
    console.error(`❌ No se pudo registrar la actividad "${accion}":`, err.message);
  }
}

// "Antes → Después", o solo el nombre si no cambió
export const cambioDeNombre = (antes, despues) =>
  antes && antes !== despues ? `${antes} → ${despues}` : despues;
