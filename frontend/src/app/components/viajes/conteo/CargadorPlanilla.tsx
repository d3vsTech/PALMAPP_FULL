/**
 * Cargar la foto de la planilla de campo llena, dentro del paso "Cosecha".
 *
 * Mismo patrón que "Cargar remisión" (la carga del formulario de extractora
 * en `DetalleViaje`): input de archivo a la vista, formatos debajo, recuadro
 * punteado mientras no hay nada cargado y la salida a digitar a mano ahí
 * mismo. Lo que cambia es que aquí van hasta cinco hojas, porque un camión
 * con más de diez cosechas usa varias.
 *
 * Solo sube y deja la lectura en cola. La espera y la revisión viven en
 * `RevisionConteoDocumento`, así recargar no pierde la lectura.
 */
import { useState } from 'react';
import { FileText, Keyboard, Loader2, Sparkles, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../../ui/card';
import { Input } from '../../ui/input';
import { Label } from '../../ui/label';
import { usePreviewUrls } from '../../../hooks/usePreviewUrl';
import {
  conteoDocumentoApi, MAX_HOJAS_PLANILLA, TIPOS_PLANILLA, validarPlanillas,
} from '../../../../api/conteoDocumento';

interface Props {
  viajeId: number;
  /**
   * Ofrecer la salida a digitar. Con el formulario ya desplegado debajo el
   * botón sobra: señalaría algo que el operador está viendo.
   */
  mostrarDigitarAMano?: boolean;
  /** La lectura quedó en cola: hay que llevar a la revisión con ese id. */
  onSubida: (documentoId: number) => void;
  /** El operador prefiere digitar: se despliega el formulario de siempre. */
  onDigitarAMano: () => void;
}

export default function CargadorPlanilla({
  viajeId, mostrarDigitarAMano = true, onSubida, onDigitarAMano,
}: Props) {
  const [archivos, setArchivos] = useState<File[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const previsualizaciones = usePreviewUrls(archivos);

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

  const leerConIa = async () => {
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
      onSubida(data.documento_id);
    } catch (e: unknown) {
      const err = (e ?? {}) as { message?: string };
      toast.error(err.message || 'No se pudo subir la planilla');
    } finally {
      setSubiendo(false);
    }
  };

  const hayArchivos = archivos.length > 0;

  return (
    <Card>
      <CardHeader>
        <div className="space-y-1">
          <CardTitle>Planilla de campo</CardTitle>
          <p className="text-sm text-muted-foreground">
            Sube la foto de la planilla llena para que la IA la lea, o digita las cosechas a mano
          </p>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="conteocose-planilla-archivos">Imagen de la planilla</Label>
          <div className="flex flex-col gap-3">
            <Input
              id="conteocose-planilla-archivos"
              type="file"
              multiple
              accept={TIPOS_PLANILLA.join(',')}
              className="cursor-pointer"
              disabled={subiendo || archivos.length >= MAX_HOJAS_PLANILLA}
              onChange={(e) => { elegir(e.target.files); e.target.value = ''; }}
            />
            <p className="text-xs text-muted-foreground">
              Formatos permitidos: JPG, PNG, PDF. Hasta {MAX_HOJAS_PLANILLA} hojas de 10 MB cada una;
              cada archivo es una hoja de la planilla.
            </p>
          </div>
        </div>

        {hayArchivos && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              {archivos.map((f, i) => (
                <div
                  key={`${f.name}-${f.size}-${i}`}
                  className="relative overflow-hidden rounded-lg border border-border bg-muted/60"
                >
                  {previsualizaciones[i] ? (
                    <img
                      src={previsualizaciones[i] as string}
                      alt={`Hoja ${i + 1} de la planilla`}
                      className="h-auto max-h-[320px] w-full object-contain"
                    />
                  ) : (
                    <div className="flex h-40 flex-col items-center justify-center gap-2 px-4 text-center">
                      <FileText className="h-6 w-6 text-muted-foreground" strokeWidth={2} />
                      <p className="break-all text-sm text-muted-foreground">{f.name}</p>
                    </div>
                  )}
                  <span className="absolute left-2 top-2 rounded-full bg-card px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                    Hoja {i + 1}
                  </span>
                  <Button
                    variant="outline" size="icon"
                    onClick={() => setArchivos((prev) => prev.filter((_, j) => j !== i))}
                    disabled={subiendo}
                    className="absolute right-2 top-2 bg-card text-muted-foreground hover:text-destructive"
                    aria-label={`Quitar ${f.name}`}
                  >
                    <X className="h-4 w-4" strokeWidth={2} />
                  </Button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={leerConIa} disabled={subiendo}>
                {subiendo
                  ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                  : <Sparkles className="h-4 w-4" strokeWidth={2} />}
                {subiendo ? 'Subiendo…' : 'Leer con IA'}
              </Button>
              {mostrarDigitarAMano && (
                <Button type="button" variant="outline" onClick={onDigitarAMano} disabled={subiendo}>
                  <Keyboard className="h-4 w-4" strokeWidth={2} />
                  Digitar las cosechas a mano
                </Button>
              )}
            </div>
          </div>
        )}

        {!hayArchivos && (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-4 py-10 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Upload className="h-6 w-6" strokeWidth={2} />
            </span>
            <div className="space-y-1">
              <p className="font-semibold text-foreground">Carga la planilla de campo</p>
              <p className="text-sm text-muted-foreground">
                La IA leerá los renglones y propondrá la cosecha de cada uno.
              </p>
            </div>
            {/* Esto es un atajo, no un reemplazo: la salida a digitar siempre
                está a la vista. */}
            {mostrarDigitarAMano && (
              <Button type="button" variant="outline" onClick={onDigitarAMano}>
                <Keyboard className="h-4 w-4" strokeWidth={2} />
                Digitar las cosechas a mano
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
