import {
  CalendarDays,
  ClipboardList,
  DollarSign,
  FileText,
  HandCoins,
  Palmtree,
  ShoppingCart,
  Truck,
  Users,
} from 'lucide-react';
import type { Celda, Hoja, OpcionFiltro, Reporte } from './tipos';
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
import { marketApi } from '../../../api/market';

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

export const PERIODOS: OpcionFiltro[] = [
  { valor: 'todo', etiqueta: 'Todo el historial' },
  { valor: 'anio', etiqueta: 'Este año' },
  { valor: 'tres-meses', etiqueta: 'Últimos 3 meses' },
];

const filtroPeriodo = { etiqueta: 'Período', opciones: PERIODOS };

/**
 * El rango de fechas del filtro, para los endpoints que lo aceptan. `null` en
 * "todo el historial": ahí no se manda ningún parámetro.
 */
export function rangoDePeriodo(
  periodo: string,
  hoy = new Date(),
): { desde: string; hasta: string } | null {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (periodo === 'anio') return { desde: `${hoy.getFullYear()}-01-01`, hasta: iso(hoy) };
  if (periodo === 'tres-meses') {
    return {
      desde: iso(new Date(hoy.getFullYear(), hoy.getMonth() - 3, hoy.getDate())),
      hasta: iso(hoy),
    };
  }
  return null;
}

/** Si una fecha cae en el período elegido. Para los endpoints que no filtran. */
export function enPeriodo(iso: string | null | undefined, periodo: string, hoy = new Date()): boolean {
  if (periodo === 'todo') return true;
  const f = aFecha(iso);
  if (!f) return false;
  if (periodo === 'anio') return f.getFullYear() === hoy.getFullYear();
  const desde = new Date(hoy.getFullYear(), hoy.getMonth() - 3, hoy.getDate());
  return f >= desde && f <= hoy;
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
  contar: async (f) => {
    // El endpoint filtra por año, así que "todo" y "este año" se cuentan con
    // una sola petición. Solo los tres meses obligan a traer y filtrar.
    if (f !== 'tres-meses') {
      const anio = f === 'anio' ? new Date().getFullYear() : undefined;
      return contarCon((page) => nominaApi.listar({ per_page: 1, page, anio }));
    }
    const filas = await traerTodo((page) =>
      nominaApi.listar({ per_page: POR_PAGINA, page, anio: new Date().getFullYear() }),
    );
    return filas.filter((n) => enPeriodo(n.fecha_fin, f)).length;
  },
  hojas: async (f) => {
    const anio = f === 'todo' ? undefined : new Date().getFullYear();
    const todas = await traerTodo((page) =>
      nominaApi.listar({ per_page: POR_PAGINA, page, anio }),
    );
    const filas = todas.filter((n) => enPeriodo(n.fecha_fin, f));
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

const ESTADOS_PRESTAMO: OpcionFiltro[] = [
  { valor: 'todos', etiqueta: 'Todos' },
  { valor: 'VIGENTE', etiqueta: 'Vigentes' },
  { valor: 'PAGADO', etiqueta: 'Pagados' },
  { valor: 'CANCELADO', etiqueta: 'Cancelados' },
];

const estadoPrestamo = (f: string) =>
  f === 'todos' ? undefined : (f as 'VIGENTE' | 'PAGADO' | 'CANCELADO');

const prestamos: Reporte = {
  id: 'prestamos',
  nombre: 'Préstamos',
  descripcion: 'Préstamos a colaboradores, cuotas y saldo pendiente.',
  icono: HandCoins,
  unidad: ['préstamo', 'préstamos'],
  permiso: 'nomina.ver',
  filtro: { etiqueta: 'Estado', opciones: ESTADOS_PRESTAMO },
  contar: (f) =>
    contarCon((page) => prestamosApi.listar({ per_page: 1, page, estado: estadoPrestamo(f) })),
  hojas: async (f) => {
    const filas = await traerTodo((page) =>
      prestamosApi.listar({ per_page: POR_PAGINA, page, estado: estadoPrestamo(f) }),
    );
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

const HOJAS_LIQUIDACION: OpcionFiltro[] = [
  { valor: 'todas', etiqueta: 'Todas, una hoja por tipo' },
  { valor: 'CESANTIAS', etiqueta: 'Solo cesantías' },
  { valor: 'INTERESES_CESANTIAS', etiqueta: 'Solo intereses' },
  { valor: 'PRIMA', etiqueta: 'Solo prima' },
  { valor: 'vacaciones', etiqueta: 'Solo vacaciones' },
  { valor: 'finales', etiqueta: 'Solo liquidación final' },
];

/** Cesantías, intereses y prima comparten endpoint, columnas y forma. */
async function hojaDePeriodos(
  tipo: 'CESANTIAS' | 'INTERESES_CESANTIAS' | 'PRIMA',
  nombre: string,
): Promise<Hoja> {
  const filas = await traerTodo((page) =>
    liquidacionesApi.listar({ tipo, per_page: POR_PAGINA, page }),
  );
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

async function hojaDeVacaciones(): Promise<Hoja> {
  const filas = await traerTodo((page) => vacacionesApi.listar({ per_page: POR_PAGINA, page }));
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

async function hojaDeFinales(): Promise<Hoja> {
  const filas = await traerTodo((page) =>
    liquidacionFinalApi.listar({ per_page: POR_PAGINA, page }),
  );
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

const liquidaciones: Reporte = {
  id: 'liquidaciones',
  nombre: 'Liquidaciones',
  descripcion: 'Cesantías, intereses, prima, vacaciones y liquidación final.',
  icono: FileText,
  unidad: ['registro', 'registros'],
  permiso: 'liquidaciones.ver',
  filtro: { etiqueta: 'Qué incluir', opciones: HOJAS_LIQUIDACION },
  contar: async (f) => {
    const totales = await Promise.all([
      f === 'todas' || f === 'CESANTIAS'
        ? contarCon((page) => liquidacionesApi.listar({ tipo: 'CESANTIAS', per_page: 1, page }))
        : 0,
      f === 'todas' || f === 'INTERESES_CESANTIAS'
        ? contarCon((page) =>
            liquidacionesApi.listar({ tipo: 'INTERESES_CESANTIAS', per_page: 1, page }),
          )
        : 0,
      f === 'todas' || f === 'PRIMA'
        ? contarCon((page) => liquidacionesApi.listar({ tipo: 'PRIMA', per_page: 1, page }))
        : 0,
      f === 'todas' || f === 'vacaciones'
        ? contarCon((page) => vacacionesApi.listar({ per_page: 1, page }))
        : 0,
      f === 'todas' || f === 'finales'
        ? contarCon((page) => liquidacionFinalApi.listar({ per_page: 1, page }))
        : 0,
    ]);
    return totales.reduce((a: number, b: number) => a + b, 0);
  },
  hojas: async (f) => {
    const pedidas: Promise<Hoja>[] = [];
    if (f === 'todas' || f === 'CESANTIAS') pedidas.push(hojaDePeriodos('CESANTIAS', 'Cesantías'));
    if (f === 'todas' || f === 'INTERESES_CESANTIAS')
      pedidas.push(hojaDePeriodos('INTERESES_CESANTIAS', 'Intereses de cesantías'));
    if (f === 'todas' || f === 'PRIMA') pedidas.push(hojaDePeriodos('PRIMA', 'Prima de servicios'));
    if (f === 'todas' || f === 'vacaciones') pedidas.push(hojaDeVacaciones());
    if (f === 'todas' || f === 'finales') pedidas.push(hojaDeFinales());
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
  contar: (f) =>
    contarCon((page) => novedadesApi.listar({ per_page: 1, page, ...(rangoDePeriodo(f) ?? {}) })),
  hojas: async (f) => {
    const filas = await traerTodo((page) =>
      novedadesApi.listar({ per_page: POR_PAGINA, page, ...(rangoDePeriodo(f) ?? {}) }),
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

const operaciones: Reporte = {
  id: 'operaciones',
  nombre: 'Operaciones',
  descripcion: 'Planillas diarias con su estado y número de colaboradores.',
  icono: ClipboardList,
  unidad: ['planilla', 'planillas'],
  permiso: 'operaciones.ver',
  filtro: filtroPeriodo,
  contar: (f) => {
    const r = rangoDePeriodo(f);
    return contarCon((page) =>
      operacionesApi.listar({
        per_page: 1,
        page,
        fecha_desde: r?.desde,
        fecha_hasta: r?.hasta,
      }),
    );
  },
  hojas: async (f) => {
    const r = rangoDePeriodo(f);
    const filas = await traerTodo((page) =>
      operacionesApi.listar({
        per_page: POR_PAGINA,
        page,
        fecha_desde: r?.desde,
        fecha_hasta: r?.hasta,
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
  descripcion: 'Remisiones de cosecha, peso recibido y calificación de la extractora.',
  icono: Truck,
  unidad: ['viaje', 'viajes'],
  permiso: 'viajes.ver',
  filtro: filtroPeriodo,
  contar: (f) => {
    const r = rangoDePeriodo(f);
    return contarCon((page) =>
      viajesApi.listar({ per_page: 1, page, fecha_desde: r?.desde, fecha_hasta: r?.hasta }),
    );
  },
  hojas: async (f) => {
    const r = rangoDePeriodo(f);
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
  descripcion: 'Predios, lotes y sublotes con sus hectáreas y palmas.',
  icono: Palmtree,
  unidad: ['predio', 'predios'],
  permiso: 'lotes.ver',
  contar: () => contarCon((page) => prediosApi.listar({ per_page: 1, page })),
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

const tienda: Reporte = {
  id: 'tienda',
  nombre: 'Tienda de insumos',
  descripcion: 'Pedidos al marketplace y los productos de cada uno.',
  icono: ShoppingCart,
  unidad: ['pedido', 'pedidos'],
  filtro: filtroPeriodo,
  contar: async (f) => {
    const pedidos = await traerTodo((page) => marketApi.pedidos({ page }));
    return pedidos.filter((p) => enPeriodo(p.fecha_pedido, f)).length;
  },
  hojas: async (f) => {
    const todos = await traerTodo((page) => marketApi.pedidos({ page }));
    const pedidos = todos.filter((p) => enPeriodo(p.fecha_pedido, f));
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
  tienda,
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
