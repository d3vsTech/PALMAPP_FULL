/**
 * Estado de la pantalla de revisión del reconteo leído.
 *
 * Concentra lo que la pantalla no debería cargar: la consulta de avance, las
 * correcciones del operador, qué alertas marcó como revisadas y el ida y
 * vuelta con `revisar`, que es quien recalcula las alertas. El front **no**
 * calcula ninguna: le pregunta al backend en cada cambio.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  conteoDocumentoApi, ESTADOS_EN_CURSO, ESTADOS_REVISABLES,
  type ConteoDocumento, type DetalleRevision, type FilaPropuesta, type PropuestaConteo,
} from '../../../../api/conteoDocumento';
import { claveFila, llavesPorConfirmar } from './alertas';

/** Cada 2,5 s mientras la IA lee: la lectura suele tardar menos de un minuto. */
const INTERVALO_CONSULTA_MS = 2500;

/** Espera antes de pedir el recálculo, para no llamar en cada tecla. */
const ESPERA_REVISION_MS = 600;

/**
 * Lo que el operador cambió en un renglón. `undefined` en un campo significa
 * "no lo he tocado": se conserva lo que propuso el sistema.
 */
export interface EdicionFila {
  cosechaId?: number;
  gajos?: string;
  peso?: string;
  incluida?: boolean;
}

export type Ediciones = Record<string, EdicionFila>;

/** Lo que muestra cada campo del renglón: la corrección, o lo propuesto. */
export function valorGajos(fila: FilaPropuesta, edicion?: EdicionFila): string {
  if (edicion?.gajos !== undefined) return edicion.gajos;
  return fila.gajos_en_viaje == null ? '' : String(fila.gajos_en_viaje);
}

export function valorPeso(fila: FilaPropuesta, edicion?: EdicionFila): string {
  if (edicion?.peso !== undefined) return edicion.peso;
  return fila.peso == null ? '' : String(fila.peso);
}

export function estaIncluida(fila: FilaPropuesta, edicion?: EdicionFila): boolean {
  return edicion?.incluida ?? fila.incluida;
}

export function cosechaElegida(fila: FilaPropuesta, edicion?: EdicionFila): number | null {
  return edicion?.cosechaId ?? fila.cosecha?.id ?? null;
}

function aNumero(texto: string): number | null {
  const limpio = texto.trim().replace(',', '.');
  if (limpio === '') return null;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : null;
}

/**
 * Los renglones que se quieren guardar, con la forma que pide `revisar`.
 *
 * `cosecha_id` y `gajos_en_viaje` van en `null` cuando no se tocaron, que es
 * como se le dice al backend "deja lo que propusiste". `peso` viaja siempre:
 * si la llave se omite, el backend vuelve a proponer el peso leído, así que
 * un campo que el operador borró tiene que llegar como `null` explícito.
 */
export function detallesParaRevisar(propuesta: PropuestaConteo, ediciones: Ediciones): DetalleRevision[] {
  return propuesta.filas
    .filter((f) => estaIncluida(f, ediciones[claveFila(f.hoja, f.n)]))
    .map((f) => {
      const e = ediciones[claveFila(f.hoja, f.n)];
      return {
        hoja: f.hoja,
        n: f.n,
        cosecha_id: e?.cosechaId ?? null,
        gajos_en_viaje: e?.gajos !== undefined ? aNumero(e.gajos) : null,
        peso: aNumero(valorPeso(f, e)),
      };
    });
}

/** Igual, pero con los valores resueltos: al confirmar los dos son obligatorios. */
export function detallesParaConfirmar(propuesta: PropuestaConteo, ediciones: Ediciones) {
  const filas = propuesta.filas.filter((f) => estaIncluida(f, ediciones[claveFila(f.hoja, f.n)]));
  const detalles = filas.flatMap((f) => {
    const e = ediciones[claveFila(f.hoja, f.n)];
    const cosechaId = cosechaElegida(f, e);
    const gajos = aNumero(valorGajos(f, e));
    if (cosechaId == null || gajos == null) return [];
    return [{ hoja: f.hoja, n: f.n, cosecha_id: cosechaId, gajos_en_viaje: gajos, peso: aNumero(valorPeso(f, e)) }];
  });
  return { detalles, incompletos: filas.length - detalles.length };
}

interface Estado {
  documento: ConteoDocumento | null;
  propuesta: PropuestaConteo | null;
  cargando: boolean;
  error: string | null;
}

export function useRevisionConteo(viajeId: number, docId: number) {
  const [{ documento, propuesta, cargando, error }, setEstado] = useState<Estado>({
    documento: null, propuesta: null, cargando: true, error: null,
  });
  const [ediciones, setEdiciones] = useState<Ediciones>({});
  const [aceptadas, setAceptadas] = useState<Set<string>>(new Set());
  const [revisando, setRevisando] = useState(false);

  const edicionesRef = useRef<Ediciones>({});
  const propuestaRef = useRef<PropuestaConteo | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Descarta la respuesta de un `revisar` que quedó atrás por otro más nuevo. */
  const secuencia = useRef(0);

  edicionesRef.current = ediciones;
  propuestaRef.current = propuesta;

  const aplicarPropuesta = useCallback((nueva: PropuestaConteo) => {
    setEstado((p) => ({ ...p, propuesta: nueva }));
    // Una alerta que desaparece y vuelve arranca desmarcada: lo que se revisó
    // fue la alerta de antes, no la nueva.
    const vigentes = new Set(llavesPorConfirmar(nueva));
    setAceptadas((prev) => {
      const quedan = [...prev].filter((k) => vigentes.has(k));
      return quedan.length === prev.size ? prev : new Set(quedan);
    });
  }, []);

  // ── Consulta de avance ────────────────────────────────────────────────────
  useEffect(() => {
    let vigente = true;
    let espera: ReturnType<typeof setTimeout> | null = null;

    const consultar = async () => {
      try {
        const { data } = await conteoDocumentoApi.obtener(viajeId, docId);
        if (!vigente) return;
        setEstado({ documento: data, propuesta: data.propuesta ?? null, cargando: false, error: null });
        if (data.propuesta) aplicarPropuesta(data.propuesta);
        if (ESTADOS_EN_CURSO.includes(data.estado)) {
          espera = setTimeout(consultar, INTERVALO_CONSULTA_MS);
        }
      } catch (e: unknown) {
        if (!vigente) return;
        const err = (e ?? {}) as { message?: string };
        setEstado((p) => ({ ...p, cargando: false, error: err.message || 'No se pudo cargar la lectura' }));
      }
    };

    setEstado((p) => ({ ...p, cargando: true, error: null }));
    void consultar();

    return () => {
      vigente = false;
      if (espera) clearTimeout(espera);
    };
  }, [viajeId, docId, aplicarPropuesta]);

  useEffect(() => () => { if (temporizador.current) clearTimeout(temporizador.current); }, []);

  // ── Recálculo tras cada corrección ────────────────────────────────────────
  const revisarAhora = useCallback(async () => {
    const actual = propuestaRef.current;
    if (!actual) return;
    const mio = ++secuencia.current;
    setRevisando(true);
    try {
      const { data } = await conteoDocumentoApi.revisar(
        viajeId, docId, detallesParaRevisar(actual, edicionesRef.current),
      );
      if (mio === secuencia.current) aplicarPropuesta(data.propuesta);
    } catch (e: unknown) {
      if (mio !== secuencia.current) return;
      const err = (e ?? {}) as { message?: string };
      setEstado((p) => ({ ...p, error: err.message || 'No se pudo recalcular la propuesta' }));
    } finally {
      if (mio === secuencia.current) setRevisando(false);
    }
  }, [viajeId, docId, aplicarPropuesta]);

  const programarRevision = useCallback(() => {
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => { void revisarAhora(); }, ESPERA_REVISION_MS);
  }, [revisarAhora]);

  const editarFila = useCallback((hoja: number, n: number, cambio: EdicionFila) => {
    const clave = claveFila(hoja, n);
    setEdiciones((prev) => ({ ...prev, [clave]: { ...prev[clave], ...cambio } }));
    programarRevision();
  }, [programarRevision]);

  const marcarAlerta = useCallback((llave: string, marcada: boolean) => {
    setAceptadas((prev) => {
      const copia = new Set(prev);
      if (marcada) copia.add(llave); else copia.delete(llave);
      return copia;
    });
  }, []);

  /** Tras reemparejar: el documento vuelve a `PROCESANDO` y hay que consultar. */
  const recargar = useCallback(async () => {
    setEstado((p) => ({ ...p, cargando: true }));
    try {
      const { data } = await conteoDocumentoApi.obtener(viajeId, docId);
      setEstado({ documento: data, propuesta: data.propuesta ?? null, cargando: false, error: null });
      if (data.propuesta) aplicarPropuesta(data.propuesta);
    } catch (e: unknown) {
      const err = (e ?? {}) as { message?: string };
      setEstado((p) => ({ ...p, cargando: false, error: err.message || 'No se pudo cargar la lectura' }));
    }
  }, [viajeId, docId, aplicarPropuesta]);

  const porConfirmar = propuesta ? llavesPorConfirmar(propuesta) : [];
  const faltanRevisar = porConfirmar.filter((k) => !aceptadas.has(k)).length;

  return {
    documento,
    propuesta,
    cargando,
    error,
    revisando,
    ediciones,
    aceptadas,
    faltanRevisar,
    /** Hay propuesta sobre la que trabajar. */
    revisable: !!documento && ESTADOS_REVISABLES.includes(documento.estado) && !!propuesta,
    enCurso: !!documento && ESTADOS_EN_CURSO.includes(documento.estado),
    editarFila,
    marcarAlerta,
    revisarAhora,
    recargar,
    aplicarPropuesta,
  };
}
