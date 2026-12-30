// Restaura una copia de catálogos: crea lo que falta y no toca lo que ya existe.
//
// Los números (id) del archivo solo sirven dentro del archivo: en esta base el
// mismo número puede ser de otra marca. Por eso todo se relaciona por nombre.

const clave = (nombre) => String(nombre ?? "").trim().toLowerCase();

export const copiaValida = (c) =>
  ["marcas", "modelos", "departamentos"].every((k) => Array.isArray(c?.[k]));

// Crea los nombres que falten y devuelve un mapa nombre -> id de esta base
const asegurarNombres = async (api, ruta, nombres) => {
  const { data } = await api.get(ruta);
  const ids = new Map(data.map((x) => [clave(x.nombre), x.id]));

  for (const nombre of nombres) {
    if (!clave(nombre) || ids.has(clave(nombre))) continue;
    const { data: creado } = await api.post(ruta, { nombre: String(nombre).trim() });
    ids.set(clave(nombre), creado.id);
  }
  return ids;
};

// Devuelve los nombres de los modelos que no se pudieron relacionar con una marca
export const restaurarCatalogos = async (api, copia) => {
  if (!copiaValida(copia)) {
    throw new Error("El archivo no tiene el formato de una copia válida.");
  }

  const tipos = copia.tipos ?? []; // las copias anteriores no traían tipos
  const nombrePorId = (lista) => new Map(lista.map((x) => [x.id, x.nombre]));
  const marcaDelArchivo = nombrePorId(copia.marcas);
  const tipoDelArchivo = nombrePorId(tipos);

  const modelos = copia.modelos.map((m) => ({
    nombre: m.nombre,
    marca: marcaDelArchivo.get(m.marca_id) ?? m.marca,
    tipo: tipoDelArchivo.get(m.tipo_id) ?? m.tipo,
  }));

  const nombres = (lista) => lista.map((x) => x.nombre);
  const marcas = await asegurarNombres(api, "/marcas", [
    ...nombres(copia.marcas),
    ...modelos.map((m) => m.marca),
  ]);
  const idsTipos = await asegurarNombres(api, "/tipos", [
    ...nombres(tipos),
    ...modelos.map((m) => m.tipo),
  ]);
  await asegurarNombres(api, "/departamentos", nombres(copia.departamentos));

  const omitidos = [];
  for (const m of modelos) {
    const marcaId = marcas.get(clave(m.marca));
    if (!marcaId) {
      omitidos.push(m.nombre);
      continue;
    }
    try {
      await api.post("/modelos", {
        nombre: m.nombre,
        marca_id: marcaId,
        tipo_id: idsTipos.get(clave(m.tipo)) ?? null,
      });
    } catch (error) {
      // 409: esa marca ya tiene ese modelo
      if (error.response?.status !== 409) throw error;
    }
  }
  return omitidos;
};
