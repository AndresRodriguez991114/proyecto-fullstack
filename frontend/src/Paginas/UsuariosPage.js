import React, { useState, useCallback } from "react";
import { Users, ShieldCheck, User, UserPlus } from "lucide-react";
import UsersPanel from "./UsersPanel";
// styles.css (tema y estilos globales) se importa en index.js
import Sidebar from "../módulos/Sidebar";
import Header from "../módulos/Header";
import { useToast } from "../components/Notificaciones";
import { PieLegal, TarjetaStat } from "../components/UIComun";

const esRolAdmin = (rol) => ["administrador", "admin"].includes(String(rol).toLowerCase());

const UsuariosPage = () => {
  const raw = localStorage.getItem("user");
  const user = raw ? JSON.parse(raw) : null;
  const [menuOpen, setMenuOpen] = useState(false);
  const [openUserModal, setOpenUserModal] = useState(false);

  // null = cargando
  const [conteo, setConteo] = useState({ total: null, admins: null, usuarios: null });

  // 🔔 Notificaciones globales (mismo sistema en toda la app)
  const toast = useToast();
  const showSuccess = (message) => toast.success(message);
  const showError = (message) => toast.error(message);

  // Solo cuentan los activos (los desactivados no tienen acceso)
  const alCargarUsuarios = useCallback((lista) => {
    const activos = lista.filter((u) => u.activo !== false);
    const admins = activos.filter((u) => esRolAdmin(u.rol)).length;
    setConteo({ total: activos.length, admins, usuarios: activos.length - admins });
  }, []);

  return (
    <div className="admin-root">
      <Sidebar user={user} menuOpen={menuOpen} setMenuOpen={setMenuOpen} />

      <main className="admin-main">
        <Header
          title="Usuarios"
          descripcion="Personas con acceso al sistema y sus permisos"
          menuOpen={menuOpen}
          setMenuOpen={setMenuOpen}
        />

        <section className="inicio-stats">
          <TarjetaStat icono={Users} color="violeta" valor={conteo.total}
            etiqueta="Usuarios" detalle="Con acceso al sistema" />
          <TarjetaStat icono={ShieldCheck} color="azul" valor={conteo.admins}
            etiqueta="Administradores" detalle="Pueden gestionar todo" />
          <TarjetaStat icono={User} color="verde" valor={conteo.usuarios}
            etiqueta="Usuarios estándar" detalle="Acceso de operación" />
        </section>

        <div className="barra-herramientas">
          <span className="barra-espacio" />
          <div className="barra-acciones">
            <button
              type="button"
              className="btn-primario"
              onClick={() => setOpenUserModal(true)}
            >
              <UserPlus size={17} />
              Crear usuario
            </button>
          </div>
        </div>

        <section id="users-panel" className="panel">
          <UsersPanel
            showSuccess={showSuccess}
            showError={showError}
            onUsuarios={alCargarUsuarios}
            openUserModal={openUserModal}
            setOpenUserModal={setOpenUserModal}
          />
        </section>

        <PieLegal />
      </main>
    </div>
  );
};

export default UsuariosPage;
