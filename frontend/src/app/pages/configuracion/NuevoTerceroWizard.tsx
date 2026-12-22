/**
 * Wizard "Nuevo Tercero" — conectado al backend (`API_TERCEROS.md`).
 *
 * Flujo de tres pasos:
 *  1. Datos del tercero (Jurídica o Natural)
 *  2. Precios por labor / cosecha / abono (overrides del tercero)
 *  3. Operarios vinculados
 *
 * Al montar, carga `tercerosApi.wizardInit()` para obtener los IDs reales de
 * lotes y labores (sin esto los precios no podrían persistirse). Al guardar:
 *  - POST /terceros                          con datos del paso 1
 *  - POST /terceros/{id}/wizard-complete     toda la configuración en una sola petición
 */
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import PageHeader from '../../components/common/PageHeader';
import { useAvisoSalida } from '../../hooks/useAvisoSalida';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Badge } from '../../components/ui/badge';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../../components/ui/select';
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from '../../components/ui/accordion';
import {
  ArrowLeft, ArrowRight, Building2, User, Check, Plus, Pencil, Trash2,
  HardHat, ShieldCheck, DollarSign, Users, UserPlus, Save,
} from 'lucide-react';
// ─── Tipos del formulario del wizard ─────────────────────────────────────────
// Vivían en TercerosTab cuando era mock; al conectarla se borraron de allá.
// Son la forma LOCAL del formulario (labels en español), no el contrato del
// API — el payload real se arma en guardar() con los tipos de api/terceros.

export type EmpresaTercero = {
  id: string;
  razonSocial: string;
  nombreComercial?: string;
  nit: string;
  tipoPersona: 'Jurídica' | 'Natural';
  contacto?: string;
  telefono?: string;
  email?: string;
  estado: 'Activa' | 'Inactiva';
};

export type ColaboradorTercero = {
  id: string;
  empresaId: string;
  nombres: string;
  apellidos: string;
  documento: string;
  cargo: string;
  eps: string;
  arl: string;
  tarifaDiaria: number;
  estado: 'Activo' | 'Inactivo';
};
import {
  tercerosApi,
  TercerosErrorCodes,
  TercerosCacheKeys,
  type CrearTerceroPayload,
  type TerceroWizardInit,
  type WizardCompletePayload,
  type LaborContextoItem,
} from '../../../api/terceros';
import { cached, invalidate } from '../../../api/cache';
import type { ApiError } from '../../../api/client';
import { selectsApi } from '../../../api/operaciones';
import { InputPesos } from '../../components/nomina/piezas';
import { cop } from '../../lib/formato';

// ─── Helper de error tipado ──────────────────────────────────────────────────

/** Estrecha `unknown` a `ApiError` sin usar `any`. */
function asApiError(e: unknown): Partial<ApiError> {
  return (typeof e === 'object' && e !== null) ? (e as Partial<ApiError>) : {};
}

// ─── Tipos del paso 2 ────────────────────────────────────────────────────────

/**
 * Orden de las tarjetas de palma: alfabético, con "Otros" al final porque es
 * el cajón de sastre y cierra la lista antes de las labores de finca.
 *
 * Cosecha y Fertilización en POR_PALMA no entran: su precio sale de la tabla
 * por lote y de la escala de gramos, que ya tienen su propia sección arriba.
 */
/**
 * 2026-12-22 — `GET /terceros/wizard-init` y `/terceros/{id}/configuracion-init`
 * excluyen la labor Cosecha de `labores_contexto` (API_TERCEROS §6.1), porque
 * su precio por kilo vive en `precios-cosecha`. Desde que el contratista puede
 * pactar la modalidad hace falta su `labor_id`, así que se pide al catálogo,
 * que sí la trae.
 *
 * Devuelve `null` si el catálogo falla o la finca no tiene la labor: la
 * pantalla sigue funcionando con la tabla por lote de siempre.
 */
export async function cargarLaboresFijas(): Promise<LaborContextoItem[]> {
  try {
    const r = await selectsApi.labores({ categoria: 'PALMA', estado: true });
    return r.data
      .filter((l) => l.tipo === 'COSECHA' || l.tipo === 'FERTILIZACION')
      .map((l) => ({
        id: l.id,
        nombre: l.nombre,
        categoria: 'PALMA' as const,
        tipo: l.tipo,
        tipo_pago: l.tipo_pago,
        precio_palma: l.precio_palma,
        es_sistema: l.es_sistema,
      }));
  } catch (err) {
    console.error('[TerceroWizard] catálogo de labores de palma:', err);
    return [];
  }
}

/** Agrega al contexto del bundle las labores fijas que este no trajo. */
export function conLaboresFijas(
  labores: LaborContextoItem[],
  fijas: LaborContextoItem[],
): LaborContextoItem[] {
  const faltantes = fijas.filter((f) => !labores.some((l) => l.tipo === f.tipo));
  return faltantes.length === 0 ? labores : [...labores, ...faltantes];
}

function laboresDePalmaOrdenadas(labores: LaborContextoItem[]): LaborContextoItem[] {
  return labores
    .filter((l) => l.categoria === 'PALMA')
    /*
     * 2026-12-21 — Cosecha y fertilización entran siempre, vaya la finca por
     * palma o por jornal: el contratista puede ir en la otra modalidad y el
     * acta ya lo respeta. Antes el filtro las sacaba y no había dónde
     * elegirlo. El Paso 2 las saca de las tarjetas porque cada una tiene su
     * propia sección arriba, con su selector de modalidad.
     */
    .sort((a, b) => {
      if (a.tipo === 'OTROS') return 1;
      if (b.tipo === 'OTROS') return -1;
      return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' });
    });
}


/** Fila de cosecha por lote (id real del backend). */
export type PrecioCosecha = { loteId: number; loteNombre: string; precioPorKg: number };
export type RangoAbonada  = { gramosMinimo: number; gramosMaximo: number; precioPorPalma: number };
/**
 * Override de precio por labor de FINCA configurable por tercero. El
 * `tipo_pago` de las labores de finca está forzado a `JORNAL_FIJO` (ver
 * `API_OPERACIONES.md §3.3`), así que el precio es un valor plano.
 */
export type PrecioLaborFinca = { laborId: number; laborNombre: string; precio: number };

/**
 * Precio pactado con el tercero para una sublabor (API_TERCEROS.md §6.3).
 *
 * `precioRef` es lo que el tenant le paga a sus propios colaboradores: va
 * en gris, como referencia, porque a un operario nunca se le aplica.
 * `precio` en 0 significa "sin pacto" y no se manda al backend.
 */
export type PrecioSublabor = {
  actividadId: number;
  laborId: number;
  laborNombre: string;
  nombre: string;
  precioRef: number | null;
  precio: number;
  /** Solo en edición: sublabor desactivada en el catálogo del tenant. */
  inactiva?: boolean;
};

/**
 * Precios configurables en el wizard.
 *
 * - `cosecha`: una fila por lote del tenant (precargada desde `wizard-init`).
 * - `abonada`: rangos de gramos → precio/palma (override del tercero).
 * - `plateo`/`poda`/`sanidad`: precios simples por labor fija. Los IDs reales
 *   de cada labor viven en `bundle.labores_contexto` y se buscan por `tipo`
 *   al persistir; aquí solo guardamos el valor en pesos.
 */
/**
 * Modo de pago override por tercero+labor. `HEREDAR` significa que NO se
 * envía `tipo_pago` en el payload — el backend deja que el modo efectivo
 * sea el del catálogo del tenant (ver §3 de `API_TERCEROS.md`).
 */
export type TipoPagoOverride = 'HEREDAR' | 'POR_PALMA' | 'JORNAL_FIJO';

/**
 * Con qué modalidad cobra este tercero la labor.
 *
 * `HEREDAR` no es una modalidad: significa que no hay override y manda la del
 * catálogo de la finca. La pantalla y el guardado tienen que resolverla antes
 * de decidir qué control mostrar y qué mandar.
 */
export function modalidadEfectiva(labor: PrecioLaborPalma): 'POR_PALMA' | 'JORNAL_FIJO' {
  return labor.tipoPago === 'HEREDAR' ? labor.tipoPagoCatalogo : labor.tipoPago;
}

/** La labor fija COSECHA, que tiene su propia sección en la pantalla. */
export function esLaborCosecha(labor: PrecioLaborPalma): boolean {
  return labor.tipoLabor === 'COSECHA';
}

/** La labor fija FERTILIZACION, que se edita en la sección Abonada. */
export function esLaborFertilizacion(labor: PrecioLaborPalma): boolean {
  return labor.tipoLabor === 'FERTILIZACION';
}

/** Las dos labores que no se pintan como tarjeta: tienen sección propia. */
export function tieneSeccionPropia(labor: PrecioLaborPalma): boolean {
  return esLaborCosecha(labor) || esLaborFertilizacion(labor);
}

/**
 * Si hay que guardarle un override de labor a este tercero.
 *
 * La regla general es "precio en 0 = sin pacto, cobra lo de la finca". La
 * cosecha por kilo es la excepción: su monto no vive aquí sino en la tabla por
 * lote, así que el override existe solo para fijar la modalidad y se guarda
 * con el precio en 0. Sin esto, pactar por kilo con una finca que va por
 * jornal borraría el override y la dejaría otra vez por jornal.
 */
export function cosechaPorJornalSinValor(precios: PreciosLabores): boolean {
  const cosecha = precios.palma.find(esLaborCosecha);
  if (!cosecha || modalidadEfectiva(cosecha) !== 'JORNAL_FIJO') return false;
  /*
   * El backend toma un override en 0 como "lo pactado" y registra la cosecha
   * en 0.00 sin advertir nada, asi que el cero se tiene que atajar aqui.
   */
  return cosecha.precio <= 0;
}

/**
 * Mismo caso que la cosecha, con la escala de gramos en lugar de la tabla por
 * lote: pactada por jornal, un valor en 0 se registra como lo pactado.
 */
export function fertilizacionPorJornalSinValor(precios: PreciosLabores): boolean {
  const fert = precios.palma.find(esLaborFertilizacion);
  if (!fert || modalidadEfectiva(fert) !== 'JORNAL_FIJO') return false;
  return fert.precio <= 0;
}

export function requiereOverride(labor: PrecioLaborPalma): boolean {
  if (labor.tipoPago === 'HEREDAR') return labor.precio > 0;
  if (tieneSeccionPropia(labor) && labor.tipoPago === 'POR_PALMA') return true;
  return labor.precio > 0;
}

/**
 * Labor de PALMA del catálogo del tenant con el precio pactado para este
 * tercero. Se arma desde `labores_contexto`, no a mano: así aparecen Otros
 * y las labores propias de la finca, no solo las tres fijas.
 */
export type PrecioLaborPalma = {
  laborId: number;
  laborNombre: string;
  /**
   * `tipo` de la labor fija del catálogo, `null` en una labor custom. La
   * cosecha necesita distinguirse: su precio por kilo no vive aquí sino en la
   * tabla por lote, así que la pantalla le arma un control propio.
   */
  tipoLabor?: string | null;
  /** Modo del catálogo; decide si el precio es por palma o por jornal. */
  tipoPagoCatalogo: 'POR_PALMA' | 'JORNAL_FIJO';
  /** Lo que el tenant paga a sus colaboradores. Solo referencia. */
  precioRef: number | null;
  precio: number;
  tipoPago: TipoPagoOverride;
};

export type PreciosLabores = {
  cosecha: PrecioCosecha[];
  abonada: RangoAbonada[];
  /** Una entrada por labor de PALMA activa del tenant. */
  palma: PrecioLaborPalma[];
  /** Una entrada por cada labor de FINCA activa del tenant. Precio en COP. */
  finca: PrecioLaborFinca[];
  /** Sublabores de SANIDAD, OTROS y custom de PALMA. */
  sublabores: PrecioSublabor[];
};

export const preciosVacios = (): PreciosLabores => ({
  cosecha: [],
  abonada: [
    { gramosMinimo: 0,    gramosMaximo: 500,  precioPorPalma: 0 },
    { gramosMinimo: 501,  gramosMaximo: 1000, precioPorPalma: 0 },
    { gramosMinimo: 1001, gramosMaximo: 1500, precioPorPalma: 0 },
  ],
  palma: [],
  finca: [],
  sublabores: [],
});

// ─── Paso 1: Datos del Tercero ────────────────────────────────────────────────

export function Paso1({ data, onChange }: { data: Partial<EmpresaTercero>; onChange: (d: Partial<EmpresaTercero>) => void }) {
  const set = (k: keyof EmpresaTercero, v: string) => onChange({ ...data, [k]: v });
  const esNatural = data.tipoPersona === 'Natural';

  return (
    <Card>
      <CardHeader className="border-b">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center">
            <Building2 className="h-6 w-6 text-primary" />
          </div>
          <div>
            <CardTitle>Datos del Tercero</CardTitle>
            <p className="text-sm text-muted-foreground mt-0.5">Información de la empresa o persona contratista</p>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-6 space-y-6">
        <div className="space-y-2">
          <Label className="font-semibold">Tipo de persona <span className="text-destructive">*</span></Label>
          <div className="flex rounded-xl border border-border overflow-hidden">
            {(['Jurídica', 'Natural'] as const).map(tipo => (
              <button key={tipo} type="button" onClick={() => set('tipoPersona', tipo)}
                className={`flex-1 flex items-center justify-center gap-2 py-3 text-sm font-medium transition ${
                  data.tipoPersona === tipo ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-muted'
                }`}>
                {tipo === 'Jurídica' ? <Building2 className="h-4 w-4" /> : <User className="h-4 w-4" />}
                Persona {tipo}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <Label>{esNatural ? 'Cédula' : 'NIT'} <span className="text-destructive">*</span></Label>
            <Input value={data.nit ?? ''} onChange={e => set('nit', e.target.value)}
              placeholder={esNatural ? '1.098.765.432' : '900.123.456-1'} />
          </div>
          <div className="space-y-2">
            <Label>{esNatural ? 'Nombre completo' : 'Razón Social'} <span className="text-destructive">*</span></Label>
            <Input value={data.razonSocial ?? ''} onChange={e => set('razonSocial', e.target.value)}
              placeholder={esNatural ? 'Juan Carlos Pérez' : 'Servicios Agro S.A.S'} />
          </div>
          {esNatural && (
            <div className="space-y-2">
              <Label htmlFor="nuevoterce-nombre-comercial">Nombre Comercial</Label>
              <Input id="nuevoterce-nombre-comercial"
                value={data.nombreComercial ?? ''}
                onChange={e => set('nombreComercial', e.target.value)}
                placeholder="Opcional"
              />
            </div>
          )}
          {!esNatural && (
            <div className="space-y-2">
              <Label htmlFor="nuevoterce-representante-legal">Representante Legal</Label>
              <Input id="nuevoterce-representante-legal" value={data.contacto ?? ''} onChange={e => set('contacto', e.target.value)} placeholder="Nombre del representante" />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="nuevoterce-telefono">Teléfono</Label>
            <Input id="nuevoterce-telefono" value={data.telefono ?? ''} onChange={e => set('telefono', e.target.value)} placeholder="3001234567" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="nuevoterce-correo-electronico">Correo electrónico</Label>
            <Input id="nuevoterce-correo-electronico"
              type="email"
              value={data.email ?? ''}
              onChange={e => set('email', e.target.value)}
              placeholder={esNatural ? 'juan.perez@correo.com' : 'contacto@empresa.com'}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Paso 2: Precios por Labor ────────────────────────────────────────────────

/**
 * Cabecera de una labor con sección propia: cómo la cobra el contratista y,
 * cuando va por jornal, cuánto. `HEREDAR` no es una modalidad: deja mandar al
 * catálogo de la finca, que es lo que pasa mientras nadie pacte nada.
 *
 * Los dos controles van en la misma fila porque se leen juntos: la modalidad
 * manda y el valor solo existe en una de ellas.
 */
function CabeceraModalidadLabor({
  idModalidad,
  idValor,
  etiqueta,
  labor,
  opcionPorPalma,
  ayuda,
  onModalidad,
  onValor,
}: {
  idModalidad: string;
  idValor: string;
  etiqueta: string;
  labor: PrecioLaborPalma;
  opcionPorPalma: string;
  ayuda: string;
  onModalidad: (v: TipoPagoOverride) => void;
  onValor: (v: number) => void;
}) {
  const porJornal = modalidadEfectiva(labor) === 'JORNAL_FIJO';
  const comoLaFinca =
    labor.tipoPagoCatalogo === 'POR_PALMA' ? opcionPorPalma.toLowerCase() : 'por jornal';

  return (
    <div className="space-y-3 border-b border-border p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={idModalidad}>{etiqueta}</Label>
          <Select value={labor.tipoPago} onValueChange={onModalidad}>
            <SelectTrigger id={idModalidad}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="HEREDAR">Igual que la finca ({comoLaFinca})</SelectItem>
              <SelectItem value="POR_PALMA">{opcionPorPalma}</SelectItem>
              <SelectItem value="JORNAL_FIJO">Por jornal</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {porJornal && (
          <div className="space-y-2">
            <Label htmlFor={idValor}>Valor por jornal</Label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                $
              </span>
              <InputPesos
                id={idValor}
                value={labor.precio}
                onChange={onValor}
                className="pl-7 pr-16 font-semibold tabular-nums"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                /jornal
              </span>
            </div>
          </div>
        )}
      </div>

      {porJornal && (
        <p className="text-xs text-muted-foreground">
          {ayuda}
          {labor.precio <= 0 && (
            <span className="text-destructive"> Sin valor, el trabajo se registra en $0.</span>
          )}
        </p>
      )}
    </div>
  );
}

export function Paso2({ precios, onChange }: { precios: PreciosLabores; onChange: (p: PreciosLabores) => void }) {
  const setCosecha = (idx: number, val: number) =>
    onChange({ ...precios, cosecha: precios.cosecha.map((r, i) => i === idx ? { ...r, precioPorKg: val } : r) });
  const setAbonada = (idx: number, field: keyof RangoAbonada, val: number) =>
    onChange({ ...precios, abonada: precios.abonada.map((r, i) => i === idx ? { ...r, [field]: val } : r) });
  const agregarRango = () => {
    const last = precios.abonada[precios.abonada.length - 1];
    const min = last ? last.gramosMaximo + 1 : 0;
    onChange({ ...precios, abonada: [...precios.abonada, { gramosMinimo: min, gramosMaximo: min + 500, precioPorPalma: 0 }] });
  };

  /*
   * La cosecha no se pinta como una tarjeta más: su precio vive en dos sitios
   * distintos según la modalidad, la tabla por lote o un valor de jornal, así
   * que la sección "Cosecha" de arriba las muestra y las demás labores de
   * palma siguen con su tarjeta de siempre.
   */
  const laborCosecha = precios.palma.find(esLaborCosecha) ?? null;
  const cosechaPorJornal =
    laborCosecha != null && modalidadEfectiva(laborCosecha) === 'JORNAL_FIJO';
  const laborFertilizacion = precios.palma.find(esLaborFertilizacion) ?? null;
  const fertilizacionPorJornal =
    laborFertilizacion != null && modalidadEfectiva(laborFertilizacion) === 'JORNAL_FIJO';
  const laboresConTarjeta = precios.palma.filter((l) => !tieneSeccionPropia(l));

  const cambiarLabor = (
    labor: PrecioLaborPalma | null,
    cambio: Partial<PrecioLaborPalma>,
  ) => {
    if (!labor) return;
    onChange({
      ...precios,
      palma: precios.palma.map((l) =>
        l.laborId === labor.laborId ? { ...l, ...cambio } : l,
      ),
    });
  };
  const cambiarCosecha = (cambio: Partial<PrecioLaborPalma>) =>
    cambiarLabor(laborCosecha, cambio);
  const cambiarFertilizacion = (cambio: Partial<PrecioLaborPalma>) =>
    cambiarLabor(laborFertilizacion, cambio);

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center">
            <DollarSign className="h-6 w-6 text-primary" />
          </div>
          <div>
            <CardTitle>Precios por Labor</CardTitle>
            <p className="text-sm text-muted-foreground mt-0.5">Define cuánto se le paga a este tercero por cada labor</p>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <Accordion type="multiple" defaultValue={['cosecha']} className="space-y-3">
          <AccordionItem value="cosecha" className="border-0">
            <Card className="overflow-hidden">
              <CardHeader className="border-b bg-success-soft px-4 py-3">
                <AccordionTrigger className="hover:no-underline py-0">
                  <div className="text-left">
                    <p className="font-semibold text-sm">Cosecha</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {cosechaPorJornal
                        ? 'Precio por jornal fijo'
                        : 'Precio por kg de fruto cosechado por lote'}
                    </p>
                  </div>
                </AccordionTrigger>
              </CardHeader>
              <AccordionContent>
                {/* 2026-12-21 — El contratista puede cobrar la cosecha en otra
                    modalidad que la finca, y el acta ya lo respeta. Sin este
                    selector solo se podía pactar por jornal si la finca entera
                    estaba por jornal. */}
                {laborCosecha && (
                  <CabeceraModalidadLabor
                    idModalidad="modalidad-cosecha-tercero"
                    idValor="precio-cosecha-jornal-tercero"
                    etiqueta="Cómo cobra la cosecha"
                    labor={laborCosecha}
                    opcionPorPalma="Por kilo"
                    ayuda="Cada operario cobra este valor por día cosechado, sin importar en cuántos lotes trabajó."
                    onModalidad={(v) => cambiarCosecha({ tipoPago: v })}
                    onValor={(v) => cambiarCosecha({ precio: v })}
                  />
                )}
                {cosechaPorJornal && laborCosecha ? null : (
                <CardContent className="overflow-x-auto p-0">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50">
                      <tr>
                        <th className="text-left p-3 font-semibold text-xs">Lote</th>
                        <th className="text-right p-3 font-semibold text-xs">Precio / Kg</th>
                      </tr>
                    </thead>
                    <tbody>
                      {precios.cosecha.length === 0 && (
                        <tr>
                          <td colSpan={2} className="p-4 text-center text-xs text-muted-foreground italic">
                            No hay lotes registrados. Crea lotes en "Mi Plantación" para configurar precios de cosecha.
                          </td>
                        </tr>
                      )}
                      {precios.cosecha.map((item, i) => (
                        <tr key={item.loteId} className="border-t border-border">
                          <td className="p-3">{item.loteNombre}</td>
                          <td className="p-3">
                            <div className="flex items-center justify-end gap-1.5">
                              <span className="text-muted-foreground text-xs">$</span>
                              <Input type="number" step="any" value={item.precioPorKg || ''} onChange={e => setCosecha(i, parseFloat(e.target.value) || 0)} className="w-24 text-right h-8" placeholder="0" />
                              <span className="text-muted-foreground text-xs">/kg</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
                )}
              </AccordionContent>
            </Card>
          </AccordionItem>

          <AccordionItem value="abonada" className="border-0">
            <Card className="overflow-hidden">
              <CardHeader className="border-b bg-success-soft px-4 py-3">
                <AccordionTrigger className="hover:no-underline py-0">
                  <div className="text-left">
                    <p className="font-semibold text-sm">Abonada</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {fertilizacionPorJornal
                        ? 'Precio por jornal fijo'
                        : 'Rangos de gramos y precio por palma'}
                    </p>
                  </div>
                </AccordionTrigger>
              </CardHeader>
              <AccordionContent>
                {/* 2026-12-22 — Misma historia que la cosecha: el contratista
                    puede cobrar la fertilización por jornal aunque la finca la
                    tenga por palma, y entonces la escala de gramos sobra. */}
                {laborFertilizacion && (
                  <CabeceraModalidadLabor
                    idModalidad="modalidad-fertilizacion-tercero"
                    idValor="precio-fertilizacion-jornal-tercero"
                    etiqueta="Cómo cobra la fertilización"
                    labor={laborFertilizacion}
                    opcionPorPalma="Por palma"
                    ayuda="Cada operario cobra este valor por día de abonada, sin importar cuántas palmas abonó."
                    onModalidad={(v) => cambiarFertilizacion({ tipoPago: v })}
                    onValor={(v) => cambiarFertilizacion({ precio: v })}
                  />
                )}
                {fertilizacionPorJornal && laborFertilizacion ? null : (
                <CardContent className="p-3 space-y-2">
                  <div className="flex justify-end">
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={agregarRango}>
                      <Plus className="h-3 w-3" /> Agregar Rango
                    </Button>
                  </div>
                  <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50"><tr>
                      <th className="text-left p-2 text-xs font-semibold">Gramos Mín.</th>
                      <th className="text-left p-2 text-xs font-semibold">Gramos Máx.</th>
                      <th className="text-left p-2 text-xs font-semibold">Precio/Palma</th>
                      <th className="w-8" />
                    </tr></thead>
                    <tbody>
                      {precios.abonada.map((r, i) => (
                        <tr key={i} className="border-t border-border">
                          <td className="p-2"><Input type="number" step={1} value={r.gramosMinimo || ''} onChange={e => setAbonada(i, 'gramosMinimo', parseFloat(e.target.value) || 0)} className="h-8" /></td>
                          <td className="p-2"><Input type="number" step={1} value={r.gramosMaximo || ''} onChange={e => setAbonada(i, 'gramosMaximo', parseFloat(e.target.value) || 0)} className="h-8" /></td>
                          <td className="p-2"><div className="flex gap-1 items-center"><span className="text-muted-foreground text-xs">$</span><Input type="number" step="any" value={r.precioPorPalma || ''} onChange={e => setAbonada(i, 'precioPorPalma', parseFloat(e.target.value) || 0)} className="h-8 w-20" /></div></td>
                          <td className="p-2"><Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-destructive" onClick={() => onChange({ ...precios, abonada: precios.abonada.filter((_, j) => j !== i) })}><Trash2 className="h-3.5 w-3.5" /></Button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </CardContent>
                )}
              </AccordionContent>
            </Card>
          </AccordionItem>

          {laboresConTarjeta.map((labor) => {
            const idxLabor = precios.palma.indexOf(labor);
            /* Con el override del contratista, no con el de la finca: si lo
               tiene pactado por jornal, el campo pide un jornal. */
            const porPalma = modalidadEfectiva(labor) === 'POR_PALMA';
            const unidad = porPalma ? '/palma' : '/jornal';
            // Los trabajos de la labor van dentro de su propia tarjeta, igual
            // que en Configuración → Precios de Labores.
            const trabajos = precios.sublabores
              .map((fila, indice) => ({ fila, indice }))
              .filter(({ fila }) => fila.laborId === labor.laborId);

            return (
              <AccordionItem key={labor.laborId} value={`palma-${labor.laborId}`} className="border-0">
                <Card className="overflow-hidden">
                  <CardHeader className="border-b bg-muted/40">
                    <AccordionTrigger className="hover:no-underline py-0">
                      <div className="text-left">
                        <CardTitle>Precio {labor.laborNombre}</CardTitle>
                        <p className="text-sm text-muted-foreground mt-1">
                          {porPalma ? 'Precio por palma' : 'Precio por jornal fijo'}
                        </p>
                      </div>
                    </AccordionTrigger>
                  </CardHeader>
                  <AccordionContent>
                    <CardContent className="p-6 space-y-6">
                      <div className="max-w-md space-y-3">
                        <Label htmlFor={`precio-tercero-${labor.laborId}`}>
                          {porPalma ? 'Valor por Palma' : 'Valor por Jornal'}
                        </Label>
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground">$</span>
                          <Input
                            id={`precio-tercero-${labor.laborId}`}
                            type="number" step="1" min="0"
                            value={labor.precio || ''}
                            onChange={(e) => {
                              const next = [...precios.palma];
                              next[idxLabor] = { ...labor, precio: parseFloat(e.target.value) || 0 };
                              onChange({ ...precios, palma: next });
                            }}
                            className="text-lg font-semibold"
                            placeholder="0"
                          />
                          <span className="text-muted-foreground">{unidad}</span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          La finca paga{' '}
                          {labor.precioRef ? cop(labor.precioRef) : 'nada configurado'}
                          {' '}{unidad}. Vacío = este tercero cobra lo mismo.
                        </p>
                      </div>

                      {trabajos.length > 0 && (
                        <div className="space-y-3">
                          <div>
                            <h4 className="font-semibold text-sm">Precios por trabajo</h4>
                            <p className="text-xs text-muted-foreground">
                              Cada trabajo puede tener un precio propio. Si lo dejas vacío, hereda el precio de la labor.
                            </p>
                          </div>
                          <div className="rounded-lg border border-border overflow-x-auto">
                            <table className="w-full min-w-[520px] table-fixed">
                              <thead className="bg-muted/50">
                                <tr>
                                  <th className="text-left p-3 font-semibold text-sm w-2/3">Trabajo</th>
                                  <th className="text-right p-3 font-semibold text-sm">Precio</th>
                                </tr>
                              </thead>
                              <tbody>
                                {trabajos.map(({ fila, indice }) => (
                                  <tr key={fila.actividadId} className="border-t border-border">
                                    <td className="p-3">
                                      <p className="text-sm font-medium">
                                        {fila.nombre}
                                        {fila.inactiva && (
                                          <span className="ml-2 text-xs italic text-muted-foreground">(inactivo)</span>
                                        )}
                                      </p>
                                      <p className="text-xs text-muted-foreground">
                                        La finca paga{' '}
                                        {fila.precioRef ? cop(fila.precioRef) : 'el de la labor'}
                                      </p>
                                    </td>
                                    <td className="p-3">
                                      <div className="flex items-center justify-end gap-2">
                                        <span className="text-muted-foreground text-sm">$</span>
                                        <Input
                                          type="number" step="1" min="0"
                                          value={fila.precio || ''}
                                          onChange={(e) => {
                                            const next = [...precios.sublabores];
                                            next[indice] = { ...fila, precio: parseFloat(e.target.value) || 0 };
                                            onChange({ ...precios, sublabores: next });
                                          }}
                                          placeholder="Hereda de la labor"
                                          className="w-44 text-right"
                                        />
                                        <span className="text-muted-foreground text-sm">{unidad}</span>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </AccordionContent>
                </Card>
              </AccordionItem>
            );
          })}

          {/* Labores de Finca — override por tercero. Solo aparecen las
              labores con `categoria=FINCA` activas en el tenant. Si el tenant
              no tiene ninguna, este bloque no se renderiza. */}
          {precios.finca.length > 0 && (
            <AccordionItem value="finca" className="border-0">
              <Card className="overflow-hidden">
                <CardHeader className="border-b bg-info-soft px-4 py-3">
                  <AccordionTrigger className="hover:no-underline py-0">
                    <div className="text-left">
                      <p className="font-semibold text-sm">Labores de Finca</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Precio plano por jornal para cada labor de finca ({precios.finca.length})
                      </p>
                    </div>
                  </AccordionTrigger>
                </CardHeader>
                <AccordionContent>
                  <CardContent className="p-4 space-y-3">
                    {precios.finca.map((f, idx) => (
                      <div key={f.laborId} className="flex items-center justify-between gap-3 pb-2 border-b border-border/40 last:border-0">
                        <p className="text-sm font-medium flex-1 min-w-0 truncate" title={f.laborNombre}>
                          {f.laborNombre}
                        </p>
                        <div className="flex items-center gap-2 w-48">
                          <span className="text-muted-foreground">$</span>
                          <Input
                            type="number" step="any"
                            value={f.precio || ''}
                            onChange={(e) => {
                              const next = [...precios.finca];
                              next[idx] = { ...f, precio: parseFloat(e.target.value) || 0 };
                              onChange({ ...precios, finca: next });
                            }}
                            placeholder="0"
                            className="text-right"
                          />
                          <span className="text-muted-foreground text-sm whitespace-nowrap">/jornal</span>
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </AccordionContent>
              </Card>
            </AccordionItem>
          )}

        </Accordion>
      </CardContent>
    </Card>
  );
}

// ─── Paso 3: Operarios ────────────────────────────────────────────────────────

/** Campos de texto libre del operario. */
type CampoTextoOperario = 'nombres' | 'apellidos' | 'documento' | 'cargo';

/** Orden alfabetico insensible a tildes y mayusculas. */
const ordenarEs = (xs: string[]) =>
  [...xs].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));

/**
 * `<Select>` sobre un catalogo paramétrico. `null` en `opciones` significa que
 * todavía está cargando, y el placeholder lo refleja.
 */
function SelectCatalogo({
  etiqueta, icono, opciones, valor, onChange,
}: {
  etiqueta: string;
  icono: React.ReactNode;
  opciones: string[] | null;
  valor?: string;
  onChange: (v: string) => void;
}) {
  const lista = opciones ?? [];
  const cargando = opciones === null;
  const marcador = cargando
    ? 'Cargando…'
    : (lista.length ? `Seleccionar ${etiqueta}` : 'Sin catálogo');
  return (
    <div className="space-y-2">
      <Label className="flex items-center gap-1">{icono} {etiqueta}</Label>
      <Select value={valor ?? ''} onValueChange={onChange} disabled={cargando || lista.length === 0}>
        <SelectTrigger>
          <SelectValue placeholder={marcador} />
        </SelectTrigger>
        <SelectContent>
          {ordenarEs(lista).map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * Formulario de un operario. El mismo sirve para agregar uno nuevo y para
 * corregir uno de la lista: el padre decide con `inicial` y con `textoAccion`.
 * El estado es local y arranca de `inicial`, así que al cambiar de fila hay
 * que remontarlo con `key`.
 */
function FormularioOperario({
  titulo, inicial, idPrefijo, textoAccion, epsOptions, arlOptions, onGuardar, onCancelar,
}: {
  titulo: string;
  inicial: Partial<ColaboradorTercero>;
  /** Prefijo de los `id` de los inputs, para no repetirlos entre instancias. */
  idPrefijo: string;
  textoAccion: string;
  epsOptions: string[] | null;
  arlOptions: string[] | null;
  onGuardar: (datos: Partial<ColaboradorTercero>) => void;
  onCancelar: () => void;
}) {
  const [form, setForm] = useState<Partial<ColaboradorTercero>>(inicial);

  const texto = (campo: CampoTextoOperario) =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm(p => ({ ...p, [campo]: e.target.value }));

  const completo = Boolean(form.nombres?.trim() && form.apellidos?.trim());

  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-5 space-y-4">
      <p className="text-sm font-semibold text-primary">{titulo}</p>
      <div className="grid gap-4 md:grid-cols-2">
        {/* Apellidos antes que nombres, el mismo orden del formulario
            de colaborador nuevo: quien llena los dos seguidos no tiene
            que cambiar de habito al pasar de una pantalla a la otra. */}
        <div className="space-y-2">
          <Label htmlFor={`${idPrefijo}-apellidos`}>Apellidos <span className="text-destructive">*</span></Label>
          <Input id={`${idPrefijo}-apellidos`} value={form.apellidos ?? ''} onChange={texto('apellidos')} placeholder="Ej: Rodriguez Garcia" />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefijo}-nombres`}>Nombres <span className="text-destructive">*</span></Label>
          <Input id={`${idPrefijo}-nombres`} value={form.nombres ?? ''} onChange={texto('nombres')} placeholder="Ej: Juan Carlos" />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefijo}-cedula`}>Cédula</Label>
          <Input id={`${idPrefijo}-cedula`} value={form.documento ?? ''} onChange={texto('documento')} placeholder="Número de cédula" />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefijo}-cargo`}>Cargo</Label>
          <Input id={`${idPrefijo}-cargo`} value={form.cargo ?? ''} onChange={texto('cargo')} placeholder="Cosechero, Podador..." />
        </div>
        <SelectCatalogo
          etiqueta="EPS"
          icono={<ShieldCheck className="h-3.5 w-3.5 text-primary" />}
          opciones={epsOptions}
          valor={form.eps}
          onChange={(v) => setForm(p => ({ ...p, eps: v }))}
        />
        <SelectCatalogo
          etiqueta="ARL"
          icono={<HardHat className="h-3.5 w-3.5 text-warning" />}
          opciones={arlOptions}
          valor={form.arl}
          onChange={(v) => setForm(p => ({ ...p, arl: v }))}
        />
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="outline" onClick={onCancelar}>Cancelar</Button>
        <Button disabled={!completo} onClick={() => onGuardar(form)}>
          <Check className="h-4 w-4" /> {textoAccion}
        </Button>
      </div>
    </div>
  );
}

/** Una fila de la lista, en modo lectura. */
function FilaOperario({
  operario, primera, onEditar, onEliminar,
}: {
  operario: Partial<ColaboradorTercero>;
  primera: boolean;
  onEditar: () => void;
  onEliminar: () => void;
}) {
  const op = operario;
  return (
    <div className={`flex items-center gap-3 p-3.5 ${primera ? '' : 'border-t border-border/50'}`}>
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-sm font-bold text-primary">
        {op.nombres?.[0]}{op.apellidos?.[0]}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold">{op.nombres} {op.apellidos}</p>
        <p className="text-xs text-muted-foreground">
          {op.cargo || 'Sin cargo'}{op.documento ? ` · CC ${op.documento}` : ''}
          {op.eps ? ` · EPS: ${op.eps}` : ''}{op.arl ? ` · ARL: ${op.arl}` : ''}
        </p>
      </div>
      <Button variant="ghost" size="sm" title="Editar operario"
        className="h-8 w-8 p-0 text-muted-foreground hover:text-primary"
        onClick={onEditar}>
        <Pencil className="h-4 w-4" />
      </Button>
      <Button variant="ghost" size="sm" title="Quitar operario"
        className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
        onClick={onEliminar}>
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}

export function Paso3({
  operarios, onChange, epsOptions, arlOptions,
}: {
  operarios: Partial<ColaboradorTercero>[];
  onChange: (ops: Partial<ColaboradorTercero>[]) => void;
  /** `null` = aún cargando o no disponible. Los `<Select>` lo reflejan. */
  epsOptions: string[] | null;
  arlOptions: string[] | null;
}) {
  const [agregando, setAgregando] = useState(false);
  const [editando, setEditando] = useState<number | null>(null);

  const agregar = (datos: Partial<ColaboradorTercero>) => {
    onChange([...operarios, { ...datos, estado: 'Activo', id: `new-${Date.now()}` }]);
    setAgregando(false);
  };

  /**
   * Guarda la corrección de una fila. Conserva el `id` y el resto de campos
   * del operario: el wizard de edición lo usa para distinguir un PUT de un
   * POST cuando se guarda el tercero.
   */
  const guardarEdicion = (idx: number, datos: Partial<ColaboradorTercero>) => {
    onChange(operarios.map((op, i) => (i === idx ? { ...op, ...datos } : op)));
    setEditando(null);
  };

  const eliminar = (idx: number) => {
    onChange(operarios.filter((_, i) => i !== idx));
    setEditando(null);
  };

  const ocupado = agregando || editando !== null;

  return (
    <Card>
      <CardHeader className="border-b">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center">
              <Users className="h-6 w-6 text-primary" />
            </div>
            <div>
              <CardTitle>Operarios</CardTitle>
              <p className="text-sm text-muted-foreground mt-0.5">Personal vinculado a este tercero (opcional)</p>
            </div>
          </div>
          {!ocupado && (
            <Button variant="outline"  onClick={() => setAgregando(true)}>
              <UserPlus className="h-4 w-4" /> Agregar Operario
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="p-6 space-y-4">
        {operarios.length > 0 && (
          <div className="rounded-xl border border-border overflow-hidden">
            {operarios.map((op, idx) => (
              editando === idx ? (
                <div key={`edit-${idx}`} className={idx > 0 ? 'border-t border-border/50 p-3' : 'p-3'}>
                  <FormularioOperario
                    titulo="Editar operario"
                    inicial={op}
                    idPrefijo={`operario-edit-${idx}`}
                    textoAccion="Guardar cambios"
                    epsOptions={epsOptions}
                    arlOptions={arlOptions}
                    onGuardar={(datos) => guardarEdicion(idx, datos)}
                    onCancelar={() => setEditando(null)}
                  />
                </div>
              ) : (
                <FilaOperario
                  key={idx}
                  operario={op}
                  primera={idx === 0}
                  onEditar={() => { setAgregando(false); setEditando(idx); }}
                  onEliminar={() => eliminar(idx)}
                />
              )
            ))}
          </div>
        )}

        {operarios.length === 0 && !agregando && (
          <div className="text-center py-10 border-2 border-dashed border-border rounded-xl text-muted-foreground">
            <Users className="h-8 w-8 mx-auto mb-2 opacity-30" />
            <p className="text-sm">Sin operarios. Puedes agregarlos aquí o después de guardar.</p>
          </div>
        )}

        {agregando && (
          <FormularioOperario
            titulo="Datos del operario"
            inicial={{ estado: 'Activo' }}
            idPrefijo="operario-nuevo"
            textoAccion="Agregar"
            epsOptions={epsOptions}
            arlOptions={arlOptions}
            onGuardar={agregar}
            onCancelar={() => setAgregando(false)}
          />
        )}
      </CardContent>
    </Card>
  );
}

// ─── Página principal ─────────────────────────────────────────────────────────

const STEPS = [
  { num: 1, label: 'Datos del Tercero' },
  { num: 2, label: 'Precios por Labor' },
  { num: 3, label: 'Operarios' },
];

export default function NuevoTerceroWizard() {
  const navigate = useNavigate();
  const [paso, setPaso] = useState(1);
  const [datos, setDatos] = useState<Partial<EmpresaTercero>>({ tipoPersona: 'Jurídica', estado: 'Activa' });
  const [precios, setPrecios] = useState<PreciosLabores>(() => preciosVacios());
  const [operarios, setOperarios] = useState<Partial<ColaboradorTercero>[]>([]);
  const [guardando, setGuardando] = useState(false);
  /*
   * El asistente de terceros tiene 3 pasos y perdía lo escrito con un toque
   * en el menú. Solo cuenta lo que el usuario cambió, no la carga inicial.
   */
  const [tocado, setTocado] = useState(false);
  const { permitirSalida, dialogoSalida } = useAvisoSalida(tocado && !guardando);
  const marcar = <T,>(set: React.Dispatch<React.SetStateAction<T>>) =>
    (v: React.SetStateAction<T>) => { setTocado(true); set(v); };
  /**
   * Bundle `/terceros/wizard-init` — provee los IDs reales de labores, lotes y
   * los catálogos EPS/ARL.
   *  - `null`        → aún cargando.
   *  - `'error'`     → la llamada falló (sin red, sin permisos). El paso 2 y 3
   *                    quedan informativos pero no bloquean al paso 1, que es
   *                    independiente del bundle.
   *  - `TerceroWizardInit` → datos listos.
   */
  const [bundle, setBundle] = useState<TerceroWizardInit | null | 'error'>(null);

  useEffect(() => {
    let cancelado = false;
    Promise.all([
      cached(TercerosCacheKeys.WIZARD_INIT, () => tercerosApi.wizardInit()),
      cargarLaboresFijas(),
    ])
      .then(([res, laboresFijas]) => {
        if (cancelado) return;
        setBundle(res.data);

        // Prellena la tabla de cosecha con los lotes reales del tenant.
        if (res.data.lotes_contexto.length > 0) {
          setPrecios((prev) => ({
            ...prev,
            cosecha: res.data.lotes_contexto.map((l) => ({
              loteId: l.id,
              loteNombre: l.nombre,
              precioPorKg: 0,
            })),
          }));
        }
        // Si vienen rangos de abono de referencia, los precarga vacíos.
        if (res.data.precios_abono_referencia.length > 0) {
          setPrecios((prev) => ({
            ...prev,
            abonada: res.data.precios_abono_referencia.map((r) => ({
              gramosMinimo: Number(r.gramos_min),
              gramosMaximo: Number(r.gramos_max),
              precioPorPalma: 0,
            })),
          }));
        }

        // Labores de PALMA. El bundle excluye Cosecha y Fertilización; la
        // cosecha se reinyecta desde el catálogo porque ahora el contratista
        // elige su modalidad en la sección de arriba.
        const palma = laboresDePalmaOrdenadas(
          conLaboresFijas(res.data.labores_contexto, laboresFijas),
        )
          .map((l) => ({
            laborId: l.id,
            laborNombre: l.nombre,
            tipoLabor: l.tipo ?? null,
            tipoPagoCatalogo: l.tipo_pago,
            precioRef: l.precio_palma == null ? null : Number(l.precio_palma),
            precio: 0,
            tipoPago: 'HEREDAR' as const,
          }));
        if (palma.length > 0) setPrecios((prev) => ({ ...prev, palma }));

        // Sublabores del catálogo, agrupadas bajo el nombre de su labor.
        const porLabor = res.data.actividades_por_labor ?? {};
        const nombrePorLabor = new Map(
          res.data.labores_contexto.map((l) => [l.id, l.nombre]),
        );
        const sublabores = Object.values(porLabor).flat().map((a) => ({
          actividadId: a.id,
          laborId: a.labor_id,
          laborNombre: nombrePorLabor.get(a.labor_id) ?? 'Otras labores',
          nombre: a.nombre,
          precioRef: a.precio == null ? null : Number(a.precio),
          precio: 0,
        }));
        if (sublabores.length > 0) {
          setPrecios((prev) => ({ ...prev, sublabores }));
        }

        // Labores de FINCA — ideal: vienen en `labores_contexto` con
        // `categoria: 'FINCA'` (ver §6.1 de API_TERCEROS.md actualizado).
        // Fallback: si el backend aún no incluye FINCA en el bundle, hacemos
        // una llamada extra a `/labores/select?categoria=FINCA`. Así la
        // sección siempre se muestra al admin.
        const fincaItems = res.data.labores_contexto.filter(
          (l) => l.categoria === 'FINCA',
        );
        if (fincaItems.length > 0) {
          setPrecios((prev) => ({
            ...prev,
            finca: fincaItems.map((l) => ({
              laborId: l.id,
              laborNombre: l.nombre,
              precio: 0,
            })),
          }));
        } else {
          // Fallback: pedir directamente al endpoint de catálogos.
          selectsApi.labores({ categoria: 'FINCA', estado: true })
            .then((r) => {
              if (cancelado) return;
              if (r.data.length > 0) {
                setPrecios((prev) => ({
                  ...prev,
                  finca: r.data.map((l) => ({
                    laborId: l.id,
                    laborNombre: l.nombre,
                    precio: 0,
                  })),
                }));
              }
            })
            .catch((err) => {
              console.error('[NuevoTerceroWizard] fallback labores FINCA:', err);
            });
        }
      })
      .catch((e) => {
        if (cancelado) return;
        console.error('[NuevoTerceroWizard] wizard-init falló:', e);
        setBundle('error');
      });

    return () => { cancelado = true; };
  }, []);

  /** Catálogos del bundle. `null` = cargando o no disponible. Sin hardcoded. */
  const bundleListo = bundle !== null && bundle !== 'error';
  const epsOptions: string[] | null = bundleListo ? bundle.eps.map((e) => e.nombre) : null;
  const arlOptions: string[] | null = bundleListo ? bundle.arl.map((a) => a.nombre) : null;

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
    precios.sublabores.some(sl => sl.precio > 0),
  ].filter(Boolean).length;

  /**
   * Construye el payload de creación del tercero según el `tipoPersona`. El
   * form interno usa los mismos inputs (`nit`, `razonSocial`) para ambos
   * tipos para no complicar la UI; aquí los mapeamos al shape del backend.
   *
   * - Jurídica → `nit` + `razon_social` (+ `representante` desde `contacto`).
   * - Natural  → `cedula` (toma valor del input nit) + `nombre_completo`
   *              (toma valor del input razonSocial).
   */
  const construirPayload = (): CrearTerceroPayload | null => {
    const nitOcedula = (datos.nit ?? '').trim();
    const nombre = (datos.razonSocial ?? '').trim();
    if (!nitOcedula || !nombre) return null;

    const common = {
      nombre_comercial: datos.nombreComercial?.trim() || undefined,
      telefono: datos.telefono?.trim() || undefined,
      email: datos.email?.trim() || undefined,
    };

    if (datos.tipoPersona === 'Natural') {
      return {
        tipo_persona: 'NATURAL',
        cedula: nitOcedula,
        nombre_completo: nombre,
        ...common,
      };
    }
    return {
      tipo_persona: 'JURIDICA',
      nit: nitOcedula,
      razon_social: nombre,
      representante: datos.contacto?.trim() || undefined,
      ...common,
    };
  };

  /**
   * Flujo de guardado completo (2 peticiones totales):
   *  1. POST /terceros                         — crea el tercero
   *  2. POST /terceros/{id}/wizard-complete    — toda la configuración en una sola petición atómica
   */
  const handleGuardar = async () => {
    const payload = construirPayload();
    if (!payload) {
      toast.error('Faltan datos obligatorios del tercero');
      setPaso(1);
      return;
    }
    setGuardando(true);
    let nuevoId: number | null = null;
    try {
      // 1. Crear el tercero
      const resTercero = await tercerosApi.crear(payload);
      nuevoId = resTercero.data.id;

      // 2. Construir payload de configuración consolidado
      const laborPreciosPayload: WizardCompletePayload['labor_precios'] = [];

      // Labores de PALMA — el labor_id ya viene del catálogo.
      for (const l of precios.palma.filter((l) => requiereOverride(l))) {
        laborPreciosPayload.push({
          labor_id: l.laborId,
          precio_palma: l.precio,
          ...(l.tipoPago !== 'HEREDAR' ? { tipo_pago: l.tipoPago } : {}),
        });
      }

      // Labores FINCA — labor_id ya resuelto en el estado
      for (const f of precios.finca.filter((f) => f.precio > 0)) {
        laborPreciosPayload.push({ labor_id: f.laborId, precio_palma: f.precio });
      }

      const wizardPayload: WizardCompletePayload = {
        precios_cosecha: precios.cosecha
          .filter((c) => c.precioPorKg > 0)
          .map((c) => ({ lote_id: c.loteId, precio: c.precioPorKg })),
        precios_abono: precios.abonada
          .filter((r) => r.precioPorPalma > 0)
          .map((r) => ({ gramos_min: r.gramosMinimo, gramos_max: r.gramosMaximo, precio_palma: r.precioPorPalma })),
        labor_precios: laborPreciosPayload,
        // Las filas vacías no se mandan: un 0 quedaría guardado como pacto
        // en cero, que el cálculo ignora pero la pantalla sí mostraría.
        actividad_precios: precios.sublabores
          .filter((sl) => sl.precio > 0)
          .map((sl) => ({ labor_actividad_id: sl.actividadId, precio: sl.precio })),
        operarios: operarios
          .filter((o) => o.nombres?.trim() && o.apellidos?.trim())
          .map((op) => ({
            nombres:   op.nombres!.trim(),
            apellidos: op.apellidos!.trim(),
            cedula:    op.documento?.trim() || undefined,
            cargo:     op.cargo?.trim()     || undefined,
            eps:       op.eps?.trim()       || undefined,
            arl:       op.arl?.trim()       || undefined,
          })),
      };

      const hayConfiguracion =
        wizardPayload.precios_cosecha.length > 0 ||
        wizardPayload.precios_abono.length > 0 ||
        wizardPayload.labor_precios.length > 0 ||
        wizardPayload.actividad_precios.length > 0 ||
        wizardPayload.operarios.length > 0;

      if (hayConfiguracion) {
        await tercerosApi.wizardComplete(nuevoId, wizardPayload);
      }

      toast.success('Tercero creado correctamente');
      // Forzar refresh del listado — sin esto TercerosTab serviría desde caché
      invalidate(TercerosCacheKeys.LISTADO);
      permitirSalida();
      navigate('/configuracion?seccion=terceros');
    } catch (e) {
      console.error('[NuevoTerceroWizard] Error al guardar:', e);
      const err = asApiError(e);
      if (nuevoId !== null) {
        // Tercero creado, wizard-complete falló — el tercero existe pero sin configuración
        if (err.code === TercerosErrorCodes.RANGO_SOLAPADO) {
          toast.warning('Tercero creado. Los rangos de abono se solapan; configúralos desde la pantalla de edición.');
        } else {
          toast.warning('Tercero creado. La configuración de precios/operarios falló; puedes completarla desde edición.');
        }
        invalidate(TercerosCacheKeys.LISTADO);
        permitirSalida();
        navigate('/configuracion?seccion=terceros');
      } else {
        toast.error(err.message ?? 'No se pudo crear el tercero');
      }
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="space-y-6">
      {dialogoSalida}
      <PageHeader
        backTo="/configuracion?seccion=terceros"
        title="Nuevo tercero"
        description="Contratista o empresa que presta servicios en la finca."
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
                {guardando ? 'Guardando…' : 'Guardar Tercero'}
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
              {/* Datos del tercero */}
              <div className="space-y-3 pb-4 border-b border-border">
                <p className="text-[13px] font-medium text-muted-foreground">Tercero</p>
                {datos.razonSocial ? (
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center flex-shrink-0">
                      {datos.tipoPersona === 'Natural' ? <User className="h-5 w-5" /> : <Building2 className="h-5 w-5" />}
                    </div>
                    <div>
                      <p className="font-semibold text-sm">{datos.razonSocial}</p>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <Badge variant="outline" className="text-xs border-primary/30 text-primary">{datos.tipoPersona}</Badge>
                        {datos.nit && <span className="text-xs text-muted-foreground">{datos.tipoPersona === 'Natural' ? 'CC' : 'NIT'} {datos.nit}</span>}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground italic">Sin completar</p>
                )}
                {datos.telefono && <p className="text-xs text-muted-foreground">Tel: {datos.telefono}</p>}
                {datos.email && <p className="text-xs text-muted-foreground">{datos.email}</p>}
              </div>

              {/* Precios configurados */}
              <div className="space-y-3 pb-4 border-b border-border">
                <p className="text-[13px] font-medium text-muted-foreground">Precios configurados</p>
                {totalPreciosConfigurados === 0 ? (
                  <p className="text-sm text-muted-foreground italic">Sin precios definidos</p>
                ) : (
                  <div className="space-y-1.5">
                    {precios.cosecha.some(c => c.precioPorKg > 0) && (
                      <div className="flex justify-between text-xs"><span className="text-muted-foreground">Cosecha</span><span className="font-medium text-success">✓ Configurada</span></div>
                    )}
                    {precios.abonada.some(a => a.precioPorPalma > 0) && (
                      <div className="flex justify-between text-xs"><span className="text-muted-foreground">Abonada</span><span className="font-medium text-success">✓ Configurada</span></div>
                    )}
                    {precios.palma.filter(l => l.precio > 0).map(l => (
                      <div key={l.laborId} className="flex justify-between text-xs">
                        <span className="text-muted-foreground">{l.laborNombre}</span>
                        <span className="font-medium">
                          ${l.precio.toLocaleString('es-CO')}/{l.tipoPagoCatalogo === 'POR_PALMA' ? 'palma' : 'jornal'}
                        </span>
                      </div>
                    ))}
                    {precios.sublabores.some(sl => sl.precio > 0) && (
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">Trabajos pactados</span>
                        <span className="font-medium">{precios.sublabores.filter(sl => sl.precio > 0).length}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Operarios */}
              <div className="space-y-3">
                <p className="text-[13px] font-medium text-muted-foreground">
                  Operarios ({operarios.length})
                </p>
                {operarios.length === 0 ? (
                  <p className="text-sm text-muted-foreground italic">Sin operarios</p>
                ) : (
                  <div className="space-y-2">
                    {operarios.map((op, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <div className="h-7 w-7 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold flex-shrink-0">
                          {op.nombres?.[0]}{op.apellidos?.[0]}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-medium truncate">{op.nombres} {op.apellidos}</p>
                          <p className="text-[10px] text-muted-foreground">{op.cargo || 'Sin cargo'}</p>
                        </div>
                      </div>
                    ))}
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
