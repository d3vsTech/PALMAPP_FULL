# Backend: dentro de un mismo día, la planilla más nueva primero

**Pedido del frontend.** Endpoint afectado: `GET /api/v1/tenant/operaciones` ([API_OPERACIONES.md §2.3](./API_OPERACIONES.md)).

---

## 1. Qué pasa hoy

El orden documentado es `fecha` descendente y, dentro del mismo día, `predio_id` y luego `id` ascendentes.

El efecto en pantalla: el usuario crea una planilla para un día que ya tenía otra y la nueva aparece **debajo** de la vieja, porque su predio tiene el `id` más alto. Acaba de guardarla y le toca buscarla.

El caso real: viernes 6 de noviembre de 2026. Puerto Arturo, aprobada, creada antes. Predio "pruebas", borrador, creada después. En la lista "pruebas" sale segunda.

## 2. Qué se pide

Que dentro de una misma fecha el orden sea por **`id` descendente**: la última creada arriba.

```
ORDER BY fecha DESC, id DESC
```

- `fecha` descendente no cambia.
- `predio_id` sale del orden. Agrupar por predio dentro del día no le sirve a nadie en una lista de dos o tres filas, y es lo que esconde la planilla recién creada.
- Sigue siendo estable entre páginas: `id` es único.

Si en lugar de `id` prefieren `created_at`, da igual para el front mientras el resultado sea "la última creada primero". `id` tiene la ventaja de no empatar nunca.

## 3. Alcance

Solo el orden del listado. No se pide tocar:

- Los filtros (`estado`, `fecha_desde`, `fecha_hasta`, `predio_id`, `sin_predio`), que quedan igual.
- La paginación ni los agregados de cada fila.
- `anterior_id` / `siguiente_id` del detalle (§2.4.1), que recorren por `(fecha, id)` **ascendente** y siguen así: ese es el orden cronológico del recorrido, no el de una lista.

## 4. Criterios de aceptación

1. Dos planillas de la misma fecha en predios distintos: la de `id` mayor va primero.
2. Dos planillas de la misma fecha donde el predio de `id` menor se creó después: la nueva va primero igual.
3. El orden entre fechas distintas no cambia: la más reciente arriba.
4. Una fecha partida entre dos páginas mantiene el orden al concatenar las páginas.
5. Los filtros siguen funcionando igual.
6. §2.3 de API_OPERACIONES.md queda actualizado con el orden nuevo.

## 5. Qué hace el front mientras tanto

Reordena la página que recibe (`id` descendente dentro de la misma fecha). Es un parche: si un día queda partido entre dos páginas, sus filas no se juntan. Cuando el orden venga bien de origen, el reordenamiento queda sin efecto y se puede quitar.
