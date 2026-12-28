/**
 * Campanita de pendientes de la barra superior.
 *
 * 2026-12-23 — Las alertas del análisis salieron del panel de inicio y
 * viven acá; en el panel quedan solo las recomendaciones
 * (ENTREGA_FRONT_ALERTAS_EN_CAMPANITA.md).
 *
 * El número se pide al cargar y se vuelve a pedir cuando alguien regenera el
 * análisis o descarta una alerta. Sin alertas la campanita no se pinta: un
 * icono que nunca tiene nada detrás solo estorba.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Loader2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { haceCuanto } from '../../utils/fecha';
import { EVT_ABRIR_ALERTAS, useEventoShell } from './shellState';
import { FilaAlerta } from '../insights/FilaAlerta';
import { useAlertasVigentes } from '../insights/useAlertasVigentes';
import { useNombresEmpleados } from '../insights/useNombresEmpleados';

export default function CampanitaAlertas() {
  const [abierta, setAbierta] = useState(false);
  const cajaRef = useRef<HTMLDivElement>(null);
  const {
    resumen, alertas, insight, cargandoLista, errorLista, sinAcceso,
    cargarLista, descartar,
  } = useAlertasVigentes();
  const nombresEmpleados = useNombresEmpleados(alertas);

  useEffect(() => {
    const clicFuera = (evento: MouseEvent) => {
      if (cajaRef.current && !cajaRef.current.contains(evento.target as Node)) {
        setAbierta(false);
      }
    };
    if (abierta) document.addEventListener('mousedown', clicFuera);
    return () => document.removeEventListener('mousedown', clicFuera);
  }, [abierta]);

  /** Abre y pide la lista la primera vez. El panel de inicio también llama acá. */
  const abrir = useCallback(() => {
    setAbierta(true);
    if (alertas.length === 0) cargarLista();
  }, [alertas.length, cargarLista]);

  useEventoShell(EVT_ABRIR_ALERTAS, abrir);

  const total = resumen?.total ?? 0;
  if (sinAcceso || total === 0) return null;

  const alternar = () => {
    if (abierta) setAbierta(false);
    else abrir();
  };

  const antiguedad = insight?.procesado_at
    ? haceCuanto(new Date(insight.procesado_at))
    : null;

  return (
    <div className="relative" ref={cajaRef}>
      <button
        type="button"
        onClick={alternar}
        aria-label={`Pendientes: ${total} ${total === 1 ? 'alerta' : 'alertas'}`}
        aria-expanded={abierta}
        className="relative flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:h-9 md:w-9 md:rounded-lg"
      >
        <Bell className="h-[18px] w-[18px]" strokeWidth={2} />
        <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-destructive-foreground md:right-1 md:top-1">
          {total > 9 ? '9+' : total}
        </span>
      </button>

      {abierta && (
        <div className="absolute right-0 mt-1.5 w-[22rem] max-w-[calc(100vw-1rem)] overflow-hidden rounded-lg border border-border bg-popover shadow-md animate-in fade-in slide-in-from-top-1 duration-150">
          <div className="flex items-baseline justify-between gap-2 border-b border-border px-4 py-3">
            <p className="text-sm font-semibold text-foreground">Alertas de tu finca</p>
            {antiguedad && (
              <span className="shrink-0 text-xs text-muted-foreground">{antiguedad}</span>
            )}
          </div>

          {cargandoLista && alertas.length === 0 && (
            <p className="flex items-center gap-2 px-4 py-5 text-[13px] text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
              Cargando las alertas…
            </p>
          )}

          {errorLista && (
            <div className="px-4 py-4">
              <p className="text-[13px] text-destructive">{errorLista}</p>
              <button
                type="button"
                onClick={cargarLista}
                className="mt-1.5 text-[13px] font-semibold text-primary hover:underline"
              >
                Reintentar
              </button>
            </div>
          )}

          <ul className={cn('divide-y divide-border', alertas.length > 4 && 'max-h-[26rem] overflow-y-auto')}>
            {alertas.map((a) => (
              <FilaAlerta
                key={a.id}
                alerta={a}
                nombreEmpleado={a.empleado_id ? nombresEmpleados[a.empleado_id] : undefined}
                onDescartar={descartar}
                onNavegar={() => setAbierta(false)}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
