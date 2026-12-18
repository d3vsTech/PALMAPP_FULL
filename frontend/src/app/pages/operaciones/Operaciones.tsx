import { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router';
import { useEstadoPersistido } from '../../hooks/useEstadoPersistido';
import { useAlCambiar } from '../../hooks/useAlCambiar';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import PageHeader from '../../components/common/PageHeader';
import StatStrip from '../../components/common/StatStrip';
import SelectorPeriodo, { type OpcionPeriodo } from '../../components/common/SelectorPeriodo';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import TableSkeleton from '../../components/common/TableSkeleton';
import { Input } from '../../components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../../components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../components/ui/alert-dialog';
import { Plus, Eye, Loader2, Trash2, Pencil, Check,
  AlertCircle, Upload, RotateCcw, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { AprobarRangoDialog } from './importar/AprobarRangoDialog';
import OperariosFaltantes from './planilla/OperariosFaltantes';
import { RevertirEstadoDialog } from '../../components/common/RevertirEstadoDialog';
import { reversionApi } from '../../../api/reversionEstados';
import StatusBadge from '../../components/common/StatusBadge';
import {
  SelectorAnio, SelectorMes, mesDeHoy,
} from '../../components/common/SelectorMes';
import { toast } from 'sonner';
import {
  operacionesApi,
  type Planilla, type Indicadores, type Periodo as PeriodoIndicadores, type EstadoPlanilla,
  type CoberturaPlanilla, type PaginatedMeta,
  type ParamsIndicadores, type Quincena,
} from '../../../api/operaciones';
import { prediosApi } from '../../../api/plantacion';
import { configuracionApi } from '../../../api/configuracion';
import { sortByFirstName } from '../../utils/personas';
import { avisarOtraPlanillaEnBorrador } from '../../utils/avisosAprobarPlanilla';
import { num } from '../../lib/formato';
import { formatFecha } from '../../utils/fecha';

const PER_PAGE = 50;

/**
 * La más nueva arriba dentro de cada día.
 *
 * El backend ordena por fecha descendente y, dentro del día, por `predio_id`
 * y luego `id` ascendentes (API_OPERACIONES.md §2.3), así que la planilla
 * recién creada quedaba debajo de la que ya existía. Se reordena la página
 * recibida: `id` descendente dentro de la misma fecha, que es el orden en que
 * se crearon.
 *
 * Solo alcanza a la página que llegó. Si un día quedara partido entre dos
 * páginas, sus filas no se juntan; se pidió el cambio al backend para que el
 * orden venga bien de origen.
 */
function masNuevaPrimero(planillas: Planilla[]): Planilla[] {
  // Comparador completo y no uno que devuelva 0 entre fechas distintas: con
  // `sort` eso solo funciona si las filas del mismo día ya están pegadas, y
  // dejarlo atado a ese supuesto es pedir un bug. Las fechas son `YYYY-MM-DD`,
  // así que comparar los textos ordena igual que comparar los días.
  return [...planillas].sort((a, b) =>
    a.fecha === b.fecha ? b.id - a.id : b.fecha.localeCompare(a.fecha),
  );
}

/** Lo que el usuario escogió en los controles de al lado del selector. */
interface OpcionesPeriodo {
  /** Mes elegido para mensual y quincenal, en formato `YYYY-MM`. */
  mes: string;
  quincena: Quincena;
  /** Año elegido para anual. */
  anio: number;
  desde: string;
  hasta: string;
}

/**
 * Arma los parámetros del endpoint según lo que haya elegido el usuario.
 *
 * El backend resuelve los cinco períodos y acepta las anclas; cada una solo
 * aplica a su período y las demás se ignoran, así que se mandan por separado
 * en vez de acompañar a todas (API_OPERACIONES.md 2.2.1).
 */
/** Con lo que abre la pantalla cuando no hay nada guardado en la sesión. */
function periodoPorDefecto() {
  const hoy = new Date();
  return {
    periodo: 'mensual' as PeriodoIndicadores,
    mes: mesDeHoy(),
    anio: hoy.getFullYear(),
    quincena: (hoy.getDate() <= 15 ? 1 : 2) as Quincena,
  };
}

function paramsDelPeriodo(periodo: PeriodoIndicadores, o: OpcionesPeriodo): ParamsIndicadores {
  if (periodo === 'mensual') return { periodo, mes: o.mes };
  if (periodo === 'quincenal') return { periodo, mes: o.mes, quincena: o.quincena };
  if (periodo === 'anual') return { periodo, anio: o.anio };
  if (periodo === 'personalizado') {
    return { periodo, fecha_desde: o.desde, fecha_hasta: o.hasta };
  }
  return { periodo };
}

/** Períodos que acepta el desplegable. */
const PERIODOS: OpcionPeriodo<PeriodoIndicadores>[] = [
  { valor: 'semanal', etiqueta: 'Semanal' },
  { valor: 'quincenal', etiqueta: 'Quincenal' },
  { valor: 'mensual', etiqueta: 'Mensual' },
  { valor: 'anual', etiqueta: 'Anual' },
  { valor: 'personalizado', etiqueta: 'Personalizado' },
];

export default function Operaciones() {
  const navigate = useNavigate();
  const { hasPermiso } = useAuth();
  /** Diálogo de aprobación en bloque (§13.1). Lo usan los cargues que se
   *  dejaron en borrador para revisarlos antes de aprobar. */
  const [aprobarRangoAbierto, setAprobarRangoAbierto] = useState(false);
  /**
   * La planilla que se está devolviendo a borrador (§7.3). Es la única salida
   * de una planilla aprobada, y solo mientras ninguna nómina que cubra la
   * fecha haya liquidado.
   */
  const [planillaADesaprobar, setPlanillaADesaprobar] = useState<Planilla | null>(null);
  const location = useLocation();

  // ── KPIs con filtro de período ─────────────────────────────────────────────
  const porDefecto = periodoPorDefecto();
  // El período persiste mientras dure la sesión: abrir una planilla y volver
  // ya no devuelve la pantalla al mes corriente.
  const [periodoKPI, setPeriodoKPI] = useEstadoPersistido<PeriodoIndicadores>('operaciones.periodo', porDefecto.periodo);
  const [fechaInicioKPI, setFechaInicioKPI] = useEstadoPersistido('operaciones.desde', '');
  const [fechaFinKPI, setFechaFinKPI] = useEstadoPersistido('operaciones.hasta', '');
  const [mesKPI, setMesKPI] = useEstadoPersistido('operaciones.mes', porDefecto.mes);
  const [quincenaKPI, setQuincenaKPI] = useEstadoPersistido<Quincena>('operaciones.quincena', porDefecto.quincena);
  const [anioKPI, setAnioKPI] = useEstadoPersistido('operaciones.anio', porDefecto.anio);

  /**
   * El período queda guardado por sesión, así que hace falta una salida
   * explícita para volver al mes en curso sin deshacer campo por campo.
   */
  const reiniciarPeriodo = () => {
    const d = periodoPorDefecto();
    setPeriodoKPI(d.periodo);
    setMesKPI(d.mes);
    setAnioKPI(d.anio);
    setQuincenaKPI(d.quincena);
    setFechaInicioKPI('');
    setFechaFinKPI('');
    setPaginaLista(1);
  };
  const [indicadores, setIndicadores] = useState<Indicadores | null>(null);
  const [cargandoIndicadores, setCargandoIndicadores] = useState(false);

  const cargarIndicadores = useCallback(async () => {
    if (periodoKPI === 'personalizado' && (!fechaInicioKPI || !fechaFinKPI)) return;
    // El input de mes se puede dejar en blanco; sin mes no hay rango que pedir.
    if ((periodoKPI === 'mensual' || periodoKPI === 'quincenal') && !mesKPI) return;
    setCargandoIndicadores(true);
    try {
      const res = await operacionesApi.indicadores(
        paramsDelPeriodo(periodoKPI, {
          mes: mesKPI,
          quincena: quincenaKPI,
          anio: anioKPI,
          desde: fechaInicioKPI,
          hasta: fechaFinKPI,
        }),
      );
      setIndicadores(res.data);
    } catch (e: any) {
      toast.error(e?.message ?? 'Error al cargar indicadores');
    } finally {
      setCargandoIndicadores(false);
    }
  }, [periodoKPI, fechaInicioKPI, fechaFinKPI, mesKPI, quincenaKPI, anioKPI]);

  useEffect(() => { cargarIndicadores(); }, [cargarIndicadores]);

  // El backend resuelve que fechas cubre cada periodo y las devuelve en
  // `indicadores.periodo`. La lista se cuelga de ese mismo rango para no
  // mostrar un recorte distinto al que cuentan las tarjetas de arriba.
  const desdeLista = indicadores?.periodo.fecha_desde;
  const hastaLista = indicadores?.periodo.fecha_hasta;

  // ── Listado de planillas ───────────────────────────────────────────────────
  const [planillas, setPlanillas] = useState<Planilla[]>([]);
  const [metaLista, setMetaLista] = useState<PaginatedMeta | null>(null);
  const [paginaLista, setPaginaLista] = useEstadoPersistido('operaciones.pagina', 1);

  /**
   * Filtro por predio (2026-12-01). Desde que hay una planilla por predio, un
   * día puede traer varias filas y la lista se vuelve ruidosa en una finca con
   * dos predios. `''` = todos, `'sin'` = las históricas sin predio.
   */
  const [predioLista, setPredioLista] = useEstadoPersistido('operaciones.predio', '');
  const [prediosFiltro, setPrediosFiltro] = useState<Array<{ id: number; nombre: string }>>([]);
  const [cargandoLista, setCargandoLista] = useState(true);

  // ── Eliminación de planilla ────────────────────────────────────────────────
  const [planillaAEliminar, setPlanillaAEliminar] = useState<Planilla | null>(null);
  const [eliminando, setEliminando] = useState(false);

  // ── Aprobación desde el listado ────────────────────────────────────────────
  // Reproducimos el flujo del wizard: cobertura estricta (§7.1) + modal con
  // faltantes bloqueante + modal de planilla vacía. `aprobandoId` marca la
  // fila en curso para desactivar sus botones mientras se procesa.
  const [aprobandoId, setAprobandoId] = useState<number | null>(null);
  const [coberturaFaltantes, setCoberturaFaltantes] = useState<CoberturaPlanilla | null>(null);
  const [alertaPlanillaVacia, setAlertaPlanillaVacia] = useState(false);
  // Planilla objetivo cuando una alerta bloquea temporalmente el flujo.
  // Al confirmar "Aprobar de todas formas" desde el modal, se retoma la
  // aprobación de esta planilla saltándose las validaciones.
  const [planillaPendiente, setPlanillaPendiente] = useState<Planilla | null>(null);
  /**
   * Confirmación antes de aprobar. `lotesSinPrecio` no vacío convierte el
   * diálogo en advertencia: esa cosecha se pagaría a $0 en la nómina.
   */
  const [confirmarAprobacion, setConfirmarAprobacion] =
    useState<{ planilla: Planilla; lotesSinPrecio: string[] } | null>(null);

  /**
   * Llamada real al backend para aprobar. Sin validaciones previas —
   * se usa tanto en el camino directo (sin alertas) como al confirmar
   * "Aprobar de todas formas" en cualquiera de los dos modales.
   */
  const ejecutarAprobar = async (p: Planilla) => {
    setAprobandoId(p.id);
    try {
      const res = await operacionesApi.aprobar(p.id);
      const casc = res.aprobaciones_cascada;
      if (casc && (casc.horas_extra > 0 || casc.ausencias > 0)) {
        toast.success(
          `Planilla aprobada. Aprobadas en cascada: ${casc.horas_extra} horas extra, ${casc.ausencias} ausencias.`,
          { duration: 6000 },
        );
      } else {
        toast.success('Planilla aprobada');
      }
      // §7.2 (2026-12-01) — Si el mismo día queda otra planilla sin aprobar,
      // desde ahora la nómina le cobra la falta a quien solo aparece en ella.
      avisarOtraPlanillaEnBorrador(
        res.advertencias,
        (operacionId) => navigate(`/operaciones/planilla/${operacionId}`),
      );
      cargarLista();
      cargarIndicadores();
    } catch (err: any) {
      toast.error(err?.message ?? 'Error al aprobar la planilla');
    } finally {
      setAprobandoId(null);
      setPlanillaPendiente(null);
    }
  };

  const aprobarPlanilla = async (p: Planilla) => {
    setAprobandoId(p.id);

    // Aviso informativo (NO bloqueante): planilla vacía. Suma jornales +
    // cosechas + ausencias del listado — si es 0, mostramos el modal con
    // opción de aprobar de todas formas.
    const totalHijos =
      (p.jornales_count ?? 0) + (p.cosechas_count ?? 0) + (p.ausencias_count ?? 0);
    if (totalHijos === 0) {
      setPlanillaPendiente(p);
      setAlertaPlanillaVacia(true);
      setAprobandoId(null);
      return;
    }

    // Aviso informativo: cobertura de personal (§7.1). Si hay faltantes,
    // el modal permite decidir. Si el endpoint falla, seguimos adelante
    // sin bloquear (es solo informativo).
    try {
      const cov = await operacionesApi.cobertura(p.id);
      if (cov.data?.tiene_faltantes) {
        setPlanillaPendiente(p);
        setCoberturaFaltantes(cov.data);
        setAprobandoId(null);
        return;
      }
    } catch (err) {
      console.warn('[cobertura] fallo consultar faltantes:', err);
    }

    // Cobertura OK → se confirma antes de aprobar y se avisa si hay
    // cosecha en lotes sin precio del año.
    setConfirmarAprobacion({ planilla: p, lotesSinPrecio: await lotesSinPrecioDe(p) });
    setAprobandoId(null);
  };

  /**
   * Lotes con cosecha en la planilla y sin precio de cosecha para su año: en
   * la nómina esa cosecha se paga a $0. Si la consulta falla no se bloquea el
   * flujo; el aviso es informativo y aprobar sigue siendo decisión del usuario.
   */
  const lotesSinPrecioDe = async (p: Planilla): Promise<string[]> => {
    if ((p.cosechas_count ?? 0) <= 0) return [];
    try {
      const anio = Number(String(p.fecha).slice(0, 4));
      const [det, precios] = await Promise.all([
        operacionesApi.ver(p.id),
        configuracionApi.preciosCosecha.listar({ anio, per_page: 500 }),
      ]);
      const conPrecio = new Set(
        (precios.data ?? [])
          .filter((pc) => Number(pc.anio) === anio && Number(pc.precio) > 0)
          .map((pc) => pc.lote_id),
      );
      const nombres = new Map<number, string>();
      for (const c of det.data?.cosechas ?? []) {
        if (conPrecio.has(c.lote_id)) continue;
        nombres.set(c.lote_id, c.lote?.nombre ?? `Lote #${c.lote_id}`);
      }
      return [...nombres.values()];
    } catch (err) {
      console.warn('[precios] no se pudo verificar el precio de cosecha:', err);
      return [];
    }
  };

  /**
   * "Aprobar de todas formas" en los avisos de cobertura o planilla vacía: ya
   * se confirmó una vez, así que solo se vuelve a preguntar si falta precio.
   */
  const aprobarTrasAviso = async (p: Planilla) => {
    const lotesSinPrecio = await lotesSinPrecioDe(p);
    if (lotesSinPrecio.length > 0) {
      setConfirmarAprobacion({ planilla: p, lotesSinPrecio });
      return;
    }
    await ejecutarAprobar(p);
  };

  /* El fallo de la lista se queda en pantalla; el toast solo no basta. */
  const [errorLista, setErrorLista] = useState<string | null>(null);

  const cargarLista = useCallback(async () => {
    setCargandoLista(true);
    setErrorLista(null);
    try {
      const res = await operacionesApi.listar({
        per_page: PER_PAGE,
        page: paginaLista,
        fecha_desde: desdeLista,
        fecha_hasta: hastaLista,
        predio_id: predioLista && predioLista !== 'sin' ? Number(predioLista) : undefined,
        sin_predio: predioLista === 'sin',
      });
      setPlanillas(masNuevaPrimero(res.data));
      setMetaLista(res.meta);
    } catch (e: any) {
      setErrorLista(e?.message ?? 'Error al cargar planillas');
    } finally {
      setCargandoLista(false);
    }
  }, [paginaLista, desdeLista, hastaLista, predioLista]);

  // Al mover el período, seguir parado en la página 5 del rango anterior
  // deja la lista vacía sin explicación. Se vuelve al principio. El rango
  // llega con los indicadores, así que la primera vez que se conoce no es un
  // cambio: es el estado que venía de la sesión y hay que respetarlo.
  useAlCambiar(
    desdeLista && hastaLista ? `${desdeLista}|${hastaLista}` : '',
    () => setPaginaLista(1),
  );

  /**
   * Predios para el filtro. El catálogo vive en Plantación y pide su propio
   * permiso: quien solo tiene `operaciones.ver` no lo puede leer, y en ese
   * caso el selector simplemente no se muestra. Tampoco se muestra con un
   * solo predio: no hay nada que escoger.
   */
  useEffect(() => {
    let cancelado = false;
    prediosApi
      .listar({ per_page: 100 })
      .then((res) => {
        if (cancelado) return;
        setPrediosFiltro(
          (res.data ?? []).map((pr: any) => ({ id: Number(pr.id), nombre: String(pr.nombre ?? '') })),
        );
      })
      .catch((err) => {
        console.info('[operaciones] sin catálogo de predios para el filtro:', err?.status ?? err);
      });
    return () => { cancelado = true; };
  }, []);

  // Al cambiar de predio, la página en la que estaba no significa nada.
  useAlCambiar(predioLista, () => setPaginaLista(1));

  // Refresca cuando el usuario navega a `/operaciones`. `location.key`
  // cambia en cada navegación (aunque sea al mismo path), así que al volver
  // de editar/aprobar/liquidar una planilla, el listado siempre trae la
  // data fresca — evita ver "0 colaboradores" cuando el backend ya persistió
  // los cambios.
  useEffect(() => { cargarLista(); }, [cargarLista, location.key]);

  const eliminarPlanilla = async () => {
    if (!planillaAEliminar) return;
    setEliminando(true);
    const id = planillaAEliminar.id;
    try {
      // §2.5 del doc — DELETE ahora es RECURSIVO: el backend borra en
      // cascada jornales + cosechas + ausencias + horas extras en una
      // transacción atómica. Solo bloquea si la planilla está APROBADA o
      // si alguna cosecha está asignada a un viaje.
      await operacionesApi.eliminar(id);
    } catch (e: any) {
      const code = e?.code ?? e?.error_code;
      if (code === 'OPERACION_APROBADA') {
        toast.error('No se puede eliminar una planilla aprobada');
      } else if (code === 'COSECHA_EN_VIAJE') {
        toast.error('Hay cosechas asignadas a un viaje. Desasocia las cosechas del viaje primero.');
      } else {
        toast.error(e?.message ?? 'Error al eliminar la planilla');
      }
      setEliminando(false);
      return;
    }
    toast.success('Planilla eliminada');
    setPlanillaAEliminar(null);
    setEliminando(false);
    cargarLista();
    cargarIndicadores();
  };

  // ── Helpers ────────────────────────────────────────────────────────────────
  const formatearFecha = (iso: string): string =>
    formatFecha(iso, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });


  const mapEstadoUI = (e: EstadoPlanilla): 'BORRADOR' | 'APROBADO' =>
    e === 'BORRADOR' ? 'BORRADOR' : 'APROBADO';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operaciones"
        description="Labores diarias, planillas de cosecha y jornales."
        actions={
          <>
            {hasPermiso('operaciones.aprobar') && (
              <Button variant="outline" onClick={() => setAprobarRangoAbierto(true)}>
                <Check className="h-4 w-4" strokeWidth={2} />
                Aprobar por rango
              </Button>
            )}
            {/* El histórico de antes del sistema entra por archivo, no tarjeta
                por tarjeta en el wizard (§13 API_OPERACIONES). */}
            {hasPermiso('operaciones.importar') && (
              <Button variant="outline" onClick={() => navigate('/operaciones/importar')}>
                <Upload className="h-4 w-4" strokeWidth={2} />
                Importar histórico
              </Button>
            )}
            <Button onClick={() => navigate('/operaciones/planilla/nueva')}>
              <Plus className="h-4 w-4" strokeWidth={2} />
              Nueva planilla del día
            </Button>
          </>
        }
      />
      {/* El período manda sobre los indicadores y sobre la lista de abajo:
          las dos leen el mismo rango de fechas. */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <h2>Indicadores</h2>
        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <SelectorPeriodo
            valor={periodoKPI}
            opciones={PERIODOS}
            onChange={setPeriodoKPI}
          />
          {(periodoKPI === 'mensual' || periodoKPI === 'quincenal') && (
            <SelectorMes valor={mesKPI} onChange={setMesKPI} />
          )}
          {periodoKPI === 'anual' && (
            <SelectorAnio valor={anioKPI} onChange={setAnioKPI} />
          )}
          {periodoKPI === 'quincenal' && (
            <Select value={String(quincenaKPI)}
              onValueChange={(v) => setQuincenaKPI(Number(v) as Quincena)}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1">Del 1 al 15</SelectItem>
                <SelectItem value="2">Del 16 al fin de mes</SelectItem>
              </SelectContent>
            </Select>
          )}
          {periodoKPI === 'personalizado' && (
            <div className="flex items-center gap-1.5">
              <Input type="date" aria-label="Fecha de inicio" className="w-[138px]"
                value={fechaInicioKPI} onChange={(e) => setFechaInicioKPI(e.target.value)} />
              <span className="text-xs text-muted-foreground">a</span>
              <Input type="date" aria-label="Fecha de fin" className="w-[138px]"
                value={fechaFinKPI} onChange={(e) => setFechaFinKPI(e.target.value)} />
            </div>
          )}
          <Button variant="ghost" size="sm" onClick={reiniciarPeriodo}
            title="Vuelve al mes en curso">
            <RotateCcw className="h-4 w-4" strokeWidth={2} />
            Reiniciar
          </Button>
        </div>
      </div>

      <StatStrip
        loading={cargandoIndicadores && !indicadores}
        items={[
          {
            label: 'Total',
            value: num(indicadores?.total_planillas ?? 0),
            note: 'planillas en el período',
          },
          {
            label: 'En borrador',
            value: num(indicadores?.planillas_borrador ?? 0),
            note: 'planillas pendientes',
          },
          {
            label: 'Aprobadas',
            value: num(indicadores?.planillas_aprobadas ?? 0),
            note: 'planillas completadas',
          },
        ]}
      />

      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <h2>Planillas recientes</h2>
            <p className="text-[15px] text-muted-foreground">
              Registro de operaciones diarias por predio y fecha.
            </p>
          </div>
          {prediosFiltro.length > 1 && (
            <Select value={predioLista || 'todos'}
              onValueChange={(v) => setPredioLista(v === 'todos' ? '' : v)}>
              <SelectTrigger className="w-full sm:w-56" aria-label="Filtrar por predio">
                <SelectValue placeholder="Todos los predios" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos los predios</SelectItem>
                {prediosFiltro.map((pr) => (
                  <SelectItem key={pr.id} value={String(pr.id)}>{pr.nombre}</SelectItem>
                ))}
                <SelectItem value="sin">Sin predio (históricas)</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>

        {cargandoLista ? (
          <Card className="gap-0">
            <TableSkeleton rows={6} columns={5} />
          </Card>
        ) : errorLista ? (
          <Card className="gap-0">
            <ErrorState
              title="No se pudieron cargar las planillas"
              description={errorLista}
              onRetry={() => void cargarLista()}
            />
          </Card>
        ) : planillas.length === 0 ? (
          <Card className="gap-0">
            <EmptyState
              title="No hay planillas en este período"
              description="Cambia el período arriba o crea la planilla del día para empezar a registrar jornales y cosecha."
              action={{
                label: 'Crear planilla del día',
                onClick: () => navigate('/operaciones/planilla/nueva'),
              }}
            />
          </Card>
        ) : (
          <Card className="gap-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-[13px] text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2.5 text-left font-semibold">Fecha</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Predio</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Estado</th>
                    <th className="hidden px-4 py-2.5 text-right font-semibold sm:table-cell">Colaboradores</th>
                    <th className="px-2 py-2.5"><span className="sr-only">Acciones</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {planillas.map((planilla) => (
                    <tr key={planilla.id} className="transition-colors hover:bg-muted/40">
                      <td className="px-5 py-3">
                        <Link
                          to={`/operaciones/planilla/${planilla.id}`}
                          className="font-semibold text-foreground hover:text-primary"
                        >
                          {formatearFecha(planilla.fecha)}
                        </Link>
                        {/* En celular no hay columna de colaboradores: la
                            cuenta baja aquí para no perderla. */}
                        <span className="block text-xs text-muted-foreground sm:hidden">
                          {num(planilla.colaboradores_count ?? 0)} colaboradores
                        </span>
                      </td>
                      {/* 2026-12-01: puede haber una planilla por predio el
                          mismo día, así que la fecha sola ya no dice cuál es.
                          "Sin predio" es una histórica que la migración no
                          pudo asignar. */}
                      <td className="px-4 py-3 text-muted-foreground">
                        {planilla.predio?.nombre ?? (
                          <span className="text-xs italic">Sin predio</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={mapEstadoUI(planilla.estado)} />
                      </td>
                      <td className="hidden px-4 py-3 text-right sm:table-cell">
                        {/* Desde el 2026-09-28 `colaboradores_count` ya
                            incluye a los colaboradores con ausencia y
                            deduplica: quien trabajó medio día y además tiene
                            novedad cuenta una sola vez. Sumarle
                            `ausencias_count` aquí lo contaba dos veces. */}
                        <span
                          className="inline-flex min-w-7 items-center justify-center rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary"
                          title={`${planilla.ausencias_count ?? 0} con novedad registrada`}
                        >
                          {num(planilla.colaboradores_count ?? 0)}
                        </span>
                      </td>
                      <td className="px-2 py-3">
                        <div className="flex items-center justify-end gap-0.5">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Ver planilla"
                            title="Ver planilla"
                            className="text-muted-foreground"
                            onClick={() => navigate(`/operaciones/planilla/${planilla.id}`)}
                          >
                            <Eye className="h-4 w-4" strokeWidth={2} />
                          </Button>
                          {planilla.estado === 'BORRADOR' && (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label="Editar planilla"
                              title="Editar planilla"
                              className="text-muted-foreground"
                              onClick={() => navigate(`/operaciones/planilla/editar/${planilla.id}`)}
                              disabled={aprobandoId === planilla.id}
                            >
                              <Pencil className="h-4 w-4" strokeWidth={2} />
                            </Button>
                          )}
                          {planilla.estado === 'BORRADOR' && (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label="Aprobar planilla"
                              title="Aprobar planilla"
                              className="text-muted-foreground hover:text-success"
                              onClick={() => aprobarPlanilla(planilla)}
                              disabled={aprobandoId === planilla.id}
                            >
                              {aprobandoId === planilla.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Check className="h-4 w-4" strokeWidth={2} />
                              )}
                            </Button>
                          )}
                          {/* §7.3 — Permiso aparte: `operaciones.aprobar` no
                              lo incluye. Sin él no se pinta el botón. */}
                          {planilla.estado === 'APROBADA' && hasPermiso('operaciones.desaprobar') && (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label="Devolver a borrador"
                              title="Devolver a borrador"
                              className="text-muted-foreground hover:text-warning"
                              onClick={() => setPlanillaADesaprobar(planilla)}
                            >
                              <RotateCcw className="h-4 w-4" strokeWidth={2} />
                            </Button>
                          )}
                          {/* Una planilla aprobada no se elimina, asi que el
                              boton no se pinta. Antes quedaba apagado y solo
                              ocupaba sitio en una fila que no lo admite. */}
                          {planilla.estado !== 'APROBADA' && (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label="Eliminar planilla"
                              title="Eliminar planilla"
                              className="text-muted-foreground hover:text-destructive"
                              onClick={() => setPlanillaAEliminar(planilla)}
                              disabled={aprobandoId === planilla.id}
                            >
                              <Trash2 className="h-4 w-4" strokeWidth={2} />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {metaLista && metaLista.last_page > 1 && (
              <div className="flex items-center justify-between gap-4 border-t border-border px-5 py-3">
                <p className="text-sm text-muted-foreground">
                  Página {metaLista.current_page} de {metaLista.last_page}
                </p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={cargandoLista || metaLista.current_page <= 1}
                    onClick={() => setPaginaLista((p) => p - 1)}
                  >
                    <ChevronLeft className="h-4 w-4" strokeWidth={2} />
                    Anteriores
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={cargandoLista || metaLista.current_page >= metaLista.last_page}
                    onClick={() => setPaginaLista((p) => p + 1)}
                  >
                    Siguientes
                    <ChevronRight className="h-4 w-4" strokeWidth={2} />
                  </Button>
                </div>
              </div>
            )}
          </Card>
        )}
      </div>

      <AlertDialog
        open={!!planillaAEliminar}
        onOpenChange={(o) => !o && setPlanillaAEliminar(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar planilla del día</AlertDialogTitle>
            <AlertDialogDescription>
              {/* Con una planilla por predio, "la planilla del día" puede ser
                  cualquiera de dos: hay que decir cuál se va a borrar. */}
              {planillaAEliminar
                ? `Se va a eliminar la planilla del ${formatearFecha(planillaAEliminar.fecha)}`
                  + `${planillaAEliminar.predio?.nombre ? ` en ${planillaAEliminar.predio.nombre}` : ''}. `
                : ''}
              Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={eliminando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={eliminarPlanilla}
              disabled={eliminando}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {eliminando ? 'Eliminando...' : 'Eliminar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirmación de aprobación; advierte cosecha en lotes sin precio. */}
      <AlertDialog
        open={!!confirmarAprobacion}
        onOpenChange={(o) => !o && setConfirmarAprobacion(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle
              className={
                confirmarAprobacion?.lotesSinPrecio.length
                  ? 'flex items-center gap-2 text-warning'
                  : undefined
              }
            >
              {confirmarAprobacion?.lotesSinPrecio.length ? (
                <>
                  <AlertCircle className="h-5 w-5" />
                  Hay cosecha sin precio
                </>
              ) : (
                <>
                  ¿Aprobar la planilla del{' '}
                  {confirmarAprobacion ? formatearFecha(confirmarAprobacion.planilla.fecha) : ''}?
                </>
              )}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                {confirmarAprobacion?.lotesSinPrecio.length ? (
                  <>
                    <p>
                      Estos lotes no tienen precio de cosecha configurado para el año de
                      la planilla. Si la apruebas así, su cosecha se pagará a $0 en la
                      nómina:
                    </p>
                    <p className="font-medium text-foreground">
                      {confirmarAprobacion.lotesSinPrecio.join(', ')}
                    </p>
                    <p>Configúralo en Configuración, Pagos y liquidaciones, Precios de labores.</p>
                  </>
                ) : (
                  <p>Una vez aprobada, sus labores y cosechas entran a la nómina y a los viajes.</p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                setConfirmarAprobacion(null);
                setPlanillaPendiente(null);
              }}
            >
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                const p = confirmarAprobacion?.planilla;
                setConfirmarAprobacion(null);
                if (p) await ejecutarAprobar(p);
              }}
              className={
                confirmarAprobacion?.lotesSinPrecio.length
                  ? 'bg-warning text-warning-foreground hover:bg-warning/90'
                  : undefined
              }
            >
              {confirmarAprobacion?.lotesSinPrecio.length ? 'Aprobar de todas formas' : 'Aprobar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bloqueo: planilla vacía. No permite aprobar hasta agregar al menos
          un jornal, cosecha, ausencia u hora extra. */}
      <AlertDialog open={alertaPlanillaVacia} onOpenChange={setAlertaPlanillaVacia}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-warning">
              <AlertCircle className="h-5 w-5" />
              La planilla está vacía
            </AlertDialogTitle>
            <AlertDialogDescription>
              No has registrado ninguna labor de palma, labor de finca,
              ausencia ni hora extra en esta planilla. Puedes editarla
              antes o aprobarla de todas formas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                setAlertaPlanillaVacia(false);
                setPlanillaPendiente(null);
              }}
            >
              Volver a editar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                setAlertaPlanillaVacia(false);
                if (planillaPendiente) {
                  await aprobarTrasAviso(planillaPendiente);
                }
              }}
              className="bg-warning text-warning-foreground hover:bg-warning/90"
            >
              Aprobar de todas formas
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bloqueo estricto: cobertura de personal (§7.1). No deja aprobar
          hasta que todos los colaboradores activos con contrato vigente y
          los operarios activos tengan actividad o novedad registrada. */}
      <AlertDialog
        open={!!coberturaFaltantes}
        onOpenChange={(o) => !o && setCoberturaFaltantes(null)}
      >
        <AlertDialogContent className="max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-warning">
              <AlertCircle className="h-5 w-5" />
              Faltan colaboradores por registrar
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  {(coberturaFaltantes?.colaboradores_faltantes.length ?? 0)}
                  {' '}colaborador(es) y{' '}
                  {(coberturaFaltantes?.operarios_faltantes.length ?? 0)}
                  {' '}operario(s) no registraron labor de palma, labor de
                  finca ni novedad en ninguna planilla de ese día
                  {planillaPendiente?.predio?.nombre
                    ? `, incluida la de ${planillaPendiente.predio.nombre}`
                    : ''}
                  . Puedes registrar su actividad antes o aprobar de todas
                  formas.
                </p>
                {(coberturaFaltantes?.colaboradores_faltantes.length ?? 0) > 0 && (
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <p className="text-xs font-semibold uppercase text-muted-foreground mb-1.5">
                      Colaboradores ({coberturaFaltantes!.colaboradores_faltantes.length})
                    </p>
                    <ul className="text-sm space-y-0.5 max-h-40 overflow-y-auto">
                      {sortByFirstName(coberturaFaltantes!.colaboradores_faltantes).map((c) => (
                        <li key={`col-${c.id}`}>
                          {c.nombre_completo}
                          <span className="text-xs text-muted-foreground ml-1">
                            · CC {c.documento}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {/* PR-P2 (2026-12-01) — Trabajaron ese día en la planilla
                    del otro predio. El backend ya los sacó de faltantes; se
                    listan para que nadie les registre una falta. */}
                {(coberturaFaltantes?.presentes_en_otra_planilla?.length ?? 0) > 0 && (
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <p className="text-xs font-semibold uppercase text-muted-foreground mb-1.5">
                      Trabajando en otro predio ({coberturaFaltantes!.presentes_en_otra_planilla!.length})
                    </p>
                    <ul className="text-sm space-y-0.5 max-h-40 overflow-y-auto">
                      {sortByFirstName(coberturaFaltantes!.presentes_en_otra_planilla!).map((c) => (
                        <li key={`otro-${c.id}`}>
                          {c.nombre_completo}
                          <span className="text-xs text-muted-foreground ml-1">
                            · {c.predio?.nombre ?? 'planilla sin predio'}
                          </span>
                          <Link
                            to={`/operaciones/planilla/${c.operacion_id}`}
                            className="ml-2 text-xs underline underline-offset-2"
                          >
                            ver planilla
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <OperariosFaltantes
                  operarios={coberturaFaltantes?.operarios_faltantes ?? []}
                />
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                setCoberturaFaltantes(null);
                setPlanillaPendiente(null);
              }}
            >
              Volver a editar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                setCoberturaFaltantes(null);
                if (planillaPendiente) {
                  await aprobarTrasAviso(planillaPendiente);
                }
              }}
              className="bg-warning text-warning-foreground hover:bg-warning/90"
            >
              Aprobar de todas formas
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AprobarRangoDialog
        abierto={aprobarRangoAbierto}
        onCerrar={() => setAprobarRangoAbierto(false)}
        onAprobado={() => { void cargarLista(); void cargarIndicadores(); }}
      />

      <RevertirEstadoDialog
        abierto={planillaADesaprobar !== null}
        onCerrar={() => setPlanillaADesaprobar(null)}
        titulo="Devolver la planilla a borrador"
        descripcion="Vuelve a ser editable en el wizard. Mientras siga en borrador, ese día no cuenta como día operado para la nómina."
        etiquetaAccion="Devolver a borrador"
        efectos={[
          'Las horas extra y ausencias aprobadas de la planilla vuelven a pendiente.',
          'El día deja de verse en dashboard, insights, ajuste de gajos y viajes.',
          'Al terminar las correcciones hay que volver a aprobarla.',
        ]}
        verificar={async () => (await reversionApi.planilla.verificar(planillaADesaprobar!.id)).data}
        confirmar={async (motivo) => {
          const res = await reversionApi.planilla.desaprobar(planillaADesaprobar!.id, motivo);
          toast.success(res.message ?? 'Planilla devuelta a borrador');
        }}
        onHecho={() => { void cargarLista(); void cargarIndicadores(); }}
      />
    </div>
  );
}