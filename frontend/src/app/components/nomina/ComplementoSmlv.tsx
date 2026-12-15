import { Loader2 } from 'lucide-react';
import { Switch } from '../ui/switch';
import { Badge } from '../ui/badge';
import { formatFecha } from '../../utils/fecha';
import type { GarantiaSmlv, ParametrosLegalesPreview } from '../../../api/nomina';
import { cop } from '../../lib/formato';

/**
 * Complemento de salario mínimo opcional (2026-12-01, API_NOMINA §5.1).
 *
 * A un colaborador de producción que no alcanza el mínimo proporcional a sus
 * días, la nómina le paga la diferencia (CST 145-146). Dejó de ser automático:
 * el liquidador decide por fila, y la nómina que cierra el mes mide el piso
 * sobre el mes acumulado en vez de sobre la quincena.
 *
 * Todo el cálculo lo hace el backend. Acá solo se pinta la decisión y se
 * vuelve a pedir el preview cuando el usuario mueve el interruptor.
 */

const pesos = (n: number) => cop(n);

/** El interruptor, con lo que paga al lado y el resumen del mes debajo. */
export function InterruptorComplementoSmlv({
  garantia,
  parametrosLegales,
  onCambiar,
  simulando = false,
  deshabilitado = false,
}: {
  garantia?: GarantiaSmlv | null;
  /**
   * 2026-12-14 — Con qué salario mínimo se midió el piso. Se muestra el del
   * preview y no el de la configuración: una nómina de diciembre liquidada en
   * enero usa el del año de la nómina, no el que la finca ya actualizó.
   */
  parametrosLegales?: ParametrosLegalesPreview | null;
  onCambiar: (aplica: boolean) => void;
  /** `true` mientras el preview nuevo está en vuelo. */
  simulando?: boolean;
  /** La fila ya no admite cambios (nómina cerrada, por ejemplo). */
  deshabilitado?: boolean;
}) {
  // FIJO y operarios no tienen complemento: el backend manda `null`.
  if (!garantia) return null;

  const calculado = garantia.complemento_calculado ?? 0;
  const modificado = garantia.aplica !== garantia.aplica_por_defecto;

  return (
    <div className="space-y-3 rounded-lg border border-border p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
            Aplicar complemento de salario mínimo
            {modificado && (
              <Badge
                variant="info"
                title="La regla de la empresa dice lo contrario para esta nómina"
              >
                Modificado
              </Badge>
            )}
            {simulando && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
          </p>
          <p className="text-xs text-muted-foreground">
            {calculado > 0
              ? `Paga ${pesos(calculado)} para llegar al mínimo proporcional.`
              : 'No hay nada que completar: el período ya supera el mínimo.'}
          </p>
          <SalarioMinimoDelAnio parametros={parametrosLegales} />
        </div>
        <Switch
          checked={garantia.aplica}
          onCheckedChange={onCambiar}
          disabled={deshabilitado || simulando || calculado <= 0}
        />
      </div>

      <ResumenDelMes garantia={garantia} />
    </div>
  );
}

/**
 * El salario mínimo con el que se midió el piso, y de qué año es.
 *
 * El año solo se nombra cuando no es el vigente de la finca: ahí es donde la
 * cifra sorprende, porque en enero la finca ya cambió sus constantes y la
 * quincena de diciembre se sigue liquidando con las del año anterior.
 */
function SalarioMinimoDelAnio({
  parametros,
}: {
  parametros?: ParametrosLegalesPreview | null;
}) {
  if (!parametros) return null;

  const otroAnio = parametros.anio_config != null
    && parametros.anio_config !== parametros.anio;

  return (
    <p className="mt-0.5 text-xs text-muted-foreground">
      Mínimo mensual {otroAnio ? `de ${parametros.anio}` : 'vigente'}:
      {' '}{pesos(parametros.salario_minimo)}
    </p>
  );
}

/**
 * El mes acumulado, en la nómina que lo cierra. Es lo que explica por qué el
 * complemento de esta quincena no es el de su propio piso.
 */
function ResumenDelMes({ garantia }: { garantia: GarantiaSmlv }) {
  const mes = garantia.mes;
  if (!mes || mes.completo !== true) return null;

  return (
    <div className="space-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
      <p className="font-medium text-foreground">
        Esta nómina cierra el mes: el mínimo se mide sobre el mes completo
      </p>
      <p>
        {mes.dias ?? 0} día{(mes.dias ?? 0) !== 1 ? 's' : ''} ·
        {' '}devengado {pesos(mes.devengado ?? 0)} · mínimo {pesos(mes.piso ?? 0)}
        {(mes.faltante ?? 0) > 0 && <> · faltan {pesos(mes.faltante ?? 0)}</>}
      </p>
      {(mes.nominas?.length ?? 0) > 0 && (
        <ul className="space-y-0.5">
          {mes.nominas!.map((n) => (
            <li key={n.nomina_empleado_id}>
              {formatFecha(n.fecha_inicio)} a {formatFecha(n.fecha_fin)}:
              {' '}{pesos(n.devengado ?? 0)}
              {(n.complemento_smlv ?? 0) > 0 && <> (con {pesos(n.complemento_smlv ?? 0)} de complemento)</>}
              {(n.complemento_omitido ?? 0) > 0 && <> (sin {pesos(n.complemento_omitido ?? 0)} de complemento)</>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Por qué salud y pensión no bajan junto con el bruto.
 *
 * Sin esta nota el usuario ve un descuento del 9,4 % sobre lo pagado, calcula
 * el 8 % y cree que hay un error: la PILA no admite cotizar por debajo del
 * mínimo proporcional, se pague el complemento o no (§9.4).
 */
export function NotaCotizacionSmlv({ garantia }: { garantia?: GarantiaSmlv | null }) {
  const ibc = garantia?.ibc;
  if (!ibc?.cotiza_sobre_piso) return null;

  return (
    <p className="text-xs text-muted-foreground">
      Se cotiza sobre el mínimo proporcional: {pesos(ibc.base)}.
      {(ibc.ajuste_mes ?? 0) > 0 && (
        <> Base ajustada: {pesos(ibc.ajuste_mes ?? 0)} ya se cotizaron en una nómina anterior del mes.</>
      )}
    </p>
  );
}
