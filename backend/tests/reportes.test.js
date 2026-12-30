import { test } from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { textoFecha, fechaParaExcel } from "../utils/fechas.js";
import generarPDF from "../utils/generarPDF.js";

test("fechas en día/mes/año y hora de Colombia", () => {
  assert.equal(textoFecha(new Date("2026-11-01T02:30:00Z")), "31/10/2026 21:30");
  assert.equal(textoFecha(new Date("2026-11-01T05:00:00Z")), "01/11/2026 00:00");
  assert.equal(textoFecha("2026-01-05"), "05/01/2026");
  assert.equal(textoFecha("Laptop"), "Laptop");
  assert.equal(textoFecha(null), null);
  assert.equal(fechaParaExcel(new Date("2026-11-01T02:30:00Z")).toISOString(), "2026-10-31T21:30:00.000Z");
});

const paginasDe = async (columnas, datos) => {
  const salida = new PassThrough();
  salida.setHeader = () => {};
  generarPDF(salida, "Prueba", columnas, datos);
  const trozos = [];
  for await (const t of salida) trozos.push(t);
  return Buffer.concat(trozos).toString("latin1").match(/\/Type \/Page\b/g).length;
};

test("PDF: las filas largas pasan de página y el pie no agrega hojas en blanco", async () => {
  const columnas = [{ header: "ID", key: "id" }, { header: "Acciones", key: "acciones" }];
  const filas = (n, texto) => Array.from({ length: n }, (_, id) => ({ id, acciones: texto }));

  assert.equal(await paginasDe(columnas, []), 1);
  assert.equal(await paginasDe(columnas, filas(3, "corto")), 1);
  assert.ok((await paginasDe(columnas, filas(10, "Se cambió la batería. ".repeat(40)))) > 1);
  assert.equal(await paginasDe(columnas, filas(1, "muy largo ".repeat(5000))), 1);
});
