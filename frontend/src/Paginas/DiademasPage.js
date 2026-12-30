import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Trash2, Headphones, CheckCircle2, AlertTriangle, Search, Plus, X } from "lucide-react";
import Sidebar from "../módulos/Sidebar";
import Header from "../módulos/Header";
import api from "../api";
import { esAdmin } from "../auth/sesion";
import ConfirmModal from "../components/ConfirmModal";
import { useToast } from "../components/Notificaciones";
import { EstadoBadge, FilasCargando, FilaVacia, PieLegal, TarjetaStat } from "../components/UIComun";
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
        <Header
          title="Diademas"
          descripcion="Recepción de diademas y su estado"
          menuOpen={menuOpen}
          setMenuOpen={setMenuOpen}
        />

        <section className="inicio-stats">
          <TarjetaStat icono={Headphones} color="violeta" valor={cargando ? null : diademas.length}
            etiqueta="Diademas recibidas" detalle="En total" />
          <TarjetaStat icono={CheckCircle2} color="verde" valor={cargando ? null : conteo("Buena")}
            etiqueta="En buen estado" detalle="Listas para usar" />
          <TarjetaStat icono={AlertTriangle} color="rosa"
            valor={cargando ? null : conteo("Dañada") + conteo("En reparación")}
            etiqueta="Con problemas" detalle="Dañadas o en reparación" />
        </section>

        {noActivado ? (
          <section className="tabla-contenedor diademas-no-activado">
            <Headphones size={32} strokeWidth={1.6} />
            <h2>El módulo de diademas aún no está activado</h2>
            <p>
              Falta crear la tabla en la base de datos. El servidor la crea solo al
              arrancar: pídele al administrador que vuelva a desplegar el backend y
              revise sus logs.
            </p>
          </section>
        ) : (
          <>
            <div className="barra-herramientas">
              <div className="barra-busqueda">
                <Search size={17} aria-hidden="true" />
                <input
                  type="search"
                  placeholder="Buscar por serial, marca, quien la entregó…"
                  aria-label="Buscar diademas"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                />
              </div>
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
                <span className="barra-resultados">
                  {filtradas.length} resultado{filtradas.length === 1 ? "" : "s"}
                </span>
              )}

              <span className="barra-espacio" />

              <div className="barra-acciones">
                <button type="button" className="btn-primario" onClick={abrirNueva}>
                  <Plus size={17} />
                  Recibir diadema
                </button>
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
              className="equipos-modal equipos-modal-form diademas-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="diadema-titulo"
              onClick={(e) => e.stopPropagation()}
              onSubmit={guardar}
            >
              <div className="equipos-modal-cabecera">
                <h2 id="diadema-titulo">{editandoId ? "Editar diadema" : "Recibir diadema"}</h2>
                <button
                  type="button"
                  className="equipos-modal-x"
                  aria-label="Cerrar"
                  onClick={() => setForm(null)}
                  disabled={guardando}
                >
                  <X size={20} />
                </button>
              </div>

              <div className="equipos-modal-cuerpo">
              <div className="form-row">
                <div className="campo">
                  <label htmlFor="di-serial">Serial</label>
                  <input id="di-serial" placeholder="Ej. JB-1234" value={form.serial} onChange={cambiar("serial")} autoFocus />
                </div>
                <div className="campo">
                  <label htmlFor="di-fecha">Fecha de recepción</label>
                  <input
                    id="di-fecha"
                    type="date"
                    value={form.fecha_recepcion}
                    onChange={cambiar("fecha_recepcion")}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="campo">
                  <label htmlFor="di-marca">Marca <span className="opcional">(opcional)</span></label>
                  <input id="di-marca" placeholder="Ej. Jabra" value={form.marca} onChange={cambiar("marca")} />
                </div>
                <div className="campo">
                  <label htmlFor="di-modelo">Modelo <span className="opcional">(opcional)</span></label>
                  <input id="di-modelo" placeholder="Ej. Evolve 20" value={form.modelo} onChange={cambiar("modelo")} />
                </div>
              </div>

              <div className="form-row">
                <div className="campo">
                  <label htmlFor="di-estado">Estado</label>
                  <select id="di-estado" value={form.estado} onChange={cambiar("estado")}>
                    {ESTADOS.map((e) => (
                      <option key={e} value={e}>{e}</option>
                    ))}
                  </select>
                </div>
                <div className="campo">
                  <label htmlFor="di-depto">Departamento <span className="opcional">(opcional)</span></label>
                  <select id="di-depto" value={form.departamento_id} onChange={cambiar("departamento_id")}>
                    <option value="">Sin departamento</option>
                    {departamentos.map((d) => (
                      <option key={d.id} value={d.id}>{d.nombre}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-row">
                <div className="campo">
                  <label htmlFor="di-entrega">Entregada por <span className="opcional">(opcional)</span></label>
                  <input
                    id="di-entrega"
                    placeholder="Nombre de quien la entregó"
                    value={form.entregado_por}
                    onChange={cambiar("entregado_por")}
                  />
                </div>
              </div>

              <div className="form-row full">
                <div className="campo">
                  <label htmlFor="di-obs">Observaciones <span className="opcional">(opcional)</span></label>
                  <textarea
                    id="di-obs"
                    placeholder="Estado físico, accesorios…"
                    value={form.observaciones}
                    onChange={cambiar("observaciones")}
                  />
                </div>
              </div>

              {errorForm && <div className="form-error-box" role="alert">{errorForm}</div>}
              </div>

              <div className="equipos-modal-pie">
                <button
                  type="button"
                  className="equipos-btn-close"
                  onClick={() => setForm(null)}
                  disabled={guardando}
                >
                  Cancelar
                </button>
                <button type="submit" className="equipos-btn-save" disabled={guardando}>
                  {guardando ? "Guardando…" : editandoId ? "Guardar cambios" : "Recibir diadema"}
                </button>
              </div>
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

        <PieLegal />
      </main>
    </div>
  );
};

export default DiademasPage;
