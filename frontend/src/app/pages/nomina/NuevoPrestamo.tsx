/**
 * Crear Nuevo Préstamo — conectado a `prestamosApi.crear` (doc API_NOMINA.md §15).
 *
 * Diseño portado de V.18 conservando las conexiones:
 *  - La frecuencia es del préstamo (2026-12-07): las opciones salen de
 *    `GET /prestamos/opciones`, no de `tipo_pago_nomina`. Una finca quincenal
 *    admite préstamos quincenales y mensuales; una mensual, solo mensuales.
 *  - Cuota se calcula en cliente para preview; backend recalcula al guardar.
 *  - Observaciones opcionales, se guardan en el backend.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { sortByFirstName } from '../../utils/personas';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import PageHeader from '../../components/common/PageHeader';
import { Eyebrow, SegmentedTabs, recortarAlTope } from '../../components/nomina/piezas';
import { Card, CardContent, CardDescription, CardHeader } from '../../components/ui/card';
import Avatar from '../../components/common/Avatar';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../../components/ui/select';
import { Save, Search, X, Loader2, AlertTriangle, Info } from 'lucide-react';
import { colaboradoresApi } from '../../../api/colaboradores';
import type { ColaboradorSelectItem } from '../../../api/colaboradores';
import { prestamosApi, PrestamoErrorCodes } from '../../../api/prestamos';
import { MAX_MESES_PRESTAMO, maxCuotasPrestamo } from '../../../api/prestamos';
import type {
  EstadoColaPrestamos, FrecuenciaPrestamo, OpcionesPrestamo,
} from '../../../api/prestamos';
import type { ApiError } from '../../../api/client';
import { formatThousands, parseCOP } from '../../components/lib/format';
import { formatFecha } from '../../utils/fecha';

import { enFrase } from '../../lib/texto';
const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
const ANIO_ACTUAL = new Date().getFullYear();
const ANIOS = [ANIO_ACTUAL, ANIO_ACTUAL + 1];

function labelQuincena(anio: number, mes: number, quincena: 1 | 2) {
  return `${MESES[mes - 1]} ${anio} · ${quincena === 1 ? '1ª quincena' : '2ª quincena'}`;
}

/**
 * Calcula la quincena final dado un inicio (quincena) y un número de cuotas
 * (todas las cuotas son consecutivas: q1 → q2 → q1 mes+1 → …).
 */
function calcularQuincenaFin(anio: number, mes: number, q: 1 | 2, numQuincenas: number) {
  let y = anio, m = mes, cur: 1 | 2 = q;
  for (let i = 1; i < numQuincenas; i++) {
    if (cur === 1) { cur = 2; }
    else { cur = 1; m++; if (m > 12) { m = 1; y++; } }
  }
  return { anio: y, mes: m, quincena: cur };
}

/**
 * Calcula el mes final para descuentos mensuales.
 */
function calcularMesFin(anio: number, mes: number, numMeses: number) {
  let y = anio, m = mes;
  for (let i = 1; i < numMeses; i++) {
    m++; if (m > 12) { m = 1; y++; }
  }
  return { anio: y, mes: m };
}

export default function NuevoPrestamo() {
  const navigate = useNavigate();
  const searchRef = useRef<HTMLDivElement>(null);

  // ── Colaborador ────────────────────────────────────────────────────────
  const [colaboradores, setColaboradores] = useState<ColaboradorSelectItem[]>([]);
  const [busquedaColaborador, setBusquedaColaborador] = useState('');
  const [mostrarSugerencias, setMostrarSugerencias] = useState(false);
  const [empleadoId, setEmpleadoId] = useState<number | null>(null);
  const [empleadoSeleccionado, setEmpleadoSeleccionado] = useState<ColaboradorSelectItem | null>(null);
  /**
   * Los préstamos que el colaborador ya tiene vigentes (API_PRESTAMOS §13.1).
   *
   * Solo para avisar: el modo de descuento no se puede cambiar desde aquí
   * porque el préstamo nuevo todavía no existe, y con uno solo vigente el
   * `PUT` respondería 422. Se configura después, en el detalle.
   */
  const [cola, setCola] = useState<EstadoColaPrestamos | null>(null);

  // ── Campos ─────────────────────────────────────────────────────────────
  const [concepto, setConcepto] = useState('');
  const [valorTotal, setValorTotal] = useState('');
  const [numCuotas, setNumCuotas] = useState('');
  const [cuotaManual, setCuotaManual] = useState('');
  const [inicioAnio, setInicioAnio] = useState<number>(ANIO_ACTUAL);
  const [inicioMes, setInicioMes] = useState<number>(new Date().getMonth() + 1);
  const [inicioQuincena, setInicioQuincena] = useState<1 | 2 | null>(1);
  const [observaciones, setObservaciones] = useState('');

  /**
   * Qué frecuencias puede ofrecer el selector y con qué días vienen las
   * quincenas del tenant. Mientras no llegue, el formulario se comporta como
   * quincenal, que es el caso común.
   */
  const [opciones, setOpciones] = useState<OpcionesPrestamo | null>(null);
  const [frecuencia, setFrecuencia] = useState<FrecuenciaPrestamo>('QUINCENAL');
  const [guardando, setGuardando] = useState(false);

  // ── Cargar catálogos ───────────────────────────────────────────────────
  useEffect(() => {
    colaboradoresApi
      .selectListado()
      .then((res) => setColaboradores(res.data ?? []))
      .catch(() => toast.error('No se pudieron cargar los colaboradores'));
    prestamosApi
      .opciones()
      .then((res) => {
        setOpciones(res.data);
        setFrecuencia(res.data.frecuencia_por_defecto);
        if (res.data.frecuencia_por_defecto === 'MENSUAL') setInicioQuincena(null);
      })
      .catch(() => toast.error('No se pudieron cargar las opciones de descuento'));
  }, []);

  /*
   * El aviso de préstamos simultáneos: qué le pasará a este préstamo según lo
   * que el colaborador ya tiene. Falla en silencio: es informativo y no debe
   * estorbar el registro.
   */
  useEffect(() => {
    if (!empleadoId) { setCola(null); return; }
    let vivo = true;
    prestamosApi
      .modoDescuento(empleadoId)
      .then((res) => { if (vivo) setCola(res.data); })
      .catch(() => { if (vivo) setCola(null); });
    return () => { vivo = false; };
  }, [empleadoId]);

  useEffect(() => {
    const fn = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setMostrarSugerencias(false);
      }
    };
    document.addEventListener('mousedown', fn);
    return () => document.removeEventListener('mousedown', fn);
  }, []);

  /**
   * Qué le va a pasar a este préstamo según los que el colaborador ya tiene
   * (API_PRESTAMOS §13).
   *
   * En SECUENCIAL el backend lo manda al final de la cola y le reescribe las
   * fechas, así que el inicio que se elige abajo no es el que va a quedar:
   * decirlo antes de guardar evita que el usuario lo descubra después.
   */
  const avisoVigentes = useMemo((): { titulo: string; detalle: string } | null => {
    const vigentes = cola?.prestamos ?? [];
    if (vigentes.length === 0) return null;

    const cuantos = vigentes.length === 1
      ? 'Ya tiene un préstamo vigente'
      : `Ya tiene ${vigentes.length} préstamos vigentes`;

    if (cola?.modo === 'SECUENCIAL') {
      const ultimo = vigentes[vigentes.length - 1];
      const fin = ultimo?.fecha_fin
        ? `, el ${formatFecha(ultimo.fecha_fin, { day: '2-digit', month: 'short', year: 'numeric' })}`
        : '';
      return {
        titulo: `${cuantos} y se descuentan uno después del otro.`,
        detalle: `Este entra al final de la cola: empieza cuando termine el anterior${fin}, así que las fechas de inicio que elijas abajo se van a correr.`,
      };
    }

    return {
      titulo: `${cuantos} y se descuentan todos al mismo tiempo.`,
      detalle: 'Este se suma a esos descuentos desde la fecha que elijas. Para cobrarlos uno después del otro, cambia el orden en el detalle del préstamo una vez guardado.',
    };
  }, [cola]);

  /**
   * Sin tope: la lista se recorre con el scroll del desplegable.
   *
   * Antes cortaba en los 8 primeros, así que al abrirla sin escribir nada el
   * usuario llegaba hasta la E y creía que no estaban los demás. Buscar sigue
   * siendo lo rápido, pero desplegar y bajar tiene que mostrarlos a todos.
   */
  const colaboradoresFiltrados = sortByFirstName(
    colaboradores.filter((c) => {
      const q = busquedaColaborador.toLowerCase().trim();
      if (!q) return true;
      return (
        c.nombre_completo.toLowerCase().includes(q) ||
        (c.documento ?? '').toLowerCase().includes(q)
      );
    })
  );

  const seleccionar = (c: ColaboradorSelectItem) => {
    setEmpleadoId(c.id);
    setEmpleadoSeleccionado(c);
    setBusquedaColaborador(c.nombre_completo);
    setMostrarSugerencias(false);
  };

  const limpiarSeleccion = () => {
    setEmpleadoId(null);
    setEmpleadoSeleccionado(null);
    setBusquedaColaborador('');
    setMostrarSugerencias(false);
  };

  // ── Cálculo previo ─────────────────────────────────────────────────────
  const cuotaCalculada = useMemo(() => {
    const total = Number(valorTotal) || 0;
    const cuotas = Number(numCuotas) || 0;
    if (total <= 0 || cuotas <= 0) return 0;
    return Math.floor(total / cuotas);
  }, [valorTotal, numCuotas]);

  const cuotaFinal = cuotaManual ? parseFloat(cuotaManual) || 0 : cuotaCalculada;
  const numCuotasNum = parseInt(numCuotas) || 0;
  /** 120 quincenas o 60 meses: los mismos cinco años en las dos frecuencias. */
  const tope = maxCuotasPrestamo(frecuencia);
  const unidadPlural = frecuencia === 'QUINCENAL' ? 'quincenas' : 'meses';
  const totalCalculado = cuotaFinal * numCuotasNum;
  const totalIngresado = parseFloat(valorTotal) || 0;

  const periodoFin = useMemo(() => {
    if (numCuotasNum <= 0) return null;
    if (frecuencia === 'QUINCENAL' && inicioQuincena) {
      return calcularQuincenaFin(inicioAnio, inicioMes, inicioQuincena, numCuotasNum);
    }
    return calcularMesFin(inicioAnio, inicioMes, numCuotasNum);
  }, [numCuotasNum, inicioAnio, inicioMes, inicioQuincena, frecuencia]);

  const handleSave = async () => {
    if (!empleadoId) return toast.error('Selecciona un colaborador');
    if (!concepto.trim()) return toast.error('El concepto es obligatorio');
    const total = Number(valorTotal);
    const cuotas = Number(numCuotas);
    if (!total || total <= 0) return toast.error('Ingresa un valor total mayor a 0');
    if (!cuotas || cuotas <= 0) return toast.error('Ingresa un número de cuotas mayor a 0');
    if (cuotas > tope) {
      return toast.error(
        `El descuento no puede pasar de ${MAX_MESES_PRESTAMO} meses: máximo ${tope} ${unidadPlural}`,
      );
    }
    if (frecuencia === 'QUINCENAL' && !inicioQuincena) {
      return toast.error('Selecciona la quincena de inicio');
    }

    setGuardando(true);
    try {
      const creado = await prestamosApi.crear({
        empleado_id: empleadoId,
        concepto: concepto.trim(),
        valor_total: total,
        num_cuotas: cuotas,
        inicio_anio: inicioAnio,
        inicio_mes: inicioMes,
        frecuencia,
        inicio_quincena: frecuencia === 'QUINCENAL' ? inicioQuincena : null,
        observaciones: observaciones.trim() || null,
      });
      // El colaborador puede estar en descuento secuencial: ahí el préstamo
      // nace en espera y las fechas pedidas se corren (entrega §4.5).
      toast.success('Préstamo creado. Descarga el comprobante para firmarlo', {
        description: creado.data.descuento?.en_espera
          ? 'Empezará a descontarse cuando termine el préstamo anterior.'
          : 'Las cuotas se aplicarán en cada liquidación.',
      });
      // Al detalle, no al listado: lo primero que se hace con un préstamo
      // recién creado es bajar el comprobante para que el colaborador lo
      // firme, y ese botón está ahí.
      navigate(`/nomina/prestamos/${creado.data.id}`);
    } catch (err) {
      const e = err as ApiError;
      if (e.code === PrestamoErrorCodes.PRESTAMO_SOLO_COLABORADORES) {
        toast.error('Los préstamos solo se pueden crear para colaboradores internos, no operarios de terceros.');
      } else if (e.code === PrestamoErrorCodes.PRESTAMO_FRECUENCIA_NO_PERMITIDA) {
        toast.error('Esta finca no admite esa frecuencia de descuento', {
          description: 'La nómina se paga de otra forma. Elige la frecuencia que ofrece el selector.',
        });
      } else {
        toast.error(e.message ?? 'No se pudo crear el préstamo');
      }
    } finally {
      setGuardando(false);
    }
  };

  /**
   * Lo que el backend permite. En una finca mensual llega una sola opción y la
   * píldora se muestra fija: no hay quincena que descontar y la otra solo hace
   * dudar.
   */
  const permitidas: FrecuenciaPrestamo[] = opciones?.frecuencias_permitidas?.length
    ? opciones.frecuencias_permitidas
    : ['QUINCENAL', 'MENSUAL'];
  const opcionesFrecuencia = permitidas.map((f) => ({
    value: f,
    label: f === 'QUINCENAL' ? 'Quincenal' : 'Mensual',
  }));
  const frecuenciaFija = opcionesFrecuencia.length <= 1;

  /** Un préstamo mensual no lleva quincena; uno quincenal la exige. */
  const cambiarFrecuencia = (f: FrecuenciaPrestamo) => {
    setFrecuencia(f);
    setInicioQuincena(f === 'QUINCENAL' ? 1 : null);
  };

  /** Las quincenas del tenant, con los días que tenga configurados. */
  const quincenas = opciones?.quincenas?.length
    ? opciones.quincenas
    : [
      { quincena: 1, dia_inicio: 1, dia_fin: 15, etiqueta: '1ª quincena (1–15)' },
      { quincena: 2, dia_inicio: 16, dia_fin: 31, etiqueta: '2ª quincena (16–31)' },
    ];

  const req = <span className="text-destructive">*</span>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        backTo="/nomina/prestamos"
        title="Nuevo préstamo"
        description="Registra el préstamo y programa los descuentos por quincena."
      />

      <Card>
        <CardHeader>
          <h3>Colaborador</h3>
          <CardDescription>A quién se le entrega el préstamo</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="prestamo-colaborador">Colaborador {req}</Label>
            <div className="relative" ref={searchRef}>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={2} />
              <Input
                id="prestamo-colaborador"
                placeholder="Buscar por nombre o cédula"
                value={busquedaColaborador}
                onChange={(e) => {
                  setBusquedaColaborador(e.target.value);
                  setMostrarSugerencias(true);
                  if (!e.target.value) {
                    setEmpleadoId(null);
                    setEmpleadoSeleccionado(null);
                  }
                }}
                onFocus={() => setMostrarSugerencias(true)}
                onClick={() => setMostrarSugerencias(true)}
                className="pl-9 pr-9"
              />
              {empleadoSeleccionado && (
                <button
                  type="button"
                  aria-label="Quitar colaborador"
                  onClick={limpiarSeleccion}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" strokeWidth={2} />
                </button>
              )}
              {mostrarSugerencias && colaboradoresFiltrados.length > 0 && (
                <div className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-border bg-popover shadow-sm">
                  {colaboradoresFiltrados.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => seleccionar(c)}
                      className="flex w-full items-center gap-3 border-b border-border px-4 py-2.5 text-left last:border-0 hover:bg-muted"
                    >
                      <Avatar nombre={c.nombre_completo} size="sm" />
                      <span className="min-w-0">
                        <span className="block break-words text-sm font-medium text-foreground">{c.nombre_completo}</span>
                        <span className="block break-words text-xs text-muted-foreground">
                          {c.documento} · {enFrase(c.modalidad_pago)}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          {empleadoSeleccionado && (
            <div className="flex items-center gap-3 rounded-lg bg-muted/60 p-3">
              <Avatar nombre={empleadoSeleccionado.nombre_completo} size="md" />
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-foreground">{empleadoSeleccionado.nombre_completo}</p>
                <p className="break-words text-xs text-muted-foreground">
                  {empleadoSeleccionado.documento} · {enFrase(empleadoSeleccionado.modalidad_pago)}
                </p>
              </div>
            </div>
          )}
          {avisoVigentes && (
            <div className="flex gap-2 rounded-lg bg-muted/60 px-3 py-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={2} />
              <div className="space-y-1 text-xs text-foreground">
                <p>{avisoVigentes.titulo}</p>
                <p className="text-muted-foreground">{avisoVigentes.detalle}</p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h3>Préstamo</h3>
          <CardDescription>Concepto y valor entregado</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="prestamo-concepto">Concepto {req}</Label>
              <Input
                id="prestamo-concepto"
                placeholder="Ej: Préstamo personal, anticipo de nómina"
                value={concepto}
                onChange={(e) => setConcepto(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="prestamo-valor">Valor total del préstamo {req}</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
                <Input
                  id="prestamo-valor"
                  type="text"
                  inputMode="numeric"
                  placeholder="0"
                  value={formatThousands(valorTotal)}
                  onChange={(e) => {
                    const nuevoTotal = parseCOP(e.target.value);
                    setValorTotal(nuevoTotal);
                    // Si ya hay número de cuotas, recalcular la cuota
                    // directamente en el input.
                    const totalN = parseFloat(nuevoTotal) || 0;
                    const cuotas = parseInt(numCuotas) || 0;
                    if (totalN > 0 && cuotas > 0) {
                      setCuotaManual(String(Math.floor(totalN / cuotas)));
                    } else {
                      setCuotaManual('');
                    }
                  }}
                  className="pl-7"
                />
              </div>
            </div>

        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h3>Plan de descuento</h3>
          <CardDescription>Cuándo empieza y en cuántas cuotas se descuenta de la nómina</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">

          {/* Frecuencia del préstamo (API_PRESTAMOS §4 y §9). Desde el
              2026-12-07 la decide quien registra el préstamo, dentro de lo que
              la finca admite. Con una sola opción se pinta fija: es un dato en
              firme, no un control roto. */}
          <div className="space-y-2">
            <Label>Frecuencia de descuento {req}</Label>
            <div className={frecuenciaFija ? 'pointer-events-none' : undefined}
              aria-readonly={frecuenciaFija || undefined}
            >
              <SegmentedTabs
                value={frecuencia}
                onChange={cambiarFrecuencia}
                options={opcionesFrecuencia}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {frecuencia === 'QUINCENAL'
                ? 'Se descuenta cada quincena.'
                : opciones?.quincena_descuento_mensual
                  ? `Se descuenta en la ${opciones.quincena_descuento_mensual}ª quincena de cada mes.`
                  : 'Se descuenta una vez al mes.'}
              {frecuenciaFija && ' La finca paga la nómina así.'}
            </p>
          </div>

          {/* Inicio del descuento */}
          <div className="space-y-2">
            <Label>{frecuencia === 'QUINCENAL' ? 'Quincena' : 'Mes'} de inicio {req}</Label>
            {frecuencia === 'QUINCENAL' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Select value={String(inicioAnio)} onValueChange={(v) => setInicioAnio(parseInt(v))}>
                  <SelectTrigger aria-label="Año"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ANIOS.map((a) => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={String(inicioMes)} onValueChange={(v) => setInicioMes(parseInt(v))}>
                  <SelectTrigger aria-label="Mes"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MESES.map((m, i) => <SelectItem key={i + 1} value={String(i + 1)}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select
                  value={inicioQuincena ? String(inicioQuincena) : ''}
                  onValueChange={(v) => setInicioQuincena(parseInt(v) as 1 | 2)}
                >
                  <SelectTrigger aria-label="Quincena"><SelectValue placeholder="Quincena" /></SelectTrigger>
                  <SelectContent>
                    {quincenas.map((q) => (
                      <SelectItem key={q.quincena} value={String(q.quincena)}>
                        {q.etiqueta}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select value={String(inicioAnio)} onValueChange={(v) => setInicioAnio(parseInt(v))}>
                  <SelectTrigger aria-label="Año"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ANIOS.map((a) => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={String(inicioMes)} onValueChange={(v) => setInicioMes(parseInt(v))}>
                  <SelectTrigger aria-label="Mes"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MESES.map((m, i) => <SelectItem key={i + 1} value={String(i + 1)}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {/* Número de cuotas y cuota */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="prestamo-periodos">
                Número de {frecuencia === 'QUINCENAL' ? 'quincenas' : 'meses'} {req}
              </Label>
              {/* Solo enteros: no existe media quincena de descuento. El
                  spinner de `type="number"` dejaba pasar decimales. */}
              <Input
                id="prestamo-periodos"
                type="text"
                inputMode="numeric"
                placeholder="Ej: 4"
                value={numCuotas}
                onChange={(e) => {
                  const raw = recortarAlTope(e.target.value, tope);
                  setNumCuotas(raw);
                  // Auto-rellenar la cuota con el valor calculado. Antes se
                  // dejaba vacío y solo se mostraba en texto — ahora el
                  // input muestra el número directamente.
                  const cuotas = parseInt(raw) || 0;
                  const totalN = parseFloat(valorTotal) || 0;
                  if (cuotas > 0 && totalN > 0) {
                    setCuotaManual(String(Math.floor(totalN / cuotas)));
                  } else {
                    setCuotaManual('');
                  }
                }}
              />
              <p className="text-xs text-muted-foreground">
                {numCuotasNum > 0
                  ? (frecuencia === 'QUINCENAL'
                    ? `Equivale a ${Math.ceil(numCuotasNum / 2)} ${Math.ceil(numCuotasNum / 2) === 1 ? 'mes' : 'meses'}`
                    : `Equivale a ${numCuotasNum * 2} quincenas`)
                  : `Máximo ${tope} ${unidadPlural}, que son ${MAX_MESES_PRESTAMO} meses`}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="prestamo-cuota">
                Cuota por {frecuencia === 'QUINCENAL' ? 'quincena' : 'mes'}
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
                <Input
                  id="prestamo-cuota"
                  type="text"
                  inputMode="numeric"
                  placeholder={cuotaCalculada > 0 ? cuotaCalculada.toLocaleString('es-CO') : '0'}
                  value={formatThousands(cuotaManual)}
                  onChange={(e) => {
                    const nuevoValor = parseCOP(e.target.value);
                    setCuotaManual(nuevoValor);
                    // Al escribir cuota, calcular automáticamente el número de
                    // períodos si hay valor total del préstamo.
                    const cuotaN = parseFloat(nuevoValor) || 0;
                    const totalN = parseFloat(valorTotal) || 0;
                    if (cuotaN > 0 && totalN > 0) {
                      setNumCuotas(String(Math.ceil(totalN / cuotaN)));
                    }
                  }}
                  className="pl-7"
                />
              </div>
              {/* Las dos casillas se calculan una a la otra, pero las dos
                  parten del valor entregado. Sin el, no hay de donde sacar
                  la cuota y el campo se queda en cero sin decir por que. */}
              {totalIngresado <= 0 ? (
                <p className="text-xs text-muted-foreground">
                  Escribe primero el valor total del préstamo.
                </p>
              ) : cuotaCalculada > 0 && !cuotaManual ? (
                <p className="text-xs text-muted-foreground">
                  Calculado: <span className="font-semibold text-foreground">${cuotaCalculada.toLocaleString('es-CO')}</span>
                </p>
              ) : null}
            </div>
          </div>

          {/* Resumen calculado */}
          {numCuotasNum > 0 && periodoFin && (
            <div className="space-y-3 rounded-lg bg-muted/60 p-4">
              <Eyebrow>Resumen del descuento</Eyebrow>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <dt className="text-xs text-muted-foreground">Desde</dt>
                  <dd className="text-sm font-semibold text-foreground">
                    {frecuencia === 'QUINCENAL' && inicioQuincena
                      ? labelQuincena(inicioAnio, inicioMes, inicioQuincena)
                      : `${MESES[inicioMes - 1]} ${inicioAnio}`}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Hasta</dt>
                  <dd className="text-sm font-semibold text-foreground">
                    {frecuencia === 'QUINCENAL' && 'quincena' in periodoFin
                      ? labelQuincena(periodoFin.anio, periodoFin.mes, periodoFin.quincena as 1 | 2)
                      : `${MESES[periodoFin.mes - 1]} ${periodoFin.anio}`}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Cuota</dt>
                  <dd className="text-sm font-semibold tabular-nums text-foreground">
                    ${cuotaFinal > 0 ? cuotaFinal.toLocaleString('es-CO') : '—'} / {frecuencia === 'QUINCENAL' ? 'quincena' : 'mes'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Total descontado</dt>
                  <dd className="text-sm font-semibold tabular-nums text-foreground">${totalCalculado.toLocaleString('es-CO')}</dd>
                </div>
              </dl>
              {totalCalculado !== totalIngresado && totalIngresado > 0 && (
                <div className="flex gap-2 rounded-lg bg-warning-soft px-3 py-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" strokeWidth={2} />
                  <p className="text-xs text-foreground">
                    El total descontado (${totalCalculado.toLocaleString('es-CO')}) difiere del valor del préstamo (${totalIngresado.toLocaleString('es-CO')}). Ajusta la cuota si es necesario.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Observaciones */}
          <div className="space-y-2">
            <Label htmlFor="prestamo-observaciones">
              Observaciones <span className="font-normal text-muted-foreground">(opcional)</span>
            </Label>
            <Textarea id="prestamo-observaciones"
              placeholder="Ej: aprobado por gerencia, motivo del préstamo"
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              rows={3}
              className="resize-none"
            />
          </div>

        </CardContent>
      </Card>

      <div className="barra-acciones flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          variant="outline"
          onClick={() => navigate('/nomina/prestamos')}
          disabled={guardando}
        >
          Cancelar
        </Button>
        <Button onClick={handleSave} disabled={guardando}>
          {guardando
            ? <Loader2 className="animate-spin" strokeWidth={2} />
            : <Save strokeWidth={2} />}
          Guardar préstamo
        </Button>
      </div>
    </div>
  );
}
