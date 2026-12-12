import { useState, useEffect, useCallback, useRef } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { AlertTriangle, ArrowRight, Cloud, RefreshCw, Truck } from 'lucide-react';
import { Link } from 'react-router';
import {
  Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { useAuth } from '../../contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../../components/ui/select';
import PageHeader from '../../components/common/PageHeader';
import StatStrip from '../../components/common/StatStrip';
import SelectorPeriodo from '../../components/common/SelectorPeriodo';
import {
  SelectorAnio, SelectorMes, mesDeHoy,
} from '../../components/common/SelectorMes';
import {
  barCategoryGap, barLabelProps, barProps, CHART_COLORS,
  gridProps, tooltipProps, xAxisProps, yAxisProps,
} from '../../components/common/chartTheme';
import { num } from '../../lib/formato';
import { formatFecha } from '../../utils/fecha';
import {
  dashboardApi,
  type DashboardData, type LoteDashboard, type ParamsDashboard,
  type PeriodoDashboard, type QuincenaDashboard,
} from '../../../api/dashboard';
import { prediosApi } from '../../../api/plantacion';
import { SeccionInsightsIA } from '../../components/insights/SeccionInsightsIA';
import PrimerosPasos from '../../components/dashboard/PrimerosPasos';

/**
 * Períodos del panel, con la forma del diseño. El diseño trae tres; estos
 * cinco son los que el endpoint del panel acepta.
 */
const PERIODOS: { valor: PeriodoDashboard; etiqueta: string }[] = [
  { valor: 'semanal', etiqueta: 'Semanal' },
  { valor: 'quincenal', etiqueta: 'Quincenal' },
  { valor: 'mensual', etiqueta: 'Mensual' },
  { valor: 'anual', etiqueta: 'Anual' },
  { valor: 'personalizado', etiqueta: 'Personalizado' },
];

/** Buenos días hasta las 12, buenas tardes hasta las 19, buenas noches después. */
function saludo(): string {
  const hora = new Date().getHours();
  if (hora < 12) return 'Buenos días';
  if (hora < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

/**
 * De dónde sale el promedio del lote, en palabras del capataz. El número
 * de la tarjeta no siempre es del período: sin viajes pesados en el rango
 * es la última medición del lote, y hay que decirlo.
 */
function rotuloOrigen(lote: LoteDashboard): string | null {
  // Campo ausente: API vieja. No se inventa rótulo.
  if (lote.origen === undefined) return null;
  if (lote.origen === 'BASCULA') {
    const viajes = lote.mediciones ?? 0;
    if (viajes <= 0) return 'medido en el período';
    return `${viajes} viaje${viajes !== 1 ? 's' : ''} en el período`;
  }
  if (lote.origen === 'PESO_CONFIRMADO') return 'pesaje manual';
  if (lote.origen === 'ULTIMO_PROMEDIO_LOTE') return 'última medición';
  if (lote.origen === 'BASELINE') return 'valor inicial';
  return 'sin datos';
}

/** Avisa cuánto de la producción todavía no pasó por báscula. */
function notaProduccion(indicadores?: DashboardData['indicadores']): string {
  const estimada = Number(indicadores?.produccion_estimada_kg ?? 0);
  if (estimada <= 0) return 'en el período';
  const total = Number(indicadores?.produccion_total_kg ?? 0);
  if (estimada >= total) return 'estimado: la fruta aún no se ha pesado';
  return `incluye ${num(estimada)} kg estimados, pendientes de pesar`;
}

export default function Dashboard() {
  const { user } = useAuth();

  const [preset, setPreset] = useState<PeriodoDashboard>('semanal');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [mes, setMes] = useState(mesDeHoy());
  const [quincena, setQuincena] = useState<QuincenaDashboard>(
    new Date().getDate() <= 15 ? 1 : 2,
  );
  const [anio, setAnio] = useState(new Date().getFullYear());
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  /**
   * Predio del bloque de lluvias (2026-12-01). `''` = toda la finca, que es el
   * promedio de los predios con dato ese día. Solo afecta a `lluvias`.
   */
  const [predioLluvia, setPredioLluvia] = useState('');
  const [predios, setPredios] = useState<Array<{ id: number; nombre: string }>>([]);

  /**
   * El catálogo de predios vive en Plantación y pide su propio permiso: quien
   * no lo tenga simplemente no ve el selector y sigue viendo el promedio.
   */
  useEffect(() => {
    let cancelado = false;
    prediosApi
      .listar({ per_page: 100 })
      .then((res) => {
        if (cancelado) return;
        setPredios((res.data ?? []).map((p: any) => ({ id: Number(p.id), nombre: String(p.nombre ?? '') })));
      })
      .catch((err) => {
        console.info('[dashboard] sin catálogo de predios para la lluvia:', err?.status ?? err);
      });
    return () => { cancelado = true; };
  }, []);

  /*
   * Si la API falla, el panel no puede quedarse en ceros: eso se lee como
   * "no se produjo nada". Se dice que falló y se deja reintentar con los
   * mismos parámetros de la última consulta.
   */
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const ultimosParams = useRef<ParamsDashboard | null>(null);

  const cargar = useCallback(async (params: ParamsDashboard) => {
    ultimosParams.current = params;
    setLoading(true);
    setErrorCarga(null);
    try {
      const res = await dashboardApi.get(params);
      setData(res.data);
    } catch (e: any) {
      console.error('Error cargando el panel', e);
      setData(null);
      setErrorCarga(e?.message ?? 'No se pudo cargar el panel.');
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Cada ancla aplica a un solo período, así que se manda la suya y nada más
   * (API_DASHBOARD.md). El rango a la medida espera a tener las dos fechas:
   * con una sola, el backend responde 422.
   */
  useEffect(() => {
    const params: ParamsDashboard =
      preset === 'quincenal' ? { periodo: 'quincenal', mes, quincena }
      : preset === 'mensual' ? { periodo: 'mensual', mes }
      : preset === 'anual'   ? { periodo: 'anual', anio }
      : preset === 'personalizado'
        ? { periodo: 'personalizado', fecha_inicio: fechaInicio, fecha_fin: fechaFin }
        : { periodo: 'semanal' };

    if (preset === 'personalizado' && (!fechaInicio || !fechaFin)) return;

    if (predioLluvia) params.predio_id = Number(predioLluvia);

    const t = window.setTimeout(() => cargar(params), 300);
    return () => window.clearTimeout(t);
  }, [preset, mes, quincena, anio, fechaInicio, fechaFin, predioLluvia, cargar]);

  const primerNombre = (user?.nombre ?? '').split(' ')[0] || 'Hola';
  const hoyTexto = format(new Date(), "d 'de' MMMM", { locale: es });

  // El total de viajes y los kilos salen del mismo arreglo que grafica abajo.
  const viajes = (data?.viajes ?? []).map((v) => ({
    ...v,
    peso_viaje: Number(v.peso_viaje) || 0,
  }));
  const sinViajes = viajes.length === 0;
  // Sin viajes se grafican seis barras vacías para que los ejes se pinten igual.
  /** Lo despachado en el período, para la nota del indicador de viajes. */
  const kilosDespachados = viajes.reduce((suma, v) => suma + v.peso_viaje, 0);

  const datosGrafica = sinViajes
    ? Array.from({ length: 6 }, () => ({ remision: '', peso_viaje: 0, fecha_viaje: '' }))
    : viajes;

  const lotes = data?.lotes ?? [];
  const mayorPromedio = lotes.reduce((max, l) => Math.max(max, Number(l.kg_promedio) || 0), 0);

  /*
   * Qué fechas cubren las cifras. Con el selector arriba no siempre es obvio
   * qué semana o qué quincena se está mirando. Las fechas las manda el
   * backend, no se calculan acá.
   */
  const fi = data?.periodo?.fecha_inicio;
  const ff = data?.periodo?.fecha_fin;
  const mismoAnio = !!fi && !!ff && fi.slice(0, 4) === ff.slice(0, 4);
  const rangoPeriodo = !fi || !ff
    ? null
    : fi === ff
      ? formatFecha(fi)
      : `Del ${formatFecha(fi, mismoAnio ? { day: 'numeric', month: 'short' } : {})} al ${formatFecha(ff)}`;

  const lluvias = [
    { label: 'Semana actual', valor: data?.lluvias.semana_actual_mm, nota: 'mm acumulados' },
    { label: 'Semana anterior', valor: data?.lluvias.semana_anterior_mm, nota: 'mm acumulados' },
    { label: 'Mes actual', valor: data?.lluvias.mes_actual_mm, nota: 'mm acumulados' },
    { label: 'Promedio mensual', valor: data?.lluvias.promedio_mensual_historico_mm, nota: 'mm histórico' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${user?.fincaActual?.nombre ?? 'Finca'} · ${hoyTexto}`}
        title={`${saludo()}, ${primerNombre}`}
        description="Así va la plantación en el período seleccionado."
        actions={
          <>
            <SelectorPeriodo
              valor={preset}
              opciones={PERIODOS}
              onChange={(v) => setPreset(v)}
            />
            {(preset === 'mensual' || preset === 'quincenal') && (
              <SelectorMes valor={mes} onChange={setMes} />
            )}
            {preset === 'anual' && (
              <SelectorAnio valor={anio} onChange={setAnio} />
            )}
            {preset === 'quincenal' && (
              <Select value={String(quincena)}
                onValueChange={(v) => setQuincena(Number(v) as QuincenaDashboard)}>
                <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">Del 1 al 15</SelectItem>
                  <SelectItem value="2">Del 16 al fin de mes</SelectItem>
                </SelectContent>
              </Select>
            )}
            {preset === 'personalizado' && (
              <div className="flex items-center gap-1.5">
                <Input
                  type="date"
                  aria-label="Fecha de inicio"
                  className="w-[138px]"
                  value={fechaInicio}
                  onChange={(e) => setFechaInicio(e.target.value)}
                />
                <span className="text-xs text-muted-foreground">a</span>
                <Input
                  type="date"
                  aria-label="Fecha de fin"
                  className="w-[138px]"
                  value={fechaFin}
                  onChange={(e) => setFechaFin(e.target.value)}
                />
              </div>
            )}
          </>
        }
      />

      <PrimerosPasos />

      <SeccionInsightsIA />

      {errorCarga && (
        <Card role="alert" className="border-destructive/30 bg-destructive/5">
          <CardContent className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div>
                <p className="font-medium text-destructive">No se pudieron cargar los indicadores</p>
                <p className="text-sm text-muted-foreground">
                  {errorCarga} Las cifras de abajo no están disponibles.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              onClick={() => ultimosParams.current && void cargar(ultimosParams.current)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reintentar
            </Button>
          </CardContent>
        </Card>
      )}

      {rangoPeriodo && !errorCarga && (
        <p className="text-sm text-muted-foreground">{rangoPeriodo}</p>
      )}

      <StatStrip
        loading={loading}
        items={[
          {
            label: 'Producción total',
            value: num(Number(data?.indicadores.produccion_total_kg ?? 0), 2),
            unit: 'kg',
            note: notaProduccion(data?.indicadores),
          },
          {
            label: 'Promedio por gajo',
            value: num(Number(data?.indicadores.promedio_kg_gajo ?? 0), 2),
            unit: 'kg',
            note: 'peso medio del racimo',
          },
          {
            label: 'Viajes',
            value: num(viajes.length),
            note: `${num(kilosDespachados)} kg a extractora`,
          },
          {
            label: 'Lluvia del mes',
            value: num(Number(data?.lluvias.mes_actual_mm ?? 0)),
            unit: 'mm',
            note: `promedio histórico ${num(Number(data?.lluvias.promedio_mensual_historico_mm ?? 0))} mm`,
          },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-3">
      <Card className="gap-4 lg:col-span-2">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-muted-foreground" strokeWidth={2} />
              Kilos despachados por viaje
            </CardTitle>
            <CardDescription>
              {sinViajes ? 'Sin viajes en el período' : `${viajes.length} viajes a extractora`}
            </CardDescription>
          </div>
          <Link
            to="/viajes"
            className="flex shrink-0 items-center gap-1 whitespace-nowrap text-[13px] font-semibold text-primary hover:underline"
          >
            Ver viajes <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
          </Link>
        </CardHeader>
        <CardContent>
          <div className="relative">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={datosGrafica} barCategoryGap={barCategoryGap} margin={{ top: 24, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="remision" {...xAxisProps} />
                {/* El eje va en miles, como el diseño. Por debajo de mil
                    la cifra entera se lee mejor que "0.5k". */}
                <YAxis
                  {...yAxisProps}
                  domain={sinViajes ? [0, 1000] : [0, 'auto']}
                  allowDecimals={false}
                  tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}k` : num(v))}
                />
                {!sinViajes && (
                  <Tooltip
                    {...tooltipProps}
                    formatter={(valor: number) => [`${num(Number(valor))} kg`, 'Kilogramos']}
                    labelFormatter={(remision) => {
                      const v = viajes.find((x) => x.remision === remision);
                      if (!v) return remision;
                      try {
                        return `${remision} — ${format(new Date(`${v.fecha_viaje}T00:00:00`), 'd MMM yyyy', { locale: es })}`;
                      } catch {
                        return remision;
                      }
                    }}
                  />
                )}
                <Bar {...barProps} dataKey="peso_viaje" fill={CHART_COLORS[0]}>
                  {!sinViajes && viajes.length <= 12 && (
                    <LabelList dataKey="peso_viaje" {...barLabelProps} formatter={(v: number) => num(Number(v))} />
                  )}
                </Bar>
              </BarChart>
            </ResponsiveContainer>

            {sinViajes && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <p className="rounded-lg border border-border bg-card px-4 py-2 text-sm text-muted-foreground">
                  {loading ? 'Cargando viajes…' : 'No hay viajes registrados todavía'}
                </p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="gap-4">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="space-y-1">
            <CardTitle>Promedio por lote</CardTitle>
            <CardDescription>kilos por gajo</CardDescription>
          </div>
          <Link
            to="/plantacion"
            className="flex shrink-0 items-center gap-1 text-[13px] font-semibold text-primary hover:underline"
          >
            Lotes <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
          </Link>
        </CardHeader>
        <CardContent>
          {lotes.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {loading ? 'Cargando lotes…' : 'No hay lotes con producción en el período'}
            </p>
          ) : (
            <ul className="space-y-4">
              {lotes.map((lote) => {
                // La barra compara contra el lote que más rinde, que es la
                // única referencia que trae el endpoint.
                const ancho = mayorPromedio > 0 && lote.origen !== null
                  ? Math.max(4, Math.round((Number(lote.kg_promedio) / mayorPromedio) * 100))
                  : 0;
                const rotulo = rotuloOrigen(lote);
                return (
                  <li key={lote.id}>
                    <div className="flex items-baseline justify-between gap-3">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-semibold text-foreground">{lote.nombre}</p>
                        <p className="text-xs text-muted-foreground">
                          {lote.codigo}
                          {rotulo ? ` · ${rotulo}` : ''}
                        </p>
                      </div>
                      <span className="shrink-0 text-lg font-bold text-foreground">
                        {lote.origen === null ? '—' : num(Number(lote.kg_promedio), 1)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                      <div className="h-full rounded-full bg-chart-1" style={{ width: `${ancho}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
      </div>

      <Card className="gap-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-muted-foreground" strokeWidth={2} />
            Lluvias
          </CardTitle>
          <CardDescription>
            {predios.length > 1
              ? 'Precipitación registrada. Sin predio elegido es el promedio de los que tengan dato ese día.'
              : 'Precipitación registrada en la finca'}
          </CardDescription>
          {predios.length > 1 && (
            <Select value={predioLluvia || 'todos'}
              onValueChange={(v) => setPredioLluvia(v === 'todos' ? '' : v)}>
              <SelectTrigger className="w-full sm:w-56" aria-label="Predio de la lluvia">
                <SelectValue placeholder="Toda la finca" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Toda la finca</SelectItem>
                {predios.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>{p.nombre}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {lluvias.map((item) => (
              <div key={item.label} className="rounded-lg bg-muted/60 px-4 py-3">
                <dt className="text-xs font-medium text-muted-foreground">{item.label}</dt>
                <dd className="mt-1 flex flex-wrap items-baseline gap-1">
                  <span className="text-2xl font-bold text-foreground">
                    {item.valor == null ? '—' : num(Number(item.valor))}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground">{item.nota}</span>
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
