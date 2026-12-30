// Desde cuántos días en reparación o mantenimiento un equipo cuenta como demorado
export const DIAS_DEMORA = 7;

export const estaDemorado = (equipo) =>
  typeof equipo?.dias === "number" && equipo.dias >= DIAS_DEMORA;

// Los demorados, del que más lleva al que menos
export const filtrarDemorados = (equipos) =>
  (Array.isArray(equipos) ? equipos : [])
    .filter(estaDemorado)
    .sort((a, b) => b.dias - a.dias);

export const textoDias = (dias) => {
  if (typeof dias !== "number") return "–";
  if (dias === 0) return "Hoy";
  return `${dias} ${dias === 1 ? "día" : "días"}`;
};
