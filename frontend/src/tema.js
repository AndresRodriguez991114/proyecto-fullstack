// Tema claro / oscuro de toda la aplicación.
// Un solo lugar para leerlo, cambiarlo y avisar a los componentes que lo muestran.

const CLAVE = "theme";
const EVENTO = "cambio-tema";

export const leerTema = () =>
  localStorage.getItem(CLAVE) === "dark" ? "dark" : "light";

export const aplicarTema = (tema) => {
  const valor = tema === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", valor);
  localStorage.setItem(CLAVE, valor);
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: valor }));
};

// Se llama al arrancar, antes de pintar, para evitar un parpadeo de tema
export const aplicarTemaInicial = () => {
  document.documentElement.setAttribute("data-theme", leerTema());
};

// Suscribe una función a los cambios de tema; devuelve la función para cancelar
export const escucharTema = (fn) => {
  const manejar = (e) => fn(e.detail);
  window.addEventListener(EVENTO, manejar);
  return () => window.removeEventListener(EVENTO, manejar);
};
