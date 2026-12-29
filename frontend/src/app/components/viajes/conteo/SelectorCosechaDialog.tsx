/**
 * Elegir la cosecha de un renglón a mano.
 *
 * Las opciones salen, en este orden, de `candidatas`, de `sugerencias` y de
 * los mismos selects que ya usa "Conteo cosecha": así el operador no tiene que
 * salirse de la revisión para encontrar una cosecha que la IA no propuso.
 */
import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '../../ui/dialog';
import { Button } from '../../ui/button';
import { Label } from '../../ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../../ui/select';
import { viajesApi, type CosechaLibre, type OperacionDisponible } from '../../../../api/viajes';
import type { CosechaPropuesta } from '../../../../api/conteoDocumento';
import { fechaCorta, resumenCosecha } from './textos';

interface Props {
  abierto: boolean;
  onCerrar: () => void;
  /** Renglón que se está resolviendo, para el título. */
  titulo: string;
  candidatas?: CosechaPropuesta[];
  sugerencias?: CosechaPropuesta[];
  cosechaActual: number | null;
  onElegir: (cosechaId: number) => void;
}

export default function SelectorCosechaDialog({
  abierto, onCerrar, titulo, candidatas = [], sugerencias = [], cosechaActual, onElegir,
}: Props) {
  const [planillas, setPlanillas] = useState<OperacionDisponible[]>([]);
  const [planillaId, setPlanillaId] = useState('');
  const [cosechas, setCosechas] = useState<CosechaLibre[]>([]);
  const [cargandoPlanillas, setCargandoPlanillas] = useState(false);
  const [cargandoCosechas, setCargandoCosechas] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Las planillas se piden al abrir, no antes: el caso normal es resolver el
  // renglón con una candidata y no llegar nunca a este buscador.
  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    setCargandoPlanillas(true);
    setError(null);
    viajesApi.operacionesDisponibles()
      .then((r) => { if (vigente) setPlanillas(r.data ?? []); })
      .catch((e: unknown) => {
        if (!vigente) return;
        setError(((e ?? {}) as { message?: string }).message || 'No se pudieron cargar las planillas');
      })
      .finally(() => { if (vigente) setCargandoPlanillas(false); });
    return () => { vigente = false; };
  }, [abierto]);

  useEffect(() => {
    if (!planillaId) { setCosechas([]); return; }
    let vigente = true;
    setCargandoCosechas(true);
    viajesApi.cosechasLibresDeOperacion(Number(planillaId))
      .then((r) => { if (vigente) setCosechas(r.data ?? []); })
      .catch((e: unknown) => {
        if (!vigente) return;
        setError(((e ?? {}) as { message?: string }).message || 'No se pudieron cargar las cosechas');
      })
      .finally(() => { if (vigente) setCargandoCosechas(false); });
    return () => { vigente = false; };
  }, [planillaId]);

  const elegir = (id: number) => {
    onElegir(id);
    onCerrar();
  };

  return (
    <Dialog open={abierto} onOpenChange={(v) => { if (!v) onCerrar(); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Elegir la cosecha</DialogTitle>
          <DialogDescription>{titulo}</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {candidatas.length > 0 && (
            <Grupo
              titulo="Opciones del renglón"
              nota="Lo que proponen la regla exacta y la IA."
              cosechas={candidatas}
              actual={cosechaActual}
              onElegir={elegir}
            />
          )}

          {sugerencias.length > 0 && (
            <Grupo
              titulo="Cosechas parecidas"
              nota="Ninguna se elige sola: verifícala contra la foto."
              cosechas={sugerencias}
              actual={cosechaActual}
              onElegir={elegir}
            />
          )}

          <div className="space-y-3 border-t border-border pt-4">
            <div className="space-y-2">
              <Label>Buscar en las planillas aprobadas</Label>
              <Select value={planillaId} onValueChange={setPlanillaId} disabled={cargandoPlanillas}>
                <SelectTrigger>
                  <SelectValue placeholder={cargandoPlanillas ? 'Cargando…' : 'Elige una planilla'} />
                </SelectTrigger>
                <SelectContent>
                  {planillas.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {`Cosecha del ${fechaCorta(p.fecha)} · ${p.cosechas_disponibles_count} por despachar`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {cargandoCosechas && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                Cargando las cosechas…
              </p>
            )}

            {!cargandoCosechas && planillaId && cosechas.length === 0 && (
              <p className="text-sm text-muted-foreground">Esa planilla no tiene cosechas por despachar.</p>
            )}

            {!cargandoCosechas && cosechas.length > 0 && (
              <ul className="space-y-1.5">
                {cosechas.map((c) => (
                  <li key={c.id}>
                    <Opcion
                      etiqueta={resumenCosecha({
                        id: c.id,
                        fecha: c.fecha ?? c.operacion?.fecha ?? '',
                        lote: c.lote?.nombre ?? null,
                        sublote: c.sublote?.nombre ?? null,
                        colaboradores: c.colaboradores,
                        gajos_reportados: c.gajos_reportados,
                        gajos_pendientes: c.gajos_pendientes_enviar ?? c.gajos_reportados,
                        planilla_aprobada: true,
                      })}
                      activa={cosechaActual === c.id}
                      onClick={() => elegir(c.id)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onCerrar}>Cancelar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Grupo({ titulo, nota, cosechas, actual, onElegir }: {
  titulo: string;
  nota: string;
  cosechas: CosechaPropuesta[];
  actual: number | null;
  onElegir: (id: number) => void;
}) {
  return (
    <div className="space-y-2">
      <div>
        <p className="text-sm font-semibold">{titulo}</p>
        <p className="text-[13px] text-muted-foreground">{nota}</p>
      </div>
      <ul className="space-y-1.5">
        {cosechas.map((c) => (
          <li key={c.id}>
            <Opcion etiqueta={resumenCosecha(c)} activa={actual === c.id} onClick={() => onElegir(c.id)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Opcion({ etiqueta, activa, onClick }: { etiqueta: string; activa: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left text-[13px] transition-colors ${
        activa
          ? 'border-primary bg-primary-soft text-foreground'
          : 'border-border bg-card hover:bg-muted'
      }`}
    >
      {activa && <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" strokeWidth={2.5} />}
      <span className="min-w-0 break-words">{etiqueta}</span>
    </button>
  );
}
