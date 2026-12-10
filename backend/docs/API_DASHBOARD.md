# API — Dashboard Tenant

Documentación del endpoint de **Dashboard** para la app de finca (vista
principal del usuario tenant). Devuelve en una sola respuesta los cuatro
bloques que pinta la pantalla:

1. Indicadores principales (producción total + promedio kg/gajo).
2. Promedio kg por lote.
3. Viajes finalizados (gráfico de barras).
4. Lluvias (precipitaciones).

Todos los datos están aislados automáticamente por tenant (multi-tenancy
basado en `tenant_id`).

---

## `GET /api/v1/tenant/dashboard`

### Headers

| Header          | Valor                | Requerido |
|-----------------|----------------------|-----------|
| Authorization   | `Bearer {jwt}`       | Sí        |
| X-Tenant-Id     | `{tenant_id}`        | Sí        |
| Accept          | `application/json`   | Sí        |

### Permiso requerido

`dashboard.ver` — el rol **ADMIN** ya lo tiene asignado por defecto.
Para cualquier otro usuario debe asignarse explícitamente.

### Query params

| Param          | Tipo               | Default                               | Descripción |
|----------------|--------------------|---------------------------------------|-------------|
| `periodo`      | string             | `semanal`                             | Uno de: `semanal`, `quincenal`, `mensual`, `anual`, `personalizado` |
| `mes`          | `YYYY-MM`          | mes en curso                          | Ancla de `mensual` y `quincenal`: fija el mes del rango |
| `quincena`     | `1` \| `2`         | según hoy (día 1–15 → `1`, 16+ → `2`) | Ancla de `quincenal`: `1` = del 1 al 15, `2` = del 16 al último día del mes |
| `anio`         | `YYYY` (2000–2100) | año en curso                          | Ancla de `anual` |
| `fecha_inicio` | `YYYY-MM-DD`       | —                                     | **Requerido** si `periodo=personalizado` |
| `fecha_fin`    | `YYYY-MM-DD`       | —                                     | **Requerido** si `periodo=personalizado`. Debe ser `>= fecha_inicio` |

Las anclas son opcionales: sin ellas cada período se resuelve sobre **hoy**.
Un parámetro que no aplica al período pedido se ignora sin validarlo (`mes`
con `semanal`, `anio` con `mensual`, `fecha_inicio` con `quincenal`, …).

### Resolución de los presets

| `periodo`       | Rango calculado por el backend | Ancla opcional |
|-----------------|--------------------------------|----------------|
| `semanal`       | Semana en curso (lunes a domingo) | — |
| `quincenal`     | Q1 = día 1 al 15; Q2 = día 16 al **último día del mes por calendario** (28, 29, 30 ó 31). Sin ancla, la quincena en curso | `mes`, `quincena` |
| `mensual`       | Día 1 al último día del mes. Sin ancla, el mes en curso | `mes` |
| `anual`         | 1 de enero al 31 de diciembre. Sin ancla, el año en curso | `anio` |
| `personalizado` | Usa los `fecha_inicio` y `fecha_fin` enviados | — |

> **Mismo calendario que Operaciones y Viajes (2026-11-03).** El rango lo
> calcula `App\Support\RangoPeriodo`, el de `GET /operaciones/indicadores`
> ([API_OPERACIONES.md §2.2.1](./API_OPERACIONES.md)) y `GET /viajes/indicadores`
> ([API_VIAJES.md §5.9](./API_VIAJES.md)), para que los tres módulos muestren el
> mismo período. **Cambia `quincenal`:** antes era "los últimos 15 días
> terminando hoy"; ahora es la quincena calendario (Q1/Q2). `semanal`,
> `mensual` y `personalizado` resuelven igual que antes. El Dashboard conserva
> sus nombres `fecha_inicio`/`fecha_fin` (Operaciones usa `fecha_desde`/`fecha_hasta`).

### Ejemplos de request

```bash
# Tab "Semanal" (default si no se envía periodo)
GET /api/v1/tenant/dashboard?periodo=semanal

# Tab "Quincenal": quincena en curso (Q1 o Q2 según el día de hoy)
GET /api/v1/tenant/dashboard?periodo=quincenal

# Segunda quincena de mayo: 16 al 31
GET /api/v1/tenant/dashboard?periodo=quincenal&mes=2026-05&quincena=2

# Tab "Mensual": mes en curso
GET /api/v1/tenant/dashboard?periodo=mensual

# Febrero de 2026 completo (1 al 28)
GET /api/v1/tenant/dashboard?periodo=mensual&mes=2026-02

# Todo 2025
GET /api/v1/tenant/dashboard?periodo=anual&anio=2025

# Selector personalizado
GET /api/v1/tenant/dashboard?periodo=personalizado&fecha_inicio=2026-04-01&fecha_fin=2026-04-26
```

### Respuesta `200 OK`

```json
{
  "data": {
    "periodo": {
      "tipo":         "semanal",
      "fecha_inicio": "2026-04-20",
      "fecha_fin":    "2026-04-26"
    },
    "indicadores": {
      "produccion_total_kg":    27150.00,
      "promedio_kg_gajo":       13.374,
      "produccion_pesada_kg":   19250.00,
      "produccion_estimada_kg": 7900.00
    },
    "lotes": [
      { "id": 19, "codigo": "L-019", "nombre": "Bambu",        "kg_promedio": 12.5, "origen": "ULTIMO_PROMEDIO_LOTE", "mediciones": 0 },
      { "id": 20, "codigo": "L-020", "nombre": "Marsella",     "kg_promedio": 14.0, "origen": "BASCULA",              "mediciones": 3 },
      { "id": 21, "codigo": "L-021", "nombre": "Siembra 2012", "kg_promedio": 12.3, "origen": "BASELINE",             "mediciones": 0 },
      { "id": 25, "codigo": "L-025", "nombre": "primero",      "kg_promedio": 0,    "origen": null,                   "mediciones": 0 }
    ],
    "viajes": [
      { "id": 45, "remision": "V-001", "peso_viaje": 4500.00, "fecha_viaje": "2026-04-22" },
      { "id": 46, "remision": "V-002", "peso_viaje": 3800.00, "fecha_viaje": "2026-04-23" },
      { "id": 47, "remision": "V-003", "peso_viaje": 4150.00, "fecha_viaje": "2026-04-24" },
      { "id": 48, "remision": "V-004", "peso_viaje": 3700.00, "fecha_viaje": "2026-04-25" }
    ],
    "lluvias": {
      "semana_actual_mm":              145.0,
      "semana_anterior_mm":            182.0,
      "mes_actual_mm":                 520.0,
      "promedio_mensual_historico_mm": 485.0
    }
  }
}
```

### Estructura del objeto `data`

#### `periodo`
| Campo          | Tipo         | Descripción |
|----------------|--------------|-------------|
| `tipo`         | string       | El `periodo` pedido (`semanal` cuando no se envió) |
| `fecha_inicio` | `YYYY-MM-DD` | Fecha inicial efectiva del rango (resuelta del preset y su ancla, o tomada del input) |
| `fecha_fin`    | `YYYY-MM-DD` | Fecha final efectiva del rango |

#### `indicadores`
| Campo                  | Tipo   | Descripción |
|------------------------|--------|-------------|
| `produccion_total_kg`    | number | Kilos de las cosechas aprobadas del rango: `produccion_pesada_kg + produccion_estimada_kg`. Ver "De dónde salen los kilos" |
| `promedio_kg_gajo`       | number | `produccion_total_kg / gajos` de la plantación en el rango (gajos = `gajos_reconteo`, si no `gajos_reportados`). `0` si no hay producción |
| `produccion_pesada_kg`   | number | 🆕 Parte que ya pasó por báscula: pesaje a mano (`peso_confirmado`) + viajes FINALIZADOS |
| `produccion_estimada_kg` | number | 🆕 Parte todavía sin pesar (cosecha sin viaje, o viaje sin finalizar), valorada con el promedio del lote |

#### `lotes` (array)
| Campo          | Tipo           | Descripción |
|----------------|----------------|-------------|
| `id`           | int            | Identificador real del lote |
| `codigo`       | string         | Código UI generado: `L-001`, `L-002`, … (padding a 3 dígitos del id) |
| `nombre`       | string         | Nombre del lote (ej. "Marsella") |
| `kg_promedio`  | number         | Promedio kg/gajo del lote para el rango, 2 decimales. `0` si el lote no tiene ningún dato |
| `origen`       | string \| null | 🆕 De dónde sale `kg_promedio` (tabla siguiente). `null` cuando es `0` |
| `mediciones`   | int            | 🆕 Viajes homogéneos del rango que alimentan el promedio. Mayor que `0` solo con `origen = BASCULA` |

| `origen`               | Qué es `kg_promedio` | Cómo rotularlo |
|------------------------|----------------------|----------------|
| `BASCULA`              | Promedio de las mediciones de `promedio_lote` del rango (viajes homogéneos: `peso_viaje / gajos`) | "medido en el período" |
| `PESO_CONFIRMADO`      | Sin báscula en el rango, pero con cosechas pesadas a mano: `Σ peso_confirmado / Σ gajos` | "pesaje manual" |
| `ULTIMO_PROMEDIO_LOTE` | Sin mediciones en el rango: la última medición anterior del lote | "última medición" |
| `BASELINE`             | El lote nunca se ha pesado: el valor inicial que configuró la finca para el año | "valor inicial" |
| `null`                 | Sin ningún dato | "sin datos" |

> Se devuelven **todos los lotes activos** del tenant, con o sin cosecha en
> el rango. Un lote solo sale con `kg_promedio: 0` cuando no tiene mediciones,
> ni pesaje a mano, ni baseline.

#### De dónde salen los kilos (2026-12-10)

> **Corrección.** Hasta el 2026-12-10 los dos bloques sumaban
> `registro_cosecha.peso_confirmado`, el pesaje a mano. El flujo normal no lo
> llena: la cosecha se reporta en gajos y el peso llega con la báscula del
> viaje, que queda en `promedio_lote`. El endpoint respondía `0` kg y todos los
> lotes en `0` aunque hubiera viajes finalizados (caso: tenant 5,
> `?periodo=mensual&mes=2026-09`, 17 viajes y 240.730 kg despachados).

Por cada cosecha activa de una planilla **APROBADA** con fecha en el rango:

1. Si tiene `peso_confirmado`, vale ese peso.
2. Si no, vale lo que pesaron sus viajes **FINALIZADOS**:
   `Σ gajos del detalle × promedio_aplicado`.
3. Los gajos que aún no pasan por báscula se estiman con
   `gajos × kg_promedio` del lote y se reportan aparte en
   `produccion_estimada_kg`.

`lotes[].kg_promedio` sale de `App\Services\PromedioLoteResolver`, la misma
regla con la que la nómina paga la cosecha: la báscula manda, sin mediciones
en el rango manda la última medición, y el baseline solo cuando el lote nunca
se ha pesado.

#### `viajes` (array)
| Campo          | Tipo         | Descripción |
|----------------|--------------|-------------|
| `id`           | int          | Identificador del viaje |
| `remision`     | string       | Número de remisión (ej. "V-001") |
| `peso_viaje`   | number       | Peso registrado en planta (kg) |
| `fecha_viaje`  | `YYYY-MM-DD` | Fecha del viaje |

> Solo se incluyen viajes con `estado = FINALIZADO` dentro del rango.

#### `lluvias`
| Campo                            | Tipo   | Descripción |
|----------------------------------|--------|-------------|
| `semana_actual_mm`               | number | mm acumulados en la semana actual (lunes a domingo) |
| `semana_anterior_mm`             | number | mm acumulados en la semana inmediatamente anterior |
| `mes_actual_mm`                  | number | mm acumulados en el mes actual (día 1 al último día) |
| `promedio_mensual_historico_mm`  | number | Promedio mensual histórico (`AVG` de la sumatoria por mes), excluyendo el mes actual |

> El bloque `lluvias` **NO** depende del filtro de fechas. Siempre devuelve
> los 4 valores tal cual.
>
> 🆕 **Planilla por predio (2026-12-01, PR-P2).** Puede haber varias planillas
> el mismo día, una por predio. La lluvia de un día es el **promedio** de los
> predios que la registraron (antes se sumaban las planillas, lo que con dos
> predios duplicaba la lluvia); semanas y meses suman esos promedios diarios.
> Con una sola planilla por día los valores son los mismos de siempre.
> Query opcional **`predio_id`** (int, predio del tenant; 422 si no existe):
> calcula el bloque solo con las planillas de ese predio. No afecta a
> `indicadores`, `lotes` ni `viajes`.

### Códigos de error

| Código | Cuándo |
|--------|--------|
| `401`  | JWT inválido o ausente |
| `403`  | Usuario sin permiso `dashboard.ver` o sin acceso al tenant |
| `422`  | Validación: `periodo` fuera de la lista; `mes`, `quincena` o `anio` mal formados; falta `fecha_inicio`/`fecha_fin` con `periodo=personalizado`; fecha mal formada o inexistente; `fecha_fin < fecha_inicio` |
| `500`  | Error interno (incluye campo `error` con detalle) |

#### Respuesta `422`

Cuerpo de validación de Laravel: `message` lleva el primer error y `errors`
los errores por campo. Los textos son los mismos de Operaciones y Viajes.

| Caso | Campo | `message` |
|------|-------|-----------|
| `periodo` fuera de la lista | `periodo` | `Período no soportado: {valor}. Use semanal, quincenal, mensual, anual, personalizado.` |
| `mes` no cumple `YYYY-MM` (`2026-5`, `2026-13`, `2026-05-01`) | `mes` | `El mes debe venir como 2026-05.` |
| `quincena` distinta de `1` ó `2` | `quincena` | `La quincena debe ser 1 o 2.` |
| `anio` no es un entero entre 2000 y 2100 | `anio` | `El año está fuera de rango.` |
| `personalizado` sin `fecha_inicio` / `fecha_fin` | el que falte | `La fecha de inicio es obligatoria cuando el periodo es personalizado.` / `La fecha de fin es obligatoria cuando el periodo es personalizado.` |
| Fecha mal formada o inexistente (`01/03/2026`, `tomorrow`, `2026-02-30`) | la fecha | `La fecha de inicio debe venir como 2026-05-01.` / `La fecha de fin debe venir como 2026-05-01.` |
| `fecha_fin < fecha_inicio` | `fecha_fin` | `La fecha de fin debe ser igual o posterior a la fecha de inicio.` |

```json
{
  "message": "La fecha de fin es obligatoria cuando el periodo es personalizado.",
  "errors": {
    "fecha_fin": ["La fecha de fin es obligatoria cuando el periodo es personalizado."]
  }
}
```

**500 — error interno:**
```json
{
  "message": "Error al cargar el dashboard",
  "error":   "SQLSTATE[...]"
}
```

### Reglas de negocio aplicadas

1. **Producción y promedios** cuentan únicamente cosechas activas
   (`registro_cosecha.estado = true`) cuya operación está en estado
   `APROBADA`. Las operaciones en `BORRADOR` se excluyen del cálculo. Los
   kilos salen del pesaje a mano, de la báscula de los viajes finalizados y,
   para lo que aún no se pesa, del promedio del lote (ver "De dónde salen los
   kilos").
2. **Viajes** se filtran por `estado = FINALIZADO`. Otros estados
   (`CREADO`, `EN_CAMINO`, `EN_PLANTA`) no aparecen.
3. **Lotes sin producción** en el rango aparecen igualmente, con su
   promedio vigente (`origen` `ULTIMO_PROMEDIO_LOTE` o `BASELINE`); `0` solo
   si el lote no tiene ningún dato.
4. **Lluvias** son fijas (semana / mes / histórico) — no responden al
   filtro del frontend.
5. El campo `lotes[].codigo` se genera dinámicamente a partir del `id`
   (`L-001`, `L-002`, …). Es **solo para UI**: usá `id` como clave o
   identificador real.
6. **El período** se resuelve con el calendario compartido
   (`App\Support\RangoPeriodo`): quincena calendario, último día del mes por
   calendario y fechas `YYYY-MM-DD` estrictas (`2026-02-30` es 422; antes se
   desbordaba a marzo en silencio).

### Notas para el frontend

- Los tabs **Semanal / Quincenal / Mensual / Anual** envían
  `?periodo=semanal|quincenal|mensual|anual` SIN más parámetros: es el
  período en curso.
- Para navegar a un período pasado se reenvía la ancla: `mes` (y `quincena`
  para el quincenal) o `anio`. Ej.: `?periodo=quincenal&mes=2026-05&quincena=1`.
- El selector custom envía
  `?periodo=personalizado&fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD`.
- El default cuando no se envía `periodo` es `semanal`.
- `periodo.tipo` + `periodo.fecha_inicio`/`fecha_fin` sirven para rotular el
  rango que se está mostrando; es el mismo rango que devuelven
  `/operaciones/indicadores` y `/viajes/indicadores` con los mismos parámetros.
- El campo `produccion_total_kg` ya viene en kg con 2 decimales —
  formatear con separador de miles en UI.
- `promedio_kg_gajo` viene con 3 decimales para no perder precisión en
  cifras pequeñas (ej. `0.131`).
- 🆕 Cuando `produccion_estimada_kg > 0`, parte de la producción todavía no
  pasó por báscula: conviene decirlo bajo la cifra ("incluye 7.900 kg
  estimados, pendientes de pesar").
- 🆕 `lotes[].origen` permite rotular el promedio de cada lote ("última
  medición", "valor inicial") en vez de mostrar todos como medidos en el
  período. Detalle en [ENTREGA_FRONT_DASHBOARD_E_INSIGHTS_LEGIBLES.md](./ENTREGA_FRONT_DASHBOARD_E_INSIGHTS_LEGIBLES.md).
- El gráfico de barras de **Viajes** debe usar `remision` como label en X
  y `peso_viaje` como valor.

### Dónde vive

- Validación y rango: `App\Http\Requests\Dashboard\DashboardFilterRequest` (`rango()`) sobre `App\Support\RangoPeriodo`.
- Agregados: `App\Services\DashboardService::obtenerDashboard()`.
- Kilos de la cosecha y promedio por lote: `App\Services\ProduccionCosechaService` (compartido con el snapshot de Insights IA) sobre `App\Services\PromedioLoteResolver`.
- Tests: `tests/Unit/Http/Requests/Dashboard/DashboardFilterRequestTest` (validación y rango, sin BD),
  `tests/Unit/Support/RangoPeriodoTest` (calendario),
  `tests/Unit/Services/ProduccionCosechaServiceTest` (valoración de kilos, sin BD),
  `tests/Feature/Api/Dashboard/DashboardPeriodoTest` (end to end, CI).
- Verificación en prod: `verificacion_dashboard_promedio_lote.sql` (solo lectura; el bloque 1 es la tarjeta "Promedio por lote" esperada y el bloque 2 los indicadores).
