import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { Card } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Badge } from '../../components/ui/badge';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../../components/ui/alert-dialog';
import {
  Search, Eye, Pencil, Plus, Trash2, UserCheck, UserX, FileSpreadsheet,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatStrip from '../../components/common/StatStrip';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import TableSkeleton from '../../components/common/TableSkeleton';
import Avatar from '../../components/common/Avatar';
import { num } from '../../lib/formato';
import { colaboradoresApi, buildAvatarUrl } from '../../../api/colaboradores';
import { sortByFirstName } from '../../utils/personas';
import { toast } from 'sonner';

export default function Colaboradores() {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [alertDialog, setAlertDialog] = useState(false);
  const [colaboradorToDelete, setColaboradorToDelete] = useState<{ id: number; nombre: string } | null>(null);
  const [colaboradorToToggle, setColaboradorToToggle] = useState<any | null>(null);
  const [colaboradores, setColaboradores] = useState<any[]>([]);
  const [meta, setMeta] = useState<any>({});
  const [loading, setLoading] = useState(true);

  // Importación masiva — el dialog ahora maneja el picker de archivo
  // internamente (incluye botón de "Descargar Plantilla").
  const searchMounted = useRef(false);

  /*
   * El error de carga se pinta en la tarjeta, no solo en un toast: el toast
   * se va y la tabla vacía se lee como "no hay colaboradores".
   */
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  const cargar = useCallback(async (search?: string) => {
    setLoading(true);
    setErrorCarga(null);
    try {
      const res = await colaboradoresApi.listar({ search: search?.trim() || undefined, per_page: 50 });
      setColaboradores(res.data ?? []);
      setMeta(res.meta ?? {});
    } catch (err) {
      setErrorCarga(err instanceof Error ? err.message : 'Error al cargar colaboradores');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => {
    if (!searchMounted.current) { searchMounted.current = true; return; }
    const t = setTimeout(() => cargar(searchTerm), 350);
    return () => clearTimeout(t);
  }, [searchTerm, cargar]);

  const getNombre = (c: any) =>
    c.nombre_completo ||
    [c.primer_nombre, c.segundo_nombre, c.primer_apellido, c.segundo_apellido].filter(Boolean).join(' ');

  const handleEliminar = (id: number, nombre: string) => {
    setColaboradorToDelete({ id, nombre });
    setAlertDialog(true);
  };

  const confirmarEliminar = async () => {
    if (!colaboradorToDelete) return;
    try {
      const res = await colaboradoresApi.eliminar(colaboradorToDelete.id);
      toast.success(res.message ?? 'Colaborador eliminado');
      await cargar(searchTerm);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al eliminar');
    }
    setAlertDialog(false);
    setColaboradorToDelete(null);
  };

  const handleToggle = (colaborador: any) => setColaboradorToToggle(colaborador);

  const confirmarToggle = async () => {
    if (!colaboradorToToggle) return;
    try {
      const res = await colaboradoresApi.toggle(Number(colaboradorToToggle.id));
      toast.success(res.message ?? (colaboradorToToggle.estado ? 'Colaborador desactivado' : 'Colaborador activado'));
      await cargar(searchTerm);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al cambiar estado');
    }
    setColaboradorToToggle(null);
  };

  const activos = colaboradores.filter(c => c.estado === true).length;
  const inactivos = colaboradores.filter(c => c.estado === false).length;

  // Orden alfabetico por PRIMER NOMBRE (convencion del sistema). Desempate
  // por nombre completo. Ignora tildes y mayusculas.
  const colaboradoresOrdenados = sortByFirstName(colaboradores);

  return (
    <div className="space-y-6">
      {/* Alert Dialog eliminar */}
      <AlertDialog open={alertDialog} onOpenChange={setAlertDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar colaborador?</AlertDialogTitle>
            <AlertDialogDescription>
              Esto eliminará permanentemente a <strong>{colaboradorToDelete?.nombre}</strong>. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarEliminar} className="bg-destructive hover:bg-destructive/90">Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Toggle Dialog */}
      <AlertDialog open={!!colaboradorToToggle} onOpenChange={open => !open && setColaboradorToToggle(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{colaboradorToToggle?.estado ? 'Desactivar colaborador' : 'Activar colaborador'}</AlertDialogTitle>
            <AlertDialogDescription>
              ¿Estás seguro que deseas {colaboradorToToggle?.estado ? 'desactivar' : 'activar'} a <strong>{colaboradorToToggle ? getNombre(colaboradorToToggle) : ''}</strong>?
            </AlertDialogDescription>
            {/* API_COLABORADORES — Desde el 2026-09-23 el retiro apaga la
                ficha solo, y una verificación periódica la vuelve a apagar.
                Activar aquí a un retirado se deshace sin que nadie avise:
                el camino real es quitarle la fecha de retiro. */}
            {!colaboradorToToggle?.estado && colaboradorToToggle?.fecha_retiro && (
              <div className="mt-3 rounded-lg border border-warning/20 bg-warning-soft p-3 text-sm text-warning">
                Está inactivo porque se registró su retiro el{' '}
                <strong>{colaboradorToToggle.fecha_retiro}</strong>. Activarlo desde aquí no dura:
                el sistema lo vuelve a apagar. Para un reingreso, edite el colaborador y quítele
                la fecha de retiro.
              </div>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setColaboradorToToggle(null)}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarToggle}
              className={colaboradorToToggle?.estado ? 'bg-destructive hover:bg-destructive/90' : 'bg-success hover:bg-success/90'}>
              {colaboradorToToggle?.estado ? 'Desactivar' : 'Activar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PageHeader
        title="Colaboradores"
        description="Personal de la finca y su documentación."
        actions={
          <>
            <Button variant="outline" onClick={() => navigate('/colaboradores/importar')}>
              <FileSpreadsheet className="h-4 w-4" strokeWidth={2} />
              Importar colaboradores
            </Button>
            <Button onClick={() => navigate('/colaboradores/nuevo')}>
              <Plus className="h-4 w-4" strokeWidth={2} />
              Nuevo colaborador
            </Button>
          </>
        }
      />

      <StatStrip
        loading={loading && colaboradores.length === 0}
        items={[
          { label: 'Colaboradores', value: num(meta.total ?? colaboradores.length), note: 'registrados' },
          { label: 'Activos', value: num(activos), note: 'con la ficha encendida' },
          { label: 'Inactivos', value: num(inactivos), note: 'retirados o apagados' },
        ]}
      />

      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2>Lista de colaboradores</h2>
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={2} />
            <Input
              type="search"
              placeholder="Buscar por nombre, cédula o cargo"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        {loading ? (
          <Card className="gap-0">
            <TableSkeleton rows={6} columns={5} avatar />
          </Card>
        ) : errorCarga ? (
          <Card className="gap-0">
            <ErrorState
              title="No se pudieron cargar los colaboradores"
              description={errorCarga}
              onRetry={() => void cargar(searchTerm)}
            />
          </Card>
        ) : colaboradores.length === 0 ? (
          <Card className="gap-0">
            <EmptyState
              title="No se encontraron colaboradores"
              description={searchTerm
                ? 'Ningún colaborador coincide con la búsqueda.'
                : 'Comienza agregando tu primer colaborador.'}
              action={searchTerm
                ? { label: 'Limpiar búsqueda', onClick: () => setSearchTerm('') }
                : { label: 'Nuevo colaborador', onClick: () => navigate('/colaboradores/nuevo') }}
            />
          </Card>
        ) : (
          <Card className="overflow-hidden gap-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-[13px] font-medium text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2.5 text-left font-semibold">Nombre</th>
                    <th className="hidden px-4 py-2.5 text-left font-semibold sm:table-cell">Cédula</th>
                    <th className="hidden px-4 py-2.5 text-left font-semibold md:table-cell">Cargo</th>
                    <th className="hidden px-4 py-2.5 text-left font-semibold md:table-cell">Estado</th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {colaboradoresOrdenados.map((c) => (
                    <tr key={c.id} className="transition-colors hover:bg-muted/40">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          {c.avatar_url ? (
                            <img
                              src={buildAvatarUrl(c.avatar_url) ?? ''}
                              alt={getNombre(c)}
                              className={`h-9 w-9 shrink-0 rounded-full border border-border object-cover ${c.estado ? '' : 'opacity-60'}`}
                            />
                          ) : (
                            <Avatar nombre={getNombre(c)} className={c.estado ? '' : 'opacity-60'} />
                          )}
                          <div className="min-w-0">
                            <Link
                              to={`/colaboradores/${c.id}`}
                              className="block truncate font-semibold text-foreground hover:text-primary"
                            >
                              {getNombre(c)}
                            </Link>
                            <span className="block text-xs text-muted-foreground md:hidden">
                              {c.cargo} · {c.estado ? 'Activo' : 'Inactivo'}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 tabular-nums text-muted-foreground sm:table-cell">{c.documento}</td>
                      <td className="hidden px-4 py-3 md:table-cell">{c.cargo}</td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <Badge variant={c.estado ? 'success' : 'secondary'}>
                          {c.estado ? 'Activo' : 'Inactivo'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-0.5">
                          <Button
                            variant="ghost" size="icon"
                            className="text-muted-foreground"
                            aria-label="Ver colaborador" title="Ver"
                            onClick={() => navigate(`/colaboradores/${c.id}`)}
                          >
                            <Eye className="h-4 w-4" strokeWidth={2} />
                          </Button>
                          <Button
                            variant="ghost" size="icon"
                            className="text-muted-foreground"
                            aria-label="Editar colaborador" title="Editar"
                            onClick={() => navigate(`/colaboradores/editar/${c.id}`)}
                          >
                            <Pencil className="h-4 w-4" strokeWidth={2} />
                          </Button>
                          <Button
                            variant="ghost" size="icon"
                            className={c.estado
                              ? 'text-muted-foreground hover:text-destructive'
                              : 'text-muted-foreground hover:text-success'}
                            aria-label={c.estado ? 'Desactivar colaborador' : 'Activar colaborador'}
                            title={c.estado ? 'Desactivar' : 'Activar'}
                            onClick={() => handleToggle(c)}
                          >
                            {c.estado
                              ? <UserX className="h-4 w-4" strokeWidth={2} />
                              : <UserCheck className="h-4 w-4" strokeWidth={2} />}
                          </Button>
                          <Button
                            variant="ghost" size="icon"
                            className="text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
                            aria-label="Eliminar colaborador" title="Eliminar"
                            onClick={() => handleEliminar(Number(c.id), getNombre(c))}
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={2} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}