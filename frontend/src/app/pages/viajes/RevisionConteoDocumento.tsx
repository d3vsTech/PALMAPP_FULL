/**
 * Revisión del reconteo leído de la foto de la planilla de campo.
 *
 * El operador compara la foto con la tabla ya llena, corrige lo que haga
 * falta y acepta. Solo al aceptar se crean los detalles del viaje: subir,
 * consultar, revisar, reemparejar y descartar no tocan nada.
 *
 * Contrato: API_VIAJES_CONTEO_DOCUMENTO.md · Guía: ENTREGA_FRONT_CONTEO_DOCUMENTO.md
 */
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Keyboard, Loader2, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '../../components/common/PageHeader';
import ErrorState from '../../components/common/ErrorState';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Checkbox } from '../../components/ui/checkbox';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../../components/ui/alert-dialog';
import { Skeleton } from '../../components/ui/skeleton';
import ListaAlertas from '../../components/viajes/conteo/ListaAlertas';
import TablaConteo from '../../components/viajes/conteo/TablaConteo';
import VisorPlanilla from '../../components/viajes/conteo/VisorPlanilla';
import { ESTADO_LECTURA } from '../../components/viajes/conteo/textos';
import {
  detallesParaConfirmar, useRevisionConteo,
} from '../../components/viajes/conteo/useRevisionConteo';
import {
  conteoDocumentoApi, ConteoDocumentoErrorCodes as Codigos,
  type AlertasSinAtender,
} from '../../../api/conteoDocumento';

/** Error del cliente HTTP: `request.ts` cuelga `code` y el cuerpo en `body`. */
type ErrorConteo = { message?: string; status?: number; code?: string | null; body?: AlertasSinAtender };

export default function RevisionConteoDocumento() {
  const navigate = useNavigate();
  const { id, docId } = useParams<{ id: string; docId: string }>();
  const viajeId = Number(id);
  const documentoId = Number(docId);

  const revision = useRevisionConteo(viajeId, documentoId);
  const { documento, propuesta, cargando, error, revisando, revisable, enCurso } = revision;

  const [hoja, setHoja] = useState(1);
  // Por defecto no: aprobar deja el viaje en validación, y esa es una
  // decisión del operador, no del formulario. Es el mismo default del backend.
  const [aprobarReconteo, setAprobarReconteo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [reemparejando, setReemparejando] = useState(false);
  const [confirmandoDescarte, setConfirmandoDescarte] = useState(false);

  const volverAlConteo = () => navigate(`/viajes/${viajeId}/conteo`);

  const bloqueado = guardando || reemparejando;

  // ── Acciones ──────────────────────────────────────────────────────────────

  const reemparejar = async () => {
    setReemparejando(true);
    try {
      await conteoDocumentoApi.reemparejar(viajeId, documentoId);
      toast.success('Emparejando otra vez con las cosechas de ahora.');
      await revision.recargar();
    } catch (e: unknown) {
      const err = e as ErrorConteo;
      toast.error(err.message ?? 'No se pudo volver a emparejar');
    } finally {
      setReemparejando(false);
    }
  };

  const descartar = async () => {
    setConfirmandoDescarte(false);
    try {
      await conteoDocumentoApi.descartar(viajeId, documentoId);
      toast.success('Lectura descartada. El viaje quedó igual.');
      volverAlConteo();
    } catch (e: unknown) {
      const err = e as ErrorConteo;
      toast.error(err.message ?? 'No se pudo descartar la lectura');
    }
  };

  const aceptar = async () => {
    if (!propuesta) return;
    const { detalles, incompletos } = detallesParaConfirmar(propuesta, revision.ediciones);
    if (incompletos > 0) {
      toast.error('Hay renglones incluidos sin cosecha o sin gajos. Corrígelos o sácalos.');
      return;
    }
    if (detalles.length === 0) {
      toast.error('No hay ningún renglón para guardar.');
      return;
    }

    setGuardando(true);
    try {
      const res = await conteoDocumentoApi.confirmar(viajeId, documentoId, {
        detalles,
        alertas_aceptadas: [...revision.aceptadas],
        aprobar_reconteo: aprobarReconteo,
      });
      toast.success(res.message ?? 'Reconteo guardado.');
      (res.data.advertencias ?? []).forEach((a) => toast.warning(a));
      navigate(`/viajes/${viajeId}`);
    } catch (e: unknown) {
      manejarErrorAlAceptar(e as ErrorConteo);
    } finally {
      setGuardando(false);
    }
  };

  /**
   * El 422 `ALERTAS_SIN_ATENDER` no guardó nada y trae la propuesta
   * recalculada: pasa cuando algo cambió entre la última revisión y el clic,
   * por ejemplo si otro viaje tomó una cosecha. Se repinta con esa propuesta
   * en vez de volver a consultar.
   */
  const manejarErrorAlAceptar = (err: ErrorConteo) => {
    if (err.code === Codigos.ALERTAS_SIN_ATENDER && err.body?.propuesta) {
      revision.aplicarPropuesta(err.body.propuesta);
      toast.error(err.message ?? 'Quedó algo por corregir o por confirmar.');
      return;
    }
    if (err.code === Codigos.DOCUMENTO_YA_CONFIRMADO) {
      toast.info(err.message ?? 'Esta lectura ya se había aceptado.');
      navigate(`/viajes/${viajeId}`);
      return;
    }
    toast.error(err.message ?? 'No se pudo guardar el reconteo');
  };

  // ── Render ────────────────────────────────────────────────────────────────

  if (!id || !docId) {
    return <ErrorState title="Lectura no encontrada" description="La dirección no trae el viaje o la lectura." />;
  }

  if (cargando && !documento) {
    return (
      <div className="space-y-6">
        <PageHeader backTo={`/viajes/${viajeId}/conteo`} title="Revisar la planilla" />
        <Skeleton className="h-[60vh] w-full rounded-xl" />
      </div>
    );
  }

  if (error && !documento) {
    return (
      <div className="space-y-6">
        <PageHeader backTo={`/viajes/${viajeId}/conteo`} title="Revisar la planilla" />
        <Card><CardContent><ErrorState title="No se pudo cargar la lectura" description={error} onRetry={() => void revision.recargar()} /></CardContent></Card>
      </div>
    );
  }

  const cabecera = (
    <PageHeader
      backTo={`/viajes/${viajeId}/conteo`}
      eyebrow={documento?.viaje?.remision ? `Viaje ${documento.viaje.remision}` : undefined}
      title="Revisar la planilla"
      description="Compara cada renglón con la foto. Nada se guarda hasta que aceptes."
      actions={
        <Button variant="outline" onClick={volverAlConteo}>
          <Keyboard className="h-4 w-4" strokeWidth={2} />
          Digitar a mano
        </Button>
      }
    />
  );

  if (enCurso) {
    return (
      <div className="space-y-6">
        {cabecera}
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-primary" strokeWidth={2} />
            <div className="space-y-1">
              <h3 className="text-base font-semibold">Leyendo la planilla…</h3>
              <p className="max-w-md text-sm text-muted-foreground">
                Suele tardar menos de un minuto. Con varias hojas puede tardar más.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (documento?.estado === 'FALLIDO') {
    return (
      <div className="space-y-6">
        {cabecera}
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-14 text-center">
            <div className="space-y-1">
              <h3 className="text-base font-semibold">No se pudo leer la planilla</h3>
              <p className="max-w-md text-sm text-muted-foreground">
                {documento.error_mensaje || 'La foto no se pudo interpretar.'}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={volverAlConteo}>Subir otra foto</Button>
              <Button variant="outline" onClick={volverAlConteo}>
                <Keyboard className="h-4 w-4" strokeWidth={2} />
                Digitar a mano
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!revisable || !propuesta || !documento) {
    return (
      <div className="space-y-6">
        {cabecera}
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-14 text-center">
            <div className="space-y-1">
              <h3 className="text-base font-semibold">
                {documento?.estado === 'CONFIRMADO'
                  ? 'Esta lectura ya se aceptó'
                  : 'Esta lectura ya no se puede revisar'}
              </h3>
              <p className="max-w-md text-sm text-muted-foreground">
                {documento?.estado === 'CONFIRMADO'
                  ? 'Sus cosechas ya están en el viaje.'
                  : `Estado: ${documento ? ESTADO_LECTURA[documento.estado] : '—'}.`}
              </p>
            </div>
            <Button onClick={() => navigate(`/viajes/${viajeId}`)}>Ver el viaje</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { resumen, emparejamiento_ia: ia } = propuesta;
  const puedeAceptar = resumen.se_puede_confirmar && revision.faltanRevisar === 0;

  return (
    <div className="space-y-6">
      {cabecera}

      {documento.estado === 'REVISION_MANUAL' && (
        <div className="rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm">
          {documento.error_mensaje
            || 'La foto se leyó solo en parte: pudo salir cortada o sin renglones legibles. Lo que se leyó se muestra igual.'}
        </div>
      )}

      <ListaAlertas
        alertas={propuesta.viaje.alertas}
        aceptadas={revision.aceptadas}
        onAceptar={revision.marcarAlerta}
        disabled={bloqueado}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <div className="xl:sticky xl:top-20 xl:self-start">
          <Card>
            <CardHeader>
              <CardTitle>La planilla</CardTitle>
              <CardDescription>Lo que se subió, para comparar renglón por renglón.</CardDescription>
            </CardHeader>
            <CardContent>
              <VisorPlanilla
                viajeId={viajeId}
                docId={documentoId}
                archivos={documento.archivos}
                hoja={hoja}
                onHojaChange={setHoja}
              />
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                Renglones
                {revisando && (
                  <span className="flex items-center gap-1.5 text-[13px] font-normal text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
                    Recalculando
                  </span>
                )}
              </CardTitle>
              <CardDescription>
                {`${resumen.renglones_con_dato} con datos · ${resumen.exactos} coinciden · ${resumen.por_ia} los propuso la IA · ${resumen.por_elegir} por elegir`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TablaConteo
                propuesta={propuesta}
                ediciones={revision.ediciones}
                aceptadas={revision.aceptadas}
                disabled={bloqueado}
                onEditar={revision.editarFila}
                onAceptarAlerta={revision.marcarAlerta}
              />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-4">
              <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={aprobarReconteo}
                  disabled={bloqueado}
                  onCheckedChange={(v) => setAprobarReconteo(v === true)}
                />
                <span>
                  <span className="font-medium">Aprobar el reconteo</span>
                  <span className="block text-[13px] text-muted-foreground">
                    El viaje pasa a validación si no le quedan detalles por aprobar. Sin marcar,
                    queda en creado y se puede seguir ajustando en Conteo cosecha.
                  </span>
                </span>
              </label>

              {!puedeAceptar && (
                <p className="text-[13px] text-muted-foreground">
                  {resumen.bloqueos > 0
                    ? `Quedan ${resumen.bloqueos} ${resumen.bloqueos === 1 ? 'aviso que impide guardar' : 'avisos que impiden guardar'}.`
                    : revision.faltanRevisar > 0
                      ? `Falta marcar ${revision.faltanRevisar} ${revision.faltanRevisar === 1 ? 'aviso como revisado' : 'avisos como revisados'}.`
                      : 'No hay renglones para guardar.'}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={aceptar} disabled={!puedeAceptar || bloqueado || revisando}>
                  {guardando && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />}
                  Aceptar y guardar
                </Button>

                {ia.puede_reemparejar && (
                  <Button variant="outline" onClick={reemparejar} disabled={bloqueado}>
                    {reemparejando
                      ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                      : <RefreshCw className="h-4 w-4" strokeWidth={2} />}
                    Volver a emparejar
                  </Button>
                )}

                <Button variant="outline" onClick={() => setConfirmandoDescarte(true)} disabled={bloqueado}>
                  <Trash2 className="h-4 w-4" strokeWidth={2} />
                  Descartar
                </Button>
              </div>

              {ia.disponible && ia.modelo && (
                <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
                  {`Emparejado ${ia.veces} ${ia.veces === 1 ? 'vez' : 'veces'} con ${ia.modelo}.`}
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <AlertDialog open={confirmandoDescarte} onOpenChange={setConfirmandoDescarte}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Descartar esta lectura?</AlertDialogTitle>
            <AlertDialogDescription>
              El viaje queda igual y las fotos se conservan, pero esta propuesta deja de servir.
              Habría que subir la planilla otra vez o digitarla a mano.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={descartar}>Descartar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
