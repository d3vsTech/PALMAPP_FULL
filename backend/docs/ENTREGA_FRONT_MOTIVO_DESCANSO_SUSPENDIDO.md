# Entrega al frontend — Qué novedad dejó sin descanso un domingo o festivo

**Fecha:** 2026-12-22 · **Backend:** con migración (`2026_12_22_000002`, una columna nueva) · **Rompe contrato:** no (un campo nuevo y un cambio de texto)

En el detalle de dominicales y festivos, un día sin descanso remunerado salía rotulado como "Incapacidad" aunque el colaborador estuviera, por ejemplo, en un permiso no remunerado. El backend ahora envía el nombre de la novedad real en un campo nuevo, `motivo`.

Referencia completa: [API_NOMINA.md](./API_NOMINA.md), sección "`motivo` — qué novedad dejó el día sin descanso".

---

## 1. Dónde llega

Las dos listas del detalle de descansos, una fila por domingo o festivo:

| Pantalla | Endpoint | Lista |
|---|---|---|
| Liquidación (preview) | `GET /api/v1/tenant/nomina-empleado/{nomina_empleado_id}/preview` | `data.detalle_dominicales_festivos[]` |
| Desprendible ya liquidado | El del desprendible de nómina | `data.detalle_descansos[]` |

## 2. Qué cambia

### 2.1 Campo nuevo: `motivo`

Texto listo para mostrar, o `null`.

| `resultado` | `motivo` |
|---|---|
| `SUSPENDIDO_INCAPACIDAD` | El nombre de la novedad: `"Permiso no remunerado"`, `"Incapacidad EPS"`, `"Suspensión disciplinaria"`, `"Licencia de maternidad"`… |
| `SUSPENDIDO_VACACIONES` | `"Vacaciones"` |
| `PAGADO`, `PERDIDO_INASISTENCIA` | `null` |

El nombre es el que la finca tiene en su catálogo de motivos de ausencia, así que puede ser un texto personalizado ("Permiso personal sin sueldo"). **No es un código**: no hay lista fija de valores.

### 2.2 `observacion` de los días suspendidos

Antes era un texto legal genérico. Ahora empieza por la novedad y dice por qué no hay descanso:

| Novedad | `observacion` |
|---|---|
| Incapacidad EPS o ARL, licencia de maternidad o paternidad | `"{motivo}: ese día se paga por la novedad, no como descanso remunerado (CST art. 173 num. 3)."` |
| Permiso no remunerado, suspensión disciplinaria | `"{motivo}: el contrato está suspendido ese día, no hay descanso remunerado (CST art. 51 y art. 173 num. 3)."` |

La de vacaciones, pagado y perdido no cambia.

### 2.3 Ejemplo

Domingo dentro de un permiso no remunerado:

```json
{
  "fecha": "2026-05-10",
  "tipo": "DOMINICAL",
  "resultado": "SUSPENDIDO_INCAPACIDAD",
  "motivo": "Permiso no remunerado",
  "valor_descanso": 0,
  "observacion": "Permiso no remunerado: el contrato está suspendido ese día, no hay descanso remunerado (CST art. 51 y art. 173 num. 3)."
}
```

### 2.4 Qué NO cambia

- El código `resultado`: `SUSPENDIDO_INCAPACIDAD` sigue llegando igual. Pese al nombre, cubre toda novedad que suspende el descanso, no solo incapacidades.
- Ningún valor de dinero ni de días.
- Los demás campos de la fila y los parámetros de los endpoints.

---

## 3. Qué hay que hacer en el frontend

1. **Rótulo del día.** Si `motivo` viene con valor, mostrarlo como texto del estado, en lugar de traducir el código `resultado`.
2. **Detalle.** Mostrar `observacion` como tooltip o texto secundario.
3. **Color e ícono.** Seguir decidiéndolos con `resultado` (pagado, perdido, suspendido). No cambia.
4. **Suspendido sin `motivo`.** Cuando `resultado` es `SUSPENDIDO_INCAPACIDAD` y `motivo` es `null` o no viene, mostrar un rótulo neutro: **"Descanso suspendido"**. No mostrar "Incapacidad".
5. **No mapear valores de `motivo`.** Pintarlo tal cual llega.

## 4. Casos a tener presentes

| Caso | Qué llega |
|---|---|
| Fila liquidada antes de este cambio | `detalle_descansos[].motivo` en `null` y la `observacion` genérica anterior. Aplica el punto 4. Se completa si la fila se reliquida (nómina abierta). |
| Backend sin desplegar todavía | El campo `motivo` no viene. Tratarlo igual que `null`. |
| Permiso remunerado, licencia de luto, calamidad | No suspenden el descanso: el día llega `PAGADO` con `motivo: null`. |
| Varias novedades el mismo día | Se nombra una sola, la primera por fecha de inicio. |

## 5. Despliegue

El backend requiere `php artisan migrate` (columna `motivo` en `nomina_empleado_descanso`). El frontend puede publicarse antes o después: con los puntos 4 y 5 de §3 funciona en ambos órdenes.
