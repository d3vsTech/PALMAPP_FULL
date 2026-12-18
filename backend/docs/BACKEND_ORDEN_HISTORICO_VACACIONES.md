# Orden del histórico de vacaciones por número de comprobante

**Para:** equipo de backend
**Endpoint:** `GET /api/v1/tenant/liquidaciones/vacaciones` (API_LIQUIDACIONES.md §10.7)
**Fecha:** 2026-12-18

## Qué pasa hoy

El histórico viene ordenado por `fecha_liquidacion` descendente. El número de
comprobante es `VAC-{id}`, y el `id` lo asigna la base al guardar, así que los
dos órdenes no coinciden. En pantalla la columna de comprobante se ve revuelta:

```
VAC-50   16 dic 2026
VAC-12   31 oct 2026
VAC-46    6 oct 2026
VAC-45    1 oct 2026
VAC-6    16 dic 2025
VAC-44   21 ago 2026
VAC-43   22 jun 2026
```

La causa es legítima: una vacación de 2025 cargada desde el histórico se guarda
hoy y se lleva un `id` alto, mientras su `fecha_liquidacion` es vieja.

## Qué se pide

Ordenar por `id` descendente, es decir por número de comprobante, de mayor a
menor. Lo último creado arriba. Reemplaza al orden por `fecha_liquidacion`, no
se suma a él.

Si prefieren dejar el orden actual como predeterminado, sirve igual un
parámetro `orden` con dos valores, `fecha` (el de hoy) y `comprobante`, y el
front manda `comprobante`. Cualquiera de las dos formas resuelve el problema;
la primera es más simple.

## Por qué

El usuario revisa el histórico por comprobante, no por fecha de liquidación:
quiere saber en cuál número va y seguir la secuencia de lo que se liquidó. El
orden por fecha mezcla lo cargado con lo liquidado por el sistema y deja la
columna sin ninguna lectura.

## Alcance

No tocar nada más:

- Los filtros `q`, `desde`, `hasta`, `estado`, `origen`, `modo_pago`,
  `empleado_id`, `interrumpida` y `reintegro_pendiente` siguen igual.
- `meta.totales` se sigue calculando sobre todo el filtro, no sobre la página.
- La paginación sigue con `page` y `per_page`.
- El resto de listados del módulo (cesantías, intereses, prima, liquidación
  final) no entran en este pedido.

## Criterios de aceptación

1. `GET liquidaciones/vacaciones` devuelve las filas con `id` descendente.
2. Con `per_page=25`, la página 2 no trae ningún `id` mayor que el menor de la
   página 1.
3. Los filtros siguen devolviendo exactamente el mismo conjunto de filas que
   antes; solo cambia el orden.
4. `meta.totales` no cambia en ningún filtro.
5. Las solicitudes `PENDIENTE` siguen fuera del listado salvo con
   `estado=PENDIENTE` (v1.8).
6. Si optan por el parámetro `orden`, sin él la respuesta queda idéntica a hoy.

## Qué hace el front mientras tanto

Reordena por `id` descendente la página que recibe. Es un parche: arregla lo
que se ve en la página pero no el corte entre páginas, porque cuál fila cae en
cuál página lo decide el backend. Se quita en cuanto el orden venga de origen.
