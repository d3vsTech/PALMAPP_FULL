import { AlertCircle, AlertTriangle, Info } from 'lucide-react';
import { Button } from '../ui/button';
import {
  severidadAdvertencia,
  tituloAdvertencia,
  type SeveridadAdvertencia,
} from '../../utils/advertenciasNomina';
import { Link } from 'react-router';
import type { PlanillaDelDiaEnBorrador, VacacionTrabajadaEnNomina } from '../../../api/nomina';
import { formatFecha } from '../../utils/fecha';
import { nombrePredio, planillasPorAprobar, rutaPlanilla } from '../../utils/planillasEnBorrador';
import { useAuth } from '../../contexts/AuthContext';

/**
 * Advertencias no bloqueantes de nómina (§5.1 y §6.1). Se usa en:
 *  - `LiquidarColaborador` para `PreviewLiquidacion.advertencias[]`
 *  - `NominaDetalle` para `Nomina.advertencias[]`
 *
 * Las separa en dos bloques, y esa separación es el punto: hasta ahora todas
 * se pintaban del mismo ámbar, así que "este colaborador liquida en cero" se
 * veía igual que "el calendario de festivos está desactualizado". Cuando todo
 * parece igual de urgente, nada lo parece.
 *
 * El código crudo dejó de encabezar el texto. En su lugar va un título legible
 * cuando lo hay; el detalle con nombres y fechas lo sigue mandando el backend.
 *
 * Si `items` es undefined o vacío no renderiza nada — el consumidor no necesita
 * envolver la llamada en un condicional.
 */
/**
 * El backend nombra estos dos campos distinto segun el endpoint: el preview
 * de §5.1 manda `{code, message}` y `GET /nominas/{id}` de §6.1 manda
 * `{codigo, mensaje}`. El banner acepta los dos y normaliza al leer; antes
 * solo miraba los de §6.1 y el recuadro del preview salia con el icono y
 * sin una sola letra.
 */
export interface AdvertenciaItem {
  codigo?: string;
  mensaje?: string;
  code?: string;
  message?: string;
  /**
   * PR-V2 — `VACACIONES_CON_TRABAJO_REGISTRADO` trae la vacación y el primer
   * día trabajado, para ofrecer interrumpirla ahí mismo (CST art. 188).
   */
  vacaciones?: VacacionTrabajadaEnNomina[];
  fecha_reintegro_sugerida?: string | null;
  interrumpible?: boolean;
  /**
   * 2026-12-01 — `PLANILLAS_SIN_APROBAR_EN_EL_RANGO`: las planillas sin
   * aprobar de días mixtos. `detalle` trae un día por entrada y
   * `colaborador_en_borrador` las de este colaborador.
   */
  detalle?: unknown;
  colaborador_en_borrador?: PlanillaDelDiaEnBorrador[];
  dias_mixtos?: number;
  /** `true` ⇒ este colaborador impedirá cerrar la nómina. */
  bloquea_cierre?: boolean;
}

const codigoDe = (a: AdvertenciaItem) => a.codigo ?? a.code ?? '';
const mensajeDe = (a: AdvertenciaItem) => a.mensaje ?? a.message ?? '';

interface Props {
  items?: AdvertenciaItem[];
  /** Ya no cambia nada: todos los avisos van en `text-sm`. */
  size?: 'sm' | 'md';
  /**
   * PR-V2 — Con esto, la advertencia de trabajo en días de vacaciones ofrece
   * el botón que abre el modal de interrupción. Sin esto solo muestra el
   * texto, que es lo que hace el detalle de la nómina.
   */
  onInterrumpirVacacion?: (v: VacacionTrabajadaEnNomina) => void;
}

const ESTILO: Record<SeveridadAdvertencia, { caja: string; texto: string; icono: string }> = {
  critica: {
    caja: 'bg-destructive-soft',
    texto: 'text-foreground',
    icono: 'text-destructive',
  },
  informativa: {
    caja: 'bg-warning-soft',
    texto: 'text-foreground',
    icono: 'text-warning',
  },
};

export function AdvertenciasBanner({ items, onInterrumpirVacacion }: Props) {
  if (!items || items.length === 0) return null;

  const criticas = items.filter((a) => severidadAdvertencia(codigoDe(a)) === 'critica');
  const informativas = items.filter((a) => severidadAdvertencia(codigoDe(a)) !== 'critica');

  return (
    <div className="space-y-2">
      <Bloque
        items={criticas}
        severidad="critica"
        onInterrumpirVacacion={onInterrumpirVacacion}
      />
      <Bloque
        items={informativas}
        severidad="informativa"
        onInterrumpirVacacion={onInterrumpirVacacion}
      />
    </div>
  );
}

/** Las acciones que la advertencia ofrece, hoy solo la interrupción. */
function AccionesVacacion({
  item,
  onInterrumpir,
}: {
  item: AdvertenciaItem;
  onInterrumpir: (v: VacacionTrabajadaEnNomina) => void;
}) {
  const vacaciones = item.vacaciones ?? [];
  const interrumpibles = vacaciones.filter((v) => v.interrumpible);
  if (interrumpibles.length === 0) return null;

  return (
    <div className="mt-1.5 flex flex-wrap gap-2">
      {interrumpibles.map((v) => (
        <Button
          key={v.vacacion_id}
          size="sm"
          variant="outline"
          className="h-7"
          onClick={() => onInterrumpir(v)}
          title={v.fecha_reintegro_sugerida
            ? `La planilla dice que volvió el ${formatFecha(v.fecha_reintegro_sugerida)}`
            : undefined}
        >
          Interrumpir {v.numero_comprobante}
        </Button>
      ))}
    </div>
  );
}

/**
 * Las planillas que hay que aprobar para que la falta desaparezca. Aprobar es
 * una acción de Operaciones con su propio permiso, así que acá solo se
 * enlaza a la planilla.
 */
function AccionesPlanillas({ item }: { item: AdvertenciaItem }) {
  const planillas = planillasPorAprobar(item.detalle, item.colaborador_en_borrador);
  if (planillas.length === 0) return null;

  return (
    <div className="mt-1.5 flex flex-wrap gap-2">
      {planillas.map((planilla) => (
        <Link
          key={planilla.operacion_id}
          to={rutaPlanilla(planilla.operacion_id)}
          className="inline-flex h-7 items-center rounded-md border border-border px-2.5 text-xs font-medium hover:bg-muted"
          title={planilla.registros != null
            ? `${planilla.registros} registro(s) sin aprobar`
            : undefined}
        >
          Abrir planilla
          {planilla.fecha ? ` del ${formatFecha(planilla.fecha)}` : ''}
          {' · '}{nombrePredio(planilla)}
        </Link>
      ))}
    </div>
  );
}

/**
 * 2026-12-14 — El backend no tiene el salario mínimo del año de esta nómina y
 * usó el de la finca. El arreglo vive en Constantes legales, así que el aviso
 * lleva ahí; sin el permiso de configuración el enlace no se pinta, porque
 * quien liquida no siempre puede entrar.
 */
function AccionConstantesLegales({ codigo }: { codigo: string }) {
  const { hasPermiso } = useAuth();
  if (codigo !== 'PARAMETROS_LEGALES_SIN_HISTORIAL') return null;
  if (!hasPermiso('configuracion.editar')) return null;

  return (
    <div className="mt-1.5">
      <Link
        to="/configuracion?seccion=parametros-legales"
        className="inline-flex h-7 items-center rounded-md border border-border px-2.5 text-xs font-medium hover:bg-muted"
      >
        Abrir constantes legales
      </Link>
    </div>
  );
}

function Bloque({
  items,
  severidad,
  onInterrumpirVacacion,
}: {
  items: AdvertenciaItem[];
  severidad: SeveridadAdvertencia;
  onInterrumpirVacacion?: (v: VacacionTrabajadaEnNomina) => void;
}) {
  if (items.length === 0) return null;

  const estilo = ESTILO[severidad];
  const Icono = severidad === 'critica' ? AlertTriangle : AlertCircle;

  // Un recuadro corto por aviso, como los avisos del diseño.
  return (
    <>
      {items.map((a, i) => {
        const codigo = codigoDe(a);
        const titulo = tituloAdvertencia(codigo);
        const mensaje = mensajeDe(a);
        return (
          <div key={`${codigo}-${i}`} className={`flex gap-2 rounded-lg p-3 ${estilo.caja}`}>
            <Icono className={`mt-0.5 h-4 w-4 shrink-0 ${estilo.icono}`} strokeWidth={2} />
            <div className={`min-w-0 flex-1 text-sm ${estilo.texto}`}>
              {titulo && <p className="font-medium">{titulo}</p>}
              {/* Sin título ni mensaje queda el código crudo: feo, pero
                  menos inútil que un recuadro vacío. */}
              <p className={titulo ? 'mt-0.5 text-muted-foreground' : undefined}>
                {mensaje || (titulo ? '' : codigo)}
              </p>
              {onInterrumpirVacacion && (a.vacaciones?.length ?? 0) > 0 && (
                <AccionesVacacion item={a} onInterrumpir={onInterrumpirVacacion} />
              )}
              <AccionesPlanillas item={a} />
              <AccionConstantesLegales codigo={codigo} />
            </div>
          </div>
        );
      })}
    </>
  );
}

/**
 * Aviso corto para el botón de confirmar, cuando hay algo que el usuario
 * debería resolver antes de liquidar. No bloquea: el backend tampoco lo hace.
 */
export function NotaAntesDeConfirmar({ items }: { items?: AdvertenciaItem[] }) {
  const criticas = (items ?? []).filter((a) => severidadAdvertencia(codigoDe(a)) === 'critica');
  // 2026-12-01 — Con esto el liquidador sabe antes de pulsar que la nómina no
  // va a cerrar: la fila se guarda, pero el cierre se detiene hasta aprobar la
  // planilla y volver a liquidarla.
  const frenaCierre = (items ?? []).some((a) => a.bloquea_cierre);
  if (criticas.length === 0 && !frenaCierre) return null;

  return (
    <div className="space-y-1 text-sm text-muted-foreground sm:text-right">
      {criticas.length > 0 && (
        <p className="flex items-start gap-2 sm:justify-end">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-destructive" strokeWidth={2} />
          Revise {criticas.length === 1 ? 'la advertencia' : `las ${criticas.length} advertencias`} de
          arriba antes de confirmar.
        </p>
      )}
      {frenaCierre && (
        <p className="flex items-start gap-2 sm:justify-end">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-destructive" strokeWidth={2} />
          La nómina no se va a poder cerrar hasta resolverlo y volver a liquidar
          a este colaborador.
        </p>
      )}
    </div>
  );
}
