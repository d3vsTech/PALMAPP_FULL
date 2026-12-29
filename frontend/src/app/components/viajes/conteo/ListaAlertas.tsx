/**
 * Las alertas de un renglón, de una hoja o del viaje, con su casilla
 * "Revisado" cuando la severidad la exige.
 *
 * Componente presentacional: no sabe de dónde salen las alertas ni qué pasa
 * al marcarlas.
 */
import { AlertTriangle, Info, OctagonAlert } from 'lucide-react';
import { Checkbox } from '../../ui/checkbox';
import type { AlertaConteo, SeveridadAlerta } from '../../../../api/conteoDocumento';
import { CLASES_ICONO, CLASES_SEVERIDAD, ordenarAlertas } from './alertas';

const ICONOS: Record<SeveridadAlerta, typeof Info> = {
  BLOQUEA: OctagonAlert,
  REQUIERE_CONFIRMACION: AlertTriangle,
  INFORMATIVA: Info,
};

interface Props {
  alertas?: AlertaConteo[];
  /** Llaves ya marcadas como revisadas. */
  aceptadas: Set<string>;
  /** Marca o desmarca una alerta por su `llave`. */
  onAceptar: (llave: string, aceptada: boolean) => void;
  disabled?: boolean;
  className?: string;
}

export default function ListaAlertas({ alertas, aceptadas, onAceptar, disabled, className }: Props) {
  const lista = ordenarAlertas(alertas);
  if (lista.length === 0) return null;

  return (
    <ul className={`space-y-1.5 ${className ?? ''}`}>
      {lista.map((a) => {
        const Icono = ICONOS[a.severidad];
        const pideConfirmar = a.severidad === 'REQUIERE_CONFIRMACION';
        const marcada = aceptadas.has(a.llave);
        return (
          <li
            key={a.llave}
            className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[13px] ${CLASES_SEVERIDAD[a.severidad]}`}
          >
            <Icono className={`mt-0.5 h-4 w-4 shrink-0 ${CLASES_ICONO[a.severidad]}`} strokeWidth={2} />
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="break-words">{a.mensaje}</p>
              {/* Una alerta que bloquea no tiene casilla: se corrige el dato,
                  se elige otra cosecha o se saca el renglón. Mandar su llave
                  en `alertas_aceptadas` tampoco la quitaría. */}
              {pideConfirmar && (
                <label className="flex cursor-pointer items-center gap-2 font-medium">
                  <Checkbox
                    checked={marcada}
                    disabled={disabled}
                    onCheckedChange={(v) => onAceptar(a.llave, v === true)}
                  />
                  Revisado
                </label>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
