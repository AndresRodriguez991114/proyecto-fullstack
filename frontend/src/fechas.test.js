import { textoDia } from "./fechas";

test("muestra el mismo día guardado, sin correrlo por la zona horaria", () => {
  expect(textoDia("2026-01-05T00:00:00.000Z")).toBe("05/01/2026");
  expect(textoDia("2026-01-05")).toBe("05/01/2026");
  expect(textoDia(null)).toBe("—");
});
