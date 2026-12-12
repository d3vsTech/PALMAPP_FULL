import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { CheckCircle2, Circle, ArrowRight, X } from 'lucide-react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { useAuth, esAdmin } from '../../contexts/AuthContext';
import { prediosApi } from '../../../api/plantacion';
import { colaboradoresApi } from '../../../api/colaboradores';
import { empresasTransportadorasApi, extractorasApi } from '../../../api/viajes';
import { configuracionApi } from '../../../api/configuracion';
import { operacionesApi } from '../../../api/operaciones';

/**
 * Lista de primeros pasos para una finca recién creada.
 *
 * Una finca nueva caía en un panel lleno de ceros, sin pista de qué
 * configurar primero, y descubría las dependencias a golpes: un viaje sin
 * transportadores, una cosecha sin precio pagada a $0. Aquí se consulta qué
 * existe y se muestra solo lo que falta, en el orden en que una cosa depende
 * de la otra. Se oculta sola al completarse, o si el administrador la cierra,
 * por finca y en este navegador.
 */

interface Paso {
  clave: string;
  titulo: string;
  detalle: string;
  href: string;
  hecho: boolean;
}

/** Total de un listado paginado, con caída al largo del array. */
function totalDe(res: { meta?: { total?: number }; data?: unknown[] } | null): number {
  if (!res) return 0;
  const total = res.meta?.total;
  if (typeof total === 'number') return total;
  return Array.isArray(res.data) ? res.data.length : 0;
}

export default function PrimerosPasos() {
  const { user } = useAuth();
  const fincaId = user?.fincaId ?? user?.fincaActual?.id;
  const claveCierre = `palmapp_primeros_pasos_cerrado_${fincaId ?? 'x'}`;
  const [cerrado, setCerrado] = useState(() => {
    try { return localStorage.getItem(claveCierre) === '1'; } catch { return false; }
  });
  const [pasos, setPasos] = useState<Paso[] | null>(null);

  const admin = esAdmin(user);

  useEffect(() => {
    if (cerrado || !admin) return;
    let cancelado = false;
    (async () => {
      const anio = new Date().getFullYear();
      const [predios, colaboradores, precios, empresas, extractoras, planillas] = await Promise.all([
        prediosApi.totales().catch(() => null),
        colaboradoresApi.listar({ per_page: 1 }).catch(() => null),
        configuracionApi.preciosCosecha.listar({ anio, per_page: 1 }).catch(() => null),
        empresasTransportadorasApi.select().catch(() => null),
        extractorasApi.select().catch(() => null),
        operacionesApi.listar({ per_page: 1 }).catch(() => null),
      ]);
      if (cancelado) return;
      // Si todo falló, por falta de red o de permisos, no se muestra nada:
      // mejor ningún consejo que uno equivocado.
      const respuestas = [predios, colaboradores, precios, empresas, extractoras, planillas];
      if (respuestas.every((r) => r === null)) return;
      setPasos([
        {
          clave: 'plantacion',
          titulo: 'Registra tu plantación',
          detalle: 'Predios, lotes y palmas: todo lo demás se registra sobre ellos.',
          href: '/plantacion/predio/nuevo',
          hecho: Number(predios?.data?.predios_count ?? 0) > 0,
        },
        {
          clave: 'colaboradores',
          titulo: 'Agrega a tus colaboradores',
          detalle: 'Con su contrato y seguridad social, para poder pagarles.',
          href: '/colaboradores/nuevo',
          hecho: totalDe(colaboradores) > 0,
        },
        {
          clave: 'precios',
          titulo: `Configura el precio de cosecha de ${anio}`,
          detalle: 'Sin precio por lote, la cosecha se paga a $0 en la nómina.',
          href: '/configuracion?seccion=precios-labores',
          hecho: totalDe(precios) > 0,
        },
        {
          clave: 'transporte',
          titulo: 'Registra transporte y extractora',
          detalle: 'Empresa con su conductor y la planta a la que despachas el fruto.',
          href: totalDe(empresas) > 0 ? '/configuracion/extractoras/nueva' : '/configuracion?seccion=transporte',
          hecho: totalDe(empresas) > 0 && totalDe(extractoras) > 0,
        },
        {
          clave: 'planilla',
          titulo: 'Registra tu primera planilla del día',
          detalle: 'Labores y cosecha de cada jornada; de aquí salen viajes y pagos.',
          href: '/operaciones/planilla/nueva',
          hecho: totalDe(planillas) > 0,
        },
      ]);
    })();
    return () => { cancelado = true; };
  }, [cerrado, admin, fincaId]);

  if (cerrado || !pasos) return null;
  const hechos = pasos.filter((p) => p.hecho).length;
  if (hechos === pasos.length) return null;
  const siguiente = pasos.find((p) => !p.hecho);

  const cerrar = () => {
    try { localStorage.setItem(claveCierre, '1'); } catch { /* ignorar */ }
    setCerrado(true);
  };

  return (
    <Card className="border-primary/30">
      <CardContent className="space-y-4 py-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base">Primeros pasos para dejar lista tu finca</h2>
            <p className="text-sm text-muted-foreground">
              {hechos} de {pasos.length} listos. Hazlos en este orden: cada paso usa lo del anterior.
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={cerrar} aria-label="Ocultar primeros pasos">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <ol className="space-y-2">
          {pasos.map((p) => (
            <li key={p.clave}>
              <Link
                to={p.href}
                className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors hover:bg-muted/60 ${
                  p === siguiente ? 'border-primary/40 bg-primary/5' : 'border-border'
                }`}
              >
                {p.hecho
                  ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-label="Hecho" />
                  : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-label="Pendiente" />}
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm font-medium ${p.hecho ? 'text-muted-foreground line-through' : 'text-foreground'}`}>
                    {p.titulo}
                  </span>
                  {!p.hecho && <span className="block text-sm text-muted-foreground">{p.detalle}</span>}
                </span>
                {p === siguiente && <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
              </Link>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
