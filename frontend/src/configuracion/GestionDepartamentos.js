import React, { useCallback, useEffect, useState } from "react";
import { Building2, Plus, Pencil, Trash2 } from "lucide-react";
import { useToast } from "../components/Notificaciones";
import ConfirmModal from "../components/ConfirmModal";
import {
    obtenerDepartamentos,
    crearDepartamento,
    actualizarDepartamento,
    eliminarDepartamento
} from "../services/departamentosService";

const GestionDepartamentos = ({ admin = false }) => {
    const [departamento, setDepartamento] = useState("");
    const [departamentos, setDepartamentos] = useState([]);
    const [loading, setLoading] = useState(true);
    const [editando, setEditando] = useState(null);
    const [nuevoNombre, setNuevoNombre] = useState("");
    const toast = useToast();
    const [modalEliminar, setModalEliminar] = useState(false);
    const [departamentoEliminar, setDepartamentoEliminar] = useState(null);

    const cargarDepartamentos = useCallback(async () => {
        try {
            setLoading(true);
            const data = await obtenerDepartamentos();
            setDepartamentos(data);
        } catch (error) {
            console.error(error);
            toast.error(error.response?.data?.error || "No se pudieron cargar los departamentos.", { titulo: "Error" });
        } finally {
            setLoading(false);
        }
    }, [toast]);

    const guardarDepartamento = async () => {
        if (!departamento.trim()) return;

        try {
            await crearDepartamento(departamento);
            setDepartamento("");
            await cargarDepartamentos();
            toast.success("El departamento fue creado correctamente.", { titulo: "Departamento creado" });
        } catch (error) {
            console.error(error);
            toast.error(error.response?.data?.error || "Ocurrió un error al crear el departamento.", { titulo: "Error" });
        }
    };

    const iniciarEdicion = (item) => {
        setEditando(item.id);
        setNuevoNombre(item.nombre);
    };

    const guardarEdicion = async () => {
        if (!nuevoNombre.trim()) return;

        try {
            await actualizarDepartamento(editando, nuevoNombre);
            setEditando(null);
            setNuevoNombre("");
            await cargarDepartamentos();
            toast.success("El departamento fue actualizado correctamente.", { titulo: "Departamento actualizado" });
        } catch (error) {
            console.error(error);
            toast.error(error.response?.data?.error || "Ocurrió un error al actualizar.", { titulo: "Error" });
        }
    };

    const borrarDepartamento = async () => {
        try {
            await eliminarDepartamento(departamentoEliminar.id);
            setModalEliminar(false);
            setDepartamentoEliminar(null);
            await cargarDepartamentos();
            toast.success("El departamento fue eliminado correctamente.", { titulo: "Departamento eliminado" });
        } catch (error) {
            console.error(error);
            toast.error(error.response?.data?.error || "No fue posible eliminar.", { titulo: "Error" });
        }
    };

    useEffect(() => {
        cargarDepartamentos();
    }, [cargarDepartamentos]);

    return (
        <div className="config-card">
            <div className="config-card-header">
                <Building2 size={24} />
                <h2>Gestión de Departamentos</h2>
            </div>

            <div className="config-card-body">
                <div className="config-list">
                    {loading ? (
                        <p>Cargando departamentos...</p>
                    ) : departamentos.length === 0 ? (
                        <p className="config-empty">No hay departamentos registrados.</p>
                    ) : (
                        departamentos.map((item) => (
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
                                            title={editando === item.id ? "Guardar departamento" : "Editar departamento"}
                                            aria-label={editando === item.id ? "Guardar departamento" : "Editar departamento"}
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
                                            title="Eliminar departamento"
                                            aria-label="Eliminar departamento"
                                            onClick={() => {
                                                setDepartamentoEliminar(item);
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
                        type="text"
                        className="config-input"
                        placeholder="Nuevo departamento..."
                        value={departamento}
                        onChange={(e) => setDepartamento(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                guardarDepartamento();
                            }
                        }}
                    />

                    <button className="config-btn" onClick={guardarDepartamento} disabled={!departamento.trim()}>
                        <Plus size={18} />
                        Agregar
                    </button>
                </div>
            </div>


            <ConfirmModal
                show={modalEliminar}
                title="Eliminar departamento"
                message={
                    departamentoEliminar ? (
                        <>
                            ¿Estás seguro de que deseas eliminar el departamento <strong>{departamentoEliminar.nombre}</strong>?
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
                    setDepartamentoEliminar(null);
                }}
                onConfirm={borrarDepartamento}
            />
        </div>
    );
};

export default GestionDepartamentos;