# API Préstamos — Módulo de Pagos/Nómina

Gestión de préstamos y adelantos otorgados **exclusivamente a colaboradores internos** (Empleados). Los operarios de terceros no pueden recibir préstamos a través de este módulo.

Los préstamos se descuentan durante la liquidación de nómina según la **frecuencia del préstamo**:
- **QUINCENAL**: descuento quincena a quincena; el liquidador decide en cada quincena si aplica o no la cuota.
- **MENSUAL**: descuento mes a mes; el liquidador decide en cada mes si aplica o no la cuota.

🆕 **2026-12-07 — la frecuencia es de cada préstamo** y se envía en el body (`frecuencia`). Qué puede ofrecer el formulario depende de cómo paga la nómina el tenant (`tipo_pago_nomina`): un tenant **QUINCENAL** admite préstamos quincenales **y** mensuales; uno **MENSUAL**, solo mensuales. Si `frecuencia` no se envía, se usa la del tenant (comportamiento anterior). En un tenant quincenal, la cuota de un préstamo mensual se descuenta en la **2ª quincena** de cada mes. El frontend obtiene todo lo del formulario (frecuencias permitidas, por defecto y etiquetas de quincena) desde `GET /prestamos/opciones` ([§9](#9-opciones-del-formulario-frecuencia)).

Después de crearlo, un préstamo puede llevar **un documento soporte** (pagaré, autorización de descuento por nómina, comprobante del desembolso) con su propia observación: ver [§11](#11-documento-soporte-del-préstamo). El listado y el detalle lo devuelven en el bloque `documento`.

El **comprobante de préstamo / adelanto** que firma el colaborador (PDF con el membrete de la empresa, antes armado por el front) sale del backend desde el 2026-10-27: ver [§12](#12-comprobante-de-préstamo--adelanto-pdf).

El **editor de liquidación aplica por defecto la cuota del período y las atrasadas** desde el 2026-11-19 (el liquidador quita las que no corresponden). El preview trae `atrasada` y `aplicar_por_defecto` por cuota y, en una fila ya liquidada, vuelve a proponer lo que esa fila aplicó: ver [§7.1](#71-preview-muestra-cuotas-pendientes) y la guía para el front [ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md](./ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md).

Un colaborador con **dos o más préstamos a la vez** puede descontarlos **uno después del otro** (primero el más antiguo) en vez de todos en la misma nómina, desde el 2026-12-07: ver [§13](#13-descuento-de-préstamos-simultáneos-simultaneo--secuencial). Se configura por colaborador desde la pantalla de préstamos y solo se ofrece cuando tiene préstamos simultáneos.

**Base URL:** `/api/v1/tenant/`

---

## 0. Tabla de errores específicos

| Código | HTTP | Cuándo |
|--------|------|--------|
| `PRESTAMO_NO_EDITABLE` | 422 | Intento de cambiar `valor_total`, `num_cuotas`, `frecuencia` o fechas de inicio con cuotas ya aplicadas **sin** `plan_pendiente` (con él se reprograma, §5.1) |
| `PRESTAMO_VALOR_MENOR_QUE_ABONADO` | 422 | Reprogramación (§5.1) con un `valor_total` menor o igual a lo ya abonado; trae `abonado` y `recibido` |
| `PRESTAMO_FRECUENCIA_NO_PERMITIDA` | 422 | `frecuencia` que el tenant no admite (QUINCENAL en un tenant MENSUAL); trae `permitidas` y `recibida` |
| `PRESTAMO_NO_VIGENTE` | 422 | Abono directo (una cuota o `saldar`), deducción en nómina o reprogramación (§5.1) sobre un préstamo CANCELADO o PAGADO |
| `PRESTAMO_SIN_CUOTAS_PENDIENTES` | 422 | Todas las cuotas del préstamo ya fueron aplicadas (abono directo, o `saldar` en nómina) |
| `PRESTAMO_CUOTA_NO_PENDIENTE` | 422 | `prestamo_cuota_id` en la liquidación referencia una cuota que ya fue APLICADA |
| `CUOTA_YA_APLICADA` | 409 | Carrera: la cuota estaba PENDIENTE cuando se leyó y otra operación (otra nómina, un abono directo o una reprogramación) la cambió antes de aplicarla. No se guarda nada; trae `prestamo_cuota_id` y `prestamo_id`. Recargar y repetir |
| `PRESTAMO_NO_VIGENTE` | 409 | Carrera: el préstamo se pagó o canceló mientras se aplicaba una cuota (abono directo de una cuota o deducción en nómina). Trae `prestamo_id` y `estado` |
| `PRESTAMO_CUOTA_EMPLEADO_MISMATCH` | 422 | La cuota referenciada no existe en el tenant o no pertenece al colaborador que se está liquidando |
| `PRESTAMO_EMPLEADO_MISMATCH` | 422 | `prestamo_id` + `saldar` en la liquidación sobre un préstamo que no existe en el tenant o no es del colaborador que se liquida |
| `PRESTAMO_VALOR_NO_COINCIDE` | 422 | El `valor` de la deducción no es el `monto` de la cuota (una cuota) ni la suma de las pendientes (`saldar`); trae `esperado` y `recibido` |
| `PRESTAMOS_NO_SIMULTANEOS` | 422 | Activar el descuento `SECUENCIAL` (§13.2) en un colaborador con menos de dos préstamos VIGENTES; trae `prestamos_vigentes` |
| `PRESTAMO_SOLO_COLABORADORES` | 422 | Intento de crear préstamo para un operario de tercero |
| `PERMISSION_DENIED` | 403 | Sin permiso `nomina.editar` o `nomina.ver` según el endpoint |
| `PRESTAMO_NO_ENCONTRADO` | 404 | El préstamo es de otro tenant (rutas del documento soporte, §11, y del comprobante, §12) |
| `ENLACE_INVALIDO_O_VENCIDO` · `DOCUMENTO_NO_DISPONIBLE` | 403 | Ruta pública del comprobante (§12.4): firma alterada o vencida; préstamo borrado o cancelado |
| `PRESTAMO_SIN_DOCUMENTO` | 404 | `GET`/`DELETE …/documento` sin soporte adjunto, o archivo ausente en disco (§11) |
| `MIME_NOT_PREVIEWABLE` | 415 | `GET …/documento?inline=1` sobre un Word (doc/docx): solo PDF e imágenes se visualizan inline (§11.2) |

---

## 1. Indicadores

`GET /prestamos/indicadores`

**Permiso:** `nomina.ver`

Devuelve las 2 cards superiores de la pantalla "Préstamos".

**Respuesta 200:**
```json
{
  "data": {
    "prestamos_vigentes": 3,
    "saldo_total_pendiente": 2650000
  }
}
```

- `prestamos_vigentes`: count de préstamos con `estado=VIGENTE` del tenant.
- `saldo_total_pendiente`: suma de `saldo_pendiente` de todos los préstamos VIGENTES.

---

## 2. Listado

`GET /prestamos[?empleado_id=N][&estado=VIGENTE|CANCELADO|PAGADO][&anio=YYYY]`

**Permiso:** `nomina.ver`

**Respuesta 200:**
```json
{
  "data": [
    {
      "id": 1,
      "empleado": {
        "id": 5,
        "nombre_completo": "Carlos Rodríguez García",
        "documento": "1098765432",
        "cargo": "Operario de campo"
      },
      "concepto": "Préstamo personal",
      "frecuencia": "QUINCENAL",
      "valor_total": 1500000,
      "saldo_pendiente": 900000,
      "cuota_valor": 150000,
      "cuotas_pagadas": 4,
      "num_cuotas": 10,
      "avance": "4/10",
      "fecha_fin": "2026-09-30",
      "estado": "VIGENTE",
      "inicio_anio": 2026,
      "inicio_mes": 1,
      "inicio_quincena": 1,
      "observaciones": null,
      "documento": null,
      "created_at": "2026-01-05T08:30:00Z"
    }
  ]
}
```

> `frecuencia` es la del préstamo (`QUINCENAL` o `MENSUAL`, columna propia desde 2026-12-07; puede no coincidir con la del tenant). `inicio_quincena` es `null` para préstamos MENSUAL.
>
> 🆕 `descuento`: `{ "modo": "SIMULTANEO", "simultaneos": 2, "orden": 1, "en_espera": false }`: cómo se descuentan los préstamos simultáneos del colaborador y el puesto de este en la cola ([§13.3](#133-bloque-descuento-en-listado-y-detalle)). La opción de configurarlo se muestra cuando `simultaneos >= 2`.
>
> 🆕 `reprogramado_at` (ISO 8601 o `null`): cuándo se reprogramó el saldo por última vez (§5.1). Con valor, `num_cuotas`, `cuota_valor` y `fecha_fin` son los del plan vigente, no los del original.
>
> `fecha_fin` es la fecha de la **última** cuota del calendario (día 15 si es Q1, fin de mes si es Q2 o mensual). Hasta el 2026-12-07 devolvía por error la de la primera cuota.
>
> `documento`: el soporte adjunto (forma en [§11.4](#114-bloque-documento-listado-2-y-detalle-3)) o `null` si no se ha cargado. Se carga en una sola consulta adicional para todo el listado.

**Estados posibles:**
- `VIGENTE` — préstamo activo con cuotas pendientes
- `CANCELADO` — cancelado manualmente (soft-delete); saldo en $0 en la UI
- `PAGADO` — todas las cuotas fueron aplicadas en liquidaciones de nómina

---

## 3. Detalle

`GET /prestamos/{id}`

**Permiso:** `nomina.ver`

Igual al listado pero incluye el calendario completo de cuotas:

```json
{
  "data": {
    "id": 1,
    "empleado": { "..." },
    "concepto": "Préstamo personal",
    "frecuencia": "QUINCENAL",
    "valor_total": 1500000,
    "saldo_pendiente": 900000,
    "cuota_valor": 150000,
    "cuotas_pagadas": 4,
    "num_cuotas": 10,
    "avance": "4/10",
    "fecha_fin": "2026-09-30",
    "estado": "VIGENTE",
    "inicio_anio": 2026,
    "inicio_mes": 1,
    "inicio_quincena": 1,
    "observaciones": null,
    "documento": { "id": 310, "nombre_archivo": "pagare-carlos-rodriguez.pdf", "...": "ver §11.4" },
    "cuotas": [
      {
        "id": 41,
        "numero_cuota": 1,
        "anio": 2026, "mes": 1, "quincena": 1,
        "monto": 150000,
        "estado": "APLICADA",
        "aplicada_at": "2026-01-15T11:32:10Z"
      },
      {
        "id": 45,
        "numero_cuota": 5,
        "anio": 2026, "mes": 3, "quincena": 1,
        "monto": 150000,
        "estado": "PENDIENTE",
        "aplicada_at": null
      }
    ]
  }
}
```

> Para préstamos **MENSUAL**, `quincena` en cada cuota es `null`.

Las cuotas se ordenan por `numero_cuota`. El calendario se genera al crear el préstamo.

🆕 **2026-12-07 — el detalle trae además** lo necesario para el formulario de reprogramación (§5.1):

```json
"plan_pendiente": { "num_cuotas": 6, "inicio_anio": 2026, "inicio_mes": 3, "inicio_quincena": 1, "saldo_pendiente": 900000 },
"editable": { "plan": true, "motivo": null }
```

- `plan_pendiente`: lo que falta por descontar hoy: cuántas cuotas PENDIENTE quedan, el período de la próxima y la suma de sus montos. Mismas claves que el `plan_pendiente` del `PUT`, para prellenar el formulario. `null` si no quedan pendientes.
- `editable.plan`: `true` si el préstamo se puede reprogramar (VIGENTE). Si no, `motivo` = `PRESTAMO_NO_VIGENTE`; `concepto` y `observaciones` se pueden editar siempre.

---

## 4. Crear préstamo

`POST /prestamos`

**Permiso:** `nomina.editar`

```json
{
  "empleado_id": 5,
  "concepto": "Préstamo personal",
  "valor_total": 1500000,
  "num_cuotas": 10,
  "frecuencia": "QUINCENAL",
  "inicio_anio": 2026,
  "inicio_mes": 1,
  "inicio_quincena": 1,
  "observaciones": "Aprobado por gerencia el 2026-01-05"
}
```

**Campos:**
| Campo | Tipo | Req | Descripción |
|-------|------|-----|-------------|
| `empleado_id` | integer | ✅ | ID de un Empleado (colaborador interno) del tenant |
| `concepto` | string(150) | ✅ | Descripción libre: "Préstamo personal", "Adelanto de nómina", etc. |
| `valor_total` | numeric | ✅ | Monto total del préstamo en COP |
| `num_cuotas` | integer 1–120 | ✅ | Número de períodos en que se descuenta |
| `inicio_anio` | integer | ✅ | Año del primer descuento (≥ 2020) |
| `inicio_mes` | integer 1–12 | ✅ | Mes del primer descuento |
| `frecuencia` | `QUINCENAL` \| `MENSUAL` | — | 🆕 Frecuencia de descuento de **este** préstamo. Debe ser una de `frecuencias_permitidas` (§9); si no, 422 `PRESTAMO_FRECUENCIA_NO_PERMITIDA`. Sin ella (o `null`) se usa `tipo_pago_nomina` del tenant. |
| `inicio_quincena` | integer 1 ó 2 | ✅ si el préstamo es QUINCENAL / — si MENSUAL | Primera quincena (1–15) o segunda (16–fin). En un préstamo MENSUAL se ignora y se guarda `null`. |
| `observaciones` | string(500) | — | Notas internas |

> Las frecuencias que se pueden ofrecer y las etiquetas de las quincenas (ej. "1ª quincena (1–15)") salen de `GET /prestamos/opciones` (§9).

**Lógica automática al crear:**
- `cuota_valor = floor(valor_total / num_cuotas)` (última cuota absorbe el residuo)
- Se generan `num_cuotas` filas en `prestamo_cuotas` con estado `PENDIENTE`:
  - **QUINCENAL**: fechas consecutivas por quincena; `quincena` = 1 ó 2
  - **MENSUAL**: fechas consecutivas por mes; `quincena` = `null`
- `saldo_pendiente = valor_total`, `cuotas_pagadas = 0`, `estado = VIGENTE`

**Respuesta 201:**
```json
{
  "message": "Préstamo registrado correctamente",
  "data": { "...mismo shape que listado..." }
}
```

---

## 5. Editar préstamo

`PUT /prestamos/{id}`

**Permiso:** `nomina.editar`

```json
{
  "concepto": "Préstamo personal actualizado",
  "observaciones": "Cambio aprobado"
}
```

**Restricción de los campos sueltos:** si `cuotas_pagadas > 0`, sin `plan_pendiente` solo se permiten cambiar `concepto` y `observaciones`. Cualquier intento de cambiar `valor_total`, `num_cuotas`, `frecuencia`, `inicio_anio`, `inicio_mes` o `inicio_quincena` devuelve **422 `PRESTAMO_NO_EDITABLE`**. Para cambiar el plan de un préstamo que ya tiene descuentos se **reprograma el saldo** con `plan_pendiente` ([§5.1](#51-reprogramar-el-saldo-plan_pendiente)).

🆕 **2026-12-07:** "cambiar" es enviar un valor **distinto** al guardado. Un formulario que reenvía el plan completo sin tocarlo (mismo valor, cuotas, frecuencia e inicio) ya no recibe `PRESTAMO_NO_EDITABLE`, y con `cuotas_pagadas === 0` tampoco regenera el calendario.

Si `cuotas_pagadas === 0`, se permite editar todos los campos: el calendario se regenera borrando las cuotas anteriores y creando nuevas en la **frecuencia del préstamo** (la que venga en `frecuencia`, o la que ya tenía; ya no la del tenant). Pasar de MENSUAL a QUINCENAL exige `inicio_quincena` (422 de validación si falta); pasar a MENSUAL deja `inicio_quincena` en `null`. `frecuencia` se valida igual que al crear (`PRESTAMO_FRECUENCIA_NO_PERMITIDA`), salvo que reenviar la que el préstamo ya tiene siempre es válido.

**Respuesta 200:**
```json
{
  "message": "Préstamo actualizado correctamente",
  "data": { "...mismo shape que listado..." }
}
```

### 5.1 Reprogramar el saldo (`plan_pendiente`)

🆕 2026-12-07 · `PUT /prestamos/{id}` con el objeto `plan_pendiente` · **Permiso:** `nomina.editar`

Permite editar un préstamo **con o sin cuotas aplicadas**: alargar o acortar el plazo, mover el período desde el que se sigue descontando, cambiar la frecuencia o corregir el valor. Las cuotas **APLICADA no se tocan** (ni su monto ni su historial de abono); las **PENDIENTE se borran** y el saldo se reparte en cuotas nuevas.

```json
{
  "valor_total": 1800000,
  "frecuencia": "MENSUAL",
  "plan_pendiente": { "num_cuotas": 6, "inicio_anio": 2027, "inicio_mes": 1, "inicio_quincena": null },
  "simular": false
}
```

| Campo | Tipo | Req | Descripción |
|-------|------|-----|-------------|
| `plan_pendiente.num_cuotas` | integer 1–120 | ✅ | En cuántas cuotas se reparte el **saldo** (no el total del préstamo) |
| `plan_pendiente.inicio_anio` / `inicio_mes` | integer | ✅ | Período de la **primera cuota nueva** |
| `plan_pendiente.inicio_quincena` | 1 ó 2 | ✅ si el préstamo queda QUINCENAL | Se ignora si queda MENSUAL |
| `valor_total` | numeric | — | Nuevo valor del préstamo. Debe ser **mayor a lo abonado** (422 `PRESTAMO_VALOR_MENOR_QUE_ABONADO`, con `abonado` y `recibido`). Sin él se conserva. |
| `frecuencia` | `QUINCENAL` \| `MENSUAL` | — | Frecuencia de las cuotas nuevas; mismas reglas que al crear (§4). Sin ella se conserva. |
| `concepto`, `observaciones` | string | — | Se pueden cambiar en la misma llamada |
| `simular` | boolean | — | `true`: devuelve exactamente el resultado **sin guardar nada** (ni auditoría). Para mostrar "así queda" antes de confirmar. |

Con `plan_pendiente`, los campos sueltos `num_cuotas` e `inicio_*` del body se ignoran.

**Cálculo:**
- `abonado = Σ monto de las cuotas APLICADA`; `saldo = valor_total − abonado`.
- `cuota_valor = floor(saldo / plan_pendiente.num_cuotas)` a centavos; la última cuota nueva absorbe el residuo. Σ de todas las cuotas = `valor_total`.
- Las aplicadas quedan numeradas `1..k` y las nuevas `k+1..`. Si las aplicadas no eran consecutivas (se adelantó alguna desde nómina), se compactan: cambia su `numero_cuota`, no su `id`.
- El préstamo queda con `num_cuotas = aplicadas + nuevas`, el `cuota_valor` nuevo, `saldo_pendiente = saldo` y `reprogramado_at` = ahora. `inicio_anio/mes/quincena` del préstamo **solo cambian si no había cuotas aplicadas**; si las había, siguen siendo el inicio original.
- No se valida que el inicio sea futuro: las cuotas con período ya pasado nacen **atrasadas** y la próxima liquidación las propone todas juntas (§7.1). `reprogramacion.cuotas_que_nacen_atrasadas` dice cuántas son, para avisar antes de confirmar.

**Respuesta 200:** el shape del detalle (§3, con `cuotas[]`, `plan_pendiente` y `editable`) más:

```json
"reprogramacion": {
  "abonado": 450000, "saldo": 1350000,
  "cuotas_aplicadas": 3, "cuotas_nuevas": 6, "cuota_valor": 225000,
  "cuotas_que_nacen_atrasadas": 0,
  "simulado": false
}
```

`message` = `Préstamo reprogramado correctamente`, o `Simulación de la reprogramación: no se guardó ningún cambio` con `simular: true`.

**Errores:** 422 `PRESTAMO_NO_VIGENTE` (PAGADO; un CANCELADO responde 404) · 422 `PRESTAMO_VALOR_MENOR_QUE_ABONADO` · 422 `PRESTAMO_FRECUENCIA_NO_PERMITIDA` · 422 de validación (`plan_pendiente.*`).

**A tener en cuenta en el front:**
- Los `id` de las cuotas pendientes **cambian**. Un editor de liquidación abierto con el preview anterior recibe 422 `PRESTAMO_CUOTA_EMPLEADO_MISMATCH` al liquidar: debe recargar el preview.
- Si después se **re-liquida una nómina** que había aplicado una cuota antes de la reprogramación, esa cuota vuelve a PENDIENTE con su monto original (el préstamo sigue cuadrando: `saldo_pendiente` sube en ese monto) y aparece como cuota del período o atrasada.
- El comprobante (§12) imprime el plan vigente y "Reprogramado el …" junto a la fecha de registro; el JSON trae `reprogramado_el`. El pagaré firmado con el plan original queda como documento soporte (§11).
- Cada reprogramación queda en auditoría (módulo `PRESTAMO`) con el plan y el calendario anteriores.

Servicio `PrestamoService::reprogramar()`, regla pura `ReglaCalendarioPrestamo::reprogramar()`; tests en `tests/Unit/Services/Nomina/Reglas/ReglaCalendarioPrestamoTest.php` y `tests/Feature/Api/Nomina/PrestamoReprogramacionTest.php`.

---

## 6. Cancelar préstamo

`DELETE /prestamos/{id}`

**Permiso:** `nomina.editar`

Cambia `estado = CANCELADO` y aplica soft-delete. Las cuotas que quedaban `PENDIENTE` ya no aparecerán en los previews de liquidación futuros.

**Nota:** no se puede deshacer desde la API (solo desde base de datos). Un préstamo PAGADO no puede cancelarse (devuelve 422).

**Respuesta 200:**
```json
{ "message": "Préstamo cancelado correctamente" }
```

---

## 7. Integración con liquidación de nómina

### 7.1 Preview muestra cuotas pendientes

`GET /nomina-empleado/{id}/preview` (ver [API_NOMINA.md §5.1](./API_NOMINA.md))

Para colaboradores internos (no operarios), el response incluye:

```json
{
  "data": {
    "...campos de preview habituales...",
    "prestamos_pendientes": [
      {
        "prestamo_cuota_id": 45,
        "prestamo_id": 1,
        "concepto": "Préstamo personal",
        "numero_cuota": 5,
        "total_cuotas": 10,
        "anio": 2026, "mes": 3, "quincena": 1,
        "monto": 150000,
        "saldo_restante_prestamo": 900000,
        "atrasada": false,
        "aplicada_en_esta_liquidacion": false,
        "aplicar_por_defecto": true
      }
    ],
    "prestamos_vigentes": [
      {
        "prestamo_id": 1,
        "concepto": "Préstamo personal",
        "valor_total": 1500000,
        "saldo_pendiente": 900000,
        "cuota_valor": 150000,
        "cuotas_pagadas": 4,
        "num_cuotas": 10,
        "cuotas_pendientes": 6,
        "cuotas_atrasadas": 0,
        "proxima_cuota": { "prestamo_cuota_id": 45, "numero_cuota": 5, "anio": 2026, "mes": 3, "quincena": 1, "monto": 150000 },
        "cuotas_aplicadas_en_esta_liquidacion": 0,
        "saldado_en_esta_liquidacion": false
      }
    ],
    "total_prestamos_propuesto": 150000,
    "total_neto_propuesto_con_prestamos": 1850000
  }
}
```

`prestamos_pendientes` lista cuotas con `estado=PENDIENTE` de préstamos VIGENTES cuyo período cae en el de la nómina en curso. 🆕 **2026-12-07:** como la frecuencia del préstamo puede no ser la de la nómina, el emparejamiento es por período y no por igualdad de quincena:

| Nómina | Cuotas "del período" |
|---|---|
| Quincenal **Q1** | Cuotas Q1 del mes |
| Quincenal **Q2** | Cuotas Q2 del mes **y las de préstamos MENSUALES** de ese mes (`quincena: null`) |
| **Mensual** | Todas las del mes: Q1, Q2 y mensuales |

Antes, la cuota de un préstamo mensual nunca era "del período" en una nómina quincenal (solo aparecía como atrasada en la Q1 del mes siguiente), y en una nómina mensual la cuota Q1 de un préstamo quincenal salía como atrasada y la Q2 no salía. Regla pura `App\Services\Nomina\Reglas\ReglaCalendarioPrestamo::rangoNomina()`.

🆕 **2026-11-19:** y también las **atrasadas**: cuotas PENDIENTE con período **anterior** al de la nómina, que quedaron sin descontar en liquidaciones pasadas (`atrasada: true`). Los períodos se comparan en una sola recta (Q1 < Q2 y una cuota MENSUAL vale como la Q2 de su mes, así cuenta como atrasada desde la primera quincena del mes siguiente). Se listan ordenadas por préstamo y `numero_cuota`, antes de la del período, y cada cuota trae su `anio`, `mes` y `quincena` para etiquetarla.

Array vacío si no hay ninguna.

`prestamos_vigentes` lista **todo préstamo VIGENTE** del colaborador, tenga o no cuota en este período, con el `saldo_pendiente` (suma de los montos pendientes) que debe enviarse como `valor` para **saldarlo** (§7.2) y su `proxima_cuota` por si se quiere **adelantar**. Array vacío si no tiene préstamos vigentes.

🆕 **Aplicada por defecto y re-liquidación (2026-11-19).** El editor entra con la cuota **ya aplicada** (restada del neto, botón "Quitar"); la decisión sigue siendo del front, que envía o no la cuota en `liquidar` (§7.2). Para eso el preview trae:

| Campo | Dónde | Significado |
|---|---|---|
| `atrasada` | cada cuota | Su período es anterior al de la nómina: quedó sin descontar. Se propone igual que la del período; el liquidador la quita o la vuelve a poner una por una. |
| `aplicar_por_defecto` | cada cuota | Lo que el editor marca al abrir. Fila PENDIENTE: `true` en toda cuota listada (del período y atrasadas). Fila LIQUIDADO: `true` solo en lo que esa fila aplicó; las que esa liquidación omitió llegan `false` (reabrir no agrega descuentos). |
| `aplicada_en_esta_liquidacion` | cada cuota | La cuota está APLICADA **por esta misma fila**. Solo en filas LIQUIDADO; se lista aunque sea futura (una adelantada). |
| `cuotas_atrasadas` | cada préstamo | Cuántas de sus cuotas pendientes son de períodos anteriores al de la nómina. |
| `cuotas_aplicadas_en_esta_liquidacion` | cada préstamo | Cuántas cuotas del préstamo aplicó esta fila (0 en una fila PENDIENTE). |
| `saldado_en_esta_liquidacion` | cada préstamo | Esta fila descontó **todo el saldo**. El préstamo se lista aunque hoy esté PAGADO, y sus cuotas **no** van en `prestamos_pendientes[]`. |
| `en_espera` 🆕 | cada cuota y cada préstamo | Descuento SECUENCIAL (§13): el préstamo va detrás de otro del mismo colaborador. Sus cuotas normalmente ni se listan (están re-fechadas para después); si alguna cae en el período, llega con `en_espera: true` y `aplicar_por_defecto: false`. El liquidador puede aplicarla a mano igual. |
| `orden_cola` 🆕 | cada préstamo | Puesto en la cola (1 = el que se está descontando). `null` si el colaborador descuenta en SIMULTANEO. |
| `total_prestamos_propuesto` | `data` | Σ `monto` de las cuotas con `aplicar_por_defecto` + Σ `saldo_pendiente` de los préstamos con `saldado_en_esta_liquidacion`. |
| `total_neto_propuesto_con_prestamos` | `data` | `total_neto_propuesto − total_prestamos_propuesto`: el neto que el editor muestra al abrir. |

En una fila **LIQUIDADO** el bloque se calcula **como si la re-liquidación ya hubiera revertido** lo que esa fila aplicó (que es lo que hace `PUT …/liquidacion` antes de reaplicar): `saldo_restante_prestamo`, `saldo_pendiente`, `cuotas_pendientes`, `cuotas_pagadas` y `proxima_cuota` cuentan esas cuotas como pendientes, así que reenviar lo propuesto pasa las validaciones de `valor` exacto. Un concepto que aplicó dos o más cuotas fue un `saldar`; uno que aplicó una sola fue una cuota (si era la última pendiente, ambas formas son el mismo descuento). Las cuotas aplicadas por abono directo, por otra nómina o por la liquidación final no se tocan, y un préstamo CANCELADO no se vuelve a proponer. Servicio `PrestamoService::bloquePreview()`, regla pura `App\Services\Nomina\Reglas\ReglaReliquidacionPrestamo`; tests en `tests/Unit/Services/Nomina/Reglas/ReglaReliquidacionPrestamoTest.php` (sin BD) y `tests/Feature/Services/Nomina/PrestamoEnLiquidacionTest.php` (CI). Guía del front: [ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md](./ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md).

### 7.2 Aplicar una cuota, o saldar el préstamo, en la liquidación

`POST /nomina-empleado/{id}/liquidar` (ver [API_NOMINA.md §5.3](./API_NOMINA.md))

Cada ítem de `deducciones_voluntarias` puede enlazarse a un préstamo de dos formas:

```json
{
  "deducciones_voluntarias": [
    { "concepto_id": 17, "valor": 150000, "observacion": "Cuota 5/10 - Préstamo personal", "prestamo_cuota_id": 45 },
    { "concepto_id": 17, "valor": 600000, "observacion": "Saldo del préstamo de herramientas", "prestamo_id": 2, "saldar": true }
  ]
}
```

| Forma | Campos | Efecto |
|-------|--------|--------|
| **Una cuota** | `prestamo_cuota_id` | La cuota pasa a APLICADA (`medio_pago = DESCUENTO_NOMINA`), enlazada a la fila y al concepto; `saldo_pendiente` baja su `monto`; si era la última, el préstamo queda PAGADO. |
| **Todo el saldo** | `prestamo_id` + `saldar: true` | **Todas** las cuotas PENDIENTE del préstamo pasan a APLICADA bajo un solo concepto; el préstamo queda PAGADO con `saldo_pendiente = 0`. |

- `concepto_id` es opcional en ambas formas: sin él, el backend usa `DCTO_ADELANTO` (subtipo `PRESTAMO`, sembrado por defecto).
- **Validaciones (422 con código, antes de persistir nada):** el préstamo debe ser del colaborador que se liquida (`PRESTAMO_CUOTA_EMPLEADO_MISMATCH` / `PRESTAMO_EMPLEADO_MISMATCH`) y estar VIGENTE (`PRESTAMO_NO_VIGENTE`); la cuota debe estar PENDIENTE (`PRESTAMO_CUOTA_NO_PENDIENTE`); para saldar debe quedar al menos una (`PRESTAMO_SIN_CUOTAS_PENDIENTES`); y **`valor` debe ser exactamente** el `monto` de la cuota o la suma de las pendientes (`PRESTAMO_VALOR_NO_COINCIDE`, con `esperado` y `recibido`). Lo que se le descuenta al colaborador es siempre lo que baja el saldo; un `valor` en 0 ya no "omite" la cuota en silencio.
- **La cuota no tiene que ser del período:** se puede adelantar una futura (`prestamos_vigentes[].proxima_cuota`). Omitir la cuota del período sigue siendo válido: no se envía, queda PENDIENTE y reaparece en el siguiente preview.
- **Re-liquidación** (`PUT …/liquidacion`): antes de reescribir los conceptos, las cuotas que esa fila había aplicado vuelven a PENDIENTE y el préstamo se recalcula (un PAGADO vuelve a VIGENTE); el nuevo payload decide otra vez qué aplica. Re-liquidar sin la cuota la "desaplica"; mandarla de nuevo no responde `PRESTAMO_CUOTA_NO_PENDIENTE`. Las cuotas aplicadas por abono directo o liquidación final no se tocan. 🆕 **2026-11-19:** el preview de esa fila ya vuelve a proponer lo que aplicó (`aplicada_en_esta_liquidacion` / `saldado_en_esta_liquidacion`, §7.1) y el desprendible dice qué deducción fue cuota o saldo (`prestamo_cuota_id` / `prestamo_id` / `saldar`, [API_NOMINA.md §6.2](./API_NOMINA.md)).
- Un ítem no puede llevar `prestamo_cuota_id` y `prestamo_id` a la vez, y `prestamo_id` solo tiene sentido con `saldar: true` (422 de validación en ambos casos).

### 7.3 Diagrama de estados del préstamo

```
[VIGENTE] ──┬── última cuota aplicada (cuotas_pagadas == num_cuotas) ──────────────→ [PAGADO]
            ├── saldar: nómina (§7.2) · abono directo (§8.3) · liquidación final (§8.1) ──→ [PAGADO]
            └── DELETE /prestamos/{id} ───────────────────────────────────────────────→ [CANCELADO]

[PAGADO] ──── re-liquidar la fila de nómina que lo saldó · anular el pago de la liq. final ──→ [VIGENTE]
```

### 7.4 Diagrama de estados de prestamo_cuota

```
                ┌── prestamo_cuota_id en liquidar (tipo NOMINA, una) ──────────────┐
                ├── prestamo_id + saldar en liquidar (tipo NOMINA, todas) ──────────┤
[PENDIENTE] ───→├── POST /prestamos/{id}/abonos (tipo DIRECTO: una, o todas con saldar) ─┼──→ [APLICADA]
                └── pago de la liquidación final (tipo LIQUIDACION_FINAL, todas) ──┘

[APLICADA] ──── re-liquidar la fila de nómina que la aplicó · anular el pago de la liq. final ──→ [PENDIENTE]
```

> Las cuotas no tienen estado `OMITIDA`. Si el liquidador decide no descontar en un período, simplemente no envía la cuota y queda `PENDIENTE` para el siguiente período.
>
> Los abonos directos de una cuota aplican siempre la siguiente PENDIENTE por `numero_cuota` ascendente; `saldar` aplica todas.

---

## 8. Abonos directos

Permite registrar pagos al préstamo **sin pasar por la liquidación de nómina** (transferencias, pagos en efectivo, etc.). Cada abono aplica la siguiente cuota PENDIENTE del calendario y actualiza el saldo del préstamo; con `saldar: true` aplica **todas** las pendientes de una vez (§8.3).

> Solo préstamos con `estado = VIGENTE` aceptan abonos. Una vez el préstamo pasa a `PAGADO` o `CANCELADO` no se pueden registrar más abonos.

### 8.1 Historial de abonos

`GET /prestamos/{id}/abonos`

**Permiso:** `nomina.ver`

Devuelve un resumen financiero del préstamo y el historial unificado de abonos (tanto los aplicados vía nómina como los directos), ordenados por `numero_cuota` ascendente.

**Respuesta 200:**
```json
{
  "data": {
    "prestamo": {
      "id": 1,
      "concepto": "Préstamo personal",
      "estado": "VIGENTE",
      "valor_total": 1500000,
      "total_abonado": 600000,
      "saldo_pendiente": 900000,
      "cuota_valor": 150000,
      "cuotas_pagadas": 4,
      "num_cuotas": 10,
      "avance_pct": 40
    },
    "abonos": [
      {
        "id": 41,
        "numero_cuota": 1,
        "fecha": "2026-01-31",
        "valor": 150000,
        "medio_pago": "DESCUENTO_NOMINA",
        "medio_pago_label": "Descuento nómina",
        "referencia": "NOM-ENE-2026",
        "nota": null,
        "saldo_tras_abono": 1350000,
        "tipo": "NOMINA",
        "registrado_por": "Ana Gómez"
      },
      {
        "id": 45,
        "numero_cuota": 4,
        "fecha": "2026-04-30",
        "valor": 150000,
        "medio_pago": "TRANSFERENCIA",
        "medio_pago_label": "Transferencia",
        "referencia": "TRF-20260430",
        "nota": "Abono extra",
        "saldo_tras_abono": 900000,
        "tipo": "DIRECTO",
        "registrado_por": "Juan Pérez"
      }
    ]
  }
}
```

**Campos del array `abonos`:**

| Campo | Descripción |
|-------|-------------|
| `numero_cuota` | Número de cuota del calendario que fue aplicada |
| `fecha` | Fecha del abono (para tipo NOMINA: fecha en que se liquidó; para DIRECTO: fecha registrada en el abono) |
| `valor` | Monto abonado (igual al `monto` de la cuota) |
| `medio_pago` | Código del medio de pago (ver tabla de medios) |
| `medio_pago_label` | Etiqueta legible del medio de pago |
| `referencia` | Referencia o número de comprobante (nullable) |
| `nota` | Nota interna del abono (nullable) |
| `saldo_tras_abono` | Saldo del préstamo después de aplicar este abono |
| `tipo` | `NOMINA` si fue aplicado vía liquidación de nómina · `DIRECTO` si fue abono directo · `LIQUIDACION_FINAL` si se saldó al pagar la liquidación final de contrato (PR-L9) |
| `registrado_por` | Nombre del usuario que registró el abono |

> **Saldo al retiro (PR-L9).** Al pagar una liquidación final de contrato que descuenta el préstamo ([API_LIQUIDACIONES.md §11.10](API_LIQUIDACIONES.md)), **todas** las cuotas `PENDIENTE` pasan a `APLICADA` con `medio_pago = LIQUIDACION_FINAL`, `referencia = LIQ-{n}` (el `numero_comprobante` de la liquidación; consecutivo por empresa desde el 2026-12-19, antes `LIQ-{id}`) y la misma `fecha` del pago; `saldo_pendiente` queda en 0, `cuotas_pagadas = num_cuotas` y el préstamo en `PAGADO`. Anular ese pago las devuelve a `PENDIENTE` y el préstamo a `VIGENTE`. Solo se descuenta el saldo completo (sin parciales en v1) y con autorización escrita del trabajador (CST arts. 149-150).

### 8.2 Registrar nuevo abono

`POST /prestamos/{id}/abonos`

**Permiso:** `nomina.editar`

Aplica la **siguiente cuota PENDIENTE** (menor `numero_cuota`) del calendario y la marca como APLICADA.

**Body:**
```json
{
  "fecha": "2026-07-13",
  "medio_pago": "TRANSFERENCIA",
  "referencia": "TRF-20260713",
  "nota": "Abono extra del colaborador"
}
```

**Campos:**

| Campo | Tipo | Req | Descripción |
|-------|------|-----|-------------|
| `fecha` | date | ✅ | Fecha del abono (no puede ser futura) |
| `medio_pago` | string | ✅ | Medio de pago (ver tabla de medios) |
| `referencia` | string(100) | — | Número de transferencia, comprobante, etc. |
| `nota` | string(500) | — | Observación interna |
| `saldar` | boolean | — | `true` aplica **todas** las cuotas pendientes (§8.3). Por defecto `false`: una cuota. |

**Medios de pago válidos:**

| Código | Etiqueta |
|--------|----------|
| `DESCUENTO_NOMINA` | Descuento nómina |
| `TRANSFERENCIA` | Transferencia |
| `EFECTIVO` | Efectivo |
| `CHEQUE` | Cheque |
| `OTRO` | Otro |
| `LIQUIDACION_FINAL` | Liquidación final de contrato — **solo lo escribe el módulo de liquidaciones** al pagar; no se acepta en este body |

> El valor del abono siempre es el `monto` de la cuota aplicada — no se envía en el body. El backend auto-selecciona la próxima cuota PENDIENTE.

**Respuesta 201:**
```json
{
  "message": "Abono registrado correctamente",
  "data": {
    "prestamo": { "...mismo shape que GET abonos..." },
    "abonos":   [ "...historial actualizado..." ]
  }
}
```

**Errores posibles:**
- `422 PRESTAMO_NO_VIGENTE` — el préstamo está CANCELADO o PAGADO
- `422 PRESTAMO_SIN_CUOTAS_PENDIENTES` — todas las cuotas ya fueron aplicadas
- `409 CUOTA_YA_APLICADA` — otra operación aplicó esa misma cuota en el mismo instante (una nómina que se estaba liquidando u otro abono). No se registró nada: recargar el préstamo y, si aún corresponde, repetir el abono
- `409 PRESTAMO_NO_VIGENTE` — el préstamo se pagó o canceló en ese mismo instante

### 8.3 Saldar el préstamo (abono total)

`POST /prestamos/{id}/abonos` con `"saldar": true`

**Permiso:** `nomina.editar`

Aplica **todas** las cuotas PENDIENTE en una sola transacción, con la misma `fecha`, `medio_pago`, `referencia` y `nota`; el préstamo queda `PAGADO` con `saldo_pendiente = 0` y `cuotas_pagadas = num_cuotas`. El valor del abono es la suma de los montos pendientes (no se envía): como la última cuota absorbe el residuo del redondeo, el saldo cierra exacto en cero.

```json
{
  "fecha": "2026-07-13",
  "medio_pago": "TRANSFERENCIA",
  "referencia": "TRF-20260713",
  "nota": "Pago total del colaborador",
  "saldar": true
}
```

**Respuesta 201:** mismo shape que §8.2; `message` = `Préstamo saldado correctamente: N cuotas aplicadas`. En el historial (§8.1) cada cuota aparece como un abono `DIRECTO` con esa fecha y referencia, y `saldo_tras_abono` baja hasta `0`. Las cuotas ya aplicadas por nómina o por otros abonos no se tocan.

**Errores:** `422 PRESTAMO_NO_VIGENTE` · `422 PRESTAMO_SIN_CUOTAS_PENDIENTES` · 422 de validación (`fecha`, `medio_pago`, `saldar` no booleano).

> No existe abono parcial por monto libre: un pago que no corresponde a cuotas completas no se puede registrar. Para descontar todo el saldo **en la nómina**, ver §7.2 (`prestamo_id` + `saldar`).

---

## 9. Opciones del formulario (frecuencia)

`GET /prestamos/opciones` 🆕 2026-12-07

**Permiso:** `nomina.ver`

Lo que el formulario "Plan de descuento" necesita, en una sola llamada (reemplaza la consulta a `GET /configuracion/nomina` para este formulario).

**Respuesta 200 — tenant QUINCENAL:**
```json
{
  "data": {
    "tipo_pago_nomina": "QUINCENAL",
    "frecuencias_permitidas": ["QUINCENAL", "MENSUAL"],
    "frecuencia_por_defecto": "QUINCENAL",
    "quincenas": [
      { "quincena": 1, "dia_inicio": 1,  "dia_fin": 15, "etiqueta": "1ª quincena (1–15)" },
      { "quincena": 2, "dia_inicio": 16, "dia_fin": 31, "etiqueta": "2ª quincena (16–31)" }
    ],
    "quincena_descuento_mensual": 2
  }
}
```

**Tenant MENSUAL:** `frecuencias_permitidas: ["MENSUAL"]`, `frecuencia_por_defecto: "MENSUAL"`, `quincenas: []`, `quincena_descuento_mensual: null`.

| Campo | Uso en el front |
|---|---|
| `frecuencias_permitidas` | Opciones del selector "Frecuencia de descuento". Con una sola, mostrarla fija (sin selector). |
| `frecuencia_por_defecto` | Valor inicial del selector (= `tipo_pago_nomina`). |
| `quincenas` | Opciones del selector de quincena de inicio, con sus días según la configuración del tenant. Vacío en un tenant mensual. |
| `quincena_descuento_mensual` | En un tenant quincenal, en cuál quincena se descuenta la cuota de un préstamo MENSUAL (siempre `2`). Sirve para el texto de ayuda: "Se descuenta en la 2ª quincena de cada mes". |

Comportamiento del formulario:

1. Selector de frecuencia con `frecuencias_permitidas`; enviar la elegida en `frecuencia` (§4, §5).
2. Si la frecuencia elegida es `QUINCENAL`: selectores de año + mes + quincena (`inicio_quincena` obligatorio).
3. Si es `MENSUAL`: solo año + mes; no enviar `inicio_quincena` (si se envía, se ignora).

---

## 10. CURL de ejemplo

```bash
BASE="https://api.example.com/api/v1/tenant"
H=(-H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: 1" -H "Content-Type: application/json")

# Opciones del formulario: frecuencias permitidas + quincenas (§9)
curl -s "$BASE/prestamos/opciones" "${H[@]}"

# Indicadores
curl -s "$BASE/prestamos/indicadores" "${H[@]}"

# Crear préstamo QUINCENAL (10 cuotas para empleado 5, desde Q1 enero 2026)
curl -s -X POST "$BASE/prestamos" "${H[@]}" -d '{
  "empleado_id": 5,
  "concepto": "Préstamo personal",
  "valor_total": 1500000,
  "num_cuotas": 10,
  "inicio_anio": 2026,
  "inicio_mes": 1,
  "inicio_quincena": 1
}'

# Crear préstamo MENSUAL (válido también en un tenant QUINCENAL; inicio_quincena se omite)
curl -s -X POST "$BASE/prestamos" "${H[@]}" -d '{
  "empleado_id": 5,
  "concepto": "Préstamo personal",
  "valor_total": 1500000,
  "num_cuotas": 10,
  "frecuencia": "MENSUAL",
  "inicio_anio": 2026,
  "inicio_mes": 1
}'

# Preview del empleado (incluye prestamos_pendientes)
curl -s "$BASE/nomina-empleado/45/preview" "${H[@]}"

# Liquidar y aplicar cuota del préstamo
curl -s -X POST "$BASE/nomina-empleado/45/liquidar" "${H[@]}" -d '{
  "deducciones_voluntarias": [
    {
      "concepto_id": 17,
      "valor": 150000,
      "observacion": "Cuota 5/10",
      "prestamo_cuota_id": 45
    }
  ]
}'

# Reprogramar el saldo (§5.1): primero simular, luego en firme quitando "simular"
curl -s -X PUT "$BASE/prestamos/1" "${H[@]}" -d '{
  "plan_pendiente": { "num_cuotas": 6, "inicio_anio": 2027, "inicio_mes": 1, "inicio_quincena": 1 },
  "simular": true
}'

# Cancelar préstamo
curl -s -X DELETE "$BASE/prestamos/1" "${H[@]}"

# Historial de abonos del préstamo 1
curl -s "$BASE/prestamos/1/abonos" "${H[@]}"

# Registrar abono directo (transferencia)
curl -s -X POST "$BASE/prestamos/1/abonos" "${H[@]}" -d '{
  "fecha": "2026-07-13",
  "medio_pago": "TRANSFERENCIA",
  "referencia": "TRF-20260713",
  "nota": "Abono extra"
}'

# Registrar abono en efectivo sin referencia
curl -s -X POST "$BASE/prestamos/1/abonos" "${H[@]}" -d '{
  "fecha": "2026-07-13",
  "medio_pago": "EFECTIVO"
}'

# Saldar el préstamo (todas las cuotas pendientes de una vez)
curl -s -X POST "$BASE/prestamos/1/abonos" "${H[@]}" -d '{
  "fecha": "2026-07-13",
  "medio_pago": "TRANSFERENCIA",
  "referencia": "TRF-20260713",
  "saldar": true
}'

# Saldar el préstamo 1 en la nómina (valor = prestamos_vigentes[].saldo_pendiente del preview)
curl -s -X POST "$BASE/nomina-empleado/45/liquidar" "${H[@]}" -d '{
  "deducciones_voluntarias": [
    { "valor": 900000, "observacion": "Saldo del préstamo personal", "prestamo_id": 1, "saldar": true }
  ]
}'

# Documento soporte del préstamo (multipart: sin el Content-Type JSON de $H)
curl -s -X POST "$BASE/prestamos/1/documento" -H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: 1" \
  -F "documento=@pagare.pdf" -F "observacion=Pagaré firmado el 2026-01-05"

# Solo cambiar la observación del soporte (ya hay documento)
curl -s -X POST "$BASE/prestamos/1/documento" -H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: 1" \
  -F "observacion=Corregida"

# Descargar / visualizar inline / eliminar el soporte
curl -s -o pagare.pdf "$BASE/prestamos/1/documento" "${H[@]}"
curl -s "$BASE/prestamos/1/documento?inline=1" "${H[@]}"
curl -s -X DELETE "$BASE/prestamos/1/documento" "${H[@]}"

# Comprobante de préstamo (§12): JSON, PDF para descargar o imprimir, y enlace para WhatsApp
curl -s "$BASE/prestamos/1/comprobante" "${H[@]}"
curl -s -o comprobante_prestamo.pdf "$BASE/prestamos/1/comprobante/pdf" "${H[@]}"
curl -s "$BASE/prestamos/1/comprobante/pdf?inline=1" "${H[@]}"
curl -s -X POST "$BASE/prestamos/1/comprobante/whatsapp" "${H[@]}"
```

---

## 11. Documento soporte del préstamo

Un préstamo puede llevar **un** documento soporte (pagaré, autorización de descuento por nómina —CST arts. 149-150—, comprobante del desembolso) con su propia observación. Se adjunta **después** de crear el préstamo, en estado `VIGENTE` o `PAGADO`; un préstamo `CANCELADO` responde 404 como en el resto del módulo. No cambia el `POST /prestamos` ni la lógica financiera.

El archivo se guarda en el **expediente del colaborador** ([API_COLABORADORES.md §7](API_COLABORADORES.md), categoría `PRESTAMOS`, tipo `SOPORTE_PRESTAMO`): aparece en la pestaña "Préstamos y adelantos" de la ficha, y `prestamos.empleado_documento_id` lo enlaza al préstamo.

Reglas:
- **Un solo soporte por préstamo.** Subir otro reemplaza el anterior (archivo y registro).
- **Borrarlo desde la ficha** (`DELETE colaboradores/{id}/documentos/{docId}`) deja el préstamo con `documento: null`.
- **Cancelar el préstamo no borra el soporte**: queda como evidencia en la ficha.
- Subir manualmente un documento a la categoría `PRESTAMOS` desde la ficha **no** lo enlaza a ningún préstamo: solo lo hace `POST /prestamos/{id}/documento`.
- Cada carga, reemplazo o eliminación queda en auditoría como edición del préstamo (módulo `PRESTAMO`).

> `observacion` (singular) es la nota del **documento**; `observaciones` (plural, §4 y §5) sigue siendo la del préstamo.

### 11.1 Subir, reemplazar o editar la observación

`POST /prestamos/{id}/documento` · `multipart/form-data`

**Permiso:** `nomina.editar`

| Campo | Tipo | Req | Descripción |
|-------|------|-----|-------------|
| `documento` | file | ✅ la primera vez · — si ya hay soporte | PDF, imagen (JPG, JPEG, PNG, WebP) o Word (DOC, DOCX); máximo 10 MB. Si viene, **reemplaza** el anterior. |
| `observacion` | string(500) | — | Nota del documento. Vacía o `null` la borra. Si viene **sin** `documento` y ya hay soporte, solo actualiza la nota. |

Sin `documento` ni `observacion` → 422 `VALIDATION_ERROR`.

**Respuesta 200:**
```json
{
  "message": "Documento soporte cargado correctamente",
  "data": { "...mismo shape que listado...", "documento": { "...ver §11.4..." } }
}
```

`message` es `Documento soporte reemplazado correctamente` al reemplazar y `Observación del documento actualizada` cuando solo cambió la nota.

**Errores:** 403 `PERMISSION_DENIED` · 404 `PRESTAMO_NO_ENCONTRADO` (préstamo de otro tenant; se responde antes de validar) · 422 validación (`documento` obligatorio la primera vez, formato, tamaño, `observacion` > 500 caracteres).

### 11.2 Descargar o visualizar

`GET /prestamos/{id}/documento[?inline=1]`

**Permiso:** `nomina.ver`

- Sin `inline`: descarga el archivo (`Content-Disposition: attachment; filename=...`).
- Con `inline=1`: lo sirve con `Content-Disposition: inline` para `<iframe>` / `<img>`. Solo PDF, JPEG, PNG y WebP; un Word responde **415 `MIME_NOT_PREVIEWABLE`** con `{ "message", "code", "mime_type" }`.
- Sin soporte, o archivo ausente en disco: **404 `PRESTAMO_SIN_DOCUMENTO`**.

Es un proxy del módulo de nómina: **no exige `colaboradores.ver`**. Quien sí lo tenga puede usar `enlaces.expediente` (§11.4) con las rutas de la ficha.

### 11.3 Eliminar

`DELETE /prestamos/{id}/documento`

**Permiso:** `nomina.editar`

Borra el archivo y el registro del expediente; el préstamo queda con `documento: null`.

**Respuesta 200:**
```json
{ "message": "Documento soporte eliminado correctamente" }
```

Sin soporte: 404 `PRESTAMO_SIN_DOCUMENTO`.

### 11.4 Bloque `documento` (listado §2 y detalle §3)

```json
"documento": {
  "id": 310,
  "nombre_archivo": "pagare-carlos-rodriguez.pdf",
  "mime_type": "application/pdf",
  "archivo_tamano": 182334,
  "observacion": "Pagaré firmado el 2026-01-05, 2 testigos",
  "subido_por": "Ana Gómez",
  "subido_at": "2026-01-06T09:12:00-05:00",
  "previsualizable": true,
  "enlaces": {
    "descargar":  "prestamos/1/documento",
    "visualizar": "prestamos/1/documento?inline=1",
    "expediente": "colaboradores/5/documentos/310"
  }
}
```

| Campo | Descripción |
|-------|-------------|
| `id` | Id del documento en el expediente del colaborador |
| `nombre_archivo` | Nombre original del archivo subido |
| `mime_type` / `archivo_tamano` | MIME y tamaño en bytes |
| `observacion` | Nota del documento (nullable) |
| `subido_por` / `subido_at` | Usuario y fecha de la carga (la del reemplazo, si lo hubo) |
| `previsualizable` | `true` si `enlaces.visualizar` responde 200 (PDF e imágenes); `false` si respondería 415 (Word) |
| `enlaces.descargar` / `enlaces.visualizar` | Rutas del proxy (§11.2), relativas a la base URL; permiso `nomina.ver` |
| `enlaces.expediente` | `GET colaboradores/{id}/documentos/{docId}` (+ `/descargar`, `/visualizar`); permiso `colaboradores.ver` |

`null` cuando el préstamo no tiene soporte.

---

## 12. Comprobante de préstamo / adelanto (PDF)

Documento que el colaborador firma al recibir el dinero y que autoriza el descuento por nómina (y del saldo en la liquidación final, CST arts. 149-150). Hasta el 2026-10-27 lo armaba el front; ahora sale del backend sobre el layout común con el **membrete y el logo de la empresa** ([PDF_DESPRENDIBLES.md](./PDF_DESPRENDIBLES.md)), con el formato de los mocks: membrete blanco, secciones con barra lateral, tablas grises, caja destacada con el valor y cajas de firma. Se puede imprimir en cualquier momento de la vida del préstamo (VIGENTE o PAGADO): refleja el avance real (cuotas aplicadas, abonado, saldo). Un préstamo CANCELADO está soft-deleted y responde 404.

### 12.1 Endpoints

| Método | URL | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/prestamos/{id}/comprobante` | `nomina.ver` | JSON con la misma estructura que el PDF (§12.2). |
| `GET` | `/prestamos/{id}/comprobante/pdf` | `nomina.ver` | PDF `attachment`. Con `?inline=1` responde `inline` (botón "Imprimir"). Archivo: `comprobante_prestamo_{documento}_PRE-{n}.pdf` (el `filename` que devuelve el JSON; `n` es el consecutivo de la empresa desde el 2026-12-19). |
| `POST` | `/prestamos/{id}/comprobante/whatsapp` | `nomina.ver` | `{ url, filename, expires_at }`: **solo la URL firmada** (7 días). El front abre `https://wa.me/?text=` + `encodeURIComponent(url)`. |
| `GET` | `v1/public/desprendibles/prestamo/{id}.pdf` | ninguno | Destino del enlace anterior: middleware `signed` + `throttle:30,1`, sin `Authorization` ni `X-Tenant-Id`. Sirve el PDF inline. |

Errores: 404 `PRESTAMO_NO_ENCONTRADO` (otro tenant o cancelado) · 403 `PERMISSION_DENIED` · ruta pública: 403 `ENLACE_INVALIDO_O_VENCIDO` / `DOCUMENTO_NO_DISPONIBLE`.

### 12.2 JSON `GET /prestamos/{id}/comprobante`

```json
{
  "data": {
    "id": 1, "numero_comprobante": "PRE-1", "titulo": "Comprobante de préstamo / adelanto",
    "estado": "VIGENTE", "estado_label": "Vigente",
    "empleado": { "id": 5, "nombre_completo": "Carlos Rodríguez García", "tipo_documento": "CC", "documento": "1098765432", "documento_label": "C.C. 1098765432", "cargo": "Operario de campo" },
    "concepto": "Préstamo personal",
    "valor_total": 1500000, "valor_en_letras": "UN MILLÓN QUINIENTOS MIL PESOS M/CTE",
    "frecuencia": "QUINCENAL", "frecuencia_label": "Quincenal",
    "plan": {
      "cuota_valor": 150000, "num_cuotas": 10,
      "inicio": { "anio": 2026, "mes": 1, "quincena": 1, "fecha": "2026-01-01", "etiqueta": "1ª quincena de enero de 2026" },
      "fin":    { "fecha": "2026-05-31", "etiqueta": "2ª quincena de mayo de 2026" }
    },
    "avance": { "cuotas_pagadas": 4, "cuotas_pendientes": 6, "total_abonado": 600000, "saldo_pendiente": 900000, "avance": "4/10" },
    "cuotas": [
      { "numero_cuota": 1, "anio": 2026, "mes": 1, "quincena": 1, "periodo_label": "1ª quincena de enero de 2026", "monto": 150000,
        "estado": "APLICADA", "estado_label": "Aplicada", "fecha": "2026-01-15", "medio_pago": "DESCUENTO_NOMINA", "medio_pago_label": "Descuento nómina", "referencia": null },
      { "numero_cuota": 5, "anio": 2026, "mes": 3, "quincena": 1, "periodo_label": "1ª quincena de marzo de 2026", "monto": 150000,
        "estado": "PENDIENTE", "estado_label": "Pendiente", "fecha": null, "medio_pago": null, "medio_pago_label": null, "referencia": null }
    ],
    "observaciones": null,
    "documento": null,
    "registro": { "fecha": "2026-01-05", "fecha_humana": "05 de enero de 2026", "registrado_por": "Ana Gómez" },
    "reprogramado_el": null,
    "generado_el": "2026-10-27",
    "filename": "comprobante_prestamo_1098765432_PRE-1.pdf"
  }
}
```

- `numero_comprobante` = `PRE-{n}`: desde el 2026-12-19 `n` es el **consecutivo de la empresa** (`prestamos.consecutivo`, migración `2026_12_19_000003`), no el `id` de la fila, que es global entre empresas. El préstamo lo recibe al registrarse y lo conserva aunque se cancele; los existentes se renumeraron por empresa en orden de creación. El mismo valor viaja ahora en **todas** las respuestas que devuelven un préstamo (`GET prestamos`, `GET prestamos/{id}`, crear, editar, reprogramar, soporte) como `numero_comprobante`, para mostrarlo sin pedir el comprobante. Las rutas siguen usando `id`. En el comprobante de la liquidación final la deducción se llama "Préstamo PRE-{n} — concepto" (antes "Préstamo #{id} — concepto"). `documento_label` antepone el tipo (`C.C.`, `C.E.`, `T.I.`, `Pasaporte`, `PPT`).
- `plan.inicio` / `plan.fin`: primer y último período de descuento del calendario (`fecha` = día 1 o 16 de la quincena / fin de mes; en MENSUAL `quincena` es `null` y la etiqueta es "enero de 2026").
- `avance.total_abonado` = `valor_total − saldo_pendiente`. `cuotas[]` es el calendario completo, en orden; `fecha` es la del abono (nómina o directo) solo en las APLICADAS.
- `documento` es el soporte adjunto (§11.4) o `null`; `registro` es quién registró el préstamo y cuándo.
- 🆕 `reprogramado_el` (`YYYY-MM-DD` o `null`): fecha de la última reprogramación del saldo (§5.1). El PDF la imprime en la banda: "Registrado el … · Reprogramado el …".

### 12.3 Contenido del PDF

| Bloque | Qué imprime |
|---|---|
| Membrete | logo de la finca (o su nombre), "Comprobante de préstamo / adelanto", `PRE-{n}`, "Generado: fecha" |
| Banda | `PRE-1 · VIGENTE` · "Registrado el 05 de enero de 2026" (rojo con aviso si CANCELADO) |
| Datos del colaborador | Nombre completo, Documento de identidad, Cargo, Concepto |
| Valor del préstamo | caja destacada `$1.500.000 COP` + "LA SUMA DE: UN MILLÓN QUINIENTOS MIL PESOS M/CTE" |
| Plan de descuento | Cuota programada, Número de cuotas (frecuencia), Descuentos desde, Fecha estimada de fin; tabla de cuotas (N.º, período, valor, "Aplicada el dd/mm/aaaa · Descuento nómina" / "Pendiente"); Cuotas aplicadas n de N, Total abonado, Saldo pendiente |
| Forma de entrega del dinero | casillas Efectivo / Transferencia bancaria / Otro y línea "Banco / número de aprobación / referencia" para diligenciar a mano (no hay campo en el sistema) |
| Observaciones | `observaciones` del préstamo, o dos líneas en blanco |
| Firmas | "Firma y aceptación del colaborador" (Firma / Nombre y CC / Fecha) y "Huella" (índice derecho); texto de autorización del descuento por nómina y del saldo en la liquidación final |
| Pie | finca · NIT · generado el · Página n de N |

### 12.4 WhatsApp desde el front

```javascript
const { data } = await api.post(`/prestamos/${id}/comprobante/whatsapp`);
window.open('https://wa.me/?text=' + encodeURIComponent(data.data.url));
```

El enlace caduca a los 7 días (`expires_at`). Mismo mecanismo que el desprendible de nómina ([API_NOMINA.md §6.4](./API_NOMINA.md)).

### 12.5 Modelos y servicios

- `App\Services\Nomina\ComprobantePrestamoService` — `data()`, `pdf()`, `enlace()`, `filename()`; implementa `App\Contracts\Pdf\DesprendiblePublico` (tipo `prestamo` en `App\Services\Pdf\DesprendiblesPublicos`).
- `App\Support\Pdf\NumeroEnLetras` — `pesos()` para la suma en letras.
- `App\Http\Controllers\Api\Nomina\PrestamoComprobanteController` — `show`, `pdf`, `whatsapp`.
- Vista: `resources/views/desprendible/prestamo.blade.php` sobre `pdf.layouts.desprendible`.
- Tests: `tests/Feature/Pdf/ComprobantePrestamoPdfTest.php` (sin BD), `tests/Unit/Support/Pdf/NumeroEnLetrasTest.php`, `tests/Feature/Api/Nomina/PrestamoComprobanteTest.php` (con BD, CI).

---

## 13. Descuento de préstamos simultáneos (SIMULTANEO / SECUENCIAL)

🆕 2026-12-07 · docs/PLAN_AJUSTES_PRESTAMOS.md PR-C

Cuando un colaborador tiene **dos o más préstamos VIGENTES a la vez**, se puede escoger cómo se descuentan:

| Modo | Qué hace |
|---|---|
| `SIMULTANEO` (por defecto) | Como siempre: cada préstamo sigue su propio calendario y la nómina propone las cuotas de todos. |
| `SECUENCIAL` | Se descuenta **primero el más antiguo** (por fecha de registro; a igual fecha, por id). Cada uno de los demás queda **en espera** y sus cuotas pendientes se **re-fechan** para empezar en el período siguiente al fin del anterior. |

El modo es **del colaborador**, no del préstamo, y solo se puede poner en `SECUENCIAL` con dos o más préstamos vigentes.

**Qué se recalcula:** solo las **fechas** (`anio`, `mes`, `quincena`) de las cuotas PENDIENTE de los préstamos en espera. No cambian los montos, el número de cuotas, `numero_cuota`, los `id` de las cuotas ni nada de las cuotas APLICADA. Cada préstamo avanza en su propia frecuencia: un mensual que espera a un quincenal arranca en el mes en que este termina si termina en la 1ª quincena, o en el mes siguiente si termina en la 2ª.

**La cola se ajusta sola** después de todo lo que cambia cuotas del colaborador:

| Evento | Efecto en la cola |
|---|---|
| Se salda o se cancela el préstamo activo (abono total, nómina, liquidación final, `DELETE`) | El siguiente pasa a ser el activo y arranca en el primer período que aún no se le ha liquidado al colaborador. |
| Se liquida una nómina y al activo le quedan cuotas | Los que esperan no pueden empezar en ese período ni antes: si el activo se atrasa más allá de su fecha de fin, se corren. |
| Se reprograma el activo (§5.1) | Los que esperan se mueven a su nuevo fin. |
| Se reprograma uno que espera | Conserva el nuevo número de cuotas y valor, pero sigue empezando después del anterior (el `inicio` pedido se ignora). |
| Se crea otro préstamo al colaborador | Entra al final de la cola, en espera (aunque el formulario pidiera otro inicio). La respuesta del `POST` ya trae sus fechas reales y `descuento.en_espera: true`. |
| Se re-liquida una nómina que había pagado al activo | Ese préstamo vuelve a VIGENTE y a la cabeza de la cola, si el modo sigue en SECUENCIAL. |

**Vuelta automática a SIMULTANEO:** cuando al colaborador le queda **menos de dos** préstamos vigentes, el modo vuelve a `SIMULTANEO` y el que estuviera en espera queda libre. Si después recibe otro préstamo, hay que volver a escoger.

**En la nómina (§7.1):** el preview solo propone las cuotas del préstamo activo. `prestamos_vigentes[]` lista todos, con `en_espera` y `orden_cola`; el liquidador **puede** adelantar o saldar a mano uno que está en espera (no hay bloqueo, solo no se propone).

**"Primer período no liquidado":** el siguiente a la última nómina LIQUIDADA del colaborador; si nunca se le ha liquidado una, el período actual.

### 13.1 Consultar

`GET /prestamos/modo-descuento?empleado_id=N`

**Permiso:** `nomina.ver`

```json
{
  "data": {
    "empleado_id": 5,
    "modo": "SECUENCIAL",
    "configurable": true,
    "prestamos": [
      { "prestamo_id": 1, "concepto": "Préstamo personal", "frecuencia": "QUINCENAL", "orden": 1, "en_espera": false,
        "saldo_pendiente": 400000, "cuota_valor": 100000, "cuotas_pendientes": 4,
        "proxima_cuota": { "anio": 2026, "mes": 3, "quincena": 1 }, "fecha_fin": "2026-04-30", "registrado_el": "2026-02-20" },
      { "prestamo_id": 4, "concepto": "Adelanto", "frecuencia": "MENSUAL", "orden": 2, "en_espera": true,
        "saldo_pendiente": 300000, "cuota_valor": 100000, "cuotas_pendientes": 3,
        "proxima_cuota": { "anio": 2026, "mes": 5, "quincena": null }, "fecha_fin": "2026-07-31", "registrado_el": "2026-03-02" }
    ]
  }
}
```

- `configurable`: `true` con dos o más préstamos VIGENTES. Con `false` no se debe ofrecer la opción.
- `prestamos[]`: solo los VIGENTES, en el orden de la cola. `proxima_cuota` y `fecha_fin` son las fechas reales de hoy.

### 13.2 Cambiar el modo

`PUT /prestamos/modo-descuento`

**Permiso:** `nomina.editar`

```json
{ "empleado_id": 5, "modo": "SECUENCIAL", "simular": true }
```

| Campo | Tipo | Req | Descripción |
|-------|------|-----|-------------|
| `empleado_id` | integer | ✅ | Colaborador del tenant |
| `modo` | `SIMULTANEO` \| `SECUENCIAL` | ✅ | |
| `simular` | boolean | — | `true`: devuelve cómo quedarían las fechas **sin guardar nada**. Para mostrar el antes y el después (comparando con §13.1) y pedir confirmación. |

**Respuesta 200:** el mismo shape de §13.1 con el resultado, más `simulado`. `message`: "Los préstamos se descontarán uno después del otro, empezando por el más antiguo" / "Los préstamos se descontarán al mismo tiempo" / "Simulación del modo de descuento: no se guardó ningún cambio".

- Pasar a `SECUENCIAL`: el más antiguo conserva su calendario; los demás se re-fechan detrás.
- Pasar a `SIMULTANEO`: los que estaban en espera arrancan en el primer período no liquidado (sus fechas originales no se guardan); los demás no se tocan.

**Errores:** 422 `PRESTAMOS_NO_SIMULTANEOS` (con `prestamos_vigentes`) · 422 de validación (`empleado_id` de otro tenant, `modo`) · 403 `PERMISSION_DENIED`.

Cada cambio queda en auditoría (módulo `PRESTAMO`) con la cola anterior.

### 13.3 Bloque `descuento` en listado y detalle

Cada préstamo de `GET /prestamos`, `GET /prestamos/{id}` y de las respuestas de crear, editar y reprogramar trae:

```json
"descuento": { "modo": "SECUENCIAL", "simultaneos": 2, "orden": 2, "en_espera": true }
```

| Campo | Descripción |
|-------|-------------|
| `modo` | Modo del colaborador |
| `simultaneos` | Cuántos préstamos VIGENTES tiene el colaborador ahora. **La opción de configurar el descuento se muestra cuando es 2 o más.** |
| `orden` | Puesto de este préstamo entre los vigentes del colaborador (el más antiguo es 1); `null` si no está VIGENTE |
| `en_espera` | `true` si está en la cola detrás de otro: no se descuenta todavía |

El listado lo calcula en dos consultas para todos los préstamos.

### 13.4 Modelos y servicios

- Columnas: `empleados.prestamos_modo_descuento` y `prestamos.en_espera` (migración `2026_12_07_000003`).
- `App\Services\Nomina\PrestamoService` — `sincronizarCola()` (la llaman todas las operaciones que cambian cuotas y `NominaCalculationService::liquidar()`), `cambiarModoDescuento()`, `estadoCola()`, `descuentoDePrestamos()`.
- Regla pura `App\Services\Nomina\Reglas\ReglaColaPrestamos` — `ordenar()`, `periodoDesde()`, `refechar()`.
- `App\Http\Controllers\Api\Nomina\PrestamoModoDescuentoController` — `show`, `update`.
- Tests: `tests/Unit/Services/Nomina/Reglas/ReglaColaPrestamosTest.php` (sin BD), `tests/Feature/Api/Nomina/PrestamoModoDescuentoTest.php` y dos casos en `tests/Feature/Services/Nomina/PrestamoEnLiquidacionTest.php` (con BD).
