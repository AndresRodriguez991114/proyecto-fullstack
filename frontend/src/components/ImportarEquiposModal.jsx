import React, { useRef, useState } from "react";
import { Download, FileSpreadsheet, AlertTriangle, CheckCircle2, X } from "lucide-react";
import api from "../api";
import { useToast } from "./Notificaciones";
import "../Styles/ImportarEquipos.css";

const MAX_MB = 5;

// Lee un archivo y devuelve su contenido en base64 (sin el prefijo data:)
const leerBase64 = (archivo) =>
  new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(String(lector.result).split(",")[1] || "");
    lector.onerror = () => reject(lector.error);
    lector.readAsDataURL(archivo);
  });

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// "3 equipos nuevos y 2 equipos actualizados", según lo que haya
const textoResultado = ({ nuevosEquipos, actualizar, conErrores }) => {
  const partes = [];
  if (nuevosEquipos) partes.push(plural(nuevosEquipos, "equipo nuevo", "equipos nuevos"));
  if (actualizar) partes.push(plural(actualizar, "equipo actualizado", "equipos actualizados"));
  const omitidas = conErrores ? ` (se ${conErrores === 1 ? "omitió 1 fila" : `omitieron ${conErrores} filas`} con errores)` : "";
  return `${partes.join(" y ")}${omitidas}.`;
};

const textoBoton = ({ validas, nuevosEquipos, actualizar }) => {
  if (!validas) return "Nada que guardar";
  if (!actualizar) return `Importar ${plural(nuevosEquipos, "equipo", "equipos")}`;
  if (!nuevosEquipos) return `Actualizar ${plural(actualizar, "equipo", "equipos")}`;
  return `Importar ${nuevosEquipos} y actualizar ${actualizar}`;
};

/**
 * Importar equipos desde Excel en dos pasos:
 *  1. Se elige el archivo → el servidor lo revisa sin guardar nada.
 *  2. Se muestra el resumen (nuevos, cambios, errores, qué se creará) → confirmar.
 * Si el S/N ya existe, el equipo se actualiza con las celdas que vengan llenas.
 */
const ImportarEquiposModal = ({ onCerrar, onImportado }) => {
  const toast = useToast();
  const inputRef = useRef(null);
  const [archivo, setArchivo] = useState(null); // { nombre, base64 }
  const [resumen, setResumen] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");

  const descargarPlantilla = async () => {
    try {
      const res = await api.get("/importar/plantilla", { responseType: "blob" });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = "plantilla_equipos.xlsx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("No se pudo descargar la plantilla. Intenta de nuevo.");
    }
  };

  const enviar = (base64, confirmar) =>
    api.post("/importar/equipos", { archivo: base64, confirmar }, { timeout: confirmar ? 300000 : 60000 });

  const elegirArchivo = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = ""; // permite volver a elegir el mismo archivo
    if (!f) return;

    setError("");
    setResumen(null);
    setArchivo(null);

    if (!/\.xlsx$/i.test(f.name)) {
      setError("El archivo debe ser un Excel .xlsx (usa la plantilla).");
      return;
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      setError(`El archivo pesa más de ${MAX_MB} MB.`);
      return;
    }

    setCargando(true);
    try {
      const base64 = await leerBase64(f);
      const { data } = await enviar(base64, false);
      setArchivo({ nombre: f.name, base64 });
      setResumen(data);
    } catch (err) {
      setError(err.response?.data?.error || "No se pudo revisar el archivo. Intenta de nuevo.");
    } finally {
      setCargando(false);
    }
  };

  const importar = async () => {
    if (!archivo || cargando) return;
    setCargando(true);
    try {
      const { data } = await enviar(archivo.base64, true);
      toast.success(textoResultado(data), { titulo: "Importación lista" });
      onImportado();
      onCerrar();
    } catch (err) {
      setError(err.response?.data?.error || "No se pudo importar. Revisa la lista antes de intentarlo de nuevo.");
      if (err.response?.data?.total) setResumen(err.response.data);
    } finally {
      setCargando(false);
    }
  };

  const nuevos = resumen?.nuevos;
  const hayNuevos = nuevos && (nuevos.marcas.length || nuevos.modelos.length || nuevos.departamentos.length);

  return (
    <div className="equipos-overlay" onClick={cargando ? undefined : onCerrar}>
      <div
        className="equipos-modal importar-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="importar-titulo"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="importar-cabecera">
          <h2 id="importar-titulo">Importar o actualizar equipos desde Excel</h2>
          <button className="importar-cerrar" onClick={onCerrar} disabled={cargando} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        <ol className="importar-pasos">
          <li>
            Descarga la plantilla y llena la hoja <strong>Equipos</strong> (una fila por equipo).
            <button type="button" className="importar-link" onClick={descargarPlantilla}>
              <Download size={15} /> Descargar plantilla
            </button>
          </li>
          <li>Sube el archivo: antes de guardar verás qué se agrega y qué cambia.</li>
        </ol>
        <p className="importar-ayuda">
          Si el S/N ya existe, ese equipo se actualiza; las celdas vacías no borran nada. También
          puedes exportar el Excel desde Equipos, completarlo y subirlo aquí.
        </p>

        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          hidden
          onChange={elegirArchivo}
        />
        <button
          type="button"
          className="importar-zona"
          onClick={() => inputRef.current?.click()}
          disabled={cargando}
        >
          <FileSpreadsheet size={22} />
          <span>
            {cargando && !resumen
              ? "Revisando archivo…"
              : archivo
              ? `${archivo.nombre} · elegir otro`
              : "Elegir archivo .xlsx"}
          </span>
        </button>

        {error && <div className="form-error-box">{error}</div>}

        {resumen && (
          <div className="importar-resumen">
            <div className="importar-cifras">
              <div className="ok">
                <strong>{resumen.nuevosEquipos}</strong>
                <span>nuevos</span>
              </div>
              <div className="cambia">
                <strong>{resumen.actualizar}</strong>
                <span>a actualizar</span>
              </div>
              <div>
                <strong>{resumen.sinCambios}</strong>
                <span>sin cambios</span>
              </div>
              <div className={resumen.conErrores ? "mal" : ""}>
                <strong>{resumen.conErrores}</strong>
                <span>con errores</span>
              </div>
            </div>

            {hayNuevos ? (
              <div className="importar-nota">
                <CheckCircle2 size={16} />
                <div>
                  Se crearán automáticamente:
                  {nuevos.marcas.length > 0 && <div>Marcas: {nuevos.marcas.join(", ")}</div>}
                  {nuevos.modelos.length > 0 && <div>Modelos: {nuevos.modelos.join(", ")}</div>}
                  {nuevos.departamentos.length > 0 && (
                    <div>Departamentos: {nuevos.departamentos.join(", ")}</div>
                  )}
                </div>
              </div>
            ) : null}

            {resumen.errores.length > 0 && (
              <div className="importar-errores">
                <div className="importar-errores-titulo">
                  <AlertTriangle size={16} />
                  Estas filas no se guardarán (corrígelas y vuelve a subir el archivo si las necesitas):
                </div>
                <ul>
                  {resumen.errores.slice(0, 50).map((e) => (
                    <li key={e.fila}>
                      <strong>Fila {e.fila}</strong>
                      {e.sn ? ` (${e.sn})` : ""}: {e.errores.join("; ")}
                    </li>
                  ))}
                  {resumen.errores.length > 50 && (
                    <li>…y {resumen.errores.length - 50} filas más con errores.</li>
                  )}
                </ul>
              </div>
            )}

            {resumen.cambios.length > 0 && (
              <div className="importar-cambios">
                <h3>Equipos que se actualizarán</h3>
                <ul>
                  {resumen.cambios.map((c) => (
                    <li key={c.fila}>
                      <strong>{c.serial}</strong> <span className="importar-sn">{c.sn}</span>
                      {c.cambios.map((texto) => (
                        <div key={texto}>{texto}</div>
                      ))}
                    </li>
                  ))}
                </ul>
                {resumen.actualizar > resumen.cambios.length && (
                  <p className="importar-mas">Y {resumen.actualizar - resumen.cambios.length} más…</p>
                )}
              </div>
            )}

            {resumen.vista.length > 0 && (
              <div className="importar-vista">
                <h3>Equipos nuevos</h3>
                <table>
                  <thead>
                    <tr>
                      <th>Serial</th>
                      <th>S/N</th>
                      <th>Tipo</th>
                      <th>Marca / Modelo</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resumen.vista.map((f) => (
                      <tr key={f.sn}>
                        <td>{f.serial}</td>
                        <td>{f.sn}</td>
                        <td>{f.tipo}</td>
                        <td>{[f.marca, f.modelo].filter(Boolean).join(" ")}</td>
                        <td>{f.estado}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {resumen.nuevosEquipos > resumen.vista.length && (
                  <p className="importar-mas">Y {resumen.nuevosEquipos - resumen.vista.length} más…</p>
                )}
              </div>
            )}
          </div>
        )}

        <button
          className="equipos-btn-save"
          onClick={importar}
          disabled={!resumen || resumen.validas === 0 || cargando}
        >
          {cargando && resumen
            ? "Guardando…"
            : resumen
            ? textoBoton(resumen)
            : "Importar"}
        </button>
        <button className="equipos-btn-close" onClick={onCerrar} disabled={cargando}>
          Cancelar
        </button>
      </div>
    </div>
  );
};

export default ImportarEquiposModal;
