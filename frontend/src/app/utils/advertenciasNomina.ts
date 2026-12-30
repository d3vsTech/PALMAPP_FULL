/**
 * Cómo se lee cada advertencia de nómina (API_NOMINA §5.1 y §6.1).
 *
 * Ninguna bloquea nada, pero no todas pesan lo mismo, y hasta ahora se
 * pintaban iguales: un calendario de festivos desactualizado se veía exactamente
 * igual que un colaborador que va a liquidar en cero. Esta tabla separa las dos
 * cosas y le pone a cada código un título corto que el usuario pueda leer, en
 * vez del código crudo en mayúsculas.
 *
 * El texto largo lo sigue mandando el backend en `mensaje`: trae los nombres,
 * las fechas y las cifras del caso concreto, y duplicarlo aquí solo lograría
 * que los dos se desincronizaran.
 */

/**
 * `critica` es la que cambia lo que el usuario está a punto de hacer.
 * `informativa` es contexto que explica una cifra.
 */
export type SeveridadAdvertencia = 'critica' | 'informativa';

interface DefinicionAdvertencia {
  titulo: string;
  severidad: SeveridadAdvertencia;
}

const CATALOGO: Record<string, DefinicionAdvertencia> = {
  // Críticas: el resultado de la liquidación no es el que el usuario espera.
  COLABORADOR_SIN_REGISTRO_EN_EL_PERIODO: {
    titulo: 'Sin ningún registro en el período: liquida en cero',
    severidad: 'critica',
  },
  FALTAS_NO_REGISTRADAS_EN_PLANILLA: {
    titulo: 'Días descontados sin novedad registrada',
    severidad: 'critica',
  },
  PLANILLAS_SIN_APROBAR_EN_EL_RANGO: {
    titulo: 'Hay planillas del período sin aprobar',
    severidad: 'critica',
  },
  // El promedio kg/gajo de un viaje sin finalizar todavía no existe, así que la
  // cosecha se paga con el de otros camiones o con el baseline del lote: el
  // cálculo cambia solo cuando alguien finalice ese viaje (API_VIAJES §5.10).
  VIAJES_SIN_FINALIZAR_EN_EL_RANGO: {
    titulo: 'Hay viajes del período sin finalizar',
    severidad: 'critica',
  },
  VACACIONES_CON_TRABAJO_REGISTRADO: {
    titulo: 'Trabajó en días que ya se pagaron como vacaciones',
    severidad: 'critica',
  },
  AUSENCIA_REMUNERADA_CON_TRABAJO_REGISTRADO: {
    titulo: 'Trabajó en días cubiertos por una licencia o incapacidad',
    severidad: 'critica',
  },
  // 2026-12-01 — Es el aviso que después detiene el cierre de la nómina: el
  // mes quedó bajo el mínimo y hay que encender el complemento o cerrar
  // aceptando pagar por debajo.
  GARANTIA_MINIMO_MES_NO_CUMPLIDA: {
    titulo: 'El mes queda bajo el salario mínimo',
    severidad: 'critica',
  },
  GARANTIA_MINIMO_MES_INCOMPLETA: {
    titulo: 'El mínimo del mes no se pudo verificar',
    severidad: 'critica',
  },
  // 2026-12-30 — Alguien liquidó sin descontar salud, pensión o FSP. La ley
  // obliga a descontarlas, así que quien revise la nómina tiene que verlo.
  DEDUCCIONES_LEGALES_EXCLUIDAS: {
    titulo: 'Deducciones de ley sin descontar',
    severidad: 'critica',
  },

  // Informativas: explican una cifra, no piden una decisión ahora.
  // 2026-12-30 (§9.1) — Días del período anteriores al ingreso o posteriores
  // al retiro: no son faltas, pero tampoco se pagan.
  DIAS_FUERA_DE_CONTRATO: {
    titulo: 'Días del período fuera del contrato',
    severidad: 'informativa',
  },
  DESCANSO_DOMINICAL_PERDIDO: {
    titulo: 'Se perdieron dominicales por inasistencia',
    severidad: 'informativa',
  },
  CALENDARIO_FESTIVOS_DESACTUALIZADO: {
    titulo: 'El calendario de festivos no coincide con la fuente oficial',
    severidad: 'informativa',
  },
  RECARGO_DOMINICAL_DESACTUALIZADO: {
    titulo: 'El recargo dominical del catálogo no es el vigente',
    severidad: 'informativa',
  },
  INCAPACIDAD_EPS_POSIBLE_FRAGMENTACION: {
    titulo: 'Posible incapacidad partida en tramos',
    severidad: 'informativa',
  },
  JORNALES_MISMO_DIA_UNIFICADOS: {
    titulo: 'Varias labores de jornal el mismo día: se paga la de mayor valor',
    severidad: 'informativa',
  },
  /*
   * 2026-12-21 — Cosechas que no suman nada a la liquidacion. Los motivos
   * SIN_PROMEDIO y SIN_PRECIO tambien salen en fincas que pagan por kilo:
   * hasta esta entrega esas cosechas quedaban en cero sin avisar nada.
   */
  COSECHA_SIN_VALOR: {
    titulo: 'Hay cosechas que no suman a esta liquidación',
    severidad: 'informativa',
  },
  // El complemento apagado es una decisión, no un problema: explica por qué
  // salud y pensión no bajan junto con el bruto.
  COMPLEMENTO_SMLV_NO_APLICADO: {
    titulo: 'No se aplica el complemento de salario mínimo',
    severidad: 'informativa',
  },
  // 2026-12-14 — La nómina es de otro año que el vigente de la finca, así que
  // se liquidó con el salario mínimo y el auxilio de SU año. No hay nada que
  // decidir: es la quincena de diciembre que se liquida en enero.
  PARAMETROS_LEGALES_DE_OTRO_ANIO: {
    titulo: 'Se liquidó con el salario mínimo del año de la nómina',
    severidad: 'informativa',
  },
  // Lo mismo, pero el backend no tiene las cifras de ese año: se usaron las de
  // la finca. El arreglo es actualizar las constantes legales.
  PARAMETROS_LEGALES_SIN_HISTORIAL: {
    titulo: 'No hay salario mínimo registrado para el año de la nómina',
    severidad: 'informativa',
  },
  COSECHA_GAJOS_SIN_DESPACHAR: {
    titulo: 'Hay gajos sin cargar a ningún camión',
    severidad: 'critica',
  },
};

/**
 * Un código que no está en la tabla se trata como informativo y sin título:
 * se pinta solo el mensaje del backend. Es lo correcto para un código nuevo
 * que el backend agregue antes de que esta tabla lo conozca.
 */
export function definicionAdvertencia(codigo: string): DefinicionAdvertencia | null {
  return CATALOGO[codigo] ?? null;
}

export function severidadAdvertencia(codigo: string): SeveridadAdvertencia {
  return CATALOGO[codigo]?.severidad ?? 'informativa';
}

export function tituloAdvertencia(codigo: string): string | null {
  return CATALOGO[codigo]?.titulo ?? null;
}

/** ¿Hay al menos una que deba frenar al usuario antes de confirmar? */
export function hayCriticas(items: Array<{ codigo: string }> | undefined): boolean {
  return (items ?? []).some((a) => severidadAdvertencia(a.codigo) === 'critica');
}
