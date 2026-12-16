/**
 * API Client — PalmApp
 * Cliente base con interceptores de autenticación y manejo de errores.
 * Base URL configurada por variable de entorno VITE_API_URL
 */

import { API_URL as BASE_URL } from './env';

// ─── Tipos ────────────────────────────────────────────────────────────────────

export interface ApiError {
  message: string;
  code?: string;
  errors?: Record<string, string[]>;
  status: number;
  /**
   * Segundos que el servidor pide esperar antes de volver a intentar. Llega en
   * la cabecera `Retry-After` del 429 por demasiados intentos; el cuerpo no lo
   * trae, así que se copia aquí para que la pantalla pueda decirlo.
   */
  retryAfter?: number;
  /**
   * El resto del cuerpo del error, tal como lo mandó el backend.
   *
   * Varios endpoints no solo dicen qué falló: traen con qué trabajar. El 422
   * de los cargues masivos devuelve en `data` la misma tabla fila por fila que
   * el dry run, y el 409 de las guardas de nómina trae `nominas[]`, `fechas[]`
   * y a quién afectan. Sin esto, la pantalla solo podría pintar el `message` y
   * el usuario tendría que adivinar qué corregir.
   */
  data?: unknown;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
  };
}

// ─── Storage helpers ──────────────────────────────────────────────────────────

export const tokenStorage = {
  get: (): string | null => localStorage.getItem('palmapp_token'),
  set: (token: string) => localStorage.setItem('palmapp_token', token),
  remove: () => localStorage.removeItem('palmapp_token'),
};

export const tenantStorage = {
  get: (): number | null => {
    const id = localStorage.getItem('palmapp_tenant_id');
    return id ? parseInt(id) : null;
  },
  set: (id: number) => localStorage.setItem('palmapp_tenant_id', String(id)),
  remove: () => localStorage.removeItem('palmapp_tenant_id'),
};

// ─── Request builder ──────────────────────────────────────────────────────────

/**
 * Con FormData NO se fija Content-Type: el navegador lo pone solo con el
 * boundary multipart. Forzarlo a application/json (bug histórico de
 * postForm/putForm) hacía que el backend no pudiera parsear el archivo.
 */
function buildHeaders(requiresTenant = false, isFormData = false): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }

  const token = tokenStorage.get();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  if (requiresTenant) {
    const tenantId = tenantStorage.get();
    if (tenantId) {
      headers['X-Tenant-Id'] = String(tenantId);
    }
  }

  return headers;
}

/**
 * Limpieza COMPLETA de la sesión local. Debe borrar las mismas claves que
 * `auth.clearSession()` — si solo se borra el token, la UI sigue leyendo
 * permisos y módulos viejos de localStorage para decidir qué renderizar.
 */
function clearLocalSession(): void {
  tokenStorage.remove();
  tenantStorage.remove();
  localStorage.removeItem('palmapp_user');
  localStorage.removeItem('palmapp_permisos');
  localStorage.removeItem('palmapp_modulos');
}

async function parseError(response: Response): Promise<ApiError> {
  const espera = Number(response.headers.get('Retry-After'));
  const retryAfter = Number.isFinite(espera) && espera > 0 ? espera : undefined;

  try {
    const data = await response.json();
    // Se conserva el cuerpo completo: lo conocido queda tipado y lo demás
    // sigue ahí para quien lo necesite. `status` va al final para que gane
    // sobre un campo con el mismo nombre que venga del backend.
    return {
      ...data,
      message: data.message ?? 'Error desconocido',
      code: data.code,
      errors: data.errors,
      status: response.status,
      retryAfter,
    };
  } catch {
    return { message: response.statusText, status: response.status, retryAfter };
  }
}

// ─── Core request ─────────────────────────────────────────────────────────────

/**
 * Núcleo compartido: hace el fetch con headers de auth, y ante un 401 por
 * token vencido intenta refresh + un reintento. TODAS las variantes (json,
 * blob, form) pasan por acá para tener el mismo manejo de sesión.
 */
async function rawRequest(
  path: string,
  options: RequestInit & { requiresTenant?: boolean } = {}
): Promise<Response> {
  const { requiresTenant = false, ...fetchOptions } = options;
  const isFormData = fetchOptions.body instanceof FormData;

  const doFetch = () =>
    fetch(`${BASE_URL}${path}`, {
      ...fetchOptions,
      // Ninguna respuesta del API se guarda en la caché del navegador: los
      // datos cambian a cada rato y servir una copia vieja hace ver una
      // pantalla desactualizada sin que nada lo indique.
      cache: 'no-store',
      headers: {
        ...buildHeaders(requiresTenant, isFormData),
        ...(fetchOptions.headers ?? {}),
      },
    });

  const response = await doFetch();

  // Token expirado → intentar refresh automático
  if (response.status === 401) {
    const err = await parseError(response);
    if (err.code === 'TOKEN_EXPIRED') {
      try {
        await refreshToken();
        // Reintentar con nuevo token
        const retryResponse = await doFetch();
        if (!retryResponse.ok) throw await parseError(retryResponse);
        return retryResponse;
      } catch {
        // Refresh falló: limpia sesión y avisa al árbol React que navegue al
        // login. NO usamos `window.location.href` (causa full page reload, pierde
        // estado de React Router). El AuthContext escucha este evento y llama
        // a `navigate('/login', { replace: true })`.
        clearLocalSession();
        cerrarSesion('refresh_failed');
        throw err;
      }
    }
    // Cualquier otro 401 también cierra la sesión: `TOKEN_INVALID`,
    // `TOKEN_ABSENT`, o el "Unauthenticated." pelado de Laravel, que llega sin
    // `code`. Antes solo se limpiaba el storage y el error subía a la pantalla,
    // así que tras un rato inactivo aparecía "Unauthenticated" en medio de la
    // app en vez de mandar al login.
    //
    // Desde 2026-12-12 el backend también manda `CUENTA_INACTIVA` y
    // `SESION_REVOCADA`. Ninguno se arregla con refresh, así que caen acá; el
    // `code` se pasa como motivo para que el aviso diga qué pasó.
    clearLocalSession();
    cerrarSesion(err.code ?? 'token_invalido');
    throw err;
  }

  if (!response.ok) {
    throw await parseError(response);
  }

  return response;
}

async function request<T>(
  path: string,
  options: RequestInit & { requiresTenant?: boolean } = {}
): Promise<T> {
  const response = await rawRequest(path, options);

  // 204 No Content
  if (response.status === 204) return undefined as unknown as T;

  return response.json() as Promise<T>;
}

// ─── Refresh token ────────────────────────────────────────────────────────────

/**
 * Avisa al árbol React que navegue al login.
 *
 * No se usa `window.location.href`: eso recarga la página entera y pierde el
 * estado de React Router. El `AuthContext` escucha el evento y hace el
 * `navigate('/login')`.
 *
 * Se emite una sola vez: varias peticiones en paralelo fallando con 401
 * dispararían un evento cada una, y el listener terminaría empujando varias
 * entradas al historial.
 */
let sesionYaCerrada = false;

function cerrarSesion(reason: string): void {
  if (sesionYaCerrada) return;
  sesionYaCerrada = true;
  window.dispatchEvent(new CustomEvent('palmapp:auth:logout', { detail: { reason } }));
  // La bandera solo evita la ráfaga del mismo momento; un login nuevo en la
  // misma pestaña tiene que poder volver a cerrarse después.
  setTimeout(() => { sesionYaCerrada = false; }, 1000);
}

/**
 * Single-flight: si varias peticiones paralelas expiran a la vez, solo se
 * dispara UN refresh y todas esperan el mismo resultado.
 */
let refreshEnCurso: Promise<void> | null = null;

function refreshToken(): Promise<void> {
  if (!refreshEnCurso) {
    refreshEnCurso = (async () => {
      const response = await fetch(`${BASE_URL}/v1/tenant-auth/refresh`, {
        method: 'POST',
        headers: buildHeaders(),
      });
      if (!response.ok) throw new Error('Refresh failed');
      const data = await response.json();
      tokenStorage.set(data.token);
    })().finally(() => { refreshEnCurso = null; });
  }
  return refreshEnCurso;
}

// ─── HTTP methods ─────────────────────────────────────────────────────────────

export const apiClient = {
  // `signal` opcional permite cancelar la request desde afuera (AbortController).
  // Se usa en pantallas que disparan muchos previews en paralelo — al desmontar
  // el componente se abortan y se liberan las conexiones HTTP del navegador.
  get: <T>(path: string, requiresTenant = false, signal?: AbortSignal) =>
    request<T>(path, { method: 'GET', requiresTenant, signal }),

  post: <T>(path: string, body: unknown, requiresTenant = false) =>
    request<T>(path, {
      method: 'POST',
      body: JSON.stringify(body),
      requiresTenant,
    }),

  put: <T>(path: string, body: unknown, requiresTenant = false) =>
    request<T>(path, {
      method: 'PUT',
      body: JSON.stringify(body),
      requiresTenant,
    }),

  patch: <T>(path: string, body?: unknown, requiresTenant = false) =>
    request<T>(path, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
      requiresTenant,
    }),

  delete: <T>(path: string, requiresTenant = false) =>
    request<T>(path, { method: 'DELETE', requiresTenant }),

  // Pasa por rawRequest para tener el mismo refresh de token que el resto —
  // las descargas de PDF son flujos largos donde el token vence más seguido.
  getBlob: async (path: string, requiresTenant = false): Promise<Blob> => {
    const response = await rawRequest(path, { method: 'GET', requiresTenant });
    return response.blob();
  },

  /**
   * Igual que `getBlob`, pero devuelve además el nombre del archivo que el
   * backend puso en `Content-Disposition`.
   *
   * Lo usan los reportes y los comprobantes: el backend ya nombra el archivo
   * ("Reporte-Colaboradores-2026-12-16.xlsx") y rehacer ese nombre en el
   * front es duplicar una regla que puede cambiar de un lado solo.
   */
  getArchivo: async (
    path: string,
    requiresTenant = false,
  ): Promise<{ blob: Blob; filename?: string }> => {
    const response = await rawRequest(path, { method: 'GET', requiresTenant });
    const cd = response.headers.get('content-disposition') ?? '';
    const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
    let filename: string | undefined;
    if (m) {
      try {
        filename = decodeURIComponent(m[1]);
      } catch {
        // Nombre con un % suelto: se usa tal cual antes que perder el nombre.
        filename = m[1];
      }
    }
    return { blob: await response.blob(), filename };
  },

  /** Igual que getBlob pero con cuerpo JSON: PDFs que se piden con POST
   *  porque el cálculo viaja en el body (ej: la simulación de liquidación
   *  final, que no persiste nada y por eso no tiene id que consultar). */
  postBlob: async (path: string, body: unknown, requiresTenant = false): Promise<Blob> => {
    const response = await rawRequest(path, {
      method: 'POST',
      body: JSON.stringify(body),
      requiresTenant,
    });
    return response.blob();
  },

  /** Multipart/form-data (ej: subir logo). El Content-Type con boundary lo
   *  pone el navegador — rawRequest lo omite al detectar FormData. */
  postForm: <T>(path: string, formData: FormData, requiresTenant = false) =>
    request<T>(path, { method: 'POST', body: formData, requiresTenant }),

  putForm: <T>(path: string, formData: FormData, requiresTenant = false) =>
    request<T>(path, { method: 'PUT', body: formData, requiresTenant }),
};