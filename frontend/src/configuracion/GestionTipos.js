import React, { useEffect, useState } from "react";
import { Shapes, Plus, Pencil, Trash2 } from "lucide-react";
import { useToast } from "../components/Notificaciones";
import ConfirmModal from "../components/ConfirmModal";
import {
    obtenerTipos,
    crearTipo,
    actualizarTipo,
    eliminarTipo
} from "../services/tiposService";

const GestionTipos = ({ admin = false, onCambio }) => {
    const [tipo, setTipo] = useState("");
    const [tipos, setTipos] = useState([]);
    const [loading, setLoading] = useState(true);
    const [editando, setEditando] = useState(null);
    const [nuevoNombre, setNuevoNombre] = useState("");
    const toast = useToast();

    const [modalEliminar, setModalEliminar] = useState(false);
    const [tipoEliminar, setTipoEliminar] = useState(null);

    const cargarTipos = async () => {
        try {
            setLoading(true);
            const data = await obtenerTipos();
            setTipos(data);
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    const guardarTipo = async () => {
        if (!tipo.trim()) return;
        try {
            await crearTipo(tipo);
            setTipo("");
            await cargarTipos();
            onCambio?.();
            toast.success("El tipo fue creado correctamente.", { titulo: "Tipo creado" });
        } catch (error) {
            console.error(error);
            toast.error(error.response?.data?.error || "Ocurrió un error al crear el tipo.", { titulo: "Error" });
        }
    };

    const iniciarEdicion = (tipo) => {
        setEditando(tipo.id);
        setNuevoNombre(tipo.nombre);
    };  

    const guardarEdicion = async () => {
        if (!nuevoNombre.trim()) return;
        try {
            await actualizarTipo(editando, nuevoNombre);
            setEditando(null);
            setNuevoNombre("");
            await cargarTipos();
            onCambio?.();
            toast.success("El tipo fue actualizado correctamente.", { titulo: "Tipo actualizado" });
        } catch (error) {
            console.error(error);
            toast.error(error.response?.data?.error || "Ocurrió un error al actualizar.", { titulo: "Error" });
        }
    };

    const borrarTipo = async () => {
        try {
            await eliminarTipo(tipoEliminar.id);
            setModalEliminar(false);
            setTipoEliminar(null);
            await cargarTipos();
            onCambio?.();
            toast.success("El tipo fue eliminado correctamente.", { titulo: "Tipo eliminado" });
        } catch (error) {
            toast.error(error.response?.data?.error || "No fue posible eliminar.", { titulo: "Error" });
        }
    };

    useEffect(() => {
        cargarTipos();
    }, []);

    return (
        <div className="config-card">
            <div className="config-card-header">
                <Shapes size={24} />
                <h2>Tipos de Equipo</h2>
            </div>

            <div className="config-card-body">
                <div className="config-list">
                    {loading ? (
                        <p>Cargando tipos...</p>
                    ) : tipos.length === 0 ? (
                        <p className="config-empty">No hay tipos registrados.</p>
                    ) : (
                        tipos.map((item) => (
                            <div className="config-item" key={item.id}>
                                {editando === item.id ? (
                                    <input
                                        className="config-input"
                                        value={nuevoNombre}
                                        onChange={(e) => setNuevoNombre(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                guardarEdicion();
                                            }
                                        }}
                                        autoFocus
                                    />
                                ) : (
                                    <span>{item.nombre}</span>
                                )}

                                {admin && (
                                    <div className="config-actions">
                                        <button
                                            className="config-icon-btn"
                                            title={editando === item.id ? "Guardar tipo" : "Editar tipo"}
                                            aria-label={editando === item.id ? "Guardar tipo" : "Editar tipo"}
                                            onClick={() => {
                                                if (editando === item.id) {
                                                    guardarEdicion();
                                                } else {
                                                    iniciarEdicion(item);
                                                }
                                            }}
                                        >
                                            <Pencil size={16} />
                                        </button>

                                        <button
                                            className="config-icon-btn delete"
                                            title="Eliminar tipo"
                                            aria-label="Eliminar tipo"
                                            onClick={() => {
                                                setTipoEliminar(item);
                                                setModalEliminar(true);
                                            }}
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    </div>
                                )}
                            </div>
                        ))
                    )}
                </div>

                <div className="config-form">
                    <input
                        className="config-input"
                        placeholder="Nuevo tipo..."
                        value={tipo}
                        onChange={(e) => setTipo(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                guardarTipo();
                            }
                        }}
                    />

                    <button
                        className="config-btn"
                        disabled={!tipo.trim()}
                        onClick={guardarTipo}
                    >
                        <Plus size={18} />
                        Agregar
                    </button>
                </div>
            </div>
            

            <ConfirmModal
                show={modalEliminar}
                title="Eliminar tipo"
                message={
                    tipoEliminar ? (
                        <>
                            ¿Estás seguro de que deseas eliminar el tipo <strong>{tipoEliminar.nombre}</strong>?
                            <span
                                style={{
                                    display: "block",
                                    marginTop: "12px",
                                    fontSize: "0.9em",
                                    opacity: 0.8
                                }}
                            >
                                Esta acción no se puede deshacer.
                            </span>
                        </>
                    ) : null
                }
                confirmText="Eliminar"
                cancelText="Cancelar"
                onCancel={() => {
                    setModalEliminar(false);
                    setTipoEliminar(null);
                }}
                onConfirm={borrarTipo}
            />
        </div>
    );
};

export default GestionTipos;
