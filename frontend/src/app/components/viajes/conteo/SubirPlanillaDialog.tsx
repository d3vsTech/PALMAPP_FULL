/**
 * Subir la foto de la planilla de campo llena.
 *
 * Solo sube y deja la lectura en cola; la espera y la revisión ocurren en la
 * pantalla de revisión, que se puede recargar sin perder nada porque el
 * documento ya existe en el backend.
 */
import { useRef, useState } from 'react';
import { FileText, Loader2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '../../ui/dialog';
import { Button } from '../../ui/button';
import {
  conteoDocumentoApi, MAX_HOJAS_PLANILLA, TIPOS_PLANILLA, validarPlanillas,
} from '../../../../api/conteoDocumento';

interface Props {
  abierto: boolean;
  onCerrar: () => void;
  viajeId: number;
  /** Lleva a la revisión con el id de la lectura que quedó en cola. */
  onSubida: (documentoId: number) => void;
}

export default function SubirPlanillaDialog({ abierto, onCerrar, viajeId, onSubida }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [subiendo, setSubiendo] = useState(false);

  const cerrar = () => {
    if (subiendo) return;
    setArchivos([]);
    onCerrar();
  };

  const elegir = (lista: FileList | null) => {
    if (!lista || lista.length === 0) return;
    const nuevos = [...archivos, ...Array.from(lista)].slice(0, MAX_HOJAS_PLANILLA);
    const problema = validarPlanillas(nuevos);
    if (problema) {
      toast.error(problema);
      return;
    }
    setArchivos(nuevos);
  };

  const subir = async () => {
    const problema = validarPlanillas(archivos);
    if (problema) {
      toast.error(problema);
      return;
    }
    setSubiendo(true);
    try {
      const { data } = await conteoDocumentoApi.subir(viajeId, archivos);
      // Esa misma foto ya estaba en este viaje: no se vuelve a leer, se sigue
      // con la lectura que ya existe.
      if (data.duplicado) toast.info('Esa foto ya se había subido: se abre la lectura que ya existe.');
      setArchivos([]);
      onSubida(data.documento_id);
    } catch (e: unknown) {
      const err = (e ?? {}) as { message?: string };
      toast.error(err.message || 'No se pudo subir la planilla');
    } finally {
      setSubiendo(false);
    }
  };

  return (
    <Dialog open={abierto} onOpenChange={(v) => { if (!v) cerrar(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Leer la planilla con foto</DialogTitle>
          <DialogDescription>
            Hasta {MAX_HOJAS_PLANILLA} hojas, en PDF, JPG o PNG, de 10 MB cada una.
            Cada archivo es una hoja de la planilla.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={TIPOS_PLANILLA.join(',')}
            className="hidden"
            onChange={(e) => { elegir(e.target.files); e.target.value = ''; }}
          />

          <Button
            variant="outline"
            className="w-full"
            onClick={() => inputRef.current?.click()}
            disabled={subiendo || archivos.length >= MAX_HOJAS_PLANILLA}
          >
            <Upload className="h-4 w-4" strokeWidth={2} />
            {archivos.length === 0 ? 'Elegir las fotos' : 'Agregar otra hoja'}
          </Button>

          {archivos.length > 0 && (
            <ul className="space-y-1.5">
              {archivos.map((f, i) => (
                <li
                  key={`${f.name}-${f.size}-${i}`}
                  className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-[13px]"
                >
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={2} />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="shrink-0 text-muted-foreground">
                    Hoja {i + 1} · {(f.size / (1024 * 1024)).toFixed(1)} MB
                  </span>
                  <button
                    type="button"
                    aria-label={`Quitar ${f.name}`}
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                    disabled={subiendo}
                    onClick={() => setArchivos((prev) => prev.filter((_, j) => j !== i))}
                  >
                    <X className="h-4 w-4" strokeWidth={2} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={cerrar} disabled={subiendo}>Cancelar</Button>
          <Button onClick={subir} disabled={subiendo || archivos.length === 0}>
            {subiendo && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />}
            Subir y leer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
