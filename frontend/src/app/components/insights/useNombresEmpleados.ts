/**
 * Nombre real de los empleados que cita el análisis.
 *
 * El análisis nunca ve los nombres: los empleados viajan como `EMP-042` y el
 * id real llega aparte (API_INSIGHTS §8.4). Se piden los pocos que cite el
 * informe para poder nombrarlos en la tarjeta.
 *
 * Si la consulta falla el código queda a la vista: la alerta se sigue
 * leyendo y no se molesta con un error que no es del informe.
 */
import { useEffect, useState } from 'react';
import { colaboradoresApi } from '../../../api/colaboradores';
import type { Alerta } from '../../../api/insights';

export function useNombresEmpleados(
  alertas: Array<Pick<Alerta, 'empleado_id'>> | undefined,
): Record<number, string> {
  const [nombres, setNombres] = useState<Record<number, string>>({});

  /** Los ids en una sola cadena: el arreglo cambia de identidad en cada render. */
  const clave = [...new Set(
    (alertas ?? [])
      .map((a) => a.empleado_id)
      .filter((id): id is number => typeof id === 'number'),
  )].sort((a, b) => a - b).join(',');

  useEffect(() => {
    if (!clave) return;
    const ids = clave.split(',').map(Number);

    let vigente = true;
    void Promise.allSettled(ids.map((id) => colaboradoresApi.ver(id))).then((res) => {
      if (!vigente) return;
      const encontrados: Record<number, string> = {};
      res.forEach((r) => {
        if (r.status !== 'fulfilled') return;
        const c = r.value.data;
        encontrados[c.id] = `${c.primer_nombre} ${c.primer_apellido}`.trim();
      });
      setNombres(encontrados);
    });
    return () => { vigente = false; };
  }, [clave]);

  return nombres;
}
