import axios from "axios";
import { cerrarSesion, marcarSesionVencida } from "./auth/sesion";

const getDefaultApiUrl = () => {
  if (typeof window === "undefined") return "http://localhost:4000/api";

  const host = window.location.hostname;
  const isLocalNetworkHost =
    host === "localhost" ||
    host === "127.0.0.1" ||
    /^192\.168\./.test(host) ||
    /^10\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);

  if (isLocalNetworkHost) {
    return `http://${host}:4000/api`;
  }

  return process.env.REACT_APP_API_URL || "https://proyecto-fullstack-nfai.onrender.com/api";
};

const api = axios.create({
  baseURL: process.env.REACT_APP_API_URL || getDefaultApiUrl(),
  // Render (plan gratis) se duerme sin uso y tarda 30-50 s en despertar
  timeout: 60000,
});

/* -------------------------------------------------------------
   ⏳ AVISO "EL SERVIDOR ESTÁ DESPERTANDO"
   Si hay peticiones esperando más de 4 s, se emite el evento
   "estado-servidor" con { lento: true }; al terminar, { lento: false }.
   Lo escucha el componente AvisoServidor.
------------------------------------------------------------- */
const ESPERA_AVISO_MS = 4000;
let pendientes = 0;
let temporizador = null;
let lento = false;

const avisar = (valor) => {
  if (lento === valor || typeof window === "undefined") return;
  lento = valor;
  window.dispatchEvent(new CustomEvent("estado-servidor", { detail: { lento: valor } }));
};

const empezarPeticion = () => {
  pendientes += 1;
  if (!temporizador) temporizador = setTimeout(() => avisar(true), ESPERA_AVISO_MS);
};

const terminarPeticion = () => {
  pendientes = Math.max(0, pendientes - 1);
  if (pendientes === 0) {
    clearTimeout(temporizador);
    temporizador = null;
    avisar(false);
  }
};

api.interceptors.request.use((config) => {
  empezarPeticion();
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    terminarPeticion();
    return response;
  },
  (error) => {
    terminarPeticion();
    const originalRequest = error.config;

    if (
      error.response?.status === 401 &&
      originalRequest?.url !== "/usuarios/login"
    ) {
      // Solo si había sesión: el login mostrará "tu sesión venció"
      if (localStorage.getItem("token")) marcarSesionVencida();
      cerrarSesion();

      if (typeof window !== "undefined" && window.location.pathname !== "/") {
        window.location.href = "/";
      }
    }

    return Promise.reject(error);
  }
);

export default api;
