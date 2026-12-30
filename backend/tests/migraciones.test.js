// Pruebas del aplicador de migraciones con una base en memoria
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { newDb, DataType } from "pg-mem";
import { aplicarMigraciones, CARPETA_MIGRACIONES } from "../utils/migraciones.js";

const crearPool = () => {
  // noAstCoverageCheck: pg-mem no soporta "CREATE TABLE IF NOT EXISTS" sobre una tabla que ya existe
  const db = newDb({ noAstCoverageCheck: true });
  // pg-mem no trae el candado de PostgreSQL: aquí no hace falta
  db.public.registerFunction({
    name: "pg_advisory_xact_lock", args: [DataType.integer], returns: DataType.text,
    implementation: () => "", impure: true,
  });
  const { Pool } = db.adapters.createPg();
  return new Pool();
};

const carpetaTemporal = async (archivos) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "migraciones-"));
  for (const [nombre, sql] of Object.entries(archivos)) {
    await fs.writeFile(path.join(dir, nombre), sql);
  }
  return dir;
};

const nombresTablas = async (pool) =>
  (await pool.query("SELECT table_name FROM information_schema.tables")).rows.map((r) => r.table_name);

test("aplica cada migración una sola vez, en orden", async () => {
  const pool = crearPool();
  const carpeta = await carpetaTemporal({
    "002_b.sql": "ALTER TABLE a ADD COLUMN extra TEXT;",
    "001_a.sql": "CREATE TABLE a (id INT); CREATE TABLE a2 (id INT);",
    "notas.txt": "no es SQL",
  });
  const log = () => {};

  assert.deepEqual(await aplicarMigraciones(pool, { carpeta, log }), ["001_a.sql", "002_b.sql"]);
  assert.ok((await nombresTablas(pool)).includes("a2"), "ejecuta varias sentencias por archivo");
  await pool.query("INSERT INTO a (id, extra) VALUES (1, 'x')");

  // Segunda vez: nada pendiente (si se repitiera, el ALTER fallaría)
  assert.deepEqual(await aplicarMigraciones(pool, { carpeta, log }), []);

  // Una nueva: solo se aplica esa
  await fs.writeFile(path.join(carpeta, "003_c.sql"), "CREATE TABLE c (id INT);");
  assert.deepEqual(await aplicarMigraciones(pool, { carpeta, log }), ["003_c.sql"]);

  await fs.rm(carpeta, { recursive: true });
});

test("si una migración falla, se detiene, avisa cuál fue y no la anota", async () => {
  const pool = crearPool();
  const carpeta = await carpetaTemporal({
    "001_ok.sql": "CREATE TABLE ok (id INT);",
    "002_mala.sql": "ESTO NO ES SQL;",
    "003_despues.sql": "CREATE TABLE despues (id INT);",
  });

  await assert.rejects(aplicarMigraciones(pool, { carpeta, log: () => {} }), /002_mala\.sql/);

  const anotadas = (await pool.query("SELECT nombre FROM migraciones_aplicadas")).rows.map((r) => r.nombre);
  assert.deepEqual(anotadas, ["001_ok.sql"]);
  assert.ok(!(await nombresTablas(pool)).includes("despues"), "no sigue con las siguientes");

  await fs.rm(carpeta, { recursive: true });
});

test("las migraciones del proyecto tienen nombres numerados", async () => {
  const archivos = (await fs.readdir(CARPETA_MIGRACIONES)).filter((f) => f.endsWith(".sql"));
  assert.ok(archivos.length > 0);
  for (const f of archivos) assert.match(f, /^\d{3}_[a-z0-9_]+\.sql$/, f);
  const numeros = archivos.map((f) => f.slice(0, 3));
  assert.equal(new Set(numeros).size, numeros.length, "no puede haber dos con el mismo número");
});
