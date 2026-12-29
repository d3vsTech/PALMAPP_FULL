/**
 * api/conteoDocumento.ts
 * Reconteo de un viaje leído desde la foto de la planilla de campo.
 * Contrato: API_VIAJES_CONTEO_DOCUMENTO.md · Guía: ENTREGA_FRONT_CONTEO_DOCUMENTO.md
 *
 * Base: /api/v1/tenant/viajes/{viaje}/conteo-documento · Auth: Bearer + X-Tenant-Id
 *
 * Lo único que escribe en el viaje es `confirmar`. Subir, consultar, revisar,
 * reemparejar y descartar no crean ni cambian detalles, reconteos ni el estado
 * del viaje, así que se pueden llamar las veces que haga falta.
 *
 * Vive aparte de `api/viajes.ts` porque es otro recurso con su propio ciclo de
 * vida; el PDF de la planilla en blanco sí quedó allá, junto a los demás
 * documentos del módulo (`viajesApi.formatoConteoPdf`).
 */
import { requestConToken } from './request';
import { apiClient } from './client';

// ─── helpers ────────────────────────────────────────────────────────────────

function tkn() { return localStorage.getItem('palmapp_token'); }

function raiz(viajeId: number): string {
  return `/api/v1/tenant/viajes/${viajeId}/conteo-documento`;
}

function get<T>(path: string): Promise<T> {
  return requestConToken<T>(path, { method: 'GET' }, tkn());
}
function post<T>(path: string, body?: unknown): Promise<T> {
  return requestConToken<T>(path, {
    method: 'POST',
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  }, tkn());
}

// ─── reglas del archivo (§2) ────────────────────────────────────────────────

/** Tipos que acepta el backend para cada hoja. */
export const TIPOS_PLANILLA = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'] as const;

/** 10 MB por archivo. */
export const MAX_BYTES_PLANILLA = 10 * 1024 * 1024;

/** Máximo de hojas por lectura: un camión con más de 10 cosechas usa varias. */
export const MAX_HOJAS_PLANILLA = 5;

/**
 * Valida tipo y peso antes de subir, para no gastar el viaje de red con un
 * archivo que el backend va a rechazar con 422.
 *
 * Devuelve el mensaje del primer problema, o `null` si los archivos sirven.
 */
export function validarPlanillas(archivos: File[]): string | null {
  if (archivos.length === 0) return 'Elige al menos una foto de la planilla';
  if (archivos.length > MAX_HOJAS_PLANILLA) {
    return `No se pueden subir más de ${MAX_HOJAS_PLANILLA} hojas por lectura`;
  }
  const malTipo = archivos.find((f) => !TIPOS_PLANILLA.includes(f.type as typeof TIPOS_PLANILLA[number]));
  if (malTipo) return `"${malTipo.name}" no es PDF, JPG ni PNG`;
  const pesado = archivos.find((f) => f.size > MAX_BYTES_PLANILLA);
  if (pesado) return `"${pesado.name}" pesa más de 10 MB`;
  return null;
}

// ─── tipos: documento y lectura ─────────────────────────────────────────────

/**
 * §3.1 — el estado es una señal visual; lo que decide qué se puede hacer es
 * la `propuesta`.
 */
export type EstadoConteoDocumento =
  | 'PENDIENTE'
  | 'PROCESANDO'
  | 'COMPLETADO'
  | 'REVISION_MANUAL'
  | 'FALLIDO'
  | 'DESCARTADO'
  | 'CONFIRMADO';

/** Estados en los que todavía se está leyendo: hay que seguir consultando. */
export const ESTADOS_EN_CURSO: EstadoConteoDocumento[] = ['PENDIENTE', 'PROCESANDO'];

/** Estados con propuesta sobre la que se puede trabajar. */
export const ESTADOS_REVISABLES: EstadoConteoDocumento[] = ['COMPLETADO', 'REVISION_MANUAL'];

export interface ArchivoConteo {
  /** Número de hoja, desde 1. */
  hoja: number;
  nombre_original: string;
  mime_type: string;
  tamano: number;
  /** Ruta del archivo en el backend. Se pide con el token, como blob. */
  url: string;
}

/** Cómo quedó la lectura de un renglón del papel (§3.2). */
export type EstadoRenglon = 'VACIO' | 'LEGIBLE' | 'DUDOSO' | 'TACHADO' | 'IGUAL_ARRIBA';

/** Texto literal de un renglón, sin interpretar. */
export interface FilaLectura {
  n: number;
  fecha_texto?: string | null;
  colaboradores_texto?: Array<string | null> | null;
  lote_texto?: string | null;
  sublote_texto?: string | null;
  gajos_texto?: string | null;
  peso_texto?: string | null;
  estado_renglon?: EstadoRenglon | null;
  nota?: string | null;
}

export interface HojaLectura {
  no_viaje_texto?: string | null;
  placa_texto?: string | null;
  filas?: FilaLectura[];
  total_gajos_texto?: string | null;
  total_peso_texto?: string | null;
  observaciones?: string | null;
}

/** Lo que la IA leyó, palabra por palabra. Sirve para "lo que dice el papel". */
export interface DatosExtraidosConteo {
  hojas?: HojaLectura[];
  notas?: string | null;
}

// ─── tipos: alertas (§5) ────────────────────────────────────────────────────

/**
 * `BLOQUEA` no se puede aceptar: se corrige el dato, se elige otra cosecha o
 * se saca el renglón. `REQUIERE_CONFIRMACION` se marca y su `llave` viaja en
 * `alertas_aceptadas` al confirmar.
 */
export type SeveridadAlerta = 'BLOQUEA' | 'REQUIERE_CONFIRMACION' | 'INFORMATIVA';

export interface AlertaConteo {
  code: string;
  severidad: SeveridadAlerta;
  /** `CODIGO:hoja:n` — `n = 0` para las de la hoja y `0:0` para las del viaje. */
  llave: string;
  mensaje: string;
  /** Campos extra según el código (cosecha_id, lote_id, peso_confirmado, …). */
  [extra: string]: unknown;
}

// ─── tipos: propuesta (§4) ──────────────────────────────────────────────────

/**
 * §4.2 — cómo quedó emparejado el renglón. `IA` tiene que distinguirse a
 * simple vista de `EXACTA`: esa diferencia es la que evita que el operador
 * acepte sin mirar una cosecha que el sistema dedujo.
 */
export type TipoEmparejamiento =
  | 'EXACTA'
  | 'IA'
  | 'DIFIEREN'
  | 'AMBIGUA'
  | 'NO_ENCONTRADA'
  | 'NO_APLICA'
  | 'MANUAL';

/** Cosecha propuesta, candidata o sugerida. Misma forma en los tres casos. */
export interface CosechaPropuesta {
  id: number;
  fecha: string;
  predio?: string | null;
  lote?: string | null;
  sublote?: string | null;
  colaboradores?: string[];
  gajos_reportados: number;
  gajos_pendientes: number;
  planilla_aprobada: boolean;
}

/** El texto de cada celda, con las comillas de "igual al de arriba" resueltas. */
export interface LecturaFilaPropuesta {
  fecha?: string | null;
  lote?: string | null;
  sublote?: string | null;
  colaboradores?: string[];
  gajos?: string | null;
  peso?: string | null;
}

export interface FilaPropuesta {
  hoja: number;
  /** Número impreso del renglón. Vienen los 10 de cada hoja, vacíos incluidos. */
  n: number;
  leido: LecturaFilaPropuesta;
  estado_renglon?: EstadoRenglon | null;
  nota?: string | null;
  emparejamiento: TipoEmparejamiento;
  /** La explicación de la IA, lista para mostrar. */
  motivo_ia?: string | null;
  cosecha: CosechaPropuesta | null;
  /** `null` = no se escribió ningún colaborador con nombre y apellido. */
  cuadrilla_coincide?: boolean | null;
  /** Cosechas entre las que hay que elegir. */
  candidatas?: CosechaPropuesta[];
  /** Cosechas parecidas para un `NO_ENCONTRADA`. Ninguna se elige sola. */
  sugerencias?: CosechaPropuesta[];
  /** Los gajos que se guardarían. `null` si no se pudieron leer. */
  gajos_en_viaje: number | null;
  /** Lo leído en la foto; no cambia con las correcciones del operador. */
  gajos_leidos: number | null;
  /** Peso que quedaría como peso confirmado de la cosecha. `null` = sin peso. */
  peso: number | null;
  peso_leido: number | null;
  /** `true` si el renglón se guardaría. */
  incluida: boolean;
  /** `true` si el operador sacó un renglón que tenía datos. */
  excluida?: boolean;
  propuesta_original?: { emparejamiento: TipoEmparejamiento; cosecha_id: number | null } | null;
  alertas?: AlertaConteo[];
}

export interface ControlHoja {
  hoja: number;
  total_leido_texto?: string | null;
  total_leido: number | null;
  total_calculado: number | null;
  renglones_con_dato: number;
  total_peso_texto?: string | null;
  observaciones?: string | null;
}

/** Totales al pie de cada hoja y sus alertas. */
export interface ControlesPropuesta {
  hojas?: ControlHoja[];
  total_leido: number | null;
  total_calculado: number | null;
  alertas?: AlertaConteo[];
}

export interface ResumenPropuesta {
  renglones_con_dato: number;
  exactos: number;
  por_ia: number;
  por_elegir: number;
  manuales: number;
  excluidos: number;
  /** Alertas `BLOQUEA` en total: renglones, hoja y viaje. */
  bloqueos: number;
  /** Alertas `REQUIERE_CONFIRMACION` en total. */
  por_confirmar: number;
  /**
   * Hay al menos un renglón y ninguna alerta bloquea. Falta además aceptar
   * las que requieren confirmación: eso lo controla el front.
   */
  se_puede_confirmar: boolean;
}

export interface EmparejamientoIa {
  disponible: boolean;
  emparejado_at?: string | null;
  modelo?: string | null;
  veces: number;
  /** `false` cuando ya se emparejó 5 veces (429 `LIMITE_EMPAREJAMIENTOS`). */
  puede_reemparejar: boolean;
}

export interface PropuestaConteo {
  viaje: {
    id: number;
    remision: string;
    placa?: string | null;
    fecha_viaje: string;
    alertas?: AlertaConteo[];
  };
  filas: FilaPropuesta[];
  controles: ControlesPropuesta;
  resumen: ResumenPropuesta;
  emparejamiento_ia: EmparejamientoIa;
}

// ─── tipos: documento ───────────────────────────────────────────────────────

export interface ConteoDocumento {
  id: number;
  estado: EstadoConteoDocumento;
  error_mensaje?: string | null;
  intentos?: number;
  procesado_at?: string | null;
  modelo_lectura?: string | null;
  modelo_emparejamiento?: string | null;
  archivos: ArchivoConteo[];
  datos_extraidos?: DatosExtraidosConteo | null;
  viaje?: { id: number; remision: string; estado: string } | null;
  /** Solo en `COMPLETADO` y `REVISION_MANUAL`. */
  propuesta?: PropuestaConteo | null;
}

/** Fila del listado de lecturas del viaje (§10). La más reciente primero. */
export interface ConteoDocumentoResumen {
  id: number;
  estado: EstadoConteoDocumento;
  hojas: number;
  error_mensaje?: string | null;
  creado_por?: string | null;
  created_at?: string | null;
  procesado_at?: string | null;
  confirmado_at?: string | null;
}

/** 202 al subir, o 200 con `duplicado: true` si esa foto ya estaba. */
export interface SubidaConteoDocumento {
  documento_id: number;
  estado: EstadoConteoDocumento;
  poll_url?: string;
  /** `true` = esa misma foto ya se había subido: ir directo a la revisión. */
  duplicado: boolean;
}

// ─── tipos: revisar y confirmar (§8, §9) ────────────────────────────────────

/**
 * Un renglón que el operador quiere guardar.
 *
 * En `revisar`, `cosecha_id: null` = "dejo la que se propuso" y
 * `gajos_en_viaje: null` = "dejo lo que se leyó". En `confirmar` los dos son
 * obligatorios.
 *
 * `peso` funciona distinto porque es opcional: si la llave **no viaja** el
 * backend propone el peso leído, así que para no guardar un peso que traía la
 * planilla hay que mandar `peso: null` explícito. Conviene enviarla siempre.
 */
export interface DetalleRevision {
  hoja: number;
  n: number;
  cosecha_id: number | null;
  gajos_en_viaje: number | null;
  peso?: number | null;
}

export interface ConfirmarConteoPayload {
  detalles: Array<DetalleRevision & { cosecha_id: number; gajos_en_viaje: number }>;
  /** Las `llave` de todas las alertas `REQUIERE_CONFIRMACION` que queden. */
  alertas_aceptadas?: string[];
  /** `true` deja aprobados los detalles creados. Por defecto `false`. */
  aprobar_reconteo?: boolean;
}

export type TipoCorreccion =
  | 'COSECHA_CAMBIADA'
  | 'GAJOS_CORREGIDOS'
  | 'PESO_CORREGIDO'
  | 'RENGLON_EXCLUIDO'
  | 'RENGLON_AGREGADO';

export interface CorreccionConteo {
  hoja: number;
  n: number;
  tipo: TipoCorreccion;
  origen?: TipoEmparejamiento | null;
  propuesta_cosecha_id?: number | null;
  aceptada_cosecha_id?: number | null;
  /** `null` cuando traía peso y se decidió no guardarlo. */
  aceptado?: number | null;
}

export interface ConfirmarConteoResponse {
  message?: string;
  data: {
    documento_id: number;
    estado: EstadoConteoDocumento;
    viaje: { id: number; estado: string; cantidad_gajos_total?: number | null };
    detalles: Array<{ id: number; viaje_id: number; cosecha_id: number; gajos_en_viaje: number; reconteo_aprobado: boolean }>;
    /** `true` = el viaje ya pasó a `EN_VALIDACION`. */
    auto_en_validacion: boolean;
    pendientes_de_aprobar: number;
    correcciones?: CorreccionConteo[];
    /** Las alertas informativas de lo guardado. */
    advertencias?: string[];
  };
}

/**
 * Cuerpo del 422 `ALERTAS_SIN_ATENDER` (§9.3). **No se guardó nada**: trae la
 * propuesta recalculada para repintar la pantalla sin otra consulta.
 */
export interface AlertasSinAtender {
  message?: string;
  code: string;
  bloquean?: AlertaConteo[];
  por_confirmar?: AlertaConteo[];
  propuesta?: PropuestaConteo;
}

// ─── API ────────────────────────────────────────────────────────────────────

export const conteoDocumentoApi = {
  /** GET — lecturas que tiene el viaje, la más reciente primero (`viajes.ver`). */
  listar: (viajeId: number) =>
    get<{ data: ConteoDocumentoResumen[] }>(raiz(viajeId)),

  /**
   * POST (`multipart`, campo `documentos[]`) — sube de 1 a 5 hojas y deja la
   * lectura en cola. `viajes.crear`.
   *
   * Validar tipo y peso antes con `validarPlanillas`.
   */
  subir: (viajeId: number, archivos: File[]) => {
    const form = new FormData();
    archivos.forEach((f) => form.append('documentos[]', f));
    return requestConToken<{ message?: string; data: SubidaConteoDocumento }>(
      raiz(viajeId),
      { method: 'POST', body: form },
      tkn(),
    );
  },

  /**
   * GET — estado, lectura y propuesta. Es la consulta de avance: se llama cada
   * 2 o 3 segundos mientras el estado sea `PENDIENTE` o `PROCESANDO`.
   *
   * La propuesta se recalcula en cada consulta contra el estado actual de las
   * cosechas, así que un cambio de afuera (otro viaje se llevó una cosecha,
   * se aprobó una planilla) ya se refleja aquí. No llama a la IA.
   */
  obtener: (viajeId: number, docId: number) =>
    get<{ data: ConteoDocumento }>(`${raiz(viajeId)}/${docId}`),

  /**
   * GET — la foto de la hoja `n` (desde 1). Está en disco privado: se pide con
   * el token y llega como blob.
   */
  archivo: (viajeId: number, docId: number, hoja: number) =>
    apiClient.getBlob(
      `/v1/tenant/viajes/${viajeId}/conteo-documento/${docId}/archivo/${hoja}`,
      true,
    ),

  /**
   * POST — repite **solo** el emparejamiento, sin releer la foto, con las
   * cosechas pendientes de este momento. Responde 202 y el documento vuelve a
   * `PROCESANDO`: hay que consultar como al subir.
   *
   * Si el nuevo emparejamiento falla, se conserva el anterior.
   */
  reemparejar: (viajeId: number, docId: number) =>
    post<{ message?: string; data: SubidaConteoDocumento }>(`${raiz(viajeId)}/${docId}/reemparejar`),

  /** POST — deja el documento en `DESCARTADO`. El viaje no cambia. */
  descartar: (viajeId: number, docId: number) =>
    post<{ message?: string; data: { id: number; estado: EstadoConteoDocumento } }>(
      `${raiz(viajeId)}/${docId}/descartar`,
    ),

  /**
   * POST — recalcula la propuesta con lo que el operador lleva en pantalla y
   * devuelve cómo quedarían las alertas. No escribe y no gasta en IA.
   *
   * Van solo los renglones que se quieren guardar: uno con datos que no se
   * envíe queda excluido. `detalles: []` es válido.
   */
  revisar: (viajeId: number, docId: number, detalles: DetalleRevision[]) =>
    post<{ data: { propuesta: PropuestaConteo } }>(
      `${raiz(viajeId)}/${docId}/revisar`,
      { detalles },
    ),

  /**
   * POST — **el único punto que escribe en el viaje**. Todo o nada.
   *
   * El servidor vuelve a calcular la propuesta contra el estado de ese
   * instante: si queda algo por corregir o por confirmar responde 422
   * `ALERTAS_SIN_ATENDER` y no escribe nada.
   */
  confirmar: (viajeId: number, docId: number, payload: ConfirmarConteoPayload) =>
    post<ConfirmarConteoResponse>(`${raiz(viajeId)}/${docId}/confirmar`, payload),
};

/** Códigos de error del flujo (§2, §6–§9). */
export const ConteoDocumentoErrorCodes = {
  /** 409 — el viaje no está en `CREADO`. */
  VIAJE_NO_EDITABLE: 'VIAJE_NO_EDITABLE',
  /** 404 — el viaje está anulado. */
  VIAJE_NOT_FOUND: 'VIAJE_NOT_FOUND',
  /** 429 — el viaje ya tiene 10 lecturas. */
  LIMITE_LECTURAS_VIAJE: 'LIMITE_LECTURAS_VIAJE',
  /** 429 — ya se emparejó 5 veces. `puede_reemparejar` lo anticipa. */
  LIMITE_EMPAREJAMIENTOS: 'LIMITE_EMPAREJAMIENTOS',
  /** 503 — el servidor no tiene la llave de la IA. */
  ANTHROPIC_SIN_CONFIGURAR: 'ANTHROPIC_SIN_CONFIGURAR',
  /** 404 — la hoja pedida no existe. */
  ARCHIVO_NO_ENCONTRADO: 'ARCHIVO_NO_ENCONTRADO',
  /** 409 — el documento no está en `COMPLETADO` ni `REVISION_MANUAL`. */
  DOCUMENTO_ESTADO_INVALIDO: 'DOCUMENTO_ESTADO_INVALIDO',
  /** 409 — ya se aceptó (doble clic, dos operadores). */
  DOCUMENTO_YA_CONFIRMADO: 'DOCUMENTO_YA_CONFIRMADO',
  /** 409 — la lectura se descartó. */
  DOCUMENTO_DESCARTADO: 'DOCUMENTO_DESCARTADO',
  /** 422 — el mismo `hoja` + `n` viene dos veces. */
  RENGLON_REPETIDO: 'RENGLON_REPETIDO',
  /** 422 — la planilla no tiene ese renglón. */
  RENGLON_DESCONOCIDO: 'RENGLON_DESCONOCIDO',
  /** 422 — `confirmar` sin ningún renglón. */
  SIN_RENGLONES: 'SIN_RENGLONES',
  /**
   * 422 — queda algo por corregir o por confirmar. No se guardó nada; el
   * cuerpo trae `bloquean[]`, `por_confirmar[]` y la `propuesta` recalculada.
   */
  ALERTAS_SIN_ATENDER: 'ALERTAS_SIN_ATENDER',
  /** 409 — otro viaje tomó la cosecha en el instante de guardar. */
  GAJOS_INSUFICIENTES: 'GAJOS_INSUFICIENTES',
  /** 409 — la cosecha ya está en este viaje. */
  COSECHA_YA_ASIGNADA: 'COSECHA_YA_ASIGNADA',
} as const;
