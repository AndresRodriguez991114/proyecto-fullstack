import React, { useEffect, useState, useCallback, useRef } from "react";
import { Pencil, Trash2, X, ShieldCheck, User } from "lucide-react";
import api from "../api";
import { useForm } from "react-hook-form";
import { FilasCargando, FilaVacia } from "../components/UIComun";

// Etiqueta de color para el rol
export const RolBadge = ({ rol }) => {
  const admin = ["administrador", "admin"].includes(String(rol).toLowerCase());
  return (
    <span className={`rol-badge ${admin ? "admin" : "usuario"}`}>
      {admin ? <ShieldCheck size={13} /> : <User size={13} />}
      {admin ? "Administrador" : "Usuario"}
    </span>
  );
};

const UsersPanel = ({ onUsuarios, openUserModal, setOpenUserModal, showSuccess, showError }) => {
  // Se guarda en una ref para que un callback nuevo del padre no vuelva a pedir la lista
  const onUsuariosRef = useRef(onUsuarios);
  onUsuariosRef.current = onUsuarios;

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [serverMsg, setServerMsg] = useState("");
  const [editingUser, setEditingUser] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [userToDelete, setUserToDelete] = useState(null);


  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isValid },
  } = useForm({ mode: "onChange" });

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/usuarios");
      setUsers(res.data || []);
      onUsuariosRef.current?.(res.data || []);
    } catch (err) {
      console.error("Error fetch users:", err);
      setServerMsg("No se pudo obtener la lista de usuarios");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // ===========================================================
  //   CREAR / EDITAR
  // ===========================================================
  const onSubmit = async (data) => {
    setServerMsg("");

    try {
      if (editingUser) {
      await api.put(`/usuarios/${editingUser.id}`, data);
      setServerMsg("Usuario actualizado correctamente");
      showSuccess("Usuario actualizado correctamente");
    } else {
      await api.post("/usuarios", data);
      setServerMsg("Usuario creado correctamente");
      showSuccess("Usuario creado correctamente");
    }

      reset();
      setEditingUser(null);
      setOpenUserModal(false);
      fetchUsers();
    } catch (err) {
      console.error("Error guardando usuario:", err);
      const msg = err.response?.data?.error || "Error guardando usuario";
      setServerMsg(msg);
      showError(msg);
    }
  };

  // ===========================================================
  //   EDITAR
  // ===========================================================
  const editarUsuario = (usuario) => {
    setEditingUser(usuario);

    setValue("nombre", usuario.nombre);
    setValue("email", usuario.email);
    setValue("rol", usuario.rol);
    setValue("password", "");

    setOpenUserModal(true);
  };

  const confirmarEliminar = (user) => {
    setUserToDelete(user);
    setShowDeleteModal(true);
  };


  // ===========================================================
  //   ELIMINAR
  // ===========================================================
const handleDelete = async () => {
  if (!userToDelete) return;

  try {
    await api.delete(`/usuarios/${userToDelete.id}`);
    setShowDeleteModal(false);
    setUserToDelete(null);
    fetchUsers();

    showSuccess("Usuario eliminado correctamente");

  } catch (err) {
    console.error("Error eliminando usuario:", err);
    showError(err.response?.data?.error || "Error al eliminar el usuario");
  }
};


  return (
    <div className="users-panel">
      <h2>Lista de usuarios</h2>

      <div className="users-grid">
        <div className="users-list">
            <table className="users-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Nombre</th>
                  <th>Email</th>
                  <th>Rol</th>
                  <th>Acciones</th>
                </tr>
              </thead>

              <tbody>
                {loading && <FilasCargando columnas={5} filas={4} />}

                {!loading && users.length === 0 && (
                  <FilaVacia
                    columnas={5}
                    titulo={serverMsg ? "No se pudo cargar la lista" : "No hay usuarios registrados"}
                    mensaje={serverMsg || "Crea el primer usuario con el botón de agregar."}
                    accion={serverMsg ? { label: "Reintentar", onClick: fetchUsers } : undefined}
                  />
                )}

                {!loading && users.map((u) => (
                  <tr key={u.id}>
                    <td>{u.id}</td>
                    <td>{u.nombre}</td>
                    <td>{u.email}</td>
                    <td><RolBadge rol={u.rol} /></td>

                    <td>

                      {/* ================================
                          BOTÓN EDITAR
                          ================================ */}
                      <button
                        className="btn-small btn-edit"
                        title="Editar"
                        aria-label={`Editar a ${u.nombre}`}
                        onClick={() => editarUsuario(u)}
                      >
                        <Pencil size={16} />
                      </button>

                      {/* ================================
                          BOTÓN ELIMINAR (OCULTO ADMINS)
                          ================================ */}
                      {u.rol !== "administrador" && (
                        <button
                          className="btn-small btn-delete"
                          title="Eliminar"
                          aria-label={`Eliminar a ${u.nombre}`}
                          onClick={() => confirmarEliminar(u)}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}

                    </td>
                  </tr>
                ))}
              </tbody>

            </table>
        </div>
      </div>

      {/* =======================================================
           MODAL DE CREAR / EDITAR
      ======================================================== */}
      {openUserModal && (
        <div className="modal-overlay show">
          <div className="modal-box">

            <div className="modal-header">
              <h2>{editingUser ? "Editar Usuario" : "Crear Nuevo Usuario"}</h2>
              <button
                type="button"
                className="modal-close"
                aria-label="Cerrar"
                onClick={() => {
                  setOpenUserModal(false);
                  reset();
                  setEditingUser(null);
                }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="modal-form">
              <label htmlFor="us-nombre">Nombre</label>
              <input id="us-nombre" placeholder="Ej. Ana Pérez" {...register("nombre", { required: true })} />
              {errors.nombre && <small className="err">Requerido</small>}

              <label htmlFor="us-email">Correo electrónico</label>
              <input
                id="us-email"
                type="email"
                placeholder="nombre@empresa.com"
                {...register("email", {
                  required: true,
                  pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                })}
              />
              {errors.email && <small className="err">Correo inválido</small>}

              <label htmlFor="us-clave">
                Contraseña{editingUser && <span className="opcional"> (déjala vacía para no cambiarla)</span>}
              </label>
              <input
                id="us-clave"
                type="password"
                autoComplete="new-password"
                placeholder={editingUser ? "Sin cambios" : "Mínimo 6 caracteres"}
                {...register("password", editingUser ? {} : { required: true, minLength: 6 })}
              />

              <label htmlFor="us-rol">Rol</label>
              <select id="us-rol" {...register("rol", { required: true })}>
                <option value="usuario">Usuario</option>
                <option value="administrador">Administrador</option>
              </select>

              {serverMsg && <p className="server-msg">{serverMsg}</p>}

              <button className="modal-save" type="submit" disabled={!isValid}>
                {editingUser ? "Guardar cambios" : "Crear usuario"}
              </button>

            </form>
          </div>
        </div>
      )}
      {showDeleteModal && (
  <div className="modal-overlay show">
    <div className="modal-box" style={{ padding: "28px" }}>

      {/* ICONO GRANDE */}
      <div style={{ textAlign: "center", marginBottom: "20px" }}>
        <svg 
          width="85" 
          height="85" 
          viewBox="0 0 16 16"
          fill="#ff4a4a"
        >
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

      {/* TÍTULO */}
      <h2 style={{ 
        textAlign: "center", 
        marginBottom: "4px",
        fontSize: "22px"
      }}>
        Eliminar usuario
      </h2>

      {/* TEXTO */}
      <p style={{ 
        textAlign: "center", 
        marginTop: "10px",
        fontSize: "15px"
      }}>
        ¿Estás seguro que deseas eliminar a  
        <br />
        <b>{userToDelete?.nombre}</b>?
        <br /><br />
        <span style={{ opacity: 0.8 }}>
          Esta acción no se puede deshacer.
        </span>
      </p>

      {/* BOTONES */}
      <div style={{
        display: "flex",
        gap: "12px",
        marginTop: "26px"
      }}>
        
        {/* Botón CANCELAR */}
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

        {/* Botón ELIMINAR */}
        <button
          className="modal-save"
          onClick={handleDelete}
          style={{
            background: "#ff4a4a",
            fontWeight: "600"
          }}
        >
          Eliminar
        </button>

      </div>
    </div>
  </div>
)}

    </div>
  );
};

export default UsersPanel;
