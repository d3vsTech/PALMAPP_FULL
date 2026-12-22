import { useEffect, useState } from 'react';
import { cached } from '../../../api/cache';
import { ConfigSection, ConfigActions } from './ConfigSection';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Save } from 'lucide-react';
import { toast } from 'sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import { Switch } from '../ui/switch';
import { formatThousands, parseCOP } from '../lib/format';
import {
  configuracionApi,
  esErrorAnioVigente,
  type ConstantesLegales,
  type ConstantesLegalesPayload,
} from '../../../api/configuracion';
import { FechaDiaMesPicker } from './FechaPickers';
import { TabLoadingGate } from './TabLoadingGate';

const FORM_VACIO = {
  anoVigente: new Date().getFullYear().toString(),
  smmlv: '',
  auxilioTransporte: '',
  tasaInteresesCesantias: '',
  diasVacacionesAnuales: '',
  diasAnoComercial: '',
  diasMesComercial: '',
  fechaLimiteCesantias: '',
  fechaLimiteInteresesCesantias: '',
  fechaLimitePrimaPrimerSemestre: '',
  fechaLimitePrimaSegundoSemestre: '',
  // Política de Liquidaciones (§14 API_PARAMETRICAS) — defaults del backend.
  liqAuxilioModo: 'DEVENGADO_REAL',
  liqInteresesDiasModo: 'DIAS_VINCULACION',
  liqDescontarSuspensiones: true,
  liqDescontarAusenciasInjustificadas: true,
  liqPromedioExcluyeIncapacidad: true,
  liqPrimaDescontarSuspensiones: false,
  liqPrimaDescontarAusenciasInjustificadas: true,
  liqVacacionesSabadoHabil: true,
  liqVacacionesAnticipadas: false,
  liqVacacionesDescontarSuspensiones: true,
  liqVacacionesDescontarAusenciasInjustificadas: true,
  uvtVigente: '52374',
  liqFinalDeducirSeguridadSocial: true,
  liqFinalDescontarPrestamos: true,
};

type FormState = typeof FORM_VACIO;

const aTexto = (v: number | string | null | undefined) =>
  v === null || v === undefined ? '' : String(v);

/**
 * Separador entre los valores de un modulo y sus reglas de calculo.
 *
 * Cada tarjeta de esta pestana es un modulo completo: primero sus cifras y
 * fechas, despues la politica con la que se liquida. Antes las reglas vivian
 * todas juntas en una tarjeta aparte, y nadie sabia cual pesaba en cual.
 */
function SubtituloPolitica({ titulo }: { titulo: string }) {
  return (
    <p className="text-[13px] font-medium text-muted-foreground">
      {titulo}
    </p>
  );
}

/** Fila de switch con titulo, explicacion y, cuando aplica, su alcance. */
function FilaPolitica({
  titulo, descripcion, aplicaA, checked, onCheckedChange,
}: {
  titulo: string;
  descripcion: string;
  /** Solo en los parametros generales: a que liquidaciones llega. */
  aplicaA?: string;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-4">
      <div>
        <p className="text-sm font-medium">{titulo}</p>
        {aplicaA && (
          <p className="mt-0.5 text-xs font-medium text-primary">Aplica a {aplicaA}</p>
        )}
        <p className="text-xs text-muted-foreground mt-1">{descripcion}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

function apiToForm(data: ConstantesLegales): FormState {
  return {
    anoVigente:                      aTexto(data.anio_vigente),
    smmlv:                           aTexto(data.salario_minimo_vigente),
    auxilioTransporte:               aTexto(data.auxilio_transporte),
    tasaInteresesCesantias:          aTexto(data.tasa_interes_cesantias),
    diasVacacionesAnuales:           aTexto(data.dias_vacaciones_anuales),
    diasAnoComercial:                aTexto(data.dias_anio_comercial),
    diasMesComercial:                aTexto(data.dias_mes_comercial),
    fechaLimiteCesantias:            aTexto(data.fecha_limite_consignacion_cesantias),
    fechaLimiteInteresesCesantias:   aTexto(data.fecha_limite_pago_intereses_cesantias),
    fechaLimitePrimaPrimerSemestre:  aTexto(data.fecha_limite_prima_primer_semestre),
    fechaLimitePrimaSegundoSemestre: aTexto(data.fecha_limite_prima_segundo_semestre),
    liqAuxilioModo:                  data.liq_auxilio_modo ?? 'DEVENGADO_REAL',
    liqInteresesDiasModo:            data.liq_intereses_dias_modo ?? 'DIAS_VINCULACION',
    liqDescontarSuspensiones:        data.liq_descontar_suspensiones ?? true,
    liqDescontarAusenciasInjustificadas:
      data.liq_descontar_ausencias_injustificadas ?? true,
    liqPromedioExcluyeIncapacidad:   data.liq_promedio_excluye_incapacidad ?? true,
    liqPrimaDescontarSuspensiones:   data.liq_prima_descontar_suspensiones ?? false,
    liqPrimaDescontarAusenciasInjustificadas:
      data.liq_prima_descontar_ausencias_injustificadas ?? true,
    liqVacacionesSabadoHabil:        data.liq_vacaciones_sabado_habil ?? true,
    liqVacacionesAnticipadas:        data.liq_vacaciones_anticipadas ?? false,
    liqVacacionesDescontarSuspensiones:
      data.liq_vacaciones_descontar_suspensiones ?? true,
    liqVacacionesDescontarAusenciasInjustificadas:
      data.liq_vacaciones_descontar_ausencias_injustificadas ?? true,
    uvtVigente:                      String(data.uvt_vigente ?? 52374),
    liqFinalDeducirSeguridadSocial:  data.liq_final_deducir_seguridad_social ?? true,
    liqFinalDescontarPrestamos:      data.liq_final_descontar_prestamos ?? true,
  };
}

/**
 * Un año y unos días no tienen fracción, y el backend los valida como enteros.
 * El redondeo es la red para un valor sucio que ya esté guardado: hasta hoy
 * estos campos subían de milésima en milésima con las flechas y dejaban cosas
 * como "2025,999", que al guardar solo producían un 422 sin explicación.
 */
const entero = (v: string) => Math.round(Number(v));

function formToPayload(f: FormState): ConstantesLegalesPayload {
  return {
    anio_vigente:                          entero(f.anoVigente),
    salario_minimo_vigente:                Number(f.smmlv),
    auxilio_transporte:                    Number(f.auxilioTransporte),
    tasa_interes_cesantias:                Number(f.tasaInteresesCesantias),
    dias_vacaciones_anuales:               entero(f.diasVacacionesAnuales),
    dias_anio_comercial:                   entero(f.diasAnoComercial),
    dias_mes_comercial:                    entero(f.diasMesComercial),
    fecha_limite_consignacion_cesantias:   f.fechaLimiteCesantias,
    fecha_limite_pago_intereses_cesantias: f.fechaLimiteInteresesCesantias,
    fecha_limite_prima_primer_semestre:    f.fechaLimitePrimaPrimerSemestre,
    fecha_limite_prima_segundo_semestre:   f.fechaLimitePrimaSegundoSemestre,
    liq_auxilio_modo:                      f.liqAuxilioModo as 'DEVENGADO_REAL' | 'MENSUAL_COMPLETO',
    liq_intereses_dias_modo:               f.liqInteresesDiasModo as 'DIAS_VINCULACION' | 'DIAS_COMPUTADOS',
    liq_descontar_suspensiones:            f.liqDescontarSuspensiones,
    liq_descontar_ausencias_injustificadas: f.liqDescontarAusenciasInjustificadas,
    liq_promedio_excluye_incapacidad:      f.liqPromedioExcluyeIncapacidad,
    liq_prima_descontar_suspensiones:      f.liqPrimaDescontarSuspensiones,
    liq_prima_descontar_ausencias_injustificadas:
      f.liqPrimaDescontarAusenciasInjustificadas,
    liq_vacaciones_sabado_habil:           f.liqVacacionesSabadoHabil,
    liq_vacaciones_anticipadas:            f.liqVacacionesAnticipadas,
    liq_vacaciones_descontar_suspensiones: f.liqVacacionesDescontarSuspensiones,
    liq_vacaciones_descontar_ausencias_injustificadas:
      f.liqVacacionesDescontarAusenciasInjustificadas,
    uvt_vigente:                           Number(f.uvtVigente) || 0,
    liq_final_deducir_seguridad_social:    f.liqFinalDeducirSeguridadSocial,
    liq_final_descontar_prestamos:         f.liqFinalDescontarPrestamos,
  };
}

/**
 * El 422 de la guarda del año vigente, ya listo para pintar bajo el campo
 * (2026-12-14, API_PARAMETRICAS §14). `anioSugerido` es el año al que el
 * backend cree que pertenece el salario mínimo nuevo.
 */
interface ErrorAnio {
  mensaje: string;
  anioSugerido?: number;
}

/** El 422 del año vigente, o `null` si el error es cualquier otro. */
function leerErrorAnio(e: unknown): ErrorAnio | null {
  if (!esErrorAnioVigente(e)) return null;
  const delCampo = e.errors?.anio_vigente?.[0] ?? e.errors?.salario_minimo_vigente?.[0];
  return {
    mensaje: delCampo ?? e.message,
    anioSugerido: e.anio_sugerido,
  };
}

/**
 * Lo que la guarda señaló, bajo el campo, con el arreglo a un clic.
 *
 * El botón solo pone el año en el formulario: guardar sigue siendo del
 * usuario, porque cambiar el año sin subir el salario mínimo y el auxilio
 * dejaría la finca liquidando el año nuevo con las cifras del anterior.
 */
function AvisoAnioVigente({
  error, onUsarSugerido,
}: {
  error: ErrorAnio;
  onUsarSugerido: (anio: number) => void;
}) {
  return (
    <div className="space-y-2 rounded-lg bg-destructive-soft p-3">
      <p className="text-xs text-foreground">{error.mensaje}</p>
      {error.anioSugerido != null && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7"
          onClick={() => onUsarSugerido(error.anioSugerido!)}
        >
          Cambiar el año a {error.anioSugerido}
        </Button>
      )}
    </div>
  );
}

export function ConstantesLegalesTab() {
  const [constantes, setConstantes] = useState<FormState>(FORM_VACIO);
  const [loading, setLoading] = useState(true);
  const [errorAnio, setErrorAnio] = useState<ErrorAnio | null>(null);

  useEffect(() => {
    let cancelado = false;
    cached('config:constantes-legales', () => configuracionApi.constantesLegales.obtener())
      .then((res) => {
        if (!cancelado) setConstantes(apiToForm(res.data));
      })
      .catch((e: any) => {
        if (!cancelado) toast.error(e?.message ?? 'No se pudieron cargar las constantes legales');
      })
      .finally(() => { if (!cancelado) setLoading(false); });
    return () => {
      cancelado = true;
    };
  }, []);

  const handleChange = (field: keyof FormState, value: string | boolean) => {
    // Tocar el año o el salario mínimo deja sin sentido el 422 anterior: el
    // usuario ya está corrigiendo justo lo que la guarda señaló.
    if (field === 'anoVigente' || field === 'smmlv') setErrorAnio(null);
    setConstantes((prev) => ({ ...prev, [field]: value } as FormState));
  };

  const handleSave = async () => {
    setErrorAnio(null);
    try {
      const res = await configuracionApi.constantesLegales.actualizar(
        formToPayload(constantes)
      );
      setConstantes(apiToForm(res.data));
      toast.success('Constantes legales guardadas correctamente');
    } catch (e: any) {
      const delAnio = leerErrorAnio(e);
      if (delAnio) {
        setErrorAnio(delAnio);
        toast.error(delAnio.mensaje);
        return;
      }
      if (e?.errors) {
        const primero = Object.values(e.errors).flat()[0];
        toast.error(typeof primero === 'string' ? primero : 'Error de validación');
      } else {
        toast.error(e?.message ?? 'No se pudieron guardar las constantes legales');
      }
    }
  };

  return (
    <TabLoadingGate loading={loading} message="Cargando constantes legales…">
    <div className="space-y-6">
      {/* ── General: lo que pesa en todas las liquidaciones ──────────────── */}
      <ConfigSection
        title="General"
        description="Valores y reglas que usan todas las liquidaciones. Cada liquidación los congela al confirmarse: cambiarlos no altera las ya cerradas."
        contentClassName="space-y-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label htmlFor="anoVigente">Año vigente <span className="text-destructive">*</span></Label>
            <Input
              id="anoVigente"
              type="number" step={1}
              min={2020}
              max={2100}
              value={constantes.anoVigente}
              onChange={(e) => handleChange('anoVigente', e.target.value)}
              aria-invalid={errorAnio ? true : undefined}
              className={`tabular-nums${errorAnio ? ' border-destructive' : ''}`} />
            {errorAnio ? (
              <AvisoAnioVigente
                error={errorAnio}
                onUsarSugerido={(anio) => handleChange('anoVigente', String(anio))}
              />
            ) : (
              <p className="text-xs text-muted-foreground">
                Es el año del salario mínimo y el auxilio de transporte que siguen.
                Al empezar el año cambie los tres a la vez; lo del año anterior que
                falte por liquidar se sigue calculando con los valores de ese año.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="smmlv">Salario mínimo mensual legal vigente (SMMLV) <span className="text-destructive">*</span></Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
              <Input
                id="smmlv"
                value={formatThousands(constantes.smmlv)}
                onChange={(e) => handleChange('smmlv', parseCOP(e.target.value))}
                placeholder="1.750.905"
                className="pl-7 tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="auxilioTransporte">Auxilio de transporte mensual <span className="text-destructive">*</span></Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
              <Input
                id="auxilioTransporte"
                value={formatThousands(constantes.auxilioTransporte)}
                onChange={(e) => handleChange('auxilioTransporte', parseCOP(e.target.value))}
                placeholder="249.095"
                className="pl-7 tabular-nums"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="diasAnoComercial">Días del año comercial <span className="text-destructive">*</span></Label>
            <Input
              id="diasAnoComercial"
              type="number" step={1} min={1} max={999}
              value={constantes.diasAnoComercial}
              onChange={(e) => handleChange('diasAnoComercial', e.target.value)}
              placeholder="360" className="tabular-nums" />
          </div>

          <div className="space-y-2">
            <Label htmlFor="diasMesComercial">Días del mes comercial <span className="text-destructive">*</span></Label>
            <Input
              id="diasMesComercial"
              type="number" step={1} min={1} max={99}
              value={constantes.diasMesComercial}
              onChange={(e) => handleChange('diasMesComercial', e.target.value)}
              placeholder="30" className="tabular-nums" />
          </div>

          <div className="space-y-2">
            <Label htmlFor="uvtVigente">Valor de la UVT</Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
              <Input
                id="uvtVigente"
                value={formatThousands(constantes.uvtVigente)}
                onChange={(e) => handleChange('uvtVigente', parseCOP(e.target.value))}
                placeholder="52.374"
                className="pl-7 tabular-nums"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Unidad de Valor Tributario del año. Solo sirve para avisar cuando una
              indemnización podría tener retención; el sistema no la calcula.
            </p>
          </div>
        </div>

        <div className="space-y-4 border-t border-border pt-6">
          <SubtituloPolitica titulo="Política de cálculo" />

          <div className="space-y-2 max-w-xl">
            <Label htmlFor="liqAuxilioModo">Auxilio de transporte en la base</Label>
            <Select
              value={constantes.liqAuxilioModo}
              onValueChange={(v) => handleChange('liqAuxilioModo', v)}
            >
              <SelectTrigger id="liqAuxilioModo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="DEVENGADO_REAL">Devengado real (lo pagado en nómina)</SelectItem>
                <SelectItem value="MENSUAL_COMPLETO">Mensual completo (si tiene derecho)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Devengado real suma lo pagado en las nóminas cerradas del período. Mensual
              completo usa el valor vigente y es de mayor costo. No toca vacaciones: el
              CST art. 192 deja el auxilio fuera de esa base.
            </p>
          </div>

          <FilaPolitica
            titulo="Incapacidades fuera del divisor del promedio"
            descripcion="El promedio salarial se calcula como si el incapacitado hubiera trabajado. Apagado, el promedio incluye esos días y puede diluirse. Aplica a cesantías, intereses, prima y vacaciones."
            checked={constantes.liqPromedioExcluyeIncapacidad}
            onCheckedChange={(v) => handleChange('liqPromedioExcluyeIncapacidad', v)}
          />
        </div>

      </ConfigSection>

      {/* ── Cesantías ──────────────────────────────────────────────────────── */}
      <ConfigSection
        title="Cesantías"
        description="Fecha de consignación y reglas de conteo de días."
        contentClassName="space-y-6"
      >
        <div className="space-y-2 max-w-sm">
          <Label htmlFor="fechaLimiteCesantias">Fecha límite consignación</Label>
          <FechaDiaMesPicker
            id="fechaLimiteCesantias"
            value={constantes.fechaLimiteCesantias}
            onChange={(v) => handleChange('fechaLimiteCesantias', v)}
            placeholder="Ej: 14 de febrero"
          />
        </div>

        <div className="space-y-4 border-t border-border pt-6">
          <SubtituloPolitica titulo="Política de cálculo" />

          <FilaPolitica
            titulo="La suspensión disciplinaria descuenta días de cesantías"
            descripcion="Es una facultad del CST art. 53: se puede descontar, no es obligatorio. Se aplica igual todos los años. Los permisos no remunerados nunca descuentan."
            checked={constantes.liqDescontarSuspensiones}
            onCheckedChange={(v) => handleChange('liqDescontarSuspensiones', v)}
          />

          <FilaPolitica
            titulo="La ausencia injustificada descuenta días de cesantías"
            descripcion="El Ministerio del Trabajo conceptúa que estos días no cuentan para las cesantías. Es una orientación, no una obligación. Encendido por defecto."
            checked={constantes.liqDescontarAusenciasInjustificadas}
            onCheckedChange={(v) => handleChange('liqDescontarAusenciasInjustificadas', v)}
          />

          <div className="space-y-2 max-w-xl">
            <Label htmlFor="liqInteresesDiasModo">Días de la fórmula de intereses</Label>
            <Select
              value={constantes.liqInteresesDiasModo}
              onValueChange={(v) => handleChange('liqInteresesDiasModo', v)}
            >
              <SelectTrigger id="liqInteresesDiasModo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="DIAS_VINCULACION">Días de vinculación (recomendado)</SelectItem>
                <SelectItem value="DIAS_COMPUTADOS">Días computados de la cesantía</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Elige con qué conteo de días se calculan los intereses. Cambia el valor de
              los intereses, no el de la cesantía. Con días de vinculación las
              suspensiones no se descuentan dos veces; días computados paga menos y no
              tiene respaldo en el CST art. 53.
            </p>
          </div>
        </div>

      </ConfigSection>

      {/* ── Intereses de cesantías ─────────────────────────────────────────── */}
      <ConfigSection
        title="Intereses de cesantías"
        description="Tasa anual y fecha límite de pago."
        contentClassName="space-y-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="tasaInteresesCesantias">Tasa de interés anual (%) <span className="text-destructive">*</span></Label>
            <div className="relative">
              <Input
                id="tasaInteresesCesantias"
                type="number" step="0.01" min={0} max={100}
                value={constantes.tasaInteresesCesantias}
                onChange={(e) => handleChange('tasaInteresesCesantias', e.target.value)}
                placeholder="12"
                className="pr-8 tabular-nums"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">%</span>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="fechaLimiteInteresesCesantias">Fecha límite pago intereses</Label>
            <FechaDiaMesPicker
              id="fechaLimiteInteresesCesantias"
              value={constantes.fechaLimiteInteresesCesantias}
              onChange={(v) => handleChange('fechaLimiteInteresesCesantias', v)}
              placeholder="Ej: 31 de enero"
            />
          </div>
        </div>

      </ConfigSection>

      {/* ── Prima de servicios ──────────────────────────────────────────────── */}
      <ConfigSection
        title="Primas de servicios"
        description="Fechas límite por semestre y regla de días."
        contentClassName="space-y-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="fechaLimitePrimaPrimerSemestre">Fecha límite primer semestre</Label>
            <FechaDiaMesPicker
              id="fechaLimitePrimaPrimerSemestre"
              value={constantes.fechaLimitePrimaPrimerSemestre}
              onChange={(v) => handleChange('fechaLimitePrimaPrimerSemestre', v)}
              placeholder="Ej: 30 de junio"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="fechaLimitePrimaSegundoSemestre">Fecha límite segundo semestre</Label>
            <FechaDiaMesPicker
              id="fechaLimitePrimaSegundoSemestre"
              value={constantes.fechaLimitePrimaSegundoSemestre}
              onChange={(v) => handleChange('fechaLimitePrimaSegundoSemestre', v)}
              placeholder="Ej: 20 de diciembre"
            />
          </div>
        </div>

        <div className="space-y-4 border-t border-border pt-6">
          <SubtituloPolitica titulo="Política de cálculo" />

          <FilaPolitica
            titulo="La suspensión disciplinaria descuenta días de prima"
            descripcion="Apagado por defecto porque la Corte Suprema sostiene que el CST art. 53 no cubre la prima. Encendido paga menos a los de salario fijo. Los permisos no remunerados nunca descuentan."
            checked={constantes.liqPrimaDescontarSuspensiones}
            onCheckedChange={(v) => handleChange('liqPrimaDescontarSuspensiones', v)}
          />

          <FilaPolitica
            titulo="La ausencia injustificada descuenta días de prima"
            descripcion="El Ministerio del Trabajo conceptúa que estos días no cuentan para la prima; es el punto más discutido. Encendido por defecto."
            checked={constantes.liqPrimaDescontarAusenciasInjustificadas}
            onCheckedChange={(v) => handleChange('liqPrimaDescontarAusenciasInjustificadas', v)}
          />
        </div>

      </ConfigSection>

      {/* ── Vacaciones ──────────────────────────────────────────────────────── */}
      <ConfigSection
        title="Vacaciones"
        description="Días anuales y reglas de conteo."
        contentClassName="space-y-6"
      >
        <div className="space-y-2 max-w-xs">
          <Label htmlFor="diasVacacionesAnuales">Días de vacaciones anuales <span className="text-destructive">*</span></Label>
          <Input
            id="diasVacacionesAnuales"
            type="number" step={1} min={1} max={365}
            value={constantes.diasVacacionesAnuales}
            onChange={(e) => handleChange('diasVacacionesAnuales', e.target.value)}
            placeholder="15" className="tabular-nums" />
          <p className="text-xs text-muted-foreground">
            Según legislación colombiana: 15 días hábiles por año trabajado.
          </p>
        </div>

        <div className="space-y-4 border-t border-border pt-6">
          <SubtituloPolitica titulo="Política de cálculo" />

          <FilaPolitica
            titulo="El sábado cuenta como día hábil"
            descripcion="Define cómo se cuentan los 15 días. Encendido por defecto porque la finca trabaja de lunes a sábado. Apagado, las mismas vacaciones terminan cuatro días después y se pagan más días."
            checked={constantes.liqVacacionesSabadoHabil}
            onCheckedChange={(v) => handleChange('liqVacacionesSabadoHabil', v)}
          />

          <FilaPolitica
            titulo="Permitir vacaciones anticipadas"
            descripcion="Deja liquidar días del año en curso, antes de cumplirlo. Apagado por defecto: si el trabajador se retira después, no se le puede exigir que devuelva esos días."
            checked={constantes.liqVacacionesAnticipadas}
            onCheckedChange={(v) => handleChange('liqVacacionesAnticipadas', v)}
          />

          <FilaPolitica
            titulo="La suspensión disciplinaria descuenta días de vacaciones"
            descripcion="Es una facultad del CST art. 53: se puede descontar, no es obligatorio. Encendido por defecto. Los permisos no remunerados nunca descuentan."
            checked={constantes.liqVacacionesDescontarSuspensiones}
            onCheckedChange={(v) => handleChange('liqVacacionesDescontarSuspensiones', v)}
          />

          <FilaPolitica
            titulo="La ausencia injustificada descuenta días de vacaciones"
            descripcion="El Ministerio del Trabajo conceptúa que estos días no cuentan para causar vacaciones. Es una orientación, no una obligación. Encendido por defecto."
            checked={constantes.liqVacacionesDescontarAusenciasInjustificadas}
            onCheckedChange={(v) => handleChange('liqVacacionesDescontarAusenciasInjustificadas', v)}
          />
        </div>

      </ConfigSection>

      {/* ── Liquidación final de contrato ──────────────────────── */}
      <ConfigSection
        title="Liquidación final"
        description="Qué se descuenta cuando alguien se retira."
      >
        <div className="space-y-4">
          <SubtituloPolitica titulo="Política de cálculo" />

          <FilaPolitica
            titulo="Descontar salud y pensión"
            descripcion="Solo se descuentan sobre lo salarial, es decir, sobre el salario pendiente si se paga aquí. Las cesantías, los intereses, la prima, las vacaciones compensadas y la indemnización no cotizan."
            checked={constantes.liqFinalDeducirSeguridadSocial}
            onCheckedChange={(v) => handleChange('liqFinalDeducirSeguridadSocial', v)}
          />

          <FilaPolitica
            titulo="Proponer el descuento de préstamos"
            descripcion="Trae los préstamos vigentes con su saldo para descontarlos de la liquidación. Descontar exige la autorización escrita del trabajador, CST arts. 59, 149 y 151; el sistema la pide antes de guardar."
            checked={constantes.liqFinalDescontarPrestamos}
            onCheckedChange={(v) => handleChange('liqFinalDescontarPrestamos', v)}
          />
        </div>

      </ConfigSection>

      <ConfigActions>
        <Button onClick={handleSave}>
          <Save strokeWidth={2} />
          Guardar
        </Button>
      </ConfigActions>
    </div>
    </TabLoadingGate>
  );
}
