import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Download, FileSpreadsheet, Loader2 } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import PageHeader from '../../components/common/PageHeader';
import EmptyState from '../../components/common/EmptyState';
import { useAuth } from '../../contexts/AuthContext';
import { REPORTES, nombreArchivo } from '../../lib/reportes/fuentes';
import type { Reporte } from '../../lib/reportes/tipos';
import { descargarExcel, type Encabezado } from '../../lib/reportes/excel';
import { mensajeDeError } from '../../../api/errores';

/**
 * Reportes — descarga en Excel lo que cada módulo ya muestra en pantalla.
 *
 * Los datos salen de la misma API que las pantallas, así que lo descargado y
 * lo visto no se separan. Cada tarjeta exige el permiso de su módulo: quien no
 * puede ver nóminas tampoco ve la tarjeta de Pagos, en vez de toparse con un
 * 403 al pulsar Descargar.
 */

const filtroInicial = (reportes: Reporte[]) =>
  Object.fromEntries(reportes.map((r) => [r.id, r.filtro?.opciones[0].valor ?? '']));

export default function Reportes() {
  const { user, hasPermiso } = useAuth();

  const disponibles = useMemo(
    () => REPORTES.filter((r) => !r.permiso || hasPermiso(r.permiso)),
    [hasPermiso],
  );

  const [filtros, setFiltros] = useState<Record<string, string>>(() => filtroInicial(disponibles));
  const [descargando, setDescargando] = useState<string | null>(null);

  /** Lo elegido, o la primera opción si la tarjeta apareció después. */
  const filtroDe = (r: Reporte) => filtros[r.id] ?? r.filtro?.opciones[0].valor ?? '';

  const finca = [user?.fincaActual?.nombre, user?.fincaActual?.razon_social]
    .filter(Boolean)
    .join(' · ');

  const encabezado = (r: Reporte, hoja: string): Encabezado => {
    const opcion = r.filtro?.opciones.find((o) => o.valor === filtroDe(r));
    return {
      titulo: hoja === r.nombre ? `PalmApp · ${r.nombre}` : `PalmApp · ${r.nombre} · ${hoja}`,
      finca,
      filtro: r.filtro && opcion ? `${r.filtro.etiqueta}: ${opcion.etiqueta}` : undefined,
    };
  };

  const descargar = async (id: string, reportes: Reporte[], titulo: string) => {
    setDescargando(id);
    try {
      // En serie y no en paralelo: "Descargar todo" son nueve módulos, y
      // dispararlos a la vez satura al backend justo cuando alguien liquida.
      const hojas: { hoja: Awaited<ReturnType<Reporte['hojas']>>[number]; encabezado: Encabezado }[] = [];
      for (const r of reportes) {
        const suyas = await r.hojas(filtroDe(r));
        hojas.push(...suyas.map((hoja) => ({ hoja, encabezado: encabezado(r, hoja.nombre) })));
      }
      await descargarExcel(hojas, nombreArchivo(titulo));
      toast.success('Excel descargado', { description: nombreArchivo(titulo) });
    } catch (e: unknown) {
      toast.error('No se pudo crear el Excel', {
        description: mensajeDeError(e, 'Inténtelo de nuevo en un momento.'),
      });
    } finally {
      setDescargando(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Herramientas"
        title="Reportes"
        description="Descarga en Excel la información de tu finca."
        actions={
          disponibles.length > 0 && (
            <Button
              onClick={() => descargar('todo', disponibles, 'Todos los reportes')}
              disabled={descargando !== null}
            >
              {descargando === 'todo' ? (
                <Loader2 className="animate-spin" strokeWidth={2} />
              ) : (
                <FileSpreadsheet strokeWidth={2} />
              )}
              Descargar todo
            </Button>
          )
        }
      />

      {disponibles.length === 0 ? (
        <EmptyState
          title="No hay reportes disponibles"
          description="Los reportes salen de los módulos a los que tenga acceso. Pida los permisos que necesite al administrador de la finca."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 md:gap-4 xl:grid-cols-3">
          {disponibles.map((r) => (
            <TarjetaReporte
              key={r.id}
              reporte={r}
              filtro={filtros[r.id] ?? r.filtro?.opciones[0].valor ?? ''}
              onFiltro={(v) => setFiltros((f) => ({ ...f, [r.id]: v }))}
              descargando={descargando}
              onDescargar={() => descargar(r.id, [r], r.nombre)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Una tarjeta. El conteo se pide al montar y cada vez que cambia el filtro:
 * es lo que dice si vale la pena descargar antes de esperar el archivo.
 */
function TarjetaReporte({
  reporte,
  filtro,
  onFiltro,
  descargando,
  onDescargar,
}: {
  reporte: Reporte;
  filtro: string;
  onFiltro: (valor: string) => void;
  descargando: string | null;
  onDescargar: () => void;
}) {
  const [total, setTotal] = useState<number | null>(null);
  const [fallo, setFallo] = useState(false);
  const Icono = reporte.icono;

  const contar = useCallback(() => {
    let vivo = true;
    setTotal(null);
    setFallo(false);
    reporte
      .contar(filtro)
      .then((n) => { if (vivo) setTotal(n); })
      .catch(() => { if (vivo) setFallo(true); });
    return () => { vivo = false; };
  }, [reporte, filtro]);

  useEffect(contar, [contar]);

  const [uno, varios] = reporte.unidad;
  const conteo = fallo
    ? 'No se pudo contar'
    : total === null
      ? 'Contando…'
      : `${total.toLocaleString('es-CO')} ${total === 1 ? uno : varios}`;

  return (
    <Card className="gap-0 p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <Icono className="h-5 w-5" strokeWidth={2} />
        </span>
        <div className="min-w-0">
          <h3 className="break-words">{reporte.nombre}</h3>
          <p className="text-[13px] text-muted-foreground">{conteo}</p>
        </div>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">{reporte.descripcion}</p>

      <div className="mt-auto space-y-3 pt-4">
        {reporte.filtro ? (
          <Select value={filtro} onValueChange={onFiltro}>
            <SelectTrigger
              className="w-full"
              aria-label={`${reporte.filtro.etiqueta} de ${reporte.nombre}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {reporte.filtro.opciones.map((o) => (
                <SelectItem key={o.valor} value={o.valor}>
                  {o.etiqueta}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <p className="flex h-10 items-center text-[13px] text-muted-foreground">
            Incluye toda la plantación.
          </p>
        )}
        <Button
          variant="outline"
          className="w-full"
          onClick={onDescargar}
          disabled={descargando !== null}
        >
          {descargando === reporte.id ? (
            <Loader2 className="animate-spin" strokeWidth={2} />
          ) : (
            <Download strokeWidth={2} />
          )}
          Descargar Excel
        </Button>
      </div>
    </Card>
  );
}
