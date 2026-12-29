/**
 * CampoStickerRemision — vista previa y controles de la foto del sticker.
 *
 * Es presentacional: el archivo elegido y la marca de quitar viven en el
 * formulario, que es quien arma el cuerpo de la petición. Mismo patrón visual
 * del logo en DatosEmpresaTab.
 */
import { useRef } from 'react';
import { Image as ImageIcon, Upload, X } from 'lucide-react';
import { Button } from '../ui/button';

interface CampoStickerRemisionProps {
  /** URL que se muestra: la del archivo pendiente o la guardada. `null` sin foto. */
  previsualizacion: string | null;
  /** Nombre del archivo pendiente de subir, si lo hay. */
  nombreArchivo?: string;
  /** La extractora tenía foto y el usuario la marcó para quitar. */
  marcadaParaQuitar?: boolean;
  disabled?: boolean;
  onElegir: (file: File) => void;
  onDescartar: () => void;
  /** La imagen guardada no cargó: el archivo ya no está en el servidor. */
  onRota: () => void;
}

export function CampoStickerRemision({
  previsualizacion,
  nombreArchivo,
  marcadaParaQuitar,
  disabled,
  onElegir,
  onDescartar,
  onRota,
}: CampoStickerRemisionProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const alElegir = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // permite volver a elegir el mismo archivo tras un error
    if (file) onElegir(file);
  };

  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
      <div className="shrink-0">
        {previsualizacion ? (
          <div className="flex h-28 w-48 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/60">
            <img
              src={previsualizacion}
              alt="Sticker de la extractora"
              className="max-h-full max-w-full object-contain p-2"
              onError={onRota}
            />
          </div>
        ) : (
          <div className="flex h-28 w-48 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/60 text-muted-foreground">
            <ImageIcon className="h-5 w-5" strokeWidth={2} />
            <span className="text-xs">Sin sticker</span>
          </div>
        )}
      </div>

      <div className="flex-1 space-y-3">
        {/* El input real va oculto: el botón es el control visible. */}
        <input
          aria-label="Seleccionar la foto del sticker"
          id="sticker"
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={alElegir}
          className="hidden"
          disabled={disabled}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => inputRef.current?.click()}
            disabled={disabled}
          >
            <Upload strokeWidth={2} />
            {previsualizacion ? 'Cambiar foto' : 'Subir foto'}
          </Button>
          {(nombreArchivo || previsualizacion) && (
            <Button
              type="button"
              variant="ghost"
              className="text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
              onClick={onDescartar}
              disabled={disabled}
            >
              <X strokeWidth={2} />
              Quitar
            </Button>
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          Formatos PNG, JPG o WEBP de máximo 4 MB.
        </p>

        {nombreArchivo && (
          <p className="text-xs text-muted-foreground">
            {nombreArchivo} · se sube al guardar.
          </p>
        )}
        {marcadaParaQuitar && !nombreArchivo && (
          <p className="text-xs text-muted-foreground">
            La foto guardada se borra al guardar.
          </p>
        )}
      </div>
    </div>
  );
}
