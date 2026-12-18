# Backend: las vecinas de una planilla no deben cortarse por predio

**Pedido del frontend.** Endpoint afectado: `GET /api/v1/tenant/operaciones/{operacion}` ([API_OPERACIONES.md §2.4.1](./API_OPERACIONES.md)).
**Continúa:** [BACKEND_VECINOS_PLANILLA.md](./BACKEND_VECINOS_PLANILLA.md) y [ENTREGA_FRONT_VECINOS_PLANILLA.md](./ENTREGA_FRONT_VECINOS_PLANILLA.md), del 2026-12-18.

---

## 1. Qué pasa hoy

Las flechas ya están en la pantalla de lectura y funcionan. El problema es a dónde llegan.

La entrega dejó el alcance así:

| Tema | Cómo quedó |
|---|---|
| Alcance | Mismo tenant y **mismo predio** de la planilla consultada |
| Histórica sin predio | Sus vecinas son solo otras con `predio_id: null` |

En una finca con varios predios eso parte el recorrido en tantas listas como predios haya. El usuario abre una planilla de un predio con una sola planilla y las dos flechas salen deshabilitadas, aunque la finca tenga decenas de planillas de otros días.

El caso que lo destapó: planilla del 6 de noviembre de 2026, predio "pruebas", estado BORRADOR. `anterior_id` y `siguiente_id` llegan los dos en `null`. En la misma finca hay planillas de marzo en el predio "Marsella".

## 2. Qué se pide

Que `anterior_id` y `siguiente_id` se calculen sobre **todas las planillas del tenant**, sin partir por predio y sin partir por estado.

- El orden sigue igual: `(fecha, id)` ascendente. `anterior_id` hacia el pasado, `siguiente_id` hacia el presente.
- Las planillas sin predio (`predio_id: null`, las históricas de antes del 2026-12-01) entran en el mismo recorrido, no en uno aparte.
- Los estados se siguen mezclando, como ya quedó escrito.
- `null` sigue significando "no hay": primera o última planilla de la finca.

Dicho de otro modo: la única frontera que queda es el tenant.

## 3. Por qué, y no al revés

La pantalla muestra la fecha y el predio en el encabezado, así que el usuario ve en qué predio cayó. Lo que no tolera es una flecha muerta cuando sabe que hay más planillas.

El desempate por `id` sí se va a ejercitar ahora: con dos predios, dos planillas del mismo día son normales, no la excepción que decía la aclaración de la entrega. Dentro de un mismo día el orden por `id` ascendente deja las planillas agrupadas de forma estable, que es lo que hace falta.

## 4. Filtros opcionales

Los del §3 de la entrega (`estado`, `fecha_desde`, `fecha_hasta`) quedan como están: siguen sin mandarse desde el front y siguen sin filtrar cuando no llegan.

Si hace falta un día volver a acotar por predio, que sea un parámetro opcional más (`predio_id`), nunca el comportamiento por defecto.

## 5. Criterios de aceptación

1. Planilla de un predio que no tiene otras planillas, con planillas de otros predios en la finca: `anterior_id` o `siguiente_id` apuntan a las de los otros predios, no a `null`.
2. Dos planillas del mismo día en predios distintos: la de `id` menor tiene a la otra como `siguiente_id`, y la otra la tiene como `anterior_id`.
3. Planilla histórica sin predio: sus vecinas pueden tener predio.
4. La planilla más antigua de la finca tiene `anterior_id: null`. La más reciente, `siguiente_id: null`.
5. Un BORRADOR y una APROBADA siguen siendo vecinas.
6. Recorrer la finca saltando con `siguiente_id` desde la más antigua pasa por todas las planillas del tenant, una sola vez cada una, y termina en `null`.
7. Sin parámetros el endpoint sigue sin responder 422.
8. El listado (`GET /operaciones`) y `wizard-init` siguen sin traer estos campos.

## 6. Qué hace el front

Nada. Ya lee los dos campos y navega a `/operaciones/planilla/{id}`. Cuando cambie el cálculo, las flechas dejan de morir solas.
