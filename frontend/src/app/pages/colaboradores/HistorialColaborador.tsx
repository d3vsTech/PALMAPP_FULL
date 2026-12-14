import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Loader2, ExternalLink } from 'lucide-react';

import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import { cop } from '../../lib/formato';
import { formatFecha } from '../../utils/fecha';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../../components/ui/select';
import {
  colaboradoresApi,
  type EstadoPagoColaborador,
  type FilaPagoColaborador,
  type FiltrosPagosColaborador,
  type PagosColaborador as PagosDelColaborador,
} from '../../../api/colaboradores';
import { novedadesApi, type NovedadFila } from '../../../api/novedades';
import { prestamosApi, type EstadoPrestamo, type Prestamo } from '../../../api/prestamos';
import { ESTADO_BADGE, ESTADO_LABEL, ETIQUETA_CATEGORIA } from '../novedades/tipos';

/**
 * Pestanas de historial de la ficha del colaborador: antes, para saber cuanto
 * se le pago a alguien, que novedades tuvo o que prestamos debe, habia que
 * entrar a cada modulo y buscarlo por nombre.
 */

const fechaCorta = (d?: string | null) =>
  d ? formatFecha(d, { year: 'numeric', month: 'short', day: 'numeric' }) : '-';

/** `ApiError` es un objeto plano, no un `Error`: `instanceof` no sirve. */
function mensajeDe(e: unknown): string | null {
  if (typeof e !== 'object' || e === null || !('message' in e)) return null;
  const { message } = e as { message: unknown };
  return typeof message === 'string' ? message : null;
}

/**
 * Carga perezosa: cada pestana pide sus datos la primera vez que se abre.
 * `cargar` tiene que ser una referencia estable, definida fuera del componente.
 */
function useCarga<T>(empleadoId: number, cargar: (id: number) => Promise<T>) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  const ejecutar = useCallback(() => {
    setCargando(true);
    setError(null);
    cargar(empleadoId)
      .then(setDatos)
      .catch((e: unknown) => setError(mensajeDe(e)))
      .finally(() => setCargando(false));
  }, [empleadoId, cargar]);

  useEffect(ejecutar, [ejecutar]);
  return { datos, error, cargando, reintentar: ejecutar };
}

function Cargando({ texto }: { texto: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" /> {texto}
    </div>
  );
}

// ─── Pagos ───────────────────────────────────────────────────

const TODOS = 'TODOS';

/** En una fila `PENDIENTE` el dinero llega en `null`: va un guion, no "$0". */
const dinero = (v: number | null) => (v == null ? '—' : cop(v));

/** Un solo badge por fila: dice si ya se pagó, si falta el cierre o si falta liquidar. */
function badgePago(p: FilaPagoColaborador) {
  if (p.pagado) return { label: 'Pagado', clase: ESTADO_BADGE.PAGADA };
  if (p.estado === 'LIQUIDADO') return { label: 'Liquidado', clase: ESTADO_BADGE.LIQUIDADA };
  return { label: 'Pendiente', clase: ESTADO_BADGE.PENDIENTE };
}

/** Años que se pueden filtrar: del ingreso del colaborador hasta hoy. */
function aniosDisponibles(anioIngreso?: number): number[] {
  const hasta = new Date().getFullYear();
  const desde = Math.min(anioIngreso ?? hasta, hasta);
  const total = hasta - desde + 1;
  return Array.from({ length: total }, (_, i) => hasta - i);
}

function FilaResumen({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="space-y-1">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="font-semibold tabular-nums">{valor}</dd>
    </div>
  );
}

function TablaPagos({ filas }: { filas: FilaPagoColaborador[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="py-2 pr-3 font-medium">Período</th>
            <th className="py-2 pr-3 text-right font-medium">Días</th>
            <th className="py-2 pr-3 text-right font-medium">Devengado</th>
            <th className="py-2 pr-3 text-right font-medium">Deducciones</th>
            <th className="py-2 pr-3 text-right font-medium">Neto</th>
            <th className="py-2 pr-3 font-medium">Estado</th>
            <th className="py-2" aria-label="Acciones" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {filas.map((p) => {
            const badge = badgePago(p);
            return (
              <tr key={p.id}>
                <td className="py-2.5 pr-3">
                  <span className="font-medium">{p.periodo.label}</span>
                  <span className="block text-xs text-muted-foreground">
                    {p.fecha_pago ? `Pagado el ${fechaCorta(p.fecha_pago)}` : 'Sin cerrar'}
                    {p.nomina.historico ? ' · cargada por archivo' : ''}
                  </span>
                </td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{p.dias_trabajados ?? '—'}</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{dinero(p.devengado)}</td>
                <td className="py-2.5 pr-3 text-right tabular-nums text-muted-foreground">
                  {dinero(p.deducciones)}
                </td>
                <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{dinero(p.neto)}</td>
                <td className="py-2.5 pr-3">
                  <Badge variant="outline" className={badge.clase}>{badge.label}</Badge>
                </td>
                <td className="py-2.5 text-right">
                  {p.desprendible_disponible && (
                    <Button asChild size="sm" variant="ghost">
                      <Link to={`/nomina/${p.nomina_id}/desprendible/${p.id}`}>Desprendible</Link>
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface PagosProps {
  empleadoId: number;
  /** La ficha ya trae la primera pagina: no se vuelve a pedir al abrir. */
  inicial: PagosDelColaborador;
  anioIngreso?: number;
}

/**
 * Pestana de Pagos. No hay endpoint propio: paginar o filtrar repite el GET de
 * la ficha con `pagos_*`, y de ahi se toma solo el bloque `pagos`
 * (API_COLABORADORES §13).
 */
export function PagosColaborador({ empleadoId, inicial, anioIngreso }: PagosProps) {
  const [pagos, setPagos] = useState(inicial);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [anio, setAnio] = useState(TODOS);
  const [estado, setEstado] = useState(TODOS);

  const pedir = (filtros: FiltrosPagosColaborador) => {
    setCargando(true);
    setError(null);
    colaboradoresApi
      .ver(empleadoId, filtros)
      .then((res) => {
        if (res.data.pagos) setPagos(res.data.pagos);
      })
      .catch((e: unknown) => setError(mensajeDe(e)))
      .finally(() => setCargando(false));
  };

  /** Un filtro nuevo siempre vuelve a la primera pagina. */
  const aplicar = (nuevoAnio: string, nuevoEstado: string, page = 1) => {
    setAnio(nuevoAnio);
    setEstado(nuevoEstado);
    pedir({
      pagos_anio: nuevoAnio === TODOS ? undefined : Number(nuevoAnio),
      pagos_estado: nuevoEstado === TODOS ? undefined : (nuevoEstado as EstadoPagoColaborador),
      pagos_page: page,
    });
  };

  const { filas, totales, meta } = pagos;
  const sinFiltros = anio === TODOS && estado === TODOS;

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-5 rounded-lg bg-muted/50 px-4 py-3 sm:grid-cols-4">
        <FilaResumen label="Neto pagado" valor={cop(totales.neto_pagado)} />
        <FilaResumen label="Por pagar" valor={cop(totales.neto_por_pagar)} />
        <FilaResumen label="Deducciones" valor={cop(totales.deducciones)} />
        <FilaResumen
          label="Nóminas"
          valor={`${totales.nominas}${totales.pendientes > 0 ? ` · ${totales.pendientes} sin liquidar` : ''}`}
        />
      </dl>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Select value={anio} onValueChange={(v) => aplicar(v, estado)} disabled={cargando}>
          <SelectTrigger aria-label="Año" className="w-full sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todos los años</SelectItem>
            {aniosDisponibles(anioIngreso).map((a) => (
              <SelectItem key={a} value={String(a)}>{a}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={estado} onValueChange={(v) => aplicar(anio, v)} disabled={cargando}>
          <SelectTrigger aria-label="Estado" className="w-full sm:w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todos los estados</SelectItem>
            <SelectItem value="LIQUIDADO">Liquidadas</SelectItem>
            <SelectItem value="PENDIENTE">Sin liquidar</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {error && (
        <ErrorState
          title="No se pudieron cargar los pagos"
          description={error}
          onRetry={() => aplicar(anio, estado, meta.current_page)}
        />
      )}

      {cargando && <Cargando texto="Cargando pagos…" />}

      {!cargando && !error && filas.length === 0 && (
        <EmptyState
          title={sinFiltros ? 'Todavía no tiene pagos' : 'Sin pagos con ese filtro'}
          description={
            sinFiltros
              ? 'Aquí aparecen las nóminas en las que está incluido.'
              : 'Prueba con otro año u otro estado.'
          }
        />
      )}

      {!cargando && !error && filas.length > 0 && (
        <>
          <TablaPagos filas={filas} />
          <p className="text-xs text-muted-foreground">
            El devengado ya incluye el auxilio de transporte. No incluye prima, cesantías ni
            liquidación final: esos pagos viven en Liquidaciones.
          </p>
        </>
      )}

      {meta.last_page > 1 && (
        <div className="flex items-center justify-between gap-3">
          <Button
            size="sm" variant="outline" disabled={cargando || meta.current_page <= 1}
            onClick={() => aplicar(anio, estado, meta.current_page - 1)}
          >
            Anterior
          </Button>
          <span className="text-xs text-muted-foreground">
            Página {meta.current_page} de {meta.last_page}
          </span>
          <Button
            size="sm" variant="outline" disabled={cargando || meta.current_page >= meta.last_page}
            onClick={() => aplicar(anio, estado, meta.current_page + 1)}
          >
            Siguiente
          </Button>
        </div>
      )}
    </div>
  );
}

// ─── Novedades ───────────────────────────────────────────────────────────────

interface ListaNovedades {
  data: NovedadFila[];
  total: number;
}

const cargarNovedades = (empleadoId: number): Promise<ListaNovedades> =>
  novedadesApi
    .listar({ empleado_id: empleadoId, per_page: 50 })
    .then((r) => ({ data: r.data, total: r.meta?.total ?? r.data.length }));

/** Resumen de una fila: categoria, fechas, dias y horario, lo que exista. */
function detalleNovedad(n: NovedadFila): string {
  const rango =
    n.fecha_inicio === n.fecha_fin || !n.fecha_fin
      ? fechaCorta(n.fecha_inicio)
      : `${fechaCorta(n.fecha_inicio)} – ${fechaCorta(n.fecha_fin)}`;

  return [
    ETIQUETA_CATEGORIA[n.categoria],
    rango,
    n.dias != null ? `${n.dias} ${n.dias === 1 ? 'día' : 'días'}` : null,
    n.horario,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function NovedadesColaborador({ empleadoId }: { empleadoId: number }) {
  const { datos, error, cargando, reintentar } = useCarga(empleadoId, cargarNovedades);

  if (cargando) return <Cargando texto="Cargando novedades…" />;
  if (error || !datos) {
    return (
      <ErrorState
        title="No se pudieron cargar las novedades"
        description={error}
        onRetry={reintentar}
      />
    );
  }
  if (datos.data.length === 0) {
    return (
      <EmptyState
        title="Sin novedades"
        description="No tiene permisos, incapacidades, ausencias ni vacaciones registradas."
      />
    );
  }

  return (
    <div className="space-y-3">
      <ul className="divide-y divide-border">
        {datos.data.map((n) => (
          <li
            key={`${n.fuente}-${n.id}`}
            className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
          >
            <div className="min-w-0">
              <p className="font-medium">{n.tipo?.nombre ?? ETIQUETA_CATEGORIA[n.categoria]}</p>
              <p className="text-xs text-muted-foreground">{detalleNovedad(n)}</p>
            </div>
            <Badge variant="outline" className={`shrink-0 ${ESTADO_BADGE[n.estado] ?? ''}`}>
              {ESTADO_LABEL[n.estado] ?? n.estado}
            </Badge>
          </li>
        ))}
      </ul>
      {datos.total > datos.data.length && (
        <p className="text-xs text-muted-foreground">
          Se muestran las {datos.data.length} más recientes de {datos.total}.
        </p>
      )}
      <Button asChild variant="outline" size="sm">
        <Link to="/novedades">
          Ir a Novedades <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </Button>
    </div>
  );
}

// ─── Préstamos ───────────────────────────────────────────────────────────────

const ESTADO_PRESTAMO: Record<
  EstadoPrestamo,
  { label: string; variant: 'success' | 'secondary' | 'outline' }
> = {
  VIGENTE: { label: 'Vigente', variant: 'success' },
  PAGADO: { label: 'Pagado', variant: 'secondary' },
  CANCELADO: { label: 'Cancelado', variant: 'outline' },
};

const cargarPrestamos = (empleadoId: number): Promise<Prestamo[]> =>
  prestamosApi.listar({ empleado_id: empleadoId, per_page: 50 }).then((r) => r.data);

export function PrestamosColaborador({ empleadoId }: { empleadoId: number }) {
  const { datos, error, cargando, reintentar } = useCarga(empleadoId, cargarPrestamos);

  if (cargando) return <Cargando texto="Cargando préstamos…" />;
  if (error || !datos) {
    return (
      <ErrorState
        title="No se pudieron cargar los préstamos"
        description={error}
        onRetry={reintentar}
      />
    );
  }
  if (datos.length === 0) {
    return <EmptyState title="Sin préstamos" description="No tiene préstamos ni adelantos registrados." />;
  }

  const saldo = datos
    .filter((p) => p.estado === 'VIGENTE')
    .reduce((s, p) => s + Number(p.saldo_pendiente || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-muted/50 px-4 py-3">
        <span className="text-sm text-muted-foreground">Saldo pendiente</span>
        <span className="text-lg font-semibold tabular-nums">{cop(saldo)}</span>
      </div>
      <ul className="divide-y divide-border">
        {datos.map((p) => {
          const est = ESTADO_PRESTAMO[p.estado] ?? { label: p.estado, variant: 'outline' as const };
          return (
            <li key={p.id}>
              <Link
                to={`/nomina/prestamos/${p.id}`}
                className="-mx-2 flex flex-col gap-1 rounded-md px-2 py-3 hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div className="min-w-0">
                  <p className="font-medium">{p.concepto}</p>
                  <p className="text-xs text-muted-foreground">
                    {cop(p.valor_total)} · cuotas {p.avance} de {cop(p.cuota_valor)}
                    {p.fecha_fin ? ` · termina ${fechaCorta(p.fecha_fin)}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {p.estado === 'VIGENTE' && (
                    <span className="text-sm tabular-nums">Debe {cop(p.saldo_pendiente)}</span>
                  )}
                  <Badge variant={est.variant}>{est.label}</Badge>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
