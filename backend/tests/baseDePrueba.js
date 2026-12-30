// Base de datos PostgreSQL en memoria (pg-mem) con el mismo esquema que producción.
// Las pruebas nunca se conectan a la base real.
import { newDb, DataType } from "pg-mem";
import bcrypt from "bcrypt";

export const CLAVE = "clave123";

export function crearBaseDePrueba() {
  const db = newDb();

  // Funciones que pg-mem no trae
  db.public.registerFunction({
    name: "trim", args: [DataType.text], returns: DataType.text,
    implementation: (s) => (s == null ? null : s.trim()),
  });
  db.public.registerFunction({
    name: "translate", args: [DataType.text, DataType.text, DataType.text], returns: DataType.text,
    implementation: (s, de, a) =>
      [...(s ?? "")].map((c) => (de.includes(c) ? a[de.indexOf(c)] ?? "" : c)).join(""),
  });

  // Solo el formato que usa el backend: YYYY-MM-DD
  db.public.registerFunction({
    name: "to_char", args: [DataType.timestamptz, DataType.text], returns: DataType.text,
    implementation: (f) => (f == null ? null : new Date(f).toISOString().slice(0, 10)),
  });

  db.public.none(`
    CREATE TABLE estados (id SERIAL PRIMARY KEY, nombre TEXT);
    CREATE TABLE tipos_de_equipos (id SERIAL PRIMARY KEY, nombre TEXT);
    CREATE TABLE marcas (id SERIAL PRIMARY KEY, nombre TEXT);
    CREATE TABLE modelos (id SERIAL PRIMARY KEY, nombre TEXT,
      marca_id INT REFERENCES marcas(id), tipo_id INT REFERENCES tipos_de_equipos(id));
    CREATE TABLE departamentos (id SERIAL PRIMARY KEY, nombre TEXT);
    CREATE TABLE usuarios (id SERIAL PRIMARY KEY, nombre TEXT, email TEXT UNIQUE, password TEXT,
      rol VARCHAR(20) CHECK (rol IN ('usuario','administrador')), activo BOOLEAN NOT NULL DEFAULT true);
    CREATE TABLE equipos (id SERIAL PRIMARY KEY, serial TEXT NOT NULL,
      tipo_id INT REFERENCES tipos_de_equipos(id), marca_id INT REFERENCES marcas(id),
      modelo_id INT REFERENCES modelos(id), sn VARCHAR(100) NOT NULL UNIQUE,
      fecha_ingreso TIMESTAMPTZ NOT NULL, usuario_asignado INT REFERENCES usuarios(id),
      departamento_id INT REFERENCES departamentos(id), proveedor TEXT, observaciones TEXT,
      estado_id INT REFERENCES estados(id), garantia_hasta DATE);
    CREATE TABLE historial (id SERIAL PRIMARY KEY, equipo_id INT REFERENCES equipos(id),
      usuario_id INT REFERENCES usuarios(id), accion VARCHAR(50), fecha TIMESTAMPTZ DEFAULT NOW(),
      comentario TEXT, estado_final_id INT, acciones TEXT, diagnostico TEXT, tecnico TEXT);
    CREATE TABLE actividad (id SERIAL PRIMARY KEY, usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
      usuario_nombre TEXT, accion TEXT NOT NULL, detalle TEXT, fecha TIMESTAMPTZ NOT NULL DEFAULT NOW());
    CREATE TABLE diademas (id SERIAL PRIMARY KEY, serial TEXT NOT NULL UNIQUE, marca TEXT, modelo TEXT,
      estado VARCHAR(20) NOT NULL DEFAULT 'Buena', departamento_id INT REFERENCES departamentos(id),
      entregado_por TEXT, fecha_recepcion DATE NOT NULL DEFAULT CURRENT_DATE, observaciones TEXT,
      recibido_por INT REFERENCES usuarios(id), creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW());

    INSERT INTO estados (nombre) VALUES ('Activo'),('Mantenimiento'),('Reparacion'),('Retirado'),('Listo para envio');
    INSERT INTO tipos_de_equipos (nombre) VALUES ('Laptop'),('Desktop');
    INSERT INTO marcas (nombre) VALUES ('Dell'),('Lenovo');
    INSERT INTO modelos (nombre, marca_id, tipo_id) VALUES ('P15', 2, 1),('Latitude 5420', 1, 1);
    INSERT INTO departamentos (nombre) VALUES ('Ventas'),('Sistemas');
    INSERT INTO equipos (serial, sn, fecha_ingreso, tipo_id, marca_id, modelo_id, departamento_id, estado_id) VALUES
      ('K100','SN-001',NOW(),1,2,1,1,1),
      ('K101','SN-002',NOW(),1,1,2,2,3),
      ('K102','SN-003',NOW(),2,1,NULL,2,5),
      ('K103','SN-004',NOW(),2,1,NULL,2,5);
    INSERT INTO historial (equipo_id, accion, fecha) VALUES (2,'REPARACIÓN',NOW());
  `);

  const hash = bcrypt.hashSync(CLAVE, 4);
  db.public.none(`INSERT INTO usuarios (nombre, email, password, rol) VALUES
    ('Admin', 'admin@x.com', '${hash}', 'administrador'),
    ('Ana', 'ana@x.com', '${hash}', 'usuario')`);

  const { Pool } = db.adapters.createPg();

  // pg-mem no pone los códigos de error de PostgreSQL que usa el backend
  const conCodigo = (p) =>
    p.catch((err) => {
      if (/violates foreign key/i.test(err.message)) err.code = "23503";
      if (/duplicate key|unique constraint/i.test(err.message)) err.code = "23505";
      throw err;
    });

  // pg-mem no entiende "= ANY($1::int[])" con un arreglo como parámetro:
  // en pruebas se convierte en "IN (1, 2, ...)" (solo enteros, sin riesgo)
  const traducir = (sql, params) => {
    if (typeof sql !== "string") return sql;
    sql = sql.replace(/FOR UPDATE OF \w+/i, "FOR UPDATE");
    if (!Array.isArray(params)) return sql;
    return sql.replace(/=\s*ANY\(\$(\d+)::int\[\]\)/gi, (m, n) => {
      const lista = params[Number(n) - 1];
      if (!Array.isArray(lista)) return m;
      const enteros = lista.map(Number).filter(Number.isInteger);
      return enteros.length ? `IN (${enteros.join(", ")})` : "IN (NULL)";
    });
  };

  // pg-mem tampoco soporta LOCK TABLE: en pruebas se ignora
  // El adaptador no deshace con ROLLBACK: se guarda una foto al empezar y se restaura
  let foto = null;
  const transaccion = (sql) => {
    if (/^\s*BEGIN/i.test(sql)) foto = db.backup();
    if (/^\s*COMMIT/i.test(sql)) foto = null;
    if (/^\s*ROLLBACK/i.test(sql)) {
      foto?.restore();
      foto = null;
    }
  };

  class PoolDePrueba extends Pool {
    query(sql, params, ...rest) {
      return conCodigo(super.query(traducir(sql, params), params, ...rest));
    }
    async connect() {
      const client = await super.connect();
      const original = client.query.bind(client);
      client.query = (sql, ...rest) => {
        if (typeof sql === "string") {
          transaccion(sql);
          if (/^\s*(LOCK TABLE|BEGIN|COMMIT|ROLLBACK)/i.test(sql)) return Promise.resolve({ rows: [] });
        }
        return conCodigo(original(traducir(sql, rest[0]), ...rest));
      };
      return client;
    }
  }

  return { pool: new PoolDePrueba(), db };
}
