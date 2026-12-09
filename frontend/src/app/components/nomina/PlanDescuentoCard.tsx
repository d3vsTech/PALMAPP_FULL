/**
 * Plan de descuento del préstamo: reprogramar el saldo (doc §3).
 *
 * Hasta el 2026-12-07 una sola cuota aplicada congelaba el préstamo. Ahora lo
 * ya abonado queda intacto y lo que falta se reparte de nuevo: cuántas cuotas,
 * desde qué período, con qué frecuencia y sobre qué valor total.
 *
 * El botón "Ver cómo queda" manda la misma llamada con `simular: true`, así
 * que la cuota y el número de cuotas los calcula el backend y la pantalla no
 * repite la fórmula.
 *
 * No se pinta cuando `editable.plan` es `false` o no quedan cuotas pendientes:
 * ahí el préstamo ya está pagado o cancelado.
 */
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Eye, Loader2, Save } from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../ui/select';
import { formatThousands, parseCOP } from '../lib/format';
import { FilaMonto, SegmentedTabs, recortarAlTope } from './piezas';
import {
  prestamosApi,
  PrestamoErrorCodes,
  MAX_MESES_PRESTAMO,
  maxCuotasPrestamo,
  type EditarPrestamoPayload,
  type FrecuenciaPrestamo,
  type OpcionesPrestamo,
  type Prestamo,
  type ReprogramacionPrestamo,
} from '../../../api/prestamos';
import type { ApiError } from '../../../api/client';

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
const ANIO_ACTUAL = new Date().getFullYear();

const QUINCENAS_FALLBACK = [
  { quincena: 1, dia_inicio: 1, dia_fin: 15, etiqueta: '1ª quincena (1–15)' },
  { quincena: 2, dia_inicio: 16, dia_fin: 31, etiqueta: '2ª quincena (16–31)' },
];

interface Props {
  prestamo: Prestamo;
  /** Se llama tras guardar, para recargar el detalle y su calendario. */
  onGuardado: () => void;
}

function toNumber(v: string | number | null | undefined): number {
  if (v == null) return 0;
  if (typeof v === 'number') return v;
  return parseFloat(v) || 0;
}

const cop = (v: string | number | null | undefined): string =>
  `$${Math.round(toNumber(v)).toLocaleString('es-CO')}`;

export function PlanDescuentoCard({ prestamo, onGuardado }: Props) {
  const plan = prestamo.plan_pendiente;
  const puede = prestamo.editable?.plan === true && !!plan;

  const [opciones, setOpciones] = useState<OpcionesPrestamo | null>(null);
  const [valorTotal, setValorTotal] = useState('');
  const [frecuencia, setFrecuencia] = useState<FrecuenciaPrestamo>(prestamo.frecuencia);
  const [numCuotas, setNumCuotas] = useState('');
  const [anio, setAnio] = useState('');
  const [mes, setMes] = useState('');
  const [quincena, setQuincena] = useState('');
  const [preview, setPreview] = useState<ReprogramacionPrestamo | null>(null);
  const [simulando, setSimulando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  // Los valores de arranque son el plan que hoy está vigente, para que
  // reenviar el formulario sin tocarlo no cambie nada.
  useEffect(() => {
    setValorTotal(String(Math.round(toNumber(prestamo.valor_total))));
    setFrecuencia(prestamo.frecuencia);
    setPreview(null);
    if (!plan) return;
    setNumCuotas(String(plan.num_cuotas));
    setAnio(String(plan.inicio_anio));
    setMes(String(plan.inicio_mes));
    setQuincena(plan.inicio_quincena ? String(plan.inicio_quincena) : '');
  }, [prestamo.id, prestamo.valor_total, prestamo.frecuencia, plan]);

  useEffect(() => {
    if (!puede) return;
    prestamosApi
      .opciones()
      .then((res) => setOpciones(res.data))
      .catch(() => toast.error('No se pudieron cargar las frecuencias disponibles'));
  }, [puede]);

  const permitidas: FrecuenciaPrestamo[] = opciones?.frecuencias_permitidas?.length
    ? opciones.frecuencias_permitidas
    : [prestamo.frecuencia];
  const opcionesFrecuencia = permitidas.map((f) => ({
    value: f,
    label: f === 'QUINCENAL' ? 'Quincenal' : 'Mensual',
  }));
  const quincenas = opciones?.quincenas?.length ? opciones.quincenas : QUINCENAS_FALLBACK;
  /** 120 quincenas o 60 meses: los mismos cinco años en las dos frecuencias. */
  const tope = maxCuotasPrestamo(frecuencia);
  const unidadPlural = frecuencia === 'QUINCENAL' ? 'quincenas' : 'meses';
  const aniosDisponibles = Array.from(
    new Set([plan?.inicio_anio ?? ANIO_ACTUAL, ANIO_ACTUAL, ANIO_ACTUAL + 1]),
  ).sort((a, b) => a - b);

  /** null si falta algo: el mensaje ya salió por toast. */
  const armarPayload = (simular: boolean): EditarPrestamoPayload | null => {
    const total = parseFloat(valorTotal) || 0;
    const cuotas = parseInt(numCuotas) || 0;
    if (total <= 0) { toast.error('El valor del préstamo debe ser mayor a cero'); return null; }
    if (cuotas < 1) { toast.error('El número de cuotas debe ser mayor a cero'); return null; }
    if (cuotas > tope) {
      toast.error(
        `El descuento no puede pasar de ${MAX_MESES_PRESTAMO} meses: máximo ${tope} ${unidadPlural}`,
      );
      return null;
    }
    if (frecuencia === 'QUINCENAL' && !quincena) {
      toast.error('Selecciona la quincena de inicio');
      return null;
    }
    return {
      valor_total: total,
      frecuencia,
      plan_pendiente: {
        num_cuotas: cuotas,
        inicio_anio: parseInt(anio),
        inicio_mes: parseInt(mes),
        inicio_quincena: frecuencia === 'QUINCENAL' ? parseInt(quincena) : null,
      },
      simular,
    };
  };

  const mostrarError = (err: unknown) => {
    const e = err as ApiError & { abonado?: number | string; permitidas?: string[] };
    if (e.code === PrestamoErrorCodes.PRESTAMO_VALOR_MENOR_QUE_ABONADO) {
      return toast.error('El valor del préstamo no puede ser menor a lo ya abonado', {
        description: e.abonado ? `Ya se descontaron ${cop(e.abonado)}.` : undefined,
      });
    }
    if (e.code === PrestamoErrorCodes.PRESTAMO_NO_VIGENTE) {
      return toast.error('Este préstamo ya no está vigente', {
        description: 'Solo se puede reprogramar el saldo de un préstamo vigente.',
      });
    }
    if (e.code === PrestamoErrorCodes.PRESTAMO_FRECUENCIA_NO_PERMITIDA) {
      return toast.error('Esta finca no admite esa frecuencia de descuento');
    }
    toast.error(e.message ?? 'No se pudo reprogramar el saldo');
  };

  const enviar = async (simular: boolean) => {
    const payload = armarPayload(simular);
    if (!payload) return;
    const marcar = simular ? setSimulando : setGuardando;
    marcar(true);
    try {
      const res = await prestamosApi.editar(prestamo.id, payload);
      const resultado = res.reprogramacion ?? res.data.reprogramacion ?? null;
      setPreview(resultado);
      if (simular) return;
      toast.success('Saldo reprogramado');
      onGuardado();
    } catch (err) {
      mostrarError(err);
    } finally {
      marcar(false);
    }
  };

  if (!puede || !plan) return null;

  const abonado = toNumber(prestamo.valor_total) - toNumber(prestamo.saldo_pendiente);
  const atrasadas = preview?.cuotas_que_nacen_atrasadas ?? 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Plan de descuento</CardTitle>
        <CardDescription>
          Las cuotas ya descontadas no se tocan. El saldo se reparte otra vez según lo que
          pongas aquí.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-2 rounded-lg bg-muted/60 p-4 sm:grid-cols-2">
          <FilaMonto label={`Abonado · ${prestamo.cuotas_pagadas} cuota${prestamo.cuotas_pagadas === 1 ? '' : 's'}`} value={cop(abonado)} />
          <FilaMonto label="Saldo por descontar" value={cop(plan.saldo_pendiente)} strong />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="plan-valor">Valor del préstamo</Label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
              <Input
                id="plan-valor"
                inputMode="numeric"
                value={formatThousands(valorTotal)}
                onChange={(e) => { setValorTotal(parseCOP(e.target.value)); setPreview(null); }}
                className="pl-7"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Tiene que ser mayor a lo ya abonado.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="plan-cuotas">
              Cuotas en las que se reparte el saldo
            </Label>
            <Input
              id="plan-cuotas"
              inputMode="numeric"
              value={numCuotas}
              onChange={(e) => { setNumCuotas(recortarAlTope(e.target.value, tope)); setPreview(null); }}
              placeholder="Ej: 6"
            />
            <p className="text-xs text-muted-foreground">
              Máximo {tope} {unidadPlural}, que son {MAX_MESES_PRESTAMO} meses.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <Label>Frecuencia de descuento</Label>
          <div className={opcionesFrecuencia.length <= 1 ? 'pointer-events-none' : undefined}>
            <SegmentedTabs
              value={frecuencia}
              onChange={(f) => {
                setFrecuencia(f);
                setQuincena(f === 'QUINCENAL' ? (quincena || '1') : '');
                setPreview(null);
              }}
              options={opcionesFrecuencia}
            />
          </div>
          {frecuencia === 'MENSUAL' && opciones?.quincena_descuento_mensual && (
            <p className="text-xs text-muted-foreground">
              Se descuenta en la {opciones.quincena_descuento_mensual}ª quincena de cada mes.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="plan-anio">Desde el año</Label>
            <Select value={anio} onValueChange={(v) => { setAnio(v); setPreview(null); }}>
              <SelectTrigger id="plan-anio"><SelectValue /></SelectTrigger>
              <SelectContent>
                {aniosDisponibles.map((a) => (
                  <SelectItem key={a} value={String(a)}>{a}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="plan-mes">Mes</Label>
            <Select value={mes} onValueChange={(v) => { setMes(v); setPreview(null); }}>
              <SelectTrigger id="plan-mes"><SelectValue /></SelectTrigger>
              <SelectContent>
                {MESES.map((m, i) => (
                  <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {frecuencia === 'QUINCENAL' && (
            <div className="space-y-2">
              <Label htmlFor="plan-quincena">Quincena</Label>
              <Select value={quincena} onValueChange={(v) => { setQuincena(v); setPreview(null); }}>
                <SelectTrigger id="plan-quincena"><SelectValue placeholder="Elegir" /></SelectTrigger>
                <SelectContent>
                  {quincenas.map((q) => (
                    <SelectItem key={q.quincena} value={String(q.quincena)}>{q.etiqueta}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {preview && (
          <div className="space-y-2 rounded-lg border border-border bg-card px-4 py-3">
            <p className="text-sm font-semibold text-foreground">Así quedaría</p>
            <FilaMonto label="Cuotas ya aplicadas" value={String(preview.cuotas_aplicadas)} />
            <FilaMonto label="Cuotas nuevas" value={String(preview.cuotas_nuevas)} />
            <FilaMonto label="Saldo a repartir" value={cop(preview.saldo)} />
            <FilaMonto label="Valor de cada cuota" value={cop(preview.cuota_valor)} strong />
            <p className="text-xs text-muted-foreground">
              La última cuota absorbe el residuo del redondeo.
            </p>
          </div>
        )}

        {atrasadas > 0 && (
          <div className="flex gap-2 rounded-lg bg-warning-soft p-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" strokeWidth={2} />
            <p className="text-sm text-foreground">
              El período de inicio ya pasó, así que{' '}
              <strong>{atrasadas} cuota{atrasadas === 1 ? '' : 's'}</strong> se propondrán todas
              juntas en la próxima liquidación del colaborador.
            </p>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
          <Button
            variant="outline"
            onClick={() => void enviar(true)}
            disabled={simulando || guardando}
          >
            {simulando ? <Loader2 className="animate-spin" strokeWidth={2} /> : <Eye strokeWidth={2} />}
            Ver cómo queda
          </Button>
          <Button onClick={() => void enviar(false)} disabled={simulando || guardando}>
            {guardando ? <Loader2 className="animate-spin" strokeWidth={2} /> : <Save strokeWidth={2} />}
            Guardar plan
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
