-- =============================================================
-- Limpieza de registros DUPLICADOS en la tabla historial
-- (causados por hacer clic varias veces en "Enviar" / "Finalizar")
--
-- Se considera duplicado un registro que tiene el mismo equipo,
-- usuario, acción y estado final que otro registro (de id menor)
-- con menos de 2 minutos de diferencia. Se conserva el primero.
--
-- USO: ejecútalo en tu base de datos (pgAdmin / psql / panel de Render).
--   1) Ejecuta primero el PASO 1 para VER qué se borraría.
--   2) Si todo se ve bien, ejecuta el PASO 2.
-- =============================================================

-- PASO 1: Revisar los duplicados (no borra nada)
SELECT h.id, h.equipo_id, h.accion, h.fecha, h.comentario
FROM historial h
WHERE EXISTS (
  SELECT 1
  FROM historial o
  WHERE o.equipo_id = h.equipo_id
    AND o.usuario_id IS NOT DISTINCT FROM h.usuario_id
    AND o.accion = h.accion
    AND o.estado_final_id IS NOT DISTINCT FROM h.estado_final_id
    AND o.id < h.id
    AND o.fecha BETWEEN h.fecha - INTERVAL '2 minutes' AND h.fecha + INTERVAL '2 minutes'
)
ORDER BY h.equipo_id, h.fecha;

-- PASO 2: Borrar los duplicados (deja solo el primer registro)
-- BEGIN;
-- DELETE FROM historial h
-- WHERE EXISTS (
--   SELECT 1
--   FROM historial o
--   WHERE o.equipo_id = h.equipo_id
--     AND o.usuario_id IS NOT DISTINCT FROM h.usuario_id
--     AND o.accion = h.accion
--     AND o.estado_final_id IS NOT DISTINCT FROM h.estado_final_id
--     AND o.id < h.id
--     AND o.fecha BETWEEN h.fecha - INTERVAL '2 minutes' AND h.fecha + INTERVAL '2 minutes'
-- );
-- COMMIT;
