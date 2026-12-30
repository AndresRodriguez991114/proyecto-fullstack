// Pruebas de la API con una base en memoria. Ejecutar: npm test (dentro de backend/)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";

process.env.JWT_SECRET = "secreto-solo-para-pruebas";

const { crearApp } = await import("../app.js");
const { crearBaseDePrueba, CLAVE } = await import("./baseDePrueba.js");

let servidor;
let URL_API;
let pool;
let adm;
let ana;

const pedir = async (metodo, ruta, { token, body, headers = {} } = {}) => {
  const r = await fetch(URL_API + ruta, {
    method: metodo,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const tipo = r.headers.get("content-type") || "";
  const datos = tipo.includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer());
  return { status: r.status, datos, headers: r.headers };
};

const login = (email, password = CLAVE) => pedir("POST", "/api/usuarios/login", { body: { email, password } });

const historialDe = async (equipoId) => (await pedir("GET", `/api/historial/${equipoId}`, { token: ana })).datos;

before(async () => {
  ({ pool } = crearBaseDePrueba());
  const app = crearApp({ pool });
  await new Promise((r) => {
    servidor = app.listen(0, r);
  });
  URL_API = `http://127.0.0.1:${servidor.address().port}`;
  adm = (await login("admin@x.com")).datos.token;
  ana = (await login("ana@x.com")).datos.token;
});

after(() => servidor?.close());

/* ---------------- Sistema ---------------- */

test("health responde y trae encabezados de seguridad", async () => {
  const r = await pedir("GET", "/health");
  assert.equal(r.status, 200);
  assert.equal(r.datos.ok, true);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.equal(r.headers.get("x-powered-by"), null);
});

test("ruta inexistente → 404 en JSON", async () => {
  const r = await pedir("GET", "/api/no-existe", { token: ana });
  assert.equal(r.status, 404);
  assert.ok(r.datos.error);
});

test("JSON mal formado → 400 sin detalles internos", async () => {
  const r = await pedir("POST", "/api/usuarios/login", { body: "{malo" });
  assert.equal(r.status, 400);
});

test("CORS: permite el frontend de producción y rechaza otros sitios", async () => {
  const ok = await pedir("GET", "/health", { headers: { Origin: "https://inventorycloud.vercel.app" } });
  assert.equal(ok.headers.get("access-control-allow-origin"), "https://inventorycloud.vercel.app");

  const preview = await pedir("GET", "/health", { headers: { Origin: "https://inventorycloud-git-main-equipo.vercel.app" } });
  assert.ok(preview.headers.get("access-control-allow-origin"));

  for (const ajeno of ["https://otro-sitio.vercel.app", "https://inventory-cloud.vercel.app", "https://malo.com"]) {
    const r = await pedir("GET", "/health", { headers: { Origin: ajeno } });
    assert.equal(r.headers.get("access-control-allow-origin"), null, ajeno);
  }
});

/* ---------------- Login y usuarios ---------------- */

test("login sin datos → 400", async () => {
  assert.equal((await pedir("POST", "/api/usuarios/login", { body: {} })).status, 400);
});

test("crear usuario sin sesión → 401", async () => {
  const r = await pedir("POST", "/api/usuarios", {
    body: { nombre: "X", email: "x@x.com", password: "123456", rol: "administrador" },
  });
  assert.equal(r.status, 401);
});

test("un usuario normal no administra usuarios → 403", async () => {
  const cuerpo = { nombre: "X", email: "x@x.com", password: "123456", rol: "administrador" };
  assert.equal((await pedir("POST", "/api/usuarios", { token: ana, body: cuerpo })).status, 403);
  assert.equal((await pedir("PUT", "/api/usuarios/2", { token: ana, body: { ...cuerpo, email: "ana@x.com" } })).status, 403);
  assert.equal((await pedir("DELETE", "/api/usuarios/1", { token: ana })).status, 403);
});

test("el admin crea, valida, edita y borra usuarios", async () => {
  let r = await pedir("POST", "/api/usuarios", {
    token: adm, body: { nombre: "Nuevo", email: "nuevo@x.com", password: "123456", rol: "usuario" },
  });
  assert.equal(r.status, 201);

  r = await pedir("POST", "/api/usuarios", { token: adm, body: { nombre: "Otro", email: "NUEVO@x.com", password: "123456" } });
  assert.equal(r.status, 409);
  r = await pedir("POST", "/api/usuarios", { token: adm, body: { nombre: "Otro", email: "o@x.com", password: "123456", rol: "jefe" } });
  assert.equal(r.status, 400);
  r = await pedir("POST", "/api/usuarios", { token: adm, body: { nombre: "Otro", email: "o@x.com", password: "123" } });
  assert.equal(r.status, 400);

  r = await pedir("PUT", "/api/usuarios/1", { token: adm, body: { nombre: "Admin", email: "admin@x.com", rol: "usuario" } });
  assert.equal(r.status, 400, "no puede quitarse su propio rol");
  assert.equal((await pedir("DELETE", "/api/usuarios/1", { token: adm })).status, 400, "no puede eliminarse a sí mismo");

  // Sin registros: se elimina de verdad (también si estaba desactivado)
  let usuarios = (await pedir("GET", "/api/usuarios", { token: adm })).datos;
  const nuevo = usuarios.find((u) => u.email === "nuevo@x.com");
  assert.equal(nuevo.activo, true);
  await pedir("PATCH", `/api/usuarios/${nuevo.id}/activo`, { token: adm, body: { activo: false } });
  assert.equal((await pedir("DELETE", `/api/usuarios/${nuevo.id}`, { token: adm })).status, 200);
  usuarios = (await pedir("GET", "/api/usuarios", { token: adm })).datos;
  assert.equal(usuarios.find((u) => u.email === "nuevo@x.com"), undefined);
  assert.equal((await pedir("DELETE", `/api/usuarios/${nuevo.id}`, { token: adm })).status, 404);
});

test("eliminar un usuario con registros → 409, hay que desactivarlo", async () => {
  await pedir("POST", "/api/usuarios", {
    token: adm, body: { nombre: "Rita", email: "rita@x.com", password: "clave123", rol: "usuario" },
  });
  const rita = (await pedir("GET", "/api/usuarios", { token: adm })).datos.find((u) => u.email === "rita@x.com");

  // Equipo asignado (crearlo deja historial a nombre de quien lo registra: Ana)
  const r1 = await pedir("POST", "/api/equipos", {
    token: ana, body: { serial: "R1", sn: "SN-RITA", estado_id: 1, usuario_asignado: rita.id },
  });
  assert.equal(r1.status, 200);

  let r = await pedir("DELETE", `/api/usuarios/${rita.id}`, { token: adm });
  assert.equal(r.status, 409);
  assert.match(r.datos.error, /1 equipo asignado/);
  assert.match(r.datos.error, /Desactívalo/);

  // Historial propio
  const ritaToken = (await login("rita@x.com")).datos.token;
  await pedir("PUT", `/api/equipos/${r1.datos.equipo.id}`, {
    token: ritaToken, body: { serial: "R1", sn: "SN-RITA", estado_id: 1, usuario_asignado: null },
  });
  r = await pedir("DELETE", `/api/usuarios/${rita.id}`, { token: adm });
  assert.equal(r.status, 409);
  assert.match(r.datos.error, /1 registro en el historial/);
  assert.doesNotMatch(r.datos.error, /equipo asignado/);

  // Sigue existiendo
  const lista = (await pedir("GET", "/api/usuarios", { token: adm })).datos;
  assert.ok(lista.some((u) => u.email === "rita@x.com"));
});

test("desactivar un usuario le quita el acceso; reactivarlo se lo devuelve", async () => {
  await pedir("POST", "/api/usuarios", {
    token: adm, body: { nombre: "Luis", email: "luis@x.com", password: "clave123", rol: "usuario" },
  });
  const luisToken = (await login("luis@x.com")).datos.token;
  const luis = (await pedir("GET", "/api/usuarios", { token: adm })).datos.find((u) => u.email === "luis@x.com");

  // Tiene historial: antes esto impedía borrarlo
  let r = await pedir("POST", "/api/equipos", {
    token: luisToken, body: { serial: "L1", sn: "SN-LUIS", estado_id: 1, usuario_asignado: luis.id },
  });
  assert.equal(r.status, 200);
  const equipoId = r.datos.equipo.id;
  assert.equal((await pedir("GET", "/api/equipos", { token: luisToken })).status, 200);

  assert.equal((await pedir("PATCH", `/api/usuarios/${luis.id}/activo`, { token: ana, body: { activo: false } })).status, 403);
  assert.equal((await pedir("PATCH", `/api/usuarios/${luis.id}/activo`, { token: adm, body: {} })).status, 400);
  assert.equal((await pedir("PATCH", "/api/usuarios/1/activo", { token: adm, body: { activo: false } })).status, 400);
  r = await pedir("PATCH", `/api/usuarios/${luis.id}/activo`, { token: adm, body: { activo: false } });
  assert.equal(r.status, 200);

  // Su token sigue sin vencer, pero ya no sirve; y no puede volver a entrar
  r = await pedir("GET", "/api/equipos", { token: luisToken });
  assert.equal(r.status, 401);
  assert.match(r.datos.message, /desactivada/);
  r = await login("luis@x.com");
  assert.equal(r.status, 403);
  assert.match(r.datos.message, /desactivada/);
  assert.equal((await login("luis@x.com", "mala")).status, 401, "con clave mala no revela que está desactivada");

  // El historial conserva su nombre
  assert.equal((await historialDe(equipoId))[0].usuario, "Luis");

  // No se le pueden asignar equipos nuevos, pero el que ya tenía se puede editar
  r = await pedir("POST", "/api/equipos", { token: ana, body: { serial: "L2", sn: "SN-LUIS-2", estado_id: 1, usuario_asignado: luis.id } });
  assert.equal(r.status, 400);
  assert.match(r.datos.error, /desactivado/);
  r = await pedir("PUT", `/api/equipos/${equipoId}`, {
    token: ana, body: { serial: "L1", sn: "SN-LUIS", estado_id: 1, usuario_asignado: luis.id, observaciones: "ok" },
  });
  assert.equal(r.status, 200, JSON.stringify(r.datos));

  r = await pedir("PATCH", `/api/usuarios/${luis.id}/activo`, { token: adm, body: { activo: true } });
  assert.equal(r.status, 200);
  assert.equal((await pedir("GET", "/api/equipos", { token: luisToken })).status, 200);
  assert.equal((await login("luis@x.com")).status, 200);
});

test("un administrador no se puede desactivar ni eliminar", async () => {
  await pedir("POST", "/api/usuarios", {
    token: adm, body: { nombre: "Jefa", email: "jefa@x.com", password: "clave123", rol: "administrador" },
  });
  const jefa = (await pedir("GET", "/api/usuarios", { token: adm })).datos.find((u) => u.email === "jefa@x.com");
  const r = await pedir("PATCH", `/api/usuarios/${jefa.id}/activo`, { token: adm, body: { activo: false } });
  assert.equal(r.status, 403);
  assert.equal((await pedir("DELETE", `/api/usuarios/${jefa.id}`, { token: adm })).status, 403, "ni se elimina");
});

test("cambiar el rol aplica de inmediato, sin volver a iniciar sesión", async () => {
  const datos = { nombre: "Eva", email: "eva@x.com" };
  await pedir("POST", "/api/usuarios", { token: adm, body: { ...datos, password: "clave123", rol: "administrador" } });
  const eva = (await login("eva@x.com")).datos;
  const crearMarca = (nombre) => pedir("POST", "/api/marcas", { token: adm, body: { nombre } });
  const borrar = (id) => pedir("DELETE", `/api/marcas/${id}`, { token: eva.token });
  const cambiarRol = (rol) => pedir("PUT", `/api/usuarios/${eva.user.id}`, { token: adm, body: { ...datos, rol } });

  const una = (await crearMarca("Rol1")).datos.id;
  const otra = (await crearMarca("Rol2")).datos.id;

  assert.equal((await borrar(una)).status, 200);
  assert.equal((await cambiarRol("usuario")).status, 200);
  assert.equal((await borrar(otra)).status, 403, "el token viejo ya no es de administrador");
  assert.equal((await cambiarRol("administrador")).status, 200);
  assert.equal((await borrar(otra)).status, 200);
});

test("cambiar mi contraseña", async () => {
  await pedir("POST", "/api/usuarios", {
    token: adm, body: { nombre: "Pepe", email: "pepe@x.com", password: "inicial1", rol: "usuario" },
  });
  const pepe = (await login("pepe@x.com", "inicial1")).datos.token;

  let r = await pedir("PUT", "/api/usuarios/me/password", { token: pepe, body: { actual: "mala", nueva: "nueva123" } });
  assert.equal(r.status, 400);
  r = await pedir("PUT", "/api/usuarios/me/password", { token: pepe, body: { actual: "inicial1", nueva: "123" } });
  assert.equal(r.status, 400);
  r = await pedir("PUT", "/api/usuarios/me/password", { body: { actual: "inicial1", nueva: "nueva123" } });
  assert.equal(r.status, 401);
  r = await pedir("PUT", "/api/usuarios/me/password", { token: pepe, body: { actual: "inicial1", nueva: "nueva123" } });
  assert.equal(r.status, 200);

  assert.equal((await login("pepe@x.com", "inicial1")).status, 401);
  assert.equal((await login("pepe@x.com", "nueva123")).status, 200);
});

/* ---------------- Equipos ---------------- */

test("envío masivo funciona (no se confunde con /api/equipos/:id)", async () => {
  const r = await pedir("PUT", "/api/equipos/enviar-masivo", { token: ana, body: { ids: [3, 4], comentario: "Lote 1" } });
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  const equipos = (await pedir("GET", "/api/equipos", { token: ana })).datos;
  assert.equal(equipos.find((e) => e.id === 3).estado, "Activo");
  assert.equal(equipos.find((e) => e.id === 4).estado, "Activo");
});

test("crear equipo deja historial; S/N repetido → 409", async () => {
  let r = await pedir("POST", "/api/equipos", {
    token: ana, body: { serial: "N1", sn: "SN-NUEVO", estado_id: 1, tipo_id: 1, marca_id: 2, modelo_id: 1, departamento_id: 1 },
  });
  assert.equal(r.status, 200);
  const id = r.datos.equipo.id;
  const h = await historialDe(id);
  assert.equal(h.length, 1);
  assert.equal(h[0].accion, "EQUIPO REGISTRADO");
  assert.equal(h[0].usuario, "Ana");

  r = await pedir("POST", "/api/equipos", { token: ana, body: { serial: "N2", sn: "SN-NUEVO", estado_id: 1 } });
  assert.equal(r.status, 409);
  assert.match(r.datos.error, /S\/N/);
});

test("editar equipo registra qué cambió y junta ediciones seguidas", async () => {
  const base = { serial: "K100", sn: "SN-001", estado_id: 1, tipo_id: 1, marca_id: 2, modelo_id: 1, departamento_id: 1 };

  let r = await pedir("PUT", "/api/equipos/1", { token: ana, body: { ...base, departamento_id: 2 } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.datos.cambios, ["Departamento: Ventas → Sistemas"]);

  r = await pedir("PUT", "/api/equipos/1", { token: ana, body: { ...base, departamento_id: 2, proveedor: "ACME" } });
  assert.deepEqual(r.datos.cambios, ["Proveedor: (vacío) → ACME"]);

  // Guardar sin cambios no agrega nada
  r = await pedir("PUT", "/api/equipos/1", { token: ana, body: { ...base, departamento_id: 2, proveedor: "ACME" } });
  assert.deepEqual(r.datos.cambios, []);

  const ediciones = (await historialDe(1)).filter((h) => h.accion === "EQUIPO EDITADO");
  assert.equal(ediciones.length, 1, "las dos ediciones seguidas quedan en un solo registro");
  assert.match(ediciones[0].comentario, /Departamento: Ventas → Sistemas\nProveedor: \(vacío\) → ACME/);

  assert.equal((await pedir("PUT", "/api/equipos/9999", { token: ana, body: base })).status, 404);
  assert.equal((await pedir("PUT", "/api/equipos/abc", { token: ana, body: base })).status, 400);
});

test("eliminar: se puede si solo tiene altas/ediciones; no si tiene reparaciones", async () => {
  const r = await pedir("POST", "/api/equipos", { token: ana, body: { serial: "B1", sn: "SN-BORRAR", estado_id: 1 } });
  const id = r.datos.equipo.id;
  await pedir("PUT", `/api/equipos/${id}`, { token: ana, body: { serial: "B1-editado", sn: "SN-BORRAR", estado_id: 1 } });
  assert.equal((await pedir("DELETE", `/api/equipos/${id}`, { token: ana })).status, 403, "solo el admin elimina");
  assert.equal((await pedir("DELETE", `/api/equipos/${id}`, { token: adm })).status, 200);

  const conReparacion = await pedir("DELETE", "/api/equipos/2", { token: adm });
  assert.equal(conReparacion.status, 409);
  assert.match(conReparacion.datos.error, /reparaciones o envíos/);
  assert.equal((await pedir("DELETE", "/api/equipos/9999", { token: adm })).status, 404);
});

test("disponibilidad de serial y S/N", async () => {
  let r = await pedir("GET", "/api/equipos/disponibilidad?serial=k101&sn=sn-002", { token: ana });
  assert.equal(r.datos.serial.id, 2);
  assert.equal(r.datos.sn.id, 2);
  r = await pedir("GET", "/api/equipos/disponibilidad?serial=K101&sn=SN-002&excluir=2", { token: ana });
  assert.equal(r.datos.serial, null);
  assert.equal(r.datos.sn, null);
});

test("borrar una marca en uso → 409 con mensaje claro", async () => {
  const r = await pedir("DELETE", "/api/marcas/1", { token: adm });
  assert.equal(r.status, 409);
  assert.doesNotMatch(JSON.stringify(r.datos), /constraint|violates|foreign/i);
});

test("tipos de equipo: crear, validar, editar y eliminar", async () => {
  let r = await pedir("POST", "/api/tipos", { token: ana, body: { nombre: "  Monitor " } });
  assert.equal(r.status, 201);
  assert.equal(r.datos.nombre, "Monitor");
  const { id } = r.datos;

  assert.equal((await pedir("POST", "/api/tipos", { token: ana, body: { nombre: " " } })).status, 400);
  assert.equal((await pedir("POST", "/api/tipos", { token: ana, body: { nombre: "monitor" } })).status, 409);
  assert.equal((await pedir("PUT", `/api/tipos/${id}`, { token: adm, body: { nombre: "LAPTOP" } })).status, 409);

  r = await pedir("PUT", `/api/tipos/${id}`, { token: adm, body: { nombre: "Pantalla" } });
  assert.equal(r.status, 200);
  assert.equal(r.datos.nombre, "Pantalla");

  assert.equal((await pedir("DELETE", `/api/tipos/${id}`, { token: adm })).status, 200);
  assert.equal((await pedir("DELETE", `/api/tipos/${id}`, { token: adm })).status, 404);

  r = await pedir("DELETE", "/api/tipos/1", { token: adm });
  assert.equal(r.status, 409, "en uso");
  assert.match(r.datos.error, /equipos o modelos/);
});

test("catálogos: un usuario normal crea, pero no edita ni elimina", async () => {
  for (const catalogo of ["tipos", "marcas", "modelos", "departamentos"]) {
    const ruta = `/api/${catalogo}`;
    const creado = await pedir("POST", ruta, { token: ana, body: { nombre: "Temporal", marca_id: 1 } });
    assert.equal(creado.status, 201, catalogo);

    const deUno = `${ruta}/${creado.datos.id}`;
    const body = { nombre: "Cambiado", marca_id: 1 };
    assert.equal((await pedir("PUT", deUno, { token: ana, body })).status, 403, catalogo);
    assert.equal((await pedir("DELETE", deUno, { token: ana })).status, 403, catalogo);

    assert.equal((await pedir("PUT", deUno, { token: adm, body })).status, 200, catalogo);
    assert.equal((await pedir("DELETE", deUno, { token: adm })).status, 200, catalogo);
  }
});

/* ---------------- Tiempo en el taller ---------------- */

test("en-proceso dice cuántos días lleva cada equipo en el taller", async () => {
  const { datos } = await pedir("POST", "/api/equipos", { token: ana, body: { serial: "T1", sn: "SN-TALLER", estado_id: 1 } });
  const id = datos.equipo.id;
  const hace = (dias) => new Date(Date.now() - dias * 86_400_000 - 60_000);
  const registrar = (accion, estado, dias) => pool.query(
    "INSERT INTO historial (equipo_id, usuario_id, accion, estado_final_id, fecha) VALUES ($1, 2, $2, $3, $4)",
    [id, accion, estado, hace(dias)]
  );
  const dias = async () => (await pedir("GET", "/api/equipos/en-proceso", { token: ana })).datos.find((e) => e.id === id)?.dias;

  await pool.query("DELETE FROM historial WHERE equipo_id = $1", [id]);
  assert.equal(await dias(), undefined, "activo: no sale en la lista");

  await pool.query("UPDATE equipos SET estado_id = 3 WHERE id = $1", [id]);
  assert.equal(await dias(), null, "sin historial no se inventa una fecha");

  await registrar("REPARACIÓN", 3, 40);
  await registrar("FIN REPARACION", 5, 30);
  await registrar("MANTENIMIENTO", 2, 9);
  await registrar("REPARACIÓN", 3, 4);
  await registrar("EQUIPO EDITADO", 3, 1);
  assert.equal(await dias(), 9, "cuenta desde la última entrada, sin reiniciar al editar");

  await pool.query("DELETE FROM historial WHERE equipo_id = $1", [id]);
  await registrar("REPARACIÓN", null, 8);
  assert.equal(await dias(), 8, "registros antiguos sin estado final");

  await pool.query("DELETE FROM historial WHERE equipo_id = $1", [id]);
  await pool.query("DELETE FROM equipos WHERE id = $1", [id]);
});

/* ---------------- Técnico y fechas de las reparaciones ---------------- */

test("reparación: guarda técnico y fecha elegida; el cierre no puede ser anterior", async () => {
  const dia = (dias) => new Date(Date.now() - dias * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  const diaDe = (f) => new Date(f).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  const { datos } = await pedir("POST", "/api/equipos", { token: ana, body: { serial: "F1", sn: "SN-FECHA", estado_id: 1 } });
  const id = datos.equipo.id;
  const entrar = (extra) => pedir("POST", "/api/reparaciones", {
    token: ana, body: { equipoId: id, estadoFinalId: 3, tipo: "Reparación", ...extra },
  });
  const cerrar = (fecha) => pedir("PUT", `/api/equipos/${id}/cerrar`, { token: ana, body: { acciones: "Listo", fecha } });

  assert.equal((await entrar({ fecha: dia(-3) })).status, 400, "futura");
  assert.equal((await entrar({ fecha: "2026-02-30" })).status, 400, "no existe");

  // Primero una de hoy y luego otra con fecha pasada: ninguna se pierde
  assert.equal((await entrar({ tecnico: "Hoy" })).status, 200);
  assert.equal((await cerrar()).status, 200);
  assert.equal((await entrar({ fecha: dia(8), tecnico: "  Carlos Ruiz " })).status, 200);
  const enProceso = (await pedir("GET", "/api/equipos/en-proceso", { token: ana })).datos.find((e) => e.id === id);
  assert.equal(enProceso.dias, 8);

  let r = await cerrar(dia(9));
  assert.equal(r.status, 400);
  assert.match(r.datos.error, /anterior a la entrada/);
  assert.equal((await cerrar(dia(8))).status, 200, "el mismo día sí");

  const historial = await historialDe(id);
  const deCarlos = historial.filter((h) => h.tecnico === "Carlos Ruiz");
  assert.deepEqual(deCarlos.map((h) => h.accion), ["FIN REPARACION", "REPARACIÓN"], "el cierre queda después y con su técnico");
  assert.ok(deCarlos.every((h) => diaDe(h.fecha) === dia(8)));
  assert.equal(historial.filter((h) => h.accion === "REPARACIÓN").length, 2);
});

/* ---------------- Garantías, acta y etiquetas ---------------- */

test("garantía: se guarda, avisa si vence pronto y no se borra al editar sin ella", async () => {
  const dia = (dias) => new Date(Date.now() + dias * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  const base = { serial: "G1", sn: "SN-GAR", estado_id: 1 };
  assert.equal((await pedir("POST", "/api/equipos", { token: ana, body: { ...base, garantia_hasta: "2026-13-01" } })).status, 400);
  const { datos } = await pedir("POST", "/api/equipos", { token: ana, body: { ...base, garantia_hasta: dia(10) } });
  const id = datos.equipo.id;
  const editar = (extra) => pedir("PUT", `/api/equipos/${id}`, { token: ana, body: { ...base, ...extra } });
  const guardada = async () => (await pedir("GET", "/api/equipos", { token: ana })).datos.find((e) => e.id === id).garantia_hasta;
  const avisada = async () => (await pedir("GET", "/api/equipos/garantias-por-vencer", { token: ana })).datos.equipos.find((e) => e.id === id);

  assert.equal((await avisada()).dias, 10);
  assert.equal((await editar({ proveedor: "X" })).status, 200);
  assert.equal(await guardada(), dia(10), "se conserva");
  await editar({ garantia_hasta: dia(60) });
  assert.equal(await avisada(), undefined, "falta mucho");
  await editar({ garantia_hasta: "" });
  assert.equal(await guardada(), null, "se puede quitar");
});

test("acta y etiquetas salen en PDF", async () => {
  const esPDF = (r) => r.status === 200 && r.datos.subarray(0, 5).toString() === "%PDF-";
  assert.ok(esPDF(await pedir("GET", "/api/equipos/1/acta", { token: ana })));
  assert.equal((await pedir("GET", "/api/equipos/99999/acta", { token: ana })).status, 404);
  assert.equal((await pedir("GET", "/api/equipos/1/acta")).status, 401);

  assert.ok(esPDF(await pedir("POST", "/api/equipos/etiquetas", { token: ana, body: { ids: [1, 2, 2] } })));
  assert.equal((await pedir("POST", "/api/equipos/etiquetas", { token: ana, body: { ids: [] } })).status, 400);
  assert.equal((await pedir("POST", "/api/equipos/etiquetas", { token: ana, body: { ids: Array.from({ length: 501 }, (_, i) => i + 1) } })).status, 400);
});

/* ---------------- Registro de actividad ---------------- */

test("actividad: anota quién cambió qué, por páginas y solo para administradores", async () => {
  assert.equal((await pedir("GET", "/api/actividad", { token: ana })).status, 403);

  const { datos: marca } = await pedir("POST", "/api/marcas", { token: ana, body: { nombre: "Marca A" } });
  await pedir("PUT", `/api/marcas/${marca.id}`, { token: adm, body: { nombre: "Marca B" } });
  await pedir("DELETE", `/api/marcas/${marca.id}`, { token: adm });

  let r = await pedir("GET", "/api/actividad", { token: adm });
  assert.equal(r.status, 200);
  assert.deepEqual(r.datos.registros.slice(0, 3).map((a) => [a.usuario_nombre, a.accion, a.detalle]), [
    ["Admin", "Eliminó la marca", "Marca B"],
    ["Admin", "Editó la marca", "Marca A → Marca B"],
    ["Ana", "Creó la marca", "Marca A"],
  ]);
  assert.equal(r.datos.hayMas, true);
  const ultimo = r.datos.registros.at(-1).id;
  r = await pedir("GET", `/api/actividad?antes=${ultimo}`, { token: adm });
  assert.ok(r.datos.registros.every((a) => a.id < ultimo));
  assert.doesNotMatch(JSON.stringify(r.datos), /clave123|\$2b\$/);
});

/* ---------------- Restaurar copia completa ---------------- */

test("restaurar: agrega lo que falta, relaciona bien y no toca lo existente", async () => {
  const restaurar = (copia, confirmar, token = adm) =>
    pedir("POST", "/api/copia-completa/restaurar", { token, body: { copia, confirmar } });
  const copia = (await pedir("GET", "/api/copia-completa", { token: adm })).datos;

  assert.equal((await restaurar(copia, true, ana)).status, 403);
  assert.equal((await restaurar({ marcas: [] }, true)).status, 400);
  assert.equal((await restaurar({ ...copia, equipos: "x" }, true)).status, 400);

  // La misma copia sobre la misma base: nada nuevo
  let r = await restaurar(copia, true);
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  assert.ok(Object.values(r.datos.resumen).every((x) => x.nuevos === 0), JSON.stringify(r.datos.resumen));

  // Copia de "otro sistema", con números que aquí son de otras cosas
  const ajena = {
    completa: true,
    estados: [{ id: 77, nombre: "Reparacion" }],
    tipos: [{ id: 1, nombre: "Proyector" }],
    marcas: [{ id: 1, nombre: "Epson" }, { id: 2, nombre: "DELL" }],
    modelos: [{ id: 1, nombre: "X49", marca_id: 1, tipo_id: 1 }],
    departamentos: [{ id: 1, nombre: "Bodega" }],
    usuarios: [{ id: 1, nombre: "Rosa", email: "Rosa@x.com", rol: "usuario", activo: true }, { id: 2, nombre: "Otra Ana", email: "ana@x.com", rol: "administrador" }],
    equipos: [
      { id: 1, serial: "Z1", sn: "SN-AJENO", estado_id: 77, tipo_id: 1, marca_id: 1, modelo_id: 1, departamento_id: 1,
        usuario_asignado: 1, fecha_ingreso: "2026-03-04T00:00:00.000Z", garantia_hasta: "2027-03-04", observaciones: "ok" },
      { id: 2, serial: "CAMBIADO", sn: "sn-001", estado_id: 77 },
    ],
    historial: [
      { id: 1, equipo_id: 1, usuario_id: 2, accion: "EQUIPO REGISTRADO", estado_final_id: 77, fecha: "2026-03-04T15:00:00.000Z" },
      { id: 2, equipo_id: 1, usuario_id: 1, accion: "REPARACIÓN", estado_final_id: 77, fecha: "2026-03-05T15:00:00.000Z", tecnico: "Luz" },
      { id: 3, equipo_id: 2, usuario_id: 1, accion: "REPARACIÓN", estado_final_id: 77, fecha: "2026-03-05T15:00:00.000Z" },
    ],
    diademas: [{ id: 1, serial: "DZ1", estado: "Buena", departamento_id: 1, recibido_por: 1, fecha_recepcion: "2026-02-01" }],
  };
  const antes = (await pedir("GET", "/api/equipos", { token: adm })).datos;

  // Revisar no guarda nada
  r = await restaurar(ajena, false);
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  assert.deepEqual(r.datos.resumen.equipos, { nuevos: 1, omitidos: 1 });
  assert.equal((await pedir("GET", "/api/equipos", { token: adm })).datos.length, antes.length);

  // Un estado desconocido cancela todo
  r = await restaurar({ ...ajena, estados: [] }, true);
  assert.equal(r.status, 400);
  assert.equal((await pedir("GET", "/api/marcas", { token: adm })).datos.some((m) => m.nombre === "Epson"), false);

  r = await restaurar(ajena, true);
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  assert.deepEqual(r.datos.resumen.marcas, { nuevos: 1, omitidos: 1 });
  assert.deepEqual(r.datos.resumen.historial, { nuevos: 2, omitidos: 1 });

  const despues = (await pedir("GET", "/api/equipos", { token: adm })).datos;
  const z = despues.find((e) => e.sn === "SN-AJENO");
  assert.deepEqual(
    [z.serial, z.tipo, z.marca, z.modelo, z.departamento, z.estado, z.usuario_nombre, z.garantia_hasta],
    ["Z1", "Proyector", "Epson", "X49", "Bodega", "Reparacion", "Rosa", "2027-03-04"]
  );
  assert.deepEqual(despues.filter((e) => e.id !== z.id), antes, "los demás equipos quedan igual");
  assert.deepEqual((await historialDe(z.id)).map((h) => [h.accion, h.usuario, h.tecnico]), [
    ["REPARACIÓN", "Rosa", "Luz"], ["EQUIPO REGISTRADO", "Ana", null],
  ]);

  // Ana no subió a administradora, y Rosa no puede entrar hasta que le pongan contraseña
  const usuarios = (await pedir("GET", "/api/usuarios", { token: adm })).datos;
  assert.equal(usuarios.find((u) => u.email === "ana@x.com").rol, "usuario");
  assert.ok(usuarios.some((u) => u.email === "rosa@x.com"));
  assert.equal((await login("rosa@x.com", "")).status, 400);
  assert.equal((await login("rosa@x.com", CLAVE)).status, 401);
});

test("los reportes de la página Reportes son solo para administradores", async () => {
  for (const reporte of ["general", "mantenimientos", "reparaciones"]) {
    assert.equal((await pedir("GET", `/api/reportes/${reporte}`, { token: ana })).status, 403, reporte);
    assert.equal((await pedir("GET", `/api/reportes/${reporte}`, { token: adm })).status, 200, reporte);
  }
});

/* ---------------- Copia completa y reportes ---------------- */

test("copia completa: solo administradores, con todo y sin contraseñas", async () => {
  assert.equal((await pedir("GET", "/api/copia-completa")).status, 401);
  assert.equal((await pedir("GET", "/api/copia-completa", { token: ana })).status, 403);

  const creada = await pedir("POST", "/api/diademas", {
    token: ana, body: { serial: "D-COPIA", fecha_recepcion: "2026-01-15" },
  });
  assert.ok(creada.status < 300, JSON.stringify(creada.datos));

  const r = await pedir("GET", "/api/copia-completa", { token: adm });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");

  for (const tabla of ["estados", "tipos", "marcas", "modelos", "departamentos", "usuarios", "equipos", "historial", "diademas"]) {
    assert.ok(r.datos[tabla]?.length > 0, tabla);
  }
  const equipos = (await pedir("GET", "/api/equipos", { token: adm })).datos;
  assert.equal(r.datos.equipos.length, equipos.length);
  assert.equal(r.datos.diademas.find((d) => d.serial === "D-COPIA").fecha_recepcion, "2026-01-15");
  assert.doesNotMatch(JSON.stringify(r.datos), /password|\$2b\$/);

  await pool.query("DELETE FROM diademas WHERE serial = 'D-COPIA'");
});

test("reporte en PDF", async () => {
  const r = await pedir("GET", "/api/reportes/equipos?formato=pdf", { token: ana });
  assert.equal(r.status, 200);
  assert.equal(r.datos.subarray(0, 5).toString(), "%PDF-");
});

test("reporte en Excel: fechas de verdad, con formato día/mes/año", async () => {
  await pool.query("UPDATE equipos SET fecha_ingreso = '2026-01-05T00:00:00Z' WHERE id = 1");
  const r = await pedir("GET", "/api/reportes/equipos?formato=excel", { token: ana });
  assert.equal(r.status, 200);

  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(r.datos);
  const celdas = [];
  libro.worksheets[0].eachRow((fila) => fila.eachCell((c) => c.value instanceof Date && celdas.push(c)));
  const celda = celdas.find((c) => c.value.toISOString().startsWith("2026-01-05"));
  assert.ok(celda, "no se corre de día");
  assert.equal(celda.numFmt, "dd/mm/yyyy");
});

/* ---------------- Importar ---------------- */

test("importar Excel: revisa, importa las válidas y deja historial", async () => {
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet("Equipos");
  hoja.addRow(["Serial *", "S/N *", "Tipo", "Marca", "Modelo", "Estado", "Departamento",
    "Correo del usuario asignado", "Proveedor", "Fecha de ingreso", "Observaciones"]);
  hoja.addRow(["I1", "IMP-1", "laptop", "Asus", "Zenbook", "", "Bodega", "ana@x.com", "", "15/01/2026", ""]);
  hoja.addRow(["I2", "IMP-2", "Laptop", "asus", "zenbook", "reparación", "bodega", "", "", "", ""]);
  hoja.addRow(["", "IMP-3", "Laptop", "", "", "", "", "", "", "", ""]);
  hoja.addRow(["I4", "IMP-1", "Laptop", "", "", "", "", "", "", "", ""]);
  hoja.addRow(["I5", "IMP-5", "Tablet", "", "", "", "", "", "", "", ""]);
  hoja.addRow(["I6", "IMP-6", "", "", "X1", "", "", "nadie@x.com", "", "31/02/2026", ""]);
  const archivo = Buffer.from(await libro.xlsx.writeBuffer()).toString("base64");

  let r = await pedir("POST", "/api/importar/equipos", { token: ana, body: { archivo, confirmar: false } });
  assert.equal(r.status, 200);
  assert.equal(r.datos.validas, 2);
  assert.equal(r.datos.conErrores, 4);
  assert.deepEqual(r.datos.nuevos.marcas, ["Asus"], "conserva la primera forma de escribirla");

  r = await pedir("POST", "/api/importar/equipos", { token: ana, body: { archivo, confirmar: true } });
  assert.equal(r.status, 201);
  assert.equal(r.datos.importados, 2);

  const equipos = (await pedir("GET", "/api/equipos", { token: ana })).datos;
  const i1 = equipos.find((e) => e.sn === "IMP-1");
  const i2 = equipos.find((e) => e.sn === "IMP-2");
  assert.equal(i1.marca, "Asus");
  assert.equal(i1.departamento, "Bodega");
  assert.equal(i1.usuario_email, "ana@x.com");
  assert.equal(i2.modelo_id, i1.modelo_id, "el modelo nuevo se crea una sola vez");
  assert.equal(i2.estado, "Reparacion");
  assert.equal((await historialDe(i1.id))[0].accion, "EQUIPO IMPORTADO");

  r = await pedir("POST", "/api/importar/equipos", { token: ana, body: { archivo: Buffer.from("no").toString("base64") } });
  assert.equal(r.status, 400);
  assert.equal((await pedir("POST", "/api/importar/equipos", { body: { archivo } })).status, 401);
});

// Sube filas (la primera son los encabezados) y devuelve la respuesta
const subirFilas = async (filas, confirmar = false) => {
  const libro = new ExcelJS.Workbook();
  libro.addWorksheet("Equipos").addRows(filas);
  const archivo = Buffer.from(await libro.xlsx.writeBuffer()).toString("base64");
  return pedir("POST", "/api/importar/equipos", { token: ana, body: { archivo, confirmar } });
};
const equipoPorSn = async (sn) =>
  (await pedir("GET", "/api/equipos", { token: ana })).datos.find((e) => e.sn === sn);

test("importar Excel: actualiza los equipos que ya existen", async () => {
  const titulos = ["Serial", "S/N", "Tipo", "Marca", "Modelo", "Estado", "Departamento", "Usuario", "Proveedor", "Garantía hasta"];
  await subirFilas([titulos, ["U1", "UPD-1", "Laptop", "Dell", "Latitude 5420", "Mantenimiento", "Ventas", "ana@x.com", "ACME", "10/02/2027"],
    ["U2", "UPD-2", "Laptop", "Dell", "", "", "", "", "", ""]], true);
  const antes = await equipoPorSn("UPD-1");

  const filas = [titulos,
    ["", " upd-1 ", "", "dell", "", "", "sistemas", "ANA", "", ""],           // solo cambia el departamento
    ["U2", "UPD-2", "laptop", "", "Modelo Nuevo", "", "", "", "", "01/03/2027"], // modelo nuevo con la marca actual
    ["", "UPD-NUEVO", "", "", "", "", "", "", "", ""]];                        // nuevo sin serial: error
  let r = await subirFilas(filas);
  assert.equal(r.status, 200);
  assert.deepEqual([r.datos.nuevosEquipos, r.datos.actualizar, r.datos.sinCambios, r.datos.conErrores], [0, 2, 0, 1]);
  assert.deepEqual(r.datos.cambios.map((c) => c.cambios), [
    ["Departamento: Ventas → Sistemas"],
    ["Modelo: (vacío) → Modelo Nuevo", "Garantía hasta: (vacío) → 2027-03-01"],
  ]);
  assert.deepEqual(r.datos.nuevos.modelos, ["Dell Modelo Nuevo"]);
  assert.equal((await equipoPorSn("UPD-1")).departamento, "Ventas", "revisar no guarda nada");

  r = await subirFilas(filas, true);
  assert.equal(r.status, 201);
  assert.equal(r.datos.importados, 2);
  const u1 = await equipoPorSn("UPD-1");
  assert.deepEqual({ ...u1, departamento: "", departamento_id: 0 }, { ...antes, departamento: "", departamento_id: 0 },
    "las celdas vacías no borran nada");
  assert.equal(u1.departamento, "Sistemas");
  assert.equal((await equipoPorSn("UPD-2")).modelo, "Modelo Nuevo");
  const [h] = (await historialDe(u1.id)).filter((x) => x.accion === "EQUIPO EDITADO");
  assert.equal(h.comentario, "Actualizado desde Excel (fila 2)\nDepartamento: Ventas → Sistemas");

  // Repetir el archivo ya no cambia nada
  r = await subirFilas(filas.slice(0, 3), true);
  assert.equal(r.status, 400);
  assert.equal(r.datos.sinCambios, 2);
  assert.match(r.datos.error, /al día/);
});

test("importar Excel: errores al actualizar y archivos que no son de equipos", async () => {
  let r = await subirFilas([["S/N", "Marca", "Usuario", "Estado"],
    ["SN-001", "Dell", "", ""], ["SN-002", "", "Nadie", ""], ["SN-003", "", "", "Roto"], ["sn-003", "", "", ""]]);
  assert.equal(r.datos.actualizar, 0);
  const errores = r.datos.errores.map((e) => e.errores.join());
  assert.match(errores[0], /escribe también el modelo/);
  assert.match(errores[1], /correo o nombre "Nadie"/);
  assert.match(errores[2], /estado "Roto" no existe/);
  assert.match(errores[3], /repetido/);

  assert.equal((await subirFilas([["Serial", "Marca"], ["X", "Dell"]])).status, 400);
  r = await subirFilas([["S/N", "Estado Final", "Fecha", "Usuario"], ["SN-001", "Activo", "01/01/2026", "Ana"]]);
  assert.equal(r.status, 400);
  assert.match(r.datos.error, /reporte de reparaciones/);
});

test("importar Excel: el archivo exportado desde Equipos se puede completar y subir", async () => {
  const r = await pedir("GET", "/api/reportes/equipos?formato=excel", { token: ana });
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(r.datos);
  const subir = async (confirmar) => pedir("POST", "/api/importar/equipos", {
    token: ana, body: { archivo: Buffer.from(await libro.xlsx.writeBuffer()).toString("base64"), confirmar },
  });

  let s = await subir(false);
  assert.equal(s.status, 200);
  assert.deepEqual([s.datos.validas, s.datos.conErrores], [0, 0], JSON.stringify([s.datos.errores, s.datos.cambios]));
  assert.ok(s.datos.sinCambios >= 4);

  const hoja = libro.worksheets[0];
  hoja.eachRow((fila) => {
    if (fila.values.includes("SN-004")) fila.getCell(12).value = "Proveedor Excel";
  });
  s = await subir(true);
  assert.equal(s.status, 201);
  assert.deepEqual(s.datos.cambios.map((c) => [c.sn, c.cambios]), [["SN-004", ["Proveedor: (vacío) → Proveedor Excel"]]]);
});

test("plantilla de importación", async () => {
  const r = await pedir("GET", "/api/importar/plantilla", { token: ana });
  assert.equal(r.status, 200);
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(r.datos);
  assert.deepEqual(libro.worksheets.map((w) => w.name), ["Equipos", "Ejemplo", "Valores válidos"]);
  assert.equal(libro.getWorksheet("Equipos").rowCount, 1);
});

/* ---------------- Diademas ---------------- */

test("diademas: registrar, listar, editar, validar y eliminar", async () => {
  let r = await pedir("POST", "/api/diademas", {
    token: ana,
    body: { serial: "D-001", marca: "Jabra", modelo: "Evolve 20", departamento_id: 1, entregado_por: "Carlos" },
  });
  assert.equal(r.status, 201);
  const id = r.datos.id;

  r = await pedir("POST", "/api/diademas", { token: ana, body: { serial: "D-001" } });
  assert.equal(r.status, 409);
  r = await pedir("POST", "/api/diademas", { token: ana, body: { serial: " d-001 " } });
  assert.equal(r.status, 409, "sin importar mayúsculas ni espacios");
  assert.equal((await pedir("POST", "/api/diademas", { token: ana, body: {} })).status, 400);
  assert.equal((await pedir("POST", "/api/diademas", { token: ana, body: { serial: "D-2", estado: "Rota" } })).status, 400);

  r = await pedir("GET", "/api/diademas", { token: ana });
  const d = r.datos.find((x) => x.id === id);
  assert.equal(d.estado, "Buena");
  assert.equal(d.departamento, "Ventas");
  assert.equal(d.recibido_por, "Ana");

  r = await pedir("PUT", `/api/diademas/${id}`, { token: ana, body: { serial: "D-001", estado: "Dañada" } });
  assert.equal(r.status, 200);
  assert.equal((await pedir("GET", "/api/diademas", { token: ana })).datos.find((x) => x.id === id).estado, "Dañada");

  assert.equal((await pedir("DELETE", `/api/diademas/${id}`, { token: ana })).status, 403, "solo el admin elimina");
  assert.equal((await pedir("DELETE", `/api/diademas/${id}`, { token: adm })).status, 200);
  assert.equal((await pedir("DELETE", `/api/diademas/${id}`, { token: adm })).status, 404);
  assert.equal((await pedir("GET", "/api/diademas")).status, 401);
});

/* ---------------- Límite de intentos (al final: bloquea a Ana) ---------------- */

test("10 intentos fallidos bloquean ese correo 15 minutos", async () => {
  for (let i = 0; i < 10; i++) assert.equal((await login("ana@x.com", "mala")).status, 401);
  const r = await login("ana@x.com", "mala");
  assert.equal(r.status, 429);
  assert.match(r.datos.message, /Demasiados intentos/);
  assert.equal((await login("ana@x.com")).status, 429, "bloqueado aunque la clave sea correcta");
  assert.equal((await login("admin@x.com")).status, 200, "otros correos siguen entrando");
});
