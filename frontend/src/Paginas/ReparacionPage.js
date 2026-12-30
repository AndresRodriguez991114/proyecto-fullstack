import React, { useState, useEffect, useCallback, useRef } from "react";
import Sidebar from "../módulos/Sidebar";
import Header from "../módulos/Header";
import api from "../api";
import "../Styles/ReparacionPage.css";
import { createPortal } from "react-dom";
import { hoyLocal } from "../fechas";
import HistorialModal from "../components/HistorialModal";
import { useToast } from "../components/Notificaciones";
import { estaDemorado, textoDias } from "../components/tiempoEnTaller";
import { EstadoBadge, FilasCargando, FilaVacia, PieLegal, textoEstado } from "../components/UIComun";



const ReparacionPage = () => {
  const [menuOpen, setMenuOpen] = useState(false);
  const user = JSON.parse(localStorage.getItem("user") || "{}");

  const [busqueda, setBusqueda] = useState("");
  const [equipo, setEquipo] = useState(null);
  const [mensaje, setMensaje] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [estados, setEstados] = useState([]);
  const [equiposEnProceso, setEquiposEnProceso] = useState([]);
  const [mostrarLista, setMostrarLista] = useState(true);
  // Equipo cuyo historial se está mostrando (null = modal cerrado)
  const [equipoHistorial, setEquipoHistorial] = useState(null);
  const cerrarHistorial = useCallback(() => setEquipoHistorial(null), []);
  const estadosPermitidos = ["Mantenimiento", "Reparacion"];

  // ⏳ Evita registrar dos veces lo mismo por doble clic.
  // El ref se actualiza al instante (el estado tarda un render).
  const procesandoRef = useRef(false);
  const [procesando, setProcesando] = useState(false);

  const iniciarProceso = () => {
    if (procesandoRef.current) return false;
    procesandoRef.current = true;
    setProcesando(true);
    return true;
  };

  const terminarProceso = () => {
    procesandoRef.current = false;
    setProcesando(false);
  };

  const verHistorial = (equipo) => setEquipoHistorial(equipo);

  const [form, setForm] = useState({
    tipo: "Reparación",
    tecnico: "",
    diagnostico: "",
    comentarios: "",
    fecha: hoyLocal(),
    estadoFinalId: "",
  });

  const toast = useToast();
  const [cargandoLista, setCargandoLista] = useState(true);


  const buscarEquipo = async (e) => {
    e.preventDefault();
    if (!busqueda.trim()) return;

    setBuscando(true);
    setMensaje("");
    setEquipo(null);

    try {
      const res = await api.get(`/equipos/buscar/${busqueda}`);
      setEquipo(res.data);
      setMostrarLista(false);
    } catch (err) {
      if (err.response?.status === 404) {
        setMensaje("❌ Equipo no encontrado. Puedes registrarlo antes de continuar.");
      } else {
        setMensaje("⚠️ Error al buscar el equipo");
      }
    } finally {
      setBuscando(false);
    }
  };

  const [modalCerrarOpen, setModalCerrarOpen] = useState(false);
  const [equipoCerrar, setEquipoCerrar] = useState(null);

  const [cierre, setCierre] = useState({
    acciones: "",
    fecha: hoyLocal(),
  });

  const abrirModalCerrar = (eq) => {
  setEquipoCerrar(eq);      // equipo que voy a cerrar
  setModalCerrarOpen(true); // abrir modal
  };

  const cerrarModal = () => {
    setModalCerrarOpen(false);
    setEquipoCerrar(null);
    setCierre({
      acciones: "",
      fecha: hoyLocal(),
    });
  };

const finalizarReparacion = async () => {
  if (!equipoCerrar) return;

  if (!cierre.acciones.trim()) {
    toast.warning("Debes ingresar las acciones realizadas.", {
      titulo: "Falta información",
    });
    return;
  }

  if (!iniciarProceso()) return;

  try {
    await api.put(`/equipos/${equipoCerrar.id}/cerrar`, {
      estado_id: 1,
      tipo: form.tipo,              
      acciones: cierre.acciones,
      diagnostico: cierre.diagnostico || null,
      comentario: `${form.tipo} finalizada`,
      fecha: cierre.fecha,
    });

    toast.success(
      `El equipo ${equipoCerrar.serial || equipoCerrar.id} quedó listo para envío.`,
      { titulo: "Proceso finalizado" }
    );

    cerrarModal();
    cargarEquiposEnProceso();
  } catch (error) {
    // 409 = ya se había finalizado (p. ej. otra pestaña o reintento)
    if (error.response?.status === 409) {
      cerrarModal();
      cargarEquiposEnProceso();
      toast.warning(error.response.data?.error || "El equipo ya fue finalizado");
    } else {
      toast.error(
        error.response?.data?.error || "No se pudo finalizar la reparación. Intenta de nuevo."
      );
    }
  } finally {
    terminarProceso();
  }
};

  const cargarEquiposEnProceso = async () => {
    try {
      const res = await api.get("/equipos/en-proceso");
      setEquiposEnProceso(res.data);
    } catch (err) {
      console.error("Error cargando equipos en reparación/mantenimiento", err);
    } finally {
      setCargandoLista(false);
    }
  };

  useEffect(() => {
    const cargarEstados = async () => {
      try {
        const res = await api.get("/estados");

        setEstados(res.data);

        // Buscar estado según el tipo (sin tilde)
        const estadoInicial = res.data.find(
          (est) =>
            est.nombre.toLowerCase() ===
            form.tipo.toLowerCase().replace("ó", "o")
        );

        if (estadoInicial) {
          setForm((prev) => ({
            ...prev,
            estadoFinalId: estadoInicial.id,
          }));
        }

      } catch (err) {
        console.error("Error cargando estados", err);
      }
    };

    cargarEstados();
    cargarEquiposEnProceso();
  }, [form.tipo]);

  const guardarReparacion = async (e) => {
    e.preventDefault();
    if (!equipo) {
      toast.warning("Primero debes buscar y seleccionar un equipo.", {
        titulo: "Falta información",
      });
      return;
    }

    if (!form.estadoFinalId) {
      toast.warning("Selecciona el estado final del equipo.", {
        titulo: "Falta información",
      });
      return;
    }

    if (!iniciarProceso()) return;

    try {
    await api.post("/reparaciones", {
      equipoId: equipo.id,
      estadoFinalId: form.estadoFinalId,
      tipo: form.tipo,
      diagnostico: form.diagnostico,
      comentario: form.comentarios,
      tecnico: form.tecnico,
      fecha: form.fecha,
    });

    toast.success(
      `El equipo ${equipo.serial || equipo.id} entró a ${form.tipo.toLowerCase()}.`,
      { titulo: "Registro guardado" }
    );

      // CERRAR FORMULARIO
      setEquipo(null);
      setBusqueda("");

      // volver a mostrar la lista
      setMostrarLista(true);

      // refrescar equipos en reparación/mantenimiento
      cargarEquiposEnProceso();

      // 🔄 RESET FORM
      setForm({
        tipo: "Reparación",
        tecnico: "",
        diagnostico: "",
        comentarios: "",
        fecha: hoyLocal(),
        estadoFinalId: ""
      });
    } catch (err) {
      toast.error(
        err.response?.data?.error || "No se pudo guardar la reparación. Intenta de nuevo."
      );
    } finally {
      terminarProceso();
    }
  };

  return (
    <div className="admin-root">
      <Sidebar user={user} menuOpen={menuOpen} setMenuOpen={setMenuOpen} />

      <main className="admin-main">
        <Header
          title="Reparación / Mantenimiento"
          descripcion="Equipos en taller: registrar trabajos y cerrar procesos"
          menuOpen={menuOpen}
          setMenuOpen={setMenuOpen}
        />
          {modalCerrarOpen &&
            createPortal(
              <div className="modal-overlay show" onClick={cerrarModal}>
                <div className="modal-box" onClick={(e) => e.stopPropagation()}>
                  <div className="modal-header">
                    <h2>Finalizar reparación</h2>
                    <button type="button" className="modal-close" aria-label="Cerrar" onClick={cerrarModal}>×</button>
                  </div>

                  <div className="modal-form">
                    <label htmlFor="rep-acciones">Acciones realizadas</label>
                    <textarea
                      id="rep-acciones"
                      className="modal-textarea"
                      placeholder="Qué se hizo, repuestos cambiados…"
                      value={cierre.acciones}
                      onChange={(e) =>
                        setCierre({ ...cierre, acciones: e.target.value })
                      }
                      required
                    />

                    <label htmlFor="rep-fecha-cierre">Fecha de cierre</label>
                    <input
                      id="rep-fecha-cierre"
                      type="date"
                      max={hoyLocal()}
                      value={cierre.fecha}
                      onChange={(e) =>
                        setCierre({ ...cierre, fecha: e.target.value })
                      }
                    />
                  </div>

                  <div className="modal-buttons">
                    <button className="btn-secondary" onClick={cerrarModal}>
                      Cancelar
                    </button>

                    <button
                      className="modal-save"
                      onClick={finalizarReparacion}
                      disabled={procesando}
                    >
                      {procesando ? "Finalizando..." : "Finalizar"}
                    </button>
                  </div>
                </div>
              </div>,
              document.body
            )
          }

        {/* BUSCAR EQUIPO */}
        <form className="card search-card" onSubmit={buscarEquipo}>
          <h3>Buscar equipo</h3>

          <div className="search-row">
            <input
              type="text"
              placeholder="Código, serial o nombre"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
            <button type="submit" disabled={buscando}>
              {buscando ? "Buscando..." : "Buscar"}
            </button>
          </div>

          {mensaje && <div className="alert error">{mensaje}</div>}
        </form>

        {mostrarLista && (
          <section className="tabla-contenedor panel-slide">
            <h3>Equipos en Reparación / Mantenimiento</h3>

            <table className="tabla-admin">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Serial</th>
                  <th>S/N</th>
                  <th>Tipo</th>
                  <th>Marca</th>
                  <th>Modelo</th>
                  <th>Estado</th>
                  <th>En taller</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {cargandoLista && <FilasCargando columnas={9} filas={4} />}

                {!cargandoLista && equiposEnProceso.length === 0 && (
                  <FilaVacia
                    columnas={9}
                    titulo="No hay equipos en reparación ni mantenimiento"
                    mensaje="Busca un equipo arriba para registrar una reparación o un mantenimiento."
                  />
                )}

                {!cargandoLista && equiposEnProceso.map((eq) => (
                  <tr key={eq.id}>
                    <td>{eq.id}</td>
                    <td>{eq.serial}</td>
                    <td>{eq.sn}</td>
                    <td>{eq.tipo}</td>
                    <td>{eq.marca}</td>
                    <td>{eq.modelo}</td>
                    <td><EstadoBadge estado={eq.estado} /></td>
                    <td>
                      <span className={`dias-taller ${estaDemorado(eq) ? "demorado" : ""}`.trim()}>
                        {textoDias(eq.dias)}
                      </span>
                    </td>
                    <td className="acciones-col">
                      <button
                        type="button"
                        className="botn-small botn-finish"
                        title="Finalizar reparación"
                        onClick={() => abrirModalCerrar(eq)}
                      >
                        <i>
                        <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M14.7 6.3a5 5 0 00-6.4 6.4L3 18v3h3l5.3-5.3a5 5 0 006.4-6.4l-2.2 2.2-2.2-2.2 2.2-2.2z"/>
                        </svg>
                        </i>
                      </button>

                      <button
                        className="btn-small btn-view"
                        title="Ver historial"
                        onClick={() => verHistorial(eq)}
                      >
                        <i>
                      <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M12 1.75a10.25 10.25 0 1010.25 10.25A10.262 10.262 0 0012 1.75zM12 
                        20.25a8.25 8.25 0 118.25-8.25A8.26 8.26 0 0112 20.25z"/>
                        <path d="M12 6.75a.75.75 0 00-.75.75v4.5l3.25 1.95a.75.75 0 10.75-1.3l-2.75-1.65V7.5A.75.75 0 0012 6.75z"/>
                      </svg>
                        </i>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
         </section>
        )}

        {equipoHistorial && (
          <HistorialModal equipo={equipoHistorial} onClose={cerrarHistorial} />
        )}

        {/* EQUIPO ENCONTRADO */}
        {equipo && (
          <div className="card equipo-card success">
            <h3>Equipo encontrado</h3>

            <div className="equipo-grid">
              <span><b>Serial:</b> {equipo.serial}</span>
              <span><b>S/N:</b> {equipo.sn}</span>
              <span><b>Marca:</b> {equipo.marca}</span>
              <span><b>Modelo:</b> {equipo.modelo}</span>
              <span><b>Estado:</b> <EstadoBadge estado={equipo.estado} /></span>
            </div>
          </div>
        )}

        {/* FORMULARIO */}
        {equipo && (
          <form className="card form-card" onSubmit={guardarReparacion}>
            <h3>Registrar reparación / mantenimiento</h3>

            <div className="form-grid">
            <div className="campo">
            <label htmlFor="rep-tipo">Tipo de trabajo</label>
            <select
              id="rep-tipo"
              value={form.tipo}
              onChange={(e) => {
                const tipoSeleccionado = e.target.value;

                const normalizar = (texto) =>
                  texto
                    .toLowerCase()
                    .normalize("NFD")
                    .replace(/[\u0300-\u036f]/g, ""); // quita tildes

                const estadoEncontrado = estados.find(
                  (est) => normalizar(est.nombre) === normalizar(tipoSeleccionado)
                );

                setForm({
                  ...form,
                  tipo: tipoSeleccionado,
                  estadoFinalId: estadoEncontrado ? estadoEncontrado.id : "",
                });
              }}
            >
                <option>Reparación</option>
                <option>Mantenimiento</option>
              </select>
            </div>

              <div className="campo">
                <label htmlFor="rep-tecnico">Técnico responsable</label>
                <input
                  id="rep-tecnico"
                  placeholder="Nombre del técnico"
                  value={form.tecnico}
                  onChange={(e) => setForm({ ...form, tecnico: e.target.value })}
                />
              </div>

              <div className="campo">
                <label htmlFor="rep-diagnostico">Diagnóstico</label>
                <textarea
                  id="rep-diagnostico"
                  placeholder="Qué falla tiene el equipo"
                  value={form.diagnostico}
                  onChange={(e) => setForm({ ...form, diagnostico: e.target.value })}
                />
              </div>

              <div className="campo">
                <label htmlFor="rep-comentarios">Comentarios <span className="opcional">(opcional)</span></label>
                <textarea
                  id="rep-comentarios"
                  placeholder="Notas adicionales sobre el equipo"
                  value={form.comentarios}
                  onChange={(e) => setForm({ ...form, comentarios: e.target.value })}
                />
              </div>

              <div className="campo">
                <label htmlFor="rep-fecha">Fecha</label>
                <input
                  id="rep-fecha"
                  type="date"
                  max={hoyLocal()}
                  value={form.fecha}
                  onChange={(e) => setForm({ ...form, fecha: e.target.value })}
                />
              </div>

              <div className="campo">
              <label htmlFor="rep-estado">Estado del equipo</label>
              <select
              id="rep-estado"
              value={form.estadoFinalId}
              onChange={(e) =>
                setForm({ ...form, estadoFinalId: e.target.value })
              }
              required
            >
              <option value="">Seleccione…</option>

              {estados
                .filter((e) => estadosPermitidos.includes(e.nombre))
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {textoEstado(e.nombre)}
                  </option>
                ))}
            </select>
              </div>
            </div>

            <button className="btn-primary" type="submit" disabled={procesando}>
              {procesando ? "Guardando..." : "Guardar"}
            </button>
          </form>
        )}

        <PieLegal />
      </main>
    </div>
  );
};

export default ReparacionPage;
