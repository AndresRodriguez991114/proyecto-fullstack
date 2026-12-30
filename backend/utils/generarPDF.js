import PDFDocument from "pdfkit";
import { textoFecha } from "./fechas.js";

// Cuánto ancho recibe cada columna respecto a las demás
const PESOS = {
  id: 0.4, serial: 1, sn: 1, tipo: 0.7, marca: 0.85, modelo: 1, estado: 0.85, estado_final: 0.85,
  fecha: 0.85, fecha_ingreso: 0.85, usuario: 0.95, usuario_nombre: 1, departamento: 1.05,
  comentario: 1.35, acciones: 1.5, diagnostico: 1.5, observaciones: 1.5,
};

const RELLENO = 4; // espacio entre el texto y el borde de su celda
const ALTO_PIE = 24;

// La letra del PDF (Helvetica) solo trae caracteres occidentales: los demás
// saldrían como símbolos sin sentido
const textoCelda = (valor) =>
  String(textoFecha(valor) ?? "")
    .normalize("NFC")
    .replace(/→/g, "->")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    .replace(/[^\n\x20-\x7E\u00A0-\u00FF€‘’“”•–—…]/gu, "")
    .trim();

function generarPDF(res, titulo, columnas, datos) {
  const ancho = columnas.length > 6;
  const margen = ancho ? 30 : 40;
  const doc = new PDFDocument({
    margin: margen,
    size: "A4",
    layout: ancho ? "landscape" : "portrait",
    bufferPages: true, // para escribir "Página 1 de N" al final
  });

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename=${titulo.replace(/\s+/g, "_")}.pdf`);
  doc.pipe(res);

  const anchoTotal = doc.page.width - margen * 2;
  const limite = doc.page.height - margen - ALTO_PIE; // hasta aquí llegan las filas
  const letra = ancho ? 7 : 10;

  const pesos = columnas.map((c) => PESOS[c.key] ?? 1);
  const sumaPesos = pesos.reduce((a, b) => a + b, 0);
  const anchos = pesos.map((p) => (anchoTotal * p) / sumaPesos);

  const linea = (y, color) =>
    doc.strokeColor(color).lineWidth(0.5).moveTo(margen, y).lineTo(margen + anchoTotal, y).stroke();

  // Escribe una fila tan alta como su celda más larga
  const dibujarFila = (textos, y, alto, color) => {
    let x = margen;
    textos.forEach((texto, i) => {
      doc.fillColor(color).text(texto, x + RELLENO, y + RELLENO, {
        width: anchos[i] - RELLENO * 2,
        height: alto - RELLENO * 2 + 1,
        ellipsis: true,
      });
      x += anchos[i];
    });
  };

  const altoDe = (textos) =>
    Math.max(
      doc.currentLineHeight(),
      ...textos.map((t, i) => doc.heightOfString(t, { width: anchos[i] - RELLENO * 2 }))
    ) + RELLENO * 2;

  const letraTitulos = () => doc.font("Helvetica-Bold").fontSize(letra);
  const letraDatos = () => doc.font("Helvetica").fontSize(letra);

  // Encabezado de la tabla; se repite en cada página
  const titulos = columnas.map((c) => c.header);
  const dibujarTitulos = (y) => {
    letraTitulos();
    const alto = altoDe(titulos);
    doc.rect(margen, y, anchoTotal, alto).fill("#ede9fe");
    dibujarFila(titulos, y, alto, "#2e1065");
    letraDatos();
    return y + alto;
  };

  // Título y fecha
  doc.font("Helvetica-Bold").fontSize(18).fillColor("#000000").text(titulo, { align: "center" });
  doc.moveDown(0.3);
  doc.font("Helvetica").fontSize(10).fillColor("#555555")
    .text(`Generado: ${textoFecha(new Date())}  ·  Total de registros: ${datos.length}`, { align: "center" });
  doc.moveDown(1);

  let y = dibujarTitulos(doc.y);
  let inicioPagina = y;

  datos.forEach((fila, n) => {
    const textos = columnas.map((c) => textoCelda(fila[c.key]));
    let alto = altoDe(textos);

    // Si no cabe completa, pasa a la página siguiente
    if (y + alto > limite && y > inicioPagina) {
      doc.addPage();
      y = dibujarTitulos(margen);
      inicioPagina = y;
    }
    // Un texto más largo que una página entera se corta con "…"
    alto = Math.min(alto, limite - y);

    if (n % 2 === 1) doc.rect(margen, y, anchoTotal, alto).fill("#f7f7f9");
    dibujarFila(textos, y, alto, "#333333");
    y += alto;
    linea(y, "#dddddd");
  });

  if (datos.length === 0) {
    doc.fillColor("#666666").text("No hay registros para mostrar.", margen, y + 12, {
      width: anchoTotal, align: "center",
    });
  }

  // Pie de cada página. Sin margen inferior, para que pdfkit no agregue otra hoja
  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(8).fillColor("#888888").text(
      `Cloud + Inventory © ${new Date().getFullYear()}  ·  Página ${i + 1} de ${count}`,
      margen, doc.page.height - margen - 8,
      { width: anchoTotal, align: "center", lineBreak: false }
    );
  }

  doc.end();
}

export default generarPDF;
