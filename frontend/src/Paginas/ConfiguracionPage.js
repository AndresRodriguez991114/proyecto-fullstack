import React, { useState } from "react";
import Sidebar from "../módulos/Sidebar";
import { PieLegal } from "../components/UIComun";
import Header from "../módulos/Header";
import { esAdmin } from "../auth/sesion";
import "../Styles/Configuracion.css";

import AjustesGenerales from "../configuracion/AjustesGenerales";
import AccesosRapidos from "../configuracion/AccesosRapidos";
import RegistroActividad from "../configuracion/RegistroActividad";
import GestionTipos from "../configuracion/GestionTipos";
import GestionMarcas from "../configuracion/GestionMarcas";
import GestionModelos from "../configuracion/GestionModelos";
import GestionDepartamentos from "../configuracion/GestionDepartamentos";

const ConfiguracionPage = () => {

    const [menuOpen,setMenuOpen]=useState(false);

    const user=JSON.parse(localStorage.getItem("user")||"{}");

    // Editar y eliminar catálogos es solo de administradores (el backend también lo exige)
    const admin=esAdmin(user);

    // Sube con cada cambio en los tipos, para que Modelos muestre la lista nueva
    const [cambiosTipos,setCambiosTipos]=useState(0);

    return(

        <div className="admin-root">

            <Sidebar
                user={user}
                menuOpen={menuOpen}
                setMenuOpen={setMenuOpen}
            />

            <main className="admin-main">

                <Header
                    title="Configuración"
                    descripcion="Apariencia, copias de seguridad y catálogos (tipos, marcas, modelos, departamentos)"
                    menuOpen={menuOpen}
                    setMenuOpen={setMenuOpen}
                />

                <div className="config-page">

                    <div className="config-left">

                        <AjustesGenerales/>

                        <AccesosRapidos/>

                        {admin && <RegistroActividad/>}

                    </div>

                    <div className="config-right">

                        <GestionTipos admin={admin} onCambio={()=>setCambiosTipos((n)=>n+1)}/>

                        <GestionMarcas admin={admin}/>

                        <GestionModelos admin={admin} recargar={cambiosTipos}/>

                        <GestionDepartamentos admin={admin}/>

                    </div>

                </div>

                <PieLegal />

            </main>

        </div>

    );

}

export default ConfiguracionPage;