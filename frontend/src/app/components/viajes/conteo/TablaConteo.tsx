/**
 * Los renglones de la planilla y los totales al pie de cada hoja.
 *
 * El total escrito contra la suma de los renglones es la señal de que algún
 * número se leyó mal, así que va junto a la tabla y no en otra pantalla.
 */
import { useState } from 'react';
import { num } from '../../../lib/formato';
import type { AlertaConteo, FilaPropuesta, PropuestaConteo } from '../../../../api/conteoDocumento';
import { claveFila } from './alertas';
import FilaConteo from './FilaConteo';
import ListaAlertas from './ListaAlertas';
import SelectorCosechaDialog from './SelectorCosechaDialog';
import type { EdicionFila, Ediciones } from './useRevisionConteo';

interface Props {
  propuesta: PropuestaConteo;
  ediciones: Ediciones;
  aceptadas: Set<string>;
  disabled: boolean;
  onEditar: (hoja: number, n: number, cambio: EdicionFila) => void;
  onAceptarAlerta: (llave: string, aceptada: boolean) => void;
}

export default function TablaConteo({
  propuesta, ediciones, aceptadas, disabled, onEditar, onAceptarAlerta,
}: Props) {
  const [eligiendo, setEligiendo] = useState<FilaPropuesta | null>(null);
  const hojas = propuesta.controles.hojas ?? [];
  const mostrarHoja = hojas.length > 1;

  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {propuesta.filas.map((fila) => (
          <FilaConteo
            key={claveFila(fila.hoja, fila.n)}
            fila={fila}
            edicion={ediciones[claveFila(fila.hoja, fila.n)]}
            mostrarHoja={mostrarHoja}
            aceptadas={aceptadas}
            disabled={disabled}
            onEditar={(cambio) => onEditar(fila.hoja, fila.n, cambio)}
            onElegirCosecha={() => setEligiendo(fila)}
            onAceptarAlerta={onAceptarAlerta}
          />
        ))}
      </ul>

      {hojas.length > 0 && (
        <div className="space-y-2 rounded-xl border border-border bg-muted px-4 py-3">
          {hojas.map((h) => {
            const descuadra = h.total_leido != null
              && h.total_calculado != null
              && h.total_leido !== h.total_calculado;
            return (
              <div key={h.hoja} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
                <span className="font-medium">
                  {mostrarHoja ? `Hoja ${h.hoja}` : 'Totales de la hoja'}
                  <span className="ml-2 font-normal text-muted-foreground">
                    {h.renglones_con_dato} {h.renglones_con_dato === 1 ? 'renglón con datos' : 'renglones con datos'}
                  </span>
                </span>
                <span className={descuadra ? 'font-semibold text-warning' : 'text-muted-foreground'}>
                  {`Total escrito: ${h.total_leido == null ? '—' : num(h.total_leido)}`}
                  {' · '}
                  {`Suma de los renglones: ${h.total_calculado == null ? '—' : num(h.total_calculado)}`}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <ListaAlertas
        alertas={propuesta.controles.alertas as AlertaConteo[] | undefined}
        aceptadas={aceptadas}
        onAceptar={onAceptarAlerta}
        disabled={disabled}
      />

      {eligiendo && (
        <SelectorCosechaDialog
          abierto
          onCerrar={() => setEligiendo(null)}
          titulo={tituloRenglon(eligiendo, mostrarHoja)}
          candidatas={eligiendo.candidatas}
          sugerencias={eligiendo.sugerencias}
          cosechaActual={ediciones[claveFila(eligiendo.hoja, eligiendo.n)]?.cosechaId ?? eligiendo.cosecha?.id ?? null}
          onElegir={(cosechaId) => {
            // Elegir una cosecha en un renglón que estaba vacío es también
            // meterlo a la lectura: sin esto no viajaría en `revisar`.
            onEditar(eligiendo.hoja, eligiendo.n, { cosechaId, incluida: true });
          }}
        />
      )}
    </div>
  );
}

function tituloRenglon(fila: FilaPropuesta, mostrarHoja: boolean): string {
  const donde = mostrarHoja ? `Hoja ${fila.hoja}, renglón ${fila.n}` : `Renglón ${fila.n}`;
  const escrito = [fila.leido.lote, fila.leido.sublote].filter(Boolean).join(' › ');
  // La fecha va tal cual la escribieron a mano ("15/12/26"): no es una fecha
  // del backend y reformatearla la rompería.
  const detalle = [fila.leido.fecha || null, escrito || null].filter(Boolean).join(' · ');
  return detalle ? `${donde} · en el papel dice ${detalle}` : donde;
}
