// Cambios de un equipo: qué campos cambiaron y cómo quedan en el historial.
// Lo usan la edición normal y la importación desde Excel.

// Equipos con los nombres de sus catálogos (para comparar antes/después)
export const SELECT_CON_NOMBRES = `
  SELECT e.serial, e.sn, e.proveedor, e.observaciones,
         TO_CHAR(e.fecha_ingreso, 'YYYY-MM-DD') AS fecha_ingreso,
         TO_CHAR(e.garantia_hasta, 'YYYY-MM-DD') AS garantia_hasta, u.email AS usuario_email,
         t.nombre AS tipo, m.nombre AS marca, mo.nombre AS modelo,
         d.nombre AS departamento, es.nombre AS estado, u.nombre AS usuario,
         e.id, e.tipo_id, e.marca_id, e.modelo_id, e.departamento_id, e.estado_id, e.usuario_asignado
  FROM equipos e
  LEFT JOIN tipos_de_equipos t ON e.tipo_id = t.id
  LEFT JOIN marcas m ON e.marca_id = m.id
  LEFT JOIN modelos mo ON e.modelo_id = mo.id
  LEFT JOIN departamentos d ON e.departamento_id = d.id
  LEFT JOIN estados es ON e.estado_id = es.id
  LEFT JOIN usuarios u ON e.usuario_asignado = u.id`;

export const leerConNombres = async (db, id) => {
  const r = await db.query(`${SELECT_CON_NOMBRES} WHERE e.id = $1`, [id]);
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
export const describirCambios = (antes, despues) =>
  CAMPOS.filter(([k]) => (antes[k] ?? "") !== (despues[k] ?? "")).map(
    ([k, etiqueta]) => `${etiqueta}: ${antes[k] || "(vacío)"} → ${despues[k] || "(vacío)"}`
  );

// Ediciones seguidas del mismo usuario (menos de 1 min) se juntan en un
// solo registro: el historial descarta duplicados dentro de ese tiempo.
export const anotarEdicion = async (client, { equipoId, usuarioId, estadoId, texto }) => {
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
    [equipoId, usuarioId, texto, estadoId]
  );
  if (reciente.rows.length > 0) return;
  await client.query(
    `INSERT INTO historial (equipo_id, usuario_id, accion, estado_final_id, comentario)
     VALUES ($1, $2, 'EQUIPO EDITADO', $3, $4)`,
    [equipoId, usuarioId, estadoId, texto]
  );
};
