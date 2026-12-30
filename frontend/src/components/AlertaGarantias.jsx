import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ShieldAlert, ChevronRight } from "lucide-react";
import api from "../api";
import { textoDia } from "../fechas";
import { textoDias } from "./tiempoEnTaller";

const MAX_VISIBLES = 5;

/* Aviso en Inicio con las garantías que vencen pronto.
   Si no hay ninguna, no ocupa espacio. */
const AlertaGarantias = () => {
  const navigate = useNavigate();
  const [datos, setDatos] = useState({ aviso: 0, equipos: [] });
  const [fallo, setFallo] = useState(false);

  useEffect(() => {
    let activo = true;
    api
      .get("/equipos/garantias-por-vencer")
      .then(({ data }) => activo && setDatos(data))
      .catch((err) => {
        console.error("Error revisando garantías:", err);
        if (activo) setFallo(true);
      });
    return () => {
      activo = false;
    };
  }, []);

  if (fallo) {
    return <p className="demorados-fallo">No se pudo revisar si hay garantías por vencer.</p>;
  }

  const { aviso, equipos } = datos;
  if (equipos.length === 0) return null;
  const resto = equipos.length - MAX_VISIBLES;

  return (
    <section className="demorados garantias" aria-labelledby="garantias-titulo">
      <div className="demorados-cabecera">
        <ShieldAlert size={22} aria-hidden="true" />
        <div>
          <h2 id="garantias-titulo">
            {equipos.length === 1 ? "1 garantía por vencer" : `${equipos.length} garantías por vencer`}
          </h2>
          <p>Vencen en los próximos {aviso} días.</p>
        </div>
      </div>

      <ul>
        {equipos.slice(0, MAX_VISIBLES).map((e) => (
          <li key={e.id}>
            <button
              type="button"
              className="demorados-equipo demorados-enlace"
              onClick={() => navigate(`/equipo/${e.id}`)}
            >
              <strong>{e.serial}</strong>
              <small>{[e.tipo, e.marca, e.modelo].filter(Boolean).join(" · ")}</small>
            </button>
            <span className="garantias-fecha">{textoDia(e.garantia_hasta)}</span>
            <span className="demorados-dias">{textoDias(e.dias)}</span>
          </li>
        ))}
      </ul>

      {resto > 0 && (
        <button type="button" className="demorados-ver" onClick={() => navigate("/equipos")}>
          Y {resto} más en Equipos
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      )}
    </section>
  );
};

export default AlertaGarantias;
