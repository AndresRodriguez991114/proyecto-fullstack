import express from "express";
import pg from "pg";
import cors from "cors";
import dotenv from "dotenv";
import dns from "dns";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { auth, soloAdmin, esAdmin } from "./middleware/auth.js";
import reportesRoutes from "./routes/reportes.routes.js";
import importarRoutes from "./routes/importar.routes.js";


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
// Render pasa la IP real del cliente en X-Forwarded-For
app.set("trust proxy", 1);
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
// La importación de Excel usa su propio límite (8 MB): va antes del parser global
app.use("/api/importar", importarRoutes);
app.use(express.json({ limit: "1mb" }));
app.use("/api/reportes", reportesRoutes);

// -------------------------------------------------------------
//   ⚠️ RESPUESTA DE ERROR
//   El detalle técnico queda en los logs del hosting; al cliente
//   solo le llega un mensaje entendible (sin tablas, columnas, etc.).
// -------------------------------------------------------------
function responderError(res, err) {
  const req = res.req;

  // Violación de llave foránea
  if (err.code === "23503") {
    return res.status(409).json({
      error: req.method === "DELETE"
        ? "No se puede eliminar porque hay equipos u otros registros que lo usan."
        : "Alguno de los datos seleccionados ya no existe. Recarga la página e intenta de nuevo."
    });
  }

  // Valor duplicado (restricción UNIQUE)
  if (err.code === "23505") {
    return res.status(409).json({ error: "Ya existe un registro con esos datos." });
  }

  console.error(`❌ ${req.method} ${req.originalUrl}:`, err);
  return res.status(500).json({ error: "Ocurrió un error en el servidor. Intenta de nuevo." });
}

// -------------------------------------------------------------
//   🚦 LÍMITE DE INTENTOS DE LOGIN
//   10 intentos fallidos por correo y dirección IP cada 15 minutos.
//   Se guarda en memoria: se reinicia si el servidor se reinicia.
// -------------------------------------------------------------
const LOGIN_MAX_FALLOS = 10;
const LOGIN_VENTANA_MS = 15 * 60 * 1000;
const fallosLogin = new Map(); // "ip|correo" -> { n, desde }

const claveLogin = (req, email) => `${req.ip}|${email}`;

const minutosBloqueado = (clave) => {
  const r = fallosLogin.get(clave);
  if (!r) return 0;
  const restante = r.desde + LOGIN_VENTANA_MS - Date.now();
  if (restante <= 0) {
    fallosLogin.delete(clave);
    return 0;
  }
  return r.n >= LOGIN_MAX_FALLOS ? Math.ceil(restante / 60000) : 0;
};

const registrarFalloLogin = (clave) => {
  const r = fallosLogin.get(clave);
  if (!r || Date.now() - r.desde > LOGIN_VENTANA_MS) {
    fallosLogin.set(clave, { n: 1, desde: Date.now() });
  } else {
    r.n += 1;
  }
};

// Limpieza periódica para que el mapa no crezca sin límite
setInterval(() => {
  const ahora = Date.now();
  for (const [clave, r] of fallosLogin) {
    if (ahora - r.desde > LOGIN_VENTANA_MS) fallosLogin.delete(clave);
  }
}, LOGIN_VENTANA_MS).unref();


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
    console.error("❌ /health sin conexión a la base de datos:", err.message);
    res.status(503).json({ ok: false, db: "disconnected", version: VERSION });
  }
});

app.get("/api/db-check", async (req, res) => {
  try {
    const r = await pool.query("SELECT NOW()");
    res.json({ status: "ok", time: r.rows[0] });
  } catch (err) {
    responderError(res, err);
  }
});

// -------------------------------------------------------------
//                🟢      LOGIN (LIBRE)
// -------------------------------------------------------------
app.post("/api/usuarios/login", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");

    if (!email || !password) {
      return res.status(400).json({ message: "Escribe tu correo y tu contraseña" });
    }

    const clave = claveLogin(req, email);
    const bloqueo = minutosBloqueado(clave);
    if (bloqueo > 0) {
      res.set("Retry-After", String(bloqueo * 60));
      return res.status(429).json({
        message: `Demasiados intentos fallidos. Intenta de nuevo en ${bloqueo} minuto${bloqueo === 1 ? "" : "s"}.`
      });
    }

    const result = await pool.query(
      "SELECT id, nombre, email, rol, password FROM usuarios WHERE email = $1",
      [email]
    );

    const user = result.rows[0];
    const valid = user ? await bcrypt.compare(password, user.password) : false;

    if (!valid) {
      registrarFalloLogin(clave);
      return res.status(401).json({ message: "Upss!! Credenciales incorrectas" });
    }

    fallosLogin.delete(clave);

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
//   👤 VALIDAR DATOS DE USUARIO
//   Devuelve { datos } o { error }.
// -------------------------------------------------------------
const ROLES_VALIDOS = ["usuario", "administrador"];
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const validarUsuario = (body, { passwordObligatoria }) => {
  const nombre = String(body?.nombre || "").trim();
  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");
  const rol = String(body?.rol || "usuario").trim().toLowerCase();

  if (!nombre) return { error: "El nombre es obligatorio" };
  if (!EMAIL_VALIDO.test(email)) return { error: "El correo no es válido" };
  if (!ROLES_VALIDOS.includes(rol)) return { error: "El rol no es válido" };
  if (passwordObligatoria && !password.trim()) return { error: "La contraseña es obligatoria" };
  if (password.trim() && password.length < 6) {
    return { error: "La contraseña debe tener al menos 6 caracteres" };
  }

  return { datos: { nombre, email, password, rol } };
};

// -------------------------------------------------------------
//     🔒 CREAR USUARIO (SOLO ADMINISTRADOR)
// -------------------------------------------------------------
app.post("/api/usuarios", auth, soloAdmin, async (req, res) => {
  try {
    const { datos, error } = validarUsuario(req.body, { passwordObligatoria: true });
    if (error) return res.status(400).json({ error });

    const hashed = await bcrypt.hash(datos.password, 10);

    await pool.query(
      "INSERT INTO usuarios (nombre, email, password, rol) VALUES ($1,$2,$3,$4)",
      [datos.nombre, datos.email, hashed, datos.rol]
    );

    res.status(201).json({ msg: "Usuario creado" });

  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "Ya existe un usuario con ese correo" });
    }
    responderError(res, err);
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
    responderError(res, err);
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
  responderError(res, err);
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
        error: "Ya existe un equipo con ese S/N"
      });
    }

    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
  }
});

// -------------------------------------------------------------
//     🔒 ACTUALIZAR USUARIO (SOLO ADMINISTRADOR)
//     Si no viene contraseña, se conserva la actual.
// -------------------------------------------------------------
app.put("/api/usuarios/:id", auth, soloAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Usuario inválido" });
    }

    const { datos, error } = validarUsuario(req.body, { passwordObligatoria: false });
    if (error) return res.status(400).json({ error });

    // Un administrador no puede quitarse a sí mismo el rol (se quedaría sin acceso)
    if (id === Number(req.user.id) && !esAdmin({ rol: datos.rol })) {
      return res.status(400).json({ error: "No puedes quitarte tu propio rol de administrador" });
    }

    const cambiarPassword = datos.password.trim() !== "";
    const result = cambiarPassword
      ? await pool.query(
          `UPDATE usuarios SET nombre = $1, email = $2, rol = $3, password = $4
           WHERE id = $5 RETURNING id`,
          [datos.nombre, datos.email, datos.rol, await bcrypt.hash(datos.password, 10), id]
        )
      : await pool.query(
          `UPDATE usuarios SET nombre = $1, email = $2, rol = $3
           WHERE id = $4 RETURNING id`,
          [datos.nombre, datos.email, datos.rol, id]
        );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }

    res.json({ msg: "Usuario actualizado correctamente" });

  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "Ya existe un usuario con ese correo" });
    }
    responderError(res, err);
  }
});

// -------------------------------------------------------------
//     🔒 ELIMINAR USUARIO (SOLO ADMINISTRADOR)
// -------------------------------------------------------------
app.delete("/api/usuarios/:id", auth, soloAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Usuario inválido" });
    }

    if (id === Number(req.user.id)) {
      return res.status(400).json({ error: "No puedes eliminar tu propio usuario" });
    }

    const check = await pool.query("SELECT id, rol FROM usuarios WHERE id = $1", [id]);

    if (check.rows.length === 0) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }

    // Prohibir borrar administradores
    if (esAdmin(check.rows[0])) {
      return res.status(403).json({ error: "No puedes eliminar un administrador" });
    }

    await pool.query("DELETE FROM usuarios WHERE id = $1", [id]);

    res.json({ msg: "Usuario eliminado correctamente" });

  } catch (err) {
    if (err.code === "23503") {
      return res.status(409).json({
        error: "No se puede eliminar: el usuario tiene equipos asignados o registros en el historial."
      });
    }
    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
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

    responderError(res, err);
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
    responderError(res, err);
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
    responderError(res, err);
  } finally {
    client.release();
  }
});

// -------------------------------------------------------------
//                     🟢    LISTAR ESTADOS
// -------------------------------------------------------------

// -------------------------------------------------------------
//     📊 ESTADÍSTICAS PARA EL DASHBOARD
// -------------------------------------------------------------
app.get("/api/equipos/estadisticas", auth, async (req, res) => {
  try {
    const contarPor = (tabla, columna) => pool.query(`
      SELECT COALESCE(x.nombre, 'Sin asignar') AS nombre, COUNT(*)::int AS total
      FROM equipos e
      LEFT JOIN ${tabla} x ON e.${columna} = x.id
      GROUP BY 1
      ORDER BY total DESC, nombre ASC
    `);

    const [estados, tipos, marcas, deptos, meses] = await Promise.all([
      contarPor("estados", "estado_id"),
      contarPor("tipos_de_equipos", "tipo_id"),
      contarPor("marcas", "marca_id"),
      contarPor("departamentos", "departamento_id"),
      // Últimos 6 meses (hora de Colombia): entradas a reparación/mantenimiento y envíos
      pool.query(`
        WITH meses AS (
          SELECT generate_series(
            date_trunc('month', NOW() AT TIME ZONE 'America/Bogota') - INTERVAL '5 months',
            date_trunc('month', NOW() AT TIME ZONE 'America/Bogota'),
            INTERVAL '1 month'
          ) AS mes
        ),
        h AS (
          SELECT date_trunc('month', fecha AT TIME ZONE 'America/Bogota') AS mes,
                 UPPER(TRANSLATE(accion, 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')) AS accion
          FROM historial
          WHERE fecha >= NOW() - INTERVAL '7 months'
        )
        SELECT TO_CHAR(m.mes, 'YYYY-MM') AS mes,
               COUNT(h.*) FILTER (WHERE h.accion IN ('REPARACION', 'MANTENIMIENTO'))::int AS reparaciones,
               COUNT(h.*) FILTER (WHERE h.accion = 'ENVIO FINALIZADO')::int AS envios
        FROM meses m
        LEFT JOIN h ON h.mes = m.mes
        GROUP BY m.mes
        ORDER BY m.mes
      `),
    ]);

    res.json({
      total: estados.rows.reduce((s, r) => s + r.total, 0),
      porEstado: estados.rows,
      porTipo: tipos.rows,
      porMarca: marcas.rows,
      porDepartamento: deptos.rows,
      porMes: meses.rows,
    });
  } catch (err) {
    responderError(res, err);
  }
});

// -------------------------------------------------------------
//     🔎 ¿YA EXISTE ESE SERIAL O S/N?
//     GET /api/equipos/disponibilidad?serial=..&sn=..&excluir=<id>
//     (excluir = el equipo que se está editando)
// -------------------------------------------------------------
app.get("/api/equipos/disponibilidad", auth, async (req, res) => {
  try {
    const serial = String(req.query.serial || "").trim();
    const sn = String(req.query.sn || "").trim();
    const excluir = Number(req.query.excluir) || 0;

    const buscar = async (columna, valor) => {
      if (!valor) return null;
      const r = await pool.query(
        `SELECT id, serial, sn FROM equipos
         WHERE LOWER(TRIM(${columna})) = LOWER($1) AND id <> $2
         ORDER BY id LIMIT 1`,
        [valor, excluir]
      );
      return r.rows[0] || null;
    };

    const [porSerial, porSn] = await Promise.all([buscar("serial", serial), buscar("sn", sn)]);
    res.json({ serial: porSerial, sn: porSn });
  } catch (err) {
    responderError(res, err);
  }
});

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
    responderError(res, err);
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
    responderError(res, err);
  }
});

// -------------------------------------------------------------
//                     🟢    PUERTO
// -------------------------------------------------------------
const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, "0.0.0.0", () => console.log(`API iniciada en puerto ${PORT}`));
