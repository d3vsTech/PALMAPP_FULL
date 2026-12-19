/**
 * API — Préstamos a colaboradores (doc API_NOMINA.md §15 + API_PRESTAMOS.md)
 *
 * Módulo independiente accesible desde Pagos/Nómina. Registra adelantos y
 * préstamos a colaboradores internos (solo `Empleado`, nunca operarios de
 * terceros). Los préstamos generan un calendario de cuotas quincenales que
 * aparecen en el preview de liquidación del colaborador
 * (`PreviewLiquidacion.prestamos_pendientes[]`). El liquidador decide en cada
 * quincena si aplica o no el descuento pasando `prestamo_cuota_id` en
 * `deducciones_voluntarias` (ver §5.3).
 *
 * El comprobante que firma el colaborador lo emite el backend desde el
 * 2026-10-27 (§12): antes lo armaba el navegador y el logo de la finca no
 * siempre llegaba. El recibo del abono sigue siendo del front.
 */

import { apiClient, PaginatedResponse } from './client';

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

// ─── Tipos ────────────────────────────────────────────────────────────────────

/**
 * Estados del préstamo (backend):
 *  - VIGENTE: hay cuotas pendientes.
 *  - PAGADO: `cuotas_pagadas == num_cuotas` — el motor lo marca al aplicar la
 *    última cuota en la liquidación. NO puede cancelarse (§6 devuelve 422).
 *  - CANCELADO: soft-delete manual desde el listado. Las cuotas PENDIENTE
 *    dejan de aparecer en el preview de liquidación.
 */
export type EstadoPrestamo = 'VIGENTE' | 'PAGADO' | 'CANCELADO';

/**
 * Estado individual de cada cuota del calendario.
 *  - PENDIENTE: aún no aplicada, aparece en el preview de la nómina del período.
 *  - APLICADA: descontada en la liquidación (`prestamo_cuota_id` fue enviado).
 *
 * No existe estado OMITIDA: si el liquidador no descuenta una cuota, queda
 * PENDIENTE y reaparece en el preview del siguiente período (doc §7.4).
 */
export type EstadoCuota = 'PENDIENTE' | 'APLICADA';

/**
 * Frecuencia de descuento del préstamo.
 *
 * Desde el 2026-12-07 es **columna propia** y se envía en el body (doc §4): un
 * tenant QUINCENAL admite préstamos quincenales y mensuales, uno MENSUAL solo
 * mensuales. Sin `frecuencia` el backend usa la del tenant, que es el
 * comportamiento anterior. Lo que el formulario puede ofrecer sale de
 * `opciones()`, no de `tipo_pago_nomina`.
 */
export type FrecuenciaPrestamo = 'QUINCENAL' | 'MENSUAL';

/** Un préstamo no se reparte en más de cinco años de descuentos. */
export const MAX_MESES_PRESTAMO = 60;

/**
 * Tope de cuotas según la frecuencia: 120 quincenas o 60 meses, que son los
 * mismos 60 meses. El backend valida 1–120 sin mirar la frecuencia, así que
 * el límite de los mensuales lo pone el front.
 */
export function maxCuotasPrestamo(frecuencia: FrecuenciaPrestamo): number {
  return frecuencia === 'QUINCENAL' ? MAX_MESES_PRESTAMO * 2 : MAX_MESES_PRESTAMO;
}

/** Una quincena del tenant, con sus días y la etiqueta ya armada (doc §9). */
export interface QuincenaOpcion {
  quincena: number;
  dia_inicio: number;
  dia_fin: number;
  /** "1ª quincena (1–15)". */
  etiqueta: string;
}

/**
 * `GET /prestamos/opciones` (doc §9) — todo lo que el formulario "Plan de
 * descuento" necesita, en una sola llamada. Reemplaza la consulta a
 * `GET /configuracion/nomina` para este formulario.
 */
export interface OpcionesPrestamo {
  tipo_pago_nomina: FrecuenciaPrestamo;
  /** Opciones del selector. Con una sola, se muestra fija. */
  frecuencias_permitidas: FrecuenciaPrestamo[];
  /** Valor inicial del selector (= `tipo_pago_nomina`). */
  frecuencia_por_defecto: FrecuenciaPrestamo;
  /** Vacío en un tenant MENSUAL. */
  quincenas: QuincenaOpcion[];
  /**
   * En un tenant quincenal, en qué quincena se descuenta la cuota de un
   * préstamo MENSUAL (siempre 2). `null` en un tenant mensual.
   */
  quincena_descuento_mensual: number | null;
}

/**
 * Cómo se descuentan los préstamos simultáneos del colaborador (doc §13).
 *
 *  - `SIMULTANEO`: cada préstamo sigue su calendario y la nómina propone las
 *    cuotas de todos. Es el valor por defecto.
 *  - `SECUENCIAL`: se descuenta primero el más antiguo; los demás quedan en
 *    espera con sus cuotas pendientes re-fechadas detrás del anterior.
 *
 * Es del colaborador, no del préstamo, y solo se puede poner en `SECUENCIAL`
 * con dos o más préstamos vigentes.
 */
export type ModoDescuentoPrestamos = 'SIMULTANEO' | 'SECUENCIAL';

/** Bloque `descuento` de cada préstamo del listado y el detalle (doc §13.3). */
export interface DescuentoPrestamo {
  modo: ModoDescuentoPrestamos;
  /**
   * Préstamos VIGENTES del colaborador. La opción de configurar el descuento
   * se ofrece con 2 o más.
   */
  simultaneos: number;
  /** Puesto entre los vigentes del colaborador (1 = el más antiguo). */
  orden: number | null;
  /** `true`: está en la cola detrás de otro y todavía no se descuenta. */
  en_espera: boolean;
}

/**
 * Lo que falta por descontar hoy (doc §3). Mismas claves que el
 * `plan_pendiente` del `PUT`, para prellenar el formulario de reprogramación.
 * `null` si no quedan cuotas pendientes.
 */
export interface PlanPendientePrestamo {
  num_cuotas: number;
  inicio_anio: number;
  inicio_mes: number;
  inicio_quincena: number | null;
  saldo_pendiente: number | string;
}

/** Si el plan del préstamo se puede reprogramar (doc §3). */
export interface EditablePrestamo {
  plan: boolean;
  /** `PRESTAMO_NO_VIGENTE` cuando `plan` es `false`. */
  motivo: string | null;
}

/**
 * Resultado de una reprogramación del saldo (doc §5.1). Viaja junto al
 * detalle, en firme o simulado.
 */
export interface ReprogramacionPrestamo {
  /** Suma de las cuotas APLICADA: no se tocan. */
  abonado: number | string;
  /** `valor_total - abonado`: lo que se reparte en las cuotas nuevas. */
  saldo: number | string;
  cuotas_aplicadas: number;
  cuotas_nuevas: number;
  cuota_valor: number | string;
  /**
   * Cuotas cuyo período ya pasó: la próxima liquidación las propone todas
   * juntas. Conviene avisarlo antes de guardar.
   */
  cuotas_que_nacen_atrasadas: number;
  /** `true` con `simular`: no se guardó nada. */
  simulado: boolean;
}

/** Fila individual del calendario de cuotas (doc §3). */
export interface PrestamoCuota {
  id: number;
  numero_cuota: number;
  anio: number;
  mes: number;
  /** null en préstamos MENSUAL; 1 o 2 en QUINCENAL. */
  quincena: number | null;
  monto: number | string;
  estado: EstadoCuota;
  /** Timestamp ISO de cuando se aplicó, o null si aún PENDIENTE. */
  aplicada_at?: string | null;
}

/**
 * Préstamo — shape completo (listar/ver) — doc §2 y §3.
 * El listado devuelve una lista de estos sin `cuotas[]`; el detalle sí
 * trae `cuotas[]` con el calendario completo.
 */
export interface Prestamo {
  id: number;
  /**
   * Subobjeto eager-loaded del colaborador (doc §2). El backend siempre lo
   * incluye en listar/ver — `empleado_id` no aparece como campo raíz.
   */
  empleado: {
    id: number;
    nombre_completo: string;
    documento: string;
    cargo: string;
  };
  concepto: string;
  /**
   * `PRE-{n}`: el consecutivo de la **empresa**, no el `id` de la fila (que es
   * global entre empresas). Viene en toda respuesta que devuelve un préstamo
   * desde el 2026-12-19. Para navegar se sigue usando `id`.
   */
  numero_comprobante: string;
  /**
   * Columna propia del préstamo desde el 2026-12-07 (§4): puede no coincidir
   * con `tipo_pago_nomina` del tenant.
   */
  frecuencia: FrecuenciaPrestamo;
  valor_total: number | string;
  saldo_pendiente: number | string;
  /** `floor(valor_total / num_cuotas)`. La última cuota absorbe el residuo. */
  cuota_valor: number | string;
  cuotas_pagadas: number;
  num_cuotas: number;
  /** Precomputado por el backend: "4/10". Ahorra un cálculo en la UI. */
  avance: string;
  /** Fecha ISO YYYY-MM-DD de la última cuota (o null si no calculable). */
  fecha_fin: string | null;
  estado: EstadoPrestamo;
  inicio_anio: number;
  inicio_mes: number;
  /** null en préstamos MENSUAL; 1 o 2 en QUINCENAL. */
  inicio_quincena: number | null;
  observaciones?: string | null;
  created_at?: string;
  /**
   * Cuándo se reprogramó el saldo por última vez (§5.1), o `null`. Con valor,
   * `num_cuotas`, `cuota_valor` y `fecha_fin` son los del plan vigente y no
   * los del original.
   */
  reprogramado_at?: string | null;
  /**
   * Cómo se descuentan los préstamos simultáneos del colaborador y el puesto
   * de este en la cola (§13.3). `undefined` en un backend anterior al deploy.
   */
  descuento?: DescuentoPrestamo;
  /** Solo en el detalle: lo que falta por descontar hoy (§3). */
  plan_pendiente?: PlanPendientePrestamo | null;
  /** Solo en el detalle: si el plan se puede reprogramar (§3). */
  editable?: EditablePrestamo;
  /**
   * Solo en la respuesta de una reprogramación (§5.1). El backend lo manda
   * junto al detalle; `editar()` lo lee de aquí o de la raíz.
   */
  reprogramacion?: ReprogramacionPrestamo;
  /** Solo presente en `GET /prestamos/{id}`. Calendario ordenado por `numero_cuota`. */
  cuotas?: PrestamoCuota[];
  /**
   * Soporte del préstamo, o `null` si no se ha cargado. Llega tanto en el
   * listado como en el detalle. Puede venir `undefined` en un backend anterior
   * al deploy del soporte: ahí la UI no ofrece la carga.
   */
  documento?: DocumentoPrestamo | null;
}

/**
 * Soporte del préstamo: el pagaré o la autorización de descuento por nómina
 * (CST arts. 149-150), con su propia observación.
 *
 * El archivo no vive en `prestamos`: vive en el expediente del colaborador
 * (categoría `PRESTAMOS`, tipo `SOPORTE_PRESTAMO`) y el préstamo solo guarda la
 * FK. De ahí los tres enlaces: los dos primeros son el proxy del módulo, que
 * funciona con permisos de nómina; `expediente` exige `colaboradores.ver`.
 *
 * `observacion` (singular) es la nota del documento, distinta de
 * `observaciones` (plural) del préstamo.
 */
export interface DocumentoPrestamo {
  id: number;
  nombre_archivo: string;
  mime_type: string;
  archivo_tamano: number | null;
  observacion: string | null;
  subido_por: string | null;
  subido_at: string | null;
  /** Solo pdf, jpeg, png y webp se pueden abrir inline. */
  previsualizable: boolean;
  enlaces: { descargar: string; visualizar: string; expediente: string };
}

/** Lo que admite el soporte: igual que el de una novedad. */
export const SOPORTE_PRESTAMO = {
  MIMES: ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'doc', 'docx'],
  MAX_KB: 10240,
} as const;

/** Cards superiores del listado (doc §1). */
export interface IndicadoresPrestamos {
  /** Conteo de préstamos con `estado=VIGENTE` del tenant. */
  prestamos_vigentes: number;
  /** Suma de `saldo_pendiente` de todos los préstamos VIGENTES. */
  saldo_total_pendiente: number;
}

/**
 * Payload de creación (doc §4).
 *
 * Desde el 2026-12-07 la frecuencia se envía: tiene que ser una de
 * `opciones().frecuencias_permitidas` o el backend responde 422
 * `PRESTAMO_FRECUENCIA_NO_PERMITIDA`. Sin ella se usa la del tenant.
 * `inicio_quincena` solo aplica a un préstamo QUINCENAL.
 */
export interface CrearPrestamoPayload {
  empleado_id: number;
  concepto: string;
  valor_total: number;
  /** 1–120 (validado por backend). */
  num_cuotas: number;
  /** >= 2020. */
  inicio_anio: number;
  /** 1–12. */
  inicio_mes: number;
  /** Omitir para usar la del tenant. */
  frecuencia?: FrecuenciaPrestamo;
  /**
   * Requerido si el préstamo es QUINCENAL (1 o 2). En un MENSUAL se ignora y
   * se guarda `null`.
   */
  inicio_quincena?: number | null;
  /** Notas internas — max 500 chars. */
  observaciones?: string | null;
}

/**
 * Payload de edición.
 *
 * Con `cuotas_pagadas > 0` y **sin** `plan_pendiente`, solo `concepto` y
 * `observaciones` son editables: cambiar un campo financiero responde 422
 * `PRESTAMO_NO_EDITABLE`. "Cambiar" es mandar un valor distinto al guardado,
 * así que reenviar el formulario entero sin tocarlo pasa.
 *
 * Para mover el plan de un préstamo que ya tiene descuentos se reprograma el
 * saldo con `plan_pendiente` (§5.1).
 */
export interface EditarPrestamoPayload {
  concepto?: string;
  observaciones?: string | null;
  valor_total?: number;
  num_cuotas?: number;
  inicio_anio?: number;
  inicio_mes?: number;
  inicio_quincena?: number | null;
  /** Frecuencia de las cuotas nuevas. Sin ella se conserva la actual. */
  frecuencia?: FrecuenciaPrestamo;
  /**
   * Reprograma el saldo (§5.1). Las cuotas APLICADA no se tocan; las
   * PENDIENTE se borran y el saldo se reparte en `num_cuotas` nuevas desde el
   * período indicado. Con esto, los `num_cuotas` e `inicio_*` sueltos del body
   * se ignoran.
   *
   * ⚠ Los `id` de las cuotas pendientes cambian: un editor de liquidación
   * abierto con el preview anterior recibe 422 al liquidar y hay que
   * recargarlo.
   */
  plan_pendiente?: {
    /** En cuántas cuotas se reparte el **saldo**, no el total. 1–120. */
    num_cuotas: number;
    inicio_anio: number;
    inicio_mes: number;
    /** Requerida si el préstamo queda QUINCENAL. */
    inicio_quincena?: number | null;
  };
  /** `true`: devuelve el resultado sin guardar nada ni auditar. */
  simular?: boolean;
}

/** Payload de `PUT /prestamos/modo-descuento` (doc §13.2). */
export interface CambiarModoDescuentoPayload {
  empleado_id: number;
  modo: ModoDescuentoPrestamos;
  /** `true`: devuelve cómo quedarían las fechas sin guardar nada. */
  simular?: boolean;
}

/** Un préstamo vigente dentro de la cola del colaborador (doc §13.1). */
export interface PrestamoEnCola {
  prestamo_id: number;
  concepto: string;
  frecuencia: FrecuenciaPrestamo;
  /** 1 = el que se está descontando. */
  orden: number;
  en_espera: boolean;
  saldo_pendiente: number | string;
  cuota_valor: number | string;
  cuotas_pendientes: number;
  /** Fechas reales de hoy. */
  proxima_cuota: { anio: number; mes: number; quincena: number | null } | null;
  fecha_fin: string | null;
  registrado_el: string | null;
}

/** Respuesta de `GET` y `PUT /prestamos/modo-descuento` (doc §13.1 y §13.2). */
export interface EstadoColaPrestamos {
  empleado_id: number;
  modo: ModoDescuentoPrestamos;
  /** `false` con menos de dos préstamos vigentes: no ofrecer la opción. */
  configurable: boolean;
  /** Solo los VIGENTES, en el orden en que se descontarían. */
  prestamos: PrestamoEnCola[];
  /** `true` con `simular`: no se guardó nada. Ausente en el GET. */
  simulado?: boolean;
}

// ─── Abonos (doc §8) ──────────────────────────────────────────────────────────

/**
 * Medios de pago aceptados por el endpoint de abonos directos (doc §8.2).
 * El backend responde también con `medio_pago_label` con la etiqueta legible.
 */
export type MedioPagoAbono =
  | 'DESCUENTO_NOMINA'
  | 'TRANSFERENCIA'
  | 'EFECTIVO'
  | 'CHEQUE'
  /**
   * PR-L9. Solo lo escribe el módulo de liquidaciones al pagar una
   * liquidación final: salda TODAS las cuotas pendientes de una vez con
   * referencia `LIQ-{id}`. El formulario de abono directo no lo acepta.
   */
  | 'LIQUIDACION_FINAL'
  | 'OTRO';

/**
 * Tipo del abono: NOMINA si fue aplicado vía liquidación de nómina,
 * DIRECTO si fue registrado con `POST /prestamos/{id}/abonos`.
 */
export type TipoAbono =
  | 'NOMINA'
  | 'DIRECTO'
  /**
   * PR-L9: el préstamo se saldó al pagar una liquidación final. Todas las
   * cuotas pendientes pasaron a APLICADA de una vez, con referencia LIQ-{id}.
   */
  | 'LIQUIDACION_FINAL';

/** Fila del historial unificado de abonos (doc §8.1). */
export interface AbonoPrestamo {
  id: number;
  numero_cuota: number;
  /** YYYY-MM-DD. */
  fecha: string;
  valor: number | string;
  medio_pago: MedioPagoAbono;
  /** Etiqueta legible provista por el backend, ej. "Descuento nómina". */
  medio_pago_label: string;
  referencia: string | null;
  nota: string | null;
  saldo_tras_abono: number | string;
  tipo: TipoAbono;
  /** Nombre del usuario que registró el abono. */
  registrado_por: string;
}

/** Resumen financiero del préstamo devuelto por `GET /prestamos/{id}/abonos`. */
export interface PrestamoResumenAbonos {
  id: number;
  concepto: string;
  estado: EstadoPrestamo;
  valor_total: number | string;
  total_abonado: number | string;
  saldo_pendiente: number | string;
  cuota_valor: number | string;
  cuotas_pagadas: number;
  num_cuotas: number;
  /** Porcentaje 0–100 calculado por el backend. */
  avance_pct: number;
}

/** Respuesta de `GET` y `POST /prestamos/{id}/abonos`. */
export interface HistorialAbonos {
  prestamo: PrestamoResumenAbonos;
  abonos: AbonoPrestamo[];
}

/** Payload de `POST /prestamos/{id}/abonos` (doc §8.2). */
export interface RegistrarAbonoPayload {
  /** YYYY-MM-DD. No puede ser fecha futura. */
  fecha: string;
  medio_pago: MedioPagoAbono;
  /** Nº transferencia, comprobante, etc. Max 100. */
  referencia?: string | null;
  /** Observación interna. Max 500. */
  nota?: string | null;
  /**
   * §8.3 — `true` aplica **todas** las cuotas pendientes de una vez, con la
   * misma fecha, medio y referencia, y deja el préstamo PAGADO.
   *
   * No existe el abono parcial por monto libre: el modelo es por cuota, y el
   * valor nunca se envía (es la suma de los montos pendientes). Como la última
   * cuota absorbe el residuo del redondeo, el saldo cierra exacto en cero.
   */
  saldar?: boolean;
}

// ─── Comprobante de préstamo / adelanto (doc §12) ─────────────────────────────

/**
 * El papel que el colaborador firma al recibir el dinero.
 *
 * Hasta el 2026-10-27 lo armaba el front con jsPDF. Ahora lo emite el backend
 * con el membrete y el logo de la empresa, que es lo que faltaba: el logo se
 * leía del navegador y en producción no siempre llegaba.
 *
 * No es el soporte adjunto (`DocumentoPrestamo`): ese es este mismo papel ya
 * firmado y escaneado, que la finca sube después.
 */
export interface ComprobantePrestamoCuota {
  numero_cuota: number;
  anio: number;
  mes: number;
  /** `null` en los préstamos MENSUAL. */
  quincena: number | null;
  /** "1ª quincena de enero de 2026" o "enero de 2026". */
  periodo_label: string;
  monto: number | string;
  estado: EstadoCuota;
  estado_label: string;
  /** Fecha del abono. Solo en las APLICADAS. */
  fecha: string | null;
  medio_pago: MedioPagoAbono | null;
  medio_pago_label: string | null;
  referencia: string | null;
}

/** Primer o último periodo de descuento del calendario. */
export interface PeriodoComprobantePrestamo {
  anio?: number;
  mes?: number;
  quincena?: number | null;
  /** Día 1 o 16 de la quincena, o fin de mes. */
  fecha: string | null;
  etiqueta: string;
}

export interface ComprobantePrestamo {
  id: number;
  /** `PRE-{n}`: consecutivo de la empresa desde el 2026-12-19, no el `id`. */
  numero_comprobante: string;
  titulo: string;
  estado: EstadoPrestamo;
  estado_label: string;
  empleado: {
    id: number;
    nombre_completo: string;
    tipo_documento: string | null;
    documento: string;
    /** El documento con su tipo delante: "C.C. 1098765432". */
    documento_label: string;
    cargo: string | null;
  };
  concepto: string;
  valor_total: number | string;
  /** "UN MILLÓN QUINIENTOS MIL PESOS M/CTE". */
  valor_en_letras: string;
  frecuencia: FrecuenciaPrestamo;
  frecuencia_label: string;
  plan: {
    cuota_valor: number | string;
    num_cuotas: number;
    inicio: PeriodoComprobantePrestamo;
    fin: PeriodoComprobantePrestamo;
  };
  avance: {
    cuotas_pagadas: number;
    cuotas_pendientes: number;
    /** `valor_total - saldo_pendiente`. */
    total_abonado: number | string;
    saldo_pendiente: number | string;
    /** "4/10". */
    avance: string;
  };
  /** El calendario completo, en orden. */
  cuotas: ComprobantePrestamoCuota[];
  observaciones: string | null;
  /** El soporte adjunto, si lo hay. */
  documento: DocumentoPrestamo | null;
  registro: { fecha: string; fecha_humana: string; registrado_por: string | null };
  /** Fecha de la última reprogramación del saldo (§5.1), o `null`. */
  reprogramado_el?: string | null;
  generado_el: string;
  filename: string;
}

/** Lo que devuelve `comprobanteWhatsapp`. La URL vive 7 días. */
export interface EnlaceComprobantePrestamo {
  url: string;
  filename: string;
  expires_at: string;
}

// ─── Endpoints ────────────────────────────────────────────────────────────────

export const prestamosApi = {
  /** GET /prestamos/indicadores — 2 cards: vigentes + saldo total. */
  indicadores: () =>
    apiClient.get<{ data: IndicadoresPrestamos }>(
      `/v1/tenant/prestamos/indicadores`,
      T,
    ),

  /**
   * GET /prestamos/opciones — frecuencias que el formulario puede ofrecer y
   * quincenas con sus días (doc §9).
   *
   * Es la única fuente de esas opciones: `tipo_pago_nomina` dice cómo paga el
   * tenant, no qué préstamos admite.
   */
  opciones: () =>
    apiClient.get<{ data: OpcionesPrestamo }>(
      `/v1/tenant/prestamos/opciones`,
      T,
    ),

  /**
   * GET /prestamos/modo-descuento — la cola de préstamos simultáneos del
   * colaborador, con las fechas reales de hoy (doc §13.1).
   */
  modoDescuento: (empleadoId: number) =>
    apiClient.get<{ data: EstadoColaPrestamos }>(
      `/v1/tenant/prestamos/modo-descuento${toQuery({ empleado_id: empleadoId })}`,
      T,
    ),

  /**
   * PUT /prestamos/modo-descuento — cambia el modo del colaborador (doc §13.2).
   *
   * Con `simular: true` devuelve cómo quedarían las fechas sin guardar, que es
   * lo que permite mostrar el antes y el después. 422 `PRESTAMOS_NO_SIMULTANEOS`
   * al pedir SECUENCIAL con menos de dos préstamos vigentes.
   */
  cambiarModoDescuento: (payload: CambiarModoDescuentoPayload) =>
    apiClient.put<{ data: EstadoColaPrestamos; message: string }>(
      `/v1/tenant/prestamos/modo-descuento`,
      payload,
      T,
    ),

  /** GET /prestamos — listado paginado con filtros. */
  listar: (params?: {
    empleado_id?: number;
    estado?: EstadoPrestamo;
    anio?: number;
    per_page?: number;
    page?: number;
  }) =>
    apiClient.get<PaginatedResponse<Prestamo>>(
      `/v1/tenant/prestamos${toQuery(params)}`,
      T,
    ),

  /** GET /prestamos/{id} — detalle con calendario `cuotas[]`. */
  ver: (id: number) =>
    apiClient.get<{ data: Prestamo }>(`/v1/tenant/prestamos/${id}`, T),

  /**
   * POST /prestamos — crea el préstamo y genera todas las cuotas del
   * calendario a partir de `inicio_anio/mes/quincena`. `cuota_valor` se
   * calcula automáticamente.
   */
  crear: (payload: CrearPrestamoPayload) =>
    apiClient.post<{ data: Prestamo; message: string }>(
      `/v1/tenant/prestamos`,
      payload,
      T,
    ),

  /**
   * PUT /prestamos/{id}.
   *
   * Sin `plan_pendiente` y con cuotas aplicadas, el backend rechaza con
   * `PRESTAMO_NO_EDITABLE` cualquier campo financiero. Con `plan_pendiente`
   * reprograma el saldo y devuelve el detalle resultante más
   * `reprogramacion` (§5.1), que llega en la raíz o dentro de `data` según
   * la versión del backend.
   */
  editar: (id: number, payload: EditarPrestamoPayload) =>
    apiClient.put<{
      data: Prestamo;
      message: string;
      reprogramacion?: ReprogramacionPrestamo;
    }>(
      `/v1/tenant/prestamos/${id}`,
      payload,
      T,
    ),

  /**
   * DELETE /prestamos/{id} — soft-delete. El préstamo pasa a CANCELADO y
   * las cuotas PENDIENTES asociadas quedan inaccesibles.
   */
  eliminar: (id: number) =>
    apiClient.delete<{ message: string }>(`/v1/tenant/prestamos/${id}`, T),

  /**
   * GET /prestamos/{id}/abonos — historial unificado (nómina + directos)
   * ordenado por `numero_cuota` ASC + resumen financiero del préstamo
   * (doc §8.1).
   */
  historialAbonos: (id: number) =>
    apiClient.get<{ data: HistorialAbonos }>(
      `/v1/tenant/prestamos/${id}/abonos`,
      T,
    ),

  /**
   * POST /prestamos/{id}/abonos — registra un abono DIRECTO (no proveniente
   * de nómina). El backend auto-aplica la próxima cuota PENDIENTE del
   * calendario, o **todas** con `saldar: true` (§8.3), y devuelve resumen +
   * historial actualizado (doc §8.2).
   *
   * Errores: 422 `PRESTAMO_NO_VIGENTE`, 422 `PRESTAMO_SIN_CUOTAS_PENDIENTES`.
   * Y, cuando otra operación toca la misma cuota en ese instante, 409
   * `CUOTA_YA_APLICADA` o 409 `PRESTAMO_NO_VIGENTE`: no se registró nada y
   * hay que recargar el préstamo antes de volver a intentar (doc §8.2).
   */
  registrarAbono: (id: number, payload: RegistrarAbonoPayload) =>
    apiClient.post<{ data: HistorialAbonos; message: string }>(
      `/v1/tenant/prestamos/${id}/abonos`,
      payload,
      T,
    ),

  /**
   * POST /prestamos/{id}/documento — sube, reemplaza o solo edita la nota.
   *
   * El archivo es obligatorio la **primera** vez; después se puede mandar solo
   * `observacion` para corregir la nota sin volver a subir el PDF, y una
   * `observacion` vacía la borra. Subir otro archivo **reemplaza** el anterior:
   * un préstamo tiene un soporte, no varios.
   *
   * Permiso `nomina.editar`. Un préstamo CANCELADO responde 404.
   */
  subirDocumento: (id: number, archivo: File | null, observacion?: string | null) => {
    const fd = new FormData();
    if (archivo) fd.append('documento', archivo);
    if (observacion !== undefined) fd.append('observacion', observacion ?? '');
    return apiClient.postForm<{ data: Prestamo; message: string }>(
      `/v1/tenant/prestamos/${id}/documento`,
      fd,
      T,
    );
  },

  /**
   * GET /prestamos/{id}/documento — descarga, o visualiza con `inline`.
   *
   * Es el proxy del módulo: sirve el archivo con permiso `nomina.ver`, sin
   * exigir `colaboradores.ver`. `inline` sobre un doc o docx responde 415
   * `MIME_NOT_PREVIEWABLE`; sin soporte, 404 `PRESTAMO_SIN_DOCUMENTO`.
   */
  descargarDocumento: (id: number, inline = false) =>
    apiClient.getBlob(
      `/v1/tenant/prestamos/${id}/documento${inline ? '?inline=1' : ''}`,
      T,
    ),

  /**
   * DELETE /prestamos/{id}/documento — borra el archivo del expediente y deja
   * la FK en null. Cancelar el préstamo **no** borra el soporte: queda como
   * evidencia en la ficha del colaborador.
   */
  eliminarDocumento: (id: number) =>
    apiClient.delete<{ message: string }>(`/v1/tenant/prestamos/${id}/documento`, T),

  /**
   * GET /prestamos/{id}/comprobante - el mismo contenido del PDF, en JSON.
   *
   * Sirve para previsualizarlo en pantalla sin descargar el archivo. El PDF
   * es la fuente: lo que se firma es `comprobantePdf`.
   */
  comprobante: (id: number) =>
    apiClient.get<{ data: ComprobantePrestamo }>(
      `/v1/tenant/prestamos/${id}/comprobante`,
      T,
    ),

  /**
   * GET /prestamos/{id}/comprobante/pdf - el pagaré con el membrete de la finca.
   *
   * Se puede pedir en cualquier momento de la vida del préstamo, VIGENTE o
   * PAGADO: refleja el avance real. Un préstamo CANCELADO está soft-deleted y
   * responde 404 `PRESTAMO_NO_ENCONTRADO`. `inline` lo abre en el visor en vez
   * de forzar la descarga, que es lo que quiere el botón "Imprimir".
   */
  comprobantePdf: (id: number, inline = false) =>
    apiClient.getBlob(
      `/v1/tenant/prestamos/${id}/comprobante/pdf${inline ? '?inline=1' : ''}`,
      T,
    ),

  /**
   * POST /prestamos/{id}/comprobante/whatsapp - devuelve **solo** la URL
   * firmada (7 días) a la ruta pública del PDF.
   *
   * El backend no arma el mensaje ni conoce el teléfono: el front abre
   * `https://wa.me/?text=` + `encodeURIComponent(url)` y el usuario elige el
   * contacto. Quien tenga el enlace mientras viva puede abrirlo.
   */
  comprobanteWhatsapp: (id: number) =>
    apiClient.post<{ data: EnlaceComprobantePrestamo }>(
      `/v1/tenant/prestamos/${id}/comprobante/whatsapp`,
      {},
      T,
    ),
};

// ─── Códigos de error específicos (doc §15) ───────────────────────────────────

export const PrestamoErrorCodes = {
  /**
   * Intento de cambiar `valor_total`/`num_cuotas`/`frecuencia`/fechas con
   * cuotas ya aplicadas **sin** `plan_pendiente` (con él se reprograma, §5.1).
   */
  PRESTAMO_NO_EDITABLE: 'PRESTAMO_NO_EDITABLE',
  /** Reprogramación con un `valor_total` menor o igual a lo ya abonado (§5.1). */
  PRESTAMO_VALOR_MENOR_QUE_ABONADO: 'PRESTAMO_VALOR_MENOR_QUE_ABONADO',
  /** `frecuencia` que el tenant no admite: QUINCENAL en un tenant MENSUAL (§4). */
  PRESTAMO_FRECUENCIA_NO_PERMITIDA: 'PRESTAMO_FRECUENCIA_NO_PERMITIDA',
  /** SECUENCIAL con menos de dos préstamos vigentes (§13.2). */
  PRESTAMOS_NO_SIMULTANEOS: 'PRESTAMOS_NO_SIMULTANEOS',
  /** `prestamo_cuota_id` en liquidación referencia una cuota ya APLICADA o inexistente. */
  PRESTAMO_CUOTA_NO_PENDIENTE: 'PRESTAMO_CUOTA_NO_PENDIENTE',
  /**
   * 409 (2026-12-15, doc §0 y §8.2) — la cuota estaba PENDIENTE al leerla y
   * otra operación la aplicó o la reprogramó en ese mismo instante. El abono
   * no se registró. Trae `prestamo_cuota_id` y `prestamo_id`. No se reintenta
   * solo: la cuota siguiente la decide el usuario viendo el historial.
   */
  CUOTA_YA_APLICADA: 'CUOTA_YA_APLICADA',
  /** La cuota no pertenece al empleado que se está liquidando. */
  PRESTAMO_CUOTA_EMPLEADO_MISMATCH: 'PRESTAMO_CUOTA_EMPLEADO_MISMATCH',
  /** Intento de crear un préstamo para un operario de tercero (doc §0). */
  PRESTAMO_SOLO_COLABORADORES: 'PRESTAMO_SOLO_COLABORADORES',
  /** GET o DELETE del soporte cuando no hay, o el archivo ya no está en disco. */
  PRESTAMO_SIN_DOCUMENTO: 'PRESTAMO_SIN_DOCUMENTO',
  /** `?inline=1` sobre un doc o docx: hay que descargarlo. */
  MIME_NOT_PREVIEWABLE: 'MIME_NOT_PREVIEWABLE',
  /** Intento de registrar abono en préstamo CANCELADO o PAGADO (doc §8.2). */
  PRESTAMO_NO_VIGENTE: 'PRESTAMO_NO_VIGENTE',
  /** Todas las cuotas del préstamo ya fueron aplicadas (doc §8.2). */
  PRESTAMO_SIN_CUOTAS_PENDIENTES: 'PRESTAMO_SIN_CUOTAS_PENDIENTES',
  /** El préstamo es de otro tenant, o está CANCELADO (doc §0 y §12.1). */
  PRESTAMO_NO_ENCONTRADO: 'PRESTAMO_NO_ENCONTRADO',
  /** Ruta pública del comprobante: la firma fue alterada o ya venció (§12.4). */
  ENLACE_INVALIDO_O_VENCIDO: 'ENLACE_INVALIDO_O_VENCIDO',
  /** Ruta pública del comprobante: el préstamo se borró o se canceló (§12.4). */
  DOCUMENTO_NO_DISPONIBLE: 'DOCUMENTO_NO_DISPONIBLE',
} as const;

export type PrestamoErrorCode =
  typeof PrestamoErrorCodes[keyof typeof PrestamoErrorCodes];
