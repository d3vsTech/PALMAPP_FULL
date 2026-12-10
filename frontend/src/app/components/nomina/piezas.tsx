/**
 * Piezas sueltas que se repiten en todo el módulo de Pagos.
 *
 * Viven aquí y no en cada pantalla por una razón: hasta ahora cada tabla se
 * pintaba su propia franja de encabezado, y había ocho versiones del mismo
 * gris. Con las clases en un solo sitio, cambiar el tono se hace una vez.
 *
 * Es el mismo archivo del diseño, con un ajuste de ruta: `cn` sale de
 * `components/lib/utils`.
 */
import { ReactNode, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { cn } from '../lib/utils';
import { cop } from '../../lib/formato';

/** Pesos con punto de miles, sin redondear: hasta dos decimales. */
export { cop };

/**
 * Lo que se escribe en un input de cantidad: entero y con techo.
 *
 * Devuelve cadena vacía cuando se borra todo, para que el campo se pueda
 * dejar en blanco mientras se escribe.
 */
export function recortarAlTope(valor: string, tope: number): string {
  const digitos = valor.replace(/\D/g, '');
  if (!digitos) return '';
  return String(Math.min(parseInt(digitos, 10), tope));
}

/**
 * Lo que se ve en un input de pesos mientras se escribe: punto de miles y,
 * si la cifra los trae, hasta dos decimales después de la coma.
 */
export function textoPesos(valor: string): string {
  const limpio = valor.replace(/[^\d,]/g, '');
  const [enteros, ...resto] = limpio.split(',');
  const miles = enteros.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (resto.length === 0) return miles;
  return `${miles},${resto.join('').slice(0, 2)}`;
}

/** El número que hay detrás de lo escrito en un input de pesos. */
export function numeroPesos(texto: string): number {
  return Number(texto.replace(/\./g, '').replace(',', '.')) || 0;
}

/**
 * Campo de dinero: se teclea en claro y se ve con punto de miles.
 *
 * No es `type="number"` porque ese control no admite separadores; el precio
 * es formatear a mano. Se recuerda lo tecleado para no borrar la coma a
 * medio escribir, y si el valor cambia por fuera el texto se vuelve a armar.
 */
export function InputPesos({
  value,
  onChange,
  className,
  id,
  ariaLabel,
  placeholder = '0',
}: {
  value: number;
  onChange: (valor: number) => void;
  className?: string;
  id?: string;
  ariaLabel?: string;
  placeholder?: string;
}) {
  const [tecleado, setTecleado] = useState('');
  const texto = numeroPesos(tecleado) === value
    ? tecleado
    : (value ? value.toLocaleString('es-CO', { maximumFractionDigits: 2 }) : '');

  return (
    <Input
      id={id}
      type="text"
      inputMode="decimal"
      placeholder={placeholder}
      value={texto}
      onChange={(e) => {
        const nuevo = textoPesos(e.target.value);
        setTecleado(nuevo);
        onChange(numeroPesos(nuevo));
      }}
      className={className}
      aria-label={ariaLabel}
    />
  );
}

/** Selector segmentado para alternar vistas dentro de una pantalla. */
export function SegmentedTabs<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; count?: number }[];
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn(
        'inline-flex w-full rounded-lg border border-border bg-muted/60 p-1 sm:w-auto',
        className,
      )}
    >
      {options.map((o) => {
        const activo = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={activo}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors sm:flex-none',
              activo
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {o.label}
            {o.count !== undefined && (
              <span
                className={cn(
                  'rounded px-1.5 text-xs tabular-nums',
                  activo ? 'bg-muted text-foreground' : 'text-muted-foreground',
                )}
              >
                {o.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Fila etiqueta / monto para resúmenes de liquidación. */
export function FilaMonto({
  label,
  value,
  strong,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  strong?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('flex items-baseline justify-between gap-4 text-sm', className)}>
      <span className={strong ? 'font-semibold text-foreground' : 'text-muted-foreground'}>
        {label}
      </span>
      <span className={cn('tabular-nums text-foreground', strong ? 'font-semibold' : 'font-medium')}>
        {value}
      </span>
    </div>
  );
}

/** Rótulo de sección, el gris chico que va encima de un bloque de datos. */
export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('text-[13px] font-medium text-muted-foreground', className)}>{children}</p>;
}

/** Clases compartidas para tablas a mano. La alineación la pone cada columna. */
export const thead = 'whitespace-nowrap bg-muted/60 text-[13px] font-medium text-muted-foreground';
export const th = 'px-4 py-2.5 font-semibold';
export const td = 'px-4 py-3';

/** Lista editable de conceptos con valor (préstamos, descuentos, bonificaciones). */
export function ConceptosEditables({
  titulo,
  items,
  onAgregar,
  onCambiar,
  onQuitar,
  placeholder = 'Concepto',
  textoVacio = 'Sin registros',
  agregarLabel = 'Agregar',
}: {
  titulo: string;
  items: { concepto: string; valor: number }[];
  onAgregar: () => void;
  onCambiar: (index: number, campo: 'concepto' | 'valor', valor: string | number) => void;
  onQuitar: (index: number) => void;
  placeholder?: string;
  textoVacio?: string;
  agregarLabel?: string;
}) {
  const total = items.reduce((s, i) => s + (Number(i.valor) || 0), 0);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">{titulo}</span>
        <Button type="button" size="sm" variant="ghost" onClick={onAgregar}>
          <Plus strokeWidth={2} />
          {agregarLabel}
        </Button>
      </div>
      {items.length > 0 ? (
        <div className="space-y-2">
          {items.map((it, index) => (
            <div key={index} className="flex items-center gap-2">
              <Input
                placeholder={placeholder}
                value={it.concepto}
                onChange={(e) => onCambiar(index, 'concepto', e.target.value)}
                className="min-w-0 flex-1"
                aria-label={`${titulo}: concepto`}
              />
              <InputPesos
                value={Number(it.valor) || 0}
                onChange={(valor) => onCambiar(index, 'valor', valor)}
                className="w-28 text-right sm:w-36"
                ariaLabel={`${titulo}: valor`}
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="text-muted-foreground hover:text-destructive"
                onClick={() => onQuitar(index)}
                aria-label="Quitar"
              >
                <Trash2 strokeWidth={2} />
              </Button>
            </div>
          ))}
          <FilaMonto label={`Total ${titulo.toLowerCase()}`} value={cop(total)} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{textoVacio}</p>
      )}
    </div>
  );
}
