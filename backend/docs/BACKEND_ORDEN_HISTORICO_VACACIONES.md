# Orden del histórico de vacaciones por fecha de disfrute

**Para:** equipo de backend
**Endpoint:** `GET /api/v1/tenant/liquidaciones/vacaciones` (API_LIQUIDACIONES.md §10.7)
**Fecha:** 2026-12-18, corregido el 2026-12-19

> **Corrección del 2026-12-19.** La versión anterior pedía ordenar por `id`
> descendente, es decir por número de comprobante. El usuario revisó la tabla y
> pidió otra cosa: ordenar por la **fecha de inicio del disfrute**. Este
> documento reemplaza aquel pedido; lo del orden por `id` queda sin efecto.

## Qué pasa hoy

El histórico viene ordenado por `fecha_liquidacion` descendente, que es cuándo
se registró la vacación, no cuándo el colaborador salió. Con el histórico
cargado desde archivo las dos fechas no tienen relación: una vacación de marzo
de 2024 se cargó hace un mes, así que su `fecha_liquidacion` es reciente y sube
al tope, por encima de un disfrute de octubre de 2026.

En pantalla la columna de fechas se ve revuelta:

```
VAC-18   22 mar 2025
VAC-17    6 feb 2025
VAC-16   24 dic 2024
VAC-15   26 mar 2024
VAC-2    31 oct 2026
VAC-1    16 dic 2025
```

## Qué se pide

Ordenar por **`COALESCE(fecha_inicio, fecha_liquidacion)` descendente**: el
disfrute más reciente arriba. Es el mismo `COALESCE` con el que §10.7 resuelve
hoy los filtros `desde` y `hasta`, así que el criterio ya existe en el
endpoint; una liquidación solo en dinero, que no tiene rango, entra por su
fecha de liquidación como ya entra en los filtros.

Desempate sugerido: `id` descendente, para que el orden sea estable entre
peticiones.

Si prefieren dejar el orden actual como predeterminado, sirve igual un
parámetro `orden` con dos valores, `liquidacion` (el de hoy) y `disfrute`, y el
front manda `disfrute`.

## Por qué

La tabla se lee por la fecha del disfrute: el usuario busca cuándo salió cada
colaborador. La fecha de liquidación es un dato administrativo, y en todo lo
cargado desde archivo no dice nada del período que se está mirando.

## Alcance

No tocar nada más:

- Los filtros `q`, `desde`, `hasta`, `estado`, `origen`, `modo_pago`,
  `empleado_id`, `interrumpida` y `reintegro_pendiente` siguen igual.
- `meta.totales` se sigue calculando sobre todo el filtro, no sobre la página.
- La paginación sigue con `page` y `per_page`.
- El resto de listados del módulo (cesantías, intereses, prima, liquidación
  final) no entran en este pedido.

## Criterios de aceptación

1. `GET liquidaciones/vacaciones` devuelve las filas por
   `COALESCE(fecha_inicio, fecha_liquidacion)` descendente.
2. Con `per_page=25`, la página 2 no trae ninguna fecha posterior a la más
   antigua de la página 1.
3. Una liquidación solo en dinero (sin `fecha_inicio`) queda ubicada por su
   `fecha_liquidacion`, igual que en los filtros `desde` y `hasta`.
4. Los filtros siguen devolviendo exactamente el mismo conjunto de filas que
   antes; solo cambia el orden.
5. `meta.totales` no cambia en ningún filtro.
6. Las solicitudes `PENDIENTE` siguen fuera del listado salvo con
   `estado=PENDIENTE` (v1.8).
7. Si optan por el parámetro `orden`, sin él la respuesta queda idéntica a hoy.

## Qué hace el front mientras tanto

Reordena por esa misma fecha la página que recibe. Es un parche: arregla lo que
se ve en la página pero no el corte entre páginas, porque cuál fila cae en cuál
página lo decide el backend. Se quita en cuanto el orden venga de origen.
