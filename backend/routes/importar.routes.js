import express from "express";
import ExcelJS from "exceljs";
import { auth } from "../middleware/auth.js";
import { registrarActividad } from "../utils/actividad.js";

/* =============================================================
   📥 IMPORTAR EQUIPOS DESDE EXCEL
   GET  /api/importar/plantilla        → descarga la plantilla .xlsx
   POST /api/importar/equipos          → { archivo: <base64 xlsx>, confirmar }
        confirmar = false → solo revisa el archivo y devuelve el resumen
        confirmar = true  → guarda las filas válidas (las que tienen
                            errores se omiten) en una sola transacción
   ============================================================= */


const MAX_FILAS = 2000;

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

// Lee el primer libro del Excel y devuelve [{ fila, datos }]
const leerExcel = async (base64) => {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(Buffer.from(base64, "base64"));
  const hoja = libro.worksheets[0];
  if (!hoja) throw new Error("El archivo no tiene hojas");

  // Encabezados en la fila 1
  const mapa = {};
  hoja.getRow(1).eachCell((celda, col) => {
    const clave = ENCABEZADOS[normalizar(valorCelda(celda.value))];
    if (clave) mapa[col] = clave;
  });

  const claves = Object.values(mapa);
  if (!claves.includes("serial") || !claves.includes("sn")) {
    const err = new Error('No encontré las columnas "Serial" y "S/N" en la primera fila. Usa la plantilla.');
    err.esDelUsuario = true;
    throw err;
  }

  const filas = [];
  hoja.eachRow((row, numero) => {
    if (numero === 1) return;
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
  const [tipos, marcas, modelos, estados, deptos, usuarios, sns] = await Promise.all([
    db.query("SELECT id, nombre FROM tipos_de_equipos"),
    db.query("SELECT id, nombre FROM marcas"),
    db.query("SELECT id, nombre, marca_id FROM modelos"),
    db.query("SELECT id, nombre FROM estados"),
    db.query("SELECT id, nombre FROM departamentos"),
    db.query("SELECT id, email, activo FROM usuarios"),
    db.query("SELECT LOWER(TRIM(sn)) AS sn FROM equipos"),
  ]);
  const porNombre = (rows) => new Map(rows.map((r) => [normalizar(r.nombre), r]));
  return {
    tipos: porNombre(tipos.rows),
    marcas: porNombre(marcas.rows),
    modelos: new Map(modelos.rows.map((r) => [`${r.marca_id}|${normalizar(r.nombre)}`, r])),
    estados: porNombre(estados.rows),
    deptos: porNombre(deptos.rows),
    usuarios: new Map(usuarios.rows.map((r) => [r.email.toLowerCase(), r])),
    sns: new Set(sns.rows.map((r) => r.sn)),
  };
};

/* Revisa cada fila. Devuelve las filas con sus datos resueltos y errores,
   y la lista de marcas/modelos/departamentos que habría que crear. */
const revisarFilas = (filas, cat) => {
  const nuevos = { marcas: new Map(), modelos: new Map(), departamentos: new Map() };
  const snsArchivo = new Map(); // sn → primera fila donde aparece
  const estadoPorDefecto = cat.estados.get("activo");

  const revisadas = filas.map(({ fila, datos }) => {
    const errores = [];
    const serial = String(datos.serial || "").trim();
    const sn = String(datos.sn || "").trim();

    if (!serial) errores.push("Falta el serial");
    if (!sn) errores.push("Falta el S/N");

    if (sn) {
      const clave = sn.toLowerCase();
      if (cat.sns.has(clave)) errores.push(`El S/N "${sn}" ya está registrado`);
      else if (snsArchivo.has(clave)) errores.push(`S/N repetido (también en la fila ${snsArchivo.get(clave)})`);
      else snsArchivo.set(clave, fila);
    }

    const tipo = datos.tipo ? cat.tipos.get(normalizar(datos.tipo)) : null;
    if (datos.tipo && !tipo) errores.push(`El tipo "${datos.tipo}" no existe`);

    const estado = datos.estado ? cat.estados.get(normalizar(datos.estado)) : estadoPorDefecto;
    if (datos.estado && !estado) errores.push(`El estado "${datos.estado}" no existe`);
    if (!estado && !datos.estado) errores.push("Falta el estado");

    const marcaNombre = String(datos.marca || "").trim();
    const marca = marcaNombre ? cat.marcas.get(normalizar(marcaNombre)) : null;
    if (marcaNombre && !marca && !nuevos.marcas.has(normalizar(marcaNombre))) nuevos.marcas.set(normalizar(marcaNombre), marcaNombre);

    const modeloNombre = String(datos.modelo || "").trim();
    if (modeloNombre && !marcaNombre) errores.push("El modelo necesita una marca");
    let modelo = null;
    if (modeloNombre && marcaNombre) {
      modelo = marca ? cat.modelos.get(`${marca.id}|${normalizar(modeloNombre)}`) : null;
      const claveModelo = `${normalizar(marcaNombre)}|${normalizar(modeloNombre)}`;
      if (!modelo && !nuevos.modelos.has(claveModelo)) {
        nuevos.modelos.set(claveModelo, {
          nombre: modeloNombre, marca: marcaNombre, tipo_id: tipo?.id ?? null,
        });
      }
    }

    const deptoNombre = String(datos.departamento || "").trim();
    const depto = deptoNombre ? cat.deptos.get(normalizar(deptoNombre)) : null;
    if (deptoNombre && !depto && !nuevos.departamentos.has(normalizar(deptoNombre))) nuevos.departamentos.set(normalizar(deptoNombre), deptoNombre);

    const correo = String(datos.usuario || "").trim().toLowerCase();
    const usuario = correo ? cat.usuarios.get(correo) : null;
    if (correo && !usuario) errores.push(`No hay un usuario con el correo "${correo}"`);
    if (usuario && usuario.activo === false) errores.push(`El usuario "${correo}" está desactivado`);

    const fecha = datos.fecha_ingreso ? leerFecha(datos.fecha_ingreso) : null;
    if (fecha === undefined) errores.push(`Fecha no válida: "${datos.fecha_ingreso}" (usa dd/mm/aaaa)`);

    const garantia = datos.garantia_hasta ? leerFecha(datos.garantia_hasta) : null;
    if (garantia === undefined) errores.push(`Garantía no válida: "${datos.garantia_hasta}" (usa dd/mm/aaaa)`);

    return {
      fila,
      errores,
      serial,
      sn,
      tipo_id: tipo?.id ?? null,
      marcaNombre,
      modeloNombre,
      deptoNombre,
      estado_id: estado?.id ?? null,
      usuario_id: usuario?.id ?? null,
      fecha_ingreso: fecha || null,
      garantia_hasta: garantia || null,
      proveedor: String(datos.proveedor || "").trim() || null,
      observaciones: String(datos.observaciones || "").trim() || null,
      // Para la vista previa
      vista: {
        serial, sn,
        tipo: tipo?.nombre || datos.tipo || "",
        marca: marcaNombre,
        modelo: modeloNombre,
        estado: estado?.nombre || datos.estado || "",
        departamento: deptoNombre,
      },
    };
  });

  return { revisadas, nuevos };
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
        ["Estado (vacío = Activo)", lista(cat.estados)],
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
      const validas = revisadas.filter((r) => r.errores.length === 0);

      const resumen = {
        total: revisadas.length,
        validas: validas.length,
        conErrores: revisadas.length - validas.length,
        errores: revisadas
          .filter((r) => r.errores.length)
          .map((r) => ({ fila: r.fila, sn: r.sn, errores: r.errores })),
        nuevos: {
          marcas: [...nuevos.marcas.values()],
          modelos: [...nuevos.modelos.values()].map((m) => `${m.marca} ${m.nombre}`),
          departamentos: [...nuevos.departamentos.values()],
        },
        vista: validas.slice(0, 8).map((r) => r.vista),
      };

      if (!confirmar) return res.json(resumen);

      if (validas.length === 0) {
        await client.query("ROLLBACK");
        return res.status(400).json({ ...resumen, error: "No hay filas válidas para importar" });
      }

      // Caches para crear cada marca/modelo/departamento una sola vez
      const marcas = new Map([...cat.marcas].map(([k, v]) => [k, v]));
      const deptos = new Map([...cat.deptos].map(([k, v]) => [k, v]));
      const modelos = new Map(cat.modelos);

      for (const r of validas) {
        let marcaId = null;
        let modeloId = null;
        let deptoId = null;

        if (r.marcaNombre) {
          const marca = await obtenerOCrear(client, marcas, normalizar(r.marcaNombre), {
            sql: "INSERT INTO marcas (nombre) VALUES ($1) RETURNING id, nombre",
            valores: [r.marcaNombre],
          });
          marcaId = marca.id;
        }
        if (r.modeloNombre && marcaId) {
          const modelo = await obtenerOCrear(client, modelos, `${marcaId}|${normalizar(r.modeloNombre)}`, {
            sql: "INSERT INTO modelos (nombre, marca_id, tipo_id) VALUES ($1, $2, $3) RETURNING id, nombre, marca_id",
            valores: [r.modeloNombre, marcaId, r.tipo_id],
          });
          modeloId = modelo.id;
        }
        if (r.deptoNombre) {
          const depto = await obtenerOCrear(client, deptos, normalizar(r.deptoNombre), {
            sql: "INSERT INTO departamentos (nombre) VALUES ($1) RETURNING id, nombre",
            valores: [r.deptoNombre],
          });
          deptoId = depto.id;
        }

        const { rows: [nuevo] } = await client.query(
          `INSERT INTO equipos
             (serial, sn, estado_id, fecha_ingreso, tipo_id, marca_id, modelo_id,
              departamento_id, usuario_asignado, proveedor, observaciones, garantia_hasta)
           VALUES ($1,$2,$3,COALESCE($4::date, CURRENT_DATE),$5,$6,$7,$8,$9,$10,$11,$12)
           RETURNING id`,
          [r.serial, r.sn, r.estado_id, r.fecha_ingreso, r.tipo_id, marcaId, modeloId,
           deptoId, r.usuario_id, r.proveedor, r.observaciones, r.garantia_hasta]
        );

        await client.query(
          `INSERT INTO historial (equipo_id, usuario_id, accion, estado_final_id, comentario)
           VALUES ($1, $2, 'EQUIPO IMPORTADO', $3, $4)`,
          [nuevo.id, req.user.id, r.estado_id, `Importado desde Excel (fila ${r.fila})`]
        );
      }

      await client.query("COMMIT");
      const creados = Object.entries(resumen.nuevos)
        .filter(([, lista]) => lista.length > 0)
        .map(([catalogo, lista]) => `${catalogo} nuevos: ${lista.join(", ")}`);
      await registrarActividad(client, req, "Importó equipos desde Excel",
        [`${validas.length} equipos`, ...creados].join(" · "));
      res.status(201).json({ ...resumen, importados: validas.length });
    } catch (err) {
      if (confirmar) await client.query("ROLLBACK").catch(() => {});
      console.error("❌ Error importando equipos:", err);
      res.status(500).json({ error: "No se pudo importar. No se guardó ningún equipo; intenta de nuevo." });
    } finally {
      client.release();
    }
  });

  return router;
}
