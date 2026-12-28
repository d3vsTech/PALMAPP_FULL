import { useEffect, useState, useSyncExternalStore } from 'react';

// Estado de presentación del shell, compartido entre menú, barra superior y barra inferior.
// Solo afecta la vista; no toca datos ni rutas.

const KEY_COLAPSADO = 'palmapp:menu-colapsado';
const EVT_COLAPSADO = 'palmapp:menu-colapsado';
export const EVT_ABRIR_MENU = 'palmapp:abrir-menu';
export const EVT_ABRIR_BUSCADOR = 'palmapp:abrir-buscador';

function leerColapsado() {
  try {
    return localStorage.getItem(KEY_COLAPSADO) === '1';
  } catch {
    return false;
  }
}

/** Menú lateral en modo íconos. Se recuerda por navegador. */
export function useMenuColapsado(): [boolean, (v: boolean) => void] {
  const [colapsado, setColapsado] = useState(leerColapsado);
  useEffect(() => {
    const on = () => setColapsado(leerColapsado());
    window.addEventListener(EVT_COLAPSADO, on);
    return () => window.removeEventListener(EVT_COLAPSADO, on);
  }, []);
  const set = (v: boolean) => {
    try {
      localStorage.setItem(KEY_COLAPSADO, v ? '1' : '0');
    } catch {
      /* sin almacenamiento: solo esta sesión */
    }
    setColapsado(v);
    window.dispatchEvent(new Event(EVT_COLAPSADO));
  };
  return [colapsado, set];
}

/** Escucha un evento del shell (abrir menú móvil, abrir buscador). */
export function useEventoShell(nombre: string, handler: () => void) {
  useEffect(() => {
    window.addEventListener(nombre, handler);
    return () => window.removeEventListener(nombre, handler);
  }, [nombre, handler]);
}

// Destino del botón de volver de la barra superior. Lo fija el encabezado de
// cada pantalla. Lleva `state` porque a una pantalla se puede llegar desde dos
// lados: ajustes de cosecha vuelve al listado de viajes o al wizard de nómina,
// y el wizard necesita el `from` para restaurar el paso.
const EVT_VOLVER = 'palmapp:volver';

export interface DestinoVolver {
  /** Ruta a la que navega la flecha. */
  to: string;
  /** `location.state` que recibe la pantalla destino. */
  state?: unknown;
}

let destinoVolver: DestinoVolver | null = null;

export function fijarVolver(destino: string | DestinoVolver | null) {
  destinoVolver = typeof destino === 'string' ? { to: destino } : destino;
  window.dispatchEvent(new Event(EVT_VOLVER));
}

export function useDestinoVolver() {
  return useSyncExternalStore(
    (avisar) => {
      window.addEventListener(EVT_VOLVER, avisar);
      return () => window.removeEventListener(EVT_VOLVER, avisar);
    },
    () => destinoVolver
  );
}

// Ruta de la que viene el usuario, para que la flecha lo devuelva ahí y no a
// un destino fijo. Una misma pantalla se abre desde varios lados: ajustes de
// cosecha se abre desde Viajes, desde el panel de inicio y desde la nómina.
let rutaActual: string | null = null;
let rutaAnterior: string | null = null;

/** La llama la barra superior en cada cambio de ruta, antes de pintar. */
export function registrarRuta(pathname: string) {
  if (pathname === rutaActual) return;
  rutaAnterior = rutaActual;
  rutaActual = pathname;
}

/** Ruta anterior dentro de la app, o `null` si esta es la primera. */
export const leerRutaAnterior = () => rutaAnterior;

/** Formularios y asistentes: en celular ocultan el menú inferior y fijan sus botones abajo (.barra-acciones). */
export const esPantallaFormulario = (ruta: string) =>
  /\/(nuev[oa]|editar)(\/|-|$)|\/conteo$|^\/operaciones\/planilla\//.test(ruta);

// Las alertas del análisis cambian en tres momentos: al regenerarlo, al
// resolver una y al descartarla. La campanita vive en la barra superior y
// quien las toca está en el panel de inicio, así que se avisa por evento.
export const EVT_ALERTAS_CAMBIARON = 'palmapp:alertas-cambiaron';

export const avisarAlertasCambiaron = () =>
  window.dispatchEvent(new Event(EVT_ALERTAS_CAMBIARON));

// El panel de inicio ofrece ir a las alertas sin obligar a cazar la campanita.
export const EVT_ABRIR_ALERTAS = 'palmapp:abrir-alertas';

export const abrirAlertas = () => window.dispatchEvent(new Event(EVT_ABRIR_ALERTAS));

export const abrirMenuMovil = () => window.dispatchEvent(new Event(EVT_ABRIR_MENU));
export const abrirBuscador = () => window.dispatchEvent(new Event(EVT_ABRIR_BUSCADOR));
