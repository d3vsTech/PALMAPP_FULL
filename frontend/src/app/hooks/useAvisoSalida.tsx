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

  const dialogo = (
    <AlertDialog
      open={blocker.state === 'blocked'}
      onOpenChange={(abierto) => { if (!abierto && blocker.state === 'blocked') blocker.reset(); }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Salir sin guardar?</AlertDialogTitle>
          <AlertDialogDescription>
            Lo que escribiste en este formulario todavía no se ha guardado y se perderá.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => blocker.state === 'blocked' && blocker.reset()}>
            Seguir editando
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={() => blocker.state === 'blocked' && blocker.proceed()}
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
