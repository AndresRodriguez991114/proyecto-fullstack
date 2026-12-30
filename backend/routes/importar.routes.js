import express from "express";
import ExcelJS from "exceljs";
import { auth } from "../middleware/auth.js";
import { registrarActividad } from "../utils/actividad.js";
import { SELECT_CON_NOMBRES, anotarEdicion, describirCambios } from "../utils/cambiosEquipo.js";

/* =============================================================
   📥 IMPORTAR EQUIPOS DESDE EXCEL
   GET  /api/importar/plantilla        → descarga la plantilla .xlsx
   POST /api/importar/equipos          → { archivo: <base64 xlsx>, confirmar }
        confirmar = false → solo revisa el archivo y devuelve el resumen
        confirmar = true  → guarda las filas válidas (las que tienen
                            errores se omiten) en una sola transacción
   Si el S/N ya existe, el equipo se actualiza con lo que traiga la fila;
   las celdas vacías no borran nada.
   ============================================================= */


const MAX_FILAS = 2000;
const FILAS_ENCABEZADO = 10; // el Excel exportado trae un título antes de los encabezados
const MAX_CAMBIOS_VISTA = 100;

// Columnas de la plantilla: clave interna, encabezado y ancho
const COLUMNAS = [
  { clave: "serial", titulo: "Serial *", ancho: 16 },
  { clave: "sn", titulo: "S/N *", ancho: 18 },
  { clave: "tipo", titulo: "Tipo", ancho: 14 },
  { clave: "marca", titulo: "Marca", ancho: 14 },
  { clave: "modelo", titulo: "Modelo", ancho: 22 },
  { clave: "estado", titulo: "Estado", ancho: 18 },
  { clave: "departamento", titulo: "Departamento", ancho: 18 },
  { clave: "usuario", titulo: "Correo del usuario asignado", ancho: 30 },
  { clave: "proveedor", titulo: "Proveedor", ancho: 18 },
  { clave: "fecha_ingreso", titulo: "Fecha de ingreso", ancho: 16 },
  { clave: "garantia_hasta", titulo: "Garantía hasta", ancho: 16 },
  { clave: "observaciones", titulo: "Observaciones", ancho: 30 },
];

// "Reparación " → "reparacion" (sin tildes, espacios ni mayúsculas)
const normalizar = (texto) =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[*]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

// Encabezados aceptados (normalizados) → clave
const ENCABEZADOS = {
  serial: "serial",
  "s/n": "sn", sn: "sn", "numero de serie": "sn",
  tipo: "tipo", "tipo de equipo": "tipo",
  marca: "marca",
  modelo: "modelo",
  estado: "estado",
  departamento: "departamento",
  usuario: "usuario", "usuario asignado": "usuario", correo: "usuario",
  "correo del usuario asignado": "usuario", "correo del usuario": "usuario",
  proveedor: "proveedor",
  fecha: "fecha_ingreso", "fecha de ingreso": "fecha_ingreso", "fecha ingreso": "fecha_ingreso",
  garantia: "garantia_hasta", "garantia hasta": "garantia_hasta",
  observaciones: "observaciones",
};

// Valor de una celda de ExcelJS como texto o fecha
const valorCelda = (v) => {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v;
  if (typeof v === "object") {
    if (v.richText) return v.richText.map((t) => t.text).join("");
    if (v.text !== undefined) return String(v.text);
    if (v.result !== undefined) return valorCelda(v.result);
    return "";
  }
  return String(v);
};

// Acepta fecha de Excel, "dd/mm/aaaa", "dd-mm-aaaa" o "aaaa-mm-dd"
const leerFecha = (v) => {
  if (v instanceof Date) return isNaN(v) ? undefined : v.toISOString().slice(0, 10);
  const t = String(v).trim();
  if (!t) return null;
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return armarFecha(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) return armarFecha(+m[3], +m[2], +m[1]);
  return undefined; // formato no reconocido
};

const armarFecha = (a, mes, d) => {
  const f = new Date(Date.UTC(a, mes - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== mes - 1 || f.getUTCDate() !== d) return undefined;
  return f.toISOString().slice(0, 10);
};

const errorDelUsuario = (mensaje) => Object.assign(new Error(mensaje), { esDelUsuario: true });

// Lee el primer libro del Excel y devuelve [{ fila, datos }]
const leerExcel = async (base64) => {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(Buffer.from(base64, "base64"));
  const hoja = libro.worksheets[0];
  if (!hoja) throw new Error("El archivo no tiene hojas");

  // Los encabezados son la primera fila que tenga la columna S/N
  let mapa = {};
  let filaEncabezados = 0;
  let titulos = [];
  for (let n = 1; n <= FILAS_ENCABEZADO && !filaEncabezados; n++) {
    mapa = {};
    titulos = [];
    hoja.getRow(n).eachCell((celda, col) => {
      const titulo = normalizar(valorCelda(celda.value));
      titulos.push(titulo);
      const clave = ENCABEZADOS[titulo];
      if (clave && !Object.values(mapa).includes(clave)) mapa[col] = clave;
    });
    if (Object.values(mapa).includes("sn")) filaEncabezados = n;
  }

  if (!filaEncabezados) {
    throw errorDelUsuario('No encontré la columna "S/N" en las primeras filas. Usa la plantilla o el Excel exportado desde Equipos.');
  }
  // En los reportes de reparaciones "Usuario" y "Fecha" son de la reparación, no del equipo
  if (titulos.includes("estado final") || titulos.includes("diagnostico")) {
    throw errorDelUsuario("Este archivo es un reporte de reparaciones o mantenimientos. Usa la plantilla o el Excel exportado desde Equipos.");
  }

  const filas = [];
  hoja.eachRow((row, numero) => {
    if (numero <= filaEncabezados) return;
    const datos = {};
    for (const [col, clave] of Object.entries(mapa)) {
      const v = valorCelda(row.getCell(Number(col)).value);
      datos[clave] = v instanceof Date ? v : String(v).trim();
    }
    // Saltar filas vacías
    if (Object.values(datos).some((v) => v instanceof Date || v !== "")) {
      filas.push({ fila: numero, datos });
    }
  });
  return filas;
};

// Carga los catálogos en mapas por nombre normalizado
const cargarCatalogos = async (db) => {
  const [tipos, marcas, modelos, estados, deptos, usuarios, equipos] = await Promise.all([
    db.query("SELECT id, nombre FROM tipos_de_equipos"),
    db.query("SELECT id, nombre FROM marcas"),
    db.query("SELECT id, nombre, marca_id FROM modelos"),
    db.query("SELECT id, nombre FROM estados"),
    db.query("SELECT id, nombre FROM departamentos"),
    db.query("SELECT id, nombre, email, activo FROM usuarios"),
    db.query(SELECT_CON_NOMBRES),
  ]);
  const agrupar = (rows, clave) => {
    const grupos = new Map();
    for (const r of rows) {
      const k = clave(r);
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push(r);
    }
    return grupos;
  };
  const porNombre = (rows) => new Map(rows.map((r) => [normalizar(r.nombre), r]));
  return {
    tipos: porNombre(tipos.rows),
    marcas: porNombre(marcas.rows),
    modelos: new Map(modelos.rows.map((r) => [`${r.marca_id}|${normalizar(r.nombre)}`, r])),
    estados: porNombre(estados.rows),
    deptos: porNombre(deptos.rows),
    usuarios: new Map(usuarios.rows.map((r) => [r.email.toLowerCase(), r])),
    usuariosPorNombre: agrupar(usuarios.rows, (r) => normalizar(r.nombre)),
    equipos: agrupar(equipos.rows, (r) => String(r.sn ?? "").trim().toLowerCase()),
  };
};

const texto = (v) => String(v ?? "").replace(/\r\n?/g, "\n").trim();

/* Revisa cada fila. Devuelve las filas con sus datos resueltos y errores,
   y la lista de marcas/modelos/departamentos que habría que crear.
   Si el S/N ya está registrado la fila actualiza ese equipo: parte de los
   datos actuales y solo cambia las celdas que vienen llenas. */
const revisarFilas = (filas, cat) => {
  const nuevos = { marcas: new Map(), modelos: new Map(), departamentos: new Map() };
  const snsArchivo = new Map(); // sn → primera fila donde aparece

  const revisadas = filas.map(({ fila, datos }) => {
    const errores = [];
    const sn = texto(datos.sn);
    let actual = null;

    if (!sn) errores.push("Falta el S/N");
    else {
      const clave = sn.toLowerCase();
      const existentes = cat.equipos.get(clave) || [];
      if (existentes.length > 1) errores.push(`Hay ${existentes.length} equipos registrados con el S/N "${sn}"`);
      else actual = existentes[0] || null;
      if (snsArchivo.has(clave)) errores.push(`S/N repetido (también en la fila ${snsArchivo.get(clave)})`);
      else snsArchivo.set(clave, fila);
    }

    // Datos finales del equipo, con ids y nombres. Un id null con nombre = hay que crearlo.
    const final = actual
      ? { ...actual }
      : {
          serial: "", sn, tipo: null, tipo_id: null, marca: null, marca_id: null, modelo: null, modelo_id: null,
          departamento: null, departamento_id: null, usuario: null, usuario_asignado: null, proveedor: null,
          observaciones: null, fecha_ingreso: null, garantia_hasta: null,
          estado: cat.estados.get("activo")?.nombre, estado_id: cat.estados.get("activo")?.id,
        };
    const asignar = (campo, columnaId, id, nombre) => {
      final[campo] = nombre;
      final[columnaId] = id;
    };
    // ¿La celda trae algo distinto a lo que ya tiene el equipo?
    const cambia = (campo) => texto(datos[campo]) && normalizar(datos[campo]) !== normalizar(final[campo]);

    for (const campo of ["serial", "proveedor", "observaciones"]) {
      const valor = texto(datos[campo]);
      if (valor && valor !== texto(final[campo])) final[campo] = valor;
    }
    if (!final.serial) errores.push("Falta el serial");

    if (cambia("tipo")) {
      const tipo = cat.tipos.get(normalizar(datos.tipo));
      if (tipo) asignar("tipo", "tipo_id", tipo.id, tipo.nombre);
      else errores.push(`El tipo "${datos.tipo}" no existe`);
    }

    if (cambia("estado")) {
      const estado = cat.estados.get(normalizar(datos.estado));
      if (estado) asignar("estado", "estado_id", estado.id, estado.nombre);
      else errores.push(`El estado "${datos.estado}" no existe`);
    } else if (!final.estado_id) errores.push("Falta el estado");

    const cambiaMarca = cambia("marca");
    if (cambiaMarca) {
      const marca = cat.marcas.get(normalizar(datos.marca));
      if (final.modelo && !texto(datos.modelo)) {
        errores.push(`Al cambiar la marca escribe también el modelo (el actual, "${final.modelo}", es de ${final.marca || "otra marca"})`);
      }
      asignar("marca", "marca_id", marca?.id ?? null, marca?.nombre || texto(datos.marca));
    }
    if (texto(datos.modelo) && !final.marca) errores.push("El modelo necesita una marca");
    else if (cambia("modelo") || (cambiaMarca && texto(datos.modelo))) {
      const modelo = final.marca_id ? cat.modelos.get(`${final.marca_id}|${normalizar(datos.modelo)}`) : null;
      asignar("modelo", "modelo_id", modelo?.id ?? null, modelo?.nombre || texto(datos.modelo));
    }

    if (cambia("departamento")) {
      const depto = cat.deptos.get(normalizar(datos.departamento));
      asignar("departamento", "departamento_id", depto?.id ?? null, depto?.nombre || texto(datos.departamento));
    }

    // El usuario puede venir por correo (plantilla) o por nombre (Excel exportado)
    const quien = texto(datos.usuario);
    if (quien && quien.toLowerCase() !== actual?.usuario_email?.toLowerCase() && cambia("usuario")) {
      const correo = cat.usuarios.get(quien.toLowerCase());
      const candidatos = correo ? [correo] : cat.usuariosPorNombre.get(normalizar(quien)) || [];
      const usuario = candidatos[0];
      if (!usuario) errores.push(`No hay un usuario con el correo o nombre "${quien}"`);
      else if (candidatos.length > 1) errores.push(`Hay varios usuarios llamados "${quien}": escribe su correo`);
      else if (usuario.activo === false) errores.push(`El usuario "${quien}" está desactivado`);
      else {
        // Con el mismo nombre se agrega el correo, para que el cambio se entienda
        const homonimo = actual?.usuario === usuario.nombre;
        asignar("usuario", "usuario_asignado", usuario.id, homonimo ? `${usuario.nombre} (${usuario.email})` : usuario.nombre);
      }
    }

    for (const [campo, nombre] of [["fecha_ingreso", "Fecha"], ["garantia_hasta", "Garantía"]]) {
      if (!datos[campo]) continue;
      const dia = leerFecha(datos[campo]);
      if (dia) final[campo] = dia;
      else errores.push(`${nombre} no válida: "${datos[campo]}" (usa dd/mm/aaaa)`);
    }

    // Solo se crean catálogos de las filas que se van a guardar
    if (errores.length === 0) {
      const anotar = (mapa, clave, valor) => { if (!mapa.has(clave)) mapa.set(clave, valor); };
      if (final.marca && !final.marca_id) anotar(nuevos.marcas, normalizar(final.marca), final.marca);
      if (final.modelo && !final.modelo_id) {
        anotar(nuevos.modelos, `${normalizar(final.marca)}|${normalizar(final.modelo)}`, `${final.marca} ${final.modelo}`);
      }
      if (final.departamento && !final.departamento_id) {
        anotar(nuevos.departamentos, normalizar(final.departamento), final.departamento);
      }
    }

    return { fila, errores, sn, actual, final, cambios: actual ? describirCambios(actual, final) : [] };
  });

  return { revisadas, nuevos };
};

// Columnas que se guardan al actualizar (el S/N identifica al equipo: no cambia)
const COLUMNAS_EDITABLES = [
  "serial", "tipo_id", "marca_id", "modelo_id", "estado_id", "departamento_id",
  "usuario_asignado", "proveedor", "observaciones", "fecha_ingreso", "garantia_hasta",
];

// Guarda solo las columnas que cambiaron
const actualizarEquipo = async (client, actual, final) => {
  const columnas = COLUMNAS_EDITABLES.filter((c) => (actual[c] ?? null) !== (final[c] ?? null));
  if (columnas.length === 0) return;
  await client.query(
    `UPDATE equipos SET ${columnas.map((c, i) => `${c} = $${i + 1}`).join(", ")} WHERE id = $${columnas.length + 1}`,
    [...columnas.map((c) => final[c]), actual.id]
  );
};

// Busca o crea marca / modelo / departamento dentro de la transacción
const obtenerOCrear = async (client, cache, clave, insertar) => {
  if (cache.has(clave)) return cache.get(clave);
  const { rows } = await client.query(insertar.sql, insertar.valores);
  cache.set(clave, rows[0]);
  return rows[0];
};

export default function crearImportarRouter({ pool }) {
  const router = express.Router();
  // Este router se monta antes del parser global (1 MB): el Excel va en base64
  router.use(express.json({ limit: "8mb" }));

  // -------------------------------------------------------------
  //  Plantilla
  // -------------------------------------------------------------
  router.get("/plantilla", auth, async (req, res) => {
    try {
      const cat = await cargarCatalogos(pool);
      const libro = new ExcelJS.Workbook();
      const hoja = libro.addWorksheet("Equipos");
      hoja.columns = COLUMNAS.map((c) => ({ header: c.titulo, key: c.clave, width: c.ancho }));
      hoja.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      hoja.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF5E2FB8" } };
      hoja.views = [{ state: "frozen", ySplit: 1 }];

      // Hoja de ejemplo (aparte, para que no se importe por error)
      const ejemplo = libro.addWorksheet("Ejemplo");
      ejemplo.columns = COLUMNAS.map((c) => ({ header: c.titulo, key: c.clave, width: c.ancho }));
      ejemplo.getRow(1).font = { bold: true };
      ejemplo.addRow({
        serial: "K1234", sn: "PF-EJEMPLO1", tipo: "Laptop", marca: "Lenovo", modelo: "ThinkPad T14",
        estado: "Activo", departamento: "Sistemas", usuario: "", proveedor: "Proveedor S.A.",
        fecha_ingreso: "15/01/2026", garantia_hasta: "15/01/2027", observaciones: "Llena la hoja Equipos con este formato",
      });

      // Hoja de ayuda con los valores válidos
      const ayuda = libro.addWorksheet("Valores válidos");
      const lista = (m) => [...m.values()].map((r) => r.nombre).sort((a, b) => a.localeCompare(b, "es"));
      const cols = [
        ["Tipo (debe existir)", lista(cat.tipos)],
        ["Estado (vacío = Activo en equipos nuevos)", lista(cat.estados)],
        ["Marcas actuales (si no existe, se crea)", lista(cat.marcas)],
        ["Departamentos actuales (si no existe, se crea)", lista(cat.deptos)],
      ];
      cols.forEach(([titulo, valores], i) => {
        const col = ayuda.getColumn(i + 1);
        col.width = 34;
        ayuda.getCell(1, i + 1).value = titulo;
        ayuda.getCell(1, i + 1).font = { bold: true };
        valores.forEach((v, j) => { ayuda.getCell(j + 2, i + 1).value = v; });
      });

      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", 'attachment; filename="plantilla_equipos.xlsx"');
      await libro.xlsx.write(res);
      res.end();
    } catch (err) {
      console.error("❌ Error generando plantilla:", err);
      res.status(500).json({ error: "No se pudo generar la plantilla" });
    }
  });

  // -------------------------------------------------------------
  //  Revisar / importar
  // -------------------------------------------------------------
  router.post("/equipos", auth, async (req, res) => {
    const { archivo, confirmar } = req.body || {};
    if (typeof archivo !== "string" || !archivo) {
      return res.status(400).json({ error: "No llegó ningún archivo" });
    }

    let filas;
    try {
      filas = await leerExcel(archivo);
    } catch (err) {
      return res.status(400).json({
        error: err.esDelUsuario ? err.message : "No se pudo leer el archivo. Debe ser un Excel (.xlsx).",
      });
    }

    if (filas.length === 0) return res.status(400).json({ error: "El archivo no tiene filas con datos" });
    if (filas.length > MAX_FILAS) {
      return res.status(400).json({ error: `Máximo ${MAX_FILAS} filas por archivo (este tiene ${filas.length})` });
    }

    const client = await pool.connect();
    try {
      if (confirmar) {
        await client.query("BEGIN");
        // Evita que dos importaciones simultáneas creen duplicados
        await client.query("LOCK TABLE equipos IN SHARE ROW EXCLUSIVE MODE");
      }

      const cat = await cargarCatalogos(client);
      const { revisadas, nuevos } = revisarFilas(filas, cat);
      const correctas = revisadas.filter((r) => r.errores.length === 0);
      const altas = correctas.filter((r) => !r.actual);
      const ediciones = correctas.filter((r) => r.cambios.length > 0);
      const validas = [...altas, ...ediciones];

      const resumen = {
        total: revisadas.length,
        validas: validas.length,
        nuevosEquipos: altas.length,
        actualizar: ediciones.length,
        sinCambios: correctas.length - validas.length,
        conErrores: revisadas.length - correctas.length,
        errores: revisadas
          .filter((r) => r.errores.length)
          .map((r) => ({ fila: r.fila, sn: r.sn, errores: r.errores })),
        nuevos: {
          marcas: [...nuevos.marcas.values()],
          modelos: [...nuevos.modelos.values()],
          departamentos: [...nuevos.departamentos.values()],
        },
        vista: altas.slice(0, 8).map(({ final: f }) => ({
          serial: f.serial, sn: f.sn, tipo: f.tipo || "", marca: f.marca || "", modelo: f.modelo || "",
          estado: f.estado || "", departamento: f.departamento || "",
        })),
        cambios: ediciones.slice(0, MAX_CAMBIOS_VISTA).map((r) => ({
          fila: r.fila, serial: r.actual.serial, sn: r.actual.sn, cambios: r.cambios,
        })),
      };

      if (!confirmar) return res.json(resumen);

      if (validas.length === 0) {
        await client.query("ROLLBACK");
        return res.status(400).json({ ...resumen, error: resumen.conErrores
          ? "No hay filas válidas para guardar"
          : "Todos los equipos del archivo ya están al día: no hay nada que guardar" });
      }

      // Caches para crear cada marca/modelo/departamento una sola vez
      const marcas = new Map([...cat.marcas].map(([k, v]) => [k, v]));
      const deptos = new Map([...cat.deptos].map(([k, v]) => [k, v]));
      const modelos = new Map(cat.modelos);

      for (const { fila, actual, final } of validas) {
        if (final.marca && !final.marca_id) {
          final.marca_id = (await obtenerOCrear(client, marcas, normalizar(final.marca), {
            sql: "INSERT INTO marcas (nombre) VALUES ($1) RETURNING id, nombre",
            valores: [final.marca],
          })).id;
        }
        if (final.modelo && !final.modelo_id) {
          final.modelo_id = (await obtenerOCrear(client, modelos, `${final.marca_id}|${normalizar(final.modelo)}`, {
            sql: "INSERT INTO modelos (nombre, marca_id, tipo_id) VALUES ($1, $2, $3) RETURNING id, nombre, marca_id",
            valores: [final.modelo, final.marca_id, final.tipo_id],
          })).id;
        }
        if (final.departamento && !final.departamento_id) {
          final.departamento_id = (await obtenerOCrear(client, deptos, normalizar(final.departamento), {
            sql: "INSERT INTO departamentos (nombre) VALUES ($1) RETURNING id, nombre",
            valores: [final.departamento],
          })).id;
        }

        if (actual) {
          await actualizarEquipo(client, actual, final);
          await anotarEdicion(client, {
            equipoId: actual.id, usuarioId: req.user.id, estadoId: final.estado_id,
            texto: [`Actualizado desde Excel (fila ${fila})`, ...describirCambios(actual, final)].join("\n"),
          });
          continue;
        }

        const { rows: [nuevo] } = await client.query(
          `INSERT INTO equipos
             (serial, sn, estado_id, fecha_ingreso, tipo_id, marca_id, modelo_id,
              departamento_id, usuario_asignado, proveedor, observaciones, garantia_hasta)
           VALUES ($1,$2,$3,COALESCE($4::date, CURRENT_DATE),$5,$6,$7,$8,$9,$10,$11,$12)
           RETURNING id`,
          [final.serial, final.sn, final.estado_id, final.fecha_ingreso, final.tipo_id, final.marca_id,
           final.modelo_id, final.departamento_id, final.usuario_asignado, final.proveedor,
           final.observaciones, final.garantia_hasta]
        );

        await client.query(
          `INSERT INTO historial (equipo_id, usuario_id, accion, estado_final_id, comentario)
           VALUES ($1, $2, 'EQUIPO IMPORTADO', $3, $4)`,
          [nuevo.id, req.user.id, final.estado_id, `Importado desde Excel (fila ${fila})`]
        );
      }

      await client.query("COMMIT");
      const creados = Object.entries(resumen.nuevos)
        .filter(([, lista]) => lista.length > 0)
        .map(([catalogo, lista]) => `${catalogo} nuevos: ${lista.join(", ")}`);
      await registrarActividad(client, req, "Importó equipos desde Excel",
        [altas.length && `${altas.length} nuevos`, ediciones.length && `${ediciones.length} actualizados`, ...creados]
          .filter(Boolean).join(" · "));
      res.status(201).json({ ...resumen, importados: validas.length });
    } catch (err) {
      if (confirmar) await client.query("ROLLBACK").catch(() => {});
      console.error("❌ Error importando equipos:", err);
      res.status(500).json({ error: "No se pudo importar. No se guardó ningún cambio; intenta de nuevo." });
    } finally {
      client.release();
    }
  });

  return router;
}
