import jwt from "jsonwebtoken";

const ROLES_ADMIN = ["administrador", "admin"];

export const esAdmin = (user) =>
  ROLES_ADMIN.includes(String(user?.rol || "").toLowerCase());

// Exige un token válido: "Authorization: Bearer <token>"
export function auth(req, res, next) {
  const [esquema, token] = (req.headers.authorization || "").split(" ");

  if (esquema !== "Bearer" || !token) {
    return res.status(401).json({ message: "Token requerido" });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET); // req.user.id, req.user.rol
    next();
  } catch {
    return res.status(401).json({ message: "Token inválido o expirado" });
  }
}

// Usar después de auth: solo deja pasar a administradores
export function soloAdmin(req, res, next) {
  if (!esAdmin(req.user)) {
    return res.status(403).json({ error: "Solo un administrador puede hacer esto" });
  }
  next();
}
