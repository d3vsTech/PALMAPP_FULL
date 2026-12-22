import { useEffect, useState } from 'react';
import { cached, invalidate } from '../../../api/cache';
import { ConfigSection, ConfigActions } from './ConfigSection';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';
import { Info, Save } from 'lucide-react';
import { toast } from 'sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import {
  configuracionApi,
  ConfiguracionErrorCodes,
  type ConfiguracionNomina,
  type ConfiguracionNominaPayload,
  type ComplementoSmlvModo,
  type TipoPagoNomina,
} from '../../../api/configuracion';
import { TabLoadingGate } from './TabLoadingGate';

/**
 * Tab "Parámetros de Nómina" — visual V.12, datos V.2 (API real).
 * Endpoints: GET/PUT /api/v1/tenant/configuracion/nomina (payload parcial).
 * Solo se envía periodicidad y días Q1/Q2 (mensual reusa Q1 inicio / Q2 fin).
 */

const FORM_VACIO = {
  periodicidad: 'QUINCENAL' as TipoPagoNomina,
  fechaInicioQuincena1: '1',
  fechaFinQuincena1: '15',
  fechaInicioQuincena2: '16',
  fechaFinQuincena2: '30',
  fechaInicioMes: '1',
  fechaFinMes: '30',
  /** Jornal único por día: el interruptor y su fecha de vigencia. */
  jornalUnicoActivo: false,
  jornalUnicoDesde: '',
  jornalUnicoTercerosDesde: '',
  /** Cómo nace el interruptor del complemento de salario mínimo. */
  complementoSmlvModo: 'POR_PERIODO' as ComplementoSmlvModo,
};

type FormState = typeof FORM_VACIO;

function apiToForm(data: ConfiguracionNomina): FormState {
  return {
    periodicidad: data.tipo_pago_nomina,
    fechaInicioQuincena1: String(data.dia_inicio_q1),
    fechaFinQuincena1: String(data.dia_fin_q1),
    fechaInicioQuincena2: String(data.dia_inicio_q2),
    fechaFinQuincena2: String(data.dia_fin_q2),
    fechaInicioMes: String(data.dia_inicio_q1),
    fechaFinMes: String(data.dia_fin_q2),
    jornalUnicoActivo: Boolean(data.jornal_unico_diario_desde),
    jornalUnicoDesde: data.jornal_unico_diario_desde ?? '',
    jornalUnicoTercerosDesde: data.jornal_unico_diario_terceros_desde ?? '',
    complementoSmlvModo: data.complemento_smlv_modo ?? 'POR_PERIODO',
  };
}

/**
 * El PUT es parcial, así que la fecha del jornal único solo viaja cuando el
 * usuario la cambió.
 *
 * `cargado` es lo que devolvió el GET: `undefined` cuando el backend todavía
 * no expone el campo. Sin esa distinción, guardar un cambio de quincena
 * mandaría `jornal_unico_diario_desde: null` y apagaría una regla que nadie
 * pidió apagar. Cuando sí cambió va en los dos retornos: si estuviera en uno
 * solo, guardar con la otra periodicidad la borraría.
 */
function formToPayload(
  f: FormState,
  cargado: string | null | undefined,
  complementoCargado: ComplementoSmlvModo | undefined,
  tercerosCargado: string | null | undefined,
): ConfiguracionNominaPayload {
  const deseado = f.jornalUnicoActivo ? f.jornalUnicoDesde : null;
  const jornalUnico =
    deseado === (cargado ?? null) ? {} : { jornal_unico_diario_desde: deseado };
  /*
   * La vigencia de contratistas viaja sola, con el mismo criterio: solo si el
   * usuario la movio. Apagar la regla general ya la apaga en el backend, y
   * encenderla la iguala cuando los contratistas aun no tienen fecha propia,
   * asi que mandarla de mas pisaria esa logica.
   */
  const deseadoTerceros = f.jornalUnicoActivo ? (f.jornalUnicoTercerosDesde || null) : null;
  const jornalUnicoTerceros =
    tercerosCargado === undefined || deseadoTerceros === (tercerosCargado ?? null)
      ? {}
      : { jornal_unico_diario_terceros_desde: deseadoTerceros };
  // Mismo criterio que el jornal único: con el backend sin desplegar el GET
  // no trae el campo, y mandarlo igual pisaría un default que nadie tocó.
  const complemento =
    complementoCargado === undefined || f.complementoSmlvModo === complementoCargado
      ? {}
      : { complemento_smlv_modo: f.complementoSmlvModo };
  if (f.periodicidad === 'MENSUAL') {
    return {
      tipo_pago_nomina: f.periodicidad,
      dia_inicio_q1: Number(f.fechaInicioMes),
      dia_fin_q1: Number(f.fechaFinMes),
      dia_inicio_q2: Number(f.fechaInicioMes),
      dia_fin_q2: Number(f.fechaFinMes),
      ...jornalUnico,
      ...jornalUnicoTerceros,
      ...complemento,
    };
  }
  return {
    tipo_pago_nomina: f.periodicidad,
    dia_inicio_q1: Number(f.fechaInicioQuincena1),
    dia_fin_q1: Number(f.fechaFinQuincena1),
    dia_inicio_q2: Number(f.fechaInicioQuincena2),
    dia_fin_q2: Number(f.fechaFinQuincena2),
    ...jornalUnico,
    ...jornalUnicoTerceros,
    ...complemento,
  };
}

const DIAS = Array.from({ length: 31 }, (_, i) => i + 1);

function DiaSelect({
  id, label, value, onChange,
}: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {DIAS.map((dia) => (
            <SelectItem key={dia} value={String(dia)}>Día {dia}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Un período de corte: día de inicio, día de fin y el rango en texto. */
function Periodo({
  titulo, idPrefijo, inicio, fin, onInicio, onFin,
}: {
  titulo: string;
  idPrefijo: string;
  inicio: string;
  fin: string;
  onInicio: (v: string) => void;
  onFin: (v: string) => void;
}) {
  return (
    <div className="rounded-lg bg-muted/60 p-4">
      <p className="mb-3 text-sm font-semibold text-foreground">{titulo}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <DiaSelect id={`${idPrefijo}-inicio`} label="Día de inicio" value={inicio} onChange={onInicio} />
        <DiaSelect id={`${idPrefijo}-fin`} label="Día de fin" value={fin} onChange={onFin} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Período: del {inicio} al {fin} de cada mes
      </p>
    </div>
  );
}

export function ParametrosNominaTab() {
  const [parametros, setParametros] = useState<FormState>(FORM_VACIO);
  const [loading, setLoading] = useState(true);
  /**
   * Lo que el GET trajo en `jornal_unico_diario_desde`. `undefined` = el
   * backend todavía no expone el campo, y entonces no se manda en el PUT.
   */
  const [jornalUnicoCargado, setJornalUnicoCargado] = useState<string | null | undefined>(undefined);
  /** Lo que el GET trajo en `complemento_smlv_modo`. `undefined` = sin desplegar. */
  const [complementoCargado, setComplementoCargado] = useState<ComplementoSmlvModo | undefined>(undefined);
  /**
   * Lo que el GET trajo en `jornal_unico_diario_terceros_desde` (2026-12-21).
   * `undefined` = backend sin desplegar, y entonces el campo ni se muestra ni
   * se manda.
   */
  const [tercerosCargado, setTercerosCargado] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    cached('config:parametros-nomina', () => configuracionApi.configuracionNomina.obtener())
      .then((res) => {
        setParametros(apiToForm(res.data));
        setJornalUnicoCargado(res.data.jornal_unico_diario_desde);
        setComplementoCargado(res.data.complemento_smlv_modo);
        setTercerosCargado(res.data.jornal_unico_diario_terceros_desde);
      })
      .catch((e: any) => {
        toast.error(e?.message ?? 'No se pudieron cargar los parámetros de nómina');
      })
      .finally(() => setLoading(false));
  }, []);

  const cambiar = (campo: keyof typeof parametros) => (valor: string) =>
    setParametros((prev) => ({ ...prev, [campo]: valor }));

  const handleSave = async () => {
    if (parametros.jornalUnicoActivo && !parametros.jornalUnicoDesde) {
      toast.error('Elige la fecha desde la que aplica el jornal único por día');
      return;
    }
    try {
      const res = await configuracionApi.configuracionNomina.actualizar(
        formToPayload(parametros, jornalUnicoCargado, complementoCargado, tercerosCargado),
      );
      // El PUT devuelve la configuración completa, pero si no hace eco del
      // campo nuevo, rehidratar a secas apagaría el interruptor justo después
      // del toast de éxito. Ahí se conserva lo que el usuario dejó puesto.
      const eco = res.data.jornal_unico_diario_desde;
      const ecoComplemento = res.data.complemento_smlv_modo;
      setParametros((prev) => {
        const desdeApi = apiToForm(res.data);
        return {
          ...desdeApi,
          ...(eco === undefined
            ? { jornalUnicoActivo: prev.jornalUnicoActivo, jornalUnicoDesde: prev.jornalUnicoDesde }
            : {}),
          /* Mismo criterio para la vigencia de contratistas: sin eco del
             backend, lo que el usuario escribio se conserva en pantalla. */
          ...(res.data.jornal_unico_diario_terceros_desde === undefined
            ? { jornalUnicoTercerosDesde: prev.jornalUnicoTercerosDesde }
            : {}),
          ...(ecoComplemento === undefined
            ? { complementoSmlvModo: prev.complementoSmlvModo }
            : {}),
        };
      });
      if (eco !== undefined) setJornalUnicoCargado(eco);
      if (ecoComplemento !== undefined) setComplementoCargado(ecoComplemento);
      // Dos cachés guardan esta misma configuración. Sin invalidarlas, volver
      // al tab dentro del TTL o abrir Horas extras muestra el valor viejo.
      invalidate('config:parametros-nomina');
      sessionStorage.removeItem('palmapp_cfg_configuracion_nomina_v1');
      toast.success(res.message ?? 'Parámetros de nómina guardados correctamente');
    } catch (e: any) {
      if (e?.code === ConfiguracionErrorCodes.CORTE_QUINCENA_INVALIDO) {
        const msg = e?.errors
          ? (Object.values(e.errors).flat()[0] as string | undefined)
          : undefined;
        toast.error(msg ?? 'Las fechas de corte de quincena no son coherentes');
      } else if (e?.errors) {
        const primero = Object.values(e.errors).flat()[0];
        toast.error(typeof primero === 'string' ? primero : 'Error de validación');
      } else {
        toast.error(e?.message ?? 'No se pudieron guardar los cambios');
      }
    }
  };

  return (
    <TabLoadingGate loading={loading} message="Cargando parámetros de nómina…">
    <div className="space-y-6">
      <ConfigSection title="Periodicidad" description="Cada cuánto se procesa la nómina.">
        <div className="max-w-sm space-y-2">
          <Label htmlFor="periodicidad">
            Periodicidad de la nómina <span className="text-destructive">*</span>
          </Label>
          <Select
            value={parametros.periodicidad}
            onValueChange={(value: TipoPagoNomina) =>
              setParametros((prev) => ({ ...prev, periodicidad: value }))
            }
          >
            <SelectTrigger id="periodicidad">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="QUINCENAL">Quincenal</SelectItem>
              <SelectItem value="MENSUAL">Mensual</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {parametros.periodicidad === 'QUINCENAL'
              ? 'La nómina se procesará dos veces al mes'
              : 'La nómina se procesará una vez al mes'}
          </p>
        </div>
      </ConfigSection>

      <ConfigSection
        title="Fechas de corte"
        description="Días que abren y cierran cada período de pago."
      >
        <div className="space-y-4">
          {parametros.periodicidad === 'QUINCENAL' ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <Periodo
                titulo="Primera quincena"
                idPrefijo="q1"
                inicio={parametros.fechaInicioQuincena1}
                fin={parametros.fechaFinQuincena1}
                onInicio={cambiar('fechaInicioQuincena1')}
                onFin={cambiar('fechaFinQuincena1')}
              />
              <Periodo
                titulo="Segunda quincena"
                idPrefijo="q2"
                inicio={parametros.fechaInicioQuincena2}
                fin={parametros.fechaFinQuincena2}
                onInicio={cambiar('fechaInicioQuincena2')}
                onFin={cambiar('fechaFinQuincena2')}
              />
            </div>
          ) : (
            <div className="max-w-xl">
              <Periodo
                titulo="Período mensual"
                idPrefijo="mes"
                inicio={parametros.fechaInicioMes}
                fin={parametros.fechaFinMes}
                onInicio={cambiar('fechaInicioMes')}
                onFin={cambiar('fechaFinMes')}
              />
            </div>
          )}

          <div className="flex gap-2.5 rounded-lg bg-info-soft px-4 py-3 text-sm text-info">
            <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
            <p>
              Estos parámetros definen los períodos de corte para procesar la nómina.
              Revisa que las fechas coincidan con las políticas de pago de tu empresa.
            </p>
          </div>
        </div>
      </ConfigSection>

      <ConfigSection
        title="Jornal único por día"
        description="Cuando un colaborador de producción registra varias labores de jornal el mismo día, la nómina paga solo la de mayor valor."
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-4">
            <div>
              <p className="text-sm font-medium text-foreground">
                Pagar un solo jornal por día
              </p>
              <p className="text-xs text-muted-foreground">
                Las demás labores de jornal del mismo día quedan registradas y pagan $0.
              </p>
            </div>
            <Switch
              checked={parametros.jornalUnicoActivo}
              onCheckedChange={(valor) =>
                setParametros((prev) => ({ ...prev, jornalUnicoActivo: valor }))
              }
            />
          </div>

          {parametros.jornalUnicoActivo && (
            <div className="flex flex-wrap gap-6">
              <div className="max-w-xs space-y-2">
                <Label htmlFor="jornal-unico-desde">Aplica desde</Label>
                <Input
                  id="jornal-unico-desde"
                  type="date"
                  value={parametros.jornalUnicoDesde}
                  onChange={(e) =>
                    setParametros((prev) => ({ ...prev, jornalUnicoDesde: e.target.value }))
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Los días anteriores a esta fecha se liquidan como siempre.
                </p>
              </div>
              {/* 2026-12-21 — Los operarios de contratista tienen su propia
                  fecha para no mover el desglose de actas ya liquidadas. Si el
                  backend todavia no expone el campo, el formulario no lo
                  muestra ni lo manda. */}
              {tercerosCargado !== undefined && (
                <div className="max-w-xs space-y-2">
                  <Label htmlFor="jornal-unico-terceros-desde">Contratistas: desde</Label>
                  <Input
                    id="jornal-unico-terceros-desde"
                    type="date"
                    value={parametros.jornalUnicoTercerosDesde}
                    onChange={(e) =>
                      setParametros((prev) => ({
                        ...prev,
                        jornalUnicoTercerosDesde: e.target.value,
                      }))
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    Vacío: la regla no aplica a los operarios de contratista.
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2.5 rounded-lg bg-info-soft px-4 py-3 text-sm text-info">
            <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
            <p>
              Aplica solo a colaboradores de producción y a labores con pago por jornal.
              Las labores por palma se siguen sumando todas y la cosecha se paga aparte.
              No afecta operarios de terceros, colaboradores de salario fijo ni nóminas
              ya cerradas. Si la fecha cae dentro de una nómina abierta con colaboradores
              ya liquidados, esas liquidaciones conservan su total hasta que se vuelvan
              a liquidar.
            </p>
          </div>
        </div>
      </ConfigSection>

      <ConfigSection
        title="Complemento de salario mínimo"
        description="A un colaborador de producción que no alcanza el salario mínimo proporcional a sus días, la nómina le paga la diferencia. Esto define cómo arranca el interruptor en cada liquidación."
      >
        <div className="space-y-4">
          <div className="max-w-sm space-y-2">
            <Label htmlFor="complemento-smlv-modo">Cuándo se aplica</Label>
            <Select
              value={parametros.complementoSmlvModo}
              onValueChange={(valor: ComplementoSmlvModo) =>
                setParametros((prev) => ({ ...prev, complementoSmlvModo: valor }))
              }
            >
              <SelectTrigger id="complemento-smlv-modo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="POR_PERIODO">Aplicar en cada nómina</SelectItem>
                <SelectItem value="CIERRE_DE_MES">Aplicar solo al cierre de mes</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {parametros.complementoSmlvModo === 'POR_PERIODO'
                ? 'El interruptor nace encendido en toda nómina. Es el comportamiento de siempre.'
                : 'Nace apagado en las quincenas intermedias y encendido en la nómina que termina el último día del mes, que ajusta el mes completo.'}
            </p>
          </div>

          <div className="flex gap-2.5 rounded-lg bg-info-soft px-4 py-3 text-sm text-info">
            <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
            <p>
              Es solo el valor inicial: quien liquida puede cambiarlo colaborador por
              colaborador en cualquier nómina. No modifica nóminas ya liquidadas. Aunque el
              complemento no se pague, salud y pensión se siguen cotizando sobre el mínimo
              proporcional.
            </p>
          </div>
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
