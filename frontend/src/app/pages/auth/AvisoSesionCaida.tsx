import { useSearchParams } from 'react-router';
import { Info } from 'lucide-react';
import { mensajeSesionCaida } from '../../utils/sesionCaida';

/**
 * Por qué el usuario terminó acá. El motivo llega en `?motivo=` y lo pone
 * quien cerró la sesión: el `AuthContext` en la finca y el layout del portal
 * proveedor. Sin esto el login aparece en blanco y parece que la app se
 * hubiera cerrado sola o que se perdió lo que el usuario estaba viendo.
 *
 * No es un error del formulario: va aparte del aviso de credenciales.
 */
export default function AvisoSesionCaida() {
  const [params] = useSearchParams();
  const mensaje = mensajeSesionCaida(params.get('motivo'));
  if (!mensaje) return null;

  return (
    <div
      role="status"
      className="mb-5 flex items-start gap-2.5 rounded-lg border border-info/20 bg-info-soft px-3 py-2.5"
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" strokeWidth={2} />
      <p className="text-sm text-foreground">{mensaje}</p>
    </div>
  );
}
