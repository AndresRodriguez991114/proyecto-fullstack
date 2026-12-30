// Tema claro / oscuro de toda la aplicación.
// Un solo lugar para leerlo, cambiarlo y avisar a los componentes que lo muestran.
//
// Preferencia: lo que eligió la persona ("light", "dark" o "auto").
// Tema: lo que se ve ("light" o "dark"); con "auto" depende del dispositivo.

const CLAVE = "theme";
const EVENTO = "cambio-tema";

const consultaOscuro = () => window.matchMedia?.("(prefers-color-scheme: dark)");

export const leerPreferencia = () => {
  const valor = localStorage.getItem(CLAVE);
  return valor === "dark" || valor === "auto" ? valor : "light";
};

export const leerTema = () => {
  const preferencia = leerPreferencia();
  if (preferencia !== "auto") return preferencia;
  return consultaOscuro()?.matches ? "dark" : "light";
};

const pintar = () => {
  const tema = leerTema();
  document.documentElement.setAttribute("data-theme", tema);
  return tema;
};

const pintarYAvisar = () => {
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: pintar() }));
};

export const aplicarTema = (preferencia) => {
  localStorage.setItem(CLAVE, ["dark", "auto"].includes(preferencia) ? preferencia : "light");
  pintarYAvisar();
};

// Se llama al arrancar, antes de pintar, para evitar un parpadeo de tema
export const aplicarTemaInicial = () => {
  pintar();
  // Si el dispositivo cambia de tema con la app abierta, "auto" lo sigue
  consultaOscuro()?.addEventListener?.("change", () => {
    if (leerPreferencia() === "auto") pintarYAvisar();
  });
};

// Suscribe una función a los cambios de tema; devuelve la función para cancelar
export const escucharTema = (fn) => {
  const manejar = (e) => fn(e.detail);
  window.addEventListener(EVENTO, manejar);
  return () => window.removeEventListener(EVENTO, manejar);
};
