/**
 * Recortes y limpieza de los textos del análisis.
 *
 * Las descripciones vienen largas, de varias frases, y salpicadas con nombres
 * de campos de la base (`total_ausencias=0`). Eso es depuración, no es para
 * quien administra la finca, así que se quita antes de mostrarlo.
 */

/** Hasta dónde se deja crecer la primera frase antes de recortarla. */
const LARGO_MAXIMO = 130;

/**
 * Paréntesis que solo contienen pares campo=valor, con el campo en
 * snake_case: `(n_registros_evaluados=0)`, `(total_ausencias=0, horas=2)`.
 * Un paréntesis normal como "(326 días)" no tiene `=` y se respeta.
 */
const PARENTESIS_TECNICO =
  /\s*\(\s*[a-z][a-z0-9]*(?:_[a-z0-9]+)+\s*=\s*[^(),]*(?:,\s*[a-z][a-z0-9]*(?:_[a-z0-9]+)*\s*=\s*[^(),]*)*\s*\)/gi;

/** El mismo par pero suelto en la frase, sin paréntesis. */
const CAMPO_SUELTO = /\s*\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\s*=\s*[^\s,.;)]+/gi;

/** Quita la jerga de base de datos y deja la puntuación en su sitio. */
export function sinJerga(texto: string | null | undefined): string {
  return (texto ?? '')
    .replace(PARENTESIS_TECNICO, '')
    .replace(CAMPO_SUELTO, '')
    // Un paréntesis que quedó vacío al sacar su contenido.
    .replace(/\s*\(\s*\)/g, '')
    // Un slug suelto que quedó de nombre de columna: sobre_maduro.
    .replace(/[a-z]+(?:_[a-z0-9]+)+/g, (palabra) => palabra.replace(/_/g, ' '))
    // El espacio que quedó colgando antes de un signo.
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * 2026-12-10 — El análisis cierra cada descripción con el paso a seguir,
 * detrás de "Qué hacer:". Se separa para resaltarlo en vez de dejarlo
 * perdido en el último renglón del párrafo.
 */
const MARCA_QUE_HACER = /\s*Qu[\u00e9e] hacer\s*:\s*/;

/** Los pasos de una acción sugerida: `1) … 2) …` en una sola cadena. */
export function partirPasos(texto: string | null | undefined): string[] {
  const limpio = sinJerga(texto);
  if (!limpio) return [];
  return limpio
    .split(/\s*(?=\d+\)\s)/)
    .map((paso) => paso.replace(/^\d+\)\s*/, '').trim())
    .filter(Boolean);
}

/**
 * El análisis nunca ve los nombres: los empleados viajan como `EMP-042` y
 * el id real llega aparte (API_INSIGHTS §8.4). El código se cambia por el
 * nombre solo cuando el texto menciona a uno: si agrupa a varios, el id
 * apunta al del valor más alto y poner ese nombre en todos sería mentir.
 */
export function conNombreEmpleado(texto: string, nombre: string | undefined): string {
  if (!nombre) return texto;
  const codigos = new Set(texto.match(/EMP-\d+/g) ?? []);
  if (codigos.size !== 1) return texto;
  return texto.replace(/EMP-\d+/g, nombre);
}

/** Parte la descripción en contexto y paso a seguir. */
export function partirQueHacer(
  texto: string | null | undefined,
): { contexto: string; queHacer: string | null } {
  const limpio = sinJerga(texto);
  const corte = limpio.search(MARCA_QUE_HACER);
  if (corte < 0) return { contexto: limpio, queHacer: null };
  return {
    contexto: limpio.slice(0, corte).trim(),
    queHacer: limpio.slice(corte).replace(MARCA_QUE_HACER, '').trim() || null,
  };
}

/**
 * La primera frase del texto, ya limpio. Si pasa del largo máximo, se corta
 * en la última palabra que quepa y se cierra con puntos suspensivos.
 */
export function primeraFrase(texto: string | null | undefined, largo = LARGO_MAXIMO): string {
  const limpio = sinJerga(texto);
  if (!limpio) return '';

  // Un punto seguido de espacio cierra frase. Los decimales y las siglas con
  // punto no llevan espacio detrás, así que no parten el texto.
  const corte = limpio.search(/\.\s/);
  const frase = corte > 0 ? limpio.slice(0, corte + 1) : limpio;

  if (frase.length <= largo) return frase;

  const recorte = frase.slice(0, largo);
  const ultimoEspacio = recorte.lastIndexOf(' ');
  return `${(ultimoEspacio > 40 ? recorte.slice(0, ultimoEspacio) : recorte).trimEnd()}…`;
}

/**
 * Un valor de catálogo del backend en frase normal: "VARIABLE" → "Variable",
 * "PAGO_PARCIAL" → "Pago parcial". Las tablas y las insignias no gritan en
 * mayúsculas. Un texto que ya viene en minúsculas o mezclado se deja como está.
 */
export function enFrase(valor: string | null | undefined): string {
  const t = (valor ?? '').trim();
  if (!t || t !== t.toUpperCase() || !/[A-ZÁÉÍÓÚÑ]/.test(t)) return t;
  const bajo = t.replace(/_/g, ' ').toLowerCase();
  return bajo.charAt(0).toUpperCase() + bajo.slice(1);
}
