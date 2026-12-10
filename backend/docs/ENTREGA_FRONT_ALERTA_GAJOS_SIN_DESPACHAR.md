# Entrega front — Aviso de gajos sin despachar: qué se paga y qué no

**Fecha:** 2026-12-10 · **Backend:** listo, sin migraciones ni permisos nuevos · **Referencia:** [API_NOMINA §4.4 y §4.5](./API_NOMINA.md)

## Qué pasaba

En "Liquidar colaborador" (segunda quincena de septiembre de 2026, tenant 5) la cosecha C-1926 del 30 de septiembre tenía 159 gajos sin cargar a ningún camión. La tabla la liquidaba completa ($41.340 para el colaborador) y la sumaba al total, pero el aviso de abajo decía:

> **168 gajos sin despachar en 1 cosecha.** Esos gajos están reportados en la planilla pero no cargados a ningún camión, así que **no se van a pagar en esta liquidación**…
> 2026-09-30 · Bambu · Bambu 1: se pagarán 0 de 159 gajos

La tabla tenía razón y el aviso no:

| Lo que decía | Por qué estaba mal |
|---|---|
| "se pagarán 0 de 159" | Se armaba con `gajos_asignados_a_viajes` (0). La nómina paga `gajos_reconteo ?? gajos_reportados`: una cosecha sin camión no tiene reconteo y se pagan los 159. |
| "168 gajos en 1 cosecha" | 168 = 159 de la cosecha alertada + 9 gajos de clavijos de otras cosechas (`BAJA`). El "1 cosecha" contaba solo las `ALTA`. |
| "no se van a pagar" | Solo es cierto cuando la cosecha está cargada **a medias** (250 de 400 en un camión y 150 sin camión): ahí se pagan 250. |

**Lo que se paga no cambió.** Cambió lo que el backend informa, para que el front no tenga que deducirlo.

## Qué cambió en el backend

Todo es aditivo salvo un valor (marcado ⚠).

### `GET /nomina-empleado/{id}/preview` → `alertas_cosecha`

```json
"alertas_cosecha": {
  "total_alta": 1,
  "total_baja": 8,
  "total_gajos_pendientes_enviar": 168,
  "total_gajos_pendientes_alta": 159,
  "total_gajos_fuera_de_liquidacion_alta": 0,
  "mensaje": "159 gajos sin despachar en 1 cosecha. Se liquidan completos sobre lo reportado en la planilla; falta cargar la fruta a un camión.",
  "cosechas": [
    {
      "cosecha_id": 1926,
      "fecha": "2026-09-30",
      "lote": "Bambu",
      "sublote": "Bambu 1",
      "gajos_reportados": 159,
      "gajos_asignados_a_viajes": 0,
      "gajos_pendientes_enviar": 159,
      "gajos_a_liquidar": 159,
      "gajos_fuera_de_liquidacion": 0,
      "se_liquida_completa": true,
      "alerta_despacho": "ALTA",
      "mensaje": "159 gajos sin cargar a ningún camión. Se liquidan los 159 reportados en la planilla: falta despachar la fruta.",
      "ajuste_gajos": null
    }
  ]
}
```

| Campo nuevo | Dónde | Significado |
|---|---|---|
| `gajos_a_liquidar` | cada cosecha | Gajos de la cosecha completa que la nómina paga (antes de repartir entre la cuadrilla). |
| `gajos_fuera_de_liquidacion` | cada cosecha | Gajos sin camión que **no** se pagan. `0` si la cosecha nunca se cargó. |
| `se_liquida_completa` | cada cosecha | `true` cuando `gajos_fuera_de_liquidacion = 0`. |
| `mensaje` | cada cosecha | Texto listo para la línea de la cosecha. |
| `total_gajos_pendientes_alta` | raíz | Gajos pendientes de las cosechas `ALTA`. Es la cifra que va con `total_alta`. |
| `total_gajos_fuera_de_liquidacion_alta` | raíz | De esos, los que no se pagan. |
| `mensaje` | raíz | Texto del aviso; `null` si `total_alta = 0`. |

`total_gajos_pendientes_enviar` sigue igual (todas las cosechas, `ALTA` y `BAJA`).

### `advertencia` de `POST /liquidar`, `PUT /liquidacion` y `POST /nominas/{id}/cerrar`

- ⚠ `total_gajos_pendientes_enviar` cuenta ahora **solo las cosechas `ALTA`** (las mismas de `cosecha_ids`). Antes incluía los clavijos.
- Nuevo `total_gajos_fuera_de_liquidacion`.
- Nuevo `mensaje`, igual a `texto` (`texto` se conserva).
- El texto distingue los dos casos:
  - nada quedó fuera: *"Se liquidó con 159 gajos sin despachar en 1 cosecha. Se pagaron completos sobre lo reportado en la planilla; falta cargar la fruta a un camión."*
  - algo quedó fuera: *"Se liquidó con 150 gajos sin despachar en 1 cosecha: 150 gajos quedaron fuera de la liquidación. Carga la fruta al camión y vuelve a liquidar para incluirlos."*

### `GET /nominas/{id}/validar-cosecha`

- Cada `cosechas[]` trae `gajos_fuera_de_liquidacion`.
- El resumen trae `total_gajos_fuera_de_liquidacion` (de todas las cosechas con pendientes, igual que `total_gajos_pendientes_enviar`).

## Qué hay que hacer en el front

1. **Aviso de "Liquidar colaborador" (editor de liquidación).**
   - Título: pintar `alertas_cosecha.mensaje`. Si se arma en el cliente, usar `total_gajos_pendientes_alta` con `total_alta`; **no** `total_gajos_pendientes_enviar`.
   - Quitar el texto fijo "así que no se van a pagar en esta liquidación".
   - Línea por cosecha (solo las `ALTA`): `{fecha} · {lote} · {sublote}: {mensaje}`. Quitar "se pagarán {gajos_asignados_a_viajes} de {gajos_reportados}".
   - Tono: si `total_gajos_fuera_de_liquidacion_alta = 0` el aviso es informativo (falta despachar); si es `> 0`, es el de siempre (hay gajos que no se pagan).
2. **Toast tras liquidar y pantalla de resultado del cierre.** Seguir pintando `advertencia.texto` (o `mensaje`); el texto ya viene corregido.
3. **Banner de Validar Cosecha (paso 3).** El título no cambia. El cuerpo depende de `total_gajos_fuera_de_liquidacion`:
   - `> 0`: *"{total_gajos_fuera_de_liquidacion} de esos gajos no entran en la liquidación. Cárgalos a un viaje y vuelve a liquidar."*
   - `= 0`: *"Se liquidan completos sobre lo reportado en la planilla; falta despacharlos."*
4. **Diálogo de cierre.** Hoy dice que los gajos "quedarán fuera de la liquidación de forma permanente". Decirlo solo con `total_gajos_fuera_de_liquidacion > 0` y con esa cifra; si es 0, avisar únicamente que hay fruta sin despachar.

## Cómo queda el caso de septiembre

> ⚠️ **159 gajos sin despachar en 1 cosecha. Se liquidan completos sobre lo reportado en la planilla; falta cargar la fruta a un camión.**
> 2026-09-30 · Bambu · Bambu 1: 159 gajos sin cargar a ningún camión. Se liquidan los 159 reportados en la planilla: falta despachar la fruta.

## Lo que no cambia y conviene saber

- Los 9 gajos de clavijos de las otras cosechas (198→197, 208→206…) sí quedan fuera de la liquidación, pero son `BAJA`: no disparan el aviso y ya se ven en la columna "Racimos" con la flecha.
- Cuando esa fruta se cargue a un camión, `gajos_reconteo` pasa a ser lo cargado. Si se cargan los 159, nada cambia; si se cargan menos, la cosecha pasa a "cargada a medias" y el aviso dirá cuántos quedan fuera.
- La columna "Total cosecha" de la tabla ($88.404 el día 30) no coincide con 2 × el jornal ($82.680): los números cuadran con 159 × 13,9 × $40, un promedio distinto al de "Prom. lote" (13,0000). Queda por revisar aparte; no es parte de esta entrega.
