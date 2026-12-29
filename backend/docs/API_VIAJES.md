# API Viajes — Contrato y Reglas de Negocio

Documento de referencia para implementar los endpoints del módulo de Viajes. Cubre las 3 tablas paramétricas (`empresa_transportadora`, `transportadores`, `extractoras`), la tabla `viajes` refactorizada, su máquina de estados y el dashboard de indicadores.

---

## 1. Visión general

Un **viaje** representa un despacho de fruto de palma desde el predio hacia una **extractora**. El viaje lo realiza un **transportador** (persona natural, asociada a una **empresa transportadora**) en un vehículo con una placa específica.

El ciclo de vida del viaje pasa por **tres estados secuenciales**:

```
CREADO ──▶ EN_VALIDACION ──▶ FINALIZADO
```

- **CREADO**: planilla abierta. Se enlazan las cosechas (`viaje_detalle`) que van en el camión y se hace el **reconteo de gajos** (se corrigen los gajos reportados contra los realmente cargados); también se puede capturar `peso_confirmado` opcional. Es el único estado donde el viaje es editable. Hay **dos rutas de salida**:
  1. **Aprobar reconteo de todos los detalles** → auto-transición a `EN_VALIDACION` (fincas que pagan por producción).
  2. **Saltar a validación** vía `POST /viajes/{id}/saltar-validacion` → no requiere detalles ni reconteos aprobados (fincas que pagan por jornal y no llevan control de cosechas).
- **EN_VALIDACION**: el camión llegó a la extractora y se está validando lo que reportaron. Aquí se hidratan los datos del **formulario de extractora** (peso recibido, número de remisión interna de la extractora, fecha/hora de llegada, observaciones, y los 5 porcentajes de calificación de fruto: verde, sobre maduro, podrido, pedúnculo largo, mal formado). La hidratación puede ocurrir vía OCR del documento (`POST /viajes/{id}/documento-bascula`) o vía captura manual (`PATCH /viajes/{id}/validar`).
- **FINALIZADO**: el viaje está cerrado. Solo lectura (🆕 2026-10-12: salvo `POST /viajes/{id}/reabrir` con el permiso especial `viajes.reabrir`, que lo devuelve a `CREADO`, §5.10). Al entrar a este estado se dispara el cálculo final del promedio kg/gajo en los `registro_cosecha` asociados **solo si hay detalles + peso + gajos**; los viajes "paga por jornal" sin detalles cierran sin recalcular nada.

El campo `remision` (formato `REM-{YYYY}-{NNN}`) se autogenera al crear el viaje y es el identificador visible para el usuario.

---

## 2. Entidades

### 2.1 `empresa_transportadora`

| Campo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `tenant_id` | FK tenants | sí | Multi-tenant |
| `razon_social` | string(150) | sí | |
| `nit` | string(30) | sí | `unique(tenant_id, nit)` |
| `telefono` | string(30) | no | |
| `direccion` | string(200) | no | |
| `ciudad` | string(100) | no | |
| `email` | string(150) | no | |
| `contacto_nombre` | string(150) | no | |
| `observaciones` | text | no | |
| `estado` | boolean | no | default `true` |

### 2.2 `transportadores`

| Campo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `tenant_id` | FK tenants | sí | |
| `empresa_transportadora_id` | FK | sí | `restrictOnDelete` |
| `nombres` | string(100) | sí | |
| `apellidos` | string(100) | sí | |
| `placa_vehiculo` | string(20) | sí | `unique(tenant_id, placa_vehiculo)` |
| `tipo_documento` | string(15) | no | CC, CE, PPT, PASAPORTE |
| `numero_documento` | string(30) | no | |
| `telefono` | string(30) | no | |
| `licencia_conduccion` | string(30) | no | |
| `licencia_vencimiento` | date | no | |
| `tipo_vehiculo` | string(50) | no | "Camión NHR", "Turbo", etc. |
| `capacidad_kg` | decimal(10,2) | no | |
| `observaciones` | text | no | |
| `estado` | boolean | no | default `true` |

### 2.3 `extractoras`

| Campo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `tenant_id` | FK tenants | sí | |
| `razon_social` | string(150) | sí | |
| `nit` | string(30) | sí | `unique(tenant_id, nit)` |
| `ubicacion` | string(200) | sí | Dirección / punto físico |
| `departamento_codigo` | FK departamentos | no | `nullOnDelete` |
| `municipio_codigo` | FK municipios | no | `nullOnDelete` |
| `ciudad` | string(100) | no | |
| `telefono` | string(30) | no | |
| `email` | string(150) | no | |
| `contacto_nombre` | string(150) | no | |
| `distancia_km` | decimal(6,2) | no | Para costeo logístico futuro |
| `observaciones` | text | no | |
| `estado` | boolean | no | default `true` |

### 2.4 `viajes` (refactorizada)

| Campo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `tenant_id` | FK tenants | sí | |
| `empresa_transportadora_id` | FK | sí | Snapshot derivado del transportador |
| `transportador_id` | FK | sí | Seleccionado en el form |
| `extractora_id` | FK | sí | Seleccionado en el form |
| `remision` | string(30) | sí | Auto `REM-{YYYY}-{NNN}` (sin rango) o `{prefijo}-{NNN}` (con rango) · `unique(tenant_id, remision)` |
| `rango_numeracion_id` | FK rango_numeracion | no | Rango de numeración utilizado al crear el viaje. `NULL` = consecutivo automático `REM-{YYYY}-{NNN}`. |
| `placa_vehiculo` | string(20) | sí | **Snapshot** del transportador |
| `nombre_conductor` | string(100) | sí | **Snapshot** del transportador |
| `fecha_viaje` | date | sí | |
| `hora_salida` | time | no | Hora planeada de salida, `HH:mm`. **Opcional** (🆕 2026-09-28: la columna siempre fue nullable, solo el request la exigía). `null` cuando no se conoce; el desprendible la pinta como "—". |
| `peso_viaje` | decimal(12,4) | no | Peso recibido por la extractora, en kg (hasta 4 decimales; `decimal:0,4` en el request). Se hidrata en EN_VALIDACION (OCR o manual). |
| `cantidad_gajos_total` | integer | no | Se llena con el reconteo (queda NULL en viajes "paga por jornal") |
| `numero_remision_extractora` | string(50) | no | Número de remisión impreso en el tiquete de la extractora (etiqueta "N° Remisión" / "No. Documento"). En la práctica es la remisión de la finca transcrita por la planta, sin prefijo y con sus propios ceros (`0170` para `FPA26-170`); el OCR la cruza contra `remision` como alerta no bloqueante ([API_VIAJES_OCR_BASCULA.md §3.3](./API_VIAJES_OCR_BASCULA.md)) |
| `fecha_llegada` | date | no | Reportada por la extractora |
| `hora_llegada` | time | no | Reportada por la extractora |
| `fruto_verde` | decimal(5,2) | no | % de fruto verde según la calificación impresa en la remisión (0–100) |
| `sobre_maduro` | decimal(5,2) | no | % de fruto sobre maduro (0–100) |
| `podrido` | decimal(5,2) | no | % de fruto podrido (0–100) |
| `pedunculo_largo` | decimal(5,2) | no | % de fruto con pedúnculo largo (0–100) |
| `mal_formado` | decimal(5,2) | no | % de fruto mal formado (0–100) |
| `observaciones_extractora` | string(500) | no | Notas que reporta la extractora |
| `observaciones` | string(255) | no | Notas internas del operador |
| `es_homogeneo` | boolean | no | **Solo lectura — calculado por el sistema.** `true` si todas las cosechas activas del viaje son del mismo lote; `false` si hay lotes distintos. Se recalcula en cada `addDetalle`/`removeDetalle`. |
| `estado` | varchar(20) | sí | CHECK: CREADO, EN_VALIDACION, FINALIZADO |
| `estado_activo` | boolean | no | **Legacy.** Era el marcador de borrado lógico; `DELETE /viajes/{id}` hoy borra físicamente. Solo quedan en `false` los viajes anulados antes de ese cambio, que siguen ocupando su consecutivo hasta que se purguen (`php artisan viajes:purgar-anulados`). ⚠️ La purga filtra por `estado_activo`, **no por `estado`**: un viaje `FINALIZADO` que quedó anulado sí entra. Por eso el comando recalcula el peso de las cuadrillas afectadas — ver [§6.4](#64-peso_calculado_empleado-se-recalcula-no-se-acumula). |
| `despachado_at` | timestamp | no | **Legacy/deprecated** (read-only desde refactor a 3 estados) |
| `llegada_planta_at` | timestamp | no | **Legacy/deprecated** (read-only desde refactor a 3 estados) |
| `validacion_at` | timestamp | no | Audit de transición CREADO → EN_VALIDACION |
| `finalizado_at` | timestamp | no | Audit de transición EN_VALIDACION → FINALIZADO |
| `creado_por` | FK users | no | Auditoría |
| `sync_uuid` | uuid | no | Offline — unique |
| `sync_estado` | enum | no | `LOCAL` \| `SINCRONIZADO` |

> **Columna eliminada:** `numero_viaje` — reemplazado por `remision`.

### 2.5 `viaje_detalle` (pivot — ampliado)

Conecta `viajes` con `registro_cosecha` (N:M). Soporta **cosechas partidas**: una misma cosecha puede repartirse en múltiples viajes (camiones distintos), cada uno con su propio `gajos_en_viaje`.

| Campo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `tenant_id` | FK | sí | |
| `viaje_id` | FK viajes | sí | |
| `cosecha_id` | FK registro_cosecha | sí | |
| `gajos_en_viaje` | integer | no | Gajos de esta cosecha que van en **este** viaje. `NULL` = todos los gajos (modo legacy / sin split). Se usa como reconteo por viaje; al guardar, `registro_cosecha.gajos_reconteo` se actualiza al `SUM` acumulado de todos los splits. |
| `promedio_aplicado` | decimal(10,4) | no | **Solo lectura — lo escribe el sistema al finalizar el viaje.** Promedio kg/gajo con el que se calculó el aporte de este detalle. `NULL` = el detalle nunca pasó por una finalización. Ver [§6.4](#64-peso_calculado_empleado-se-recalcula-no-se-acumula). |
| `reconteo_aprobado` | boolean | no | default `false` · marca que el supervisor aceptó el conteo |
| `reconteo_aprobado_at` | timestamp | no | |
| `reconteo_aprobado_por` | FK users | no | `nullOnDelete` |
| `estado` | boolean | no | default `true` (soft delete interno) |

**Índice único parcial (Postgres):**

```sql
-- Una cosecha NO puede estar dos veces en el mismo viaje activo,
-- pero SÍ puede estar en varios viajes distintos (split).
CREATE UNIQUE INDEX viaje_detalle_cosecha_viaje_unique
ON viaje_detalle (cosecha_id, viaje_id)
WHERE estado = true;
```

Si el viaje se elimina, sus detalles se borran con él y los gajos del split quedan liberados para otros viajes.

**Gajos pendientes por enviar (campo computado — no persiste):**
El endpoint `GET /viajes/operaciones/{id}/cosechas` devuelve `gajos_pendientes_enviar`:
```
gajos_pendientes = COALESCE(gajos_reconteo, gajos_reportados) − SUM(gajos_en_viaje de detalles activos con valor explícito)
```

---

## 3. Máquina de estados

| Transición | Endpoint | Requiere estado | Efecto |
|---|---|---|---|
| Crear viaje | `POST /viajes` | — | Crea en `CREADO`. Autogenera `remision`. Snapshot de placa/conductor desde `transportador_id`. |
| Aprobar reconteo de detalle | `POST /viajes/{id}/detalles/{detalleId}/aprobar-reconteo` | `CREADO` | Marca `reconteo_aprobado=true`. **Si todos los detalles del viaje quedan aprobados, el viaje auto-transiciona a `EN_VALIDACION`** (set `validacion_at = now()`). Acción de auditoría: `TRANSICIONAR_VALIDACION` cuando dispara el salto, `APROBAR_RECONTEO` en otro caso. |
| Saltar a validación | `POST /viajes/{id}/saltar-validacion` | `CREADO` | → `EN_VALIDACION`. **No exige** detalles enlazados ni reconteos aprobados. Para fincas que pagan por jornal y no llevan control de cosechas. Set `validacion_at = now()`. Body opcional: `{ observaciones?: string }` se concatena al campo `observaciones` del viaje. Acción auditoría: `SALTAR_VALIDACION`. |
| Validar (captura manual) | `PATCH /viajes/{id}/validar` | `EN_VALIDACION` | Hidrata los datos del formulario de extractora (peso, número de remisión extractora, fecha/hora de llegada, observaciones, y los 5 porcentajes de calificación: fruto_verde, sobre_maduro, podrido, pedunculo_largo, mal_formado). **No transiciona** estado. Todos los campos del payload son opcionales. Acción auditoría: `VALIDAR`. |
| Finalizar | `POST /viajes/{id}/finalizar` | `EN_VALIDACION` | → `FINALIZADO`. Set `finalizado_at = now()`. Dispara cálculo HOMOGENEO/NO_HOMOGENEO solo si el viaje tiene detalles enlazados con peso y gajos; si no hay detalles (paga por jornal), cierra sin recalcular. 🆕 2026-10-12: la respuesta trae `advertencias[]`; `NOMINA_LIQUIDADA_EN_FECHA` cuando una nómina que cubre `fecha_viaje` o la fecha de alguna cosecha transportada ya liquidó (no bloquea; ver §5.10 "la ventana"). |
| 🆕 **Reabrir** (2026-10-12) | `POST /viajes/{id}/reabrir` | `FINALIZADO` | → `CREADO`. Permiso **especial** `viajes.reabrir`. Solo si ninguna nómina que cubra `fecha_viaje` **o** la fecha de alguna cosecha transportada ha liquidado (409 `VIAJE_EN_NOMINA_LIQUIDADA`). Borra los `promedio_lote` del viaje, descongela `promedio_aplicado`, devuelve los reconteos a pendiente (conserva `gajos_en_viaje`), restaura `promedio_kg_gajo`, recalcula el peso de cuadrilla; conserva los datos de extractora y los documentos. `finalizado_at` y `validacion_at` en `NULL`. Body `{ motivo }`. Ver §5.10. Acción de auditoría: `REABRIR`. |
| 🆕 **Devolver a conteo** (2026-11-21) | `POST /viajes/{id}/devolver-a-creado` | `EN_VALIDACION` | → `CREADO`. Permiso `viajes.editar`. Sin guarda de nómina (no deshace ningún cálculo). `validacion_at = NULL`, reconteos de vuelta a pendiente (conserva `gajos_en_viaje`); conserva los datos de extractora y los documentos. Body opcional `{ motivo }`. Ver §5.11. Acción de auditoría: `DEVOLVER_A_CREADO`. |
| **OCR formulario extractora** (asistencia) | `POST /viajes/{id}/documento-bascula` | `EN_VALIDACION` | Sube foto/PDF y dispara `ProcesarFormularioExtractoraJob`. El Job extrae los 10 campos con Claude Vision y los guarda en `viaje_documento_bascula.datos_extraidos`; **NO toca la tabla `viajes`**. El frontend hace polling al GET, rellena el form con los datos extraídos y el operador revisa/edita. Al darle "Finalizar y guardar", el frontend dispara `PATCH /validar` + `POST /finalizar` con los datos editados. Si Claude tiene baja confianza o no lee los 3 críticos, el documento queda en `REVISION_MANUAL` (los datos se guardan igual; es solo una alerta visual). Ver [API_VIAJES_OCR_BASCULA.md](./API_VIAJES_OCR_BASCULA.md). |

Reglas cruzadas:

- `PUT /viajes/{id}` solo funciona en `CREADO`.
- Agregar detalles (`POST /viajes/{id}/detalles`), editar reconteo (`PUT /viajes/{id}/detalles/{detalleId}/reconteo`) y eliminar detalles (`DELETE /viajes/{id}/detalles/{detalleId}`) **solo** funcionan con `viaje.estado = CREADO` **y** `detalle.reconteo_aprobado = false`.
- `DELETE /viajes/{id}` es **físico**: borra la fila y sus hijos; bloqueado si `estado = FINALIZADO`. Se hace así para que el consecutivo de la remisión vuelva a quedar libre — `viajes` tiene `unique(tenant_id, remision)`, de modo que un viaje anulado que conservara su número lo bloquearía para siempre. Del viaje solo sobrevive el snapshot en auditoría.
  - Se borran: `viaje_detalle` (libera las cosechas para otro viaje) y `viaje_documento_bascula` (incluidos sus archivos en disco).
  - Se conservan: `cosecha_ajuste_gajos` (historial de nómina), soltando sus referencias `viaje_destino_id` / `viaje_detalle_id`.
  - Se limpian solas por `ON DELETE SET NULL`: `promedio_lote.viaje_id` e `insight_alertas.viaje_id`.
  - **Se recalcula** `cosecha_cuadrilla.peso_calculado_empleado` de las cosechas que tocaba el viaje, para devolverles lo que este había aportado. No hay FK que lo arrastre: es un valor derivado sin referencia al viaje que lo produjo, así que el recálculo es explícito. Ver [§6.4](#64-peso_calculado_empleado-se-recalcula-no-se-acumula).
  - 🆕 **Se resincroniza** `registro_cosecha.gajos_reconteo` de esas cosechas (2026-10-12): vuelve a ser `SUM(gajos_en_viaje)` de los camiones que quedan, o `NULL` si no queda ninguno (la nómina vuelve a `gajos_reportados`). Un detalle "toda la cosecha" (`gajos_en_viaje = NULL`) que sobreviva lo deja intacto. Lo mismo hace `DELETE /viajes/{id}/detalles/{detalleId}`. Antes nada lo revertía y la cosecha liquidaba el conteo parcial de un camión que ya no existía.
- Intentar una transición desde un estado incorrecto retorna **409** `VIAJE_ESTADO_INVALIDO`.
- Si un detalle tiene `reconteo_aprobado = true` y se intenta editar/eliminar → **409** `DETALLE_APROBADO`. 🆕 2026-11-21: mientras el viaje siga en `CREADO`, `POST /viajes/{id}/detalles/{detalleId}/desaprobar-reconteo` lo devuelve a pendiente (§5.6.1).
- 🆕 **Las vueltas atrás** son dos, y las dos llegan a `CREADO`: `POST /viajes/{id}/reabrir` (`FINALIZADO` → `CREADO`, permiso especial `viajes.reabrir`, §5.10) y, desde 2026-11-21, `POST /viajes/{id}/devolver-a-creado` (`EN_VALIDACION` → `CREADO`, permiso `viajes.editar`, §5.11). En ambas los detalles vuelven a `reconteo_aprobado = false` (se corrigen, se quitan o se re-aprueban). Al reabrir, además, `DELETE /viajes/{id}` vuelve a estar permitido y el desprendible (§14) deja de servirse hasta finalizar de nuevo. No existe `FINALIZADO` → `EN_VALIDACION`.

---

## 4. Endpoints

Todos los endpoints de viajes viven bajo `/api/v1/tenant/`. Requieren JWT + `X-Tenant-Id`.

### 4.1 Paramétricas (permiso `configuracion.editar` para CRUD; `viajes.crear` para los `/select`)

**Selects para el form "Nuevo Viaje"** (ya implementados):

```
GET    /empresas-transportadoras/select                                 Lista empresas activas
GET    /empresas-transportadoras/{empresa}/transportadores              Lista conductores activos de la empresa seleccionada
GET    /extractoras/select                                              Lista extractoras activas
```

**CRUD completo** (pendiente de implementar):

```
GET    /empresas-transportadoras              Listado paginado
POST   /empresas-transportadoras              Crear
GET    /empresas-transportadoras/{id}         Detalle
PUT    /empresas-transportadoras/{id}         Editar
DELETE /empresas-transportadoras/{id}         Soft delete (estado=false)

GET    /transportadores                       Listado paginado · filtro por empresa
POST   /transportadores                       Crear
GET    /transportadores/{id}                  Detalle
PUT    /transportadores/{id}                  Editar
DELETE /transportadores/{id}                  Soft delete

GET    /extractoras                           Listado paginado
POST   /extractoras                           Crear
GET    /extractoras/{id}                      Detalle
PUT    /extractoras/{id}                      Editar
DELETE /extractoras/{id}                      Soft delete
```

**Flujo del form "Nuevo Viaje" (3 selects encadenados):**

1. Al abrir el form, el frontend llama en paralelo:
   - `GET /empresas-transportadoras/select` → pobla dropdown "Transportador" (razón social de la empresa).
   - `GET /extractoras/select` → pobla dropdown "Extractora Destino".
2. Cuando el usuario elige una empresa, el frontend llama:
   - `GET /empresas-transportadoras/{empresa}/transportadores` → pobla dropdown "Conductor" con la lista de conductores de esa empresa (cada item incluye `id`, `nombres`, `apellidos`, `placa_vehiculo`).
3. Al elegir un conductor, el frontend auto-rellena el campo "Placa del Vehículo" con `transportador.placa_vehiculo` (deshabilitado, solo visual).
4. El submit envía `transportador_id` + `extractora_id` + `fecha_viaje` (+ `hora_salida`, opcional). El backend snapshoteá `empresa_transportadora_id`, `placa_vehiculo` y `nombre_conductor` automáticamente.

**Ejemplo de respuestas:**

`GET /empresas-transportadoras/select`
```json
{
  "data": [
    { "id": 1, "razon_social": "Transportes del Llano S.A.S.", "nit": "900123456-1" },
    { "id": 2, "razon_social": "Logística Palmera del Sur S.A.S.", "nit": "901234567-2" }
  ]
}
```

`GET /empresas-transportadoras/1/transportadores`
```json
{
  "data": [
    {
      "id": 12,
      "empresa_transportadora_id": 1,
      "nombres": "Carlos",
      "apellidos": "Rodríguez Pérez",
      "placa_vehiculo": "ABC-123",
      "tipo_vehiculo": "Camión NHR",
      "capacidad_kg": "8500.00"
    }
  ]
}
```

`GET /extractoras/select`
```json
{
  "data": [
    {
      "id": 1,
      "razon_social": "Extractora San Miguel S.A.",
      "nit": "830111222-1",
      "ubicacion": "Km 12 Vía San Martín - Puerto López",
      "ciudad": "San Martín",
      "distancia_km": "45.50"
    }
  ]
}
```

### 4.2 Viajes (permiso `viajes.*`)

```
GET    /viajes                                          Listado + filtros
GET    /viajes/indicadores                              KPIs del dashboard
GET    /viajes/operaciones-disponibles                  Operaciones APROBADAS con cosechas con gajos pendientes de enviar
GET    /viajes/operaciones/{operacionId}/cosechas       Cosechas de una operación con gajos pendientes (sin viaje o con split parcial)

POST   /viajes                                          Crear (estado=CREADO)
GET    /viajes/{id}                                     Detalle: detalles[].cosecha (lote, sublote, cuadrilla con nombres) + transportador + extractora. Ver §5.3.1
PUT    /viajes/{id}                                     Editar (solo CREADO)
DELETE /viajes/{id}                                     Borrado físico (libera el consecutivo)

POST   /viajes/{id}/detalles                            Agregar cosecha al viaje (solo CREADO)
DELETE /viajes/{id}/detalles/{detalleId}                Quitar cosecha (solo CREADO, detalle no aprobado)

PUT    /viajes/{id}/detalles/{detalleId}/reconteo       Hidratar gajos_en_viaje + peso_confirmado (solo CREADO, detalle no aprobado)
POST   /viajes/{id}/detalles/{detalleId}/aprobar-reconteo  Aprueba el reconteo de ese detalle (auto-transiciona a EN_VALIDACION si es el último)

POST   /viajes/{id}/saltar-validacion                   CREADO → EN_VALIDACION (sin reconteo, fincas paga-por-jornal)
PATCH  /viajes/{id}/validar                             Hidrata datos del formulario de extractora (no transiciona)
POST   /viajes/{id}/finalizar                           EN_VALIDACION → FINALIZADO
GET    /viajes/{id}/reabrir/verificar                   🆕 ¿Se puede reabrir? bloqueos, avisos y efectos previstos (sin efectos). Permiso viajes.reabrir. Ver §5.10
POST   /viajes/{id}/reabrir                             🆕 FINALIZADO → CREADO con { motivo }. Permiso especial viajes.reabrir. Ver §5.10

POST   /viajes/{id}/documento-bascula                   Sube formulario de extractora (foto/PDF). 202 + procesamiento async (pendiente OCR).
GET    /viajes/{id}/documento-bascula/{docId}           Polling del estado OCR + estado del viaje.

GET    /viajes/{id}/desprendible                        Desprendible "Remisión de fruta al transporte" (JSON). Solo FINALIZADO. Ver §14.
GET    /viajes/{id}/desprendible/pdf[?inline=1]         PDF del desprendible (attachment; inline=1 para imprimir). Solo FINALIZADO.
POST   /viajes/{id}/desprendible/whatsapp               URL firmada (7 días) a la ruta pública; el front abre wa.me con ella. Solo FINALIZADO.
GET    v1/public/desprendibles/viaje/{id}.pdf           Ruta pública del enlace anterior: signed + throttle, sin auth ni X-Tenant-Id.
```

> **Nota:** se eliminó el endpoint `POST /viajes/{id}/despachar` del contrato anterior. El despacho se dispara automáticamente cuando se aprueba el reconteo del último detalle.

**Pattern de implementación (obligatorio):** todos los métodos del controller envuelven la lógica en `try/catch`, usan `DB::transaction()` para operaciones multi-tabla, y registran la acción con `AuditoriaService` (módulo `VIAJES`). Se sigue el mismo patrón que [OperacionController](../app/Http/Controllers/Api/OperacionController.php).

---

## 5. Payloads y ejemplos

### 5.1 `POST /viajes` — Crear viaje

**Request:**
```json
{
  "fecha_viaje": "2026-04-22",
  "hora_salida": "08:30",
  "transportador_id": 12,
  "extractora_id": 3,
  "rango_numeracion_id": 1,
  "observaciones": null,
  "sync_uuid": "a3c1..."
}
```

> `rango_numeracion_id` es **opcional**. Si se envía, el backend usa el rango configurado para generar la remisión en formato `{prefijo}-{NNN}` (ej. `DEV-034`) e incrementa `numero_actual`. Si se omite, se usa el consecutivo automático `REM-{YYYY}-{NNN}`.
>
> `hora_salida` es **opcional** (🆕 2026-09-28), formato `HH:mm` 24 h. Puede omitirse o venir `null`, tanto aquí como en `PUT /viajes/{id}` (donde `null` la limpia). Si viene con otro formato responde 422. Antes era obligatoria solo por validación del request: la columna siempre admitió `NULL`.
>
> `es_homogeneo` **no se envía** — el backend lo calcula automáticamente según los lotes de las cosechas asignadas.

**Backend hace (transaccional):**
1. `SELECT ... FOR UPDATE` del transportador → extrae `empresa_transportadora_id`, `placa_vehiculo`, `nombres`, `apellidos`.
2. Calcula `remision` como `REM-{YYYY}-{NNN}` donde `NNN` es `MAX(numero) + 1` para `(tenant_id, YEAR(fecha_viaje))`, con lock pesimista.
3. Inserta el viaje con `estado = 'CREADO'`, `placa_vehiculo` y `nombre_conductor` como snapshot, `empresa_transportadora_id` copiado.

**Response 201:**
```json
{
  "data": {
    "id": 87,
    "remision": "REM-2026-015",
    "fecha_viaje": "2026-04-22",
    "hora_salida": "08:30:00",
    "estado": "CREADO",
    "transportador": {"id": 12, "nombre_completo": "Carlos Rodríguez", "placa_vehiculo": "ABC-123"},
    "empresa": {"id": 4, "razon_social": "Transportes del Llano"},
    "extractora": {"id": 3, "razon_social": "Extractora San Miguel"},
    "placa_vehiculo": "ABC-123",
    "nombre_conductor": "Carlos Rodríguez",
    "peso_viaje": null,
    "cantidad_gajos_total": null,
    "detalles": []
  }
}
```

### 5.2 `GET /viajes/operaciones-disponibles` — Operaciones con cosechas libres

Alimenta el primer dropdown del form "Asignar cosecha al viaje". Lista operaciones `APROBADAS` del tenant que tengan **al menos una** cosecha (`registro_cosecha`) con gajos pendientes de asignar (sin viaje activo, o con split parcial donde aún quedan gajos por enviar).

> 🆕 2026-10-31 — "pendiente" aquí y en §5.3 es exactamente `RegistroCosecha::gajosPendientesEnviar()` (scope `conGajosPendientesEnviar`), la misma regla de la alerta de nómina ([API_NOMINA §4.4](./API_NOMINA.md)): `gajos_reportados − Σ gajos_en_viaje > 0`, **sin** detalle "toda la cosecha" (`gajos_en_viaje = NULL`) y **sin** ajuste `CLAVIJO` (§13.10). Un gajo declarado clavijo nunca existió y no se ofrece para cargar en otro camión. `MANTENIDO` no cierra nada (es un snooze del banner) y `REASIGNADO` se resuelve por el split que crea. Hasta esa fecha esta lista ignoraba el CLAVIJO y el detalle sin gajos: la planilla del 6 de enero del tenant 1 seguía ofreciéndose con "1 cosecha" por un gajo (556 reportados, 555 en el camión) que ya tenía CLAVIJO, y contaba cosechas que §5.3 luego no mostraba. `cosechas_disponibles_count` cuenta con la misma regla.

**Query params:** `search` (parcial sobre `observaciones`/`fecha`), `fecha_desde`, `fecha_hasta`.

**Response:**
```json
{
  "data": [
    {
      "id": 54,
      "fecha": "2026-04-20",
      "estado": "APROBADA",
      "cosechas_disponibles_count": 3
    }
  ]
}
```

### 5.3 `GET /viajes/operaciones/{operacionId}/cosechas` — Cosechas disponibles de una operación

Alimenta el segundo dropdown. Lista `registro_cosecha` de esa operación que tengan **gajos pendientes de enviar**: cosechas sin ningún `viaje_detalle` activo, o con splits parciales donde `gajos_pendientes_enviar > 0`. Cosechas completamente asignadas no aparecen; tampoco (🆕 2026-10-31) las que tienen un ajuste `CLAVIJO` ni las que tienen un detalle activo "toda la cosecha" (`gajos_en_viaje = NULL`), misma regla que §5.2.

`gajos_pendientes_enviar` es un campo computado (no persiste), `RegistroCosecha::gajosPendientesEnviar()`:
```
gajos_pendientes_enviar = 0 si hay ajuste CLAVIJO o un detalle activo con gajos_en_viaje = NULL
                        = MAX(0, gajos_reportados − SUM(gajos_en_viaje de detalles activos con valor explícito)) en otro caso
```
El techo es `gajos_reportados`, no `gajos_reconteo`: el reconteo se sincroniza a la suma de los splits en cada asignación, así que restar contra él sería circular (siempre 0 tras el primer split). Como la lista ya excluye por SQL las cosechas que darían 0, en la práctica el valor siempre es `> 0`.

> 🆕 2026-10-10 — cada cosecha trae además lo que la tarjeta del paso "Cosecha" necesita, para que el front no tenga que pedir `GET /operaciones/{id}` (ver §5.3.1):
> - `fecha`: fecha de la planilla ("Cosecha del 5/5/2026"), misma serialización que `fecha` en §5.2 y en `/operaciones`: medianoche local expresada en UTC (`2026-05-05T05:00:00.000000Z` para el 5 de mayo), así que el front la formatea igual que la fecha de la planilla. También viene `operacion {id, fecha}`.
> - `colaboradores[]`: nombres listos para pintar, misma regla que el desprendible §14.3 (empleado propio o, en cuadrilla de contratista, el operario).
> - `cuadrilla[]`: miembros activos con `empleado`, `operario` y `tercero` anidados, mismas llaves que `GET /operaciones/{id}`. `cuadrilla_count` se conserva.

**Response:**
```json
{
  "data": [
    {
      "id": 142,
      "operacion_id": 101,
      "fecha": "2026-05-05T05:00:00.000000Z",
      "operacion": {"id": 101, "fecha": "2026-05-05T05:00:00.000000Z"},
      "lote": {"id": 7, "nombre": "Siembra 2012"},
      "sublote": {"id": 14, "nombre": "Siembra 2012 3"},
      "gajos_reportados": 250,
      "gajos_reconteo": null,
      "gajos_pendientes_enviar": 250,
      "peso_confirmado": null,
      "cuadrilla_count": 2,
      "colaboradores": ["Víctor Padilla", "Luis Ardila"],
      "cuadrilla": [
        {
          "id": 901, "cosecha_id": 142, "empleado_id": 31, "operario_id": null, "tercero_id": null, "estado": true,
          "empleado": {"id": 31, "primer_nombre": "Víctor", "segundo_nombre": null, "primer_apellido": "Padilla", "segundo_apellido": null, "documento": "1012345678"},
          "operario": null,
          "tercero": null
        },
        {
          "id": 902, "cosecha_id": 142, "empleado_id": null, "operario_id": 8, "tercero_id": 3, "estado": true,
          "empleado": null,
          "operario": {"id": 8, "tercero_id": 3, "nombres": "Luis", "apellidos": "Ardila"},
          "tercero": {"id": 3, "tipo_persona": "JURIDICA", "razon_social": "Cuadrillas SAS", "nombre_completo": null}
        }
      ]
    }
  ]
}
```

#### 5.3.1 Pantalla «Conteo cosecha» del viaje — qué debe llamar el front

Hasta 2026-10-10 el paso "Cosecha" del viaje armaba sus tarjetas con `GET /operaciones?estado=APROBADA&per_page=100` y luego **un `GET /operaciones/{id}` por cada planilla** (hasta 101 peticiones por abrir la pantalla). Lo hacía porque ese era el único endpoint con los nombres de la cuadrilla y la fecha. Pero es el detalle completo de la planilla: arrastra jornales, ausencias, horas extra y novedades vigentes que la pantalla no usa, no filtra lo ya despachado y exige `operaciones.ver`.

Desde esta fecha el flujo es:

| Tarjetas de… | Antes | Ahora |
|---|---|---|
| Planillas con fruta por cargar | `GET /operaciones?estado=APROBADA&per_page=100` | `GET /viajes/operaciones-disponibles` (§5.2): solo APROBADAS con gajos pendientes, con `fecha` y `cosechas_disponibles_count` |
| Cosechas de la planilla elegida ("Agregar Cosecha") | `GET /operaciones/{id}` × N planillas | `GET /viajes/operaciones/{id}/cosechas` (§5.3): solo las que aún tienen gajos, con `fecha`, `gajos_pendientes_enviar`, `colaboradores[]` y `cuadrilla[]` |
| Cosechas ya enlazadas al viaje | `GET /operaciones/{id}` de cada una | `GET /viajes/{id}`: `detalles[].cosecha` trae `fecha`, `operacion`, `lote`, `sublote`, `colaboradores[]` y `cuadrilla[]` |

Cada tarjeta se arma así: título `Cosecha del {fecha}`, subtítulo `colaboradores.join(', ')`, lote `lote.nombre` / `sublote.nombre`, gajos `gajos_reportados`, en viaje `gajos_en_viaje` del detalle.

Permisos: los dos primeros piden `viajes.crear` y el detalle `viajes.ver`. El front ya no necesita `operaciones.ver` para esta pantalla. La pantalla pasa de 1 + N peticiones a 1 por planilla elegida más el detalle del viaje.

> 🆕 2026-10-31 — **orden de `detalles[]`:** en el orden en que se enlazaron las cosechas al viaje (`id` del detalle ascendente), el mismo que imprimen el desprendible (§14) y la remisión. También en `data.detalles` de `POST /viajes/{id}/finalizar` y `POST /viajes/{id}/reabrir`. Antes no se pedía orden y Postgres devolvía el orden físico de las filas, que se baraja con cada actualización (tras un reconteo el viaje FPA26-012 salió 307, 309, 311, 308, 310). El front pinta las tarjetas en el orden recibido; no debe reordenar por fecha ni por lote.

`GET /viajes/{id}` — forma de cada elemento de `detalles[]`:
```json
{
  "id": 112, "viaje_id": 54, "cosecha_id": 169, "gajos_en_viaje": 55, "promedio_aplicado": null,
  "reconteo_aprobado": false, "reconteo_aprobado_at": null, "reconteo_aprobado_por": null, "estado": true,
  "aprobado_por": null,
  "reconteo_editable": true, "gajos_en_otros_viajes": 0, "maximo_gajos_permitido": null,
  "cosecha": {
    "id": 169, "operacion_id": 101, "lote_id": 7, "sublote_id": 14,
    "gajos_reportados": 55, "gajos_reconteo": 55, "peso_confirmado": null,
    "fecha": "2026-05-05T05:00:00.000000Z",
    "operacion": {"id": 101, "fecha": "2026-05-05T05:00:00.000000Z"},
    "lote": {"id": 7, "nombre": "Siembra 2012"},
    "sublote": {"id": 14, "nombre": "Siembra 2012 3"},
    "colaboradores": ["Víctor Padilla", "Luis Ardila"],
    "cuadrilla": ["… misma forma que en §5.3 …"]
  }
}
```

Backend: `RegistroCosecha::cargaCuadrillaConNombres()` (relaciones a cargar, con prefijo de ruta) y `RegistroCosecha::nombresCuadrilla()` (regla de nombres). Los usan `ViajeController::cosechasDisponibles`, `ViajeController::show` y `ViajeDesprendibleService`. Tests: `tests/Feature/Api/Viajes/CuadrillaEnViajeTest.php` (con BD) y `tests/Unit/Models/RegistroCosechaNombresCuadrillaTest.php`.

### 5.4 `POST /viajes/{id}/detalles` — Enlazar cosecha

**Request:**
```json
{ "cosecha_id": 142, "gajos_en_viaje": 50 }
```

`gajos_en_viaje` es **opcional**. `null` (o ausente) = todos los gajos restantes van en este viaje (modo legacy). Valor explícito = conteo de gajos de esta cosecha que van en este camión; puede ser mayor que `gajos_reportados` si el reconteo físico encontró más gajos que los anotados en la planilla.

**Validación (dentro de `DB::transaction` con lock pesimista):**
- `viaje.estado = CREADO` → si no, 409 `VIAJE_NO_EDITABLE`.
- `cosecha_id` pertenece al tenant.
- Operación padre de la cosecha está `APROBADA`.
- Si ya existe un `viaje_detalle` activo con `gajos_en_viaje = NULL` para esa cosecha → 422 `COSECHA_YA_ASIGNADA` (la cosecha completa ya fue asignada en modo legacy).
- Si `gajos_en_viaje` tiene valor **y ya existen splits activos** de la misma cosecha en otros viajes, se calcula `gajos_restantes = max(0, gajos_reportados − SUM(gajos_en_viaje activos))`. **Superar ese remanente NO bloquea**: `gajos_reportados` es lo que anotó el trabajador en la planilla y puede quedarse corto (ver §5.4.1). El exceso se acepta y el response incluye `advertencia`. Solo se rechaza con 422 `GAJOS_INSUFICIENTES` cuando `exceso > 10 gajos` (constante `ViajeController::TOLERANCIA_SOBRECONTEO`) — margen pensado para atajar dedazos (escribir 200 en vez de 20), no correcciones reales de conteo.
- **Esta validación no aplica en la primera asignación** (sin splits previos): el reconteo puede superar `gajos_reportados` sin límite (ej: planilla = 300, camión = 310).
- El índice único `(cosecha_id, viaje_id) WHERE estado = true` previene insertar la misma cosecha dos veces en el mismo viaje → 422 `COSECHA_YA_ASIGNADA`.
- `es_homogeneo` se recalcula automáticamente tras cada operación en detalles (ver §6).

**Backend hace (transaccional):**
1. Crea el `viaje_detalle` con el `gajos_en_viaje` recibido (o `NULL`).
2. Si `gajos_en_viaje` no es `NULL`, sincroniza inmediatamente `registro_cosecha.gajos_reconteo = SUM(gajos_en_viaje)` de todos los detalles activos de esa cosecha. Esto permite que la nómina refleje el valor real sin requerir una llamada separada a `PUT /reconteo`.
3. Recalcula `viajes.es_homogeneo`.
4. Refresca `viajes.cantidad_gajos_total` (mismo cálculo que §5.5 paso 6). También se refresca en `DELETE /detalles/{detalleId}`.

**Response 201:**
```json
{
  "message": "Cosecha asignada correctamente",
  "data": { "id": 112, "viaje_id": 54, "cosecha_id": 169, "gajos_en_viaje": 20 },
  "viaje": { "id": 54, "cantidad_gajos_total": 815 },
  "advertencia": "Se asignaron 1 gajos por encima de los 230 reportados en planilla. El reconteo de la cosecha queda en 231 gajos."
}
```

`advertencia` es `null` cuando el split cabe dentro del remanente.

#### 5.4.1 Por qué el sobreconteo no bloquea

`gajos_reportados` es un dato de campo, no una verdad: el módulo de clavijos (§13) existe justamente porque el trabajador puede contar **de más**. El error simétrico — contar **de menos** — es igual de frecuente, y se descubre típicamente al cargar el último camión de una cosecha partida.

Tratar `gajos_reportados` como techo duro en `addDetalle` producía una asimetría insostenible:

| Escenario | Regla anterior | Regla actual |
|---|---|---|
| Cosecha completa en un solo viaje, se cuentan 310 sobre 300 reportados | Permitido | Permitido |
| Primer split de una cosecha partida | Permitido | Permitido |
| Segundo split, aparece 1 gajo de más (211 + 20 sobre 230) | **422 bloqueado** | Permitido con `advertencia` |
| `PUT /detalles/{id}/reconteo` con cualquier valor | Permitido (sin techo) | 🆕 2026-11-21: misma regla del split (§5.5). Sin techo solo si la cosecha va en un único camión |

Además, una vez bloqueado no había salida: al sincronizarse `gajos_reconteo = SUM(splits)`, el listado de ajuste de gajos calcula `pendientes = reportados − reconteo = 0` y la cosecha nunca aparece ahí. El gajo se perdía y con él la nómina de la cuadrilla (`COALESCE(gajos_reconteo, gajos_reportados)`) y el `promedio_kg_gajo` del lote.

### 5.5 `PUT /viajes/{id}/detalles/{detalleId}/reconteo` — Hidratar gajos en viaje

**Request:**
```json
{
  "gajos_en_viaje": 245,
  "peso_confirmado": 4120.50
}
```

`peso_confirmado` es opcional; `gajos_en_viaje` es obligatorio. Representa el conteo verificado de gajos de **esta cosecha en este camión específico** (equivalente al antiguo `gajos_reconteo` pero a nivel de viaje_detalle para soportar splits).

Es **el endpoint para editar los gajos de una cosecha ya enlazada al viaje** (el lápiz de la tarjeta en la pantalla «Conteo cosecha»): no hay que quitar la cosecha y volver a agregarla. Se puede llamar las veces que haga falta mientras el viaje esté en `CREADO` y el detalle sin aprobar.

> **El reconteo puede superar `gajos_reportados`.** Es normal que al cargar el camión el supervisor cuente más gajos de los que la planilla registró (ej: planilla = 300 gajos, camión = 310). El sistema actualizará `registro_cosecha.gajos_reconteo = SUM(gajos_en_viaje)` de todos los splits, y la nómina siempre lee `COALESCE(gajos_reconteo, gajos_reportados)`, por lo que automáticamente refleja el conteo corregido. Cuando el valor excede `gajos_reportados`, el response incluye un campo `advertencia` informativo (no bloquea la operación).

**Validación de gajos (🆕 2026-11-21).** Hasta esta fecha el endpoint aceptaba cualquier valor ≥ 0. Ahora aplica la misma regla de §5.4 (`ReglaGajosEnViaje::evaluarEdicion`), sin contar el detalle que se edita:

| Situación de la cosecha | Regla |
|---|---|
| Va en **un solo camión** (ningún otro detalle activo con gajos) | Sin techo. Si supera `gajos_reportados`, 200 con `advertencia`. |
| **Partida** (otros camiones ya llevan gajos) | `maximo_permitido = max(0, gajos_reportados − gajos_en_otros_viajes) + 10`. Dentro del remanente: 200. Hasta 10 por encima: 200 con `advertencia`. Más: **422 `GAJOS_INSUFICIENTES`**, nada se escribe. |
| Partida, el detalle **ya estaba** por encima del máximo (dato anterior al techo) | Bajarlo o dejarlo igual siempre se acepta (200 con `advertencia` si sigue excedido). Subirlo: 422. |

Los detalles "toda la cosecha" (`gajos_en_viaje = NULL`) de otros viajes no cuentan como split.

**Backend hace (transaccional, con lock pesimista sobre los detalles activos de la cosecha):**
1. Verifica que `detalleId` pertenezca al `viaje_id` y esté activo → si no, 404 `DETALLE_NOT_FOUND`.
2. Verifica `viaje.estado = CREADO` (409 `VIAJE_NO_EDITABLE`) y `detalle.reconteo_aprobado = false` (409 `DETALLE_APROBADO`).
3. Valida el techo de gajos (tabla anterior) → 422 `GAJOS_INSUFICIENTES`.
4. `UPDATE viaje_detalle SET gajos_en_viaje = ? WHERE id = ?`.
5. Recalcula `registro_cosecha.gajos_reconteo = SUM(viaje_detalle.gajos_en_viaje WHERE cosecha_id = X AND estado = true AND gajos_en_viaje IS NOT NULL)`. Esto garantiza que la nómina siempre lea el total verificado acumulado de todos los splits.
6. Si llega `peso_confirmado`, actualiza `registro_cosecha.peso_confirmado`.
7. Refresca `viajes.cantidad_gajos_total = SUM(COALESCE(viaje_detalle.gajos_en_viaje, registro_cosecha.gajos_reconteo, registro_cosecha.gajos_reportados))` sobre los detalles activos del viaje.
8. Recalcula `cosecha_cuadrilla.peso_calculado_empleado` de la cosecha (§6.4; no-op salvo que otro viaje FINALIZADO dependa de `gajos_reconteo`).
9. Auditoría `EDITAR` módulo `VIAJES`.

**Response 200:**
```json
{
  "message": "Reconteo actualizado correctamente",
  "data": { "id": 512, "viaje_id": 262, "cosecha_id": 903, "gajos_en_viaje": 40, "reconteo_aprobado": false, "cosecha": { "id": 903, "gajos_reportados": 366, "gajos_reconteo": 374 } },
  "viaje": { "id": 262, "cantidad_gajos_total": 617 },
  "advertencia": "Se asignaron 8 gajos por encima de los 366 reportados en planilla. El reconteo de la cosecha queda en 374 gajos.",
  "gajos": {
    "gajos_reportados": 366,
    "gajos_reconteo": 374,
    "gajos_en_viaje": 40,
    "gajos_en_otros_viajes": 334,
    "maximo_permitido": 42
  }
}
```

`gajos.maximo_permitido` es `null` cuando la cosecha no está partida (sin techo). `advertencia` es `null` cuando el valor cabe en lo reportado.

**Response 422 `GAJOS_INSUFICIENTES`:**
```json
{
  "message": "Otros camiones ya llevan 334 gajos de esta cosecha: quedan 32 por asignar y se admiten hasta 10 de sobreconteo. El máximo para este camión es 42; verifica el conteo.",
  "code": "GAJOS_INSUFICIENTES",
  "gajos_restantes": 32,
  "tolerancia_sobreconteo": 10,
  "maximo_permitido": 42,
  "gajos_en_otros_viajes": 334,
  "detalles_existentes": [ { "viaje_id": 261, "remision": "FPA26-070", "estado_viaje": "FINALIZADO", "gajos_en_viaje": 334 } ]
}
```

#### 5.5.1 Campos de edición en `GET /viajes/{id}` (🆕 2026-11-21)

Cada elemento de `detalles[]` trae lo que el editor de la tarjeta necesita, sin otra petición:

| Campo | Tipo | Uso |
|---|---|---|
| `reconteo_editable` | bool | `true` si `viaje.estado = CREADO` y el detalle no está aprobado. Con `false` no se pinta el lápiz (ni la papelera). |
| `gajos_en_otros_viajes` | int | Gajos de esa cosecha que ya van en otros camiones. `0` = cosecha en un solo camión. |
| `maximo_gajos_permitido` | int \| null | Techo del input. `null` = sin techo. |
| `reconteo_desaprobable` | bool | `true` si `viaje.estado = CREADO` y el detalle está aprobado: se puede devolver a pendiente (§5.6.1). |

Guía para el front: [ENTREGA_FRONT_EDITAR_RECONTEO.md](ENTREGA_FRONT_EDITAR_RECONTEO.md). Tests: `tests/Feature/Api/Viajes/EditarReconteoTest.php` (con BD) y `tests/Unit/Services/Viajes/Reglas/ReglaGajosEnViajeTest.php`.

### 5.6 `POST /viajes/{id}/detalles/{detalleId}/aprobar-reconteo` — Aprobar y auto-despacho

**Request:** sin body.

**Backend hace (transaccional):**
1. Verifica `viaje.estado = CREADO`.
2. Verifica que el **detalle** tenga `gajos_en_viaje IS NOT NULL` → si no, 422 `RECONTEO_PENDIENTE`. El reconteo ahora vive en `viaje_detalle.gajos_en_viaje`, no en `registro_cosecha.gajos_reconteo`.
3. `UPDATE viaje_detalle SET reconteo_aprobado = true, reconteo_aprobado_at = NOW(), reconteo_aprobado_por = userId WHERE id = ?`.
4. Si **todos** los detalles activos del viaje tienen `reconteo_aprobado = true`, se dispara auto-transición:
   - `UPDATE viajes SET estado = 'EN_VALIDACION', validacion_at = NOW() WHERE id = ?`.
5. Auditoría `APROBAR_RECONTEO` (o `TRANSICIONAR_VALIDACION` si corresponde).

**Response:**
```json
{
  "data": {
    "detalle_id": 310,
    "reconteo_aprobado": true,
    "viaje_estado": "EN_VALIDACION",
    "auto_en_validacion": true
  }
}
```

#### 5.6.1 🆕 `POST /viajes/{id}/detalles/{detalleId}/desaprobar-reconteo` — Devolver a pendiente (2026-11-21)

Para el detalle que se aprobó por error mientras el viaje sigue en `CREADO`. Antes no tenía salida: un detalle aprobado no se edita ni se quita, y la única vuelta atrás era aprobar el resto, finalizar y reabrir el viaje (§5.10).

**Request:** sin body. Permiso `viajes.editar`.

**Backend hace:**
1. Verifica que `detalleId` pertenezca al viaje y esté activo → si no, 404 `DETALLE_NOT_FOUND`.
2. Verifica `viaje.estado = CREADO` → si no, 409 `VIAJE_ESTADO_INVALIDO`. Un viaje en `EN_VALIDACION` se devuelve primero a conteo con `POST /viajes/{id}/devolver-a-creado` (§5.11), que ya deja todos sus reconteos en pendiente.
3. Verifica `detalle.reconteo_aprobado = true` → si no, 409 `DETALLE_NO_APROBADO`.
4. `UPDATE viaje_detalle SET reconteo_aprobado = false, reconteo_aprobado_at = NULL, reconteo_aprobado_por = NULL`.
5. Auditoría `DESAPROBAR_RECONTEO`, módulo `VIAJES` (guarda quién y cuándo lo había aprobado).

No toca `gajos_en_viaje`, ni la cosecha, ni el estado del viaje: con el viaje en `CREADO` siempre queda al menos otro detalle pendiente. Después el detalle se edita (§5.5), se quita o se vuelve a aprobar (§5.6).

**Response 200:**
```json
{
  "message": "Reconteo devuelto a pendiente",
  "data": { "detalle_id": 310, "reconteo_aprobado": false, "reconteo_editable": true, "viaje_estado": "CREADO" }
}
```

`GET /viajes/{id}` trae por detalle `reconteo_desaprobable` (bool): `true` cuando el viaje está en `CREADO` y el detalle está aprobado.

### 5.7 `POST /viajes/{id}/saltar-validacion` — Transición CREADO → EN_VALIDACION (sin reconteo)

Para fincas que pagan por jornal y no llevan control de cosechas. No requiere detalles enlazados ni reconteos aprobados.

**Request (body opcional):**
```json
{ "observaciones": "Finca paga por jornal, no se hace reconteo." }
```

**Backend hace:**
- Valida estado actual = `CREADO` → si no, 409 `VIAJE_ESTADO_INVALIDO`.
- `UPDATE viajes SET estado='EN_VALIDACION', validacion_at=NOW() WHERE id = ?`.
- Si llega `observaciones`, lo concatena al campo `observaciones` del viaje (no al `observaciones_extractora`).
- Auditoría: acción `SALTAR_VALIDACION`, módulo `VIAJES`.

### 5.8 `PATCH /viajes/{id}/validar` — Hidratar datos del formulario de extractora (manual)

Captura manual de los datos que reportó la extractora. **No transiciona** el estado: el cierre lo hace `POST /finalizar` aparte.

**Request (todos los campos opcionales):**
```json
{
  "peso_viaje": 12500.50,
  "numero_remision_extractora": "0042",
  "fecha_llegada": "2026-04-22",
  "hora_llegada": "10:45",
  "fruto_verde": 0,
  "sobre_maduro": 17.5,
  "podrido": 2.5,
  "pedunculo_largo": 0,
  "mal_formado": 5,
  "observaciones_extractora": "Llegada sin novedad."
}
```

**Validación:**
- `viaje.estado = EN_VALIDACION` → si no, 409 `VIAJE_ESTADO_INVALIDO`.
- Cada porcentaje (`fruto_verde`, `sobre_maduro`, `podrido`, `pedunculo_largo`, `mal_formado`) debe estar entre 0 y 100.
- `hora_llegada` debe seguir formato `HH:MM` (24 h).
- Auditoría: acción `VALIDAR`, módulo `VIAJES`.

### 5.8 `GET /viajes` — Listado

**Query params aceptados:**

| Param | Tipo | Notas |
|---|---|---|
| `remision` | string | Búsqueda parcial |
| `fecha` | date | Filtra `fecha_viaje = ?` |
| `fecha_desde` | date | Rango |
| `fecha_hasta` | date | Rango |
| `estado` | CREADO\|EN_VALIDACION\|FINALIZADO | |
| `vehiculo` | string | Búsqueda parcial sobre `placa_vehiculo` (snapshot) |
| `conductor` | string | Búsqueda parcial sobre `nombre_conductor` (snapshot) |
| `extractora_id` | int | |
| `transportador_id` | int | |
| `empresa_transportadora_id` | int | |
| `page` / `per_page` | int | Paginación |

Solo devuelve viajes con `estado_activo = true`.

### 5.9 `GET /viajes/indicadores` — KPIs

**Query params:**

| Param | Tipo | Notas |
|---|---|---|
| `periodo` | MENSUAL\|QUINCENAL\|SEMANAL\|ANUAL\|CUSTOM | Default: MENSUAL. Se acepta en minúsculas. `QUINCENAL` es 🆕 (2026-10-30). |
| `mes` | `YYYY-MM` | 🆕 Opcional. Aplica a MENSUAL y QUINCENAL: fija el mes del rango. Default: mes en curso. |
| `quincena` | `1` ó `2` | 🆕 Opcional. Aplica a QUINCENAL. `1` = del 1 al 15; `2` = del 16 al último día del mes. Default: la del día de hoy (1–15 → `1`, 16+ → `2`). |
| `anio` | 4 dígitos (2000–2100) | 🆕 Opcional. Aplica a ANUAL: fija el año del rango. Default: año en curso. |
| `desde` | `YYYY-MM-DD` | Solo CUSTOM. Default: día 1 del mes en curso. |
| `hasta` | `YYYY-MM-DD` | Solo CUSTOM. Default: hoy. |

**Resolución del rango.** Sin `mes`/`quincena`/`anio` cada período responde **exactamente lo de siempre**: el período en curso cortado en hoy. Con ancla, el período calendario completo (aunque sea el actual). El último día del mes va por calendario: 28, 29, 30 ó 31.

| `periodo` | Sin ancla (como siempre) | Con ancla 🆕 |
|---|---|---|
| `MENSUAL` | Día 1 del mes actual → hoy | `mes=2026-05` → `2026-05-01` → `2026-05-31` |
| `QUINCENAL` 🆕 | Quincena en curso → hoy | `mes=2026-02&quincena=2` → `2026-02-16` → `2026-02-28` |
| `SEMANAL` | Últimos 7 días calendario (hoy − 6 → hoy) | — |
| `ANUAL` | 1 de enero del año actual → hoy | `anio=2025` → `2025-01-01` → `2025-12-31` |
| `CUSTOM` | `desde` / `hasta` tal cual llegan | — |

Un parámetro que no aplica al período pedido se ignora sin validarlo (p. ej. `mes` con `SEMANAL`). El calendario es el mismo de `GET /operaciones/indicadores` (`App\Support\RangoPeriodo`, [API_OPERACIONES.md §2.2.1](./API_OPERACIONES.md)); la forma de la respuesta de cada módulo no cambia.

**Response.** `periodo` devuelve el valor normalizado en mayúsculas y `desde`/`hasta` el rango **ya resuelto**, listo para reenviarlo a `GET /viajes` como `fecha_desde`/`fecha_hasta` si el listado debe mostrar lo mismo que los KPIs.

```json
// GET /viajes/indicadores?periodo=QUINCENAL&mes=2026-05&quincena=2
{
  "data": {
    "periodo": "QUINCENAL",
    "desde": "2026-05-16",
    "hasta": "2026-05-31",
    "total_viajes": 42,
    "en_validacion": 3,
    "finalizados": 35,
    "kilogramos_totales": 482150.75,
    "gajos_totales": 31200
  }
}
```

> Todos los conteos/sumas filtran por `estado_activo = true` y por el rango `fecha_viaje BETWEEN desde AND hasta`.

**Errores** 🆕 (422, cuerpo `{"message": "..."}`). Antes un `periodo` desconocido caía en MENSUAL sin avisar y una fecha mal formada en CUSTOM respondía 500.

| Caso | `message` |
|---|---|
| `periodo` desconocido | `Período no soportado: TRIMESTRAL. Use MENSUAL, QUINCENAL, SEMANAL, ANUAL o CUSTOM.` |
| `mes` no cumple `YYYY-MM` | `El mes debe venir como 2026-05.` |
| `quincena` distinta de `1` ó `2` | `La quincena debe ser 1 o 2.` |
| `anio` no es de 4 dígitos o está fuera de 2000–2100 | `El año está fuera de rango.` |
| `desde` / `hasta` no cumple `YYYY-MM-DD` o no existe (`2026-02-30`) | `El parámetro desde debe venir como 2026-05-01.` / `El parámetro hasta debe venir como 2026-05-01.` |

Tests: `tests/Feature/Api/Viajes/IndicadoresPeriodoTest`.

### 5.10 🆕 `POST /viajes/{id}/reabrir` — FINALIZADO → CREADO (2026-10-12)

La única vuelta atrás de la máquina de estados (§3). Permiso **especial `viajes.reabrir`**: no lo incluye `viajes.editar`, se asigna aparte y los ADMIN lo reciben por seeder. Sirve para corregir un viaje ya cerrado: peso de báscula mal capturado, una cosecha que no iba en ese camión, un reconteo equivocado. Plan y decisiones: [PLAN_REVERSION_ESTADOS.md](./PLAN_REVERSION_ESTADOS.md).

```
GET  /viajes/{id}/reabrir/verificar   ¿se puede? y qué pasaría (sin efectos)
POST /viajes/{id}/reabrir             { "motivo": "texto de 5 a 500 caracteres" }
```

**Guardas (el POST responde 409 con la primera que falle):**

| Situación | HTTP | Código | Payload adicional |
|---|---|---|---|
| El viaje no está `FINALIZADO` | 409 | `VIAJE_ESTADO_INVALIDO` | — |
| Alguna nómina del tenant cuyo período cubre **`fecha_viaje` o la fecha de alguna cosecha transportada** ya liquidó: está `CERRADA` o, abierta, tiene al menos un colaborador `LIQUIDADO` | 409 | `VIAJE_EN_NOMINA_LIQUIDADA` | `nominas: [{ id, etiqueta, inicio, fin, estado, filas_liquidadas, motivo: "CERRADA" \| "FILAS_LIQUIDADAS", cubre: [fechas] }]`, `fechas: [...]` |
| Sin permiso | 403 | `PERMISSION_DENIED` | |
| Viaje de otro tenant o anulado (`estado_activo = false`) | 404 | `VIAJE_NOT_FOUND` | |
| `motivo` ausente o fuera de 5–500 caracteres | 422 | — | `errors.motivo` |

Por qué las dos fechas: el promedio del camión (`promedio_lote.fecha = fecha_viaje`) entra al `AVG` que paga la cosecha de **todo el lote** en las nóminas que cubren `fecha_viaje` (§6.1), y la conciliación entre períodos (§6.5) reparte su báscula entre la quincena del camión y la de cada cosecha. La guarda mira **cualquier** nómina que cubra esas fechas, no solo las de la cuadrilla. **No hay `forzar`**: una nómina `EN_PROGRESO` con una sola fila liquidada bloquea igual que una `CERRADA`.

**Backend hace (transaccional, con `FOR UPDATE` sobre el viaje, sus detalles y las nóminas abiertas que cubren las fechas, en ese orden):**
1. Lee los `promedio_lote` del viaje **antes** de borrarlos: sus lotes son exactamente las cosechas cuyo `promedio_kg_gajo` pisó `finalizar` (§6.1).
2. `viaje_detalle` activos: `promedio_aplicado = NULL`, `reconteo_aprobado = false`, `reconteo_aprobado_at/por = NULL`. **Se conserva `gajos_en_viaje`** y, por tanto, `registro_cosecha.gajos_reconteo`.
3. `DELETE FROM promedio_lote WHERE viaje_id = ?` (borrado explícito: la FK es `SET NULL` y una fila suelta se disfraza de baseline del admin).
4. `UPDATE viajes SET estado = 'CREADO', finalizado_at = NULL, validacion_at = NULL`. **Se conservan** `peso_viaje`, `numero_remision_extractora`, `fecha_llegada`, `hora_llegada`, los 5 porcentajes, `observaciones_extractora`, `cantidad_gajos_total`, `es_homogeneo` y los `viaje_documento_bascula`.
5. `registro_cosecha.promedio_kg_gajo` de las cosechas del paso 1 se restaura: (a) el `promedio_lote` más reciente de **otro** viaje FINALIZADO que transporte la misma cosecha (`origen: OTRO_VIAJE`); (b) si no, el baseline del admin (`viaje_id IS NULL`) del lote y año de la operación, que es lo que sembró el snapshot al registrar la cosecha (`BASELINE`); (c) si no, `NULL` (`NINGUNO`; todos los lectores lo toleran y el pago no lo lee). Un viaje NO_HOMOGENEO no pisó nada y no restaura nada.
6. `recalcularPesoCuadrilla` de las cosechas del viaje (§6.4): el aporte de este camión desaparece de `peso_calculado_empleado` (queda el de otros viajes FINALIZADOS, o `NULL`).
7. La validación de cosecha de las nóminas abiertas que cubren las fechas queda sin confirmar (`validado_at = NULL`, [API_NOMINA §4.3](./API_NOMINA.md)): hay que confirmarla otra vez antes de cerrar.
8. Auditoría `REABRIR` módulo `VIAJES` con el `motivo`, snapshot antes y después.

**Después de reabrir**, el viaje está en `CREADO` con sus cosechas enlazadas y los reconteos pendientes. Se corrige lo que haga falta (`PUT …/reconteo`, `DELETE …/detalles/{id}`, `POST …/detalles`, `PUT /viajes/{id}`) y se repite el ciclo: aprobar cada reconteo (al último, auto `EN_VALIDACION`) o `saltar-validacion` → `PATCH /validar` (los datos de extractora ya están; se editan si cambió el peso) → `POST /finalizar`, que vuelve a sembrar `promedio_lote` y `promedio_aplicado`. Reabrir y finalizar sin cambiar nada deja exactamente los mismos números (§6.4 es idempotente).

**La ventana entre reabrir y volver a finalizar.** La guarda de nómina protege el momento de reabrir; `finalizar` **no bloquea** (un viaje tardío de un período ya cerrado tiene que poder cerrarse, y en una nómina en progreso no hay forma de "des-liquidar"). Si mientras el viaje estuvo en `CREADO` alguien liquidó un colaborador, esa fila se calculó sin el promedio de este camión. Para que nadie se entere tarde, el sistema avisa en los dos lados, sin bloquear en ninguno:

| Dónde | Aviso | Qué dice |
|---|---|---|
| `POST /viajes/{id}/finalizar` | `advertencias[]` → `NOMINA_LIQUIDADA_EN_FECHA { nominas[], fechas[] }` (mismo payload que el 409 de reabrir) | Una nómina que cubre `fecha_viaje` o la fecha de alguna cosecha ya está `CERRADA` o tiene filas `LIQUIDADO`: lo que pagó no incluye este viaje. En progreso: volver a liquidar esas filas. Cerrada: lo pagado no cambia, los reportes en vivo divergen. Llega `[]` si no hay nada que avisar. |
| `GET /nomina-empleado/{id}/preview` ([API_NOMINA §5.1](./API_NOMINA.md)) | `advertencias[]` → `VIAJES_SIN_FINALIZAR_EN_EL_RANGO { viajes[] }` | Hay viajes activos en `CREADO` o `EN_VALIDACION` que salieron en el período o transportan fruta cortada en el período: su promedio todavía no existe y la cosecha se liquidaría con el de otros camiones o con el baseline. El liquidador decide si espera a que finalicen. |

Esta ventana no la creó la reapertura: un viaje creado tarde y finalizado después del cierre produce lo mismo. Por eso los avisos aplican a cualquier viaje, reabierto o no.

**Respuesta 200:**
```json
{
  "message": "Viaje reabierto: volvió a CREADO",
  "data": { "id": 40, "remision": "REM-2026-040", "estado": "CREADO", "finalizado_at": null, "validacion_at": null, "peso_viaje": "3600.0000", "numero_remision_extractora": "EXT-7781", "detalles": [ { "id": 310, "cosecha_id": 191, "gajos_en_viaje": 300, "promedio_aplicado": null, "reconteo_aprobado": false, "cosecha": { "...": "..." } } ], "transportador": { "...": "..." }, "empresa": { "...": "..." }, "extractora": { "...": "..." } },
  "efectos": {
    "promedios_lote_eliminados": 1,
    "detalles_reiniciados": 1,
    "promedio_restaurado": [ { "cosecha_id": 191, "antes": "12.0000", "despues": "11.5000", "origen": "BASELINE" } ],
    "cosechas_recalculadas": [191]
  },
  "advertencias": [
    { "code": "NOMINA_ABIERTA_EN_FECHA", "mensaje": "2 nómina(s) abierta(s) sin liquidar cubren la fecha: Octubre 2026 - Primera quincena (BORRADOR), Octubre 2026 - Segunda quincena (BORRADOR). Hasta que el viaje vuelva a finalizar, su promedio kg/gajo no entra en el pago de cosecha ni su báscula en Validar Cosecha de esas nóminas.", "message": "…", "nominas": [ { "id": 14, "etiqueta": "Octubre 2026 - Primera quincena", "inicio": "2026-10-01", "fin": "2026-10-15", "estado": "BORRADOR", "filas_liquidadas": 0, "cubre": ["2026-10-14"] }, { "id": 15, "...": "..." } ] },
    { "code": "VALIDACION_COSECHA_REINICIADA", "mensaje": "La validación de cosecha de 2 nómina(s) (NOM-14, NOM-15) quedó sin confirmar: sus kilos cambiaron con esta reversión. Hay que volver a confirmarla antes de cerrar.", "message": "…", "nominas": [14, 15] },
    { "code": "DESPRENDIBLE_NO_DISPONIBLE", "mensaje": "El desprendible \"Remisión de fruta al transporte\" y los enlaces públicos ya enviados por WhatsApp dejan de estar disponibles hasta que el viaje vuelva a finalizar.", "message": "…" }
  ]
}
```

`advertencias[]` usa la clave `mensaje` (y `message` duplicada); `DESPRENDIBLE_NO_DISPONIBLE` sale siempre, las otras dos solo si aplican.

**`GET /viajes/{id}/reabrir/verificar`** devuelve, sin tocar nada, las mismas guardas y avisos:
```json
{
  "data": {
    "permitido": false,
    "bloqueos": [ { "code": "VIAJE_EN_NOMINA_LIQUIDADA", "message": "El viaje REM-2026-040 (fecha 2026-10-16; cosechas del 2026-10-14) cae en 1 nómina(s) que ya liquidaron: Octubre 2026 - Primera quincena (cerrada). Solo se puede revertir mientras ninguna nómina que cubra la fecha haya liquidado.", "nominas": [ { "id": 14, "estado": "CERRADA", "motivo": "CERRADA", "filas_liquidadas": 12, "cubre": ["2026-10-14"], "...": "..." } ], "fechas": ["2026-10-14"] } ],
    "advertencias": [ { "code": "DESPRENDIBLE_NO_DISPONIBLE", "mensaje": "…" } ],
    "efectos_previstos": { "fechas_evaluadas": ["2026-10-14", "2026-10-16"], "promedios_lote_a_eliminar": 1, "detalles_a_reiniciar": 1, "cosechas_con_promedio_a_restaurar": [191], "cosechas_a_recalcular": [191], "validaciones_cosecha_a_reiniciar": [] }
  }
}
```

**Efectos colaterales conocidos (sin acción):** el desprendible (§14) y los enlaces públicos ya enviados dejan de servirse hasta re-finalizar; los contadores de viajes FINALIZADOS del ajuste de gajos (umbral ≥ 3 de §13.3 y snooze de §13.11) bajan en uno; el viaje reabierto vuelve a ser destino válido de REASIGNADO (§13.8); `DELETE /viajes/{id}` vuelve a estar permitido y, como los `promedio_lote` ya se borraron, no deja filas huérfanas.

**Guía de pantalla:** botón "Reabrir viaje" solo si `permisos` (login / select-tenant) incluye `viajes.reabrir` **y** `estado = FINALIZADO` (listado y "Resumen del Viaje"). Al abrir el diálogo, llamar `verificar`: con `permitido = false`, botón deshabilitado y `bloqueos[0].message` como motivo; con `advertencias[]`, mostrarlas antes de confirmar. Pedir `motivo` (obligatorio, 5–500) y enviar el POST. Tras el 200, recargar `GET /viajes/{id}`: el viaje vuelve a la pantalla de reconteo con sus cosechas.

### 5.11 🆕 `POST /viajes/{id}/devolver-a-creado` — EN_VALIDACION → CREADO (2026-11-21)

Devuelve el viaje al paso de conteo antes de finalizar: faltó una cosecha, sobra una, un "En Viaje" quedó mal, hay que corregir la fecha o el transportador (`PUT /viajes/{id}` solo funciona en `CREADO`), o es un viaje importado solo con cabecera al que hay que enlazarle las cosechas. Antes la única salida era finalizarlo con el dato malo y reabrirlo (§5.10).

**Por qué es más liviano que reabrir.** Pasar a `EN_VALIDACION` no calcula nada: no existe `promedio_lote` del viaje, ni `promedio_aplicado`, ni aporte al peso de cuadrilla, y la nómina trata igual un viaje `CREADO` que uno `EN_VALIDACION` (los dos salen en `VIAJES_SIN_FINALIZAR_EN_EL_RANGO`). Por eso:

| | Reabrir (§5.10) | Devolver a conteo (§5.11) |
|---|---|---|
| Desde | `FINALIZADO` | `EN_VALIDACION` |
| Permiso | especial `viajes.reabrir` | `viajes.editar` |
| Guarda de nómina liquidada | Sí (409) | No: ningún número de nómina cambia |
| `motivo` | Obligatorio (5–500) | Opcional (máx. 500) |
| `verificar` previo | Sí | No hace falta |
| Deshace cálculos | Promedios, peso de cuadrilla, validación de cosecha | Nada |

**Request (body opcional):**
```json
{ "motivo": "Faltó enlazar la cosecha del 14 de septiembre" }
```

**Backend hace (transaccional, con `FOR UPDATE` sobre el viaje):**
1. Viaje de otro tenant o anulado → 404 `VIAJE_NOT_FOUND`.
2. `viaje.estado = EN_VALIDACION` → si no, 409 `VIAJE_ESTADO_INVALIDO` (un `FINALIZADO` se reabre; un `CREADO` ya está ahí).
3. `viaje_detalle` activos: `reconteo_aprobado = false`, `reconteo_aprobado_at/por = NULL`. **Se conserva `gajos_en_viaje`** y, por tanto, `registro_cosecha.gajos_reconteo`: la nómina sigue leyendo el mismo conteo.
4. `UPDATE viajes SET estado = 'CREADO', validacion_at = NULL`. **Se conservan** `peso_viaje`, `numero_remision_extractora`, `fecha_llegada`, `hora_llegada`, los 5 porcentajes, `observaciones_extractora`, `cantidad_gajos_total`, `es_homogeneo` y los `viaje_documento_bascula` con su OCR.
5. Auditoría `DEVOLVER_A_CREADO` módulo `VIAJES`, con el `motivo` si llegó y snapshot antes y después.

Por qué los reconteos vuelven a pendiente (misma decisión que al reabrir): el viaje se devuelve para corregirlos, y con todos aprobados en `CREADO` no habría forma de regresar a `EN_VALIDACION` aprobando (aprobar un detalle ya aprobado es 409).

**Response 200:**
```json
{
  "message": "Viaje devuelto a conteo: volvió a CREADO",
  "data": { "id": 141, "remision": "FPA26-141", "estado": "CREADO", "validacion_at": null, "peso_viaje": "10490.0000", "detalles": [ { "id": 310, "cosecha_id": 191, "gajos_en_viaje": 300, "reconteo_aprobado": false, "cosecha": { "...": "..." } } ], "transportador": { "...": "..." }, "empresa": { "...": "..." }, "extractora": { "...": "..." } },
  "efectos": { "detalles_reiniciados": 1 }
}
```

**Después de devolver**, el ciclo es el de siempre: corregir (`POST …/detalles`, `PUT …/reconteo`, `DELETE …/detalles/{id}`, `PUT /viajes/{id}`) y volver a `EN_VALIDACION` aprobando cada reconteo (al último, auto) o con `saltar-validacion` (no exige aprobaciones). Los datos de extractora ya capturados siguen ahí.

**Efecto colateral conocido:** un documento de báscula que se esté procesando por OCR termina igual (el Job no toca `viajes`); mientras el viaje esté en `CREADO` no se pueden subir documentos nuevos (409 `VIAJE_ESTADO_INVALIDO`).

Backend: `ReabrirViajeService::devolverACreado()`, `ViajeReaperturaController::devolverACreado()`, `DevolverViajeACreadoRequest`. Tests: `tests/Feature/Api/Viajes/ReabrirViajeTest.php` (con BD).

---

## 6. Cálculo HOMOGENEO vs NO_HOMOGENEO (al finalizar)

Al pasar a `FINALIZADO`, `ViajeCalculationService::calcularAlFinalizar()` se ejecuta si el viaje tiene detalles enlazados con peso.

### 6.1 HOMOGENEO (`es_homogeneo = true`)

`es_homogeneo` **no lo envía el frontend** — el sistema lo calcula automáticamente cada vez que se agrega o quita una cosecha del viaje:

```
lotes_distintos = COUNT(DISTINCT lote_id de cosechas activas del viaje)
es_homogeneo    = (lotes_distintos <= 1)
```

Cuando un viaje finaliza con `es_homogeneo = true` se crea un registro en `promedio_lote` **por cada lote** involucrado:

```
gajos_efectivos_detalle      = detalle.gajos_en_viaje ?? cosecha.gajos_reconteo ?? cosecha.gajos_reportados
total_gajos_lote             = SUM(gajos_efectivos_detalle) de detalles del mismo lote en el viaje
promedio                     = round(peso_viaje / total_gajos_lote, 4)

→ PromedioLote::create { tenant_id, lote_id, viaje_id, promedio, fecha, anio }
→ UPDATE registro_cosecha SET promedio_kg_gajo = promedio  (snapshot visual)
→ UPDATE viaje_detalle SET promedio_aplicado = promedio    (congela el promedio usado)
→ recalcularPesoCuadrilla(cosecha)                          (ver §6.4)
```

> **Precisión: 4 decimales, no 2.** Este promedio es el origen de toda la cadena — entra al `AVG` que paga la nómina, se congela en `promedio_aplicado` y alimenta la conciliación de Validar Cosecha. `promedio_lote.promedio`, `registro_cosecha.promedio_kg_gajo` y `viaje_detalle.promedio_aplicado` son `numeric(12,4)`. Recortarlo a 2 decimales (0,005 kg/gajo) sobre 900 gajos movía ~4,5 kg por viaje y aparecía como "descuadre" en la conciliación. El dinero (`precio_cosecha`, `valor_total`) sigue a 2. Ver [API_NOMINA §9](./API_NOMINA.md#9-reglas-de-cálculo-normatividad-colombiana).

Estos registros en `promedio_lote` son los que usa `NominaCalculationService` para calcular el pago de cosecha en el período (`AVG(promedio WHERE lote_id=X AND fecha BETWEEN inicio AND fin)`).

> **Cosechas partidas:** cuando la misma cosecha viaja en múltiples camiones, cada viaje crea su propio `PromedioLote` y su propio `promedio_aplicado`. El peso por cuadrillero sale de sumar los aportes de todos los detalles vivos, así que los splits cuadran sin necesidad de acumular. La nómina promedia los registros de `promedio_lote` del período y obtiene el promedio ponderado real.

### 6.2 NO_HOMOGENEO (`es_homogeneo = false`)

No se crea ningún registro en `promedio_lote`. El viaje finaliza sin registrar promedios históricos; las cosechas del viaje no afectan el cálculo de nómina por la vía del promedio de promedios.

Sí se hidrata el peso de la cuadrilla, resolviendo para cada cosecha el promedio vigente de su lote al día del viaje (`PromedioLoteResolver::aFecha`): **la última medición de un viaje homogéneo con `fecha ≤ fecha_viaje`** (mismo día incluido, de cualquier año) y, solo si el lote nunca se ha pesado, el baseline del admin (`viaje_id IS NULL`) del año del viaje. Ese valor se congela en `viaje_detalle.promedio_aplicado`. Es la misma regla con la que la nómina concilia un camión mixto de otra quincena ([API_NOMINA §4.6](./API_NOMINA.md)).

> **Hasta el 2026-11-11 el orden era el inverso** (baseline primero, luego el viaje más reciente del año): los viajes mixtos finalizados antes conservan en `promedio_aplicado` lo que congelaron entonces.
>
> **Por qué se congela.** El baseline es editable desde `PUT /promedios-lote/{id}` y las mediciones siguen llegando. Sin persistir el promedio en el detalle, recalcular meses después daría un número distinto del que efectivamente se aplicó, y el recálculo de §6.4 dejaría de ser reproducible. Es además la trazabilidad que antes no existía para los viajes no homogéneos: poder responder *"¿con qué promedio se calculó este aporte?"*.

### 6.3 Sin detalles (viaje "paga por jornal")

Si el viaje no tiene detalles enlazados, cierra sin ejecutar ningún cálculo. La validación de `peso_viaje` y `cantidad_gajos_total` se omite.

Si el viaje **tiene detalles enlazados** y `peso_viaje` es `NULL` al finalizar, el controller retorna **422** `VIAJE_INCOMPLETO`.

> **Nota:** `registro_cosecha.valor_total` no se modifica al finalizar el viaje — ese valor ya se calculó al registrar `peso_confirmado` en la operación (capa operativa). Solo `promedio_kg_gajo` se actualiza como snapshot visual para la planilla.

### 6.4 `peso_calculado_empleado` se recalcula, no se acumula

`cosecha_cuadrilla.peso_calculado_empleado` es el peso de báscula que le corresponde a cada cuadrillero por una cosecha. Se deriva del estado actual:

```
N    = miembros activos de la cuadrilla
peso = Σ round((gajos_del_detalle / N) × promedio_aplicado, 4)
       sobre los viaje_detalle ACTIVOS de viajes FINALIZADOS
```

`peso_calculado_empleado` es `numeric(12,4)`: son kg, se guardan con 4 decimales. La conciliación de nómina los **presenta** a 2.

El reparto `gajos_del_detalle / N` es **exacto**, sin `floor`: 315 gajos entre 2 cuadrilleros son 157,5 por persona. Hasta 2026-09-04 se truncaba y el gajo impar no se le atribuía a nadie, así que el peso por cuadrillero quedaba corto contra la báscula. Es la misma regla que aplica la nómina ([API_NOMINA §9](./API_NOMINA.md#9-reglas-de-cálculo-normatividad-colombiana)).

Se **asigna**, no se suma. `NULL` cuando no queda ningún aporte, para que la nómina distinga *"sin datos"* (cae al fallback de `promedio_kg_gajo`) de *"cero kilos llegaron a báscula"*.

**Qué dispara el recálculo:**

| Evento | Endpoint / comando |
|---|---|
| Finalizar viaje | `POST /viajes/{id}/finalizar` |
| 🆕 Reabrir viaje (2026-10-12) | `POST /viajes/{id}/reabrir` (§5.10): el viaje deja de ser FINALIZADO y su aporte desaparece |
| Borrar viaje | `DELETE /viajes/{id}` |
| Desasignar cosecha | `DELETE /viajes/{id}/detalles/{detalleId}` |
| Purgar viajes anulados | `php artisan viajes:purgar-anulados --force` |
| Reparación manual | `php artisan cosechas:recalcular-peso` |

> 🆕 **`gajos_reconteo` también se resincroniza** (2026-10-12) al desasignar una cosecha y al borrar el viaje: `SUM(gajos_en_viaje)` de los detalles activos que quedan, `NULL` si no queda ninguno, intacto si sobrevive un detalle "toda la cosecha" (`gajos_en_viaje = NULL`). Es `ViajeCalculationService::resincronizarGajosReconteo()`; cierra el cabo suelto §8.2 de [DIAGNOSTICO_PESO_CUADRILLA_INFLADO.md](./DIAGNOSTICO_PESO_CUADRILLA_INFLADO.md). Reabrir **no** lo toca: los detalles siguen vivos con su conteo.

**Por qué cambió.** Antes se acumulaba con `COALESCE(peso, 0) + aporte`, para que el segundo camión de un split no borrara el aporte del primero. El costo era que el valor dependía del **historial de eventos** en vez del estado actual, y no existía la operación inversa: al borrar un viaje finalizado desaparecía su `viaje_detalle` pero su aporte se quedaba dentro del número. Una cosecha que pasó por dos viajes —uno borrado, uno vivo— quedaba exactamente al doble, inflando `kg_extractora` en la conciliación de nómina.

Recorrer los detalles vivos resuelve el split igual de bien y es idempotente por construcción: correrlo dos veces, o después de borrar cualquier cosa, siempre da el valor correcto sin compensaciones.

> **Nunca afectó el pago.** `DevengadoProduccionService::sumarCosecha()` liquida con `gajos × promedio × precio` y no lee `peso_calculado_empleado`. El daño se limitaba a `kg_extractora` en `GET /nominas/{id}/validar-cosecha`.

**Dos consecuencias del cambio:**

1. **El reparto sigue al `N` actual de la cuadrilla.** Si entra o sale un cuadrillero después de finalizar el viaje, el peso se redistribuye entre los que efectivamente están. Antes quedaba congelado en el `N` que había al finalizar.
2. **Finalizar dos veces es inofensivo.** El guard de `finalizar()` lee el estado fuera de la transacción y sin bloquear la fila, así que dos peticiones concurrentes pueden pasar ambas. Con el recálculo las dos escriben el mismo valor.

**Comando de reparación** — simula por defecto, solo aplica con `--force`:

```bash
php artisan cosechas:recalcular-peso --tenant=5                          # lista diferencias
php artisan cosechas:recalcular-peso --tenant=5 --desde=2026-05-01 --hasta=2026-05-15
php artisan cosechas:recalcular-peso --tenant=5 --cosecha=191 --force    # aplica
```

Sirve también como verificación permanente: si algún valor se desincroniza, correrlo sin `--force` lo delata sin tocar nada.

### 6.5 `fecha_viaje` decide en qué quincena se concilia el peso

`ValidarCosechaService` suma `peso_viaje` de los viajes cuya `fecha_viaje` cae dentro del rango de la nómina y ajusta por la fruta que cruza de quincena: la cosecha concilia en su propia quincena (con el promedio del camión si fue homogéneo, con el último promedio de viaje del lote si fue mixto) y el camión se queda con el **remanente**. Es decir: esa fecha determina a qué quincena pertenece el remanente del peso de un viaje.

Un error de tres días cerca de un corte de quincena mueve miles de kilos de un período a otro y descuadra la conciliación de los dos. Por eso hay dos defensas:

**1. Validación — 422 `FECHA_VIAJE_ANTERIOR_A_COSECHA`**

Un camión no puede llevar fruta que todavía no se cortó. Se valida en dos puntos:

| Endpoint | Por qué ahí |
|---|---|
| `POST /viajes/{id}/detalles` | Al enlazar la cosecha, que es cuando se conoce su fecha |
| `POST /viajes/{id}/finalizar` | Última barrera: la fecha pudo editarse después de enlazar |

No se valida en `POST /viajes` porque al crear el viaje todavía no hay detalles contra qué comparar.

```json
{
  "message": "El viaje es del 2026-05-01 y transporta la cosecha #191, cortada el 2026-05-04. Corrija la fecha del viaje antes de finalizarlo.",
  "code": "FECHA_VIAJE_ANTERIOR_A_COSECHA",
  "detalle": { "fecha_viaje": "2026-05-01", "cosecha_id": 191, "fecha_cosecha": "2026-05-04" }
}
```

**2. Auditoría de datos ya cargados**

```bash
php artisan viajes:auditar-fechas --tenant=5
php artisan viajes:auditar-fechas --tenant=5 --desde=2026-05-01 --hasta=2026-05-31
```

Lista los viajes con fecha anterior a sus cosechas. **No corrige nada, ni con banderas**: solo quien estuvo en la báscula sabe qué día salió el camión, y adivinarlo movería peso entre quincenas sin que nadie lo vea. Sale con código 1 si encuentra algo, para poder colgarlo de un cron.

> **Despachar después del corte no es un error.** Cortar el 15 y despachar el 16 es rutina, y el bundle de nómina lo concilia entre períodos: esa fruta se paga **y se concilia** en su quincena (con el promedio del camión si fue homogéneo, o con el último promedio de viaje del lote si fue mixto), y a la quincena del camión solo pasa el **remanente** del peso. Ver [API_NOMINA §4.6](./API_NOMINA.md#46-conciliación-entre-períodos--breaking-change).

---

## 7. Soporte offline

La tabla `viajes` conserva `sync_uuid` (uuid único) y `sync_estado` (`LOCAL`|`SINCRONIZADO`). La PWA puede crear viajes offline **solo en estado `CREADO`** y con `sync_estado = LOCAL`. El backend detecta duplicados por `sync_uuid` y no los re-inserta al recibirlos tras reconectar. Las transiciones de estado (saltar-validación, validar, finalizar) requieren conectividad.

---

## 8. Permisos

- **Paramétricas** (`empresa_transportadora`, `transportadores`, `extractoras`): CRUD bajo `configuracion.editar`. El endpoint `/select` está abierto a cualquier usuario con `viajes.crear` o `viajes.editar`.
- **Viajes**: `viajes.ver`, `viajes.crear`, `viajes.editar`, `viajes.eliminar` (ya existen en el sistema). Reconteo (editar, aprobar, desaprobar), saltar validación, 🆕 devolver a conteo (§5.11), validar y finalizar van con `viajes.editar`.
- 🆕 **`viajes.reabrir`** (2026-10-12): permiso **especial** para `POST /viajes/{id}/reabrir` y su `GET …/reabrir/verificar` (§5.10). No lo incluye `viajes.editar`; se asigna aparte (`AddReversionEstadosPermissionsSeeder` lo da a los ADMIN). El front solo pinta el botón si `permisos` lo trae.
- 🆕 **`viajes.importar`** (2026-10-14): importación masiva de viajes históricos (§15): `POST /viajes/importar/validar` y `POST /viajes/importar`. Quien lo tiene deja viajes FINALIZADOS con promedios kg/gajo: es administrativo (`AddViajesImportarPermissionSeeder` lo da a los ADMIN). La plantilla (`GET /viajes/importar/plantilla`) se descarga con `viajes.importar` o `viajes.ver`.
- `GET /viajes/indicadores` requiere `viajes.ver`.

Cuando `tenant_config.modulo_viajes = false`, todos los endpoints retornan **403** `MODULO_DESHABILITADO`.

---

## 9. Códigos de error

| Código HTTP | Error code | Cuándo |
|---|---|---|
| 404 | `VIAJE_NOT_FOUND` | |
| 404 | `DETALLE_NOT_FOUND` | El `detalleId` no pertenece al viaje |
| 409 | `VIAJE_ESTADO_INVALIDO` | Transición desde estado incorrecto |
| 409 | `VIAJE_NO_EDITABLE` | PUT/DELETE/reconteo con estado ≠ CREADO |
| 409 | `DETALLE_APROBADO` | Intento de editar/eliminar un detalle con `reconteo_aprobado = true`. 🆕 Con el viaje en `CREADO` se devuelve a pendiente con `desaprobar-reconteo` (§5.6.1) |
| 409 | 🆕 `DETALLE_NO_APROBADO` | `desaprobar-reconteo` sobre un detalle que no está aprobado (§5.6.1) |
| 422 | `VIAJE_INCOMPLETO` | Finalizar viaje **con detalles** sin `peso_viaje` o sin `cantidad_gajos_total` |
| 422 | `RECONTEO_PENDIENTE` | Aprobar reconteo sin haber hidratado `gajos_en_viaje` del detalle |
| 422 | `REMISION_DUPLICADA` | Colisión de remisión (muy raro, fallback por concurrencia) |
| 422 | `COSECHA_FUERA_DE_VIAJE` | `reconteo` con una `cosecha_id` que no está en el `viaje_detalle` |
| 422 | `COSECHA_YA_ASIGNADA` | La cosecha ya está asignada completa (modo legacy) o dos veces en el mismo viaje |
| 422 | `GAJOS_INSUFICIENTES` | `gajos_en_viaje` supera los gajos restantes **más la tolerancia de sobreconteo** (10 gajos). Un sobreconteo dentro de la tolerancia no falla: devuelve 201 con `advertencia`. Ver §5.4.1. 🆕 2026-11-21: también lo devuelve `PUT …/detalles/{id}/reconteo` al editar los gajos de una cosecha partida (§5.5), con `maximo_permitido` y `gajos_en_otros_viajes`. |
| 422 | `OPERACION_NO_APROBADA` | La operación padre de la cosecha no está `APROBADA` |
| 422 | `FECHA_VIAJE_ANTERIOR_A_COSECHA` | `fecha_viaje` es anterior a la cosecha que el viaje transporta. Se valida al enlazar la cosecha y al finalizar. Ver [§6.5](#65-fecha_viaje-decide-en-qué-quincena-se-concilia-el-peso) |
| 422 | `TRANSPORTADOR_INACTIVO` | `transportador.estado = false` al crear viaje |
| 422 | `EXTRACTORA_INACTIVA` | `extractora.estado = false` al crear viaje |
| 409 | `VIAJE_ESTADO_INVALIDO` (OCR) | Subir documento de báscula con viaje en estado ≠ EN_VALIDACION |
| 409 | `VIAJE_ESTADO_INVALIDO` (desprendible) | Pedir el desprendible (JSON, PDF o WhatsApp) de un viaje que no está `FINALIZADO` (§14) |
| 409 | 🆕 `VIAJE_ESTADO_INVALIDO` (reabrir) | `POST /viajes/{id}/reabrir` sobre un viaje que no está `FINALIZADO` (§5.10) |
| 409 | 🆕 `VIAJE_ESTADO_INVALIDO` (devolver a conteo) | `POST /viajes/{id}/devolver-a-creado` sobre un viaje que no está `EN_VALIDACION` (§5.11) |
| 409 | 🆕 `VIAJE_EN_NOMINA_LIQUIDADA` | Reabrir cuando una nómina que cubre `fecha_viaje` o la fecha de alguna cosecha transportada ya liquidó (`CERRADA` o con filas `LIQUIDADO`). Payload `nominas[]` (con `motivo` y `cubre`) y `fechas[]` (§5.10) |
| 403 | `DOCUMENTO_NO_DISPONIBLE` | Ruta pública del desprendible con un viaje inexistente, borrado o no finalizado (§14) |
| 403 | `ENLACE_INVALIDO_O_VENCIDO` | Ruta pública del desprendible con firma alterada o vencida (7 días) |
| 404 | `DOCUMENTO_VIAJE_MISMATCH` | Polling con `documento_id` que no pertenece al `viaje_id` de la URL |
| 503 | `ANTHROPIC_SIN_CONFIGURAR` | Falta `ANTHROPIC_API_KEY` en el env (defensa temprana del POST) |
| 422 | 🆕 `VIAJES_ARCHIVO_INVALIDO` / `VIAJES_ARCHIVO_VACIO` | Importación (§15): archivo ilegible, cabeceras obligatorias ausentes (`motivo`, `faltantes[]`), más de 5.000 filas, o sin filas de datos |
| 422 | 🆕 `VIAJES_ARCHIVO_CON_ERRORES` | `POST /viajes/importar` con alguna fila o viaje en error: no se importa nada; `data` es la tabla de `validar` |
| 409 | 🆕 `NOMINA_ABIERTA_EN_RANGO` | `POST /viajes/importar` cuando una nómina ABIERTA sin liquidar cubre la fecha de un viaje o de alguna cosecha que transporta, salvo `forzar`. Payload `nominas[]`, `fechas[]`, `viajes[]` (remisiones) y `data` |
| 409 | 🆕 `REMISION_DUPLICADA` / `COSECHA_YA_ASIGNADA` / `GAJOS_INSUFICIENTES` / `GAJOS_EN_VIAJE_REQUERIDO_PARA_SPLIT` (importar) | Carrera detectada dentro de la transacción del cargue (otro proceso tomó la remisión o tocó la cosecha después de validar): vuelva a validar |
| — | 🆕 Errores de fila y de viaje de la importación | `REMISION_REQUERIDA`, `REMISION_PATRON_SISTEMA`, `REMISION_DUPLICADA`, `VIAJE_INCONSISTENTE_EN_EL_ARCHIVO`, `FECHA_FUTURA`, `HORA_INVALIDA`, `PESO_VIAJE_INVALIDO`, `PORCENTAJE_INVALIDO`, `GAJOS_TOTAL_INVALIDO`, `GAJOS_EN_VIAJE_INVALIDOS`, `CAMPO_NO_APLICA`, `PLACA_REQUERIDA`, `TRANSPORTADOR_NO_ENCONTRADO`, `PLACA_AMBIGUA`, `TRANSPORTADOR_AMBIGUO`, `EXTRACTORA_REQUERIDA`, `EXTRACTORA_NO_ENCONTRADA`, `EXTRACTORA_AMBIGUA`, `VIAJE_INCOMPLETO`, `FILA_SIN_COSECHA_EN_VIAJE_CON_COSECHAS`, `COSECHA_REQUERIDA`, `COSECHA_ID_INVALIDO`, `COSECHA_NO_ENCONTRADA`, `COSECHA_AMBIGUA`, `OPERACION_NO_APROBADA`, `FECHA_VIAJE_ANTERIOR_A_COSECHA`, `COSECHA_REPETIDA_EN_VIAJE`, `COSECHA_YA_ASIGNADA`, `GAJOS_EN_VIAJE_REQUERIDO_PARA_SPLIT`, `GAJOS_INSUFICIENTES`, `TEXTO_INVALIDO`. Viajan en `filas[].errores` / `viajes[].errores` de la tabla (§15) |

---

## 10. Modelos y servicios previstos

- `App\Models\EmpresaTransportadora`
- `App\Models\Transportador`
- `App\Models\Extractora`
- `App\Models\Viaje` (actualizado)
- `App\Models\ViajeDetalle` — añadido `gajos_en_viaje` (integer nullable) en `$fillable` y `casts`
- `App\Models\ViajeDocumentoBascula` — tickets/remisiones de báscula adjuntos + estado del OCR
- `App\Constants\ViajeEstado` — constantes + `transiciones()` + `siguienteEstado()`
- `App\Services\ViajeCalculationService` — cálculo HOMOGENEO/NO_HOMOGENEO al finalizar; soporta splits con acumulación COALESCE en cuadrilla
- `App\Services\RemisionGeneratorService` — generación atómica de `REM-{YYYY}-{NNN}`
- `App\Services\ClaudeVisionService` — cliente HTTP contra `api.anthropic.com` para OCR del formulario de extractora (10 campos)
- `App\Jobs\ProcesarFormularioExtractoraJob` — extrae los 10 campos del formulario y los guarda en `viaje_documento_bascula.datos_extraidos`. **No toca la tabla `viajes`**: la hidratación y el cierre los hace el operador con `PATCH /validar` + `POST /finalizar` después de revisar los datos en el frontend.

---

## 11. Controllers sugeridos

- `EmpresaTransportadoraController` — CRUD paramétrico + `/select`.
- `TransportadorController` — CRUD paramétrico + `/select` (filtro por empresa).
- `ExtractoraController` — CRUD paramétrico + `/select`.
- `ViajeController` — CRUD + acciones de estado + `/indicadores` + `/operaciones-disponibles` + `/operaciones/{id}/cosechas`.
- Métodos de detalle anidados en `ViajeController` (o `ViajeDetalleController` dedicado): `addDetalle`, `removeDetalle`, `updateReconteo`, `aprobarReconteo`.
- `ViajeDocumentoBasculaController` — endpoint `POST /viajes/{id}/documento-bascula` (multipart) + `GET /viajes/{id}/documento-bascula/{docId}` (polling del OCR).

---

## 12. Plan de implementación (backend)

### 12.1 Migración: `2026_04_22_000003_add_reconteo_to_viaje_detalle.php`

```php
Schema::table('viaje_detalle', function (Blueprint $table) {
    $table->boolean('reconteo_aprobado')->default(false)->after('cosecha_id');
    $table->timestamp('reconteo_aprobado_at')->nullable()->after('reconteo_aprobado');
    $table->foreignId('reconteo_aprobado_por')->nullable()
        ->constrained('users')->nullOnDelete()->after('reconteo_aprobado_at');
});

DB::statement('CREATE UNIQUE INDEX viaje_detalle_cosecha_activa_unique
               ON viaje_detalle (cosecha_id) WHERE estado = true');
```

### 12.1.2 Migración (cosechas partidas): `2026_07_09_000001_add_gajos_en_viaje_to_viaje_detalle.php`

Permite que una misma cosecha se reparta entre múltiples viajes (camiones distintos).

```php
public function up(): void
{
    Schema::table('viaje_detalle', function (Blueprint $table) {
        $table->integer('gajos_en_viaje')->nullable()->after('cosecha_id');
        // NULL = todos los gajos (modo legacy). Valor explícito = split parcial.
    });

    // Una cosecha puede estar en múltiples viajes, pero NO dos veces en el mismo.
    DB::statement('DROP INDEX IF EXISTS viaje_detalle_cosecha_activa_unique');
    DB::statement('
        CREATE UNIQUE INDEX viaje_detalle_cosecha_viaje_unique
        ON viaje_detalle (cosecha_id, viaje_id)
        WHERE estado = true
    ');
}

public function down(): void
{
    DB::statement('DROP INDEX IF EXISTS viaje_detalle_cosecha_viaje_unique');
    DB::statement('
        CREATE UNIQUE INDEX viaje_detalle_cosecha_activa_unique
        ON viaje_detalle (cosecha_id) WHERE estado = true
    ');
    Schema::table('viaje_detalle', function (Blueprint $table) {
        $table->dropColumn('gajos_en_viaje');
    });
}
```

Ejecutar con:

```bash
php artisan migrate --path=database/migrations/2026_07_09_000001_add_gajos_en_viaje_to_viaje_detalle.php
```

### 12.1.5 Migración (promedio congelado): `2026_08_31_000001_add_promedio_aplicado_to_viaje_detalle.php`

Agrega `viaje_detalle.promedio_aplicado` y **hace el backfill de los detalles ya finalizados en la misma migración**, reconstruyendo el promedio con la cascada que usó el servicio en su momento:

- **HOMOGENEO** → el `promedio_lote` que creó ese viaje para ese lote (exacto).
- **NO_HOMOGENEO** → baseline del año, baselines primero (aproximado: si alguien editó el baseline desde entonces, el valor difiere).

Los detalles de viajes no finalizados quedan en `NULL`, que es lo correcto: nunca aportaron peso.

> **El backfill no puede ir en un comando aparte.** Con la columna en `NULL`, `recalcularPesoCuadrilla()` no encuentra aportes y pondría todos los pesos en `NULL`. Dejar esa ventana abierta entre el deploy y un comando manual bastaría para que la primera finalización de viaje arrasara con datos buenos.

Secuencia de despliegue:

```bash
php artisan migrate                                       # columna + backfill
php artisan cosechas:recalcular-peso --tenant=5           # simula: lista las diferencias
php artisan cosechas:recalcular-peso --tenant=5 --force   # aplica
```

El segundo paso lista las cosechas cuyo peso quedó inflado por viajes borrados (típicamente con ratio 2.00). Revisá esa lista antes de aplicar.

### 12.1.6 Migración (precisión kg/promedios): `2026_09_04_000001_ajustar_precision_kg_promedios.php`

Lleva de `numeric(10,2)` a `numeric(12,4)` las cinco columnas físicas que todavía iban a 2 decimales: `promedio_lote.promedio`, `viajes.peso_viaje`, `registro_cosecha.peso_confirmado`, `registro_cosecha.promedio_kg_gajo` y `cosecha_cuadrilla.peso_calculado_empleado`. Ensanchar un `numeric` no pierde datos ni necesita backfill: `10.33` queda como `10.3300`. Los valores históricos conservan sus 2 decimales; la precisión nueva aplica desde el siguiente viaje finalizado o peso confirmado.

El dinero (`precio_cosecha`, `valor_total`, `valor_calculado`) queda explícitamente fuera. `down()` regresa a `(10,2)` con `USING ROUND(col, 2)`.

En el mismo deploy: los escritores dejan de redondear a 2 (`ViajeCalculationService`, `CosechaCalculationService::distribuirCuadrilla`, `ViajeController::aprobarReconteo`) y los requests declaran `decimal:0,4` en `peso_viaje`, `peso_confirmado` y `promedio`. Detalle en [`docs/PLAN_PRECISION_DECIMALES.md`](./PLAN_PRECISION_DECIMALES.md).

### 12.1.1 Migración: `2026_04_22_000004_make_cantidad_gajos_total_nullable_on_viajes.php`

La migración original (`2026_01_01_000003_create_jornales_cosecha_tables.php`) creó `viajes.cantidad_gajos_total` como `NOT NULL`, lo que impide crear un viaje en estado `CREADO` (donde todavía no se conoce el total — se hidrata al aprobar el reconteo de cada detalle). Esta migración elimina esa restricción:

```php
public function up(): void
{
    DB::statement('ALTER TABLE viajes ALTER COLUMN cantidad_gajos_total DROP NOT NULL');
}

public function down(): void
{
    DB::statement('UPDATE viajes SET cantidad_gajos_total = 0 WHERE cantidad_gajos_total IS NULL');
    DB::statement('ALTER TABLE viajes ALTER COLUMN cantidad_gajos_total SET NOT NULL');
}
```

Ejecutar con:

```bash
php artisan migrate --path=database/migrations/2026_04_22_000004_make_cantidad_gajos_total_nullable_on_viajes.php
```

### 12.2 Modelos a ajustar

**[app/Models/ViajeDetalle.php](../app/Models/ViajeDetalle.php):**
- `$fillable`: sumar `reconteo_aprobado`, `reconteo_aprobado_at`, `reconteo_aprobado_por`.
- Casts: `reconteo_aprobado => boolean`, `reconteo_aprobado_at => datetime`.
- Relación `aprobadoPor(): BelongsTo → User`.
- Scope `scopeAprobados($query)`, `scopePendientes($query)`.

### 12.3 FormRequests a crear (en `app/Http/Requests/Viaje/`)

| FormRequest | Reglas principales |
|---|---|
| `StoreViajeRequest` | `fecha_viaje` date required, `hora_salida` `H:i` **nullable** (opcional desde 2026-09-28), `transportador_id` exists required, `extractora_id` exists required, `observaciones` nullable, `sync_uuid` uuid nullable unique. `es_homogeneo` **no se acepta** — el sistema lo calcula. |
| `UpdateViajeRequest` | Mismos campos pero todos `sometimes`; `hora_salida` además `nullable` (enviar `null` la limpia). `es_homogeneo` excluido también. Bloqueo por estado se valida en controller. |
| `StoreViajeDetalleRequest` | `cosecha_id` exists required; `gajos_en_viaje` integer min:1 nullable (opcional — split parcial) |
| `UpdateReconteoRequest` | `gajos_en_viaje` integer min:0 required (reconteo verificado de esta cosecha en este viaje); `peso_confirmado` decimal nullable |

### 12.4 Services a crear (en `app/Services/`)

- **`RemisionGeneratorService::generar(int $tenantId, Carbon $fecha): string`**
  Atómico: `SELECT COUNT(...) FOR UPDATE` sobre `viajes` filtrando por `tenant_id` y `YEAR(fecha_viaje) = $fecha->year`. Retorna `REM-{YYYY}-{NNN}` con 3+ dígitos zero-padded.

- **`ViajeCalculationService::calcularAlFinalizar(Viaje $viaje): void`**
  Al finalizar el viaje, si `es_homogeneo = true` y hay detalles con peso:
  Agrupa detalles por lote. Por cada lote: `promedio = peso_viaje / SUM(gajosEfectivosDetalle)` donde `gajosEfectivosDetalle = detalle.gajos_en_viaje ?? cosecha.gajos_reconteo ?? cosecha.gajos_reportados`.
  Crea un registro en `promedio_lote` (`viaje_id`, `fecha`, `anio`) para trazabilidad de nómina.
  Update masivo de `registro_cosecha.promedio_kg_gajo` (snapshot visual).
  Congela el promedio usado en `viaje_detalle.promedio_aplicado` y llama a `recalcularPesoCuadrilla()`.
  Si `es_homogeneo = false`, usa el promedio vigente del lote al día del viaje (última medición ≤ `fecha_viaje`, o el baseline del año si el lote nunca se ha pesado — §6.2), lo congela igual y recalcula igual.

- **`ViajeCalculationService::recalcularPesoCuadrilla(RegistroCosecha $cosecha): void`**
  Reconstruye `cosecha_cuadrilla.peso_calculado_empleado` sumando los aportes de los `viaje_detalle` activos de viajes `FINALIZADO`. **Asigna, no acumula** — ver [§6.4](#64-peso_calculado_empleado-se-recalcula-no-se-acumula). Retorna sin tocar nada si la cosecha tiene `peso_confirmado`.

- **`ViajeCalculationService::recalcularCosechas($cosechaIds): void`**
  Recalcula un conjunto por id. Punto de entrada para los sitios que cambian qué viajes tocan una cosecha: finalizar, borrar viaje, desasignar detalle, purgar anulados.

### 12.5 Patrón obligatorio en cada método del controller

```php
public function store(StoreViajeRequest $request): JsonResponse
{
    try {
        $viaje = DB::transaction(function () use ($request) {
            $transportador = Transportador::activos()->findOrFail($request->transportador_id);
            $extractora   = Extractora::activas()->findOrFail($request->extractora_id);

            $remision = app(RemisionGeneratorService::class)
                ->generar($request->user()->currentTenantId(), Carbon::parse($request->fecha_viaje));

            return Viaje::create([
                'transportador_id'          => $transportador->id,
                'empresa_transportadora_id' => $transportador->empresa_transportadora_id,
                'extractora_id'             => $extractora->id,
                'remision'                  => $remision,
                'placa_vehiculo'            => $transportador->placa_vehiculo,
                'nombre_conductor'          => $transportador->nombre_completo,
                'fecha_viaje'               => $request->fecha_viaje,
                'hora_salida'               => $request->hora_salida,
                'es_homogeneo'              => true, // calculado por el sistema; se actualiza en addDetalle/removeDetalle
                'observaciones'             => $request->observaciones,
                'sync_uuid'                 => $request->sync_uuid,
                'estado'                    => ViajeEstado::CREADO,
                'estado_activo'             => true,
                'creado_por'                => $request->user()->id,
            ]);
        });

        $this->auditoria->registrarCreacion($request, 'VIAJES', $viaje, "Se creó viaje {$viaje->remision}");

        return response()->json(['data' => $viaje->load(['transportador', 'empresa', 'extractora'])], 201);
    } catch (\Throwable $e) {
        Log::error('Error al crear viaje: ' . $e->getMessage());
        return response()->json(['message' => 'Error al crear viaje', 'error' => $e->getMessage()], 500);
    }
}
```

**Convenciones:**
- Siempre `try/catch` de raíz con `Log::error` + respuesta 500 con mensaje genérico.
- `DB::transaction()` alrededor de cualquier mutación multi-tabla.
- Inyectar `AuditoriaService` en el constructor: `public function __construct(protected AuditoriaService $auditoria) {}`.
- Módulo de auditoría consistente: `'VIAJES'`.
- Registrar `registrarCreacion` / `registrarEdicion` / `registrarEliminacion` después de cada mutación exitosa. Para transiciones de estado usar el método genérico `registrar()` con acción `DESPACHAR`, `LLEGADA_PLANTA`, `FINALIZAR`, `APROBAR_RECONTEO`.

### 12.6 Rutas a agregar en [routes/api.php](../routes/api.php)

Reemplazar el bloque comentado `// ── Viajes ──` (líneas 267-271) por:

```php
// ── Viajes ──
Route::get('viajes', [ViajeController::class, 'index'])
    ->middleware('check.permission:viajes.ver');
Route::get('viajes/indicadores', [ViajeController::class, 'indicadores'])
    ->middleware('check.permission:viajes.ver');
Route::get('viajes/operaciones-disponibles', [ViajeController::class, 'operacionesDisponibles'])
    ->middleware('check.permission:viajes.crear');
Route::get('viajes/operaciones/{operacion}/cosechas', [ViajeController::class, 'cosechasDisponibles'])
    ->middleware('check.permission:viajes.crear');

Route::post('viajes', [ViajeController::class, 'store'])
    ->middleware('check.permission:viajes.crear');
Route::get('viajes/{viaje}', [ViajeController::class, 'show'])
    ->middleware('check.permission:viajes.ver');
Route::put('viajes/{viaje}', [ViajeController::class, 'update'])
    ->middleware('check.permission:viajes.editar');
Route::delete('viajes/{viaje}', [ViajeController::class, 'destroy'])
    ->middleware('check.permission:viajes.eliminar');

Route::post('viajes/{viaje}/detalles', [ViajeController::class, 'addDetalle'])
    ->middleware('check.permission:viajes.editar');
Route::delete('viajes/{viaje}/detalles/{detalle}', [ViajeController::class, 'removeDetalle'])
    ->middleware('check.permission:viajes.editar');
Route::put('viajes/{viaje}/detalles/{detalle}/reconteo', [ViajeController::class, 'updateReconteo'])
    ->middleware('check.permission:viajes.editar');
Route::post('viajes/{viaje}/detalles/{detalle}/aprobar-reconteo', [ViajeController::class, 'aprobarReconteo'])
    ->middleware('check.permission:viajes.editar');

Route::post('viajes/{viaje}/saltar-validacion', [ViajeController::class, 'saltarValidacion'])
    ->middleware('check.permission:viajes.editar');
Route::patch('viajes/{viaje}/validar', [ViajeController::class, 'validar'])
    ->middleware('check.permission:viajes.editar');
Route::post('viajes/{viaje}/finalizar', [ViajeController::class, 'finalizar'])
    ->middleware('check.permission:viajes.editar');
```

### 12.1.3 Migración: `2026_07_19_000001_create_rango_numeracion_table.php`

Crea la tabla `rango_numeracion` con campos `tipo_documento`, `prefijo`, `numero_desde`, `numero_hasta`, `numero_actual`, `descripcion`, `estado`. Ver [API_PARAMETRICAS.md §18](./API_PARAMETRICAS.md) para documentación completa.

### 12.1.4 Migración: `2026_07_19_000002_add_rango_numeracion_id_to_viajes.php`

Agrega la columna `rango_numeracion_id BIGINT NULL` a `viajes` con FK a `rango_numeracion(id) ON DELETE SET NULL`. Nullable para retrocompatibilidad: viajes sin rango siguen usando `REM-{YYYY}-{NNN}`.

### 12.7 Secuencia de implementación recomendada

1. Migración `add_reconteo_to_viaje_detalle` + unique parcial.
2. Actualizar modelo `ViajeDetalle`.
3. Crear FormRequests.
4. Crear `RemisionGeneratorService` y probar en tinker.
5. Crear `ViajeController` con `index`, `store`, `show`, `destroy` (CRUD base).
6. Agregar `operacionesDisponibles` y `cosechasDisponibles`.
7. Agregar `addDetalle` / `removeDetalle`.
8. Agregar `updateReconteo` y `aprobarReconteo` (con auto-transición a EN_VALIDACION).
9. Agregar `saltarValidacion`, `validar` y `finalizar`.
10. Agregar `indicadores`.
11. Registrar rutas y probar flujo end-to-end.
12. Crear `ViajeCalculationService` y engancharlo en `finalizar`.

---

## 13. Ajuste de Gajos Pendientes

### 13.1 Concepto de "clavijo"

Un **clavijo** es un gajo de palma que fue contado/reportado en la planilla de campo (operación) pero que **nunca apareció en ningún camión**. Es un error de conteo del trabajador: el supervisor de campo reportó 220 gajos, pero al cargar el camión solo se encontraron 200. Los 20 restantes no existen físicamente.

Si esos gajos pendientes permanecen sin resolverse durante **3 o más viajes FINALIZADOS** del tenant (contados desde la fecha de la operación), el sistema alerta al operador para que tome una decisión.

### 13.2 Fórmula de gajos_pendientes

La fórmula usada en esta pantalla es **distinta** a la de `cosechasDisponibles`:

```
gajos_pendientes = gajos_reportados − COALESCE(gajos_reconteo, SUM(viaje_detalle.gajos_en_viaje activos y explícitos))
```

| Caso | gajos_reportados | gajos_reconteo | SUM(gajos_en_viaje) | gajos_pendientes |
|---|---|---|---|---|
| Con reconteo | 220 | 200 | 200 | 220 − 200 = **20** |
| Sin reconteo | 340 | NULL | 300 | 340 − 300 = **40** |
| Con reconteo < en_viajes | 180 | 165 | 150 | 180 − 165 = **15** |

`gajos_reportados` es siempre el techo: representa lo que el trabajador anotó en la planilla. La diferencia con lo verificado/enviado es lo "pendiente".

### 13.3 Umbral de activación

```
viajes_transcurridos = COUNT(*) FROM viajes
  WHERE tenant_id = ? AND estado = 'FINALIZADO' AND estado_activo = true
    AND fecha_viaje > fecha_de_la_operacion_de_la_cosecha
```

Una cosecha aparece en el listado de ajuste cuando:
- `gajos_pendientes > 0`
- `viajes_transcurridos >= 3`
- No tiene ningún ajuste `CLAVIJO` previo
- No está silenciada por un `MANTENIDO` activo

### 13.4 Tabla `cosecha_ajuste_gajos`

| Campo | Tipo | Notas |
|---|---|---|
| `tenant_id` | FK tenants | |
| `cosecha_id` | FK registro_cosecha | |
| `accion` | varchar(20) | CHECK: `CLAVIJO`, `REASIGNADO`, `MANTENIDO` |
| `gajos_pendientes` | integer | Snapshot de los gajos pendientes al momento del ajuste |
| `viaje_destino_id` | FK viajes | Solo para `REASIGNADO`. `nullOnDelete`. |
| `viaje_detalle_id` | FK viaje_detalle | Split creado en `REASIGNADO`. `nullOnDelete`. |
| `silenciar_viajes` | integer | Solo para `MANTENIDO`: N viajes a silenciar |
| `silenciar_hasta_conteo` | integer | `viajes_transcurridos_actuales + N` (umbral absoluto de snooze) |
| `motivo` | text | Obligatorio. Queda en el historial. |
| `ajustado_por` | FK users | `nullOnDelete` |

### 13.5 Endpoints

```
GET  /viajes/ajuste-gajos/indicador                        Count para el banner de alerta   (?fecha_desde&fecha_hasta opcionales)
GET  /viajes/ajuste-gajos                                  Listado completo con indicadores (?fecha_desde&fecha_hasta opcionales)
GET  /viajes/ajuste-gajos/{cosecha}/viajes-disponibles     Viajes en CREADO para dropdown de REASIGNADO
POST /viajes/ajuste-gajos/{cosecha}                        Aplicar ajuste
```

> **Importante:** estas rutas deben registrarse **antes** de `viajes/{viaje}` en `routes/api.php` para evitar que Laravel confunda `ajuste-gajos` con un `{viaje}` ID.

**Permisos:**
- `GET` indicador e index: `viajes.ver`
- `GET` viajes-disponibles y `POST` store: `viajes.editar`

### 13.6 `GET /viajes/ajuste-gajos/indicador`

Acepta los mismos `fecha_desde` / `fecha_hasta` opcionales de §13.7. Sin ellos cuenta todo el tenant, como siempre (es lo que usa el banner de Viajes).

**Response:**
```json
{ "data": { "count": 3 } }
```

### 13.7 `GET /viajes/ajuste-gajos`

**Query params (🆕 2026-12-03, ambos opcionales):**

| Param | Formato | Efecto |
|---|---|---|
| `fecha_desde` | `YYYY-MM-DD` | Solo cosechas cuya **operación** es de esa fecha o posterior (inclusivo). |
| `fecha_hasta` | `YYYY-MM-DD` | Solo cosechas cuya **operación** es de esa fecha o anterior (inclusivo). Debe ser ≥ `fecha_desde`. |

- El eje es la **fecha de la operación** (planilla), no la del viaje: el mismo con el que la nómina toma las cosechas ([API_NOMINA §4.4](./API_NOMINA.md#44-alerta-de-gajos-sin-despachar)).
- **Solo recortan el universo.** La fórmula de §13.2, el umbral de 3 viajes, la exclusión por `CLAVIJO` y el snooze de §13.3 no cambian; `viajes_transcurridos` se sigue contando contra todos los viajes del tenant.
- `data.indicador` se calcula sobre lo filtrado, y `data.filtro` devuelve el recorte aplicado (`null` en cada extremo que no viajó).
- Con filtro, `cosechas[]` sale ordenado por fecha de operación descendente. Sin filtro conserva el orden de siempre.
- Formato inválido o `fecha_hasta < fecha_desde` → **422** con `errors.fecha_desde` / `errors.fecha_hasta`.

**Uso desde la nómina.** El botón "Revisar" del banner de Validar Cosecha abre esta pantalla con `?fecha_desde={nomina.fecha_inicio}&fecha_hasta={nomina.fecha_fin}`: queda solo el período que se liquida, que es lo que cuenta el banner. Enviar solo `fecha_hasta` trae además los pendientes de quincenas anteriores; se descartó como comportamiento por defecto (2026-12-03) porque la lista dejaba de coincidir con el banner.

> El banner de la nómina y este listado **no cuentan lo mismo**, aun con el mismo rango: la nómina usa `gajos_reportados − SUM(splits)` sin umbral de viajes y **no** se silencia con `MANTENIDO`; este listado exige ≥ 3 viajes finalizados y oculta los silenciados. Una cosecha del banner puede no estar acá (cortada hace menos de 3 viajes, o en snooze).

**Response:**
```json
{
  "data": {
    "indicador": {
      "cosechas_afectadas": 3,
      "gajos_pendientes_total": 75,
      "peso_estimado_total": 1611.25
    },
    "filtro": { "fecha_desde": null, "fecha_hasta": "2026-07-31" },
    "cosechas": [
      {
        "id": 142,
        "lote": { "id": 7, "nombre": "Lote 3" },
        "sublote": { "id": 14, "nombre": "S-14" },
        "operacion": { "id": 54, "fecha": "2026-07-14" },
        "reportado_por": { "id": 5, "name": "Juan Pérez" },
        "gajos_reportados": 220,
        "gajos_reconteo": 200,
        "gajos_en_viajes": 200,
        "gajos_pendientes": 20,
        "viajes_transcurridos": 3,
        "peso_estimado_perdido": 430.0,
        "ultimo_ajuste": null
      }
    ]
  }
}
```

`peso_estimado_perdido` usa `registro_cosecha.promedio_kg_gajo` si existe; de lo contrario el `AVG(promedio_lote)` del lote. Si ninguno está disponible, devuelve `null`.

### 13.8 `GET /viajes/ajuste-gajos/{cosecha}/viajes-disponibles`

Lista viajes en estado `CREADO` que no tienen ya esta cosecha asignada. Usado para el dropdown de la acción **REASIGNADO**.

**Response:**
```json
{
  "data": [
    {
      "id": 91,
      "remision": "REM-2026-021",
      "fecha_viaje": "2026-07-28",
      "placa_vehiculo": "XYZ-789",
      "nombre_conductor": "Pedro Gómez",
      "extractora_id": 2
    }
  ]
}
```

### 13.9 `POST /viajes/ajuste-gajos/{cosecha}` — Aplicar ajuste

**Request:**
```json
{
  "accion": "CLAVIJO",
  "motivo": "El supervisor confirmó que los gajos nunca existieron."
}
```

```json
{
  "accion": "REASIGNADO",
  "viaje_destino_id": 91,
  "motivo": "Los gajos iban en el turbo del 28 de julio, se olvidó asignarlos."
}
```

```json
{
  "accion": "MANTENIDO",
  "silenciar_viajes": 2,
  "motivo": "Pendiente confirmación con el capataz."
}
```

**Validaciones:**
- `accion` requerido, in: `CLAVIJO`, `REASIGNADO`, `MANTENIDO`
- `viaje_destino_id`: requerido si `accion = REASIGNADO`; el viaje debe estar en `CREADO`
- `silenciar_viajes`: requerido si `accion = MANTENIDO`; entero entre 1 y 20
- `motivo`: requerido, max 500 caracteres

**Response 201:**
```json
{
  "message": "Ajuste aplicado correctamente",
  "data": {
    "id": 1,
    "cosecha_id": 142,
    "accion": "CLAVIJO",
    "gajos_pendientes": 20,
    "motivo": "El supervisor confirmó que los gajos nunca existieron.",
    "ajustado_por": { "id": 3, "name": "Admin Finca" },
    "viaje_destino": null,
    "created_at": "2026-07-30T10:30:00Z"
  }
}
```

### 13.10 Efectos de cada acción

#### CLAVIJO

> "Los gajos nunca existieron. Diferencia de conteo del trabajador."

1. Si `registro_cosecha.gajos_reconteo IS NULL`: se setea a `SUM(viaje_detalle.gajos_en_viaje activos)`. Esto normaliza la nómina para que no use `gajos_reportados` (inflado) como fallback.
2. Se crea el registro en `cosecha_ajuste_gajos` con `accion = 'CLAVIJO'`.
3. La cosecha **desaparece permanentemente** del listado de ajuste (filtrada por `whereDoesntHave ajustes CLAVIJO`).
4. 🆕 2026-10-31: la cosecha **deja de ofrecerse** en los selects del paso "Cosecha" del viaje (§5.2 y §5.3) y la alerta de despacho de nómina la da por resuelta: las tres superficies usan `RegistroCosecha::gajosPendientesEnviar()`. Antes el select seguía ofreciendo el gajo declarado inexistente para cargarlo en otro camión.
5. 🆕 2026-11-11: la cosecha también sale de `medicion.clavijos_pendientes` del snapshot de Insights IA (PLAN_INSIGHTS_IA §10), que parte de la misma query de esta pantalla (`AjusteGajosService::queryCosechasPendientes()`, antes `buildQuery` privada) más la regla única de `gajosPendientesEnviar()`, y solo lista las cosechas con **más de 10** gajos pendientes (`GajosCosecha::TOLERANCIA_SOBRECONTEO`). Un MANTENIDO vigente también la oculta allí, igual que aquí.

> **Límite conocido:** el CLAVIJO es definitivo. Si después de aplicarlo se reabre o se borra el camión que llevaba la fruta real de esa cosecha, los gajos que sí existían quedan sin camión pero ninguna de las tres superficies los vuelve a mostrar. Si ese caso aparece en operación, la salida es decidir si reabrir/borrar un viaje debe anular los CLAVIJO de sus cosechas (hoy no lo hace).

**Auditoría:** acción `AJUSTAR_GAJOS_CLAVIJO`, módulo `VIAJES`.

#### REASIGNADO

> "Los gajos sí existían; se olvidaron de asignarlos a un viaje anterior."

1. Valida que el `viaje_destino` esté en estado `CREADO` → si no, **409** `VIAJE_NO_EDITABLE`.
2. Valida que la cosecha no esté ya asignada al viaje destino → si no, **422** `COSECHA_YA_ASIGNADA`.
3. Crea un nuevo `viaje_detalle` con `gajos_en_viaje = gajos_pendientes` para el viaje destino (lock pesimista).
4. Sincroniza `registro_cosecha.gajos_reconteo = SUM(todos los gajos_en_viaje activos)`.
5. Recalcula `viajes.es_homogeneo` del viaje destino.
6. La cosecha sale del listado porque `gajos_pendientes` queda en 0 (el nuevo split lo absorbe).

**Auditoría:** acción `AJUSTAR_GAJOS_REASIGNADO`, módulo `VIAJES`.

#### MANTENIDO

> "Silenciar la alerta N viajes más; no modifica cantidades."

1. Cuenta los `viajes_transcurridos` actuales de la cosecha.
2. Guarda `silenciar_hasta_conteo = viajes_transcurridos + silenciar_viajes`.
3. No modifica ningún campo de `registro_cosecha`.
4. La cosecha desaparece del listado mientras `viajes_transcurridos < silenciar_hasta_conteo`; reaparece automáticamente al vencer el snooze.

**Auditoría:** acción `AJUSTAR_GAJOS_MANTENIDO`, módulo `VIAJES`.

### 13.11 Mecanismo de snooze (MANTENIDO)

El snooze usa un **umbral absoluto** de conteo de viajes para evitar depender de fechas o timestamps:

```
Al aplicar MANTENIDO:
  silenciar_hasta_conteo = COUNT(viajes FINALIZADOS del tenant después de la op. de la cosecha)
                           + silenciar_viajes (N elegido por el usuario)

Al consultar el listado:
  Excluir cosechas donde existe un MANTENIDO con:
    silenciar_hasta_conteo > COUNT(viajes FINALIZADOS actuales del tenant después de la op.)
```

Si el usuario elige silenciar 2 viajes y actualmente hay 5 viajes finalizados desde esa cosecha, `silenciar_hasta_conteo = 7`. La cosecha reaparecerá cuando haya al menos 7 viajes finalizados (es decir, después de 2 nuevos viajes).

### 13.12 Códigos de error

| HTTP | Código | Cuándo |
|---|---|---|
| 422 | `SIN_GAJOS_PENDIENTES` | La cosecha ya no tiene gajos pendientes al momento de aplicar el ajuste |
| 404 | `VIAJE_NOT_FOUND` | El viaje destino no existe |
| 409 | `VIAJE_NO_EDITABLE` | El viaje destino no está en estado CREADO (para REASIGNADO) |
| 422 | `COSECHA_YA_ASIGNADA` | La cosecha ya está asignada al viaje destino seleccionado |

### 13.13 El caso inverso: sobreconteo (gajos de más)

El módulo de ajuste modela **solo el déficit** (`reportados > enviados`). El excedente (`enviados > reportados`) no tiene acción propia en `cosecha_ajuste_gajos` — el `CHECK` de `accion` admite únicamente `CLAVIJO`, `REASIGNADO` y `MANTENIDO`.

El excedente se resuelve **aguas arriba**, al asignar o recontar el split (§5.4.1): `gajos_reconteo` queda por encima de `gajos_reportados` y la nómina lo toma tal cual vía `COALESCE(gajos_reconteo, gajos_reportados)`. Ni el listado ni el indicador se ven afectados: `gajos_pendientes` usa `max(0, ...)` y la query filtra `> 0`, así que un pendiente negativo simplemente no aparece.

> **Pendiente (no implementado):** dejar rastro auditable del excedente con una acción `SOBRANTE` en `cosecha_ajuste_gajos`. Requiere migración para ampliar el `CHECK` de `accion`. Hoy la única traza del sobreconteo es la auditoría del `addDetalle`/`updateReconteo` y la diferencia entre `gajos_reportados` y `gajos_reconteo`.

### 13.14 Modelos y servicios

- `App\Models\CosechaAjusteGajos` — tabla `cosecha_ajuste_gajos`
- `App\Services\AjusteGajosService` — `queryCosechasPendientes()` (la definición de §13.3, pública desde 2026-11-11 para el snapshot de Insights), `getIndicador()`, `getCosechasPendientes()`, `getViajesDisponibles()`, `aplicarAjuste()`
- `App\Http\Controllers\Api\AjusteGajosController`
- `App\Http\Requests\Viaje\AjusteGajosRequest`
- Migración: `2026_07_30_000001_create_cosecha_ajuste_gajos_table.php`

---

## 14. Desprendible — "Remisión de fruta al transporte"

PDF del viaje con el membrete de la empresa (logo de Configuración → Info Empresa), para la pantalla "Resumen del Viaje": botones **Descargar Desprendible** y **Enviar por WhatsApp**. Diseño y decisiones en [PLAN_DESPRENDIBLES_UNIFICADOS.md §4](./PLAN_DESPRENDIBLES_UNIFICADOS.md); layout común en [PDF_DESPRENDIBLES.md](./PDF_DESPRENDIBLES.md). Implementado 2026-09-26 (PR-D2).

### 14.1 Endpoints

| Método | URL | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/viajes/{id}/desprendible` | `viajes.ver` | JSON con la misma estructura que el PDF (§14.3). |
| `GET` | `/viajes/{id}/desprendible/pdf` | `viajes.ver` | PDF `attachment`. Con `?inline=1` responde `inline` (botón "Imprimir"). Archivo: `remision_{remision}_{fecha_viaje}.pdf`. |
| `POST` | `/viajes/{id}/desprendible/whatsapp` | `viajes.ver` | `{ url, filename, expires_at }`: **solo la URL firmada** (7 días). El front abre `https://wa.me/?text=` + `encodeURIComponent(url)`; el backend no maneja teléfono ni texto. |
| `GET` | `v1/public/desprendibles/viaje/{id}.pdf` | ninguno | Destino del enlace anterior: middleware `signed` + `throttle:30,1`, **sin `Authorization` ni `X-Tenant-Id`**. Sirve el PDF inline. |

**Solo viajes `FINALIZADO`** (decisión del 2026-09-26): en `CREADO` o `EN_VALIDACION` los tres endpoints del tenant responden **409 `VIAJE_ESTADO_INVALIDO`** y la ruta pública **403 `DOCUMENTO_NO_DISPONIBLE`**. Para el documento que acompaña al camión **desde que el viaje se crea** está la **remisión de salida** (§14.6), más sencilla y disponible en cualquier estado. El front muestra los dos botones solo con `estado = FINALIZADO`. Un viaje anulado (`estado_activo = false`) responde 404 `VIAJE_NOT_FOUND`; uno borrado físicamente deja de servirse por el enlace público (403). 🆕 Un viaje **reabierto** (§5.10) deja de ser `FINALIZADO`: los tres endpoints vuelven a 409 y los enlaces públicos ya enviados responden 403 `DOCUMENTO_NO_DISPONIBLE` hasta que se finalice de nuevo (la respuesta de reabrir lo avisa con `DESPRENDIBLE_NO_DISPONIBLE`).

`GET /viajes/{id}` carga ahora `documentos_bascula[] { id, viaje_id, estado_ocr, created_at }` para el punto "Soporte extractora" del timeline del front (los otros dos puntos son `created_at` y `finalizado_at` del viaje; `validacion_at` marca el paso a validación).

### 14.2 Contenido del PDF

| Bloque | Campos | Origen |
|---|---|---|
| Membrete | logo de la finca a la izquierda (o su nombre si no hay logo), "Remisión de fruta al transporte", `remision`, "Generado: fecha" a la derecha; membrete blanco con barra oscura (formato 2026-10-27, [PDF_DESPRENDIBLES.md §3](./PDF_DESPRENDIBLES.md)) | `tenants.logo_url`, `razon_social ?: nombre` |
| Banda | `REM-2026-005 · FINALIZADO` · fecha del viaje | `remision`, `estado`, `fecha_viaje` |
| Información del transporte | Fecha del viaje ("viernes, 06 de marzo de 2026"), Número remisión, Placa, Conductor, Transportador, Extractora destino (+ ubicación), Hora de salida ("05:45 a. m."), Estado, Observaciones (si hay) | snapshots del viaje, `empresa.razon_social`, `extractora.razon_social/ubicacion` |
| Carga del viaje | **Solo el total de gajos del viaje** (decisión del usuario 2026-09-28: el PDF no imprime el detalle por lote, sublote y colaborador ni el peso por lote; ese detalle sigue en el JSON `detalles[]` y `totales` de §14.3 para el front) | gajos = Σ `gajos_en_viaje ?? gajos_reconteo ?? gajos_reportados` de los detalles activos (§6.1), o `cantidad_gajos_total` si el viaje no tiene detalles (paga por jornal) |
| Recepción en extractora | N.º remisión extractora, fecha y hora de llegada, peso en báscula, calificación (5 porcentajes), observaciones de la extractora; celdas sin dato con "—" | columnas del formulario de extractora |
| Pie | finca · NIT · generado el · Página n de N | |

Sin firmas (como el mock del front).

### 14.3 JSON `GET /viajes/{id}/desprendible`

```json
{
  "data": {
    "id": 45,
    "remision": "REM-2026-005",
    "estado": "FINALIZADO",
    "estado_label": "Finalizado",
    "fecha_viaje": "2026-03-06",
    "hora_salida": "05:45",
    "placa_vehiculo": "JKL-654",
    "nombre_conductor": "Roberto Sánchez",
    "transportador": "Transportes del Valle",
    "extractora": { "razon_social": "Extractora San Miguel", "ubicacion": "Km 12 vía Candelaria" },
    "observaciones": null,
    "es_homogeneo": false,
    "detalles": [
      { "lote": "Lote 1 – Norte", "sublote": "Sublote A", "colaboradores": ["Carlos Martínez", "Ana Gómez"], "gajos": 450, "peso_kg": "6499.9800", "promedio_aplicado": "14.4444" },
      { "lote": "Lote 2 – Sur",   "sublote": "Sublote A", "colaboradores": [],                              "gajos": 400, "peso_kg": "6000.0000", "promedio_aplicado": "15.0000" }
    ],
    "sin_detalles": false,
    "totales": { "gajos": 850, "peso_kg": "12500.0000", "peso_origen": "BASCULA", "suma_lotes_kg": "12499.9800" },
    "recepcion": {
      "numero_remision_extractora": "EX-9981",
      "fecha_llegada": "2026-03-06",
      "hora_llegada": "11:00",
      "peso_viaje": "12500.0000",
      "calificacion": { "fruto_verde": "2.00", "sobre_maduro": "1.50", "podrido": "0.00", "pedunculo_largo": "0.50", "mal_formado": "0.00" },
      "observaciones_extractora": null
    },
    "finalizado_at": "2026-03-06T16:05:00-05:00",
    "generado_el": "2026-09-26",
    "filename": "remision_REM-2026-005_2026-03-06.pdf"
  }
}
```

`peso_origen` es `BASCULA`, `SUMA_LOTES` o `null` (viaje sin peso ni detalles). `recepcion` viene siempre; los campos que la extractora no reportó llegan en `null`. Los kg van con 4 decimales como en el resto del módulo.

### 14.4 WhatsApp desde el front

```javascript
const { data } = await api.post(`/viajes/${id}/desprendible/whatsapp`);
window.open('https://wa.me/?text=' + encodeURIComponent(data.data.url));
```

El enlace caduca a los 7 días (`expires_at`); vencido o alterado responde 403 `ENLACE_INVALIDO_O_VENCIDO`. Quien tenga el enlace durante su vigencia puede abrirlo (mismo criterio que el comprobante de la liquidación final).

### 14.5 Modelos y servicios

- `App\Services\Viajes\ViajeDesprendibleService` — `data()`, `pdf()`, `enlace()`, `filename()`; implementa `App\Contracts\Pdf\DesprendiblePublico` (registrado como `viaje` en `App\Services\Pdf\DesprendiblesPublicos`).
- `App\Models\RegistroCosecha::nombresCuadrilla()` — regla de `colaboradores[]`, compartida con §5.3 y `GET /viajes/{id}` (la carga de relaciones sale de `cargaCuadrillaConNombres()`).
- `App\Http\Controllers\Api\ViajeDesprendibleController` — `show`, `pdf`, `whatsapp`.
- `App\Http\Controllers\Api\Publico\DesprendiblePublicoController` — ruta pública genérica.
- Vista: `resources/views/pdf/viajes/remision.blade.php` sobre `pdf.layouts.desprendible`.
- Tests: `tests/Feature/Api/Viajes/ViajeDesprendibleTest.php` (con BD) y los de la base en `tests/Unit/Support/Pdf`, `tests/Unit/Services/Pdf`, `tests/Feature/Pdf`, `tests/Feature/Api/Publico`.

### 14.6 🆕 Remisión de salida — `GET /viajes/{id}/remision[/pdf]` · `POST …/remision/whatsapp` (2026-10-28)

El documento **sencillo que acompaña al camión** desde que el viaje se crea (botón de descarga de la fila `CREADO` en el listado de viajes): solo la información del transporte y las firmas del representante de la finca y del conductor. Hasta el 2026-10-28 lo armaba el front; ahora sale del backend sobre el layout común con el **membrete y el logo de la empresa** y el formato nuevo ([PDF_DESPRENDIBLES.md](./PDF_DESPRENDIBLES.md)). Mismo título ("Remisión de fruta al transporte") que el desprendible de §14, pero **sin** la carga por lote ni la recepción en la extractora, y **disponible en cualquier estado** (`CREADO`, `EN_VALIDACION`, `FINALIZADO`): imprime lo que se sabe al salir, con "Pendiente" en el peso mientras la extractora no lo reporte. Un viaje anulado (`estado_activo = false`) responde 404 `VIAJE_NOT_FOUND`.

| Método | URL | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/viajes/{id}/remision` | `viajes.ver` | JSON con la misma estructura que el PDF. |
| `GET` | `/viajes/{id}/remision/pdf` | `viajes.ver` | PDF `attachment`. Con `?inline=1` responde `inline` (imprimir). Archivo: `remision_salida_{remision}_{fecha_viaje}.pdf`. |
| `POST` | `/viajes/{id}/remision/whatsapp` | `viajes.ver` | `{ url, filename, expires_at }`: **solo la URL firmada** (7 días), como en §14.4. |
| `GET` | `v1/public/desprendibles/remision/{id}.pdf` | ninguno | Destino del enlace: `signed` + `throttle:30,1`, sin `Authorization` ni `X-Tenant-Id`. PDF inline. 403 `DOCUMENTO_NO_DISPONIBLE` si el viaje se anuló o se borró. |

```json
{
  "data": {
    "id": 2, "titulo": "Remisión de fruta al transporte",
    "remision": "REM-2026-002", "estado": "CREADO", "estado_label": "Creado",
    "fecha_viaje": "2026-03-08", "hora_salida": "07:30",
    "placa_vehiculo": "XYZ-789", "nombre_conductor": "Juan Pérez", "transportador": "Transportes Rápidos",
    "extractora": { "razon_social": "Extractora Santa Rosa", "ubicacion": null },
    "lotes": ["Lote 3 - Este"], "lotes_texto": "Lote 3 - Este",
    "gajos_estimados": 600, "peso_estimado_kg": null,
    "observaciones": null,
    "generado_el": "2026-10-28", "filename": "remision_salida_REM-2026-002_2026-03-08.pdf"
  }
}
```

- `lotes[]`: nombres únicos de los lotes de las cosechas enlazadas, en orden de los detalles activos; `[]` y `lotes_texto = null` en un viaje sin cosechas.
- `gajos_estimados`: misma regla de §6.1 y del desprendible (`gajos_en_viaje ?? gajos_reconteo ?? gajos_reportados` por detalle; `cantidad_gajos_total` si el viaje no tiene detalles). En `CREADO` suele ser lo reportado en la planilla.
- `peso_estimado_kg`: `peso_viaje` con 4 decimales cuando la extractora ya lo reportó; `null` (el PDF imprime "Pendiente") si no.

**Contenido del PDF:** membrete (logo o nombre de la finca, título, `remision`, "Generado: fecha"); banda `REM-2026-002 · CREADO` con la fecha del viaje; **Información del transporte** (Fecha del viaje con el día de la semana, Número remisión, Placa del vehículo, Conductor, Transportador, Extractora destino con su ubicación, Hora de salida, Lotes, Gajos estimados, Peso estimado o "Pendiente", Estado, Observaciones si las hay); cajas de firma **Representante de la finca** (con el nombre de la finca sobre "Nombre y CC") y **Conductor** (con su nombre); leyenda "Este documento es válido como remisión de fruta. Conserve una copia para su archivo."; pie con finca · NIT · generado el · Página n de N.

Servicio `App\Services\Viajes\ViajeRemisionService` (`data()`, `pdf()`, `enlace()`, `filename()`; `DesprendiblePublico` registrado como `remision`), controller `App\Http\Controllers\Api\ViajeRemisionController`, vista `resources/views/pdf/viajes/remision_salida.blade.php`. Tests: `tests/Feature/Pdf/RemisionSalidaPdfTest.php` (sin BD) y `tests/Feature/Api/Viajes/ViajeRemisionTest.php` (con BD, CI).

---

## 15. 🆕 Importación masiva de viajes históricos (`viajes/importar/*`, PR-V1, 2026-10-14)

> Botón **"Importar histórico"** del módulo Viajes: el cliente trae su historial de despachos de fruta (fecha, camión, extractora, peso de báscula, tiquete y qué cosechas iban en el camión) de antes de usar el sistema y lo carga por archivo. Segundo de los tres cargues (operaciones → **viajes** → pagos). Mismo flujo de la importación de operaciones ([API_OPERACIONES.md §13](./API_OPERACIONES.md)): **plantilla → validar (dry run) → importar (todo o nada)**. **Formato del archivo, columna por columna, alias, reglas y errores comunes: [ESTRUCTURA_EXCEL_VIAJES.md](./ESTRUCTURA_EXCEL_VIAJES.md).** Diseño, decisiones e impacto proceso por proceso: [PLAN_IMPORTACION_VIAJES.md](./PLAN_IMPORTACION_VIAJES.md).

Un **archivo plano**: una fila = una cosecha transportada; las filas con la misma `remision` son un viaje (las columnas del viaje pueden ir solo en la primera fila del grupo). Cada grupo se convierte en **el mismo viaje que dejaría el flujo manual** (crear → enlazar cosechas → reconteo → finalizar): `ViajeCalculationService` (`resincronizarGajosReconteo`, `recalcularHomogeneidad`, `refrescarCantidadGajosTotal`, `calcularAlFinalizar`), la regla de gajos de `addDetalle` (`App\Services\Viajes\Reglas\ReglaGajosEnViaje`) y las mismas guardas. La importación **no** crea transportadores, extractoras ni cosechas; **no** genera remisiones `REM-` ni usa rangos; **no** toca viajes existentes ni nóminas. La cosecha se pide **siempre** (columna `cosecha`: etiqueta de la lista "Cosechas por despachar" ordenada por fecha de planilla, id o referencia); el archivo no lleva lote, sublote ni fecha de planilla. Un viaje sin cosechas es una sola fila con `gajos_total` (puede ser 0): sirve para la finca que paga por jornal y 🆕 (2026-11-10) para el **viaje del que solo se tiene la cabecera**, que se importa con `estado_final = CREADO`, queda en CREADO con su remisión y `origen = IMPORTACION`, y al que después se le montan las cosechas desde el wizard normal (§5.2–§5.4: el selector de planillas no tiene ventana de fechas y `addDetalle` solo exige `fecha_viaje ≥` planilla).

| Método | URL | Permiso | Qué hace |
|---|---|---|---|
| `GET` | `viajes/importar/plantilla?formato=xlsx\|csv` | `viajes.importar` o `viajes.ver` | Descarga `plantilla_viajes.xlsx` **generada por tenant**: hoja **Viajes** (20 cabeceras, formatos, ejemplo; `remision`, `remision_extractora` y `cosecha` como texto), hoja **Catálogos** (Transportadores `{id} · {PLACA} · {empresa}` con placa, conductor, empresa y estado: el conductor va en su columna, no en la etiqueta, y las etiquetas anteriores con conductor siguen valiendo; la empresa transportadora del viaje sale de la ficha del camión, como en `POST /viajes`, y no se escribe en el archivo; Extractoras `{id} · {razón social}` con NIT; **Cosechas por despachar** `{id} · {fecha} › {lote} › {sublote} · {gajos} gajos ({pendientes} pendientes) · {colaboradores}`: planillas APROBADAS con gajos pendientes de enviar, la misma lista de la pantalla "Agregar cosecha" (§5.3), ordenadas por fecha de planilla, lote y sublote, con reportados, pendientes, cuadrilla y referencia) y **listas desplegables** en `placa`, `extractora` y `cosecha`; o `.csv` (solo datos, UTF-8 BOM, `sep=;`). `formato` inválido → 422. |
| `POST` | `viajes/importar/validar` | `viajes.importar` | Multipart `archivo` (xlsx, xls, csv, txt; ≤ 10 MB, ≤ 5.000 filas) + `estado_final` (`FINALIZADO` default \| `CREADO`). **Dry run**: 200 con la tabla por viaje y por fila (OK / ERROR, errores y advertencias), el promedio previsto, el reconteo que quedaría y las advertencias globales (la guarda de nómina como aviso). No persiste, no guarda el archivo, no audita. |
| `POST` | `viajes/importar` | `viajes.importar` | Mismo multipart + `forzar` (bool, default `false`). Repite el análisis **dentro de la transacción** (advisory lock por tenant, clave 61000), bloquea las nóminas que cubren las fechas (`FOR UPDATE`) y crea los viajes en orden cronológico. **Todo o nada**: 422 `VIAJES_ARCHIVO_CON_ERRORES {data}` si alguna fila o viaje falla; **409 `NOMINA_ABIERTA_EN_RANGO {nominas[], fechas[], viajes[], data}`** si una nómina ABIERTA sin liquidar cubre la fecha de un viaje o de alguna cosecha que transporta, salvo `forzar` (en los dos `estado_final`: en CREADO el cargue también escribe `gajos_reconteo`, que la nómina lee); con `forzar`, la validación de cosecha de esas nóminas queda sin confirmar (`VALIDACION_COSECHA_REINICIADA`). 201 con la misma tabla más ids. Archivo conservado en `storage/app/private/tenants/{t}/importaciones/viajes/` solo si se importó; auditoría `IMPORTAR_VIAJES` (módulo `VIAJES`). |

**`estado_final` (decisión 5):** `FINALIZADO` deja el viaje cerrado como `POST viajes/{id}/finalizar`: `origen = IMPORTACION`, `validacion_at = finalizado_at = ahora`, todos los detalles con `reconteo_aprobado = true` (`_at` / `_por` de quien importa; una fila con `gajos` vacío se guarda con `gajos_en_viaje = gajos_reportados`, aviso `GAJOS_NO_ESPECIFICADOS {gajos_asumidos}`: en un histórico nadie va a recontar), `gajos_reconteo = Σ gajos_en_viaje` por cosecha, homogéneo con peso > 0 → `promedio_lote` del lote (`fecha = fecha_viaje`), `promedio_kg_gajo` y `promedio_aplicado`; mixto → cada cosecha congela el promedio vigente de su lote y año (`SIN_PROMEDIO_PARA_LOTE` si no hay); peso 0, Σ gajos 0 o sin cosechas cierran sin promedio (`VIAJE_SIN_PROMEDIO {motivo}`); `peso_calculado_empleado` recalculado (no en cosechas con `peso_confirmado`). Exige `peso_viaje` cuando el viaje lleva cosechas (`VIAJE_INCOMPLETO`). `CREADO`: detalles sin aprobar, sin cálculo ni promedios, el usuario cierra en pantalla (`ESTADO_FINAL_CREADO`); el reconteo sí se escribe, y una fila con `gajos` vacío queda como detalle "toda la cosecha" sin `gajos_en_viaje`, para contarlo y aprobarlo en pantalla. Un viaje sin cosechas en `CREADO` (`gajos_total`, normalmente 0) queda con `cantidad_gajos_total = gajos_total`, `validacion_at` y `finalizado_at` en NULL, sin tocar ninguna cosecha ni nómina; al enlazarle cosechas en pantalla el total se recalcula desde los detalles.

**Fila de ejemplo de la plantilla (2026-11-10):** la fila 2 de la hoja Viajes se arma con el primer transportador, la primera extractora y la **primera cosecha de "Cosechas por despachar"** (la más antigua con pendientes), y `gajos` trae los **pendientes de esa cosecha** (antes 120 fijo: contra una cosecha con 1 pendiente daba `GAJOS_INSUFICIENTES` a quien la reutilizaba). Hay que borrarla antes de importar; la instrucción 1 de la hoja Instrucciones y `observaciones` lo dicen.

**Reglas de cada viaje:** `remision` obligatoria ≤ 30, no `REM-AAAA-NNN` (`REMISION_PATRON_SISTEMA`), no existente (`REMISION_DUPLICADA {viaje_id, origen, estado}`; otra caja → aviso `REMISION_SIMILAR`; prefijo de rango activo → aviso `REMISION_COINCIDE_CON_RANGO {rango_id, prefijo}`); `fecha_viaje` pasada o de hoy; `placa` → transportador por placa compacta, etiqueta, id o nombre (`PLACA_REQUERIDA`, `TRANSPORTADOR_NO_ENCONTRADO`, `PLACA_AMBIGUA`, `TRANSPORTADOR_AMBIGUO`; aviso `TRANSPORTADOR_INACTIVO`); `conductor` opcional reemplaza el snapshot (aviso `CONDUCTOR_DIFIERE_DEL_TRANSPORTADOR`); `extractora` por NIT, etiqueta, id o nombre (`EXTRACTORA_REQUERIDA`, `EXTRACTORA_NO_ENCONTRADA`, `EXTRACTORA_AMBIGUA`; aviso `EXTRACTORA_INACTIVA`); `peso_viaje` ≥ 0 a 2 decimales; porcentajes 0–100; textos (`TEXTO_INVALIDO {columna, maximo}`); columnas del viaje coherentes en el grupo (`VIAJE_INCONSISTENTE_EN_EL_ARCHIVO {columna, valores[], filas[]}`); `gajos_total` solo sin cosechas (`CAMPO_NO_APLICA`). **Cada fila:** `cosecha` (`COSECHA_REQUERIDA`, `FILA_SIN_COSECHA_EN_VIAJE_CON_COSECHAS`, `COSECHA_NO_ENCONTRADA`, `COSECHA_AMBIGUA {candidatos[]}`, `COSECHA_ID_INVALIDO`), planilla APROBADA (`OPERACION_NO_APROBADA`), `fecha_viaje ≥` planilla (`FECHA_VIAJE_ANTERIOR_A_COSECHA`), una vez por viaje (`COSECHA_REPETIDA_EN_VIAJE`), y la **regla de gajos de `addDetalle`** evaluada en orden cronológico contra los detalles de la base y de las filas previas del archivo (`COSECHA_YA_ASIGNADA`, `GAJOS_EN_VIAJE_REQUERIDO_PARA_SPLIT`, `GAJOS_INSUFICIENTES {gajos_restantes, tolerancia_sobreconteo, maximo_permitido}`; avisos `GAJOS_NO_ESPECIFICADOS` (en FINALIZADO trae `gajos_asumidos`), `RECONTEO_SUPERA_PLANILLA`, `SOBRECONTEO_TOLERADO {exceso, nuevo_total}`, `COSECHA_YA_EN_OTROS_VIAJES {viajes[]}`, `RECONTEO_DIFIERE_DE_PLANILLA {cosecha_id, gajos_reportados, reconteo_resultante, diferencia}`, `COSECHA_CON_PESO_CONFIRMADO`). **Idempotencia:** `sync_uuid = uuid5(tenant | V | REMISIÓN)`; un viaje ya importado se omite con sus filas (`YA_CARGADO {viaje_id, remision, estado}`, `omitida: true`) aunque el contenido cambie: se corrige en pantalla (§5.10 reabrir).

**Advertencias de viaje:** las anteriores más `NOMBRE_DIFIERE_DEL_CATALOGO`, `LLEGADA_ANTERIOR_A_SALIDA`, `VIAJE_SIN_PROMEDIO {motivo: MIXTO | PESO_CERO | SIN_GAJOS_EFECTIVOS | SIN_COSECHAS, lotes[]}`, `SIN_PROMEDIO_PARA_LOTE {lote_id, anio}`, `PROMEDIO_FUERA_DE_RANGO {lote_id, promedio, minimo: 3, maximo: 60}`, `NOMINA_ABIERTA_EN_FECHA {nominas[], fechas[]}`, `NOMINA_LIQUIDADA_EN_FECHA {nominas[], fechas[]}`, `ESTADO_FINAL_CREADO`. **Globales (`data.advertencias[]`):** `NOMINA_ABIERTA_EN_RANGO {nominas[], fechas[], viajes[]}` (en `importar`, el 409 salvo `forzar`), `NOMINA_LIQUIDADA_EN_RANGO {nominas[], fechas[], viajes[]}`, `NOMINA_ABIERTA_PROXIMA {nominas[], dias: 21}` (una nómina abierta empieza dentro de los 21 días siguientes a alguna fecha: la ventana de los dominicales), `VIAJES_YA_CARGADOS {cantidad, remisiones[]}`, `VIAJES_SIN_COSECHAS`, `VIAJES_SIN_PROMEDIO`, `COSECHAS_EN_MAS_DE_UN_VIAJE {cosechas[{cosecha_id, remisiones[]}]}` y, solo en el 201 con `forzar`, `VALIDACION_COSECHA_REINICIADA {nominas[]}`.

**Respuesta de `validar` (200) y de `importar` (201):**

```json
{
  "data": {
    "tipo": "VIAJES", "estado_final": "FINALIZADO",
    "archivo": { "nombre": "viajes marzo 2025.xlsx", "formato": "XLSX", "separador": null, "codificacion": null, "filas_leidas": 4, "cabeceras_ignoradas": ["Chofer"] },
    "resumen": {
      "filas": 4, "validas": 4, "con_error": 0,
      "viajes": { "total": 3, "nuevos": 3, "ya_cargados": 0, "con_error": 0, "con_cosechas": 2, "sin_cosechas": 1, "homogeneos": 2, "sin_promedio": 1 },
      "detalles": 3, "cosechas": 3, "peso_total": "28700.50", "gajos_total": 1050, "promedios_lote": 2, "transportadores": 2, "extractoras": 2, "advertencias": 3
    },
    "viajes": [
      {
        "remision": "V-0458", "filas": [2, 3], "estado": "OK", "nuevo": true, "omitido": false,
        "fecha_viaje": "2025-03-05", "hora_salida": "05:45",
        "transportador": { "id": 12, "placa": "ABC-123", "nombre": "Carlos Rodríguez", "empresa": { "id": 4, "razon_social": "Transportes del Llano" }, "estado": true, "resuelto_por": "ID" },
        "conductor": "Carlos Rodríguez", "conductor_archivo": null,
        "extractora": { "id": 3, "razon_social": "Extractora San Miguel", "nit": "900.111.222-1", "estado": true, "resuelto_por": "NIT" },
        "peso_viaje": "12500.50",
        "extractora_datos": { "numero_remision_extractora": "0042", "fecha_llegada": null, "hora_llegada": null, "fruto_verde": null, "sobre_maduro": null, "podrido": null, "pedunculo_largo": null, "mal_formado": null, "observaciones_extractora": null },
        "observaciones": null, "estado_final": "FINALIZADO",
        "calculo": { "es_homogeneo": true, "lotes": [1], "cantidad_gajos_total": 200, "detalles": 2, "promedio_previsto": [{ "lote_id": 1, "lote": "Lote 1", "gajos": 200, "promedio_kg_gajo": "62.5025" }] },
        "nomina": { "fechas": ["2025-03-04", "2025-03-05"], "abiertas": [], "liquidadas": [] },
        "errores": [],
        "advertencias": [{ "code": "PROMEDIO_FUERA_DE_RANGO", "mensaje": "El promedio previsto del lote \"Lote 1\" es 62,5025 kg/gajo (rango esperado 3–60): revise si el peso está en toneladas o si los gajos son correctos.", "lote_id": 1, "promedio": "62.5025", "minimo": 3, "maximo": 60 }]
      }
    ],
    "filas": [
      {
        "fila": 2, "estado": "OK", "remision": "V-0458", "viaje_indice": 0,
        "cosecha": { "id": 142, "resuelta_por": "LISTA", "etiqueta": "142 · 2025-03-04 › Lote 1 › Lote 1.1 · 120 gajos (120 pendientes) · Juan Pérez, Ana López", "referencia": "TQ-00912", "operacion": { "id": 54, "fecha": "2025-03-04", "estado": "APROBADA" }, "lote": { "id": 1, "nombre": "Lote 1" }, "sublote": { "id": 3, "nombre": "Lote 1.1" }, "gajos_reportados": 120, "gajos_reconteo_actual": null, "peso_confirmado": "1800.50", "colaboradores": ["Juan Pérez", "Ana López"] },
        "cosecha_celda": "142 · 2025-03-04 › Lote 1 › Lote 1.1 · 120 gajos (120 pendientes) · Juan Pérez, Ana López",
        "gajos_en_viaje": 120,
        "gajos_asumidos": false,
        "reconteo": { "gajos_ya_asignados": 0, "gajos_restantes": null, "exceso": 0, "nuevo_total": 120, "reconteo_aprobado": true },
        "omitida": false,
        "errores": [],
        "advertencias": [{ "code": "COSECHA_CON_PESO_CONFIRMADO", "mensaje": "La cosecha #142 tiene peso confirmado (1.800,50 kg): la báscula del viaje no reparte peso a su cuadrilla.", "cosecha_id": 142, "peso_confirmado": "1800.50" }]
      }
    ],
    "advertencias": [{ "code": "VIAJES_SIN_COSECHAS", "mensaje": "1 viaje(s) sin cosechas (V-0460): cierran sin promedio ni aporte a las cuadrillas.", "cantidad": 1, "remisiones": ["V-0460"] }]
  }
}
```

Los errores de viaje se repiten en cada una de sus filas con `ambito: "VIAJE"`; `resumen.con_error` cuenta filas con error propio o de su viaje y `viajes[].estado` es `ERROR` si el viaje o alguna de sus filas falla. `cosecha.resuelta_por` es `LISTA` (etiqueta con id), `ID` o `REFERENCIA`; `transportador.resuelto_por` `PLACA` | `ID` | `NOMBRE`; `extractora.resuelto_por` `NIT` | `ID` | `NOMBRE`. Con `estado_final = CREADO`: `calculo.promedio_previsto: null`, `reconteo.reconteo_aprobado: false`. `filas[].gajos_asumidos` es `true` cuando la fila venía con `gajos` vacío y FINALIZADO asumió los reportados en planilla: `gajos_en_viaje` ya trae ese número y `reconteo.reconteo_aprobado` es `true`.

Solo en el **201**: `viajes[].viaje_id`, `viajes[].estado_viaje`, `viajes[].enlaces.detalle = "viajes/{id}"`, `viajes[].calculo.promedio_generado[{lote_id, promedio, fecha}]` (y `es_homogeneo` / `cantidad_gajos_total` reales), `filas[].detalle_id`, `filas[].promedio_aplicado`, `filas[].omitida`, `resumen.insertados {viajes, detalles}`, `resumen.omitidos_ya_cargados`, `resumen.promedios_lote` (creados) y `cargue {archivo, nombre_original, cargado_por, cargado_at, estado_final, forzado, filas, viajes_insertados, detalles_insertados, viajes_omitidos, promedios_lote_creados, validaciones_reiniciadas[]}`; `message` resume el cargue y `advertencias` (raíz) repite `data.advertencias`. En el **422** `VIAJES_ARCHIVO_CON_ERRORES` y en el **409** `NOMINA_ABIERTA_EN_RANGO`, `data` es exactamente la tabla de `validar`.

**Guía de pantalla:** "Descargar plantilla" (xlsx y csv) → selector de archivo y de `estado_final` → `validar` → tabla por viaje (remisión, fecha, placa, extractora, peso, cosechas, promedio previsto, estado OK / ERROR, errores y advertencias desplegables) con sus filas (cosecha resuelta con planilla, lote, sublote y cuadrilla, gajos, reconteo) → banner con las advertencias globales → "Importar" habilitado solo con `resumen.con_error = 0`. Si `validar` trae `NOMINA_ABIERTA_EN_RANGO`, explicar que la nómina en curso cubre esas fechas y ofrecer "Forzar" según el permiso (importar en CREADO **no** evita la guarda: el reconteo también entra a la nómina). Al 201, lista de viajes con enlace al detalle. 🆕 **2026-11-10:** el paso "Decide cómo quedan los viajes" debe decir, en la tarjeta "En reconteo", que es también la opción para viajes **solo con cabecera** (`cosecha` vacía, `gajos_total` 0) a los que se les montarán las cosechas después; y la lista de reglas del paso 1 debe advertir que la fila de ejemplo trae una cosecha real y se borra completa. Detalle en [ENTREGA_FRONT_IMPORTACION_VIAJES.md](./ENTREGA_FRONT_IMPORTACION_VIAJES.md). **Orden para el cliente:** primero las operaciones del mes (las cosechas deben estar en planillas APROBADAS), luego los viajes; validar siempre y empezar por un mes. **Corregir un viaje importado:** igual que uno manual (`POST viajes/{id}/reabrir`, editar, finalizar); resubir el archivo no lo corrige (`YA_CARGADO`).

**Modelos y servicios:** `App\Services\Viajes\Importacion\{LectorArchivoViajes, ReglaRemision, ResolucionTransportador, ResolucionExtractora, ResolucionCosecha, AgrupadorViajes, CatalogosViajes, CatalogosPlantillaViajes, PlantillaViajes, ContextoViajes, AnalizadorViajes, PersistenciaViajes, ImportarViajesService}`; `App\Services\Viajes\Reglas\ReglaGajosEnViaje`; `ViajeCalculationService::recalcularHomogeneidad()` / `refrescarCantidadGajosTotal()` (extraídos del controller; `AjusteGajosService` también delega); `ClaveIdempotencia::viaje()`; `Viaje::origen` + `scopeDeOrigen` (migración `2026_10_14_000001`); `App\Http\Controllers\Api\Viajes\ImportarViajesController`; `App\Http\Requests\Viaje\ImportarViajesRequest`; seeder `AddViajesImportarPermissionSeeder`. Tests: `tests/Unit/Services/Viajes/**` (puros), `tests/Feature/Api/Viajes/Importacion/ImportarViajesApiTest.php` y `tests/Feature/Services/ViajeCalculationHelpersTest.php` (con BD, CI).
