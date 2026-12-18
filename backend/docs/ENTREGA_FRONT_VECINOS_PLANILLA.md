# Entrega al frontend — Planilla anterior y siguiente

**Fecha:** 2026-12-18. **Responde a:** el pedido "vecinos de la planilla" (flechas a los lados del título en `/operaciones/planilla/{id}`).
**Contrato completo:** [API_OPERACIONES.md §2.4.1](./API_OPERACIONES.md).

---

## 1. Qué quedó

`GET /api/v1/tenant/operaciones/{operacion}` trae dos campos nuevos al nivel de `id` y `fecha`:

```json
{
  "data": {
    "id": 12,
    "fecha": "2026-03-08",
    "predio_id": 3,
    "estado": "APROBADA",
    "anterior_id": 11,
    "siguiente_id": null
  }
}
```

- `anterior_id`: `integer | null`, la planilla inmediatamente más antigua.
- `siguiente_id`: `integer | null`, la inmediatamente más reciente.
- Las dos claves vienen siempre. `null` = no hay: flecha deshabilitada.

## 2. Un cambio frente al pedido: el predio es opcional

El pedido (§4) fijaba el alcance al mismo predio de la planilla. Se decidió al revés: **por defecto las flechas recorren todas las planillas del tenant**, de cualquier predio, y el predio pasa a ser un filtro que el front manda si lo quiere.

Para obtener el comportamiento del pedido original, mandar el predio de la planilla abierta:

```
GET /operaciones/12?predio_id=3      // planilla con predio
GET /operaciones/12?sin_predio=1     // histórica con predio_id: null
```

## 3. Reglas

| Tema | Cómo quedó |
|---|---|
| Orden | Por `(fecha, id)` ascendente. No depende del orden del listado |
| Varias planillas el mismo día | Se recorren por `id` ascendente antes de pasar al día siguiente |
| Alcance por defecto | Todo el tenant: cualquier predio, históricas sin predio incluidas |
| Estados | `BORRADOR` y `APROBADA` se mezclan (salvo que se mande `estado`) |
| Eliminadas | No cuentan: el borrado es físico |
| Permiso | `operaciones.ver`, el del endpoint |
| Listado y `wizard-init` | No traen los campos |

## 4. Filtros opcionales

Los mismos nombres y valores del listado (`GET /operaciones`), como query params del detalle:

| Parámetro | Valores |
|---|---|
| `predio_id` | id del predio |
| `sin_predio` | `1` = solo históricas sin predio |
| `estado` | `BORRADOR` \| `APROBADA` |
| `fecha_desde` | `YYYY-MM-DD` (inclusive) |
| `fecha_hasta` | `YYYY-MM-DD` (inclusive) |

```
GET /operaciones/12?predio_id=3&estado=APROBADA&fecha_desde=2026-03-01&fecha_hasta=2026-03-31
```

- Solo acotan dónde se buscan las vecinas. La planilla pedida se devuelve siempre, cumpla o no el filtro.
- Ausentes o vacíos (`?estado=`, `sin_predio=0`) no filtran.
- Mal formados: **422** con `errors.<parámetro>`. Sin parámetros el endpoint no responde 422 nunca, así que la llamada actual sigue igual.

Como son los mismos parámetros del listado, la forma más simple de usarlos es que la pantalla de lectura reciba el filtro activo del listado (por ejemplo en el query string de la ruta) y lo reenvíe tal cual en cada salto de flecha. Así las flechas recorren exactamente las filas que el usuario tenía a la vista.

## 5. Orden del listado

El orden de `GET /operaciones` estaba sin documentar: `fecha` descendente; dentro del mismo día, `predio_id` y luego `id` ascendentes. Quedó escrito en API_OPERACIONES.md §2.3. No cambió.

Ojo con la diferencia dentro de un mismo día: el listado ordena por `predio_id` y las flechas por `id`. Solo se nota si en una fecha la planilla del predio de id mayor se creó antes que la del predio de id menor.

## 6. Qué hace el front

Lo descrito en el pedido: dos flechas a los lados del título, deshabilitadas con `null`, que navegan a `/operaciones/planilla/{anterior_id | siguiente_id}`. `anterior_id` es la flecha hacia el pasado y `siguiente_id` hacia el presente.

Tipos sugeridos para `PlanillaDetalle` (`src/api/operaciones.ts`):

```ts
anterior_id?: number | null;
siguiente_id?: number | null;
```

Opcionales para que el front siga funcionando contra un backend sin desplegar: si la clave no llega, no se pinta la flecha.

## 7. Despliegue

Sin migraciones, sin permisos nuevos y sin seeders. No hace falta índice nuevo: las consultas usan los que ya tiene la tabla de planillas.
