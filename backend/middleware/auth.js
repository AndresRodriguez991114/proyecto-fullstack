import jwt from "jsonwebtoken";

const ROLES_ADMIN = ["administrador", "admin"];

export const esAdmin = (user) =>
  ROLES_ADMIN.includes(String(user?.rol || "").toLowerCase());

// -------------------------------------------------------------
//  Usuario desactivado: el token sigue siendo válido hasta que
//  vence (hasta 8 h), así que en cada petición se revisa en la
//  base que la cuenta siga activa. Se guarda 30 s en memoria
//  para no consultar en cada petición; al activar o desactivar
//  se borra de la memoria para que el cambio sea inmediato.
// -------------------------------------------------------------
const MEMORIA_MS = 30_000;
const memoria = new Map(); // id -> { activo, hasta }
let poolAuth = null;

export function configurarAuth({ pool }) {
  poolAuth = pool;
  memoria.clear();
}

export function olvidarUsuario(id) {
  memoria.delete(Number(id));
}

async function cuentaActiva(id) {
  if (!poolAuth) return true;
  const guardado = memoria.get(id);
  if (guardado && guardado.hasta > Date.now()) return guardado.activo;

  const r = await poolAuth.query("SELECT activo FROM usuarios WHERE id = $1", [id]);
  // Usuario que ya no existe = sin acceso
  const activo = r.rows.length > 0 && r.rows[0].activo !== false;
  memoria.set(id, { activo, hasta: Date.now() + MEMORIA_MS });
  return activo;
}

// Exige un token válido: "Authorization: Bearer <token>"
export async function auth(req, res, next) {
  const [esquema, token] = (req.headers.authorization || "").split(" ");

  if (esquema !== "Bearer" || !token) {
    return res.status(401).json({ message: "Token requerido" });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET); // req.user.id, req.user.rol
  } catch {
    return res.status(401).json({ message: "Token inválido o expirado" });
  }

  try {
    if (!(await cuentaActiva(Number(req.user.id)))) {
      return res.status(401).json({ message: "Tu cuenta fue desactivada. Habla con un administrador." });
    }
  } catch (err) {
    console.error("❌ No se pudo revisar si la cuenta está activa:", err);
    return res.status(500).json({ error: "Ocurrió un error en el servidor. Intenta de nuevo." });
  }

  next();
}

// Usar después de auth: solo deja pasar a administradores
export function soloAdmin(req, res, next) {
  if (!esAdmin(req.user)) {
    return res.status(403).json({ error: "Solo un administrador puede hacer esto" });
  }
  next();
}
