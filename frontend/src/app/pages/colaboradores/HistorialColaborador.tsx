import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Loader2, ExternalLink } from 'lucide-react';

import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import { cop } from '../../lib/formato';
import { formatFecha } from '../../utils/fecha';
import { novedadesApi, type NovedadFila } from '../../../api/novedades';
import { prestamosApi, type EstadoPrestamo, type Prestamo } from '../../../api/prestamos';
import { ESTADO_BADGE, ESTADO_LABEL, ETIQUETA_CATEGORIA } from '../novedades/tipos';

/**
 * Pestanas de historial de la ficha del colaborador: antes, para saber que
 * novedades tuvo alguien o que prestamos debe, habia que entrar a cada modulo
 * y buscarlo por nombre.
 *
 * Falta la pestana de Pagos: el backend todavia no expone el listado de pagos
 * por colaborador, y `nominaApi.listar` solo filtra por estado, mes y anio.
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
