import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ChevronRight } from "lucide-react";
import api from "../api";
import { EstadoBadge } from "./UIComun";
import { DIAS_DEMORA, filtrarDemorados, textoDias } from "./tiempoEnTaller";

const MAX_VISIBLES = 5;

/* Aviso en Inicio con los equipos que llevan demasiado en el taller.
   Si no hay ninguno, no ocupa espacio. */
const AlertaDemorados = () => {
  const navigate = useNavigate();
  const [demorados, setDemorados] = useState([]);
  const [fallo, setFallo] = useState(false);

  useEffect(() => {
    let activo = true;
    api
      .get("/equipos/en-proceso")
      .then(({ data }) => activo && setDemorados(filtrarDemorados(data)))
      .catch((err) => {
        console.error("Error revisando equipos demorados:", err);
        if (activo) setFallo(true);
      });
    return () => {
      activo = false;
    };
  }, []);

  if (fallo) {
    return <p className="demorados-fallo">No se pudo revisar si hay reparaciones demoradas.</p>;
  }
  if (demorados.length === 0) return null;

  const resto = demorados.length - MAX_VISIBLES;

  return (
    <section className="demorados" aria-labelledby="demorados-titulo">
      <div className="demorados-cabecera">
        <AlertTriangle size={22} aria-hidden="true" />
        <div>
          <h2 id="demorados-titulo">
            {demorados.length === 1
              ? "1 equipo demorado en el taller"
              : `${demorados.length} equipos demorados en el taller`}
          </h2>
          <p>Con {DIAS_DEMORA} días o más en reparación o mantenimiento.</p>
        </div>
      </div>

      <ul>
        {demorados.slice(0, MAX_VISIBLES).map((e) => (
          <li key={e.id}>
            <span className="demorados-equipo">
              <strong>{e.serial}</strong>
              <small>{[e.tipo, e.marca, e.modelo].filter(Boolean).join(" · ")}</small>
            </span>
            <EstadoBadge estado={e.estado} />
            <span className="demorados-dias">{textoDias(e.dias)}</span>
          </li>
        ))}
      </ul>

      <button type="button" className="demorados-ver" onClick={() => navigate("/reparacion")}>
        {resto > 0 ? `Ver todos (${resto} más)` : "Ver en Reparaciones"}
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </section>
  );
};

export default AlertaDemorados;
