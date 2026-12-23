import React from "react";
import { Inbox, SearchX } from "lucide-react";
import "../Styles/UIComun.css";

/* =========================================================
   🏷️ ETIQUETA DE ESTADO CON COLOR
   ========================================================= */
const normalizar = (txt = "") =>
  txt
    .toString()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

const ESTADOS = {
  activo: "activo",
  mantenimiento: "mantenimiento",
  reparacion: "reparacion",
  retirado: "retirado",
  "listo para envio": "envio",
  // Diademas
  buena: "activo",
  danada: "retirado",
  "en reparacion": "reparacion",
  "dada de baja": "otro",
};

// Cómo se muestran los estados que en la base de datos están sin tilde
const ETIQUETAS = {
  reparacion: "Reparación",
  "listo para envio": "Listo para envío",
};

export const textoEstado = (estado) =>
  ETIQUETAS[normalizar(estado)] || estado;

export const EstadoBadge = ({ estado }) => {
  if (!estado) return <span className="estado-badge otro">Sin estado</span>;
  const clase = ESTADOS[normalizar(estado)] || "otro";
  return <span className={`estado-badge ${clase}`}>{textoEstado(estado)}</span>;
};

/* =========================================================
   📊 TARJETA DE ESTADÍSTICA
   valor null/undefined/"-" muestra un esqueleto de carga.
   color: violeta | azul | ambar | verde | rosa | gris
   ========================================================= */
export const TarjetaStat = ({ icono: Icono, valor, etiqueta, detalle, color = "violeta" }) => {
  const cargando = valor === null || valor === undefined || valor === "-";
  return (
    <div className={`stat-card stat-${color}`}>
      {Icono && (
        <span className="stat-icono" aria-hidden="true">
          <Icono size={22} strokeWidth={2} />
        </span>
      )}
      <div className="stat-texto">
        {cargando ? (
          <span className="stat-valor sk-valor" aria-label="Cargando" />
        ) : (
          <span className="stat-valor">{valor}</span>
        )}
        <span className="stat-etiqueta">{etiqueta}</span>
        {detalle && <span className="stat-detalle">{detalle}</span>}
      </div>
    </div>
  );
};

/* =========================================================
   ⚖️ PIE DE PÁGINA (el año se calcula solo)
   ========================================================= */
export const PieLegal = ({ className = "" }) => (
  <footer className={`admin-legal ${className}`.trim()}>
    © {new Date().getFullYear()} Cloud + Inventory. Todos los derechos reservados.
  </footer>
);

/* =========================================================
   ⏳ FILAS DE CARGA (skeleton) PARA TABLAS
   Se usan dentro de <tbody> para que el encabezado se vea.
   ========================================================= */
export const FilasCargando = ({ columnas, filas = 6 }) => (
  <>
    {Array.from({ length: filas }).map((_, i) => (
      <tr key={i} className="fila-skeleton" aria-hidden="true">
        {Array.from({ length: columnas }).map((__, j) => (
          <td key={j}>
            <span
              className="sk-celda"
              style={{ width: `${55 + ((i * 7 + j * 13) % 40)}%` }}
            />
          </td>
        ))}
      </tr>
    ))}
  </>
);

/* =========================================================
   📭 FILA DE ESTADO VACÍO PARA TABLAS
   filtrado = true cuando hay datos pero la búsqueda no encontró nada
   ========================================================= */
export const FilaVacia = ({
  columnas,
  titulo,
  mensaje,
  filtrado = false,
  accion,
}) => {
  const Icono = filtrado ? SearchX : Inbox;
  return (
    <tr className="fila-vacia">
      <td colSpan={columnas}>
        <div className="estado-vacio">
          <span className="estado-vacio-icono">
            <Icono size={28} strokeWidth={1.6} />
          </span>
          <strong>
            {titulo || (filtrado ? "Sin resultados" : "No hay registros")}
          </strong>
          {(mensaje || filtrado) && (
            <p>
              {mensaje ||
                "Ningún registro coincide con la búsqueda o los filtros aplicados."}
            </p>
          )}
          {accion && (
            <button className="estado-vacio-btn" onClick={accion.onClick}>
              {accion.label}
            </button>
          )}
        </div>
      </td>
    </tr>
  );
};
