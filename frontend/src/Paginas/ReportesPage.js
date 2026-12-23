import React, { useState } from "react";
import Sidebar from "../módulos/Sidebar";
import { PieLegal } from "../components/UIComun";
import Header from "../módulos/Header";
import "../Styles/ReportesPage.css";
import { ClipboardList, Wrench, Hammer, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import api from "../api";
import { useToast } from "../components/Notificaciones";


const ReportesPage = () => {
  const toast = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const [descargando, setDescargando] = useState(false);
  const user = JSON.parse(localStorage.getItem("user") || "{}");

  const urlReporte = (reporte, formato) =>
    `${api.defaults.baseURL}/reportes/${reporte}?formato=${formato}`;

  const descargarReporte = async (url, nombreArchivo) => {
    try {
      const token = localStorage.getItem("token");

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      if (!response.ok) {
        const errorTexto = await response.text();
        throw new Error(errorTexto || "Error descargando reporte");
      }

      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = objectUrl;
      link.download = nombreArchivo;
      document.body.appendChild(link);
      link.click();
      link.remove();

      window.URL.revokeObjectURL(objectUrl);
      toast.success(`Se descargó ${nombreArchivo}.`, { titulo: "Reporte listo" });
    } catch (error) {
      console.error("Error al generar el reporte:", error);
      toast.error("No se pudo generar el reporte. Intenta de nuevo.");
    } finally {
      setDescargando(false);
    }
  };

  const hoy = () => new Date().toISOString().split("T")[0];

  const REPORTES = [
    {
      id: "general",
      icono: ClipboardList,
      color: "violeta",
      titulo: "Reporte general",
      descripcion: "Estado actual de todos los equipos del inventario.",
      archivo: "Reporte_General",
    },
    {
      id: "mantenimientos",
      icono: Wrench,
      color: "azul",
      titulo: "Mantenimientos",
      descripcion: "Histórico de mantenimientos realizados.",
      archivo: "Reporte_Mantenimientos",
    },
    {
      id: "reparaciones",
      icono: Hammer,
      color: "ambar",
      titulo: "Reparaciones",
      descripcion: "Histórico de reparaciones realizadas.",
      archivo: "Reporte_Reparaciones",
    },
  ];

  const descargar = (reporte, formato) => {
    const extension = formato === "excel" ? "xlsx" : "pdf";
    setDescargando(`${reporte.id}-${formato}`);
    descargarReporte(
      urlReporte(reporte.id, formato),
      `${reporte.archivo}_${hoy()}.${extension}`
    );
  };

  return (
    <div className="admin-root">
      <Sidebar user={user} menuOpen={menuOpen} setMenuOpen={setMenuOpen} />

      <main className="admin-main">
        <Header
          title="Reportes"
          descripcion="Descarga la información del inventario en Excel o PDF"
          menuOpen={menuOpen}
          setMenuOpen={setMenuOpen}
        />

        <section className="reportes-grid">
          {REPORTES.map((r) => {
            const Icono = r.icono;
            return (
              <article key={r.id} className={`reporte-card stat-${r.color}`}>
                <span className="reporte-icono" aria-hidden="true">
                  <Icono size={22} />
                </span>
                <h3>{r.titulo}</h3>
                <p className="reporte-descripcion">{r.descripcion}</p>

                <div className="reporte-actions">
                  {["excel", "pdf"].map((formato) => {
                    const clave = `${r.id}-${formato}`;
                    const IconoFormato = formato === "excel" ? FileSpreadsheet : FileText;
                    return (
                      <button
                        key={formato}
                        type="button"
                        className={`btn-reporte btn-${formato}`}
                        onClick={() => descargar(r, formato)}
                        disabled={Boolean(descargando)}
                      >
                        {descargando === clave ? (
                          <Loader2 size={16} className="girando" />
                        ) : (
                          <IconoFormato size={16} />
                        )}
                        {descargando === clave
                          ? "Descargando…"
                          : formato === "excel" ? "Excel" : "PDF"}
                      </button>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </section>

        <PieLegal />
      </main>
    </div>
  );
};


export default ReportesPage;
