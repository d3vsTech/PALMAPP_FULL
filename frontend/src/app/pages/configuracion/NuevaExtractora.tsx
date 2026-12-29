/**
 * NuevaExtractora.tsx — Página de creación/edición de una extractora.
 *
 * Reemplaza el modal "Nueva Extractora" del tab Configuración → Viajes. Sigue
 * el patrón de `NuevoConceptoNomina`: ruta dedicada, header con back arrow +
 * botón Guardar al pie, contenido en cards (Datos de la empresa, Contacto y
 * Remisión).
 *
 * Rutas:
 *  - `/configuracion/extractoras/nueva`      → modo creación.
 *  - `/configuracion/extractoras/editar/:id` → modo edición (precarga datos).
 */
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Save } from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '../../components/common/PageHeader';
import { ConfigSection } from '../../components/configuracion/ConfigSection';
import { CampoStickerRemision } from '../../components/configuracion/CampoStickerRemision';
import {
  CODIGO_MAX_LARGO,
  DESCRIPCION_ARTICULO_DEFAULT,
  DESCRIPCION_MAX_LARGO,
  esCodigoStickerValido,
  validarSticker,
} from '../../components/configuracion/stickerRemision';
import { extractorasApi, type ExtractoraPayload } from '../../../api/viajes';
import { getDepartamentos, getMunicipios } from '../../../api/plantacion';
import { invalidate } from '../../../api/cache';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../../components/ui/select';

type DaneItem = { codigo: string; nombre: string };

const FORM_VACIO = {
  razon_social: '',
  nit: '',
  ubicacion: '',
  ciudad: '',                  // nombre del municipio (lo que viaja al backend)
  departamento_codigo: '',     // DANE
  municipio_codigo: '',        // DANE
  telefono: '',                // celular
  telefono_fijo: '',
  email: '',
  contacto_nombre: '',
  sticker_codigo: '',          // número impreso bajo el código de barras
  descripcion_articulo: '',    // vacío = el backend usa el texto por defecto
};

type FormState = typeof FORM_VACIO;

type ErrorApi = { message?: string; errors?: Record<string, string[]> };

/** Primer error de validación del backend, o el mensaje general. */
function mensajeDeError(e: unknown, porDefecto = 'No se pudo guardar la extractora'): string {
  const err = (e ?? {}) as ErrorApi;
  const primero = err.errors ? Object.values(err.errors).flat()[0] : undefined;
  if (typeof primero === 'string') return primero;
  if (err.message?.toLowerCase().includes('nit')) return 'Ya existe una extractora con este NIT';
  return err.message ?? porDefecto;
}

export default function NuevaExtractora() {
  const navigate = useNavigate();
  const { id } = useParams<{ id?: string }>();
  const isEdit = Boolean(id);

  const [formData, setFormData] = useState<FormState>(FORM_VACIO);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);

  // Catálogo DANE — Departamentos (cacheado en backend) y municipios (encadenado).
  const [departamentos, setDepartamentos] = useState<DaneItem[]>([]);
  const [municipios, setMunicipios] = useState<DaneItem[]>([]);

  // Foto del sticker. `stickerUrl` es la que ya tiene guardada el backend;
  // `stickerFile` + `stickerPreview` son la selección pendiente de subir, y
  // `quitarSticker` pide borrar la guardada sin poner otra.
  const [stickerUrl, setStickerUrl] = useState<string | null>(null);
  const [stickerFile, setStickerFile] = useState<File | null>(null);
  const [stickerPreview, setStickerPreview] = useState<string | null>(null);
  const [quitarSticker, setQuitarSticker] = useState(false);
  /** URL del sticker que no cargó, por archivo borrado del servidor. */
  const [stickerRoto, setStickerRoto] = useState<string | null>(null);

  /** Precarga datos en modo edición. */
  useEffect(() => {
    if (!isEdit || !id) return;
    extractorasApi.ver(Number(id))
      .then((res) => {
        const e = res.data;
        setFormData({
          razon_social: e.razon_social ?? '',
          nit: e.nit ?? '',
          ubicacion: e.ubicacion ?? '',
          ciudad: e.ciudad ?? '',
          departamento_codigo: e.departamento_codigo ?? '',
          municipio_codigo: e.municipio_codigo ?? '',
          telefono: e.telefono ?? '',
          telefono_fijo: e.telefono_fijo ?? '',
          email: e.email ?? '',
          contacto_nombre: e.contacto_nombre ?? '',
          sticker_codigo: e.sticker_codigo ?? '',
          descripcion_articulo: e.descripcion_articulo ?? '',
        });
        setStickerUrl(e.sticker_url ?? null);
      })
      .catch((err: unknown) => {
        toast.error(mensajeDeError(err, 'No se pudo cargar la extractora'));
      })
      .finally(() => setLoading(false));
  }, [id, isEdit]);

  /** Lista de departamentos: una sola vez al montar. */
  useEffect(() => {
    getDepartamentos()
      .then((res) => setDepartamentos(res.data ?? []))
      .catch(() => { /* el select queda vacío pero el form sigue funcional */ });
  }, []);

  /** Lista de municipios encadenada al departamento seleccionado. */
  useEffect(() => {
    if (!formData.departamento_codigo) {
      setMunicipios([]);
      return;
    }
    getMunicipios(formData.departamento_codigo)
      .then((res) => setMunicipios(res.data ?? []))
      .catch(() => setMunicipios([]));
  }, [formData.departamento_codigo]);

  /** Libera la vista previa anterior al cambiarla y al salir de la pantalla. */
  useEffect(() => () => {
    if (stickerPreview) URL.revokeObjectURL(stickerPreview);
  }, [stickerPreview]);

  const handleChange = (field: keyof FormState, value: string) =>
    setFormData((prev) => ({ ...prev, [field]: value }));

  const elegirSticker = (file: File) => {
    const error = validarSticker(file);
    if (error) {
      toast.error(error);
      return;
    }
    setStickerFile(file);
    setStickerPreview(URL.createObjectURL(file));
    setQuitarSticker(false);
    setStickerRoto(null);
  };

  /** Descarta el archivo pendiente; sin él, marca la foto guardada para borrar. */
  const descartarSticker = () => {
    if (stickerFile) {
      setStickerFile(null);
      setStickerPreview(null);
      return;
    }
    if (stickerUrl) setQuitarSticker(true);
  };

  const mostrada = stickerPreview ?? (quitarSticker ? null : stickerUrl);
  const previsualizacion = mostrada && mostrada !== stickerRoto ? mostrada : null;

  const construirPayload = (): ExtractoraPayload => ({
    razon_social: formData.razon_social.trim(),
    nit: formData.nit.trim(),
    ubicacion: formData.ubicacion.trim(),
    ciudad: formData.ciudad.trim() || null,
    departamento_codigo: formData.departamento_codigo || null,
    municipio_codigo: formData.municipio_codigo || null,
    telefono: formData.telefono.trim() || null,
    telefono_fijo: formData.telefono_fijo.trim() || null,
    email: formData.email.trim() || null,
    contacto_nombre: formData.contacto_nombre.trim() || null,
    sticker_codigo: formData.sticker_codigo.trim() || null,
    descripcion_articulo: formData.descripcion_articulo.trim() || null,
    ...(stickerFile ? { sticker: stickerFile } : {}),
    ...(quitarSticker && !stickerFile ? { quitar_sticker: true } : {}),
  });

  const handleSave = async () => {
    if (!formData.razon_social.trim()) {
      toast.error('Ingresa el nombre de la extractora');
      return;
    }
    if (!formData.nit.trim()) {
      toast.error('Ingresa el NIT de la extractora');
      return;
    }
    if (!esCodigoStickerValido(formData.sticker_codigo)) {
      toast.error('El código del sticker no admite tildes ni ñ');
      return;
    }

    setSaving(true);
    try {
      const payload = construirPayload();
      if (isEdit && id) {
        await extractorasApi.editar(Number(id), payload);
        toast.success('Extractora actualizada');
      } else {
        await extractorasApi.crear(payload);
        toast.success('Extractora creada');
      }
      // El tab lee el listado desde `cached`, así que sin esto se vuelve a ver
      // lo de antes de guardar durante el resto del TTL.
      invalidate('config:extractoras');
      navigate('/configuracion?seccion=extractoras');
    } catch (e: unknown) {
      toast.error(mensajeDeError(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        backTo="/configuracion?seccion=extractoras"
        title={isEdit ? 'Editar extractora' : 'Nueva extractora'}
        description="Planta extractora de aceite de palma a la que despachas fruto."
      />

      <ConfigSection
        title="Datos de la empresa"
        description="Identificación y ubicación de la planta."
        contentClassName="grid grid-cols-1 gap-4 px-5 py-5 md:grid-cols-2"
      >
          <div className="space-y-2">
            <Label htmlFor="razon_social">
              Nombre de la Extractora <span className="text-destructive">*</span>
            </Label>
            <Input
              id="razon_social"
              placeholder="Extractora del Cauca S.A."
              value={formData.razon_social}
              onChange={(e) => handleChange('razon_social', e.target.value)}
              disabled={loading}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="nit">
              NIT <span className="text-destructive">*</span>
            </Label>
            <Input
              id="nit"
              placeholder="800.123.456-1"
              value={formData.nit}
              onChange={(e) => handleChange('nit', e.target.value)}
              disabled={loading}
            />
          </div>
          {/* Departamento + Ciudad: selects encadenados del catálogo DANE
              (mismo patrón que DatosEmpresaTab). Al cambiar de departamento
              se limpia el municipio para evitar combinaciones inválidas. */}
          <div className="space-y-2">
            <Label htmlFor="departamento_codigo">Departamento</Label>
            <Select
              value={formData.departamento_codigo}
              onValueChange={(codigo) => {
                setFormData((prev) => ({
                  ...prev,
                  departamento_codigo: codigo,
                  municipio_codigo: '',
                  ciudad: '',
                }));
              }}
              disabled={loading}
            >
              <SelectTrigger id="departamento_codigo">
                <SelectValue placeholder="Seleccionar departamento" />
              </SelectTrigger>
              <SelectContent>
                {[...departamentos].sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es', { sensitivity: 'base' })).map((d) => (
                  <SelectItem key={d.codigo} value={d.codigo}>{d.nombre}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="ciudad">Ciudad</Label>
            <Select
              value={formData.municipio_codigo}
              onValueChange={(codigo) => {
                const nombre = municipios.find((m) => m.codigo === codigo)?.nombre ?? '';
                setFormData((prev) => ({ ...prev, municipio_codigo: codigo, ciudad: nombre }));
              }}
              disabled={loading || !formData.departamento_codigo}
            >
              <SelectTrigger id="ciudad">
                <SelectValue placeholder={formData.departamento_codigo
                  ? 'Seleccionar municipio'
                  : 'Selecciona departamento primero'} />
              </SelectTrigger>
              <SelectContent>
                {[...municipios].sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es', { sensitivity: 'base' })).map((m) => (
                  <SelectItem key={m.codigo} value={m.codigo}>{m.nombre}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="ubicacion">Dirección</Label>
            <Input
              id="ubicacion"
              placeholder="Cra 10 # 20-30"
              value={formData.ubicacion}
              onChange={(e) => handleChange('ubicacion', e.target.value)}
              disabled={loading}
            />
          </div>
      </ConfigSection>

      {/* Información de Contacto */}
      <ConfigSection
        title="Contacto"
        description="Persona y medios para coordinar los despachos."
        contentClassName="grid grid-cols-1 gap-4 px-5 py-5 md:grid-cols-2"
      >
          <div className="space-y-2">
            <Label htmlFor="contacto_nombre">Nombre de Contacto</Label>
            <Input
              id="contacto_nombre"
              placeholder="Juan Pérez"
              value={formData.contacto_nombre}
              onChange={(e) => handleChange('contacto_nombre', e.target.value)}
              disabled={loading}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="telefono">Celular</Label>
            <Input
              id="telefono"
              placeholder="+57 300 111 2222"
              value={formData.telefono}
              onChange={(e) => handleChange('telefono', e.target.value)}
              disabled={loading}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="telefono_fijo">Teléfono fijo</Label>
            <Input
              id="telefono_fijo"
              placeholder="+57 2 123 4567"
              value={formData.telefono_fijo}
              onChange={(e) => handleChange('telefono_fijo', e.target.value)}
              disabled={loading}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Correo electrónico</Label>
            <Input
              id="email"
              type="email"
              placeholder="extractora@cauca.com"
              value={formData.email}
              onChange={(e) => handleChange('email', e.target.value)}
              disabled={loading}
            />
          </div>
      </ConfigSection>

      {/* Remisión: lo que esta extractora imprime en la remisión del viaje. */}
      <ConfigSection
        title="Remisión"
        description="Sticker de proveedor y descripción que esta extractora exige en la remisión."
        contentClassName="space-y-5 px-5 py-5"
      >
        <CampoStickerRemision
          previsualizacion={previsualizacion}
          nombreArchivo={stickerFile?.name}
          marcadaParaQuitar={quitarSticker}
          disabled={loading}
          onElegir={elegirSticker}
          onDescartar={descartarSticker}
          onRota={() => setStickerRoto(mostrada)}
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="sticker_codigo">Código del sticker</Label>
            <Input
              id="sticker_codigo"
              placeholder="5561151;0047;1"
              maxLength={CODIGO_MAX_LARGO}
              value={formData.sticker_codigo}
              onChange={(e) => handleChange('sticker_codigo', e.target.value)}
              disabled={loading}
            />
            <p className="text-xs text-muted-foreground">
              El número impreso debajo del código de barras. Sin tildes ni ñ.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="descripcion_articulo">Descripción del artículo</Label>
            <Input
              id="descripcion_articulo"
              placeholder={DESCRIPCION_ARTICULO_DEFAULT}
              maxLength={DESCRIPCION_MAX_LARGO}
              value={formData.descripcion_articulo}
              onChange={(e) => handleChange('descripcion_articulo', e.target.value)}
              disabled={loading}
            />
            <p className="text-xs text-muted-foreground">
              Primera línea de la descripción. En blanco se imprime el texto por defecto.
            </p>
          </div>
        </div>
      </ConfigSection>

      <div className="barra-acciones flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={() => navigate('/configuracion?seccion=extractoras')} disabled={saving}>
          Cancelar
        </Button>
        <Button onClick={handleSave} disabled={saving || loading}>
          <Save strokeWidth={2} />
          {saving ? 'Guardando…' : 'Guardar'}
        </Button>
      </div>
    </div>
  );
}
