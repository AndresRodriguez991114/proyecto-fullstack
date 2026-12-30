import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Laptop,
  Wrench,
  Truck,
  Users,
  Headphones,
  BarChart2,
  ChevronRight,
} from "lucide-react";
import Sidebar from "../módulos/Sidebar";
import Header from "../módulos/Header";
import api from "../api";
import AlertaDemorados from "./AlertaDemorados";
import AlertaGarantias from "./AlertaGarantias";
import GraficasEquipos from "./GraficasEquipos";
import { TarjetaStat, PieLegal } from "./UIComun";
import "../Styles/InicioPage.css";

const largo = (data) => (Array.isArray(data) ? data.length : 0);

const fechaDeHoy = () => {
  const texto = new Date().toLocaleDateString("es-CO", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};

/**
 * Página de inicio. La usan /inicio (administrador, muestra usuarios)
 * y /dashboard (cualquier usuario, muestra diademas).
 */
const PanelInicio = ({ esAdmin = false }) => {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const raw = localStorage.getItem("user");
  const user = raw ? JSON.parse(raw) : null;

  // null = cargando, "–" = no se pudo cargar
  const [stats, setStats] = useState({
    equipos: null,
    reparaciones: null,
    envios: null,
    usuarios: null,
    diademas: null,
  });

  useEffect(() => {
    let activo = true;
    const poner = (campo, valor) => {
      if (activo) setStats((prev) => ({ ...prev, [campo]: valor }));
    };

    Promise.all([
      api.get("/equipos"),
      api.get("/equipos/resumen-estados"),
      api.get("/equipos/listos-envio"),
    ])
      .then(([resEquipos, resEstados, resEnvios]) => {
        const reparaciones = Array.isArray(resEstados.data)
          ? resEstados.data.reduce((suma, e) => suma + (Number(e.total) || 0), 0)
          : 0;
        poner("equipos", largo(resEquipos.data));
        poner("reparaciones", reparaciones);
        poner("envios", largo(resEnvios.data));
      })
      .catch((err) => {
        console.error("Error cargando estadísticas:", err);
        ["equipos", "reparaciones", "envios"].forEach((c) => poner(c, "–"));
      });

    // El cuarto dato va aparte: si falla, no afecta lo demás
    if (esAdmin) {
      api
        .get("/usuarios")
        // Solo los activos: los desactivados ya no tienen acceso
        .then(({ data }) => poner("usuarios", largo(Array.isArray(data) ? data.filter((u) => u.activo !== false) : data)))
        .catch(() => poner("usuarios", "–"));
    } else {
      api
        .get("/diademas")
        .then(({ data }) => poner("diademas", largo(data)))
        .catch(() => poner("diademas", "–"));
    }

    return () => {
      activo = false;
    };
  }, [esAdmin]);

  const atajos = [
    { ruta: "/equipos", icono: Laptop, titulo: "Equipos", texto: "Registrar y buscar equipos", color: "violeta" },
    { ruta: "/reparacion", icono: Wrench, titulo: "Reparaciones", texto: "Mantenimiento y reparación", color: "ambar" },
    { ruta: "/envios", icono: Truck, titulo: "Envíos", texto: "Equipos listos para enviar", color: "azul" },
    esAdmin
      ? { ruta: "/reportes", icono: BarChart2, titulo: "Reportes", texto: "Descargar Excel y PDF", color: "verde" }
      : { ruta: "/diademas", icono: Headphones, titulo: "Diademas", texto: "Recepción de diademas", color: "verde" },
  ];

  return (
    <div className="admin-root">
      <Sidebar user={user} menuOpen={menuOpen} setMenuOpen={setMenuOpen} />

      <main className="admin-main">
        <Header
          title="Inicio"
          descripcion="Resumen general del inventario"
          menuOpen={menuOpen}
          setMenuOpen={setMenuOpen}
        />

        {/* SALUDO */}
        <section className="inicio-hero">
          <div>
            <h1>¡Hola, {user?.nombre || "Usuario"}!</h1>
            <p>Bienvenido al panel de Cloud + Inventory.</p>
          </div>
          <span className="inicio-fecha">{fechaDeHoy()}</span>
        </section>

        {/* ESTADÍSTICAS */}
        <section className="inicio-stats">
          <TarjetaStat icono={Laptop} color="violeta" valor={stats.equipos}
            etiqueta="Equipos registrados" detalle="En todo el inventario" />
          <TarjetaStat icono={Wrench} color="ambar" valor={stats.reparaciones}
            etiqueta="Reparaciones activas" detalle="Mantenimiento o reparación" />
          <TarjetaStat icono={Truck} color="azul" valor={stats.envios}
            etiqueta="Listos para envío" detalle="Esperando ser enviados" />
          {esAdmin ? (
            <TarjetaStat icono={Users} color="verde" valor={stats.usuarios}
              etiqueta="Usuarios" detalle="Con acceso al sistema" />
          ) : (
            <TarjetaStat icono={Headphones} color="verde" valor={stats.diademas}
              etiqueta="Diademas" detalle="Recibidas en total" />
          )}
        </section>

        {/* EQUIPOS DEMORADOS EN EL TALLER */}
        <AlertaDemorados />

        {/* GARANTÍAS POR VENCER */}
        <AlertaGarantias />

        {/* ACCESOS RÁPIDOS */}
        <section className="inicio-atajos">
          <h2>Accesos rápidos</h2>

          <div className="atajos-grid">
            {atajos.map(({ ruta, icono: Icono, titulo, texto, color }) => (
              <button
                key={ruta}
                type="button"
                className={`atajo-card stat-${color}`}
                onClick={() => navigate(ruta)}
              >
                <span className="atajo-icono" aria-hidden="true">
                  <Icono size={22} />
                </span>
                <span className="atajo-texto">
                  <strong>{titulo}</strong>
                  <small>{texto}</small>
                </span>
                <ChevronRight className="atajo-flecha" size={18} aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>

        {/* GRÁFICAS */}
        <GraficasEquipos />

        <PieLegal />
      </main>
    </div>
  );
};

export default PanelInicio;
