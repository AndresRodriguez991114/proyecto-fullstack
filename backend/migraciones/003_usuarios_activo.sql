-- =============================================================
--  Desactivar usuarios en vez de borrarlos
--  Se aplica sola al arrancar el backend (ver utils/migraciones.js).
--  Es segura si ya se ejecutó a mano: no borra nada y todos los
--  usuarios actuales quedan activos.
-- =============================================================

ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT true;
