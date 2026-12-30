-- =============================================================
--  - historial.tecnico: quién hizo la reparación o el mantenimiento
--  - equipos.garantia_hasta: último día de garantía
--  - actividad: quién cambió usuarios, catálogos, etc. y cuándo
--  - historial con fechas pasadas: el filtro de duplicados solo mira
--    60 segundos hacia cada lado
--  Se aplica sola al arrancar el backend (ver utils/migraciones.js).
--  No borra ni modifica datos existentes.
-- =============================================================

ALTER TABLE historial ADD COLUMN IF NOT EXISTS tecnico TEXT;
ALTER TABLE equipos ADD COLUMN IF NOT EXISTS garantia_hasta DATE;

CREATE TABLE IF NOT EXISTS actividad (
  id              SERIAL PRIMARY KEY,
  usuario_id      INT REFERENCES usuarios(id) ON DELETE SET NULL,
  usuario_nombre  TEXT,             -- se conserva aunque se elimine el usuario
  accion          TEXT NOT NULL,
  detalle         TEXT,
  fecha           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Antes se comparaba con CUALQUIER registro posterior, así que una reparación
-- con fecha pasada se descartaba si había otra igual más reciente.
CREATE OR REPLACE FUNCTION evitar_historial_duplicado()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('historial'), NEW.equipo_id);

  IF EXISTS (
    SELECT 1
    FROM historial h
    WHERE h.equipo_id = NEW.equipo_id
      AND h.usuario_id IS NOT DISTINCT FROM NEW.usuario_id
      AND h.accion = NEW.accion
      AND h.estado_final_id IS NOT DISTINCT FROM NEW.estado_final_id
      AND h.fecha > COALESCE(NEW.fecha, now()) - INTERVAL '60 seconds'
      AND h.fecha < COALESCE(NEW.fecha, now()) + INTERVAL '60 seconds'
  ) THEN
    RAISE NOTICE 'Historial duplicado descartado: equipo %, acción %',
      NEW.equipo_id, NEW.accion;
    RETURN NULL; -- no insertar
  END IF;

  RETURN NEW;
END;
$$;
