# Entrega al front — Pestaña "Pagos" en la ficha del colaborador (2026-12-14)

> Para el equipo de front. Pidieron poder consultar los pagos de un solo colaborador. No hay endpoint nuevo: el que ya usa la ficha, `GET /api/v1/tenant/colaboradores/{id}`, trae ahora el bloque **`data.pagos`** con una fila por nómina, el total general y la paginación. Contrato completo: [API_COLABORADORES.md §13](API_COLABORADORES.md).

---

## 1. Qué llega

```json
{
  "data": {
    "id": 64,
    "...": "la ficha de siempre",
    "pagos": {
      "filas": [
        {
          "id": 1397,
          "nomina_id": 124,
          "nomina": { "estado": "CERRADA", "etiqueta": null, "tipo_pago": "QUINCENAL", "anio": 2026, "mes": 3, "quincena": 1, "historico": false },
          "periodo": { "label": "Marzo 2026 – Primera quincena (1 al 15)", "fecha_inicio": "2026-03-01", "fecha_fin": "2026-03-15" },
          "salario_tipo": "VARIABLE",
          "estado": "LIQUIDADO",
          "pagado": true,
          "fecha_liquidacion": "2026-03-16",
          "fecha_pago": "2026-03-17",
          "dias_trabajados": 15,
          "devengado": 1074547.5,
          "auxilio_transporte": 124547.5,
          "deducciones": 72000,
          "neto": 1002547.5,
          "desprendible_disponible": true
        }
      ],
      "totales": {
        "nominas": 24, "liquidadas": 23, "pendientes": 1,
        "devengado": 25800000, "auxilio_transporte": 2988000, "deducciones": 1720000,
        "neto": 24080000, "neto_pagado": 23078000, "neto_por_pagar": 1002000
      },
      "meta": { "current_page": 1, "last_page": 2, "per_page": 15, "total": 24 }
    }
  }
}
```

Lo que pidieron, columna por columna:

| Pidieron | Campo |
|---|---|
| Período | `periodo.label` (el mismo texto del desprendible), más `periodo.fecha_inicio` / `fecha_fin` |
| Fecha de pago | `fecha_pago` |
| Estado | `estado` de la fila (`PENDIENTE` / `LIQUIDADO`), `nomina.estado` (`BORRADOR` / `EN_PROGRESO` / `CERRADA`) y `pagado` (`true`/`false`) |
| Total devengado | `devengado` |
| Total deducido | `deducciones` |
| Neto pagado | `neto` |
| Id para el desprendible | **`id`** (ver §3) |
| Total general | `pagos.totales` |

## 2. Cuatro cosas que cambian respecto a lo pedido

1. **El desprendible se abre con `id`, no con `nomina_id`.** El desprendible es por colaborador dentro de la nómina, así que su ruta usa el id de esa fila: `GET /nomina-empleado/{id}/desprendible` (JSON), `/desprendible/pdf` (`?inline=1` para imprimir) y `POST …/desprendible/whatsapp`. `nomina_id` sirve para navegar a la nómina. Mostrar el enlace solo si `desprendible_disponible` es `true`; en una fila `PENDIENTE` esas rutas responden 409 `EMPLEADO_NO_LIQUIDADO`.
2. **`pagos` puede venir `null`.** Es dato de nómina: solo lo recibe quien tiene el permiso `nomina.ver`. Sin ese permiso la ficha responde igual que siempre y `pagos` es `null` → **ocultar la pestaña**. Ojo: `null` es "sin permiso"; un colaborador sin nóminas trae `filas: []` y totales en cero.
3. **Fecha de pago = cierre de la nómina.** La nómina no guarda una fecha de giro por colaborador. Se considera pagado lo liquidado en una nómina `CERRADA` (la misma regla de los indicadores de nómina), y `fecha_pago` es la fecha de ese cierre; en nóminas históricas importadas es la fecha de pago del archivo. Si la fila está liquidada pero la nómina sigue abierta: `pagado: false`, `fecha_pago: null`. Sugerencia de badge: `pagado` → "Pagado"; `LIQUIDADO` sin pagar → "Liquidado"; `PENDIENTE` → "Pendiente".
4. **Fila `PENDIENTE` = dinero en `null`.** `dias_trabajados`, `devengado`, `auxilio_transporte`, `deducciones` y `neto` van `null` (todavía no hay liquidación). Pintar "—", no "$0".

`devengado` ya incluye bonificaciones, vacaciones compensadas y auxilio de transporte, así que `devengado − deducciones = neto` (`auxilio_transporte` es informativo, no se suma otra vez). Los valores son los guardados al liquidar, los mismos del desprendible.

## 3. Paginar y filtrar

Sin parámetros llega la primera página (15 filas, la nómina más reciente primero). Para cambiar de página o filtrar se repite el mismo GET de la ficha con:

| Parámetro | Valores | Default |
|---|---|---|
| `pagos_page` | entero ≥ 1 | `1` |
| `pagos_per_page` | 1 a 100 | `15` |
| `pagos_anio` | año, ej. `2026` | todos |
| `pagos_estado` | `PENDIENTE` o `LIQUIDADO` | todos |

```
GET /api/v1/tenant/colaboradores/64?pagos_anio=2026&pagos_page=2
```

- `pagos.totales` es el total de **todo lo que cumple los filtros**, no de la página: no cambia al pasar de página, sí al filtrar por año.
- `neto_pagado` = lo de nóminas cerradas; `neto_por_pagar` = liquidado en nóminas todavía abiertas.
- Un parámetro inválido responde 422 con el error por campo (`errors.pagos_anio`, etc.).

## 4. Qué no incluye

Solo nómina. Prima, cesantías, intereses, vacaciones pagadas por comprobante y liquidación final son del módulo de Liquidaciones y no salen aquí. `GET /colaboradores/{id}/wizard-init` (el del formulario de edición) tampoco trae `pagos`.
