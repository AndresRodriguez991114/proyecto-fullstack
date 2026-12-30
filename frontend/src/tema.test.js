import { aplicarTema, aplicarTemaInicial, leerPreferencia, leerTema } from "./tema";

const visto = () => document.documentElement.getAttribute("data-theme");

test("Automático sigue al dispositivo; una elección fija no", () => {
  let alCambiar;
  const consulta = { matches: true, addEventListener: (_, fn) => { alCambiar = fn; } };
  window.matchMedia = () => consulta;

  localStorage.clear();
  aplicarTemaInicial();
  expect(visto()).toBe("light"); // sin elegir nada, igual que siempre

  aplicarTema("auto");
  expect(leerPreferencia()).toBe("auto");
  expect(leerTema()).toBe("dark");
  expect(visto()).toBe("dark");

  consulta.matches = false;
  alCambiar();
  expect(visto()).toBe("light");

  aplicarTema("dark");
  alCambiar();
  expect(visto()).toBe("dark");
});
