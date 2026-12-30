import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AlertaDemorados from "./AlertaDemorados";
import api from "../api";

jest.mock("../api", () => ({ __esModule: true, default: { get: jest.fn() } }));

const equipo = (id, dias) => ({ id, serial: `K${id}`, tipo: "Laptop", estado: "Reparacion", dias });
const mostrar = (data) => {
  api.get.mockResolvedValue({ data });
  return render(<MemoryRouter><AlertaDemorados /></MemoryRouter>);
};

test("avisa desde 7 días, primero el que más lleva", async () => {
  mostrar([equipo(1, 6), equipo(2, 7), equipo(3, 20), equipo(4, null)]);
  expect(await screen.findByText("2 equipos demorados en el taller")).toBeInTheDocument();
  expect(screen.getAllByRole("listitem").map((li) => li.querySelector("strong").textContent)).toEqual(["K3", "K2"]);
  expect(screen.getByText("20 días")).toBeInTheDocument();
});

test("sin demorados no muestra nada", async () => {
  const { container } = mostrar([equipo(1, 2)]);
  await waitFor(() => expect(api.get).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
});

test("con más de 5 muestra los primeros y cuántos faltan", async () => {
  mostrar([8, 9, 10, 11, 12, 13, 14].map((d) => equipo(d, d)));
  expect(await screen.findByRole("button", { name: /Ver todos \(2 más\)/ })).toBeInTheDocument();
  expect(screen.getAllByRole("listitem")).toHaveLength(5);
});
