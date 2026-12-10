/**
 * api/dashboard.ts
 * Dashboard Tenant — GET /api/v1/tenant/dashboard
 */
import { requestConToken } from './request';

function tkn() { return localStorage.getItem('palmapp_token'); }

function qs(p: Record<string, unknown>): string {
  const q = new URLSearchParams();
  Object.entries(p).forEach(([k, v]) => { if (v != null && v !== '') q.append(k, String(v)); });
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** Los cinco que admite el endpoint (API_DASHBOARD.md). */
export type PeriodoDashboard = 'semanal' | 'quincenal' | 'mensual' | 'anual' | 'personalizado';

/** La quincena del mes: `1` es del 1 al 15; `2`, del 16 al último día. */
export type QuincenaDashboard = 1 | 2;

/**
 * Parámetros de `GET /dashboard`.
 *
 * Mismo calendario que operaciones y viajes desde el 2026-11-03, pero ojo con
 * los nombres: aquí el rango a la medida va en `fecha_inicio` / `fecha_fin`,
 * no en `fecha_desde` / `fecha_hasta`. Las anclas son opcionales: sin ellas el
 * backend resuelve el período sobre hoy, y la que no aplica se ignora.
 */
export interface ParamsDashboard {
  periodo?: PeriodoDashboard;
  /** `YYYY-MM`. Fija el mes en `mensual` y `quincenal`. */
  mes?: string;
  /** Solo en `quincenal`. */
  quincena?: QuincenaDashboard;
  /** Solo en `anual`. */
  anio?: number;
  /** Los dos, y solo en `personalizado`. */
  fecha_inicio?: string;
  fecha_fin?: string;
  /**
   * 2026-12-01 (PR-P2) — Calcula el bloque `lluvias` solo con las planillas de
   * ese predio. **No afecta** a `indicadores`, `lotes` ni `viajes`.
   *
   * Desde que hay una planilla por predio, la lluvia de un día es el promedio
   * de los predios que la registraron: antes se sumaban las planillas y con
   * dos predios la lluvia salía duplicada.
   */
  predio_id?: number;
}

/**
 * 2026-12-10 — De dónde sale el `kg_promedio` de un lote. Es la misma
 * escalera con la que la nómina paga la cosecha: la báscula manda, sin
 * mediciones en el rango manda la última medición, y el valor inicial solo
 * cuando el lote nunca se ha pesado.
 *
 * Importa para el rótulo: hasta ahora la tarjeta decía "kg promedio en el
 * período" de todos los lotes, incluidos los que no tuvieron un solo viaje
 * pesado en el período.
 */
export type OrigenPromedioLote =
  | 'BASCULA'
  | 'PESO_CONFIRMADO'
  | 'ULTIMO_PROMEDIO_LOTE'
  | 'BASELINE'
  | null;

export interface LoteDashboard {
  id: number;
  codigo: string;
  nombre: string;
  kg_promedio: number;
  /** 2026-12-10 — `null` cuando `kg_promedio` es 0: el lote no tiene ningún dato. */
  origen?: OrigenPromedioLote;
  /** 2026-12-10 — Viajes homogéneos del rango detrás del promedio. > 0 solo con `BASCULA`. */
  mediciones?: number;
}

export interface DashboardData {
  periodo: { tipo: PeriodoDashboard; fecha_inicio: string; fecha_fin: string };
  indicadores: {
    produccion_total_kg: number;
    promedio_kg_gajo: number;
    /**
     * 2026-12-10 — La parte de la producción que ya pasó por báscula:
     * pesaje a mano más viajes FINALIZADOS.
     */
    produccion_pesada_kg?: number;
    /**
     * 2026-12-10 — La parte todavía sin pesar (cosecha sin viaje, o viaje
     * sin finalizar), valorada con el promedio del lote. Si es > 0 hay que
     * decirlo: la cifra de arriba no es toda báscula.
     */
    produccion_estimada_kg?: number;
  };
  lotes: LoteDashboard[];
  viajes: { id: number; remision: string; peso_viaje: number; fecha_viaje: string }[];
  lluvias: {
    semana_actual_mm: number;
    semana_anterior_mm: number;
    mes_actual_mm: number;
    promedio_mensual_historico_mm: number;
  };
}

export const dashboardApi = {
  get: (params: ParamsDashboard = {}) =>
    requestConToken<{ data: DashboardData }>(
      `/api/v1/tenant/dashboard${qs(params as Record<string, unknown>)}`,
      { method: 'GET' },
      tkn()
    ),
};