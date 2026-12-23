import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, XCircle, AlertTriangle, Info, X } from "lucide-react";
import "../Styles/Notificaciones.css";

/* =========================================================
   🔔 NOTIFICACIONES GLOBALES
   Uso en cualquier página:
     const toast = useToast();
     toast.success("Guardado");
     toast.error("No se pudo guardar");
     toast.warning("Atención", { titulo: "Envío parcial", duracion: 8000 });
   ========================================================= */

const NotificacionesContext = createContext(null);

const ICONOS = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

const TITULOS = {
  success: "Listo",
  error: "Error",
  warning: "Atención",
  info: "Información",
};

const DURACION = {
  success: 3500,
  info: 4000,
  warning: 6000,
  error: 6000,
};

let siguienteId = 1;

const Notificacion = ({ n, onClose }) => {
  const [saliendo, setSaliendo] = useState(false);
  const Icono = ICONOS[n.tipo];

  const cerrar = useCallback(() => {
    setSaliendo(true);
    setTimeout(() => onClose(n.id), 200);
  }, [n.id, onClose]);

  useEffect(() => {
    const t = setTimeout(cerrar, n.duracion);
    return () => clearTimeout(t);
  }, [cerrar, n.duracion]);

  return (
    <div
      className={`notif ${n.tipo} ${saliendo ? "saliendo" : ""}`}
      role={n.tipo === "error" ? "alert" : "status"}
      style={{ "--dur": `${n.duracion}ms` }}
    >
      <Icono className="notif-icono" size={20} />
      <div className="notif-texto">
        <strong>{n.titulo}</strong>
        <p>{n.mensaje}</p>
      </div>
      <button className="notif-x" onClick={cerrar} aria-label="Cerrar">
        <X size={16} />
      </button>
      <span className="notif-barra" />
    </div>
  );
};

export const NotificacionesProvider = ({ children }) => {
  const [lista, setLista] = useState([]);
  const listaRef = useRef(lista);
  listaRef.current = lista;

  const quitar = useCallback((id) => {
    setLista((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const mostrar = useCallback((tipo, mensaje, opciones = {}) => {
    // Evita apilar el mismo mensaje repetido (p. ej. varios clics)
    const repetido = listaRef.current.some(
      (n) => n.tipo === tipo && n.mensaje === mensaje
    );
    if (repetido) return;

    const n = {
      id: siguienteId++,
      tipo,
      mensaje,
      titulo: opciones.titulo || TITULOS[tipo],
      duracion: opciones.duracion || DURACION[tipo],
    };
    // Máximo 4 visibles a la vez
    setLista((prev) => [...prev, n].slice(-4));
  }, []);

  const api = useMemo(
    () => ({
      success: (m, o) => mostrar("success", m, o),
      error: (m, o) => mostrar("error", m, o),
      warning: (m, o) => mostrar("warning", m, o),
      info: (m, o) => mostrar("info", m, o),
    }),
    [mostrar]
  );

  return (
    <NotificacionesContext.Provider value={api}>
      {children}
      {createPortal(
        <div className="notif-contenedor">
          {lista.map((n) => (
            <Notificacion key={n.id} n={n} onClose={quitar} />
          ))}
        </div>,
        document.body
      )}
    </NotificacionesContext.Provider>
  );
};

export const useToast = () => {
  const ctx = useContext(NotificacionesContext);
  if (!ctx) {
    throw new Error("useToast debe usarse dentro de <NotificacionesProvider>");
  }
  return ctx;
};
