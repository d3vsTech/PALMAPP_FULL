/**
 * API — Nómina (alineado a docs/API_NOMINA.md)
 *
 * Cubre:
 *  - Nóminas (CRUD + indicadores + cerrar)
 *  - NominaEmpleado (preview, resumen-trabajo, liquidar, re-liquidar, desprendible)
 *  - Conceptos (catálogo + select)
 */

import { apiClient, PaginatedResponse } from './client';
import type { ModoPagoVacacion } from './vacaciones';

const T = true;

function toQuery(params?: Record<string, unknown>): string {
  if (!params) return '';
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') q.append(k, String(v));
  });
  const s = q.toString();
  return s ? `?${s}` : '';
}

/**
 * Query del preview de liquidación. Se arma a mano y no con `toQuery` porque
 * `excluir_deducciones_legales` tiene que viajar presente y vacío cuando el
 * usuario restablece la última deducción, y `toQuery` descarta los vacíos.
 */
function queryPreview(opciones?: {
  aplicarComplementoSmlv?: boolean;
  excluirDeduccionesLegales?: ClaveDeduccionLegal[];
}): string {
  const partes: string[] = [];
  if (opciones?.aplicarComplementoSmlv !== undefined) {
    partes.push(`aplicar_complemento_smlv=${opciones.aplicarComplementoSmlv ? 1 : 0}`);
  }
  if (opciones?.excluirDeduccionesLegales !== undefined) {
    partes.push(`excluir_deducciones_legales=${opciones.excluirDeduccionesLegales.join(',')}`);
  }
  return partes.length ? `?${partes.join('&')}` : '';
}

// ─── Tipos ────────────────────────────────────────────────────────────────────

/**
 * §10.1 — Tres estados desde el 2026-10-09. `EN_PROGRESO` es "no cerrada",
 * igual que `BORRADOR`: lo que bloquea una mutación es `CERRADA`, nunca
 * "distinto de BORRADOR". La UI los rotula "En borrador", "En progreso" y
 * "Finalizada"; el código de la última sigue siendo `CERRADA`.
 */
export type EstadoNomina = 'BORRADOR' | 'EN_PROGRESO' | 'CERRADA';
export type EstadoNominaEmpleado = 'PENDIENTE' | 'LIQUIDADO';
export type Periodicidad = 'QUINCENAL' | 'MENSUAL';
export type SalarioTipo = 'FIJO' | 'VARIABLE';
export type ModalidadPago = 'FIJO' | 'PRODUCCION';

/**
 * Tipos de concepto de nómina (API_NOMINA.md §6).
 *  - APORTE_LEGAL: tiene aporte de empleado y empresa (SALUD, PENSION, ARL).
 *  - DEDUCCION_LEGAL: solo descuento al empleado (FSP, RETEFUENTE, EMBARGO).
 *  - DEDUCCION_VOLUNTARIA: solicitudes del empleado (préstamo, libranza, ahorro).
 *  - BONIFICACION_FIJA / BONIFICACION_VARIABLE: pagos extra al devengado.
 */
export type TipoConcepto =
  | 'APORTE_LEGAL'
  | 'DEDUCCION_LEGAL'
  | 'DEDUCCION_VOLUNTARIA'
  | 'BONIFICACION_FIJA'
  | 'BONIFICACION_VARIABLE';

/** Marca si el concepto cuenta para prestaciones sociales (cesantías, prima, vacaciones). */
export type TipoRemuneracion = 'REMUNERADO' | 'NO_REMUNERADO';

export type SubtipoConcepto =
  | 'PRESTAMO'
  | 'AHORRO_VOLUNTARIO'
  | 'LIBRANZA'
  | 'EMBARGO'
  | 'ALIMENTACION'
  | 'ANTIGUEDAD'
  | 'PRODUCTIVIDAD'
  | 'OTRO';

export type AplicaA = 'FIJO' | 'VARIABLE' | 'AMBOS';

/**
 * §4.4 — Advertencia post-hecho que viaja en respuestas 200 de POST /liquidar
 * y POST /cerrar cuando había cosechas con `alerta_despacho = "ALTA"`.
 * La operación se ejecutó normalmente — es solo un aviso.
 */
export interface AdvertenciaGajosSinDespachar {
  code: 'COSECHA_GAJOS_SIN_DESPACHAR';
  texto: string;
  /** 2026-12-10 — Igual a `texto`, para pintar el mismo campo en todas las superficies. */
  mensaje?: string;
  /**
   * ⚠ 2026-12-10 — CAMBIO DE CONTRATO: cuenta solo las cosechas ALTA (las
   * de `cosecha_ids`). Antes sumaba también los clavijos BAJA, así que la
   * cifra del aviso no correspondía al conteo de cosechas.
   */
  total_gajos_pendientes_enviar: number;
  /**
   * 2026-12-10 — De esos pendientes, los que NO se pagan. `0` significa que
   * la cosecha se liquidó completa sobre lo reportado (nunca se cargó a un
   * camión, así que no hay reconteo): falta despachar, no falta plata.
   */
  total_gajos_fuera_de_liquidacion?: number;
  cosecha_ids: number[];
}

/**
 * Bloque `resumen` del listado (API_NOMINA §2.2, 2026-10-07).
 *
 * Es lo que pinta la tabla "Nóminas Creadas" en **una sola petición**: lo real
 * de las filas LIQUIDADO más una proyección de las PENDIENTES, calculada por
 * el backend con las reglas de §9 (presencia plena, sin novedades). Antes la
 * pantalla abría `GET /nominas/{id}` por cada borrador y estimaba las
 * deducciones al 8 %; el doc ahora dice expresamente que no se haga.
 *
 * Los operarios de tercero cuentan en `operarios_count` pero no suman dinero:
 * el suyo va por el acta (§7) y por `GET /nominas/indicadores`.
 */
export interface ResumenNomina {
  /** Filas de empleados propios, sin operarios. */
  empleados_count: number;
  liquidados_count: number;
  pendientes_count: number;
  operarios_count: number;
  /** Incluye el auxilio de transporte. */
  devengado: number;
  /** La parte de `devengado` que es auxilio; informativa. */
  auxilio_transporte: number;
  deducciones: number;
  /**
   * `devengado − deducciones`, solo de empleados propios.
   *
   * No confundir con `total_general` de la nómina. Ese lo escribe
   * `recalcularTotalesNomina` sumando **todas** las filas LIQUIDADO sin
   * filtrar por `empleado_id`, así que incluye a los operarios de tercero.
   * Los dos coinciden únicamente en una CERRADA sin contratistas.
   */
  neto: number;
  /** `true` mientras quede una fila PENDIENTE: solo entonces se rotula "(est.)". */
  estimado: boolean;
}

/**
 * §5.3 — La nómina se cierra **sola** al liquidar la última fila PENDIENTE.
 * Viaja en el 200 de liquidar, re-liquidar y liquidar el acta de un tercero.
 *
 * Un cierre bloqueado **no deshace la liquidación**: la fila queda LIQUIDADO
 * y la nómina sigue `EN_PROGRESO`. `code` dice qué resolver; con
 * `VACACIONES_DESACTUALIZADAS_EN_NOMINA`, `detalle.nomina_empleado_ids` trae
 * las filas que hay que volver a liquidar, y esa re-liquidación reintenta el
 * cierre sola.
 */
export interface CierreAutomaticoNomina {
  /** `false` si aún quedan filas PENDIENTES o la nómina ya estaba CERRADA. */
  intentado: boolean;
  /** `true` ⇒ esta liquidación cerró la nómina. Ya es inmutable. */
  cerrada: boolean;
  estado: EstadoNomina;
  pendientes: number;
  /** `null` si cerró o no se intentó. */
  code: string | null;
  message: string | null;
  /** Mismo contrato que en el cierre manual (§6.1); solo cuando cerró. */
  vacaciones_pagadas?: VacacionPagadaEnCierre[];
  /** `COSECHA_GAJOS_SIN_DESPACHAR` del cierre (§4.4). */
  advertencia?: AdvertenciaGajosSinDespachar | null;
  /**
   * Con `VACACIONES_DESACTUALIZADAS_EN_NOMINA` y con
   * `NOVEDADES_DESACTUALIZADAS_EN_NOMINA` (2026-12-16), las filas a
   * re-liquidar; con `NOMINA_CON_NOVEDADES_PENDIENTES` (PR-N8), los
   * colaboradores que retienen el cierre. La liquidación sí quedó guardada:
   * la nómina sigue EN_PROGRESO.
   */
  detalle?: {
    nomina_empleado_ids?: number[];
    vacaciones?: Array<Record<string, unknown>>;
    colaboradores?: Array<
      | ColaboradorConNovedadesPendientes
      | ColaboradorConVacacionTrabajada
      | ColaboradorConNovedadesDesactualizadas
    >;
    /**
     * PR-V2 — `NOMINA_CON_VACACION_TRABAJADA` se puede saltar desde el cierre
     * manual con motivo. El cierre automático **nunca** fuerza.
     */
    forzable?: boolean;
  } | null;
}

export interface Nomina {
  id: number;
  tenant_id?: number;
  mes: number;
  anio: number;
  quincena: number | null;
  tipo_pago_snapshot: Periodicidad;
  fecha_inicio: string;
  fecha_fin: string;
  estado: EstadoNomina;
  observacion?: string | null;
  /** §2.6 — etiqueta opcional para distinguir dos nóminas del mismo período. */
  etiqueta?: string | null;
  /**
   * §16 (2026-10-16) — De dónde salió la nómina. `IMPORTACION` es un período
   * que el cliente pagó antes de usar el sistema y entró por archivo: nace
   * CERRADA con sus filas LIQUIDADO y los valores del archivo como snapshot.
   *
   * En una importada no hay nada que liquidar, cerrar ni validar: la pantalla
   * oculta esas acciones y ofrece "Eliminar importación" en su lugar.
   */
  origen?: 'MANUAL' | 'IMPORTACION';
  total_fijos: string;
  total_variables: string;
  total_bonificaciones: string;
  total_deducciones: string;
  total_general: string;
  /** Conteos legados: todas las filas, operarios incluidos. */
  empleados_count?: number;
  empleados_liquidados_count?: number;
  /** §2.2 — Lo que pinta la tabla; evita el `GET /nominas/{id}` por fila. */
  resumen?: ResumenNomina;
  cerrada_por?: number | null;
  cerrada_at?: string | null;
  cerrada_por_rel?: { id: number; name: string } | null;
  /**
   * §9.9 y PLAN_AUSENCIAS_IMPLICITAS §1.4/§2.3 — Advertencias del GET nomina.
   * `FALTAS_NO_REGISTRADAS_EN_PLANILLA` incluye `detalle.empleados[]` con
   * `empleado_id`, `dias` y `fechas`; `PLANILLAS_SIN_APROBAR_EN_EL_RANGO`
   * incluye `detalle.fechas[]`. No bloquean nada.
   */
  advertencias?: Array<{
    codigo:
      | 'CALENDARIO_FESTIVOS_DESACTUALIZADO'
      | 'RECARGO_DOMINICAL_DESACTUALIZADO'
      | 'FALTAS_NO_REGISTRADAS_EN_PLANILLA'
      | 'PLANILLAS_SIN_APROBAR_EN_EL_RANGO'
      | 'COLABORADOR_SIN_REGISTRO_EN_EL_PERIODO'
      | string;
    mensaje: string;
    detalle?: unknown;
  }>;
}

/**
 * §2.6 — Item de `nominas_existentes[]` que devuelve el 409 NOMINA_DUPLICADA.
 * Permite al frontend abrir un diálogo "Ya existe X, ¿crear adicional?"
 * y reintentar con `permitir_multiple: true`.
 */
export interface NominaExistenteResumen {
  id: number;
  etiqueta: string | null;
  mes: number;
  anio: number;
  quincena: number | null;
  fecha_inicio: string;
  fecha_fin: string;
  estado: EstadoNomina;
  empleados_count?: number;
}

/**
 * §2.6 — Item de `omitidos[]` en la respuesta 201 de POST /empleados / /terceros.
 * Indica que un colaborador no entró porque ya está en otra nómina cruzada.
 */
export interface EmpleadoOmitido {
  tipo: 'empleado' | 'operario';
  id: number;
  nombre_completo: string;
  tercero_id?: number | null;
  code: 'COLABORADOR_EN_NOMINA_SOLAPADA' | 'TERCERO_EN_NOMINA_SOLAPADA' | string;
  nomina: NominaExistenteResumen;
}

/**
 * §3.1 — Item de `meta.excluidos[]` en /empleados-disponibles.
 * El colaborador NO aparece en `data` porque está en otra nómina cruzada.
 */
export interface EmpleadoExcluido {
  tipo: 'empleado' | 'operario';
  id: number;
  nombre_completo: string;
  motivo: 'EN_NOMINA_SOLAPADA' | string;
  nomina: NominaExistenteResumen;
}

export interface NominaIndicadores {
  /** `borradores + en_progreso + cerradas`. Reemplaza a `total_periodos`. */
  total_nominas?: number;
  /** Deprecated — mismo valor que `total_nominas` (§2.3). */
  total_periodos: number;
  /** Sin ninguna fila liquidada. */
  borradores: number;
  /** §2.3 — Al menos una fila liquidada y todavía sin cerrar. */
  en_progreso?: number;
  cerradas: number;
  /** Deprecated — quedará una versión más para compatibilidad (doc §2.3). */
  total_devengado: number;
  /** Neto pagado a colaboradores internos (nóminas CERRADAS). */
  total_colaboradores: number;
  /** Total transferido a terceros (estado_pago=PAGADO en nóminas CERRADAS). */
  total_terceros: number;
  /** Suma de los dos anteriores. */
  neto_pagar: number;
  /** Total a transferir a terceros aún en estado_pago=PENDIENTE. */
  pendiente_pagar: number;
}

export interface EmpleadoDisponible {
  id: number;
  nombre_completo: string;
  documento: string;
  cargo: string;
  modalidad_pago: ModalidadPago;
  /**
   * Lo ganado en el rango de la nómina, no el salario del contrato.
   *
   * 2026-12-30 (§3.1) — Es el `salario_base` del preview de la fila que se
   * crearía al agregarlo: el mismo número del detalle y del editor. Un FIJO
   * que no aparece en ninguna planilla ni novedad del período llega en `0`.
   */
  salario_base: number;
  /** "13 de 15 días". `null` con `origen = ESTIMADO`. */
  dias_trabajados?: number | null;
  dias_periodo?: number | null;
  /** `PREVIEW` normal; `ESTIMADO` si el preview no se pudo calcular. */
  origen?: 'PREVIEW' | 'ESTIMADO' | string;
  predio: { id: number; nombre: string } | null;
  /**
   * §3.1 (2026-09-23) — Quién aparece ya no depende de `estado` sino del
   * contrato dentro del rango de la nómina. Entran también los **inactivos
   * por un retiro dentro del rango**: el retirado el 20 hay que liquidarlo en
   * la nómina del 16 al 31. `fecha_retiro` no nula es justo ese caso, y el
   * wizard debería marcarlo para que el usuario sepa que está agregando a
   * alguien que ya no trabaja allí.
   */
  fecha_retiro?: string | null;
}

/** Operario de empresa contratista disponible para agregar a una nómina (doc §3.1). */
export interface OperarioDisponible {
  id: number;
  nombre_completo: string;
  cedula: string;
  cargo: string | null;
  tercero: { id: number; razon_social: string };
  /**
   * Salario base declarado del operario. Fuente principal para "Tarifa/Día"
   * en la pantalla de selección de personal en Nómina. Si viene `null`, se
   * cae a `tarifa_dia_estimada`.
   */
  salario_base?: number | null;
  /** Tarifa diaria estimada (tomada de la labor JORNAL_FIJO más frecuente del tercero). */
  tarifa_dia_estimada?: number;
}

/** Respuesta del endpoint /empleados-disponibles con bloques separados (doc §3.1). */
export interface EmpleadosDisponiblesResponse {
  empleados: EmpleadoDisponible[];
  operarios: OperarioDisponible[];
}

/**
 * PR-L8 — Un tramo de vacaciones recortado al período de la nómina.
 * Una vacación que cruza dos quincenas aparece en las dos, cada una con su
 * tramo. Las de `origen = HISTORICO` no llegan aquí: no tienen valor que
 * neutralizar, aunque sus fechas sí cuenten como novedad.
 */
export interface DetalleVacacionNomina {
  vacacion_id: number;
  /** VAC-n, el comprobante con el que Liquidaciones ya pago estos dias. */
  numero_comprobante: string;
  origen: 'SISTEMA' | string;
  estado: 'APROBADA' | 'PAGADA' | 'CANCELADA' | string;
  fecha_desde: string;
  fecha_hasta: string;
  /** Días comerciales, base 360: el día 31 vale 0. */
  dias: number;
  dias_calendario: number;
  valor_dia: number;

  // ── PR-L15 — pago del tramo en esta nómina ──────────────────────────────
  /** `DIRECTO` solo neutraliza; `NOMINA` además paga. */
  modo_pago?: ModoPagoVacacion;
  /** Días comerciales que paga la vacación entera; `null` en las de antes. */
  dias_pago?: number | null;
  /** Días del **tramo**: comerciales si la vacación tiene `dias_pago`. */
  dias_remunerados?: number;
  /**
   * `valor_dia × dias_remunerados`, solo en una `NOMINA` todavía `APROBADA`.
   * 0 en `DIRECTO` y en una ya `PAGADA` (el saldo se pagó a mano).
   */
  valor_tramo?: number;
  /** La compensación CST 189 va con el período que contiene `fecha_inicio`. */
  paga_dinero_aqui?: boolean;
  valor_dinero?: number;
  dias_dinero?: number;
  valor_disfrute?: number;
  /** True si esta nómina paga el tramo. Es lo que lee el cierre. */
  pagada_aqui?: boolean;
}

/**
 * PR-L15 — Un tramo de vacaciones que **este** cierre pagó.
 * Lo devuelve `POST nominas/{id}/cerrar` en `data.vacaciones_pagadas[]`.
 */
export interface VacacionPagadaEnCierre {
  vacacion_id: number;
  numero_comprobante: string;
  empleado_id: number;
  nomina_empleado_id: number;
  dias: number;
  valor_disfrute: number;
  valor_dinero: number;
  /** Lo que pagó esta nómina. */
  pagado_aqui: number;
  /** Acumulado de todas las nóminas cerradas. */
  total_pagado: number;
  valor_total: number;
  pendiente: number;
  /** `PAGADA` cuando este cierre completó el total. */
  estado: string;
}

export interface NominaEmpleadoConcepto {
  id: number;
  concepto_id: number;
  operacion: 'SUMA' | 'RESTA';
  valor_calculado: string;
  porcentaje_aplicado: string | null;
  base_aplicada: string | null;
  es_manual: boolean;
  observacion?: string | null;
  concepto: { codigo: string; nombre: string };
}

/**
 * Lo que la fila PENDIENTE va a liquidar (§2.4). Llega en números, no en
 * strings como el resto de la fila.
 *
 * 2026-12-30 — Dejó de ser una estimación aparte: sale del mismo
 * `previewLiquidacion()` que usa el editor, así que el detalle, el wizard y
 * la pantalla de liquidar dicen la misma cifra. Un FIJO con días descontados
 * ya no muestra la quincena completa y el de PRODUCCION trae el complemento.
 */
export interface ProyeccionFilaPendiente {
  total_jornales: number;
  total_cosecha: number;
  /** Descanso dominical remunerado. `0` en FIJO y en operarios de tercero. */
  total_dominicales: number;
  total_festivos: number;
  /** Recargo por haber trabajado un domingo o un festivo. */
  total_recargo_dominical: number;
  /** Complemento a salario mínimo, ya dentro de `total_ganado`. */
  complemento_smlv?: number;
  /** El mismo valor de `salario_base`: el `salario_base` del preview. */
  total_ganado: number;
  /** "10 de 15 días". `null` con `origen = ESTIMADO`. */
  dias_trabajados?: number | null;
  dias_periodo?: number | null;
  /** Ganado + incapacidades + horas extra + recargos + vacaciones pagadas. */
  total_devengado?: number | null;
  /** `0` si la ficha lo tiene en "No", supera el tope o no hay días. */
  subsidio_transporte?: number | null;
  /** Salud + pensión + FSP. */
  total_deducciones_legales?: number | null;
  /** Devengado + auxilio − deducciones. NO resta préstamos ni conceptos. */
  total_neto_propuesto?: number | null;
  /**
   * `PREVIEW` en el caso normal. `ESTIMADO` cuando el preview de esa fila no
   * se pudo calcular (finca sin salario mínimo configurado): `total_ganado`
   * es la estimación anterior y los demás campos llegan en `null`.
   */
  origen?: 'PREVIEW' | 'ESTIMADO' | string;
}

export interface NominaEmpleado {
  id: number;
  nomina_id: number;
  /** XOR con `operario_id` — solo uno de los dos viene poblado (doc §3.2). */
  empleado_id: number | null;
  /** XOR con `empleado_id` — fila de operario de empresa contratista. */
  operario_id: number | null;
  /** Snapshot del tercero al que pertenece el operario. null si la fila es de empleado. */
  tercero_id: number | null;
  /** null cuando la fila es de operario (sin clasificación FIJO/VARIABLE). */
  salario_tipo: SalarioTipo | null;
  salario_base: string;
  /**
   * 2026-12-02 (§2.4) — Mientras la fila está PENDIENTE, `salario_base` no es
   * lo guardado sino una proyección de lo ganado en el rango, y acá viene su
   * desglose. En PRODUCCION ya incluye el descanso remunerado; antes era solo
   * jornales + cosecha. Las columnas `total_dominicales` / `total_festivos` de
   * la fila siguen en `"0.00"` hasta liquidar, porque son lo persistido: para
   * pintar una fila pendiente se lee esto. `null` en toda fila LIQUIDADO.
   */
  proyeccion?: ProyeccionFilaPendiente | null;
  estado: EstadoNominaEmpleado;
  dias_trabajados: number | null;
  total_jornales: string;
  total_cosecha: string;
  /** §9.2 — Garantía SMLV. String decimal en la respuesta de liquidar. */
  complemento_smlv?: string;
  /**
   * 2026-12-01 — La decisión con la que se liquidó la fila. `null` = nunca se
   * decidió: fila PENDIENTE, salario fijo, operario o anterior al cambio.
   */
  aplica_complemento_smlv?: boolean | null;
  /** Lo que el complemento habría pagado, se aplique o no. Auditoría. */
  complemento_smlv_calculado?: string | null;
  /** Con qué fórmula se midió el piso. `null` en filas anteriores. */
  complemento_smlv_base?: 'PERIODO' | 'MES' | null;
  total_horas_extra: string;
  total_recargos: string;
  total_incapacidades: string;
  total_devengado: string;
  subsidio_transporte: string;
  /**
   * PR-N6 — Base del prorrateo del subsidio, congelada al liquidar
   * (`nomina_empleado.dias_auxilio`). `null` = fila anterior a PR-N6.
   */
  dias_auxilio?: number | null;
  total_bonificaciones: string;
  total_deducciones: string;
  total_neto: string;
  /**
   * §16 — Cómo se liquidó la cosecha de esa persona según el archivo del
   * histórico: gajos pagados y kilos por gajo, con cuatro decimales. No entran
   * a ninguna suma; el desprendible los imprime. `null` en toda nómina del
   * sistema, que guarda ese detalle por cosecha en `nomina_cosecha_ref`.
   */
  gajos_liquidados?: string | null;
  promedio_kg_gajo?: string | null;
  cargo_snapshot?: string | null;
  predio_snapshot?: string | null;
  /**
   * §11 — Salario mínimo con el que se liquidó la fila. Desde 2026-12-14 es el
   * del **año de la nómina**, no el que la finca tenga configurado el día que
   * se liquida.
   */
  salario_minimo_snapshot?: string | null;
  /**
   * §11 (2026-12-14) — Auxilio de transporte **mensual** con el que se
   * liquidó, congelado al liquidar. `subsidio_transporte` es lo pagado, ya
   * prorrateado por los días. `null` = fila anterior al cambio.
   */
  auxilio_transporte_snapshot?: string | null;
  liquidado_por?: number | null;
  liquidado_at?: string | null;
  /**
   * 2026-12-30 (§5.3) — Deducciones de ley que esta fila no descontó.
   * `null` o ausente = se descontó todo.
   */
  deducciones_legales_excluidas?: DeduccionLegalExcluidaLinea[] | null;
  deducciones_excluidas_motivo?: string | null;
  deducciones_excluidas_por?: number | null;
  deducciones_excluidas_at?: string | null;
  decisor_exclusion_deducciones?: { id: number; name: string } | null;
  /**
   * §9.9 — Columnas congeladas al LIQUIDAR (no al cerrar). Snapshot del
   * descanso por día calculado con `festivos_snapshot` + asistencia.
   * Todas opcionales: si el backend responde en versión antigua o la
   * fila es de operario de tercero, quedan `undefined`.
   */
  dias_descanso_ganados?: number | null;
  dias_descanso_perdidos?: number | null;
  total_dominicales?: string | null;
  total_festivos?: string | null;
  total_recargo_dominical?: string | null;
  total_recargo_festivo?: string | null;
  porcentaje_recargo_dominical?: number | null;
  /** §9.9 — Días productivos (jornal/cosecha), sin contar descansos. */
  dias_productivos?: number | null;
  /** §9.9 — Descansos PAGADOS congelados. */
  dias_descanso_pagados?: number | null;
  /** §9.9 — Descansos trabajados. */
  dias_descanso_trabajados?: number | null;
  /** §9.9 — Informativo. Lo que habría cobrado de no faltar. */
  total_descanso_perdido?: string | null;
  /** §9.9 art. 179 par. 1 — HABITUAL | OCASIONAL | NINGUNO. */
  clasificacion_descanso?: 'HABITUAL' | 'OCASIONAL' | 'NINGUNO' | string | null;
  /**
   * PLAN_AUSENCIAS_IMPLICITAS §1.5 — Faltas por no-registro en la planilla,
   * congeladas al LIQUIDAR. `jsonb` en la BD, array aquí.
   */
  dias_injustificados?: number | null;
  detalle_faltas_injustificadas?: Array<{
    fecha: string;
    origen: string;
    operacion_id: number;
    valor_dia: number;
    impacto: string;
    consecuencia_dominical?: string | null;
  }> | null;
  /**
   * PR-L8 — Días del período que el módulo de Liquidaciones ya pagó con su
   * comprobante VAC-n. La nómina solo los neutraliza: no hay devengado ni
   * deducción, ya salieron de `dias_trabajados`. Conteo comercial (base 360).
   */
  dias_vacaciones?: number | null;
  /** `null` = fila liquidada antes de PR-L8. `[]` = no hubo vacaciones. */
  detalle_vacaciones?: DetalleVacacionNomina[] | null;
  /**
   * PR-L15 — Disfrute de vacaciones `NOMINA` que pagó esta fila (salario,
   * dentro de `total_devengado`) y compensación en dinero pagada aquí (fuera
   * del devengado, dentro del neto). Sin backfill: 0 en todo lo anterior.
   */
  total_vacaciones?: number | string | null;
  total_vacaciones_compensadas?: number | string | null;
  /**
   * PR-L8 — Recargo nocturno de jornada ordinaria (RN) que ya viene dentro
   * de `total_recargos`, separado porque la base de vacaciones del art. 192
   * lo incluye y las horas extra no. `null` = fila anterior a PR-L8.
   */
  total_recargo_nocturno?: string | null;
  empleado?: {
    id: number;
    nombre_completo?: string;
    primer_nombre?: string;
    primer_apellido?: string;
    documento?: string;
    cargo?: string;
    predio?: { id: number; nombre: string } | null;
  } | null;
  operario?: {
    id: number;
    nombre_completo?: string;
    cedula?: string;
    cargo?: string;
    tercero?: { id: number; razon_social: string };
  } | null;
  conceptos?: NominaEmpleadoConcepto[];
}

/**
 * 2026-12-30 — Claves de las deducciones de ley que se pueden dejar de
 * descontar con el permiso `nomina.excluir_deducciones`.
 */
export type ClaveDeduccionLegal = 'SALUD' | 'PENSION' | 'FSP';

export interface ConceptoLegalPreview {
  concepto_id: number;
  codigo: string;
  nombre: string;
  porcentaje: number;
  base: number;
  /** Lo que se descuenta. Es 0 cuando la deduccion esta excluida. */
  valor: number;
  /** 2026-12-30 — Clave que hay que mandar de vuelta al liquidar. */
  clave?: ClaveDeduccionLegal | null;
  /** 2026-12-30 — `true` si esa deduccion no se esta descontando. */
  excluido?: boolean;
  /** 2026-12-30 — Lo que se dejo de descontar. */
  valor_no_descontado?: number;
}

/**
 * 2026-12-30 (ENTREGA_FRONT_EXCLUIR_DEDUCCIONES_LEGALES) — Estado del control
 * de exclusion en el preview. Aditivo: un backend anterior no lo manda y la
 * tarjeta de deducciones se pinta como siempre.
 */
export interface ExclusionDeduccionesLegales {
  /** Claves que el periodo tiene disponibles para excluir. */
  disponibles: ClaveDeduccionLegal[];
  /** Claves excluidas en este preview. */
  excluidas: ClaveDeduccionLegal[];
  /** Claves que la fila ya tiene guardadas. */
  guardadas: ClaveDeduccionLegal[];
  /** `true` cuando `excluidas` difiere de `guardadas`. */
  cambia: boolean;
  total_no_descontado: number;
  motivo: string | null;
  decidido_por: string | null;
  decidido_at: string | null;
  puede_excluir: boolean;
  permiso: string;
}

/**
 * 2026-12-30 — Linea de lo que no se descuento, tal como la devuelven el
 * desprendible y la fila del detalle de nomina.
 */
export interface DeduccionLegalExcluidaLinea {
  clave: ClaveDeduccionLegal;
  nombre: string;
  porcentaje: number;
  base: number;
  valor_no_descontado: number;
  codigo?: string;
  concepto_id?: number;
}

/** 2026-12-30 — Bloque del desprendible. `null` si no se excluyo nada. */
export interface DeduccionesLegalesExcluidas {
  lineas: DeduccionLegalExcluidaLinea[];
  total_no_descontado: number;
  motivo: string | null;
  decidido_por: string | null;
  decidido_at: string | null;
}

/**
 * Preview del cálculo de liquidación (doc §5.1).
 *
 * Para EMPLEADOS internos viene todo poblado.
 *
 * Para OPERARIOS de terceros (`empleado.salario_tipo === null`), la respuesta
 * omite los campos legales: `conceptos_legales`, `subsidio_transporte`,
 * `dias_ausencia_*`, `total_incapacidades`, `total_horas_extra`,
 * `total_recargos` y `total_deducciones_legales`. Tampoco aplica subsidio.
 * Por eso esos campos quedan opcionales en el tipo.
 *
 * `total_neto_propuesto === total_devengado` cuando es operario (sin
 * deducciones). El campo `empleado.tercero` viene poblado cuando aplica.
 */
/**
 * Cuota pendiente de préstamo para el período (doc §5.1 y §15).
 * Solo aparece para colaboradores internos (no operarios). El liquidador
 * decide en cada quincena si aplica la cuota como deducción voluntaria.
 * Al confirmar, pasa el `prestamo_cuota_id` en `deducciones_voluntarias[]`
 * y el backend marca la cuota como APLICADA + actualiza el saldo.
 */
/**
 * Un préstamo VIGENTE del colaborador, tenga o no cuota en este período
 * (API_PRESTAMOS §7.1).
 *
 * Existe para las dos cosas que `prestamos_pendientes` no permite: **saldar**
 * el préstamo completo (`saldo_pendiente` es el `valor` exacto que exige el
 * backend) y **adelantar** una cuota futura (`proxima_cuota`).
 */
export interface PrestamoVigentePreview {
  prestamo_id: number;
  concepto: string;
  valor_total: number;
  /** Suma de los montos pendientes. Es el `valor` que hay que mandar al saldar. */
  saldo_pendiente: number;
  cuota_valor: number;
  cuotas_pagadas: number;
  num_cuotas: number;
  cuotas_pendientes: number;
  /**
   * 2026-11-19 — Cuantas de sus cuotas pendientes son de periodos anteriores
   * al de la nomina: quedaron sin descontar en liquidaciones pasadas.
   */
  cuotas_atrasadas?: number;
  /**
   * 2026-11-19 — Esta fila descuenta **todo el saldo** (`saldar`). El prestamo
   * se lista aunque hoy este PAGADO y `saldo_pendiente` es el valor exacto
   * que el backend volvera a exigir al re-liquidar.
   */
  saldado_en_esta_liquidacion?: boolean;
  /** 2026-11-19 — Cuotas del prestamo que aplico esta fila. 0 si esta PENDIENTE. */
  cuotas_aplicadas_en_esta_liquidacion?: number;
  /**
   * 2026-12-07 — Descuento SECUENCIAL (API_PRESTAMOS §13): el prestamo va
   * detras de otro del mismo colaborador y todavia no se descuenta. Saldarlo
   * o adelantar su `proxima_cuota` siguen permitidos.
   */
  en_espera?: boolean;
  /**
   * 2026-12-07 — Puesto en la cola (1 = el que se descuenta ahora). `null` si
   * el colaborador descuenta en SIMULTANEO.
   */
  orden_cola?: number | null;
  proxima_cuota: {
    prestamo_cuota_id: number;
    numero_cuota: number;
    anio: number;
    mes: number;
    quincena: number | null;
    monto: number;
  } | null;
}

export interface PrestamoCuotaPendiente {
  prestamo_cuota_id: number;
  prestamo_id: number;
  concepto: string;
  numero_cuota: number;
  total_cuotas: number;
  /** Periodo de la cuota. `quincena` es `null` en prestamos MENSUAL. */
  anio?: number;
  mes?: number;
  quincena?: number | null;
  monto: number;
  saldo_restante_prestamo: number;
  /**
   * 2026-11-19 — El periodo de la cuota es anterior al de la nomina: quedo
   * sin descontar. Se propone igual que la del periodo y el liquidador la
   * quita o la pone una por una.
   */
  atrasada?: boolean;
  /**
   * 2026-11-19 — Lo que el editor marca al abrir. Fila PENDIENTE: `true` en
   * toda cuota listada. Fila LIQUIDADO: `true` solo en lo que esa fila
   * aplico, porque reabrir una liquidacion no agrega descuentos.
   */
  aplicar_por_defecto?: boolean;
  /**
   * 2026-11-19 — La cuota esta APLICADA por esta misma fila. Solo en filas
   * LIQUIDADO; se lista aunque sea futura (una que se adelanto).
   */
  aplicada_en_esta_liquidacion?: boolean;
  /**
   * 2026-12-07 — La cuota es de un prestamo en espera (SECUENCIAL,
   * API_PRESTAMOS §13). Llega con `aplicar_por_defecto: false`: no entra
   * aplicada, pero el liquidador la puede aplicar a mano.
   */
  en_espera?: boolean;
}

/**
 * Item del detalle de horas extras que aparece en el preview de liquidación
 * (doc §5.1). Solo colaboradores internos. Cada entrada corresponde a una
 * hora extra APROBADA que está siendo incluida en el cálculo.
 */
export interface DetalleHoraExtraPreview {
  id: number;
  /** Fecha de la planilla (YYYY-MM-DD). */
  fecha: string;
  /** HED, HEN, HEDF, HENF, RN, RD, RND. */
  codigo: string;
  tipo_nombre: string;
  /** true = hora extra legal; false = solo recargo. */
  es_extra: boolean;
  cantidad_horas: number;
  valor_hora_base: number;
  porcentaje_recargo: number;
  paga_hora_completa: boolean;
  valor_calculado: number;
  observacion?: string | null;
}

/**
 * Un tramo del escalón legal de una incapacidad EPS (doc §9.6, 2026-10-26).
 *
 * Los días de un mismo evento no se pagan todos igual: los dos primeros van
 * al 100 % y los paga el empleador, del 3 al 90 aplica la tasa de la novedad
 * (66,67 % legal) y del 91 en adelante baja al 50 %. Cada corrida de días
 * con la misma tasa es un tramo.
 */
export interface TramoIncapacidad {
  tramo: 'EMPLEADOR' | 'EPS' | 'EPS_PROLONGADA';
  /** Posición del día dentro del evento completo, no dentro del período. */
  posicion_desde: number;
  posicion_hasta: number;
  fecha_desde: string;
  fecha_hasta: string;
  dias: number;
  porcentaje: number;
  /** El día sin la tasa aplicada. */
  valor_dia: number;
  /** Lo que se paga por día, ya con la tasa y, si aplicó, con el piso. */
  valor_dia_pagado: number;
  /**
   * El tramo tocó el piso del SMLV diario (Sentencia C-543/2007): ningún día
   * de incapacidad se paga por debajo de `SMLV/30`. Quien gana el mínimo
   * cobra el 100 % incluso en el tramo del 66,67 %.
   */
  piso_smlv: boolean;
  valor: number;
}

/**
 * Item del detalle de ausencias que aparece en el preview de liquidación
 * (doc §5.1). Solo colaboradores internos. Cada entrada corresponde a una
 * ausencia APROBADA que afecta al empleado en el rango de la nómina.
 */
/**
 * Una entrada por tipo de ausencia remunerada del período. La suma de
 * `valor` es `total_incapacidades`, que agrupa incapacidad EPS, ARL,
 * licencias y permisos remunerados: por eso la línea del devengado no puede
 * llamarse "Incapacidades" a secas.
 */
export interface AusenciaRemuneradaResumen {
  /** Constante del modelo, ej. `PERMISO_REMUNERADO`. */
  tipo: string;
  /** Nombre en español, listo para pintar. */
  etiqueta: string;
  /** Cuántas filas de ausencia se agruparon en esta entrada. */
  filas: number;
  dias: number;
  /**
   * `null` en el desprendible cuando hay más de un tipo: el valor por tipo
   * no se persiste al liquidar. Con un solo tipo es todo `total_incapacidades`.
   * En el preview siempre llega.
   */
  valor: number | null;
}

export interface DetalleAusenciaPreview {
  id: number;
  /** Constante del modelo, ej. INCAPACIDAD_EPS / AUSENCIA_INJUSTIFICADA. */
  tipo: string;
  /** Nombre del motivo del catálogo. */
  motivo_nombre: string;
  fecha_inicio: string;
  fecha_fin: string;
  /** Días de la ausencia que caen dentro del período de la nómina. */
  dias_en_rango: number;
  es_remunerada: boolean;
  porcentaje_pago: number;
  /** Monto que suma (INCAPACIDAD) o descuenta (DESCUENTO) del pago. */
  valor_calculado: number;
  /**
   * Qué le hace la ausencia al pago. Manda sobre `es_remunerada` para
   * decidir cómo se pinta la fila: una no remunerada puede descontar o no
   * según la modalidad del contrato.
   *
   * `INCAPACIDAD` = remunerada, suma al devengado.
   * `DESCUENTO`   = no remunerada de un FIJO, sale del salario/30.
   * `SIN_PAGO`    = no remunerada de un PRODUCCION. Ni paga ni descuenta:
   *                 a destajo el día que no se trabaja no produce y no se
   *                 cobra (CST arts. 51.4 y 53). `valor_calculado` llega en
   *                 0 y `valor_dia` queda solo como referencia.
   * `INFORMATIVA` = novedad parcial por horas; nunca entró al cálculo.
   */
  afecta: 'INCAPACIDAD' | 'DESCUENTO' | 'SIN_PAGO' | 'INFORMATIVA';
  /**
   * §9.6 (FIX B) — Ausencias EPS contiguas del mismo empleado se agrupan
   * en un ÚNICO evento para aplicar la regla 100% / 66.67% desde el inicio
   * real (no desde cada fila). Este array trae los `ausencia_id` de las
   * filas de la BD que se consolidaron en esta línea del preview.
   * Puede venir `undefined` para ausencias no-EPS o cuando no hay agrupación.
   */
  ausencia_ids?: number[];
  /**
   * PR-N6 (API_NOMINA §9.3) — Si estos días descuentan del auxilio de
   * transporte. Lo decide el motivo en Configuración → Novedades.
   */
  afecta_auxilio_transporte?: boolean;
  /**
   * PR-N6 — Días de esta ausencia que SÍ conservan el auxilio. Es 0 cuando
   * `afecta_auxilio_transporte` es true, y `dias_en_rango` cuando es false.
   */
  dias_con_auxilio?: number;

  // ── Escalón de la incapacidad EPS (doc §9.6, 2026-10-26) ────────────────
  /**
   * Lo realmente pagado como porcentaje del día, promediado sobre el tramo
   * que cae en este período. Es lo que debe salir en la columna "% pago":
   * `porcentaje_pago` es la tasa de la novedad, y en una incapacidad de uno
   * o dos días dice 66,67 mientras se paga el 100. `null` si `valor_dia` es 0.
   */
  porcentaje_efectivo?: number | null;
  /** El día del colaborador, antes de aplicar la tasa. */
  valor_dia?: number;
  /** Días del evento completo, no solo los de este período. */
  dias_evento?: number;
  /** Dónde cae el tramo de este período dentro del evento. */
  posicion_desde?: number;
  posicion_hasta?: number;
  dias_empleador?: number;
  dias_eps?: number;
  /** Días del 91 en adelante, al 50 % (CST art. 227). */
  dias_eps_prolongada?: number;
  piso_smlv_aplicado?: boolean;
  /** Una entrada por corrida de días con la misma tasa. */
  tramos?: TramoIncapacidad[];
  /** Frase lista para pintar debajo de la línea; la arma el backend. */
  resumen?: string | null;
  /**
   * 2026-11-11 — Fechas del rango en las que el colaborador registró jornal
   * o cosecha. Esos días se liquidan como trabajados y quedan **fuera** de
   * `dias_en_rango`, así que la licencia paga menos días que los del
   * calendario. `[]` o ausente si no hubo ninguno.
   */
  fechas_con_trabajo?: string[];
}

/**
 * Conteos de horas extras y ausencias que están en estado PENDIENTE del
 * empleado dentro del período — quedan FUERA del cálculo hasta que alguien
 * las apruebe (doc §5.1). El frontend debe mostrar una advertencia clara
 * si alguno de los conteos es > 0. Solo se envía para colaboradores internos.
 */
/**
 * §1.7 PLAN_AUSENCIAS_IMPLICITAS — `ausencias` deja de ser un entero desnudo
 * y pasa a incluir fechas + impacto estimado, para que el liquidador entienda
 * que aprobar la ausencia cambia la cifra y en cuánto.
 *
 * Backward compat: si el backend responde en versión antigua, `ausencias`
 * llega como `number`; en el nuevo formato llega como objeto rico.
 * El frontend detecta con `typeof` en el render.
 */
export interface PendientesAusenciasRich {
  total: number;
  fechas?: string[];
  dias_impactados?: number;
  impacto_estimado?: number;
}

/**
 * Una ausencia PENDIENTE que impide liquidar (§5.1, PR-N8).
 *
 * `enlaces` trae la acción concreta: el liquidador no tiene que ir a buscarla
 * al módulo de Novedades, decide desde aquí.
 */
export interface AusenciaBloqueante {
  id: number;
  tipo: string;
  motivo: { id: number; nombre: string; color?: string | null } | null;
  fecha_inicio: string;
  fecha_fin: string;
  dias_en_periodo: number;
  origen: string;
  operacion_id: number | null;
  enlaces: { detalle: string; aprobar: string; rechazar: string };
}

/** Una solicitud de vacaciones PENDIENTE que impide liquidar (§5.1, PR-N8). */
export interface VacacionBloqueante {
  id: number;
  numero_comprobante: string;
  fecha_inicio: string;
  fecha_fin: string;
  dias_habiles: number;
  dias_en_periodo: number;
  enlaces: { detalle: string; liquidar: string; rechazar: string };
}

/**
 * Un colaborador con novedades sin aprobar que retienen el cierre (§6.1, D8.4).
 *
 * Aparece cuando la novedad se registró **después** de liquidar su fila: esa
 * liquidación quedó desactualizada, así que aprobar la novedad no basta y hay
 * que volver a liquidar a esa persona. Por eso trae `nomina_empleado_id`.
 */
export interface ColaboradorConNovedadesPendientes {
  nomina_empleado_id: number;
  empleado_id: number;
  nombre_completo: string;
  documento: string;
  ausencias?: AusenciaBloqueante[];
  vacaciones?: VacacionBloqueante[];
  fechas?: string[];
}

/**
 * PR-V2 (2026-11-19) — Una vacación del sistema con jornal o cosecha dentro
 * del disfrute. O el colaborador volvió antes y hay que **interrumpirla**
 * (CST art. 188), o la planilla está mal.
 */
export interface VacacionTrabajadaEnNomina {
  vacacion_id: number;
  numero_comprobante: string;
  origen?: string;
  estado?: string;
  modo_pago?: string;
  /** Rango de la vacación completa. */
  fecha_inicio: string | null;
  fecha_fin: string | null;
  /** El tramo recortado al período de la nómina. */
  fecha_desde?: string;
  fecha_hasta?: string;
  /** Días con trabajo registrado dentro del disfrute. */
  fechas?: string[];
  /** La nómina paga el jornal **y** el día de vacaciones (`modo_pago NOMINA`). */
  doble_pago?: boolean;
  fechas_doble_pago?: string[];
  /** Primer día trabajado: la fecha con la que abre el modal de interrupción. */
  fecha_reintegro_sugerida?: string | null;
  interrumpible?: boolean;
  /**
   * `SIN_DISFRUTE` = trabajó desde el primer día, lo que corresponde es
   * anular. Los demás solo admiten revisar la planilla.
   */
  motivo_no_interrumpible?: 'SIN_DISFRUTE' | 'YA_INTERRUMPIDA' | 'HISTORICO' | 'ESTADO' | null;
  /** Rutas del backend, relativas: `interrumpir` es el preview de §10.16. */
  enlaces?: {
    detalle?: string;
    interrumpir?: string | null;
    anular?: string | null;
  };
}

/** Una fila de `colaboradores[]` del 409 `NOMINA_CON_VACACION_TRABAJADA`. */
export interface ColaboradorConVacacionTrabajada {
  nomina_empleado_id: number;
  empleado_id: number;
  nombre_completo: string;
  documento: string;
  estado_fila?: string;
  fechas?: string[];
  fecha_reintegro_sugerida?: string | null;
  vacaciones?: VacacionTrabajadaEnNomina[];
  enlaces?: { reliquidar?: string };
}

/**
 * Una planilla de un día mixto, dentro del aviso
 * `PLANILLAS_SIN_APROBAR_EN_EL_RANGO` o del 409
 * `NOMINA_CON_PLANILLAS_EN_BORRADOR` (2026-12-01).
 */
export interface PlanillaDelDiaEnBorrador {
  operacion_id: number;
  /** `null` en una planilla histórica sin predio: mostrar "sin predio". */
  predio?: { id: number; nombre: string } | null;
  /** Jornales + cosechas de la planilla. `0` = borrador vacío. */
  registros?: number;
  fecha?: string;
  enlaces?: { wizard?: string; aprobar?: string };
}

/** Un día del período con alguna planilla sin aprobar (2026-12-01). */
export interface DiaConPlanillaSinAprobar {
  fecha: string;
  /**
   * `MIXTO`: otra planilla del día ya está aprobada, así que el día SÍ es
   * laborable y quien solo aparece en la sin aprobar figura como ausente.
   * `SOLO_BORRADOR`: ninguna aprobada, el día no cuenta para nadie.
   */
  tipo: 'MIXTO' | 'SOLO_BORRADOR' | string;
  aprobadas?: PlanillaDelDiaEnBorrador[];
  en_borrador?: PlanillaDelDiaEnBorrador[];
}

/**
 * Una fila de `colaboradores[]` del 409 `NOMINA_CON_PLANILLAS_EN_BORRADOR`
 * (2026-12-01). Su fila se liquidó con una inasistencia que no existe.
 */
export interface ColaboradorEnPlanillaBorrador {
  nomina_empleado_id: number;
  empleado_id: number;
  nombre_completo: string;
  documento: string;
  estado_fila?: string;
  fechas?: string[];
  planillas?: PlanillaDelDiaEnBorrador[];
  enlaces?: { reliquidar?: string };
}

/**
 * Una fila de `colaboradores[]` del 409 `NOMINA_BAJO_MINIMO_MENSUAL`
 * (2026-12-01). El mes del colaborador quedó bajo el mínimo proporcional.
 */
export interface ColaboradorBajoMinimoMensual {
  nomina_empleado_id: number;
  empleado_id: number;
  nombre_completo: string;
  documento: string;
  /** La decisión con la que se liquidó la fila de esta nómina. */
  aplica_complemento_smlv?: boolean;
  dias_mes: number;
  devengado_mes: number;
  piso_mes: number;
  faltante: number;
  enlaces?: { reliquidar?: string };
}

/**
 * Lo que impedirá el POST de liquidar, anticipado por el preview.
 *
 * No es una advertencia: con la lista no vacía, el backend responde 409 y no
 * persiste nada. No hay `forzar`: la decisión tiene dueño y es un clic.
 */
export interface BloqueoLiquidacion {
  code: string;
  mensaje?: string;
  message?: string;
  ausencias?: AusenciaBloqueante[];
  vacaciones?: VacacionBloqueante[];
  fechas?: string[];
}

/**
 * Qué le pasó a una novedad desde que la fila se liquidó (2026-12-16).
 *
 * `AGREGADA` se aprobó después, `MODIFICADA` se editó después y `RETIRADA`
 * se rechazó, se borró o quedó colgando de una planilla que dejó de estar
 * aprobada. Una `RETIRADA` solo trae `id` y `cambio`: no hay más que mostrar.
 */
export type CambioNovedadEnNomina = 'AGREGADA' | 'MODIFICADA' | 'RETIRADA';

/** Una hora extra que ya no coincide con lo que la fila liquidó. */
export interface HoraExtraDesactualizada {
  id: number;
  cambio: CambioNovedadEnNomina;
  fecha?: string;
  codigo?: string;
  cantidad_horas?: number;
  operacion_id?: number;
}

/** Una ausencia de día completo que ya no coincide con lo que la fila liquidó. */
export interface AusenciaDesactualizada {
  id: number;
  cambio: CambioNovedadEnNomina;
  numero?: string;
  tipo?: string;
  fecha_inicio?: string;
  fecha_fin?: string;
  origen?: string;
  enlaces?: { detalle?: string };
}

/**
 * Una fila del 409 `NOVEDADES_DESACTUALIZADAS_EN_NOMINA` (2026-12-16, §6.1
 * paso 3-sexies).
 *
 * La fila se liquidó con unas horas extra y unas ausencias, y hoy son otras.
 * Cerrar así dejaría esa novedad marcada como pagada sin haber entrado a
 * ningún total, y no volvería a ninguna nómina. **No es forzable**: la única
 * salida es volver a liquidar la fila.
 *
 * `horas_extra[]` y `ausencias[]` traen solo lo que cambió, no todo lo del
 * colaborador; `resumen` es la frase lista para pintar junto al nombre.
 */
export interface ColaboradorConNovedadesDesactualizadas {
  nomina_empleado_id: number;
  empleado_id: number;
  nombre_completo: string;
  documento: string;
  liquidado_at?: string | null;
  resumen?: string;
  horas_extra?: HoraExtraDesactualizada[];
  ausencias?: AusenciaDesactualizada[];
  enlaces?: { reliquidar?: string };
}

/**
 * Lo que hoy impediría cerrar la nómina (§3.6 y §6.1).
 *
 * La mayoría son un `code` y un texto (`NOMINA_CON_PENDIENTES`,
 * `NOMINA_VALIDACION_COSECHA_REQUERIDA`, `NOMINA_TERCERO_NO_LIQUIDADO`).
 * `NOMINA_CON_NOVEDADES_PENDIENTES` (PR-N8) trae además `colaboradores[]`: sin
 * esa lista el liquidador ve "hay novedades sin aprobar" y no sabe de quién.
 */
export interface BloqueoCierre {
  code: string;
  message: string;
  mensaje?: string;
  /**
   * PR-V2 — `true` solo en `NOMINA_CON_VACACION_TRABAJADA`: es el único
   * bloqueo que `POST /cerrar` acepta saltar con `forzar` + `motivo_forzado`,
   * porque la planilla puede tener razón (un día suelto que sí se trabajó).
   */
  forzable?: boolean;
  /**
   * 2026-12-01 — `false` en `NOMINA_BAJO_MINIMO_MENSUAL`: ese bloqueo se
   * fuerza sin escribir motivo. Ausente en `NOMINA_CON_VACACION_TRABAJADA`,
   * que sí lo exige, así que **ausente se trata como obligatorio**.
   */
  motivo_requerido?: boolean;
  /**
   * La forma depende del `code`: novedades pendientes (PR-N8), vacaciones
   * con trabajo registrado (PR-V2) o bajo el mínimo del mes (2026-12-01).
   */
  colaboradores?: Array<
    | ColaboradorConNovedadesPendientes
    | ColaboradorConVacacionTrabajada
    | ColaboradorBajoMinimoMensual
    | ColaboradorEnPlanillaBorrador
    | ColaboradorConNovedadesDesactualizadas
  >;
  /** 2026-12-01 — `NOMINA_CON_PLANILLAS_EN_BORRADOR`: los días mixtos. */
  fechas?: string[];
  /**
   * 2026-12-16 — `NOVEDADES_DESACTUALIZADAS_EN_NOMINA`: las filas que hay que
   * volver a liquidar. Es el mismo conjunto que `colaboradores[]`.
   */
  nomina_empleado_ids?: number[];
}

export interface PendientesPorAprobar {
  horas_extra: number;
  ausencias: number | PendientesAusenciasRich;
  /**
   * PR-N4 — Solicitudes de vacaciones PENDIENTE que cruzan el período. No
   * entran al cálculo: se aprueban liquidándolas en Liquidaciones → Vacaciones.
   * Si quedan sin liquidar, la nómina paga esos días como trabajados.
   *
   * Es un objeto, igual que `ausencias` en su forma nueva: un contador suelto
   * no le sirve al liquidador, que necesita las fechas para cruzarlas.
   */
  vacaciones?: {
    total: number;
    fechas?: string[];
    dias_impactados?: number;
    solicitudes?: Array<{
      id: number;
      numero_comprobante?: string;
      fecha_inicio: string;
      fecha_fin: string;
      dias_habiles?: number;
    }>;
  };
}

/**
 * Una nómina anterior del mes, dentro de `garantia_smlv.mes.nominas[]`
 * (2026-12-01). `complemento_omitido` es lo que esa nómina no pagó y esta
 * tiene que cubrir.
 */
export interface GarantiaSmlvNominaDelMes {
  nomina_id: number;
  nomina_empleado_id: number;
  fecha_inicio: string;
  fecha_fin: string;
  estado_fila?: string;
  dias_trabajados?: number;
  devengado?: number;
  complemento_smlv?: number;
  complemento_omitido?: number;
}

/** Lo que falta medido sobre un solo período o sobre el mes acumulado. */
export interface GarantiaSmlvCorte {
  dias: number;
  devengado: number;
  piso: number;
  faltante: number;
}

/**
 * El mes acumulado. Solo llega en la nómina que cierra el mes; con
 * `completo: false` (una fila anterior del mes sigue PENDIENTE) los totales
 * vienen en `null` y la base cae a `PERIODO`.
 */
export interface GarantiaSmlvMes extends Partial<GarantiaSmlvCorte> {
  completo?: boolean;
  nominas?: GarantiaSmlvNominaDelMes[];
}

/**
 * Complemento de salario mínimo opcional (2026-12-01, API_NOMINA §5.1).
 *
 * El liquidador decide por fila si se paga el complemento (CST 145-146), y la
 * nómina que cierra el mes mide el piso sobre el mes acumulado en vez de sobre
 * la quincena. Solo PRODUCCION: en FIJO y operarios llega `null`.
 */
export interface GarantiaSmlv {
  /** Posición del interruptor con la que se calculó este preview. */
  aplica: boolean;
  /** Lo que dicta la regla de la empresa. Si difiere de `aplica`, se cambió. */
  aplica_por_defecto: boolean;
  /** De dónde salió la decisión de este preview. */
  origen_decision?: 'SOLICITUD' | 'GUARDADA' | 'POR_DEFECTO' | string;
  modo?: 'POR_PERIODO' | 'CIERRE_DE_MES' | string;
  /** `true` si la nómina termina el último día del mes. */
  cierra_mes?: boolean;
  /** `MES` solo con `cierra_mes` y el mes completo. */
  base?: 'PERIODO' | 'MES' | string;
  /** Lo que paga el complemento con el interruptor encendido. */
  complemento_calculado: number;
  /** `complemento_calculado` si `aplica`, si no 0. Es `complemento_smlv`. */
  complemento_aplicado?: number;
  periodo?: GarantiaSmlvCorte;
  mes?: GarantiaSmlvMes | null;
  /**
   * Base de cotización. Con `cotiza_sobre_piso` el trabajador cotiza sobre el
   * mínimo proporcional aunque se le pague menos, y hay que decirlo en
   * pantalla o el descuento parece un error (§9.4).
   */
  ibc?: {
    base: number;
    devengado: number;
    cotiza_sobre_piso?: boolean;
    /** Complemento que una nómina anterior del mes ya cotizó sin pagarlo. */
    ajuste_mes?: number;
  };
}

/**
 * De dónde salieron el salario mínimo y el auxilio con que se calculó el
 * preview (2026-12-14, API_NOMINA §5.1 y API_PARAMETRICAS §14).
 */
export type FuenteParametrosLegales =
  /** La nómina es del año vigente de la finca, o la finca no tiene año. */
  | 'TENANT_CONFIG'
  /** Es de otro año: valores legales de ese año, de la tabla del backend. */
  | 'TABLA_LEGAL'
  /** Otro año sin valores registrados: los de la finca. Lo normal en enero. */
  | 'TENANT_CONFIG_SIN_HISTORIAL';

/**
 * Con qué salario mínimo y qué auxilio se liquidó esta fila.
 *
 * La nómina se liquida con los del **año de su `fecha_fin`**, no con los que
 * la finca tenga configurados el día que se liquida: la segunda quincena de
 * diciembre se liquida en enero, cuando la finca ya subió sus constantes.
 * Para el año vigente de la finca nada cambia.
 *
 * Solo en el preview de un colaborador propio: el de un operario no lo trae.
 */
export interface ParametrosLegalesPreview {
  /** Año de `fecha_fin` de la nómina. */
  anio: number;
  /** Año vigente de la finca. `null` si no lo tiene configurado. */
  anio_config: number | null;
  salario_minimo: number;
  /** Auxilio **mensual**; `subsidio_transporte` es lo pagado, ya prorrateado. */
  auxilio_transporte: number;
  fuente: FuenteParametrosLegales;
}

export interface PreviewLiquidacion {
  dias_periodo: number;
  dias_trabajados: number;
  salario_base: number;
  total_jornales: number;
  total_cosecha: number;
  /**
   * §9.2 — Garantía legal CST Art. 145-146. Si la producción del período es
   * inferior a `SMLV × (dias_trabajados / 30)`, el motor eleva el devengado
   * hasta ese piso. Solo aplica a PRODUCCION (VARIABLE); en FIJO viene 0.
   *
   * 2026-12-01 — Es **lo que se paga**: 0 con el interruptor apagado. Lo que
   * se habría pagado está en `garantia_smlv.complemento_calculado`. Ya está
   * dentro de `salario_base` y de `total_devengado`.
   */
  complemento_smlv?: number;
  /**
   * 2026-12-01 — El interruptor del complemento, el acumulado del mes y la
   * base de cotización. `null` en FIJO y operarios: no tienen complemento.
   */
  garantia_smlv?: GarantiaSmlv | null;
  /**
   * 2026-12-14 — Con qué salario mínimo y qué auxilio se calculó el preview.
   * Aditivo: un backend sin desplegar no lo manda, y el preview de un operario
   * tampoco. Cuando el año no es el vigente de la finca viene acompañado de un
   * aviso en `advertencias[]`.
   */
  parametros_legales?: ParametrosLegalesPreview | null;
  total_horas_extra?: number;
  total_recargos?: number;
  total_incapacidades?: number;
  dias_ausencia_descontados?: number;
  /**
   * Días de incapacidades y licencias del rango. Es la segunda mitad del piso
   * del IBC del FIJO (§9.4) y el universo del que sale
   * `dias_ausencia_remunerados_con_auxilio`.
   */
  dias_ausencia_remunerados?: number;
  total_ausencias_descuento?: number;
  total_devengado: number;
  subsidio_transporte?: number;
  /**
   * PR-N6 (API_NOMINA §9.3) — Días con los que se calculó el auxilio:
   * `min(techo, dias_trabajados + dias_ausencia_remunerados_con_auxilio)`.
   * Antes el auxilio salía solo de `dias_trabajados`, así que un permiso
   * remunerado lo recortaba aunque la ley dice que se conserva.
   */
  dias_auxilio_transporte?: number;
  /** Días de novedad que conservaron el auxilio y entraron al cálculo. */
  dias_ausencia_remunerados_con_auxilio?: number;
  /**
   * 2026-12-30 (ENTREGA_FRONT_SUBSIDIO_TRANSPORTE §3) — Por qué el auxilio
   * sale en 0. Aditivo: un backend anterior no lo manda.
   */
  subsidio_transporte_estado?:
    | 'APLICA'
    | 'NO_APLICA_COLABORADOR'
    | 'NO_APLICA_TOPE'
    | 'NO_APLICA_FINCA'
    | 'SIN_DIAS';
  /** Texto listo en español. `null` cuando el auxilio sí se paga. */
  subsidio_transporte_mensaje?: string | null;
  /**
   * 2026-12-30 (API_NOMINA §9.1) — Días comerciales del período que no cubre
   * ningún contrato activo. Siempre 0 en PRODUCCION. Viene con el aviso
   * `DIAS_FUERA_DE_CONTRATO` en `advertencias[]` cuando es mayor que 0.
   */
  dias_fuera_contrato?: number;
  conceptos_legales?: ConceptoLegalPreview[];
  total_deducciones_legales?: number;
  /**
   * 2026-12-30 — Estado del control de "liquidar sin descontar salud o
   * pensión". Aditivo: sin él la tarjeta se pinta como siempre.
   */
  exclusion_deducciones_legales?: ExclusionDeduccionesLegales;
  total_neto_propuesto: number;
  /**
   * Cuotas de préstamos VIGENTES cuyo período coincide con el de la nómina
   * actual (doc §5.1). Solo aparece en preview de empleados internos.
   * Puede llegar vacío `[]`.
   */
  prestamos_pendientes?: PrestamoCuotaPendiente[];
  /**
   * §5.1 — Todo préstamo VIGENTE del colaborador, con su saldo y su próxima
   * cuota. `[]` si no tiene. Solo colaboradores internos.
   */
  prestamos_vigentes?: PrestamoVigentePreview[];
  /**
   * 2026-11-19 — Lo que restan del neto las cuotas con `aplicar_por_defecto`
   * y los saldos con `saldado_en_esta_liquidacion`.
   */
  total_prestamos_propuesto?: number;
  /**
   * 2026-11-19 — `total_neto_propuesto - total_prestamos_propuesto`: el neto
   * que el editor muestra **al abrir**. Tras cada clic se recalcula local.
   */
  total_neto_propuesto_con_prestamos?: number;
  /**
   * Horas extras APROBADAS del empleado que están siendo incluidas en el
   * cálculo actual (doc §5.1). Permite mostrar el tipo real (HED, HEN, etc.)
   * en el desprendible. Solo empleados internos. Puede llegar vacío `[]`.
   */
  detalle_horas_extra?: DetalleHoraExtraPreview[];
  /**
   * Ausencias APROBADAS del empleado que afectan el cálculo en el rango
   * (doc §5.1). Muestra el motivo real y si suma (INCAPACIDAD) o descuenta
   * (DESCUENTO). Solo empleados internos. Puede llegar vacío `[]`.
   */
  detalle_ausencias?: DetalleAusenciaPreview[];
  /**
   * Las ausencias remuneradas del período agrupadas por tipo. Es lo que
   * permite abrir `total_incapacidades` en una línea por tipo en vez de una
   * sola llamada "Incapacidades".
   */
  ausencias_remuneradas_resumen?: AusenciaRemuneradaResumen[];
  /**
   * El nombre correcto de esa línea cuando se muestra una sola: la etiqueta
   * del tipo si hay uno solo, "Incapacidades y licencias" si hay varios y
   * alguno es incapacidad, "Licencias y permisos remunerados" si ninguno.
   */
  etiqueta_ausencias_remuneradas?: string;
  /**
   * Conteos de horas extras y ausencias PENDIENTES de aprobar del período.
   * Si alguno es > 0, el frontend debe mostrar advertencia (esos registros
   * NO están incluidos en el cálculo actual). Solo empleados internos.
   */
  pendientes_por_aprobar?: PendientesPorAprobar;
  /**
   * §5.1 (PR-N8, 2026-10-12) — Lo que impedirá liquidar. Vacío cuando nada
   * bloquea. Hoy el único código es `NOVEDADES_PENDIENTES_EN_PERIODO`.
   *
   * Es distinto de `pendientes_por_aprobar`: ese avisa del impacto y deja
   * liquidar; este lo impide. Tampoco filtra `afecta_nomina`: una ausencia
   * PENDIENTE con el flag en `false` también deja el día como falta mientras
   * nadie la apruebe.
   */
  bloqueos?: BloqueoLiquidacion[];
  /**
   * §4.4 — Cosechas de ESTE colaborador dentro del período con gajos sin
   * cargar a ningún camión. `total_alta > 0` implica que se liquida DE MENOS.
   * El objeto siempre llega (nunca null) — si no hay pendientes, `total_alta`
   * y `total_baja` son 0 y `cosechas[]` viene vacío.
   */
  alertas_cosecha?: {
    total_alta: number;
    total_baja: number;
    /** Todas las cosechas con pendientes, ALTA y BAJA. NO usarlo junto a `total_alta`. */
    total_gajos_pendientes_enviar: number;
    /** 2026-12-10 — Gajos pendientes de las cosechas ALTA. Es la cifra que acompaña a `total_alta`. */
    total_gajos_pendientes_alta?: number;
    /** 2026-12-10 — De esos, los que no se pagan. `0` = todo se liquida. */
    total_gajos_fuera_de_liquidacion_alta?: number;
    /** 2026-12-10 — Texto del aviso, ya con la distinción hecha. `null` si `total_alta = 0`. */
    mensaje?: string | null;
    cosechas: Array<{
      cosecha_id: number;
      fecha: string;
      lote: string;
      sublote: string | null;
      gajos_reportados: number;
      gajos_asignados_a_viajes: number;
      gajos_pendientes_enviar: number;
      /**
       * 2026-12-10 — Lo que la nómina paga de la cosecha completa:
       * `gajos_reconteo ?? gajos_reportados`, antes de repartir entre la
       * cuadrilla. NO es `gajos_asignados_a_viajes`.
       */
      gajos_a_liquidar?: number;
      /** 2026-12-10 — Gajos sin camión que NO se pagan. `0` si la cosecha nunca se cargó. */
      gajos_fuera_de_liquidacion?: number;
      /** 2026-12-10 — `true` cuando no se descuenta nada: solo falta despachar. */
      se_liquida_completa?: boolean;
      /** 2026-12-10 — Texto listo para la línea de la cosecha. */
      mensaje?: string;
      alerta_despacho: 'ALTA' | 'BAJA';
      ajuste_gajos: {
        accion: 'MANTENIDO' | 'CLAVIJO' | 'REASIGNADO';
        motivo: string | null;
        ajustado_por: string | null;
        ajustado_at: string | null;
      } | null;
    }>;
  };
  empleado: {
    id: number;
    nombre_completo: string;
    documento: string;
    cargo: string;
    /** null = operario de tercero (sin deducciones legales ni subsidio). */
    salario_tipo: SalarioTipo | null;
    predio: { id: number; nombre: string } | null;
    /** Solo presente para operarios. */
    tercero?: { id: number; razon_social: string };
  };
  /**
   * §9.9 — Días de descanso (dominicales + festivos) que el colaborador
   * ganó dentro del período. Regla art. 173 num. 1 (todo o nada): si faltó
   * sin justa causa a algún día laboral de la semana previa a un descanso,
   * se pierde ese descanso; queda en `dias_descanso_perdidos` con motivo.
   * Todos los campos son opcionales para no romper si el backend responde
   * en versión antigua.
   */
  dias_descanso_ganados?: number;
  dias_descanso_perdidos?: number;
  total_dominicales?: number;
  total_festivos?: number;
  total_recargo_dominical?: number;
  total_recargo_festivo?: number;
  /** Escalón legal aplicado (75/80/90/100). Vigente desde §9.9 tabla. */
  porcentaje_recargo_dominical?: number;
  /** §9.9 — Días efectivamente trabajados (jornal o cosecha), sin contar descansos. */
  dias_productivos?: number;
  /** §9.9 — Días de descanso PAGADOS (resultado = PAGADO). */
  dias_descanso_pagados?: number;
  /** §9.9 — Días de descanso trabajados por el colaborador. */
  dias_descanso_trabajados?: number;
  /**
   * §9.9 — INFORMATIVO. Lo que el trabajador habría recibido de no haber
   * faltado. Nunca se resta de nada; explica el "por qué me pagaron menos".
   * Se emite también para FIJO (donde total_dominicales = 0).
   */
  total_descanso_perdido?: number;
  /**
   * §9.9 art. 179 par. 1 — HABITUAL (≥3 descansos trabajados/mes),
   * OCASIONAL (1-2), NINGUNO (0). Informativo. HABITUAL genera además
   * descanso compensatorio (art. 181), NO gestionado por este módulo.
   */
  clasificacion_descanso?: 'HABITUAL' | 'OCASIONAL' | 'NINGUNO' | string;
  /**
   * Serie día por día. `resultado` es la fuente autoritativa; `pagado`
   * queda como alias para compat con la primera versión del contrato.
   */
  detalle_dominicales_festivos?: Array<{
    fecha: string;
    tipo: 'DOMINICAL' | 'FESTIVO';
    /** true si resultado = PAGADO. Alias de conveniencia. */
    pagado: boolean;
    valor_descanso: number;
    valor_recargo: number;
    porcentaje_recargo: number;
    /**
     * 2026-12-22 — Nombre de la novedad que dejó el día sin descanso, listo
     * para pintar: "Permiso no remunerado", "Incapacidad EPS", "Vacaciones".
     * Sale del catálogo de motivos de la finca, así que no es un código y no
     * hay lista fija de valores. `null` en `PAGADO` y en
     * `PERDIDO_INASISTENCIA`, y también mientras el backend no lo mande.
     */
    motivo?: string | null;
    nombre_festivo?: string | null;
    // ─── Campos §9.9 extendidos (opcionales para no romper) ────────────
    /** Nombre del festivo o "Descanso dominical". */
    nombre?: string;
    /** true si el festivo cayó en domingo (se paga UNA vez, §9.9). */
    coincide_domingo?: boolean;
    /** true si el trabajador trabajó ese día. */
    trabajado?: boolean;
    /** Valor base del día (art. 176). */
    valor_dia_base?: number;
    /** SEMANA | SEMANA_ANTERIOR | PERIODO | SMLV | CERO | SALARIO_FIJO */
    origen_promedio?: string;
    /** Ventana lunes-sábado usada (art. 176). */
    ventana_inicio?: string;
    ventana_fin?: string;
    dias_trabajados_ventana?: number;
    dias_laborables_ventana?: number;
    /** Faltas dentro de la ventana (art. 173 num. 1). */
    dias_falta_injustificada?: number;
    /** PAGADO | PERDIDO_INASISTENCIA | SUSPENDIDO_INCAPACIDAD */
    resultado?:
      | 'PAGADO'
      | 'PERDIDO_INASISTENCIA'
      | 'SUSPENDIDO_INCAPACIDAD'
      /** PR-L8: el día cae dentro de vacaciones. Sin valor y sin pérdida. */
      | 'SUSPENDIDO_VACACIONES'
      | string;
    /** Base del cálculo del recargo (art. 179). */
    base_recargo?: number;
    /** AUTOMATICO | HORA_EXTRA_MANUAL (cuando HRD/RND ya cubren). */
    origen_recargo?: string;
    observacion?: string | null;
  }>;
  /**
   * §9.9 y PLAN_AUSENCIAS_IMPLICITAS §1.4 — Advertencias no bloqueantes del
   * preview. Un array vacío o `undefined` = todo limpio. El frontend nunca
   * bloquea por estas, solo las muestra.
   */
  advertencias?: Array<{
    codigo?:
      | 'CALENDARIO_FESTIVOS_DESACTUALIZADO'
      | 'RECARGO_DOMINICAL_DESACTUALIZADO'
      | 'DESCANSO_DOMINICAL_PERDIDO'
      | 'FALTAS_NO_REGISTRADAS_EN_PLANILLA'
      | 'PLANILLAS_SIN_APROBAR_EN_EL_RANGO'
      /**
       * 2026-09-23 — Ni un jornal, ni una cuadrilla, ni una novedad en todo
       * el período. Es el caso extremo de `FALTAS_NO_REGISTRADAS_EN_PLANILLA`
       * y **liquida en cero**: al FIJO le quedan solo los festivos. Antes ese
       * mismo FIJO cobraba la quincena completa en silencio, porque un día
       * sin planilla se leía como "la finca no operó".
       *
       * Si el colaborador sí trabajó, hay que registrar las planillas (o la
       * novedad) antes de liquidar. Trae las fechas en `detalle`.
       */
      | 'COLABORADOR_SIN_REGISTRO_EN_EL_PERIODO'
      /**
       * PR-L8 — Hay jornal o cosecha registrados en días que Liquidaciones
       * ya pagó como vacaciones. El jornal se liquida igual: o la planilla
       * está mal, o las vacaciones se interrumpieron. Trae `fechas[]` y
       * `comprobantes[]` en `detalle`.
       *
       * PR-L15: el `detalle` lleva además `doble_pago` y
       * `fechas_doble_pago[]`. Con `doble_pago` el día cae en un tramo que
       * **esta nómina paga**, así que paga el jornal y el día de vacaciones:
       * hay que corregir la planilla o anular y re-liquidar las vacaciones.
       */
      | 'VACACIONES_CON_TRABAJO_REGISTRADO'
      /**
       * 2026-10-26 — Un evento de incapacidad EPS pasó del día 180 dentro
       * del período. Ahí cambia el pagador: ya no es la EPS sino el fondo
       * de pensiones. La nómina sigue liquidando al 50 % (CST art. 227) y
       * pide confirmar el trámite. `fechas` trae el inicio del evento y el
       * último día dentro del período. No bloquea (doc §9.6).
       */
      | 'INCAPACIDAD_EPS_SUPERA_180_DIAS'
      /**
       * Dos incapacidades EPS separadas por 1 a 3 días. Si son el mismo
       * evento médico registrado en tramos, cada tramo reinicia los 2 días
       * al 100 % y se liquida de más: conviene consolidarlo en una sola.
       */
      | 'INCAPACIDAD_EPS_POSIBLE_FRAGMENTACION'
      /**
       * 2026-11-11 — Hay jornal o cosecha en días cubiertos por una ausencia
       * remunerada. Esos días se liquidan como trabajados y la licencia deja
       * de pagarlos, así que o la planilla está mal o la novedad se acortó.
       * Trae `fechas[]` y `ausencias[]` en `detalle`.
       */
      | 'AUSENCIA_REMUNERADA_CON_TRABAJO_REGISTRADO'
      /**
       * 2026-11-28 — El colaborador tiene varias labores de jornal fijo el
       * mismo día y solo se paga la de mayor valor. Informativa: explica una
       * cifra menor, no pide ninguna decisión. Trae `fechas[]`.
       */
      | 'JORNALES_MISMO_DIA_UNIFICADOS'
      /**
       * 2026-12-01 — El interruptor del complemento está apagado y había
       * complemento que pagar, en una nómina que no cierra el mes. Explica
       * por qué salud y pensión no bajan con el bruto.
       */
      | 'COMPLEMENTO_SMLV_NO_APLICADO'
      /**
       * 2026-12-01 — La nómina cierra el mes y, con la decisión tomada, el
       * mes queda bajo el mínimo proporcional. Es la que después detiene el
       * cierre con 409 `NOMINA_BAJO_MINIMO_MENSUAL`.
       */
      | 'GARANTIA_MINIMO_MES_NO_CUMPLIDA'
      /**
       * 2026-12-01 — La nómina cierra el mes pero el colaborador tiene una
       * fila sin liquidar en una nómina anterior: el mes no se pudo medir.
       */
      | 'GARANTIA_MINIMO_MES_INCOMPLETA'
      /**
       * 2026-12-14 — La nómina es de un año distinto del vigente de la finca,
       * así que se liquidó con el salario mínimo y el auxilio legales de **su**
       * año (§14 de API_PARAMETRICAS). No hay nada que decidir: es el caso de
       * la segunda quincena de diciembre liquidada en enero. Trae `anio`,
       * `anio_config`, `salario_minimo` y `auxilio_transporte`.
       */
      | 'PARAMETROS_LEGALES_DE_OTRO_ANIO'
      /**
       * 2026-12-14 — Igual que el anterior, pero el backend no tiene los
       * valores legales de ese año: se liquidó con los de la finca. Lo normal
       * en enero, antes de actualizar las constantes legales.
       */
      | 'PARAMETROS_LEGALES_SIN_HISTORIAL'
      | string;
    mensaje?: string;
    /**
     * §5.1 manda las del **preview** como `{code, message}`, en inglés, y
     * §6.1 las de `GET /nominas/{id}` como `{codigo, mensaje}`. Los dos
     * nombres viajan aquí porque el banner los lee indistintamente: leer
     * solo `mensaje` dejaba el recuadro del preview pintado y sin texto.
     */
    code?: string;
    message?: string;
    detalle?: unknown;
    /** `FALTAS_NO_REGISTRADAS_EN_PLANILLA` y las de vacaciones traen fechas. */
    fechas?: string[];
    /** `VACACIONES_CON_TRABAJO_REGISTRADO`: los comprobantes afectados. */
    comprobantes?: string[];
    /** PR-L15 — El día cae en un tramo que esta nómina paga. */
    doble_pago?: boolean;
    fechas_doble_pago?: string[];
    /**
     * PR-V2 (2026-11-19) — Primer día trabajado dentro del disfrute, lo que
     * `enlaces.interrumpir` ya trae como `fecha_reintegro`.
     */
    fecha_reintegro_sugerida?: string | null;
    interrumpible?: boolean;
    enlaces?: {
      detalle?: string;
      interrumpir?: string | null;
      anular?: string | null;
    };
    /** Una entrada por vacación: un período puede cruzar dos. */
    vacaciones?: VacacionTrabajadaEnNomina[];
    /**
     * `true` ⇒ el cierre responderá 409. En
     * `VACACIONES_CON_TRABAJO_REGISTRADO` por la vacación trabajada; en
     * `PLANILLAS_SIN_APROBAR_EN_EL_RANGO` porque **este** colaborador está
     * en una planilla sin aprobar de un día mixto (2026-12-01).
     */
    bloquea_cierre?: boolean;
    /**
     * 2026-12-01 — Desglose de `PLANILLAS_SIN_APROBAR_EN_EL_RANGO`. Un día
     * **mixto** es el caso grave: ya hay otra planilla aprobada ese día, así
     * que el día cuenta como laborable y a quien solo aparece en la planilla
     * sin aprobar le sale una falta que no existe.
     */
    dias_mixtos?: number;
    dias_solo_borrador?: number;
    fechas_mixtas?: string[];
    /**
     * Una entrada por fecha con las planillas aprobadas y las que no. Llega
     * en `detalle`, que es `unknown` porque cada código manda otra forma:
     * leerlo con `diasConPlanillaSinAprobar()` de `utils/planillasEnBorrador`.
     */
    /** Días mixtos de los 6 días previos: pueden costar el dominical. */
    semana_previa?: DiaConPlanillaSinAprobar[];
    /** Planillas sin aprobar de días mixtos donde está **este** colaborador. */
    colaborador_en_borrador?: PlanillaDelDiaEnBorrador[];
    /**
     * 2026-12-14 — `PARAMETROS_LEGALES_DE_OTRO_ANIO` y
     * `PARAMETROS_LEGALES_SIN_HISTORIAL` traen los mismos cuatro campos que
     * `parametros_legales`, para que el aviso se explique solo.
     */
    anio?: number;
    anio_config?: number | null;
    salario_minimo?: number;
    auxilio_transporte?: number;
  }>;

  /**
   * PLAN_AUSENCIAS_IMPLICITAS §1.3 — Días con `Operacion` APROBADA donde el
   * colaborador no aparece y no tiene ausencia registrada. Se tratan como
   * inasistencia injustificada: descuenta día al FIJO y hace perder el
   * dominical de la semana.
   */
  /**
   * PR-L8 — Bloque de vacaciones. Informativo: no hay devengado ni deducción.
   * Son los días del período que Liquidaciones ya pagó con su comprobante
   * VAC-n y que esta nómina neutraliza. Solo colaboradores internos.
   * `dias_vacaciones` es el conteo comercial (base 360), que es lo que hay
   * que restarle a un `salario × días/30`; puede diferir en un día de los
   * días calendario que pagó el comprobante en meses de 31.
   */
  dias_vacaciones?: number;
  detalle_vacaciones?: DetalleVacacionNomina[] | null;
  /**
   * PR-L15 — Lo que **esta** nómina paga de vacaciones `modo_pago = NOMINA`.
   *
   * `total_vacaciones` es **salario**: ya está dentro de `total_devengado` y
   * del IBC, y sus días (`dias_vacaciones_pagados`) vuelven al piso del SMLV.
   * `total_vacaciones_compensadas` es la compensación en dinero del CST 189:
   * **no** es IBC, va fuera del devengado y dentro del neto, como el subsidio.
   * Los tres valen 0 sin vacaciones `NOMINA`, que es el caso de todo lo
   * anterior a PR-L15.
   */
  total_vacaciones?: number;
  total_vacaciones_compensadas?: number;
  dias_vacaciones_pagados?: number;
  /**
   * PR-L8 — Recargo nocturno ordinario (RN) incluido en `total_recargos`.
   * Se expone aparte porque la base de vacaciones del art. 192 lo suma.
   */
  total_recargo_nocturno?: number;

  dias_injustificados?: number;
  detalle_faltas_injustificadas?: Array<{
    fecha: string;
    /**
     * `NO_REGISTRADO_EN_PLANILLA` hoy; el enum deja sitio a `FUERA_DE_CONTRATO`
     * (Fase 3 del plan) sin romper el contrato.
     */
    origen: 'NO_REGISTRADO_EN_PLANILLA' | 'FUERA_DE_CONTRATO' | string;
    operacion_id: number;
    valor_dia: number;
    /**
     * `DIA_DESCONTADO` para FIJO; `SIN_IMPACTO_DIRECTO` para PRODUCCION
     * (no hay salario fijo que prorratear, pero el dominical igual se pierde).
     */
    impacto: 'DIA_DESCONTADO' | 'SIN_IMPACTO_DIRECTO' | string;
    /** Fecha del domingo que esta falta hizo perder, o `null` si no lo hizo perder. */
    consecuencia_dominical?: string | null;
  }>;

  /**
   * §5.1 — Jornal único por día (2026-11-28). `null` para FIJO y operarios
   * de tercero. `total_jornales` ya viene con la regla aplicada: este bloque
   * solo explica la diferencia con la planilla.
   */
  jornal_unico_diario?: JornalUnicoPreview | null;
}

/** Modalidad de pago con la que se registró un jornal. */
export type TipoPagoJornal = 'POR_PALMA' | 'JORNAL_FIJO';

/** De dónde sale lo que paga o lo que queda absorbido. */
export type OrigenJornalUnico = 'JORNAL' | 'COSECHA';

/**
 * Un ítem dentro del detalle de un día con jornal único.
 *
 * Desde la cosecha por jornal (2026-12-21) ya no es siempre un jornal: llega
 * `origen` y **uno** de los dos ids, con el otro en `null`. Quien arme una
 * clave o un enlace con `jornal_id` tiene que contemplar el `null`.
 */
export interface JornalUnicoItem {
  origen: OrigenJornalUnico;
  jornal_id: number | null;
  /** Id de la fila de `cosecha_cuadrilla` cuando `origen === 'COSECHA'`. */
  cosecha_cuadrilla_id: number | null;
  labor: string;
  /** En una cosecha es el nombre del lote. */
  descripcion: string | null;
  categoria: 'PALMA' | 'FINCA';
  /** Siempre el valor REGISTRADO, tanto en `paga` como en `absorbidos`. */
  valor: number;
}

/**
 * La parte de cosecha por jornal dentro del jornal único (2026-12-21).
 * Todo en `0` en una finca que paga la cosecha por kilo.
 */
export interface JornalUnicoCosecha {
  /** Tarjetas de cosecha por jornal del período. */
  tarjetas: number;
  /** Las que no pagan porque otra del mismo día ya pagó. */
  absorbidas: number;
  valor_registrado: number;
  /** La parte por jornal de `total_cosecha`. */
  valor_pagado: number;
  valor_absorbido: number;
}

/** Un día con al menos un jornal absorbido. */
export interface JornalUnicoDetalleDia {
  fecha: string;
  /** El jornal de mayor valor del día: el único que paga. */
  paga: JornalUnicoItem;
  /** Los que quedaron en 0. */
  absorbidos: JornalUnicoItem[];
}

/**
 * Jornal único por día — §5.1, §5.2 y §9.2 (2026-11-28).
 *
 * `total_jornales` ya viene con la regla aplicada; este bloque solo explica la
 * diferencia con lo registrado en planilla. El frontend no resta nada.
 */
export interface JornalUnicoResumen {
  /** La regla está vigente para algún día con jornales del período. */
  aplica: boolean;
  /** `tenant_config.jornal_unico_diario_desde`. `null` = regla apagada. */
  vigente_desde: string | null;
  dias_afectados: number;
  jornales_absorbidos: number;
  /** Σ de los jornales del período tal como están en planilla. */
  valor_registrado: number;
  /** Lo que paga la nómina. Igual a `total_jornales`. */
  valor_pagado: number;
  /** `valor_registrado − valor_pagado`. */
  valor_absorbido: number;

  // ─── Cosecha por jornal (2026-12-21) ──────────────────────────────────
  /**
   * 2026-12-21 — La cosecha pagada por jornal. Los cuatro campos de arriba
   * siguen contando SOLO jornales, así que para "cuánto no se suma" hay que
   * usar los dos totales combinados de abajo, no `valor_absorbido`.
   *
   * Opcional: falta en un backend anterior al despliegue.
   */
  cosecha?: JornalUnicoCosecha;
  /** Jornales + tarjetas de cosecha absorbidas. */
  total_absorbidos?: number;
  /** Lo que no se suma, entre jornales y cosecha. */
  valor_absorbido_total?: number;
}

/** El bloque del preview, que además trae el detalle por día. */
export interface JornalUnicoPreview extends JornalUnicoResumen {
  /** Solo los días con jornales absorbidos. `[]` si no hay ninguno. */
  detalle: JornalUnicoDetalleDia[];
}

export interface FilaResumenTrabajo {
  fecha: string;
  lote?: string;
  sublote?: string;
  cosecha?: string;
  /**
   * §5.2 — Racimos REPORTADOS en campo por la cuadrilla completa. Es el número
   * bruto de entrada; la liquidación real usa `racimos_verificados`.
   */
  racimos?: number;
  /** Promedio kg/gajo snapshot (informativo). */
  promedio_kg?: number;
  peso_kg?: number;
  precio_kg?: number;
  /**
   * §5.2 — Valor BRUTO de la cosecha ENTERA (cuadrilla completa). NO es lo
   * que cobra el colaborador: usa el promedio snapshot y `racimos`, mientras
   * que `jornal` usa `promedio_liquidacion` y `racimos_verificados`. Son dos
   * varas distintas a propósito — no derivar `jornal` de esto.
   */
  total_cosecha?: number;
  /** §5.2 — Lo que efectivamente cobra ESTE empleado. Pintar tal cual. */
  jornal: number;
  palmas?: number;
  descripcion?: string;

  // ─── §5.2 campos nuevos (opcionales por retro-compat) ─────────────────
  /**
   * Conteo del RECONTEO del viaje. Es lo que efectivamente PAGA (a diferencia
   * de `racimos`, que es lo reportado). Si difiere, el frontend debería
   * mostrar el ajuste (p.ej. "412 → 415").
   */
  racimos_verificados?: number;
  /** N personas entre las que se reparte la cosecha. */
  cuadrilla?: number;
  /**
   * Porción del empleado: `racimos_verificados / cuadrilla` — fracción
   * EXACTA con hasta 4 decimales (415 / 2 = 207.5), **ya no es entero**
   * desde 2026-09-04 (antes se truncaba con floor y el gajo impar no se le
   * pagaba a nadie). Es la cifra que multiplica el jornal.
   */
  racimos_empleado?: number;
  /**
   * Promedio kg/gajo que se usó al liquidar. Puede ser `null` cuando no
   * hay conciliación disponible.
   *   jornal = racimos_empleado × promedio_liquidacion × precio_kg
   */
  promedio_liquidacion?: number | null;

  // ─── §5.2 jornal único por día (2026-11-28) ───────────────────────────
  // Desde la cosecha por jornal (2026-12-21) las filas de `cosecha` también
  // los traen; antes eran exclusivos de plateo, poda, fertilizacion, sanidad,
  // otros y finca.
  /** Id del jornal. `undefined` en una fila de cosecha. */
  jornal_id?: number;
  /**
   * 2026-12-21 — Id de la fila de `cosecha_cuadrilla`, para cruzar con
   * `jornal_unico_diario.detalle`. Solo en las filas de cosecha.
   */
  cosecha_cuadrilla_id?: number;
  /**
   * Modalidad con la que se registró, del snapshot `jornales.tipo_pago` o
   * `cosecha_cuadrilla.tipo_pago`. Es el discriminador de la regla: solo los
   * `JORNAL_FIJO` se absorben. En una cosecha, `POR_PALMA` significa por kilo.
   */
  tipo_pago?: TipoPagoJornal;
  /**
   * 2026-12-21 — Atajo del backend: `tipo_pago === 'JORNAL_FIJO'`. En una fila
   * con `true` no hay promedio ni precio por kg que pintar, va la tarifa.
   */
  es_por_jornal?: boolean;
  /** El valor que tiene el jornal en la planilla, se pague o no. */
  jornal_registrado?: number;
  /**
   * Otro jornal `JORNAL_FIJO` del mismo día vale más y es el que paga.
   * Cuando es `true`, `jornal` llega en 0 y la fila **sigue visible**: el
   * colaborador hizo ese trabajo y el desprendible tiene que mostrarlo.
   */
  absorbido?: boolean;
  /**
   * Lo que sí pagó ese día. `null` cuando esta fila no se absorbió.
   *
   * 2026-12-21 — Cambió de forma: antes `jornal_id` era siempre un número y
   * ahora puede ser una cosecha la que absorbe, así que llega **uno** de los
   * dos ids y el otro en `null`.
   */
  absorbido_por?: {
    jornal_id: number | null;
    cosecha_cuadrilla_id?: number | null;
    labor: string;
    valor: number;
  } | null;
  /**
   * Sale del snapshot `tipo_pago`, no de "tiene palmas".
   *
   * Un `JORNAL_FIJO` que registró palmas como dato agronómico llega con
   * `false`, `palmas` con su número y `precio_palma` en `null`: las palmas
   * se muestran informativas, sin precio.
   */
  es_por_palma?: boolean;
  precio_palma?: number | null;
  total_palmas?: number | null;
}

export interface CategoriaResumenTrabajo {
  filas: FilaResumenTrabajo[];
  subtotal_valor?: number;
  /**
   * §5.2 — Lo que la categoría PAGA. Desde el jornal único por día
   * (2026-11-28) puede ser menor que `subtotal_registrado`. Pintar este, no
   * sumar `filas[].jornal` en el cliente.
   */
  subtotal_jornal: number;
  /** §5.2 — Σ `jornal_registrado` de la categoría: lo que dice la planilla. */
  subtotal_registrado?: number;
  subtotal_racimos?: number;
  /** §5.2 — Suma de `racimos_verificados` de todas las filas de la categoría. */
  subtotal_racimos_verificados?: number;
  /** §5.2 — Suma de `racimos_empleado`. */
  subtotal_racimos_empleado?: number;
  subtotal_peso?: number;
  subtotal_palmas?: number;
}

export interface ResumenTrabajo {
  cosecha: CategoriaResumenTrabajo;
  plateo: CategoriaResumenTrabajo;
  poda: CategoriaResumenTrabajo;
  fertilizacion: CategoriaResumenTrabajo;
  sanidad: CategoriaResumenTrabajo;
  otros: CategoriaResumenTrabajo;
  finca: CategoriaResumenTrabajo;
  /**
   * `total_jornales + total_cosecha` de la liquidación: LO PAGADO. No
   * recalcularlo sumando `jornal_registrado`.
   */
  total_general: number;
  /**
   * §5.2 — Mismo bloque del preview, sin `detalle`. `null` para FIJO y
   * operarios de tercero, a los que la regla no aplica.
   */
  jornal_unico_diario?: JornalUnicoResumen | null;
}

export interface BonificacionInput {
  /**
   * 2026-12-14 (doc §5.3) — Concepto de bonificación del catálogo de la
   * finca (`BONIFICACION_FIJA` o `BONIFICACION_VARIABLE`). Sin él la fila es
   * texto libre, queda bajo el genérico `BONIFICACION` y `nombre` pasa a ser
   * obligatorio. El concepto solo clasifica: el cálculo no cambia.
   */
  concepto_id?: number;
  /** Con concepto es un detalle opcional; sin concepto es obligatorio. */
  nombre?: string;
  valor: number;
}

export interface DeduccionVoluntariaInput {
  concepto_id: number;
  valor: number;
  observacion?: string;
  /**
   * Vincula la deducción a **una cuota** de préstamo (doc §5.3 + §15). El
   * backend la marca APLICADA y baja el saldo; si era la última, el préstamo
   * queda PAGADO. La cuota no tiene que ser de este período: se puede
   * adelantar una futura.
   *
   * ⚠ `valor` debe ser **exactamente** el `monto` de la cuota. Desde
   * 2026-10-14 un valor distinto responde 422 `PRESTAMO_VALOR_NO_COINCIDE`:
   * lo que se le descuenta al colaborador tiene que ser lo que baja el saldo.
   * Un valor en 0 ya no "omite" la cuota en silencio; para omitirla no se
   * envía.
   *
   * Errores: `PRESTAMO_CUOTA_NO_PENDIENTE`, `PRESTAMO_CUOTA_EMPLEADO_MISMATCH`,
   * `PRESTAMO_NO_VIGENTE`, `PRESTAMO_VALOR_NO_COINCIDE`. Desde 2026-12-15, si
   * otra operación aplica una de esas cuotas en el mismo instante, responde
   * 409 `CUOTA_YA_APLICADA` (o `PRESTAMO_NO_VIGENTE`) y no guarda nada.
   */
  prestamo_cuota_id?: number;
  /**
   * Descuenta **todo el saldo** del préstamo en un solo renglón: todas sus
   * cuotas pendientes pasan a APLICADA bajo este concepto y el préstamo queda
   * PAGADO. Exige `saldar: true` y `valor` igual a
   * `prestamos_vigentes[].saldo_pendiente`.
   *
   * Excluyente con `prestamo_cuota_id` en el mismo ítem.
   */
  prestamo_id?: number;
  /** Obligatorio junto a `prestamo_id`; sin él el backend responde 422. */
  saldar?: boolean;
}

export interface LiquidarPayload {
  dias_trabajados?: number;
  bonificaciones?: BonificacionInput[];
  deducciones_voluntarias?: DeduccionVoluntariaInput[];
  /**
   * 2026-12-01 — Interruptor del complemento de salario mínimo. **Solo
   * PRODUCCION**: en FIJO y operarios el backend responde 422, así que solo
   * se manda cuando el preview trajo `garantia_smlv`. Ausente deja mandar lo
   * guardado en la fila o la regla de la empresa.
   */
  aplicar_complemento_smlv?: boolean;
  /**
   * 2026-12-30 (ENTREGA_FRONT_EXCLUIR_DEDUCCIONES_LEGALES §4) — Deducciones
   * de ley que no se descuentan. Mandar **solo si el usuario tocó el
   * control**: ausente conserva lo guardado en la fila, `[]` restablece
   * todas. Exige el permiso `nomina.excluir_deducciones`.
   */
  excluir_deducciones_legales?: ClaveDeduccionLegal[];
  /** Opcional, hasta 500 caracteres. Solo si el usuario escribió algo. */
  motivo_exclusion_deducciones?: string;
}

export interface DesprendibleData {
  finca: string;
  empleado: {
    id: number;
    nombre_completo: string;
    documento: string;
    cargo: string;
    /** null = operario de tercero. */
    salario_tipo: SalarioTipo | null;
    salario_base: number;
  };
  nomina: {
    id: number;
    periodo_label: string;
    mes: number;
    anio: number;
    quincena: number | null;
    tipo_pago: Periodicidad;
    fecha_inicio: string;
    fecha_fin: string;
    estado: EstadoNomina;
    /** §16 — `true` en una nómina que entró por el cargue del histórico. */
    historico?: boolean;
    origen?: 'MANUAL' | 'IMPORTACION';
  };
  liquidacion: {
    fecha: string;
    fecha_humana: string;
    liquidado_por: string;
    dias_trabajados: number;
    total_jornales: number;
    total_cosecha: number;
    /**
     * §9.2 — Garantía del SMLV para quien gana por producción. Ausente en
     * nóminas liquidadas antes del cambio, y en las que no lo aplicaron.
     */
    complemento_smlv?: number;
    total_horas_extra: number;
    total_recargos: number;
    total_incapacidades: number;
    /** Las remuneradas por tipo; `valor` puede ser `null`. */
    ausencias_remuneradas_resumen?: AusenciaRemuneradaResumen[];
    /** El nombre de la línea única de `total_incapacidades`. */
    etiqueta_ausencias_remuneradas?: string;
    subsidio_transporte: number;
    /**
     * PR-N6 — Días con los que se calculó el auxilio, leídos de
     * `nomina_empleado.dias_auxilio` congelada al liquidar. `null` o ausente =
     * fila liquidada antes de PR-N6, donde la base fue `dias_trabajados`; es
     * distinto de `0`, que significa sin auxilio.
     */
    dias_auxilio_transporte?: number | null;
    dias_ausencia_remunerados_con_auxilio?: number;
    /**
     * §16 — Cómo se pagó la cosecha en una nómina importada, tal como lo
     * trajo el archivo. El PDF imprime "1.000 gajos × 14,8000 kg/gajo =
     * 14.800,00 kg" bajo los devengados. `null` en una nómina del sistema,
     * que arma su resumen de trabajo en vivo.
     */
    cosecha_historica?: { gajos: number; promedio_kg_gajo: number; kg: number } | null;
    total_devengado: number;
    total_bonificaciones: number;
    total_deducciones: number;
    total_neto: number;
    bonificaciones: {
      codigo?: string;
      nombre: string;
      valor: number;
      observacion?: string;
      /**
       * 2026-12-14 (doc §6.2) — Con qué concepto se guardó la fila, para
       * reconstruirla al re-liquidar. `undefined` en un backend anterior.
       */
      concepto_id?: number | null;
      /** `true` = texto libre bajo el concepto genérico `BONIFICACION`. */
      es_generica?: boolean;
      /** Texto listo para pintar, el mismo que imprime el PDF. */
      etiqueta?: string;
    }[];
    deducciones: {
      codigo: string;
      nombre: string;
      /**
       * Solo SALUD, PENSIÓN y FSP calculadas por el motor los traen. En una
       * deducción manual y en toda nómina importada llegan en `null` (doc
       * §6.2), y entonces el paréntesis no se imprime: lo contrario daba
       * "(null% sobre $0)" en pantalla.
       */
      porcentaje?: number | null;
      base?: number | null;
      valor: number;
      es_manual: boolean;
      observacion?: string;
      /**
       * 2026-11-19 (§6.2) — Con que se descontó el prestamo, para reconstruir
       * la fila al re-liquidar: `prestamo_cuota_id` = una cuota;
       * `prestamo_id` + `saldar` = todo el saldo. Las demas llegan en `null`.
       */
      prestamo_cuota_id?: number | null;
      prestamo_id?: number | null;
      saldar?: boolean;
    }[];
    /**
     * Mismo shape que en el preview (§5.1). En el desprendible la fuente es
     * la BD (registros ya con `nomina_id` porque la nómina está CERRADA).
     * Array vacío `[]` si el empleado no tuvo horas extras en el período.
     */
    detalle_horas_extra?: DetalleHoraExtraPreview[];
    /**
     * 2026-12-30 (§6.2) — Lo que no se descontó por decisión de quien
     * liquidó. `null` o ausente = se descontó todo. `deducciones[]` sigue
     * trayendo solo lo que sí se descontó.
     */
    deducciones_legales_excluidas?: DeduccionesLegalesExcluidas | null;
    /**
     * Detalle de ausencias en el desprendible (§6.2). En este endpoint el
     * campo `dias_calendario` reemplaza a `dias_en_rango` — son los días
     * totales de la ausencia, no los que caen en el período.
     * Array vacío `[]` si no hubo ausencias.
     */
    detalle_ausencias?: (Omit<DetalleAusenciaPreview, 'dias_en_rango' | 'valor_calculado' | 'afecta'> & {
      dias_calendario: number;
      /**
       * 2026-11-11 — Días que paga esta fila: el calendario del rango menos
       * los días con trabajo registrado. Es el que va en la columna "Días".
       * Ausente en una respuesta anterior a ese cambio; ahí se cae a
       * `dias_calendario`.
       */
      dias_en_rango?: number;
      /**
       * PR-N3 — Una parcial nunca entró al cálculo (no está en el preview)
       * pero quedó LIQUIDADA en esta nómina y se lista como informativa, con
       * `dias_calendario: 0` y sin valor.
       */
      afecta: 'INCAPACIDAD' | 'DESCUENTO' | 'SIN_PAGO' | 'INFORMATIVA';
      parcial?: boolean;
      hora_inicio?: string | null;
      hora_fin?: string | null;
    })[];
    /**
     * §9.9 — Desglose de descansos en el desprendible. Coincide con lo que
     * quedó congelado en `nomina_empleado_descanso` al liquidar. Vacío si el
     * colaborador no tuvo descansos en el período o si la nómina se liquidó
     * antes del cambio §9.9.
     */
    dias_descanso_ganados?: number;
    dias_descanso_perdidos?: number;
    total_dominicales?: number;
    total_festivos?: number;
    total_recargo_dominical?: number;
    total_recargo_festivo?: number;
    porcentaje_recargo_dominical?: number;
    /** §9.9 — Días productivos. */
    dias_productivos?: number;
    dias_descanso_pagados?: number;
    dias_descanso_trabajados?: number;
    /** §9.9 — Informativo. Nota al pie del desprendible cuando > 0. */
    total_descanso_perdido?: number;
    clasificacion_descanso?: 'HABITUAL' | 'OCASIONAL' | 'NINGUNO' | string;
    detalle_descansos?: Array<{
      fecha: string;
      tipo: 'DOMINICAL' | 'FESTIVO';
      pagado: boolean;
      valor_descanso: number;
      valor_recargo: number;
      porcentaje_recargo: number;
      /**
       * 2026-12-22 — Nombre de la novedad que dejó el día sin descanso. En
       * filas liquidadas antes de esa fecha llega `null`: la traza no se
       * recalcula y solo vuelve si la fila se reliquida.
       */
      motivo?: string | null;
      nombre_festivo?: string | null;
      // Extras opcionales (mismo shape que preview.detalle_dominicales_festivos)
      nombre?: string;
      coincide_domingo?: boolean;
      trabajado?: boolean;
      valor_dia_base?: number;
      origen_promedio?: string;
      ventana_inicio?: string;
      ventana_fin?: string;
      dias_trabajados_ventana?: number;
      dias_laborables_ventana?: number;
      dias_falta_injustificada?: number;
      resultado?: string;
      base_recargo?: number;
      origen_recargo?: string;
      observacion?: string | null;
    }>;
    /**
     * PLAN_AUSENCIAS_IMPLICITAS §1.6 — Días no laborados sin novedad
     * registrada. Sección propia del desprendible, con encabezado distinto
     * a `detalle_ausencias` porque legalmente no es lo mismo: no tiene
     * tipo, ni soporte, ni aprobación.
     */
    dias_injustificados?: number;
    detalle_faltas_injustificadas?: Array<{
      fecha: string;
      origen: string;
      operacion_id: number;
      valor_dia: number;
      impacto: string;
      consecuencia_dominical?: string | null;
    }>;
    /**
     * PR-L8 — Linea informativa sin valor del desprendible:
     * "VACACIONES (n DÍA(S)) — VAC-n · pagadas por liquidaciones".
     * No es un devengado. Sin ella el trabajador no puede explicarse por
     * qué su quincena trae menos días.
     */
    dias_vacaciones?: number;
    detalle_vacaciones?: DetalleVacacionNomina[] | null;
    /**
     * PR-L15 — Un tramo con `pagada_aqui` se imprime **con valor**; los de
     * una vacación `DIRECTO` siguen siendo la línea informativa. La
     * compensación sale en la nómina del inicio y el total bruto la suma.
     */
    total_vacaciones?: number;
    total_vacaciones_compensadas?: number;
    total_recargo_nocturno?: number;
  };
  resumen_trabajo: ResumenTrabajo | null;
}

// ─── Paso 3 — Validar Cosecha (doc §4) ────────────────────────────────────────

/**
 * Detalle de una cosecha individual del colaborador en el período (doc §4.1).
 * Comparación gajos/kg trabajados vs gajos/kg verificados (extractora).
 */
export interface ValidacionCosechaItem {
  fecha: string;
  lote: string;
  sublote: string | null;
  /** `viaje.numero_remision_extractora` — null si no hay viaje vinculado. */
  remision: string | null;
  gajos_trabajados: number;
  gajos_verificados: number;
  diferencia_gajos: number;
  /** §4.1 — Miembros activos de la cuadrilla de esa cosecha (N). */
  n_cuadrilla?: number;
  /**
   * §4.1 — Porción de ESTE cuadrillero: `gajos_verificados / N`, exacta
   * (157.5 si son 315 entre 2). Es la base de `kg_trabajado` y
   * `kg_extractora` de la fila.
   */
  gajos_persona?: number;
  /**
   * §4.1 — Split parcial: cuántos viaje_detalle activos de esta cosecha
   * pertenecen a viajes que aún no están FINALIZADOS. Si > 0, `kg_extractora`
   * está incompleto.
   */
  splits_pendientes?: number;
  /** §4.1 — true si ningún viaje FINALIZADO tocó esta cosecha. */
  sin_despachar?: boolean;
  /**
   * §4.4 — Gajos reportados que NO están cargados a ningún camión. Único
   * caso donde se liquida DE MENOS. Solo alerta si es > 0.
   */
  gajos_pendientes_enviar?: number;
  /**
   * §4.4 (2026-12-10) — De esos pendientes, los que NO entran en la
   * liquidación: `gajos_trabajados − gajos_verificados` cuando hay
   * pendientes. `0` en la cosecha que nunca se cargó a un camión, porque
   * sin reconteo se liquida completa.
   */
  gajos_fuera_de_liquidacion?: number;
  /**
   * §4.4 — Severidad de la alerta:
   *  - "ALTA" → gajos_pendientes_enviar > 10 (probablemente fruta sin despachar)
   *  - "BAJA" → 1..10 (probablemente clavijo, informativa)
   *  - null → sin pendientes
   */
  alerta_despacho?: 'ALTA' | 'BAJA' | null;
  /**
   * §4.4 — Contexto del ajuste MANTENIDO más reciente sobre esta cosecha.
   * `null` si no hay ajuste registrado. Un `MANTENIDO` NO silencia la alerta
   * pero informa al liquidador quién ya miró esta cosecha.
   */
  ajuste_gajos?: {
    accion: 'MANTENIDO' | 'CLAVIJO' | 'REASIGNADO';
    motivo: string | null;
    ajustado_por: string | null;
    ajustado_at: string | null;
  } | null;
  /**
   * (gajos_efectivos / N) × promedio_efectivo_del_lote — reparto EXACTO,
   * sin floor desde 2026-09-04 (§9 API_NOMINA).
   */
  kg_trabajado: number;
  /**
   * §4.1/§4.6 (2026-09-05) — Lo que la báscula recibió de esta cosecha, de
   * TODOS los viajes FINALIZADOS que la tocaron: los del rango con su
   * `promedio_aplicado`, los de otra quincena con el promedio de
   * conciliación (esa porción se reporta en `kg_extractora_fuera_del_periodo`).
   * `0` cuando no hay medición aplicable.
   */
  kg_extractora: number;
  /**
   * §4.6 (2026-09-05) — `kg_trabajado − kg_extractora`. SIEMPRE un número:
   * toda fila concilia contra su viaje sin importar la quincena. El tipo
   * conserva `null` solo por tolerancia contra un backend viejo.
   */
  diferencia_kg: number | null;
  // ─── Campos §4.6 breaking change (opcionales por retro-compat) ────────
  /** `Y-m-d` del viaje vinculado, o `null` si no hay. */
  fecha_viaje?: string | null;
  /** `true` si el viaje llevaba un solo lote (medición real, no estimación). */
  viaje_homogeneo?: boolean;
  /** El kg/gajo con el que se calculó `kg_trabajado` (para toda la quincena). */
  promedio_efectivo?: number;
  /** El kg/gajo que aplicó el viaje al calcular `kg_extractora`. `null` si no hay nada conciliable. */
  promedio_aplicado?: number | null;
  /**
   * §4.6 — De dónde salió `kg_extractora`.
   *  - `PESO_CONFIRMADO`: pesaje manual sobre la cosecha.
   *  - `BASCULA`: viaje homogéneo → medición real.
   *  - `MIXTO`: cosecha partida entre viaje homogéneo y mixto.
   *  - `BASELINE`: viaje mixto → estimación (±6% típico).
   *  - `SIN_DESPACHAR`: no pasó por báscula todavía.
   *  - `FUERA_DEL_PERIODO`: se despachó, pero en otra quincena.
   *  - `FALLBACK_SNAPSHOT`: dato legacy sin `promedio_aplicado`.
   *  - `SIN_DATOS`: no hay medición aplicable.
   */
  origen_kg_extractora?:
    | 'PESO_CONFIRMADO'
    | 'BASCULA'
    | 'MIXTO'
    | 'BASELINE'
    | 'SIN_DESPACHAR'
    | 'FUERA_DEL_PERIODO'
    | 'FALLBACK_SNAPSHOT'
    | 'SIN_DATOS'
    | string;
  /** `true` si la cosecha se despachó pero todos sus viajes son de otra quincena. */
  despachado_fuera_del_periodo?: boolean;
  /**
   * @deprecated §4.6 (2026-09-05) — el backend ya no lo emite: la fila
   * ahora concilia contra su viaje sin importar la quincena de este, y
   * `diferencia_kg` nunca es null. Se mantiene opcional por tolerancia.
   */
  kg_trabajado_fuera_del_periodo?: number;
  /**
   * §4.6 (2026-09-05, opcional) — kg de esta cosecha recibidos por la
   * báscula en viajes de OTRA quincena. Informativo para el expandible.
   */
  kg_extractora_fuera_del_periodo?: number;
  /**
   * §4.6 (2026-09-05, opcional) — con qué se estimó la porción que viajó en
   * otra quincena: `VIAJE_HOMOGENEO` (promedio del propio camión, medición),
   * `ULTIMO_PROMEDIO_LOTE` (última medición del lote anterior al camión),
   * `BASELINE`, `PESO_CONFIRMADO`, `MIXTO` (más de una regla) o `null` si no
   * hay porción cruzada. Texto legible en `describirReglaFueraDelPeriodo`.
   */
  regla_fuera_del_periodo?:
    | 'VIAJE_HOMOGENEO'
    | 'ULTIMO_PROMEDIO_LOTE'
    | 'BASELINE'
    | 'PESO_CONFIRMADO'
    | 'MIXTO'
    | null
    | string;
}

export interface ValidacionCosechaDetalleColaborador {
  tipo: 'EMPLEADO' | 'OPERARIO';
  colaborador_id: number;
  /**
   * §4.1 — true si este cuadrillero está en la nómina que se está validando.
   * Cuando el período tiene varias nóminas, permite atenuar las filas de
   * colaboradores que pertenecen a otra nómina del mismo período.
   */
  en_esta_nomina?: boolean;
  nombre_completo: string;
  cargo: string;
  /** Σ `kg_trabajado` de sus filas, redondeado a 2 por el backend. */
  kg: number;
  /** §4.1 — Σ `gajos_persona` de sus filas, redondeado a 4 por el backend. */
  gajos?: number;
  /**
   * §4.1 — Σ `kg_extractora` de sus filas, redondeado por el backend.
   * La UI no necesita sumar filas para pintar la cabecera del colaborador.
   */
  kg_extractora?: number;
  /** §4.1 — Σ `diferencia_kg` de sus filas, redondeado por el backend. */
  diferencia_kg?: number;
  /** Detalle por cosecha (doc §4.1). */
  cosechas?: ValidacionCosechaItem[];
}

/**
 * Promedios efectivos por lote en esta nómina (doc §4.1).
 *
 * Origen del `promedio_efectivo` (orden de prioridad):
 *  1. `promedio_manual` (override admin en `nomina_promedio_lote`).
 *  2. AVG de las **mediciones** de viaje con fecha en el período.
 *  3. Última medición del lote anterior al período.
 *  4. Baseline del año con `viaje_id IS NULL`.
 *
 * 2026-11-11 — Antes el paso 2 promediaba también los baselines con fecha
 * en el rango y el paso 3 no existía: un lote sin camión homogéneo en la
 * quincena pagaba el baseline del año aunque tuviera meses de mediciones.
 */
export interface ValidacionCosechaPromedioLote {
  lote_id: number;
  lote_nombre: string;
  /**
   * El valor de la prioridad 2, 3 o 4 (el backend resuelve cuál).
   * `null` (2026-11-11) cuando no hay nada que aplicar: ni mediciones ni
   * baseline para ese lote.
   */
  promedio_auto: number | null;
  /** Override manual del admin para esta nómina × lote (null = sin ajuste). */
  promedio_manual: number | null;
  /**
   * El que realmente se usa en los cálculos de pago y cierre: el manual si
   * existe, si no el auto. `null` si tampoco hay auto.
   */
  promedio_efectivo: number | null;
  /**
   * §4.6 — Cuántos viajes homogéneos del rango alimentan `promedio_auto`.
   * `0` = **ninguna medición en el período**: el promedio es una estimación,
   * los dos lados de la comparación usan el mismo número y la diferencia da
   * 0 de forma engañosa. La UI debe marcarlo (F4). Vale 0 en
   * `ULTIMO_PROMEDIO_LOTE`, en `BASELINE` y cuando `origen` es `null`.
   */
  mediciones_bascula?: number;
  /**
   * §4.1 — Procedencia del promedio.
   *  - `BASCULA`: hay mediciones de viaje homogéneo dentro del período.
   *  - `ULTIMO_PROMEDIO_LOTE`: ninguna en el rango; manda la última anterior.
   *  - `BASELINE`: el lote **nunca se ha pesado**.
   *  - `null`: no hay nada que aplicar.
   *
   * 2026-11-11 — `MIXTO` dejó de existir (el baseline ya no se mezcla con
   * las mediciones). El tipo lo tolera por si llega de un backend viejo;
   * `describirOrigenPromedio` lo trata como estimación.
   */
  origen?: 'BASCULA' | 'ULTIMO_PROMEDIO_LOTE' | 'BASELINE' | null | string;
}

/** Bundle calculado de comparación: lo registrado vs el reporte de la extractora. */
export interface ValidacionCosechaBundle {
  total_kg_colaboradores: number;
  /**
   * §4.6 (2026-09-05) — YA VIENE AJUSTADO: incluye lo recibido de viajes de
   * otra quincena por fruta de este período, y excluye lo recibido en este
   * período por fruta de otra quincena. Se pinta directo; el desglose va en
   * los tres campos siguientes.
   */
  total_kg_extractora: number;
  /**
   * §4.6 (2026-09-05) — Fórmula simplificada: `colaboradores − extractora`.
   * El semáforo % se calcula sobre `total_kg_colaboradores` sin restar nada.
   */
  diferencia_kg: number;
  /**
   * @deprecated §4.6 (2026-09-05) — el backend YA NO lo emite. La resta
   * "Despachado fuera" desapareció de la cabecera: el ajuste vive dentro de
   * `total_kg_extractora`. Se mantiene opcional para no romper contra un
   * backend viejo; NUNCA asumir que viene.
   */
  total_kg_despachado_fuera_del_periodo?: number;
  /** §4.6 — Cuántas cosechas se despacharon en viajes de otra quincena. */
  cosechas_despachadas_fuera_del_periodo?: number;
  // ─── §4.6 (2026-09-05) desglose de la extractora ajustada ──────────────
  /** Kg recibidos por viajes cuya fecha cae dentro del período. */
  total_kg_extractora_viajes_del_periodo?: number;
  /** Kg de fruta de ESTE período recibidos en viajes de otra quincena (suma). */
  total_kg_extractora_de_viajes_fuera_del_periodo?: number;
  /** Kg de fruta de OTRA quincena recibidos en viajes de este período (resta). */
  total_kg_extractora_de_cosechas_fuera_del_periodo?: number;
  /** Detalle por camión de la conciliación cruzada entre períodos. */
  viajes_conciliados_entre_periodos?: Array<{
    viaje_id?: number;
    remision?: string | null;
    fecha_viaje?: string;
    kg?: number;
    [k: string]: unknown;
  }>;
  /**
   * §4.1 — Cosechas del período sin ningún viaje FINALIZADO tocándolas.
   */
  cosechas_sin_despachar?: number;
  total_kg_sin_despachar?: number;
  /**
   * §4.4 — Cosechas del período con `gajos_pendientes_enviar > 0`.
   * El frontend debe mostrar banner de advertencia si es > 0 y pedir
   * confirmación explícita antes de cerrar la nómina (cierre irreversible).
   */
  cosechas_con_gajos_pendientes?: number;
  total_gajos_pendientes_enviar?: number;
  /**
   * §4.4 (2026-12-10) — De los pendientes, los que no se pagan. Es lo que
   * decide si el aviso habla de plata perdida o solo de fruta sin despachar.
   */
  total_gajos_fuera_de_liquidacion?: number;
  /**
   * §4.1 — Cuando el período tiene varias nóminas, cuenta cuántos
   * colaboradores del bundle pertenecen a ESTA nómina.
   */
  colaboradores_de_esta_nomina?: number;
  /**
   * §4.1 — Recorte de `total_kg_colaboradores` a los colaboradores de
   * esta nómina. Cuando el período NO está partido, coincide con el total.
   */
  total_kg_de_esta_nomina?: number;
  /** Promedios efectivos por lote del período (con auto/manual/efectivo). */
  promedios_por_lote: ValidacionCosechaPromedioLote[];
  detalle_por_colaborador: ValidacionCosechaDetalleColaborador[];
  /** null si el paso aún no fue confirmado. */
  validado_at: string | null;
  /** null si el paso aún no fue confirmado. */
  validado_por: string | null;
  /**
   * §4.1 (2026-12-12) — `true` si algún colaborador DE ESTA NÓMINA cosechó
   * en el rango. Es la misma regla que exige el cierre: con `false` el paso 3
   * es solo informativo y no hay que ajustar promedios ni confirmar.
   *
   * El bundle sigue trayendo la cosecha de TODA la finca, así que
   * `total_kg_colaboradores` no sirve para decidirlo.
   *
   * Opcional: un backend anterior a esa fecha no lo emite, y entonces se
   * asume `true` (lo que el front hacía siempre). Se calcula con los
   * colaboradores YA guardados en la nómina: en una sin nadie guardado vale
   * siempre `false`.
   */
  requiere_validacion_cosecha?: boolean;
}

/**
 * Respuesta del PUT /promedios-lote/{lote} (doc §4.2).
 *
 * Persiste en `nomina_promedio_lote` (override admin por nómina × lote).
 * **NO** escribe en `promedio_lote` global — esa tabla es solo lectura,
 * la mantiene `ViajeCalculationService` al finalizar viajes.
 *
 * El frontend debe volver a llamar GET /validar-cosecha tras este PUT para
 * refrescar la tabla de diferencias y los totales.
 */
export interface PromedioLoteAjustado {
  lote_id: number;
  lote_nombre: string;
  promedio_auto: number;
  promedio_manual: number;
  promedio_efectivo: number;
  ajustado_at: string;
}

export interface ValidacionCosechaConfirmada {
  id: number;
  nomina_id: number;
  total_kg_colaboradores: string;
  total_kg_extractora: string;
  diferencia_kg: string;
  validado_por: number;
  validado_at: string;
}

// ─── Liquidación de Terceros / Acta (doc §7) ──────────────────────────────────

export type EstadoPagoTercero = 'PENDIENTE' | 'PAGADO';
export type MetodoPagoTercero = 'TRANSFERENCIA' | 'EFECTIVO' | 'CHEQUE';

/**
 * Descuento aplicado a un operario dentro del acta de tercero (doc §7.2 —
 * tabla `nomina_tercero_operario_descuento`). Un operario puede tener N
 * descuentos del mismo o distinto concepto. Se agregan/eliminan con los
 * endpoints §7.5 y §7.6.
 */
export interface DescuentoOperarioActa {
  /** ID de la fila `nomina_tercero_operario_descuento`. */
  id: number;
  concepto_id: number;
  concepto_codigo: string;
  concepto_nombre: string;
  valor: number;
  observacion: string | null;
}

/**
 * Línea de operario dentro del acta (doc §7.2 - `operarios[]`).
 *
 * **Vista solo-lectura:** los campos NO son editables directamente. El único
 * ajuste manual permitido son los descuentos con concepto (§7.5 y §7.6).
 *
 * Fórmula del subtotal (doc §7.0):
 * ```
 * subtotal = total_jornales + total_cosecha − SUM(descuentos.valor)
 * ```
 */
export interface NominaTerceroOperario {
  /** ID de la fila `nomina_tercero_operario`. */
  id: number;
  operario_id: number;
  nombre_completo: string;
  cedula: string;
  cargo: string;
  /** Snapshot JSON de labores realizadas por el operario en el período. */
  labores_realizadas: string[];
  /** Total de jornales del operario en el período. */
  total_jornales: number;
  /** Total de cosecha del operario en el período. */
  total_cosecha: number;
  /**
   * @deprecated API v2 (doc §7.2): los descuentos migraron al ACTA del tercero.
   * El backend nuevo ya no envía este campo para operarios. Se conserva opcional
   * por compatibilidad con respuestas legacy.
   */
  total_descuentos?: number;
  /** @deprecated Igual que `total_descuentos` — ver `acta.descuentos` en su lugar. */
  descuentos?: DescuentoOperarioActa[];
  /** total_jornales + total_cosecha. Ya no incluye descuentos (van al acta). */
  subtotal: number;
  observacion: string | null;
}

/**
 * Fila del desglose de labores de un operario (doc §7.4). Devuelto por
 * `GET /nominas/{id}/terceros/{tercero}/operarios/{op}/detalle`. Usado
 * por el frontend para el acordeón de detalle al expandir una fila.
 */
export interface DetalleLaborCosecha {
  lote_id: number;
  lote: string;
  sublote_id: number | null;
  sublote: string | null;
  gajos: number;
  /** `0` en una fila por jornal: los kilos no entran al pago. */
  promedio_kg_gajo: number;
  peso_kg: number;
  precio_unit_kg: number;
  /**
   * Lo PAGADO. Por kilo es `peso_kg × precio_unit_kg`; por jornal es la tarifa
   * pactada, o `0` si otra tarjeta u otro jornal del día ya pagó.
   */
  total: number;

  // ─── Cosecha por jornal (2026-12-21) ──────────────────────────────────
  /** `POR_PALMA` es por kilo. Opcional: backend anterior al despliegue. */
  tipo_pago?: TipoPagoJornal;
  /** La tarifa registrada. Igual a `total` cuando no hubo absorción. */
  total_registrado?: number;
  /** El día lo pagó otra tarjeta de cosecha u otro jornal. */
  absorbido?: boolean;
}

export interface DetalleLaborJornal {
  labor_id: number;
  labor_nombre: string;
  categoria: 'PALMA' | 'FINCA';
  /**
   * 2026-12-21 — Ahora es el real del jornal. Antes llegaba `JORNAL_FIJO`
   * solo en las labores de finca y `POR_PALMA` en todo lo demás.
   */
  tipo_pago: string;
  lote: string | null;
  sublote: string | null;
  /**
   * 2026-12-21 — Son **jornales** (`unidad: 'jornal'`) cuando la labor se pagó
   * por jornal, también en palma. Antes toda labor de palma contaba palmas.
   */
  unidades: number;
  unidad: string;
  precio_unit: number;
  /**
   * 2026-12-21 — Pasó a ser lo PAGADO, con el jornal único por día aplicado.
   * Con `absorbidos > 0`, `unidades × precio_unit` ya no da este número: la
   * diferencia es `total_registrado − total`.
   */
  total: number;
  /** 2026-12-21 — La suma registrada del grupo, antes del jornal único. */
  total_registrado?: number;
  /** 2026-12-21 — Cuántos jornales del grupo quedaron en 0. */
  absorbidos?: number;
}

export interface DetalleLaboresOperario {
  cosecha: DetalleLaborCosecha[];
  jornales: DetalleLaborJornal[];
}

/**
 * Fila de resumen del acta (doc §7.1 - `terceros-actas`).
 * Una por contratista con operarios en la nómina.
 */
export interface NominaTerceroActaResumen {
  id: number;
  tercero_id: number;
  tercero_nombre: string;
  total_dias: number;
  total_jornales: number;
  total_cosecha: number;
  total_bruto: number;
  total_a_transferir: number;
  /**
   * El acta pasó por `POST /liquidar`. Con `false` la fila es la que se
   * pre-hidrató al agregar operarios y **sus ceros no son reales**: no hay
   * que pintarlos como total, y pagar o imprimir responde 409
   * `ACTA_NO_CALCULADA` (doc §7.1). `undefined` = backend anterior a
   * 2026-10-24.
   */
  calculada?: boolean;
  calculada_at?: string | null;
  estado_pago: EstadoPagoTercero;
  orden_pago_numero: string | null;
  metodo_pago: MetodoPagoTercero | null;
  pagado_at: string | null;
  /**
   * 2026-12-14 (doc §7.1) — Lo que valía el acta cuando se registró el pago.
   * No cambia después. `null` en un acta sin pagar y en las que se pagaron
   * antes de esa fecha, donde no se guardó cuánto se giró.
   */
  monto_pagado?: number | null;
  /**
   * `total_a_transferir − monto_pagado`. Distinto de 0 = el acta se volvió a
   * liquidar después de pagada: positivo falta girar, negativo se giró de
   * más.
   */
  diferencia_con_pagado?: number | null;
}

/** Bloque `resumen` que trae el listado `terceros-actas` (doc §7.1). */
export interface NominaTerceroActaResumenGlobal {
  total_a_transferir_global: number;
  pendiente: number;
  pagado: number;
  contratistas: number;
  /** Actas que nunca pasaron por `POST /liquidar` (doc §7.1). */
  sin_calcular?: number;
}

/**
 * Aviso no bloqueante de `POST .../liquidar` (doc §7.3, 2026-12-14).
 *
 * Reliquidar un acta ya PAGADA sigue permitido, pero si el total cambió
 * queda dinero descuadrado con el contratista y hay que decirlo.
 */
export interface AdvertenciaActaTercero {
  code: 'ACTA_PAGADA_TOTAL_DIFIERE';
  mensaje: string;
  monto_pagado: number;
  total_a_transferir: number;
  /** Positivo: falta girar. Negativo: se giró de más. */
  diferencia: number;
}

/** Detalle del acta (doc §7.2 - `GET /nominas/{id}/terceros/{tercero}`). */
export interface NominaTerceroActaDetalle {
  tercero: {
    id: number;
    tipo_persona: 'NATURAL' | 'JURIDICA';
    nombre: string;
    nit: string | null;
    cedula: string | null;
    representante: string | null;
    telefono: string | null;
    email: string | null;
    banco: string | null;
    tipo_cuenta: 'AHORROS' | 'CORRIENTE' | null;
    numero_cuenta: string | null;
    titular_cuenta: string | null;
  };
  nomina: {
    id: number;
    periodo_label: string;
    mes: number;
    anio: number;
    quincena: number | null;
    fecha_inicio: string;
    fecha_fin: string;
    estado: EstadoNomina;
  };
  acta: {
    id: number;
    total_dias: number;
    total_jornales: number;
    total_cosecha: number;
    total_bruto: number;
    /** SUM(descuentos.valor) del acta. Calculado por el backend. */
    total_descuentos: number;
    /** total_bruto − total_descuentos. Puede ser negativo si los descuentos exceden. */
    total_a_transferir: number;
    /** Ver `NominaTerceroActaResumen.calculada` (doc §7.2). */
    calculada?: boolean;
    calculada_at?: string | null;
    /** Descuentos aplicados AL ACTA del contratista (API v2, doc §7.5). */
    descuentos: DescuentoOperarioActa[];
    estado_pago: EstadoPagoTercero;
    orden_pago_numero: string | null;
    metodo_pago: MetodoPagoTercero | null;
    referencia_pago: string | null;
    pagado_at: string | null;
    pagado_por: number | null;
    /** Ver `NominaTerceroActaResumen.monto_pagado` (doc §7.1). */
    monto_pagado?: number | null;
    /** Ver `NominaTerceroActaResumen.diferencia_con_pagado` (doc §7.1). */
    diferencia_con_pagado?: number | null;
    observacion: string | null;
  };
  operarios: NominaTerceroOperario[];
}

/**
 * Alias tipográfico para el shape original. Mantiene la compatibilidad con
 * código que aún referencia `NominaTercero` — apunta al nuevo shape combinado.
 */
export type NominaTercero = NominaTerceroActaResumen;

/**
 * Payload para `POST /nominas/{id}/terceros/{tercero}/operarios/{op}/descuentos`
 * (doc §7.5). Agrega un descuento con concepto identificado a la línea del
 * operario. El backend recalcula subtotal y total_a_transferir.
 *
 * Reglas:
 *  - `concepto_id` debe existir en el catálogo con `tipo=DEDUCCION_VOLUNTARIA`
 *    y `activo=true`. Usar `GET /nomina-conceptos/select?tipo=DEDUCCION_VOLUNTARIA`
 *    para el dropdown.
 *  - `valor` > 0 (sin límite superior — el subtotal puede quedar negativo).
 *  - Un operario puede tener N descuentos del mismo o distinto concepto.
 */
export interface AgregarDescuentoOperarioPayload {
  concepto_id: number;
  valor: number;
  observacion?: string;
}

/**
 * @deprecated Removido en la nueva versión del acta (doc §7). El endpoint
 * `PUT /operarios/{op}` ya no existe. Los días/tarifa/ajuste ya no son
 * editables directamente — el subtotal se calcula desde `total_jornales +
 * total_cosecha` con descuentos que se agregan/eliminan vía §7.5 y §7.6.
 */
export interface ActualizarOperarioActaPayload {
  dias?: number;
  tarifa_dia?: number;
  ajuste?: number;
  observacion?: string;
  descuento_concepto_id?: number | null;
  descuento_valor?: number;
  descuento_observacion?: string | null;
}

/**
 * Payload para POST `/nominas/{id}/terceros/{tercero}/registrar-pago` (doc §7.5).
 *
 * Todos los campos son opcionales — body vacío `{}` es válido. El backend no
 * valida los datos bancarios del tercero — la responsabilidad de confirmar
 * viabilidad de la transferencia queda en el operador. Este endpoint sigue
 * habilitado incluso con la nómina CERRADA (única excepción documentada).
 */
export interface RegistrarPagoTerceroPayload {
  metodo_pago?: MetodoPagoTercero;
  referencia_pago?: string;
  /** Datetime ISO. Default: `now()`. */
  pagado_at?: string;
  orden_pago_numero?: string;
  observacion?: string;
}

// ─── Alias §3.4 — agregar solo operarios con 3 shapes ─────────────────────────

/** Shape A — lista plana de operarios individuales (doc §3.4). */
export interface AgregarTercerosPayloadA {
  operario_ids: number[];
}

/** Shape B — contratistas (expande a TODOS sus operarios activos). */
export interface AgregarTercerosPayloadB {
  tercero_ids: number[];
}

/** Shape C — anidado (validación XOR de pertenencia). */
export interface AgregarTercerosPayloadC {
  terceros: Array<{ tercero_id: number; operario_ids: number[] }>;
}

export type AgregarTercerosPayload =
  | AgregarTercerosPayloadA
  | AgregarTercerosPayloadB
  | AgregarTercerosPayloadC;

// ─── Planilla Diaria de Trabajo (doc API_PLANILLA_DIARIA.md) ──────────────────

/**
 * Objeto colaborador dentro de una fila de la planilla diaria (§1).
 * Los primeros 3 elementos del array `colaboradores` corresponden a
 * `COL.1`, `COL.2`, `COL.3` en la UI. El resto se muestra en la columna
 * `CUADRILLA`. Para jornales, la cuadrilla siempre viene vacía.
 */
export interface PlanillaDiariaColaborador {
  id: number;
  nombre: string;
  tipo: 'empleado' | 'operario';
  /** Solo presente cuando `tipo=operario`. */
  tercero_nombre?: string;
}

/** Fila de la sección `cosecha` (§1 — fuente: `registro_cosecha`). */
export interface PlanillaDiariaFilaCosecha {
  id: number;
  fecha: string;
  lote: string;
  colaboradores: PlanillaDiariaColaborador[];
  gajos: number;
  /** null si la cosecha no tiene peso confirmado, o si va por jornal. */
  kilos: string | null;
  /** null si sin peso, o si va por jornal. */
  promedio: string | null;
  /** null si va por jornal: no hay precio por kg que mostrar. */
  precio: string | null;
  /**
   * null si sin peso. Por jornal (2026-12-21) es la suma de las tarifas
   * REGISTRADAS, no lo pagado después del jornal único por día.
   */
  total: string | null;
  num_colaboradores: number;
  /**
   * null si sin valor total, o si por jornal los miembros no cobran lo mismo.
   */
  pago_por_colaborador: string | null;
  /** Suma de valores de cosecha_cuadrilla solo para colaboradores internos. */
  col_neto: string;
  /**
   * 2026-12-21 — Toda la cuadrilla se paga por jornal. La fila vale la suma de
   * las tarifas y `kilos`, `promedio` y `precio` pueden llegar en `null`.
   *
   * Opcional: falta en un backend anterior al despliegue.
   */
  es_por_jornal?: boolean;
}

/**
 * Fila de las secciones basadas en jornales (`plateo`, `poda`,
 * `fertilizacion`, `sanidad`, `otros`, `auxiliares`). Agrupadas por
 * `(operacion_id, labor_id, labor_actividad_id, lote_id)`. El
 * `labor_actividad_id` entra en la clave desde que las sublabores pueden
 * tener precio propio — sin él, dos sublabores caerían en la misma fila.
 */
export interface PlanillaDiariaFilaJornal {
  id: number;
  fecha: string;
  lote: string | null;
  labor: string;
  /**
   * Nombre de la sublabor (`labor_actividades.nombre`), o `null` si el
   * jornal no tiene `labor_actividad_id` asignado.
   */
  sublabor: string | null;
  colaboradores: PlanillaDiariaColaborador[];
  /**
   * `valor_unitario` cuando TODOS los miembros del grupo comparten el mismo
   * precio. `null` cuando el grupo mezcla precios (ver `precio_mixto`) —
   * caso típico: colaboradores propios + operarios de tercero con precios
   * pactados distintos. En ese caso la fuente de verdad es `total`.
   */
  precio: string | null;
  /**
   * `true` cuando el grupo tiene más de un `valor_unitario` distinto. Cuando
   * es `true`, `precio` y `pago_por_colaborador` vienen en `null` y la UI
   * debe pintar "Mixto" o "—" en esas columnas.
   */
  precio_mixto?: boolean;
  total: string;
  num_colaboradores: number;
  /**
   * = `valor_unitario` (ya es individual — cada jornal es por persona).
   * `null` cuando `precio_mixto` es `true`.
   */
  pago_por_colaborador: string | null;
  col_neto: string;
}

/** Sección genérica del reporte (count + filas + subtotales). */
export interface PlanillaDiariaSeccion<T> {
  count: number;
  registros: T[];
  subtotal_total: string;
  subtotal_col_neto: string;
}

export interface PlanillaDiariaSecciones {
  cosecha: PlanillaDiariaSeccion<PlanillaDiariaFilaCosecha>;
  plateo: PlanillaDiariaSeccion<PlanillaDiariaFilaJornal>;
  poda: PlanillaDiariaSeccion<PlanillaDiariaFilaJornal>;
  fertilizacion: PlanillaDiariaSeccion<PlanillaDiariaFilaJornal>;
  sanidad: PlanillaDiariaSeccion<PlanillaDiariaFilaJornal>;
  otros: PlanillaDiariaSeccion<PlanillaDiariaFilaJornal>;
  /** Antes se llamaba "auxiliares" — jornales con `categoria=FINCA`. */
  auxiliares: PlanillaDiariaSeccion<PlanillaDiariaFilaJornal>;
}

export interface PlanillaDiariaTotales {
  /** Suma de `kilos` de todas las filas de cosecha (null excluido). */
  total_kilos: string;
  /** Suma de `subtotal_total` de todas las secciones. */
  total_bruto: string;
  /** Suma de `subtotal_col_neto` de todas las secciones (solo internos). */
  total_neto_colaboradores: string;
}

export interface PlanillaDiariaBundle {
  periodo: {
    id: number;
    nombre: string;
    fecha_inicio: string;
    fecha_fin: string;
  };
  secciones: PlanillaDiariaSecciones;
  totales: PlanillaDiariaTotales;
}

/** Filtros aceptados por §1 y §3 (los 3 son independientes y acumulativos). */
export interface PlanillaDiariaFiltros {
  /** Búsqueda libre por nombre/apellido (empleado u operario). */
  colaborador?: string;
  lote_id?: number;
  /** Filtrar por día específico dentro del período. */
  fecha?: string;
}

/** Item del dropdown de lotes (§2). */
export interface PlanillaDiariaLote {
  id: number;
  nombre: string;
}

// ─── Checklist paso 4 wizard (doc §3.6) ───────────────────────────────────────

export interface PasoCuatroChecklist {
  nomina_empleado_empleados: number;
  nomina_empleado_operarios: number;
  nomina_tercero_creados: number;
  nomina_tercero_operario_creados: number;
  nomina_promedio_lote_ajustados: number;
  nomina_validacion_cosecha_confirmada: boolean;
  requiere_validacion_cosecha: boolean;
  listo_para_cerrar: boolean;
  /** §3.6 — Estado actual de la nómina. */
  estado?: EstadoNomina;
  /**
   * §3.6 — Lo que hoy impediría cerrar, automático o manual: las mismas
   * validaciones del cierre con su `code`. Vacío en una CERRADA. Con todas
   * las filas liquidadas y esta lista vacía, el botón "Cerrar" manual basta.
   * No incluye `VACACIONES_DESACTUALIZADAS_EN_NOMINA`, que solo se detecta
   * dentro de la transacción del cierre. Desde el 2026-12-16 **sí** incluye
   * `NOVEDADES_DESACTUALIZADAS_EN_NOMINA`, con `colaboradores[]` y
   * `nomina_empleado_ids[]`.
   */
  bloqueos_cierre?: BloqueoCierre[];
  /**
   * §3.6 — Domingos y festivos del mes que NINGUNA nómina del tenant cubre.
   * Con cortes personalizados (§2.1) un domingo puede caer en el hueco entre
   * dos nóminas y no pagarse nunca. Aviso, NO bloqueo: no entra en
   * `listo_para_cerrar` porque el hueco puede ser deliberado.
   */
  dias_descanso_fuera_de_rango?: Array<{
    fecha: string;
    tipo: 'DOMINICAL' | 'FESTIVO';
    nombre: string;
  }>;
}

export interface NominaConcepto {
  id: number;
  codigo: string;
  nombre: string;
  tipo: TipoConcepto;
  subtipo: SubtipoConcepto | null;
  operacion: 'SUMA' | 'RESTA';
  /** FORMULA existe en el catálogo (RETEFUENTE): ni porcentaje ni monto fijo. */
  calculo: 'PORCENTAJE' | 'VALOR_FIJO' | 'FORMULA';
  /** Porcentaje legacy (cuando solo se usaba uno). Suele venir null si los campos
   *  `porcentaje_empleado`/`porcentaje_empresa` están poblados. */
  porcentaje?: number | null;
  valor_referencia?: number | null;
  /** Base sobre la que se calcula. Editable vía PUT (doc §6.3). */
  base_calculo?: string | null;
  aplica_a: AplicaA;
  activo: boolean;
  /** Si true, el concepto no se puede eliminar (SALUD/PENSION). Editable vía PUT como `es_obligatorio`. */
  es_obligatorio?: boolean;
  /** Alias legacy de `es_obligatorio` (algunos endpoints lo devuelven así). */
  obligatorio?: boolean;

  // ─── Campos nuevos del doc API_NOMINA.md §6.1/§6.3 ────────────────────────
  /** % que descuenta al empleado. Para APORTE_LEGAL y DEDUCCION_LEGAL %. */
  porcentaje_empleado?: number | string | null;
  /** % que asume la empresa. Solo APORTE_LEGAL (SALUD 8.5%, PENSION 12%, ARL 0.522%). */
  porcentaje_empresa?: number | string | null;
  /** Vigencia (formato `yyyy-mm-dd` en el wire; FormRequest acepta `dd/mm/yyyy` y normaliza). */
  vigente_desde?: string | null;
  vigente_hasta?: string | null;
  /** Si true, el concepto cuenta para el cálculo del salario mínimo legal. */
  afecta_salario_minimo?: boolean;
  /** REMUNERADO: cuenta para prestaciones sociales. NO_REMUNERADO: no. */
  tipo_remuneracion?: TipoRemuneracion;

  // ─── Solo en GET /nomina-conceptos/{id} (doc §8.3) ──────────────────────
  /** Alguna fila de nómina ya usa este concepto: el DELETE respondería 409. */
  en_uso?: boolean;
  /** false si está en uso o es obligatorio. */
  eliminable?: boolean;
}

// ─── Endpoints ────────────────────────────────────────────────────────────────

export const nominaApi = {
  // ─── Nóminas ───────────────────────────────────────────────────────────────
  listar: (params?: { estado?: EstadoNomina; mes?: number; anio?: number; per_page?: number; page?: number }) =>
    apiClient.get<PaginatedResponse<Nomina>>(`/v1/tenant/nominas${toQuery(params)}`, T),

  /**
   * Indicadores (cards superiores). Filtros opcionales combinables (doc §2.3).
   * Response incluye `meta.filtros` con los filtros aplicados (útil para
   * pintar chips en la UI).
   */
  indicadores: (params?: {
    anio?: number;
    mes?: number;
    estado?: EstadoNomina;
  }) =>
    apiClient.get<{
      data: NominaIndicadores;
      meta?: { filtros: Partial<{ anio: number; mes: number; estado: EstadoNomina }> };
    }>(`/v1/tenant/nominas/indicadores${toQuery(params)}`, T),

  ver: (id: number) =>
    apiClient.get<{ data: Nomina & { empleados?: NominaEmpleado[] } }>(`/v1/tenant/nominas/${id}`, T),

  /**
   * §2.6 — POST /nominas.
   *
   * Payload extendido:
   *  - `etiqueta` (≤60 chars): distingue dos nóminas del mismo período.
   *  - `fecha_inicio`/`fecha_fin`: corte custom, obligatorias juntas, dentro
   *     de `mes`/`anio`. Sobrescriben el rango derivado.
   *  - `permitir_multiple: true`: opt-in para crear una segunda nómina en el
   *     mismo período (default 409 `NOMINA_DUPLICADA`).
   *
   * En caso de 409 `NOMINA_DUPLICADA`, la respuesta incluye
   * `nominas_existentes[]` para que el frontend ofrezca reintentar.
   */
  crear: (payload: {
    mes: number;
    anio: number;
    periodicidad: Periodicidad;
    quincena?: 1 | 2 | null;
    observacion?: string | null;
    etiqueta?: string | null;
    fecha_inicio?: string | null;
    fecha_fin?: string | null;
    permitir_multiple?: boolean;
  }) =>
    apiClient.post<{ data: Nomina; message: string }>(`/v1/tenant/nominas`, payload, T),

  /**
   * §2.6 — PUT /nominas/{id}. Acepta `fecha_inicio`/`fecha_fin`/`etiqueta`.
   * Si mover el rango deja a algún colaborador en dos nóminas cruzadas,
   * responde 409 `COLABORADOR_EN_NOMINA_SOLAPADA` (bloqueante).
   */
  editar: (id: number, payload: Partial<{
    mes: number;
    anio: number;
    periodicidad: Periodicidad;
    quincena: 1 | 2 | null;
    observacion: string | null;
    etiqueta: string | null;
    fecha_inicio: string | null;
    fecha_fin: string | null;
  }>) =>
    apiClient.put<{ data: Nomina; message: string }>(`/v1/tenant/nominas/${id}`, payload, T),

  eliminar: (id: number) =>
    apiClient.delete<{ message: string }>(`/v1/tenant/nominas/${id}`, T),

  /**
   * §6.1 — Cierra la nómina. Puede devolver `advertencia` (200, no bloqueante)
   * si algún colaborador tiene gajos sin despachar. El frontend debe pedir
   * confirmación explícita ANTES de disparar este POST leyendo
   * `GET /validar-cosecha` — el cierre es irreversible.
   */
  cerrar: (
    id: number,
    /**
     * PR-V2 — `forzar` salta los bloqueos forzables. `motivo_forzado` (≤ 500)
     * queda en la auditoría.
     *
     * 2026-12-01 — El motivo dejó de ser obligatorio siempre: lo exige
     * `NOMINA_CON_VACACION_TRABAJADA` y no `NOMINA_BAJO_MINIMO_MENSUAL`. La
     * respuesta del 409 lo dice en `motivo_requerido`; ausente = obligatorio.
     */
    payload?: { forzar?: boolean; motivo_forzado?: string },
  ) =>
    apiClient.post<{
      data: Nomina & {
        /**
         * PR-L15 — Tramos de vacaciones `NOMINA` que **este** cierre pagó.
         * `[]` si ninguna fila pagó tramos. Sirve para el toast del cierre
         * sin otra llamada.
         */
        vacaciones_pagadas?: VacacionPagadaEnCierre[];
      };
      message: string;
      advertencia?: AdvertenciaGajosSinDespachar;
      /**
       * PR-V2 — Solo cuando el cierre vino con `forzar` y había algo que
       * forzar. Discriminar por presencia del campo.
       */
      forzado?: { motivo: string; bloqueos: BloqueoCierre[] };
    }>(`/v1/tenant/nominas/${id}/cerrar`, payload, T),

  /**
   * §3.1 — Lista empleados internos y operarios disponibles.
   * Respuesta ahora incluye `meta.excluidos[]` con colaboradores filtrados
   * por estar en otra nómina cuyos días se cruzan.
   *
   * Opcional `?tercero_id=N` para filtrar solo operarios de un tercero.
   */
  empleadosDisponibles: (id: number, params?: { tercero_id?: number }) =>
    apiClient.get<{
      data: EmpleadosDisponiblesResponse;
      meta?: { excluidos: EmpleadoExcluido[] };
    }>(`/v1/tenant/nominas/${id}/empleados-disponibles${toQuery(params)}`, T),

  /**
   * §3.2 — Agrega empleados y/o operarios. Respuesta 201 incluye `omitidos[]`
   * (éxito parcial): los colaboradores que ya estaban en otra nómina cruzada
   * NO caen el lote, solo se saltan y se listan aquí. El frontend debe leer
   * `omitidos` para avisar al usuario — sin eso, cree que agregó 20 y liquidó
   * con 18.
   */
  agregarEmpleados: (
    id: number,
    payload: { empleado_ids?: number[]; operario_ids?: number[] } | number[],
  ) => {
    const body = Array.isArray(payload) ? { empleado_ids: payload } : payload;
    return apiClient.post<{
      data: NominaEmpleado[];
      message: string;
      omitidos?: EmpleadoOmitido[];
    }>(`/v1/tenant/nominas/${id}/empleados`, body, T);
  },

  // ─── Paso 3 — Validar Cosecha (doc §4) ─────────────────────────────────────
  /**
   * Bundle con totales kg colaboradores vs kg extractora.
   * Recalcula en cada llamada — no persiste.
   */
  validarCosecha: (nominaId: number) =>
    apiClient.get<{ data: ValidacionCosechaBundle }>(
      `/v1/tenant/nominas/${nominaId}/validar-cosecha`,
      T,
    ),

  /**
   * Ajusta el promedio baseline de un lote (kg/gajo). Solo en BORRADOR.
   * Idempotente (upsert sobre `promedio_lote` con viaje_id=null).
   */
  ajustarPromedioLote: (nominaId: number, loteId: number, promedio: number) =>
    apiClient.put<{ data: PromedioLoteAjustado; message: string }>(
      `/v1/tenant/nominas/${nominaId}/promedios-lote/${loteId}`,
      { promedio },
      T,
    ),

  /**
   * Persiste el snapshot del bundle calculado. Idempotente (upsert).
   * El cierre de nómina exige este paso si hay cosechas en el período.
   */
  confirmarValidacionCosecha: (nominaId: number) =>
    apiClient.post<{ data: ValidacionCosechaConfirmada; message: string }>(
      `/v1/tenant/nominas/${nominaId}/validar-cosecha/confirmar`,
      undefined,
      T,
    ),

  // ─── Terceros — actas, pagos, PDF (doc §7) ─────────────────────────────────
  terceros: {
    /**
     * GET /nominas/{id}/terceros-actas (doc §7.1) — resumen agrupado por
     * contratista + bloque global `resumen`.
     *
     * Nota de ruta: la ruta cambió de `/terceros` a `/terceros-actas` porque
     * `POST /nominas/{id}/terceros` (doc §3.4) ahora es el alias para
     * AGREGAR operarios en el paso 4 del wizard.
     */
    listar: (nominaId: number) =>
      apiClient.get<{
        data: NominaTerceroActaResumen[];
        resumen: NominaTerceroActaResumenGlobal;
      }>(`/v1/tenant/nominas/${nominaId}/terceros-actas`, T),

    /**
     * GET /nominas/{id}/terceros/{terceroId} (doc §7.2) — detalle del acta
     * con datos del contratista, nómina, acta y líneas por operario.
     */
    ver: (nominaId: number, terceroId: number) =>
      apiClient.get<{ data: NominaTerceroActaDetalle }>(
        `/v1/tenant/nominas/${nominaId}/terceros/${terceroId}`,
        T,
      ),

    /**
     * POST .../liquidar (doc §7.3) — calcula totales del acta y persiste.
     * Idempotente. Auto-liquida operarios PENDIENTES si los encuentra.
     * Preserva descuentos existentes al recalcular.
     */
    liquidar: (nominaId: number, terceroId: number) =>
      apiClient.post<{
        data: NominaTerceroActaDetalle;
        message: string;
        /**
         * §7.3 — Siempre presente, `[]` si no hay nada que avisar. Hoy solo
         * `ACTA_PAGADA_TOTAL_DIFIERE`: el acta se volvió a liquidar después
         * de pagada y el total ya no es el que se giró.
         */
        advertencias?: AdvertenciaActaTercero[];
        /** §7.3 — El acta también intenta el cierre; después ya no admite descuentos. */
        cierre_automatico?: CierreAutomaticoNomina;
      }>(
        `/v1/tenant/nominas/${nominaId}/terceros/${terceroId}/liquidar`,
        undefined,
        T,
      ),

    /**
     * GET .../operarios/{op}/detalle (doc §7.4) — desglose de lo que hizo el
     * operario en el período (cosecha por lote + jornales por labor). Usado
     * por el frontend para el acordeón de detalle. Solo-lectura.
     */
    detalleOperario: (nominaId: number, terceroId: number, operarioId: number) =>
      apiClient.get<{ data: DetalleLaboresOperario }>(
        `/v1/tenant/nominas/${nominaId}/terceros/${terceroId}/operarios/${operarioId}/detalle`,
        T,
      ),

    /**
     * POST .../terceros/{tercero}/descuentos (doc §7.5) — agrega un descuento
     * con concepto identificado AL ACTA del contratista. Recalcula
     * `total_a_transferir = total_bruto − SUM(descuentos.valor)`. Devuelve
     * el acta completa actualizada.
     *
     * IMPORTANTE (API v2): los descuentos ya NO van por operario. Se aplican
     * a la empresa tercero como un todo. Un acta puede tener N descuentos.
     *
     * Errores: 422 `DESCUENTO_CONCEPTO_INVALIDO`, 404 `ACTA_NO_CALCULADA`,
     * 409 `NOMINA_CERRADA`.
     */
    agregarDescuento: (
      nominaId: number,
      terceroId: number,
      payload: AgregarDescuentoOperarioPayload,
    ) =>
      apiClient.post<{ data: NominaTerceroActaDetalle; message?: string }>(
        `/v1/tenant/nominas/${nominaId}/terceros/${terceroId}/descuentos`,
        payload,
        T,
      ),

    /**
     * DELETE .../terceros/{tercero}/descuentos/{descuento} (doc §7.6) —
     * elimina un descuento del acta del contratista. Recalcula
     * `total_a_transferir`. Devuelve el acta completa actualizada.
     *
     * Errores: 404 `DESCUENTO_NO_ENCONTRADO`, 404 `ACTA_NO_CALCULADA`,
     * 409 `NOMINA_CERRADA`.
     */
    eliminarDescuento: (
      nominaId: number,
      terceroId: number,
      descuentoId: number,
    ) =>
      apiClient.delete<{ data: NominaTerceroActaDetalle; message?: string }>(
        `/v1/tenant/nominas/${nominaId}/terceros/${terceroId}/descuentos/${descuentoId}`,
        T,
      ),

    /**
     * @deprecated Removido en la nueva API (doc §7). El endpoint
     * `PUT /operarios/{op}` ya no existe. Usar `agregarDescuento` /
     * `eliminarDescuento` para modificar los descuentos del operario; el resto
     * de campos no son editables directamente.
     */
    actualizarOperario: (
      nominaId: number,
      terceroId: number,
      operarioId: number,
      payload: ActualizarOperarioActaPayload,
    ) =>
      apiClient.put<{ data: NominaTerceroOperario; message: string }>(
        `/v1/tenant/nominas/${nominaId}/terceros/${terceroId}/operarios/${operarioId}`,
        payload,
        T,
      ),

    /**
     * POST .../registrar-pago (doc §7.7) — marca el acta como PAGADO.
     * Requiere permiso `nomina.pagar-tercero`. Permitido incluso con la
     * nómina CERRADA (excepción documentada).
     */
    registrarPago: (
      nominaId: number,
      terceroId: number,
      payload: RegistrarPagoTerceroPayload,
    ) =>
      apiClient.post<{ data: NominaTerceroActaDetalle; message: string }>(
        `/v1/tenant/nominas/${nominaId}/terceros/${terceroId}/registrar-pago`,
        payload,
        T,
      ),

    /** GET .../acta/pdf (doc §7.8) — descarga el PDF del acta (DomPDF). */
    actaPdf: (nominaId: number, terceroId: number) =>
      apiClient.getBlob(
        `/v1/tenant/nominas/${nominaId}/terceros/${terceroId}/acta/pdf`,
        T,
      ),

    /**
     * POST /nominas/{id}/terceros (doc §3.4) — alias de agregar operarios,
     * acepta 3 shapes (A: operario_ids, B: tercero_ids, C: terceros anidados).
     * Pre-hidrata `nomina_tercero` y `nomina_tercero_operario` con totales 0.
     */
    agregar: (nominaId: number, payload: AgregarTercerosPayload) =>
      apiClient.post<{
        data: NominaEmpleado[];
        message: string;
        omitidos?: EmpleadoOmitido[];
      }>(`/v1/tenant/nominas/${nominaId}/terceros`, payload, T),

    /**
     * DELETE /nominas/{id}/terceros/{tercero} (doc §3.5) — elimina TODOS
     * los operarios pendientes del contratista + su acta + líneas. Falla si
     * al menos un operario ya fue LIQUIDADO.
     */
    eliminarPorContratista: (nominaId: number, terceroId: number) =>
      apiClient.delete<{ message: string }>(
        `/v1/tenant/nominas/${nominaId}/terceros/${terceroId}`,
        T,
      ),
  },

  /**
   * GET /nominas/{id}/paso-4-checklist (doc §3.6) — diagnóstico del estado de
   * hidratación de las 4 tablas que el paso 4 del wizard debe dejar
   * consistentes antes de cerrar la nómina. Útil para mostrar banner
   * "Acciones pendientes antes de cerrar".
   */
  pasoCuatroChecklist: (nominaId: number) =>
    apiClient.get<{ data: PasoCuatroChecklist }>(
      `/v1/tenant/nominas/${nominaId}/paso-4-checklist`,
      T,
    ),

  // ─── Planilla Diaria de Trabajo (doc API_PLANILLA_DIARIA.md) ─────────────
  /** Todo el módulo requiere permiso `nomina.ver`. */
  planillaDiaria: {
    /**
     * GET /nominas/{id}/planilla-diaria (§1) — datos consolidados del reporte.
     * Solo incluye operaciones APROBADAS del rango de la nómina.
     *
     * Filtros opcionales (`colaborador` search libre, `lote_id`, `fecha`).
     * El período de la nómina viene dentro del payload (`data.periodo`) —
     * no hace falta pedirlo por separado.
     */
    ver: (nominaId: number, params?: PlanillaDiariaFiltros) =>
      apiClient.get<{ data: PlanillaDiariaBundle }>(
        `/v1/tenant/nominas/${nominaId}/planilla-diaria${toQuery(params as Record<string, unknown>)}`,
        T,
      ),

    /**
     * GET /nominas/{id}/planilla-diaria/lotes (§2) — lotes únicos usados en
     * las operaciones del período. Alimenta el dropdown "Lote" del filtro.
     * Sin paginación. Ordenado por nombre.
     */
    lotes: (nominaId: number) =>
      apiClient.get<{ data: PlanillaDiariaLote[] }>(
        `/v1/tenant/nominas/${nominaId}/planilla-diaria/lotes`,
        T,
      ),

    /**
     * GET /nominas/{id}/planilla-diaria/exportar (§3) — descarga el reporte
     * en Excel (.xlsx). Acepta los mismos filtros que `.ver`.
     *
     * El navegador descargará el archivo directamente. Usar el blob
     * devuelto para forzar la descarga con un `<a download>`.
     */
    exportar: (nominaId: number, params?: PlanillaDiariaFiltros) =>
      apiClient.getBlob(
        `/v1/tenant/nominas/${nominaId}/planilla-diaria/exportar${toQuery(params as Record<string, unknown>)}`,
        T,
      ),
  },

  // ─── NominaEmpleado ────────────────────────────────────────────────────────
  quitarEmpleado: (nominaEmpleadoId: number) =>
    apiClient.delete<{ message: string }>(`/v1/tenant/nomina-empleado/${nominaEmpleadoId}`, T),

  /**
   * §5.1 — Cálculo propuesto, sin persistir.
   *
   * `aplicarComplementoSmlv` simula el interruptor del complemento de salario
   * mínimo (2026-12-01): el backend devuelve todos los totales recalculados,
   * así que el front no recalcula nada. Sin el parámetro manda lo que la fila
   * guardó o la regla de la empresa.
   *
   * `excluirDeduccionesLegales` simula quitar salud, pensión o FSP
   * (2026-12-30). Mandar solo después de que el usuario toque el control; el
   * array vacío es la decisión válida de descontar todo.
   */
  preview: (
    nominaEmpleadoId: number,
    opciones?: {
      signal?: AbortSignal;
      aplicarComplementoSmlv?: boolean;
      excluirDeduccionesLegales?: ClaveDeduccionLegal[];
    },
  ) =>
    apiClient.get<{ data: PreviewLiquidacion }>(
      `/v1/tenant/nomina-empleado/${nominaEmpleadoId}/preview${queryPreview(opciones)}`,
      T,
      opciones?.signal,
    ),

  resumenTrabajo: (nominaEmpleadoId: number) =>
    apiClient.get<{ data: ResumenTrabajo }>(
      `/v1/tenant/nomina-empleado/${nominaEmpleadoId}/resumen-trabajo`,
      T,
    ),

  /** §5.3 — Liquidar la última fila PENDIENTE cierra la nómina (`cierre_automatico`). */
  liquidar: (nominaEmpleadoId: number, payload: LiquidarPayload) =>
    apiClient.post<{
      data: NominaEmpleado;
      message: string;
      advertencia?: AdvertenciaGajosSinDespachar;
      cierre_automatico?: CierreAutomaticoNomina;
    }>(`/v1/tenant/nomina-empleado/${nominaEmpleadoId}/liquidar`, payload, T),

  reLiquidar: (nominaEmpleadoId: number, payload: LiquidarPayload) =>
    apiClient.put<{
      data: NominaEmpleado;
      message: string;
      advertencia?: AdvertenciaGajosSinDespachar;
      cierre_automatico?: CierreAutomaticoNomina;
    }>(`/v1/tenant/nomina-empleado/${nominaEmpleadoId}/liquidacion`, payload, T),

  desprendible: (nominaEmpleadoId: number) =>
    apiClient.get<{ data: DesprendibleData }>(
      `/v1/tenant/nomina-empleado/${nominaEmpleadoId}/desprendible`,
      T,
    ),

  desprendiblePdf: (nominaEmpleadoId: number) =>
    apiClient.getBlob(`/v1/tenant/nomina-empleado/${nominaEmpleadoId}/desprendible/pdf`, T),

  desprendibleWhatsapp: (nominaEmpleadoId: number) =>
    apiClient.post<{
      message: string;
      data: { url: string; filename: string; expires_at: string };
    }>(`/v1/tenant/nomina-empleado/${nominaEmpleadoId}/desprendible/whatsapp`, undefined, T),

  // ─── Conceptos ─────────────────────────────────────────────────────────────
  conceptos: {
    listar: (params?: { tipo?: TipoConcepto; activo?: boolean }) =>
      apiClient.get<{ data: NominaConcepto[] }>(
        `/v1/tenant/nomina-conceptos${toQuery(params)}`,
        T,
      ),

    /**
     * GET /v1/tenant/nomina-conceptos/{id} — detalle completo para el
     * formulario de edición (doc §8.3). Trae además `en_uso` y `eliminable`.
     * Permiso: `nomina-conceptos.ver` o `nomina-conceptos.gestionar`.
     */
    ver: (id: number) =>
      apiClient.get<{ data: NominaConcepto }>(
        `/v1/tenant/nomina-conceptos/${id}`,
        T,
      ),

    /**
     * `tipo` admite varios separados por coma desde 2026-12-14 (doc §8.2),
     * que es como se piden juntas las dos clases de bonificación.
     */
    select: (params?: { tipo?: TipoConcepto | string; aplica_a?: AplicaA }) =>
      apiClient.get<{ data: NominaConcepto[] }>(
        `/v1/tenant/nomina-conceptos/select${toQuery(params)}`,
        T,
      ),

    crear: (payload: Partial<NominaConcepto>) =>
      apiClient.post<{ data: NominaConcepto; message: string }>(
        `/v1/tenant/nomina-conceptos`,
        payload,
        T,
      ),

    editar: (id: number, payload: Partial<NominaConcepto>) =>
      apiClient.put<{ data: NominaConcepto; message: string }>(
        `/v1/tenant/nomina-conceptos/${id}`,
        payload,
        T,
      ),

    eliminar: (id: number) =>
      apiClient.delete<{ message: string }>(`/v1/tenant/nomina-conceptos/${id}`, T),
  },
};

// ─── Códigos de error específicos del módulo (doc §0) ─────────────────────────
export const NominaErrorCodes = {
  /** Ya existe una nómina con (tenant, año, mes, quincena). */
  NOMINA_DUPLICADA: 'NOMINA_DUPLICADA',
  /**
   * 409 (§2.5) — Borrar una nómina o una fila importada que una cesantía,
   * unos intereses o una prima ya usaron como fuente. Trae `liquidaciones[]`.
   * Esas liquidaciones no se recalculan nunca: hay que reabrirlas o
   * eliminarlas antes.
   */
  NOMINA_IMPORTADA_CONSUMIDA: 'NOMINA_IMPORTADA_CONSUMIDA',
  /** Intento de mutar una nómina ya CERRADA. */
  NOMINA_CERRADA: 'NOMINA_CERRADA',
  /** Intento de editar/eliminar nómina con empleados ya LIQUIDADOS. */
  NOMINA_CON_LIQUIDADOS: 'NOMINA_CON_LIQUIDADOS',
  /** Intento de cerrar nómina con empleados aún PENDIENTES. */
  NOMINA_CON_PENDIENTES: 'NOMINA_CON_PENDIENTES',
  /**
   * PR-V2 (2026-11-19) — Hay jornal o cosecha en días de una vacación del
   * sistema dentro del período. Interrumpir la vacación (CST art. 188) o
   * corregir la planilla; es **forzable** con motivo.
   */
  NOMINA_CON_VACACION_TRABAJADA: 'NOMINA_CON_VACACION_TRABAJADA',
  /**
   * 2026-12-01 — Al cerrar la nómina que cierra el mes: algún colaborador de
   * producción queda bajo el mínimo proporcional del mes. Trae
   * `colaboradores[]`, `forzable: true` y `motivo_requerido: false`. Salida
   * normal: volver a liquidar la fila con el complemento encendido.
   */
  NOMINA_BAJO_MINIMO_MENSUAL: 'NOMINA_BAJO_MINIMO_MENSUAL',
  /**
   * 2026-12-01 — Al cerrar: algún colaborador de la nómina está registrado
   * en una planilla **sin aprobar** de un día que ya tiene otra planilla
   * aprobada. Su fila se liquidó con una falta que no existe. Trae
   * `colaboradores[]`, `fechas[]`, `forzable: true` y
   * `motivo_requerido: true`. Salida normal: aprobar la planilla y volver a
   * liquidar a esa gente.
   */
  NOMINA_CON_PLANILLAS_EN_BORRADOR: 'NOMINA_CON_PLANILLAS_EN_BORRADOR',
  /** `forzar: true` sin `motivo_forzado` al cerrar. */
  MOTIVO_FORZADO_REQUERIDO: 'MOTIVO_FORZADO_REQUERIDO',
  /**
   * PR-L15 — Al cerrar: una fila liquidó un tramo de vacaciones que ya no
   * coincide con la vacación viva (se anuló, se pagó a mano, se re-liquidó o
   * cambió de modo). Trae `nomina_empleado_ids[]` y `vacaciones[]` con las
   * diferencias; hay que re-liquidar esas filas y cerrar de nuevo.
   */
  VACACIONES_DESACTUALIZADAS_EN_NOMINA: 'VACACIONES_DESACTUALIZADAS_EN_NOMINA',
  /**
   * PR-N8 — Al liquidar: el colaborador tiene ausencias PENDIENTE de día
   * completo o solicitudes de vacaciones PENDIENTE que cruzan el período.
   * El preview lo anticipa en `bloqueos[]`. Sin `forzar`: hay que aprobar o
   * rechazar la novedad y volver a liquidar.
   */
  NOVEDADES_PENDIENTES_EN_PERIODO: 'NOVEDADES_PENDIENTES_EN_PERIODO',
  /**
   * PR-N8 — Al cerrar: lo mismo, pero detectado sobre filas ya liquidadas
   * (la novedad se registró después). Trae `colaboradores[]`; hay que
   * decidirla y **volver a liquidar** a esa gente.
   */
  NOMINA_CON_NOVEDADES_PENDIENTES: 'NOMINA_CON_NOVEDADES_PENDIENTES',
  /**
   * 409 (2026-12-16, §6.1 paso 3-sexies) — Al cerrar: alguna fila se liquidó
   * con horas extra o ausencias distintas de las que hay hoy, porque se
   * aprobaron, se editaron o se rechazaron después de liquidarla. Cerrar así
   * las dejaría marcadas como pagadas sin haberse pagado. Trae
   * `nomina_empleado_ids[]` y `colaboradores[]`; **no es forzable**: hay que
   * volver a liquidar esas filas. El checklist del paso 4 lo anticipa.
   */
  NOVEDADES_DESACTUALIZADAS_EN_NOMINA: 'NOVEDADES_DESACTUALIZADAS_EN_NOMINA',
  /** Intento de quitar un empleado ya liquidado. */
  EMPLEADO_LIQUIDADO: 'EMPLEADO_LIQUIDADO',
  /**
   * 404 (2026-12-17, §3.3) — La fila ya no existe: otra operación la quitó
   * en ese instante, casi siempre el doble clic del mismo usuario. Antes la
   * segunda petición respondía 200. El resultado es el que se buscaba.
   */
  NOMINA_EMPLEADO_NO_ENCONTRADO: 'NOMINA_EMPLEADO_NO_ENCONTRADO',
  /**
   * 404 (2026-12-17, §0) — La nómina se eliminó mientras se agregaba o se
   * quitaba a alguien. No hay nada que reintentar: hay que volver al listado.
   */
  NOMINA_NO_ENCONTRADA: 'NOMINA_NO_ENCONTRADA',
  /** Intento de pedir desprendible a un empleado aún PENDIENTE. */
  EMPLEADO_NO_LIQUIDADO: 'EMPLEADO_NO_LIQUIDADO',
  /** Intento de pedir resumen-trabajo a un empleado FIJO. */
  EMPLEADO_NO_VARIABLE: 'EMPLEADO_NO_VARIABLE',
  /** Falta `salario_minimo_vigente` o FIJO sin `salario_base`. */
  CALC_ERROR: 'CALC_ERROR',
  /** Concepto referenciado por nóminas existentes — no se puede eliminar. */
  CONCEPTO_EN_USO: 'CONCEPTO_EN_USO',
  /** Concepto obligatorio (SALUD/PENSIÓN/etc.) — no se puede eliminar. */
  CONCEPTO_OBLIGATORIO: 'CONCEPTO_OBLIGATORIO',
  /** Cierre falla porque hay cosechas y no se confirmó el paso 3. */
  NOMINA_VALIDACION_COSECHA_REQUERIDA: 'NOMINA_VALIDACION_COSECHA_REQUERIDA',
  /**
   * §2.6 — Un colaborador ya está en otra nómina cuyo rango de días se cruza.
   * En 201 viaja como `omitidos[]`; en 409 (mover el período de una nómina)
   * bloquea el PUT.
   */
  COLABORADOR_EN_NOMINA_SOLAPADA: 'COLABORADOR_EN_NOMINA_SOLAPADA',
  /**
   * §2.6 — El contratista del operario ya tiene gente en otra nómina con
   * días cruzados. Viaja en `omitidos[]`: un tercero no se parte entre
   * dos nóminas del mismo período.
   */
  TERCERO_EN_NOMINA_SOLAPADA: 'TERCERO_EN_NOMINA_SOLAPADA',
  /**
   * §2.1 — Crear (o mover el rango de) una nómina en un año sin calendario
   * de festivos materializado. El mensaje incluye el comando artisan literal
   * porque quien recibe este 409 casi nunca es quien puede correr artisan.
   */
  CALENDARIO_FESTIVOS_AUSENTE: 'CALENDARIO_FESTIVOS_AUSENTE',
  /**
   * §9.9 — Advertencia (200 ⚠) dentro de respuestas exitosas cuando la
   * última conciliación del calendario contra la fuente externa reportó
   * discrepancia. No bloquea.
   */
  CALENDARIO_FESTIVOS_DESACTUALIZADO: 'CALENDARIO_FESTIVOS_DESACTUALIZADO',
  /**
   * §9.9 — Advertencia (200 ⚠) del preview cuando `tipos_hora_extra.HRD`
   * diverge del escalón legal vigente para las fechas liquidadas.
   */
  RECARGO_DOMINICAL_DESACTUALIZADO: 'RECARGO_DOMINICAL_DESACTUALIZADO',
  /**
   * §9.9 — Advertencia (200 ⚠) del preview cuando se perdieron dominicales
   * por inasistencia sin justa causa (art. 173 num. 1). Es el aviso que
   * explica un devengado menor.
   */
  DESCANSO_DOMINICAL_PERDIDO: 'DESCANSO_DOMINICAL_PERDIDO',
  /** §14.1 — Admin de tenant intentó mutar una fila del calendario nacional. */
  FESTIVO_NACIONAL_INMUTABLE: 'FESTIVO_NACIONAL_INMUTABLE',
  /** §14.1 — El tenant ya tiene configuración de festivo para esa fecha. */
  FESTIVO_DUPLICADO: 'FESTIVO_DUPLICADO',
  /** §14.1 — Año fuera de [1984, año actual + 5]. */
  FESTIVO_FUERA_DE_RANGO: 'FESTIVO_FUERA_DE_RANGO',
  /** Cierre falla porque hay un tercero presente sin `nomina_tercero` calculado. */
  NOMINA_TERCERO_NO_LIQUIDADO: 'NOMINA_TERCERO_NO_LIQUIDADO',
  /** El operario reportó una labor sin precio en `tercero_labor_precios`. */
  TERCERO_LABOR_SIN_PRECIO: 'TERCERO_LABOR_SIN_PRECIO',
  /** `operario_ids[]` incluye un operario cuyo `tercero_id` no está habilitado. */
  OPERARIO_NO_PERTENECE_A_TERCERO: 'OPERARIO_NO_PERTENECE_A_TERCERO',
  /** Intento de quitar un operario con `nomina_tercero` ya liquidado. */
  OPERARIO_LIQUIDADO_EN_TERCERO: 'OPERARIO_LIQUIDADO_EN_TERCERO',
  /**
   * @deprecated Desde doc §7.5: el endpoint `POST /registrar-pago` YA NO
   * valida los datos bancarios del tercero. Este código se mantiene por
   * compatibilidad con backends antiguos pero no debería activarse.
   */
  TERCERO_SIN_DATOS_BANCARIOS: 'TERCERO_SIN_DATOS_BANCARIOS',
  /**
   * `concepto_id` al agregar un descuento no existe, no es
   * `tipo=DEDUCCION_VOLUNTARIA` o está inactivo (doc §7.5).
   */
  DESCUENTO_CONCEPTO_INVALIDO: 'DESCUENTO_CONCEPTO_INVALIDO',
  /**
   * El `id` de descuento no existe o no pertenece al operario solicitado
   * (doc §7.6). Aplica a DELETE `.../descuentos/{descuento}`.
   */
  DESCUENTO_NO_ENCONTRADO: 'DESCUENTO_NO_ENCONTRADO',
  /**
   * Intento de eliminar/liquidar un tercero que no tiene operarios en esa
   * nómina. Aplica a DELETE /nominas/{id}/terceros/{tercero} y POST /liquidar
   * (doc §3.5 y §7.3). HTTP 404 o 422.
   */
  TERCERO_SIN_OPERARIOS_EN_NOMINA: 'TERCERO_SIN_OPERARIOS_EN_NOMINA',
  /**
   * El acta ya está en PAGADO. Lo responde `registrar-pago` y, desde
   * 2026-12-14, también agregar o eliminar un descuento (doc §7.5, §7.6):
   * un descuento cambiaría lo que se le debe al contratista después de
   * girarle. Los descuentos se registran **antes** de registrar el pago.
   */
  ACTA_TERCERO_YA_PAGADA: 'ACTA_TERCERO_YA_PAGADA',
  /**
   * 2026-12-14 (doc §6.5) — La fila es de un operario de contratista: no
   * tiene desprendible de pago. Lo responden desprendible, su PDF, el envío
   * por WhatsApp y resumen-trabajo. El cuerpo trae `nomina_id`, `tercero_id`,
   * `operario_id` y `enlaces` al acta, que es su documento.
   */
  DESPRENDIBLE_NO_APLICA_OPERARIO: 'DESPRENDIBLE_NO_APLICA_OPERARIO',
  /**
   * 2026-12-14 (doc §7.3) — **Advertencia, no error**: viaja en
   * `advertencias[]` del 200 de liquidar el acta cuando el total nuevo no es
   * el que ya se le giró al contratista.
   */
  ACTA_PAGADA_TOTAL_DIFIERE: 'ACTA_PAGADA_TOTAL_DIFIERE',
  /** Acta no calculada aún; ejecutar `POST /liquidar` primero (doc §7.2). */
  ACTA_NO_CALCULADA: 'ACTA_NO_CALCULADA',
  /**
   * Intento de editar `valor_total`/`num_cuotas`/fechas de un préstamo con
   * cuotas ya aplicadas (doc §15). Solo se permiten cambios en `concepto`
   * y `observaciones` en ese estado.
   */
  PRESTAMO_NO_EDITABLE: 'PRESTAMO_NO_EDITABLE',
  /**
   * `prestamo_cuota_id` en `deducciones_voluntarias[]` referencia una cuota
   * que ya está APLICADA (doc §5.3 + §15).
   */
  PRESTAMO_CUOTA_NO_PENDIENTE: 'PRESTAMO_CUOTA_NO_PENDIENTE',
  /**
   * 409 (2026-12-15) — la cuota estaba PENDIENTE al leer el preview y otra
   * operación (otra nómina, un abono directo o una reprogramación) la aplicó
   * antes de que esta liquidación la guardara. No se persistió nada: la fila
   * queda como estaba. Trae `prestamo_cuota_id` y `prestamo_id`. Se maneja
   * igual que `PRESTAMO_CUOTA_NO_PENDIENTE`: avisar y recargar el preview.
   */
  CUOTA_YA_APLICADA: 'CUOTA_YA_APLICADA',
  /**
   * La cuota de préstamo no pertenece al empleado que se está liquidando
   * (doc §15).
   */
  PRESTAMO_CUOTA_EMPLEADO_MISMATCH: 'PRESTAMO_CUOTA_EMPLEADO_MISMATCH',
  /** `prestamo_id` + `saldar` sobre un préstamo que no es del colaborador. */
  PRESTAMO_EMPLEADO_MISMATCH: 'PRESTAMO_EMPLEADO_MISMATCH',
  /** La cuota o el saldo son de un préstamo CANCELADO o PAGADO. */
  PRESTAMO_NO_VIGENTE: 'PRESTAMO_NO_VIGENTE',
  /** `saldar` sobre un préstamo que ya no tiene cuotas pendientes. */
  PRESTAMO_SIN_CUOTAS_PENDIENTES: 'PRESTAMO_SIN_CUOTAS_PENDIENTES',
  /**
   * El `valor` enviado no es el monto de la cuota ni el saldo al saldar. La
   * respuesta trae `esperado` y `recibido`.
   */
  PRESTAMO_VALOR_NO_COINCIDE: 'PRESTAMO_VALOR_NO_COINCIDE',
  /**
   * Intento de crear un préstamo para un operario de tercero — solo
   * colaboradores internos son elegibles (API_PRESTAMOS §0).
   */
  PRESTAMO_SOLO_COLABORADORES: 'PRESTAMO_SOLO_COLABORADORES',
  /** Usuario sin permiso para la acción. */
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  /**
   * 2026-12-30 — Clave desconocida en `excluir_deducciones_legales`. No
   * debería ocurrir si se mandan las `clave` que trajo el preview.
   */
  EXCLUSION_DEDUCCIONES_INVALIDA: 'EXCLUSION_DEDUCCIONES_INVALIDA',
} as const;

export type NominaErrorCode =
  typeof NominaErrorCodes[keyof typeof NominaErrorCodes];

/** El acta a la que apunta un 409 `DESPRENDIBLE_NO_APLICA_OPERARIO`. */
export interface ActaDelOperario {
  nominaId: number;
  terceroId: number;
}

/**
 * Saca del 409 `DESPRENDIBLE_NO_APLICA_OPERARIO` (doc §6.5) el acta a la que
 * hay que llevar al usuario.
 *
 * El cliente conserva el cuerpo completo del error, pero `ApiError` solo tipa
 * lo común: `nomina_id` y `tercero_id` vienen sueltos ahí. Devuelve `null`
 * si el error es otro o el cuerpo no los trae.
 */
export function actaDelOperario(e: unknown): ActaDelOperario | null {
  if (typeof e !== 'object' || e === null) return null;
  const cuerpo = e as { code?: unknown; nomina_id?: unknown; tercero_id?: unknown };
  if (cuerpo.code !== NominaErrorCodes.DESPRENDIBLE_NO_APLICA_OPERARIO) return null;
  const nominaId = Number(cuerpo.nomina_id);
  const terceroId = Number(cuerpo.tercero_id);
  if (!Number.isFinite(nominaId) || !Number.isFinite(terceroId)) return null;
  return { nominaId, terceroId };
}
