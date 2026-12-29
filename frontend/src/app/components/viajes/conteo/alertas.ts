/**
 * Reglas de presentación de las alertas del reconteo leído (§5).
 *
 * El front no calcula ninguna alerta: las pide con `revisar` y solo decide
 * cómo se ven y cuáles exigen la casilla "Revisado".
 */
import type { AlertaConteo, PropuestaConteo, SeveridadAlerta, TipoEmparejamiento } from '../../../../api/conteoDocumento';

/** Clases del recuadro de cada alerta según su severidad. */
export const CLASES_SEVERIDAD: Record<SeveridadAlerta, string> = {
  BLOQUEA: 'border-destructive/30 bg-destructive-soft text-foreground',
  REQUIERE_CONFIRMACION: 'border-warning/30 bg-warning-soft text-foreground',
  INFORMATIVA: 'border-border bg-muted text-muted-foreground',
};

/** Color del icono, para que la severidad se lea sin abrir el texto. */
export const CLASES_ICONO: Record<SeveridadAlerta, string> = {
  BLOQUEA: 'text-destructive',
  REQUIERE_CONFIRMACION: 'text-warning',
  INFORMATIVA: 'text-muted-foreground',
};

/** De más grave a menos: lo que bloquea se lee primero. */
const ORDEN: Record<SeveridadAlerta, number> = {
  BLOQUEA: 0,
  REQUIERE_CONFIRMACION: 1,
  INFORMATIVA: 2,
};

export function ordenarAlertas(alertas: AlertaConteo[] = []): AlertaConteo[] {
  return [...alertas].sort((a, b) => ORDEN[a.severidad] - ORDEN[b.severidad]);
}

/**
 * Todas las alertas de la propuesta, en los tres lugares donde viven:
 * por renglón, de la hoja y del viaje. Las tres cuentan para habilitar el
 * botón de aceptar.
 */
export function todasLasAlertas(propuesta: PropuestaConteo): AlertaConteo[] {
  return [
    ...(propuesta.viaje.alertas ?? []),
    ...(propuesta.controles.alertas ?? []),
    ...propuesta.filas.flatMap((f) => f.alertas ?? []),
  ];
}

/** Las `llave` de las alertas que el operador tiene que marcar como revisadas. */
export function llavesPorConfirmar(propuesta: PropuestaConteo): string[] {
  return todasLasAlertas(propuesta)
    .filter((a) => a.severidad === 'REQUIERE_CONFIRMACION')
    .map((a) => a.llave);
}

/** Etiqueta y aspecto de cada tipo de emparejamiento (§4.2). */
export const EMPAREJAMIENTO: Record<TipoEmparejamiento, { etiqueta: string; clases: string }> = {
  EXACTA:        { etiqueta: 'Coincide',          clases: 'border-success/30 bg-success-soft text-success' },
  IA:            { etiqueta: 'Propuesta por IA',  clases: 'border-warning/40 bg-warning-soft text-warning' },
  DIFIEREN:      { etiqueta: 'Hay que elegir',    clases: 'border-destructive/30 bg-destructive-soft text-destructive' },
  AMBIGUA:       { etiqueta: 'Hay que elegir',    clases: 'border-destructive/30 bg-destructive-soft text-destructive' },
  NO_ENCONTRADA: { etiqueta: 'Sin cosecha',       clases: 'border-destructive/30 bg-destructive-soft text-destructive' },
  NO_APLICA:     { etiqueta: 'Sin datos',         clases: 'border-border bg-muted text-muted-foreground' },
  MANUAL:        { etiqueta: 'Elegida a mano',    clases: 'border-border bg-muted text-foreground' },
};

/**
 * Renglón que hay que resaltar: el que propuso la IA y los que no tienen
 * cosecha decidida. `EXACTA` se queda normal, que es justamente el punto.
 */
export function necesitaAtencion(emparejamiento: TipoEmparejamiento): boolean {
  return emparejamiento === 'IA'
    || emparejamiento === 'DIFIEREN'
    || emparejamiento === 'AMBIGUA'
    || emparejamiento === 'NO_ENCONTRADA';
}

/** Clave estable de un renglón: la planilla puede tener varias hojas. */
export function claveFila(hoja: number, n: number): string {
  return `${hoja}:${n}`;
}
