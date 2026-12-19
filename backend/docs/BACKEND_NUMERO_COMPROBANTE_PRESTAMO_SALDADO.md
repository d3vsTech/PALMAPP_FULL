# `numero_comprobante` en los préstamos que salda la liquidación final

**Para:** equipo de backend
**Endpoint:** `POST /api/v1/tenant/liquidaciones/finales/{liquidacion}/pago` (API_LIQUIDACIONES.md §11.8 y §11.10)
**Fecha:** 2026-12-19
**Estado:** atendido el 2026-12-19. El campo viaja en `prestamos[]` del pago y
de la anulación (ENTREGA_FRONT_NUMEROS_DE_COMPROBANTE.md §3); el front ya lo usa.

## Qué pasa hoy

Al registrar el pago, la respuesta trae `prestamos[]` con lo que se saldó:

```json
"prestamos": [
  { "prestamo_id": 3, "valor_liquidado": 500000, "valor_aplicado": 500000, "cuotas": 5, "estado": "PAGADO" }
]
```

El front lo anuncia con un toast por préstamo y, como el único identificador
que llega es `prestamo_id`, el texto dice **"Préstamo #3 saldado: $500.000"**.

Desde el 2026-12-19 el `id` dejó de ser lo que el usuario ve: los comprobantes
pasaron a ser consecutivos por empresa y el préstamo se identifica como
`PRE-{n}` (ENTREGA_FRONT_NUMEROS_DE_COMPROBANTE.md). Esa entrega pide, en su
§3, que donde el front muestre "Préstamo #12" muestre `numero_comprobante`.
Aquí no se puede: el campo no viaja en `prestamos[]`.

El resultado es que el mismo préstamo aparece con dos nombres distintos según
la pantalla. El comprobante impreso y la deducción del PDF de la liquidación
final dicen "Préstamo PRE-4"; el aviso del pago dice "Préstamo #3".

## Qué se pide

Agregar `numero_comprobante` a cada entrada de `prestamos[]`:

```json
"prestamos": [
  { "prestamo_id": 3, "numero_comprobante": "PRE-4", "valor_liquidado": 500000,
    "valor_aplicado": 500000, "cuotas": 5, "estado": "PAGADO" }
]
```

Es el mismo valor que ya devuelven `GET prestamos` y `GET prestamos/{id}`
(API_PRESTAMOS.md §2 y §12.2) y el que el comprobante de la liquidación final
imprime en la deducción.

Si la misma estructura la devuelve `DELETE …/{liquidacion}/pago` al anular,
agregarlo también ahí, para que el aviso de la reversión nombre el mismo
documento.

## Por qué

El número es lo que el usuario cruza contra el papel que firmó el colaborador.
Al registrar el pago de una liquidación final se saldan préstamos por su saldo
completo, con autorización escrita (CST arts. 149-150): es justo el momento en
que hay que poder decir cuál préstamo se saldó, con el nombre que aparece en el
pagaré y en el comprobante.

El front no puede derivarlo: el consecutivo es de la empresa y el `id` no lo
contiene, así que `PRE-{prestamo_id}` daría un número equivocado. Tampoco vale
pedir `GET prestamos/{id}` por cada entrada solo para armar un toast.

## Alcance

No tocar nada más:

- `prestamo_id` se queda: es con lo que el front navega al detalle.
- Los demás campos (`valor_liquidado`, `valor_aplicado`, `cuotas`, `estado`) no
  cambian de nombre ni de significado.
- Nada del cálculo del pago, del saldo del préstamo ni del estado de las cuotas.
- `data` (el comprobante) y `advertencias[]` siguen igual.
- El `numero_comprobante` de la propia liquidación (`LIQ-{n}`) ya viene y no
  entra en este pedido.

## Criterios de aceptación

1. `POST liquidaciones/finales/{id}/pago` devuelve cada entrada de `prestamos[]`
   con `numero_comprobante`, igual al de `GET prestamos/{prestamo_id}`.
2. El valor coincide con el que el PDF de la liquidación final imprime en la
   deducción "Préstamo PRE-{n} — concepto" de ese mismo préstamo.
3. `prestamo_id` y los demás campos del array no cambian.
4. Una liquidación sin préstamos descontados sigue devolviendo `prestamos: []`.
5. `DELETE …/{id}/pago`, si devuelve el array, lo hace con el mismo campo.
6. Nada más de la respuesta del pago cambia.

## Qué hace el front mientras tanto

El toast sigue diciendo "Préstamo #{prestamo_id}". Se cambia a
`numero_comprobante` en cuanto llegue, sin más trabajo que leer el campo.
