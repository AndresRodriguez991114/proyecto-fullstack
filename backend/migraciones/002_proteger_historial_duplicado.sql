-- =============================================================
-- Red de seguridad: impedir registros DUPLICADOS en historial
--
-- El backend ya valida el estado del equipo antes de escribir en el
-- historial. Este trigger es una segunda capa en la base de datos:
-- si llega un registro idéntico a otro del mismo equipo (mismo
-- usuario, acción y estado final) con menos de 60 segundos de
-- diferencia, se descarta en silencio y no se inserta.
--
-- Así no vuelven a aparecer duplicados aunque en el futuro algún
-- endpoint nuevo olvide validar, o el servidor desplegado sea viejo.
--
-- Se aplica sola al arrancar el backend (ver utils/migraciones.js).
-- Es segura en una base donde ya existía el trigger: lo reemplaza igual.
-- =============================================================

CREATE OR REPLACE FUNCTION evitar_historial_duplicado()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Serializa las inserciones del MISMO equipo (hasta el fin de la
  -- transacción), para que dos peticiones simultáneas no se "crucen".
  PERFORM pg_advisory_xact_lock(hashtext('historial'), NEW.equipo_id);

  IF EXISTS (
    SELECT 1
    FROM historial h
    WHERE h.equipo_id = NEW.equipo_id
      AND h.usuario_id IS NOT DISTINCT FROM NEW.usuario_id
      AND h.accion = NEW.accion
      AND h.estado_final_id IS NOT DISTINCT FROM NEW.estado_final_id
      AND h.fecha > COALESCE(NEW.fecha, now()) - INTERVAL '60 seconds'
  ) THEN
    RAISE NOTICE 'Historial duplicado descartado: equipo %, acción %',
      NEW.equipo_id, NEW.accion;
    RETURN NULL; -- no insertar
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_evitar_historial_duplicado ON historial;

CREATE TRIGGER trg_evitar_historial_duplicado
BEFORE INSERT ON historial
FOR EACH ROW
EXECUTE FUNCTION evitar_historial_duplicado();

-- Índice para que la verificación sea rápida aunque crezca la tabla
CREATE INDEX IF NOT EXISTS idx_historial_equipo_fecha
  ON historial (equipo_id, fecha DESC);
