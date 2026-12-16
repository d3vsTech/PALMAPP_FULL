import type { LucideIcon } from 'lucide-react';

/**
 * Qué puede llevar una celda y cómo se formatea en el Excel.
 *
 * Es el contrato entre las fuentes de datos (`fuentes.ts`, que leen la API) y
 * el motor del archivo (`excel.ts`). Las fuentes no saben de colores ni de
 * anchos, y el motor no sabe de nóminas ni de viajes.
 */
export type TipoColumna = 'texto' | 'numero' | 'pesos' | 'fecha';

export type Celda = string | number | Date | null;

export interface Columna {
  titulo: string;
  tipo?: TipoColumna;
  /** Ancho en caracteres. El motor nunca baja de 15. */
  ancho?: number;
}

/** Una pestaña del Excel. Un reporte puede producir varias. */
export interface Hoja {
  nombre: string;
  columnas: Columna[];
  filas: Celda[][];
}

export interface OpcionFiltro {
  valor: string;
  etiqueta: string;
}

/** Un rango de fechas `AAAA-MM-DD`, ambos extremos incluidos. */
export interface RangoFechas {
  desde: string;
  hasta: string;
}

/**
 * Un reporte es una tarjeta de la pantalla: dice qué descarga, con qué filtro
 * y de dónde salen las filas.
 *
 * `contar` y `hojas` son asíncronos porque todo sale de la API: `contar`
 * alimenta el "7 colaboradores" de la tarjeta con una petición liviana, y
 * `hojas` solo se llama al pulsar Descargar.
 */
export interface Reporte {
  id: string;
  nombre: string;
  descripcion: string;
  icono: LucideIcon;
  /** Palabra para el conteo: `['colaborador', 'colaboradores']`. */
  unidad: [singular: string, plural: string];
  /**
   * Permiso que exige el módulo del que salen los datos. La tarjeta no se
   * pinta sin él: pedir el Excel terminaría en un 403 del backend. Sin
   * permiso declarado, la tarjeta se le muestra a todo el que entre, igual
   * que los ítems del menú que tampoco lo piden.
   */
  permiso?: string;
  filtro?: { etiqueta: string; opciones: OpcionFiltro[] };
  /**
   * Cuántos registros trae hoy el filtro elegido.
   *
   * `rango` solo llega en los reportes de período cuando el usuario eligió
   * fechas personalizadas. `params` son todos los filtros del backend tal
   * como van en la descarga, para las tarjetas con más de un selector.
   */
  contar: (
    filtro: string,
    rango?: RangoFechas | null,
    params?: Record<string, string>,
  ) => Promise<number>;
  /** Las hojas del archivo. Solo se llama al descargar. */
  hojas: (
    filtro: string,
    rango?: RangoFechas | null,
    params?: Record<string, string>,
  ) => Promise<Hoja[]>;
}
