// Fecha que es solo un día (como la de ingreso). Llega como "2026-01-05T00:00:00.000Z":
// se usa el día tal cual, porque pasarla a hora local la mostraría un día antes.
export const textoDia = (valor) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor || "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "—";
};

// Hoy en la hora de este dispositivo, "AAAA-MM-DD" (toISOString daría la de
// Londres: en Colombia, desde las 7 p. m. ya sería "mañana")
export const hoyLocal = () => new Date().toLocaleDateString("en-CA");
