import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ImportarEquiposModal from "./ImportarEquiposModal";
import api from "../api";

const mockToast = { success: jest.fn(), error: jest.fn() };
jest.mock("../api", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock("./Notificaciones", () => ({ useToast: () => mockToast }));

const resumen = {
  total: 5, validas: 3, nuevosEquipos: 1, actualizar: 2, sinCambios: 1, conErrores: 1,
  errores: [{ fila: 6, sn: "", errores: ["Falta el S/N"] }],
  nuevos: { marcas: [], modelos: [], departamentos: [] },
  vista: [{ serial: "N1", sn: "NUEVO-1", tipo: "Laptop", marca: "", modelo: "", estado: "Activo" }],
  cambios: [
    { fila: 2, serial: "K1", sn: "SN-1", cambios: ["Departamento: Ventas → Sistemas"] },
    { fila: 3, serial: "K2", sn: "SN-2", cambios: ["Proveedor: (vacío) → ACME"] },
  ],
};

const elegir = (data) => {
  api.post.mockResolvedValue({ data });
  const onImportado = jest.fn();
  const { container } = render(<ImportarEquiposModal onCerrar={jest.fn()} onImportado={onImportado} />);
  const archivo = new File(["x"], "equipos.xlsx");
  fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [archivo] } });
  return onImportado;
};

test("muestra qué cambia antes de guardar y luego confirma", async () => {
  const onImportado = elegir(resumen);
  expect(await screen.findByText("Departamento: Ventas → Sistemas")).toBeInTheDocument();
  expect(api.post.mock.calls[0][1].confirmar).toBe(false);
  expect(screen.getByText("NUEVO-1")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Importar 1 y actualizar 2" }));
  await waitFor(() => expect(onImportado).toHaveBeenCalled());
  expect(api.post.mock.calls[1][1].confirmar).toBe(true);
  expect(mockToast.success.mock.calls[0][0]).toBe(
    "1 equipo nuevo y 2 equipos actualizados (se omitió 1 fila con errores)."
  );
});

test("sin nada que guardar el botón queda desactivado", async () => {
  elegir({ ...resumen, validas: 0, nuevosEquipos: 0, actualizar: 0, sinCambios: 4, vista: [], cambios: [] });
  expect(await screen.findByRole("button", { name: "Nada que guardar" })).toBeDisabled();
});
