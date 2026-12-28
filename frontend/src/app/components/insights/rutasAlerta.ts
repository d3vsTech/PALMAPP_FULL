/**
 * A dónde lleva cada alerta del análisis.
 *
 * Vivía dentro de `CardAlerta`, pero desde 2026-12-23 las alertas también se
 * listan en la campanita de la barra superior y las dos tienen que mandar al
 * mismo sitio.
 */
import type { Alerta, Dominio } from '../../../api/insights';

/**
 * Algunas alertas se resuelven en una pantalla concreta, no en el módulo
 * entero del dominio. La métrica manda sobre el dominio cuando está acá.
 *
 * 2026-11-11 — Los gajos cortados que nunca llegaron a un camión se deciden
 * en Viajes → Ajuste de gajos (clavijo o reasignación); mandar al liquidador
 * a Operaciones lo deja a dos pantallas de donde puede hacer algo.
 */
const RUTA_METRICA: Record<string, string> = {
  gajos_pendientes_clavijo: '/viajes/ajustes-cosecha',
  // 2026-12-10 — "Sin planillas aprobadas" llega con dominio de
  // rendimiento, pero se arregla aprobando en Operaciones, no en Plantación.
  dias_sin_cosecha: '/operaciones',
};

/**
 * A dónde lleva el enlace de cada dominio. `comparativa_ano_ano` queda sin
 * destino a propósito: cruza varios módulos y mandar a uno solo despista.
 */
const RUTA_DOMINIO: Partial<Record<Dominio, string>> = {
  rendimiento_lotes: '/plantacion',
  calidad_post_cosecha: '/viajes',
  friccion_laboral: '/colaboradores',
  cobertura_agronomica: '/operaciones',
  calidad_medicion: '/operaciones',
  contratistas_vs_propios: '/colaboradores',
  impacto_lluvia: '/operaciones',
};

/**
 * La pantalla donde se arregla lo que dice la alerta, o `null` si no hay una
 * sola. Sin evidencia verificada no se enlaza: los ids que cita el análisis
 * no pasaron la comprobación del backend (API_INSIGHTS §8.3).
 */
export function rutaDeAlerta(alerta: Pick<Alerta, 'metrica' | 'dominio' | 'evidencia_verificada'>): string | null {
  if (!alerta.evidencia_verificada) return null;
  const porMetrica = alerta.metrica ? RUTA_METRICA[alerta.metrica] : undefined;
  return porMetrica ?? RUTA_DOMINIO[alerta.dominio] ?? null;
}
