/**
 * Edición de una solicitud de vacaciones (API_NOVEDADES §5.2).
 *
 * `PUT novedades/vacaciones/{id}` solo acepta la solicitud mientras está
 * PENDIENTE, y fuera de ese estado responde 409
 * `VACACION_SOLICITUD_NO_PENDIENTE`. Aprobarla es liquidarla desde
 * Liquidaciones, así que aquí no hay nada que editar después.
 *
 * No es el formulario de las ausencias: una solicitud no tiene motivo, ni
 * horario, ni entidad, ni `editable.campos` que diga qué se puede tocar. Lo
 * editable es el rango y la observación, y la lista la fija el contrato.
 *
 * Solo se envían los campos que el usuario cambió: lo que no viene se
 * conserva, así que un PUT con todo el objeto no aporta nada y sí pisa lo que
 * el backend ya tenía bien.
 */
import { useState } from 'react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Label } from '../../../components/ui/label';
import { Textarea } from '../../../components/ui/textarea';
import { Info, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  novedadesApi,
  NovedadesErrorCodes,
  type CrearSolicitudVacacionesPayload,
  type NovedadFila,
} from '../../../../api/novedades';
import type { ApiError } from '../../../../api/client';
import { fechaMinimaVacaciones, type VentanaVacaciones } from '../borrador';
import { formatFecha } from '../tipos';

interface Props {
  fila: NovedadFila;
  /** `init.parametros.vacaciones`: la ventana del registro tardío (§5.1). */
  ventanaVacaciones?: VentanaVacaciones | null;
  onCancelar: () => void;
  /** Se guardó: el padre refresca el listado y cierra. */
  onGuardado: () => void;
  /** Ya no está PENDIENTE o no existe: no hay nada que editar. */
  onDesaparecida: () => void;
}

/** Forma local del formulario. Todo string: es lo que devuelven los inputs. */
interface Form {
  fechaInicio: string;
  diasHabiles: string;
  observacion: string;
}

/**
 * El 409 de la solicitud dice el estado en el que quedó, que es lo que
 * explica por qué no se guardó. El resto de códigos ya vienen con su mensaje.
 */
function mensajeError(e: ApiError): string {
  if (e.code === NovedadesErrorCodes.VACACION_SOLICITUD_NO_PENDIENTE) {
    return 'La solicitud ya no está pendiente: alguien la aprobó o la rechazó mientras se editaba.';
  }
  return e.message ?? 'No se pudo guardar la solicitud';
}

export function EditarSolicitudVacacionesForm({
  fila, ventanaVacaciones, onCancelar, onGuardado, onDesaparecida,
}: Props) {
  /*
   * §5.2 — La ventana de 30 días solo se exige si el `PUT` mueve el inicio,
   * así que el que la solicitud ya tiene sigue siendo válido por viejo que sea:
   * el tope del selector es el menor de los dos, o nada más se podrían editar
   * los días y la observación sin que el campo saliera fuera de rango.
   */
  const minimaCambio = fechaMinimaVacaciones(ventanaVacaciones);
  const minimaCampo = fila.fecha_inicio && fila.fecha_inicio < minimaCambio
    ? fila.fecha_inicio
    : minimaCambio;
  const ayudaInicio = ventanaVacaciones
    ? `Día hábil. Si se cambia, puede ser de hasta ${ventanaVacaciones.dias_retroactivos_max} días atrás, desde el ${formatFecha(minimaCambio)}.`
    : 'Tiene que ser un día hábil, hoy o después.';
  /**
   * La observación no llega en la fila del listado, así que el campo arranca
   * vacío y solo se manda si se escribe algo. Vacío significa "no la toques",
   * no "bórrala".
   */
  const [form, setForm] = useState<Form>({
    fechaInicio: fila.fecha_inicio,
    diasHabiles: fila.dias != null ? String(fila.dias) : '',
    observacion: '',
  });
  const [guardando, setGuardando] = useState(false);

  const cambiar = (parcial: Partial<Form>) => setForm((f) => ({ ...f, ...parcial }));

  const guardar = async () => {
    const payload: Partial<CrearSolicitudVacacionesPayload> = {};

    if (form.fechaInicio && form.fechaInicio !== fila.fecha_inicio) {
      payload.fecha_inicio = form.fechaInicio;
    }

    const dias = Number(form.diasHabiles);
    if (form.diasHabiles && dias !== fila.dias) {
      if (!Number.isInteger(dias) || dias < 1) {
        toast.error('Los días hábiles tienen que ser un número entero mayor que cero.');
        return;
      }
      payload.dias_habiles = dias;
    }

    const observacion = form.observacion.trim();
    if (observacion) payload.observacion = observacion;

    if (Object.keys(payload).length === 0) {
      toast.info('No hay cambios por guardar');
      return;
    }

    setGuardando(true);
    try {
      const res = await novedadesApi.vacaciones.editar(fila.id, payload);
      toast.success(res.message ?? 'Solicitud actualizada');
      for (const a of res.advertencias ?? []) {
        toast.warning(a.mensaje ?? a.code, { duration: 7000 });
      }
      onGuardado();
    } catch (err) {
      const e = err as ApiError;
      toast.error(mensajeError(e), { duration: 8000 });
      if (e.code === NovedadesErrorCodes.VACACION_SOLICITUD_NO_PENDIENTE
        || e.code === NovedadesErrorCodes.VACACION_NO_ENCONTRADA) {
        onDesaparecida();
      }
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="space-y-4 border-t border-border px-6 py-4">
      <div className="flex items-start gap-2 rounded-lg border border-info/20 bg-info-soft p-3 text-xs text-info">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <p>
          Se puede cambiar el inicio del disfrute y los días hábiles mientras la solicitud siga
          pendiente. La fecha de fin la recalcula el sistema con el calendario de festivos.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="editvac-fecha-inicio">Fecha de inicio</Label>
          <Input
            id="editvac-fecha-inicio"
            type="date"
            value={form.fechaInicio}
            min={minimaCampo}
            onChange={(e) => cambiar({ fechaInicio: e.target.value })}
          />
          <p className="text-xs text-muted-foreground">{ayudaInicio}</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="editvac-dias-habiles">Días hábiles</Label>
          <Input
            id="editvac-dias-habiles"
            type="number"
            min={1}
            value={form.diasHabiles}
            onChange={(e) => cambiar({ diasHabiles: e.target.value })}
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="editvac-observacion">Observación</Label>
          <Textarea
            id="editvac-observacion"
            rows={3}
            maxLength={500}
            value={form.observacion}
            onChange={(e) => cambiar({ observacion: e.target.value })}
            placeholder="Si lo dejas vacío, se conserva la observación que ya tiene"
            className="resize-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </Button>
        <Button size="sm" onClick={() => void guardar()} disabled={guardando}>
          {guardando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Guardar cambios
        </Button>
      </div>
    </div>
  );
}
