import React, { useEffect, useState, useCallback, useRef } from "react";
import { Pencil, Trash2, UserX, UserCheck, X, ShieldCheck, User, ChevronDown, ChevronRight } from "lucide-react";
import api from "../api";
import { useForm } from "react-hook-form";
import { FilasCargando, FilaVacia } from "../components/UIComun";
import ConfirmModal from "../components/ConfirmModal";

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
  // Usuario a activar o desactivar (null = modal cerrado)
  const [userToToggle, setUserToToggle] = useState(null);
  // Usuario a eliminar (null = modal cerrado)
  const [userToDelete, setUserToDelete] = useState(null);
  // Los desactivados van abajo, ocultos hasta que se abran
  const [verInactivos, setVerInactivos] = useState(false);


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

  // ===========================================================
  //   DESACTIVAR / REACTIVAR
  //   Para quien tiene historial y ya no necesita acceso.
  // ===========================================================
  const cambiarActivo = async () => {
    if (!userToToggle) return;
    const activo = userToToggle.activo === false; // si está inactivo, se reactiva

    try {
      await api.patch(`/usuarios/${userToToggle.id}/activo`, { activo });
      setUserToToggle(null);
      fetchUsers();
      showSuccess(activo ? "Usuario reactivado" : "Usuario desactivado: ya no puede entrar");
    } catch (err) {
      console.error("Error cambiando el estado del usuario:", err);
      showError(err.response?.data?.error || "No se pudo cambiar el estado del usuario");
    }
  };

  // ===========================================================
  //   ELIMINAR
  //   Solo se puede si no tiene registros; si los tiene, el
  //   servidor responde con el motivo y hay que desactivarlo.
  // ===========================================================
  const eliminarUsuario = async () => {
    if (!userToDelete) return;

    try {
      await api.delete(`/usuarios/${userToDelete.id}`);
      setUserToDelete(null);
      fetchUsers();
      showSuccess("Usuario eliminado");
    } catch (err) {
      console.error("Error eliminando usuario:", err);
      setUserToDelete(null);
      showError(err.response?.data?.error || "No se pudo eliminar el usuario");
    }
  };

  const activos = users.filter((u) => u.activo !== false);
  const inactivos = users.filter((u) => u.activo === false);
  const esAdminRol = (u) => ["administrador", "admin"].includes(String(u.rol).toLowerCase());

  const filaUsuario = (u) => (
    <tr key={u.id} className={u.activo === false ? "fila-inactiva" : undefined}>
      <td>{u.id}</td>
      <td>{u.nombre}</td>
      <td>{u.email}</td>
      <td><RolBadge rol={u.rol} /></td>
      <td>
        <span className={`estado-badge ${u.activo === false ? "inactivo" : "activo"}`}>
          {u.activo === false ? "Inactivo" : "Activo"}
        </span>
      </td>

      <td className="col-acciones">
        <button
          className="btn-small btn-edit"
          title="Editar"
          aria-label={`Editar a ${u.nombre}`}
          onClick={() => editarUsuario(u)}
        >
          <Pencil size={16} />
        </button>

        {/* Los administradores no se desactivan ni se eliminan */}
        {u.activo === false ? (
          <button
            className="btn-small btn-reactivar"
            title="Reactivar"
            aria-label={`Reactivar a ${u.nombre}`}
            onClick={() => setUserToToggle(u)}
          >
            <UserCheck size={16} />
          </button>
        ) : (
          !esAdminRol(u) && (
            <button
              className="btn-small btn-desactivar"
              title="Desactivar"
              aria-label={`Desactivar a ${u.nombre}`}
              onClick={() => setUserToToggle(u)}
            >
              <UserX size={16} />
            </button>
          )
        )}

        {!esAdminRol(u) && (
          <button
            className="btn-small btn-delete"
            title="Eliminar"
            aria-label={`Eliminar a ${u.nombre}`}
            onClick={() => setUserToDelete(u)}
          >
            <Trash2 size={16} />
          </button>
        )}
      </td>
    </tr>
  );

  const encabezado = (
    <thead>
      <tr>
        <th>ID</th>
        <th>Nombre</th>
        <th>Email</th>
        <th>Rol</th>
        <th>Estado</th>
        <th className="col-acciones">Acciones</th>
      </tr>
    </thead>
  );

  return (
    <div className="users-panel">
      <h2>Lista de usuarios</h2>

      <div className="users-grid">
        <div className="users-list">
            <table className="users-table">
              {encabezado}

              <tbody>
                {loading && <FilasCargando columnas={6} filas={4} />}

                {!loading && activos.length === 0 && (
                  <FilaVacia
                    columnas={6}
                    titulo={serverMsg ? "No se pudo cargar la lista" : "No hay usuarios activos"}
                    mensaje={serverMsg || "Crea el primer usuario con el botón de agregar."}
                    accion={serverMsg ? { label: "Reintentar", onClick: fetchUsers } : undefined}
                  />
                )}

                {!loading && activos.map(filaUsuario)}
              </tbody>
            </table>
        </div>
      </div>

      {/* =======================================================
           USUARIOS DESACTIVADOS (abajo y ocultos por defecto)
      ======================================================== */}
      {!loading && inactivos.length > 0 && (
        <div className="usuarios-inactivos">
          <button
            type="button"
            className="usuarios-inactivos-toggle"
            aria-expanded={verInactivos}
            onClick={() => setVerInactivos((v) => !v)}
          >
            {verInactivos ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
            Usuarios desactivados ({inactivos.length})
            <span className="usuarios-inactivos-ayuda">
              {verInactivos ? "Ocultar" : "Mostrar"}
            </span>
          </button>

          {verInactivos && (
            <div className="users-list">
              <table className="users-table">
                {encabezado}
                <tbody>{inactivos.map(filaUsuario)}</tbody>
              </table>
            </div>
          )}
        </div>
      )}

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
      <ConfirmModal
        show={!!userToToggle}
        title={userToToggle?.activo === false ? "Reactivar usuario" : "Desactivar usuario"}
        message={
          userToToggle?.activo === false
            ? <>¿Reactivar a <b>{userToToggle?.nombre}</b>? Podrá volver a iniciar sesión con su contraseña de siempre.</>
            : <>¿Desactivar a <b>{userToToggle?.nombre}</b>? No podrá entrar a la aplicación, pero su historial y sus equipos asignados se conservan. Puedes reactivarlo cuando quieras.</>
        }
        confirmText={userToToggle?.activo === false ? "Reactivar" : "Desactivar"}
        onConfirm={cambiarActivo}
        onCancel={() => setUserToToggle(null)}
      />

      <ConfirmModal
        show={!!userToDelete}
        title="Eliminar usuario"
        message={
          <>
            ¿Eliminar a <b>{userToDelete?.nombre}</b> para siempre? Esta acción no se puede deshacer.
            <br /><br />
            Solo se puede eliminar a quien no tiene historial, equipos asignados ni diademas
            registradas. Si los tiene, desactívalo en su lugar.
          </>
        }
        confirmText="Eliminar"
        onConfirm={eliminarUsuario}
        onCancel={() => setUserToDelete(null)}
      />

    </div>
  );
};

export default UsersPanel;
