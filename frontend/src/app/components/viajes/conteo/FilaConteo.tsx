/**
 * Un renglón de la planilla en la pantalla de revisión.
 *
 * Vienen los 10 de cada hoja, vacíos incluidos, porque el operador compara la
 * tabla renglón por renglón con la foto. El de la IA tiene que distinguirse a
 * simple vista del que coincide exacto: esa diferencia es la que evita que
 * acepte sin mirar una cosecha que el sistema dedujo.
 */
import { Sparkles } from 'lucide-react';
import { Badge } from '../../ui/badge';
import { Button } from '../../ui/button';
import { Checkbox } from '../../ui/checkbox';
import { Input } from '../../ui/input';
import { num } from '../../../lib/formato';
import type { AlertaConteo, FilaPropuesta } from '../../../../api/conteoDocumento';
import { EMPAREJAMIENTO, necesitaAtencion } from './alertas';
import ListaAlertas from './ListaAlertas';
import { colaboradoresLeidos, resumenCosecha, resumenLeido } from './textos';
import { cosechaElegida, estaIncluida, valorGajos, valorPeso, type EdicionFila } from './useRevisionConteo';

interface Props {
  fila: FilaPropuesta;
  edicion?: EdicionFila;
  /** Hay más de una hoja: conviene decir de cuál es el renglón. */
  mostrarHoja: boolean;
  aceptadas: Set<string>;
  disabled: boolean;
  onEditar: (cambio: EdicionFila) => void;
  onElegirCosecha: () => void;
  onAceptarAlerta: (llave: string, aceptada: boolean) => void;
}

export default function FilaConteo({
  fila, edicion, mostrarHoja, aceptadas, disabled, onEditar, onElegirCosecha, onAceptarAlerta,
}: Props) {
  const incluida = estaIncluida(fila, edicion);
  const cosechaId = cosechaElegida(fila, edicion);
  const marcaEmparejamiento = EMPAREJAMIENTO[fila.emparejamiento];
  const resaltar = incluida && necesitaAtencion(fila.emparejamiento);
  const vacio = fila.emparejamiento === 'NO_APLICA' && !incluida;
  const alertas: AlertaConteo[] = incluida ? (fila.alertas ?? []) : [];

  return (
    <li
      className={`rounded-xl border px-4 py-3 transition-colors ${
        vacio ? 'border-dashed border-border bg-muted/40'
        : resaltar ? 'border-warning/50 bg-warning-soft/40'
        : 'border-border bg-card'
      } ${!incluida && !vacio ? 'opacity-60' : ''}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-[13px] font-semibold text-muted-foreground">
          {fila.n}
        </span>
        {mostrarHoja && <span className="text-[13px] text-muted-foreground">Hoja {fila.hoja}</span>}
        <Badge variant="outline" className={marcaEmparejamiento.clases}>
          {fila.emparejamiento === 'IA' && <Sparkles className="h-3 w-3" strokeWidth={2} />}
          {marcaEmparejamiento.etiqueta}
        </Badge>
        {fila.excluida && <span className="text-[13px] text-muted-foreground">Sacado de la lectura</span>}

        <label className="ml-auto flex cursor-pointer items-center gap-2 text-[13px] font-medium">
          <Checkbox
            checked={incluida}
            disabled={disabled}
            onCheckedChange={(v) => onEditar({ incluida: v === true })}
          />
          Incluir
        </label>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="min-w-0 space-y-1">
          <p className="text-[13px] font-medium text-muted-foreground">Lo escrito</p>
          <p className="break-words text-sm">{resumenLeido(fila.leido)}</p>
          <p className="break-words text-[13px] text-muted-foreground">
            {colaboradoresLeidos(fila.leido.colaboradores)}
          </p>
          {fila.nota && <p className="text-[13px] text-warning">{fila.nota}</p>}
        </div>

        <div className="min-w-0 space-y-1">
          <p className="text-[13px] font-medium text-muted-foreground">Cosecha</p>
          {fila.cosecha ? (
            <p className="break-words text-sm">{resumenCosecha(fila.cosecha)}</p>
          ) : (
            <p className="text-sm text-muted-foreground">
              {incluida ? 'Sin elegir' : 'Sin datos en el papel'}
            </p>
          )}
          <Button variant="outline" size="sm" onClick={onElegirCosecha} disabled={disabled}>
            {cosechaId ? 'Cambiar cosecha' : 'Elegir cosecha'}
          </Button>
        </div>
      </div>

      {fila.motivo_ia && (
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-[13px] text-muted-foreground">
          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2} />
          <span className="break-words">{fila.motivo_ia}</span>
        </p>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="text-[13px] font-medium" htmlFor={`gajos-${fila.hoja}-${fila.n}`}>
            Gajos
          </label>
          <Input
            id={`gajos-${fila.hoja}-${fila.n}`}
            inputMode="numeric"
            value={valorGajos(fila, edicion)}
            disabled={disabled || !incluida}
            onChange={(e) => onEditar({ gajos: e.target.value.replace(/[^\d]/g, '') })}
          />
          <p className="text-[13px] text-muted-foreground">
            {fila.cosecha
              ? `Planilla: ${num(fila.cosecha.gajos_reportados)} · por despachar: ${num(fila.cosecha.gajos_pendientes)}`
              : 'Sin cosecha no hay referencia.'}
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-[13px] font-medium" htmlFor={`peso-${fila.hoja}-${fila.n}`}>
            Peso en kg (opcional)
          </label>
          <Input
            id={`peso-${fila.hoja}-${fila.n}`}
            inputMode="decimal"
            placeholder="Sin peso"
            value={valorPeso(fila, edicion)}
            disabled={disabled || !incluida}
            onChange={(e) => onEditar({ peso: e.target.value.replace(/[^\d.,]/g, '') })}
          />
          <p className="text-[13px] text-muted-foreground">
            Vacío: el peso llega del tiquete de la extractora al finalizar.
          </p>
        </div>
      </div>

      <ListaAlertas
        className="mt-3"
        alertas={alertas}
        aceptadas={aceptadas}
        onAceptar={onAceptarAlerta}
        disabled={disabled}
      />
    </li>
  );
}
