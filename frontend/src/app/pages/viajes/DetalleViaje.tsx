import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Badge } from '../../components/ui/badge';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../../components/ui/alert-dialog';
import {
  ArrowLeft, ArrowRight, Check, Truck, Leaf, Trash2, Edit, X,
  CheckCircle, Sparkles, Upload, Loader2,
  AlertTriangle, Download, Settings, Weight, Save,
  RotateCcw, Undo2, Keyboard,
} from 'lucide-react';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../../components/ui/select';
import { toast } from 'sonner';
import {
  viajesApi, strField, empresasTransportadorasApi, extractorasApi, ViajesErrorCodes,
  type Viaje, type ViajeDetalle, type EstadoViajeApi, type EstadoOcrDocumento,
  type TransportadorSelect, type ExtractoraSelect, type ValidacionesCruzadas,
} from '../../../api/viajes';
import { formatFecha, formatHora } from '../../utils/fecha';
import { useAuth } from '../../contexts/AuthContext';
import { RevertirEstadoDialog } from '../../components/common/RevertirEstadoDialog';
import { reversionApi } from '../../../api/reversionEstados';
import PageHeader from '../../components/common/PageHeader';

// ─── tipos UI (3 estados compactos) ───────────────────────────────────────────
export type EstadoViaje = 'Creado' | 'En Validación' | 'Finalizado';

const ESTADO_API_TO_UI: Record<EstadoViajeApi, EstadoViaje> = {
  CREADO:        'Creado',
  EN_VALIDACION: 'En Validación',
  FINALIZADO:    'Finalizado',
};

const ETAPAS = [
  { numero: 1, nombre: 'Viaje' },
  { numero: 2, nombre: 'Cosecha' },
  { numero: 3, nombre: 'Soporte de extractora' },
];

/**
 * `''` es "el operador no ha escrito nada", distinto de un 0 que sí digitó.
 * Sin esa distinción los campos arrancaban con un cero que parecía un dato
 * real y que al guardar se mandaba como tal.
 */
type CampoNumerico = number | '';

interface DatosExtractora {
  numeroRemision: string;
  fechaLlegada: string;
  horaLlegada: string;
  pesoRecibido: CampoNumerico;
  frutoVerde: CampoNumerico;
  sobreMaduro: CampoNumerico;
  podrido: CampoNumerico;
  pedunculoLargo: CampoNumerico;
  malFormado: CampoNumerico;
  observaciones: string;
}

/**
 * Kilos que aportó un detalle, según §6.4 de API_VIAJES.
 *
 * No es `cosecha.peso_confirmado`: ese es el pesaje manual de la cosecha
 * **entera**, casi siempre vacío, y cuando existe no corresponde a lo que
 * llevó este camión si la cosecha se partió entre varios.
 *
 * El peso real sale de `gajos × promedio_aplicado`, y ese promedio lo congela
 * el backend al finalizar el viaje. Antes de eso devuelve `null`, que no es lo
 * mismo que cero: la fruta todavía no pasó por báscula.
 */
function pesoDelDetalle(d: ViajeDetalle): number | null {
  const promedio = d.promedio_aplicado != null ? Number(d.promedio_aplicado) : null;
  if (promedio === null || Number.isNaN(promedio)) return null;
  const gajos = Number(d.gajos_en_viaje ?? d.cosecha?.gajos_reconteo ?? d.cosecha?.gajos_reportados ?? 0);
  return gajos * promedio;
}

/**
 * Cross-check del OCR: el camión que llegó no es el que se planeó.
 *
 * Solo mira `coincide === false`. Un `null` es "Claude no lo pudo leer", que
 * no es ni confirmación ni discrepancia, y la comparación tolerante la hace
 * el backend (§3.3): acá nunca se comparan los textos.
 *
 * Vive como componente porque las dos vistas de la pantalla, el resumen y el
 * wizard, pintan la misma alerta.
 */
function AlertaCamionDistinto({
  cruzadas,
  conNota,
}: {
  cruzadas: ValidacionesCruzadas | null;
  /** El wizard agrega la nota de "puedes continuar"; el resumen no. */
  conNota?: boolean;
}) {
  if (!cruzadas) return null;
  const conductorMal = cruzadas.conductor.coincide === false;
  const placaMal = cruzadas.placa.coincide === false;
  if (!conductorMal && !placaMal) return null;

  return (
    <div className="flex items-start gap-3 p-3 rounded-md border border-warning/20 bg-warning-soft text-warning">
      <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
      <div className="text-sm">
        <p className="font-semibold">El camión que llegó no coincide con el planeado</p>
        <ul className="mt-1 space-y-0.5">
          {conductorMal && (
            <li>
              Conductor: <strong>{cruzadas.conductor.extraido ?? '—'}</strong>
              {' '}vs planeado <strong>{cruzadas.conductor.esperado}</strong>
            </li>
          )}
          {placaMal && (
            <li>
              Placa: <strong>{cruzadas.placa.extraido ?? '—'}</strong>
              {' '}vs planeada <strong>{cruzadas.placa.esperado}</strong>
            </li>
          )}
        </ul>
        {conNota && (
          <p className="mt-1 text-xs">
            Verifica antes de guardar. Puedes continuar si la diferencia es esperada.
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Cross-check del OCR: la remisión del tiquete no es la del viaje (§3.3,
 * 2026-11-29). Casi siempre significa que se subió el papel de otro viaje.
 *
 * Va pegada al campo de remisión y no al bloque del camión, porque lo que
 * hay que mirar es ese campo. No bloquea el guardado.
 *
 * `remision` es opcional en el contrato: un backend anterior al 2026-11-29 no
 * manda la llave y entonces no hay nada que pintar.
 */
function AlertaRemisionDistinta({ cruzadas }: { cruzadas: ValidacionesCruzadas | null }) {
  if (cruzadas?.remision?.coincide !== false) return null;
  const { extraido, esperado } = cruzadas.remision;

  return (
    <p className="flex items-start gap-1.5 text-xs text-warning">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" />
      <span>
        La remisión del tiquete (<strong>{extraido ?? '—'}</strong>) no coincide con la de este
        viaje (<strong>{esperado}</strong>). Verifica que subiste el tiquete correcto antes de
        guardar.
      </span>
    </p>
  );
}

export default function DetalleViaje() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();

  const [viaje, setViaje] = useState<any>(null);
  // La pantalla abre en el resumen del viaje (tarjetas de solo lectura +
  // acciones). "Gestionar viaje" cambia al wizard de etapas.
  /**
   * La vista vive en la URL y no en un estado local, para que el botón
   * "atrás" del navegador funcione entre modos en vez de sacarte de la
   * pantalla. Tres modos:
   *
   *  - sin `?vista`        → Detalle del Viaje (solo lectura, 2/3 + sidebar).
   *  - `?vista=editar`     → Editar Viaje (formulario a ancho completo).
   *  - `?vista=gestion`    → Carga Remisión (wizard del soporte de extractora).
   */
  const [searchParams, setSearchParams] = useSearchParams();
  const vista = searchParams.get('vista');
  const vistaResumen = vista !== 'gestion';
  const modoGestion = vista === 'editar';
  const irAVista = useCallback(
    (destino: null | 'editar' | 'gestion', opts?: { replace?: boolean }) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (destino) next.set('vista', destino);
          else next.delete('vista');
          return next;
        },
        { replace: opts?.replace ?? false },
      );
    },
    [setSearchParams],
  );
  const primeraCarga = useRef(true);
  const [confirmEliminarOpen, setConfirmEliminarOpen] = useState(false);

  // Edición en línea de la etapa 1 (solo en estado CREADO).
  // Placa y conductor son snapshot del transportador: se rellenan solos al
  // cambiar el transportador, igual que en el formulario de creación.
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);
  const [descargandoPdf, setDescargandoPdf] = useState(false);
  const { hasPermiso } = useAuth();
  /** §5.10 — La única vuelta atrás de la máquina de estados del viaje. */
  const [reabrirAbierto, setReabrirAbierto] = useState(false);
  /* 5.11 — EN_VALIDACION a CREADO, para corregir antes de finalizar. */
  const [devolverAbierto, setDevolverAbierto] = useState(false);
  const [motivoDevolver, setMotivoDevolver] = useState('');
  const [devolviendo, setDevolviendo] = useState(false);
  const [descargandoRemision, setDescargandoRemision] = useState(false);
  const [generandoEnlace, setGenerandoEnlace] = useState(false);
  const [datosViaje, setDatosViaje] = useState({
    fecha: '', horaSalida: '', transportadorId: '', extractoraId: '',
    placaVehiculo: '', conductor: '',
  });
  const [transportadores, setTransportadores] = useState<
    Array<TransportadorSelect & { empresaRazonSocial: string }>
  >([]);
  const [extractoras, setExtractoras] = useState<ExtractoraSelect[]>([]);
  const [loading, setLoading] = useState(true);
  const [procesando, setProcesando] = useState(false);


  // Validación con IA — flujo real OCR (API_VIAJES_OCR_BASCULA.md)
  const [imagenFormulario, setImagenFormulario] = useState<File | null>(null);
  /*
   * Captura manual de la báscula: `PATCH /validar` y `/finalizar` solo exigen
   * el peso, no el documento. Sin esta vía un viaje no se podía cerrar sin IA
   * configurada ni sin señal para subir la foto, y eso bloqueaba en cadena el
   * cierre de la nómina.
   */
  const [capturaManual, setCapturaManual] = useState(false);
  const [imagenPreview, setImagenPreview] = useState<string | null>(null);
  const [procesandoIA, setProcesandoIA] = useState(false);
  const [documentoOcrId, setDocumentoOcrId] = useState<number | null>(null);
  const [estadoOCR, setEstadoOCR] = useState<EstadoOcrDocumento | null>(null);
  const [confianzaOCR, setConfianzaOCR] = useState<number | null>(null);
  const [errorOCR, setErrorOCR] = useState<string | null>(null);
  const [datosExtractora, setDatosExtractora] = useState<DatosExtractora>({
    numeroRemision: '', fechaLlegada: '', horaLlegada: '',
    pesoRecibido: '',
    frutoVerde: '', sobreMaduro: '', podrido: '', pedunculoLargo: '', malFormado: '',
    observaciones: '',
  });

  /**
   * Cross-check del OCR: remisión, conductor y placa leídos del tiquete
   * contra el snapshot del viaje. Se usa el tipo del contrato en vez de
   * repetir la forma acá, para que una llave nueva del backend no haya que
   * agregarla en dos sitios.
   */
  const [validacionesCruzadas, setValidacionesCruzadas] = useState<ValidacionesCruzadas | null>(null);

  // ── carga
  const cargar = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await viajesApi.ver(Number(id));
      setViaje(res.data);
      // Un viaje EN_VALIDACION está esperando el formulario de la extractora:
      // abrir en el resumen obligaba a pasar por "Gestionar viaje" para llegar
      // a la carga del soporte. En ese estado entramos directo al wizard.
      // Solo en la primera carga, para no anular el toggle del usuario.
      if (primeraCarga.current) {
        primeraCarga.current = false;
        // `replace` para no dejar una entrada extra en el historial: el
        // "atrás" desde aquí debe llevar a la lista de viajes.
        if (res.data.estado === 'EN_VALIDACION') irAVista('gestion', { replace: true });
      }
    } catch { navigate('/viajes'); }
    finally { setLoading(false); }
  }, [id, navigate, irAVista]);

  useEffect(() => { cargar(); }, [cargar]);

  // Estado UI derivado del viaje
  const estadoApi: EstadoViajeApi = (viaje?.estado as EstadoViajeApi) ?? 'CREADO';
  const estadoActual: EstadoViaje = ESTADO_API_TO_UI[estadoApi] ?? 'Creado';

  // Etapas disponibles según estado.
  // En "En Validación" la pantalla muestra solo el Formulario de Extractora,
  // sin stepper visible. Para los demás estados mostramos las etapas correspondientes.
  const etapasDisponibles = estadoActual === 'En Validación'
    ? [ETAPAS[2]]
    : estadoActual === 'Finalizado'
    ? ETAPAS
    : ETAPAS.filter(e => e.numero <= 2);

  // Etapa inicial: si "En Validación" → Soporte (3); si no → 1
  const [etapaActual, setEtapaActual] = useState(1);
  useEffect(() => {
    if (estadoActual === 'En Validación') setEtapaActual(3);
    else setEtapaActual(1);
  }, [estadoActual]);

  // ── handlers
  /**
   * Editar abre el formulario completo de `/viajes/editar/:id`, el mismo que
   * crea el viaje. Antes esta pantalla tenía su propio modo edición en
   * línea, pero solo servía para la fecha y la hora: transportador y
   * extractora viajan por id y aquí no había de dónde sacarlos, así que los
   * cuatro campos restantes se veían editables y no aceptaban nada.
   */
  /**
   * Hidrata el formulario con el viaje cargado y trae los selects. Se llama
   * tanto al pulsar "Gestionar viaje" como al entrar directo por URL con
   * `?vista=editar` desde el botón Editar de la lista.
   *
   * Los selects se piden solo aquí, no en cada visita de solo lectura.
   */
  const prepararEdicion = useCallback(async () => {
    const v: any = viaje ?? {};
    const horaRaw = String(v.hora_salida ?? '');
    setDatosViaje({
      fecha: String(v.fecha_viaje ?? '').slice(0, 10),
      horaSalida: horaRaw.includes('T') ? horaRaw.slice(11, 16) : horaRaw.slice(0, 5),
      transportadorId: String(v.transportador?.id ?? v.transportador_id ?? ''),
      extractoraId: String(v.extractora?.id ?? v.extractora_id ?? ''),
      placaVehiculo: String(v.placa_vehiculo ?? ''),
      conductor: String(v.nombre_conductor ?? ''),
    });
    try {
      const [empR, extR] = await Promise.all([
        empresasTransportadorasApi.select(),
        extractorasApi.select(),
      ]);
      const emps = empR.data ?? [];
      setExtractoras(extR.data ?? []);
      const transResults = await Promise.all(
        emps.map((e) =>
          empresasTransportadorasApi
            .transportadoresDe(Number(e.id))
            .then((r) => (r.data ?? []).map((t) => ({ ...t, empresaRazonSocial: e.razon_social })))
            .catch(() => [] as Array<TransportadorSelect & { empresaRazonSocial: string }>)
        )
      );
      setTransportadores(transResults.flat());
    } catch {
      toast.error('No se pudieron cargar transportadores y extractoras');
    }
  }, [viaje]);

  const habilitarEdicion = () => {
    void prepararEdicion();
    irAVista('editar');
  };

  // Entrada directa por URL (`/viajes/:id?vista=editar`): sin esto el
  // formulario saldría vacío y los dropdowns sin opciones.
  const edicionPreparada = useRef(false);
  useEffect(() => {
    if (!modoGestion) { edicionPreparada.current = false; return; }
    if (!viaje || edicionPreparada.current) return;
    edicionPreparada.current = true;
    void prepararEdicion();
  }, [modoGestion, viaje, prepararEdicion]);

  const cancelarEdicion = () => irAVista(null);

  const cambiarTransportador = (transportadorId: string) => {
    const t = transportadores.find((x) => String(x.id) === transportadorId);
    setDatosViaje((prev) => ({
      ...prev,
      transportadorId,
      conductor: t ? `${t.nombres ?? ''} ${t.apellidos ?? ''}`.trim() : prev.conductor,
      placaVehiculo: t?.placa_vehiculo ?? prev.placaVehiculo,
    }));
  };

  const guardarEdicion = async () => {
    if (!id) return;
    // La hora de salida es opcional (2026-09-28); las otras tres no.
    if (!datosViaje.fecha || !datosViaje.transportadorId || !datosViaje.extractoraId) {
      toast.error('Completa fecha, transportador y extractora');
      return;
    }
    setGuardandoEdicion(true);
    try {
      await viajesApi.editar(Number(id), {
        fecha_viaje: datosViaje.fecha,
        // Vacía se manda como `null` para limpiarla en el backend.
        hora_salida: datosViaje.horaSalida || null,
        transportador_id: Number(datosViaje.transportadorId),
        extractora_id: Number(datosViaje.extractoraId),
        observaciones: null,
      });
      toast.success('Viaje actualizado');
      irAVista(null);
      await cargar();
    } catch (e: any) {
      toast.error(e?.message ?? 'Error al guardar los cambios');
    } finally {
      setGuardandoEdicion(false);
    }
  };

  const eliminarViaje = () => {
    if (!id) return;
    setConfirmEliminarOpen(true);
  };

  const confirmarEliminarViaje = async () => {
    if (!id) return;
    setConfirmEliminarOpen(false);
    try {
      await viajesApi.eliminar(Number(id));
      toast.success('Viaje eliminado');
      navigate('/viajes');
    } catch (e: any) {
      toast.error(e?.message ?? 'Error al eliminar el viaje');
    }
  };

  const handleImagenFormularioChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Reset estado OCR si el usuario cambia la imagen
    setEstadoOCR(null);
    setConfianzaOCR(null);
    setErrorOCR(null);
    setDocumentoOcrId(null);
    setImagenFormulario(file);
    const reader = new FileReader();
    reader.onloadend = () => setImagenPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  /**
   * Flujo OCR formulario de extractora (4 pasos) — API_VIAJES_OCR_BASCULA.md
   *  1. POST documento-bascula  → 202 + documento_id + poll_url
   *  2. Polling cada 2.5s al GET documento-bascula/{docId} hasta estado terminal (timeout 60s)
   *  3. Mapear datos_extraidos al form (sin sobrescribir campos ya editados)
   *  4. UI según estado: COMPLETADO / REVISION_MANUAL / FALLIDO
   */
  const transcribirConIA = async () => {
    if (!id || !imagenFormulario) return;
    setProcesandoIA(true);
    setEstadoOCR(null);
    setErrorOCR(null);
    setConfianzaOCR(null);

    try {
      // ── Paso 1: subir documento
      const upRes = await viajesApi.subirDocumentoBascula(Number(id), imagenFormulario);
      const docId = upRes.data.documento_id ?? upRes.data.id;
      if (!docId) throw new Error('No se recibió documento_id del servidor');
      setDocumentoOcrId(docId);
      setEstadoOCR(upRes.data.estado_ocr ?? 'PENDIENTE');

      // ── Paso 2: polling (cada 2.5s, timeout 60s)
      const inicio = Date.now();
      const TIMEOUT_MS = 60_000;
      const INTERVAL_MS = 2500;

      let final: any = null;
      while (Date.now() - inicio < TIMEOUT_MS) {
        await new Promise((r) => setTimeout(r, INTERVAL_MS));
        const polRes = await viajesApi.getDocumentoBasculaStatus(Number(id), docId);
        const d = polRes.data;
        setEstadoOCR(d.estado_ocr);
        if (d.estado_ocr === 'COMPLETADO' || d.estado_ocr === 'REVISION_MANUAL' || d.estado_ocr === 'FALLIDO') {
          final = d;
          break;
        }
      }

      if (!final) {
        toast.error('La transcripción tardó demasiado. Reintenta o digita los datos a mano.');
        return;
      }

      // ── Paso 3: mapear resultados (no sobrescribir campos ya editados)
      const conf = final.confianza != null ? Number(final.confianza) : null;
      setConfianzaOCR(conf);
      setErrorOCR(final.error_mensaje ?? null);

      const dx: Record<string, any> = final.datos_extraidos ?? {};

      // Helpers: si el API devuelve algo válido lo usa; si no, conserva el valor previo.
      const pickStr = (apiVal: any, prev: string): string => {
        if (apiVal === undefined || apiVal === null) return prev;
        const s = String(apiVal).trim();
        return s.length > 0 ? s : prev;
      };
      const pickNum = (apiVal: any, prev: CampoNumerico): CampoNumerico => {
        if (apiVal === undefined || apiVal === null || apiVal === '') return prev;
        const n = typeof apiVal === 'number' ? apiVal : parseFloat(String(apiVal).replace(/[^\d.,-]/g, '').replace(',', '.'));
        return Number.isFinite(n) ? n : prev;
      };
      // Lee valor desde múltiples keys posibles (defensivo si el backend cambia naming)
      const firstDef = (...keys: string[]): any => {
        for (const k of keys) {
          if (dx[k] !== undefined && dx[k] !== null && dx[k] !== '') return dx[k];
        }
        return undefined;
      };

      setDatosExtractora((prev) => ({
        numeroRemision:  pickStr(firstDef(
          'numero_remision_extractora', 'numero_remision', 'remision_extractora',
          'nro_remision',
        ), prev.numeroRemision),
        fechaLlegada:    pickStr(firstDef('fecha_llegada', 'fecha'), prev.fechaLlegada),
        horaLlegada:     pickStr(firstDef('hora_llegada', 'hora'), prev.horaLlegada),
        pesoRecibido:    pickNum(firstDef('peso_viaje', 'peso_recibido', 'peso_neto', 'peso'), prev.pesoRecibido),
        frutoVerde:      pickNum(firstDef('fruto_verde', 'verdes', 'calificacion_verdes'), prev.frutoVerde),
        sobreMaduro:     pickNum(firstDef('sobre_maduro', 'sobremaduro', 'calificacion_sobremaduro'), prev.sobreMaduro),
        podrido:         pickNum(firstDef('podrido', 'calificacion_podrido'), prev.podrido),
        pedunculoLargo:  pickNum(firstDef('pedunculo_largo', 'calificacion_pedunculo_largo'), prev.pedunculoLargo),
        malFormado:      pickNum(firstDef('mal_formado', 'malformado', 'calificacion_mal_formado'), prev.malFormado),
        observaciones:   pickStr(firstDef('observaciones_extractora', 'observaciones'), prev.observaciones),
      }));

      // Cross-check: el GET del OCR devuelve `validaciones_cruzadas` cuando está
      // en estado terminal con datos. Solo guardamos para mostrar la alerta.
      if (final.validaciones_cruzadas) {
        setValidacionesCruzadas(final.validaciones_cruzadas);
      } else {
        setValidacionesCruzadas(null);
      }

      // ── Paso 4: UI feedback según estado terminal
      if (final.estado_ocr === 'COMPLETADO') {
        toast.success(
          conf != null
            ? `Datos extraídos con confianza ${(conf * 100).toFixed(0)}%`
            : 'Datos extraídos correctamente'
        );
      } else if (final.estado_ocr === 'REVISION_MANUAL') {
        toast.warning('Algunos datos requieren revisión manual', {
          description: final.error_mensaje ?? 'Verifica los campos marcados.',
        });
      } else if (final.estado_ocr === 'FALLIDO') {
        toast.error('No pudimos procesar el documento', {
          description: final.error_mensaje ?? 'Sube otra foto o digita a mano.',
        });
      }
    } catch (e: any) {
      const status = e?.status;
      const code = e?.code;
      if (status === 503 || code === 'ANTHROPIC_SIN_CONFIGURAR') {
        toast.error('OCR no disponible, contacte al admin');
      } else if (status === 409 || code === 'VIAJE_ESTADO_INVALIDO') {
        toast.error('Este viaje no acepta OCR en su estado actual');
      } else if (status === 422) {
        toast.error(e?.message ?? 'Archivo inválido (revisa formato/tamaño)');
      } else {
        toast.error(e?.message ?? 'Error al transcribir el documento');
      }
    } finally {
      setProcesandoIA(false);
    }
  };

  /**
   * Botón "Finalizar y guardar" — paso 4 del flujo OCR.
   *  4a. PATCH /viajes/{id}/validar  — hidrata los 10 campos editables (todos opcionales)
   *  4b. POST  /viajes/{id}/finalizar — cierra el viaje + dispara cálculos backend
   */
  const guardarValidacion = async () => {
    if (!id) return;
    setProcesando(true);
    try {
      // 4a — hidratar (solo manda los campos que el operador llenó; nullable lo demás)
      await viajesApi.validar(Number(id), {
        peso_viaje: datosExtractora.pesoRecibido || null,
        numero_remision_extractora: datosExtractora.numeroRemision || null,
        fecha_llegada: datosExtractora.fechaLlegada || null,
        hora_llegada: datosExtractora.horaLlegada || null,
        fruto_verde: datosExtractora.frutoVerde || null,
        sobre_maduro: datosExtractora.sobreMaduro || null,
        podrido: datosExtractora.podrido || null,
        pedunculo_largo: datosExtractora.pedunculoLargo || null,
        mal_formado: datosExtractora.malFormado || null,
        observaciones_extractora: datosExtractora.observaciones || null,
      });

      // 4b — finalizar (EN_VALIDACION → FINALIZADO)
      try {
        const cierre = await viajesApi.finalizar(Number(id));
        toast.success('Viaje finalizado');
        /*
         * §5.10 — Si una nómina que cubre estas fechas ya liquidó, lo que pagó
         * no incluye el promedio de este camión. No es un error y el viaje
         * quedó cerrado, pero quien finaliza es el único que puede avisarle a
         * quien liquida, así que el aviso se queda en pantalla un rato.
         */
        for (const aviso of cierre.advertencias ?? []) {
          toast.warning(aviso.mensaje ?? aviso.message ?? aviso.code, { duration: 12000 });
        }
        navigate('/viajes');
      } catch (e2: any) {
        const msg = String(e2?.message ?? '');
        if (msg.includes('VIAJE_INCOMPLETO') || msg.toLowerCase().includes('incompleto')) {
          toast.error('Falta capturar el peso o el conteo de gajos antes de cerrar');
        } else if (e2?.code === 'FECHA_VIAJE_ANTERIOR_A_COSECHA' || msg.includes('FECHA_VIAJE_ANTERIOR_A_COSECHA')) {
          // §6.5 — el viaje figura saliendo antes de que se cortara la fruta
          // que transporta. El message del backend trae las fechas exactas.
          toast.error(e2?.message ?? 'La fecha del viaje es anterior a la de una cosecha que transporta. Corrige la fecha antes de finalizar.', { duration: 8000 });
        } else {
          toast.error(e2?.message ?? 'Error al finalizar el viaje');
        }
      }
    } catch (e: any) {
      toast.error(e?.message ?? 'Error al guardar la validación');
    } finally {
      setProcesando(false);
    }
  };

  // Navegación de etapas
  const siguienteEtapa = () => {
    if (etapaActual < etapasDisponibles[etapasDisponibles.length - 1].numero) {
      const nextEtapa = etapasDisponibles.find(e => e.numero > etapaActual);
      if (nextEtapa) setEtapaActual(nextEtapa.numero);
    }
  };
  const etapaAnterior = () => {
    if (etapaActual > 1) {
      const prev = etapasDisponibles.filter(e => e.numero < etapaActual).pop();
      if (prev) setEtapaActual(prev.numero);
    }
  };
  const irAEtapa = (numero: number) => {
    if (etapasDisponibles.some(e => e.numero === numero)) setEtapaActual(numero);
  };

  // Render
  if (loading) {
    return (
      <div className="container mx-auto py-16 flex items-center justify-center text-muted-foreground gap-2">
        <Loader2 className="h-5 w-5 animate-spin" /> Cargando viaje...
      </div>
    );
  }
  if (!viaje) return null;

  const remisionId  = String(viaje.remision ?? viaje.id ?? '');
  // type="date" necesita YYYY-MM-DD. Si llega ISO completo, recortamos.
  const fechaViaje  = String(viaje.fecha_viaje ?? '').slice(0, 10);
  const placa       = String(viaje.placa_vehiculo ?? '');
  const conductor   = String(viaje.nombre_conductor ?? '');
  const transporte  = strField(viaje.empresa ?? viaje.empresa_transportadora);
  const extractora  = strField(viaje.extractora);
  // type="time" necesita HH:MM. La hora puede venir como ISO completo o "HH:MM:SS".
  const horaSalidaRaw = String(viaje.hora_salida ?? '');
  const horaSalida = horaSalidaRaw.includes('T')
    ? horaSalidaRaw.slice(11, 16)
    : horaSalidaRaw.slice(0, 5);
  const detalles = (viaje.detalles ?? []) as any[];

  /** Creado en gris, en validación en azul, finalizado en verde. */
  const tonoEstado = estadoActual === 'Creado' ? 'secondary' as const
    : estadoActual === 'En Validación' ? 'info' as const
    : 'success' as const;

  // ── Filas y totales de cosecha para el resumen y el PDF ────────────────────
  // `gajos_en_viaje` es el split de la cosecha en ESTE viaje (§5.5). Cuando
  // viene null el viaje se lleva todo lo disponible de esa cosecha.
  const filasCosecha = detalles.map((d) => ({
    id: d.id,
    // §5.3.1 — la fecha de la planilla y los nombres ya vienen en el detalle
    // del viaje, así que la tabla no necesita pedir nada aparte.
    fecha: d.cosecha?.fecha ?? d.cosecha?.operacion?.fecha ?? null,
    colaboradores: d.cosecha?.colaboradores ?? [],
    lote: d.cosecha?.lote?.nombre ?? '—',
    sublote: d.cosecha?.sublote?.nombre ?? '—',
    gajos: Number(d.gajos_en_viaje ?? d.cosecha?.gajos_reconteo ?? d.cosecha?.gajos_reportados ?? 0),
    pesoKg: pesoDelDetalle(d),
  }));
  const totalGajos = filasCosecha.reduce((s, f) => s + f.gajos, 0);
  /** Solo suma lo que ya tiene peso; `null` no cuenta como cero. */
  const totalKg = filasCosecha.reduce((s, f) => s + (f.pesoKg ?? 0), 0);
  const hayPesos = filasCosecha.some((f) => f.pesoKg !== null);
  const lotesSummary = [...new Set(filasCosecha.map((f) => f.lote))];

  // Peso definitivo: el reportado por la extractora cuando ya existe; si no,
  // el estimado de las cosechas.
  const pesoExtractora = viaje.peso_viaje != null ? Number(viaje.peso_viaje) : 0;
  const numFmt = (n: number, dec = 0) =>
    n.toLocaleString('es-CO', { minimumFractionDigits: dec, maximumFractionDigits: dec });

  // ── Desprendible (lo genera el backend, con el membrete de la finca) ───────
  //
  // Solo se emite en FINALIZADO (D4). En los otros estados el backend
  // responde 409 VIAJE_ESTADO_INVALIDO, por eso los botones se ocultan.
  const puedeDesprendible = estadoActual === 'Finalizado';

  /**
   * Remisión de salida (§14.6). La arma el backend con el membrete de la
   * finca desde el 2026-10-28; antes la dibujaba el navegador con jsPDF. No
   * exige estado: es el papel que acompaña al camión desde que sale.
   */
  const descargarRemisionEntrega = async () => {
    if (!id) return;
    setDescargandoRemision(true);
    try {
      const blob = await viajesApi.remisionSalidaPdf(Number(id));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `remision_salida_${remisionId}_${fechaViaje}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Remisión descargada');
    } catch (e: any) {
      toast.error(e?.message ?? 'No se pudo generar la remisión');
    } finally {
      setDescargandoRemision(false);
    }
  };

  const descargarDesprendible = async () => {
    if (!id) return;
    setDescargandoPdf(true);
    try {
      const blob = await viajesApi.desprendiblePdf(Number(id));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `remision_${remisionId}_${fechaViaje}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Desprendible descargado');
    } catch (e: any) {
      if (e?.code === ViajesErrorCodes.VIAJE_ESTADO_INVALIDO) {
        toast.error('La remisión solo se puede emitir con el viaje finalizado');
      } else {
        toast.error(e?.message ?? 'No se pudo generar el desprendible');
      }
    } finally {
      setDescargandoPdf(false);
    }
  };

  /**
   * El backend devuelve solo la URL firmada (7 días) a la ruta pública del
   * PDF; el mensaje lo arma el usuario en WhatsApp (D7).
   */
  const enviarPorWhatsApp = async () => {
    if (!id) return;
    setGenerandoEnlace(true);
    try {
      const res = await viajesApi.desprendibleWhatsapp(Number(id));
      window.open(`https://wa.me/?text=${encodeURIComponent(res.data.url)}`, '_blank');
    } catch (e: any) {
      if (e?.code === ViajesErrorCodes.VIAJE_ESTADO_INVALIDO) {
        toast.error('La remisión solo se puede compartir con el viaje finalizado');
      } else {
        toast.error(e?.message ?? 'No se pudo generar el enlace para compartir');
      }
    } finally {
      setGenerandoEnlace(false);
    }
  };

  /**
   * §5.10 — El boton de reabrir vive en la vista resumen y la pantalla
   * tiene dos `return`. Montar el dialogo dentro de uno solo dejaba el
   * boton sin efecto: el clic prendia el estado y nada lo leia. Se arma
   * aqui y las dos vistas lo pintan.
   */
  /** 5.11 — No deshace cálculos, así que no hay `verificar` ni guardas. */
  const devolverAConteo = async () => {
    setDevolviendo(true);
    try {
      const res = await viajesApi.devolverACreado(Number(id), motivoDevolver);
      toast.success(res.message ?? 'Viaje devuelto a conteo');
      setDevolverAbierto(false);
      setMotivoDevolver('');
      navigate(`/viajes/${id}/conteo`);
    } catch (err) {
      const e = err as { message?: string };
      toast.error(e?.message ?? 'No se pudo devolver el viaje a conteo');
      setDevolverAbierto(false);
      await cargar();
    } finally {
      setDevolviendo(false);
    }
  };

  const dialogoDevolver = (
    <AlertDialog
      open={devolverAbierto}
      onOpenChange={(abierto) => { if (!abierto) setDevolverAbierto(false); }}
    >
      <AlertDialogContent>
        <AlertDialogHeader className="text-left">
          <AlertDialogTitle>Devolver el viaje a conteo</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-left">
              <p>
                El viaje vuelve al conteo de cosechas. Las cosechas y sus gajos se
                conservan, pero habrá que aprobar el conteo otra vez.
              </p>
              <p>
                Los datos de la extractora y los soportes cargados no se pierden.
                Mientras esté en conteo no se pueden subir soportes nuevos.
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="motivo-devolver-detalle">Motivo (opcional)</Label>
          <Input
            id="motivo-devolver-detalle"
            value={motivoDevolver}
            onChange={(e) => setMotivoDevolver(e.target.value)}
            maxLength={500}
            placeholder="Por ejemplo: faltó enlazar la cosecha del 14"
          />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={devolviendo}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={devolviendo}
            onClick={(e) => { e.preventDefault(); void devolverAConteo(); }}
          >
            {devolviendo ? 'Devolviendo...' : 'Devolver a conteo'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  const dialogoReabrir = (
    <RevertirEstadoDialog
      abierto={reabrirAbierto}
      onCerrar={() => setReabrirAbierto(false)}
      titulo="Reabrir el viaje"
      descripcion="Vuelve a CREADO con sus cosechas enlazadas y los reconteos pendientes, para corregir el peso, un reconteo o una cosecha que no iba."
      etiquetaAccion="Reabrir viaje"
      efectos={[
        'Los reconteos vuelven a pendiente; los gajos en viaje se conservan.',
        'Se borra el promedio kg/gajo que este camión aportó al lote.',
        'Los datos de la extractora y los documentos se conservan.',
        'El desprendible deja de servirse hasta que vuelva a finalizar.',
      ]}
      verificar={async () => (await reversionApi.viaje.verificar(Number(id))).data}
      confirmar={async (motivo) => {
        const res = await reversionApi.viaje.reabrir(Number(id), motivo);
        toast.success(res.message ?? 'Viaje reabierto');
      }}
      onHecho={() => { void cargar(); }}
    />
  );

  // ── Vista Resumen (por defecto) ────────────────────────────────────────────

  /**
   * Los botones de la cabecera. Son los mismos que vivian en la barra de la
   * derecha, con sus mismas condiciones: el desprendible solo existe con el
   * viaje finalizado, la remision de entrega solo en CREADO, y reabrir pide
   * su propio permiso.
   */
  const acciones = (
    <>
      {/* La remisión solo existe con el viaje finalizado (D4). */}
      {puedeDesprendible && (
        <Button onClick={descargarDesprendible} disabled={descargandoPdf}>
          <Download className="h-4 w-4" strokeWidth={2} />
          {descargandoPdf ? 'Generando…' : 'Descargar desprendible'}
        </Button>
      )}
      {puedeDesprendible && (
        <Button variant="outline" onClick={enviarPorWhatsApp} disabled={generandoEnlace}>
          <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" xmlns="http://www.w3.org/2000/svg">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
    </svg>
          {generandoEnlace ? 'Generando enlace…' : 'Enviar por WhatsApp'}
        </Button>
      )}
      {/* §5.10 — Permiso aparte: `viajes.editar` no lo incluye.
          Reabrir borra el promedio que este camión aportó, así que
          solo aparece con el viaje ya finalizado. */}
      {estadoActual === 'Finalizado' && hasPermiso('viajes.reabrir') && (
        <Button
          variant="outline"
          onClick={() => setReabrirAbierto(true)}
          className="border-warning/20 text-warning hover:bg-warning-soft"
        >
          <RotateCcw className="h-4 w-4" strokeWidth={2} />
          Reabrir viaje
        </Button>
      )}
      {/* La remisión de entrega es el papel que lleva el conductor, así que
          se imprime antes de salir. El desprendible de arriba es otro
          documento y solo existe cuando el viaje ya está finalizado. */}
      {estadoActual === 'Creado' && (
        <Button variant="outline" onClick={() => void descargarRemisionEntrega()} disabled={descargandoRemision}>
          <Download className="h-4 w-4" strokeWidth={2} />
          {descargandoRemision ? 'Generando…' : 'Descargar remisión'}
        </Button>
      )}
      {/* CREADO entra al formulario de edición; EN_VALIDACION al wizard de
          carga de la remisión de extractora. FINALIZADO no muestra ninguno:
          ya no admite cambios. */}
      {estadoActual === 'Creado' && (
        <Button variant="outline" onClick={habilitarEdicion}>
          <Settings className="h-4 w-4" strokeWidth={2} />
          Gestionar viaje
        </Button>
      )}
      {/* El siguiente paso natural de un viaje creado. Antes solo se llegaba
          por un ícono sin texto en la lista. */}
      {estadoActual === 'Creado' && hasPermiso('viajes.editar') && (
        <Button onClick={() => navigate(`/viajes/${id}/conteo`)}>
          <Edit className="h-4 w-4" strokeWidth={2} />
          Registrar conteo de cosecha
        </Button>
      )}
      {estadoActual === 'En Validación' && (
        <Button variant="outline" onClick={() => irAVista('gestion')}>
          <Upload className="h-4 w-4" strokeWidth={2} />
          Soporte de extractora
        </Button>
      )}
      {/* Vuelta al conteo antes de finalizar: faltó una cosecha, sobra otra,
          o hay que corregir la cabecera, que solo se edita en CREADO. */}
      {estadoActual === 'En Validación' && hasPermiso('viajes.editar') && (
        <Button variant="outline" onClick={() => setDevolverAbierto(true)}>
          <Undo2 className="h-4 w-4" strokeWidth={2} />
          Devolver a conteo
        </Button>
      )}
    </>
  );

  if (vistaResumen) {
    return (
      <div className="space-y-6">
        <PageHeader
          backTo="/viajes"
          eyebrow={remisionId || 'Viajes'}
          title={modoGestion ? 'Editar viaje' : 'Detalle del viaje'}
          description={
            <span className="flex flex-wrap items-center gap-2">
              <Badge variant={tonoEstado}>{estadoActual}</Badge>
              {/*
                * §15 — un viaje que entró por archivo. Importa decirlo aquí
                * porque su `finalizado_at` es la hora del cargue, no la del
                * cierre real.
                */}
              {viaje.origen === 'IMPORTACION' && (
                <Badge variant="outline" className="border-border text-muted-foreground">
                  Importado
                </Badge>
              )}
            </span>
          }
          actions={modoGestion ? undefined : acciones}
        />

        <div className="space-y-6">
          {/* Info del viaje */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-3">
                  <CardTitle className="flex items-center gap-2">
                    <Truck className="h-4 w-4 text-muted-foreground" strokeWidth={2} />
                    Información del viaje
                  </CardTitle>
                  {remisionId && (
                    <span className="text-sm text-muted-foreground">{remisionId}</span>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {modoGestion ? (
                  /* Formulario de edición. Solo fecha, hora, transportador y
                     extractora viajan en el PUT; placa y conductor son
                     snapshot del transportador y los rellena el select. */
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="detallevia-fecha-del-viaje">Fecha del viaje</Label>
                        <Input id="detallevia-fecha-del-viaje"
                          type="date"
                          value={datosViaje.fecha}
                          onChange={(e) => setDatosViaje({ ...datosViaje, fecha: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="detallevia-hora-de-salida">Hora de salida</Label>
                        <Input id="detallevia-hora-de-salida"
                          type="time"
                          value={datosViaje.horaSalida}
                          onChange={(e) => setDatosViaje({ ...datosViaje, horaSalida: e.target.value })}
                        />
                        <p className="text-xs text-muted-foreground">
                          Opcional. Vaciarla la borra del viaje.
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="detallevia-transportador">Transportador</Label>
                        <Select value={datosViaje.transportadorId} onValueChange={cambiarTransportador}>
                          <SelectTrigger id="detallevia-transportador">
                            <SelectValue placeholder="Seleccionar transportador..." />
                          </SelectTrigger>
                          <SelectContent>
                            {transportadores.map((t) => (
                              <SelectItem key={t.id} value={String(t.id)}>
                                {t.empresaRazonSocial}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Extractora destino</Label>
                        <Select
                          value={datosViaje.extractoraId}
                          onValueChange={(v) => setDatosViaje({ ...datosViaje, extractoraId: v })}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Seleccionar extractora..." />
                          </SelectTrigger>
                          <SelectContent>
                            {extractoras.map((ext) => (
                              <SelectItem key={ext.id} value={String(ext.id)}>
                                {ext.razon_social}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="detallevia-placa-del-vehiculo">Placa del vehículo</Label>
                        <Input id="detallevia-placa-del-vehiculo" value={datosViaje.placaVehiculo} disabled className="bg-muted" />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="detallevia-conductor">Conductor</Label>
                        <Input id="detallevia-conductor" value={datosViaje.conductor} disabled className="bg-muted" />
                      </div>
                    </div>

                    <div className="flex gap-2 pt-2">
                      <Button onClick={guardarEdicion} disabled={guardandoEdicion}>
                        <Save className="h-4 w-4" strokeWidth={2} />
                        {guardandoEdicion ? 'Guardando…' : 'Guardar cambios'}
                      </Button>
                      <Button variant="outline" onClick={cancelarEdicion}>
                        <X className="h-4 w-4" />
                        Cancelar
                      </Button>
                    </div>
                  </div>
                ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div className="space-y-1">
                    <p className="text-[13px] font-medium text-muted-foreground">Fecha del viaje</p>
                    <p className="font-semibold text-foreground">
                      {formatFecha(fechaViaje, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[13px] font-medium text-muted-foreground">Hora de salida</p>
                    <p className="font-semibold text-foreground">{horaSalida ? formatHora(horaSalida) : '—'}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[13px] font-medium text-muted-foreground">Placa del vehículo</p>
                    <p className="font-semibold text-foreground">{placa || '—'}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[13px] font-medium text-muted-foreground">Conductor</p>
                    <p className="font-semibold text-foreground">{conductor || '—'}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[13px] font-medium text-muted-foreground">Transportador</p>
                    <p className="font-semibold text-foreground">{transporte || '—'}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[13px] font-medium text-muted-foreground">Extractora destino</p>
                    <p className="font-semibold text-foreground">{extractora || '—'}</p>
                  </div>
                </div>
                )}
              </CardContent>
            </Card>

            {/* Resumen de cosecha — no aplica mientras se edita, ni con el
                viaje en CREADO: ahí las cosechas todavía se están contando
                y los totales no significan nada. */}
            {!modoGestion && estadoActual !== 'Creado' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Leaf className="h-4 w-4 text-muted-foreground" strokeWidth={2} />
                  Resumen de cosecha
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid grid-cols-2 gap-4">
                  <div className="rounded-lg bg-muted/60 px-4 py-3">
                    <p className="text-xs font-medium text-muted-foreground">Gajos totales</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">{numFmt(totalGajos)}</p>
                  </div>
                  <div className="rounded-lg bg-muted/60 px-4 py-3">
                    <p className="text-xs font-medium text-muted-foreground">Lotes</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">{lotesSummary.length}</p>
                  </div>
                </div>

                {filasCosecha.length > 0 ? (
                  <div className="rounded-lg border border-border overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/60 text-[13px] text-muted-foreground">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-semibold">Fecha planilla</th>
                          <th className="px-4 py-2.5 text-left font-semibold">Colaboradores</th>
                          <th className="px-4 py-2.5 text-left font-semibold">Lote</th>
                          <th className="hidden px-4 py-2.5 text-left font-semibold sm:table-cell">Sublote</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Gajos</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Peso (kg)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {filasCosecha.map((f) => (
                          <tr key={f.id} className="transition-colors hover:bg-muted/40">
                            <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap">
                              {formatFecha(f.fecha)}
                            </td>
                            <td
                              className="px-4 py-2.5 text-foreground"
                              title={f.colaboradores.join(', ')}
                            >
                              {f.colaboradores.length > 0 ? f.colaboradores.join(', ') : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-foreground">{f.lote}</td>
                            <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">{f.sublote}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{numFmt(f.gajos)}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">
                              {f.pesoKg === null
                                ? <span className="text-muted-foreground">—</span>
                                : numFmt(f.pesoKg, 2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-border bg-muted/60">
                          <td colSpan={3} className="px-4 py-2.5 font-semibold text-foreground">Total</td>
                          <td className="hidden sm:table-cell" />
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{numFmt(totalGajos)}</td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                            {hayPesos ? numFmt(totalKg, 2) : '—'}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ) : (
                  <div className="space-y-1 py-8 text-center">
                    <h3 className="text-base font-semibold text-foreground">Sin cosechas en este viaje</h3>
                    <p className="text-sm text-muted-foreground">Entra al conteo para enlazarlas.</p>
                  </div>
                )}
              </CardContent>
            </Card>
            )}

            {/* Datos extractora (si finalizado) */}
            {!modoGestion && estadoActual === 'Finalizado' && pesoExtractora > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Weight className="h-4 w-4 text-muted-foreground" strokeWidth={2} />
                    Datos recibidos en la extractora
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="space-y-1">
                      <p className="text-[13px] font-medium text-muted-foreground">N° de remisión de la extractora</p>
                      <p className="font-semibold">{viaje.numero_remision_extractora || '—'}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[13px] font-medium text-muted-foreground">Fecha y hora de llegada</p>
                      <p className="font-semibold">
                        {viaje.fecha_llegada ? formatFecha(String(viaje.fecha_llegada).slice(0, 10)) : '—'}
                        {viaje.hora_llegada ? ` · ${formatHora(String(viaje.hora_llegada))}` : ''}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[13px] font-medium text-muted-foreground">Peso recibido</p>
                      <p className="font-semibold">{numFmt(pesoExtractora, 2)} kg</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[13px] font-medium text-muted-foreground">Fruto verde</p>
                      <p className="font-semibold">{numFmt(Number(viaje.fruto_verde ?? 0), 2)} %</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[13px] font-medium text-muted-foreground">Sobre maduro</p>
                      <p className="font-semibold">{numFmt(Number(viaje.sobre_maduro ?? 0), 2)} %</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[13px] font-medium text-muted-foreground">Podrido</p>
                      <p className="font-semibold">{numFmt(Number(viaje.podrido ?? 0), 2)} %</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[13px] font-medium text-muted-foreground">Pedúnculo largo</p>
                      <p className="font-semibold">{numFmt(Number(viaje.pedunculo_largo ?? 0), 2)} %</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[13px] font-medium text-muted-foreground">Mal formado</p>
                      <p className="font-semibold">{numFmt(Number(viaje.mal_formado ?? 0), 2)} %</p>
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <p className="text-[13px] font-medium text-muted-foreground">Observaciones</p>
                      <p className="font-semibold">{viaje.observaciones_extractora || '—'}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
          )}
        </div>

        {dialogoReabrir}
      {dialogoDevolver}
      </div>
    );
  }

  // ── Vista Gestión (wizard de etapas) ───────────────────────────────────────
  return (
    <div className="space-y-6">
      <PageHeader
        backTo="/viajes"
        eyebrow={remisionId || 'Viajes'}
        title="Cargar remisión"
        description={<Badge variant={tonoEstado}>{estadoActual}</Badge>}
      />

      {/* Una sola columna a ancho completo: la carga de la remisión no
          convive con la línea de tiempo ni con las acciones del detalle. */}
      <div className="space-y-6">
          {/* Stepper — oculto cuando el viaje está en validación (solo se muestra el formulario) */}
          {estadoActual !== 'En Validación' && (
          <Card>
            <CardContent>
              <div className="flex items-center justify-between">
                {etapasDisponibles.map((etapa, index) => {
                  const estaCompleta = etapaActual > etapa.numero;
                  const estaActiva = etapaActual === etapa.numero;
                  return (
                    <React.Fragment key={etapa.numero}>
                      <button
                        onClick={() => irAEtapa(etapa.numero)}
                        /* Sin "Siguiente" en el pie, el círculo del stepper es
                           la única forma de llegar a la etapa de Cosecha. */
                        className={`flex shrink-0 cursor-pointer flex-col items-center gap-2 ${estaActiva || estaCompleta ? '' : 'opacity-50'}`}
                      >
                        <div className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition-colors ${
                          estaCompleta ? 'border-primary bg-primary text-primary-foreground'
                          : estaActiva ? 'border-primary bg-primary-soft text-primary'
                          : 'border-border bg-muted text-muted-foreground'
                        }`}>
                          {estaCompleta
                            ? <Check className="h-4 w-4" strokeWidth={2} />
                            : <span className="text-sm font-semibold">{etapa.numero}</span>}
                        </div>
                        <div className="text-center">
                          <div className={`text-xs font-semibold sm:whitespace-nowrap sm:text-sm ${estaActiva || estaCompleta ? 'text-foreground' : 'text-muted-foreground'}`}>
                            {etapa.nombre}
                          </div>
                        </div>
                      </button>
                      {index < etapasDisponibles.length - 1 && (
                        <div className="relative mx-2 h-0.5 min-w-[16px] flex-1 bg-border sm:mx-3">
                          <div className={`absolute inset-0 bg-primary transition-all ${estaCompleta ? 'w-full' : 'w-0'}`} />
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </CardContent>
          </Card>
          )}

          {/* Contenido de etapas */}
          <div className="space-y-6">
            {/* ETAPA 1: INFO VIAJE */}
            {etapaActual === 1 && (
              <Card>
                <CardHeader>
                  <CardTitle>Información del viaje</CardTitle>
                  <p className="text-sm text-muted-foreground">Datos del viaje registrado</p>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Solo lectura: la edición vive en la vista Detalle del
                      Viaje (`?vista=editar`), que es la única que alcanza un
                      viaje en estado CREADO. */}
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="detallevia-fecha-del-viaje-2">Fecha del viaje</Label>
                      <Input id="detallevia-fecha-del-viaje-2" type="date" value={fechaViaje} disabled />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="detallevia-placa-del-vehiculo-2">Placa del vehículo</Label>
                      <Input id="detallevia-placa-del-vehiculo-2" value={placa} disabled />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="detallevia-conductor-2">Conductor</Label>
                      <Input id="detallevia-conductor-2" value={conductor} disabled />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="detallevia-transportador">Transportador</Label>
                      <Input id="detallevia-transportador" value={transporte} disabled />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="detallevia-extractora-destino">Extractora destino</Label>
                      <Input id="detallevia-extractora-destino" value={extractora} disabled />
                    </div>
                    <div className="space-y-2">
                      <Label>Hora de salida</Label>
                      {/* `type="time"` vacío no distingue "sin hora" de un
                          campo en blanco; con texto se puede mostrar "—". */}
                      {horaSalida
                        ? <Input type="time" value={horaSalida} disabled />
                        : <Input value="—" disabled />}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* ETAPA 2: COSECHA */}
            {etapaActual === 2 && (
              <Card>
                <CardHeader>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <CardTitle>Cosecha</CardTitle>
                      <p className="text-sm text-muted-foreground">
                        {estadoActual === 'Finalizado' ? 'Información de cosecha registrada' : 'Cosechas asociadas al viaje'}
                      </p>
                    </div>
                    {estadoActual === 'Creado' && (
                      <Button onClick={() => navigate(`/viajes/${id}/conteo`)}>
                        <Edit className="h-4 w-4" strokeWidth={2} />
                        Ir al conteo
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {detalles.length === 0 ? (
                    <div className="space-y-1 py-12 text-center">
                      <h3 className="text-base font-semibold text-foreground">Todavía no hay cosechas</h3>
                      {estadoActual === 'Creado' && (
                        <p className="text-sm text-muted-foreground">Entra al conteo para agregarlas.</p>
                      )}
                    </div>
                  ) : (
                    detalles.map((d) => (
                      <div key={d.id} className="space-y-4 rounded-lg border border-border p-4">
                          <div className="grid gap-4 md:grid-cols-2">
                            <div className="space-y-2">
                              <Label htmlFor="detallevia-lote">Lote</Label>
                              <Input id="detallevia-lote" value={d.cosecha?.lote?.nombre ?? '—'} disabled />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="detallevia-sublote">Sublote</Label>
                              <Input id="detallevia-sublote" value={d.cosecha?.sublote?.nombre ?? '—'} disabled />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="detallevia-numero-de-gajos">Número de gajos</Label>
                              <Input id="detallevia-numero-de-gajos" value={d.cosecha?.gajos_reportados ?? 0} disabled />
                            </div>
                            <div className="space-y-2">
                              <Label>Gajos en viaje</Label>
                              {/* §5.5: `gajos_en_viaje` es el split de esta
                                  cosecha en este viaje. `cosecha.gajos_reconteo`
                                  suma todos los splits — no sirve aca porque
                                  mostraria el total de todos los viajes. */}
                              <Input
                                value={d.gajos_en_viaje ?? d.cosecha?.gajos_reconteo ?? d.cosecha?.gajos_reportados ?? '—'}
                                disabled
                              />
                            </div>
                            <div className="space-y-2 md:col-span-2">
                              <Label>Peso (kg)</Label>
                              {/* §9 — el backend ahora serializa a 4 decimales
                                  ("1800.5000"). Formateamos a 2 para mostrar. */}
                              <Input
                                value={
                                  d.cosecha?.peso_confirmado != null
                                    ? Number(d.cosecha.peso_confirmado).toLocaleString('es-CO', { maximumFractionDigits: 2 })
                                    : '—'
                                }
                                disabled
                              />
                            </div>
                          </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            )}

            {/* ETAPA 3: VALIDACIÓN CON IA */}
            {etapaActual === 3 && (
              <div className="space-y-6">
                {/* Carga de imagen */}
                <Card>
                  <CardHeader>
                    <div className="flex items-center gap-3">
                      <div className="space-y-1">
                        <CardTitle>Formulario de la extractora</CardTitle>
                        <p className="text-sm text-muted-foreground">
                          {estadoActual === 'Finalizado'
                            ? 'Documento validado de la extractora'
                            : 'Sube la foto del formulario para que la IA lo lea, o digita los datos a mano'}
                        </p>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {estadoActual !== 'Finalizado' && (
                      <>
                        <div className="space-y-2">
                          <Label htmlFor="detallevia-imagen-del-formulario">Imagen del formulario</Label>
                          <div className="flex flex-col gap-3">
                            <Input id="detallevia-imagen-del-formulario" type="file"
                              onChange={handleImagenFormularioChange}
                              accept="image/*,.pdf"
                              className="cursor-pointer"
                            />
                            <p className="text-xs text-muted-foreground">Formatos permitidos: JPG, PNG, PDF</p>
                          </div>
                        </div>

                        {imagenPreview && (
                          <div className="space-y-3">
                            <div className="relative overflow-hidden rounded-lg border border-border bg-muted/60">
                              <img src={imagenPreview} alt="Preview del formulario" className="w-full h-auto max-h-[400px] object-contain" />
                              <Button
                                variant="outline" size="icon"
                                onClick={() => { setImagenFormulario(null); setImagenPreview(null); }}
                                className="absolute right-2 top-2 bg-card text-muted-foreground hover:text-destructive"
                                aria-label="Quitar imagen"
                              >
                                <X className="h-4 w-4" strokeWidth={2} />
                              </Button>
                            </div>
                            <Button onClick={transcribirConIA} disabled={procesandoIA} className="w-full sm:w-auto">
                              {procesandoIA ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                                  Procesando con IA…
                                </>
                              ) : (
                                <>
                                  <Sparkles className="h-4 w-4" strokeWidth={2} />
                                  Transcribir con IA
                                </>
                              )}
                            </Button>
                          </div>
                        )}

                        {!imagenPreview && (
                          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-4 py-10 text-center">
                            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
                              <Upload className="h-6 w-6" strokeWidth={2} />
                            </span>
                            <div className="space-y-1">
                              <p className="font-semibold text-foreground">Carga una imagen del formulario</p>
                              <p className="text-sm text-muted-foreground">La IA extraerá automáticamente los datos.</p>
                            </div>
                            {!capturaManual && (
                              <Button type="button" variant="outline" onClick={() => setCapturaManual(true)}>
                                <Keyboard className="h-4 w-4" strokeWidth={2} />
                                Digitar los datos a mano
                              </Button>
                            )}
                          </div>
                        )}
                      </>
                    )}
                    {estadoActual === 'Finalizado' && (
                      <div className="space-y-4">
                        <div className="flex items-center gap-3 rounded-lg bg-success-soft p-4">
                          <CheckCircle className="h-5 w-5 shrink-0 text-success" strokeWidth={2} />
                          <div className="flex-1">
                            <p className="text-sm font-medium text-success">Formulario validado exitosamente</p>
                            <p className="text-xs text-muted-foreground">Datos extraídos y verificados</p>
                          </div>
                        </div>

                        <AlertaCamionDistinto cruzadas={validacionesCruzadas} />

                        <div className="grid gap-4 md:grid-cols-2">
                          <div className="space-y-2">
                            <Label htmlFor="detallevia-numero-de-remision">Número de remisión</Label>
                            <Input id="detallevia-numero-de-remision" value={String(viaje?.numero_remision_extractora ?? '')} disabled />
                            <AlertaRemisionDistinta cruzadas={validacionesCruzadas} />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="detallevia-fecha-de-llegada">Fecha de llegada</Label>
                            <Input id="detallevia-fecha-de-llegada" value={formatFecha(viaje?.fecha_llegada)} disabled />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="detallevia-hora-de-llegada">Hora de llegada</Label>
                            <Input id="detallevia-hora-de-llegada" value={formatHora(viaje?.hora_llegada)} disabled />
                          </div>
                          <div className="space-y-2">
                            <Label>Peso Recibido (kg)</Label>
                            {/* §9 — el backend serializa a 4 decimales; se
                                muestra formateado a máximo 2. */}
                            <Input
                              value={
                                viaje?.peso_viaje != null && viaje.peso_viaje !== ''
                                  ? Number(viaje.peso_viaje).toLocaleString('es-CO', { maximumFractionDigits: 2 })
                                  : ''
                              }
                              disabled
                            />
                          </div>
                          <div className="space-y-2 md:col-span-2">
                            <Label className="text-sm font-semibold">Calificación de fruto (%)</Label>
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="detallevia-fruto-verde">Fruto verde</Label>
                            <Input id="detallevia-fruto-verde" value={String(viaje?.fruto_verde ?? 0)} disabled />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="detallevia-sobre-maduro">Sobre maduro</Label>
                            <Input id="detallevia-sobre-maduro" value={String(viaje?.sobre_maduro ?? 0)} disabled />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="detallevia-podrido">Podrido</Label>
                            <Input id="detallevia-podrido" value={String(viaje?.podrido ?? 0)} disabled />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="detallevia-pedunculo-largo">Pedúnculo largo</Label>
                            <Input id="detallevia-pedunculo-largo" value={String(viaje?.pedunculo_largo ?? 0)} disabled />
                          </div>
                          <div className="space-y-2 md:col-span-2">
                            <Label htmlFor="detallevia-mal-formado">Mal formado</Label>
                            <Input id="detallevia-mal-formado" value={String(viaje?.mal_formado ?? 0)} disabled />
                          </div>
                          <div className="space-y-2 md:col-span-2">
                            <Label htmlFor="detallevia-observaciones">Observaciones</Label>
                            <Input id="detallevia-observaciones" value={String(viaje?.observaciones_extractora ?? '')} disabled />
                          </div>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Banner de estado OCR (REVISION_MANUAL / FALLIDO / confianza) */}
                {estadoOCR === 'REVISION_MANUAL' && (
                  <div className="flex items-start gap-3 p-4 bg-warning-soft border border-warning/20 rounded-lg">
                    <Sparkles className="h-5 w-5 text-warning mt-0.5" />
                    <div className="flex-1 text-sm">
                      <p className="font-medium text-warning">
                        Revisa estos datos cuidadosamente
                      </p>
                      <p className="text-foreground">
                        {errorOCR ?? 'Algunos campos tienen baja confianza o faltan. Verifica antes de guardar.'}
                        {confianzaOCR != null && ` (Confianza: ${(confianzaOCR * 100).toFixed(0)}%)`}
                      </p>
                    </div>
                  </div>
                )}
                {estadoOCR === 'FALLIDO' && (
                  <div className="flex items-start gap-3 rounded-lg border border-destructive/20 bg-destructive-soft p-4">
                    <X className="mt-0.5 h-5 w-5 shrink-0 text-destructive" strokeWidth={2} />
                    <div className="flex-1 text-sm">
                      <p className="font-medium text-destructive">No pudimos procesar el documento</p>
                      <p className="text-destructive/80">
                        {errorOCR ?? 'Sube otra foto o digita los datos a mano.'}
                      </p>
                    </div>
                  </div>
                )}
                {estadoOCR === 'COMPLETADO' && confianzaOCR != null && (
                  <div className="flex items-center gap-2 rounded-lg border border-success/20 bg-success-soft p-3 text-sm">
                    <CheckCircle className="h-4 w-4 shrink-0 text-success" strokeWidth={2} />
                    <span className="text-success">
                      Datos extraídos con confianza {(confianzaOCR * 100).toFixed(0)}%. Revisa y guarda.
                    </span>
                  </div>
                )}

                {/* Datos extraídos — solo visible después de subir el archivo */}
                {(imagenFormulario || capturaManual) && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Datos de la extractora</CardTitle>
                      <p className="text-sm text-muted-foreground">
                        {procesandoIA
                          ? 'Transcribiendo formulario… esto toma 5-15 segundos'
                          : imagenFormulario
                            ? 'Verifica y edita los datos extraídos'
                            : 'Digita los datos de la remisión de la extractora. El peso recibido es obligatorio.'}
                      </p>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <AlertaCamionDistinto cruzadas={validacionesCruzadas} conNota />
                      <div className="grid gap-4 md:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="detallevia-numero-de-remision-2">Número de remisión</Label>
                          <Input id="detallevia-numero-de-remision-2" value={datosExtractora.numeroRemision}
                            onChange={(e) => setDatosExtractora({ ...datosExtractora, numeroRemision: e.target.value })}
                            disabled={procesandoIA || estadoActual === 'Finalizado'} />
                          {/* La alerta describe lo que decía el papel, así que
                              no se recalcula si el operador corrige el campo:
                              el backend no vuelve a comparar y `PATCH /validar`
                              no devuelve advertencias por la remisión. */}
                          <AlertaRemisionDistinta cruzadas={validacionesCruzadas} />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="detallevia-fecha-de-llegada-2">Fecha de llegada</Label>
                          <Input id="detallevia-fecha-de-llegada-2" type="date" value={datosExtractora.fechaLlegada}
                            onChange={(e) => setDatosExtractora({ ...datosExtractora, fechaLlegada: e.target.value })}
                            disabled={procesandoIA || estadoActual === 'Finalizado'} />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="detallevia-hora-de-llegada-2">Hora de llegada</Label>
                          <Input id="detallevia-hora-de-llegada-2" type="time" value={datosExtractora.horaLlegada}
                            onChange={(e) => setDatosExtractora({ ...datosExtractora, horaLlegada: e.target.value })}
                            disabled={procesandoIA || estadoActual === 'Finalizado'} />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="detallevia-peso-recibido-2">
                            Peso recibido (kg) <span className="text-destructive">*</span>
                          </Label>
                          {/* §9 API_NOMINA — `peso_viaje` valida decimal:0,4. */}
                          <Input id="detallevia-peso-recibido-2" type="number" step="0.0001" min={0} required
                            value={datosExtractora.pesoRecibido}
                            onChange={(e) => {
                              const raw = parseFloat(e.target.value);
                              const val = isNaN(raw) ? '' : Math.round(raw * 10000) / 10000;
                              setDatosExtractora({ ...datosExtractora, pesoRecibido: val });
                            }}
                            disabled={procesandoIA || estadoActual === 'Finalizado'} />
                        </div>
                        <div className="space-y-2 md:col-span-2">
                          <Label className="text-sm font-semibold">Calificación de fruto (%)</Label>
                          <p className="text-xs text-muted-foreground">
                            Porcentajes 0–100 según la remisión de la extractora.
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="detallevia-fruto-verde-2">Fruto verde</Label>
                          <Input id="detallevia-fruto-verde-2" type="number" step="0.01" max={100} value={datosExtractora.frutoVerde}
                            onChange={(e) => setDatosExtractora({ ...datosExtractora, frutoVerde: parseFloat(e.target.value) || '' })}
                            disabled={procesandoIA || estadoActual === 'Finalizado'} />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="detallevia-sobre-maduro-2">Sobre maduro</Label>
                          <Input id="detallevia-sobre-maduro-2" type="number" step="0.01" max={100} value={datosExtractora.sobreMaduro}
                            onChange={(e) => setDatosExtractora({ ...datosExtractora, sobreMaduro: parseFloat(e.target.value) || '' })}
                            disabled={procesandoIA || estadoActual === 'Finalizado'} />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="detallevia-podrido-2">Podrido</Label>
                          <Input id="detallevia-podrido-2" type="number" step="0.01" max={100} value={datosExtractora.podrido}
                            onChange={(e) => setDatosExtractora({ ...datosExtractora, podrido: parseFloat(e.target.value) || '' })}
                            disabled={procesandoIA || estadoActual === 'Finalizado'} />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="detallevia-pedunculo-largo-2">Pedúnculo largo</Label>
                          <Input id="detallevia-pedunculo-largo-2" type="number" step="0.01" max={100} value={datosExtractora.pedunculoLargo}
                            onChange={(e) => setDatosExtractora({ ...datosExtractora, pedunculoLargo: parseFloat(e.target.value) || '' })}
                            disabled={procesandoIA || estadoActual === 'Finalizado'} />
                        </div>
                        <div className="space-y-2 md:col-span-2">
                          <Label htmlFor="detallevia-mal-formado-2">Mal formado</Label>
                          <Input id="detallevia-mal-formado-2" type="number" step="0.01" max={100} value={datosExtractora.malFormado}
                            onChange={(e) => setDatosExtractora({ ...datosExtractora, malFormado: parseFloat(e.target.value) || '' })}
                            disabled={procesandoIA || estadoActual === 'Finalizado'} />
                        </div>
                        <div className="space-y-2 md:col-span-2">
                          <Label htmlFor="detallevia-observaciones-2">Observaciones</Label>
                          <Input id="detallevia-observaciones-2" value={datosExtractora.observaciones}
                            onChange={(e) => setDatosExtractora({ ...datosExtractora, observaciones: e.target.value })}
                            disabled={procesandoIA || estadoActual === 'Finalizado'}
                            placeholder="Observaciones adicionales..." />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            )}

            {/* Botones de navegación */}
            <div className="barra-acciones flex items-center justify-between gap-2 pt-2">
              {estadoActual === 'Finalizado' && (
                <Button variant="outline" onClick={etapaAnterior} disabled={etapaActual === 1}>
                  <ArrowLeft className="h-4 w-4" strokeWidth={2} />
                  Anterior
                </Button>
              )}
              {estadoActual === 'En Validación' && (
                <Button variant="outline" onClick={() => navigate('/viajes')}>
                  <ArrowLeft className="h-4 w-4" strokeWidth={2} />
                  Volver a viajes
                </Button>
              )}

              <div className="ml-auto flex gap-2">
                {estadoActual === 'Creado' ? (
                  <>
                    <Button variant="outline" onClick={eliminarViaje} className="text-destructive hover:text-destructive">
                      <Trash2 className="h-4 w-4" strokeWidth={2} />
                      Eliminar
                    </Button>
                    <Button onClick={habilitarEdicion}>
                      <Edit className="h-4 w-4" strokeWidth={2} />
                      Editar
                    </Button>
                  </>
                ) : estadoActual === 'Finalizado' && etapaActual < 3 ? (
                  <Button onClick={siguienteEtapa}>
                    Siguiente
                    <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </Button>
                ) : estadoActual === 'En Validación' && etapaActual === 3 ? (
                  <Button
                    onClick={guardarValidacion}
                    disabled={
                      (!imagenFormulario && !capturaManual) || procesandoIA || procesando ||
                      !(Number(datosExtractora.pesoRecibido) > 0)
                    }
                  >
                    <Check className="h-4 w-4" strokeWidth={2} />
                    {procesando ? 'Procesando…' : 'Guardar y finalizar'}
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
      </div>

      {/* AlertDialog: confirmar eliminar viaje */}
      <AlertDialog open={confirmEliminarOpen} onOpenChange={setConfirmEliminarOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar el viaje?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borra el viaje con sus cosechas enlazadas. No se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarEliminarViaje} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {dialogoReabrir}
      {dialogoDevolver}
    </div>
  );
}
