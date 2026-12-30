import React, { useRef, useState } from "react";
import { ArchiveRestore, ChevronRight, Loader2 } from "lucide-react";
import ConfirmModal from "../components/ConfirmModal";
import { useToast } from "../components/Notificaciones";
import api from "../api";

const NOMBRES = {
  equipos: "Equipos",
  historial: "Registros de historial",
  diademas: "Diademas",
  usuarios: "Usuarios",
  tipos: "Tipos",
  marcas: "Marcas",
  modelos: "Modelos",
  departamentos: "Departamentos",
};

/**
 * Restaurar una copia completa en dos pasos:
 *  1. Se elige el archivo → el servidor dice qué agregaría, sin guardar nada.
 *  2. Se confirma → lo agrega. Nunca cambia ni borra lo que ya existe.
 */
const RestaurarCompleta = () => {
  const toast = useToast();
  const inputRef = useRef(null);
  const [copia, setCopia] = useState(null);
  const [resumen, setResumen] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  const enviar = async (contenido, confirmar) => {
    // Una copia grande puede tardar más que una petición normal
    const { data } = await api.post(
      "/copia-completa/restaurar",
      { copia: contenido, confirmar },
      { timeout: 300000 }
    );
    return data.resumen;
  };

  const cerrar = () => {
    setCopia(null);
    setResumen(null);
  };

  const elegir = async (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;

    setOcupado(true);
    try {
      let contenido;
      try {
        contenido = JSON.parse(await archivo.text());
      } catch {
        toast.error("El archivo no es una copia válida (.json).");
        return;
      }
      const res = await enviar(contenido, false);
      if (Object.values(res).every((x) => x.nuevos === 0)) {
        toast.info("Todo lo que trae esta copia ya está en el sistema.", { titulo: "Nada por restaurar" });
        return;
      }
      setCopia(contenido);
      setResumen(res);
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.error || "No se pudo revisar la copia. No se cambió nada.");
    } finally {
      setOcupado(false);
    }
  };

  const restaurar = async () => {
    if (ocupado) return;
    setOcupado(true);
    try {
      const res = await enviar(copia, true);
      cerrar();
      toast.success(
        `Se agregaron ${res.equipos.nuevos} equipos y ${res.diademas.nuevos} diademas. Recarga la página para ver los cambios.` +
          (res.usuarios.nuevos > 0 ? " A los usuarios agregados hay que ponerles una contraseña nueva en Usuarios." : ""),
        { titulo: "Copia restaurada", duracion: 10000 }
      );
    } catch (err) {
      console.error(err);
      toast.error(
        err.response?.data?.error ||
          "No se recibió respuesta del servidor. Vuelve a elegir el archivo para ver si faltó algo."
      );
    } finally {
      setOcupado(false);
    }
  };

  return (
    <>
      <button className="config-shortcut" type="button" disabled={ocupado} onClick={() => inputRef.current?.click()}>
        <div className="config-shortcut-left">
          {ocupado ? <Loader2 size={20} className="girando" /> : <ArchiveRestore size={20} />}
          <span className="config-shortcut-texto">
            <strong>Restaurar copia completa</strong>
            <small>Agrega lo que falte; no cambia lo que ya existe</small>
          </span>
        </div>
        <ChevronRight size={18} />
      </button>

      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        aria-label="Archivo de copia completa"
        onChange={elegir}
        hidden
      />

      <ConfirmModal
        show={Boolean(resumen)}
        title="Restaurar copia completa"
        message={
          resumen && (
            <>
              Esto es lo que se va a agregar. Lo que ya existe queda como está.
              <table className="restaurar-tabla">
                <thead>
                  <tr><th>Datos</th><th>Se agregan</th><th>Se omiten</th></tr>
                </thead>
                <tbody>
                  {Object.entries(NOMBRES).map(([k, nombre]) => (
                    <tr key={k}>
                      <td>{nombre}</td>
                      <td><strong>{resumen[k].nuevos}</strong></td>
                      <td>{resumen[k].omitidos}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {resumen.usuarios.nuevos > 0 &&
                "Los usuarios agregados no podrán entrar hasta que les pongas una contraseña nueva."}
            </>
          )
        }
        confirmText={ocupado ? "Restaurando…" : "Restaurar"}
        onCancel={() => !ocupado && cerrar()}
        onConfirm={restaurar}
      />
    </>
  );
};

export default RestaurarCompleta;
