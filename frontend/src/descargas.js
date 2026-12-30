// Descargar archivos generados por la API o por la página

export const guardarArchivo = (blob, nombre) => {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  URL.revokeObjectURL(url);
};

// Al pedir un archivo, el mensaje de error también llega como archivo: hay que leerlo
export const mensajeDeError = async (err, porDefecto) => {
  const datos = err.response?.data;
  if (typeof Blob !== "undefined" && datos instanceof Blob) {
    try {
      return JSON.parse(await datos.text()).error || porDefecto;
    } catch {
      return porDefecto;
    }
  }
  return datos?.error || porDefecto;
};
