import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '../ui/button';

interface ErrorStateProps {
  /** Qué no se pudo cargar, en una frase: "No se pudieron cargar los colaboradores". */
  title: string;
  /** Mensaje del servidor o una explicación corta. */
  description?: string | null;
  onRetry?: () => void;
}

/**
 * Estado de error dentro de la tarjeta de una lista.
 *
 * Auditoría UX 2026-11-28: cuando una lista fallaba, la notificación se iba
 * y la tabla quedaba igual que vacía ("No se encontraron colaboradores"): se
 * leía como que no había datos. Este estado dice que falló y deja reintentar.
 */
export default function ErrorState({ title, description, onRetry }: ErrorStateProps) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-3 px-4 py-14 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertTriangle className="h-5 w-5" />
      </span>
      <div className="space-y-1">
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="max-w-md text-sm text-muted-foreground">
          {description || 'Revisa tu conexión e inténtalo de nuevo.'}
        </p>
      </div>
      {onRetry && (
        <Button variant="outline" onClick={onRetry}>
          <RefreshCw className="h-4 w-4" />
          Reintentar
        </Button>
      )}
    </div>
  );
}
