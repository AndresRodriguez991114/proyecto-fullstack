import api from "../api";

// Obtener todos los tipos de equipo
export const obtenerTipos = async () => {
    const { data } = await api.get("/tipos");
    return data;
};

// Crear tipo
export const crearTipo = async (nombre) => {
    const { data } = await api.post("/tipos", { nombre });
    return data;
};

// Actualizar tipo
export const actualizarTipo = async (id, nombre) => {
    const { data } = await api.put(`/tipos/${id}`, { nombre });
    return data;
};

// Eliminar tipo
export const eliminarTipo = async (id) => {
    const { data } = await api.delete(`/tipos/${id}`);
    return data;
};
