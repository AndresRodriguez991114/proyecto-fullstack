import React, { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useForm } from "react-hook-form";
import api from "../api";
import { esAdmin, rutaInicio, RUTAS_ADMIN, tomarAvisoSesionVencida } from "../auth/sesion";
import "../Styles/LoginForm.css";
import { FaEye, FaEyeSlash, FaEnvelope } from "react-icons/fa";
import Logo from "../images/Logo.webp";

const LoginForm = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    register,
    handleSubmit,
    setValue,
    reset,
    watch,
    formState: { errors, isValid, isDirty },
  } = useForm({ mode: "onChange" });

  const [rememberMe, setRememberMe] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [aviso, setAviso] = useState("");

  // Si llegó aquí porque la sesión venció, se lo decimos
  useEffect(() => {
    if (tomarAvisoSesionVencida()) {
      setAviso("Tu sesión venció. Inicia sesión de nuevo para continuar.");
    }
  }, []);
  const [isSubmitting, setIsSubmitting] = useState(false);

    // 👁 estado para mostrar/ocultar contraseña
  const [showPassword, setShowPassword] = useState(false);

    // 👀 observar campos en tiempo real
  const email = watch("email");
  const password = watch("password");

   // ⚡ activar botón solo cuando ambos campos tengan texto
  const formReady = email && password;

  // -------------------------------
  // Cargar datos de "Recuérdame"
  // -------------------------------
  useEffect(() => {
    const savedCheck = localStorage.getItem("rememberMe");
    const savedEmail = localStorage.getItem("rememberEmail");

    if (savedCheck === "true" && savedEmail) {
      setRememberMe(true);
      setValue("email", savedEmail, { shouldDirty: true, shouldValidate: true });
    }
  }, [setValue]);

  // -------------------------------
  // Login
  // -------------------------------
  const onSubmit = async (formData) => {
    setErrorMessage("");
    setAviso("");
    setIsSubmitting(true);

    // Normalizar email antes de enviar (nuevo)
    const emailNormalized = formData.email.trim().toLowerCase();
    const passwordToSend = formData.password;

    try {
      // Nota: si tu api.js tiene baseURL = "/api" entonces este endpoint está bien.
      // Si no, usa "/api/usuarios/login" o ajusta baseURL.
      const response = await api.post("/usuarios/login", {
        email: emailNormalized,
        password: passwordToSend,
      });

      // Guardar token en localStorage (nuevo)
      if (response.data?.token) {
        localStorage.setItem("token", response.data.token);
      }

      // Guardar email si RememberMe está activo
      if (rememberMe) {
        localStorage.setItem("rememberMe", "true");
        localStorage.setItem("rememberEmail", emailNormalized);
      } else {
        localStorage.removeItem("rememberMe");
        localStorage.removeItem("rememberEmail");
      }

      // Guardar datos del usuario (sin password)
      // response.data.user viene del backend (según tu server.js)
      if (response.data?.user) {
        localStorage.setItem("user", JSON.stringify(response.data.user));
      }

      // Volver a la página que intentaba abrir (si tiene permiso);
      // si no, a su inicio según el rol.
      const usuario = response.data?.user;
      const destino = location.state?.from;
      const puedeIr =
        destino &&
        destino !== "/" &&
        (esAdmin(usuario) || !RUTAS_ADMIN.includes(destino));

      navigate(puedeIr ? destino : rutaInicio(usuario), { replace: true });

      reset();
    } catch (error) {
      console.error("Error al iniciar sesión:", error);

      // Mostrar mensaje amigable; si el backend envía 401 lo mostramos
      if (error.response?.status === 401) {
        setErrorMessage(error.response.data?.message || "Upss!! Credenciales incorrectas");
      } else if (error.response) {
        // El servidor respondió, pero con un error interno (p. ej. 500)
        // 429 = demasiados intentos; 400 = datos incompletos
        setErrorMessage(
          error.response.data?.message ||
            error.response.data?.error ||
            "El servidor tuvo un problema. Intenta de nuevo en unos minutos."
        );
      } else {
        // Sin respuesta: servidor apagado, sin internet o tiempo agotado
        setErrorMessage("No se pudo conectar con el servidor. Revisa tu conexión.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="login-logo">
          <img src={Logo} alt="Logo" />
        </div>
        <h2 className="login-title">Iniciar Sesión</h2>

        <form onSubmit={handleSubmit(onSubmit)} autoComplete="off">
          <div className="form-group">
            <input
              type="text"
              placeholder="Correo electrónico"
              aria-label="Correo electrónico"
              className={errors.email ? "input error" : "input"}
              {...register("email", {
                required: "El correo es obligatorio",
                pattern: {
                  value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                  message: "Formato de correo inválido",
                },
              })}
            />
            <FaEnvelope className="icon-input" />
            {errors.email && <small className="error-text">{errors.email.message}</small>}
          </div>

          {/* PASSWORD con ojo 👁 */}
          <div className="form-group">
            <div className="password-wrapper">
              <input
                type={showPassword ? "text" : "password"}
                placeholder="Contraseña"
                aria-label="Contraseña"
                className={errors.password ? "input error" : "input"}
                {...register("password", {
                  required: "La contraseña es obligatoria",
                  minLength: {
                    value: 8,
                    message: "Debe tener mínimo 8 caracteres",
                  },
                })}
              />
              {/* 👁 Ícono para mostrar/ocultar */}
              {showPassword ? (
                <FaEyeSlash className="icon-input" onClick={() => setShowPassword(false)} />
              ) : (
                <FaEye className="icon-input" onClick={() => setShowPassword(true)} />
              )}
            </div>

            {errors.password && <small className="error-text">{errors.password.message}</small>}
          </div>

          <div className="remember-row">
            <label className="remember-label">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              Recuérdame
            </label>
          </div>

          <button
            type="submit"
            className={`btn-login ${formReady ? "active" : "disabled"}`}
            disabled={!formReady || !isValid || !isDirty || isSubmitting}
          >
            {isSubmitting ? (
              <span className="btn-content">
                <span className="spinner" aria-label="Cargando" />
                Iniciando sesión...
              </span>
            ) : (
              "Ingresar"
            )}
          </button>

          {aviso && !errorMessage && (
            <p className="server-aviso" role="status">{aviso}</p>
          )}
          {errorMessage && <p className="server-error" role="alert">{errorMessage}</p>}
        </form>

        <p className="legal-text">© {new Date().getFullYear()} Cloud + Inventory. Todos los derechos reservados.</p>
      </div>
    </div>
  );
};

export default LoginForm;
