import express from "express";
import pg from "pg";
import cors from "cors";
import dotenv from "dotenv";
import dns from "dns";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { auth } from "./middleware/auth.js";
import reportesRoutes from "./routes/reportes.routes.js";


dotenv.config();

// --- VARIABLES DE ENTORNO OBLIGATORIAS ---
// Si falta alguna, el servidor NO arranca y lo dice en los logs.
// (En Render, un despliegue que no arranca no reemplaza al que ya funciona.)
const VARIABLES_OBLIGATORIAS = ["DB_HOST", "DB_USER", "DB_PASS", "DB_NAME", "JWT_SECRET"];
const faltantes = VARIABLES_OBLIGATORIAS.filter((v) => !process.env[v]?.trim());

if (faltantes.length > 0) {
  console.error(
    `❌ Faltan variables de entorno obligatorias: ${faltantes.join(", ")}\n` +
    "   Configúralas en el panel del hosting (Render → Environment) " +
    "o en backend/.env en local (ver backend/.env.example)."
  );
  process.exit(1);
}

// Duración del token: si no está configurada, 8 horas
const JWT_EXPIRES = process.env.JWT_EXPIRES?.trim() || "8h";
if (!process.env.JWT_EXPIRES?.trim()) {
  console.warn('⚠️  JWT_EXPIRES no está configurada: se usa "8h" por defecto.');
}

// --- FORZAR IPv4 ---
dns.setDefaultResultOrder("ipv4first");

const { Pool } = pg;
const allowedOrigins = (
  process.env.ALLOWED_ORIGINS ||
  "http://localhost:3000,http://localhost:3001,http://127.0.0.1:3000,http://192.168.174.1:3000,http://192.168.174.1:3001,https://proyecto-fullstack-nfai.onrender.com,https://inventory-cloud.vercel.app"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const normalizeOrigin = (origin) => {
  if (!origin) return "";
  try {
    return new URL(origin).origin;
  } catch {
    return origin;
  }
};

const isAllowedOrigin = (origin) => {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return true;

  if (allowedOrigins.includes(normalized)) return true;

  const vercelPattern = /^https:\/\/.*\.vercel\.app$/i;
  const netlifyPattern = /^https:\/\/.*\.netlify\.app$/i;
  const privateNetworkPattern = /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(?::\d+)?$/i;

  return vercelPattern.test(normalized) || netlifyPattern.test(normalized) || privateNetworkPattern.test(normalized);
};

// --- CONEXIÓN A POSTGRES ---
const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
  ssl: { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 20000,
  connectionTimeoutMillis: 8000,
  statement_timeout: 10000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 1000
});

pool.on("error", (err) => {
  console.error("❌ Error inesperado del pool de PostgreSQL:", err.message);
});

const app = express();
app.disable("x-powered-by");
app.use(
  cors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Origin not allowed by CORS"));
      }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
  })
);
app.use(express.json({ limit: "1mb" }));
app.use("/api/reportes", reportesRoutes);


// -------------------------------------------------------------
//              🟢 HEALTH CHECK (SIN AUTENTICACIÓN)
// -------------------------------------------------------------
// Commit desplegado (lo inyecta el hosting). Sirve para comprobar que el
// servidor en línea tiene la última versión del código.
const VERSION = (
  process.env.RENDER_GIT_COMMIT ||
  process.env.RAILWAY_GIT_COMMIT_SHA ||
  process.env.VERCEL_GIT_COMMIT_SHA ||
  process.env.GIT_COMMIT ||
  "local"
).slice(0, 7);

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.status(200).json({ ok: true, db: "connected", version: VERSION });
  } catch (err) {
    res.status(503).json({ ok: false, db: "disconnected", version: VERSION, error: err.message });
  }
});

app.get("/api/db-check", async (req, res) => {
  try {
    const r = await pool.query("SELECT NOW()");
    res.json({ status: "ok", time: r.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//                🟢      LOGIN (LIBRE)
// -------------------------------------------------------------
app.post("/api/usuarios/login", async (req, res) => {
  try {
    const email = req.body.email.trim().toLowerCase();
    const password = req.body.password;

    const result = await pool.query(
      "SELECT id, nombre, email, rol, password FROM usuarios WHERE email = $1",
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ message: "Upss!! Credenciales incorrectas" });
    }

    const user = result.rows[0];

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return res.status(401).json({ message: "Upss!! Credenciales incorrectas" });
    }

    // 🟢 GENERAR TOKEN JWT
    const token = jwt.sign(
      {
        id: user.id,
        nombre: user.nombre,
        email: user.email,
        rol: user.rol
      },
      process.env.JWT_SECRET,
      { expiresIn: JWT_EXPIRES }
    );

    res.json({
      message: "Login exitoso",
      token,
      user: {
        id: user.id,
        nombre: user.nombre,
        email: user.email,
        rol: user.rol
      }
    });

  } catch (err) {
    // Queda en los logs del hosting; al cliente no se le exponen detalles internos
    console.error("❌ Error en login:", err);
    res.status(500).json({ error: "No se pudo iniciar sesión. Intenta de nuevo en unos minutos." });
  }
});


// -------------------------------------------------------------
//                🟢      CREAR USUARIO (LIBRE)
// -------------------------------------------------------------
app.post("/api/usuarios", async (req, res) => {
  try {
    const nombre = req.body.nombre;
    const email = req.body.email.trim().toLowerCase();
    const password = req.body.password;
    const rol = req.body.rol || "usuario";

    const hashed = await bcrypt.hash(password, 10);

    await pool.query(
      "INSERT INTO usuarios (nombre, email, password, rol) VALUES ($1,$2,$3,$4)",
      [nombre, email, hashed, rol]
    );

    res.json({ msg: "Usuario creado" });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 LISTAR ESTADOS (PROTEGIDO)
// -------------------------------------------------------------
app.get("/api/estados", auth, async (req, res) => {
  try {
    const r = await pool.query(
      "SELECT id, nombre FROM estados ORDER BY id ASC"
    );
    res.json(r.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// -------------------------------------------------------------
//     🟢 LISTAR EQUIPOS (PROTEGIDO)
// -------------------------------------------------------------
app.get("/api/equipos", auth, async (req, res) => {
  try {
    const query = `
      SELECT 
        e.id,
        e.serial,
        e.sn,
        e.fecha_ingreso,
        e.proveedor,
        e.observaciones,

        -- IDs (IMPORTANTES PARA EDITAR)
        e.tipo_id,
        e.marca_id,
        e.modelo_id,
        e.departamento_id,
        e.usuario_asignado AS usuario_id,
        e.estado_id,

        -- Nombres para mostrar
        t.nombre  AS tipo,
        m.nombre  AS marca,
        mo.nombre AS modelo,
        d.nombre  AS departamento,
        es.nombre AS estado,

        u.nombre AS usuario_nombre,
        u.email  AS usuario_email

      FROM equipos e
      LEFT JOIN tipos_de_equipos t ON e.tipo_id = t.id
      LEFT JOIN marcas m ON e.marca_id = m.id
      LEFT JOIN modelos mo ON e.modelo_id = mo.id
      LEFT JOIN departamentos d ON e.departamento_id = d.id
      LEFT JOIN usuarios u ON e.usuario_asignado = u.id
      LEFT JOIN estados es ON e.estado_id = es.id
      ORDER BY e.id ASC;
    `;

    const result = await pool.query(query);
    res.json(result.rows);

  } catch (err) {
  console.error("❌ ERROR SQL:", err); 
  res.status(500).json({ 
    error: err.message,
    detail: err.detail,
    hint: err.hint 
  });
}
});

// -------------------------------------------------------------
// 🟢 BUSCAR EQUIPO POR SERIAL O S/N (PROTEGIDO)
// -------------------------------------------------------------
app.get("/api/equipos/buscar/:valor", auth, async (req, res) => {
  try {
    const { valor } = req.params;

    const query = `
      SELECT 
        e.id,
        e.serial,
        e.sn,
        e.estado_id,
        es.nombre AS estado,
        e.fecha_ingreso,
        e.proveedor,
        e.observaciones,

        -- IDs
        e.tipo_id,
        e.marca_id,
        e.modelo_id,
        e.departamento_id,
        e.usuario_asignado AS usuario_id,

        -- Nombres
        t.nombre AS tipo,
        m.nombre AS marca,
        mo.nombre AS modelo,
        d.nombre AS departamento,

        u.nombre AS usuario_nombre,
        u.email AS usuario_email

      FROM equipos e
      LEFT JOIN tipos_de_equipos t ON e.tipo_id = t.id
      LEFT JOIN marcas m ON e.marca_id = m.id
      LEFT JOIN modelos mo ON e.modelo_id = mo.id
      LEFT JOIN estados es ON e.estado_id = es.id
      LEFT JOIN departamentos d ON e.departamento_id = d.id
      LEFT JOIN usuarios u ON e.usuario_asignado = u.id
      WHERE e.serial ILIKE $1 OR e.sn ILIKE $1
      LIMIT 1;
    `;

    const result = await pool.query(query, [`%${valor}%`]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Equipo no encontrado" });
    }

    res.json(result.rows[0]);

  } catch (err) {
    console.error("❌ Error buscando equipo:", err);
    res.status(500).json({ error: "Error buscando equipo" });
  }
});


// -------------------------------------------------------------
//     🟢 CREAR EQUIPO (PROTEGIDO)
// -------------------------------------------------------------
app.post("/api/equipos", auth, async (req, res) => {
  try {
    const {
      serial,
      sn,
      estado_id,
      fecha_ingreso,   
      tipo_id,
      marca_id,
      modelo_id,
      departamento_id,
      usuario_asignado,
      proveedor,
      observaciones  
    } = req.body;

    // VALIDACIONES BÁSICAS
    if (!serial || !sn || !estado_id) {
      return res.status(400).json({
        error: "serial, sn y estado son obligatorios"
      });
    }

    // Insertar en base de datos
    const query = `
      INSERT INTO equipos 
        (serial, sn, estado_id, fecha_ingreso, tipo_id, marca_id, modelo_id, departamento_id, usuario_asignado, proveedor , observaciones)
      VALUES 
        ($1,$2,$3,COALESCE($4, CURRENT_DATE),$5,$6,$7,$8,$9,$10,$11)
      RETURNING *;
    `;

    const values = [
      serial,
      sn,
      estado_id,
      fecha_ingreso || null,
      tipo_id || null,
      marca_id || null,
      modelo_id || null,
      departamento_id || null,
      usuario_asignado || null,
      proveedor || null,
      observaciones || null
    ];

    const result = await pool.query(query, values);

    res.json({
      msg: "Equipo creado correctamente",
      equipo: result.rows[0]
    });

  } catch (err) {
    console.error("❌ ERROR SQL AL CREAR EQUIPO:", err.message, err.detail, err.hint);

    // Manejo de errores comunes (duplicado de SN)
    if (err.code === "23505") {
      return res.status(409).json({
        error: "El SN ya está registrado (constraint equipos_serial_key)"
      });
    }

    res.status(500).json({
      error: err.message,
      detail: err.detail,
      hint: err.hint
    });
  }
});

// -------------------------------------------------------------
//     🟢 ACTUALIZAR EQUIPO (PROTEGIDO)
// -------------------------------------------------------------

app.put("/api/equipos/:id", auth, async (req, res) => {
  try {
    const { id } = req.params;
    const {
      serial,
      sn,
      estado_id,
      fecha_ingreso,
      tipo_id,
      marca_id,
      modelo_id,
      departamento_id,
      usuario_asignado,
      proveedor,
      observaciones
    } = req.body;

    const query = `
      UPDATE equipos
      SET serial = $1,
          sn = $2,
          estado_id = $3,
          fecha_ingreso = $4,
          tipo_id = $5,
          marca_id = $6,
          modelo_id = $7,
          departamento_id = $8,
          usuario_asignado = $9,
          proveedor = $10,
          observaciones = $11
      WHERE id = $12
      RETURNING *;
    `;

    const values = [
      serial,
      sn,
      estado_id,
      fecha_ingreso || null,
      tipo_id || null,
      marca_id || null,
      modelo_id || null,
      departamento_id || null,
      usuario_asignado || null,
      proveedor || null,
      observaciones || null,
      id
    ];

    const result = await pool.query(query, values);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Equipo no encontrado" });
    }

    res.json({
      msg: "Equipo actualizado correctamente",
      equipo: result.rows[0]
    });

  } catch (err) {
    console.error("❌ ERROR SQL AL ACTUALIZAR EQUIPO:", err);
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 ELIMINAR EQUIPO (PROTEGIDO)
// -------------------------------------------------------------

app.delete("/api/equipos/:id", auth, async (req, res) => {
  const { id } = req.params;

  const result = await pool.query(
    "DELETE FROM equipos WHERE id = $1 RETURNING *",
    [id]
  );

  if (result.rowCount === 0) {
    return res.status(404).json({ error: "Equipo no encontrado" });
  }

  res.json({ msg: "Equipo eliminado correctamente" });
});

// -------------------------------------------------------------
//     🟢 LISTAR USUARIOS (PROTEGIDO)
// -------------------------------------------------------------
app.get("/api/usuarios", auth, async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, nombre, email, rol FROM usuarios ORDER BY id ASC"
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 ACTUALIZAR USUARIO (PROTEGIDO)
// -------------------------------------------------------------
app.put("/api/usuarios/:id", auth, async (req, res) => {
  try {
    const { id } = req.params;
    const { nombre, email, rol, password } = req.body;

    let query = "";
    let values = [];

    // Si viene contraseña → se actualiza con hash
    if (password && password.trim() !== "") {
      const hashed = await bcrypt.hash(password, 10);

      query = `
        UPDATE usuarios 
        SET nombre = $1, email = $2, rol = $3, password = $4
        WHERE id = $5
      `;
      values = [nombre, email.toLowerCase(), rol, hashed, id];
    } else {
      // Si NO viene contraseña → no se toca la password
      query = `
        UPDATE usuarios 
        SET nombre = $1, email = $2, rol = $3
        WHERE id = $4
      `;
      values = [nombre, email.toLowerCase(), rol, id];
    }

    await pool.query(query, values);

    res.json({ msg: "Usuario actualizado correctamente" });

  } catch (err) {
    console.error("❌ Error actualizando usuario:", err);
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 ELIMINAR USUARIO (PROTEGIDO)
// -------------------------------------------------------------
app.delete("/api/usuarios/:id", auth, async (req, res) => {
  try {
    const { id } = req.params;

    // Verificar si el usuario existe
    const check = await pool.query(
      "SELECT id, rol FROM usuarios WHERE id = $1",
      [id]
    );

    if (check.rows.length === 0) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }

    const user = check.rows[0];

    // Prohibir borrar administradores
    if (user.rol === "administrador") {
      return res.status(403).json({ error: "No puedes eliminar un administrador" });
    }

    // Eliminar
    await pool.query("DELETE FROM usuarios WHERE id = $1", [id]);

    res.json({ msg: "Usuario eliminado correctamente" });

  } catch (err) {
    console.error("❌ ERROR SQL AL ELIMINAR:", err.message, err.detail, err.hint);
    res.status(500).json({
      error: err.message,
      detail: err.detail,
      hint: err.hint
    });
  }
});


// -------------------------------------------------------------
//     🟢 LISTAR TIPOS
// -------------------------------------------------------------
app.get("/api/tipos", auth, async (req, res) => {
  try {
    const r = await pool.query("SELECT id, nombre FROM tipos_de_equipos ORDER BY id ASC");
    res.json(r.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 LISTAR MARCAS
// -------------------------------------------------------------
app.get("/api/marcas", auth, async (req, res) => {
  try {
    const r = await pool.query("SELECT id, nombre FROM marcas ORDER BY id ASC");
    res.json(r.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 CREAR MARCA
// -------------------------------------------------------------
app.post("/api/marcas", auth, async (req, res) => {
  try {
    const nombre = (req.body.nombre || "").trim();

    if (!nombre) {
      return res.status(400).json({ error: "El nombre de la marca es obligatorio" });
    }

    const existe = await pool.query(
      "SELECT id FROM marcas WHERE LOWER(nombre) = LOWER($1)",
      [nombre]
    );

    if (existe.rows.length > 0) {
      return res.status(409).json({ error: "Ya existe una marca con ese nombre" });
    }

    const result = await pool.query(
      "INSERT INTO marcas (nombre) VALUES ($1) RETURNING *",
      [nombre]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("❌ Error creando marca:", err);
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 ACTUALIZAR MARCA
// -------------------------------------------------------------
app.put("/api/marcas/:id", auth, async (req, res) => {
  try {
    const { id } = req.params;
    const nombre = (req.body.nombre || "").trim();

    if (!nombre) {
      return res.status(400).json({ error: "El nombre de la marca es obligatorio" });
    }

    const existe = await pool.query(
      "SELECT id FROM marcas WHERE LOWER(nombre) = LOWER($1) AND id != $2",
      [nombre, id]
    );

    if (existe.rows.length > 0) {
      return res.status(409).json({ error: "Ya existe una marca con ese nombre" });
    }

    const result = await pool.query(
      "UPDATE marcas SET nombre = $1 WHERE id = $2 RETURNING *",
      [nombre, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Marca no encontrada" });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error("❌ Error actualizando marca:", err);
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 ELIMINAR MARCA
// -------------------------------------------------------------
app.delete("/api/marcas/:id", auth, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      "DELETE FROM marcas WHERE id = $1 RETURNING *",
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Marca no encontrada" });
    }

    res.json({ msg: "Marca eliminada correctamente" });
  } catch (err) {
    console.error("❌ Error eliminando marca:", err);
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 LISTAR MODELOS
// -------------------------------------------------------------
app.get("/api/modelos", auth, async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT
        mo.id,
        mo.nombre,
        mo.marca_id,
        ma.nombre AS marca,
        mo.tipo_id,
        te.nombre AS tipo
      FROM modelos mo
      LEFT JOIN marcas ma ON mo.marca_id = ma.id
      LEFT JOIN tipos_de_equipos te ON mo.tipo_id = te.id
      ORDER BY mo.nombre ASC
    `);

    res.json(r.rows);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 CREAR MODELO
// -------------------------------------------------------------
app.post("/api/modelos", auth, async (req, res) => {
  try {
    const nombre = (req.body.nombre || "").trim();
    const marca_id = req.body.marca_id;
    const tipo_id = req.body.tipo_id;

    if (!nombre) {
      return res.status(400).json({ error: "El nombre del modelo es obligatorio" });
    }

    if (!marca_id) {
      return res.status(400).json({ error: "Debe seleccionar una marca" });
    }

    const existe = await pool.query(
      "SELECT id FROM modelos WHERE LOWER(nombre) = LOWER($1) AND marca_id = $2",
      [nombre, marca_id]
    );

    if (existe.rows.length > 0) {
      return res.status(409).json({ error: "Ya existe un modelo con ese nombre para esa marca" });
    }

    const result = await pool.query(
      "INSERT INTO modelos (nombre, marca_id, tipo_id) VALUES ($1, $2, $3) RETURNING *",
      [nombre, marca_id, tipo_id || null]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("❌ Error creando modelo:", err);
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 ACTUALIZAR MODELO
// -------------------------------------------------------------
app.put("/api/modelos/:id", auth, async (req, res) => {
  try {
    const { id } = req.params;
    const nombre = (req.body.nombre || "").trim();
    const marca_id = req.body.marca_id;
    const tipo_id = req.body.tipo_id;

    if (!nombre) {
      return res.status(400).json({ error: "El nombre del modelo es obligatorio" });
    }

    if (!marca_id) {
      return res.status(400).json({ error: "Debe seleccionar una marca" });
    }

    const existe = await pool.query(
      "SELECT id FROM modelos WHERE LOWER(nombre) = LOWER($1) AND marca_id = $2 AND id != $3",
      [nombre, marca_id, id]
    );

    if (existe.rows.length > 0) {
      return res.status(409).json({ error: "Ya existe un modelo con ese nombre para esa marca" });
    }

    const result = await pool.query(
      "UPDATE modelos SET nombre = $1, marca_id = $2, tipo_id = $3 WHERE id = $4 RETURNING *",
      [nombre, marca_id, tipo_id || null, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Modelo no encontrado" });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error("❌ Error actualizando modelo:", err);
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 ELIMINAR MODELO
// -------------------------------------------------------------
app.delete("/api/modelos/:id", auth, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      "DELETE FROM modelos WHERE id = $1 RETURNING *",
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Modelo no encontrado" });
    }

    res.json({ msg: "Modelo eliminado correctamente" });
  } catch (err) {
    console.error("❌ Error eliminando modelo:", err);
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 LISTAR DEPARTAMENTOS
// -------------------------------------------------------------
app.get("/api/departamentos", auth, async (req, res) => {
  try {
    const r = await pool.query("SELECT id, nombre FROM departamentos ORDER BY id ASC");
    res.json(r.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 CREAR DEPARTAMENTO
// -------------------------------------------------------------
app.post("/api/departamentos", auth, async (req, res) => {
  try {
    const nombre = (req.body.nombre || "").trim();

    if (!nombre) {
      return res.status(400).json({ error: "El nombre del departamento es obligatorio" });
    }

    const existe = await pool.query(
      "SELECT id FROM departamentos WHERE LOWER(nombre) = LOWER($1)",
      [nombre]
    );

    if (existe.rows.length > 0) {
      return res.status(409).json({ error: "Ya existe un departamento con ese nombre" });
    }

    const result = await pool.query(
      "INSERT INTO departamentos (nombre) VALUES ($1) RETURNING *",
      [nombre]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("❌ Error creando departamento:", err);
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 ACTUALIZAR DEPARTAMENTO
// -------------------------------------------------------------
app.put("/api/departamentos/:id", auth, async (req, res) => {
  try {
    const { id } = req.params;
    const nombre = (req.body.nombre || "").trim();

    if (!nombre) {
      return res.status(400).json({ error: "El nombre del departamento es obligatorio" });
    }

    const existe = await pool.query(
      "SELECT id FROM departamentos WHERE LOWER(nombre) = LOWER($1) AND id != $2",
      [nombre, id]
    );

    if (existe.rows.length > 0) {
      return res.status(409).json({ error: "Ya existe un departamento con ese nombre" });
    }

    const result = await pool.query(
      "UPDATE departamentos SET nombre = $1 WHERE id = $2 RETURNING *",
      [nombre, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Departamento no encontrado" });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error("❌ Error actualizando departamento:", err);
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//     🟢 ELIMINAR DEPARTAMENTO
// -------------------------------------------------------------
app.delete("/api/departamentos/:id", auth, async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      "DELETE FROM departamentos WHERE id = $1 RETURNING *",
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Departamento no encontrado" });
    }

    res.json({ msg: "Departamento eliminado correctamente" });
  } catch (err) {
    console.error("❌ Error eliminando departamento:", err);
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 🟢 REGISTRAR REPARACIÓN / MANTENIMIENTO (HISTORIAL)
// -------------------------------------------------------------
app.post("/api/reparaciones", auth, async (req, res) => {
  const {
    equipoId,
    estadoFinalId,
    tipo,
    acciones,
    diagnostico,
    comentario
  } = req.body;

  if (!equipoId || !estadoFinalId) {
    return res.status(400).json({
      error: "equipoId y estadoFinalId son obligatorios"
    });
  }

  // Cliente dedicado: la transacción debe ir por la MISMA conexión
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1️⃣ Bloquear la fila del equipo: si llegan dos peticiones iguales
    //    (doble clic), la segunda espera a que termine la primera.
    const actual = await client.query(
      "SELECT estado_id FROM equipos WHERE id = $1 FOR UPDATE",
      [equipoId]
    );

    if (actual.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Equipo no encontrado" });
    }

    // 2️⃣ Si ya está en ese estado, no se registra de nuevo (evita duplicados)
    if (Number(actual.rows[0].estado_id) === Number(estadoFinalId)) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: "El equipo ya se encuentra en ese estado"
      });
    }

    // 3️⃣ Guardar en historial
    await client.query(
      `INSERT INTO historial
        (equipo_id, usuario_id, accion, comentario, estado_final_id, acciones, diagnostico)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        equipoId,
        req.user.id,
        (tipo || "REPARACIÓN").toUpperCase(),
        comentario || null,
        estadoFinalId,
        acciones || null,
        diagnostico || null
      ]
    );

    // 4️⃣ Actualizar estado actual del equipo
    await client.query(
      "UPDATE equipos SET estado_id = $1 WHERE id = $2",
      [estadoFinalId, equipoId]
    );

    await client.query("COMMIT");
    res.json({ msg: "Reparación registrada correctamente" });

  } catch (err) {
    await client.query("ROLLBACK");
    console.error("❌ Error creando reparación:", err);
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// -------------------------------------------------------------
// 🟢 LISTAR EQUIPOS EN REPARACIÓN O MANTENIMIENTO
// -------------------------------------------------------------
app.get("/api/equipos/en-proceso", auth, async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT 
        e.id,
        e.serial,
        e.sn,
        te.nombre AS tipo,
        ma.nombre AS marca,
        mo.nombre AS modelo,
        es.nombre AS estado
      FROM equipos e
      JOIN estados es ON e.estado_id = es.id
      LEFT JOIN tipos_de_equipos te ON e.tipo_id = te.id
      LEFT JOIN marcas ma ON e.marca_id = ma.id
      LEFT JOIN modelos mo ON e.modelo_id = mo.id
      WHERE es.nombre IN ('Reparacion', 'Mantenimiento')
      ORDER BY e.id DESC
    `);

    res.json(r.rows);
  } catch (err) {
    console.error("❌ Error en /equipos/en-proceso:", err);
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// 🟢 CERRAR REPARACIÓN / MANTENIMIENTO
// -------------------------------------------------------------
app.put("/api/equipos/:id/cerrar", auth, async (req, res) => {
  const { id } = req.params;
  const { acciones, diagnostico, comentario, tipo  } = req.body;
  const usuario_id = req.user.id;

  // Cliente dedicado: la transacción debe ir por la MISMA conexión
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1️⃣ Obtener estado actual ANTES de cambiarlo (y bloquear la fila)
    const estadoActual = await client.query(`
      SELECT es.nombre, es.id
      FROM equipos e
      JOIN estados es ON e.estado_id = es.id
      WHERE e.id = $1
      FOR UPDATE OF e
    `, [id]);

    if (estadoActual.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Equipo no encontrado" });
    }

    const tipo = estadoActual.rows[0].nombre; // Reparacion | Mantenimiento

    // Si ya se cerró (doble clic / reintento), no se registra otra vez
    if (!["Reparacion", "Mantenimiento"].includes(tipo)) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: "El equipo ya no está en reparación ni mantenimiento"
      });
    }

    // 2️⃣ Cambiar estado a Listo para envio
    const equipoResult = await client.query(`
      UPDATE equipos
      SET estado_id = 5
      WHERE id = $1
      RETURNING *;
    `, [id]);
    const equipo = equipoResult.rows[0];

    // 3️⃣ Registrar historial
    await client.query(`
      INSERT INTO historial (
        equipo_id,
        usuario_id,
        accion,
        acciones,
        diagnostico,
        comentario,
        estado_final_id
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `, [
      id,
      usuario_id,
      `FIN ${tipo.toUpperCase()}`,
      acciones || null,
      diagnostico || null,
      comentario || `${tipo.toUpperCase()} finalizado`,
      equipo.estado_id
    ]);

    await client.query("COMMIT");

    res.json({
      msg: `${tipo} finalizada correctamente`,
      equipo
    });

  } catch (err) {
    await client.query("ROLLBACK");
    console.error("❌ ERROR CERRANDO EQUIPO:", err);
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// -------------------------------------------------------------
// 🟢 LISTAR EQUIPOS PARA ENVIO
// -------------------------------------------------------------
app.get("/api/equipos/listos-envio", auth, async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT 
        e.id,
        e.serial,
        e.sn,

        te.nombre AS tipo,
        ma.nombre AS marca,
        mo.nombre AS modelo,
        es.nombre AS estado,

        -- 👇 NUEVOS CAMPOS
        d.nombre AS departamento,
        u.nombre AS usuario_nombre

      FROM equipos e
      JOIN estados es ON e.estado_id = es.id

      LEFT JOIN tipos_de_equipos te ON e.tipo_id = te.id
      LEFT JOIN marcas ma ON e.marca_id = ma.id
      LEFT JOIN modelos mo ON e.modelo_id = mo.id

      -- 👇 ESTOS SON CLAVE (igual que en /equipos)
      LEFT JOIN departamentos d ON e.departamento_id = d.id
      LEFT JOIN usuarios u ON e.usuario_asignado = u.id

      WHERE e.estado_id = 5
      ORDER BY e.id DESC
    `);

    res.json(r.rows);

  } catch (err) {
    console.error("❌ Error en /equipos/listos-envio:", err);

    res.status(500).json({
      error: err.message,
      detail: err.detail,
      hint: err.hint
    });
  }
});

// -------------------------------------------------------------
// 🟢 ENVÍO MASIVO (todos los equipos en una sola petición)
// -------------------------------------------------------------
app.put("/api/equipos/enviar-masivo", auth, async (req, res) => {
  const { ids, comentario } = req.body;
  const usuario_id = req.user.id;

  // Validar y normalizar ids (enteros únicos)
  const idsLimpios = Array.isArray(ids)
    ? [...new Set(ids.map(Number).filter(n => Number.isInteger(n) && n > 0))]
    : [];

  if (idsLimpios.length === 0) {
    return res.status(400).json({ error: "No hay equipos seleccionados" });
  }

  // Cliente dedicado: la transacción debe ir por la MISMA conexión
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1️⃣ Pasar a Activo (1) solo los que están "Listos para envío" (5)
    const actualizados = await client.query(`
      UPDATE equipos
      SET estado_id = 1
      WHERE id = ANY($1::int[])
        AND estado_id = 5
      RETURNING id, estado_id;
    `, [idsLimpios]);

    const enviados = actualizados.rows.map(r => r.id);

    // 2️⃣ Historial de todos en un solo INSERT
    if (enviados.length > 0) {
      await client.query(`
        INSERT INTO historial (
          equipo_id,
          usuario_id,
          accion,
          comentario,
          estado_final_id
        )
        SELECT eq_id, $2, $3, $4, 1
        FROM unnest($1::int[]) AS eq_id
      `, [
        enviados,
        usuario_id,
        "ENVÍO MASIVO",
        comentario || "Envío masivo realizado"
      ]);
    }

    await client.query("COMMIT");

    // Los que no se actualizaron: no existen o no estaban listos para envío
    const omitidos = idsLimpios.filter(id => !enviados.includes(id));

    res.json({
      msg: `Se enviaron ${enviados.length} de ${idsLimpios.length} equipos`,
      enviados,
      omitidos
    });

  } catch (err) {
    await client.query("ROLLBACK");
    console.error("❌ Error envío masivo:", err);
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// -------------------------------------------------------------
// 🟢 CERRAR EQUIPO PARA ENVÍO
// -------------------------------------------------------------
app.put("/api/equipos/:id/enviar", auth, async (req, res) => {
  const { id } = req.params;
  const { comentario } = req.body; // opcional
  const usuario_id = req.user.id;

  // Cliente dedicado: la transacción debe ir por la MISMA conexión
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1️⃣ Obtener estado actual ANTES de cambiarlo (y bloquear la fila)
    const estadoActual = await client.query(`
      SELECT es.nombre, es.id
      FROM equipos e
      JOIN estados es ON e.estado_id = es.id
      WHERE e.id = $1
      FOR UPDATE OF e
    `, [id]);

    if (estadoActual.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Equipo no encontrado" });
    }

    // Solo se envía si sigue "Listo para envío" (5). Si ya se envió
    // (doble clic / reintento), no se registra otra vez en el historial.
    if (Number(estadoActual.rows[0].id) !== 5) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: "El equipo ya fue enviado o no está listo para envío"
      });
    }

    // 2️⃣ Cambiar estado a Activo (id = 1)
    const equipoResult = await client.query(`
      UPDATE equipos
      SET estado_id = 1
      WHERE id = $1
      RETURNING *;
    `, [id]);
    const equipo = equipoResult.rows[0];

    // 3️⃣ Registrar historial
    await client.query(`
      INSERT INTO historial (
        equipo_id,
        usuario_id,
        accion,
        comentario,
        estado_final_id
      )
      VALUES ($1, $2, $3, $4, $5)
    `, [
      id,
      usuario_id,
      `ENVÍO FINALIZADO`,
      comentario || "Equipo enviado y activado",
      equipo.estado_id
    ]);

    await client.query("COMMIT");

    res.json({
      msg: `Equipo enviado y activado correctamente`,
      equipo
    });

  } catch (err) {
    await client.query("ROLLBACK");
    console.error("❌ ERROR ENVIANDO EQUIPO:", err);
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// -------------------------------------------------------------
//                     🟢    LISTAR ESTADOS
// -------------------------------------------------------------

app.get("/api/equipos/resumen-estados", auth, async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT es.nombre, COUNT(*) AS total
      FROM equipos e
      JOIN estados es ON e.estado_id = es.id
      WHERE es.nombre IN ('Reparacion','Mantenimiento')
      GROUP BY es.nombre
    `);
    
    res.json(
      r.rows.map((row) => ({
        nombre: row.nombre,
        total: parseInt(row.total, 10)
      }))
    );
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//                🟢 LISTAR HISTORIAL DE UN EQUIPO
// -------------------------------------------------------------
app.get("/api/historial/:equipoId", auth, async (req, res) => {
  const equipoId = Number(req.params.equipoId);

  if (!Number.isInteger(equipoId) || equipoId <= 0) {
    return res.status(400).json({ error: "Id de equipo inválido" });
  }

  try {
    const r = await pool.query(`
      SELECT 
        h.id,
        h.accion,
        h.fecha,
        h.comentario,
        h.acciones,
        h.diagnostico,
        es.nombre AS estado_final,
        u.nombre AS usuario
      FROM historial h
      LEFT JOIN estados es ON h.estado_final_id = es.id
      LEFT JOIN usuarios u ON h.usuario_id = u.id
      WHERE h.equipo_id = $1
      ORDER BY h.fecha DESC, h.id DESC
    `, [equipoId]);

    res.json(r.rows);
  } catch (err) {
    console.error("❌ Error cargando historial:", err);
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
//                     🟢    PUERTO
// -------------------------------------------------------------
const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, "0.0.0.0", () => console.log(`API iniciada en puerto ${PORT}`));
