import React, { useState, useEffect, useCallback  } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Sidebar from "../módulos/Sidebar";
import Header from "../módulos/Header";
import api from "../api";
import "../Styles/EquiposPage.css";
import {
  Pencil,
  Trash2,
  Search,
  SlidersHorizontal,
  FileSpreadsheet,
  Plus,
  X,
  Laptop,
  CheckCircle2,
  Wrench,
  Truck,
  QrCode,
  FileSignature,
} from "lucide-react";
import { hoyLocal, textoDia } from "../fechas";
import { guardarArchivo, mensajeDeError } from "../descargas";
import HistorialModal from "../components/HistorialModal";
import CampoConCrear from "../components/CampoConCrear";
import ImportarEquiposModal from "../components/ImportarEquiposModal";
import { useToast } from "../components/Notificaciones";
import {
  EstadoBadge,
  FilasCargando,
  FilaVacia,
  PieLegal,
  TarjetaStat,
  textoEstado,
} from "../components/UIComun";

// Filas por página: se recuerda la última elección en este navegador
const CLAVE_FILAS = "equiposFilasPorPagina";
const OPCIONES_FILAS = [10, 20, 50, 100, "all"];

const leerFilasPorPagina = () => {
  const guardado = localStorage.getItem(CLAVE_FILAS);
  return OPCIONES_FILAS.find((o) => String(o) === guardado) ?? 10;
};

const EquiposPage = () => {
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mostrarFiltro, setMostrarFiltro] = useState(false);
  const raw = localStorage.getItem("user");
  const user = raw ? JSON.parse(raw) : null;

  const [formError, setFormError] = useState("");
  const [equipos, setEquipos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [paginaActual, setPaginaActual] = useState(1);
  const [registrosPorPagina, setRegistrosPorPagina] = useState(leerFilasPorPagina);
  
  // Equipo cuyo historial se está mostrando (null = modal cerrado)
  const [equipoHistorial, setEquipoHistorial] = useState(null);
  const cerrarHistorial = useCallback(() => setEquipoHistorial(null), []);

  const verHistorial = (equipo) => setEquipoHistorial(equipo);
    const [filtros, setFiltros] = useState({
    search: "",
    usuario_nombre: "",
    departamento: "",
    tipo: "",
    marca: "",
    estado: ""
  });

  // Volver a la página 1 cada vez que cambia la búsqueda o un filtro
  useEffect(() => {
    setPaginaActual(1);
  }, [filtros]);

  const [mostrarImportar, setMostrarImportar] = useState(false);

/* 🔎 Búsqueda: sin importar tildes ni mayúsculas; con varias palabras
   ("lenovo sistemas") el equipo debe coincidir con todas. */
const sinTildes = (t) =>
  String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const terminosBusqueda = sinTildes(filtros.search).split(/\s+/).filter(Boolean);

const textoDeEquipo = (e) =>
  sinTildes(
    [e.serial, e.sn, e.tipo, e.marca, e.modelo, e.departamento, e.estado,
     e.usuario_nombre, e.usuario_email, e.proveedor, e.observaciones].join(" ")
  );

const equiposFiltrados = equipos.filter(e => {

  const coincideBusqueda =
    terminosBusqueda.length === 0 ||
    terminosBusqueda.every((t) => textoDeEquipo(e).includes(t));

  return (
    coincideBusqueda &&
    (!filtros.usuario_nombre || e.usuario_nombre === filtros.usuario_nombre) &&
    (!filtros.departamento || e.departamento === filtros.departamento) &&
    (!filtros.tipo || e.tipo === filtros.tipo) &&
    (!filtros.marca || e.marca === filtros.marca) &&
    (!filtros.estado || e.estado === filtros.estado)
  );
});

  const indiceUltimo =
    registrosPorPagina === "all"
      ? equiposFiltrados.length
      : paginaActual * registrosPorPagina;

  const indicePrimero =
    registrosPorPagina === "all"
      ? 0
      : indiceUltimo - registrosPorPagina;

  const equiposPaginados =
    registrosPorPagina === "all"
      ? equiposFiltrados
      : equiposFiltrados.slice(indicePrimero, indiceUltimo);

  const totalPaginas =
    registrosPorPagina === "all"
      ? 1
      : Math.ceil(equiposFiltrados.length / registrosPorPagina);


// 🔽 SOLO PARA FILTROS
const obtenerOpciones = (array, campo) => {
  return [...new Set(array.map(item => item[campo]).filter(Boolean))];
};

  // 🔽 Opciones dinámicas para el embudo
const usuariosAsignados = obtenerOpciones(equipos, "usuario_nombre");
const departamentosFiltro = obtenerOpciones(equipos, "departamento");
const tiposFiltro = obtenerOpciones(equipos, "tipo");
const marcasFiltro = obtenerOpciones(equipos, "marca");
const estadosFiltro = obtenerOpciones(equipos, "estado");

// Cuántos filtros del panel están puestos (la búsqueda no cuenta)
const filtrosActivos = ["usuario_nombre", "departamento", "tipo", "marca", "estado"]
  .filter((campo) => filtros[campo]).length;

// Equipos por estado (sin importar tildes ni mayúsculas)
const contarEstado = (estado) =>
  equipos.filter((e) => sinTildes(e.estado).trim() === estado).length;

    /* =======================
     📥 LISTAS
  ======================= */
  const [tipos, setTipos] = useState([]);
  const [marcas, setMarcas] = useState([]);
  const [modelos, setModelos] = useState([]);
  const [usuarios, setUsuarios] = useState([]);
  const [departamentos, setDepartamentos] = useState([]);
  const [estados, setEstados] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [modoEdicion, setModoEdicion] = useState(false);
  const [equipoEditando, setEquipoEditando] = useState(null);
  const [showDetalle, setShowDetalle] = useState(false);
  const [equipoDetalle, setEquipoDetalle] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [equipoToDelete, setEquipoToDelete] = useState(null);

  // Formulario real
  const [nuevoEquipo, setNuevoEquipo] = useState({
    serial: "",
    sn: "",
    tipo_id: "",
    marca_id: "",
    modelo_id: "",
    estado_id: "",
    usuario_asignado: null,
    departamento_id: null,
    proveedor: "",
    observaciones: "",
  }); 
    const modelosFiltrados = modelos.filter(
    modelo => modelo.marca_id === Number(nuevoEquipo.marca_id));

  /* =======================
    🔎 ¿YA EXISTE ESE SERIAL O S/N?
    Se consulta al servidor cuando se deja de escribir (400 ms).
    S/N repetido → no deja guardar. Serial repetido → solo avisa.
  ======================= */
  const [duplicados, setDuplicados] = useState({ serial: null, sn: null });

  useEffect(() => {
    const serial = nuevoEquipo.serial.trim();
    const sn = nuevoEquipo.sn.trim();
    if (!showModal || (!serial && !sn)) {
      setDuplicados({ serial: null, sn: null });
      return;
    }

    let vigente = true;
    const id = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ serial, sn, excluir: equipoEditando?.id || "" });
        const { data } = await api.get(`/equipos/disponibilidad?${params}`);
        if (vigente) setDuplicados({ serial: data.serial, sn: data.sn });
      } catch {
        // si falla la consulta, el servidor igual valida al guardar
      }
    }, 400);

    return () => {
      vigente = false;
      clearTimeout(id);
    };
  }, [showModal, nuevoEquipo.serial, nuevoEquipo.sn, equipoEditando]);

  // Solo cuenta si la respuesta corresponde a lo que está escrito ahora
  const igual = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
  const snRepetido = duplicados.sn && igual(duplicados.sn.sn, nuevoEquipo.sn) ? duplicados.sn : null;
  const serialRepetido =
    duplicados.serial && igual(duplicados.serial.serial, nuevoEquipo.serial) ? duplicados.serial : null;

    const cargarEquipos = useCallback(async () => {
      try {
        setLoading(true);
        // El filtrado se hace en el navegador: no hace falta volver a
        // pedir la lista en cada tecla de la búsqueda
        const res = await api.get("/equipos");
        setEquipos(res.data);
      } catch (err) {
        console.error("Error cargando equipos", err);
      } finally {
        setLoading(false);
      }
    }, []);

      /* =======================
        📦 CARGAR LISTAS
      ======================= */
      const fetchListas = async () => {
        try {
          const [t, m, mo, u, d, e] = await Promise.all([
            api.get("/tipos"),
            api.get("/marcas"),
            api.get("/modelos"),
            api.get("/usuarios"),
            api.get("/departamentos"),
            api.get("/estados")
          ]);

          setTipos(t.data);
          setMarcas(m.data);
          setModelos(mo.data);
          setUsuarios(u.data);
          setDepartamentos(d.data);
          setEstados(e.data);
        } catch (err) {
          console.error("❌ Error cargando listas", err);
        }
      };

  /* =======================
    ➕ CREAR MARCA / MODELO / DEPARTAMENTO SIN SALIR DEL MODAL
    Crea la opción, la agrega a la lista y la deja seleccionada.
    Si ya existía (409), recarga la lista y selecciona la existente.
  ======================= */
  const crearEnCatalogo = async ({ ruta, datos, setLista, campo, limpiar = {}, esIgual, titulo }) => {
    const seleccionar = (item) =>
      setNuevoEquipo((prev) => ({ ...prev, ...limpiar, [campo]: String(item.id) }));

    try {
      const res = await api.post(ruta, datos);
      setLista((prev) => [...prev, res.data]);
      seleccionar(res.data);
      toast.success(`"${res.data.nombre}" quedó seleccionado.`, { titulo });
      return true;
    } catch (err) {
      if (err.response?.status === 409) {
        try {
          const { data } = await api.get(ruta);
          setLista(data);
          const existente = data.find(esIgual);
          if (existente) {
            seleccionar(existente);
            toast.info(`"${existente.nombre}" ya existía, así que lo seleccioné.`);
            return true;
          }
        } catch {
          // si falla la recarga se muestra el error original
        }
      }
      toast.error(err.response?.data?.error || "No se pudo crear. Intenta de nuevo.");
      return false;
    }
  };

  const mismoNombre = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

  const crearMarca = (nombre) =>
    crearEnCatalogo({
      ruta: "/marcas",
      datos: { nombre },
      setLista: setMarcas,
      campo: "marca_id",
      limpiar: { modelo_id: "" },
      esIgual: (m) => mismoNombre(m.nombre, nombre),
      titulo: "Marca creada",
    });

  const crearModelo = (nombre) => {
    const marcaId = Number(nuevoEquipo.marca_id);
    return crearEnCatalogo({
      ruta: "/modelos",
      datos: {
        nombre,
        marca_id: marcaId,
        tipo_id: nuevoEquipo.tipo_id ? Number(nuevoEquipo.tipo_id) : null,
      },
      setLista: setModelos,
      campo: "modelo_id",
      esIgual: (m) => mismoNombre(m.nombre, nombre) && Number(m.marca_id) === marcaId,
      titulo: "Modelo creado",
    });
  };

  const crearDepartamento = (nombre) =>
    crearEnCatalogo({
      ruta: "/departamentos",
      datos: { nombre },
      setLista: setDepartamentos,
      campo: "departamento_id",
      esIgual: (d) => mismoNombre(d.nombre, nombre),
      titulo: "Departamento creado",
    });

  useEffect(() => {
    cargarEquipos();
    fetchListas();
  }, [cargarEquipos]);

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

        const exportarEquipos = async (formato) => {
      try {
        const token = localStorage.getItem("token");

        // 🧠 convertir filtros en query params
        const params = new URLSearchParams(filtros).toString();

        const response = await fetch(
          `${api.defaults.baseURL}/reportes/equipos?formato=${formato}&${params}`,
          {
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        );

        if (!response.ok) {
          throw new Error("Error exportando reporte");
        }

        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);

        const a = document.createElement("a");
        a.href = url;
        a.download = `equipos_${Date.now()}.${formato === "excel" ? "xlsx" : "pdf"}`;
        document.body.appendChild(a);
        a.click();
        a.remove();

        window.URL.revokeObjectURL(url);
        toast.success(
          `Se descargó el reporte en ${formato === "excel" ? "Excel" : "PDF"}.`,
          { titulo: "Exportación lista" }
        );

      } catch (err) {
        console.error(err);
        toast.error("No se pudo exportar el listado de equipos. Intenta de nuevo.");
      }
    };
    
  useEffect(() => {
    const cargarEstados = async () => {
      try {
        const res = await api.get("/estados");
        setEstados(res.data);
      } catch (err) {
        console.error("❌ Error cargando estados", err);
      }
    };

    cargarEstados();
  }, []);


  const fetchEquipos = async () => {
    setLoading(true);
    try {
      const res = await api.get("/equipos");
      setEquipos(res.data);
    } catch (err) {
      console.error("Error cargando equipos:", err);
    } finally {
      setLoading(false);
    }
  };

  const guardarEquipo = async () => {
    setFormError("");

    // 🛑 Validación visual / lógica antes de enviar
    if (!validarFormulario()) return;

    try {
      const editando = modoEdicion && equipoEditando;

      // ✏️ EDITAR
      if (editando) {
        await api.put(`/equipos/${equipoEditando.id}`, nuevoEquipo);
      }
      // ➕ CREAR
      else {
        await api.post("/equipos", nuevoEquipo);
      }

      toast.success(
        editando ? "Los cambios se guardaron." : "El equipo se registró correctamente.",
        { titulo: editando ? "Equipo actualizado" : "Equipo creado" }
      );

      // ✅ Cerrar modal y limpiar el formulario
      cerrarFormulario();

      // 🔄 Refrescar listado
      fetchEquipos();

    } catch (err) {
      console.error("❌ Error guardando equipo:", err);

      // 📩 Mostrar mensaje real del backend
      const msg =
        err.response?.data?.error ||
        err.response?.data?.detail ||
        "Error inesperado al guardar el equipo";

      setFormError(msg);
    }
  };

  const FORMULARIO_VACIO = {
    serial: "",
    sn: "",
    tipo_id: "",
    marca_id: "",
    modelo_id: "",
    estado_id: "",
    fecha_ingreso: "",
    garantia_hasta: "",
    usuario_asignado: null,
    departamento_id: null,
    proveedor: "",
    observaciones: ""
  };

  // Cierra el formulario y lo deja limpio, para que "Registrar" nunca
  // abra con los datos (ni el modo edición) de un equipo anterior.
  const cerrarFormulario = () => {
    setShowModal(false);
    setModoEdicion(false);
    setEquipoEditando(null);
    setNuevoEquipo(FORMULARIO_VACIO);
    setFormError("");
  };

  const abrirRegistro = () => {
    setModoEdicion(false);
    setEquipoEditando(null);
    setNuevoEquipo(FORMULARIO_VACIO);
    setFormError("");
    setShowModal(true);
  };

  // 🚀 NUEVO: Abrir modal de detalle
  const abrirDetalle = (equipo) => {
    setEquipoDetalle(equipo);
    setShowDetalle(true);
  };

  // Llegó desde un QR o desde Inicio (/equipo/5): abre la ficha de ese equipo
  const verEquipo = location.state?.verEquipo;
  useEffect(() => {
    if (!verEquipo || loading) return;
    const equipo = equipos.find((e) => e.id === verEquipo);
    if (equipo) {
      setEquipoDetalle(equipo);
      setShowDetalle(true);
    } else {
      toast.warning("No se encontró ese equipo. Puede que lo hayan eliminado.");
    }
    // Se olvida, para que no se vuelva a abrir al recargar
    navigate("/equipos", { replace: true, state: null });
  }, [verEquipo, loading, equipos, navigate, toast]);

  // Acta y etiquetas: PDF que arma el backend
  const [generando, setGenerando] = useState(false);
  const descargarPDF = async (pedir, nombre) => {
    if (generando) return;
    setGenerando(true);
    try {
      const { data } = await pedir();
      guardarArchivo(data, nombre);
    } catch (err) {
      console.error(err);
      toast.error(await mensajeDeError(err, "No se pudo generar el PDF. Intenta de nuevo."));
    } finally {
      setGenerando(false);
    }
  };

  const descargarActa = (equipo) =>
    descargarPDF(
      () => api.get(`/equipos/${equipo.id}/acta`, { responseType: "blob" }),
      `acta_entrega_${equipo.id}.pdf`
    );

  const descargarEtiquetas = (lista) =>
    descargarPDF(
      () => api.post("/equipos/etiquetas", { ids: lista.map((e) => e.id) }, { responseType: "blob" }),
      lista.length === 1 ? `etiqueta_equipo_${lista[0].id}.pdf` : "etiquetas_equipos.pdf"
    );

 const editarEquipo = (equipo) => {
  setModoEdicion(true);
  setEquipoEditando(equipo);

  setNuevoEquipo({
    serial: equipo.serial ?? "",
    sn: equipo.sn ?? "",
    tipo_id: equipo.tipo_id ?? "",
    marca_id: equipo.marca_id ?? "",
    modelo_id: equipo.modelo_id ?? "",
    estado_id: equipo.estado_id ?? "",
    fecha_ingreso: equipo.fecha_ingreso
      ? equipo.fecha_ingreso.slice(0, 10)
      : "",
    garantia_hasta: equipo.garantia_hasta ?? "",
    usuario_asignado: equipo.usuario_id ?? null,
    departamento_id: equipo.departamento_id ?? null,
    proveedor: equipo.proveedor ?? "",
    observaciones: equipo.observaciones ?? ""
  });

  setFormError("");
  setShowModal(true);
};

const confirmarEliminarEquipo = (equipo) => {
  setEquipoToDelete(equipo);
  setShowDeleteModal(true);
};

const eliminarEquipo = async () => {
  if (!equipoToDelete) return;

  try {
    await api.delete(`/equipos/${equipoToDelete.id}`);

    setShowDeleteModal(false);
    setEquipoToDelete(null);

    fetchEquipos(); // refresca la tabla
    toast.success("El equipo se eliminó.", { titulo: "Equipo eliminado" });
  } catch (err) {
    console.error("Error eliminando equipo:", err);
    toast.error(
      err.response?.data?.error ||
        "No se pudo eliminar el equipo. Puede que tenga historial registrado.",
      { titulo: "No se pudo eliminar" }
    );
  }
};

const validarFormulario = () => {
  if (!nuevoEquipo.serial.trim()) {
    setFormError("El serial es obligatorio");
    return false;
  }

  if (!nuevoEquipo.sn.trim()) {
    setFormError("El S/N es obligatorio");
    return false;
  }

  if (snRepetido) {
    setFormError(`Ya existe un equipo con el S/N ${snRepetido.sn} (ID ${snRepetido.id})`);
    return false;
  }

  if (!nuevoEquipo.estado_id) {
    setFormError("Debe seleccionar un estado");
    return false;
  }

  return true;
};


  return (
    <div className="admin-root">
      <Sidebar user={user} menuOpen={menuOpen} setMenuOpen={setMenuOpen} />

      <main className="admin-main">
        <Header
          title="Equipos"
          descripcion="Inventario de equipos: registro, búsqueda e historial"
          menuOpen={menuOpen}
          setMenuOpen={setMenuOpen}
        />

        <section className="inicio-stats">
          <TarjetaStat icono={Laptop} color="violeta" valor={loading ? null : equipos.length}
            etiqueta="Total de equipos" detalle="Registrados en el inventario" />
          <TarjetaStat icono={CheckCircle2} color="verde" valor={loading ? null : contarEstado("activo")}
            etiqueta="Activos" detalle="En uso o disponibles" />
          <TarjetaStat icono={Wrench} color="ambar"
            valor={loading ? null : contarEstado("reparacion") + contarEstado("mantenimiento")}
            etiqueta="En taller" detalle="Mantenimiento o reparación" />
          <TarjetaStat icono={Truck} color="azul" valor={loading ? null : contarEstado("listo para envio")}
            etiqueta="Listos para envío" detalle="Esperando ser enviados" />
        </section>

        <div className="barra-herramientas">
          <div className="barra-busqueda">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              placeholder="Buscar por serial, S/N, modelo, usuario…"
              aria-label="Buscar equipos"
              value={filtros.search}
              onChange={(e) =>
                setFiltros({ ...filtros, search: e.target.value })
              }
            />
          </div>
          {(filtros.search || filtrosActivos > 0) && !loading && (
            <span className="barra-resultados">
              {equiposFiltrados.length} resultado{equiposFiltrados.length === 1 ? "" : "s"}
            </span>
          )}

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
                  <button type="button" onClick={() => { cargarEquipos(); setMostrarFiltro(false);}}>
                    Aplicar
                  </button>
                </div>
              </div>
              </>
            )}
          </div>

            <button
              type="button"
              className="btn-barra"
              title="Etiquetas de los equipos que se ven en la lista (con la búsqueda y los filtros)"
              disabled={generando || loading || equiposFiltrados.length === 0}
              onClick={() => descargarEtiquetas(equiposFiltrados)}
            >
              <QrCode size={16} />
              Etiquetas QR
            </button>
            <button
              type="button"
              className="btn-barra"
              onClick={() => setMostrarImportar(true)}
            >
              <FileSpreadsheet size={16} />
              Importar Excel
            </button>
            <button
              type="button"
              className="btn-primario"
              onClick={abrirRegistro}
            >
              <Plus size={17} />
              Registrar equipo
            </button>
          </div>
        </div>

        {/* ========================= */}
        {/* PANEL EQUIPOS ANIMADO     */}
        {/* ========================= */}
        <section className="tabla-contenedor panel-slide">
          <h2>Equipos Registrados</h2>

            <>
              {/* HEADER DE LA TABLA (CONTROLES Y MÉTRICAS) */}
              <div className="tabla-header">
                <div className="tabla-info">
                  {loading
                    ? "Cargando equipos..."
                    : `Mostrando ${equiposPaginados.length} de ${equiposFiltrados.length} equipos`}
                </div>

                <div className="tabla-select">
                  <span>Mostrar</span>
                  <select
                    value={registrosPorPagina}
                    onChange={(e) => {
                      const valor =
                        e.target.value === "all"
                          ? "all"
                          : Number(e.target.value);

                      setRegistrosPorPagina(valor);
                      localStorage.setItem(CLAVE_FILAS, String(valor));
                      setPaginaActual(1);
                    }}
                  >
                    {OPCIONES_FILAS.map((o) => (
                      <option key={o} value={o}>{o === "all" ? "Todos" : o}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* TABLA DE ADMINISTRACIÓN */}
              <table className="tabla-admin tabla-equipos">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Serial</th>
                    <th>S/N</th>
                    <th>Tipo</th>
                    <th>Marca</th>
                    <th>Modelo</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && <FilasCargando columnas={8} />}

                  {!loading && equiposPaginados.map((e) => (
                    <tr key={e.id}>
                      <td>{e.id}</td>
                      <td>{e.serial}</td>
                      <td>{e.sn}</td>
                      <td>{e.tipo}</td>
                      <td>{e.marca}</td>
                      <td className="col-modelo">{e.modelo}</td>
                      <td><EstadoBadge estado={e.estado} /></td>
                      <td className="col-acciones">
                        {/* 👁️ VER DETALLE */}
                        <button
                          className="btn-small btn-view"
                          title="Ver Detalle"
                          aria-label="Ver detalle del equipo"
                          onClick={() => abrirDetalle(e)}
                        >
                          <svg width="16" height="16" fill="currentColor" viewBox="0 0 16 16">
                            <path d="M10.5 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z"/>
                            <path d="M0 8s3-5.5 8-5.5s8 5.5 8 5.5s-3 5.5-8 5.5S0 8 0 8zm8 3.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z"/>
                          </svg>
                        </button>

                        {/* ✏️ EDITAR EQUIPO */}
                        <button 
                          className="btn-small btn-edit" 
                          title="Editar Equipo"
                          aria-label="Editar equipo"
                          onClick={() => editarEquipo(e)}
                        >
                          <Pencil size={16} />
                        </button>
                        
                        {/* 🗑️ ELIMINAR EQUIPO */}
                        {user?.rol === "administrador" && (
                          <button 
                            className="btn-small btn-delete" 
                            title="Eliminar"
                            aria-label="Eliminar equipo"
                            onClick={() => confirmarEliminarEquipo(e)}
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}

                  {!loading && equiposFiltrados.length === 0 && (
                    equipos.length === 0 ? (
                      <FilaVacia
                        columnas={8}
                        titulo="Aún no hay equipos registrados"
                        mensaje="Registra el primer equipo con el botón de agregar."
                      />
                    ) : (
                      <FilaVacia
                        columnas={8}
                        filtrado
                        accion={{ label: "Limpiar filtros", onClick: limpiarFiltros }}
                      />
                    )
                  )}
                </tbody>
              </table>
{/* SISTEMA DE PAGINACIÓN */}
              {registrosPorPagina !== "all" && totalPaginas > 1 && (
                <div className="paginacion">
                  <button
                    onClick={() => setPaginaActual(p => p - 1)}
                    disabled={paginaActual === 1}
                  >
                    Anterior
                  </button>

                  <span>
                    Página {paginaActual} de {totalPaginas}
                  </span>

                  <button
                    onClick={() => setPaginaActual(p => p + 1)}
                    disabled={paginaActual === totalPaginas}
                  >
                    Siguiente
                  </button>
                </div>
              )}
            </>
        </section>
        
        {/* ========================= */}
        {/* MODAL CREAR EQUIPO       */}
        {/* ========================= */}
        {showModal && (
          <div className="equipos-overlay" onClick={cerrarFormulario}>
            <div
              className="equipos-modal equipos-modal-form"
              role="dialog"
              aria-modal="true"
              aria-labelledby="titulo-form-equipo"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="equipos-modal-cabecera">
                <h2 id="titulo-form-equipo">
                  {modoEdicion ? "Editar equipo" : "Registrar equipo"}
                </h2>
                <button
                  type="button"
                  className="equipos-modal-x"
                  aria-label="Cerrar"
                  onClick={cerrarFormulario}
                >
                  <X size={20} />
                </button>
              </div>

              <div className="equipos-modal-cuerpo">
              <p className="form-seccion">Identificación</p>
              <div className="form-row">
                <div className="campo">
                  <label htmlFor="eq-serial">Serial</label>
                  <input
                    id="eq-serial"
                    type="text"
                    placeholder="Ej. K100"
                    value={nuevoEquipo.serial}
                    aria-invalid={Boolean(serialRepetido)}
                    className={serialRepetido ? "campo-aviso" : ""}
                    onChange={(e) => setNuevoEquipo({ ...nuevoEquipo, serial: e.target.value })}
                  />
                  {serialRepetido && (
                    <small className="aviso-campo aviso">
                      Otro equipo (ID {serialRepetido.id}) ya usa este serial
                    </small>
                  )}
                </div>

                <div className="campo">
                  <label htmlFor="eq-sn">S/N (número de serie)</label>
                  <input
                    id="eq-sn"
                    type="text"
                    placeholder="Ej. SN-001"
                    value={nuevoEquipo.sn}
                    aria-invalid={Boolean(snRepetido)}
                    className={snRepetido ? "campo-error" : ""}
                    onChange={(e) => setNuevoEquipo({ ...nuevoEquipo, sn: e.target.value })}
                  />
                  {snRepetido && (
                    <small className="aviso-campo error">
                      Este S/N ya está registrado (ID {snRepetido.id})
                    </small>
                  )}
                </div>
              </div>

              <p className="form-seccion">Equipo</p>
              <div className="form-row">
                <div className="campo">
                  <label htmlFor="eq-tipo">Tipo</label>
                  <select
                    id="eq-tipo"
                    value={nuevoEquipo.tipo_id}
                    onChange={(e) =>
                      setNuevoEquipo({
                        ...nuevoEquipo,
                        tipo_id: e.target.value,
                        marca_id: "",
                        modelo_id: ""
                      })
                    }
                  >
                    <option value="">Seleccione…</option>
                    {tipos.map(t => (
                      <option key={t.id} value={t.id}>{t.nombre}</option>
                    ))}
                  </select>
                </div>

                <div className="campo">
                  <label htmlFor="eq-marca">Marca</label>
                  <CampoConCrear
                    etiqueta="marca"
                    placeholder="Nombre de la nueva marca"
                    deshabilitado={!nuevoEquipo.tipo_id}
                    onCrear={crearMarca}
                  >
                    <select
                      id="eq-marca"
                      value={nuevoEquipo.marca_id}
                      disabled={!nuevoEquipo.tipo_id}
                      onChange={(e) =>
                        setNuevoEquipo({
                          ...nuevoEquipo,
                          marca_id: e.target.value,
                          modelo_id: ""
                        })
                      }
                    >
                      <option value="">
                        {nuevoEquipo.tipo_id ? "Seleccione…" : "Elija primero el tipo"}
                      </option>
                      {marcas.map(m => (
                        <option key={m.id} value={m.id}>
                          {m.nombre}
                        </option>
                      ))}
                    </select>
                  </CampoConCrear>
                </div>
              </div>

              <div className="form-row">
                <div className="campo">
                  <label htmlFor="eq-modelo">Modelo</label>
                  <CampoConCrear
                    etiqueta="modelo"
                    placeholder="Nombre del nuevo modelo"
                    deshabilitado={!nuevoEquipo.marca_id}
                    onCrear={crearModelo}
                  >
                    <select
                      id="eq-modelo"
                      value={nuevoEquipo.modelo_id}
                      disabled={!nuevoEquipo.marca_id}
                      onChange={(e) =>
                        setNuevoEquipo({
                          ...nuevoEquipo,
                          modelo_id: e.target.value
                        })
                      }
                    >
                      <option value="">
                        {nuevoEquipo.marca_id ? "Seleccione…" : "Elija primero la marca"}
                      </option>
                      {modelosFiltrados.map(mo => (
                        <option key={mo.id} value={mo.id}>{mo.nombre}</option>
                      ))}
                    </select>
                  </CampoConCrear>
                </div>

                <div className="campo">
                  <label htmlFor="eq-proveedor">Proveedor <span className="opcional">(opcional)</span></label>
                  <input
                    id="eq-proveedor"
                    type="text"
                    placeholder="Dónde se compró"
                    value={nuevoEquipo.proveedor || ""}
                    onChange={(e) => setNuevoEquipo({ ...nuevoEquipo, proveedor: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="campo">
                  <label htmlFor="eq-fecha">Fecha de ingreso</label>
                  <input
                    id="eq-fecha"
                    type="date"
                    value={nuevoEquipo.fecha_ingreso || ""}
                    onChange={(e) => setNuevoEquipo({ ...nuevoEquipo, fecha_ingreso: e.target.value })}
                  />
                </div>

                <div className="campo">
                  <label htmlFor="eq-estado">Estado</label>
                  <select
                    id="eq-estado"
                    value={nuevoEquipo.estado_id}
                    onChange={(e) => setNuevoEquipo({ ...nuevoEquipo, estado_id: e.target.value })}
                  >
                    <option value="">Seleccione…</option>
                    {estados.map((e) => (
                      <option key={e.id} value={e.id}>
                        {textoEstado(e.nombre)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-row full">
                <div className="campo">
                  <label htmlFor="eq-garantia">Garantía hasta <span className="opcional">(opcional)</span></label>
                  <input
                    id="eq-garantia"
                    type="date"
                    value={nuevoEquipo.garantia_hasta || ""}
                    onChange={(e) => setNuevoEquipo({ ...nuevoEquipo, garantia_hasta: e.target.value })}
                  />
                </div>
              </div>

              <p className="form-seccion">Asignación</p>
              <div className="form-row">
                <div className="campo">
                  <label htmlFor="eq-usuario">Usuario asignado <span className="opcional">(opcional)</span></label>
                  <select
                    id="eq-usuario"
                    value={nuevoEquipo.usuario_asignado || ""}
                    onChange={(e) => setNuevoEquipo({ ...nuevoEquipo, usuario_asignado: e.target.value })}
                  >
                    <option value="">Sin asignar</option>
                    {/* Solo activos; si el equipo ya tenía a un desactivado, se muestra marcado */}
                    {usuarios
                      .filter(u => u.activo !== false || String(u.id) === String(nuevoEquipo.usuario_asignado))
                      .map(u => (
                        <option key={u.id} value={u.id}>
                          {u.nombre} — {u.email}{u.activo === false ? " (desactivado)" : ""}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="campo">
                  <label htmlFor="eq-depto">Departamento <span className="opcional">(opcional)</span></label>
                  <CampoConCrear
                    etiqueta="departamento"
                    placeholder="Nombre del nuevo departamento"
                    onCrear={crearDepartamento}
                  >
                    <select
                      id="eq-depto"
                      value={nuevoEquipo.departamento_id || ""}
                      onChange={(e) => setNuevoEquipo({ ...nuevoEquipo, departamento_id: e.target.value })}
                    >
                      <option value="">Sin departamento</option>
                      {departamentos.map(d => (
                        <option key={d.id} value={d.id}>{d.nombre}</option>
                      ))}
                    </select>
                  </CampoConCrear>
                </div>
              </div>

              <div className="form-row full">
                <div className="campo">
                  <label htmlFor="eq-obs">Observaciones <span className="opcional">(opcional)</span></label>
                  <textarea
                    id="eq-obs"
                    placeholder="Estado físico, accesorios, notas…"
                    value={nuevoEquipo.observaciones || ""}
                    onChange={(e) => setNuevoEquipo({ ...nuevoEquipo, observaciones: e.target.value })}
                  />
                </div>
              </div>

                {formError && (
                  <div className="form-error-box" role="alert">
                    {formError}
                  </div>
                )}
              </div>

              {/* Botones */}
              <div className="equipos-modal-pie">
                <button type="button" className="equipos-btn-close" onClick={cerrarFormulario}>Cancelar</button>
                <button type="button" className="equipos-btn-save" onClick={guardarEquipo}>
                  {modoEdicion ? "Guardar cambios" : "Registrar equipo"}
                </button>
              </div>

            </div>
          </div>
        )}
        {/* ========================= */}
        {/* MODAL DETALLE EQUIPO     */}
        {/* ========================= */}
        {showDetalle && equipoDetalle && (
          <div className="equipos-overlay" onClick={() => setShowDetalle(false)}>
            <div className="equipos-modal" onClick={(e) => e.stopPropagation()}>
              
              <h2>Detalle del Equipo</h2>

              <div className="detalle-box">

                <p><strong>ID:</strong> {equipoDetalle.id}</p>
                <p><strong>Serial:</strong> {equipoDetalle.serial}</p>
                <p><strong>S/N:</strong> {equipoDetalle.sn}</p>

                <p><strong>Estado:</strong> <EstadoBadge estado={equipoDetalle.estado} /></p>
                <p><strong>Fecha Ingreso: </strong> 
                  {textoDia(equipoDetalle.fecha_ingreso)}
                </p>
                <p><strong>Garantía hasta:</strong> {textoDia(equipoDetalle.garantia_hasta)}
                  {equipoDetalle.garantia_hasta && equipoDetalle.garantia_hasta < hoyLocal() && " (vencida)"}
                </p>
                <p>
                  <strong>Proveedor:</strong>{" "}
                  {equipoDetalle.proveedor || "—"}
                </p>
                {/* RELACIONES */}
                <p><strong>Tipo:</strong> {equipoDetalle.tipo || "—"}</p>
                <p><strong>Marca:</strong> {equipoDetalle.marca || "—"}</p>
                <p><strong>Modelo:</strong> {equipoDetalle.modelo || "—"}</p>
                <p><strong>Departamento:</strong> {equipoDetalle.departamento || "—"}</p>

                {/* Usuario asignado */}
                <p><strong>Usuario Asignado:</strong> 
                  {equipoDetalle.usuario_nombre 
                    ? `${equipoDetalle.usuario_nombre} (${equipoDetalle.usuario_email})` 
                    : "No asignado"}
                </p>

                <p>
                  <strong>Observaciones:</strong><br />
                  {equipoDetalle.observaciones || "Sin observaciones"}
                </p>
              </div>

                <div className="historial-link">

                <button
                  className="btn-link-historial"
                  onClick={() => verHistorial(equipoDetalle)}
                >
                  <i>
                    <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M12 1.75a10.25 10.25 0 1010.25 10.25A10.262 10.262 0 0012 1.75zM12 
                      20.25a8.25 8.25 0 118.25-8.25A8.26 8.26 0 0112 20.25z"/>
                      <path d="M12 6.75a.75.75 0 00-.75.75v4.5l3.25 1.95a.75.75 0 10.75-1.3l-2.75-1.65V7.5A.75.75 0 0012 6.75z"/>
                    </svg>
                  </i>
                    Ver Historial
                </button>

                <button
                  type="button"
                  className="btn-link-historial"
                  disabled={generando}
                  onClick={() => descargarActa(equipoDetalle)}
                >
                  <FileSignature size={16} />
                  Acta de entrega
                </button>

                <button
                  type="button"
                  className="btn-link-historial"
                  disabled={generando}
                  onClick={() => descargarEtiquetas([equipoDetalle])}
                >
                  <QrCode size={16} />
                  Etiqueta QR
                </button>
              </div>
              <button className="equipos-btn-close" onClick={() => setShowDetalle(false)}>
                Cerrar
              </button>
            </div>
          </div>
        )}

        {equipoHistorial && (
          <HistorialModal equipo={equipoHistorial} onClose={cerrarHistorial} />
        )}

        {mostrarImportar && (
          <ImportarEquiposModal
            onCerrar={() => setMostrarImportar(false)}
            onImportado={() => {
              cargarEquipos();
              fetchListas();
            }}
          />
        )}

        {showDeleteModal && (
          <div className="modal-overlay show">
            <div className="modal-box" style={{ padding: "28px" }}>

              {/* ICONO */}
              <div style={{ textAlign: "center", marginBottom: "20px" }}>
                <svg width="85" height="85" viewBox="0 0 16 16" fill="#ff4a4a">
                  <path d="M5.5 5.5a.5.5 0 0 1 .5.5v6a.5.5 
                  0 0 1-1 0v-6a.5.5 0 0 1 .5-.5zm5 
                  0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 
                  0v-6a.5.5 0 0 1 .5-.5z" />
                  <path d="M14.5 3a1 1 0 0 1-1 
                  1H13v9a2 2 0 0 1-2 
                  2H5a2 2 0 0 1-2-2V4h-.5a1 1 
                  0 0 1 0-2h3.1a2 2 0 0 1 
                  1.9-1.5h2a2 2 0 0 1 1.9 
                  1.5h3.1a1 1 0 0 1 1 1z" />
                </svg>
              </div>

              <h2 style={{ textAlign: "center", fontSize: "22px" }}>
                Eliminar equipo
              </h2>

              <p style={{ textAlign: "center", marginTop: "10px" }}>
                ¿Estás seguro que deseas eliminar el equipo?
                <br />
                <b>{equipoToDelete?.serial} / {equipoToDelete?.sn}</b>
                <br /><br />
                <span style={{ opacity: 0.8 }}>
                  Esta acción no se puede deshacer.
                </span>
              </p>

              <div style={{ display: "flex", gap: "12px", marginTop: "26px" }}>
                <button
                  className="modal-save"
                  onClick={eliminarEquipo}
                  style={{ background: "#ff4a4a", fontWeight: "600" }}
                >
                  Eliminar
                </button>

                <button
                  className="modal-save"
                  onClick={() => setShowDeleteModal(false)}
                  style={{
                    background: "var(--input-bg)",
                    color: "var(--text)",
                    border: "1px solid var(--input-border)",
                    fontWeight: "600"
                  }}
                >
                  Cancelar
                </button>
              </div>

            </div>
          </div>
        )}
        <div className="btn-wrap-export">
          <button
            className="btn-export excel"
            onClick={() => exportarEquipos("excel")}
          >
            Excel
          </button>

          <button
            className="btn-export pdf"
            onClick={() => exportarEquipos("pdf")}
          >
            PDF
          </button>
        </div>

        <PieLegal />
      </main>
    </div>
  );
};
export default EquiposPage;
