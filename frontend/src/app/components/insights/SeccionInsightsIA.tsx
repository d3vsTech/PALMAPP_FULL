/**
 * SeccionInsightsIA
 *
 * Bloque del panel de inicio con las recomendaciones del análisis IA más
 * reciente de la finca.
 *
 * Comportamiento:
 *  1. Al montar, `GET /insights?scope=TENANT&estado=COMPLETADO&per_page=1`.
 *  2. Si existe y tiene < 24h → mostrar tal cual.
 *  3. Si no existe o es > 24h → dispara `POST /insights` automáticamente
 *     con período mensual y scope TENANT, y hace polling.
 *  4. Mientras procesa → skeleton con contador.
 *  5. Al completar → las recomendaciones pendientes.
 *  6. Botón "Regenerar" siempre disponible (respetando rate limit).
 *
 * 2026-12-23 — Las alertas salieron de acá: viven en la campanita de la barra
 * superior, que muestra las del último análisis de toda la finca
 * (ENTREGA_FRONT_ALERTAS_EN_CAMPANITA.md). Este bloque solo deja el aviso de
 * cuántas hay, con el enlace que la abre.
 *
 * Ver API_INSIGHTS.md.
 */
import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import {
  Sparkles, RefreshCw, Loader2, AlertTriangle, Info,
  CheckCircle2, ChevronDown, ChevronUp,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  insightsApi, esInsightReciente, DOMINIO_LABEL,
  PRIORIDAD_LABEL, InsightErrorCodes,
  type Insight, type Prioridad,
} from '../../../api/insights';
import { abrirAlertas, avisarAlertasCambiaron } from '../layout/shellState';
import { haceCuanto } from '../../utils/fecha';
import { partirPasos, primeraFrase, sinJerga } from '../../lib/texto';
import { useResumenAlertas } from './useAlertasVigentes';

/** Los pasos de una sugerencia, tal como los numera el análisis. */
function PasosSugeridos({ texto }: { texto: string }) {
  const pasos = partirPasos(texto);
  if (pasos.length === 0) return null;
  if (pasos.length === 1) {
    return <p className="mt-2 text-[13px] leading-relaxed text-foreground">{pasos[0]}</p>;
  }
  return (
    <ol className="mt-2 list-decimal space-y-0.5 pl-4 text-[13px] leading-relaxed text-foreground">
      {pasos.map((paso) => <li key={paso}>{paso}</li>)}
    </ol>
  );
}

/** Tarjetas que se ven de entrada: una fila completa en pantalla grande. */
const TOPE_TARJETAS = 3;

export function SeccionInsightsIA() {
  const [insight, setInsight] = useState<Insight | null>(null);
  const [estadoUi, setEstadoUi] = useState<'inicial' | 'buscando' | 'generando' | 'listo' | 'error' | 'sin_datos'>('inicial');
  const [progreso, setProgreso] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [retryAfter, setRetryAfter] = useState<number | null>(null);
  /*
   * El servidor no tiene IA configurada. No es algo que el usuario pueda
   * arreglar, así que la sección se oculta en vez de dejar un panel en rojo
   * encima del panel todos los días.
   */
  const [noDisponible, setNoDisponible] = useState(false);
  const [prioridad, setPrioridad] = useState<Prioridad | 'TODAS'>('TODAS');
  const [mostrarTodas, setMostrarTodas] = useState(false);
  /** Solo para el aviso de "tienes N alertas"; la lista vive en la campanita. */
  const { resumen: resumenAlertas } = useResumenAlertas();

  // Al cambiar de filtro la selección empieza otra vez: dejar abierto lo
  // anterior muestra de golpe tarjetas que nadie pidió.
  useEffect(() => {
    setMostrarTodas(false);
  }, [prioridad]);

  /** Dispara POST /insights + polling. Se llama al montar si no hay reciente,
   *  o cuando el usuario pulsa "Regenerar". */
  const generar = useCallback(async () => {
    setEstadoUi('generando');
    setError(null);
    setProgreso(0);
    try {
      const res = await insightsApi.generar({
        periodo_tipo: 'MENSUAL',
        scope_tipo: 'TENANT',
      });
      // Si el backend reusó uno reciente, no hace falta polling.
      if (res.reused) {
        const completo = await insightsApi.ver(res.id);
        setInsight(completo);
        setEstadoUi('listo');
        return;
      }
      // Polling.
      const t0 = Date.now();
      const completo = await insightsApi.esperar(res.id, {
        delayMs: 3000,
        onProgress: () => {
          // Estimación visual: 30s promedio → % lineal máximo 90%.
          const t = Date.now() - t0;
          setProgreso(Math.min(90, Math.round((t / 30_000) * 90)));
        },
      });
      setProgreso(100);
      if (completo.estado === 'FALLIDO') {
        console.error('[Insight FALLIDO]', completo.error_mensaje);
        setError(completo.error_mensaje ?? 'El servicio falló tras varios reintentos');
        setEstadoUi('error');
      } else {
        setInsight(completo);
        setEstadoUi('listo');
        // Las alertas vigentes pasan a ser las de este análisis.
        avisarAlertasCambiaron();
      }
    } catch (err: any) {
      const code = err?.code ?? err?.error_code;
      if (code === InsightErrorCodes.RATE_LIMIT_USUARIO || code === InsightErrorCodes.RATE_LIMIT_TENANT) {
        const sec = Number(err?.retry_after_seconds ?? err?.body?.retry_after_seconds ?? 60);
        setRetryAfter(sec);
        setError(
          code === InsightErrorCodes.RATE_LIMIT_USUARIO
            ? `Estás generando insights muy rápido. Reintenta en ${sec}s.`
            : `Se alcanzó el límite de análisis de esta hora. Espere unos minutos.`,
        );
      } else if (code === InsightErrorCodes.ANTHROPIC_SIN_CONFIGURAR) {
        setNoDisponible(true);
      } else {
        setError(err?.message ?? 'No se pudo generar el diagnóstico');
      }
      setEstadoUi('error');
    }
  }, []);

  /** Al montar: busca el último insight COMPLETADO. Si es reciente lo usa;
   *  si no, dispara generación automática. */
  useEffect(() => {
    let cancelado = false;
    (async () => {
      setEstadoUi('buscando');
      try {
        const lista = await insightsApi.listar({
          scope_tipo: 'TENANT',
          estado: 'COMPLETADO',
          per_page: 1,
        });
        if (cancelado) return;
        const ultimo = lista.data[0];
        if (ultimo && esInsightReciente(ultimo, 24)) {
          const completo = await insightsApi.ver(ultimo.id);
          if (cancelado) return;
          setInsight(completo);
          setEstadoUi('listo');
        } else {
          // No hay reciente → generar automáticamente.
          await generar();
        }
      } catch (err: any) {
        if (cancelado) return;
        if ((err?.code ?? err?.error_code) === InsightErrorCodes.ANTHROPIC_SIN_CONFIGURAR) {
          setNoDisponible(true);
          return;
        }
        // Si el listar falla por otra cosa (403 permiso), se muestra el error.
        setError(err?.message ?? 'No se pudo cargar el diagnóstico');
        setEstadoUi('error');
      }
    })();
    return () => { cancelado = true; };
  }, [generar]);

  /** Countdown para reactivar el botón "Regenerar" tras rate limit. */
  useEffect(() => {
    if (retryAfter == null || retryAfter <= 0) return;
    const t = setInterval(() => {
      setRetryAfter((v) => (v == null ? null : v - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [retryAfter]);

  /** Cambia el estado de una recomendación y la refleja sin recargar. */
  const marcar = async (id: number, estado: 'APLICADA' | 'DESCARTADA') => {
    try {
      const upd = await insightsApi.marcarRecomendacion(id, estado);
      if (estado === 'APLICADA') toast.success('Sugerencia aplicada');
      setInsight((prev) => prev ? {
        ...prev,
        recomendaciones: (prev.recomendaciones ?? []).map((x) => (x.id === upd.id ? upd : x)),
      } : prev);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : estado === 'APLICADA' ? 'No se pudo aplicar' : 'No se pudo descartar',
      );
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────

  const recomendaciones = (insight?.recomendaciones ?? []).filter(
    (r) => r.estado === 'PENDIENTE',
  );

  /** Cuantas sugerencias hay de cada prioridad, para las pastillas. */
  const porPrioridad = (['ALTA', 'MEDIA', 'BAJA'] as const)
    .map((p) => ({ p, cuantas: recomendaciones.filter((r) => r.prioridad === p).length }))
    .filter((x) => x.cuantas > 0);

  const filtradas = recomendaciones.filter(
    (r) => prioridad === 'TODAS' || r.prioridad === prioridad,
  );

  /**
   * El diseño pone tres tarjetas, una fila completa en pantalla grande. El
   * backend manda las que haya, así que el resto espera detrás del botón.
   */
  const sobran = Math.max(0, filtradas.length - TOPE_TARJETAS);
  const visibles = mostrarTodas ? filtradas : filtradas.slice(0, TOPE_TARJETAS);

  /**
   * El análisis no encontró nada de qué hablar: ni alertas ni
   * recomendaciones. Pasa con una finca recién creada, y en ese caso el
   * resumen del modelo describe el problema en sus propios términos ("el
   * snapshot del tenant 6 está vacío"), que no es lenguaje para quien
   * administra una finca. Se decide por la estructura y no por el texto:
   * buscar palabras dentro del resumen se rompe al primer cambio del prompt.
   */
  const sinHallazgos =
    (insight?.alertas?.length ?? 0) === 0 &&
    (insight?.recomendaciones?.length ?? 0) === 0;

  const generandoInforme = estadoUi === 'generando';
  const esperandoTurno = retryAfter != null && retryAfter > 0;
  const cuantasAlertas = resumenAlertas?.total ?? 0;

  const resumenVista = recomendaciones.length === 0
    ? 'Sin sugerencias por ahora'
    : `${recomendaciones.length} ${recomendaciones.length === 1 ? 'recomendación' : 'recomendaciones'}`;

  /**
   * Antigüedad del informe y su fecha exacta para el título emergente. Lo que
   * importa de un análisis es qué tan fresco está, no el día y la hora: ocupa
   * menos y se entiende de una.
   */
  const fechaInforme = insight?.procesado_at
    ? {
      relativa: haceCuanto(new Date(insight.procesado_at)),
      completa: new Date(insight.procesado_at).toLocaleString('es-CO'),
    }
    : null;

  if (noDisponible) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-4">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/30 text-primary dark:bg-accent/20 dark:text-accent">
            <Sparkles className="h-4 w-4" strokeWidth={2} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="text-base">Recomendaciones para tu finca</h2>
              <span className="inline-flex items-center rounded-full bg-accent/30 px-2.5 py-0.5 text-xs font-semibold text-primary dark:bg-accent/20 dark:text-accent">
                Análisis con IA
              </span>
            </div>
            <p className="text-[13px] text-muted-foreground">
              La inteligencia artificial de PalmApp analiza la información de tu finca y te sugiere qué hacer.
            </p>
            {/* Sin esta línea las alertas quedan escondidas para quien no
                mira la campanita. */}
            {cuantasAlertas > 0 && (
              <button
                type="button"
                onClick={abrirAlertas}
                className="mt-1 text-[13px] font-semibold text-primary hover:underline"
              >
                Tienes {cuantasAlertas} {cuantasAlertas === 1 ? 'alerta' : 'alertas'} por revisar →
              </button>
            )}
          </div>
        </div>
        {/* Una sola línea: qué hay por aplicar y qué tan viejo es el informe,
            con el botón al frente. La fecha exacta queda en el título
            emergente. En celular el botón se queda en su símbolo. */}
        {fechaInforme && (
          <div className="flex items-center justify-between gap-3 pl-[38px] md:shrink-0 md:justify-end md:pl-0">
            <p
              className="truncate text-[13px] text-muted-foreground"
              title={`Último análisis: ${fechaInforme.completa}`}
            >
              {resumenVista}
              <span aria-hidden> · </span>
              {fechaInforme.relativa}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={generar}
              disabled={generandoInforme || esperandoTurno}
              className="shrink-0"
              aria-label="Regenerar el análisis"
              title="Regenerar el análisis"
            >
              {generandoInforme
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                : <RefreshCw className="h-3.5 w-3.5" />}
              {/* La cuenta regresiva se muestra siempre: sin ella el botón
                  parece apagado sin motivo. */}
              <span className={esperandoTurno ? undefined : 'hidden sm:inline'}>
                {generandoInforme
                  ? 'Generando...'
                  : esperandoTurno
                    ? `${retryAfter}s`
                    : 'Regenerar'}
              </span>
            </Button>
          </div>
        )}
      </div>

      {/* Estados: buscando / generando / error / sin_datos / listo */}
      {(estadoUi === 'buscando' || estadoUi === 'generando') && (
        <Card>
          <CardContent className="p-6 space-y-3">
            <div className="flex items-center gap-3">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <div className="flex-1">
                <p className="text-sm font-medium">
                  {estadoUi === 'buscando'
                    ? 'Buscando el último informe de tu finca...'
                    : 'Analizando tu finca, esto puede tomar un momento...'}
                </p>
                {estadoUi === 'generando' && (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Estamos revisando la producción, calidad, personal y cosecha del último mes.
                  </p>
                )}
              </div>
            </div>
            {estadoUi === 'generando' && (
              <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-primary h-full transition duration-500"
                  style={{ width: `${progreso}%` }}
                />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {estadoUi === 'error' && (
        <Card className="border-destructive/30 bg-destructive/5">
          <CardContent className="p-6 space-y-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-destructive flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-medium text-destructive">
                  No pudimos hacer el análisis
                </p>
                <p className="text-sm text-muted-foreground mt-1">{error}</p>
              </div>
            </div>
            <Button
              onClick={generar}
              disabled={retryAfter != null && retryAfter > 0}
              size="sm"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {retryAfter && retryAfter > 0 ? `Espera ${retryAfter}s` : 'Reintentar'}
            </Button>
          </CardContent>
        </Card>
      )}

      {estadoUi === 'listo' && insight && sinHallazgos && (
        <Card>
          <CardContent>
            <div className="flex items-start gap-3">
              <Info className="mt-0.5 h-5 w-5 flex-shrink-0 text-muted-foreground" />
              <div>
                <p className="font-medium">Todavía no hay nada que reportar</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  No encontramos novedades en el último mes. A medida que registre predios,
                  lotes, cosecha y viajes, aquí van a aparecer las recomendaciones para su finca.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {estadoUi === 'listo' && insight && !sinHallazgos && (
        <>
          {porPrioridad.length > 1 && (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar por prioridad">
              {([{ p: 'TODAS' as const, cuantas: recomendaciones.length }, ...porPrioridad]).map(({ p, cuantas }) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPrioridad(p)}
                  aria-pressed={prioridad === p}
                  className={`rounded-full border px-3 py-1 text-[13px] font-medium transition-colors ${
                    prioridad === p
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {p === 'TODAS' ? 'Todas' : PRIORIDAD_LABEL[p].label}
                  <span className="ml-1 opacity-70">({cuantas})</span>
                </button>
              ))}
            </div>
          )}

          {filtradas.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-center">
                <CheckCircle2 className="h-8 w-8 text-success mx-auto mb-2" />
                <p className="font-medium text-foreground">Nada por hacer de momento</p>
                <p className="text-sm text-muted-foreground mt-1">
                  El último análisis no dejó recomendaciones pendientes.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-3 md:gap-4 xl:grid-cols-3" role="list" aria-label="Sugerencias para tu finca">
              {visibles.map((r) => (
                <div
                  key={r.id}
                  role="listitem"
                  className="flex flex-col rounded-xl border border-border bg-card p-4"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${PRIORIDAD_LABEL[r.prioridad].badgeClass}`}>
                      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
                      {PRIORIDAD_LABEL[r.prioridad].label}
                    </span>
                    <span className="truncate text-[13px] font-medium text-muted-foreground">
                      {DOMINIO_LABEL[r.dominio]}
                    </span>
                  </div>

                  <p className="mt-3 line-clamp-2 text-[15px] font-semibold leading-snug text-foreground" title={sinJerga(r.titulo)}>
                    {sinJerga(r.titulo)}
                  </p>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground" title={sinJerga(r.descripcion)}>
                    {primeraFrase(r.descripcion)}
                  </p>
                  <PasosSugeridos texto={r.accion_sugerida} />
                  {r.kpi_objetivo && r.delta_pct_estimado && (
                    <p className="mt-1.5 text-xs text-primary">
                      Mejora esperada {r.delta_pct_estimado} %
                      {r.horizonte_dias && ` en ${r.horizonte_dias} dias`}
                    </p>
                  )}

                  <div className="mt-auto flex items-center gap-2 pt-3">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void marcar(r.id, 'APLICADA')}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                      Aplicar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void marcar(r.id, 'DESCARTADA')}
                    >
                      Descartar
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* El diseño deja tres tarjetas a la vista. El backend manda las
              que haya, así que las demás esperan aquí. */}
          {sobran > 0 && (
            <div className="flex justify-center">
              <Button
                variant="outline"
                onClick={() => setMostrarTodas((v) => !v)}
                aria-expanded={mostrarTodas}
              >
                {mostrarTodas
                  ? <><ChevronUp className="h-4 w-4" strokeWidth={2} />Ver menos</>
                  : <><ChevronDown className="h-4 w-4" strokeWidth={2} />Ver {sobran} más</>}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
