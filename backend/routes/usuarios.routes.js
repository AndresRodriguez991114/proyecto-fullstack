import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { auth, soloAdmin, esAdmin, olvidarUsuario } from "../middleware/auth.js";
import { responderError } from "../utils/errores.js";
import { registrarActividad } from "../utils/actividad.js";
import { claveLogin, minutosBloqueado, registrarFalloLogin, fallosLogin } from "../utils/limiteLogin.js";

/* Login y administración de usuarios */
export default function registrarUsuarios(app, { pool, jwtExpires = "8h" }) {
  // -------------------------------------------------------------
  //     🔑 CAMBIAR MI CONTRASEÑA (cualquier usuario con sesión)
  //     Va antes de /api/usuarios/:id para que "me" no se tome como id.
  // -------------------------------------------------------------
  app.put("/api/usuarios/me/password", auth, async (req, res) => {
    const actual = String(req.body?.actual || "");
    const nueva = String(req.body?.nueva || "");

    if (!actual || !nueva) {
      return res.status(400).json({ error: "Escribe tu contraseña actual y la nueva" });
    }
    if (nueva.length < 6) {
      return res.status(400).json({ error: "La nueva contraseña debe tener al menos 6 caracteres" });
    }
    if (nueva === actual) {
      return res.status(400).json({ error: "La nueva contraseña debe ser distinta de la actual" });
    }

    try {
      const r = await pool.query("SELECT password FROM usuarios WHERE id = $1", [req.user.id]);
      if (r.rows.length === 0) return res.status(404).json({ error: "Usuario no encontrado" });

      if (!(await bcrypt.compare(actual, r.rows[0].password))) {
        return res.status(400).json({ error: "La contraseña actual no es correcta" });
      }

      await pool.query("UPDATE usuarios SET password = $1 WHERE id = $2", [
        await bcrypt.hash(nueva, 10),
        req.user.id,
      ]);
      res.json({ msg: "Contraseña actualizada" });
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
        "SELECT id, nombre, email, rol, password, activo FROM usuarios WHERE email = $1",
        [email]
      );

      const user = result.rows[0];
      const valid = user ? await bcrypt.compare(password, user.password) : false;

      if (!valid) {
        registrarFalloLogin(clave);
        return res.status(401).json({ message: "Upss!! Credenciales incorrectas" });
      }

      fallosLogin.delete(clave);

      // Se avisa solo con la contraseña correcta, para no revelar qué cuentas existen
      if (user.activo === false) {
        return res.status(403).json({ message: "Tu cuenta está desactivada. Habla con un administrador." });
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
        { expiresIn: jwtExpires }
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

      await registrarActividad(pool, req, "Creó un usuario", `${datos.nombre} (${datos.email}), rol ${datos.rol}`);
      res.status(201).json({ msg: "Usuario creado" });

    } catch (err) {
      if (err.code === "23505") {
        return res.status(409).json({ error: "Ya existe un usuario con ese correo" });
      }
      responderError(res, err);
    }
  });

  // -------------------------------------------------------------
  //     🟢 LISTAR USUARIOS (PROTEGIDO)
  //     Incluye los desactivados (activo = false) para poder reactivarlos
  //     y para mostrar a quién estaba asignado un equipo.
  // -------------------------------------------------------------
  app.get("/api/usuarios", auth, async (req, res) => {
    try {
      const result = await pool.query(
        "SELECT id, nombre, email, rol, activo FROM usuarios ORDER BY activo DESC, id ASC"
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

      const antes = (await pool.query("SELECT nombre, email, rol FROM usuarios WHERE id = $1", [id])).rows[0];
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

      olvidarUsuario(id); // que un cambio de rol aplique ya, no en 30 s

      const cambios = [
        ...["nombre", "email", "rol"]
          .filter((k) => antes && antes[k] !== datos[k])
          .map((k) => `${k === "email" ? "correo" : k}: ${antes[k]} → ${datos[k]}`),
        ...(cambiarPassword ? ["contraseña cambiada"] : []),
      ];
      if (cambios.length > 0) {
        await registrarActividad(pool, req, "Editó un usuario", `${datos.nombre} (${datos.email}): ${cambios.join(", ")}`);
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
  //     🔒 ACTIVAR / DESACTIVAR USUARIO (SOLO ADMINISTRADOR)
  //     Para quien tiene historial o equipos asignados (no se puede
  //     eliminar): desactivado = no puede entrar, pero se conserva.
  // -------------------------------------------------------------
  const cambiarActivo = async (req, res, activo) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Usuario inválido" });
      }

      if (!activo && id === Number(req.user.id)) {
        return res.status(400).json({ error: "No puedes desactivar tu propio usuario" });
      }

      const check = await pool.query("SELECT id, nombre, email, rol FROM usuarios WHERE id = $1", [id]);
      if (check.rows.length === 0) {
        return res.status(404).json({ error: "Usuario no encontrado" });
      }

      // Un administrador no se desactiva: primero hay que quitarle el rol
      if (!activo && esAdmin(check.rows[0])) {
        return res.status(403).json({ error: "No puedes desactivar un administrador. Quítale primero el rol." });
      }

      await pool.query("UPDATE usuarios SET activo = $1 WHERE id = $2", [activo, id]);
      olvidarUsuario(id); // que el cambio aplique ya, no en 30 s

      const { nombre, email } = check.rows[0];
      await registrarActividad(pool, req, activo ? "Reactivó un usuario" : "Desactivó un usuario", `${nombre} (${email})`);
      res.json({ msg: activo ? "Usuario reactivado" : "Usuario desactivado" });
    } catch (err) {
      responderError(res, err);
    }
  };

  app.patch("/api/usuarios/:id/activo", auth, soloAdmin, (req, res) => {
    if (typeof req.body?.activo !== "boolean") {
      return res.status(400).json({ error: "Indica si el usuario queda activo (true o false)" });
    }
    return cambiarActivo(req, res, req.body.activo);
  });

  // -------------------------------------------------------------
  //     🔒 ELIMINAR USUARIO (SOLO ADMINISTRADOR)
  //     Solo si no tiene registros (historial, equipos asignados o
  //     diademas recibidas): así el historial nunca pierde a su autor.
  //     Si tiene registros, hay que desactivarlo.
  // -------------------------------------------------------------
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

  app.delete("/api/usuarios/:id", auth, soloAdmin, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "Usuario inválido" });
      }

      if (id === Number(req.user.id)) {
        return res.status(400).json({ error: "No puedes eliminar tu propio usuario" });
      }

      const check = await pool.query("SELECT id, nombre, email, rol FROM usuarios WHERE id = $1", [id]);
      if (check.rows.length === 0) {
        return res.status(404).json({ error: "Usuario no encontrado" });
      }

      if (esAdmin(check.rows[0])) {
        return res.status(403).json({ error: "No puedes eliminar un administrador. Quítale primero el rol." });
      }

      const [historial, equipos, diademas] = await Promise.all([
        pool.query("SELECT COUNT(*) AS n FROM historial WHERE usuario_id = $1", [id]),
        pool.query("SELECT COUNT(*) AS n FROM equipos WHERE usuario_asignado = $1", [id]),
        pool.query("SELECT COUNT(*) AS n FROM diademas WHERE recibido_por = $1", [id]),
      ]);
      const n = (r) => Number(r.rows[0]?.n || 0);

      const registros = [
        n(historial) && plural(n(historial), "registro en el historial", "registros en el historial"),
        n(equipos) && plural(n(equipos), "equipo asignado", "equipos asignados"),
        n(diademas) && plural(n(diademas), "diadema registrada", "diademas registradas"),
      ].filter(Boolean);

      if (registros.length > 0) {
        return res.status(409).json({
          error: `No se puede eliminar: tiene ${registros.join(", ")}. Desactívalo en su lugar.`,
        });
      }

      await pool.query("DELETE FROM usuarios WHERE id = $1", [id]);
      olvidarUsuario(id);

      await registrarActividad(pool, req, "Eliminó un usuario", `${check.rows[0].nombre} (${check.rows[0].email})`);
      res.json({ msg: "Usuario eliminado" });
    } catch (err) {
      // Por si se le asignó algo entre la revisión y el borrado
      if (err.code === "23503") {
        return res.status(409).json({ error: "No se puede eliminar: tiene registros en la aplicación. Desactívalo en su lugar." });
      }
      responderError(res, err);
    }
  });
}
