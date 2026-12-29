/**
 * Textos de la revisión del reconteo leído.
 *
 * Nada de lógica de negocio: solo cómo se lee en pantalla una cosecha, una
 * fecha o un número de la propuesta.
 */
import { num } from '../../../lib/formato';
import type { CosechaPropuesta, EstadoConteoDocumento } from '../../../../api/conteoDocumento';

/**
 * `2026-12-15` o `2026-12-15T05:00:00.000000Z` → `15/12/2026`.
 *
 * El backend manda la fecha de la planilla como medianoche local expresada en
 * UTC, así que se parten los 10 primeros caracteres en vez de construir un
 * `Date`: con zona horaria negativa el día se corre uno hacia atrás.
 */
export function fechaCorta(valor?: string | null): string {
  if (!valor) return '—';
  const [a, m, d] = valor.slice(0, 10).split('-');
  if (!a || !m || !d) return valor;
  return `${d}/${m}/${a}`;
}

/** Una cosecha en una línea, para los selectores y el resumen del renglón. */
export function resumenCosecha(c: CosechaPropuesta): string {
  const ubicacion = [c.lote, c.sublote].filter(Boolean).join(' › ') || 'Sin lote';
  const gente = (c.colaboradores ?? []).join(', ');
  const partes = [
    `${fechaCorta(c.fecha)} · ${ubicacion}`,
    `${num(c.gajos_pendientes)} gajos por despachar de ${num(c.gajos_reportados)}`,
  ];
  if (gente) partes.push(gente);
  if (!c.planilla_aprobada) partes.push('planilla en borrador');
  return partes.join(' · ');
}

/** Los colaboradores escritos a mano, sin los huecos que dejó la lectura. */
export function colaboradoresLeidos(valores?: Array<string | null> | string[] | null): string {
  const limpios = (valores ?? []).filter((v): v is string => typeof v === 'string' && v.trim() !== '');
  return limpios.length ? limpios.join(', ') : '—';
}

/** Lo que dice el papel en un renglón, en una línea. */
export function resumenLeido(leido: { fecha?: string | null; lote?: string | null; sublote?: string | null }): string {
  const ubicacion = [leido.lote, leido.sublote].filter(Boolean).join(' › ');
  return [leido.fecha || null, ubicacion || null].filter(Boolean).join(' · ') || '—';
}

/** Cómo se nombra cada estado de la lectura en pantalla. */
export const ESTADO_LECTURA: Record<EstadoConteoDocumento, string> = {
  PENDIENTE: 'En cola',
  PROCESANDO: 'Leyendo',
  COMPLETADO: 'Leída',
  REVISION_MANUAL: 'Leída en parte',
  FALLIDO: 'No se pudo leer',
  DESCARTADO: 'Descartada',
  CONFIRMADO: 'Aceptada',
};
