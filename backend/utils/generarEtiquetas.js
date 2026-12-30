import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { textoPDF } from "./textoPDF.js";

const COLUMNAS = 3;
const FILAS = 8;
const MARGEN = 28;
const LADO_QR = 74;

// Dibuja el QR como figuras (no como imagen): se imprime nítido a cualquier tamaño
const dibujarQR = (doc, texto, x, y, lado) => {
  const { modules } = QRCode.create(texto, { errorCorrectionLevel: "M" });
  const celda = lado / modules.size;
  for (let f = 0; f < modules.size; f++) {
    for (let c = 0; c < modules.size; c++) {
      if (modules.get(f, c)) doc.rect(x + c * celda, y + f * celda, celda + 0.05, celda + 0.05);
    }
  }
  doc.fill("#000000");
};

/* Hojas A4 con etiquetas para recortar y pegar en los equipos */
export default function generarEtiquetas(res, equipos, urlDe) {
  const doc = new PDFDocument({ size: "A4", margin: MARGEN, autoFirstPage: false });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", "attachment; filename=etiquetas_equipos.pdf");
  doc.pipe(res);

  equipos.forEach((e, i) => {
    const lugar = i % (COLUMNAS * FILAS);
    if (lugar === 0) doc.addPage();
    const ancho = (doc.page.width - MARGEN * 2) / COLUMNAS;
    const alto = (doc.page.height - MARGEN * 2) / FILAS;
    const x = MARGEN + (lugar % COLUMNAS) * ancho;
    const y = MARGEN + Math.floor(lugar / COLUMNAS) * alto;

    doc.lineWidth(0.4).strokeColor("#bbbbbb").dash(3, { space: 3 }).rect(x, y, ancho, alto).stroke().undash();
    dibujarQR(doc, urlDe(e), x + 8, y + (alto - LADO_QR) / 2, LADO_QR);

    const xTexto = x + LADO_QR + 16;
    const anchoTexto = ancho - LADO_QR - 22;
    let yTexto = y + (alto - LADO_QR) / 2 + 2;
    const renglon = (texto, letra, tam, maximo) => {
      const t = textoPDF(texto);
      if (!t) return;
      doc.font(letra).fontSize(tam).fillColor("#000000");
      const altoTexto = Math.min(doc.heightOfString(t, { width: anchoTexto }), maximo);
      doc.text(t, xTexto, yTexto, { width: anchoTexto, height: altoTexto + 1, ellipsis: true });
      yTexto += altoTexto + 3;
    };
    renglon(e.serial, "Helvetica-Bold", 11, 27);
    renglon(`S/N ${e.sn}`, "Helvetica", 7.5, 18);
    renglon([e.marca, e.modelo].filter(Boolean).join(" ") || e.tipo, "Helvetica", 7.5, 18);
  });

  doc.end();
}
