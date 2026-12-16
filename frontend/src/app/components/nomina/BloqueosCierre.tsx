/**
 * Lo que hoy impediría cerrar la nómina (API_NOMINA §3.6 y §6.1).
 *
 * Los tres bloqueos viejos se explican con una línea de texto. Los dos nuevos
 * no, y por motivos distintos:
 *
 * - `NOMINA_CON_NOVEDADES_PENDIENTES` (PR-N8) trae `colaboradores[]` porque la
 *   novedad se registró **después** de liquidar su fila, así que aprobarla no
 *   basta y hay que volver a liquidar a esa persona.
 * - `NOMINA_CON_VACACION_TRABAJADA` (PR-V2) trae la vacación y su fecha de
 *   reintegro sugerida: o el colaborador volvió antes y hay que interrumpirla
 *   (CST art. 188), o la planilla está mal. Es el único bloqueo forzable, y
 *   hay que resolverlo antes de cerrar: después, los días devueltos quedan en
 *   una nómina inmutable y la interrupción ya no es posible.
 * - `NOMINA_CON_PLANILLAS_EN_BORRADOR` (2026-12-01) trae a los colaboradores
 *   registrados en una planilla sin aprobar de un día que ya tiene otra
 *   aprobada: su fila se liquidó con una falta que no existe. Se resuelve
 *   aprobando esa planilla y volviendo a liquidarlos; es forzable con motivo.
 * - `NOVEDADES_DESACTUALIZADAS_EN_NOMINA` (2026-12-16) trae las filas que se
 *   liquidaron con horas extra o ausencias distintas de las de hoy. No se
 *   fuerza: cerrar así dejaría esa novedad marcada como pagada sin haberse
 *   pagado. Se resuelve volviendo a liquidar esas filas.
 * - `NOMINA_BAJO_MINIMO_MENSUAL` (2026-12-01) trae el mes de cada colaborador
 *   que quedó bajo el mínimo proporcional: la salida normal es volver a
 *   liquidar su fila con el complemento encendido. También es forzable, y a
 *   diferencia del de la vacación no exige motivo.
 */
import { Link } from 'react-router';
import { Ban } from 'lucide-react';
import { Button } from '../ui/button';
import type {
  BloqueoCierre,
  ColaboradorBajoMinimoMensual,
  ColaboradorEnPlanillaBorrador,
  ColaboradorConNovedadesPendientes,
  ColaboradorConVacacionTrabajada,
  ColaboradorConNovedadesDesactualizadas,
  VacacionTrabajadaEnNomina,
} from '../../../api/nomina';
import { NominaErrorCodes } from '../../../api/nomina';
import { formatFecha } from '../../utils/fecha';
import { nombrePredio, rutaPlanilla } from '../../utils/planillasEnBorrador';
import { cop } from '../../lib/formato';

/** Un rango de un solo día se lee mejor sin repetir la fecha. */
function rango(desde: string, hasta: string): string {
  const inicio = formatFecha(desde);
  return desde === hasta ? inicio : `${inicio} a ${formatFecha(hasta)}`;
}

function FilaColaborador({ col }: { col: ColaboradorConNovedadesPendientes }) {
  const ausencias = col.ausencias ?? [];
  const vacaciones = col.vacaciones ?? [];

  return (
    <li className="rounded-md bg-card p-3">
      <p className="text-sm font-medium text-foreground">{col.nombre_completo}</p>
      <p className="text-xs text-muted-foreground">{col.documento}</p>
      <ul className="mt-1.5 space-y-1">
        {ausencias.map((a) => (
          <li key={`a-${a.id}`} className="flex flex-wrap items-baseline gap-x-2 text-xs">
            <span className="text-foreground">{a.motivo?.nombre ?? a.tipo}</span>
            <span className="text-muted-foreground">{rango(a.fecha_inicio, a.fecha_fin)}</span>
            <Link
              to={`/novedades?novedad=${a.id}&fuente=AUSENCIA`}
              className="underline underline-offset-2"
            >
              Revisar
            </Link>
          </li>
        ))}
        {vacaciones.map((v) => (
          <li key={`v-${v.id}`} className="flex flex-wrap items-baseline gap-x-2 text-xs">
            <span className="text-foreground">Solicitud {v.numero_comprobante}</span>
            <span className="text-muted-foreground">{rango(v.fecha_inicio, v.fecha_fin)}</span>
            <Link to="/liquidaciones?tab=vacaciones" className="underline underline-offset-2">
              Liquidar o rechazar
            </Link>
          </li>
        ))}
      </ul>
    </li>
  );
}

/** Por qué una vacación no se puede interrumpir, en palabras del liquidador. */
const NO_INTERRUMPIBLE: Record<string, string> = {
  SIN_DISFRUTE: 'Trabajó desde el primer día: lo que corresponde es anularla.',
  YA_INTERRUMPIDA: 'Ya se interrumpió una vez.',
  HISTORICO: 'Es un registro histórico: no se interrumpe.',
  ESTADO: 'Su estado no admite interrupción.',
};

function FilaVacacionTrabajada({
  col,
  onInterrumpir,
}: {
  col: ColaboradorConVacacionTrabajada;
  onInterrumpir?: (v: VacacionTrabajadaEnNomina) => void;
}) {
  return (
    <li className="rounded-md bg-card p-3">
      <p className="text-sm font-medium text-foreground">{col.nombre_completo}</p>
      <p className="text-xs text-muted-foreground">{col.documento}</p>
      <ul className="mt-1.5 space-y-1.5">
        {(col.vacaciones ?? []).map((v) => (
          <li key={`vt-${v.vacacion_id}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="text-foreground">{v.numero_comprobante}</span>
            {v.fecha_desde && v.fecha_hasta && (
              <span className="text-muted-foreground">{rango(v.fecha_desde, v.fecha_hasta)}</span>
            )}
            <span className="text-muted-foreground">
              {(v.fechas?.length ?? 0)} día(s) con trabajo
            </span>
            {v.interrumpible && onInterrumpir ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7"
                onClick={() => onInterrumpir(v)}
                title={v.fecha_reintegro_sugerida
                  ? `La planilla dice que volvió el ${formatFecha(v.fecha_reintegro_sugerida)}`
                  : undefined}
              >
                Interrumpir vacación
              </Button>
            ) : (
              <span className="text-muted-foreground">
                {NO_INTERRUMPIBLE[v.motivo_no_interrumpible ?? ''] ?? 'Revise la planilla.'}
              </span>
            )}
          </li>
        ))}
      </ul>
    </li>
  );
}

/**
 * El mes de un colaborador que quedó bajo el mínimo (2026-12-01).
 *
 * Las tres cifras son el argumento: lo que ganó en el mes, el mínimo que le
 * corresponde por sus días y la diferencia que nadie pagó.
 */
function FilaBajoMinimo({
  col,
  rutaReliquidar,
}: {
  col: ColaboradorBajoMinimoMensual;
  rutaReliquidar?: (nominaEmpleadoId: number) => string;
}) {
  const pesos = (n: number) => cop(n);

  return (
    <li className="rounded-md bg-card p-3">
      <p className="text-sm font-medium text-foreground">{col.nombre_completo}</p>
      <p className="text-xs text-muted-foreground">{col.documento}</p>
      <p className="mt-1.5 text-xs text-muted-foreground">
        {col.dias_mes} día{col.dias_mes !== 1 ? 's' : ''} en el mes · devengado
        {' '}{pesos(col.devengado_mes)} · mínimo {pesos(col.piso_mes)} · faltan
        {' '}<span className="font-medium text-foreground">{pesos(col.faltante)}</span>
      </p>
      {rutaReliquidar && (
        <Link
          to={rutaReliquidar(col.nomina_empleado_id)}
          className="mt-1 inline-block text-xs underline underline-offset-2"
        >
          Volver a liquidar con el complemento
        </Link>
      )}
    </li>
  );
}

/**
 * Un colaborador al que la nómina le puso una falta porque su planilla sigue
 * sin aprobar (2026-12-01). Lo que hay que hacer está en los dos enlaces:
 * abrir la planilla y, después de aprobarla, volver a liquidar la fila.
 */
function FilaEnPlanillaBorrador({
  col,
  rutaReliquidar,
}: {
  col: ColaboradorEnPlanillaBorrador;
  rutaReliquidar?: (nominaEmpleadoId: number) => string;
}) {
  return (
    <li className="rounded-md bg-card p-3">
      <p className="text-sm font-medium text-foreground">{col.nombre_completo}</p>
      <p className="text-xs text-muted-foreground">{col.documento}</p>
      <ul className="mt-1.5 space-y-1">
        {(col.planillas ?? []).map((planilla) => (
          <li key={planilla.operacion_id} className="flex flex-wrap items-baseline gap-x-2 text-xs">
            <span className="text-foreground">
              {planilla.fecha ? formatFecha(planilla.fecha) : 'Planilla'}
            </span>
            <span className="text-muted-foreground">{nombrePredio(planilla)}</span>
            <Link
              to={rutaPlanilla(planilla.operacion_id)}
              className="underline underline-offset-2"
            >
              Abrir planilla
            </Link>
          </li>
        ))}
      </ul>
      {rutaReliquidar && (
        <Link
          to={rutaReliquidar(col.nomina_empleado_id)}
          className="mt-1 inline-block text-xs underline underline-offset-2"
        >
          Volver a liquidar
        </Link>
      )}
    </li>
  );
}

/** Qué le pasó a la novedad, en palabras del liquidador (2026-12-16). */
const CAMBIO: Record<string, string> = {
  AGREGADA: 'se aprobó después de liquidar',
  MODIFICADA: 'se editó después de liquidar',
  RETIRADA: 'se rechazó o se borró después de liquidar',
};

/**
 * Una fila que se liquidó con novedades que hoy son otras (2026-12-16).
 *
 * `resumen` ya dice qué cambió en una frase; debajo va el detalle de cada
 * novedad, que es lo que permite decidir sin salir a buscarla. No hay nada
 * que aprobar: la novedad ya está decidida, lo que quedó viejo es el cálculo.
 */
function FilaNovedadDesactualizada({
  col,
  rutaReliquidar,
}: {
  col: ColaboradorConNovedadesDesactualizadas;
  rutaReliquidar?: (nominaEmpleadoId: number) => string;
}) {
  const horas = col.horas_extra ?? [];
  const ausencias = col.ausencias ?? [];

  return (
    <li className="rounded-md bg-card p-3">
      <p className="text-sm font-medium text-foreground">{col.nombre_completo}</p>
      <p className="text-xs text-muted-foreground">{col.documento}</p>
      {col.resumen && <p className="mt-1 text-xs text-foreground">{col.resumen}</p>}
      <ul className="mt-1.5 space-y-1">
        {horas.map((h) => (
          <li key={`he-${h.id}`} className="flex flex-wrap items-baseline gap-x-2 text-xs">
            <span className="text-foreground">
              {h.codigo ? `Hora extra ${h.codigo}` : 'Hora extra'}
            </span>
            {h.fecha && <span className="text-muted-foreground">{formatFecha(h.fecha)}</span>}
            {h.cantidad_horas != null && (
              <span className="text-muted-foreground tabular-nums">{h.cantidad_horas} h</span>
            )}
            <span className="text-muted-foreground">{CAMBIO[h.cambio] ?? h.cambio}</span>
          </li>
        ))}
        {ausencias.map((a) => (
          <li key={`au-${a.id}`} className="flex flex-wrap items-baseline gap-x-2 text-xs">
            <span className="text-foreground">{a.numero ?? a.tipo ?? 'Ausencia'}</span>
            {a.fecha_inicio && a.fecha_fin && (
              <span className="text-muted-foreground">{rango(a.fecha_inicio, a.fecha_fin)}</span>
            )}
            <span className="text-muted-foreground">{CAMBIO[a.cambio] ?? a.cambio}</span>
            {a.cambio !== 'RETIRADA' && (
              <Link
                to={`/novedades?novedad=${a.id}&fuente=AUSENCIA`}
                className="underline underline-offset-2"
              >
                Revisar
              </Link>
            )}
          </li>
        ))}
      </ul>
      {rutaReliquidar && (
        <Link
          to={rutaReliquidar(col.nomina_empleado_id)}
          className="mt-1 inline-block text-xs underline underline-offset-2"
        >
          Volver a liquidar
        </Link>
      )}
    </li>
  );
}

export function BloqueosCierre({
  bloqueos,
  onInterrumpir,
  rutaReliquidar,
}: {
  bloqueos: BloqueoCierre[];
  /** PR-V2 — Abre el modal de interrupción con la fecha que sugiere la planilla. */
  onInterrumpir?: (v: VacacionTrabajadaEnNomina) => void;
  /**
   * 2026-12-01 — Ruta para volver a liquidar una fila. La arma el consumidor
   * porque este componente no conoce el id de la nómina.
   */
  rutaReliquidar?: (nominaEmpleadoId: number) => string;
}) {
  if (bloqueos.length === 0) return null;

  return (
    <div className="flex gap-2 rounded-lg bg-destructive-soft p-3">
      <Ban className="mt-0.5 h-4 w-4 shrink-0 text-destructive" strokeWidth={2} />
      <div className="min-w-0 flex-1 text-sm text-foreground">
        <p className="font-medium">
          {bloqueos.length === 1
            ? 'Hay algo que impide cerrar'
            : `Hay ${bloqueos.length} cosas que impiden cerrar`}
        </p>
        <ul className="mt-2 space-y-2">
          {bloqueos.map((b) => {
            const esVacacionTrabajada = b.code === NominaErrorCodes.NOMINA_CON_VACACION_TRABAJADA;
            const esBajoMinimo = b.code === NominaErrorCodes.NOMINA_BAJO_MINIMO_MENSUAL;
            const esPlanillaBorrador = b.code === NominaErrorCodes.NOMINA_CON_PLANILLAS_EN_BORRADOR;
            const esNovedadVieja = b.code === NominaErrorCodes.NOVEDADES_DESACTUALIZADAS_EN_NOMINA;
            const colaboradores = b.colaboradores ?? [];
            return (
              <li key={b.code}>
                <p>{b.mensaje ?? b.message}</p>
                {colaboradores.length > 0 && (
                  <>
                    <ul className="mt-2 space-y-2">
                      {esVacacionTrabajada && (colaboradores as ColaboradorConVacacionTrabajada[]).map((c) => (
                        <FilaVacacionTrabajada
                          key={c.nomina_empleado_id}
                          col={c}
                          onInterrumpir={onInterrumpir}
                        />
                      ))}
                      {esBajoMinimo && (colaboradores as ColaboradorBajoMinimoMensual[]).map((c) => (
                        <FilaBajoMinimo
                          key={c.nomina_empleado_id}
                          col={c}
                          rutaReliquidar={rutaReliquidar}
                        />
                      ))}
                      {esPlanillaBorrador && (colaboradores as ColaboradorEnPlanillaBorrador[]).map((c) => (
                        <FilaEnPlanillaBorrador
                          key={c.nomina_empleado_id}
                          col={c}
                          rutaReliquidar={rutaReliquidar}
                        />
                      ))}
                      {esNovedadVieja && (colaboradores as ColaboradorConNovedadesDesactualizadas[]).map((c) => (
                        <FilaNovedadDesactualizada
                          key={c.nomina_empleado_id}
                          col={c}
                          rutaReliquidar={rutaReliquidar}
                        />
                      ))}
                      {!esVacacionTrabajada && !esBajoMinimo && !esPlanillaBorrador && !esNovedadVieja
                        && (colaboradores as ColaboradorConNovedadesPendientes[]).map((c) => (
                          <FilaColaborador key={c.nomina_empleado_id} col={c} />
                        ))}
                    </ul>
                    {/* §6.1 — La fila ya liquidada quedó vieja: decidir la novedad
                        o interrumpir la vacación no la recalcula. */}
                    <p className="mt-2 text-muted-foreground">
                      {esVacacionTrabajada
                        && 'Después de interrumpir la vacación o corregir la planilla, vuelva a liquidar a esos colaboradores.'}
                      {esBajoMinimo
                        && 'Encienda el complemento de salario mínimo al volver a liquidar, o cierre aceptando pagar por debajo del mínimo.'}
                      {esPlanillaBorrador
                        && 'Apruebe esas planillas y vuelva a liquidar a esos colaboradores: al liquidar al último, la nómina se cierra sola.'}
                      {esNovedadVieja
                        && 'Vuelva a liquidar esas filas para que el cálculo tome las novedades de hoy: al liquidar la última, la nómina se cierra sola.'}
                      {!esVacacionTrabajada && !esBajoMinimo && !esPlanillaBorrador && !esNovedadVieja
                        && 'Después de decidir cada novedad, vuelva a liquidar a esos colaboradores.'}
                    </p>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
