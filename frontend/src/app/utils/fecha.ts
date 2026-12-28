/**
 * Helpers de formateo de fechas seguros — evitan "Invalid Date" cuando el API
 * devuelve null, strings malformados o ISO con timestamp.
 *
 * Una sola forma de escribir las fechas en la app (auditoría de diseño 2026-12):
 *   - En listas, tablas y datos: "14 nov 2026" (o "14 nov" / "nov 2026" según lo que se pida).
 *   - Con mes largo o día de la semana (títulos): "sábado, 14 de noviembre de 2026".
 *
 * Uso típico:
 *   formatFecha(viaje.fecha_viaje)                          → "15 ene 2026"
 *   formatFecha(viaje.fecha_viaje, { day: '2-digit', month: '2-digit', year: 'numeric' }) → "15 ene 2026"
 *   formatFecha(viaje.fecha_viaje, { month: 'long', day: 'numeric' })                     → "15 de enero"
 *   formatFechaHora(audit.creado_at)                        → "15/01/2026, 14:30:25"
 */

const FALLBACK = '—';

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * "14 nov 2026". Se arma a mano porque es-CO da "14 de nov de 2026" o "14/11/2026",
 * y cada pantalla terminaba con su propio formato.
 */
function fechaCompacta(d: Date, opts: Intl.DateTimeFormatOptions): string {
  const vacio = !opts.day && !opts.month && !opts.year;
  const partes: string[] = [];
  if (vacio || opts.day) partes.push(String(d.getDate()));
  if (vacio || opts.month) partes.push(MESES_CORTOS[d.getMonth()]);
  if (vacio || opts.year) partes.push(String(d.getFullYear()));
  return partes.join(' ');
}

/** Con mes largo, día de la semana u hora se deja el formato de Intl (títulos y textos). */
const esLarga = (opts: Intl.DateTimeFormatOptions) =>
  opts.month === 'long' || opts.month === 'narrow' || !!opts.weekday || !!opts.hour || !!opts.dateStyle || !!opts.era;

function escribir(d: Date, opts: Intl.DateTimeFormatOptions): string {
  if (isNaN(d.getTime())) return FALLBACK;
  return esLarga(opts) ? d.toLocaleDateString('es-CO', opts) : fechaCompacta(d, opts);
}

/** Formatea una fecha (solo día/mes/año). Acepta YYYY-MM-DD, ISO con timestamp, etc. */
export function formatFecha(
  raw?: string | number | Date | null,
  opts: Intl.DateTimeFormatOptions = {},
): string {
  if (raw === null || raw === undefined || raw === '') return FALLBACK;

  // Si ya es Date válido, formatear directamente
  if (raw instanceof Date) return escribir(raw, opts);

  const s = String(raw);
  // Tomar solo los primeros 10 caracteres si tiene formato YYYY-MM-DD (con o sin timestamp)
  const ymd = s.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    // Construir fecha local a las 12:00 para evitar problemas de timezone
    return escribir(new Date(ymd + 'T12:00:00'), opts);
  }

  // Otros formatos: intentar parsing genérico
  return escribir(new Date(s), opts);
}

/** Formatea fecha + hora. Para audit logs, timestamps, etc. */
export function formatFechaHora(
  raw?: string | number | Date | null,
  opts: Intl.DateTimeFormatOptions = {},
): string {
  if (raw === null || raw === undefined || raw === '') return FALLBACK;
  if (raw instanceof Date) {
    return isNaN(raw.getTime()) ? FALLBACK : raw.toLocaleString('es-CO', opts);
  }
  const d = new Date(String(raw));
  return isNaN(d.getTime()) ? FALLBACK : d.toLocaleString('es-CO', opts);
}

/**
 * Solo la hora (HH:mm). Útil para marcas de tiempo dentro del mismo día.
 *
 * Acepta tanto un timestamp completo como una hora suelta: el backend manda
 * `hora_salida` y `hora_llegada` como "14:30:00", que `new Date` no parsea.
 * Sin este caso el dato existía pero la pantalla pintaba "—".
 */
export function formatHora(
  raw?: string | number | Date | null,
  opts: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' },
): string {
  if (raw === null || raw === undefined || raw === '') return FALLBACK;
  if (raw instanceof Date) {
    return isNaN(raw.getTime()) ? FALLBACK : raw.toLocaleTimeString('es-CO', opts);
  }

  const s = String(raw).trim();
  // Hora suelta "H:mm", "HH:mm" o "HH:mm:ss". Se ancla a una fecha cualquiera
  // para poder formatearla; solo se usan las horas y los minutos.
  const soloHora = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (soloHora) {
    const h = Number(soloHora[1]);
    const m = Number(soloHora[2]);
    const seg = Number(soloHora[3] ?? '0');
    if (h > 23 || m > 59 || seg > 59) return FALLBACK;
    return new Date(2000, 0, 1, h, m, seg).toLocaleTimeString('es-CO', opts);
  }

  const d = new Date(s);
  return isNaN(d.getTime()) ? FALLBACK : d.toLocaleTimeString('es-CO', opts);
}

/**
 * Antigüedad en palabras: "hace 20 min", "hace 3 h", "ayer". Pasada una
 * semana el día y el mes dicen más que la cuenta de días.
 *
 * Vivía en `SeccionInsightsIA`; desde 2026-12-23 la campanita muestra la
 * misma antigüedad del análisis y las dos tienen que escribirla igual.
 */
export function haceCuanto(fecha: Date): string {
  const minutos = Math.round((Date.now() - fecha.getTime()) / 60_000);
  if (minutos < 2) return 'recién';
  if (minutos < 60) return `hace ${minutos} min`;

  const horas = Math.round(minutos / 60);
  if (horas < 24) return `hace ${horas} h`;

  const dias = Math.round(horas / 24);
  if (dias === 1) return 'ayer';
  if (dias < 7) return `hace ${dias} días`;

  return formatFecha(fecha, { day: '2-digit', month: 'short' });
}
