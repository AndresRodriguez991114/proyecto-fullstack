import React, { useEffect, useState } from "react";
import "../Styles/AvisoServidor.css";

/* Banda fija que aparece cuando el servidor tarda en responder
   (normalmente porque Render lo durmió por inactividad). */
const AvisoServidor = () => {
  const [lento, setLento] = useState(false);

  useEffect(() => {
    const alCambiar = (e) => setLento(Boolean(e.detail?.lento));
    window.addEventListener("estado-servidor", alCambiar);
    return () => window.removeEventListener("estado-servidor", alCambiar);
  }, []);

  if (!lento) return null;

  return (
    <div className="aviso-servidor" role="status" aria-live="polite">
      <span className="aviso-servidor-spinner" aria-hidden="true" />
      <span>
        <strong>Conectando con el servidor…</strong> Si estuvo inactivo, puede tardar hasta un
        minuto en despertar. No cierres la página.
      </span>
    </div>
  );
};

export default AvisoServidor;
