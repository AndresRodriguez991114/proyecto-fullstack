-- =============================================================
--  Módulo de Diademas: tabla de diademas recibidas
--  Se aplica sola al arrancar el backend (ver utils/migraciones.js).
--  Es segura en una base donde ya existía: no borra ni modifica nada.
-- =============================================================

CREATE TABLE IF NOT EXISTS diademas (
  id               SERIAL PRIMARY KEY,
  serial           TEXT NOT NULL,
  marca            TEXT,
  modelo           TEXT,
  estado           VARCHAR(20) NOT NULL DEFAULT 'Buena'
                   CHECK (estado IN ('Buena', 'Dañada', 'En reparación', 'Dada de baja')),
  departamento_id  INT REFERENCES departamentos(id),
  entregado_por    TEXT,            -- persona que entregó la diadema
  fecha_recepcion  DATE NOT NULL DEFAULT CURRENT_DATE,
  observaciones    TEXT,
  recibido_por     INT REFERENCES usuarios(id) ON DELETE SET NULL,  -- usuario del sistema que la registró
  creado_en        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Serial único sin importar mayúsculas ni espacios
CREATE UNIQUE INDEX IF NOT EXISTS diademas_serial_unico ON diademas (LOWER(TRIM(serial)));
CREATE INDEX IF NOT EXISTS diademas_fecha_idx ON diademas (fecha_recepcion DESC);
