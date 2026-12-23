import React, { useState, useEffect } from "react";
import { Sun, Moon } from "lucide-react";
import { leerTema, aplicarTema, escucharTema } from "../tema";

const ThemeToggle = () => {
  const [tema, setTema] = useState(leerTema);

  // Si otro componente (por ejemplo Configuración) cambia el tema, se refleja aquí
  useEffect(() => escucharTema(setTema), []);

  const oscuro = tema === "dark";
  const etiqueta = oscuro ? "Cambiar a modo claro" : "Cambiar a modo oscuro";

  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={() => aplicarTema(oscuro ? "light" : "dark")}
      title={etiqueta}
      aria-label={etiqueta}
    >
      {oscuro ? <Moon size={18} /> : <Sun size={18} />}
    </button>
  );
};

export default ThemeToggle;
