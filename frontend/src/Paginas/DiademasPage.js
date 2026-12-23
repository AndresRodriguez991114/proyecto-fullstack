import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Trash2, Headphones } from "lucide-react";
import Sidebar from "../módulos/Sidebar";
import Header from "../módulos/Header";
import api from "../api";
import { esAdmin } from "../auth/sesion";
import ConfirmModal from "../components/ConfirmModal";
import { useToast } from "../components/Notificaciones";
import { EstadoBadge, FilasCargando, FilaVacia } from "../components/UIComun";
import "../Styles/EquiposPage.css";
import "../Styles/Diademas.css";

const ESTADOS = ["Buena", "Dañada", "En reparación", "Dada de baja"];
const hoy = () => new Date().toLocaleDateString("en-CA"); // AAAA-MM-DD en hora local

const FORM_VACIO = {
  serial: "",
  marca: "",
  modelo: "",
  estado: "Buena",
  departamento_id: "",
  entregado_por: "",
  fecha_recepcion: "",
  observaciones: "",
};

const sinTildes = (t) =>
  String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const formatoFecha = (f) => {
  if (!f) return "";
  const [a, m, d] = String(f).slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
};

const DiademasPage = () => {
  const toast = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const user = JSON.parse(localStorage.getItem("user") || "{}");
  const admin = esAdmin(user);

  const [diademas, setDiademas] = useState([]);
  const [departamentos, setDepartamentos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [noActivado, setNoActivado] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");

  const [form, setForm] = useState(null); // null = modal cerrado
  const [editandoId, setEditandoId] = useState(null);
  const [errorForm, setErrorForm] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [aEliminar, setAEliminar] = useState(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const { data } = await api.get("/diademas");
      setDiademas(data);
      setNoActivado(false);
    } catch (err) {
      if (err.response?.status === 503) setNoActivado(true);
      else toast.error("No se pudieron cargar las diademas.");
    } finally {
      setCargando(false);
    }
  }, [toast]);

  useEffect(() => {
    cargar();
    api.get("/departamentos").then(({ data }) => setDepartamentos(data)).catch(() => {});
  }, [cargar]);

  const filtradas = useMemo(() => {
    const terminos = sinTildes(busqueda).split(/\s+/).filter(Boolean);
    return diademas.filter((d) => {
        if (filtroEstado && d.estado !== filtroEstado) return false;
        const texto = sinTildes(
          [d.serial, d.marca, d.modelo, d.departamento, d.entregado_por, d.recibido_por, d.observaciones].join(" ")
        );
        return terminos.every((t) => texto.includes(t));
    });
  }, [diademas, filtroEstado, busqueda]);

  const conteo = (estado) => diademas.filter((d) => d.estado === estado).length;

  /* ---------- Formulario ---------- */
  const abrirNueva = () => {
    setEditandoId(null);
    setForm({ ...FORM_VACIO, fecha_recepcion: hoy() });
    setErrorForm("");
  };

  const abrirEditar = (d) => {
    setEditandoId(d.id);
    setForm({
      serial: d.serial || "",
      marca: d.marca || "",
      modelo: d.modelo || "",
      estado: d.estado || "Buena",
      departamento_id: d.departamento_id || "",
      entregado_por: d.entregado_por || "",
      fecha_recepcion: d.fecha_recepcion ? String(d.fecha_recepcion).slice(0, 10) : "",
      observaciones: d.observaciones || "",
    });
    setErrorForm("");
  };

  const cambiar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));

  const guardar = async (e) => {
    e.preventDefault();
    if (!form.serial.trim()) return setErrorForm("El serial es obligatorio.");

    setGuardando(true);
    setErrorForm("");
    try {
      if (editandoId) {
        await api.put(`/diademas/${editandoId}`, form);
        toast.success("Los cambios se guardaron.", { titulo: "Diadema actualizada" });
      } else {
        await api.post("/diademas", form);
        toast.success(`La diadema ${form.serial.trim()} quedó registrada.`, { titulo: "Diadema recibida" });
      }
      setForm(null);
      cargar();
    } catch (err) {
      setErrorForm(err.response?.data?.error || "No se pudo guardar. Intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async () => {
    if (!aEliminar) return;
    try {
      await api.delete(`/diademas/${aEliminar.id}`);
      toast.success("La diadema se eliminó.", { titulo: "Diadema eliminada" });
      cargar();
    } catch (err) {
      toast.error(err.response?.data?.error || "No se pudo eliminar la diadema.");
    } finally {
      setAEliminar(null);
    }
  };

  const COLUMNAS = 8;

  return (
    <div className="admin-root">
      <Sidebar user={user} menuOpen={menuOpen} setMenuOpen={setMenuOpen} />

      <main className="admin-main diademas-page">
        <Header title="Recepción de Diademas" menuOpen={menuOpen} setMenuOpen={setMenuOpen} />

        <section className="inicio-stats">
          <div className="stat-card">
            <h2>{cargando ? "-" : diademas.length}</h2>
            <p>Diademas recibidas</p>
          </div>
          <div className="stat-card">
            <h2>{cargando ? "-" : conteo("Buena")}</h2>
            <p>En buen estado</p>
          </div>
          <div className="stat-card">
            <h2>{cargando ? "-" : conteo("Dañada") + conteo("En reparación")}</h2>
            <p>Dañadas o en reparación</p>
          </div>
        </section>

        <div className="btn-wrap">
          <button className="btn-crear" onClick={abrirNueva} disabled={noActivado}>
            + Recibir diadema
          </button>
        </div>

        {noActivado ? (
          <section className="tabla-contenedor diademas-no-activado">
            <Headphones size={32} strokeWidth={1.6} />
            <h2>El módulo de diademas aún no está activado</h2>
            <p>
              Falta crear la tabla en la base de datos. Pídele al administrador que ejecute el
              archivo <code>backend/sql/crear_diademas.sql</code> en Supabase.
            </p>
          </section>
        ) : (
          <>
            <div className="equipos-toolbar">
              <div className="toolbar-left">
                <div className="buscador-equipos">
                  <input
                    type="search"
                    placeholder="Buscar por serial, marca, quien la entregó…"
                    aria-label="Buscar diademas"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                  />
                  <select
                    className="diademas-filtro"
                    aria-label="Filtrar por estado"
                    value={filtroEstado}
                    onChange={(e) => setFiltroEstado(e.target.value)}
                  >
                    <option value="">Todos los estados</option>
                    {ESTADOS.map((e) => (
                      <option key={e} value={e}>{e}</option>
                    ))}
                  </select>
                  {(busqueda || filtroEstado) && (
                    <span className="buscador-resultados">
                      {filtradas.length} resultado{filtradas.length === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <section className="tabla-contenedor panel-slide">
              <h2>Diademas recibidas</h2>
              <table className="tabla-admin tabla-diademas">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Serial</th>
                    <th>Marca / Modelo</th>
                    <th>Estado</th>
                    <th>Departamento</th>
                    <th>Entregada por</th>
                    <th>Recibida por</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {cargando ? (
                    <FilasCargando columnas={COLUMNAS} filas={5} />
                  ) : filtradas.length === 0 ? (
                    <FilaVacia
                      columnas={COLUMNAS}
                      filtrado={diademas.length > 0}
                      titulo={diademas.length === 0 ? "Aún no hay diademas registradas" : undefined}
                      mensaje={diademas.length === 0 ? "Registra la primera con el botón “Recibir diadema”." : undefined}
                    />
                  ) : (
                    filtradas.map((d) => (
                      <tr key={d.id}>
                        <td data-label="Fecha">{formatoFecha(d.fecha_recepcion)}</td>
                        <td data-label="Serial"><strong>{d.serial}</strong></td>
                        <td data-label="Marca / Modelo">{[d.marca, d.modelo].filter(Boolean).join(" ") || "—"}</td>
                        <td data-label="Estado"><EstadoBadge estado={d.estado} /></td>
                        <td data-label="Departamento">{d.departamento || "—"}</td>
                        <td data-label="Entregada por">{d.entregado_por || "—"}</td>
                        <td data-label="Recibida por">{d.recibido_por || "—"}</td>
                        <td data-label="Acciones" className="col-acciones">
                          <button
                            className="btn-small btn-edit"
                            title="Editar"
                            aria-label={`Editar diadema ${d.serial}`}
                            onClick={() => abrirEditar(d)}
                          >
                            <Pencil size={16} />
                          </button>
                          {admin && (
                            <button
                              className="btn-small btn-delete"
                              title="Eliminar"
                              aria-label={`Eliminar diadema ${d.serial}`}
                              onClick={() => setAEliminar(d)}
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          </>
        )}

        {form && (
          <div className="equipos-overlay" onClick={guardando ? undefined : () => setForm(null)}>
            <form
              className="equipos-modal diademas-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="diadema-titulo"
              onClick={(e) => e.stopPropagation()}
              onSubmit={guardar}
            >
              <h2 id="diadema-titulo">{editandoId ? "Editar diadema" : "Recibir diadema"}</h2>

              <div className="form-row">
                <input placeholder="Serial *" value={form.serial} onChange={cambiar("serial")} autoFocus />
                <input
                  type="date"
                  aria-label="Fecha de recepción"
                  value={form.fecha_recepcion}
                  onChange={cambiar("fecha_recepcion")}
                />
              </div>

              <div className="form-row">
                <input placeholder="Marca (ej. Jabra)" value={form.marca} onChange={cambiar("marca")} />
                <input placeholder="Modelo" value={form.modelo} onChange={cambiar("modelo")} />
              </div>

              <div className="form-row">
                <select aria-label="Estado" value={form.estado} onChange={cambiar("estado")}>
                  {ESTADOS.map((e) => (
                    <option key={e} value={e}>{e}</option>
                  ))}
                </select>
                <select aria-label="Departamento" value={form.departamento_id} onChange={cambiar("departamento_id")}>
                  <option value="">Departamento</option>
                  {departamentos.map((d) => (
                    <option key={d.id} value={d.id}>{d.nombre}</option>
                  ))}
                </select>
              </div>

              <div className="form-row">
                <input
                  placeholder="¿Quién la entregó?"
                  value={form.entregado_por}
                  onChange={cambiar("entregado_por")}
                />
              </div>

              <div className="form-row full">
                <textarea
                  placeholder="Observaciones (estado físico, accesorios…)"
                  value={form.observaciones}
                  onChange={cambiar("observaciones")}
                />
              </div>

              {errorForm && <div className="form-error-box">{errorForm}</div>}

              <button type="submit" className="equipos-btn-save" disabled={guardando}>
                {guardando ? "Guardando…" : "Guardar"}
              </button>
              <button
                type="button"
                className="equipos-btn-close"
                onClick={() => setForm(null)}
                disabled={guardando}
              >
                Cancelar
              </button>
            </form>
          </div>
        )}

        <ConfirmModal
          show={Boolean(aEliminar)}
          title="Eliminar diadema"
          message={`¿Seguro que quieres eliminar la diadema ${aEliminar?.serial || ""}? Esta acción no se puede deshacer.`}
          onConfirm={eliminar}
          onCancel={() => setAEliminar(null)}
        />

        <footer className="admin-legal">
          © 2025 Cloud + Inventory. Todos los derechos reservados.
        </footer>
      </main>
    </div>
  );
};

export default DiademasPage;
