import React, { useEffect, useState } from "react";
import { Palette, Sun, Moon, MonitorSmartphone, Check } from "lucide-react";
import { leerPreferencia, aplicarTema, escucharTema } from "../tema";

const OPCIONES = [
  { valor: "light", texto: "Claro", icono: Sun },
  { valor: "dark", texto: "Oscuro", icono: Moon },
  { valor: "auto", texto: "Automático", icono: MonitorSmartphone },
];

// Apariencia: el tema elegido aquí y el botón del encabezado están sincronizados
const AjustesGenerales = () => {
  const [tema, setTema] = useState(leerPreferencia);

  useEffect(() => escucharTema(() => setTema(leerPreferencia())), []);

  return (
    <div className="config-card" id="ajustes-generales">

      <div className="config-card-header">
        <Palette size={24} />
        <h2>Apariencia</h2>
      </div>

      <div className="config-card-body">
        <p className="config-ayuda">
          Elige cómo se ve el sistema en este navegador. Automático usa el tema de tu dispositivo.
        </p>

        <div className="config-temas" role="radiogroup" aria-label="Tema">
          {OPCIONES.map(({ valor, texto, icono: Icono }) => {
            const activo = tema === valor;
            return (
              <button
                key={valor}
                type="button"
                role="radio"
                aria-checked={activo}
                className={`config-tema ${valor} ${activo ? "activo" : ""}`}
                onClick={() => aplicarTema(valor)}
              >
                <span className="config-tema-muestra" aria-hidden="true">
                  <Icono size={20} />
                </span>
                <span className="config-tema-texto">{texto}</span>
                {activo && <Check size={16} className="config-tema-check" />}
              </button>
            );
          })}
        </div>
      </div>

    </div>
  );
};

export default AjustesGenerales;
