/**
 * API — Colaboradores
 * Base: /api/v1/tenant/colaboradores
 *
 * Cubre:
 *  - CRUD completo con soft delete + restaurar
 *  - Avatar (subir/eliminar, multipart)
 *  - Documentos (listar/subir/descargar/visualizar inline/eliminar)
 *  - Paramétricas para dropdowns: EPS / ARL / Fondos de Pensión / Entidades Bancarias
 *  - Listado liviano /select para wizards (Operaciones, Nómina, etc.)
 */
import { requestConToken, fetchConToken } from './request';
import { API_URL } from './env';

function tkn() { return localStorage.getItem('palmapp_token'); }

/** Host raíz del backend (sin `/api`), para componer URLs de avatares y documentos. */
export const FILES_BASE_URL = API_URL.replace(/\/api\/?$/, '');

/**
 * Convierte una URL de avatar relativa (ej. /storage/avatars/abc.jpg) en URL absoluta.
 * Si ya viene completa (http:// o https://) la devuelve tal cual.
 * Devuelve null si no hay URL.
 */
export function buildAvatarUrl(avatarUrl?: string | null): string | null {
  if (!avatarUrl) return null;
  if (/^https?:\/\//i.test(avatarUrl)) return avatarUrl;
  if (avatarUrl.startsWith('data:')) return avatarUrl;          // data URL (preview local)
  const path = avatarUrl.startsWith('/') ? avatarUrl : `/${avatarUrl}`;
  return `${FILES_BASE_URL}${path}`;
}

// ─── Tipos públicos ────────────────────────────────────────────────────────────

/** Tipos de documento soportados por el backend (§Tipos de Documento). */
export type TipoDocumento = 'CC' | 'TI' | 'PASAPORTE' | 'CE' | 'PPT';

/** Modalidad de pago — `PRODUCCION` reemplaza al antiguo `VARIABLE`. */
export type ModalidadPago = 'FIJO' | 'PRODUCCION';

/** Tipo de cuenta bancaria (incluye EFECTIVO desde la última versión del doc). */
export type TipoCuentaBancaria = 'AHORROS' | 'CORRIENTE' | 'EFECTIVO';

/** Predio asignado al colaborador (forma compacta). */
export interface PredioRefColaborador {
  id: number;
  nombre: string;
}

/**
 * Tipo de contrato (PR-L9). Vive en el contrato, no en la ficha. Lo exige la
 * indemnización del CST art. 64: sin él la liquidación final no sabe cuántos
 * días debe pagar por un despido sin justa causa.
 */
export type TipoContratoColaborador = 'INDEFINIDO' | 'TERMINO_FIJO' | 'OBRA_LABOR';

export const TIPO_CONTRATO_COLABORADOR_LABEL: Record<TipoContratoColaborador, string> = {
  INDEFINIDO: 'Término indefinido',
  TERMINO_FIJO: 'Término fijo',
  OBRA_LABOR: 'Obra o labor',
};

/** Contrato vigente que viene anidado en el detalle del colaborador. */
export interface ContratoVigenteColaborador {
  id: number;
  empleado_id: number;
  fecha_inicio: string;
  fecha_terminacion: string | null;
  /** Default `INDEFINIDO` en los contratos anteriores a PR-L9. */
  tipo_contrato?: TipoContratoColaborador;
  /** Obligatoria cuando el tipo es `TERMINO_FIJO`. */
  fecha_fin_pactada?: string | null;
  /** Motivo con el que se terminó el contrato (copia de `motivo_retiro`). */
  motivo_terminacion?: string | null;
  salario: string | number;
  estado_contrato: 'VIGENTE' | 'TERMINADO' | string;
  adjunto_path: string | null;
  adjunto_nombre_original: string | null;
  observacion: string | null;
  estado: boolean;
}

/** Shape canónico del colaborador (response de §1, §2). */
export interface Colaborador {
  id: number;
  // Personal
  primer_nombre: string;
  segundo_nombre: string | null;
  primer_apellido: string;
  segundo_apellido: string | null;
  // Identificación
  tipo_documento: TipoDocumento;
  documento: string;
  fecha_nacimiento: string;
  fecha_expedicion_documento: string;
  lugar_expedicion: string | null;
  // Contratación
  cargo: string;
  salario_base: string | number | null;
  /** Aplica subsidio de transporte. Default `true`. */
  subsidio_transporte: boolean;
  modalidad_pago: ModalidadPago;
  fecha_ingreso: string;
  fecha_retiro: string | null;
  /**
   * Motivo de la finalización de contrato (§4). Obligatorio en el PUT cuando
   * se registra una `fecha_retiro` nueva; el backend lo limpia si la fecha
   * se envía `null`.
   */
  motivo_retiro?: string | null;
  predio?: PredioRefColaborador | null;
  // Contacto
  correo_electronico: string | null;
  telefono: string | null;
  direccion: string | null;
  municipio: string | null;
  departamento: string | null;
  // Seguridad social (guardamos el nombre seleccionado del catálogo)
  eps: string | null;
  fondo_pension: string | null;
  fondo_cesantias: string | null;
  arl: string | null;
  caja_compensacion: string | null;
  // Dotación
  talla_camisa: string | null;
  talla_pantalon: string | null;
  talla_calzado: string | null;
  // Bancario
  tipo_cuenta: TipoCuentaBancaria | null;
  entidad_bancaria: string | null;
  numero_cuenta: string | null;
  // Emergencia
  contacto_emergencia_nombre: string | null;
  contacto_emergencia_telefono: string | null;
  // Avatar
  avatar_url?: string | null;
  // Estado y timestamps
  estado: boolean;
  created_at?: string;
  updated_at?: string;
  /** Solo presente en el detalle (§2). */
  contrato_vigente?: ContratoVigenteColaborador | null;
  /**
   * §13 — Nóminas en las que ha estado, para la pestaña "Pagos".
   *
   * `null` significa **sin permiso** `nomina.ver`: la pestaña se oculta. Un
   * colaborador que nunca estuvo en una nómina trae `filas: []` y totales en
   * cero, que es muy distinto.
   */
  pagos?: PagosColaborador | null;
}

/** Estado de la fila del colaborador dentro de una nómina (§13). */
export type EstadoPagoColaborador = 'PENDIENTE' | 'LIQUIDADO';

export type EstadoNominaPago = 'BORRADOR' | 'EN_PROGRESO' | 'CERRADA';

export interface NominaDePago {
  estado: EstadoNominaPago;
  etiqueta: string | null;
  tipo_pago: string;
  anio: number;
  mes: number;
  quincena: number | null;
  /** `true` = nómina cargada por archivo (importación de históricos). */
  historico: boolean;
}

export interface PeriodoDePago {
  /** El mismo texto que imprime el desprendible. */
  label: string;
  fecha_inicio: string;
  fecha_fin: string;
}

/**
 * Una nómina en la que estuvo el colaborador (§13).
 *
 * Con `estado: 'PENDIENTE'` todo el dinero llega en `null`, no en cero: aún no
 * hay liquidación. La pantalla pinta un guión, nunca "$0".
 */
export interface FilaPagoColaborador {
  /**
   * Id de la fila en esa nómina (`nomina_empleado.id`). **Con este id se pide
   * el desprendible**, no con `nomina_id`.
   */
  id: number;
  nomina_id: number;
  nomina: NominaDePago;
  periodo: PeriodoDePago;
  /** Cómo se liquidó ahí; puede diferir de la modalidad actual de la ficha. */
  salario_tipo: 'FIJO' | 'VARIABLE';
  estado: EstadoPagoColaborador;
  /** `LIQUIDADO` y nómina `CERRADA`. */
  pagado: boolean;
  fecha_liquidacion: string | null;
  /** Fecha de cierre de la nómina. `null` mientras `pagado` sea `false`. */
  fecha_pago: string | null;
  dias_trabajados: number | null;
  /** Ya incluye bonificaciones, vacaciones compensadas y auxilio de transporte. */
  devengado: number | null;
  /** La parte de `devengado` que es auxilio. Informativo: no se suma otra vez. */
  auxilio_transporte: number | null;
  deducciones: number | null;
  neto: number | null;
  /** `false` en `PENDIENTE`: el desprendible responde 409. */
  desprendible_disponible: boolean;
}

/** Total de lo que cumple los filtros, no de la página (§13). */
export interface TotalesPagoColaborador {
  nominas: number;
  liquidadas: number;
  pendientes: number;
  devengado: number;
  auxilio_transporte: number;
  deducciones: number;
  neto: number;
  /** De `neto`, lo que está en nóminas cerradas. */
  neto_pagado: number;
  /** De `neto`, lo liquidado en nóminas todavía abiertas. */
  neto_por_pagar: number;
}

export interface PagosColaborador {
  filas: FilaPagoColaborador[];
  totales: TotalesPagoColaborador;
  meta: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
  };
}

/** Filtros del bloque `pagos` dentro del detalle (§13). */
export interface FiltrosPagosColaborador {
  /** 2000 a 2100. */
  pagos_anio?: number;
  pagos_estado?: EstadoPagoColaborador;
  pagos_page?: number;
  /** 1 a 100. Default del backend: 15. */
  pagos_per_page?: number;
}

/** Payload de creación (§3). `salario_base` solo es obligatorio si FIJO. */
export interface CrearColaboradorPayload {
  primer_nombre: string;
  segundo_nombre?: string;
  primer_apellido: string;
  segundo_apellido?: string;
  tipo_documento: TipoDocumento;
  documento: string;
  fecha_nacimiento: string;
  fecha_expedicion_documento: string;
  lugar_expedicion?: string;
  cargo: string;
  salario_base?: number;
  subsidio_transporte?: boolean;
  modalidad_pago: ModalidadPago;
  predio_id?: number | null;
  fecha_ingreso: string;
  fecha_retiro?: string | null;
  /** Obligatorio si `fecha_retiro` es nueva o cambió (§4). */
  motivo_retiro?: string | null;
  /**
   * PR-L9. No es columna de la ficha: va al contrato que se crea o al
   * contrato vigente si ya existe. Default `INDEFINIDO`.
   */
  tipo_contrato?: TipoContratoColaborador;
  /** Obligatoria si `tipo_contrato = TERMINO_FIJO`; se limpia con los demás. */
  fecha_fin_pactada?: string | null;
  eps?: string;
  fondo_pension?: string;
  fondo_cesantias?: string;
  arl?: string;
  caja_compensacion?: string;
  talla_camisa?: string;
  talla_pantalon?: string;
  talla_calzado?: string;
  tipo_cuenta?: TipoCuentaBancaria;
  entidad_bancaria?: string;
  numero_cuenta?: string;
  correo_electronico?: string;
  telefono?: string;
  direccion?: string;
  municipio?: string;
  departamento?: string;
  contacto_emergencia_nombre?: string;
  contacto_emergencia_telefono?: string;
}

/** Payload de edición (§4). Todos opcionales + flag `estado`. */
export type EditarColaboradorPayload = Partial<CrearColaboradorPayload> & {
  estado?: boolean;
};

export interface ColaboradorListadoParams {
  search?: string;
  cargo?: string;
  modalidad_pago?: ModalidadPago;
  predio_id?: number;
  estado?: boolean;
  /** Incluir colaboradores eliminados (soft delete) junto con los vigentes */
  incluir_eliminados?: boolean;
  /** Devolver únicamente los colaboradores eliminados */
  solo_eliminados?: boolean;
  per_page?: number;
  page?: number;
}

export interface ColaboradorSelectParams {
  /**
   * Default `true` (solo activos). Ojo con la interacción con `fecha`: sin
   * `estado` explícito, además de los activos entran los **retirados en esa
   * fecha o después**, aunque su ficha ya esté inactiva. El retiro la apaga,
   * pero el retirado el 20 sí estaba el 19. Con `estado` explícito manda
   * `estado`, así que mandarlo de más pierde a esos retirados.
   */
  estado?: boolean;
  modalidad_pago?: ModalidadPago;
  predio_id?: number;
  /**
   * Nombre o cédula (≤ 100). Desde 2026-10-26 el backend lo aplica de verdad:
   * parte el texto por espacios y exige **cada palabra** en alguna de las
   * cuatro columnas de nombre o en el documento, sin importar el orden.
   * Antes se aceptaba y se ignoraba, y la lista llegaba entera.
   */
  q?: string;
  /**
   * `YYYY-MM-DD` (2026-09-23). Devuelve solo a quienes tienen un contrato que
   * cubre ese día: `estado = true`, `fecha_inicio <= fecha` y
   * `fecha_terminacion` nula o `>= fecha`. Quien no tiene contratos
   * registrados pasa el filtro.
   *
   * Es la lista ya filtrada, alternativa a aplicar `vinculacion[]` en memoria
   * como hace el wizard de planilla. Formato inválido → 422.
   */
  fecha?: string;
}

/** Item del listado /select (§0 dropdowns). */
export interface ColaboradorSelectItem {
  id: number;
  nombre_completo: string;
  documento: string;
  modalidad_pago: ModalidadPago;
  /**
   * Afiliaciones de la ficha (2026-10-26), con o sin `fecha`. `null` cuando
   * la ficha no las tiene.
   *
   * Con esto el Paso 2 de Novedades rellena "Entidad (EPS o ARL)" sin pedir
   * `GET /colaboradores/{id}`, que exige `colaboradores.ver`: quien solo
   * tiene `novedades.crear` no lo podría llamar.
   */
  eps?: string | null;
  arl?: string | null;
  /**
   * PR-N3. Solo se resuelve cuando se envía `fecha`; sin ella es `null` para
   * todos. Marca al colaborador en el selector, no lo bloquea: una parcial no
   * cubre el día y un PENDIENTE es una solicitud, no una ausencia concedida.
   */
  novedad_vigente?: {
    fuente: 'AUSENCIA' | 'VACACION';
    id: number;
    tipo: { codigo: string; nombre: string; color: string | null };
    estado: string;
    fecha_inicio: string;
    fecha_fin: string;
    parcial: boolean;
  } | null;
}

// ─── Tipos de documentos del colaborador (§7-§12) ─────────────────────────────

/** Quien subió el documento. */
export interface SubidoPor {
  id: number;
  name: string;
}

/** Documento del colaborador (response de §8, §10). */
export interface DocumentoColaborador {
  id: number;
  categoria: string;
  tipo_documento: string;
  nombre_archivo: string;
  archivo_nombre_original: string;
  mime_type: string;
  archivo_tamano: number;
  fecha_documento: string | null;
  observacion: string | null;
  subido_por: SubidoPor | null;
  estado: boolean;
  created_at: string;
  updated_at: string;
}

/** Body de subida (multipart). */
export interface SubirDocumentoPayload {
  archivo: File;
  categoria: string;
  tipo_documento: string;
  nombre_archivo?: string;
  fecha_documento?: string;
  observacion?: string;
}

// ─── Helpers internos ─────────────────────────────────────────────────────────
async function get<T>(path: string, params?: Record<string, unknown>): Promise<T> {
  const q = params ? '?' + new URLSearchParams(
    Object.fromEntries(
      Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => [k, String(v)])
    )
  ).toString() : '';
  return requestConToken<T>(`/api/v1/tenant/colaboradores${path}${q}`, { method: 'GET' }, tkn());
}
async function post<T>(path: string, body: unknown): Promise<T> {
  return requestConToken<T>(`/api/v1/tenant/colaboradores${path}`, { method: 'POST', body: JSON.stringify(body) }, tkn());
}
async function put<T>(path: string, body: unknown): Promise<T> {
  return requestConToken<T>(`/api/v1/tenant/colaboradores${path}`, { method: 'PUT', body: JSON.stringify(body) }, tkn());
}
async function del<T>(path: string): Promise<T> {
  return requestConToken<T>(`/api/v1/tenant/colaboradores${path}`, { method: 'DELETE' }, tkn());
}

// ─── Tipos del bundle wizard-init ──────────────────────────────────────────────
export interface ParametricaItem    { id: number; nombre: string }
export interface PredioParametrica  { id: number; nombre: string; estado: boolean }
export interface DepartamentoItem   { codigo: string; nombre: string }

export interface DocumentoCategoria {
  label: string;
  unico_por_tipo: boolean;
  permite_tipo_personalizado?: boolean;
  tipos: Record<string, string>;
}

export interface WizardParametricas {
  predios:              PredioParametrica[];
  eps:                  ParametricaItem[];
  arl:                  ParametricaItem[];
  fondos_pension:       ParametricaItem[];
  fondos_cesantias:     ParametricaItem[];
  entidades_bancarias:  ParametricaItem[];
  departamentos:        DepartamentoItem[];
  documento_categorias: Record<string, DocumentoCategoria>;
}

export interface WizardInitResponse {
  /** `null` en modo creación */
  colaborador: Colaborador | null;
  parametricas: WizardParametricas;
}

export const colaboradoresApi = {
  // ─── Bundle de inicialización del wizard ─────────────────────────────────
  /**
   * Reemplaza 9 fetches paralelos del wizard de colaboradores
   * (predios, documento-categorias, eps, arl, fondos-pension, fondos-cesantias,
   * entidades-bancarias, departamentos y colaboradores/{id}).
   * - `id` presente → modo edición, devuelve colaborador + paramétricas.
   * - `id` ausente  → modo creación, devuelve solo paramétricas (colaborador = null).
   */
  wizardInit: (id?: number | string) => {
    const path = id != null
      ? `/${id}/wizard-init`
      : `/wizard-init`;
    return get<{ data: WizardInitResponse }>(path);
  },

  // ─── Listado / búsqueda ──────────────────────────────────────────────────
  listar: (p?: ColaboradorListadoParams) =>
    get<{ data: Colaborador[]; meta: any }>('', p as any),

  /**
   * Listado liviano para dropdowns (sin paginación).
   * Retorna: [{ id, nombre_completo, documento, modalidad_pago }]
   */
  selectListado: (p?: ColaboradorSelectParams) =>
    get<{ data: ColaboradorSelectItem[] }>('/select', p as any),

  /**
   * Detalle de la ficha. Los filtros solo afectan al bloque `pagos` (§13):
   * no existe endpoint aparte, se repite este mismo GET para paginar.
   */
  ver: (id: number, filtros?: FiltrosPagosColaborador) =>
    get<{ data: Colaborador }>(`/${id}`, filtros as Record<string, unknown> | undefined),

  /**
   * Crea un colaborador. Si `modalidad_pago='PRODUCCION'` y se omite
   * `salario_base`, el backend lo auto-completa con `salario_minimo_vigente`
   * del tenant.
   */
  crear: (b: CrearColaboradorPayload) =>
    post<{ message: string; data: Colaborador }>('', b as unknown as Record<string, unknown>),

  /** Edita un colaborador. Todos los campos opcionales + `estado`. */
  editar: (id: number, b: EditarColaboradorPayload) =>
    put<{ message: string; data: Colaborador }>(`/${id}`, b as unknown as Record<string, unknown>),

  /**
   * Edición con archivo adjunto (§4 — finalización de contrato con soporte).
   * PHP solo procesa archivos en POST, así que se envía
   * `POST /colaboradores/{id}` multipart con `_method=PUT` y Laravel lo
   * enruta al mismo endpoint de edición.
   *
   * El FormData debe traer `_method=PUT`, los campos del formulario
   * (booleanos como "1"/"0") y `soporte_finalizacion` (PDF, máx 10 MB),
   * que solo se acepta junto con `fecha_retiro`.
   *
   * `documento_finalizacion` viene `null` cuando no se adjuntó soporte; si
   * viene, ya quedó en el expediente como CONTRATACION_LABORAL /
   * TERMINACION_DE_CONTRATO.
   */
  editarConSoporte: (id: number, formData: FormData) =>
    requestConToken<{
      message: string;
      data: Colaborador;
      documento_finalizacion?: DocumentoColaborador | null;
    }>(
      `/api/v1/tenant/colaboradores/${id}`,
      { method: 'POST', body: formData },
      tkn()
    ),

  /**
   * Soft delete del colaborador. Mantiene historial (jornales, nómina, contratos, docs).
   * Para reincorporarlo usar `restaurar(id)`.
   */
  eliminar: (id: number) => del<{ message: string }>(`/${id}`),

  /** Restaura un colaborador previamente eliminado (soft delete). */
  restaurar: (id: number) =>
    requestConToken<{ message: string; data: Colaborador }>(
      `/api/v1/tenant/colaboradores/${id}/restaurar`,
      { method: 'POST' },
      tkn()
    ),

  toggle: (id: number) =>
    requestConToken<{ message: string; data: Colaborador }>(
      `/api/v1/tenant/colaboradores/${id}/toggle`, { method: 'PATCH' }, tkn()
    ),

  // ─── Avatar ──────────────────────────────────────────────────────────────
  /**
   * Sube/reemplaza el avatar del colaborador.
   * El FormData debe traer un campo `avatar` con el archivo (jpg/png/webp, máx 3 MB).
   *
   * Ejemplo de uso:
   *   const fd = new FormData();
   *   fd.append('avatar', file);
   *   colaboradoresApi.subirAvatar(id, fd);
   */
  subirAvatar: (id: number, formData: FormData) =>
    requestConToken<{ message: string; data: Colaborador }>(
      `/api/v1/tenant/colaboradores/${id}/avatar`,
      { method: 'POST', body: formData },
      tkn()
    ),

  /**
   * Elimina el avatar del colaborador.
   * Devuelve 409 con `code: 'AVATAR_NOT_FOUND'` si no tenía avatar.
   */
  eliminarAvatar: (id: number) =>
    requestConToken<{ message: string; data: Colaborador }>(
      `/api/v1/tenant/colaboradores/${id}/avatar`,
      { method: 'DELETE' },
      tkn()
    ),

  // ─── Documentos ──────────────────────────────────────────────────────────
  getCategorias: () =>
    get<{ data: Record<string, DocumentoCategoria> }>('/documento-categorias'),

  getDocumentos: (id: number, categoria?: string) =>
    get<{ data: DocumentoColaborador[] }>(
      `/${id}/documentos`,
      categoria ? { categoria } : undefined,
    ),

  verDocumento: (id: number, docId: number) =>
    get<{ data: DocumentoColaborador }>(`/${id}/documentos/${docId}`),

  /**
   * Sube un documento. El FormData debe incluir:
   *   archivo (File, max 10 MB)
   *   categoria (string, ver DocumentoCategoria)
   *   tipo_documento (string)
   *   nombre_archivo (string, opcional)
   *   fecha_documento (date YYYY-MM-DD, opcional)
   *   observacion (string, opcional)
   */
  subirDocumento: (id: number, formData: FormData) =>
    requestConToken<{ message: string; data: DocumentoColaborador }>(
      `/api/v1/tenant/colaboradores/${id}/documentos`,
      { method: 'POST', body: formData },
      tkn()
    ),

  eliminarDocumento: (id: number, docId: number) =>
    requestConToken<{ message: string }>(
      `/api/v1/tenant/colaboradores/${id}/documentos/${docId}`,
      { method: 'DELETE' }, tkn()
    ),

  /**
   * URL relativa para descarga (Content-Disposition: attachment).
   * Para fetch autenticado real usar `descargarDocumentoBlob` (incluye token).
   */
  descargarDocumento: (id: number, docId: number) =>
    `/api/v1/tenant/colaboradores/${id}/documentos/${docId}/descargar`,

  /**
   * Descarga el archivo como Blob con headers de auth + tenant.
   * Útil para hacer download programático: `URL.createObjectURL(blob)` + `<a download>`.
   */
  descargarDocumentoBlob: async (id: number, docId: number): Promise<Blob> => {
    const res = await fetchConToken(
      `/api/v1/tenant/colaboradores/${id}/documentos/${docId}/descargar`,
      tkn(),
      { method: 'GET' }
    );
    if (!res.ok) throw new Error(`Error ${res.status} al descargar el documento`);
    return res.blob();
  },

  /**
   * Visualiza el documento inline (preview en navegador).
   * Devuelve el Blob; el caller debe generar `URL.createObjectURL(blob)`
   * y asignarlo a un <iframe> (PDF) o <img> (imagen).
   *
   * Mime types soportados: application/pdf, image/jpeg, image/png, image/webp.
   * Si no es previsualizable, lanza error con `code: 'MIME_NOT_PREVIEWABLE'` (HTTP 415).
   *
   * IMPORTANTE: revocar la URL al desmontar para liberar memoria:
   *   URL.revokeObjectURL(objectUrl);
   */
  visualizarDocumento: async (
    id: number,
    docId: number
  ): Promise<{ blob: Blob; mimeType: string; filename?: string }> => {
    const res = await fetchConToken(
      `/api/v1/tenant/colaboradores/${id}/documentos/${docId}/visualizar`,
      tkn(),
      { method: 'GET' }
    );
    if (res.status === 415) {
      // Body viene como JSON pero la respuesta puede llegar como blob
      let payload: any = {};
      try {
        const text = await res.clone().text();
        payload = JSON.parse(text);
      } catch { /* ignore */ }
      const err = new Error(payload?.message ?? 'Tipo de archivo no previsualizable');
      (err as any).code = payload?.code ?? 'MIME_NOT_PREVIEWABLE';
      (err as any).mimeType = payload?.mime_type;
      (err as any).status = 415;
      throw err;
    }
    if (!res.ok) {
      const err = new Error(`Error ${res.status} al visualizar el documento`);
      (err as any).status = res.status;
      throw err;
    }
    const mimeType = res.headers.get('content-type') ?? 'application/octet-stream';
    // Extraer filename del Content-Disposition (inline; filename="...")
    const cd = res.headers.get('content-disposition') ?? '';
    const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
    const filename = m ? decodeURIComponent(m[1]) : undefined;
    const blob = await res.blob();
    return { blob, mimeType, filename };
  },

  // ─── Paramétricas (selects para dropdowns del formulario) ──────────────────
  // Endpoints: /api/v1/tenant/{recurso}/select → { data: [{ id, nombre }] }
  // Devuelven solo activos (estado=true), sin paginación, ordenados por nombre.
  // El frontend guarda el `nombre` (no el id) en el payload del colaborador.
  getEPS: () =>
    requestConToken<{ data: Array<{ id: number; nombre: string }> }>(
      '/api/v1/tenant/eps/select', { method: 'GET' }, tkn()
    ),

  getARL: () =>
    requestConToken<{ data: Array<{ id: number; nombre: string }> }>(
      '/api/v1/tenant/arl/select', { method: 'GET' }, tkn()
    ),

  getFondosPension: () =>
    requestConToken<{ data: Array<{ id: number; nombre: string }> }>(
      '/api/v1/tenant/fondos-pension/select', { method: 'GET' }, tkn()
    ),

  getFondosCesantias: () =>
    requestConToken<{ data: Array<{ id: number; nombre: string }> }>(
      '/api/v1/tenant/fondos-cesantias/select', { method: 'GET' }, tkn()
    ),

  getEntidadesBancarias: () =>
    requestConToken<{ data: Array<{ id: number; nombre: string }> }>(
      '/api/v1/tenant/entidades-bancarias/select', { method: 'GET' }, tkn()
    ),

  // ─── Importación masiva (Excel) ──────────────────────────────────────────
  /**
   * Inicia importación masiva. FormData con campo `archivo` (.xlsx/.xls, máx 5 MB).
   * Devuelve `importacion_id` para consultar el estado por polling.
   */
  importar: (formData: FormData) =>
    requestConToken<{
      message: string;
      data: { importacion_id: number; estado: EstadoImportacion };
    }>(
      '/api/v1/tenant/colaboradores/importar',
      { method: 'POST', body: formData },
      tkn()
    ),

  /**
   * Estado y resultados de una importación. Polling cada 3-5 s mientras
   * el estado sea PENDIENTE o PROCESANDO.
   */
  estadoImportacion: (id: number) =>
    requestConToken<{ data: ImportacionColaboradores }>(
      `/api/v1/tenant/colaboradores/importaciones/${id}`,
      { method: 'GET' },
      tkn()
    ),
};

// ─── Tipos de importación masiva ─────────────────────────────────────────────
export type EstadoImportacion =
  | 'PENDIENTE'
  | 'PROCESANDO'
  | 'COMPLETADO'
  | 'CON_ERRORES'
  | 'FALLIDO';

export const ESTADOS_IMPORTACION_FINALES: EstadoImportacion[] = [
  'COMPLETADO',
  'CON_ERRORES',
  'FALLIDO',
];

export interface ImportacionResultadoFila {
  fila: number;
  estado: 'exitoso' | 'fallido';
  documento: string | null;
  mensaje: string;
}

export interface ImportacionColaboradores {
  id: number;
  estado: EstadoImportacion;
  nombre_archivo_original: string;
  total_filas: number;
  filas_exitosas: number;
  filas_fallidas: number;
  error_fatal: string | null;
  resultados: ImportacionResultadoFila[] | null;
  iniciado_at: string | null;
  finalizado_at: string | null;
  created_at: string;
}

// ─── Códigos de error específicos del módulo ─────────────────────────────────
export const ColaboradoresErrorCodes = {
  /** Se intentó restaurar un colaborador que no estaba eliminado (409). */
  EMPLEADO_NO_ELIMINADO: 'EMPLEADO_NO_ELIMINADO',
  /** Al restaurar, otro colaborador activo ya usa el mismo documento (409). */
  DOCUMENTO_DUPLICADO: 'DOCUMENTO_DUPLICADO',
  /** Se intentó borrar avatar de un colaborador sin avatar (409). */
  AVATAR_NOT_FOUND: 'AVATAR_NOT_FOUND',
  /** El documento no se puede previsualizar inline; usar /descargar (415). */
  MIME_NOT_PREVIEWABLE: 'MIME_NOT_PREVIEWABLE',
} as const;

export type ColaboradoresErrorCode =
  typeof ColaboradoresErrorCodes[keyof typeof ColaboradoresErrorCodes];