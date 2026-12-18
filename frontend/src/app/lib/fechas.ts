// Fechas de PalmApp. Una fecha sin hora (aaaa-mm-dd) es un día del calendario de la finca, no un instante.

const SOLO_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Convierte a Date respetando el día escrito: '2024-01-15' es el 15 de enero en la hora local.
 * `new Date('2024-01-15')` lo toma en hora universal y en Colombia se ve como el 14.
 * Los valores con hora y los que ya son Date se convierten igual que con `new Date`.
 */
export function fechaLocal(valor: string | number | Date): Date {
  if (typeof valor === 'string') {
    const m = SOLO_FECHA.exec(valor);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  return new Date(valor);
}

/** El día local de una fecha como aaaa-mm-dd. A diferencia de `toISOString`, no adelanta el día en la noche. */
export function fechaISO(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

/**
 * El día escrito como lo lee una persona: "Martes 8 de marzo de 2026".
 *
 * Toma el día del calendario de la finca, así que sirve igual con `2026-03-08`
 * o con una marca de tiempo completa. Si el valor no es una fecha, lo devuelve
 * tal cual en vez de pintar "Invalid Date".
 */
export function fechaLarga(valor: string): string {
  const dia = fechaLocal(String(valor).slice(0, 10));
  if (Number.isNaN(dia.getTime())) return String(valor);
  const texto = dia.toLocaleDateString('es-CO', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
