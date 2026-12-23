// src/módulos/Header.js
import React from "react";
import { Menu } from "lucide-react";
import ThemeToggle from "./ThemeToggle";

const Header = ({ title, descripcion, menuOpen, setMenuOpen }) => {
  return (
    <>
      <header className="admin-header">
        {/* Botón hamburguesa (solo visible en móvil) */}
        <button
          type="button"
          className="hamburger"
          onClick={() => setMenuOpen(true)}
          aria-label="Abrir menú"
        >
          <Menu size={22} />
        </button>

        <div className="admin-header-titulo">
          <h1>{title}</h1>
          {descripcion && <p className="admin-header-desc">{descripcion}</p>}
        </div>

        <ThemeToggle />
      </header>

      {/* Overlay global (cierra el menú al tocar afuera) */}
      <div
        className={`sidebar-overlay ${menuOpen ? "show" : ""}`}
        onClick={() => setMenuOpen(false)}
      />
    </>
  );
};

export default Header;
