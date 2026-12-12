/**
 * Funciones de compatibilidad para páginas que usan requestConToken / fetchConToken
 * Usa el mismo BASE_URL del cliente principal.
 *
 * Renovación de sesión: ante un 401 con code TOKEN_EXPIRED se intenta el
 * refresh y se reintenta la petición una vez; cualquier otro 401 cierra la
 * sesión y manda al login. Las dos sesiones se atienden por separado según
 * el token que usó la petición: la de finca (`palmapp_token`) y la del portal
 * proveedor (`palmapp_proveedor_token`), que tienen login y storage distintos.
 */

import { API_URL as BASE_URL } from './env';

function getToken(): string | null {
  return localStorage.getItem('palmapp_token');
}

/** Mismas claves que `auth.clearSession()` — borrar solo el token dejaría
 *  permisos y módulos viejos que la UI sigue leyendo. */
function clearTenantSession(): void {
  ['palmapp_token', 'palmapp_tenant_id', 'palmapp_user', 'palmapp_permisos', 'palmapp_modulos']
    .forEach((k) => localStorage.removeItem(k));
}

/**
 * Avisa al `AuthContext` que navegue al login. Mismo evento y misma guarda
 * contra la ráfaga que en `client.ts`: una pantalla con varios fetches en
 * paralelo emitiría un evento por cada 401.
 */
let sesionYaCerrada = false;

function avisarLogout(reason: string): void {
  if (sesionYaCerrada) return;
  sesionYaCerrada = true;
  window.dispatchEvent(new CustomEvent('palmapp:auth:logout', { detail: { reason } }));
  setTimeout(() => { sesionYaCerrada = false; }, 1000);
}

/**
 * Refresh del token de finca con single-flight: si varias peticiones
 * paralelas expiran a la vez (típico al volver a una pantalla con varios
 * fetches), solo se dispara UN refresh y todas esperan el mismo resultado.
 */
let refreshEnCurso: Promise<void> | null = null;

function refreshTenantToken(): Promise<void> {
  if (!refreshEnCurso) {
    refreshEnCurso = (async () => {
      const token = getToken();
      const res = await fetch(`${BASE_URL}/v1/tenant-auth/refresh`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) throw new Error('Refresh failed');
      const data = await res.json();
      localStorage.setItem('palmapp_token', data.token);
    })().finally(() => { refreshEnCurso = null; });
  }
  return refreshEnCurso;
}

/** ¿La petición usó el token de finca? Solo entonces aplica el refresh. */
function usoTokenDeFinca(tokenExplicito?: string | null): boolean {
  return tokenExplicito == null || tokenExplicito === getToken();
}

// ─── Portal proveedor ───────────────────────────────────────────────

const PROV_TOKEN_KEY = 'palmapp_proveedor_token';

function getProveedorToken(): string | null {
  return localStorage.getItem(PROV_TOKEN_KEY);
}

function usoTokenDeProveedor(tokenExplicito?: string | null): boolean {
  return tokenExplicito != null && tokenExplicito === getProveedorToken();
}

/** Mismas claves que `proveedorAuthStorage.clearAll()`. */
function clearProveedorSession(): void {
  [PROV_TOKEN_KEY, 'palmapp_proveedor_user', 'palmapp_proveedor',
   'palmapp_proveedor_rol', 'palmapp_proveedor_pend', 'proveedorSession']
    .forEach((k) => localStorage.removeItem(k));
}

let sesionProvYaCerrada = false;

/** Avisa al layout del portal que navegue a su login, no al de la finca. */
function avisarLogoutProveedor(reason: string): void {
  if (sesionProvYaCerrada) return;
  sesionProvYaCerrada = true;
  window.dispatchEvent(new CustomEvent('palmapp:proveedor:logout', { detail: { reason } }));
  setTimeout(() => { sesionProvYaCerrada = false; }, 1000);
}

/** POST que devuelve un token. Va por `fetch` pelado para no reentrar acá. */
async function pedirToken(path: string, token: string | null, body?: unknown): Promise<string> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error(`${path} falló`);
  const data = await res.json();
  if (!data?.token) throw new Error(`${path} sin token`);
  return data.token;
}

/** Id del proveedor elegido, para recuperar el claim tras el refresh. */
function getProveedorId(): number | null {
  try {
    const raw = localStorage.getItem('palmapp_proveedor');
    const id = raw ? JSON.parse(raw)?.id : null;
    return typeof id === 'number' ? id : null;
  } catch { return null; }
}

let refreshProvEnCurso: Promise<void> | null = null;

/**
 * Refresh del token del portal proveedor, con el mismo single-flight que el de
 * finca. El token renovado NO conserva el claim `proveedor_id`, así que hay
 * que volver a pasar por `select-proveedor` con el que ya estaba elegido; sin
 * eso las rutas de `/market/proveedor` siguen respondiendo 401.
 */
function refreshProveedorToken(): Promise<void> {
  if (!refreshProvEnCurso) {
    refreshProvEnCurso = (async () => {
      const base = await pedirToken('/v1/proveedor-auth/refresh', getProveedorToken());
      const proveedorId = getProveedorId();
      const definitivo = proveedorId == null
        ? base
        : await pedirToken('/v1/proveedor-auth/select-proveedor', base, { proveedor_id: proveedorId });
      localStorage.setItem(PROV_TOKEN_KEY, definitivo);
    })().finally(() => { refreshProvEnCurso = null; });
  }
  return refreshProvEnCurso;
}

function getTenantId(): string | null {
  return localStorage.getItem('palmapp_tenant_id');
}

function buildHeaders(body?: BodyInit | null): Record<string, string> {
  const h: Record<string, string> = { Accept: 'application/json' };
  if (!(body instanceof FormData)) h['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) h['Authorization'] = `Bearer ${token}`;
  const tenantId = getTenantId();
  if (tenantId) h['X-Tenant-Id'] = tenantId;
  return h;
}

function buildUrl(endpoint: string): string {
  if (endpoint.startsWith('http://') || endpoint.startsWith('https://')) return endpoint;
  // El endpoint viene como /api/v1/admin/... — quitamos el /api del principio
  // porque nuestro BASE_URL ya termina en /api
  const path = endpoint.startsWith('/api/') ? endpoint.slice(4) : endpoint;
  return `${BASE_URL}${path}`;
}

async function parseBody(res: Response): Promise<any> {
  if (res.status === 204) return null;
  const ct = res.headers.get('content-type') ?? '';
  try {
    return ct.includes('application/json') ? await res.json() : await res.text();
  } catch { return null; }
}

function extractError(data: unknown): string {
  if (typeof data === 'string' && data.trim()) return data;
  if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>;

    // Errores de validación (422): preferir el primer detalle de `errors` antes que el mensaje genérico
    // Forma esperada: { message: "Error de validación", errors: { avatar: ["El avatar no puede superar los 3 MB"] } }
    const errors = d.errors;
    if (errors && typeof errors === 'object') {
      for (const key of Object.keys(errors as Record<string, unknown>)) {
        const arr = (errors as Record<string, unknown>)[key];
        if (Array.isArray(arr) && arr.length > 0 && typeof arr[0] === 'string') {
          return arr[0] as string;
        }
        if (typeof arr === 'string' && arr.trim()) return arr;
      }
    }

    const msg = d.message ?? d.error ?? d.code;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  return 'Error al comunicarse con el servidor';
}

async function doFetch(
  endpoint: string,
  token: string | null | undefined,
  opciones: RequestInit,
): Promise<Response> {
  const authToken = token ?? getToken();
  const h = buildHeaders(opciones.body ?? null);
  if (authToken) h['Authorization'] = `Bearer ${authToken}`;
  // `no-store`: ninguna respuesta del API se guarda en la caché del navegador.
  // Sin esto, un GET al mismo path puede servirse de la caché del dispositivo
  // y la pantalla muestra lo que había antes de guardar. Es lo que hacía que
  // un predio o un lote recién creado no apareciera en unos equipos y sí en
  // otros: depende de qué tenga cada navegador guardado.
  return fetch(buildUrl(endpoint), { ...opciones, cache: 'no-store', headers: h });
}

/** Lee el `code` del cuerpo en un clone, para no consumir la Response. */
async function leerCode(res: Response): Promise<string | null> {
  try { return (await res.clone().json())?.code ?? null; } catch { return null; }
}

/**
 * Renovación transparente del token de finca (igual que client.ts).
 *
 * Los 401 que no son `TOKEN_EXPIRED` (`TOKEN_INVALID`, `TOKEN_ABSENT`,
 * `CUENTA_INACTIVA`, `SESION_REVOCADA` o el "Unauthenticated." sin `code` de
 * Laravel) no se arreglan con refresh: cierran la sesión. Antes solo se
 * limpiaba el storage y la pantalla mostraba el error.
 */
async function manejar401Finca(
  endpoint: string,
  opciones: RequestInit,
  code: string | null,
  res: Response,
): Promise<Response> {
  if (code === 'TOKEN_EXPIRED') {
    try {
      await refreshTenantToken();
      // Reintento con el token nuevo (token=null → se relee de storage).
      return await doFetch(endpoint, null, opciones);
    } catch {
      clearTenantSession();
      avisarLogout('refresh_failed');
      return res;
    }
  }
  clearTenantSession();
  avisarLogout(code ?? 'token_invalido');
  return res;
}

/**
 * Lo mismo para el portal proveedor, que tiene su propio token, su propio
 * storage y su propio login. Antes no se atendía: una sesión caída ahí
 * dejaba el error crudo en pantalla en vez de mandar al login del portal.
 */
async function manejar401Proveedor(
  endpoint: string,
  opciones: RequestInit,
  code: string | null,
  res: Response,
): Promise<Response> {
  if (code === 'TOKEN_EXPIRED') {
    try {
      await refreshProveedorToken();
      return await doFetch(endpoint, getProveedorToken(), opciones);
    } catch {
      clearProveedorSession();
      avisarLogoutProveedor('refresh_failed');
      return res;
    }
  }
  clearProveedorSession();
  avisarLogoutProveedor(code ?? 'token_invalido');
  return res;
}

export async function fetchConToken(
  endpoint: string,
  token?: string | null,
  opciones: RequestInit = {},
): Promise<Response> {
  const res = await doFetch(endpoint, token, opciones);
  if (res.status !== 401) return res;

  const code = await leerCode(res);
  if (usoTokenDeFinca(token)) return manejar401Finca(endpoint, opciones, code, res);
  if (usoTokenDeProveedor(token)) return manejar401Proveedor(endpoint, opciones, code, res);
  return res;
}

export async function requestConToken<T = any>(
  endpoint: string,
  opciones: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const res = await fetchConToken(endpoint, token, opciones);
  const data = await parseBody(res);
  if (!res.ok) {
    const err: any = new Error(extractError(data));
    err.status = res.status;
    err.code = (data as any)?.code ?? null;
    err.errors = (data as any)?.errors ?? null;
    err.body = data;
    throw err;
  }
  return data as T;
}

export async function requestSinToken<T = any>(
  endpoint: string,
  opciones: RequestInit = {},
): Promise<T> {
  const res = await fetch(buildUrl(endpoint), {
    ...opciones,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(opciones.headers ?? {}) },
  });
  const data = await parseBody(res);
  if (!res.ok) throw new Error(extractError(data));
  return data as T;
}