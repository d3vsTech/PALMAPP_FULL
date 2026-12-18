# Backend: `anterior_id` y `siguiente_id` en el detalle de planilla

**Pedido del frontend.** Endpoint afectado: `GET /api/v1/tenant/operaciones/{operacion}` ([API_OPERACIONES.md §2.4](./API_OPERACIONES.md)).

---

## 1. Contexto

La pantalla de lectura de una planilla (`/operaciones/planilla/{id}`, "Planilla del día") se abre desde el listado y hoy solo se sale de ella volviendo atrás. Queremos poner dos flechas, una a cada lado del título, para pasar a la planilla anterior y a la siguiente sin volver al listado.

El frontend puede resolverlo con `GET /operaciones` filtrando por fecha, pero sale mal por tres razones:

1. El listado pagina de a 15 y el vecino siguiente no cae en la primera página, así que haría falta pedir también la última.
2. Desde que la planilla es "un día en un predio" (PR-P1, 2026-12-01) **dos planillas comparten fecha**, así que filtrar por fecha no identifica una sola fila.
3. El orden del listado no está documentado, y el front tendría que asumirlo.

El backend ya sabe las tres cosas. Son dos subconsultas con `LIMIT 1`.

---

## 2. Qué se pide

Dos campos nuevos en el objeto que devuelve `GET /operaciones/{operacion}`, al mismo nivel que `id` y `fecha`:

```json
{
  "data": {
    "id": 12,
    "fecha": "2026-03-08",
    "predio_id": 3,
    "estado": "APROBADA",

    "anterior_id": 11,
    "siguiente_id": null,

    "jornales": [ ... ],
    "cosechas": [ ... ]
  }
}
```

- `anterior_id`: `integer | null` — la planilla inmediatamente **más antigua**.
- `siguiente_id`: `integer | null` — la planilla inmediatamente **más reciente**.
- `null` en los extremos: la primera planilla no tiene `anterior_id`, la última no tiene `siguiente_id`.

Solo hacen falta los ids. El front navega a `/operaciones/planilla/{id}` y vuelve a pedir el detalle.

---

## 3. Semántica del orden

Definida por fecha, no por la dirección del sort del listado, para que no haya ambigüedad:

- **`anterior_id`** — la de `fecha` menor más cercana. Si hay varias en esa misma fecha, la de `id` mayor entre las menores a la actual.
- **`siguiente_id`** — la de `fecha` mayor más cercana. Si hay varias en esa misma fecha, la de `id` menor entre las mayores a la actual.

Es decir, el recorrido es por `(fecha, id)` ascendente, y las flechas se mueven una posición en esa secuencia. Con una sola planilla por día y predio, que es el caso normal, esto es simplemente "el día hábil anterior" y "el siguiente".

---

## 4. Alcance: mismo predio

La planilla pertenece a un predio, así que los vecinos tienen que salir del **mismo predio** que la planilla consultada. Pasar de un predio a otro con la flecha confundiría: el usuario entró desde un listado ya filtrado.

- `predio_id` con valor: solo planillas de ese predio.
- `predio_id` en `null` (históricas que la migración no pudo asignar): solo entre las que también tienen `predio_id` nulo.

Todo dentro del tenant, por supuesto.

**Opcional, si no cuesta:** aceptar en el detalle los mismos query params del listado (`estado`, `fecha_desde`, `fecha_hasta`) y calcular los vecinos dentro de ese subconjunto. Así las flechas respetan el filtro con el que el usuario venía mirando. Si complica, lo dejamos para después: con el alcance por predio ya nos sirve.

---

## 5. Notas de implementación

- **Permiso:** el del endpoint, `operaciones.ver`. No agrega superficie nueva.
- **Costo:** dos `SELECT id ... ORDER BY fecha, id LIMIT 1` sobre la tabla de planillas. Conviene que exista índice por `(tenant_id, predio_id, fecha, id)`.
- **Sin efecto en el listado:** `GET /operaciones` queda igual. Los campos nuevos van solo en el detalle.
- **`wizard-init` no los necesita:** la pantalla de lectura usa `GET /operaciones/{id}`, no el bundle del wizard. Si los agregan también ahí, no estorban.
- Las planillas eliminadas no cuentan como vecino.

---

## 6. Criterios de aceptación

| Caso | Esperado |
|---|---|
| Planilla del medio, un predio con varias | `anterior_id` y `siguiente_id` con id |
| Planilla más antigua del predio | `anterior_id: null` |
| Planilla más reciente del predio | `siguiente_id: null` |
| Única planilla del predio | ambos en `null` |
| Dos planillas la misma fecha, distinto predio | no se ven entre sí |
| Dos planillas la misma fecha, mismo predio | se ven entre sí, desempate por `id` |
| Planilla histórica sin predio | vecinos solo entre las que tampoco tienen predio |
| Planilla BORRADOR y APROBADA mezcladas | se ven entre sí (salvo que se implemente el filtro opcional de §4) |

---

## 7. Qué hace el frontend cuando esté

Pinta las dos flechas a los lados del título de la pantalla, deshabilitadas cuando el campo llega en `null`, y navega a `/operaciones/planilla/{anterior_id | siguiente_id}`. Sin los campos no se pinta nada, así que el cambio es retrocompatible en los dos sentidos.
