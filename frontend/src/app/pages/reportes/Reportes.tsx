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
import { Input } from '../../components/ui/input';
import PageHeader from '../../components/common/PageHeader';
import EmptyState from '../../components/common/EmptyState';
import { useAuth } from '../../contexts/AuthContext';
import { REPORTES, nombreArchivo, rangoDePeriodo } from '../../lib/reportes/fuentes';
import type { Reporte } from '../../lib/reportes/tipos';
import { descargarExcel, guardarArchivo, type Encabezado } from '../../lib/reportes/excel';
import {
  reportesApi,
  filtrosDe,
  valoresPorDefecto,
  type FiltroReporte,
  type ReporteDisponible,
} from '../../../api/reportes';
import { mensajeDeError } from '../../../api/errores';

/**
 * Reportes — descarga en Excel lo que cada módulo ya muestra en pantalla.
 *
 * Los datos salen de la misma API que las pantallas, así que lo descargado y
 * lo visto no se separan. Cada tarjeta exige el permiso de su módulo: quien no
 * puede ver nóminas tampoco ve la tarjeta de Pagos, en vez de toparse con un
 * 403 al pulsar Descargar.
 *
 * El archivo viene de dos sitios (API_REPORTES.md). Las secciones que el
 * backend ya entregó las dice `GET reportes/resumen`, y de ahí sale el Excel
 * hecho, con sus columnas completas. Las demás las arma el navegador con los
 * endpoints de cada módulo, igual que antes de que ese endpoint existiera. Así
 * no se pierde ninguna tarjeta mientras el backend avanza por etapas, y cada
 * sección se pasa al archivo del servidor en cuanto el resumen la nombra.
 */

/** La tarjeta falsa del botón de arriba: descarga todas las secciones juntas. */
const TODO = 'todo';

const filtroInicial = (reportes: Reporte[]) =>
  Object.fromEntries(reportes.map((r) => [r.id, r.filtro?.opciones[0].valor ?? '']));

/** El nombre del filtro en palabras, para el selector y su etiqueta accesible. */
const ETIQUETA_PARAM: Record<string, string> = {
  estado: 'Estado',
  periodo: 'Período',
  fecha_desde: 'Desde',
  fecha_hasta: 'Hasta',
};

const etiquetaParam = (parametro: string) =>
  ETIQUETA_PARAM[parametro] ?? parametro.replace(/_/g, ' ');

/** Los parámetros que exige la opción elegida y todavía están vacíos. */
function paramsQueFaltan(filtros: FiltroReporte[], valores: Record<string, string>) {
  const pedidos = filtros.flatMap((f) => {
    const elegida = f.opciones.find((o) => o.valor === valores[f.parametro]);
    return elegida?.requiere ?? [];
  });
  return pedidos.filter((p) => !valores[p]);
}

/**
 * Por qué todavía no se puede descargar, o `null` si se puede.
 *
 * El backend responde 422 ante un rango incompleto o invertido, así que se
 * atajan aquí: cuesta menos decirlo en la tarjeta que mandar la petición.
 */
function motivoBloqueo(
  filtros: FiltroReporte[],
  valores: Record<string, string>,
): string | null {
  if (paramsQueFaltan(filtros, valores).length > 0) return 'Elija las dos fechas.';
  const desde = valores.fecha_desde;
  const hasta = valores.fecha_hasta;
  if (desde && hasta && desde > hasta) return 'La fecha inicial va después de la final.';
  return null;
}

export default function Reportes() {
  const { user, hasPermiso } = useAuth();

  const disponibles = useMemo(
    () => REPORTES.filter((r) => !r.permiso || hasPermiso(r.permiso)),
    [hasPermiso],
  );

  const [filtros, setFiltros] = useState<Record<string, string>>(() => filtroInicial(disponibles));
  const [descargando, setDescargando] = useState<string | null>(null);
  /** Las secciones con descarga en el servidor, por `clave`. */
  const [servidor, setServidor] = useState<Record<string, ReporteDisponible>>({});

  /** Los filtros del backend, por sección y por parámetro de query. */
  const [params, setParams] = useState<Record<string, Record<string, string>>>({});

  useEffect(() => {
    let vivo = true;
    reportesApi
      .resumen()
      .then((res) => {
        if (!vivo) return;
        const secciones = res.data?.reportes ?? [];
        setServidor(Object.fromEntries(secciones.map((r) => [r.clave, r])));
        setParams(Object.fromEntries(secciones.map((r) => [r.clave, valoresPorDefecto(r)])));
      })
      // Sin resumen no hay nada que avisar: todas las tarjetas siguen
      // funcionando armando el Excel en el navegador.
      .catch(() => { if (vivo) setServidor({}); });
    return () => { vivo = false; };
  }, []);

  const cambiarParam = (clave: string, parametro: string, valor: string) =>
    setParams((p) => ({ ...p, [clave]: { ...p[clave], [parametro]: valor } }));

  /**
   * Lo elegido en la tarjeta. Cuando la sección la sirve el backend manda su
   * selector, que es el que el usuario ve; si no, el del reporte local. Los
   * valores de los dos son los mismos, así que "Descargar todo" y el
   * encabezado del Excel dicen lo mismo que la pantalla.
   */
  const filtroDe = (r: Reporte) => {
    const s = servidor[r.id];
    const principal = s?.disponible ? filtrosDe(s)[0] : undefined;
    if (principal) return params[r.id]?.[principal.parametro] ?? principal.por_defecto;
    return filtros[r.id] ?? r.filtro?.opciones[0].valor ?? '';
  };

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

  /**
   * ¿Esta tarjeta la descarga el backend?
   *
   * Solo si el resumen la trae y el usuario tiene el permiso del módulo. Lo
   * demás se arma en el navegador, que es lo que mantiene vivas las tarjetas
   * de las etapas que el backend todavía no entregó.
   */
  const enElServidor = (id: string): ReporteDisponible | null => {
    const s = servidor[id];
    return s?.disponible ? s : null;
  };

  /**
   * ¿Hay ZIP para "Descargar todo"? Basta con que el resumen traiga una
   * sección disponible: el archivo lleva solo las que el usuario pueda ver.
   */
  const hayServidor = Object.values(servidor).some((s) => s.disponible);

  /** El Excel ya hecho que manda el backend (API_REPORTES §2 a §9). */
  const descargarDelServidor = async (
    s: ReporteDisponible,
    parametros: Record<string, string>,
    titulo: string,
  ) => {
    const { blob, filename } = await reportesApi.descargar(s.ruta, parametros);
    const nombre = filename ?? nombreArchivo(titulo);
    guardarArchivo(blob, nombre);
    return nombre;
  };

  /** El ZIP con un Excel por sección permitida (API_REPORTES §10). */
  const descargarTodoDelServidor = async () => {
    const { blob, filename } = await reportesApi.descargarTodo();
    const nombre = filename ?? 'Reportes.zip';
    guardarArchivo(blob, nombre);
    return nombre;
  };

  /** El Excel que arma el navegador leyendo la API de cada módulo. */
  const descargarLocal = async (reportes: Reporte[], titulo: string) => {
    // En serie y no en paralelo: "Descargar todo" son nueve módulos, y
    // dispararlos a la vez satura al backend justo cuando alguien liquida.
    const hojas: { hoja: Awaited<ReturnType<Reporte['hojas']>>[number]; encabezado: Encabezado }[] = [];
    for (const r of reportes) {
      const suyas = await r.hojas(filtroDe(r), null, params[r.id]);
      hojas.push(...suyas.map((hoja) => ({ hoja, encabezado: encabezado(r, hoja.nombre) })));
    }
    const nombre = nombreArchivo(titulo);
    await descargarExcel(hojas, nombre);
    return nombre;
  };

  /** De dónde sale el archivo: del backend si ya sirve esa sección, o del navegador. */
  const archivoDe = (id: string, reportes: Reporte[], titulo: string) => {
    if (id === TODO) {
      return hayServidor ? descargarTodoDelServidor() : descargarLocal(reportes, titulo);
    }
    const s = enElServidor(id);
    return s ? descargarDelServidor(s, params[id] ?? {}, titulo) : descargarLocal(reportes, titulo);
  };

  const descargar = async (id: string, reportes: Reporte[], titulo: string) => {
    setDescargando(id);
    // El ZIP se arma entero en la misma petición, así que en una finca con
    // años de historia tarda varios segundos: mejor decirlo mientras pasa.
    const zip = id === TODO && hayServidor;
    const aviso = zip
      ? toast.loading('Preparando la descarga', {
          description: 'El servidor arma un Excel por cada sección.',
        })
      : undefined;
    try {
      const nombre = await archivoDe(id, reportes, titulo);
      toast.success(zip ? 'Reportes descargados' : 'Excel descargado', {
        id: aviso,
        description: nombre,
      });
    } catch (e: unknown) {
      toast.error(zip ? 'No se pudo preparar la descarga' : 'No se pudo crear el Excel', {
        id: aviso,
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
              onClick={() => descargar(TODO, disponibles, 'Todos los reportes')}
              disabled={descargando !== null}
            >
              {descargando === TODO ? (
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
              servidor={servidor[r.id]}
              params={params[r.id] ?? {}}
              onParam={(parametro, valor) => cambiarParam(r.id, parametro, valor)}
              descargando={descargando}
              onDescargar={() => descargar(r.id, [r], r.nombre)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Un selector del backend, con los campos de fecha que pida su opción. */
function SelectorFiltro({
  filtro,
  valores,
  onParam,
  nombre,
}: {
  filtro: FiltroReporte;
  valores: Record<string, string>;
  onParam: (parametro: string, valor: string) => void;
  nombre: string;
}) {
  const valor = valores[filtro.parametro] ?? filtro.por_defecto;
  const extras = filtro.opciones.find((o) => o.valor === valor)?.requiere ?? [];

  return (
    <div className="space-y-3">
      <Select value={valor} onValueChange={(v) => onParam(filtro.parametro, v)}>
        <SelectTrigger
          className="w-full"
          aria-label={`${etiquetaParam(filtro.parametro)} de ${nombre}`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {filtro.opciones.map((o) => (
            <SelectItem key={o.valor} value={o.valor}>
              {o.etiqueta}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {extras.map((p) => (
        <div key={p} className="flex items-center gap-2">
          <span className="w-14 shrink-0 text-[13px] text-muted-foreground">
            {etiquetaParam(p)}
          </span>
          <Input
            type="date"
            value={valores[p] ?? ''}
            onChange={(e) => onParam(p, e.target.value)}
            aria-label={`${etiquetaParam(p)} de ${nombre}`}
          />
        </div>
      ))}
    </div>
  );
}

/**
 * Una tarjeta. El conteo se pide al montar y cada vez que cambia el filtro:
 * es lo que dice si vale la pena descargar antes de esperar el archivo.
 *
 * Cuando la sección la sirve el backend los selectores son los suyos, pero el
 * conteo se sigue haciendo contra la API del módulo: el `total` del resumen no
 * cambia con el filtro, y una tarjeta que dice lo mismo con cualquier opción
 * elegida se lee como un error. Los valores de los dos mundos son los mismos,
 * así que `contar` entiende lo que mande el selector del servidor.
 */
function TarjetaReporte({
  reporte,
  filtro,
  onFiltro,
  servidor,
  params,
  onParam,
  descargando,
  onDescargar,
}: {
  reporte: Reporte;
  filtro: string;
  onFiltro: (valor: string) => void;
  servidor?: ReporteDisponible;
  params: Record<string, string>;
  onParam: (parametro: string, valor: string) => void;
  descargando: string | null;
  onDescargar: () => void;
}) {
  const [total, setTotal] = useState<number | null>(null);
  const [fallo, setFallo] = useState(false);
  const Icono = reporte.icono;
  const delServidor = servidor?.disponible ? servidor : undefined;
  const filtrosServidor = delServidor ? filtrosDe(delServidor) : [];
  const bloqueo = delServidor ? motivoBloqueo(filtrosServidor, params) : null;

  // El selector principal es el que cuenta. Cuando hay un segundo filtro de
  // período, su rango va aparte: así el número de la tarjeta responde a los
  // dos selectores y no solo al primero.
  const principal = filtrosServidor[0];
  const valor = principal ? (params[principal.parametro] ?? principal.por_defecto) : filtro;
  const periodo = filtrosServidor.length > 1 ? (params.periodo ?? '') : '';
  const rango = [periodo, params.fecha_desde ?? '', params.fecha_hasta ?? ''].join('|');
  // Estable entre renders: `params` es un objeto nuevo cada vez y colgaría
  // el efecto del conteo en un bucle.
  const clave = JSON.stringify(params);
  const delBackend = useMemo(() => JSON.parse(clave) as Record<string, string>, [clave]);

  const contar = useCallback(() => {
    // Con el rango a medias no hay nada que contar: contaría todo y mentiría.
    if (bloqueo) return;
    const [p, desde, hasta] = rango.split('|');
    const fechas = desde && hasta ? { desde, hasta } : null;
    let vivo = true;
    setTotal(null);
    setFallo(false);
    reporte
      .contar(valor, p ? rangoDePeriodo(p, fechas) : fechas, delBackend)
      .then((n) => { if (vivo) setTotal(n); })
      .catch(() => { if (vivo) setFallo(true); });
    return () => { vivo = false; };
  }, [reporte, valor, rango, bloqueo, delBackend]);

  useEffect(contar, [contar]);

  const [uno, varios] = reporte.unidad;
  const conteo = bloqueo
    ? 'Sin contar'
    : fallo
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
        {filtrosServidor.length > 0 ? (
          filtrosServidor.map((f) => (
            <SelectorFiltro
              key={f.parametro}
              filtro={f}
              valores={params}
              onParam={onParam}
              nombre={reporte.nombre}
            />
          ))
        ) : reporte.filtro ? (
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
        {bloqueo && <p className="text-[13px] text-destructive">{bloqueo}</p>}
        <Button
          variant="outline"
          className="w-full"
          onClick={onDescargar}
          disabled={descargando !== null || bloqueo !== null}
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
