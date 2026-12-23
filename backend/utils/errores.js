// -------------------------------------------------------------
//   ⚠️ RESPUESTA DE ERROR
//   El detalle técnico queda en los logs del hosting; al cliente
//   solo le llega un mensaje entendible (sin tablas, columnas, etc.).
// -------------------------------------------------------------
export function responderError(res, err) {
  const req = res.req;

  // Violación de llave foránea
  if (err.code === "23503") {
    return res.status(409).json({
      error: req.method === "DELETE"
        ? "No se puede eliminar porque hay equipos u otros registros que lo usan."
        : "Alguno de los datos seleccionados ya no existe. Recarga la página e intenta de nuevo."
    });
  }

  // Valor duplicado (restricción UNIQUE)
  if (err.code === "23505") {
    return res.status(409).json({ error: "Ya existe un registro con esos datos." });
  }

  console.error(`❌ ${req.method} ${req.originalUrl}:`, err);
  return res.status(500).json({ error: "Ocurrió un error en el servidor. Intenta de nuevo." });
}
