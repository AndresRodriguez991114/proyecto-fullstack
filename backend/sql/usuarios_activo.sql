-- =============================================================
--  Desactivar usuarios en vez de borrarlos
--  Ejecutar UNA vez en Supabase (SQL Editor) ANTES de desplegar
--  el backend nuevo. Es seguro repetirlo: no borra nada y todos
--  los usuarios actuales quedan activos.
-- =============================================================

ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT true;
