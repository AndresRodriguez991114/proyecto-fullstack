import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, EyeOff, X } from "lucide-react";
import api from "../api";
import { useToast } from "./Notificaciones";
import "../Styles/CambiarClave.css";

/* Campo de contraseña con botón para mostrarla */
const CampoClave = ({ id, etiqueta, valor, onCambio, autoComplete, inputRef }) => {
  const [ver, setVer] = useState(false);
  return (
    <label className="clave-campo" htmlFor={id}>
      <span>{etiqueta}</span>
      <div className="clave-input">
        <input
          id={id}
          ref={inputRef}
          type={ver ? "text" : "password"}
          value={valor}
          autoComplete={autoComplete}
          onChange={(e) => onCambio(e.target.value)}
        />
        <button
          type="button"
          onClick={() => setVer((v) => !v)}
          aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"}
        >
          {ver ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </label>
  );
};

const CambiarClaveModal = ({ onCerrar }) => {
  const toast = useToast();
  const primero = useRef(null);
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    primero.current?.focus();
  }, []);

  useEffect(() => {
    const alTeclear = (e) => e.key === "Escape" && !guardando && onCerrar();
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [onCerrar, guardando]);

  const guardar = async (e) => {
    e.preventDefault();
    setError("");

    if (!actual || !nueva) return setError("Completa todos los campos.");
    if (nueva.length < 6) return setError("La nueva contraseña debe tener al menos 6 caracteres.");
    if (nueva !== confirmar) return setError("La confirmación no coincide con la nueva contraseña.");

    setGuardando(true);
    try {
      await api.put("/usuarios/me/password", { actual, nueva });
      toast.success("Usa la nueva contraseña la próxima vez que inicies sesión.", {
        titulo: "Contraseña actualizada",
      });
      onCerrar();
    } catch (err) {
      setError(err.response?.data?.error || "No se pudo cambiar la contraseña. Intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  };

  return createPortal(
    <div className="clave-overlay" onClick={guardando ? undefined : onCerrar}>
      <form
        className="clave-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="clave-titulo"
        onClick={(e) => e.stopPropagation()}
        onSubmit={guardar}
      >
        <div className="clave-cabecera">
          <h2 id="clave-titulo">Cambiar contraseña</h2>
          <button type="button" className="clave-cerrar" onClick={onCerrar} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        <CampoClave id="clave-actual" etiqueta="Contraseña actual" valor={actual}
          onCambio={setActual} autoComplete="current-password" inputRef={primero} />
        <CampoClave id="clave-nueva" etiqueta="Nueva contraseña (mínimo 6 caracteres)" valor={nueva}
          onCambio={setNueva} autoComplete="new-password" />
        <CampoClave id="clave-confirmar" etiqueta="Confirmar nueva contraseña" valor={confirmar}
          onCambio={setConfirmar} autoComplete="new-password" />

        {error && <div className="clave-error" role="alert">{error}</div>}

        <button type="submit" className="clave-guardar" disabled={guardando}>
          {guardando ? "Guardando…" : "Guardar contraseña"}
        </button>
        <button type="button" className="clave-cancelar" onClick={onCerrar} disabled={guardando}>
          Cancelar
        </button>
      </form>
    </div>,
    document.body
  );
};

export default CambiarClaveModal;
