import { ChevronsLeft, ChevronsRight, MessageSquare, Plus, SquarePen, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Skeleton } from '../../components/ui/skeleton';
import { cn } from '../../components/lib/utils';
import type { ChatSession } from '../../../api/agroAgente';

/**
 * El panel de conversaciones del Agente IA.
 *
 * El backend ya guardaba una conversación por cada vez que alguien escribía,
 * pero la pantalla solo abría la primera que encontraba: todo lo anterior
 * quedaba grabado y fuera de alcance. Esta lista es la que lo devuelve.
 *
 * Visualmente sigue al menú de Configuración, que es el panel lateral que la
 * app ya tenía: fondo atenuado para separarlo del contenido, cabecera a la
 * misma altura que la del chat y el activo en verde suave.
 */

/** Lo que se lee en la lista. El backend no siempre pone título. */
export function tituloDeSesion(s: ChatSession): string {
  const propio = s.titulo?.trim();
  if (propio) return propio;
  const previo = s.last_message_preview?.trim();
  if (previo) return previo;
  return 'Conversación nueva';
}

/**
 * Los grupos por antigüedad. Con una decena de conversaciones la lista plana
 * ya no dice nada: "ayer" y "hace tres meses" se ven igual.
 */
const GRUPOS = ['Hoy', 'Ayer', 'Últimos 7 días', 'Anteriores'] as const;
type Grupo = (typeof GRUPOS)[number];

function grupoDe(s: ChatSession, hoy = new Date()): Grupo {
  const d = new Date(s.updated_at ?? s.created_at);
  if (isNaN(d.getTime())) return 'Anteriores';
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(hoy) - dia(d)) / 86_400_000);
  if (dias <= 0) return 'Hoy';
  if (dias === 1) return 'Ayer';
  if (dias <= 7) return 'Últimos 7 días';
  return 'Anteriores';
}

/** Conserva el orden recibido dentro de cada grupo. */
function agrupar(sesiones: ChatSession[]): Array<[Grupo, ChatSession[]]> {
  const mapa = new Map<Grupo, ChatSession[]>();
  for (const s of sesiones) {
    const g = grupoDe(s);
    const previas = mapa.get(g);
    if (previas) previas.push(s);
    else mapa.set(g, [s]);
  }
  return GRUPOS.filter((g) => mapa.has(g)).map((g) => [g, mapa.get(g)!]);
}

interface Props {
  sesiones: ChatSession[];
  /** La que se está leyendo, para resaltarla. */
  activa: number | null;
  cargando: boolean;
  onNueva: () => void;
  onAbrir: (id: number) => void;
  onEliminar: (sesion: ChatSession) => void;
  /** En modo íconos solo quedan las acciones, como el menú de la app. */
  colapsado?: boolean;
  onAlternar?: () => void;
  className?: string;
}

export function ListaConversaciones({
  sesiones,
  activa,
  cargando,
  onNueva,
  onAbrir,
  onEliminar,
  colapsado = false,
  onAlternar,
  className,
}: Props) {
  if (colapsado) {
    return (
      <BarraDeIconos
        className={className}
        total={cargando ? 0 : sesiones.length}
        onNueva={onNueva}
        onAlternar={onAlternar}
      />
    );
  }

  return (
    <div className={cn('flex h-full flex-col bg-muted/35', className)}>
      {/* La misma altura que la cabecera del chat: las dos líneas se alinean. */}
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 pl-4 pr-2">
        <h4 className="truncate">Conversaciones</h4>
        <div className="flex shrink-0 items-center gap-1">
          {!cargando && sesiones.length > 0 && (
            <span className="text-xs font-medium tabular-nums text-muted-foreground/70">
              {sesiones.length}
            </span>
          )}
          {onAlternar && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onAlternar}
              aria-label="Contraer las conversaciones"
              title="Contraer"
              className="h-8 w-8 text-muted-foreground"
            >
              <ChevronsLeft className="h-4 w-4" strokeWidth={2} />
            </Button>
          )}
        </div>
      </div>

      <div className="shrink-0 px-3 pb-2 pt-3">
        <Button
          variant="ghost"
          className="h-9 w-full justify-start gap-2 rounded-xl border border-primary/20 bg-primary-soft text-[13px] font-medium text-primary hover:bg-primary/15 hover:text-primary"
          onClick={onNueva}
        >
          <Plus className="h-4 w-4" strokeWidth={2.25} />
          Nueva conversación
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {cargando ? (
          <EsqueletoLista />
        ) : sesiones.length === 0 ? (
          <SinConversaciones />
        ) : (
          agrupar(sesiones).map(([grupo, delGrupo]) => (
            <section key={grupo} className="mb-3 last:mb-0">
              <p className="mb-1 px-3 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
                {grupo}
              </p>
              <ul className="space-y-0.5">
                {delGrupo.map((s) => (
                  <li key={s.id}>
                    <ItemConversacion
                      sesion={s}
                      activa={s.id === activa}
                      onAbrir={() => onAbrir(s.id)}
                      onEliminar={() => onEliminar(s)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

/**
 * El panel en modo íconos. Deja a la vista lo único que se hace sin leer la
 * lista: abrirla y empezar una conversación. Mismo tratamiento que el menú
 * de la app cuando se contrae.
 */
function BarraDeIconos({
  total,
  onNueva,
  onAlternar,
  className,
}: {
  total: number;
  onNueva: () => void;
  onAlternar?: () => void;
  className?: string;
}) {
  return (
    <div className={cn('flex h-full flex-col items-center bg-muted/35', className)}>
      <div className="flex h-14 w-full shrink-0 items-center justify-center">
        {onAlternar && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onAlternar}
            aria-label="Ver las conversaciones"
            title={total > 0 ? `Ver las ${total} conversaciones` : 'Ver las conversaciones'}
            className="h-9 w-9 text-muted-foreground"
          >
            <ChevronsRight className="h-4 w-4" strokeWidth={2} />
          </Button>
        )}
      </div>

      <div className="flex flex-col items-center gap-1 pt-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={onNueva}
          aria-label="Nueva conversación"
          title="Nueva conversación"
          className="h-9 w-9 text-primary hover:bg-primary-soft"
        >
          <SquarePen className="h-4 w-4" strokeWidth={2} />
        </Button>

        {total > 0 && (
          <>
            <span className="my-1 h-px w-6 bg-border" aria-hidden />
            <button
              type="button"
              onClick={onAlternar}
              title={`${total} conversación${total === 1 ? '' : 'es'}`}
              className="flex h-9 w-9 flex-col items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
            >
              <MessageSquare className="h-4 w-4" strokeWidth={2} />
              <span className="text-[10px] font-medium tabular-nums leading-none">{total}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** Tres filas en gris mientras llega la lista: menos salto que un texto. */
function EsqueletoLista() {
  return (
    <div className="space-y-1.5 px-1 pt-2" aria-busy="true" aria-label="Cargando conversaciones">
      {[70, 90, 55].map((ancho, i) => (
        <div key={i} className="flex items-center gap-2.5 px-2 py-2">
          <Skeleton className="h-4 w-4 shrink-0 rounded" />
          <Skeleton className="h-3.5" style={{ width: `${ancho}%` }} />
        </div>
      ))}
    </div>
  );
}

function SinConversaciones() {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-primary">
        <MessageSquare className="h-5 w-5" strokeWidth={2} />
      </span>
      <p className="text-[13px] text-muted-foreground">
        Todavía no hay conversaciones. Escriba su pregunta abajo para empezar.
      </p>
    </div>
  );
}

/**
 * Una fila. El botón de borrar va dentro del contenedor y no dentro del botón
 * que abre: dos botones anidados no son válidos y el navegador los desarma.
 */
function ItemConversacion({
  sesion,
  activa,
  onAbrir,
  onEliminar,
}: {
  sesion: ChatSession;
  activa: boolean;
  onAbrir: () => void;
  onEliminar: () => void;
}) {
  return (
    <div
      className={cn(
        'group relative flex items-center overflow-hidden rounded-lg transition-colors',
        activa ? 'bg-card shadow-xs' : 'hover:bg-card/70',
      )}
    >
      <button
        type="button"
        onClick={onAbrir}
        aria-current={activa ? 'true' : undefined}
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-1.5 pl-3 pr-1 text-left"
      >
        {activa && (
          <span
            className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-primary"
            aria-hidden
          />
        )}
        <MessageSquare
          className={cn('h-4 w-4 shrink-0', activa ? 'text-primary' : 'text-muted-foreground')}
          strokeWidth={2}
        />
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-[13px] transition-colors',
            activa
              ? 'font-medium text-primary'
              : 'text-muted-foreground group-hover:text-foreground',
          )}
        >
          {tituloDeSesion(sesion)}
        </span>
      </button>

      <Button
        variant="ghost"
        size="icon"
        aria-label={`Eliminar ${tituloDeSesion(sesion)}`}
        onClick={onEliminar}
        className="mr-1 h-7 w-7 shrink-0 text-muted-foreground opacity-0 transition-opacity hover:bg-destructive-soft hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100"
      >
        <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
      </Button>
    </div>
  );
}
