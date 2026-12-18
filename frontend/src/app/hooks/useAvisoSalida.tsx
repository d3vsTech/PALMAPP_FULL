import { useCallback, useEffect, useRef } from 'react';
import { useBlocker } from 'react-router';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../components/ui/alert-dialog';

/**
 * Avisa antes de salir de un formulario con cambios sin guardar.
 *
 * Auditoría UX 2026-11-28: solo la planilla protegía lo escrito. En el
 * asistente de colaborador (6 pasos) un toque en el menú o en la barra
 * inferior borraba todo sin preguntar.
 *
 * - Navegación dentro de la app: diálogo propio (react-router `useBlocker`).
 * - Recargar o cerrar la pestaña: aviso nativo del navegador.
 * - `permitirSalida()` se llama justo antes de navegar tras guardar, para que
 *   el aviso no salte en la salida legítima.
 */
export function useAvisoSalida(sucio: boolean) {
  const omitir = useRef(false);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      sucio && !omitir.current && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (!sucio) return;
    const alSalir = (e: BeforeUnloadEvent) => {
      if (omitir.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', alSalir);
    return () => window.removeEventListener('beforeunload', alSalir);
  }, [sucio]);

  const permitirSalida = useCallback(() => { omitir.current = true; }, []);

  /**
   * Continuar con la salida.
   *
   * `omitir` se marca ANTES de `proceed()` a propósito. Al cerrarse el
   * diálogo, Radix dispara `onOpenChange` en el mismo tick con el estado
   * anterior y el bloqueo se reiniciaba; en una vuelta atrás del navegador
   * (`navigate(-1)`) react-router reencola el POP y vuelve a consultar la
   * condición, que sin esta marca frenaba otra vez y dejaba el botón sin
   * efecto aparente.
   */
  const salirSinGuardar = () => {
    if (blocker.state !== 'blocked') return;
    omitir.current = true;
    blocker.proceed();
  };

  const seguirEditando = () => {
    if (blocker.state === 'blocked') blocker.reset();
  };

  const dialogo = (
    <AlertDialog
      open={blocker.state === 'blocked'}
      onOpenChange={(abierto) => {
        if (!abierto && !omitir.current && blocker.state === 'blocked') blocker.reset();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Salir sin guardar?</AlertDialogTitle>
          <AlertDialogDescription>
            Lo que escribiste en este formulario todavía no se ha guardado y se perderá.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={seguirEditando}>
            Seguir editando
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={salirSinGuardar}
            className="bg-destructive text-white hover:bg-destructive/90"
          >
            Salir sin guardar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { permitirSalida, dialogoSalida: dialogo };
}
