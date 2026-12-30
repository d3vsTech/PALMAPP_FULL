import { Loader2, RotateCcw, X } from 'lucide-react';
import { Badge } from '../ui/badge';
import { Label } from '../ui/label';
import { Input } from '../ui/input';
import { formatFecha } from '../../utils/fecha';
import { cop } from '../../lib/formato';
import type {
  ClaveDeduccionLegal,
  ConceptoLegalPreview,
  DeduccionLegalExcluidaLinea,
  DeduccionesLegalesExcluidas,
  ExclusionDeduccionesLegales,
} from '../../../api/nomina';

/**
 * Liquidar sin descontar salud o pensión (2026-12-30, API_NOMINA §5.3).
 *
 * La ley obliga a hacer esos descuentos, así que el backend exige el permiso
 * `nomina.excluir_deducciones` y deja registrado qué se quitó, cuánto, quién y
 * cuándo. Acá se pinta la decisión y se vuelve a pedir el preview; el backend
 * recalcula deducciones y neto, el front no suma nada a mano.
 */

const MOTIVO_MAX = 500;

/** Las filas de salud, pensión y FSP, con el control de quitar o restablecer. */
export function FilasDeduccionesLegales({
  conceptos,
  exclusion,
  onCambiar,
  simulando = false,
  deshabilitado = false,
}: {
  conceptos: ConceptoLegalPreview[];
  /** Ausente en un backend anterior al cambio: se pinta sin controles. */
  exclusion?: ExclusionDeduccionesLegales;
  onCambiar: (claves: ClaveDeduccionLegal[]) => void;
  simulando?: boolean;
  deshabilitado?: boolean;
}) {
  const excluidas = exclusion?.excluidas ?? [];
  const puede = exclusion?.puede_excluir === true;

  const alternar = (clave: ClaveDeduccionLegal) => {
    const siguiente = excluidas.includes(clave)
      ? excluidas.filter((c) => c !== clave)
      : [...excluidas, clave];
    onCambiar(siguiente);
  };

  return (
    <div className="space-y-2 empty:hidden">
      {conceptos.map((c) => (
        <FilaDeduccionLegal
          key={c.concepto_id}
          concepto={c}
          puedeExcluir={puede && !!c.clave}
          simulando={simulando}
          deshabilitado={deshabilitado}
          onAlternar={() => c.clave && alternar(c.clave)}
        />
      ))}
    </div>
  );
}

/** Una deducción legal: normal, o tachada con lo que se dejó de descontar. */
function FilaDeduccionLegal({
  concepto,
  puedeExcluir,
  simulando,
  deshabilitado,
  onAlternar,
}: {
  concepto: ConceptoLegalPreview;
  puedeExcluir: boolean;
  simulando: boolean;
  deshabilitado: boolean;
  onAlternar: () => void;
}) {
  const excluido = concepto.excluido === true;

  return (
    <div className="space-y-0.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className={excluido ? 'text-muted-foreground line-through' : 'text-muted-foreground'}>
          {concepto.nombre}
        </span>
        <span className="flex items-center gap-2">
          <span
            className={
              excluido
                ? 'tabular-nums text-muted-foreground'
                : 'font-medium tabular-nums text-foreground'
            }
          >
            {cop(concepto.valor)}
          </span>
          {puedeExcluir && (
            <BotonExclusion
              excluido={excluido}
              nombre={concepto.nombre}
              disabled={deshabilitado || simulando}
              onClick={onAlternar}
            />
          )}
        </span>
      </div>
      {excluido && (
        <p className="text-xs text-warning">
          No se descuenta — {cop(concepto.valor_no_descontado ?? 0)} que mandaba la ley
        </p>
      )}
    </div>
  );
}

/** El botón de quitar o restablecer, con su texto de ayuda. */
function BotonExclusion({
  excluido,
  nombre,
  disabled,
  onClick,
}: {
  excluido: boolean;
  nombre: string;
  disabled: boolean;
  onClick: () => void;
}) {
  const titulo = excluido
    ? `Volver a descontar ${nombre}`
    : `Liquidar sin descontar ${nombre}`;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={titulo}
      aria-label={titulo}
      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
    >
      {disabled && !excluido
        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
        : excluido
          ? <RotateCcw className="h-3.5 w-3.5" />
          : <X className="h-3.5 w-3.5" />}
      {/* Quitar es una X y nada más: el renglón ya dice de qué deducción se
          trata. Restablecer sí lleva texto porque no se adivina. */}
      {excluido && 'Restablecer'}
    </button>
  );
}

/**
 * El motivo: editable mientras la decisión es nueva, en lectura cuando ya
 * quedó guardada en la fila.
 */
export function MotivoExclusionDeducciones({
  exclusion,
  motivo,
  onMotivo,
  error,
  deshabilitado = false,
}: {
  exclusion?: ExclusionDeduccionesLegales;
  motivo: string;
  onMotivo: (valor: string) => void;
  /** Mensaje 422 del backend para `motivo_exclusion_deducciones`. */
  error?: string | null;
  deshabilitado?: boolean;
}) {
  if (!exclusion || exclusion.excluidas.length === 0) return null;

  if (!exclusion.cambia) return <DecisionGuardada exclusion={exclusion} />;

  return (
    <div className="space-y-1">
      <Label htmlFor="motivo-exclusion-deducciones" className="text-xs text-muted-foreground">
        Motivo <span className="text-muted-foreground">(opcional)</span>
      </Label>
      <Input
        id="motivo-exclusion-deducciones"
        value={motivo}
        onChange={(e) => onMotivo(e.target.value.slice(0, MOTIVO_MAX))}
        maxLength={MOTIVO_MAX}
        disabled={deshabilitado}
        className="h-8 text-sm"
        placeholder="Pensionado: ya no cotiza a salud por la finca"
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/** La decisión que la fila ya tiene guardada, en modo lectura. */
function DecisionGuardada({ exclusion }: { exclusion: ExclusionDeduccionesLegales }) {
  return (
    <div className="space-y-1 rounded-lg border border-border bg-muted/40 p-3 text-xs">
      <p className="flex flex-wrap items-center gap-2 font-medium text-foreground">
        Deducciones de ley sin descontar
        <Badge variant="warning">{etiquetaClaves(exclusion.excluidas)}</Badge>
      </p>
      <p className="text-muted-foreground">
        No se descuentan {cop(exclusion.total_no_descontado)}.
        {exclusion.decidido_por && <> Decidido por {exclusion.decidido_por}</>}
        {exclusion.decidido_at && <>, {formatFecha(exclusion.decidido_at)}</>}
      </p>
      {exclusion.motivo && <p className="text-muted-foreground">Motivo: {exclusion.motivo}</p>}
    </div>
  );
}

/**
 * Lo que no se descontó, en una liquidación ya cerrada. `deducciones[]` del
 * desprendible solo trae lo que sí se descontó, así que sin esta nota la
 * exclusión no se ve en ninguna parte.
 */
export function NotaDeduccionesExcluidas({
  datos,
}: {
  datos?: DeduccionesLegalesExcluidas | null;
}) {
  if (!datos || datos.lineas.length === 0) return null;

  return (
    <div className="space-y-1 rounded-lg border border-warning/40 bg-warning-soft p-3 text-xs">
      <p className="font-medium text-foreground">Deducciones de ley sin descontar</p>
      <ul className="space-y-0.5 text-muted-foreground">
        {datos.lineas.map((l) => (
          <li key={l.clave}>
            No se descontó {l.nombre} ({cop(l.valor_no_descontado)})
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">
        Total sin descontar: {cop(datos.total_no_descontado)}.
        {datos.motivo && <> Motivo: {datos.motivo}.</>}
        {datos.decidido_por && <> {datos.decidido_por}</>}
        {datos.decidido_at && <>, {formatFecha(datos.decidido_at)}</>}
      </p>
    </div>
  );
}

/**
 * La marca de la fila en el detalle de la nómina. Quien revisa antes de cerrar
 * tiene que verla sin abrir fila por fila.
 */
/** "Sin salud", "Sin salud ni pensión", "Sin salud, pensión ni FSP". */
function etiquetaClaves(claves: ClaveDeduccionLegal[]): string {
  const nombres = claves.map((c) => NOMBRE_CLAVE[c] ?? c);
  if (nombres.length === 0) return '';
  if (nombres.length === 1) return `Sin ${nombres[0]}`;
  return `Sin ${nombres.slice(0, -1).join(', ')} ni ${nombres[nombres.length - 1]}`;
}

const NOMBRE_CLAVE: Record<ClaveDeduccionLegal, string> = {
  SALUD: 'salud',
  PENSION: 'pensión',
  FSP: 'FSP',
};
