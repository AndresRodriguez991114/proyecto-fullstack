import { restaurarCatalogos } from "./restaurarCatalogos";

// API de mentira con sus propios números de id
const crearApi = (tablas) => ({
  tablas,
  get: async (ruta) => ({ data: tablas[ruta] }),
  post: async (ruta, datos) => {
    const repetido = tablas[ruta].some(
      (x) => x.nombre === datos.nombre && x.marca_id === datos.marca_id
    );
    if (repetido) throw Object.assign(new Error("409"), { response: { status: 409 } });
    const creado = { id: 100 + tablas[ruta].length, ...datos };
    tablas[ruta].push(creado);
    return { data: creado };
  },
});

const vacia = () => ({ "/marcas": [], "/tipos": [], "/departamentos": [], "/modelos": [] });

test("relaciona por nombre aunque los números sean de otra marca o tipo", async () => {
  const api = crearApi({
    ...vacia(),
    "/marcas": [{ id: 1, nombre: "Lenovo" }, { id: 2, nombre: "DELL" }],
    "/tipos": [{ id: 1, nombre: "Desktop" }, { id: 7, nombre: "Laptop" }],
  });

  await restaurarCatalogos(api, {
    marcas: [{ id: 1, nombre: "Dell" }],
    tipos: [{ id: 1, nombre: "Laptop" }],
    departamentos: [{ id: 1, nombre: "Ventas" }],
    modelos: [{ nombre: "Latitude", marca_id: 1, tipo_id: 1 }],
  });

  expect(api.tablas["/marcas"]).toHaveLength(2);
  expect(api.tablas["/modelos"]).toEqual([
    expect.objectContaining({ nombre: "Latitude", marca_id: 2, tipo_id: 7 }),
  ]);
  expect(api.tablas["/departamentos"]).toHaveLength(1);
});

test("acepta copias anteriores sin tipos y se puede repetir sin duplicar", async () => {
  const api = crearApi(vacia());
  const copia = {
    marcas: [{ id: 5, nombre: "HP" }],
    departamentos: [],
    modelos: [
      { nombre: "ProBook", marca_id: 5, marca: "HP", tipo_id: 3, tipo: "Laptop" },
      { nombre: "Huérfano", marca_id: null, marca: null, tipo_id: null, tipo: null },
    ],
  };

  expect(await restaurarCatalogos(api, copia)).toEqual(["Huérfano"]);
  await restaurarCatalogos(api, copia);

  expect(api.tablas["/tipos"].map((t) => t.nombre)).toEqual(["Laptop"]);
  expect(api.tablas["/modelos"]).toHaveLength(1);
});

test("rechaza un archivo que no es una copia", async () => {
  await expect(restaurarCatalogos(crearApi(vacia()), { marcas: [] })).rejects.toThrow(/formato/);
});
