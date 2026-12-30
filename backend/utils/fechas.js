// Fechas de los reportes. El servidor corre en UTC, así que la hora
// se convierte siempre a la de Colombia.
const ZONA = "America/Bogota";

const formato = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONA,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

const partes = (fecha) =>
  Object.fromEntries(formato.formatToParts(fecha).map((p) => [p.type, p.value]));

const SOLO_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

export const esFecha = (valor) => valor instanceof Date && !Number.isNaN(valor.getTime());
export const esSoloFecha = (valor) => typeof valor === "string" && SOLO_FECHA.test(valor);

// Date → "30/12/2026 14:05"; "2026-12-30" → "30/12/2026"; lo demás queda igual
export function textoFecha(valor) {
  if (esFecha(valor)) {
    const p = partes(valor);
    return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
  }
  if (esSoloFecha(valor)) return valor.replace(SOLO_FECHA, "$3/$2/$1");
  return valor;
}

// Excel no guarda zona horaria: se le da la hora de Colombia "como si fuera UTC",
// que es lo que ExcelJS escribe en la celda. Sigue siendo fecha (se puede ordenar).
export function fechaParaExcel(valor) {
  if (esFecha(valor)) {
    const p = partes(valor);
    return new Date(Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute));
  }
  if (esSoloFecha(valor)) return new Date(`${valor}T00:00:00Z`);
  return valor;
}
