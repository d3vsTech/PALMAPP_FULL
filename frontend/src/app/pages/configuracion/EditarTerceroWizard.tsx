/**
 * Wizard "Editar Tercero" — pantalla de edición conectada al backend
 * (`API_TERCEROS.md` §4 PUT /terceros/{id} + §6 configuración/init).
 *
 * Reusa los componentes visuales `Paso1`, `Paso2`, `Paso3` exportados desde
 * `NuevoTerceroWizard.tsx`. La diferencia con la pantalla de creación está en:
 *  - Al montar carga `tercerosApi.configuracionInit(id)` y precarga los 3 pasos.
 *  - Al guardar persiste un diff calculado contra el estado original:
 *      · Datos del tercero  → PUT /terceros/{id}    (solo si cambió algo)
 *      · Precios cosecha    → upsert por lote; DELETE si se vació
 *      · Precios labores    → upsert por labor; DELETE si se puso en 0
 *      · Rangos abono       → crear nuevos, editar existentes, eliminar removidos
 *      · Operarios          → crear nuevos, editar existentes, eliminar removidos
 *
 * Si el backend aún no implementó el módulo se muestra el toast con el mensaje
 * del 404 y se cae a la pantalla de configuración.
 */
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import PageHeader from '../../components/common/PageHeader';
import { useAvisoSalida } from '../../hooks/useAvisoSalida';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import {
  ArrowLeft, ArrowRight, Building2, User, Check, Save, Loader2,
  DollarSign, Users,
} from 'lucide-react';
import {
  Paso1, Paso2, Paso3,
  cargarLaboresFijas,
  conLaboresFijas,
  cosechaPorJornalSinValor,
  fertilizacionPorJornalSinValor,
  preciosVacios,
  requiereOverride,
  type PreciosLabores,
  type PrecioCosecha,
  type RangoAbonada,
} from './NuevoTerceroWizard';
import type { EmpresaTercero, ColaboradorTercero } from './NuevoTerceroWizard';
import {
  tercerosApi,
  operariosApi,
  tercerosPreciosApi,
  TercerosErrorCodes,
  TercerosCacheKeys,
  type Tercero,
  type Operario,
  type TerceroConfiguracionInit,
  type TerceroLaborPrecio,
  type TerceroPrecioCosecha,
  type TerceroPrecioAbono,
  type LaborContextoItem,
} from '../../../api/terceros';
import { invalidate } from '../../../api/cache';
import type { ApiError } from '../../../api/client';
import { selectsApi } from '../../../api/operaciones';

// ─── Helpers de error tipados ────────────────────────────────────────────────

function asApiError(e: unknown): Partial<ApiError> {
  return (typeof e === 'object' && e !== null) ? (e as Partial<ApiError>) : {};
}

// ─── Helpers de mapeo backend → estado del wizard ────────────────────────────

/**
 * Convierte el `Tercero` del backend al shape local que usan los pasos del
 * wizard (`EmpresaTercero`). El form usa `nit`/`razonSocial` para ambos tipos
 * por consistencia visual; aquí los hidratamos según `tipo_persona`.
 */
function bundleToDatos(tercero: Tercero): Partial<EmpresaTercero> {
  const esNatural = tercero.tipo_persona === 'NATURAL';
  return {
    id: String(tercero.id),
    tipoPersona: esNatural ? 'Natural' : 'Jurídica',
    nit: esNatural ? (tercero.cedula ?? '') : (tercero.nit ?? ''),
    razonSocial: esNatural ? (tercero.nombre_completo ?? '') : (tercero.razon_social ?? ''),
    nombreComercial: tercero.nombre_comercial ?? undefined,
    contacto: esNatural ? undefined : (tercero.representante ?? undefined),
    telefono: tercero.telefono ?? undefined,
    email: tercero.email ?? undefined,
    estado: tercero.estado ? 'Activa' : 'Inactiva',
  };
}

/**
 * Mapea el bundle de configuración a la estructura local `PreciosLabores`.
 * Cada lote del tenant aparece como fila aunque no tenga override (precioPorKg=0
 * = no hay override). Los rangos de abono que tiene el tercero se reflejan tal
 * cual; si no tiene, se cae a los rangos de referencia del tenant.
 */
/**
 * Información mínima de una labor de FINCA cargada aparte para la pantalla
 * de edición de tercero. El bundle `configuracion/init` no las trae, así que
 * las pedimos a `selectsApi.labores({categoria:'FINCA'})` al montar.
 */
type LaborFincaItem = { id: number; nombre: string };

/**
 * Orden de las tarjetas de palma: alfabético, con "Otros" al final porque es
 * el cajón de sastre y cierra la lista antes de las labores de finca.
 *
 * Fertilización en POR_PALMA no entra: su precio sale de la escala de gramos,
 * que ya tiene su propia sección arriba.
 */
function laboresDePalmaOrdenadas(labores: LaborContextoItem[]): LaborContextoItem[] {
  return labores
    .filter((l) => l.categoria === 'PALMA')
    /*
     * 2026-12-21 — Cosecha y fertilización entran siempre: el contratista
     * puede cobrarlas en otra modalidad que la finca y el acta ya lo respeta.
     * El Paso 2 las saca de las tarjetas porque cada una tiene su sección
     * propia arriba, con su selector de modalidad.
     */
    .sort((a, b) => {
      if (a.tipo === 'OTROS') return 1;
      if (b.tipo === 'OTROS') return -1;
      return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' });
    });
}

function bundleToPrecios(
  bundle: TerceroConfiguracionInit,
  anio: number,
  laboresFinca: LaborFincaItem[],
  laboresFijas: LaborContextoItem[],
): PreciosLabores {
  // Cosecha — una fila por lote, con override si existe para el año actual.
  const cosechaPorLote: PrecioCosecha[] = bundle.lotes_contexto.map((l) => {
    const override = bundle.precios_cosecha.find(
      (p) => p.lote_id === l.id && p.anio === anio,
    );
    return {
      loteId: l.id,
      loteNombre: l.nombre,
      precioPorKg: override ? Number(override.precio) : 0,
    };
  });

  // Abono — usa los rangos override del tercero. Si no tiene ninguno todavía,
  // arranca con la estructura vacía estándar para que el admin pueda llenarlos.
  const abonada: RangoAbonada[] = bundle.precios_abono.length > 0
    ? bundle.precios_abono.map((r) => ({
        gramosMinimo: Number(r.gramos_min),
        gramosMaximo: Number(r.gramos_max),
        precioPorPalma: Number(r.precio_palma),
      }))
    : preciosVacios().abonada;

  // Labores de PALMA — una fila por labor activa del catálogo, con el
  // override del tercero si lo tiene. `HEREDAR` = el backend no guardó un
  // `tipo_pago` propio, así que el modo sale del catálogo del tenant.
  const palma = laboresDePalmaOrdenadas(
    conLaboresFijas(bundle.labores_contexto, laboresFijas),
  )
    .map((l) => {
      const override = bundle.labor_precios.find(
        (lp) => lp.labor_id === l.id && lp.estado,
      );
      const tipoPago: import('./NuevoTerceroWizard').TipoPagoOverride =
        override?.tipo_pago === 'POR_PALMA' || override?.tipo_pago === 'JORNAL_FIJO'
          ? override.tipo_pago
          : 'HEREDAR';
      return {
        laborId: l.id,
        laborNombre: l.nombre,
        tipoLabor: l.tipo ?? null,
        tipoPagoCatalogo: l.tipo_pago,
        precioRef: l.precio_palma == null ? null : Number(l.precio_palma),
        precio: override ? Number(override.precio_palma) : 0,
        tipoPago,
      };
    });

  // Labores de FINCA — cada labor del catálogo, precargada con el override
  // si existe. El admin verá un input por cada labor de finca activa del
  // tenant; el precio = 0 significa "sin override, usa el precio del tenant".
  const finca = laboresFinca.map((l) => {
    const override = bundle.labor_precios.find(
      (lp) => lp.labor_id === l.id && lp.estado,
    );
    return {
      laborId: l.id,
      laborNombre: l.nombre,
      precio: override ? Number(override.precio_palma) : 0,
    };
  });

  // Sublabores — una fila por trabajo del catálogo, con el pacto del
  // tercero si existe. Las inactivas solo se muestran si hay pacto: una
  // sublabor retirada no debe invitar a pactarle precio.
  const pactoPorActividad = new Map(
    bundle.actividad_precios
      .filter((ap) => ap.estado)
      .map((ap) => [ap.labor_actividad_id, ap]),
  );
  const nombrePorLabor = new Map(
    bundle.labores_contexto.map((l) => [l.id, l.nombre]),
  );
  const sublabores = Object.values(bundle.actividades_por_labor ?? {})
    .flat()
    .filter((a) => a.estado !== false || pactoPorActividad.has(a.id))
    .map((a) => {
      const pacto = pactoPorActividad.get(a.id);
      return {
        actividadId: a.id,
        laborId: a.labor_id,
        laborNombre: nombrePorLabor.get(a.labor_id) ?? 'Otras labores',
        nombre: a.nombre,
        precioRef: a.precio == null ? null : Number(a.precio),
        precio: pacto ? Number(pacto.precio) : 0,
        inactiva: a.estado === false,
      };
    });

  return {
    cosecha: cosechaPorLote,
    abonada,
    palma,
    finca,
    sublabores,
  };
}

/** Mapea `Operario` del backend al shape local que usa Paso3. */
function operarioToColaboradorTercero(op: Operario): Partial<ColaboradorTercero> {
  return {
    id: String(op.id),
    nombres: op.nombres,
    apellidos: op.apellidos,
    documento: op.cedula ?? undefined,
    cargo: op.cargo ?? undefined,
    eps: op.eps ?? undefined,
    arl: op.arl ?? undefined,
    estado: op.estado ? 'Activo' : 'Inactivo',
  };
}

// ─── Stepper compartido ──────────────────────────────────────────────────────

const STEPS = [
  { num: 1, label: 'Datos del Tercero' },
  { num: 2, label: 'Precios por Labor' },
  { num: 3, label: 'Operarios' },
];

// ─── Componente principal ────────────────────────────────────────────────────

export default function EditarTerceroWizard() {
  const { id: idParam } = useParams<{ id: string }>();
  const terceroId = Number(idParam);
  const navigate = useNavigate();

  const [paso, setPaso] = useState(1);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  /*
   * El asistente de terceros tiene 3 pasos y perdía lo escrito con un toque
   * en el menú. Solo cuenta lo que el usuario cambió, no la carga inicial.
   */
  const [tocado, setTocado] = useState(false);
  const { permitirSalida, dialogoSalida } = useAvisoSalida(tocado && !guardando);
  const marcar = <T,>(set: React.Dispatch<React.SetStateAction<T>>) =>
    (v: React.SetStateAction<T>) => { setTocado(true); set(v); };

  // Estado actual del wizard (lo que se está editando).
  const [datos, setDatos] = useState<Partial<EmpresaTercero>>({ tipoPersona: 'Jurídica', estado: 'Activa' });
  const [precios, setPrecios] = useState<PreciosLabores>(() => preciosVacios());
  const [operarios, setOperarios] = useState<Partial<ColaboradorTercero>[]>([]);

  /**
   * Snapshot del bundle original. Lo guardamos al cargar para poder calcular
   * diffs al guardar (qué hay que crear / actualizar / borrar) en vez de
   * mandar todos los registros a la vez.
   */
  const [bundle, setBundle] = useState<TerceroConfiguracionInit | null>(null);
  /** Catálogo de labores de FINCA del tenant. El bundle no las trae. */
  const [laboresFinca, setLaboresFinca] = useState<LaborFincaItem[]>([]);
  /**
   * Snapshot de operarios cargados al montar el wizard. Se usa en
   * `handleGuardar` para hacer el diff (crear/editar/eliminar) sin tener que
   * volver a pedir el listado al backend.
   */
  const [operariosOriginalesSnapshot, setOperariosOriginalesSnapshot] = useState<Operario[]>([]);

  const epsOptions = bundle?.eps
    .map((e) => e.nombre)
    .sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' })) ?? null;
  const arlOptions = bundle?.arl
    .map((a) => a.nombre)
    .sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' })) ?? null;

  // ── Carga inicial ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!Number.isFinite(terceroId)) {
      toast.error('Id de tercero inválido');
      navigate('/configuracion?seccion=terceros');
      return;
    }
    let cancelado = false;
    setCargando(true);
    Promise.all([
      tercerosApi.configuracionInit(terceroId),
      operariosApi.listarPorTercero(terceroId),
      cargarLaboresFijas(),
    ])
      .then(async ([resBundle, resOps, laboresFijas]) => {
        if (cancelado) return;
        const b = resBundle.data;
        setBundle(b);

        // Labores de FINCA — ideal: vienen en `b.labores_contexto` con
        // `categoria: 'FINCA'` (§6 del doc actualizado). Fallback: si el
        // backend aún no las incluye, las pedimos aparte para que la sección
        // siempre se renderice.
        let finca: LaborFincaItem[] = b.labores_contexto
          .filter((l) => l.categoria === 'FINCA')
          .map((l) => ({ id: l.id, nombre: l.nombre }));
        if (finca.length === 0) {
          try {
            const r = await selectsApi.labores({ categoria: 'FINCA', estado: true });
            if (cancelado) return;
            finca = r.data.map((l) => ({ id: l.id, nombre: l.nombre }));
          } catch (err) {
            console.error('[EditarTerceroWizard] fallback labores FINCA:', err);
          }
        }
        setLaboresFinca(finca);

        setDatos(bundleToDatos(b.tercero));
        const anioActual = new Date().getFullYear();
        setPrecios(bundleToPrecios(b, anioActual, finca, laboresFijas));
        setOperarios(resOps.data.map(operarioToColaboradorTercero));
        setOperariosOriginalesSnapshot(resOps.data);
      })
      .catch((e) => {
        if (cancelado) return;
        console.error('[EditarTerceroWizard] Carga inicial:', e);
        toast.error(asApiError(e).message ?? 'No se pudo cargar el tercero');
        navigate('/configuracion?seccion=terceros');
      })
      .finally(() => { if (!cancelado) setCargando(false); });
    return () => { cancelado = true; };
  }, [terceroId, navigate]);

  const pasoValido =
    paso === 1
      ? !!datos.nit && !!datos.razonSocial
      : paso === 2
      ? !cosechaPorJornalSinValor(precios) && !fertilizacionPorJornalSinValor(precios)
      : true;

  const totalPreciosConfigurados = [
    precios.cosecha.some(c => c.precioPorKg > 0),
    precios.abonada.some(a => a.precioPorPalma > 0),
    precios.palma.some(l => l.precio > 0),
    precios.finca.some(f => f.precio > 0),
  ].filter(Boolean).length;

  /**
   * Construye el payload de edición del tercero. Solo enviamos campos que
   * cambiaron, pero como el backend acepta `sometimes` no es crítico — manda
   * todo. Mapea el shape local al shape del backend según `tipo_persona`.
   */
  const construirPayloadEditar = () => {
    const nitOcedula = (datos.nit ?? '').trim();
    const nombre = (datos.razonSocial ?? '').trim();
    const common = {
      nombre_comercial: datos.nombreComercial?.trim() || undefined,
      telefono: datos.telefono?.trim() || undefined,
      email: datos.email?.trim() || undefined,
    };
    if (datos.tipoPersona === 'Natural') {
      return {
        tipo_persona: 'NATURAL' as const,
        cedula: nitOcedula,
        nombre_completo: nombre,
        ...common,
      };
    }
    return {
      tipo_persona: 'JURIDICA' as const,
      nit: nitOcedula,
      razon_social: nombre,
      representante: datos.contacto?.trim() || undefined,
      ...common,
    };
  };

  /**
   * Persistencia con diff:
   *  1. PUT /terceros/{id}                                  → siempre.
   *  2. Cada lote con precioPorKg > 0 → upsert /precios-cosecha.
   *     Lotes con precioPorKg = 0 que tenían override → DELETE /precios-cosecha.
   *  3. Cada rango con precioPorPalma > 0 → si existía, PUT; si no, POST.
   *     Rangos eliminados localmente que existían en backend → DELETE.
   *  4. Plateo/Poda/Sanidad: upsert si > 0; DELETE override existente si 0.
   *  5. Operarios:
   *     - Sin id local → POST.
   *     - Con id que ya existe → PUT (con campos editados).
   *     - Id en backend pero no en el array local → DELETE.
   */
  const handleGuardar = async () => {
    if (!bundle) return;
    if (!datos.nit?.trim() || !datos.razonSocial?.trim()) {
      toast.error('Faltan datos obligatorios del tercero');
      setPaso(1);
      return;
    }
    setGuardando(true);

    type AnyPromise = Promise<unknown>;
    const tareas: AnyPromise[] = [];

    try {
      // 1. Editar el tercero solo si algo cambió en sus datos. Comparamos
      // los campos relevantes contra `bundle.tercero` para evitar un PUT
      // innecesario cuando el admin solo ajustó precios u operarios.
      const datosCambiaron = (() => {
        const t = bundle.tercero;
        const esNatural = datos.tipoPersona === 'Natural';
        if (esNatural) {
          return (
            t.tipo_persona !== 'NATURAL' ||
            (t.cedula ?? '') !== (datos.nit ?? '').trim() ||
            (t.nombre_completo ?? '') !== (datos.razonSocial ?? '').trim() ||
            (t.nombre_comercial ?? '') !== (datos.nombreComercial ?? '').trim() ||
            (t.telefono ?? '') !== (datos.telefono ?? '').trim() ||
            (t.email ?? '') !== (datos.email ?? '').trim()
          );
        }
        return (
          t.tipo_persona !== 'JURIDICA' ||
          (t.nit ?? '') !== (datos.nit ?? '').trim() ||
          (t.razon_social ?? '') !== (datos.razonSocial ?? '').trim() ||
          (t.representante ?? '') !== (datos.contacto ?? '').trim() ||
          (t.nombre_comercial ?? '') !== (datos.nombreComercial ?? '').trim() ||
          (t.telefono ?? '') !== (datos.telefono ?? '').trim() ||
          (t.email ?? '') !== (datos.email ?? '').trim()
        );
      })();
      if (datosCambiaron) {
        await tercerosApi.editar(terceroId, construirPayloadEditar());
      }

      // 2. Cosechas — DIFF por valor: solo upsert si el precio cambió, solo
      // delete si tenía override y ahora está en 0. Sin esto, editar el
      // nombre del tercero igual disparaba N peticiones de cosecha.
      const anioActual = new Date().getFullYear();
      for (const c of precios.cosecha) {
        const override = bundle.precios_cosecha.find(
          (p) => p.lote_id === c.loteId && p.anio === anioActual,
        );
        if (c.precioPorKg > 0) {
          const precioViejo = override ? Number(override.precio) : null;
          if (precioViejo !== c.precioPorKg) {
            tareas.push(
              tercerosPreciosApi.upsertPrecioCosecha(terceroId, {
                lote_id: c.loteId,
                precio: c.precioPorKg,
              }),
            );
          }
        } else if (override) {
          tareas.push(tercerosPreciosApi.eliminarPrecioCosecha(terceroId, override.id));
        }
      }

      // 3. Abono — DIFF por (gramos_min, gramos_max):
      //   - Match exacto con mismo precio → skip.
      //   - Match exacto con precio distinto → PUT.
      //   - Local sin match → POST.
      //   - Viejo sin match → DELETE.
      const rangosViejos = bundle.precios_abono;
      const rangosNuevos = precios.abonada.filter((a) => a.precioPorPalma > 0);
      const viejosMatched = new Set<number>();
      for (const nuevo of rangosNuevos) {
        const viejo = rangosViejos.find(
          (v) =>
            Number(v.gramos_min) === nuevo.gramosMinimo &&
            Number(v.gramos_max) === nuevo.gramosMaximo,
        );
        if (viejo) {
          viejosMatched.add(viejo.id);
          if (Number(viejo.precio_palma) !== nuevo.precioPorPalma) {
            tareas.push(
              tercerosPreciosApi.editarPrecioAbono(terceroId, viejo.id, {
                precio_palma: nuevo.precioPorPalma,
              }),
            );
          }
        } else {
          tareas.push(
            tercerosPreciosApi.crearPrecioAbono(terceroId, {
              gramos_min: nuevo.gramosMinimo,
              gramos_max: nuevo.gramosMaximo,
              precio_palma: nuevo.precioPorPalma,
            }),
          );
        }
      }
      for (const viejo of rangosViejos) {
        if (!viejosMatched.has(viejo.id)) {
          tareas.push(tercerosPreciosApi.eliminarPrecioAbono(terceroId, viejo.id));
        }
      }

      // 4. Labores — un solo diff por `labor_id` para PALMA y FINCA. El
      // índice se arma una vez: buscar dentro del bucle recorría la lista
      // entera de precios por cada labor.
      //   precio > 0  → upsert si cambió el valor o el modo
      //   precio == 0 + override existente → DELETE, vuelve al precio del tenant
      const overridePorLabor = new Map(
        bundle.labor_precios.map((lp) => [lp.labor_id, lp]),
      );

      /*
       * `requiereOverride` decide, en vez del `precio > 0` de antes, para que
       * la cosecha pactada por kilo conserve su override: ahí el monto sale de
       * la tabla por lote y el override solo fija la modalidad (§3.10 de la
       * entrega del 2026-12-21). Borrarlo la devolvia al modo de la finca.
       */
      for (const l of precios.palma) {
        const override = overridePorLabor.get(l.laborId);
        if (requiereOverride(l)) {
          const precioViejo = override ? Number(override.precio_palma) : null;
          const tipoPagoNuevo = l.tipoPago === 'HEREDAR' ? null : l.tipoPago;
          const tipoPagoViejo = override?.tipo_pago ?? null;
          if (precioViejo !== l.precio || tipoPagoViejo !== tipoPagoNuevo) {
            const payloadLabor: import('../../../api/terceros').UpsertLaborPrecioPayload = {
              labor_id: l.laborId,
              precio_palma: l.precio,
            };
            if (tipoPagoNuevo !== null) payloadLabor.tipo_pago = tipoPagoNuevo;
            tareas.push(tercerosPreciosApi.upsertLaborPrecio(terceroId, payloadLabor));
          }
        } else if (override) {
          tareas.push(tercerosPreciosApi.eliminarLaborPrecio(terceroId, override.id));
        }
      }

      for (const f of precios.finca) {
        const override = overridePorLabor.get(f.laborId);
        if (f.precio > 0) {
          const precioViejo = override ? Number(override.precio_palma) : null;
          if (precioViejo !== f.precio) {
            tareas.push(
              tercerosPreciosApi.upsertLaborPrecio(terceroId, {
                labor_id: f.laborId,
                precio_palma: f.precio,
              }),
            );
          }
        } else if (override) {
          tareas.push(tercerosPreciosApi.eliminarLaborPrecio(terceroId, override.id));
        }
      }

      // 4c. Sublabores — mismo diff. Un pacto en 0 el backend lo guarda
      // pero el cálculo lo ignora, así que vaciar el campo borra la fila.
      const pactoPorActividad = new Map(
        bundle.actividad_precios.map((ap) => [ap.labor_actividad_id, ap]),
      );

      for (const sl of precios.sublabores) {
        const pacto = pactoPorActividad.get(sl.actividadId);
        if (sl.precio > 0) {
          const precioViejo = pacto ? Number(pacto.precio) : null;
          if (precioViejo !== sl.precio) {
            tareas.push(
              tercerosPreciosApi.upsertActividadPrecio(terceroId, {
                labor_actividad_id: sl.actividadId,
                precio: sl.precio,
              }),
            );
          }
        } else if (pacto) {
          tareas.push(
            tercerosPreciosApi.eliminarActividadPrecio(terceroId, pacto.id),
          );
        }
      }

      // 5. Operarios — DIFF por id + campos contra el snapshot cargado al
      // montar. Antes hacíamos un GET adicional aquí; ya no hace falta.
      const originalesPorId = new Map(
        operariosOriginalesSnapshot.map((o) => [o.id, o] as const),
      );
      const idsLocales = new Set(
        operarios.filter((o) => o.id !== undefined).map((o) => Number(o.id)),
      );

      for (const original of operariosOriginalesSnapshot) {
        if (!idsLocales.has(original.id)) {
          tareas.push(operariosApi.eliminar(terceroId, original.id));
        }
      }

      // Normaliza un campo trim → undefined si está vacío. Útil para comparar
      // strings nullables con el shape del backend.
      const norm = (s?: string | null) => (s ?? '').toString().trim() || undefined;

      for (const op of operarios) {
        if (!op.nombres?.trim() || !op.apellidos?.trim()) continue;
        const payload = {
          nombres: op.nombres.trim(),
          apellidos: op.apellidos.trim(),
          cedula: op.documento?.trim() || undefined,
          cargo: op.cargo?.trim() || undefined,
          eps: op.eps?.trim() || undefined,
          arl: op.arl?.trim() || undefined,
        };
        const opId = op.id !== undefined ? Number(op.id) : NaN;
        const original = Number.isFinite(opId) ? originalesPorId.get(opId) : undefined;
        if (original) {
          // Solo PUT si algún campo cambió.
          const cambio =
            norm(original.nombres) !== payload.nombres ||
            norm(original.apellidos) !== payload.apellidos ||
            norm(original.cedula) !== payload.cedula ||
            norm(original.cargo) !== payload.cargo ||
            norm(original.eps) !== payload.eps ||
            norm(original.arl) !== payload.arl;
          if (cambio) {
            tareas.push(operariosApi.editar(terceroId, opId, payload));
          }
        } else {
          tareas.push(operariosApi.crear(terceroId, payload));
        }
      }

      // Esperar todo en paralelo y reportar fallos parciales.
      const resultados = await Promise.allSettled(tareas);
      const fallidos = resultados.filter((r) => r.status === 'rejected');
      if (fallidos.length > 0) {
        const codigos = fallidos.map((r) => asApiError((r as PromiseRejectedResult).reason));
        console.error('[EditarTerceroWizard] Ítems fallidos:', codigos);
        const tieneSolapado = codigos.some(
          (e) => e.code === TercerosErrorCodes.RANGO_SOLAPADO,
        );
        const tieneOpConJornales = codigos.some(
          (e) => e.code === TercerosErrorCodes.OPERARIO_CON_JORNALES,
        );
        if (tieneOpConJornales) {
          toast.warning(
            'Cambios guardados. Algunos operarios no se pudieron eliminar porque tienen jornales o cosechas.',
          );
        } else if (tieneSolapado) {
          toast.warning(
            'Cambios guardados. Algunos rangos de abono se solapan y no se guardaron.',
          );
        } else {
          toast.warning(
            `Cambios guardados. ${resultados.length - fallidos.length}/${resultados.length} ítems ok, ${fallidos.length} fallidos.`,
          );
        }
      } else {
        toast.success('Tercero actualizado correctamente');
      }

      invalidate(TercerosCacheKeys.LISTADO);
      permitirSalida();
      navigate('/configuracion?seccion=terceros');
    } catch (e) {
      console.error('[EditarTerceroWizard] Error al guardar:', e);
      toast.error(asApiError(e).message ?? 'No se pudo guardar el tercero');
    } finally {
      setGuardando(false);
    }
  };

  if (cargando) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <Loader2 className="mx-auto mb-4 h-8 w-8 animate-spin text-muted-foreground" strokeWidth={2} />
          <p className="text-muted-foreground">Cargando datos del tercero…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {dialogoSalida}
      <PageHeader
        backTo="/configuracion?seccion=terceros"
        title="Editar tercero"
        description="Actualiza los datos, precios y operarios del contratista."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          {/* Pasos */}
          <ol className="flex items-center gap-2 text-sm">
            {STEPS.map((s, i) => {
              const completa = paso > s.num;
              const activa = paso === s.num;
              return (
                <li key={s.num} className={`flex items-center gap-2 ${i < STEPS.length - 1 ? 'flex-1' : ''}`}>
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${
                      completa
                        ? 'border-primary bg-primary text-primary-foreground'
                        : activa
                          ? 'border-primary bg-primary-soft text-primary'
                          : 'border-border bg-card text-muted-foreground'
                    }`}
                  >
                    {completa ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : s.num}
                  </span>
                  <span
                    className={`whitespace-nowrap font-medium ${
                      activa || completa ? 'text-foreground' : 'text-muted-foreground'
                    } ${activa ? '' : 'hidden sm:inline'}`}
                  >
                    {s.label}
                  </span>
                  {i < STEPS.length - 1 && (
                    <span className={`h-px flex-1 ${completa ? 'bg-primary' : 'bg-border'}`} />
                  )}
                </li>
              );
            })}
          </ol>

          {/* Contenido del paso */}
          {paso === 1 && <Paso1 data={datos} onChange={marcar(setDatos)} />}
          {paso === 2 && <Paso2 precios={precios} onChange={marcar(setPrecios)} />}
          {paso === 3 && (
            <Paso3
              operarios={operarios}
              onChange={marcar(setOperarios)}
              epsOptions={epsOptions}
              arlOptions={arlOptions}
            />
          )}

          {/* Navegación */}
          <div className="barra-acciones flex items-center justify-between pt-2">
            <Button variant="outline" 
              onClick={() => paso === 1 ? navigate('/configuracion?seccion=terceros') : setPaso(p => p - 1)}
              disabled={guardando}>
              <ArrowLeft className="h-4 w-4" />
              {paso === 1 ? 'Cancelar' : 'Anterior'}
            </Button>
            {paso < 3 ? (
              <Button
                disabled={!pasoValido || guardando}
                onClick={() => setPaso(p => p + 1)}>
                Siguiente <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button
                onClick={handleGuardar}
                disabled={guardando}>
                <Save className="h-4 w-4" />
                {guardando ? 'Guardando…' : 'Guardar Cambios'}
              </Button>
            )}
          </div>
        </div>

        {/* Panel de resumen */}
        <div className="lg:col-span-1">
          <Card className="sticky top-8">
            <CardHeader className="border-b">
              <CardTitle className="text-base">Resumen</CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-5">
              <div className="space-y-3 pb-4 border-b border-border">
                <p className="text-[13px] font-medium text-muted-foreground">Tercero</p>
                {datos.razonSocial ? (
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center flex-shrink-0">
                      {datos.tipoPersona === 'Natural' ? <User className="h-5 w-5" /> : <Building2 className="h-5 w-5" />}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">{datos.razonSocial}</p>
                      <p className="text-xs text-muted-foreground">
                        {datos.tipoPersona === 'Natural' ? 'CC' : 'NIT'} {datos.nit}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground italic">Sin datos</p>
                )}
                {datos.telefono && <p className="text-xs text-muted-foreground">Tel: {datos.telefono}</p>}
                {datos.email && <p className="text-xs text-muted-foreground">{datos.email}</p>}
              </div>

              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground">
                  <DollarSign className="h-3.5 w-3.5" /> Precios configurados
                </p>
                <Badge variant="outline" className="text-xs border-primary/30 text-primary">
                  {totalPreciosConfigurados} {totalPreciosConfigurados === 1 ? 'configuración' : 'configuraciones'}
                </Badge>
              </div>

              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground">
                  <Users className="h-3.5 w-3.5" /> Operarios
                </p>
                <Badge variant="outline" className="text-xs border-primary/30 text-primary">
                  {operarios.length} registrado{operarios.length !== 1 ? 's' : ''}
                </Badge>
                {operarios.length > 0 && (
                  <div className="space-y-2 pt-2">
                    {operarios.map((op, i) => {
                      const nombres = op.nombres?.trim() ?? '';
                      const apellidos = op.apellidos?.trim() ?? '';
                      const inicial = (nombres[0] ?? '') + (apellidos[0] ?? '');
                      const nombreCompleto = `${nombres} ${apellidos}`.trim() || '(sin nombre)';
                      return (
                        <div key={op.id ?? i} className="flex items-center gap-2.5">
                          <div className="h-7 w-7 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[10px] font-bold flex-shrink-0">
                            {inicial.toUpperCase() || '?'}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium truncate" title={nombreCompleto}>{nombreCompleto}</p>
                            <p className="text-[11px] text-muted-foreground truncate">
                              {op.cargo || '—'}{op.documento ? ` · CC ${op.documento}` : ''}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
