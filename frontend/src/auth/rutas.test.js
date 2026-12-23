import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import ProtectedRoute, { RutaPublica } from "../Paginas/ProtectedRoute";
import { obtenerSesion } from "./sesion";

// Crea un JWT falso (solo importa el payload con exp)
const token = (segundosParaVencer) => {
  const payload = { id: 1, exp: Math.floor(Date.now() / 1000) + segundosParaVencer };
  return `x.${btoa(JSON.stringify(payload))}.y`;
};

const iniciarSesion = (rol, vence = 3600) => {
  localStorage.setItem("token", token(vence));
  localStorage.setItem("user", JSON.stringify({ id: 1, nombre: "Test", rol }));
};

const montar = (ruta) =>
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <Routes>
        <Route path="/" element={<RutaPublica><p>LOGIN</p></RutaPublica>} />
        <Route path="/dashboard" element={<ProtectedRoute><p>DASHBOARD</p></ProtectedRoute>} />
        <Route path="/envios" element={<ProtectedRoute><p>ENVIOS</p></ProtectedRoute>} />
        <Route path="/inicio" element={<ProtectedRoute soloAdmin><p>INICIO</p></ProtectedRoute>} />
        <Route path="/usuarios" element={<ProtectedRoute soloAdmin><p>USUARIOS</p></ProtectedRoute>} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => localStorage.clear());

describe("Rutas protegidas", () => {
  test("sin sesión, una ruta protegida lleva al login", () => {
    montar("/envios");
    expect(screen.getByText("LOGIN")).toBeInTheDocument();
  });

  test("sin sesión, una ruta de admin lleva al login", () => {
    montar("/usuarios");
    expect(screen.getByText("LOGIN")).toBeInTheDocument();
  });

  test("usuario normal puede ver Envíos", () => {
    iniciarSesion("usuario");
    montar("/envios");
    expect(screen.getByText("ENVIOS")).toBeInTheDocument();
  });

  test("usuario normal NO puede ver Usuarios: va a su dashboard", () => {
    iniciarSesion("usuario");
    montar("/usuarios");
    expect(screen.getByText("DASHBOARD")).toBeInTheDocument();
  });

  test("administrador puede ver Usuarios", () => {
    iniciarSesion("administrador");
    montar("/usuarios");
    expect(screen.getByText("USUARIOS")).toBeInTheDocument();
  });

  test("token vencido: lleva al login y limpia la sesión", () => {
    iniciarSesion("administrador", -60);
    montar("/envios");
    expect(screen.getByText("LOGIN")).toBeInTheDocument();
    expect(localStorage.getItem("token")).toBeNull();
    expect(localStorage.getItem("user")).toBeNull();
  });

  test("usuario sin token (solo 'user' guardado) no entra", () => {
    localStorage.setItem("user", JSON.stringify({ rol: "administrador" }));
    montar("/inicio");
    expect(screen.getByText("LOGIN")).toBeInTheDocument();
  });

  test("token con formato inválido no entra", () => {
    localStorage.setItem("token", "basura");
    localStorage.setItem("user", JSON.stringify({ rol: "administrador" }));
    expect(obtenerSesion()).toBeNull();
  });
});

describe("Login (ruta pública)", () => {
  test("sin sesión muestra el login", () => {
    montar("/");
    expect(screen.getByText("LOGIN")).toBeInTheDocument();
  });

  test("con sesión de admin va a Inicio", () => {
    iniciarSesion("administrador");
    montar("/");
    expect(screen.getByText("INICIO")).toBeInTheDocument();
  });

  test("con sesión de usuario normal va al Dashboard", () => {
    iniciarSesion("usuario");
    montar("/");
    expect(screen.getByText("DASHBOARD")).toBeInTheDocument();
  });
});
