import React, { useEffect, useState } from "react";
import api from "../api";
import "../Styles/GraficasEquipos.css";

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const nombreMes = (aaaamm) => {
  const [a, m] = aaaamm.split("-").map(Number);
  return `${MESES[m - 1]} ${String(a).slice(2)}`;
};

const MAX_BARRAS = 6; // el resto se agrupa en "Otros"

// Deja las primeras N categorías y suma el resto en "Otros"
const agrupar = (datos) => {
  if (datos.length <= MAX_BARRAS) return datos;
  const visibles = datos.slice(0, MAX_BARRAS - 1);
  const otros = datos.slice(MAX_BARRAS - 1).reduce((s, d) => s + d.total, 0);
  return [...visibles, { nombre: `Otros (${datos.length - MAX_BARRAS + 1})`, total: otros }];
};

/* Tooltip que sigue al puntero dentro de la tarjeta */
const useTooltip = () => {
  const [tip, setTip] = useState(null);
  const mostrar = (e, contenido) => {
    const caja = e.currentTarget.closest(".graf-card").getBoundingClientRect();
    setTip({ x: e.clientX - caja.left, y: e.clientY - caja.top, contenido });
  };
  const ocultar = () => setTip(null);
  const nodo = tip && (
    <div className="graf-tooltip" style={{ left: tip.x, top: tip.y }} role="tooltip">
      {tip.contenido}
    </div>
  );
  return { mostrar, ocultar, nodo };
};

/* Barras horizontales de una sola serie (cuántos equipos por categoría) */
const BarrasHorizontales = ({ titulo, datos, total }) => {
  const { mostrar, ocultar, nodo } = useTooltip();
  const filas = agrupar(datos);
  const max = Math.max(1, ...filas.map((d) => d.total));

  return (
    <div className="graf-card">
      <h3>{titulo}</h3>
      {filas.length === 0 ? (
        <p className="graf-vacio">Sin datos</p>
      ) : (
        <ul className="graf-barras" aria-label={titulo}>
          {filas.map((d) => {
            const pct = total ? Math.round((d.total / total) * 100) : 0;
            const contenido = (
              <>
                <strong>{d.nombre}</strong>
                <span>{d.total} equipo{d.total === 1 ? "" : "s"} · {pct}%</span>
              </>
            );
            return (
              <li
                key={d.nombre}
                className="graf-fila"
                tabIndex={0}
                aria-label={`${d.nombre}: ${d.total} equipos, ${pct}%`}
                onMouseMove={(e) => mostrar(e, contenido)}
                onMouseLeave={ocultar}
                onFocus={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  mostrar({ currentTarget: e.currentTarget, clientX: r.left + r.width / 2, clientY: r.top }, contenido);
                }}
                onBlur={ocultar}
              >
                <span className="graf-etiqueta" title={d.nombre}>{d.nombre}</span>
                <span className="graf-pista">
                  <span className="graf-barra" style={{ width: `${(d.total / max) * 100}%` }} />
                </span>
                <span className="graf-valor">{d.total}</span>
              </li>
            );
          })}
        </ul>
      )}
      {nodo}
    </div>
  );
};

/* Columnas agrupadas por mes: dos series (reparaciones y envíos) */
const ActividadMensual = ({ datos }) => {
  const { mostrar, ocultar, nodo } = useTooltip();
  const max = Math.max(1, ...datos.flatMap((d) => [d.reparaciones, d.envios]));
  const series = [
    { clave: "reparaciones", nombre: "Entradas a reparación" },
    { clave: "envios", nombre: "Envíos finalizados" },
  ];

  return (
    <div className="graf-card graf-ancha">
      <div className="graf-cabecera">
        <h3>Actividad de los últimos 6 meses</h3>
        <ul className="graf-leyenda">
          {series.map((s, i) => (
            <li key={s.clave}>
              <span className={`graf-muestra serie-${i + 1}`} />
              {s.nombre}
            </li>
          ))}
        </ul>
      </div>

      <div className="graf-columnas" role="list" aria-label="Actividad por mes">
        {datos.map((d) => {
          const contenido = (
            <>
              <strong>{nombreMes(d.mes)}</strong>
              {series.map((s, i) => (
                <span key={s.clave} className="graf-tip-fila">
                  <span className={`graf-muestra serie-${i + 1}`} />
                  {s.nombre}: <b>{d[s.clave]}</b>
                </span>
              ))}
            </>
          );
          return (
            <div
              key={d.mes}
              className="graf-mes"
              role="listitem"
              tabIndex={0}
              aria-label={`${nombreMes(d.mes)}: ${d.reparaciones} entradas a reparación, ${d.envios} envíos`}
              onMouseMove={(e) => mostrar(e, contenido)}
              onMouseLeave={ocultar}
              onFocus={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                mostrar({ currentTarget: e.currentTarget, clientX: r.left + r.width / 2, clientY: r.top + 20 }, contenido);
              }}
              onBlur={ocultar}
            >
              <div className="graf-par">
                {series.map((s, i) => (
                  <div key={s.clave} className="graf-col-envoltura">
                    <span className="graf-col-valor">{d[s.clave]}</span>
                    <span
                      className={`graf-col serie-${i + 1}`}
                      style={{ height: `${(d[s.clave] / max) * 100}%` }}
                    />
                  </div>
                ))}
              </div>
              <span className="graf-mes-nombre">{nombreMes(d.mes)}</span>
            </div>
          );
        })}
      </div>
      {nodo}
    </div>
  );
};

/* Sección completa del dashboard */
const GraficasEquipos = () => {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let vigente = true;
    api
      .get("/equipos/estadisticas")
      .then(({ data }) => vigente && setDatos(data))
      .catch(() => vigente && setError(true));
    return () => {
      vigente = false;
    };
  }, []);

  if (error) {
    return (
      <section className="graficas-equipos">
        <p className="graf-vacio">No se pudieron cargar las gráficas.</p>
      </section>
    );
  }

  if (!datos) {
    return (
      <section className="graficas-equipos" aria-busy="true">
        <h2>Resumen del inventario</h2>
        <div className="graf-grid">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="graf-card graf-cargando" />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="graficas-equipos">
      <h2>Resumen del inventario</h2>
      <div className="graf-grid">
        <ActividadMensual datos={datos.porMes} />
        <BarrasHorizontales titulo="Equipos por estado" datos={datos.porEstado} total={datos.total} />
        <BarrasHorizontales titulo="Equipos por departamento" datos={datos.porDepartamento} total={datos.total} />
        <BarrasHorizontales titulo="Equipos por marca" datos={datos.porMarca} total={datos.total} />
        <BarrasHorizontales titulo="Equipos por tipo" datos={datos.porTipo} total={datos.total} />
      </div>
    </section>
  );
};

export default GraficasEquipos;
