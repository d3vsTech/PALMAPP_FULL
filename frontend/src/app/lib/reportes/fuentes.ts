import {
  CalendarDays,
  ClipboardList,
  DollarSign,
  FileText,
  HandCoins,
  Palmtree,
  // ShoppingCart, // Tienda de insumos, fuera de la pantalla por ahora.
  Truck,
  Users,
} from 'lucide-react';
import type { Celda, Hoja, OpcionFiltro, RangoFechas, Reporte } from './tipos';
import { colaboradoresApi } from '../../../api/colaboradores';
import { nominaApi } from '../../../api/nomina';
import { prestamosApi } from '../../../api/prestamos';
import { liquidacionesApi } from '../../../api/liquidaciones';
import { vacacionesApi } from '../../../api/vacaciones';
import { liquidacionFinalApi } from '../../../api/liquidacionFinal';
import { novedadesApi } from '../../../api/novedades';
import { operacionesApi } from '../../../api/operaciones';
import { viajesApi } from '../../../api/viajes';
import { prediosApi, lotesApi, sublotesApi } from '../../../api/plantacion';
// import { marketApi } from '../../../api/market'; // Ver 'Tienda de insumos'.

/**
 * Qué sale en cada Excel de Reportes.
 *
 * Cada reporte lee **la misma API que su módulo**: lo que el usuario descarga
 * es lo que ve en pantalla, no una copia que se desactualiza. Por eso las dos
 * funciones son asíncronas y por eso cada una declara su permiso: sin él la
 * tarjeta no se pinta, en vez de ofrecer una descarga que el backend va a
 * rechazar con un 403.
 */

// ─── Ayudas ──────────────────────────────────────────────────────────────────

/**
 * `YYYY-MM-DD` a Date local al mediodía. El mediodía evita que en Colombia
 * (UTC-5) una fecha sin hora se lea como el día anterior.
 */
function aFecha(iso?: string | null): Date | null {
  if (!iso) return null;
  const ymd = String(iso).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const d = new Date(`${ymd}T12:00:00`);
  return isNaN(d.getTime()) ? null : d;
}

/** El backend manda los decimales como string: "1750905.00". */
const numero = (v: string | number | null | undefined): number => {
  const n = typeof v === 'string' ? parseFloat(v) : v;
  return typeof n === 'number' && isFinite(n) ? n : 0;
};

/** `EN_PLANTA` → `En planta`. */
export function legible(valor: string | null | undefined): string {
  if (!valor) return '';
  const t = valor.replace(/_/g, ' ').toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const si = (v: boolean | null | undefined) => (v ? 'Sí' : 'No');

/**
 * Los mismos valores que usa el backend (API_REPORTES §0.1), para que el
 * selector del servidor y el conteo local hablen el mismo idioma.
 */
export const PERIODOS: OpcionFiltro[] = [
  { valor: 'todo', etiqueta: 'Todo el historial' },
  { valor: 'este_anio', etiqueta: 'Este año' },
  { valor: 'ultimos_3_meses', etiqueta: 'Últimos 3 meses' },
];

const filtroPeriodo = { etiqueta: 'Período', opciones: PERIODOS };

/**
 * El rango de fechas del filtro, para los endpoints que lo aceptan. `null` en
 * "todo el historial": ahí no se manda ningún parámetro.
 */
export function rangoDePeriodo(
  periodo: string,
  personalizado?: RangoFechas | null,
  hoy = new Date(),
): RangoFechas | null {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (periodo === 'personalizado') {
    return personalizado?.desde && personalizado.hasta ? personalizado : null;
  }
  if (periodo === 'este_anio') {
    return { desde: `${hoy.getFullYear()}-01-01`, hasta: `${hoy.getFullYear()}-12-31` };
  }
  if (periodo === 'ultimos_3_meses') {
    return {
      desde: iso(new Date(hoy.getFullYear(), hoy.getMonth() - 3, hoy.getDate())),
      hasta: iso(hoy),
    };
  }
  return null;
}

/**
 * Si una fecha cae dentro del rango. Sin rango, todo entra.
 *
 * Compara los `AAAA-MM-DD` como texto: es el mismo orden que el cronológico y
 * no arrastra el huso horario, que con fechas sin hora corre el día.
 */
export function enRango(iso: string | null | undefined, rango: RangoFechas | null): boolean {
  if (!rango) return true;
  const ymd = String(iso ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  return ymd >= rango.desde && ymd <= rango.hasta;
}

/**
 * Si un período de `desde`–`hasta` se cruza con el rango, extremos incluidos.
 *
 * Es la regla del backend para cesantías, intereses y prima (API_REPORTES
 * §5.1): entra el período que toca el rango, aunque cubra más que él.
 */
export function cruzaRango(
  desde: string | null | undefined,
  hasta: string | null | undefined,
  rango: RangoFechas | null,
): boolean {
  if (!rango) return true;
  const d = String(desde ?? '').slice(0, 10);
  const h = String(hasta ?? '').slice(0, 10);
  if (!d || !h) return false;
  return d <= rango.hasta && h >= rango.desde;
}

/** Si una fecha cae en el período elegido. Para los endpoints que no filtran. */
export function enPeriodo(
  iso: string | null | undefined,
  periodo: string,
  personalizado?: RangoFechas | null,
  hoy = new Date(),
): boolean {
  return enRango(iso, rangoDePeriodo(periodo, personalizado, hoy));
}

/** Tope de páginas: una finca grande no debe colgar el navegador en silencio. */
const MAX_PAGINAS = 60;

/**
 * 50 y no 100: es el techo que documentan nómina y liquidaciones, y pedir más
 * no trae más filas. Con el tope de páginas son 3.000 filas por hoja, muy por
 * encima de cualquier período real.
 */
const POR_PAGINA = 50;

/**
 * Recorre todas las páginas de un listado.
 *
 * Corta en `MAX_PAGINAS` porque el Excel se arma en memoria: antes de dejar la
 * pestaña sin responder, se descarga lo que cabe. El tope son 4.000 filas por
 * hoja, muy por encima de cualquier período real.
 */
async function traerTodo<T>(
  pedir: (page: number) => Promise<{ data: T[]; meta?: { last_page?: number } }>,
): Promise<T[]> {
  const filas: T[] = [];
  let pagina = 1;
  let ultima = 1;
  do {
    const res = await pedir(pagina);
    filas.push(...(res.data ?? []));
    ultima = res.meta?.last_page ?? 1;
    pagina += 1;
  } while (pagina <= ultima && pagina <= MAX_PAGINAS);
  return filas;
}

/** Cuántos registros hay, sin traerlos: una página de uno y se lee el total. */
async function contarCon(
  pedir: (page: number) => Promise<{ data: unknown[]; meta?: { total?: number } }>,
): Promise<number> {
  const res = await pedir(1);
  return res.meta?.total ?? res.data?.length ?? 0;
}

// ─── Colaboradores ───────────────────────────────────────────────────────────

const ESTADOS_COLABORADOR: OpcionFiltro[] = [
  { valor: 'todos', etiqueta: 'Todos' },
  { valor: 'activos', etiqueta: 'Solo activos' },
  { valor: 'inactivos', etiqueta: 'Solo inactivos' },
];

const estadoColaborador = (filtro: string): boolean | undefined =>
  filtro === 'activos' ? true : filtro === 'inactivos' ? false : undefined;

const colaboradores: Reporte = {
  id: 'colaboradores',
  nombre: 'Colaboradores',
  descripcion: 'Datos personales, cargo, forma de pago, salario y estado.',
  icono: Users,
  unidad: ['colaborador', 'colaboradores'],
  permiso: 'colaboradores.ver',
  filtro: { etiqueta: 'Estado', opciones: ESTADOS_COLABORADOR },
  contar: (f) =>
    contarCon((page) =>
      colaboradoresApi.listar({ per_page: 1, page, estado: estadoColaborador(f) }),
    ),
  hojas: async (f) => {
    const filas = await traerTodo((page) =>
      colaboradoresApi.listar({ per_page: POR_PAGINA, page, estado: estadoColaborador(f) }),
    );
    return [
      {
        nombre: 'Colaboradores',
        columnas: [
          { titulo: 'Documento', ancho: 16 },
          { titulo: 'Nombre completo', ancho: 30 },
          { titulo: 'Cargo', ancho: 22 },
          { titulo: 'Forma de pago', ancho: 16 },
          { titulo: 'Salario base', tipo: 'pesos', ancho: 16 },
          { titulo: 'Predio', ancho: 22 },
          { titulo: 'Ingreso', tipo: 'fecha', ancho: 14 },
          { titulo: 'Retiro', tipo: 'fecha', ancho: 14 },
          { titulo: 'EPS', ancho: 20 },
          { titulo: 'Fondo de pensión', ancho: 20 },
          { titulo: 'Fondo de cesantías', ancho: 20 },
          { titulo: 'ARL', ancho: 20 },
          { titulo: 'Teléfono', ancho: 16 },
          { titulo: 'Estado', ancho: 12 },
        ],
        filas: filas.map((c): Celda[] => [
          c.documento,
          [c.primer_nombre, c.segundo_nombre, c.primer_apellido, c.segundo_apellido]
            .filter(Boolean)
            .join(' '),
          c.cargo,
          legible(c.modalidad_pago),
          numero(c.salario_base),
          c.predio?.nombre ?? '',
          aFecha(c.fecha_ingreso),
          aFecha(c.fecha_retiro),
          c.eps ?? '',
          c.fondo_pension ?? '',
          c.fondo_cesantias ?? '',
          c.arl ?? '',
          c.telefono ?? '',
          c.estado ? 'Activo' : 'Inactivo',
        ]),
      },
    ];
  },
};

// ─── Pagos (nóminas) ─────────────────────────────────────────────────────────

const pagos: Reporte = {
  id: 'pagos',
  nombre: 'Pagos',
  descripcion: 'Períodos de pago con lo que se ganó, los descuentos y el neto.',
  icono: DollarSign,
  unidad: ['período', 'períodos'],
  permiso: 'nomina.ver',
  filtro: filtroPeriodo,
  contar: async (f, rango) => {
    // El endpoint filtra por año, así que "todo" y "este año" se cuentan con
    // una sola petición. Los demás rangos obligan a traer y filtrar por la
    // fecha de fin, que es la que decide si un período entra.
    if (f === 'todo' || f === 'este_anio') {
      const anio = f === 'este_anio' ? new Date().getFullYear() : undefined;
      return contarCon((page) => nominaApi.listar({ per_page: 1, page, anio }));
    }
    const filas = await traerTodo((page) => nominaApi.listar({ per_page: POR_PAGINA, page }));
    return filas.filter((n) => enPeriodo(n.fecha_fin, f, rango)).length;
  },
  hojas: async (f, rango) => {
    const anio = f === 'este_anio' ? new Date().getFullYear() : undefined;
    const todas = await traerTodo((page) =>
      nominaApi.listar({ per_page: POR_PAGINA, page, anio }),
    );
    const filas = todas.filter((n) => enPeriodo(n.fecha_fin, f, rango));
    return [
      {
        nombre: 'Períodos de pago',
        columnas: [
          { titulo: 'Período', ancho: 26 },
          { titulo: 'Desde', tipo: 'fecha', ancho: 14 },
          { titulo: 'Hasta', tipo: 'fecha', ancho: 14 },
          { titulo: 'Tipo', ancho: 14 },
          { titulo: 'Estado', ancho: 14 },
          { titulo: 'Colaboradores', tipo: 'numero', ancho: 14 },
          { titulo: 'Liquidados', tipo: 'numero', ancho: 12 },
          { titulo: 'Devengado', tipo: 'pesos', ancho: 18 },
          { titulo: 'Auxilio de transporte', tipo: 'pesos', ancho: 20 },
          { titulo: 'Deducciones', tipo: 'pesos', ancho: 18 },
          { titulo: 'Neto', tipo: 'pesos', ancho: 18 },
          { titulo: 'Estimado', ancho: 12 },
        ],
        filas: filas.map((n): Celda[] => {
          const r = n.resumen;
          return [
            [n.etiqueta, `${n.mes}/${n.anio}`, n.quincena ? `Quincena ${n.quincena}` : 'Mensual']
              .filter(Boolean)
              .join(' · '),
            aFecha(n.fecha_inicio),
            aFecha(n.fecha_fin),
            legible(n.tipo_pago_snapshot),
            legible(n.estado),
            r?.empleados_count ?? n.empleados_count ?? 0,
            r?.liquidados_count ?? n.empleados_liquidados_count ?? 0,
            r ? r.devengado : numero(n.total_general),
            r?.auxilio_transporte ?? 0,
            r ? r.deducciones : numero(n.total_deducciones),
            r ? r.neto : numero(n.total_general),
            // El resumen de una nómina sin cerrar proyecta lo que falta: hay
            // que decirlo o la cifra se lee como definitiva.
            r ? si(r.estimado) : 'No',
          ];
        }),
      },
    ];
  },
};

// ─── Préstamos ───────────────────────────────────────────────────────────────

/** Los valores son los del backend (API_REPORTES §4); la API los pide en mayúscula. */
const ESTADOS_PRESTAMO: OpcionFiltro[] = [
  { valor: 'todos', etiqueta: 'Todos' },
  { valor: 'vigentes', etiqueta: 'Vigentes' },
  { valor: 'pagados', etiqueta: 'Pagados' },
  { valor: 'cancelados', etiqueta: 'Cancelados' },
];

const ESTADO_API: Record<string, 'VIGENTE' | 'PAGADO' | 'CANCELADO'> = {
  vigentes: 'VIGENTE',
  pagados: 'PAGADO',
  cancelados: 'CANCELADO',
};

const estadoPrestamo = (f: string) => ESTADO_API[f];

const prestamos: Reporte = {
  id: 'prestamos',
  nombre: 'Préstamos',
  descripcion: 'Préstamos a colaboradores, cuotas y saldo pendiente.',
  icono: HandCoins,
  unidad: ['préstamo', 'préstamos'],
  permiso: 'nomina.ver',
  filtro: { etiqueta: 'Estado', opciones: ESTADOS_PRESTAMO },
  contar: async (f, rango) => {
    // Sin rango basta con el total que ya devuelve el listado. Con él hay que
    // traerlos y mirar la fecha de registro, que es por la que filtra el
    // backend: el endpoint solo acepta año, no un rango.
    if (!rango) {
      return contarCon((page) =>
        prestamosApi.listar({ per_page: 1, page, estado: estadoPrestamo(f) }),
      );
    }
    const filas = await traerTodo((page) =>
      prestamosApi.listar({ per_page: POR_PAGINA, page, estado: estadoPrestamo(f) }),
    );
    return filas.filter((p) => enRango(p.created_at, rango)).length;
  },
  hojas: async (f, rango) => {
    const todos = await traerTodo((page) =>
      prestamosApi.listar({ per_page: POR_PAGINA, page, estado: estadoPrestamo(f) }),
    );
    const filas = todos.filter((p) => enRango(p.created_at, rango ?? null));
    return [
      {
        nombre: 'Préstamos',
        columnas: [
          { titulo: 'Documento', ancho: 16 },
          { titulo: 'Colaborador', ancho: 30 },
          { titulo: 'Concepto', ancho: 26 },
          { titulo: 'Valor total', tipo: 'pesos', ancho: 16 },
          { titulo: 'Cuota', tipo: 'pesos', ancho: 14 },
          { titulo: 'Frecuencia', ancho: 14 },
          { titulo: 'Cuotas pagadas', tipo: 'numero', ancho: 14 },
          { titulo: 'Total de cuotas', tipo: 'numero', ancho: 14 },
          { titulo: 'Saldo pendiente', tipo: 'pesos', ancho: 18 },
          { titulo: 'Inicio', ancho: 16 },
          { titulo: 'Estado', ancho: 14 },
          { titulo: 'Observaciones', ancho: 34 },
        ],
        filas: filas.map((p): Celda[] => [
          p.empleado.documento,
          p.empleado.nombre_completo,
          p.concepto,
          numero(p.valor_total),
          numero(p.cuota_valor),
          legible(p.frecuencia),
          p.cuotas_pagadas,
          p.num_cuotas,
          numero(p.saldo_pendiente),
          [`${p.inicio_mes}/${p.inicio_anio}`, p.inicio_quincena ? `Q${p.inicio_quincena}` : null]
            .filter(Boolean)
            .join(' · '),
          legible(p.estado),
          p.observaciones ?? '',
        ]),
      },
    ];
  },
};

// ─── Liquidaciones ───────────────────────────────────────────────────────────

/** Los valores son los del backend (API_REPORTES §5). */
const HOJAS_LIQUIDACION: OpcionFiltro[] = [
  { valor: 'todas', etiqueta: 'Todas, una hoja por tipo' },
  { valor: 'cesantias', etiqueta: 'Solo cesantías' },
  { valor: 'intereses', etiqueta: 'Solo intereses' },
  { valor: 'prima', etiqueta: 'Solo prima' },
  { valor: 'vacaciones', etiqueta: 'Solo vacaciones' },
  { valor: 'final', etiqueta: 'Solo liquidación final' },
];

/** Cesantías, intereses y prima comparten endpoint, columnas y forma. */
async function hojaDePeriodos(
  tipo: 'CESANTIAS' | 'INTERESES_CESANTIAS' | 'PRIMA',
  nombre: string,
  rango: RangoFechas | null = null,
): Promise<Hoja> {
  const todos = await traerTodo((page) =>
    liquidacionesApi.listar({ tipo, per_page: POR_PAGINA, page }),
  );
  const filas = todos.filter((p) => cruzaRango(p.fecha_inicio, p.fecha_fin, rango));
  return {
    nombre,
    columnas: [
      { titulo: 'Período', ancho: 30 },
      { titulo: 'Año', tipo: 'numero', ancho: 8 },
      { titulo: 'Semestre', tipo: 'numero', ancho: 10 },
      { titulo: 'Estado', ancho: 12 },
      { titulo: 'Origen', ancho: 12 },
      { titulo: 'Colaboradores', tipo: 'numero', ancho: 14 },
      { titulo: 'Total liquidado', tipo: 'pesos', ancho: 18 },
      { titulo: 'Total pagado', tipo: 'pesos', ancho: 18 },
      { titulo: 'Pendiente', tipo: 'pesos', ancho: 16 },
      { titulo: 'Fecha límite', tipo: 'fecha', ancho: 14 },
      { titulo: 'Vencida', ancho: 10 },
    ],
    filas: filas.map((p): Celda[] => [
      p.descripcion,
      p.anio,
      p.semestre || '',
      legible(p.estado),
      legible(p.origen),
      p.total_colaboradores,
      p.total_liquidado,
      p.total_consignado,
      p.monto_pendiente,
      aFecha(p.fecha_limite_legal),
      si(p.vencida),
    ]),
  };
}

async function hojaDeVacaciones(rango: RangoFechas | null = null): Promise<Hoja> {
  // El endpoint filtra por fechas de disfrute, que es la regla del backend.
  const filas = await traerTodo((page) =>
    vacacionesApi.listar({ per_page: POR_PAGINA, page, ...(rango ?? {}) }),
  );
  return {
    nombre: 'Vacaciones',
    columnas: [
      { titulo: 'Comprobante', ancho: 14 },
      { titulo: 'Documento', ancho: 16 },
      { titulo: 'Colaborador', ancho: 30 },
      { titulo: 'Liquidada el', tipo: 'fecha', ancho: 14 },
      { titulo: 'Desde', tipo: 'fecha', ancho: 14 },
      { titulo: 'Hasta', tipo: 'fecha', ancho: 14 },
      { titulo: 'Días hábiles', tipo: 'numero', ancho: 12 },
      { titulo: 'Días en dinero', tipo: 'numero', ancho: 14 },
      { titulo: 'Valor del disfrute', tipo: 'pesos', ancho: 18 },
      { titulo: 'Valor en dinero', tipo: 'pesos', ancho: 18 },
      { titulo: 'Total', tipo: 'pesos', ancho: 16 },
      { titulo: 'Forma de pago', ancho: 14 },
      { titulo: 'Estado', ancho: 12 },
    ],
    filas: filas.map((v): Celda[] => [
      v.numero_comprobante,
      v.empleado.documento,
      v.empleado.nombre_completo,
      aFecha(v.fecha_liquidacion),
      aFecha(v.fecha_inicio),
      aFecha(v.fecha_fin),
      v.dias_habiles,
      v.dias_dinero,
      v.valor_disfrute,
      v.valor_dinero,
      v.valor_total,
      legible(v.modo_pago ?? 'DIRECTO'),
      legible(v.estado),
    ]),
  };
}

async function hojaDeFinales(rango: RangoFechas | null = null): Promise<Hoja> {
  const todas = await traerTodo((page) =>
    liquidacionFinalApi.listar({ per_page: POR_PAGINA, page }),
  );
  const filas = todas.filter((l) => enRango(l.fecha_retiro, rango));
  return {
    nombre: 'Liquidación final',
    columnas: [
      { titulo: 'Comprobante', ancho: 14 },
      { titulo: 'Documento', ancho: 16 },
      { titulo: 'Colaborador', ancho: 30 },
      { titulo: 'Ingreso', tipo: 'fecha', ancho: 14 },
      { titulo: 'Retiro', tipo: 'fecha', ancho: 14 },
      { titulo: 'Motivo', ancho: 26 },
      { titulo: 'Días de servicio', tipo: 'numero', ancho: 14 },
      { titulo: 'Devengado', tipo: 'pesos', ancho: 18 },
      { titulo: 'Deducciones', tipo: 'pesos', ancho: 18 },
      { titulo: 'Neto', tipo: 'pesos', ancho: 18 },
      { titulo: 'Pagada el', tipo: 'fecha', ancho: 14 },
      { titulo: 'Estado', ancho: 12 },
    ],
    filas: filas.map((l): Celda[] => [
      l.numero_comprobante,
      l.empleado.documento,
      l.empleado.nombre_completo,
      aFecha(l.fecha_ingreso),
      aFecha(l.fecha_retiro),
      l.motivo_etiqueta ?? legible(l.motivo_retiro),
      l.dias_servicio ?? 0,
      l.total_devengado,
      l.total_deducciones,
      l.total_neto,
      aFecha(l.fecha_pago),
      legible(l.estado),
    ]),
  };
}

/** Períodos de cesantías, intereses o prima que se cruzan con el rango. */
async function contarPeriodos(
  tipo: 'CESANTIAS' | 'INTERESES_CESANTIAS' | 'PRIMA',
  rango: RangoFechas | null,
): Promise<number> {
  // El listado solo filtra por año, así que con un rango toca traerlos.
  if (!rango) {
    return contarCon((page) => liquidacionesApi.listar({ tipo, per_page: 1, page }));
  }
  const filas = await traerTodo((page) =>
    liquidacionesApi.listar({ tipo, per_page: POR_PAGINA, page }),
  );
  return filas.filter((p) => cruzaRango(p.fecha_inicio, p.fecha_fin, rango)).length;
}

async function contarFinales(rango: RangoFechas | null): Promise<number> {
  if (!rango) {
    return contarCon((page) => liquidacionFinalApi.listar({ per_page: 1, page }));
  }
  const filas = await traerTodo((page) =>
    liquidacionFinalApi.listar({ per_page: POR_PAGINA, page }),
  );
  return filas.filter((l) => enRango(l.fecha_retiro, rango)).length;
}

const liquidaciones: Reporte = {
  id: 'liquidaciones',
  nombre: 'Liquidaciones',
  descripcion: 'Cesantías, intereses, prima, vacaciones y liquidación final.',
  icono: FileText,
  unidad: ['registro', 'registros'],
  permiso: 'liquidaciones.ver',
  filtro: { etiqueta: 'Qué incluir', opciones: HOJAS_LIQUIDACION },
  contar: async (f, rango) => {
    const pide = (tipo: string) => f === 'todas' || f === tipo;
    const r = rango ?? null;
    const totales = await Promise.all([
      pide('cesantias') ? contarPeriodos('CESANTIAS', r) : 0,
      pide('intereses') ? contarPeriodos('INTERESES_CESANTIAS', r) : 0,
      pide('prima') ? contarPeriodos('PRIMA', r) : 0,
      pide('vacaciones')
        ? contarCon((page) => vacacionesApi.listar({ per_page: 1, page, ...(r ?? {}) }))
        : 0,
      pide('final') ? contarFinales(r) : 0,
    ]);
    return totales.reduce((a: number, b: number) => a + b, 0);
  },
  hojas: async (f, rango) => {
    const pide = (tipo: string) => f === 'todas' || f === tipo;
    const r = rango ?? null;
    const pedidas: Promise<Hoja>[] = [];
    if (pide('cesantias')) pedidas.push(hojaDePeriodos('CESANTIAS', 'Cesantías', r));
    if (pide('intereses'))
      pedidas.push(hojaDePeriodos('INTERESES_CESANTIAS', 'Intereses de cesantías', r));
    if (pide('prima')) pedidas.push(hojaDePeriodos('PRIMA', 'Prima de servicios', r));
    if (pide('vacaciones')) pedidas.push(hojaDeVacaciones(r));
    if (pide('final')) pedidas.push(hojaDeFinales(r));
    return Promise.all(pedidas);
  },
};

// ─── Novedades ───────────────────────────────────────────────────────────────

const novedades: Reporte = {
  id: 'novedades',
  nombre: 'Novedades',
  descripcion: 'Permisos, incapacidades, ausencias y retiros.',
  icono: CalendarDays,
  unidad: ['novedad', 'novedades'],
  permiso: 'operaciones.ver',
  filtro: filtroPeriodo,
  contar: (f, rango) =>
    contarCon((page) =>
      novedadesApi.listar({ per_page: 1, page, ...(rangoDePeriodo(f, rango) ?? {}) }),
    ),
  hojas: async (f, rango) => {
    const filas = await traerTodo((page) =>
      novedadesApi.listar({ per_page: POR_PAGINA, page, ...(rangoDePeriodo(f, rango) ?? {}) }),
    );
    return [
      {
        nombre: 'Novedades',
        columnas: [
          { titulo: 'Documento', ancho: 16 },
          { titulo: 'Colaborador', ancho: 30 },
          { titulo: 'Categoría', ancho: 16 },
          { titulo: 'Tipo', ancho: 28 },
          { titulo: 'Desde', tipo: 'fecha', ancho: 14 },
          { titulo: 'Hasta', tipo: 'fecha', ancho: 14 },
          { titulo: 'Días', tipo: 'numero', ancho: 10 },
          { titulo: 'Por horas', ancho: 12 },
          { titulo: 'Horario', ancho: 16 },
          { titulo: 'Con soporte', ancho: 12 },
          { titulo: 'Origen', ancho: 14 },
          { titulo: 'Estado', ancho: 14 },
        ],
        filas: filas.map((n): Celda[] => [
          n.empleado.documento,
          n.empleado.nombre_completo,
          legible(n.categoria),
          n.tipo.nombre,
          aFecha(n.fecha_inicio),
          aFecha(n.fecha_fin),
          n.dias ?? n.dias_calendario ?? 0,
          si(n.parcial),
          n.horario ?? '',
          si(n.tiene_soporte),
          legible(n.origen),
          legible(n.estado),
        ]),
      },
    ];
  },
};

// ─── Operaciones (planillas diarias) ─────────────────────────────────────────

/**
 * El segundo filtro de la tarjeta cuando la sirve el backend (API_REPORTES
 * §7). `todas` no está en el mapa: sin estado el listado las trae todas.
 */
const ESTADO_PLANILLA: Record<string, 'BORRADOR' | 'APROBADA'> = {
  aprobadas: 'APROBADA',
  borrador: 'BORRADOR',
};

const operaciones: Reporte = {
  id: 'operaciones',
  nombre: 'Operaciones',
  descripcion: 'Planillas diarias con su estado y número de colaboradores.',
  icono: ClipboardList,
  unidad: ['planilla', 'planillas'],
  permiso: 'operaciones.ver',
  filtro: filtroPeriodo,
  contar: (f, rango, params) => {
    const r = rangoDePeriodo(f, rango);
    return contarCon((page) =>
      operacionesApi.listar({
        per_page: 1,
        page,
        fecha_desde: r?.desde,
        fecha_hasta: r?.hasta,
        estado: ESTADO_PLANILLA[params?.estado ?? ''],
      }),
    );
  },
  hojas: async (f, rango, params) => {
    const r = rangoDePeriodo(f, rango);
    const filas = await traerTodo((page) =>
      operacionesApi.listar({
        per_page: POR_PAGINA,
        page,
        fecha_desde: r?.desde,
        fecha_hasta: r?.hasta,
        estado: ESTADO_PLANILLA[params?.estado ?? ''],
      }),
    );
    return [
      {
        nombre: 'Planillas diarias',
        columnas: [
          { titulo: 'Fecha', tipo: 'fecha', ancho: 14 },
          { titulo: 'Predio', ancho: 24 },
          { titulo: 'Estado', ancho: 14 },
          { titulo: 'Colaboradores', tipo: 'numero', ancho: 14 },
          { titulo: 'Jornales', tipo: 'numero', ancho: 12 },
          { titulo: 'Cosechas', tipo: 'numero', ancho: 12 },
          { titulo: 'Novedades', tipo: 'numero', ancho: 12 },
          { titulo: 'Lluvia (mm)', tipo: 'numero', ancho: 12 },
          { titulo: 'Total jornales', tipo: 'pesos', ancho: 18 },
          { titulo: 'Total cosecha', tipo: 'pesos', ancho: 18 },
          { titulo: 'Total', tipo: 'pesos', ancho: 18 },
          { titulo: 'Observaciones', ancho: 34 },
        ],
        filas: filas.map((p): Celda[] => [
          aFecha(p.fecha),
          p.predio?.nombre ?? '',
          legible(p.estado),
          p.colaboradores_count ?? 0,
          p.jornales_count ?? 0,
          p.cosechas_count ?? 0,
          p.ausencias_count ?? 0,
          p.hubo_lluvia ? numero(p.cantidad_lluvia) : 0,
          numero(p.total_jornales_sum),
          numero(p.total_cosechas_sum),
          numero(p.total_general),
          p.observaciones ?? '',
        ]),
      },
    ];
  },
};

// ─── Viajes ──────────────────────────────────────────────────────────────────

const viajes: Reporte = {
  id: 'viajes',
  nombre: 'Viajes',
  descripcion: 'Remisiones con vehículo, conductor, gajos, peso y estado.',
  icono: Truck,
  unidad: ['viaje', 'viajes'],
  permiso: 'viajes.ver',
  filtro: filtroPeriodo,
  contar: (f, rango) => {
    const r = rangoDePeriodo(f, rango);
    return contarCon((page) =>
      viajesApi.listar({ per_page: 1, page, fecha_desde: r?.desde, fecha_hasta: r?.hasta }),
    );
  },
  hojas: async (f, rango) => {
    const r = rangoDePeriodo(f, rango);
    const filas = await traerTodo((page) =>
      viajesApi.listar({ per_page: POR_PAGINA, page, fecha_desde: r?.desde, fecha_hasta: r?.hasta }),
    );
    return [
      {
        nombre: 'Viajes',
        columnas: [
          { titulo: 'Remisión', ancho: 16 },
          { titulo: 'Fecha', tipo: 'fecha', ancho: 14 },
          { titulo: 'Estado', ancho: 16 },
          { titulo: 'Placa', ancho: 12 },
          { titulo: 'Conductor', ancho: 26 },
          { titulo: 'Gajos', tipo: 'numero', ancho: 12 },
          { titulo: 'Peso (kg)', tipo: 'numero', ancho: 14 },
          { titulo: 'Remisión de la extractora', ancho: 22 },
          { titulo: 'Llegada', tipo: 'fecha', ancho: 14 },
          { titulo: 'Un solo lote', ancho: 12 },
          { titulo: 'Observaciones', ancho: 34 },
        ],
        filas: filas.map((v): Celda[] => [
          v.remision,
          aFecha(v.fecha_viaje),
          legible(v.estado),
          v.placa_vehiculo,
          v.nombre_conductor,
          v.cantidad_gajos_total ?? 0,
          numero(v.peso_viaje),
          v.numero_remision_extractora ?? '',
          aFecha(v.fecha_llegada),
          si(v.es_homogeneo),
          v.observaciones ?? '',
        ]),
      },
    ];
  },
};

// ─── Mi plantación ───────────────────────────────────────────────────────────

/** El listado de predios no viene tipado en `api/plantacion`. */
interface PredioFila {
  nombre?: string;
  ubicacion?: string | null;
  hectareas_totales?: string | number | null;
  lotes_count?: number;
  palmas_count?: number;
}

interface LoteFila {
  nombre?: string;
  predio?: { nombre?: string } | null;
  variedad?: string | null;
  anio_siembra?: number | null;
  hectareas_sembradas?: string | number | null;
  sublotes_count?: number;
  palmas_count?: number;
  estado?: boolean;
}

interface SubloteFila {
  nombre?: string;
  lote?: { nombre?: string; predio?: { nombre?: string } | null } | null;
  cantidad_palmas?: number;
  palmas_count?: number;
  estado?: boolean;
}

const plantacion: Reporte = {
  id: 'plantacion',
  nombre: 'Mi plantación',
  descripcion: 'Predios, lotes y sublotes con hectáreas y palmas.',
  icono: Palmtree,
  unidad: ['lote', 'lotes'],
  permiso: 'lotes.ver',
  contar: () => contarCon((page) => lotesApi.listar({ per_page: 1, page })),
  hojas: async () => {
    const [predios, lotes, sublotes] = await Promise.all([
      traerTodo<PredioFila>((page) => prediosApi.listar({ per_page: POR_PAGINA, page })),
      traerTodo<LoteFila>((page) => lotesApi.listar({ per_page: POR_PAGINA, page })),
      traerTodo<SubloteFila>((page) => sublotesApi.listar({ per_page: POR_PAGINA, page })),
    ]);
    return [
      {
        nombre: 'Predios',
        columnas: [
          { titulo: 'Predio', ancho: 26 },
          { titulo: 'Ubicación', ancho: 30 },
          { titulo: 'Hectáreas', tipo: 'numero', ancho: 14 },
          { titulo: 'Lotes', tipo: 'numero', ancho: 10 },
          { titulo: 'Palmas', tipo: 'numero', ancho: 12 },
        ],
        filas: predios.map((p): Celda[] => [
          p.nombre ?? '',
          p.ubicacion ?? '',
          numero(p.hectareas_totales),
          p.lotes_count ?? 0,
          p.palmas_count ?? 0,
        ]),
      },
      {
        nombre: 'Lotes',
        columnas: [
          { titulo: 'Lote', ancho: 26 },
          { titulo: 'Predio', ancho: 26 },
          { titulo: 'Variedad', ancho: 24 },
          { titulo: 'Año de siembra', tipo: 'numero', ancho: 14 },
          { titulo: 'Hectáreas', tipo: 'numero', ancho: 14 },
          { titulo: 'Sublotes', tipo: 'numero', ancho: 12 },
          { titulo: 'Palmas', tipo: 'numero', ancho: 12 },
          { titulo: 'Estado', ancho: 12 },
        ],
        filas: lotes.map((l): Celda[] => [
          l.nombre ?? '',
          l.predio?.nombre ?? '',
          l.variedad ?? '',
          l.anio_siembra ?? '',
          numero(l.hectareas_sembradas),
          l.sublotes_count ?? 0,
          l.palmas_count ?? 0,
          l.estado === false ? 'Inactivo' : 'Activo',
        ]),
      },
      {
        nombre: 'Sublotes',
        columnas: [
          { titulo: 'Sublote', ancho: 26 },
          { titulo: 'Lote', ancho: 26 },
          { titulo: 'Predio', ancho: 26 },
          { titulo: 'Palmas', tipo: 'numero', ancho: 12 },
          { titulo: 'Estado', ancho: 12 },
        ],
        filas: sublotes.map((s): Celda[] => [
          s.nombre ?? '',
          s.lote?.nombre ?? '',
          s.lote?.predio?.nombre ?? '',
          s.palmas_count ?? s.cantidad_palmas ?? 0,
          s.estado === false ? 'Inactivo' : 'Activo',
        ]),
      },
    ];
  },
};

// ─── Tienda de insumos ───────────────────────────────────────────────────────
//
// Fuera de la pantalla: el módulo todavía no se usa y el backend tiene la
// sección en espera (API_REPORTES.md). El reporte queda escrito para devolverlo
// cuando se ocupe: descomentar este bloque, su entrada en REPORTES y los dos
// imports de arriba.

/*
const tienda: Reporte = {
  id: 'tienda',
  nombre: 'Tienda de insumos',
  descripcion: 'Pedidos a proveedores, productos, valores y estado.',
  icono: ShoppingCart,
  unidad: ['pedido', 'pedidos'],
  filtro: filtroPeriodo,
  contar: async (f, rango) => {
    const pedidos = await traerTodo((page) => marketApi.pedidos({ page }));
    return pedidos.filter((p) => enPeriodo(p.fecha_pedido, f, rango)).length;
  },
  hojas: async (f, rango) => {
    const todos = await traerTodo((page) => marketApi.pedidos({ page }));
    const pedidos = todos.filter((p) => enPeriodo(p.fecha_pedido, f, rango));
    return [
      {
        nombre: 'Pedidos',
        columnas: [
          { titulo: 'Pedido', ancho: 16 },
          { titulo: 'Fecha', tipo: 'fecha', ancho: 14 },
          { titulo: 'Proveedor', ancho: 30 },
          { titulo: 'Estado', ancho: 16 },
          { titulo: 'Subtotal', tipo: 'pesos', ancho: 16 },
          { titulo: 'Envío', tipo: 'pesos', ancho: 14 },
          { titulo: 'Total', tipo: 'pesos', ancho: 16 },
          { titulo: 'Entrega estimada', tipo: 'fecha', ancho: 16 },
          { titulo: 'Entrega real', tipo: 'fecha', ancho: 14 },
        ],
        filas: pedidos.map((p): Celda[] => [
          p.codigo,
          aFecha(p.fecha_pedido),
          p.proveedor?.nombre_empresa ?? '',
          legible(p.estado),
          numero(p.subtotal),
          numero(p.costo_envio),
          numero(p.total),
          aFecha(p.fecha_entrega_estimada),
          aFecha(p.fecha_entrega_real),
        ]),
      },
      {
        nombre: 'Productos de los pedidos',
        columnas: [
          { titulo: 'Pedido', ancho: 16 },
          { titulo: 'Fecha', tipo: 'fecha', ancho: 14 },
          { titulo: 'Producto', ancho: 34 },
          { titulo: 'Cantidad', tipo: 'numero', ancho: 12 },
          { titulo: 'Precio unitario', tipo: 'pesos', ancho: 16 },
          { titulo: 'Subtotal', tipo: 'pesos', ancho: 16 },
        ],
        filas: pedidos.flatMap((p) =>
          (p.items ?? []).map((i): Celda[] => [
            p.codigo,
            aFecha(p.fecha_pedido),
            i.nombre_producto,
            i.cantidad,
            numero(i.precio_unitario),
            numero(i.subtotal),
          ]),
        ),
      },
    ];
  },
};
*/

// ─── Registro ────────────────────────────────────────────────────────────────

export const REPORTES: Reporte[] = [
  colaboradores,
  pagos,
  prestamos,
  liquidaciones,
  novedades,
  operaciones,
  viajes,
  plantacion,
  // tienda, // Ver la nota de 'Tienda de insumos'.
];

/** `Pagos` → `palmapp-pagos-2026-12-15.xlsx`. */
export function nombreArchivo(titulo: string, hoy = new Date()): string {
  const limpio = titulo
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const fecha = [
    hoy.getFullYear(),
    String(hoy.getMonth() + 1).padStart(2, '0'),
    String(hoy.getDate()).padStart(2, '0'),
  ].join('-');
  return `palmapp-${limpio}-${fecha}.xlsx`;
}
