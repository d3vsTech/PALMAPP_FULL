import React, { createContext, useContext, useState, useEffect, useMemo, ReactNode } from 'react';
import { limpiarEstadoPersistido } from '../hooks/useEstadoPersistido';
import { loginConMotivo } from '../utils/sesionCaida';
import { API_URL } from '../../api/env';

// ─── Tipos ────────────────────────────────────────────────────────────────────

export type UserRole = 'ADMIN' | 'USUARIO' | 'super_admin' | 'administrador' | 'dueño' | 'jefe_campo';

export interface TenantInfo {
  id: number;
  nombre: string;
  nit?: string | null;
  razon_social?: string | null;
  /** Persona natural: su equivalente de la razón social (API_AUTH_FINCA §1). */
  nombre_comercial?: string | null;
  tipo_persona?: 'NATURAL' | 'JURIDICA';
  correo_contacto?: string | null;
  telefono?: string | null;
  direccion?: string | null;
  departamento?: string | null;
  municipio?: string | null;
  /**
   * URL pública absoluta del logo de la finca, o `null` si no cargó ninguno
   * (API_AUTH_FINCA §1). Se pinta en el header; si es `null`, placeholder.
   * Se refresca sin llamar a `/me` con el `logo_url` que devuelve
   * `PUT /configuracion/info-empresa`.
   */
  logo_url?: string | null;
  plan?: string;
  rol?: string;
}

export interface User {
  id: number;
  nombre: string;
  email: string;
  rol: UserRole;
  is_super_admin?: boolean;
  fincaActual?: TenantInfo;
  fincaId?: number;
  fincas?: (TenantInfo & { rol: string })[];
  permisos?: string[];
  modulos?: Record<string, boolean>;
  config_nomina?: Record<string, unknown>;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isSuperAdmin: boolean;
  isLoading: boolean;
  pendingTenantSelection: boolean;
  availableTenants: (TenantInfo & { rol: string })[];
  login: (email: string, password: string, isSuperAdmin?: boolean) => Promise<string>;
  logout: () => Promise<void>;
  selectFinca: (tenantId: number) => Promise<void>;
  hasPermiso: (permiso: string) => boolean;
  hasModulo: (modulo: string) => boolean;
  /**
   * Aplica un parche al usuario actual (merge superficial). Lo usa la
   * pantalla "Mi Perfil" para reflejar el nuevo nombre/email en el header
   * sin necesidad de recargar la página.
   */
  updateUser: (patch: Partial<User>) => void;
  /**
   * Reemplaza el token de la sesión sin tocar nada más. Lo usa "Mi Perfil"
   * tras cambiar la contraseña: el backend revoca todos los tokens del
   * usuario, incluido el de esa misma petición, y devuelve el reemplazo.
   * Sin guardarlo, la siguiente petición sale al login.
   */
  updateToken: (token: string) => void;
}

// ─── Storage keys ─────────────────────────────────────────────────────────────

const TOKEN_KEY = 'palmapp_token';
const TENANT_KEY = 'palmapp_tenant_id';
const USER_KEY = 'palmapp_user';
const IS_SUPER_KEY = 'palmapp_is_super_admin';

const BASE_URL = API_URL;

// ─── HTTP helper ──────────────────────────────────────────────────────────────

/**
 * El POST de login, con el correo tal cual y una segunda oportunidad.
 *
 * 2026-12-22 — Mandarlo normalizado a minúsculas dejó fuera a una cuenta
 * registrada como "Fincalavictoria…@gmail.com": el backend compara el correo
 * distinguiendo mayúsculas. Así que primero va lo que el usuario escribió,
 * que es lo que el backend acepta hoy, y solo si responde 401 se reintenta en
 * minúsculas, que es lo que arregla al que escribe "Juan@Finca.com" en una
 * cuenta guardada en minúsculas. El espacio del autocompletado siempre se
 * quita. La clave no se toca.
 *
 * El reintento se cae solo cuando el backend compare sin distinguir
 * mayúsculas; mientras tanto cuesta un intento más del límite por ventana.
 */
async function autenticar(
  ruta: string,
  email: string,
  password: string,
): Promise<any> {
  const original = email.trim();
  const minusculas = original.toLowerCase();
  const pedir = (correo: string) =>
    http<any>(
      ruta,
      { method: 'POST', body: JSON.stringify({ email: correo, password }) },
      true,
    );

  try {
    return await pedir(original);
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status !== 401 || original === minusculas) throw e;
    return pedir(minusculas);
  }
}

/**
 * `sinSesion` manda la petición sin `Authorization` ni `X-Tenant-Id`.
 *
 * 2026-12-22 — Lo usa el login. Adjuntarlos ahí hacía que quien tuviera
 * guardada otra finca no pudiera entrar con una cuenta ajena a ese tenant: el
 * backend respondía 401 y la pantalla decía "Credenciales inválidas", con la
 * clave buena. Se notaba en una sola cuenta, la que no pertenecía al tenant
 * que quedó en `localStorage`, y desaparecía en una ventana de incógnito
 * recién abierta.
 */
async function http<T>(
  path: string,
  options: RequestInit = {},
  sinSesion = false,
): Promise<T> {
  const token = sinSesion ? null : localStorage.getItem(TOKEN_KEY);
  const tenantId = sinSesion ? null : localStorage.getItem(TENANT_KEY);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (tenantId) headers['X-Tenant-Id'] = tenantId;

  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    // Un `Error` pelado perdía el código y el estado, y con eso la pantalla no
    // podía distinguir una contraseña mala de un bloqueo por intentos. Se
    // conserva la clase para quien compare con `instanceof` y se le cuelgan
    // los datos que manda el backend.
    const msg = (data as any)?.message || res.statusText || 'Error del servidor';
    const error = new Error(msg) as Error & {
      status?: number;
      code?: string;
      retryAfter?: number;
    };
    error.status = res.status;
    error.code = (data as any)?.code;

    const espera = Number(res.headers.get('Retry-After'));
    if (Number.isFinite(espera) && espera > 0) error.retryAfter = espera;

    throw error;
  }
  return data as T;
}


// ─── Normalizar rol del API al formato del frontend ──────────────────────────
function normalizarRol(rol: string): string {
  const map: Record<string, string> = {
    'ADMIN': 'administrador',
    'ADMINISTRADOR': 'administrador',
    'LIDER DE CAMPO': 'jefe_campo',
    'LIDER_CAMPO': 'jefe_campo',
    'JEFE_CAMPO': 'jefe_campo',
    'PROPIETARIO': 'dueño',
    'DUENO': 'dueño',
    'super_admin': 'super_admin',
  };
  return map[rol?.toUpperCase()] ?? rol?.toLowerCase() ?? 'USUARIO';
}

/**
 * Criterio ÚNICO de administrador. `normalizarRol` convierte el 'ADMIN' del
 * backend en 'administrador', así que esa es la única forma almacenada del
 * rol. Antes convivían dos comparaciones distintas ('ADMIN' en hasPermiso,
 * 'administrador' en ProtectedRoute) y una de las dos nunca aplicaba.
 */
export function esAdmin(user: User | null): boolean {
  return !!user && (user.is_super_admin === true || user.rol === 'administrador');
}

// ─── Context ──────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// ─── Provider ─────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [isLoading, setIsLoading] = useState(true);
  const [pendingTenantSelection, setPendingTenantSelection] = useState(false);
  const [availableTenants, setAvailableTenants] = useState<(TenantInfo & { rol: string })[]>([]);

  // ─── Helpers de storage (definidos antes del useEffect que los usa) ───────

  const clearAll = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TENANT_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(IS_SUPER_KEY);
    setToken(null);
    setUser(null);
    setPendingTenantSelection(false);
    setAvailableTenants([]);
    // Los filtros de las pantallas de listado viven en `sessionStorage` y la
    // pestaña no se recarga al salir: sin esto el próximo que entre hereda el
    // período del anterior.
    limpiarEstadoPersistido();
  };

  const saveToken = (t: string) => {
    localStorage.setItem(TOKEN_KEY, t);
    setToken(t);
  };

  const saveTenant = (id: number) => {
    localStorage.setItem(TENANT_KEY, String(id));
  };

  // ─── Rehidratar sesión al cargar ──────────────────────────────────────────

  useEffect(() => {
    const rehidratar = async () => {
      const storedToken = localStorage.getItem(TOKEN_KEY);
      if (!storedToken) { setIsLoading(false); return; }

      try {
        const isSuperAdmin = localStorage.getItem(IS_SUPER_KEY) === 'true';

        if (isSuperAdmin) {
          // Verificar token super admin
          const res = await http<any>('/v1/auth/me');
          const u: User = {
            id: res.user?.id,
            nombre: res.user?.name,
            email: res.user?.email,
            rol: 'super_admin',
            is_super_admin: true,
          };
          setUser(u);
          setToken(storedToken);
        } else {
          // Verificar token de finca
          const res = await http<any>('/v1/tenant-auth/me');
          const saved = localStorage.getItem(USER_KEY);
          const savedUser = saved ? JSON.parse(saved) : {};
          // Tras un F5 el store se reconstruye desde `/me`: la finca guardada
          // se vuelve a tomar de `tenants[]` para que `logo_url` y el resto de
          // datos lleguen frescos (el admin pudo cambiar el logo entre sesiones).
          const idGuardado = Number(
            localStorage.getItem(TENANT_KEY) ?? savedUser?.fincaId ?? 0,
          );
          const fincaFresca = (res.tenants ?? []).find(
            (t: TenantInfo) => Number(t.id) === idGuardado,
          );
          const u: User = {
            ...savedUser,
            id: res.user?.id,
            nombre: res.user?.name,
            email: res.user?.email,
            fincas: res.tenants,
            ...(fincaFresca ? { fincaActual: fincaFresca, fincaId: fincaFresca.id } : {}),
          };
          setUser(u);
          setToken(storedToken);
        }
      } catch {
        // Token inválido — limpiar todo
        clearAll();
      } finally {
        setIsLoading(false);
      }
    };
    rehidratar();
  }, []);

  // ─── Logout forzado desde fuera del árbol React ──────────────────────────
  //
  // `api/client.ts` no puede usar `useNavigate()` porque no es un componente
  // React. Cuando el refresh token falla, dispara el evento
  // `palmapp:auth:logout` y este listener limpia la sesión y navega al login
  // sin causar full page reload (history.pushState + popstate hace que React
  // Router detecte el cambio).
  useEffect(() => {
    const handleLogout = (e: Event) => {
      clearAll();
      if (window.location.pathname !== '/login') {
        // El motivo va en la URL y el login lo explica ahí. Sin eso, la app se
        // va al login en blanco y parece que se hubiera cerrado sola o que se
        // perdió lo que el usuario estaba viendo.
        const motivo = (e as CustomEvent)?.detail?.reason;
        window.history.pushState({}, '', loginConMotivo('/login', motivo));
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
    };
    window.addEventListener('palmapp:auth:logout', handleLogout);
    return () => window.removeEventListener('palmapp:auth:logout', handleLogout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Login ────────────────────────────────────────────────────────────────

  const login = async (email: string, password: string, isSuperAdmin = false): Promise<string> => {
    if (isSuperAdmin) {
      // Login super admin → POST /api/v1/auth/login
      const res = await autenticar('/v1/auth/login', email, password);

      saveToken(res.token);
      localStorage.setItem(IS_SUPER_KEY, 'true');

      const newUser: User = {
        id: res.user?.id,
        nombre: res.user?.name,
        email: res.user?.email,
        rol: 'super_admin',
        is_super_admin: true,
      };
      setUser(newUser);
      localStorage.setItem(USER_KEY, JSON.stringify(newUser));
      return '/super-admin/dashboard';
    }

    // Login de finca → POST /api/v1/tenant-auth/login
    const res = await autenticar('/v1/tenant-auth/login', email, password);

    saveToken(res.token);
    localStorage.removeItem(IS_SUPER_KEY);
    /*
     * La finca de la sesión anterior no manda sobre la nueva: sin esto, quien
     * entra con otra cuenta se queda con el `X-Tenant-Id` de la anterior en
     * cada petición hasta que elija finca.
     */
    localStorage.removeItem(TENANT_KEY);

    if (res.requires_tenant_selection) {
      // Múltiples fincas → mostrar selector
      setAvailableTenants(res.tenants ?? []);
      setPendingTenantSelection(true);

      const partialUser: User = {
        id: res.user?.id,
        nombre: res.user?.name,
        email: res.user?.email,
        rol: 'USUARIO',
        fincas: res.tenants,
      };
      setUser(partialUser);
      localStorage.setItem(USER_KEY, JSON.stringify(partialUser));
      return '/seleccionar-finca';
    }

    // Una sola finca → auto-seleccionada
    if (res.tenant?.id) saveTenant(res.tenant.id);

    const newUser: User = {
      id: res.user?.id,
      nombre: res.user?.name,
      email: res.user?.email,
      rol: normalizarRol(res.rol ?? 'USUARIO') as UserRole,
      fincaActual: res.tenant,
      fincaId: res.tenant?.id,
      permisos: res.permisos ?? [],
      modulos: res.modulos ?? {},
      config_nomina: res.config_nomina,
    };
    // Bloquear si no es admin y no tiene ningún permiso
    const esAdmin = (res.rol === 'ADMIN' || res.rol === 'administrador');
    const permisos = res.permisos ?? [];
    if (!esAdmin && permisos.length === 0) {
      clearAll();
      throw new Error('Tu cuenta no tiene permisos asignados en esta finca. Contacta a tu administrador.');
    }

    setUser(newUser);
    localStorage.setItem(USER_KEY, JSON.stringify(newUser));
    return '/';
  };

  // ─── Seleccionar finca ────────────────────────────────────────────────────

  const selectFinca = async (tenantId: number) => {
    // POST /api/v1/tenant-auth/select-tenant
    const res = await http<any>('/v1/tenant-auth/select-tenant', {
      method: 'POST',
      body: JSON.stringify({ tenant_id: tenantId }),
    });

    saveToken(res.token);
    saveTenant(res.tenant_id);
    setPendingTenantSelection(false);
    setAvailableTenants([]);

    // `select-tenant` devuelve el objeto `tenant` completo (con `logo_url`),
    // así que no hace falta buscarlo en la lista ni llamar a `/me`. La
    // búsqueda en `availableTenants` queda como fallback.
    const fincaInfo: TenantInfo | undefined =
      res.tenant ?? availableTenants.find(t => t.id === tenantId);
    const newUser: User = {
      id: user?.id ?? 0,
      nombre: user?.nombre ?? '',
      email: user?.email ?? '',
      rol: normalizarRol(res.rol ?? 'USUARIO') as UserRole,
      fincaActual: fincaInfo ?? { id: res.tenant_id, nombre: res.tenant_nombre ?? '', nit: null },
      fincaId: res.tenant_id,
      fincas: availableTenants,
      permisos: res.permisos ?? [],
      modulos: res.modulos ?? {},
      config_nomina: res.config_nomina,
    };

    // Bloquear si no es admin y no tiene permisos
    const esAdminFinca = (res.rol === 'ADMIN' || res.rol === 'administrador');
    if (!esAdminFinca && (res.permisos ?? []).length === 0) {
      clearAll();
      throw new Error('Tu cuenta no tiene permisos asignados en esta finca. Contacta a tu administrador.');
    }

    setUser(newUser);
    localStorage.setItem(USER_KEY, JSON.stringify(newUser));
  };

  // ─── Logout ───────────────────────────────────────────────────────────────

  const logout = async () => {
    try {
      const isSuperAdmin = localStorage.getItem(IS_SUPER_KEY) === 'true';
      const endpoint = isSuperAdmin ? '/v1/auth/logout' : '/v1/tenant-auth/logout';
      await http(endpoint, { method: 'POST' });
    } catch {
      // Silencioso — limpiar de todas formas
    } finally {
      clearAll();
    }
  };

  // ─── Permisos ─────────────────────────────────────────────────────────────

  const hasPermiso = (permiso: string) => {
    if (esAdmin(user)) return true;
    return user?.permisos?.includes(permiso) ?? false;
  };

  const hasModulo = (modulo: string) => {
    return user?.modulos?.[modulo] === true;
  };

  /** Deja el usuario en el almacenamiento local; si no cabe, se sigue igual. */
  function guardarUsuario(usuario: User) {
    try { localStorage.setItem(USER_KEY, JSON.stringify(usuario)); }
    catch { /* cuota llena */ }
  }

  /**
   * Merge superficial sobre el usuario actual + sincronización con localStorage.
   * Usado por "Mi Perfil" tras un guardado exitoso para que el header lo refleje
   * sin recargar.
   */
  const updateUser = (patch: Partial<User>) => {
    // Fuera del actualizador: React puede ejecutar esa función dos veces para
    // comprobar que es pura, y escribir en disco ahí es justo lo que no debe
    // hacer. Se llama desde "Mi Perfil" tras guardar, una vez por vez.
    if (!user) return;
    const actualizado = { ...user, ...patch };
    guardarUsuario(actualizado);
    setUser(actualizado);
  };

  // ─── Value ────────────────────────────────────────────────────────────────

  return (
    <AuthContext.Provider value={{
      user,
      token,
      isAuthenticated: !!user && !pendingTenantSelection,
      isSuperAdmin: user?.is_super_admin === true,
      isLoading,
      pendingTenantSelection,
      availableTenants,
      login,
      logout,
      selectFinca,
      hasPermiso,
      hasModulo,
      updateUser,
      updateToken: saveToken,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}