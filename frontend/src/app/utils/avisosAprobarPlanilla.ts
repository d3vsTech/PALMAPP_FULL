/**
 * Avisos de `POST /operaciones/{id}/aprobar` (API_OPERACIONES §7.2).
 *
 * `advertencias[]` dejó de ser de un solo elemento el 2026-12-01: hay que
 * buscar por `code`, nunca por posición.
 */
import { toast } from 'sonner';
import { formatFecha } from './fecha';

interface AdvertenciaAprobar {
  code?: string;
  message?: string;
  mensaje?: string;
  detalle?: {
    fecha?: string;
    planillas?: Array<{
      operacion_id: number;
      predio?: { id: number; nombre: string } | null;
      registros?: number;
    }>;
  };
}

/**
 * Avisa que el mismo día queda otra planilla sin aprobar.
 *
 * Aprobar esta vuelve el día laborable para toda la empresa, así que a quien
 * solo aparece en la otra la nómina le pondrá una falta hasta que se apruebe.
 * Devuelve `true` si avisó, para que la pantalla sepa que hubo algo que decir.
 */
export function avisarOtraPlanillaEnBorrador(
  advertencias: AdvertenciaAprobar[] | undefined,
  irAPlanilla?: (operacionId: number) => void,
): boolean {
  const aviso = (advertencias ?? []).find(
    (a) => a.code === 'OTRA_PLANILLA_DEL_DIA_EN_BORRADOR',
  );
  if (!aviso) return false;

  const pendientes = aviso.detalle?.planillas ?? [];
  const primera = pendientes[0];
  const fecha = aviso.detalle?.fecha;

  toast.warning(
    fecha
      ? `El ${formatFecha(fecha)} queda otra planilla sin aprobar`
      : 'Queda otra planilla del mismo día sin aprobar',
    {
      duration: 12000,
      description: aviso.mensaje ?? aviso.message,
      action: primera && irAPlanilla
        ? {
          label: primera.predio?.nombre
            ? `Ir a ${primera.predio.nombre}`
            : 'Ir a la planilla',
          onClick: () => irAPlanilla(primera.operacion_id),
        }
        : undefined,
    },
  );
  return true;
}
