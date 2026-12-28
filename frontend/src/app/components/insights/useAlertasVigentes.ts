/**
 * Las alertas vigentes del análisis, para la campanita de la barra superior.
 *
 * Son las `ACTIVA` del último análisis de toda la finca, sin importar el
 * período con que se generó (API_INSIGHTS §2.6). No cambian al mover el
 * selector del panel de inicio.
 *
 * El número se pide al cargar la aplicación; la lista solo cuando se abre la
 * campanita. No hace falta refrescar por tiempo: las alertas cambian al
 * regenerar el análisis y al resolver o descartar una, y de eso avisa
 * `EVT_ALERTAS_CAMBIARON`.
 *
 * El contador lo miran dos sitios a la vez, la campanita y el panel de
 * inicio, así que vive en un almacén del módulo: una sola petición para los
 * dos, y los dos ven lo mismo después de descartar una alerta.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  insightsApi,
  type AlertaVigente, type InsightDeAlertas, type ResumenAlertas,
} from '../../../api/insights';
import { EVT_ALERTAS_CAMBIARON } from '../layout/shellState';

/** Tope del backend para `limit`. Se piden todas de una: nunca son muchas. */
const TOPE = 50;

interface EstadoResumen {
  resumen: ResumenAlertas | null;
  /** Quien no tenga `alertas.ver` recibe 403: la campanita se oculta. */
  sinAcceso: boolean;
}

let estado: EstadoResumen = { resumen: null, sinAcceso: false };
const oyentes = new Set<() => void>();

function publicar(nuevo: EstadoResumen) {
  estado = nuevo;
  oyentes.forEach((avisar) => avisar());
}

/** Vuelve a contar las alertas vigentes. Un fallo deja el contador como está. */
export function recargarResumenAlertas() {
  insightsApi
    .resumenAlertas()
    .then((resumen) => publicar({ resumen, sinAcceso: false }))
    .catch((err: unknown) => {
      const status = (err as { status?: number })?.status;
      if (status === 403 || status === 404) publicar({ resumen: null, sinAcceso: true });
      else console.warn('[alertas] no se pudo contar las alertas:', status ?? err);
    });
}

function suscribir(avisar: () => void) {
  if (oyentes.size === 0) window.addEventListener(EVT_ALERTAS_CAMBIARON, recargarResumenAlertas);
  oyentes.add(avisar);
  return () => {
    oyentes.delete(avisar);
    if (oyentes.size === 0) window.removeEventListener(EVT_ALERTAS_CAMBIARON, recargarResumenAlertas);
  };
}

/** Cuántas alertas vigentes hay, por severidad y en total. */
export function useResumenAlertas(): EstadoResumen {
  const actual = useSyncExternalStore(suscribir, () => estado);

  useEffect(() => {
    if (estado.resumen === null && !estado.sinAcceso) recargarResumenAlertas();
  }, []);

  return actual;
}

export interface AlertasVigentes extends EstadoResumen {
  alertas: AlertaVigente[];
  insight: InsightDeAlertas | null;
  cargandoLista: boolean;
  errorLista: string | null;
  cargarLista: () => void;
  descartar: (id: number) => Promise<void>;
}

/** La lista completa, para quien la pinta. Incluye el contador compartido. */
export function useAlertasVigentes(): AlertasVigentes {
  const { resumen, sinAcceso } = useResumenAlertas();
  const [alertas, setAlertas] = useState<AlertaVigente[]>([]);
  const [insight, setInsight] = useState<InsightDeAlertas | null>(null);
  const [cargandoLista, setCargandoLista] = useState(false);
  const [errorLista, setErrorLista] = useState<string | null>(null);

  const cargarLista = useCallback(() => {
    setCargandoLista(true);
    setErrorLista(null);
    insightsApi
      .alertasVigentes({ limit: TOPE })
      .then((r) => {
        setAlertas(r.data ?? []);
        setInsight(r.insight);
        publicar({ resumen: r.resumen, sinAcceso: false });
      })
      .catch((err: unknown) => {
        setErrorLista((err as Error)?.message ?? 'No se pudieron cargar las alertas.');
      })
      .finally(() => setCargandoLista(false));
  }, []);

  /** Sale de la lista al instante; el contador se vuelve a pedir al servidor. */
  const descartar = useCallback(async (id: number) => {
    await insightsApi.marcarAlerta(id, 'DESCARTADA');
    setAlertas((prev) => prev.filter((a) => a.id !== id));
    recargarResumenAlertas();
  }, []);

  /** La fecha del análisis llega con el contador hasta que se pide la lista. */
  const insightMostrado = insight ?? resumen?.insight ?? null;

  return {
    resumen, sinAcceso, alertas, insight: insightMostrado,
    cargandoLista, errorLista, cargarLista, descartar,
  };
}
