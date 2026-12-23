import React, { useState, useEffect, useCallback, useRef } from "react";
import {FiSend} from "react-icons/fi";
import Sidebar from "../módulos/Sidebar";
import Header from "../módulos/Header";
import api from "../api";
import "../Styles/EnviosPage.css";
import { useToast } from "../components/Notificaciones";
import { Search, SlidersHorizontal, Truck, CheckSquare } from "lucide-react";
import { EstadoBadge, FilasCargando, FilaVacia, PieLegal, TarjetaStat, textoEstado } from "../components/UIComun";

const EnviosPage = () => {
  const toast = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const raw = localStorage.getItem("user");
  const user = raw ? JSON.parse(raw) : null;

  const [equipos, setEquipos] = useState([]);
  const [loading, setLoading] = useState(true);

  const [mostrarFiltro, setMostrarFiltro] = useState(false);

  const [filtros, setFiltros] = useState({
    search: "",
    usuario_nombre: "",
    departamento: "",
    tipo: "",
    marca: "",
    estado: ""
  });

  const [modalCerrar, setModalCerrar] = useState(false);
  const [equipoSeleccionado, setEquipoSeleccionado] = useState(null);

  // 🆕 selección múltiple
  const [seleccionados, setSeleccionados] = useState([]);

  const [formCerrar, setFormCerrar] = useState({
    comentario: ""
  });

  // ⏳ estado de envío en curso (progreso)
  const [enviando, setEnviando] = useState(false);
  const [progreso, setProgreso] = useState({ actual: 0, total: 0 });

  // Candado inmediato contra doble clic: el estado `enviando` tarda un
  // render en actualizarse, el ref cambia en el mismo instante.
  const enviandoRef = useRef(false);
  const bloquear = () => {
    if (enviandoRef.current) return false;
    enviandoRef.current = true;
    setEnviando(true);
    return true;
  };
  const desbloquear = () => {
    enviandoRef.current = false;
    setEnviando(false);
  };

  const cerrarModal = () => {
    if (enviando) return; // no cerrar mientras se procesa
    setModalCerrar(false);
    setEquipoSeleccionado(null);
  };

  /* ============================
     🔄 CARGAR EQUIPOS EN PROCESO
  ============================ */
  const cargarEquipos = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get("/equipos/listos-envio");
      setEquipos(res.data);
    } catch (err) {
      console.error("Error cargando equipos:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargarEquipos();
  }, [cargarEquipos]);

  /* ============================
     🔍 FILTROS
  ============================ */
  const equiposFiltrados = equipos.filter(e => {
    const texto = filtros.search.toLowerCase();

    return (
      (!texto ||
        e.serial?.toLowerCase().includes(texto) ||
        e.sn?.toLowerCase().includes(texto) ||
        e.tipo?.toLowerCase().includes(texto) ||
        e.marca?.toLowerCase().includes(texto) ||
        e.modelo?.toLowerCase().includes(texto) ||
        e.departamento?.toLowerCase().includes(texto) ||
        e.estado?.toLowerCase().includes(texto) ||
        e.usuario_nombre?.toLowerCase().includes(texto)
      ) &&
      (!filtros.usuario_nombre || 
        e.usuario_nombre?.toLowerCase() === filtros.usuario_nombre.toLowerCase()) &&

      (!filtros.departamento || 
        e.departamento?.toLowerCase() === filtros.departamento.toLowerCase()) &&

      (!filtros.tipo || 
        e.tipo?.toLowerCase() === filtros.tipo.toLowerCase()) &&

      (!filtros.marca || 
        e.marca?.toLowerCase() === filtros.marca.toLowerCase()) &&

      (!filtros.estado || 
        e.estado?.toLowerCase() === filtros.estado.toLowerCase())
    );
  });

  const obtenerOpciones = (array, campo) => {
    return [...new Set(array.map(item => item[campo]).filter(Boolean))];
  };

const usuariosAsignados = obtenerOpciones(equipos, "usuario_nombre");
const departamentosFiltro = obtenerOpciones(equipos, "departamento");
const tiposFiltro = obtenerOpciones(equipos, "tipo");
const marcasFiltro = obtenerOpciones(equipos, "marca");
const estadosFiltro = obtenerOpciones(equipos, "estado");

// Cuántos filtros del panel están puestos (la búsqueda no cuenta)
const filtrosActivos = ["usuario_nombre", "departamento", "tipo", "marca", "estado"]
  .filter((campo) => filtros[campo]).length;


  const limpiarFiltros = () => {
    setFiltros({
    search: "",
    usuario_nombre: "",
    departamento: "",
    tipo: "",
    marca: "",
    estado: ""
    });
  };

  /* ============================
     🆕 SELECCIÓN
  ============================ */
  const toggleSeleccion = (id) => {
    setSeleccionados(prev =>
      prev.includes(id)
        ? prev.filter(e => e !== id)
        : [...prev, id]
    );
  };

  const seleccionarTodos = () => {
    if (seleccionados.length === equiposFiltrados.length) {
      setSeleccionados([]);
    } else {
      setSeleccionados(equiposFiltrados.map(e => e.id));
    }
  };

  /* ============================
     🚚 ENVÍO INDIVIDUAL
  ============================ */
  const cerrarProceso = async () => {
    if (!bloquear()) return;
    setProgreso({ actual: 0, total: 1 });
    try {
      await api.put(`/equipos/${equipoSeleccionado.id}/enviar`, {
        ...formCerrar
      });
      setProgreso({ actual: 1, total: 1 });

      setModalCerrar(false);
      setEquipoSeleccionado(null);
      setSeleccionados([]);
      setFormCerrar({ comentario: "" });

      cargarEquipos();
      toast.success(
        `El equipo ${equipoSeleccionado.serial || equipoSeleccionado.id} pasó a Activo.`,
        { titulo: "Equipo enviado" }
      );
    } catch (err) {
      console.error("Error cerrando proceso:", err);
      if (err.response?.status === 409) {
        // Ya se había enviado: refrescar la lista en lugar de reintentar
        setModalCerrar(false);
        setEquipoSeleccionado(null);
        cargarEquipos();
        toast.warning(err.response.data?.error || "El equipo ya fue enviado");
      } else {
        toast.error(err.response?.data?.error || "No se pudo enviar el equipo. Intenta de nuevo.");
      }
    } finally {
      desbloquear();
    }
  };

  /* ============================
     🚀 ENVÍO MASIVO
  ============================ */
  const envioMasivo = async () => {
    if (!bloquear()) return;
    const ids = [...seleccionados];

    setProgreso({ actual: 0, total: ids.length });

    try {
      // Una sola petición: el backend procesa todo en una transacción
      const res = await api.put("/equipos/enviar-masivo", {
        ids,
        comentario: formCerrar.comentario
      });

      const { enviados = [], omitidos = [] } = res.data;

      setModalCerrar(false);
      setSeleccionados([]);
      setFormCerrar({ comentario: "" });
      cargarEquipos();

      if (omitidos.length > 0) {
        toast.warning(
          `Se enviaron ${enviados.length} de ${ids.length} equipos.\n` +
          `No se enviaron (ya no estaban listos para envío): ${omitidos.join(", ")}`,
          { titulo: "Envío parcial", duracion: 9000 }
        );
      } else {
        toast.success(
          `${enviados.length} ${enviados.length === 1 ? "equipo pasó" : "equipos pasaron"} a Activo.`,
          { titulo: "Envío realizado" }
        );
      }
    } catch (err) {
      // Si falla, la transacción se revierte: no se envió ninguno
      console.error("Error en envío masivo:", err);
      toast.error("No se envió ningún equipo. Intenta de nuevo.", {
        titulo: "Error en el envío masivo",
      });
    } finally {
      desbloquear();
    }
  };

  return (
    <div className="admin-root envios-page">
      <Sidebar user={user} menuOpen={menuOpen} setMenuOpen={setMenuOpen} />

      <main className="admin-main">
        <Header
          title="Envíos"
          descripcion="Equipos listos para enviar: individual o en grupo"
          menuOpen={menuOpen}
          setMenuOpen={setMenuOpen}
        />

        {/* STATS */}
        <section className="inicio-stats">
          <TarjetaStat icono={Truck} color="azul" valor={loading ? null : equipos.length}
            etiqueta="Listos para envío" detalle="Esperando ser enviados" />
          <TarjetaStat icono={CheckSquare} color="violeta" valor={seleccionados.length}
            etiqueta="Seleccionados" detalle="Para el envío en grupo" />
        </section>

        {/* TOOLBAR */}
        <div className="barra-herramientas">
          <div className="barra-busqueda">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              placeholder="Buscar por serial, S/N, modelo…"
              aria-label="Buscar equipos"
              value={filtros.search}
              onChange={(e) =>
                setFiltros({ ...filtros, search: e.target.value })
              }
            />
          </div>

          <span className="barra-espacio" />

          <div className="barra-acciones">
          <div className="filtro-ancla">
            <button
              type="button"
              className={`btn-barra ${filtrosActivos > 0 ? "activo" : ""}`}
              onClick={() => setMostrarFiltro(!mostrarFiltro)}
              aria-expanded={mostrarFiltro}
            >
              <SlidersHorizontal size={16} />
              Filtros
              {filtrosActivos > 0 && <span className="contador">{filtrosActivos}</span>}
            </button>

            {mostrarFiltro && (
              <>
                <div
                  className="filtro-overlay"
                  onClick={() => setMostrarFiltro(false)}
                />
                <div className="filtro-panel">
                <p className="filtro-titulo">Filtrar equipos</p>
                <select
                  value={filtros.usuario_nombre}
                  onChange={(e) =>
                    setFiltros({ ...filtros, usuario_nombre: e.target.value })
                  }
                >
                  <option value="">Usuario asignado</option>

                  {usuariosAsignados.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>

                <select
                  value={filtros.departamento}
                  onChange={(e) =>
                    setFiltros({ ...filtros, departamento: e.target.value })
                  }
                >
                  <option value="">Departamento</option>
                  {departamentosFiltro.map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>

                <select
                  value={filtros.tipo}
                  onChange={(e) =>
                    setFiltros({ ...filtros, tipo: e.target.value })
                  }
                >
                  <option value="">Tipo</option>
                  {tiposFiltro.map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>

                <select
                  value={filtros.marca}
                  onChange={(e) =>
                    setFiltros({ ...filtros, marca: e.target.value })
                  }
                >
                  <option value="">Marca</option>
                  {marcasFiltro.map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>

                <select
                  value={filtros.estado}
                  onChange={(e) =>
                    setFiltros({ ...filtros, estado: e.target.value })
                  }
                >
                  <option value="">Estado</option>
                  {estadosFiltro.map(e => (
                    <option key={e} value={e}>{textoEstado(e)}</option>
                  ))}
                </select>

                <div className="filtro-actions">
                  <button
                    type="button"
                    className="ghost"
                    onClick={limpiarFiltros}
                  >
                    Limpiar
                  </button>
                  <button type="button" onClick={() => setMostrarFiltro(false)}>
                    Aplicar
                  </button>
                </div>
              </div>
              </>
            )}
          </div>

            {/* BOTÓN MASIVO */}
            <button
              type="button"
              className="btn-primario btn-envio-masivo"
              disabled={seleccionados.length === 0}
              onClick={() => setModalCerrar(true)}
            >
              <FiSend />
              {seleccionados.length > 0
                ? `Enviar seleccionados (${seleccionados.length})`
                : "Enviar seleccionados"}
            </button>
          </div>
        </div>

        {/* TABLA */}
        <section className="tabla-contenedor panel-slide">
          <h2>Equipos listos para envío</h2>

          {/* 📱 Solo celular: "seleccionar todos" (el encabezado de la tabla se oculta) */}
          {!loading && equiposFiltrados.length > 0 && (
            <label className="envios-sel-todos">
              <input
                type="checkbox"
                onChange={seleccionarTodos}
                checked={seleccionados.length === equiposFiltrados.length}
              />
              Seleccionar todos ({equiposFiltrados.length})
            </label>
          )}

            <table className="tabla-admin tabla-envios">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      onChange={seleccionarTodos}
                      checked={
                        seleccionados.length === equiposFiltrados.length &&
                        equiposFiltrados.length > 0
                      }
                    />
                  </th>
                  <th>ID</th>
                  <th>Serial</th>
                  <th>S/N</th>
                  <th>Tipo</th>
                  <th>Marca</th>
                  <th>Modelo</th>
                  <th>Estado</th>
                  <th>Acción</th>
                </tr>
              </thead>

              <tbody>
                {loading && <FilasCargando columnas={9} />}

                {!loading && equiposFiltrados.map(e => (
                  <tr
                    key={e.id}
                    className={seleccionados.includes(e.id) ? "fila-seleccionada" : ""}
                  >
                    {/* data-label: en celular la fila se muestra como tarjeta */}
                    <td className="col-check">
                      <input
                        type="checkbox"
                        aria-label={`Seleccionar equipo ${e.serial || e.id}`}
                        checked={seleccionados.includes(e.id)}
                        onChange={() => toggleSeleccion(e.id)}
                      />
                    </td>
                    <td className="col-dato" data-label="ID">{e.id}</td>
                    <td className="col-serial" data-label="Serial">{e.serial}</td>
                    <td className="col-dato" data-label="S/N">{e.sn}</td>
                    <td className="col-dato" data-label="Tipo">{e.tipo}</td>
                    <td className="col-dato" data-label="Marca">{e.marca}</td>
                    <td className="col-dato" data-label="Modelo">{e.modelo}</td>
                    <td className="col-estado"><EstadoBadge estado={e.estado} /></td>

                    <td className="col-accion">
                      <button
                        className="btn-small btn-edit"
                        title="Enviar"
                        aria-label={`Enviar equipo ${e.serial || e.id}`}
                        onClick={() => {
                          setEquipoSeleccionado(e);
                          setModalCerrar(true);
                        }}
                      >
                        <FiSend/>
                      </button>
                    </td>
                  </tr>
                ))}

                {!loading && equiposFiltrados.length === 0 && (
                  equipos.length === 0 ? (
                    <FilaVacia
                      columnas={9}
                      titulo="No hay equipos listos para envío"
                      mensaje="Cuando finalices una reparación o un mantenimiento, el equipo aparecerá aquí."
                    />
                  ) : (
                    <FilaVacia
                      columnas={9}
                      filtrado
                      accion={{ label: "Limpiar filtros", onClick: limpiarFiltros }}
                    />
                  )
                )}
              </tbody>
            </table>
        </section>

        {/* MODAL */}
        {modalCerrar && (
          <div className="envio-overlay" onClick={cerrarModal}>
            <div className="envio-modal" onClick={(e) => e.stopPropagation()}>

              <div className={`envio-icon ${enviando ? "enviando" : ""}`}>
                <svg viewBox="0 0 24 24" style={{ transform: 'rotate(140deg)' }}>
                  <path d="M2 12l19-9-5 9 5 9-19-9z"/>
                </svg>
              </div>

              <h2>{enviando ? "Enviando..." : "Confirmar envío"}</h2>

              {enviando ? (
                <div className="envio-progreso">
                  <p className="envio-sub">
                    Procesando {progreso.total}{" "}
                    {progreso.total === 1 ? "equipo" : "equipos"}. No cierres esta ventana.
                  </p>
                  <div className="progreso-barra">
                    <div className="progreso-relleno indeterminado" />
                  </div>
                </div>
              ) : (
                <>
                  <p className="envio-sub">
                    {equipoSeleccionado
                      ? "¿Estás seguro que deseas enviar el equipo?"
                      : `¿Estás seguro que deseas enviar ${seleccionados.length} equipos?`}{" "}
                    {equipoSeleccionado ? "El equipo pasará" : "Los equipos pasarán"} a <b>Activos</b>
                  </p>

                  <textarea
                    placeholder="Comentario (opcional)"
                    value={formCerrar.comentario}
                    onChange={(e) =>
                      setFormCerrar({ comentario: e.target.value })
                    }
                  />
                </>
              )}

              <div className="envio-actions">
                <button
                  className="btn-gold"
                  disabled={enviando}
                  onClick={() =>
                    equipoSeleccionado ? cerrarProceso() : envioMasivo()
                  }
                >
                  {enviando ? (
                    <span className="btn-loading">
                      <span className="mini-spinner" /> Enviando...
                    </span>
                  ) : (
                    "Confirmar"
                  )}
                </button>

                <button
                  className="btn-cancel"
                  disabled={enviando}
                  onClick={cerrarModal}
                >
                  Cancelar
                </button>
              </div>

            </div>
          </div>
        )}

        {/* 📱 Solo celular: barra fija inferior para el envío masivo */}
        {seleccionados.length > 0 && !modalCerrar && (
          <div className="envio-barra-movil" role="region" aria-label="Envío de equipos seleccionados">
            <button
              className="envio-barra-limpiar"
              onClick={() => setSeleccionados([])}
            >
              Quitar ({seleccionados.length})
            </button>
            <button
              className="btn-gold envio-barra-enviar"
              onClick={() => setModalCerrar(true)}
            >
              <FiSend /> Enviar {seleccionados.length}{" "}
              {seleccionados.length === 1 ? "equipo" : "equipos"}
            </button>
          </div>
        )}

        <PieLegal className={seleccionados.length > 0 ? "con-barra-envio" : ""} />
      </main>
    </div>
  );
};

export default EnviosPage;