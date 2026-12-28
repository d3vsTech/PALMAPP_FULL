# API Insights — Diagnóstico Operativo con IA

> **Base URL:** `{{host}}/api/v1/tenant`
>
> **Headers requeridos en todas las peticiones:**
> ```
> Authorization: Bearer {jwt_token}
> X-Tenant-Id: {tenant_id}
> Content-Type: application/json
> ```

---

## 0. Visión general

Este módulo permite al usuario **generar un diagnóstico automatizado del estado operativo del tenant** para un período y un scope elegidos. El backend arma un snapshot agregado de datos operativos (producción, calidad, mano de obra, cobertura agronómica, clima, comparativa año-año), se lo pasa a Claude (Anthropic), y devuelve **alertas priorizadas con evidencia**, **hallazgos** y **recomendaciones accionables**.

Es un flujo **asíncrono**: el POST crea el registro y responde `202` con un `poll_url`; el frontend hace polling cada 2–3 segundos al `GET /insights/{id}` hasta que `estado === "COMPLETADO"` (o un estado terminal alternativo).

```
┌──────────────────┐     ┌────────────────────┐     ┌────────────────────┐     ┌──────────────────┐
│ POST /insights   │ ──▶ │ Backend: snapshot   │ ──▶ │ Claude analiza y   │ ──▶ │ Backend valida   │
│ periodo + scope  │     │ agregado (~30 KB)   │     │ devuelve JSON      │     │ (whitelist +     │
│                  │     │                     │     │ (alertas,          │     │  rangos + dedup) │
│                  │     │                     │     │  recomendaciones,  │     │                  │
│                  │     │                     │     │  hallazgos)        │     │                  │
└──────────────────┘     └────────────────────┘     └────────────────────┘     └────────┬─────────┘
                                                                                        │
                                                                                        ▼
                                                                              ┌──────────────────────┐
                                                                              │ Frontend hace        │
                                                                              │ polling y muestra    │
                                                                              │ el diagnóstico       │
                                                                              └──────────────────────┘
```

**Tiempos esperados:** 15–40 segundos por generación (snapshot 2–5s + llamada a Claude 10–30s + validación/persistencia <1s). Con `snapshot_hash` cacheado en ventana de 30 min, generaciones idénticas se responden en <100 ms sin llamar a Claude.

---

## 1. Flujo end-to-end recomendado para el frontend

```typescript
// 1. Usuario elige período + scope y aprieta "Generar diagnóstico"
const { data } = await api.post('/insights', {
  periodo_tipo: 'mensual',
  scope_tipo:   'TENANT',
});

// data.estado === 'PENDIENTE' | 'COMPLETADO' (si vino reused: true)
const insightId = data.id;

// 2. Si vino reused, ya tenemos el resultado
if (data.reused) {
  return await api.get(data.poll_url); // devuelve el insight completado directo
}

// 3. Polling hasta estado terminal
const insight = await esperarInsight(insightId);

if (insight.estado === 'COMPLETADO') {
  render(insight.alertas, insight.recomendaciones, insight.hallazgos);
} else {
  mostrarError(insight.error_mensaje);
}

// ── Helper de polling ────────────────────────────────
async function esperarInsight(id: number) {
  const DELAY   = 3000;      // 3 s
  const TIMEOUT = 300_000;   // 5 min
  const start   = Date.now();

  while (true) {
    const { data } = await api.get(`/insights/${id}`);

    if (data.estado === 'COMPLETADO' || data.estado === 'FALLIDO') {
      return data;
    }
    if (Date.now() - start > TIMEOUT) {
      throw new Error('Timeout esperando insight');
    }
    await new Promise(r => setTimeout(r, DELAY));
  }
}
```

---

## 2. Endpoints

### 2.1 Generar insight

```
POST /insights
```

**Permiso:** `insights.generar`

**Body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `periodo_tipo` | string | **Sí** | `SEMANAL`, `MENSUAL`, `ANUAL` o `CUSTOM` |
| `periodo_desde` | date (`YYYY-MM-DD`) | Solo si `periodo_tipo=CUSTOM` | Inicio del rango |
| `periodo_hasta` | date (`YYYY-MM-DD`) | Solo si `periodo_tipo=CUSTOM` | Fin del rango |
| `scope_tipo` | string | **Sí** | `TENANT`, `PREDIO` o `LOTE` |
| `scope_ref_id` | integer | Solo si `scope_tipo` es `PREDIO` o `LOTE` | ID del predio o lote (debe existir en el tenant y estar activo) |

**Rate limit:**
- 5 requests/minuto por usuario
- 30 requests/hora por tenant

**Idempotencia:** dentro de una ventana de 30 minutos, un segundo POST con el mismo `(scope_tipo, scope_ref_id, periodo_desde, periodo_hasta)` que ya generó un insight COMPLETADO devuelve el mismo `insight_id` sin llamar a Claude. La respuesta trae `reused: true`.

**Ejemplos:**

```json
// Preset mensual, todo el tenant
{ "periodo_tipo": "mensual", "scope_tipo": "TENANT" }

// Rango custom para un predio específico
{
  "periodo_tipo": "custom",
  "periodo_desde": "2026-06-01",
  "periodo_hasta": "2026-06-30",
  "scope_tipo": "PREDIO",
  "scope_ref_id": 3
}

// Diagnóstico solo del lote 7 del último año
{
  "periodo_tipo": "anual",
  "scope_tipo": "LOTE",
  "scope_ref_id": 7
}
```

**Respuesta 202 (encolado):**
```json
{
  "message": "Solicitud aceptada. La generación está en cola.",
  "data": {
    "id": 42,
    "estado": "PENDIENTE",
    "poll_url": "/api/v1/tenant/insights/42",
    "reused": false
  }
}
```

**Respuesta 200 (idempotente — se reusó un insight reciente):**
```json
{
  "message": "Reusando insight generado recientemente",
  "data": {
    "id": 40,
    "estado": "COMPLETADO",
    "poll_url": "/api/v1/tenant/insights/40",
    "reused": true
  }
}
```

> Si `reused === true`, el frontend puede pedir directamente `GET {poll_url}` — no hace falta polling.

---

### 2.2 Consultar estado / resultado (polling)

```
GET /insights/{id}
```

**Permiso:** `insights.ver`

**Respuesta 200 mientras se procesa:**
```json
{
  "data": {
    "id": 42,
    "estado": "PROCESANDO",
    "periodo_tipo": "MENSUAL",
    "periodo_desde": "2026-08-01",
    "periodo_hasta": "2026-08-31",
    "scope_tipo": "TENANT",
    "scope_ref_id": null,
    "prompt_version": "insights.v2",
    "modelo": null,
    "resumen_ejecutivo": null,
    "costo_estimado_usd": "0.000000",
    "intentos": 1,
    "procesado_at": null,
    "error_mensaje": null,
    "created_at": "2026-08-13T15:20:00+00:00"
  }
}
```

**Respuesta 200 (COMPLETADO — payload completo):**
```json
{
  "data": {
    "id": 42,
    "estado": "COMPLETADO",
    "periodo_tipo": "MENSUAL",
    "periodo_desde": "2026-08-01",
    "periodo_hasta": "2026-08-31",
    "scope_tipo": "TENANT",
    "scope_ref_id": null,
    "prompt_version": "insights.v2",
    "modelo": "claude-haiku-4-5-20251001",
    "resumen_ejecutivo": "En agosto la producción total cayó 12% frente a julio (28.400 kg vs 32.300 kg) impulsada principalmente por una caída del 24% en el Lote San Pedro. La calidad del fruto se mantiene en rangos aceptables salvo por 3 viajes con % podrido sobre umbral. Se detectan 2 empleados con exceso de horas extra semanales que superan el tope legal.",
    "costo_estimado_usd": "0.008421",
    "intentos": 1,
    "procesado_at": "2026-08-13T15:20:38+00:00",
    "error_mensaje": null,
    "created_at": "2026-08-13T15:20:00+00:00",
    "alertas": [
      {
        "id": 101,
        "severidad": "CRITICA",
        "dominio": "rendimiento_lotes",
        "titulo": "Caída del 24% en kg/gajo del Lote San Pedro",
        "descripcion": "El Lote San Pedro pasó de 5.8 kg/gajo en julio a 4.4 kg/gajo en agosto (delta −24%), muy por encima del umbral de alerta del 15% mes/mes.",
        "confianza": "0.910",
        "evidencia": {
          "lote_id": 3,
          "predio_id": 1,
          "fecha": "2026-08-31",
          "metrica": "kg_gajo",
          "valor": 4.4,
          "umbral": 5.8
        },
        "lote_id": 3,
        "predio_id": 1,
        "empleado_id": null,
        "viaje_id": null,
        "fecha_evidencia": "2026-08-31",
        "metrica": "kg_gajo",
        "valor": "4.4000",
        "umbral": "5.8000",
        "estado": "ACTIVA",
        "evidencia_verificada": true
      },
      {
        "id": 102,
        "severidad": "ALTA",
        "dominio": "friccion_laboral",
        "titulo": "EMP-042 con 18h extra en la semana 32 (excede tope CST)",
        "descripcion": "EMP-042 acumuló 18 horas extra en la semana 32, superando el tope legal de 12h/semana del CST colombiano.",
        "confianza": "0.950",
        "evidencia": {
          "empleado_id": 42,
          "metrica": "horas_extra_semanales",
          "valor": 18,
          "umbral": 12
        },
        "lote_id": null,
        "predio_id": null,
        "empleado_id": 42,
        "viaje_id": null,
        "fecha_evidencia": null,
        "metrica": "horas_extra_semanales",
        "valor": "18.0000",
        "umbral": "12.0000",
        "estado": "ACTIVA",
        "evidencia_verificada": true
      }
    ],
    "recomendaciones": [
      {
        "id": 55,
        "titulo": "Inspección fitosanitaria en Lote San Pedro",
        "descripcion": "La caída sostenida en kg/gajo sugiere posible incidencia de plagas o problemas nutricionales. Programar visita técnica en la próxima semana.",
        "dominio": "rendimiento_lotes",
        "accion_sugerida": "1) Muestreo de suelo y foliar. 2) Inspección visual de raquis y racimos. 3) Revisar plan de fertilización del último trimestre.",
        "kpi_objetivo": "kg_gajo",
        "delta_pct_estimado": "15.00",
        "horizonte_dias": 45,
        "prioridad": "ALTA",
        "estado": "PENDIENTE"
      }
    ],
    "hallazgos": [
      {
        "dominio": "impacto_lluvia",
        "texto": "El aumento del % podrido en la semana 33 coincide con dos eventos de lluvia > 40mm en la semana anterior.",
        "evidencia": {
          "metrica": "podrido_pct",
          "valor": 7.2
        }
      }
    ]
  }
}
```

**Respuesta 200 (FALLIDO):**
```json
{
  "data": {
    "id": 42,
    "estado": "FALLIDO",
    "error_mensaje": "Generación falló tras 3 intentos: Anthropic respondió 529",
    "intentos": 3,
    "procesado_at": "2026-08-13T15:22:15+00:00"
  }
}
```

`intentos` indica cuántas veces se llamó a Claude:

| Tipo de fallo | `intentos` | Ejemplo de `error_mensaje` |
|---|---|---|
| Transitorio (red, timeout, 429, 5xx) | hasta 3, con backoff 30/90/180 s | `Generación falló tras 3 intentos: Anthropic respondió 529` |
| Definitivo (respuesta truncada por `max_tokens`, JSON inválido, rechazo del modelo, 4xx) | 1 | `Generación falló: Respuesta de Anthropic truncada por max_tokens (4000 tokens de salida): el JSON llegó incompleto. …` |

Los fallos definitivos no se reintentan porque la misma entrada produce el mismo resultado. El botón "Reintentar" del frontend sigue siendo un `POST /insights` nuevo (ver §10).

---

### 2.3 Listar históricamente

```
GET /insights
```

**Permiso:** `insights.ver`

**Query params:**

| Param | Tipo | Requerido | Descripción |
|---|---|---|---|
| `estado` | string | No | `PENDIENTE`, `PROCESANDO`, `COMPLETADO`, `FALLIDO` |
| `scope_tipo` | string | No | `TENANT`, `PREDIO`, `LOTE` |
| `periodo_desde` | date | No | Filtro por `periodo_desde >= X` |
| `periodo_hasta` | date | No | Filtro por `periodo_hasta <= X` |
| `per_page` | integer | No | Default 15, max 100 |
| `page` | integer | No | Default 1 |

**Respuesta 200:**
```json
{
  "data": [
    {
      "id": 42,
      "estado": "COMPLETADO",
      "periodo_tipo": "MENSUAL",
      "periodo_desde": "2026-08-01",
      "periodo_hasta": "2026-08-31",
      "scope_tipo": "TENANT",
      "scope_ref_id": null,
      "prompt_version": "insights.v2",
      "modelo": "claude-haiku-4-5-20251001",
      "resumen_ejecutivo": "En agosto la producción total cayó 12%...",
      "costo_estimado_usd": "0.008421",
      "procesado_at": "2026-08-13T15:20:38+00:00",
      "created_at": "2026-08-13T15:20:00+00:00",
      "alertas_count": 6
    }
  ],
  "meta": {
    "current_page": 1,
    "last_page": 3,
    "per_page": 15,
    "total": 34
  }
}
```

---

### 2.4 Marcar alerta como RESUELTA o DESCARTADA

```
PATCH /insights/alertas/{alerta}/estado
```

**Permiso:** `alertas.gestionar`

**Body:**

| Campo | Tipo | Requerido | Descripción |
|---|---|---|---|
| `estado` | string | **Sí** | `RESUELTA` o `DESCARTADA` |
| `comentario` | string | No | Máximo 2000 caracteres |

**Respuesta 200:**
```json
{
  "message": "Alerta RESUELTA",
  "data": {
    "id": 101,
    "estado": "RESUELTA",
    "resuelto_at": "2026-08-13T18:15:00+00:00",
    "comentario_resolucion": "Se corrigió el corte prematuro"
  }
}
```

---

### 2.5 Marcar recomendación como APLICADA o DESCARTADA

```
PATCH /insights/recomendaciones/{recomendacion}/estado
```

**Permiso:** `insights.gestionar`

**Body:** mismo shape que 2.4, con `estado` ∈ `{ "APLICADA", "DESCARTADA" }`.

**Respuesta 200:**
```json
{
  "message": "Recomendación APLICADA",
  "data": {
    "id": 55,
    "estado": "APLICADA",
    "aplicada_at": "2026-08-13T18:20:00+00:00",
    "comentario_resolucion": "Se agendó la visita técnica para el 20/08"
  }
}
```

---

### 2.6 Alertas vigentes (campanita)

```
GET /insights/alertas
```

**Permiso:** `alertas.ver`

Desde 2026-12-23 las alertas se muestran en la campanita de "Pendientes" y el panel de inicio deja solo las recomendaciones (§8.5). Este endpoint devuelve las alertas **vigentes**: las que están `ACTIVA` en el **último insight `COMPLETADO` de toda la finca** (`scope_tipo = TENANT`), sin importar el período con que se generó. Los insights anteriores no suman, porque cada generación vuelve a emitir los mismos problemas; tampoco los de un predio o un lote.

**Query params:**

| Param | Tipo | Requerido | Descripción |
|---|---|---|---|
| `severidad` | string | No | `CRITICA`, `ALTA`, `MEDIA`, `BAJA` |
| `dominio` | string | No | Un slug de §4 |
| `limit` | integer | No | Default 20, máximo 50 |

**Respuesta 200:**
```json
{
  "data": [
    {
      "id": 812,
      "insight_id": 190,
      "severidad": "CRITICA",
      "dominio": "calidad_medicion",
      "titulo": "Hay 4.289 gajos cortados que no aparecen en ningún viaje",
      "descripcion": "En 27 cosechas se contaron 4.289 gajos que nunca se subieron a un camión… Qué hacer: revisarlas en Viajes → Ajuste de gajos.",
      "metrica": "gajos_pendientes_clavijo",
      "valor": "4289.0000",
      "umbral": "10.0000",
      "lote_id": 22,
      "estado": "ACTIVA",
      "evidencia_verificada": true
    }
  ],
  "resumen": {
    "total": 4,
    "por_severidad": { "CRITICA": 1, "ALTA": 2, "MEDIA": 1, "BAJA": 0 }
  },
  "insight": {
    "id": 190,
    "periodo_tipo": "SEMANAL",
    "periodo_desde": "2026-12-21",
    "periodo_hasta": "2026-12-27",
    "procesado_at": "2026-12-23T10:02:11+00:00"
  }
}
```

- Cada elemento de `data` es el objeto `Alerta` de §3.2 completo (el ejemplo omite campos) más `insight_id`.
- Orden: severidad (`CRITICA` primero) y, a igual severidad, la más nueva.
- `resumen` cuenta **todas** las vigentes aunque la lista venga filtrada o recortada por `limit`.
- Sin ningún insight completado: `data: []`, `resumen.total: 0`, `insight: null`. Es 200, no 404.
- `422` si `severidad`, `dominio` o `limit` no son válidos.

```
GET /insights/alertas/resumen
```

**Permiso:** `alertas.ver`

Solo los contadores, para el número de la campanita sin traer la lista:

```json
{
  "data": {
    "total": 4,
    "por_severidad": { "CRITICA": 1, "ALTA": 2, "MEDIA": 1, "BAJA": 0 },
    "insight": { "id": 190, "periodo_tipo": "SEMANAL", "periodo_desde": "2026-12-21", "periodo_hasta": "2026-12-27", "procesado_at": "2026-12-23T10:02:11+00:00" }
  }
}
```

Una alerta sale de la campanita cuando se marca `RESUELTA` o `DESCARTADA` (§2.4), o cuando se genera un insight nuevo que ya no la trae.

---

## 3. Modelo de datos que ve el frontend

### 3.1 Objeto `Insight`

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | integer | ID del insight |
| `estado` | enum | `PENDIENTE` \| `PROCESANDO` \| `COMPLETADO` \| `FALLIDO` |
| `periodo_tipo` | enum | `SEMANAL` \| `MENSUAL` \| `ANUAL` \| `CUSTOM` |
| `periodo_desde` / `periodo_hasta` | date | Rango efectivamente analizado |
| `scope_tipo` | enum | `TENANT` \| `PREDIO` \| `LOTE` |
| `scope_ref_id` | integer \| null | ID del predio o lote si aplica |
| `prompt_version` | string | Versión del prompt usada (`insights.v1`, `insights.v2`, …) |
| `modelo` | string | Modelo de Claude usado |
| `resumen_ejecutivo` | string \| null | Párrafo en español (<800 chars) |
| `costo_estimado_usd` | decimal(10,6) | Costo estimado en USD |
| `procesado_at` | ISO8601 \| null | Cuándo llegó a estado terminal |
| `error_mensaje` | string \| null | Solo si `estado=FALLIDO` |
| `alertas[]` | array | Solo si `estado=COMPLETADO` — ver §3.2 |
| `recomendaciones[]` | array | Solo si `estado=COMPLETADO` — ver §3.3 |
| `hallazgos[]` | array | Solo si `estado=COMPLETADO` — ver §3.4 |

### 3.2 Objeto `Alerta`

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | integer | ID de la alerta |
| `severidad` | enum | `CRITICA` \| `ALTA` \| `MEDIA` \| `BAJA` |
| `dominio` | enum | Ver §4 |
| `titulo` | string | Una frase que dice qué pasa, dónde y con qué cifra. Desde 2026-12-10 el prompt la pide en máximo 80 caracteres y sin jerga (§3.6); la columna sigue admitiendo 200 |
| `descripcion` | string | Tres frases: qué muestran los datos, por qué importa y `Qué hacer: …` (§3.6). Máx 300 caracteres pedidos al modelo |
| `confianza` | decimal(4,3) \| null | Confianza reportada por la IA, 0.0–1.0 |
| `evidencia` | object | JSON con ids, fecha, métrica, valor, umbral (ver §3.5) |
| `lote_id` / `predio_id` / `empleado_id` / `viaje_id` | integer \| null | FKs directas para joins |
| `fecha_evidencia` | date \| null | Fecha citada en la evidencia |
| `metrica` | string \| null | Nombre corto (ej. `kg_gajo`, `fruto_verde_pct`) |
| `valor` | decimal(14,4) \| null | Valor observado. Desde 2026-11-07 el prompt v2 exige que sea una cifra literal del snapshot (nunca un promedio calculado por la IA); cuando la alerta agrupa varios lotes o empleados es el **máximo** del grupo y `lote_id`/`empleado_id` apuntan a ese máximo. El rango completo va en `descripcion` |
| `umbral` | decimal(14,4) \| null | Umbral que se cruzó |
| `estado` | enum | `ACTIVA` \| `RESUELTA` \| `DESCARTADA` |
| `evidencia_verificada` | boolean | Si `false`, los ids citados NO pasaron la whitelist antialucinación. El frontend debe pintar un badge de advertencia |

### 3.3 Objeto `Recomendacion`

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | integer | ID de la recomendación |
| `titulo` | string | Acción propuesta (máx 200 chars) |
| `descripcion` | string | Qué hacer y por qué |
| `dominio` | enum | Ver §4 |
| `accion_sugerida` | string | Pasos concretos (máx 500 chars) |
| `kpi_objetivo` | string \| null | Ver §5 |
| `delta_pct_estimado` | decimal(8,2) \| null | Positivo = mejora esperada |
| `horizonte_dias` | integer \| null | En cuántos días se vería el efecto |
| `prioridad` | enum | `ALTA` \| `MEDIA` \| `BAJA` |
| `estado` | enum | `PENDIENTE` \| `APLICADA` \| `DESCARTADA` |

### 3.4 Objeto `Hallazgo`

| Campo | Tipo | Descripción |
|---|---|---|
| `dominio` | enum | Ver §4 |
| `texto` | string | Observación sin acción inmediata |
| `evidencia` | object | Mismo shape que en §3.5 |

### 3.5 Objeto `evidencia`

Formato libre pero con estas claves esperadas:

```json
{
  "lote_id":     123,
  "predio_id":   4,
  "viaje_id":    null,
  "empleado_id": null,
  "fecha":       "2026-08-15",
  "metrica":     "kg_gajo",
  "valor":       4.4,
  "umbral":      5.8
}
```

Cualquier `*_id` que la IA haya inventado (no está en el snapshot original) se elimina en el validador — no llega al frontend.

Desde 2026-12-10 los ids ya no aparecen en los textos: en una alerta de gajos sin camión el id de la cosecha mayor viaja en `evidencia.cosecha_id` (clave libre, no validada contra whitelist).

### 3.6 Cómo vienen redactados los textos (2026-12-10)

Las tarjetas salían en jerga interna y el usuario no las entendía. El prompt `insights.v2` ahora escribe para el dueño o administrador de la finca. **No cambia el shape**: cambian los textos de `titulo`, `descripcion`, `resumen_ejecutivo`, `hallazgos[].texto` y de las recomendaciones.

| Antes | Ahora |
|---|---|
| `Clavijos pendientes masivos: 3.201 gajos sin asignación a viajes` | `Hay 3.201 gajos cortados que no aparecen en ningún viaje` |
| `Parálisis de cosecha: 6 lotes sin actividad entre 55 y 63 días` | `No hay cosecha registrada en ningún lote desde hace unas 8 semanas` |
| `SANIDAD en atraso crítico: 271-314 días sin labor (ciclo 30 días)` | `Marsella, Bambu y Tagüi llevan unos 10 meses sin control sanitario` |
| `Todos los lotes activos del tenant sin cosecha.` | `La última planilla aprobada es del 19 de octubre y hay 4 en borrador. Sin planillas aprobadas no se puede calcular la producción ni el pago de la cosecha. Qué hacer: aprobar las planillas pendientes en Operaciones.` |

Reglas que el modelo sigue y que el frontend puede dar por ciertas:

- **Sin jerga ni ids.** No aparecen "tenant", "umbral", "métrica", "delta", slugs de dominio ni nombres de campos. Los lotes van solo por nombre ("Marsella"), nunca "Lote 20 (Marsella)"; los viajes por remisión. Las labores en minúscula y con tilde ("fertilización", "control sanitario").
- **Empleados** siguen como `EMP-042` dentro del texto: el frontend los reemplaza por el nombre (§8.4).
- **Cifras y fechas** en formato colombiano dentro del texto (`3.201`, `12,5`, `18 de agosto`). Los campos numéricos (`valor`, `umbral`) no cambian.
- **`titulo`**: una frase, máximo 80 caracteres, sin la etiqueta con dos puntos al inicio y sin adjetivos de alarma (la gravedad la muestra el chip de severidad).
- **`descripcion`**: (1) qué muestran los datos, y se entiende sola porque la tarjeta muestra el comienzo; (2) por qué le importa a la finca; (3) `Qué hacer: …` con la pantalla del menú donde se resuelve.
- **Lapsos largos** en palabras ("unos 10 meses") en el texto; la cifra exacta en días sigue en `valor`.
- **Recomendaciones**: `titulo` empieza con verbo en infinitivo; `accion_sugerida` son pasos numerados `1) … 2) … 3) …`.

Tres cambios de contenido que acompañan al lenguaje:

1. **"Días sin cosecha / sin labor" contados hasta hoy.** Antes se contaban hasta el fin del período aunque no hubiera llegado (un insight semanal generado un miércoles sumaba hasta el domingo). `valor` baja en esos casos.
2. **Falta de registro no es problema en el campo.** Si el período no tiene planillas aprobadas, o todos los lotes aparecen sin cosecha, llega **una** alerta `rendimiento_lotes` de severidad `ALTA` que dice desde cuándo no hay planillas aprobadas y cuántas hay en borrador, en lugar de una `CRITICA` de "parálisis" más alertas derivadas del mismo vacío.
3. **Labores atrasadas agrupadas.** Máximo 2 alertas de `cobertura_agronomica` por insight; con más de dos labores atrasadas llega una sola que las enumera (antes una tarjeta por labor).

Los insights ya generados conservan su texto anterior: hay que usar "Regenerar".

---

## 4. Dominios habilitados

En Fase 2, los `dominio` posibles son:

| Slug | Descripción | Métricas típicas |
|---|---|---|
| `rendimiento_lotes` | Productividad por lote | `kg_gajo`, `kg_totales`, `delta_kg_gajo_pct` |
| `calidad_post_cosecha` | Calificación de fruto en viajes | `fruto_verde_pct`, `sobre_maduro_pct`, `podrido_pct` |
| `friccion_laboral` | Ausencias + horas extra | `horas_extra_semanales`, `ausencias_injustificadas` |
| `cobertura_agronomica` | Última fecha de labor vs ciclo | `dias_sin_labor` |
| `calidad_medicion` | Delta reportado vs reconteo; desde 2026-11-11 también los **clavijos pendientes** (cosechas con más de 10 gajos reportados que nunca llegaron a un camión y sin decisión en Viajes → Ajuste de gajos, ver §10) | `delta_gajos_pct`, `gajos_pendientes_clavijo` |
| `contratistas_vs_propios` | Costo por palma | `costo_por_palma`, `delta_costo_pct` |
| `impacto_lluvia` | Cruce lluvia ↔ producción/calidad | `podrido_pct_post_lluvia` |
| `comparativa_ano_ano` | Mes actual vs mismo mes año anterior | `delta_kg_pct`, `delta_kg_gajo_pct` |

---

## 5. Valores enum del frontend

### Severidades (alertas)

```typescript
type Severidad = 'CRITICA' | 'ALTA' | 'MEDIA' | 'BAJA';

const COLOR_SEVERIDAD: Record<Severidad, string> = {
  CRITICA: '#DC2626',  // rojo
  ALTA:    '#EA580C',  // naranja
  MEDIA:   '#CA8A04',  // amarillo
  BAJA:    '#2563EB',  // azul
};
```

### Estados de alerta

```typescript
type EstadoAlerta = 'ACTIVA' | 'RESUELTA' | 'DESCARTADA';
```

### Prioridades y estados de recomendación

```typescript
type Prioridad          = 'ALTA' | 'MEDIA' | 'BAJA';
type EstadoRecomendacion = 'PENDIENTE' | 'APLICADA' | 'DESCARTADA';
```

### KPI objetivo (para `impacto_estimado`)

```typescript
type KpiObjetivo =
  | 'kg_totales'
  | 'kg_gajo'
  | 'verde_pct'
  | 'sobre_maduro_pct'
  | 'podrido_pct'
  | 'costo_por_palma'
  | 'dias_sin_labor'
  | 'delta_medicion_pct'
  | 'horas_extra_semanales';
```

---

## 6. Códigos de error

| HTTP | Code | Cuándo | Acción sugerida en el frontend |
|---|---|---|---|
| `202` | — | POST aceptado (nuevo insight). Iniciar polling. | Guardar `poll_url` y arrancar loop |
| `200` | — | POST idempotente reusó un insight reciente (`reused: true`) | Ir directo al `GET {poll_url}` |
| `422` | — | Validación (period_tipo inválido, scope_ref_id no existe) | Mostrar errores de `errors` |
| `429` | `RATE_LIMIT_USUARIO` | Más de 5 requests/min desde este usuario | Bloquear el botón por `retry_after_seconds` |
| `429` | `RATE_LIMIT_TENANT` | Más de 30 requests/hora del tenant | Mostrar "límite del tenant alcanzado" |
| `503` | `ANTHROPIC_SIN_CONFIGURAR` | Falta `ANTHROPIC_API_KEY` en el server | Mostrar mensaje de "servicio no disponible" y contactar soporte |
| `500` | — | Error interno inesperado | Mostrar error genérico y ofrecer reintentar |

Ejemplo de respuesta 429:
```json
{
  "message": "Estás generando insights demasiado rápido. Espera un momento antes de reintentar.",
  "code": "RATE_LIMIT_USUARIO",
  "retry_after_seconds": 42
}
```

---

## 7. Permisos requeridos

| Endpoint | Permiso |
|---|---|
| `POST /insights` | `insights.generar` |
| `GET /insights`, `GET /insights/{id}` | `insights.ver` |
| `GET /insights/alertas`, `GET /insights/alertas/resumen` | `alertas.ver` |
| `PATCH /insights/alertas/{id}/estado` | `alertas.gestionar` |
| `PATCH /insights/recomendaciones/{id}/estado` | `insights.gestionar` |

---

## 8. UX sugerida

### 8.1 Formulario de generación

- Selector de **período**: dropdown con `Semanal`, `Mensual`, `Anual`, `Personalizado`. El último despliega 2 date pickers.
- Selector de **scope**: tabs o radio con `Todo el tenant`, `Un predio`, `Un lote`. Los últimos dos despliegan un selector.
- Botón "Generar diagnóstico" que llama `POST /insights`.
- Si vuelve `429`, deshabilitar el botón por `retry_after_seconds` con contador visible.

### 8.2 Vista de progreso

Mientras `estado ∈ { PENDIENTE, PROCESANDO }`, mostrar un skeleton con:
- Barra de progreso indeterminada (típicamente 15–40s)
- Texto: "Analizando datos operativos con IA…"
- Botón "Cancelar" que solo detiene el polling (el Job sigue en background y se puede recuperar más tarde desde el historial)

### 8.3 Vista de resultado

- **Header**: `resumen_ejecutivo` como card destacada + costo estimado + versión de prompt (solo visible para admin)
- **Tabs por severidad**: `CRITICAS (3)`, `ALTAS (5)`, `MEDIAS (7)`, `BAJAS (2)`
- **Filtros**: por dominio (dropdown multi-select), por estado (`ACTIVA`/`RESUELTA`/`DESCARTADA`)
- **Cada alerta** como card:
  - Chip de severidad con color (§5)
  - Chip del dominio
  - Título + descripción
  - Botón "Ver evidencia" → tooltip/modal con `metrica`, `valor`, `umbral`, `fecha_evidencia`
  - Link a la entidad (`lote_id` → detalle del lote, `viaje_id` → detalle del viaje) usando el nombre de la whitelist
  - Botones "Resolver" / "Descartar" → dispara PATCH con modal de comentario
  - Badge `⚠ Sin evidencia verificada` si `evidencia_verificada === false`
- **Sección de recomendaciones** aparte:
  - Ordenadas por prioridad
  - Cada una con `titulo`, `accion_sugerida`, `impacto_estimado` (KPI + delta % + horizonte)
  - Botones "Marcar aplicada" / "Descartar"
- **Sección de hallazgos** como observaciones informativas (sin ciclo de vida)

### 8.4 Anonimización de empleados

El backend envía a Claude nombres anonimizados (`EMP-042`), pero la respuesta del `GET /insights/{id}` incluye el `empleado_id` real en `alertas[].empleado_id`. El frontend debe **re-hidratar el nombre real** haciendo lookup en el módulo de colaboradores (`GET /empleados/{id}` o usando un cache local).

Ejemplo:
```typescript
if (alerta.empleado_id) {
  const empleado = await empleadosCache.get(alerta.empleado_id);
  alerta.nombreEmpleado = `${empleado.nombres} ${empleado.apellidos}`;
}
```

Esto garantiza que:
1. Los nombres reales **nunca salen del servidor** hacia Anthropic.
2. El usuario ve los nombres reales en la UI.
3. El `snapshot_json` auditable no expone PII.

### 8.5 Alertas en la campanita, recomendaciones en el panel (2026-12-23)

Reemplaza el reparto de §8.3 en el panel de inicio:

| Dónde | Qué muestra | De dónde sale |
|---|---|---|
| Campanita "Pendientes" | Las planillas por aprobar (como hoy) y, debajo, las **alertas** vigentes | `GET /insights/alertas/resumen` para el número; `GET /insights/alertas` al abrirla |
| Panel de inicio | Solo las **recomendaciones** | `recomendaciones[]` del `GET /insights/{id}` que el panel ya consulta |

Los pasos del frontend están en [ENTREGA_FRONT_ALERTAS_EN_CAMPANITA.md](./ENTREGA_FRONT_ALERTAS_EN_CAMPANITA.md).

---

## 9. Ejemplo completo: cliente TypeScript

```typescript
// api/insights.ts
import { axios } from './client';

export type Severidad = 'CRITICA' | 'ALTA' | 'MEDIA' | 'BAJA';
export type EstadoInsight = 'PENDIENTE' | 'PROCESANDO' | 'COMPLETADO' | 'FALLIDO';
export type Dominio =
  | 'rendimiento_lotes' | 'calidad_post_cosecha' | 'friccion_laboral'
  | 'cobertura_agronomica' | 'calidad_medicion' | 'contratistas_vs_propios'
  | 'impacto_lluvia' | 'comparativa_ano_ano';

export interface Alerta {
  id: number;
  severidad: Severidad;
  dominio: Dominio;
  titulo: string;
  descripcion: string;
  confianza: string | null;
  evidencia: Record<string, unknown>;
  lote_id: number | null;
  predio_id: number | null;
  empleado_id: number | null;
  viaje_id: number | null;
  fecha_evidencia: string | null;
  metrica: string | null;
  valor: string | null;
  umbral: string | null;
  estado: 'ACTIVA' | 'RESUELTA' | 'DESCARTADA';
  evidencia_verificada: boolean;
}

export interface Recomendacion {
  id: number;
  titulo: string;
  descripcion: string;
  dominio: Dominio;
  accion_sugerida: string;
  kpi_objetivo: string | null;
  delta_pct_estimado: string | null;
  horizonte_dias: number | null;
  prioridad: 'ALTA' | 'MEDIA' | 'BAJA';
  estado: 'PENDIENTE' | 'APLICADA' | 'DESCARTADA';
}

export interface Insight {
  id: number;
  estado: EstadoInsight;
  periodo_tipo: string;
  periodo_desde: string;
  periodo_hasta: string;
  scope_tipo: 'TENANT' | 'PREDIO' | 'LOTE';
  scope_ref_id: number | null;
  prompt_version: string;
  modelo: string | null;
  resumen_ejecutivo: string | null;
  costo_estimado_usd: string;
  procesado_at: string | null;
  error_mensaje: string | null;
  alertas?: Alerta[];
  recomendaciones?: Recomendacion[];
  hallazgos?: Array<{ dominio: Dominio; texto: string; evidencia: unknown }>;
}

export interface GenerarInsightPayload {
  periodo_tipo: 'semanal' | 'mensual' | 'anual' | 'custom';
  periodo_desde?: string; // YYYY-MM-DD
  periodo_hasta?: string; // YYYY-MM-DD
  scope_tipo: 'TENANT' | 'PREDIO' | 'LOTE';
  scope_ref_id?: number;
}

export const insightsApi = {
  async generar(payload: GenerarInsightPayload) {
    const { data } = await axios.post('/insights', payload);
    return data.data as { id: number; estado: EstadoInsight; poll_url: string; reused: boolean };
  },

  async ver(id: number) {
    const { data } = await axios.get(`/insights/${id}`);
    return data.data as Insight;
  },

  async listar(params?: {
    estado?: EstadoInsight;
    scope_tipo?: 'TENANT' | 'PREDIO' | 'LOTE';
    periodo_desde?: string;
    periodo_hasta?: string;
    per_page?: number;
    page?: number;
  }) {
    const { data } = await axios.get('/insights', { params });
    return data as {
      data: Array<Insight & { alertas_count: number }>;
      meta: { current_page: number; last_page: number; per_page: number; total: number };
    };
  },

  async marcarAlerta(alertaId: number, estado: 'RESUELTA' | 'DESCARTADA', comentario?: string) {
    const { data } = await axios.patch(`/insights/alertas/${alertaId}/estado`, {
      estado,
      comentario,
    });
    return data.data;
  },

  async marcarRecomendacion(recId: number, estado: 'APLICADA' | 'DESCARTADA', comentario?: string) {
    const { data } = await axios.patch(`/insights/recomendaciones/${recId}/estado`, {
      estado,
      comentario,
    });
    return data.data;
  },

  async esperar(id: number, opts?: { delayMs?: number; timeoutMs?: number }): Promise<Insight> {
    const delay   = opts?.delayMs   ?? 3000;
    const timeout = opts?.timeoutMs ?? 300_000;
    const start   = Date.now();

    while (true) {
      const insight = await insightsApi.ver(id);
      if (insight.estado === 'COMPLETADO' || insight.estado === 'FALLIDO') {
        return insight;
      }
      if (Date.now() - start > timeout) {
        throw new Error('Timeout esperando insight');
      }
      await new Promise(r => setTimeout(r, delay));
    }
  },
};
```

---

## 10. Preguntas frecuentes del frontend

**¿Puedo cancelar un insight en curso?**
No hay endpoint DELETE. El Job termina en background (idempotente). El usuario simplemente deja de mirar. Puede consultarlo más tarde desde `GET /insights?estado=COMPLETADO`.

**¿Cada cuánto puedo generar un insight del mismo scope?**
Rate limit: 5/min por usuario, 30/hora por tenant. Además hay idempotencia por `snapshot_hash` — pedir el mismo scope+período dentro de 30 min devuelve el mismo insight sin costo adicional.

**¿Cómo mostrar el estado `FALLIDO`?**
Mostrar `error_mensaje` en una card de error. Si `intentos` es 3, Anthropic falló de forma transitoria tres veces seguidas (red, 429, 5xx) y vale la pena reintentar en unos minutos. Si `intentos` es 1, el fallo fue definitivo (respuesta truncada, JSON inválido, rechazo) y reintentar con el mismo período dará lo mismo hasta que backend ajuste configuración o prompt. En ambos casos el botón "Reintentar" dispara un `POST /insights` nuevo con el mismo payload; un insight FALLIDO nunca se reutiliza por idempotencia.

**¿Puedo confiar en los ids que vienen en las alertas?**
Sí, si `evidencia_verificada === true`. Si es `false`, el backend detectó que la IA citó un id que no existía en la whitelist del snapshot — la alerta se persistió pero con severidad reducida. El frontend debe pintar una advertencia (⚠) y no linkear a la entidad.

**¿Por qué algunos empleados aparecen como `EMP-XXX` en la evidencia?**
Los nombres se anonimizan **antes** de enviar a Claude por privacidad (habeas data Colombia). En la respuesta del GET, el `empleado_id` numérico sí es real — el frontend re-hidrata el nombre haciendo lookup local.

**¿Por qué una alerta dice "unos 10 meses" y el número grande dice 314?** (desde 2026-12-10)
El texto usa el lapso en palabras, redondeado hacia abajo, porque se lee mejor; `valor` conserva la cifra exacta en días para la tarjeta y los filtros. Los dos salen del mismo dato del snapshot.

**¿El resumen ejecutivo puede tener HTML/markdown?**
No. Es texto plano en español, máximo 800 caracteres. Se puede renderizar tal cual en un `<p>`.

**¿Qué hago con los `hallazgos`?**
Son observaciones **sin acción asociada** — informativas. Van en una sección aparte, sin botones. Útil para mostrar patrones cross-domain que la IA detectó pero que no ameritan alerta formal.

**¿Qué es una alerta de "clavijos pendientes"?** (desde 2026-11-11)
Una alerta de `dominio = calidad_medicion` con `metrica = gajos_pendientes_clavijo` y `umbral = 10`. Señala cosechas aprobadas cuyos gajos reportados en campo nunca se cargaron a un camión y siguen sin decisión en **Viajes → Ajuste de gajos** ([API_VIAJES §13](./API_VIAJES.md)); entran solo las que tienen **más de 10** gajos pendientes, igual que la alerta ALTA de nómina. Es un backlog: puede traer cosechas de meses anteriores al período del insight. `valor` es el total de gajos pendientes del lote (si la IA agrupó por lote) o de la cosecha; `lote_id` viene verificado, la `descripcion` cita cuántas cosechas son y la fecha de la mayor, y su id viaja en `evidencia.cosecha_id` (desde 2026-12-10 ya no en el texto, que tampoco usa la palabra "clavijo" salvo para nombrar la opción de la pantalla). El link natural de la tarjeta es la pantalla de Ajuste de gajos (`GET /viajes/ajuste-gajos`), donde se resuelve con CLAVIJO o REASIGNADO; la alerta no se cierra sola, se marca RESUELTA a mano.

---

## 11. Referencias cruzadas

- [PLAN_INSIGHTS_IA.md](./PLAN_INSIGHTS_IA.md) — Plan completo del módulo y estado de fases
- [API_VIAJES_OCR_BASCULA.md](./API_VIAJES_OCR_BASCULA.md) — Patrón OCR con Claude (mismo estilo de flujo async)
- [API_PLANTACION.md](./API_PLANTACION.md) — Estructura de predios/lotes/sublotes (relevante para re-hidratar `lote_id` → nombre)
- [API_VIAJES.md](./API_VIAJES.md) — Estructura de viajes (para re-hidratar `viaje_id`)
