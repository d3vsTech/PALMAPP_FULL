# Cosecha en JORNAL_FIJO: dónde queda la tarifa y qué paga la nómina

**Pedido del frontend.** 2026-12-21.
**Estado:** atendido el 2026-12-21. Respuesta en
[RESPUESTA_FRONT_COSECHA_JORNAL_FIJO_EN_NOMINA.md](./RESPUESTA_FRONT_COSECHA_JORNAL_FIJO_EN_NOMINA.md)
y contrato definitivo en
[ENTREGA_FRONT_COSECHA_JORNAL_FIJO.md](./ENTREGA_FRONT_COSECHA_JORNAL_FIJO.md): la nómina
paga la tarifa completa a cada cosechero, los contratistas entran al jornal único y
"Validar cosecha" solo es obligatorio con cosechas por kilo.

## 1. Qué cambió en la pantalla

Configuración → Precios de labores ahora respeta el `tipo_pago` de la labor COSECHA.

Antes mostraba siempre la tabla "Precios de cosecha" por lote y sublote, y cuando el
admin pasaba la labor a `JORNAL_FIJO` le **sumaba** abajo un acordeón con el valor por
jornal. Se veían las dos cosas a la vez y el admin no sabía cuál regía.

Ahora se muestra una sola, en el mismo lugar de la lista:

| `labores.tipo_pago` de COSECHA | Qué ve el admin | Dónde escribe |
|---|---|---|
| `POR_PALMA` | Tabla por lote y sublote, precio por kg | `POST`/`PUT /precios-cosecha` |
| `JORNAL_FIJO` | Un solo campo, valor por jornal | `PUT /labores/{id}` con `precio_palma` |

Lo mismo se aplicó a FERTILIZACION: escala de abonada por gramos, o valor por jornal.

Ninguno de los dos valores se borra al cambiar el `tipo_pago`. Si el admin vuelve atrás,
los precios por kg y la escala siguen ahí.

## 2. Lo que el contrato ya resuelve

No hace falta responder esto, queda como referencia de lo que el front asume.

- [LABORES_JORNALES.md §3](./LABORES_JORNALES.md) tabla de fuentes de precio:
  `COSECHA | JORNAL_FIJO | n/a — usa labor.precio_palma`.
- [API_PARAMETRICAS.md §4](./API_PARAMETRICAS.md): en las labores fijas del sistema el
  `PUT /labores/{id}` acepta `tipo_pago`, `precio_palma` y `estado`.
- [API_OPERACIONES.md §Cosecha](./API_OPERACIONES.md): con COSECHA en `JORNAL_FIJO`,
  `registro_cosecha.valor_total` es la tarifa plana, el `peso_confirmado` se guarda como
  tracking pero no entra al cálculo, el reparto en cuadrilla sigue siendo
  `valor_total / N`, y sin tarifa por ningún lado se guarda `0.00` con la advertencia
  `SIN_TARIFA_COSECHA`.

Con eso, la operación está clara.

## 3. La pregunta

**¿Qué paga la nómina por una cosecha registrada mientras la labor COSECHA está en
`tipo_pago = JORNAL_FIJO`?**

El valor de la operación es de referencia, no el que se liquida. Eso lo dice
[INVESTIGACION_CALCULO_OPERACIONES.md §2](./INVESTIGACION_CALCULO_OPERACIONES.md):
`CosechaCalculationService::calcular()` produce "un valor de referencia operativo
visible en el resumen de la planilla, NO el valor final de nómina".

Y el valor final, según [API_NOMINA.md §3](./API_NOMINA.md), se arma siempre por gajos:

> La nómina paga la cosecha por gajos (`gajos / N × promedio kg/gajo × precio del lote
> del año`), nunca por kilos.

Esa fórmula lee `precios_cosecha`, que es justo la tabla que en `JORNAL_FIJO` deja de
aplicar. En toda la sección de cosecha de `API_NOMINA.md` no aparece la palabra
`JORNAL_FIJO`, así que no sabemos si `NominaCalculationService` tiene una rama para este
caso o si sigue liquidando por gajos aunque la operación haya quedado en tarifa plana.

Si sigue por gajos, el admin configura un valor por jornal, lo ve reflejado en la
planilla, y la quincena paga otra cosa. Sin precio en `precios_cosecha` para ese lote y
año, además, pagaría cero.

## 4. Casos concretos a confirmar

Labor COSECHA del tenant en `tipo_pago = JORNAL_FIJO`, `precio_palma = 60.000`.
Cuadrilla de 2, 120 gajos, lote sin fila en `precios_cosecha` para el año.

1. ¿Cuánto liquida la nómina a cada cuadrillero: 30.000 por la tarifa plana, o 0 por no
   haber precio de lote?
2. ¿El paso "Validar cosecha" del wizard sigue exigiendo promedios kg/gajo de ese lote,
   cuando en tarifa plana los kilos no entran al cálculo?
3. Si una quincena mezcla cosechas de antes del cambio de `tipo_pago` con cosechas de
   después, ¿qué manda: el `tipo_pago` vigente al liquidar, o el modo con el que se
   calculó cada `registro_cosecha`? Lo segundo necesitaría un snapshot por registro.
4. `SIN_TARIFA_COSECHA` avisa al crear la operación. ¿La nómina avisa algo equivalente
   al liquidar, para que el front lo muestre en el preview?

## 5. Qué necesita el front

Según la respuesta:

- **Si la nómina ya respeta la tarifa plana:** nada de código. Basta con que
  `API_NOMINA.md` lo diga, y lo reflejamos en la ayuda de la pantalla.
- **Si la nómina sigue liquidando por gajos:** avísanos y ponemos un aviso en
  Configuración diciendo que el valor por jornal solo afecta el resumen de la planilla,
  no lo que se paga. No queremos dejar un campo que parece configurar el pago y no lo
  hace.
- **Si hace falta un snapshot del modo por `registro_cosecha`:** dinos el nombre del
  campo y lo mostramos en el detalle de la cosecha, para que el supervisor sepa con qué
  criterio quedó registrada.
