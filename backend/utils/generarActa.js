import PDFDocument from "pdfkit";
import { textoFecha, hoy } from "./fechas.js";
import { textoPDF } from "./textoPDF.js";

const MARGEN = 50;

/* Acta de entrega de un equipo, para imprimir y firmar */
export default function generarActa(res, equipo, entregadoPor) {
  const doc = new PDFDocument({ size: "A4", margin: MARGEN });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename=acta_entrega_${equipo.id}.pdf`);
  doc.pipe(res);

  const ancho = doc.page.width - MARGEN * 2;

  doc.font("Helvetica-Bold").fontSize(18).text("Acta de entrega de equipo", { align: "center" });
  doc.moveDown(0.3).font("Helvetica").fontSize(10).fillColor("#555555")
    .text(`Fecha: ${textoFecha(hoy())}  ·  Equipo n.º ${equipo.id}`, { align: "center" });
  doc.moveDown(1.5);

  const seccion = (titulo) => {
    doc.font("Helvetica-Bold").fontSize(12).fillColor("#2e1065").text(titulo, MARGEN, doc.y, { width: ancho });
    doc.moveDown(0.4);
  };

  const dato = (etiqueta, valor) => {
    const y = doc.y;
    const texto = textoPDF(valor) || "—";
    const anchoValor = ancho - 160;
    doc.font("Helvetica").fontSize(10);
    const alto = Math.max(doc.heightOfString(texto, { width: anchoValor }), 12) + 8;
    doc.font("Helvetica-Bold").fillColor("#333333").text(etiqueta, MARGEN + 6, y + 4, { width: 145 });
    doc.font("Helvetica").text(texto, MARGEN + 160, y + 4, { width: anchoValor });
    doc.strokeColor("#dddddd").lineWidth(0.5)
      .moveTo(MARGEN, y + alto).lineTo(MARGEN + ancho, y + alto).stroke();
    doc.y = y + alto;
  };

  seccion("Datos del equipo");
  dato("Serial", equipo.serial);
  dato("S/N", equipo.sn);
  dato("Tipo", equipo.tipo);
  dato("Marca y modelo", [equipo.marca, equipo.modelo].filter(Boolean).join(" "));
  if (equipo.garantia_hasta) dato("Garantía hasta", equipo.garantia_hasta);
  // Un texto enorme empujaría las firmas a otra hoja
  const notas = textoPDF(equipo.observaciones);
  dato("Observaciones", notas.length > 600 ? `${notas.slice(0, 600)}…` : notas);
  doc.moveDown(1.2);

  seccion("Se entrega a");
  dato("Nombre", equipo.usuario);
  dato("Correo", equipo.usuario_email);
  dato("Departamento", equipo.departamento);
  doc.moveDown(1.2);

  seccion("Accesorios entregados (cargador, maletín, mouse…)");
  doc.strokeColor("#999999").lineWidth(0.5);
  for (let i = 0; i < 2; i++) {
    doc.y += 20;
    doc.moveTo(MARGEN, doc.y).lineTo(MARGEN + ancho, doc.y).stroke();
  }
  doc.y += 18;

  doc.font("Helvetica").fontSize(10).fillColor("#333333").text(
    "Quien recibe confirma que el equipo se le entrega con los datos y en el estado descritos, " +
    "y se compromete a cuidarlo, usarlo para sus funciones y devolverlo cuando se le solicite.",
    MARGEN, doc.y, { width: ancho, align: "justify" }
  );

  // Firmas: juntas en la misma hoja
  if (doc.y + 120 > doc.page.height - MARGEN) doc.addPage();
  const y = doc.y + 65;
  const anchoFirma = (ancho - 40) / 2;
  [["Entrega", entregadoPor], ["Recibe", equipo.usuario]].forEach(([rol, nombre], i) => {
    const x = MARGEN + i * (anchoFirma + 40);
    doc.strokeColor("#333333").lineWidth(0.8).moveTo(x, y).lineTo(x + anchoFirma, y).stroke();
    doc.font("Helvetica-Bold").fontSize(10).text(rol, x, y + 6, { width: anchoFirma });
    doc.font("Helvetica").text(`Nombre: ${textoPDF(nombre)}`, x, y + 20, { width: anchoFirma, height: 12, ellipsis: true });
    doc.text("Documento:", x, y + 34, { width: anchoFirma });
  });

  doc.end();
}
