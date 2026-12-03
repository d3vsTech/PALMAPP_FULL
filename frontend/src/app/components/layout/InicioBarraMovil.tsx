/**
 * Inicio de la barra superior: botón de volver o logo, y el título del módulo.
 *
 * En una pantalla principal no hay a dónde volver, así que va el logo y el
 * título aparece solo al desplazarse, cuando el título grande ya salió de
 * vista. En una pantalla de detalle manda la flecha.
 *
 * La flecha va aquí y no en el encabezado de la página porque esta barra está
 * pegada arriba: se vuelve sin tener que subir el scroll. El título grande
 * solo se ve en celular, que en escritorio la barra ya trae la ruta.
 */
import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { PalmappLogo } from '../common/PalmappLogo';
import {
  esPantallaFormulario, leerRutaAnterior, registrarRuta, useDestinoVolver,
} from './shellState';
import { cn } from '../lib/utils';

interface InicioBarraMovilProps {
  /** Nombre del módulo. Solo en celular, y en las principales al desplazarse. */
  titulo?: ReactNode;
  /** Segmentos de la ruta en una pantalla principal: 1 en la finca (/viajes), 2 en los portales (/proveedor/pedidos). */
  nivelRaiz?: number;
}

export default function InicioBarraMovil({ titulo, nivelRaiz = 1 }: InicioBarraMovilProps) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const destino = useDestinoVolver();
  const ref = useRef<HTMLSpanElement>(null);
  const [pasoTitulo, setPasoTitulo] = useState(false);

  const segmentos = pathname.split('/').filter(Boolean);
  const puedeVolver = Boolean(destino) || segmentos.length > nivelRaiz;

  useEffect(() => {
    const scroller = ref.current?.closest('main');
    if (!scroller) return;
    const alMover = () => setPasoTitulo(scroller.scrollTop > 56);
    alMover();
    scroller.addEventListener('scroll', alMover, { passive: true });
    return () => scroller.removeEventListener('scroll', alMover);
  }, []);

  // Antes de pintar: la barra y el menú deducen de aquí en qué módulo está
  // parado el usuario, y con el efecto normal la primera pintura va atrasada.
  useLayoutEffect(() => {
    registrarRuta(pathname);
  }, [pathname]);

  /**
   * Hay historial propio de la app. React Router numera sus entradas desde
   * cero, así que pasado el cero la de atrás es siempre una pantalla de la
   * app, nunca el sitio del que venía la pestaña.
   */
  const hayHistorial = () => (window.history.state?.idx ?? 0) > 0;

  /**
   * Volver donde el usuario estaba, no a un destino fijo.
   *
   * Un destino con `state` manda: la pantalla pidió devolver contexto, como el
   * wizard de nómina, que sin él vuelve a arrancar en el paso 1. Si no, se
   * retrocede por el historial, salvo que atrás quede un formulario: de un
   * guardado no se vuelve al formulario que lo creó.
   *
   * La ruta anterior solo se consulta para eso último. Mandar sobre ella haría
   * que una recarga de la pantalla, que la borra, devolviera al destino fijo
   * aunque el historial siga completo.
   */
  const volver = () => {
    if (destino?.state) return navigate(destino.to, { state: destino.state });
    const previa = leerRutaAnterior();
    const atrasHayFormulario = Boolean(previa && esPantallaFormulario(previa));
    if (!atrasHayFormulario && hayHistorial()) return navigate(-1);
    if (destino) return navigate(destino.to);
    navigate(`/${segmentos.slice(0, nivelRaiz).join('/')}`);
  };

  return (
    <>
      {puedeVolver && (
        <button
          type="button"
          onClick={volver}
          aria-label="Volver"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-foreground transition-colors active:bg-muted md:h-9 md:w-9 md:hover:bg-muted"
        >
          <ArrowLeft className="h-5 w-5" strokeWidth={2} />
        </button>
      )}
      <PalmappLogo
        variant="isotipo"
        className={cn('h-7 w-auto lg:hidden', puedeVolver ? 'hidden' : 'ml-2 mr-1.5 md:m-0')}
        alt=""
      />
      {titulo && (
        <span
          ref={ref}
          className={cn(
            // En celulares angostos el título baja a una segunda línea en vez
            // de cortarse con puntos suspensivos.
            'line-clamp-2 min-w-0 text-[17px] font-semibold leading-tight text-foreground transition-opacity duration-150 md:hidden',
            !puedeVolver && !pasoTitulo && 'opacity-0',
          )}
        >
          {titulo}
        </span>
      )}
    </>
  );
}
