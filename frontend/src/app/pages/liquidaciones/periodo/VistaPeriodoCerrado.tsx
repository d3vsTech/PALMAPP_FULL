/**
 * Vista "Ver" de un período CERRADA. Diseño V.25: ficha del período,
 * soporte imprimible y un desprendible por colaborador en lugar de una
 * tabla plana.
 *
 * Conectado a API_LIQUIDACIONES §1.1 post-wizard: registro y anulación de
 * giros (§5), desprendible JSON y PDF por fila y PDF del período (§6), y
 * reapertura (§4.3). El PDF lo arma el backend con los datos congelados
 * al confirmar, así que aquí no se recalcula nada.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../../components/ui/button';
import { Badge } from '../../../components/ui/badge';
import { Label } from '../../../components/ui/label';
import { Textarea } from '../../../components/ui/textarea';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../../../components/ui/alert-dialog';
import {
  AlertTriangle, RotateCcw, Loader2, Download, Printer, Banknote, Check,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  liquidacionesApi,
  LiquidacionesErrorCodes,
  type DesprendibleLiquidacion,
  type LiquidacionFila,
  type LiquidacionPeriodoDetalle,
} from '../../../../api/liquidaciones';
import type { ApiError } from '../../../../api/client';
import { formatFecha } from '../../../utils/fecha';
import { comparePersonaByFirstName } from '../../../utils/personas';
import {
  fmtCOP, descargarBlob, nombrePdf, semestreLabel, TEXTOS_PERIODO, CAJA_AVISO, type TipoPeriodoDetalle,
} from './textos';
import { imprimirPdf } from '../../../lib/pdf/imprimirPdf';
import RegistrarPagoDialog, { type ObjetivoPago } from './RegistrarPagoDialog';
import DesprendibleFilaCard from './DesprendibleFilaCard';
import PageHeader from '../../../components/common/PageHeader';
import StatStrip from '../../../components/common/StatStrip';
import SeccionCard from '../../../components/liquidaciones/SeccionCard';
import DatoLista from '../../../components/liquidaciones/DatoLista';
import TotalResumen from '../../../components/liquidaciones/TotalResumen';

interface Props {
  periodo: LiquidacionPeriodoDetalle;
  tipo: TipoPeriodoDetalle;
  /** Recarga el período tras un giro, anulación o reapertura. */
  onReload: () => Promise<unknown>;
}

/**
 * Cuántos desprendibles se traen al entrar y de a cuántos a la vez.
 *
 * Los tres componentes de la base viven en el comprobante de cada fila y no
 * en el período, así que la tarjeta los muestra vacíos hasta que llegan. Se
 * precargan para no obligar a desplegar cada colaborador, pero es una
 * petición por fila: pasado el tope se vuelve al desglose bajo demanda, que
 * es lo que evita que un período de toda la finca tarde en abrir.
 */
const PRECARGA_MAX = 40;
const PRECARGA_TANDA = 4;

/** Trae los desprendibles de a pocos, sin tumbar al backend ni bloquear la vista. */
async function precargarDesprendibles(
  ids: number[],
  guardar: (id: number, detalle: DesprendibleLiquidacion) => void,
  sigueVivo: () => boolean,
) {
  for (let i = 0; i < ids.length; i += PRECARGA_TANDA) {
    if (!sigueVivo()) return;
    const tanda = ids.slice(i, i + PRECARGA_TANDA);
    const traidos = await Promise.all(
      // El que falle se queda sin precargar y nada más: la tarjeta sigue
      // mostrando "Se detalla al abrir el desglose" y al abrirla se reintenta
      // con su propio aviso de error.
      tanda.map((id) => liquidacionesApi.desprendible(id).then((r) => r.data, () => null)),
    );
    if (!sigueVivo()) return;
    traidos.forEach((detalle, j) => { if (detalle) guardar(tanda[j], detalle); });
  }
}

/** Estado de giro del período: completo, parcial o solo liquidado. */
function EstadoPeriodoBadge({ estado, completo }: { estado: string; completo: string }) {
  if (estado === 'PARCIAL') return <Badge variant="warning">Giro parcial</Badge>;
  return (
    <Badge variant="success">
      <Check strokeWidth={2.5} />
      {estado === 'COMPLETO' ? completo : 'Liquidado'}
    </Badge>
  );
}

/** Subtítulo del encabezado: lo que distingue al período según el tipo. */
function subtituloCerrado(tipo: TipoPeriodoDetalle, periodo: LiquidacionPeriodoDetalle, fondos: string, tasa: number): string {
  if (tipo === 'PRIMA') return `${semestreLabel(periodo.semestre) || 'Semestre'} · Prima de servicios (art. 306 CST)`;
  if (tipo === 'INTERESES_CESANTIAS') return `Intereses sobre cesantías · Tasa: ${tasa} % anual (Ley 52 de 1975)`;
  return `Liquidación de cesantías · Fondos: ${fondos || '—'}`;
}

export default function VistaPeriodoCerrado({ periodo, tipo, onReload }: Props) {
  const txt = TEXTOS_PERIODO[tipo];
  const esCesantias = tipo === 'CESANTIAS';
  const esPrima = tipo === 'PRIMA';
  // Por primer nombre, el orden de todo el sistema.
  const filas = [...(periodo.filas ?? [])]
    .sort((a, b) => comparePersonaByFirstName(a.empleado, b.empleado));
  const pendientes = filas.filter(f => f.estado_pago === 'PENDIENTE');

  const [objetivoPago, setObjetivoPago] = useState<ObjetivoPago | null>(null);
  const [aAnular, setAAnular] = useState<LiquidacionFila | null>(null);
  const [anulando, setAnulando] = useState(false);
  const [descargandoFila, setDescargandoFila] = useState<number | null>(null);
  const [descargandoPeriodo, setDescargandoPeriodo] = useState(false);

  // Desglose legal por fila: se pide una vez al desplegar y se cachea.
  const [detalles, setDetalles] = useState<Record<number, DesprendibleLiquidacion>>({});
  const [cargandoDetalle, setCargandoDetalle] = useState<number | null>(null);
  const [expandidas, setExpandidas] = useState<number[]>([]);

  const [reabrirOpen, setReabrirOpen] = useState(false);
  const [motivoReabrir, setMotivoReabrir] = useState('');
  const [reabriendo, setReabriendo] = useState(false);

  // Reabrir solo aplica sin giros registrados (§1.1); con giros el backend
  // responde 409 LIQUIDACION_CON_PAGOS, así que se deshabilita de una.
  const reabrirDeshabilitado = periodo.estado_pago !== 'PENDIENTE';

  // Ficha del período: fondos usados y fecha del último giro.
  const fondos = Array.from(
    new Set(filas.map(f => f.empleado.fondo_cesantias).filter((x): x is string => !!x)),
  ).join(', ');
  const tasa = filas.find(f => f.tasa_aplicada != null)?.tasa_aplicada ?? 12;
  const ultimoGiro = filas
    .map(f => f.fecha_pago)
    .filter((x): x is string => !!x)
    .sort()
    .pop();

  const idsLiquidadas = filas.filter(f => f.estado === 'LIQUIDADO').map(f => f.id).join(',');

  useEffect(() => {
    const ids = idsLiquidadas ? idsLiquidadas.split(',').map(Number) : [];
    if (ids.length === 0 || ids.length > PRECARGA_MAX) return;
    let vivo = true;
    void precargarDesprendibles(
      ids,
      (id, detalle) => setDetalles(prev => (prev[id] ? prev : { ...prev, [id]: detalle })),
      () => vivo,
    );
    return () => { vivo = false; };
  }, [idsLiquidadas]);

  const toggleDetalle = async (fila: LiquidacionFila) => {
    if (expandidas.includes(fila.id)) {
      setExpandidas(prev => prev.filter(x => x !== fila.id));
      return;
    }
    setExpandidas(prev => [...prev, fila.id]);
    if (detalles[fila.id]) return;
    setCargandoDetalle(fila.id);
    try {
      const res = await liquidacionesApi.desprendible(fila.id);
      setDetalles(prev => ({ ...prev, [fila.id]: res.data }));
    } catch (err) {
      const e = err as ApiError;
      toast.error(e.message ?? 'No se pudo cargar el desglose');
      setExpandidas(prev => prev.filter(x => x !== fila.id));
    } finally {
      setCargandoDetalle(null);
    }
  };

  const anularPago = async () => {
    if (!aAnular) return;
    setAnulando(true);
    try {
      const res = await liquidacionesApi.anularPago(aAnular.id);
      toast.success(res.message ?? 'Giro anulado: la fila vuelve a pendiente');
      setAAnular(null);
      await onReload();
    } catch (err) {
      const e = err as ApiError;
      if (e.code === LiquidacionesErrorCodes.LIQUIDACION_PAGO_NO_REGISTRADO) {
        toast.error('Esta fila no tiene un giro registrado');
      } else {
        toast.error(e.message ?? 'No se pudo anular el giro');
      }
    } finally {
      setAnulando(false);
    }
  };

  const descargarDesprendibleFila = async (fila: LiquidacionFila) => {
    setDescargandoFila(fila.id);
    try {
      const blob = await liquidacionesApi.desprendiblePdf(fila.id);
      descargarBlob(blob, nombrePdf(tipo, { documento: fila.empleado.documento }, periodo.anio, periodo.semestre));
    } catch (err) {
      const e = err as ApiError;
      toast.error(e.message ?? 'No se pudo descargar el desprendible');
    } finally {
      setDescargandoFila(null);
    }
  };

  /**
   * El soporte del período, para guardar o para imprimir. Es el mismo archivo
   * en los dos casos: imprimir el HTML de la pantalla sacaba el menú y los
   * botones en vez del documento.
   */
  const pedirPdfPeriodo = async (accion: 'descargar' | 'imprimir') => {
    setDescargandoPeriodo(true);
    try {
      const blob = await liquidacionesApi.desprendiblesPeriodoPdf(periodo.id);
      if (accion === 'imprimir') {
        imprimirPdf(blob);
        return;
      }
      descargarBlob(blob, nombrePdf(tipo, { periodoId: periodo.id }, periodo.anio, periodo.semestre));
      toast.success('Soporte descargado correctamente');
    } catch (err) {
      const e = err as ApiError;
      toast.error(e.message ?? 'No se pudo obtener el soporte del período');
    } finally {
      setDescargandoPeriodo(false);
    }
  };

  const reabrir = async () => {
    if (motivoReabrir.trim().length < 5) {
      toast.error('Escribe el motivo de la reapertura (mínimo 5 caracteres)');
      return;
    }
    setReabriendo(true);
    try {
      const res = await liquidacionesApi.reabrir(periodo.id, motivoReabrir.trim());
      toast.success(res.message ?? 'Período reabierto');
      setReabrirOpen(false);
      setMotivoReabrir('');
      await onReload();
    } catch (err) {
      const e = err as ApiError;
      if (e.code === LiquidacionesErrorCodes.LIQUIDACION_CON_PAGOS) {
        toast.error('No se puede reabrir: hay filas ya giradas. Anula los giros primero.');
      } else if (e.code === LiquidacionesErrorCodes.LIQUIDACION_PERIODO_REFERENCIADO) {
        toast.error('Un período de intereses cerrado usa estas cesantías como base. Reabre primero los intereses.');
      } else {
        toast.error(e.message ?? 'No se pudo reabrir el período');
      }
    } finally {
      setReabriendo(false);
    }
  };

  // Prima: "jul – dic 2026", como el dato Período del desprendible del diseño.
  const periodoDesprendible = esPrima
    ? `${formatFecha(periodo.fecha_inicio, { month: 'short' })} – ${formatFecha(periodo.fecha_fin, { month: 'short', year: 'numeric' })}`
    : String(periodo.anio);

  return (
    <div className="space-y-6 print:space-y-3">
      <PageHeader
        title={periodo.descripcion}
        description={
          <>
            {subtituloCerrado(tipo, periodo, fondos, tasa)} · Cerrada el {periodo.cerrado_at ? formatFecha(periodo.cerrado_at) : '—'}
            {periodo.cerrado_por ? ` por ${periodo.cerrado_por.name}` : ''}
          </>
        }
        backTo={txt.rutaTab}
        actions={
          <>
            {periodo.vencida && (
              <Badge variant="destructive">
                <AlertTriangle strokeWidth={2.5} />
                Vencida
              </Badge>
            )}
            <EstadoPeriodoBadge estado={periodo.estado_pago} completo={txt.badgeCompleto} />
            <Button
              variant="outline"
              onClick={() => void pedirPdfPeriodo('imprimir')}
              disabled={descargandoPeriodo}
              className="print:hidden"
            >
              <Printer strokeWidth={2} />
              Imprimir
            </Button>
            <Button
              variant={pendientes.length > 0 ? 'outline' : 'default'}
              onClick={() => void pedirPdfPeriodo('descargar')}
              disabled={descargandoPeriodo}
              className="print:hidden"
            >
              {descargandoPeriodo ? <Loader2 className="animate-spin" /> : <Download strokeWidth={2} />}
              Descargar soporte PDF
            </Button>
            <Button
              variant="outline"
              onClick={() => setReabrirOpen(true)}
              disabled={reabrirDeshabilitado}
              title={reabrirDeshabilitado ? 'No se puede reabrir con giros registrados: anúlalos primero' : undefined}
              className="print:hidden"
            >
              <RotateCcw strokeWidth={2} />
              Reabrir
            </Button>
            {pendientes.length > 0 && (
              <Button onClick={() => setObjetivoPago({ fila: null, pendientes: pendientes.length })} className="print:hidden">
                <Banknote strokeWidth={2} />
                {txt.girarTodos}
              </Button>
            )}
          </>
        }
      />

      <SeccionCard title="Período">
        <DatoLista
          className="lg:grid-cols-4"
          items={[
            { label: 'Período', value: `${formatFecha(periodo.fecha_inicio)} – ${formatFecha(periodo.fecha_fin)}` },
            {
              label: esCesantias ? 'Fondos' : esPrima ? 'Semestre' : 'Tasa',
              value: esCesantias
                ? (fondos || '—')
                : esPrima
                  ? (semestreLabel(periodo.semestre) ? `${semestreLabel(periodo.semestre)} ${periodo.anio}` : '—')
                  : `${tasa} % anual (fija por ley)`,
            },
            {
              label: 'Fecha límite',
              value: (
                <span
                  className={periodo.vencida ? 'text-destructive' : undefined}
                  title={`Fecha legal: ${formatFecha(periodo.fecha_limite_legal)}. Operativa: último día hábil.`}
                >
                  {formatFecha(periodo.fecha_limite_operativa)}
                </span>
              ),
            },
            {
              label: txt.giradoEnLabel,
              value: ultimoGiro ? formatFecha(ultimoGiro) : <span className="text-muted-foreground">Sin giros</span>,
            },
          ]}
        />
      </SeccionCard>

      <StatStrip
        items={[
          { label: 'Total liquidado', value: fmtCOP(periodo.totales.liquidado) },
          { label: txt.giradoLabel, value: fmtCOP(periodo.totales.consignado) },
          { label: txt.pendienteGiroLabel, value: fmtCOP(periodo.totales.pendiente) },
        ]}
      />

      {periodo.advertencias_globales.length > 0 && (
        <div className="space-y-2">
          {periodo.advertencias_globales.map((a, i) => (
            <div key={i} className={CAJA_AVISO}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
              <p>{a.mensaje ?? a.code}</p>
            </div>
          ))}
        </div>
      )}

      {/* Desprendibles por colaborador */}
      <div className="space-y-4">
        <div className="space-y-1">
          <h2>Detalle por colaborador</h2>
          <p className="text-sm text-muted-foreground">
            {filas.length} colaborador{filas.length !== 1 ? 'es' : ''} liquidado{filas.length !== 1 ? 's' : ''}
          </p>
        </div>
        {filas.map((fila) => (
          <DesprendibleFilaCard
            key={fila.id}
            fila={fila}
            tipo={tipo}
            anio={periodo.anio}
            semestre={periodo.semestre}
            periodoLabel={periodoDesprendible}
            detalle={detalles[fila.id]}
            cargandoDetalle={cargandoDetalle === fila.id}
            expandido={expandidas.includes(fila.id)}
            onToggleDetalle={() => toggleDetalle(fila)}
            descargandoPdf={descargandoFila === fila.id}
            onDescargarPdf={() => descargarDesprendibleFila(fila)}
            onRegistrarGiro={() => setObjetivoPago({ fila, pendientes: 1 })}
            onAnularGiro={() => setAAnular(fila)}
          />
        ))}
      </div>

      <TotalResumen
        conteoLabel="Total colaboradores"
        conteo={filas.length}
        totalLabel={periodo.estado_pago === 'COMPLETO' ? txt.totalGiradoLabel : txt.totalLiquidadoLabel}
        total={fmtCOP(periodo.totales.liquidado)}
      />

      {/* Registrar giro (fila o todos) */}
      <RegistrarPagoDialog
        periodoId={periodo.id}
        tipo={tipo}
        objetivo={objetivoPago}
        onClose={() => setObjetivoPago(null)}
        onRegistrado={() => { onReload(); }}
      />

      {/* Anular giro */}
      <AlertDialog open={aAnular != null} onOpenChange={(open) => !open && !anulando && setAAnular(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Anular el giro de {aAnular?.empleado.nombre_completo}?</AlertDialogTitle>
            <AlertDialogDescription>
              La fila vuelve a pendiente y se limpian fecha, método, referencia y fondo. El valor liquidado no cambia. Queda en auditoría.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={anulando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={anularPago}
              disabled={anulando}
              className="bg-destructive hover:bg-destructive/90"
            >
              {anulando && <Loader2 className="h-4 w-4 animate-spin" />}
              Anular giro
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Reabrir */}
      <AlertDialog open={reabrirOpen} onOpenChange={(open) => !open && !reabriendo && setReabrirOpen(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Reabrir "{periodo.descripcion}"?</AlertDialogTitle>
            <AlertDialogDescription>
              Las filas vuelven a pendiente y podrás recalcular. Solo es posible si nada se ha girado{esCesantias ? ' y ningún período de intereses cerrado depende de este' : ''}. El motivo queda en auditoría.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="motivoReabrir">Motivo <span className="text-destructive">*</span></Label>
            <Textarea
              id="motivoReabrir"
              rows={3}
              value={motivoReabrir}
              onChange={(e) => setMotivoReabrir(e.target.value)}
              placeholder="Ej: faltó una nómina por cerrar"
              className="resize-none"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={reabriendo}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={reabrir} disabled={reabriendo}>
              {reabriendo && <Loader2 className="h-4 w-4 animate-spin" />}
              Reabrir período
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
