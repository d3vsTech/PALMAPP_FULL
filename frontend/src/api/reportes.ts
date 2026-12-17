/**
 * Reportes — descargas en Excel que arma el backend (API_REPORTES.md).
 *
 * El módulo se entrega por etapas: `GET reportes/resumen` dice **qué secciones
 * ya tienen descarga en el servidor** y con qué filtro. Lo que todavía no
 * aparece ahí lo sigue armando el navegador con los endpoints de cada módulo
 * (`app/lib/reportes/fuentes.ts`), así que la pantalla no pierde tarjetas
 * mientras el backend avanza, y cada sección se pasa al archivo del servidor
 * en cuanto el resumen la nombra, sin tocar el front.
 *
 * No hay permiso `reportes.*`: cada descarga exige el `.ver` de su módulo, y
 * el resumen ya dice, por tarjeta, si este usuario lo tiene.
 */
import { apiClient } from './client';

const BASE = '/v1/tenant/reportes';
const T = true;

export interface OpcionFiltroReporte {
  valor: string;
  etiqueta: string;
  /**
   * Parámetros extra que exige esta opción. Hoy solo lo trae `personalizado`
   * del filtro de período, que pide `fecha_desde` y `fecha_hasta`; mandar la
   * opción sin ellos es un 422 seguro.
   */
  requiere?: string[];
}

/**
 * El filtro que admite una descarga. `parametro` es el nombre del query param
 * (`estado`), no una etiqueta: el texto del selector lo pone la pantalla.
 */
export interface FiltroReporte {
  parametro: string;
  por_defecto: string;
  opciones: OpcionFiltroReporte[];
}

export interface ReporteDisponible {
  /** Identificador estable de la sección: `colaboradores`, `pagos`… */
  clave: string;
  titulo: string;
  /** Palabra del conteo: "7 colaboradores". */
  unidad: string;
  permiso: string;
  /** `false` si al usuario le falta `permiso`; entonces `total` es `null`. */
  disponible: boolean;
  /** No cambia con el filtro. */
  total: number | null;
  /** Endpoint de descarga, relativo a `/api/v1/tenant/`. */
  ruta: string;
  /**
   * Todos los filtros de la descarga, en orden. Préstamos trae dos, estado y
   * período. Puede faltar en respuestas viejas, por eso se lee con `filtrosDe`.
   */
  filtros?: FiltroReporte[];
  /** El primero de `filtros`. Lo manda el backend por compatibilidad. */
  filtro: FiltroReporte | null;
}

/** Los filtros de una sección, venga la respuesta con `filtros` o sin él. */
export function filtrosDe(reporte: ReporteDisponible): FiltroReporte[] {
  if (reporte.filtros?.length) return reporte.filtros;
  return reporte.filtro ? [reporte.filtro] : [];
}

/** Los valores por defecto de esos filtros, listos para el estado del front. */
export function valoresPorDefecto(reporte: ReporteDisponible): Record<string, string> {
  return Object.fromEntries(filtrosDe(reporte).map((f) => [f.parametro, f.por_defecto]));
}

/**
 * Una ruta del resumen a la que puede llamar `apiClient`.
 *
 * El backend la manda relativa a la base del tenant (`reportes/colaboradores`)
 * y el cliente espera `/v1/tenant/...`. Se normaliza aquí en vez de en cada
 * llamada, y se rechaza cualquier cosa que no sea una ruta del propio API:
 * la respuesta es dato, no una URL para seguir a ciegas.
 */
function rutaDelTenant(ruta: string): string | null {
  const limpia = ruta.trim().replace(/^\/+/, '');
  if (!/^[a-zA-Z0-9/_-]+$/.test(limpia)) return null;
  return limpia.startsWith('v1/') ? `/${limpia}` : `/v1/tenant/${limpia}`;
}

export const reportesApi = {
  /**
   * Las secciones con descarga en el servidor, en el orden de la pantalla.
   * Las que no vengan todavía no la tienen.
   */
  resumen: () =>
    apiClient.get<{ data: { reportes: ReporteDisponible[] } }>(`${BASE}/resumen`, T),

  /**
   * Pide el Excel de una sección con los filtros que haya elegido el usuario.
   * Devuelve el archivo y el nombre con el que el backend lo bautizó
   * (`Reporte-Colaboradores-2026-12-16.xlsx`). Los valores vacíos no se mandan.
   *
   * Un 403 o un 422 llegan como `ApiError` normal: el cliente manda siempre
   * `Accept: application/json`, así que el error viene en JSON y no como un
   * blob que haya que leer aparte.
   */
  /**
   * El ZIP con un Excel por sección que el usuario pueda ver, cada uno con el
   * historial completo: no admite filtros y los ignora si se mandan.
   *
   * Los arma todos en la misma petición, así que tarda bastante más que una
   * descarga suelta. Responde 403 si al usuario le falta el permiso de todas
   * las secciones, caso en el que el resumen tampoco trae ninguna disponible.
   */
  descargarTodo: () => apiClient.getArchivo(`${BASE}/todo`, T),

  descargar: (ruta: string, parametros: Record<string, string> = {}) => {
    const path = rutaDelTenant(ruta);
    if (!path) return Promise.reject(new Error(`Ruta de reporte no válida: ${ruta}`));
    const query = new URLSearchParams(
      Object.entries(parametros).filter(([, valor]) => valor !== ''),
    ).toString();
    return apiClient.getArchivo(query ? `${path}?${query}` : path, T);
  },
};
