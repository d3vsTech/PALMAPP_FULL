/**
 * Planillas sin aprobar el mismo día que otra ya aprobada (2026-12-01).
 *
 * Desde la planilla por predio, un día puede tener la planilla de la Finca A
 * aprobada y la de la Finca B en borrador. Ese día es laborable para toda la
 * empresa, pero la nómina solo ve el trabajo de las planillas aprobadas: a
 * quien solo aparece en la de B le sale una inasistencia que no existe.
 *
 * El aviso `PLANILLAS_SIN_APROBAR_EN_EL_RANGO` manda su desglose en `detalle`,
 * que en el tipo del preview es `unknown` porque cada código usa otra forma.
 * Acá se lee con una guarda, en un solo lugar.
 */
import type { DiaConPlanillaSinAprobar, PlanillaDelDiaEnBorrador } from '../../api/nomina';

/** Ruta del wizard de una planilla, desde su id. */
export function rutaPlanilla(operacionId: number): string {
  return `/operaciones/planilla/${operacionId}`;
}

function esDia(valor: unknown): valor is DiaConPlanillaSinAprobar {
  if (!valor || typeof valor !== 'object') return false;
  const d = valor as Record<string, unknown>;
  return typeof d.fecha === 'string' && typeof d.tipo === 'string';
}

/** Los días del aviso, ya validados. `[]` si el backend no manda el desglose. */
export function diasConPlanillaSinAprobar(detalle: unknown): DiaConPlanillaSinAprobar[] {
  if (!Array.isArray(detalle)) return [];
  return detalle.filter(esDia);
}

/**
 * Las planillas sin aprobar de los días **mixtos**, sin repetir.
 *
 * Son las que hay que aprobar: en un día que no tiene ninguna aprobada nadie
 * pierde nada, y ofrecer el botón ahí solo distrae.
 */
export function planillasPorAprobar(
  detalle: unknown,
  propias: PlanillaDelDiaEnBorrador[] = [],
): PlanillaDelDiaEnBorrador[] {
  const mixtos = diasConPlanillaSinAprobar(detalle)
    .filter((d) => d.tipo === 'MIXTO')
    .flatMap((d) => (d.en_borrador ?? []).map((p) => ({ ...p, fecha: p.fecha ?? d.fecha })));

  const vistas = new Set<number>();
  // Las del colaborador van primero: son las que lo dejaron como ausente.
  return [...propias, ...mixtos].filter((p) => {
    if (vistas.has(p.operacion_id)) return false;
    vistas.add(p.operacion_id);
    return true;
  });
}

/** Cómo se nombra el predio de una planilla cuando no tiene. */
export function nombrePredio(planilla: PlanillaDelDiaEnBorrador): string {
  return planilla.predio?.nombre ?? 'sin predio';
}
