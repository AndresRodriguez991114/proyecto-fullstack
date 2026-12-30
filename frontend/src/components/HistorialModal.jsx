import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import api from "../api";
import "../Styles/HistorialModal.css";

/* ============================
   🧩 Utilidades
============================ */
const normalizar = (txt = "") =>
  txt
    .toString()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

// Clasifica cada registro según su acción, para color e ícono
const categoria = (accion = "") => {
  const a = normalizar(accion);
  if (a.startsWith("equipo editado")) return "edicion";
  if (a.startsWith("equipo registrado") || a.startsWith("equipo importado")) return "registro";
  if (a.includes("envio")) return "envio";
  if (a.startsWith("fin")) return "finalizado";
  if (a.includes("mantenimiento")) return "mantenimiento";
  if (a.includes("reparacion")) return "reparacion";
  return "otro";
};

const FILTROS = [
  { id: "todos", label: "Todos" },
  { id: "reparacion", label: "Reparación" },
  { id: "mantenimiento", label: "Mantenimiento" },
  { id: "finalizado", label: "Finalizados" },
  { id: "envio", label: "Envíos" },
  { id: "registro", label: "Registro" },
  { id: "edicion", label: "Ediciones" },
];

const ICONOS = {
  envio: <path d="M2 21l21-9L2 3v7l15 2-15 2v7z" />,
  finalizado: <path d="M9 16.2l-3.5-3.5L4 14.2l5 5 11-11-1.4-1.4z" />,
  reparacion: (
    <path d="M14.7 6.3a5 5 0 00-6.4 6.4L3 18v3h3l5.3-5.3a5 5 0 006.4-6.4l-2.2 2.2-2.2-2.2 2.2-2.2z" />
  ),
  mantenimiento: (
    <path d="M19.4 13a7.6 7.6 0 000-2l2.1-1.6-2-3.5-2.5 1a7.7 7.7 0 00-1.7-1L15 3h-4l-.4 2.6a7.7 7.7 0 00-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 000 2l-2.1 1.6 2 3.5 2.5-1a7.7 7.7 0 001.7 1L11 21h4l.4-2.6a7.7 7.7 0 001.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 110-7 3.5 3.5 0 010 7z" />
  ),
  registro: <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />,
  edicion: (
    <path d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25zM20.7 7.04a1 1 0 000-1.41l-2.34-2.34a1 1 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
  ),
  otro: <circle cx="12" cy="12" r="5" />,
};

const formatoFecha = new Intl.DateTimeFormat("es-CO", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const fechaRelativa = (fecha) => {
  const seg = Math.round((Date.now() - new Date(fecha).getTime()) / 1000);
  if (seg < 60) return "hace un momento";
  const min = Math.round(seg / 60);
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  if (d < 30) return `hace ${d} ${d === 1 ? "día" : "días"}`;
  const m = Math.round(d / 30);
  if (m < 12) return `hace ${m} ${m === 1 ? "mes" : "meses"}`;
  const y = Math.round(m / 12);
  return `hace ${y} ${y === 1 ? "año" : "años"}`;
};

/* ============================
   📜 Modal de historial
============================ */
const HistorialModal = ({ equipo, onClose }) => {
  const [registros, setRegistros] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState("todos");

  const cargar = useCallback(async () => {
    if (!equipo?.id) return;
    setCargando(true);
    setError("");
    try {
      const res = await api.get(`/historial/${equipo.id}`);
      setRegistros(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error("Error cargando historial:", err);
      setError(err.response?.data?.error || "No se pudo cargar el historial");
    } finally {
      setCargando(false);
    }
  }, [equipo?.id]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Cerrar con Escape y bloquear el scroll del fondo
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const overflowPrevio = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflowPrevio;
    };
  }, [onClose]);

  // Conteo por categoría (para los chips)
  const conteo = useMemo(() => {
    const c = { todos: registros.length };
    registros.forEach((r) => {
      const cat = categoria(r.accion);
      c[cat] = (c[cat] || 0) + 1;
    });
    return c;
  }, [registros]);

  const visibles = useMemo(() => {
    const q = normalizar(busqueda.trim());
    return registros.filter((r) => {
      if (filtro !== "todos" && categoria(r.accion) !== filtro) return false;
      if (!q) return true;
      return [r.accion, r.usuario, r.tecnico, r.diagnostico, r.acciones, r.comentario, r.estado_final]
        .some((campo) => normalizar(campo || "").includes(q));
    });
  }, [registros, busqueda, filtro]);

  const titulo = equipo?.serial || equipo?.sn || (equipo?.id ? `#${equipo.id}` : "");

  return createPortal(
    <div className="hist-overlay" onClick={onClose}>
      <div
        className="hist-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hist-titulo"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ENCABEZADO */}
        <header className="hist-header">
          <div>
            <h2 id="hist-titulo">Historial del equipo</h2>
            <p className="hist-sub">
              {titulo && <span className="hist-serial">{titulo}</span>}
              {[equipo?.tipo, equipo?.marca, equipo?.modelo].filter(Boolean).join(" · ")}
            </p>
          </div>
          <button className="hist-x" onClick={onClose} aria-label="Cerrar">
            ×
          </button>
        </header>

        {/* BUSCADOR + FILTROS */}
        {!cargando && !error && registros.length > 0 && (
          <div className="hist-tools">
            <input
              type="text"
              placeholder="Buscar en el historial (usuario, diagnóstico, comentario...)"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
            <div className="hist-chips">
              {FILTROS.filter((f) => f.id === "todos" || conteo[f.id]).map((f) => (
                <button
                  key={f.id}
                  className={`hist-chip ${filtro === f.id ? "activo" : ""}`}
                  onClick={() => setFiltro(f.id)}
                >
                  {f.label} <span>{conteo[f.id] || 0}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* CONTENIDO */}
        <div className="hist-body">
          {cargando ? (
            <ul className="hist-timeline">
              {[0, 1, 2].map((i) => (
                <li key={i} className="hist-item skeleton">
                  <span className="hist-dot" />
                  <div className="hist-card">
                    <div className="sk-line w40" />
                    <div className="sk-line w70" />
                  </div>
                </li>
              ))}
            </ul>
          ) : error ? (
            <div className="hist-vacio">
              <p>{error}</p>
              <button className="hist-reintentar" onClick={cargar}>
                Reintentar
              </button>
            </div>
          ) : registros.length === 0 ? (
            <div className="hist-vacio">
              <p>Este equipo aún no tiene movimientos registrados.</p>
            </div>
          ) : visibles.length === 0 ? (
            <div className="hist-vacio">
              <p>No hay registros que coincidan con la búsqueda.</p>
            </div>
          ) : (
            <ul className="hist-timeline">
              {visibles.map((h) => {
                const cat = categoria(h.accion);
                return (
                  <li key={h.id} className={`hist-item ${cat}`}>
                    <span className="hist-dot">
                      <svg viewBox="0 0 24 24" fill="currentColor">
                        {ICONOS[cat]}
                      </svg>
                    </span>

                    <div className="hist-card">
                      <div className="hist-card-top">
                        <span className="hist-accion">{h.accion}</span>
                        {h.estado_final && (
                          <span className="hist-estado">→ {h.estado_final}</span>
                        )}
                      </div>

                      <div className="hist-meta">
                        <span>{formatoFecha.format(new Date(h.fecha))}</span>
                        <span className="hist-rel">({fechaRelativa(h.fecha)})</span>
                        <span className="hist-user">
                          {h.usuario || "Usuario desconocido"}
                        </span>
                      </div>

                      {(h.tecnico || h.diagnostico || h.acciones || h.comentario) && (
                        <dl className="hist-detalle">
                          {h.tecnico && (
                            <>
                              <dt>Técnico</dt>
                              <dd>{h.tecnico}</dd>
                            </>
                          )}
                          {h.diagnostico && (
                            <>
                              <dt>Diagnóstico</dt>
                              <dd>{h.diagnostico}</dd>
                            </>
                          )}
                          {h.acciones && (
                            <>
                              <dt>Acciones</dt>
                              <dd>{h.acciones}</dd>
                            </>
                          )}
                          {h.comentario && (
                            <>
                              <dt>Comentario</dt>
                              <dd>{h.comentario}</dd>
                            </>
                          )}
                        </dl>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* PIE */}
        <footer className="hist-footer">
          {!cargando && !error && registros.length > 0 && (
            <span>
              {visibles.length === registros.length
                ? `${registros.length} ${registros.length === 1 ? "registro" : "registros"}`
                : `${visibles.length} de ${registros.length} registros`}
            </span>
          )}
          <button className="hist-cerrar" onClick={onClose}>
            Cerrar
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
};

export default HistorialModal;
