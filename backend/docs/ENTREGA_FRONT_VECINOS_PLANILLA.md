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

Se implementó todo lo pedido, incluido el filtro opcional del §4.

## 2. Reglas

| Tema | Cómo quedó |
|---|---|
| Orden | Por `(fecha, id)` ascendente. No depende del orden del listado |
| Alcance | Mismo tenant y mismo predio de la planilla consultada |
| Histórica sin predio | Sus vecinas son solo otras con `predio_id: null` |
| Estados | `BORRADOR` y `APROBADA` se mezclan (salvo que se mande `estado`) |
| Eliminadas | No cuentan: el borrado es físico |
| Permiso | `operaciones.ver`, el del endpoint |
| Listado y `wizard-init` | No traen los campos |

## 3. Filtros opcionales

Los mismos nombres del listado, como query params del detalle:

```
GET /operaciones/12?estado=APROBADA&fecha_desde=2026-03-01&fecha_hasta=2026-03-31
```

| Parámetro | Valores |
|---|---|
| `estado` | `BORRADOR` \| `APROBADA` |
| `fecha_desde` | `YYYY-MM-DD` (inclusive) |
| `fecha_hasta` | `YYYY-MM-DD` (inclusive) |

- Solo acotan dónde se buscan las vecinas. La planilla pedida se devuelve siempre, cumpla o no el filtro.
- Ausentes o vacíos (`?estado=`) no filtran.
- Mal formados: **422** con `errors.estado`, `errors.fecha_desde` o `errors.fecha_hasta`. Sin parámetros el endpoint no responde 422 nunca, así que la llamada actual sigue igual.
- `predio_id` y `sin_predio` no se aceptan: el alcance por predio es fijo.

Para usarlos, la pantalla de lectura tiene que recibir el filtro del listado (por ejemplo en el query string de la ruta) y reenviarlo en cada salto de flecha. Si no se reenvía, las flechas recorren todas las planillas del predio.

## 4. Dos aclaraciones sobre el pedido

1. **"Dos planillas la misma fecha, mismo predio"** (criterio de aceptación): hoy no puede ocurrir. La base tiene un índice único por `(tenant, fecha, predio)` y otro por `(tenant, fecha)` para las que no tienen predio. El desempate por `id` está implementado igual, pero no hay caso real que lo ejercite.
2. **Orden del listado** (`GET /operaciones`), que estaba sin documentar: `fecha` descendente; dentro del mismo día, `predio_id` y luego `id` ascendentes. Quedó escrito en API_OPERACIONES.md §2.3. No cambió.

## 5. Qué hace el front

Lo descrito en el pedido: dos flechas a los lados del título, deshabilitadas con `null`, que navegan a `/operaciones/planilla/{anterior_id | siguiente_id}`. `anterior_id` es la flecha hacia el pasado y `siguiente_id` hacia el presente.

Tipos sugeridos para `PlanillaDetalle` (`src/api/operaciones.ts`):

```ts
anterior_id?: number | null;
siguiente_id?: number | null;
```

Opcionales para que el front siga funcionando contra un backend sin desplegar: si la clave no llega, no se pinta la flecha.

## 6. Despliegue

Sin migraciones, sin permisos nuevos y sin seeders. No hace falta índice nuevo: las dos consultas usan los que creó la planilla por predio (2026-12-01).
