// -------------------------------------------------------------
//  Restaurar una copia completa: AGREGA lo que falta y nunca cambia
//  ni borra lo que ya existe.
//
//  Los números (id) del archivo solo sirven dentro del archivo. Cada cosa
//  se reconoce por su dato propio: catálogos por nombre, usuarios por
//  correo, equipos por S/N y diademas por serial.
//
//  El historial solo se agrega a los equipos que esta restauración crea:
//  los que ya existían conservan el suyo.
//
//  Debe ejecutarse dentro de una transacción.
// -------------------------------------------------------------
import bcrypt from "bcrypt";
import crypto from "node:crypto";

const LOTE = 200;
const LISTAS = ["estados", "tipos", "marcas", "modelos", "departamentos", "usuarios", "equipos", "historial", "diademas"];

const clave = (v) => String(v ?? "").trim().toLowerCase();

export class ErrorDeCopia extends Error {}

export const revisarFormato = (copia) => {
  if (!copia?.completa) {
    throw new ErrorDeCopia('El archivo no es una copia completa. Si es de catálogos, usa "Restaurar catálogos".');
  }
  for (const lista of LISTAS) {
    if (!Array.isArray(copia[lista]) || copia[lista].some((x) => !x || typeof x !== "object")) {
      throw new ErrorDeCopia(`La copia está dañada o incompleta: revisa "${lista}".`);
    }
  }
};

// Inserta en lotes; los nombres de tabla y columnas son constantes de este archivo
const insertar = async (db, tabla, columnas, filas, devolver) => {
  const resultado = [];
  for (let i = 0; i < filas.length; i += LOTE) {
    const lote = filas.slice(i, i + LOTE);
    const valores = [];
    const grupos = lote.map((fila) => {
      const marcas = fila.map((v) => {
        valores.push(v ?? null);
        return `$${valores.length}`;
      });
      return `(${marcas.join(", ")})`;
    });
    const r = await db.query(
      `INSERT INTO ${tabla} (${columnas.join(", ")}) VALUES ${grupos.join(", ")}` +
        (devolver ? ` RETURNING ${devolver}` : ""),
      valores
    );
    resultado.push(...r.rows);
  }
  return resultado;
};

// Separa lo que falta, sin repetidos dentro del mismo archivo
const faltantes = (lista, claveDe, existentes) => {
  const vistos = new Set();
  return lista.filter((x) => {
    const k = claveDe(x);
    if (!k || existentes.has(k) || vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
};

export async function restaurarCopia(db, copia) {
  revisarFormato(copia);
  const resumen = {};
  const anotar = (nombre, creados) => {
    resumen[nombre] = { nuevos: creados, omitidos: copia[nombre].length - creados };
  };

  // Catálogo simple: devuelve id del archivo → id de esta base
  const catalogo = async (nombre, tabla) => {
    const actuales = await db.query(`SELECT id, nombre FROM ${tabla}`);
    const ids = new Map(actuales.rows.map((r) => [clave(r.nombre), r.id]));
    const nuevos = faltantes(copia[nombre], (x) => clave(x.nombre), ids);
    const creados = await insertar(db, tabla, ["nombre"], nuevos.map((x) => [String(x.nombre).trim()]), "id, nombre");
    creados.forEach((r) => ids.set(clave(r.nombre), r.id));
    anotar(nombre, nuevos.length);
    return new Map(copia[nombre].map((x) => [x.id, ids.get(clave(x.nombre))]));
  };

  // Los estados no se crean: los procesos dependen de los que ya hay
  const estadosActuales = new Map(
    (await db.query("SELECT id, nombre FROM estados")).rows.map((r) => [clave(r.nombre), r.id])
  );
  const estados = new Map(copia.estados.map((x) => [x.id, estadosActuales.get(clave(x.nombre))]));

  const tipos = await catalogo("tipos", "tipos_de_equipos");
  const marcas = await catalogo("marcas", "marcas");
  const departamentos = await catalogo("departamentos", "departamentos");

  // Modelos: el mismo nombre puede existir en dos marcas
  const claveModelo = (marcaId, nombre) => `${marcaId ?? ""}|${clave(nombre)}`;
  const claveDelArchivo = (m) => clave(m.nombre) && claveModelo(marcas.get(m.marca_id), m.nombre);
  const idsModelos = new Map(
    (await db.query("SELECT id, nombre, marca_id FROM modelos")).rows.map((r) => [claveModelo(r.marca_id, r.nombre), r.id])
  );
  const modelosNuevos = faltantes(copia.modelos, claveDelArchivo, idsModelos);
  (await insertar(db, "modelos", ["nombre", "marca_id", "tipo_id"],
    modelosNuevos.map((m) => [String(m.nombre).trim(), marcas.get(m.marca_id), tipos.get(m.tipo_id)]),
    "id, nombre, marca_id"
  )).forEach((r) => idsModelos.set(claveModelo(r.marca_id, r.nombre), r.id));
  anotar("modelos", modelosNuevos.length);
  const modelos = new Map(copia.modelos.map((m) => [m.id, idsModelos.get(claveDelArchivo(m))]));

  // Usuarios: la copia no trae contraseñas. Se crean con una al azar que nadie
  // conoce; no pueden entrar hasta que un administrador les ponga otra.
  const idsUsuarios = new Map(
    (await db.query("SELECT id, email FROM usuarios")).rows.map((r) => [clave(r.email), r.id])
  );
  const usuariosNuevos = faltantes(copia.usuarios, (u) => clave(u.email), idsUsuarios);
  if (usuariosNuevos.length > 0) {
    const password = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);
    (await insertar(db, "usuarios", ["nombre", "email", "password", "rol", "activo"],
      usuariosNuevos.map((u) => [u.nombre, clave(u.email), password,
        u.rol === "administrador" ? "administrador" : "usuario", u.activo !== false]),
      "id, email"
    )).forEach((r) => idsUsuarios.set(clave(r.email), r.id));
  }
  anotar("usuarios", usuariosNuevos.length);
  const usuarios = new Map(copia.usuarios.map((u) => [u.id, idsUsuarios.get(clave(u.email))]));

  // Equipos
  const snActuales = new Map(
    (await db.query("SELECT id, sn FROM equipos")).rows.map((r) => [clave(r.sn), r.id])
  );
  const equiposNuevos = faltantes(copia.equipos, (e) => clave(e.sn), snActuales);
  const sinEstado = equiposNuevos.find((e) => !estados.get(e.estado_id));
  if (sinEstado) {
    throw new ErrorDeCopia(`El equipo ${sinEstado.serial || sinEstado.sn} tiene un estado que no existe en este sistema.`);
  }
  const idsNuevos = new Map(
    (await insertar(db, "equipos",
      ["serial", "sn", "estado_id", "fecha_ingreso", "tipo_id", "marca_id", "modelo_id",
       "departamento_id", "usuario_asignado", "proveedor", "observaciones", "garantia_hasta"],
      equiposNuevos.map((e) => [e.serial ?? "", String(e.sn).trim(), estados.get(e.estado_id),
        e.fecha_ingreso || new Date(), tipos.get(e.tipo_id), marcas.get(e.marca_id), modelos.get(e.modelo_id),
        departamentos.get(e.departamento_id), usuarios.get(e.usuario_asignado), e.proveedor, e.observaciones,
        e.garantia_hasta]),
      "id, sn"
    )).map((r) => [clave(r.sn), r.id])
  );
  anotar("equipos", equiposNuevos.length);
  const equipos = new Map(equiposNuevos.map((e) => [e.id, idsNuevos.get(clave(e.sn))]));

  // Historial, en el mismo orden en que ocurrió
  const historial = copia.historial
    .filter((h) => equipos.has(h.equipo_id))
    .sort((a, b) => a.id - b.id);
  await insertar(db, "historial",
    ["equipo_id", "usuario_id", "accion", "fecha", "comentario", "estado_final_id", "acciones", "diagnostico", "tecnico"],
    historial.map((h) => [equipos.get(h.equipo_id), usuarios.get(h.usuario_id), h.accion, h.fecha || new Date(),
      h.comentario, estados.get(h.estado_final_id), h.acciones, h.diagnostico, h.tecnico])
  );
  anotar("historial", historial.length);

  // Diademas
  const serialesActuales = new Map(
    (await db.query("SELECT id, serial FROM diademas")).rows.map((r) => [clave(r.serial), r.id])
  );
  const diademasNuevas = faltantes(copia.diademas, (d) => clave(d.serial), serialesActuales);
  await insertar(db, "diademas",
    ["serial", "marca", "modelo", "estado", "departamento_id", "entregado_por", "fecha_recepcion",
     "observaciones", "recibido_por", "creado_en"],
    diademasNuevas.map((d) => [String(d.serial).trim(), d.marca, d.modelo, d.estado, departamentos.get(d.departamento_id),
      d.entregado_por, d.fecha_recepcion || new Date(), d.observaciones, usuarios.get(d.recibido_por),
      d.creado_en || new Date()])
  );
  anotar("diademas", diademasNuevas.length);

  return resumen;
}
