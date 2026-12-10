# Plan — Módulo "Insights con IA"

> **Estado actual:** Fase 2 completada. Falta Fase 3 (módulo de Alertas + feedback loop), Fase 4 (programación + reproducibilidad) y Fase 5 (optimización continua). Último ajuste: 2026-12-10, textos para el dueño de la finca y kilos del snapshot desde la báscula (§11). Anterior: 2026-11-11, clavijos pendientes (> 10 gajos sin camión) en el snapshot (§10).

---

## 1. Contexto

Agro-Campo tiene [DashboardService.php](../app/Services/DashboardService.php) con KPIs por período (producción kg, kg/gajo por lote, viajes, lluvias) — pero eso es una **foto**, no un **diagnóstico**. El operador ve los números pero no sabe qué mirar, qué está fuera de rango, ni qué acción tomar.

El proyecto ya tenía un patrón validado de integración con Claude ([ClaudeVisionService.php](../app/Services/ClaudeVisionService.php) + [ProcesarFormularioExtractoraJob.php](../app/Jobs/ProcesarFormularioExtractoraJob.php)) para OCR de báscula. Ese patrón se **replicó en modo texto** para este módulo: cliente HTTP directo contra `api.anthropic.com/v1/messages`, prompt caching ephemeral, Job async con restauración de `current_tenant_id`, polling 202 → GET terminal.

**Objetivo:** un módulo por tenant donde el usuario elige un período y un scope (tenant/predio/lote), el backend arma un snapshot agregado y se lo entrega a Claude junto con reglas de diagnóstico agronómico + laboral colombiano. Claude devuelve **alertas priorizadas con evidencia concreta**, **hallazgos** y **recomendaciones accionables**. Todo queda persistido y auditable (snapshot + prompt version + tokens consumidos) para reproducibilidad.

**Elementos diferenciadores** (no un "resumen con IA" genérico):
- Whitelist de referencias (lote_id/empleado_id/predio_id/viaje_id) → antialucinación real
- Cross-domain: el snapshot ya cruza calidad ↔ producción ↔ lluvia ↔ mano de obra por `lote_id`
- Versionado formal del prompt (`insights.v1`, `insights.v2`, …) → cada alerta es reproducible
- Cache por hash del snapshot → dos usuarios generando lo mismo no pagan dos veces a Anthropic
- Playbook accionable: recomendaciones con impacto estimado + estado (APLICADA / DESCARTADA)

---

## 2. Estado de las fases

### ✅ Fase 1 — MVP (COMPLETADA)

**Objetivo:** validar el patrón end-to-end (snapshot → IA → validación → persistencia) con 2 dominios y scope solo `TENANT`.

Entregables completados:

| Archivos | Contenido |
|---|---|
| 4 migraciones | [`insights`](../database/migrations/2026_08_13_000003_create_insights_table.php), [`insight_alertas`](../database/migrations/2026_08_13_000004_create_insight_alertas_table.php), [`anthropic_usage`](../database/migrations/2026_08_13_000001_create_anthropic_usage_table.php), [`insight_prompt_versions`](../database/migrations/2026_08_13_000002_create_insight_prompt_versions_table.php) |
| 4 modelos | [Insight](../app/Models/Insight.php), [InsightAlerta](../app/Models/InsightAlerta.php), [AnthropicUsage](../app/Models/AnthropicUsage.php), [InsightPromptVersion](../app/Models/InsightPromptVersion.php) |
| 4 servicios | [InsightSnapshotService](../app/Services/InsightSnapshotService.php), [InsightGeneratorService](../app/Services/InsightGeneratorService.php), [InsightValidatorService](../app/Services/InsightValidatorService.php), [InsightPersistorService](../app/Services/InsightPersistorService.php) |
| Job | [GenerarInsightJob](../app/Jobs/GenerarInsightJob.php) — `timeout=180`, `tries=3`, `backoff=[30,90,180]`, idempotente. Desde 2026-10-22 los fallos no reintentables (truncamiento, JSON inválido, 4xx) marcan FALLIDO en el primer intento y la respuesta cruda se guarda aunque falle (§8) |
| Request | [StoreInsightRequest](../app/Http/Requests/Insight/StoreInsightRequest.php) |
| Controller | [InsightController](../app/Http/Controllers/Api/InsightController.php) — `store`, `show`, `index` |
| Excepción | [InsightGenerationException](../app/Exceptions/InsightGenerationException.php) |
| Config | Bloque `services.anthropic.insights.*` en [config/services.php](../config/services.php) |
| Rutas | 3 endpoints registrados en [routes/api.php](../routes/api.php) |
| Seeders | [InsightPromptVersionSeeder](../database/seeders/InsightPromptVersionSeeder.php) siembra `insights.v1`, [AddInsightsPermissionsSeeder](../database/seeders/AddInsightsPermissionsSeeder.php) permisos idempotentes |

**Dominios habilitados:** `rendimiento_lotes`, `calidad_post_cosecha`.
**Scope habilitado:** solo `TENANT`.

---

### ✅ Fase 2 — Cobertura de dominios (COMPLETADA)

**Objetivo:** cubrir los 8 dominios del plan, habilitar scope `PREDIO`/`LOTE`, agregar recomendaciones persistidas con ciclo de vida propio, y endpoints PATCH para gestión.

Entregables completados:

| Archivos | Contenido |
|---|---|
| 1 migración | [`insight_recomendaciones`](../database/migrations/2026_08_13_000005_create_insight_recomendaciones_table.php) — con `impacto_estimado_json`, `kpi_objetivo`, `delta_pct_estimado`, `horizonte_dias`, `estado` (PENDIENTE/APLICADA/DESCARTADA), `aplicada_at` |
| 1 modelo | [InsightRecomendacion](../app/Models/InsightRecomendacion.php) |
| 1 seeder | [InsightPromptVersionV2Seeder](../database/seeders/InsightPromptVersionV2Seeder.php) siembra `insights.v2` y desactiva `v1` |
| Snapshot extendido | 4 secciones nuevas: `medicion`, `laboral`, `cobertura`, `comparativa_anual`. `clima` ampliada con `eventos_lluvia`. Scope `PREDIO`/`LOTE` filtra todas las queries de lotes |
| Antialucinación | Whitelist ampliada con `empleados` (id + nombre + rol); nombres anonimizados a `EMP-###` antes de enviar a Claude (config `anonimizar_empleados=true`) |
| Endpoints PATCH | `updateEstadoAlerta` (RESUELTA/DESCARTADA), `updateEstadoRecomendacion` (APLICADA/DESCARTADA), ambos con auditoría |
| Permisos | Se agrega `insights.gestionar` a ambos seeders |

**Dominios habilitados** (los 8 previstos en el plan original):
1. `rendimiento_lotes`
2. `calidad_post_cosecha`
3. `friccion_laboral` (ausencias + horas extra > tope CST)
4. `cobertura_agronomica` (última fecha PLATEO/PODA/FERTILIZACION/SANIDAD vs ciclo esperado)
5. `calidad_medicion` (delta gajos reportados vs reconteo)
6. `contratistas_vs_propios` (costo por palma)
7. `impacto_lluvia` (correlación lluvia → producción/calidad)
8. `comparativa_ano_ano` (mes actual vs mismo mes año anterior)

**Scopes habilitados:** `TENANT`, `PREDIO`, `LOTE`.

---

### 🟡 Fase 3 — Módulo de Alertas + Feedback loop (PENDIENTE)

**Objetivo:** dar vida a la bandeja transversal de Alertas (no atada a un insight específico) y cerrar el loop con feedback humano.

Pendiente por entregar:

- Migración `insight_feedback` (`insight_id`, `alerta_id` nullable, `tenant_id`, `usuario_id`, `tipo`: UTIL/NO_UTIL/FALSO_POSITIVO/YA_CONOCIDO, `comentario`)
- Modelo `InsightFeedback`
- Endpoint `POST /insights/{id}/feedback` — para dar feedback global o por alerta
- Endpoint `GET /alertas` — bandeja dedicada con filtros `severidad`, `dominio`, `lote_id`, `predio_id`, `estado`, `fecha_desde/hasta`; paginado; ordenado por severidad DESC + fecha DESC
- Endpoint `GET /alertas/resumen` — contadores por severidad y por dominio para badges/tabs
- Panel de métricas (query): tasa `FALSO_POSITIVO` por dominio

**Verificación esperada:** E2E: crear insight → alerta aparece en `GET /alertas` filtrando por su dominio → marcar RESUELTA con comentario → dar feedback `UTIL` → consultar métrica agregada del dominio.

---

### 🟡 Fase 4 — Programación + reproducibilidad (PENDIENTE)

- Comando artisan `insights:programados` + registro en `app/Console/Kernel.php`
- `POST /insights/programados` — configurar cron por tenant (ej. "cada lunes 6am, mensual, por predio")
- `GET /insights/{id}/snapshot` — devuelve `snapshot_json` para auditoría
- UI de comparación side-by-side de dos insights del mismo scope en tiempos distintos

---

### 🟡 Fase 5 — Optimización continua (PENDIENTE)

- A/B testing de `insights.v2` vs `insights.v3` por segmento de tenants
- Migrar umbrales de `services.php` a tabla `insight_umbrales` editable por UI del admin del tenant
- Dashboard de costo por tenant y por módulo (usando `anthropic_usage`)
- Evaluar Sonnet 4.6 en tenants premium (config por tenant)

---

## 3. Arquitectura del código

```
┌──────────────────┐
│ POST /insights   │  StoreInsightRequest valida + resuelve rango
│                  │  → InsightController@store crea Insight (PENDIENTE)
│                  │  → dispatch GenerarInsightJob
│                  │  → 202 + poll_url
└────────┬─────────┘
         │
         ▼
┌────────────────────────────────────────────┐
│ GenerarInsightJob (queue: default)          │
│  1. restaura app('current_tenant_id')       │
│  2. Insight → PROCESANDO                    │
│  3. InsightSnapshotService::construir()     │  → array
│  4. InsightSnapshotService::hash()          │  → snapshot_hash
│  5. InsightSnapshotService::serializarParaEnvio() (anonimiza empleados)
│  6. InsightGeneratorService::generar()      │  → HTTP a Anthropic
│                                             │    con cache_control ephemeral
│  7. InsightValidatorService::validar()      │  → antialucinación
│  8. InsightPersistorService::persistir()    │  → transacción única:
│                                             │    - insight_alertas
│                                             │    - insight_recomendaciones
│                                             │    - anthropic_usage
│                                             │    - Insight → COMPLETADO
│  failed() → Insight → FALLIDO + auditoría   │
└────────────────────────────────────────────┘
         │
         ▼
┌──────────────────┐
│ GET /insights/id │  Polling cada 3s hasta estado terminal
│                  │  Devuelve alertas + recomendaciones + hallazgos
└──────────────────┘
```

### 3.1 Tablas y su rol

| Tabla | Rol |
|---|---|
| `insight_prompt_versions` | Catálogo **global** (no por tenant) versionado del system prompt. Fuente de reproducibilidad. |
| `insights` | Registro maestro por corrida. Guarda `snapshot_json`, `respuesta_claude`, `resumen_ejecutivo`, `snapshot_hash`, `costo_estimado_usd`, `estado`. |
| `insight_alertas` | Cada alerta individual con FKs a `lote_id`/`predio_id`/`empleado_id`/`viaje_id`, `evidencia_verificada`, ciclo ACTIVA → RESUELTA/DESCARTADA. |
| `insight_recomendaciones` | Cada recomendación con `impacto_estimado_json`, `kpi_objetivo`, ciclo PENDIENTE → APLICADA/DESCARTADA. |
| `anthropic_usage` | Tracking transversal de tokens y costo por tenant + módulo (`VIAJES`, `INSIGHTS`, …). |
| `insight_feedback` *(Fase 3)* | Feedback humano por alerta o global — UTIL / NO_UTIL / FALSO_POSITIVO / YA_CONOCIDO. |

### 3.2 Configuración clave

Bloque en [config/services.php](../config/services.php) → `anthropic.insights.*`:

| Variable env | Default | Uso |
|---|---|---|
| `ANTHROPIC_INSIGHTS_MODEL` | `claude-haiku-4-5-20251001` | Modelo para insights (mismo que OCR) |
| `ANTHROPIC_INSIGHTS_MAX_TOKENS` | `16000` | Tokens output máximo. Era `4000` y truncaba el JSON del prompt v2 (§8) |
| `ANTHROPIC_INSIGHTS_TIMEOUT` | `150` | Timeout HTTP (segundos) de la llamada a Claude. Debe quedar por debajo del `timeout=180` del Job |
| `ANTHROPIC_INSIGHTS_TEMPERATURE` | `0.2` | Determinismo relativo |
| `ANTHROPIC_INSIGHTS_SNAPSHOT_MAX_KB` | `30` | Límite antes de comprimir (top-N) |
| `ANTHROPIC_INSIGHTS_TOP_N` | `15` | Top-N por sección del snapshot |
| `ANTHROPIC_INSIGHTS_MAX_ALERTAS` | `40` | Corte máximo tras validador |
| `ANTHROPIC_INSIGHTS_PROMPT_VERSION` | `insights.v1` | Cambiar a `insights.v2` para activar Fase 2 |
| `ANTHROPIC_INSIGHTS_RL_USER_MIN` | `5` | Rate limit por usuario/min |
| `ANTHROPIC_INSIGHTS_RL_TENANT_HORA` | `30` | Rate limit por tenant/hora |
| `ANTHROPIC_INSIGHTS_ANON_EMP` | `true` | Anonimizar empleados antes de enviar a Claude |
| `ANTHROPIC_INSIGHTS_CACHE_TTL` | `30` | Minutos de TTL para reusar insights (`snapshot_hash`) |

**Umbrales configurables** (en el mismo bloque): `verde_alerta_pct`, `sobre_maduro_alerta_pct`, `podrido_alerta_pct`, `caida_kg_gajo_mes_pct`, `desviacion_gajos_pct`, `he_semana_max`. Además `gajos_pendientes_clavijo` (10), que **no** tiene `env`: es `GajosCosecha::TOLERANCIA_SOBRECONTEO`, la misma tolerancia de la asignación al camión y de la alerta de nómina (§10).

---

## 4. Despliegue

### 4.1 Requisitos

- `ANTHROPIC_API_KEY` configurada en `.env`
- Queue worker corriendo (`php artisan queue:work`) — el Job es asíncrono
- Migraciones aplicadas
- Seeder de prompt ejecutado
- Seeder de permisos ejecutado (idempotente)

### 4.2 Comandos (nueva instalación)

```bash
php artisan migrate
php artisan db:seed --class=InsightPromptVersionSeeder      # siembra insights.v1
php artisan db:seed --class=InsightPromptVersionV2Seeder    # siembra y ACTIVA insights.v2
php artisan db:seed --class=AddInsightsPermissionsSeeder    # permisos (idempotente)
php artisan queue:work
```

### 4.3 Comandos (instalación existente + upgrade a Fase 2)

```bash
# Aplicar la nueva migración de recomendaciones
php artisan migrate --path=database/migrations/2026_08_13_000005_create_insight_recomendaciones_table.php

# Activar el prompt v2
php artisan db:seed --class=InsightPromptVersionV2Seeder

# Agregar el permiso nuevo (insights.gestionar)
php artisan db:seed --class=AddInsightsPermissionsSeeder

# Reiniciar el worker para que tome el modelo/prompt nuevo
php artisan queue:restart
```

### 4.4 Rollback a Fase 1

Setear en `.env`:

```
ANTHROPIC_INSIGHTS_PROMPT_VERSION=insights.v1
```

Y `php artisan config:cache`. No hace falta rollback de migraciones — la tabla `insight_recomendaciones` puede quedar vacía sin problema.

---

## 5. Cómo probar (E2E manual)

```bash
# Requiere JWT válido y tenant configurado
TOKEN="eyJ..."
TENANT="1"
BASE="http://localhost/api/v1/tenant"
H=(-H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: $TENANT" -H "Content-Type: application/json")

# 1) Disparar generación
curl -X POST "$BASE/insights" "${H[@]}" \
  -d '{"periodo_tipo":"mensual","scope_tipo":"TENANT"}'
# → 202 {"data":{"id":1,"estado":"PENDIENTE","poll_url":"/api/v1/tenant/insights/1"}}

# 2) Polling cada 3s hasta COMPLETADO
curl "$BASE/insights/1" "${H[@]}"
# → estado: PENDIENTE → PROCESANDO → COMPLETADO
# → alertas[], recomendaciones[], hallazgos[], resumen_ejecutivo

# 3) Marcar una alerta como RESUELTA
curl -X PATCH "$BASE/insights/alertas/5/estado" "${H[@]}" \
  -d '{"estado":"RESUELTA","comentario":"Se corrigió el corte prematuro"}'

# 4) Marcar recomendación como APLICADA
curl -X PATCH "$BASE/insights/recomendaciones/3/estado" "${H[@]}" \
  -d '{"estado":"APLICADA","comentario":"Se agendó para la próxima semana"}'

# 5) Verificar consumo
# SELECT modulo, SUM(costo_usd), SUM(input_tokens), SUM(cache_read_tokens)
#   FROM anthropic_usage WHERE tenant_id = 1 GROUP BY modulo;
```

Ver [API_INSIGHTS.md](./API_INSIGHTS.md) para todos los endpoints, payloads y códigos de error.

---

## 6. Riesgos y mitigaciones

| Riesgo | Mitigación implementada |
|---|---|
| Costo escala mal con muchos tenants | Prompt caching ephemeral en el system prompt (~90% de ahorro tras primer hit en ventana 5min); `snapshot_hash` reusa insights recientes (TTL 30 min); `anthropic_usage` da observabilidad |
| Alucinaciones (ids inventados) | Whitelist `referencias` en el snapshot + `InsightValidatorService` que descarta o marca `evidencia_verificada=false`. Alertas sin evidencia bajan de severidad automáticamente |
| Cifras calculadas por el modelo (promedios, sumas) | El validador no contrasta `valor`/`umbral` con el snapshot (solo rango). Desde 2026-11-07 el snapshot precalcula `produccion.lotes_sin_actividad_resumen` y el prompt v2 (regla 7) exige cifras literales del snapshot; al agrupar, el máximo (§9) |
| Spam del botón | Rate limit por usuario (5/min) y tenant (30/hora); idempotencia por `snapshot_hash` en ventana 30 min (segundo POST idéntico devuelve mismo insight) |
| Inconsistencia entre corridas | `temperature=0.2`; `prompt_version` fijo; snapshot como única fuente. Variación real solo si cambian datos o prompt |
| Privacidad de empleados | `anonimizar_empleados=true` por defecto — nombres → `EMP-###` antes de enviar; nunca se envían cédula, salario, cuenta bancaria, dirección. Snapshot auditable |
| Umbrales rígidos | Hardcoded en `services.php`. Fase 5 los migra a tabla `insight_umbrales` editable por UI |
| Fallo de Anthropic | Job `tries=3` con `backoff=[30,90,180]` solo para fallos transitorios (red, timeout, 408/409/429/5xx). Truncamiento por `max_tokens`, JSON inválido, rechazo y 4xx fallan en el primer intento (`InsightGenerationException::$reintentable`). En todos los casos → `Insight` → `FALLIDO` con `error_mensaje`, `respuesta_claude` cruda si la hubo, auditoría, y el frontend puede mostrar botón "reintentar" |
| Respuesta más larga que `max_tokens` | El generador revisa `stop_reason` antes de parsear y el prompt v2 acota la salida (12 alertas, 6 hallazgos, 6 recomendaciones, textos cortos, JSON compacto). Techo en 16000 tokens (§8) |

---

## 7. Referencias cruzadas

- [API_INSIGHTS.md](./API_INSIGHTS.md) — Documentación de la API para el equipo de frontend
- [API_VIAJES_OCR_BASCULA.md](./API_VIAJES_OCR_BASCULA.md) — Patrón OCR con Claude Vision (referencia usada al diseñar este módulo)
- [ClaudeVisionService.php](../app/Services/ClaudeVisionService.php) — Referencia del cliente HTTP a Anthropic
- [ProcesarFormularioExtractoraJob.php](../app/Jobs/ProcesarFormularioExtractoraJob.php) — Referencia del patrón Job async
- [DashboardService.php](../app/Services/DashboardService.php) — Reutilizado como fuente base del snapshot

---

## 8. Incidente 2026-10-22 — respuesta truncada (insight #116)

### 8.1 Qué pasó

El insight #116 (tenant 5, mensual octubre 2026, scope TENANT, prompt `insights.v2`) terminó `FALLIDO` con `error_mensaje` "La respuesta de Anthropic no es JSON válido: {…" tras 3 intentos y 277 s. Al repetir la llamada con el mismo snapshot (`/tmp/replay116.php` vía `php artisan tinker --execute`):

| Dato | Valor |
|---|---|
| `stop_reason` | `max_tokens` |
| `output_tokens` | 4000 (el techo configurado) |
| Texto recibido | 10 899 caracteres, cortado a media palabra dentro de una recomendación |
| `json_decode` | Syntax error |

Causa raíz: `ANTHROPIC_INSIGHTS_MAX_TOKENS=4000` se fijó para el prompt v1 (15 alertas, 2 dominios). El prompt v2 pedía hasta 20 alertas, hallazgos cruzados y 10 recomendaciones en 8 dominios, con JSON indentado, y supera los 4000 tokens con facilidad. Nadie revisaba `stop_reason`, así que el JSON cortado se reportaba como inválido, se reintentaba 3 veces con el mismo resultado (temperatura 0.2) y la respuesta cruda no se guardaba.

De paso se encontró que `dias_sin` y `dias_sin_cosecha` llegaban negativos al modelo (`-168` para una labor del 16 de mayo con corte 31 de octubre): en Carbon 3 `diffInDays` devuelve el signo según el orden de los operandos y el código partía del corte. `excede_ciclo` nunca se activaba y el orden descendente quedaba invertido.

### 8.2 Cambios (sin migración)

| Archivo | Cambio |
|---|---|
| [InsightGenerationException](../app/Exceptions/InsightGenerationException.php) | Nuevo flag `reintentable` (default `true`) |
| [InsightGeneratorService](../app/Services/InsightGeneratorService.php) | Revisa `stop_reason` (`max_tokens`, `refusal`) antes de parsear; `parsearRespuesta()` pública y probada sin BD; errores de parseo y 4xx no reintentables; `Http::retry` solo para transitorios y con `throw: false` para que el status real llegue al mensaje; timeout configurable |
| [GenerarInsightJob](../app/Jobs/GenerarInsightJob.php) | Guarda `respuesta_claude` aunque falle el parseo; `$this->fail()` inmediato si no es reintentable; `error_mensaje` dice cuántos intentos hubo |
| [config/services.php](../config/services.php) | `max_tokens_output` 4000 → 16000; nuevo `timeout_segundos` (150) |
| [InsightPromptVersionV2Seeder](../database/seeders/InsightPromptVersionV2Seeder.php) | Presupuesto de salida: 12 alertas, 6 hallazgos, 6 recomendaciones, descripciones ≤ 300/250 caracteres, JSON compacto en una línea. Se actualiza `insights.v2` en sitio (`updateOrCreate`) |
| [InsightSnapshotService](../app/Services/InsightSnapshotService.php) | `diasTranscurridos()` pública y estática, siempre desde la fecha antigua; usada en cobertura y en `diasSinCosecha()` |
| [InsightGeneratorParseoTest](../tests/Unit/Services/Insights/InsightGeneratorParseoTest.php) | 8 pruebas puras: truncamiento, rechazo, JSON inválido, code fences, sin texto, signo de los días |

Contrato API: solo cambia el texto de `error_mensaje` y que `intentos` puede ser 1 en FALLIDO (API_INSIGHTS §2.2 y §10). Sin cambios de shape.

### 8.3 Despliegue

```bash
# 1) Si el .env fija el techo viejo, quitarlo o subirlo (el default ya es 16000)
grep ANTHROPIC_INSIGHTS .env

# 2) Prompt v2 acotado (updateOrCreate, no toca insights existentes)
php artisan db:seed --class=InsightPromptVersionV2Seeder

# 3) Config y worker
php artisan config:cache
php artisan queue:restart
```

Verificación: un `POST /insights` nuevo para el mismo período del #116 (el FALLIDO no se reutiliza) debe quedar `COMPLETADO` en un solo intento, y en `respuesta_claude.stop_reason` debe leerse `end_turn`. Las labores de cobertura deben traer `dias_sin` positivo y `excede_ciclo: true` donde corresponda.

### 8.4 Pendiente

- Las llamadas de intentos fallidos no se registran en `anthropic_usage` (solo el intento exitoso). El costo real de un insight FALLIDO queda en `respuesta_claude.usage`, pero no en el tracking transversal.

---

## 9. Caso 2026-11-07 — cifras calculadas por el modelo (insight #147)

### 9.1 Qué pasó

Tenant 5, insight mensual de noviembre 2026, scope TENANT. La tarjeta "Todos los lotes sin cosecha por 91-104 días" mostraba como cifra principal **95,6 días sin cosecha**. Ese número no existe en la base de datos ni en el snapshot.

Verificado en prod con [verificacion_insights_cosecha_cobertura.sql](../verificacion_insights_cosecha_cobertura.sql):

| Dato | Valor |
|---|---|
| Planillas 2026 | ene–ago 191 APROBADA; sept 10 BORRADOR (1 al 11); oct y nov sin planillas |
| Rango del insight | 2026-11-01 → 2026-11-30 (`resolverRango()` mensual = mes calendario completo) |
| Producción aprobada en el rango | 0 registros, 0 kg |
| `lotes_sin_actividad[].dias_sin_cosecha` | 104 (Marsella, última 18-ago), 101 (Tagüi, 21-ago), 95 (Siembra 2017, 27-ago), 91 (Bambu y Siembra 2012, 31-ago), contados hasta el 30-nov |
| `evidencia.valor` que escribió Claude | 95.6 |
| Promedio real de los cinco | 96.4 |

Claude agrupó los cinco lotes en una sola alerta (como pide el prompt) y rellenó `evidencia.valor` con un promedio propio, mal calculado. `InsightValidatorService::numeroValido()` solo revisa que el número esté entre −100 000 y 100 000 000; la whitelist antialucinación cubre ids, no cifras. El frontend pinta `valor` como cifra grande de la tarjeta.

Hallazgos colaterales del mismo caso, **sin corregir** (ver 9.4):
- Los "días sin" se cuentan contra `periodo_hasta` (fin de mes) aunque no haya llegado: 23 días de más el 7-nov.
- Producción y última cosecha exigen planilla APROBADA; cobertura no. Las 41 cosechas de septiembre en borrador son invisibles para la primera y no para la segunda.
- `cobertura.labores_por_lote` solo lista lotes que alguna vez recibieron la labor; un lote que nunca tuvo PODA no aparece y la IA no puede alertarlo (la tarjeta decía "3 lotes" sin SANIDAD cuando son 5).
- Cinco insights del mismo noviembre vacío entre el 3 y el 7 de noviembre dieron 2, 2, 3, 5 y 5 alertas con los mismos datos.

### 9.2 Cambios (sin migración)

| Archivo | Cambio |
|---|---|
| [InsightSnapshotService](../app/Services/InsightSnapshotService.php) | Nueva clave `produccion.lotes_sin_actividad_resumen` con `n_lotes`, `n_lotes_sin_historial`, `dias_sin_cosecha_max/min/promedio`, `lote_id_max`, `lote_nombre_max`, calculada sobre **todos** los lotes sin actividad (no solo los top-N listados). Método público y estático `resumenLotesSinActividad()`, puro, probado sin BD. `lotes_sin_actividad` no cambia de shape |
| [InsightPromptVersionV2Seeder](../database/seeders/InsightPromptVersionV2Seeder.php) | Regla 7 de antialucinación: `evidencia.valor`, `evidencia.umbral` y los números del texto deben aparecer literalmente en el snapshot o en los umbrales; nada de aritmética propia; al agrupar lotes o empleados, `valor` es el máximo y `lote_id`/`empleado_id` el de ese máximo; el rango se cita en `descripcion`. Se actualiza `insights.v2` en sitio (`updateOrCreate`) |
| [InsightSnapshotResumenTest](../tests/Unit/Services/Insights/InsightSnapshotResumenTest.php) | 5 pruebas puras: caso real del #147 (max 104 Marsella, promedio 96.4), orden de entrada, lotes sin historial, vacío, redondeo |

Contrato API: sin cambios de shape. `alertas[].valor` sigue siendo un número; lo que cambia es su procedencia (API_INSIGHTS §3.2).

### 9.3 Despliegue

```bash
php artisan db:seed --class=InsightPromptVersionV2Seeder   # regla 7 en insights.v2
php artisan queue:restart                                  # el worker toma el snapshot nuevo
```

Verificación: un `POST /insights` nuevo del mismo período (los anteriores no se reutilizan pasados 30 min) debe traer en `snapshot_json.produccion.lotes_sin_actividad_resumen` el máximo 104 y promedio 96.4, y la alerta agrupada de `rendimiento_lotes` debe tener `valor` = 104 con `lote_id` = 20 (Marsella). Bloque 10 del SQL de verificación.

### 9.4 Pendiente

- ~~Acotar el corte de los "días sin" a hoy cuando `periodo_hasta` es futuro.~~ Hecho 2026-12-10 (§11): `InsightSnapshotService::fechaCorte()`.
- ~~Avisar en el snapshot cuando el período no tiene planillas aprobadas y cuántas hay en borrador, para que la IA no diagnostique "producción cero" como problema agronómico.~~ Hecho 2026-12-10 (§11): sección `registro_planillas`.
- Incluir en `cobertura` los lotes sin historial de una labor (hoy desaparecen del snapshot).
- Mismo criterio de aprobación en producción y cobertura.
- Validador: para métricas conocidas (`dias_sin_cosecha`, `dias_sin_labor`), contrastar `valor` contra el snapshot y anular si no existe (opción 3 del caso, no aplicada).

---

## 10. Clavijos pendientes en el snapshot — 2026-11-11

### 10.1 Qué se pidió

Que el insight incluya una consulta de los **clavijos pendientes** (Viajes → Ajuste de gajos, [API_VIAJES §13](./API_VIAJES.md)) cuando la diferencia entre lo reportado en campo y lo cargado a camión es **mayor a 10 gajos**. Hasta ahora `medicion` solo traía la desviación porcentual reportado/reconteo por lote: una cosecha con 150 gajos que nunca subieron a un camión era invisible para la IA aunque la nómina ya la marcara como ALTA (API_NOMINA §4.4).

### 10.2 Diseño

| Decisión | Por qué |
|---|---|
| Misma query que la pantalla de ajuste: `AjusteGajosService::queryCosechasPendientes()` (antes privada, `buildQuery`) | La IA debe alertar exactamente lo que el usuario ve en Ajuste de gajos: planilla APROBADA, sin ajuste CLAVIJO, sin snooze MANTENIDO vigente, ≥ 3 viajes finalizados después de la cosecha (§13.3) |
| El faltante sale de `RegistroCosecha::gajosPendientesEnviar()` (y la query lleva encima `scopeConGajosPendientesEnviar`) | Es la regla única que ya comparten la alerta de nómina y los selects del viaje (§13.10, punto 4). Excluye el detalle "toda la cosecha" (`gajos_en_viaje NULL`), que la fórmula de §13.2 cuenta como 0 cargados |
| Umbral `GajosCosecha::TOLERANCIA_SOBRECONTEO` (10), estricto: 10 queda fuera, 11 entra | Es el mismo corte con el que la nómina pasa de BAJA a ALTA (`severidadDespacho`). Se expone en `meta.umbrales_configurados.gajos_pendientes_clavijo` **sin `env`** para que no se desincronice |
| Es un backlog, no una métrica del período | Se listan las cosechas con fecha ≤ `periodo_hasta` aunque sean de meses anteriores (`en_periodo` las distingue): una decisión pendiente de agosto sigue pendiente en noviembre. `viajes_transcurridos` y `dias_desde_cosecha` se cuentan hasta **hoy**, no hasta `periodo_hasta` (evita el corte futuro de §9.4) |
| `resumen` y `por_lote` precalculados sobre **todas** las cosechas > 10, no solo las top-N listadas | Regla 7 del prompt (§9): la IA cita totales y máximos literales. `por_lote[].gajos_pendientes` es el `valor` cuando agrupa la alerta por lote |
| Las de 1..10 gajos solo se cuentan (`n_cosechas_bajo_umbral`, `gajos_bajo_umbral_total`) | Son el clavijo esperado por error de conteo: no merecen alerta pero dan contexto |
| Severidad en el prompt: ALTA; más de 100 gajos en una sola cosecha → CRITICA | 10× el umbral es una camionada, no un error de conteo. Es una decisión de prompt, ajustable en el seeder |
| La recomendación es siempre la misma: resolver en Ajuste de gajos (CLAVIJO o REASIGNADO), kpi `delta_medicion_pct` | No se agrega un KPI nuevo al enum del front (API_INSIGHTS §5) |

### 10.3 Shape de `medicion.clavijos_pendientes`

```json
{
  "umbral_gajos": 10,
  "resumen": {
    "n_cosechas": 2, "n_cosechas_en_periodo": 1, "n_cosechas_anteriores_al_periodo": 1, "n_lotes": 2,
    "gajos_pendientes_total": 350, "gajos_pendientes_max": 200, "gajos_pendientes_min": 150,
    "cosecha_id_max": 412, "fecha_max": "2026-05-05", "lote_id_max": 9, "lote_nombre_max": "Lote 2 - Sur",
    "kg_estimados_total": 7525.0, "dias_desde_cosecha_max": 190,
    "n_cosechas_bajo_umbral": 1, "gajos_bajo_umbral_total": 5
  },
  "por_lote": [
    { "lote_id": 9, "nombre": "Lote 2 - Sur", "n_cosechas": 1, "gajos_pendientes": 200, "kg_estimados": 4300.0 }
  ],
  "cosechas": [
    { "cosecha_id": 412, "fecha": "2026-05-05", "en_periodo": false, "lote_id": 9, "lote_nombre": "Lote 2 - Sur",
      "sublote_nombre": "S-B", "gajos_reportados": 300, "gajos_en_viajes": 100, "gajos_pendientes": 200,
      "kg_estimados": 4300.0, "viajes_transcurridos": 6, "dias_desde_cosecha": 190 }
  ]
}
```

- Orden de `cosechas`: más gajos pendientes primero; a igual cantidad, la más antigua. Ese orden define `cosecha_id_max`/`lote_id_max`/`fecha_max`.
- `kg_estimados` = `gajos_pendientes × registro_cosecha.promedio_kg_gajo`; `null` si la cosecha no tiene promedio (no se cae al promedio del lote para no hacer una consulta por fila). Los totales suman solo los conocidos.
- `cosechas` y `por_lote` se recortan a `top_n_por_seccion` (15); `resumen` no.
- Scope `PREDIO`/`LOTE` filtra por `registro_cosecha.lote_id` como las demás secciones.

### 10.4 Cambios (sin migración)

| Archivo | Cambio |
|---|---|
| [AjusteGajosService](../app/Services/AjusteGajosService.php) | `buildQuery()` pasa a ser pública como `queryCosechasPendientes()`; `getIndicador()` y `getCosechasPendientes()` la usan igual |
| [InsightSnapshotService](../app/Services/InsightSnapshotService.php) | Inyecta `AjusteGajosService`; `clavijosPendientes()` arma las filas (una consulta de cosechas con eager loads + una de fechas de viajes finalizados) y `seccionClavijosPendientes()` estática y pura hace filtro > umbral, orden, `resumen`, `por_lote` y top-N. Nueva clave `medicion.clavijos_pendientes` |
| [config/services.php](../config/services.php) | `umbrales.gajos_pendientes_clavijo` = `GajosCosecha::TOLERANCIA_SOBRECONTEO` (sin env) |
| [InsightPromptVersionV2Seeder](../database/seeders/InsightPromptVersionV2Seeder.php) | Dominio 5 describe la sección; umbral ALTA/CRITICA, agrupación por lote (`valor` = `por_lote[].gajos_pendientes`, `metrica`/`umbral` = `gajos_pendientes_clavijo`) y acción fija (Ajuste de gajos); regla 7 incluye `clavijos_pendientes.resumen.*`, `por_lote[].gajos_pendientes` y `kg_estimados`; cruce con `top_lotes_desviacion`. Se actualiza `insights.v2` en sitio |
| [InsightSnapshotClavijosPendientesTest (Unit)](../tests/Unit/Services/Insights/InsightSnapshotClavijosPendientesTest.php) | 9 pruebas puras: umbral estricto, resumen, por_lote, orden y empates, top-N sin recortar el resumen, vacío, solo clavijos pequeños, kg nulos, campos de la fila |
| [InsightSnapshotClavijosPendientesTest (Feature)](../tests/Feature/Services/Insights/InsightSnapshotClavijosPendientesTest.php) | 4 pruebas con BD para CI: escenario A–E (150 y 200 entran, 5 se cuenta, CLAVIJO y posterior a `hasta` no), umbral en `meta`, scope LOTE, sin 3 viajes no es clavijo |
| [verificacion_insights_clavijos_pendientes.sql](../verificacion_insights_clavijos_pendientes.sql) | 6 bloques de solo lectura: indicador de §13, backlog con la regla única, resumen y por_lote esperados, snapshot guardado y alertas producidas |

Contrato API: sin cambios de shape en `GET /insights/{id}`. Las alertas nuevas llegan con `dominio = calidad_medicion`, `metrica = gajos_pendientes_clavijo`, `umbral = 10` y `lote_id` verificable por la whitelist; el `cosecha_id` va en `descripcion` y `evidencia_json` (la alerta no tiene FK a cosecha). Ver API_INSIGHTS §4 y §10.

### 10.5 Despliegue

```bash
php artisan db:seed --class=InsightPromptVersionV2Seeder   # prompt v2 con clavijos pendientes (updateOrCreate)
php artisan config:cache                                   # umbral nuevo en services.php
php artisan queue:restart                                  # el worker toma el snapshot nuevo
```

Verificación: bloques 0–3 del SQL **antes** del deploy (qué va a listar el snapshot para el tenant y si coincide con el banner de Ajuste de gajos); después, un `POST /insights` nuevo (los anteriores no se reutilizan pasados 30 min) y bloques 4–5: `snapshot_json.medicion.clavijos_pendientes.resumen` igual al bloque 2 y alertas de `calidad_medicion` con `umbral = 10` y `evidencia_verificada = true`.

### 10.6 Límites y pendientes

- Las cosechas silenciadas con MANTENIDO vigente se excluyen como en la pantalla (§13.11) y no se cuentan; si hace falta, agregar `n_cosechas_silenciadas`.
- Una cosecha con detalle "toda la cosecha" (`gajos_en_viaje NULL`) o con `gajos_reconteo` distinto de la suma de camiones puede contar en el indicador de §13 (fórmula §13.2) y no en el snapshot (regla única), o al revés. El bloque 1 del SQL las evidencia; el fondo es el hallazgo ya anotado en §13 de que `queryCosechasPendientes` trata el detalle NULL como 0 cargados.
- `kg_estimados` depende de `registro_cosecha.promedio_kg_gajo`; si en prod viene vacío en muchas cosechas, evaluar `PromedioLoteResolver` con caché por lote.
- La alerta no se cierra sola: se marca RESUELTA a mano, y la siguiente corrida deja de mostrar la cosecha cuando el usuario decide en Ajuste de gajos.

---

## 11. Textos para el dueño de la finca y kilos desde la báscula — 2026-12-10

### 11.1 Qué se pidió

El usuario mostró el panel de inicio de prod (tenant 5, insight semanal del 10 de diciembre) y dijo que los hallazgos "casi no se pueden entender". Las seis tarjetas:

| Tarjeta | Problema |
|---|---|
| "Clavijos pendientes masivos: 3.201 gajos sin asignación a viajes" | Jerga ("clavijos", "asignación"), etiqueta con dos puntos, adjetivo de alarma |
| "Parálisis de cosecha: 6 lotes sin actividad entre 55 y 63 días" · "Todos los lotes activos del tenant sin cosecha." | "tenant" en la pantalla del cliente; CRITICA por lo que es falta de planillas aprobadas, no una finca parada; días contados hasta el domingo |
| "SANIDAD en atraso crítico: 271-314 días sin labor (ciclo 30 días)" · "Lotes 20 (Marsella), 19 (Bambu) y 23 (Tagüi)…" | Labor en mayúsculas, ids de lote en el texto, 314 días en vez de "10 meses" |
| PODA, PLATEO y FERTILIZACION, una tarjeta cada una | 4 de 6 tarjetas dicen lo mismo con otra labor |

En la misma revisión apareció que el snapshot sumaba `registro_cosecha.peso_confirmado`, igual que `GET /dashboard` ([API_DASHBOARD.md](./API_DASHBOARD.md), "De dónde salen los kilos"): con el flujo normal (gajos → viaje → báscula) la IA veía `total_kg: 0` y `kg_gajo: 0` en una finca con 17 viajes pesados, y los dominios `rendimiento_lotes` y `comparativa_ano_ano` no tenían con qué trabajar.

### 11.2 Diseño

| Decisión | Por qué |
|---|---|
| Sección nueva del prompt **PARA QUIÉN ESCRIBES**: lector = dueño o administrador; palabras prohibidas con su reemplazo; lotes solo por nombre; cifras y fechas en formato colombiano; ejemplos MAL/BIEN tomados de las tarjetas reales | El modelo copiaba el vocabulario del snapshot y del propio prompt ("tenant", "umbral", "ciclo", `SANIDAD`). Los ejemplos contrastados pesan más que una instrucción abstracta |
| `titulo` en una frase de máximo 80 caracteres, sin etiqueta ni alarma; `descripcion` en tres frases: qué pasa, por qué importa, `Qué hacer:` | La tarjeta muestra título y comienzo de la descripción: tienen que bastar. No se agregó un campo `que_hacer` para no migrar ni cambiar el shape |
| Pantallas del menú con su nombre real (Operaciones, Viajes → Ajuste de gajos, Mi plantación, Colaboradores, Novedades, Pagos) | La acción tiene que señalar dónde se resuelve; sin la lista el modelo inventa pantallas |
| Lapsos en palabras precalculados (`tiempo_sin`, `tiempo_sin_cosecha`, `tiempo_sin_cosecha_max/min`, `tiempo_desde_ultima_aprobada`) con `duracionLegible()` | "Unos 10 meses" se entiende; 314 días no. Convertir días a meses es aritmética y la regla 7 la prohíbe, así que la hace PHP. Redondea hacia abajo |
| Cambiar el formato de una cifra (3201 → "3.201", fecha ISO → "18 de agosto") se declara explícitamente como permitido | Sin esa aclaración la regla 7 ("tal cual en el snapshot") empuja al modelo a dejar las cifras crudas |
| `fechaCorte()`: los "días sin cosecha / sin labor" se cuentan hasta hoy si el período no terminó; las consultas de última fecha se acotan a `fecha <= corte` | Pendiente de §9.4. Además `meta.periodo.en_curso`, `meta.hoy` y `meta.fecha_corte` le dicen al modelo que los totales son parciales |
| Sección `registro_planillas` (aprobadas y en borrador del período, borradores totales, última aprobada y hace cuánto) y regla "falta de registro no es problema en el campo" | Pendiente de §9.4. Sin planillas aprobadas, o con todos los lotes sin cosecha: una sola alerta ALTA que manda a aprobar planillas, no una CRITICA de "parálisis" más las derivadas |
| Máximo 2 alertas de `cobertura_agronomica`; con más de dos labores atrasadas, una sola que las enumera. Si `dias_sin` pasa del triple del ciclo se agrega "si ya se hizo, falta registrarla" | Cuatro tarjetas casi iguales tapaban las otras dos. Una labor con 10 meses de atraso suele ser una labor sin registrar |
| Kilos del snapshot con `ProduccionCosechaService` (pesaje a mano → báscula del viaje → estimado con el promedio del lote), el mismo servicio de `GET /dashboard` | Una sola regla para el panel y para la IA. `total_kg_pesados` / `total_kg_estimados` y `kg_estimados` por lote separan lo medido de lo estimado, y el prompt prohíbe alertar caídas sobre un período mayormente estimado |
| Se actualiza `insights.v2` en sitio (`updateOrCreate`), como en §8, §9 y §10 | Mismo criterio de los tres ajustes anteriores: no hay que tocar `ANTHROPIC_INSIGHTS_PROMPT_VERSION` ni la config de prod |

### 11.3 Cambios en el snapshot

```json
{
  "meta": {
    "periodo": { "desde": "2026-12-07", "hasta": "2026-12-13", "tipo": "SEMANAL", "en_curso": true },
    "hoy": "2026-12-10",
    "fecha_corte": "2026-12-10"
  },
  "registro_planillas": {
    "planillas_aprobadas_periodo": 0, "planillas_en_borrador_periodo": 0, "planillas_en_borrador_total": 4,
    "ultima_planilla_aprobada": "2026-10-19", "dias_desde_ultima_aprobada": 52, "tiempo_desde_ultima_aprobada": "7 semanas"
  },
  "produccion": {
    "total_kg": 27150.0, "total_kg_pesados": 19250.0, "total_kg_estimados": 7900.0,
    "top_lotes": [{ "lote_id": 20, "nombre": "Marsella", "kg": 21000.0, "kg_estimados": 7000.0, "gajos": 1500, "kg_gajo": 14.0 }],
    "lotes_sin_actividad": [{ "lote_id": 19, "nombre": "Bambu", "dias_sin_cosecha": 52, "tiempo_sin_cosecha": "7 semanas" }],
    "lotes_sin_actividad_resumen": { "tiempo_sin_cosecha_max": "8 semanas", "tiempo_sin_cosecha_min": "7 semanas" }
  },
  "cobertura": {
    "labores_por_lote": [{ "lote_id": 20, "labor": "SANIDAD", "dias_sin": 311, "tiempo_sin": "10 meses", "ciclo_esperado_dias": 30, "excede_ciclo": true }]
  }
}
```

- Solo se muestran las claves nuevas o que cambian de origen; el resto del snapshot es el de antes.
- `duracionLegible()`: 0 → "hoy", 1 → "1 día", hasta 13 en días, de 14 a 59 en semanas, de 60 a 729 en meses de 30 días, desde 730 en años.
- `comparativa_anual` y `kg_gajo_mes_anterior` usan la misma valoración de kilos. De paso, el mes y el año anterior se calculan con `subMonthNoOverflow()` / `subYearNoOverflow()`: con un rango que empezaba un día 31 (o un 29 de febrero) el mes de comparación se desbordaba al siguiente.

### 11.4 Cambios (sin migración)

| Archivo | Cambio |
|---|---|
| [ProduccionCosechaService](../app/Services/ProduccionCosechaService.php) | Nuevo. `porLote()` (una consulta agregada con `LEFT JOIN LATERAL` sobre `viaje_detalle` + `PromedioLoteResolver::paraPeriodo()` por lote) y `valorarLote()` / `totales()` puras |
| [InsightSnapshotService](../app/Services/InsightSnapshotService.php) | Inyecta el servicio; `produccion()` y `comparativaAnual()` dejan de sumar `peso_confirmado`; `registroPlanillas()`; `fechaCorte()` y `duracionLegible()` públicas y estáticas; `tiempo_*` en lotes sin actividad, su resumen y cobertura; `meta.periodo.en_curso`, `meta.hoy`, `meta.fecha_corte` |
| [DashboardService](../app/Services/DashboardService.php) | Mismo servicio para `indicadores` y `lotes` (API_DASHBOARD) |
| [InsightPromptVersionV2Seeder](../database/seeders/InsightPromptVersionV2Seeder.php) | Secciones CÓMO LEER LOS DATOS ANTES DE ALERTAR y PARA QUIÉN ESCRIBES; reglas 5, 6 y 7 reescritas; `cosecha_id` a `evidencia`; título de 80 caracteres |
| [ProduccionCosechaServiceTest](../tests/Unit/Services/ProduccionCosechaServiceTest.php) | 9 pruebas puras de la valoración de kilos |
| [InsightSnapshotLegibleTest](../tests/Unit/Services/Insights/InsightSnapshotLegibleTest.php) | 8 pruebas puras: corte a hoy (caso #147: 81 y no 104), lapsos en palabras, resumen |
| [DashboardPeriodoTest](../tests/Feature/Api/Dashboard/DashboardPeriodoTest.php) | 3 pruebas con BD para CI: báscula + estimado, lote sin cosecha con su promedio vigente, pesaje a mano |

Contrato API: sin cambios de shape en `GET /insights/{id}`. Cambian los textos, baja `valor` en los "días sin" de períodos en curso y aparece `evidencia.cosecha_id` (API_INSIGHTS §3.5 y §3.6).

### 11.5 Despliegue

```bash
php artisan db:seed --class=InsightPromptVersionV2Seeder   # prompt v2 con las reglas de redacción (updateOrCreate)
php artisan queue:restart                                  # el worker toma el snapshot nuevo
```

Sin migración y sin `config:cache` (no cambia `services.php`). Verificación: un `POST /insights` nuevo (o "Regenerar" en el panel; los anteriores conservan su texto) y revisar en la respuesta que ningún `titulo` traiga "tenant", ids de lote ni labores en mayúsculas, que cada `descripcion` tenga su `Qué hacer:`, y en `snapshot_json` que `produccion.total_kg` ya no sea 0 en un mes con viajes finalizados (`verificacion_dashboard_promedio_lote.sql`, bloque 2).

### 11.6 Límites y pendientes

- La redacción depende del modelo (Haiku 4.5, temperatura 0,2): las reglas bajan mucho la jerga pero no la garantizan. Si reaparece, el siguiente paso es un saneador en `InsightValidatorService` que marque o reescriba textos con palabras de la lista prohibida; no se hizo porque todavía no hay evidencia de que haga falta.
- Las etiquetas que arma el frontend ("días sin atender el lote", nombres de dominio, "Análisis con IA") no pasan por el prompt: ver [ENTREGA_FRONT_DASHBOARD_E_INSIGHTS_LEGIBLES.md](./ENTREGA_FRONT_DASHBOARD_E_INSIGHTS_LEGIBLES.md).
- Siguen abiertos de §9.4: lotes sin historial de una labor en `cobertura`, mismo criterio de aprobación en producción y cobertura, y contrastar `valor` contra el snapshot en el validador.
- `calidad_viajes` no tiene scope por lote y `registro_planillas` es de toda la finca aunque el insight sea de un predio o un lote.
