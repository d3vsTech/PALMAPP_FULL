import type { JornalUnicoItem, JornalUnicoResumen } from '../../../api/nomina';

/**
 * Lecturas del bloque `jornal_unico_diario` del preview y del resumen de
 * trabajo.
 *
 * Hasta 2026-12-20 el bloque contaba solo jornales. Desde la cosecha por
 * jornal cuenta además las tarjetas de cosecha que no suman, en campos
 * aparte, y los cuatro originales siguen siendo solo de jornales. Mirar
 * `jornales_absorbidos` a secas esconde el caso en que lo único que no suma
 * es una segunda cosecha del mismo día.
 *
 * Los campos nuevos son opcionales: un backend anterior al despliegue no los
 * manda y cada helper cae al valor viejo, que entonces es el correcto.
 */

/** Jornales y tarjetas de cosecha que no suman. */
export function absorbidosDelBloque(bloque: JornalUnicoResumen): number {
  return bloque.total_absorbidos ?? bloque.jornales_absorbidos;
}

/** Lo que no se suma, entre jornales y cosecha. */
export function valorAbsorbidoDelBloque(bloque: JornalUnicoResumen): number {
  return Number(bloque.valor_absorbido_total ?? bloque.valor_absorbido ?? 0);
}

/**
 * Clave de lista de un ítem del detalle. Un ítem trae `jornal_id` o
 * `cosecha_cuadrilla_id`, nunca los dos, así que el id solo no distingue un
 * jornal de una cosecha ni sirve de clave cuando llega en `null`.
 */
export function claveItemJornalUnico(item: JornalUnicoItem): string {
  const id = item.cosecha_cuadrilla_id ?? item.jornal_id ?? 0;
  return `${item.origen ?? 'JORNAL'}-${id}`;
}
