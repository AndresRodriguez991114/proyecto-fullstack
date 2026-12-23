import React, { useState, useRef, useEffect } from "react";
import { Plus, Check, X } from "lucide-react";
import "../Styles/CampoConCrear.css";

/**
 * Envuelve un <select> y le agrega un botón "+" para crear una opción
 * nueva en el momento, sin salir del formulario.
 *
 * onCrear(nombre) debe devolver true si se creó (o seleccionó) la opción;
 * en ese caso el campo vuelve a mostrar el select.
 */
const CampoConCrear = ({ children, etiqueta, placeholder, onCrear, deshabilitado = false }) => {
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [guardando, setGuardando] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (abierto) inputRef.current?.focus();
  }, [abierto]);

  const cerrar = () => {
    setAbierto(false);
    setNombre("");
  };

  const guardar = async () => {
    const limpio = nombre.trim();
    if (!limpio || guardando) return;

    setGuardando(true);
    try {
      const ok = await onCrear(limpio);
      if (ok) cerrar();
    } finally {
      setGuardando(false);
    }
  };

  const alTeclear = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      guardar();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cerrar();
    }
  };

  if (abierto) {
    return (
      <div className="campo-crear">
        <input
          ref={inputRef}
          type="text"
          placeholder={placeholder || `Nombre (${etiqueta})`}
          value={nombre}
          disabled={guardando}
          onChange={(e) => setNombre(e.target.value)}
          onKeyDown={alTeclear}
        />
        <button
          type="button"
          className="campo-crear-btn ok"
          title="Guardar"
          aria-label={`Guardar ${etiqueta}`}
          disabled={!nombre.trim() || guardando}
          onClick={guardar}
        >
          <Check size={16} />
        </button>
        <button
          type="button"
          className="campo-crear-btn"
          title="Cancelar"
          aria-label="Cancelar"
          disabled={guardando}
          onClick={cerrar}
        >
          <X size={16} />
        </button>
      </div>
    );
  }

  return (
    <div className="campo-crear">
      {children}
      <button
        type="button"
        className="campo-crear-btn"
        title={deshabilitado ? "" : `Crear ${etiqueta}`}
        aria-label={`Crear ${etiqueta}`}
        disabled={deshabilitado}
        onClick={() => setAbierto(true)}
      >
        <Plus size={16} />
      </button>
    </div>
  );
};

export default CampoConCrear;
