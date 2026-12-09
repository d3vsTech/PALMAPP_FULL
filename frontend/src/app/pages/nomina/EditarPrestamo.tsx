/**
 * Editar un préstamo — `PUT /prestamos/{id}` (doc API_PRESTAMOS §5 y §5.1).
 *
 * Pantalla aparte del detalle: ver un préstamo y cambiarlo son dos cosas
 * distintas, y mezclarlas hacía que el único camino para corregir un dato
 * fuera entrar por el ojo de "ver".
 *
 * Reúne lo que se puede cambiar:
 *  - Concepto y observaciones, siempre.
 *  - Plan de descuento en `PlanDescuentoCard`: reprograma el saldo aunque ya
 *    haya cuotas aplicadas.
 *  - Modo de descuento en `ModoDescuentoCard`, con dos o más préstamos
 *    vigentes del mismo colaborador.
 */
import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Loader2, Save } from 'lucide-react';
import { Button } from '../../components/ui/button';
import PageHeader from '../../components/common/PageHeader';
import { Card, CardContent, CardDescription, CardHeader } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Badge } from '../../components/ui/badge';
import {
  prestamosApi,
  PrestamoErrorCodes,
  type Prestamo,
  type EditarPrestamoPayload,
} from '../../../api/prestamos';
import type { ApiError } from '../../../api/client';
import { PlanDescuentoCard } from '../../components/nomina/PlanDescuentoCard';
import { ModoDescuentoCard } from '../../components/nomina/ModoDescuentoCard';

export default function EditarPrestamo() {
  const { id } = useParams();
  const navigate = useNavigate();
  const prestamoId = id ? parseInt(id) : null;

  const [prestamo, setPrestamo] = useState<Prestamo | null>(null);
  const [cargando, setCargando] = useState(true);
  const [concepto, setConcepto] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Guard contra respuestas fuera de orden si cambia el id rápido:
  // solo la carga más reciente puede setear estado.
  const reqIdRef = useRef(0);

  const cargar = () => {
    if (!prestamoId) return;
    const reqId = ++reqIdRef.current;
    setCargando(true);
    prestamosApi
      .ver(prestamoId)
      .then((res) => {
        if (reqId !== reqIdRef.current) return;
        setPrestamo(res.data);
        setConcepto(res.data.concepto ?? '');
        setObservaciones(res.data.observaciones ?? '');
      })
      .catch((err: ApiError) => {
        if (reqId !== reqIdRef.current) return;
        toast.error(err.message ?? 'Error al cargar préstamo');
      })
      .finally(() => {
        if (reqId === reqIdRef.current) setCargando(false);
      });
  };

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prestamoId]);

  /** El plan de descuento va por su propia tarjeta: aquí solo el texto. */
  const guardarTexto = async () => {
    if (!prestamoId) return;
    const payload: EditarPrestamoPayload = {
      concepto: concepto.trim(),
      observaciones: observaciones.trim() || null,
    };

    setGuardando(true);
    try {
      await prestamosApi.editar(prestamoId, payload);
      toast.success('Préstamo actualizado');
      navigate(`/nomina/prestamos/${prestamoId}`);
    } catch (err) {
      const e = err as ApiError;
      if (e.code === PrestamoErrorCodes.PRESTAMO_NO_EDITABLE) {
        toast.error('Este préstamo ya no admite cambios');
      } else {
        toast.error(e.message ?? 'No se pudo actualizar');
      }
    } finally {
      setGuardando(false);
    }
  };

  if (cargando) {
    return (
      <Card className="flex-row items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando préstamo...
      </Card>
    );
  }

  if (!prestamo) {
    return (
      <div className="space-y-6">
        <PageHeader
          backTo="/nomina/prestamos"
          title="Préstamo no encontrado"
          description="El préstamo que buscas no existe o fue eliminado."
        />
      </div>
    );
  }

  const descuento = prestamo.descuento;

  return (
    <div className="space-y-6">
      <PageHeader
        backTo={`/nomina/prestamos/${prestamo.id}`}
        eyebrow={`Préstamos · #${prestamo.id}`}
        title={
          <span className="flex flex-wrap items-center gap-3">
            Editar préstamo
            {prestamo.reprogramado_at && <Badge variant="outline">Reprogramado</Badge>}
          </span>
        }
        description={[
          prestamo.empleado.nombre_completo,
          `C.C. ${prestamo.empleado.documento}`,
          prestamo.concepto,
        ].filter(Boolean).join(' · ')}
      />

      <Card>
        <CardHeader>
          <h3>Información del préstamo</h3>
          <CardDescription>Concepto y observaciones</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="prestamoed-concepto">
              Concepto <span className="text-destructive">*</span>
            </Label>
            <Input
              id="prestamoed-concepto"
              value={concepto}
              onChange={(e) => setConcepto(e.target.value)}
              placeholder="Ej: Préstamo personal"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="prestamoed-observaciones">
              Observaciones <span className="font-normal text-muted-foreground">(opcional)</span>
            </Label>
            <Textarea
              id="prestamoed-observaciones"
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              rows={3}
              placeholder="Ej: aprobado por gerencia, motivo del préstamo"
              className="resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="outline" onClick={() => navigate(`/nomina/prestamos/${prestamo.id}`)}>
              Cancelar
            </Button>
            <Button onClick={() => void guardarTexto()} disabled={guardando || !concepto.trim()}>
              {guardando ? <Loader2 className="animate-spin" strokeWidth={2} /> : <Save strokeWidth={2} />}
              Guardar cambios
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Reprogramar el saldo (§3). La tarjeta se oculta sola cuando el
          backend dice que el plan no se puede tocar. */}
      <PlanDescuentoCard prestamo={prestamo} onGuardado={cargar} />

      {/* Simultáneo o uno después del otro (§4). Solo con dos o más préstamos
          vigentes del mismo colaborador. */}
      {(descuento?.simultaneos ?? 0) >= 2 && (
        <ModoDescuentoCard empleadoId={prestamo.empleado.id} onCambio={cargar} />
      )}
    </div>
  );
}
