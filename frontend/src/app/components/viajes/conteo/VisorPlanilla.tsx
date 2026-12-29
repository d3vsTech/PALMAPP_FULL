/**
 * La foto de la planilla, al lado de la tabla.
 *
 * Tiene que verse a la vez que los renglones: el operador compara cada uno
 * con el papel. Con varias hojas hay una pestaña por hoja.
 *
 * Los archivos están en disco privado, así que no sirve poner la URL en el
 * `src`: se piden con el token y se pintan desde el blob.
 */
import { useEffect, useState } from 'react';
import { FileWarning, Loader2, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '../../ui/button';
import { conteoDocumentoApi, type ArchivoConteo } from '../../../../api/conteoDocumento';

interface Props {
  viajeId: number;
  docId: number;
  archivos: ArchivoConteo[];
  /** Hoja visible, desde 1. La controla la pantalla para seguir a la tabla. */
  hoja: number;
  onHojaChange: (hoja: number) => void;
}

export default function VisorPlanilla({ viajeId, docId, archivos, hoja, onHojaChange }: Props) {
  const archivo = archivos.find((a) => a.hoja === hoja) ?? archivos[0];
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    if (!archivo) return;
    let vigente = true;
    let creada: string | null = null;

    setCargando(true);
    setError(null);
    setZoom(1);

    conteoDocumentoApi.archivo(viajeId, docId, archivo.hoja)
      .then((blob) => {
        if (!vigente) return;
        creada = URL.createObjectURL(blob);
        setUrl(creada);
      })
      .catch((e: unknown) => {
        if (!vigente) return;
        const err = (e ?? {}) as { message?: string };
        setError(err.message || 'No se pudo cargar la foto de la planilla');
        setUrl(null);
      })
      .finally(() => { if (vigente) setCargando(false); });

    return () => {
      vigente = false;
      if (creada) URL.revokeObjectURL(creada);
    };
  }, [viajeId, docId, archivo]);

  if (!archivo) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground">
        Esta lectura no tiene archivos.
      </div>
    );
  }

  const esPdf = archivo.mime_type === 'application/pdf';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {archivos.length > 1 ? (
          <div className="flex flex-wrap gap-1.5">
            {archivos.map((a) => (
              <button
                key={a.hoja}
                type="button"
                onClick={() => onHojaChange(a.hoja)}
                className={`rounded-full border px-3 py-1 text-[13px] font-medium transition-colors ${
                  a.hoja === archivo.hoja
                    ? 'border-primary bg-primary-soft text-primary'
                    : 'border-border bg-card text-muted-foreground hover:bg-muted'
                }`}
              >
                Hoja {a.hoja}
              </button>
            ))}
          </div>
        ) : (
          <p className="truncate text-[13px] text-muted-foreground">{archivo.nombre_original}</p>
        )}

        {!esPdf && (
          <div className="flex items-center gap-1">
            <Button
              variant="outline" size="icon" aria-label="Alejar"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
              disabled={zoom <= 1}
            >
              <ZoomOut className="h-4 w-4" strokeWidth={2} />
            </Button>
            <Button
              variant="outline" size="icon" aria-label="Acercar"
              onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
              disabled={zoom >= 4}
            >
              <ZoomIn className="h-4 w-4" strokeWidth={2} />
            </Button>
          </div>
        )}
      </div>

      <div className="overflow-auto rounded-lg border border-border bg-muted" style={{ maxHeight: '70vh' }}>
        {cargando && (
          <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" strokeWidth={2} />
            Cargando la foto…
          </div>
        )}

        {!cargando && error && (
          <div className="flex h-64 flex-col items-center justify-center gap-2 px-4 text-center text-sm text-muted-foreground">
            <FileWarning className="h-5 w-5 text-destructive" strokeWidth={2} />
            {error}
          </div>
        )}

        {!cargando && !error && url && (
          esPdf
            ? <iframe src={url} title={`Hoja ${archivo.hoja}`} className="h-[70vh] w-full border-0" />
            : (
              <img
                src={url}
                alt={`Planilla de campo, hoja ${archivo.hoja}`}
                className="origin-top-left"
                style={{ width: `${zoom * 100}%`, maxWidth: 'none' }}
              />
            )
        )}
      </div>
    </div>
  );
}
