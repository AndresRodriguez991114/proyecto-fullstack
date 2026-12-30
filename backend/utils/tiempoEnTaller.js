// -------------------------------------------------------------
//  ¿Desde cuándo está un equipo en el taller?
//  Se recorre su historial del más nuevo al más viejo mientras siga en
//  reparación o mantenimiento: el último registro de esa racha es la
//  entrada. Así, editar el equipo o pasarlo de mantenimiento a
//  reparación no reinicia la cuenta, y una reparación anterior ya
//  terminada no se suma.
// -------------------------------------------------------------
export const ESTADOS_TALLER = ["Reparacion", "Mantenimiento"];

const DIA_MS = 24 * 60 * 60 * 1000;

// true = en taller, false = fuera, null = el registro no lo dice
const enTaller = ({ accion, estado_final }) => {
  if (estado_final) return ESTADOS_TALLER.includes(estado_final);
  // Registros sin estado final: se deduce por la acción
  if (/^(REPARACI|MANTENIMIENTO)/i.test(accion || "")) return true;
  if (/^(FIN |ENV)/i.test(accion || "")) return false;
  return null;
};

// historial: del más nuevo al más viejo. Devuelve la fecha de entrada o null.
export function entradaAlTaller(historial) {
  let entrada = null;
  for (const registro of historial) {
    const dentro = enTaller(registro);
    if (dentro === false) break;
    if (dentro) entrada = registro.fecha;
  }
  return entrada;
}

// Días completos transcurridos; null si no se conoce la entrada
export const diasDesde = (fecha, ahora = Date.now()) =>
  fecha ? Math.max(0, Math.floor((ahora - new Date(fecha).getTime()) / DIA_MS)) : null;
