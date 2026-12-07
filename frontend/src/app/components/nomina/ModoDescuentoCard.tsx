/**
 * Cómo se descuentan los préstamos de un colaborador con dos o más vigentes
 * (doc §4 y API_PRESTAMOS §13).
 *
 *  - SIMULTANEO: todos a la vez, como siempre.
 *  - SECUENCIAL: primero el más antiguo; los demás quedan en espera y arrancan
 *    cuando termina el anterior.
 *
 * Escoger una opción no guarda nada: primero llama con `simular: true` y
 * muestra cómo quedarían las fechas de cada préstamo. Confirmar manda la misma
 * llamada sin `simular`.
 *
 * La tarjeta no se pinta cuando el backend dice `configurable: false`, que es
 * el caso de un colaborador con un solo préstamo vigente.
 */
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { SegmentedTabs, thead, th, td } from './piezas';
import { formatFecha } from '../../utils/fecha';
import {
  prestamosApi,
  PrestamoErrorCodes,
  type EstadoColaPrestamos,
  type ModoDescuentoPrestamos,
  type PrestamoEnCola,
} from '../../../api/prestamos';
import type { ApiError } from '../../../api/client';

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

interface Props {
  empleadoId: number;
  /** Se llama tras guardar: las fechas de los préstamos en espera cambiaron. */
  onCambio: () => void;
}

const OPCIONES: { value: ModoDescuentoPrestamos; label: string }[] = [
  { value: 'SIMULTANEO', label: 'Todos al mismo tiempo' },
  { value: 'SECUENCIAL', label: 'Uno después del otro' },
];

function periodo(p: PrestamoEnCola['proxima_cuota']): string {
  if (!p) return '—';
  const mes = MESES_CORTOS[p.mes - 1] ?? String(p.mes);
  return `${mes} ${p.anio}${p.quincena ? ` · Q${p.quincena}` : ''}`;
}

const fmtFecha = (s: string | null): string =>
  formatFecha(s, { day: '2-digit', month: 'short', year: 'numeric' });

export function ModoDescuentoCard({ empleadoId, onCambio }: Props) {
  const [estado, setEstado] = useState<EstadoColaPrestamos | null>(null);
  const [simulacion, setSimulacion] = useState<EstadoColaPrestamos | null>(null);
  const [modoElegido, setModoElegido] = useState<ModoDescuentoPrestamos | null>(null);
  const [trabajando, setTrabajando] = useState(false);

  useEffect(() => {
    let vivo = true;
    prestamosApi
      .modoDescuento(empleadoId)
      .then((res) => { if (vivo) setEstado(res.data); })
      .catch(() => { if (vivo) setEstado(null); });
    return () => { vivo = false; };
  }, [empleadoId]);

  const mostrarError = (err: unknown) => {
    const e = err as ApiError;
    if (e.code === PrestamoErrorCodes.PRESTAMOS_NO_SIMULTANEOS) {
      return toast.error('El colaborador ya no tiene dos préstamos vigentes');
    }
    toast.error(e.message ?? 'No se pudo cambiar el modo de descuento');
  };

  const simular = async (modo: ModoDescuentoPrestamos) => {
    setModoElegido(modo);
    setSimulacion(null);
    setTrabajando(true);
    try {
      const res = await prestamosApi.cambiarModoDescuento({ empleado_id: empleadoId, modo, simular: true });
      setSimulacion(res.data);
    } catch (err) {
      mostrarError(err);
      setModoElegido(null);
    } finally {
      setTrabajando(false);
    }
  };

  const confirmar = async () => {
    if (!modoElegido) return;
    setTrabajando(true);
    try {
      const res = await prestamosApi.cambiarModoDescuento({ empleado_id: empleadoId, modo: modoElegido });
      toast.success(res.message);
      setEstado(res.data);
      setSimulacion(null);
      setModoElegido(null);
      onCambio();
    } catch (err) {
      mostrarError(err);
    } finally {
      setTrabajando(false);
    }
  };

  const descartar = () => {
    setSimulacion(null);
    setModoElegido(null);
  };

  if (!estado?.configurable) return null;

  const filas = simulacion?.prestamos ?? estado.prestamos;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Préstamos simultáneos</CardTitle>
        <CardDescription>
          Este colaborador tiene {estado.prestamos.length} préstamos vigentes. Puedes descontarlos
          todos a la vez o uno después del otro, empezando por el más antiguo.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <SegmentedTabs
          value={modoElegido ?? estado.modo}
          onChange={(m) => { if (m !== (modoElegido ?? estado.modo)) void simular(m); }}
          options={OPCIONES}
        />

        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className={thead}>
              <tr>
                <th className={`${th} text-left`}>Turno</th>
                <th className={`${th} text-left`}>Préstamo</th>
                <th className={`${th} text-left`}>Próxima cuota</th>
                <th className={`${th} text-left`}>Termina</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filas.map((p) => (
                <tr key={p.prestamo_id}>
                  <td className={`${td} tabular-nums text-muted-foreground`}>{p.orden}</td>
                  <td className={td}>
                    <span className="font-medium text-foreground">{p.concepto}</span>
                    {p.en_espera && (
                      <Badge variant="secondary" className="ml-2">En espera</Badge>
                    )}
                  </td>
                  <td className={`${td} text-foreground`}>{periodo(p.proxima_cuota)}</td>
                  <td className={`${td} text-muted-foreground`}>{fmtFecha(p.fecha_fin)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {simulacion && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-sm text-muted-foreground">
              Así quedarían las fechas. Todavía no se guardó nada.
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={descartar} disabled={trabajando}>
                Dejarlo como está
              </Button>
              <Button onClick={() => void confirmar()} disabled={trabajando}>
                {trabajando && <Loader2 className="animate-spin" strokeWidth={2} />}
                Confirmar
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
