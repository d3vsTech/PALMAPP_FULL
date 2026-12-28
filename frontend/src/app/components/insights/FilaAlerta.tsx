/**
 * Una alerta dentro de la campanita de pendientes.
 *
 * Es la versión corta de `CardAlerta`: punto de la gravedad, el título y solo
 * el paso a seguir. El resto de la descripción queda detrás de "Ver"
 * (ENTREGA_FRONT_ALERTAS_EN_CAMPANITA §1.2).
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../lib/utils';
import { conNombreEmpleado, partirQueHacer, sinJerga } from '../../lib/texto';
import { SEVERIDAD_LABEL, type AlertaVigente, type Severidad } from '../../../api/insights';
import { rutaDeAlerta } from './rutasAlerta';

interface Props {
  alerta: AlertaVigente;
  /** Nombre real del empleado de `alerta.empleado_id`, si se pudo cargar. */
  nombreEmpleado?: string;
  /** Marca la alerta como DESCARTADA. Lanza si el servidor la rechaza. */
  onDescartar: (id: number) => Promise<void>;
  /** Cierra el desplegable al seguir el enlace. */
  onNavegar: () => void;
}

/** El punto toma el color plano de la gravedad, no el suave de la pastilla. */
const PUNTO: Record<Severidad, string> = {
  CRITICA: 'bg-destructive',
  ALTA: 'bg-warning',
  MEDIA: 'bg-warning',
  BAJA: 'bg-info',
};

export function FilaAlerta({ alerta, nombreEmpleado, onDescartar, onNavegar }: Props) {
  const [descartando, setDescartando] = useState(false);
  const ruta = rutaDeAlerta(alerta);
  const titulo = conNombreEmpleado(sinJerga(alerta.titulo), nombreEmpleado);
  const partes = partirQueHacer(alerta.descripcion);
  const queHacer = partes.queHacer
    ? conNombreEmpleado(partes.queHacer, nombreEmpleado)
    : conNombreEmpleado(partes.contexto, nombreEmpleado);

  const descartar = async () => {
    setDescartando(true);
    try {
      await onDescartar(alerta.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo descartar la alerta');
      setDescartando(false);
    }
  };

  return (
    <li className="flex gap-2.5 px-4 py-3">
      <span
        className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', PUNTO[alerta.severidad])}
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold leading-snug text-foreground">
          <span className="text-muted-foreground">{SEVERIDAD_LABEL[alerta.severidad].label} · </span>
          {titulo}
        </p>
        {queHacer && (
          <p className="mt-0.5 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">
            {queHacer}
          </p>
        )}
        {!alerta.evidencia_verificada && (
          <p className="mt-1 flex items-center gap-1 text-xs text-warning">
            <AlertTriangle className="h-3 w-3 shrink-0" strokeWidth={2} />
            Sin evidencia verificada
          </p>
        )}
        <div className="mt-1.5 flex items-center gap-3">
          {ruta && (
            <Link
              to={ruta}
              onClick={onNavegar}
              className="text-[13px] font-semibold text-primary hover:underline"
            >
              Ver
            </Link>
          )}
          <button
            type="button"
            onClick={descartar}
            disabled={descartando}
            className="text-[13px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            {descartando ? 'Descartando…' : 'Descartar'}
          </button>
        </div>
      </div>
    </li>
  );
}
