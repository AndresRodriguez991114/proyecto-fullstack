import { render, screen, waitFor } from "@testing-library/react";
import App from "./App";
import api from "./api";

jest.mock("./api", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), defaults: { baseURL: "" } },
}));

const equipo = { id: 5, serial: "K500", sn: "SN-500", estado: "Activo", garantia_hasta: "2020-01-31" };

const abrir = (ruta) => {
  localStorage.setItem("token", `x.${btoa(JSON.stringify({ exp: Date.now() / 1000 + 3600 }))}.x`);
  localStorage.setItem("user", JSON.stringify({ nombre: "Ana", rol: "usuario" }));
  api.get.mockImplementation(async (url) => ({ data: url === "/equipos" ? [equipo] : [] }));
  window.history.pushState(null, "", ruta);
  return render(<App />);
};

test("el QR abre la ficha del equipo", async () => {
  abrir("/equipo/5");
  expect(await screen.findByText("Detalle del Equipo")).toBeInTheDocument();
  expect(screen.getByText(/31\/01\/2020/)).toHaveTextContent("vencida");
  await waitFor(() => expect(window.location.pathname).toBe("/equipos"));
});

test("si el equipo ya no existe, avisa", async () => {
  abrir("/equipo/99");
  expect(await screen.findByText(/No se encontró ese equipo/)).toBeInTheDocument();
});
