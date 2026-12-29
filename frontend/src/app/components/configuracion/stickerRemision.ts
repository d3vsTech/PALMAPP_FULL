/**
 * stickerRemision.ts — reglas de la foto y el código del sticker de la
 * extractora que sale impreso en la remisión (API_PARAMETRICAS §16.1).
 *
 * Los límites son los mismos que valida el backend. Se comprueban antes de
 * enviar para no subir 10 MB y recibir el 422 después.
 */

/** Formatos que acepta el backend. */
const TIPOS = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];

/** Tope de peso del archivo: 4 MB. */
const MAX_BYTES = 4 * 1024 * 1024;

/** Largo máximo del código impreso bajo el código de barras. */
export const CODIGO_MAX_LARGO = 60;

/** Largo máximo de la primera línea de la descripción. */
export const DESCRIPCION_MAX_LARGO = 150;

/** Texto que imprime la remisión cuando la extractora no define el suyo. */
export const DESCRIPCION_ARTICULO_DEFAULT = 'Viaje de fruto de palma de aceite';

/** Mensaje de error de la foto elegida, o `null` si sirve. */
export function validarSticker(file: File): string | null {
  if (!TIPOS.includes(file.type)) return 'El sticker debe ser PNG, JPG o WEBP';
  if (file.size > MAX_BYTES) return 'El sticker no puede pesar más de 4 MB';
  return null;
}

/**
 * El backend solo admite ASCII imprimible en el código: nada de tildes ni `ñ`.
 * El rango va del espacio al `~`.
 */
export function esCodigoStickerValido(valor: string): boolean {
  return /^[ -~]*$/.test(valor);
}
