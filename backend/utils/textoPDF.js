import { textoFecha } from "./fechas.js";

// La letra del PDF (Helvetica) solo trae caracteres occidentales: los demás
// saldrían como símbolos sin sentido
export const textoPDF = (valor) =>
  String(textoFecha(valor) ?? "")
    .normalize("NFC")
    .replace(/→/g, "->")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    .replace(/[^\n\x20-\x7E\u00A0-\u00FF€‘’“”•–—…]/gu, "")
    .trim();
