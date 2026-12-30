import React, { useCallback, useEffect, useState } from "react";
import { ScrollText } from "lucide-react";
import api from "../api";

const formato = new Intl.DateTimeFormat("es-CO", {
  day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
});

// Quién cambió usuarios, catálogos, etc. (solo administradores)
const RegistroActividad = () => {
  const [registros, setRegistros] = useState([]);
  const [hayMas, setHayMas] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  const cargar = useCallback(async (antes) => {
    setCargando(true);
    setError("");
    try {
      const { data } = await api.get("/actividad", { params: antes ? { antes } : {} });
      setRegistros((previos) => (antes ? [...previos, ...data.registros] : data.registros));
      setHayMas(data.hayMas);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || "No se pudo cargar el registro.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  return (
    <div className="config-card">
      <div className="config-card-header">
        <ScrollText size={24} />
        <h2>Registro de Actividad</h2>
      </div>

      <div className="config-card-body">
        <p className="config-ayuda">
          Cambios en usuarios y catálogos, eliminaciones, importaciones y copias.
        </p>

        <ul className="actividad-lista">
          {registros.map((r) => (
            <li key={r.id}>
              <span>
                <strong>{r.usuario_nombre || "Usuario desconocido"}</strong> · {r.accion}
              </span>
              {r.detalle && <span className="actividad-detalle">{r.detalle}</span>}
              <small>{formato.format(new Date(r.fecha))}</small>
            </li>
          ))}
        </ul>

        {!cargando && !error && registros.length === 0 && (
          <p className="config-empty">Aún no hay actividad registrada.</p>
        )}
        {error && <p className="config-empty" role="alert">{error}</p>}
        {cargando && <p className="config-ayuda">Cargando…</p>}

        {!cargando && (hayMas || error) && (
          <button
            type="button"
            className="config-btn config-btn-full"
            onClick={() => cargar(registros.at(-1)?.id)}
          >
            {error ? "Reintentar" : "Ver más"}
          </button>
        )}
      </div>
    </div>
  );
};

export default RegistroActividad;
