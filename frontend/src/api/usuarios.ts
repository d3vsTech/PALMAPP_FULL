/**
 * API — Usuarios del Tenant
 * Alineada a docs/API_USUARIOS_TENANT.md.
 * Base: /api/v1/tenant/usuarios
 * Headers: Authorization Bearer + X-Tenant-Id (apiClient los agrega).
 */

import { apiClient, type ApiError } from './client';

const T = true;

export interface UsuarioTenant {
  id: number;
  name: string;
  email: string;
  /**
   * Cuenta global (`true`=puede iniciar sesión en la plataforma). SOLO
   * LECTURA para la finca: solo el super admin la cambia. Con `estado: true`
   * y `status: false` el usuario tiene acceso a la finca pero no puede
   * entrar hasta que soporte reactive la cuenta.
   */
  status: boolean;
  /** Si es ADMIN de la finca (creado por el super_admin). Read-only. */
  is_admin: boolean;
  /** Estado de la relación usuario↔tenant (`true`=acceso a la finca). */
  estado: boolean;
  asignado_at: string;
  /**
   * §Auditoría S1 (2026-12-12) — `true` si la finca puede cambiarle nombre,
   * correo y contraseña, o sea si la cuenta es exclusiva de esta finca: no es
   * super admin, no está en otra finca y no es usuario de un proveedor. Con
   * `false`, el `PUT` responde 403 `CREDENCIALES_NO_EDITABLES` si alguno
   * cambia, y no guarda nada de la petición, tampoco el `estado`.
   *
   * Opcional: un backend anterior a esa fecha no lo manda y ahí se asume que
   * sí son editables, que es lo que el front hacía siempre.
   */
  credenciales_editables?: boolean;
}

/** Aviso que no bloquea: la acción ya se aplicó. */
export interface AdvertenciaUsuario {
  code: string;
  mensaje: string;
}

export interface ResumenUsuarios {
  /** Totales globales del tenant — NO se ven afectados por filtros. */
  total: number;
  activos: number;
  inactivos: number;
}

export interface ListUsuariosResponse {
  data: UsuarioTenant[];
  resumen: ResumenUsuarios;
}

/**
 * Body para POST /usuarios. El backend acepta dos variantes:
 *  - Crear nuevo: `{ name, email, password }`
 *  - Asignar existente: `{ user_id }`
 * Los usuarios siempre se crean como USUARIO (sin permisos); el ADMIN
 * los asigna después con PUT /usuarios/{id}/permisos.
 */
export type CreateUsuarioPayload =
  | { name: string; email: string; password: string }
  | { user_id: number };

export interface UpdateUsuarioPayload {
  name?: string;
  email?: string;
  /** Nueva contraseña (mín. 8). Omitir o `null` para no cambiarla. */
  password?: string | null;
  /** Estado de la relación con el tenant. */
  estado?: boolean;
}

export interface PermisosPayload {
  permisos: string[];
}

export interface PermisosResponse {
  user_id: number;
  user_name: string;
  is_admin: boolean;
  /** Permisos asignados directamente (vacío para ADMIN). Editables. */
  permisos_directos: string[];
  /** Lo que el usuario realmente puede hacer (todos para ADMIN). */
  permisos_efectivos: string[];
  /** Catálogo completo del sistema (para renderizar checkboxes). */
  permisos_disponibles: string[];
  /** Mapa de auto-asignación: padre → hijos. */
  dependencias: Record<string, string[]>;
}

export const usuariosApi = {
  /** Listar usuarios del tenant */
  getUsuarios: (params?: { search?: string; estado?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.search) q.append('search', params.search);
    if (params?.estado !== undefined) q.append('estado', String(params.estado));
    const qs = q.toString();
    return apiClient.get<ListUsuariosResponse>(
      `/v1/tenant/usuarios${qs ? `?${qs}` : ''}`,
      T
    );
  },

  /**
   * Un usuario por id, con los mismos campos que una fila del listado (§1.1).
   * Para precargar el formulario de edición al entrar por URL o al recargar.
   * No trae permisos: esos salen de `getPermisos`.
   *
   * La ruta es nueva y hay servidores que todavía no la tienen: ahí responden
   * 405 y el usuario sale del listado, que no es paginado y trae los mismos
   * campos. Se puede borrar este rodeo cuando todos los backends estén al día.
   */
  getUsuario: async (id: number): Promise<{ data: UsuarioTenant }> => {
    try {
      return await apiClient.get<{ data: UsuarioTenant }>(`/v1/tenant/usuarios/${id}`, T);
    } catch (err) {
      if ((err as ApiError | null)?.status !== 405) throw err;
      const lista = await apiClient.get<ListUsuariosResponse>('/v1/tenant/usuarios', T);
      const usuario = lista.data.find((u) => u.id === id);
      if (!usuario) {
        throw { message: 'El usuario no está asignado a esta finca', code: 'USER_NOT_IN_TENANT', status: 404 } satisfies ApiError;
      }
      return { data: usuario };
    }
  },

  /**
   * Crear usuario, o vincular una cuenta que ya existía.
   *
   * §Auditoría S1 (2026-12-12) — Si el correo ya tiene cuenta, el backend
   * solo crea el vínculo: ignora el `name` y la `password` del formulario y
   * marca `cuenta_existente: true`. Hay que mostrar el `message` del backend
   * en vez de "Usuario creado", o el administrador entrega una contraseña
   * que no quedó puesta.
   */
  createUsuario: (payload: CreateUsuarioPayload) =>
    apiClient.post<{
      data: UsuarioTenant & { cuenta_existente?: boolean };
      message: string;
    }>('/v1/tenant/usuarios', payload, T),

  /** Actualizar usuario */
  updateUsuario: (id: number, payload: UpdateUsuarioPayload) =>
    apiClient.put<{ data: UsuarioTenant; message: string }>(
      `/v1/tenant/usuarios/${id}`,
      payload,
      T
    ),

  /** Eliminar usuario */
  deleteUsuario: (id: number) =>
    apiClient.delete<{ message: string }>(`/v1/tenant/usuarios/${id}`, T),

  /**
   * Activar / desactivar el acceso del usuario a ESTA finca.
   *
   * §Auditoría S1 (2026-12-12) — Alterna `estado`. Antes alternaba `status`
   * y dejaba al usuario sin acceso a toda la plataforma, así que `data.status`
   * ya no es el resultado del toggle: es la cuenta global, que no cambia.
   * El resultado está en `data.estado`.
   */
  toggleUsuario: (id: number) =>
    apiClient.patch<{
      data: Pick<UsuarioTenant, 'id' | 'name' | 'estado' | 'status'>;
      message: string;
      /** Siempre viene, vacía si no hay. Ver `CUENTA_INACTIVA_GLOBAL`. */
      advertencias?: AdvertenciaUsuario[];
    }>(
      `/v1/tenant/usuarios/${id}/toggle`,
      undefined,
      T
    ),

  /** Ver permisos de un usuario (GET /usuarios/{id}/permisos). */
  getPermisos: (id: number) =>
    apiClient.get<PermisosResponse>(`/v1/tenant/usuarios/${id}/permisos`, T),

  /** Asignar permisos directos (PUT /usuarios/{id}/permisos). */
  updatePermisos: (id: number, payload: PermisosPayload) =>
    apiClient.put<{
      message: string;
      permisos_directos: string[];
      permisos_efectivos: string[];
    }>(`/v1/tenant/usuarios/${id}/permisos`, payload, T),

  /** Revocar todos los permisos directos del usuario. */
  deletePermisos: (id: number) =>
    apiClient.delete<{ message: string }>(`/v1/tenant/usuarios/${id}/permisos`, T),
};

/** Códigos de error que retorna el backend (campo `code` en la respuesta). */
export const UsuariosErrorCodes = {
  USER_ALREADY_ASSIGNED:    'USER_ALREADY_ASSIGNED',
  MAX_USERS_REACHED:        'MAX_USERS_REACHED',
  USER_NOT_IN_TENANT:       'USER_NOT_IN_TENANT',
  SELF_REMOVE_DENIED:       'SELF_REMOVE_DENIED',
  SELF_TOGGLE_DENIED:       'SELF_TOGGLE_DENIED',
  SELF_PERMISSION_DENIED:   'SELF_PERMISSION_DENIED',
  ADMIN_PERMISSION_DENIED:  'ADMIN_PERMISSION_DENIED',
  /** 422 en POST — la cuenta no se puede vincular a una finca. */
  USUARIO_NO_ASIGNABLE:     'USUARIO_NO_ASIGNABLE',
  /** 403 en PUT — nombre, correo y contraseña los cambia el propio usuario. */
  CREDENCIALES_NO_EDITABLES: 'CREDENCIALES_NO_EDITABLES',
} as const;

/** Aviso del toggle: quedó activo en la finca pero su cuenta global no. */
export const ADVERTENCIA_CUENTA_INACTIVA_GLOBAL = 'CUENTA_INACTIVA_GLOBAL';
