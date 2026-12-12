/**
 * Por qué se cayó la sesión, en palabras.
 *
 * La clave es el `code` del 401 cuando el backend lo manda; `token_invalido` y
 * `refresh_failed` los pone el cliente HTTP. `CUENTA_INACTIVA` y
 * `SESION_REVOCADA` existen desde 2026-12-12: el backend comprueba en cada
 * petición que la cuenta siga activa y que el token se haya emitido con la
 * contraseña actual.
 *
 * El motivo viaja al login en `?motivo=`, así la pantalla explica la salida en
 * vez de aparecer en blanco. Lo usan las dos sesiones, la de finca y la del
 * portal proveedor, que tienen login propio.
 */
const MOTIVO_SALIDA: Record<string, string> = {
  CUENTA_INACTIVA: 'Tu cuenta está inactiva. Contacta al administrador.',
  SESION_REVOCADA: 'Tu contraseña cambió. Inicia sesión de nuevo.',
  token_invalido: 'Tu sesión ya no es válida. Vuelve a iniciar sesión.',
  refresh_failed: 'Tu sesión expiró por inactividad. Vuelve a iniciar sesión.',
};

/** Motivo por defecto cuando el que llega no está en la tabla. */
const POR_DEFECTO = MOTIVO_SALIDA.refresh_failed;

/** Qué poner en el login. `null` si no se llegó ahí por una sesión caída. */
export function mensajeSesionCaida(motivo?: string | null): string | null {
  if (!motivo) return null;
  return MOTIVO_SALIDA[motivo] ?? POR_DEFECTO;
}

/** Ruta del login con el motivo, para redirigir desde el cliente HTTP. */
export function loginConMotivo(ruta: string, motivo?: string | null): string {
  return motivo ? `${ruta}?motivo=${encodeURIComponent(motivo)}` : ruta;
}
