# API — Tablas Paramétricas

**Base URL:** `{host}/api/v1/tenant`
**Headers requeridos en TODAS las peticiones:**
```
Authorization: Bearer {jwt_token}
X-Tenant-Id: {tenant_id}
Content-Type: application/json
```
**Permiso requerido:** `configuracion.editar` (aplica a todos los endpoints de este módulo)

---

## Parámetros comunes de listado (GET index)

Todos los endpoints de listado soportan:

| Parámetro  | Tipo    | Descripción |
|------------|---------|-------------|
| `search`   | string  | Filtra por nombre (búsqueda parcial) |
| `estado`   | boolean | Filtra por estado (`true` / `false`) |
| `per_page` | integer | Registros por página (default: 15) |
| `page`     | integer | Página actual |

La respuesta de listado siempre incluye:
```json
{
  "data": [...],
  "meta": {
    "current_page": 1,
    "last_page": 3,
    "per_page": 15,
    "total": 42
  }
}
```

---

## 1. Semillas

Catálogo de variedades de palma (híbrido, ténera, dura).

### Endpoints

| Método   | URL                      | Permiso | Descripción |
|----------|--------------------------|---------|-------------|
| `GET`    | `/semillas/select`       | `configuracion.editar` **o** `lotes.{ver\|crear\|editar}` | Dropdown sin paginación (solo activas) |
| `GET`    | `/semillas`              | `configuracion.editar` | Listar semillas (paginado) |
| `GET`    | `/semillas/{id}`         | `configuracion.editar` | Ver detalle |
| `POST`   | `/semillas`              | `configuracion.editar` | Crear semilla |
| `PUT`    | `/semillas/{id}`         | `configuracion.editar` | Editar semilla |
| `DELETE` | `/semillas/{id}`         | `configuracion.editar` | Eliminar semilla |

### Tipos válidos

Fuente única de verdad: `App\Models\Semilla::TIPOS`.

| Valor | Descripción |
|-------|-------------|
| `HIBRIDO_TENERA` | Híbrido Ténera DxP (*Elaeis guineensis*) — variedades Dura × Pisífera |
| `HIBRIDO_OXG` | Híbrido OxG (*Elaeis oleifera × E. guineensis*) — tolerante a Pudrición del cogollo |

> Son los mismos tipos que carga el aprovisionamiento de tenants (`SemillaSeeder` / `TenantController@store`).

### Crear / Editar

`nombre` está limitado a **50 caracteres** (largo real de la columna).

```json
// POST /semillas
{
  "tipo": "HIBRIDO_OXG",
  "nombre": "OxG Tumaco RC1"
}

// PUT /semillas/{id}
{
  "tipo": "HIBRIDO_TENERA",
  "nombre": "Deli x AVROS",
  "estado": false
}
```

### Respuesta del select

```json
{
  "data": [
    { "id": 1, "tipo": "Africana", "nombre": "Elaeis Guineensis" },
    { "id": 2, "tipo": "Híbrido", "nombre": "Híbrido OxG" }
  ]
}
```

> Sin paginación. Devuelve solo activas. Ordenado alfabéticamente por `nombre`.

### Errores específicos

| Código HTTP | code | Descripción |
|-------------|------|-------------|
| 409 | `SEMILLA_CON_LOTES` | No se puede eliminar porque está asignada a uno o más lotes |

---

## 2. Insumos

Catálogo de fertilizantes, herbicidas y productos agrícolas. Solo registra **qué producto es** (nombre + unidad de medida). El precio de la labor de abono NO depende del insumo — se calcula con las **escalas genéricas de Precios de Abono** (ver sección 3).

### Endpoints

| Método   | URL                      | Descripción |
|----------|--------------------------|-------------|
| `GET`    | `/insumos`               | Listar insumos |
| `GET`    | `/insumos/{id}`          | Ver detalle (incluye labores asociadas) |
| `POST`   | `/insumos`               | Crear insumo |
| `PUT`    | `/insumos/{id}`          | Editar insumo |
| `DELETE` | `/insumos/{id}`          | Eliminar insumo (falla si tiene labores activas) |

### Crear / Editar

```json
// POST /insumos
{
  "nombre": "Urea 46%",
  "unidad_medida": "gramos"
}

// PUT /insumos/{id}
{
  "nombre": "Urea granulada",
  "estado": false
}
```

### Errores específicos

| Código HTTP | code | Descripción |
|-------------|------|-------------|
| 409 | `INSUMO_CON_LABORES` | No se puede eliminar porque tiene labores activas asociadas |

---

## 3. Precios de Abono (escalas genéricas)

Tabla de escalas de precio por palma según gramos aplicados. Es **genérica por tenant** — aplica a **todas** las labores de tipo `POR_PALMA_INSUMO` sin importar qué insumo se entregue. Cuando un trabajador abona, se busca en esta tabla cuántos gramos aplicó por palma y se obtiene el precio correspondiente.

```
Ejemplo de escalas:
  100g - 200g → $50 por palma
  201g - 400g → $85 por palma
  401g - 600g → $110 por palma

Trabajador abona 150 palmas a 200g/palma:
  → Rango 100-200g → $50/palma
  → 150 × $50 = $7,500
```

### Endpoints

| Método   | URL                          | Descripción |
|----------|------------------------------|-------------|
| `GET`    | `/precios-abono`             | Listar todas las escalas (ordenadas por gramos_min) |
| `POST`   | `/precios-abono`             | Crear nuevo rango |
| `PUT`    | `/precios-abono/{id}`        | Editar rango |
| `DELETE` | `/precios-abono/{id}`        | Eliminar rango |

> **Nota:** No tiene paginación — retorna todos los rangos del tenant (típicamente son pocos, 3-6 registros).

### Crear / Editar

```json
// POST /precios-abono
{
  "gramos_min": 100,
  "gramos_max": 200,
  "precio_palma": 50.00
}

// PUT /precios-abono/{id}
{
  "precio_palma": 55.00,
  "estado": false
}
```

### Errores específicos

| Código HTTP | code | Descripción |
|-------------|------|-------------|
| 409 | `RANGO_SOLAPADO` | El rango de gramos se solapa con un rango existente |

---

## 4. Labores (catálogo unificado: palma + finca)

Catálogo único de labores agrupado en una sola tabla `labores` con discriminador `categoria` (`PALMA` o `FINCA`).

**Tipos de registros:**

| Tipo | `categoria` | `es_sistema` | `tipo` | Notas |
|---|---|---|---|---|
| **Fijas del sistema** (6 por tenant) | `PALMA` | `true` | `COSECHA` / `PLATEO` / `PODA` / `FERTILIZACION` / `SANIDAD` / `OTROS` | Sembradas al provisionar el tenant. No se pueden borrar ni renombrar. Solo se editan `tipo_pago`, `precio_palma`, `estado`. `OTROS` es el cajón de sastre para trabajos de palma sin categoría propia — default `JORNAL_FIJO`, sin sub-actividades. |
| **Custom de palma** | `PALMA` | `false` | `null` | Labores personalizadas del tenant. `tipo_pago` configurable. Aparecen junto a las fijas en el dropdown del wizard. |
| **Custom de finca** | `FINCA` | `false` | `null` | Trabajos manuales de mantenimiento (reparaciones, transporte interno, etc.). `tipo_pago` siempre `JORNAL_FIJO` (forzado por el modelo). |

> **Reemplaza tres APIs antiguas:** este endpoint unificado sustituye a los desaparecidos `/precios-palma`, `/labores-palma` y el `/labores` (que solo cubría finca). El modelo único es `App\Models\Labor`.

### Endpoints

| Método | URL | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/labores/select` | `configuracion.editar` **o** `operaciones.crear\|editar` | Dropdown sin paginación para el wizard. Filtros: `?categoria=PALMA\|FINCA` (recomendado), `?estado=false` para inactivas. Incluye `tipo_pago`, `precio_palma`, `es_sistema` y `requiere_cosecha_workflow`. |
| `GET` | `/labores` | `configuracion.editar` | Listar labores (paginado, con filtros). |
| `GET` | `/labores/{id}` | `configuracion.editar` | Ver detalle. |
| `POST` | `/labores` | `configuracion.editar` | Crear labor **custom** (palma o finca). Las 6 fijas no se crean por API. |
| `PUT` | `/labores/{id}` | `configuracion.editar` | Actualizar. Fijas: solo `tipo_pago` / `precio_palma` / `estado`. Custom: todo excepto `categoria`, `tipo`, `es_sistema`. |
| `DELETE` | `/labores/{id}` | `configuracion.editar` | Eliminar custom. Fijas devuelven 403. |

### Filtros (GET index)

| Parámetro | Tipo | Descripción |
|---|---|---|
| `search` | string | Busca en `nombre` (parcial, ilike). |
| `categoria` | `PALMA` \| `FINCA` | Filtra por categoría. |
| `tipo` | `COSECHA` \| `PLATEO` \| `PODA` \| `FERTILIZACION` \| `SANIDAD` \| `OTROS` | Filtra por tipo (solo aplica a fijas). |
| `tipo_pago` | `POR_PALMA` \| `JORNAL_FIJO` | Filtra por tipo de pago. |
| `es_sistema` | boolean | Filtra fijas vs custom. |
| `estado` | boolean | Filtra activas vs inactivas. |
| `per_page` | integer | Default: 15. |

### Respuesta del select

```json
// GET /labores/select?categoria=PALMA
{
  "data": [
    { "id": 13, "nombre": "Cosecha",       "categoria": "PALMA", "tipo": "COSECHA",       "tipo_pago": "POR_PALMA",   "precio_palma": null,    "es_sistema": true,  "requiere_cosecha_workflow": true },
    { "id": 14, "nombre": "Plateo",        "categoria": "PALMA", "tipo": "PLATEO",        "tipo_pago": "POR_PALMA",   "precio_palma": "50.00", "es_sistema": true,  "requiere_cosecha_workflow": false },
    { "id": 15, "nombre": "Poda",          "categoria": "PALMA", "tipo": "PODA",          "tipo_pago": "POR_PALMA",   "precio_palma": "80.00", "es_sistema": true,  "requiere_cosecha_workflow": false },
    { "id": 16, "nombre": "Fertilización", "categoria": "PALMA", "tipo": "FERTILIZACION", "tipo_pago": "POR_PALMA",   "precio_palma": null,    "es_sistema": true,  "requiere_cosecha_workflow": false },
    { "id": 17, "nombre": "Sanidad",       "categoria": "PALMA", "tipo": "SANIDAD",       "tipo_pago": "JORNAL_FIJO", "precio_palma": null,    "es_sistema": true,  "requiere_cosecha_workflow": false },
    { "id": 18, "nombre": "Otros",         "categoria": "PALMA", "tipo": "OTROS",         "tipo_pago": "JORNAL_FIJO", "precio_palma": null,    "es_sistema": true,  "requiere_cosecha_workflow": false },
    { "id": 32, "nombre": "Resiembra",     "categoria": "PALMA", "tipo": null,            "tipo_pago": "POR_PALMA",   "precio_palma": "1500.00","es_sistema": false, "requiere_cosecha_workflow": false }
  ]
}

// GET /labores/select?categoria=FINCA
{
  "data": [
    { "id": 7, "nombre": "Reparación de portón", "categoria": "FINCA", "tipo": null, "tipo_pago": "JORNAL_FIJO", "precio_palma": "45000.00", "es_sistema": false, "requiere_cosecha_workflow": false },
    { "id": 8, "nombre": "Transporte interno",   "categoria": "FINCA", "tipo": null, "tipo_pago": "JORNAL_FIJO", "precio_palma": "50000.00", "es_sistema": false, "requiere_cosecha_workflow": false }
  ]
}
```

### Crear (POST)

```json
// POST /labores  — labor custom de palma POR_PALMA
{
  "categoria": "PALMA",
  "nombre": "Resiembra",
  "tipo_pago": "POR_PALMA",
  "precio_palma": 1500.00
}

// POST /labores  — labor custom de finca (tipo_pago forzado a JORNAL_FIJO)
{
  "categoria": "FINCA",
  "nombre": "Reparación de portón",
  "precio_palma": 45000.00
}
```

**Respuesta 201:**
```json
{
  "message": "Labor creada correctamente",
  "data": {
    "id": 32,
    "tenant_id": 1,
    "categoria": "PALMA",
    "tipo": null,
    "nombre": "Resiembra",
    "tipo_pago": "POR_PALMA",
    "precio_palma": "1500.00",
    "es_sistema": false,
    "estado": true
  }
}
```

> Los campos `tipo` y `es_sistema` se ignoran si vienen en el body (siempre se fuerzan a `null` y `false` en POST). Las fijas no se crean por API — se siembran al provisionar el tenant.

### Editar (PUT)

**Fija del sistema** — solo `tipo_pago`, `precio_palma`, `estado`:
```json
// PUT /labores/14   (la fija PLATEO)
{
  "tipo_pago": "JORNAL_FIJO",
  "precio_palma": 60000.00
}
```

**Custom** — `nombre`, `tipo_pago` (solo PALMA), `precio_palma`, `estado`:
```json
// PUT /labores/32   (custom de palma)
{
  "nombre": "Resiembra palmas enfermas",
  "tipo_pago": "JORNAL_FIJO",
  "precio_palma": 50000.00,
  "estado": true
}
```

Los campos `categoria`, `tipo` y `es_sistema` son inmutables (silenciosamente descartados si llegan). En labores de FINCA, `tipo_pago` se vuelve a forzar a `JORNAL_FIJO` aunque el cliente envíe otra cosa.

### Reglas

| Campo | Regla |
|---|---|
| `categoria` | Requerido en POST. `PALMA` o `FINCA`. Inmutable tras crear. |
| `nombre` | Requerido en POST. Único por tenant. Max 100 chars. Las fijas tienen nombre canónico inmutable. |
| `tipo_pago` | Requerido en POST si `categoria=PALMA`. FINCA fuerza `JORNAL_FIJO`. |
| `precio_palma` | Opcional. POR_PALMA: precio por palma. JORNAL_FIJO: valor plano. `null` (o `0`) = aún no configurado. Qué pasa con los jornales mientras tanto depende de la labor — ver "Labor sin precio" abajo. |
| `tipo` | Inmutable. Solo aplica a fijas (COSECHA, PLATEO, PODA, FERTILIZACION, SANIDAD, OTROS). Custom siempre `null`. |
| `es_sistema` | Inmutable. POST siempre crea con `false`. |

### Efectos de `tipo_pago` en el cálculo del jornal

| tipo_pago | UI muestra | Servicio calcula |
|---|---|---|
| `POR_PALMA` | Lote + Sublote + Cantidad Palmas | `precio_palma × cantidad_palmas` (FERTILIZACION usa `precio_abono` por rango en lugar de `labor.precio_palma`) |
| `JORNAL_FIJO` | Solo descripción (sin palmas) | `precio_palma` (valor plano) |

> COSECHA POR_PALMA tiene su propio flujo en `/operaciones/{id}/cosechas` + `precios_cosecha` (ver [API_OPERACIONES.md §3.1](./API_OPERACIONES.md)). COSECHA JORNAL_FIJO usa `labor.precio_palma` como valor plano por cuadrilla.

### Labor sin precio — piso del jornal mínimo (2026-12-30)

Una labor con `precio_palma` en `null` o `0` no bloquea la planilla. Lo que vale el jornal de un **colaborador propio de PRODUCCION** depende de la labor:

| Labor | `tipo_pago` | Jornal sin precio |
|---|---|---|
| FINCA, fijas SANIDAD y OTROS, custom de PALMA | `POR_PALMA` o `JORNAL_FIJO` | **Jornal mínimo** del año de la planilla: `salario_minimo / dias_mes_comercial` (58.363,50 en 2026). Valor plano por persona. |
| PLATEO, PODA | `POR_PALMA` | `valor_total = null` (pendiente de precio) |
| PLATEO, PODA, FERTILIZACION | `JORNAL_FIJO` | `0.00` |
| FERTILIZACION | `POR_PALMA` | `null` si ningún rango de `precio_abono` cubre los gramos |

- El salario mínimo sale de **Constantes legales** (`tenant_config.salario_minimo_vigente` para el `anio_vigente`; la tabla legal para los demás años). Si la finca lo tiene en 0, el piso no aplica.
- El valor se fija **al registrar el jornal** y no se recalcula: ponerle precio a la labor después no cambia los jornales ya guardados (para eso está `php artisan jornales:recalcular-en-cero`).
- Para pantallas de precios: una labor de este grupo con el precio vacío **no** paga cero. El texto de ayuda correcto es "Sin precio: se paga el jornal mínimo del día", no "$0".
- No aplica a empleados FIJO (su jornal vale 0) ni a operarios de terceros (manda lo pactado en `tercero_labor_precios`).

Detalle de la regla: [LABORES_JORNALES.md §4.3.1](./LABORES_JORNALES.md).

### Errores específicos

| Código HTTP | Code | Descripción |
|---|---|---|
| 409 | `LABOR_DUPLICADA` | Ya existe una labor con ese nombre en el tenant. |
| 409 | `LABOR_CON_JORNALES` | No se puede eliminar — tiene jornales asociados. |
| 409 | `LABOR_CON_COSECHAS` | No se puede eliminar la labor COSECHA fija — tiene registros de cosecha asociados. |
| 403 | `LABOR_DEL_SISTEMA` | Intento de eliminar una labor fija (`es_sistema=true`). |
| 422 | — | `precio_palma` fuera de rango, `tipo_pago` no reconocido, o `categoria` inválida. |

---

## 5. Promedios por Lote

Historial de promedios kg/gajo por lote. Alimenta el cálculo de pago de cosecha a empleados VARIABLE durante la liquidación de nómina.

Hay **dos tipos de registro** — ambos viven en la misma tabla, diferenciados por `viaje_id`:

| Tipo | `viaje_id` | Quién lo crea | Editable / Eliminable |
|---|---|---|---|
| **Baseline admin** | `NULL` | El admin desde este CRUD | Sí |
| **Generado por viaje** | FK al viaje | Sistema automáticamente al finalizar un viaje homogéneo | No — inmutable |

El admin puede crear varios registros baseline para el mismo lote con fechas distintas. No existe restricción de unicidad por `(lote_id, anio)`.

### Endpoints

| Método   | URL                              | Descripción |
|----------|----------------------------------|-------------|
| `GET`    | `/promedios-lote`                | Listar (paginado). Incluye baseline y auto-generados. |
| `GET`    | `/promedios-lote/{id}`           | Ver detalle. Carga `lote` y `viaje` (si aplica). |
| `POST`   | `/promedios-lote`                | Crear baseline (admin). Siempre crea con `viaje_id = null`. |
| `PUT`    | `/promedios-lote/{id}`           | Editar baseline. Bloquea si `viaje_id IS NOT NULL`. |
| `DELETE` | `/promedios-lote/{id}`           | Eliminar baseline. Bloquea si `viaje_id IS NOT NULL`. |

### Filtros (GET index)

| Parámetro | Tipo    | Descripción |
|-----------|---------|-------------|
| `lote_id` | integer | Filtrar por lote |
| `anio`    | integer | Filtrar por año |
| `fecha_desde` | date | Filtrar desde fecha (inclusive) |
| `fecha_hasta` | date | Filtrar hasta fecha (inclusive) |
| `solo_baseline` | boolean | Si presente, devuelve solo registros con `viaje_id = null` (admin) |
| `solo_viajes`   | boolean | Si presente, devuelve solo registros con `viaje_id IS NOT NULL` (auto) |

### Crear (POST)

```json
// POST /promedios-lote  — baseline admin
{
  "lote_id": 5,
  "promedio": 12.50,
  "anio": 2026,
  "fecha": "2026-01-01"
}
```

| Campo | Tipo | Requerido | Notas |
|---|---|---|---|
| `lote_id` | integer | ✔ | Debe existir en `lotes` |
| `promedio` | decimal(12,4) | ✔ | min: 0, max: 99999999.9999, hasta 4 decimales (`decimal:0,4`). Es kg/gajo: se guarda y se devuelve con 4 decimales (`"14.5557"`). |
| `anio` | integer | ✔ | min: 2000, max: 2100 |
| `fecha` | date | — | Fecha del promedio. Usada por nómina para filtrar registros del período. Si se omite, el registro queda sin fecha y **no entra en el cálculo de nómina por período** (solo sirve como fallback baseline si no hay promedios con fecha en el rango). |

### Editar (PUT)

```json
// PUT /promedios-lote/{id}
{
  "promedio": 13.20,
  "anio": 2026,
  "fecha": "2026-01-15"
}
```

Solo aplica a registros **baseline** (`viaje_id = null`). Campos editables: `promedio`, `anio`, `fecha`. El campo `lote_id` es inmutable.

### Respuesta del detalle (200)

```json
{
  "data": {
    "id": 12,
    "lote_id": 5,
    "viaje_id": null,
    "promedio": "12.50",
    "anio": 2026,
    "fecha": "2026-01-01",
    "lote": { "id": 5, "nombre": "Marsella" },
    "viaje": null
  }
}
```

Para registros generados por viaje, `viaje` incluye `{ id, remision, fecha_viaje }`.

### Errores específicos

| Código HTTP | code | Descripción |
|-------------|------|-------------|
| 409 | `PROMEDIO_DE_VIAJE` | Intento de editar o eliminar un registro generado automáticamente por un viaje (`viaje_id IS NOT NULL`). Estos registros son inmutables. |

---

## 6. Cargos

Puestos de trabajo con tipo de salario (FIJO o VARIABLE).

### Endpoints

| Método   | URL                      | Descripción |
|----------|--------------------------|-------------|
| `GET`    | `/cargos`                | Listar cargos (incluye conteo de empleados) |
| `GET`    | `/cargos/{id}`           | Ver detalle |
| `POST`   | `/cargos`                | Crear cargo |
| `PUT`    | `/cargos/{id}`           | Editar cargo |
| `DELETE` | `/cargos/{id}`           | Eliminar cargo (falla si tiene empleados activos) |

### Filtros adicionales

| Parámetro      | Valores posibles |
|----------------|-----------------|
| `salario_tipo` | `FIJO`, `VARIABLE` |

### Crear / Editar

```json
// POST /cargos
{
  "modalidad_id": 1,
  "nombre": "Jornalero",
  "salario_tipo": "VARIABLE",
  "salario": null
}

// POST /cargos
{
  "modalidad_id": 2,
  "nombre": "Administrador de campo",
  "salario_tipo": "FIJO",
  "salario": 2500000.00
}
```

### Errores específicos

| Código HTTP | code | Descripción |
|-------------|------|-------------|
| 409 | `CARGO_CON_EMPLEADOS` | No se puede eliminar porque tiene empleados activos |

---

## 7. Modalidades de Contrato

Tipos de contrato laboral (indefinido, obra/labor, fijo, prestación de servicios).

### Endpoints

| Método   | URL                          | Descripción |
|----------|------------------------------|-------------|
| `GET`    | `/modalidades`               | Listar modalidades (incluye conteo de cargos) |
| `GET`    | `/modalidades/{id}`          | Ver detalle |
| `POST`   | `/modalidades`               | Crear modalidad |
| `PUT`    | `/modalidades/{id}`          | Editar modalidad |
| `DELETE` | `/modalidades/{id}`          | Eliminar modalidad (falla si tiene cargos activos) |

### Crear / Editar

```json
// POST /modalidades
{
  "nombre": "Contrato a término indefinido",
  "descripcion": "Contrato sin fecha de finalización"
}

// PUT /modalidades/{id}
{
  "nombre": "Indefinido",
  "estado": false
}
```

### Errores específicos

| Código HTTP | code | Descripción |
|-------------|------|-------------|
| 409 | `MODALIDAD_CON_CARGOS` | No se puede eliminar porque tiene cargos activos |

---

## 8. Configuración de Nómina

Configuración del tenant para el módulo de nómina. Solo 2 endpoints (ver y editar).

### Endpoints

| Método | URL                        | Descripción |
|--------|----------------------------|-------------|
| `GET`  | `/configuracion/nomina`    | Ver configuración actual |
| `PUT`  | `/configuracion/nomina`    | Editar campos permitidos |

### Respuesta (GET)

```json
{
  "data": {
    "tipo_pago_nomina": "QUINCENAL",
    "salario_minimo_vigente": 1300000.00,
    "auxilio_transporte": 162000.00,
    "divisor_jornada_mensual": 210,
    "dia_inicio_q1": 1,
    "dia_fin_q1": 15,
    "dia_inicio_q2": 16,
    "dia_fin_q2": 31,
    "complemento_smlv_modo": "POR_PERIODO",
    "moneda": "COP",
    "zona_horaria": "America/Bogota",
    "pais": "CO"
  }
}
```

### Editar (PUT)

Editables: los campos listados abajo. Los demás (`moneda`, `zona_horaria`, `pais`) son de solo lectura.

> **El PUT acepta payloads parciales (todos los campos son `sometimes`).** El frontend está dividido en varias vistas y cada una manda **solo los campos que controla** — no es necesario re-enviar el resto. La validación cruzada de fechas combina lo que llega con los valores actuales en BD, así que mandar un único campo es seguro y no produce falsos `CORTE_QUINCENA_INVALIDO`.

#### Payloads por vista del frontend

```json
// Vista "Periodicidad de la Nómina" — solo periodicidad + fechas de corte
PUT /configuracion/nomina
{
  "tipo_pago_nomina": "QUINCENAL",
  "dia_inicio_q1": 1,
  "dia_fin_q1": 15,
  "dia_inicio_q2": 16,
  "dia_fin_q2": 30
}
```

```json
// Vista "Jornada Laboral Semanal" — solo el divisor
PUT /configuracion/nomina
{ "divisor_jornada_mensual": 210 }
```

```json
// Vista "Constantes Legales" (cuando aplique) — solo SMLV + auxilio
PUT /configuracion/nomina
{
  "salario_minimo_vigente": 1300000.00,
  "auxilio_transporte": 162000.00
}
```

```json
// Vista "Complemento de salario mínimo" (2026-12-01) — solo la regla
PUT /configuracion/nomina
{ "complemento_smlv_modo": "CIERRE_DE_MES" }
```

```json
// Payload completo (también válido, p.ej. desde un único formulario)
PUT /configuracion/nomina
{
  "tipo_pago_nomina": "QUINCENAL",
  "salario_minimo_vigente": 1300000.00,
  "auxilio_transporte": 162000.00,
  "divisor_jornada_mensual": 210,
  "dia_inicio_q1": 1,
  "dia_fin_q1": 15,
  "dia_inicio_q2": 16,
  "dia_fin_q2": 30
}
```

| Campo | Tipo | Valores |
|-------|------|---------|
| `tipo_pago_nomina` | string | `QUINCENAL` o `MENSUAL` |
| `salario_minimo_vigente` | decimal | Salario mínimo legal vigente |
| `auxilio_transporte` | decimal | Auxilio de transporte vigente |
| `divisor_jornada_mensual` | integer (1-480) | Divisor mensual para calcular `valor_hora = base / divisor`. Valores típicos: **`210` (42h/sem, Ley 2101/2021 — default vigente)** y `240` (48h/sem, CST tradicional / postura MinTrabajo). Para PRODUCCION la base es `jornales+cosecha del período`; para FIJO es `salario_base` — ver [API_HORAS_EXTRA §2.3](./API_HORAS_EXTRA.md). |
| `horas_semanales` | integer (1-96) | **Alias conveniente de `divisor_jornada_mensual`** — acepta cualquier número de horas semanales y el backend calcula `divisor = horas × 5`. Si se envían ambos campos, `horas_semanales` tiene prioridad. |
| `dia_inicio_q1` | integer (1-31) | Día de inicio de la 1ª quincena. Default `1`. |
| `dia_fin_q1` | integer (1-31) | Día de fin de la 1ª quincena. Default `15`. Debe ser ≥ `dia_inicio_q1`. |
| `dia_inicio_q2` | integer (1-31) | Día de inicio de la 2ª quincena. Default `16`. Debe ser > `dia_fin_q1` (sin solapamiento). |
| `dia_fin_q2` | integer (1-31) | Día de fin de la 2ª quincena. Default `31`. Debe ser ≥ `dia_inicio_q2`. **Si supera el último día del mes, se clampea automáticamente** (ej. `31` en febrero → 28/29). |
| `complemento_smlv_modo` | string | 🆕 (2026-12-01) `POR_PERIODO` (default) o `CIERRE_DE_MES`. Cómo arranca el interruptor "Aplicar complemento de salario mínimo" en la liquidación de cada colaborador de PRODUCCION. Ver la sección siguiente. 422 con otro valor. |

### 🆕 Complemento de salario mínimo — `complemento_smlv_modo` (2026-12-01)

A un colaborador de PRODUCCION que no alcanza el salario mínimo proporcional a sus días, la nómina le paga la diferencia (el "complemento", CST arts. 145-146). El liquidador decide por colaborador si lo aplica, con un interruptor en el editor de liquidación. Este campo define **cómo arranca ese interruptor**; no lo bloquea: el usuario puede cambiarlo fila por fila en cualquier nómina.

| Valor | Nóminas intermedias (1ª quincena, cortes a la medida) | Nómina que cierra el mes (termina el último día del mes) |
|---|---|---|
| `POR_PERIODO` (default) | Encendido: paga el complemento de esa nómina | Encendido |
| `CIERRE_DE_MES` | **Apagado**: no paga complemento | Encendido |

En los dos modos, la nómina que cierra el mes calcula el complemento sobre el **mes acumulado**: paga lo que le falta al mes completo, contando lo ganado y lo ya pagado en las nóminas anteriores del mes.

**Para que una empresa pague el complemento solo al cierre de mes** (el ajuste pedido el 2026-12-01), el valor debe ser `CIERRE_DE_MES`:

```json
PUT /configuracion/nomina
{ "complemento_smlv_modo": "CIERRE_DE_MES" }
```

- Toda empresa nace y queda en `POR_PERIODO` tras la migración; el cambio se hace una vez por empresa.
- Aplica desde la siguiente liquidación. No modifica filas ya liquidadas: una fila liquidada conserva la decisión con la que se guardó.
- El cambio queda en la auditoría de configuración.

Detalle del cálculo, del interruptor y de los avisos: [API_NOMINA.md](./API_NOMINA.md) §5.1 (`garantia_smlv`), §6.1 (cierre) y §9.2. Entrega para el front: [ENTREGA_FRONT_COMPLEMENTO_SMLV.md](./ENTREGA_FRONT_COMPLEMENTO_SMLV.md).

### Notas para la UI de Configuración → Nómina

- **Jornada Laboral Semanal:** el GET ahora devuelve `horas_semanales` (48 o 42) junto con `divisor_jornada_mensual`. El frontend puede enviar `horas_semanales` directamente en el PUT — el backend lo convierte a `divisor_jornada_mensual` internamente.
- **Fechas de Corte (1ª/2ª quincena):** los 4 dropdowns son **editables**. El motor `Nomina::calcularRangoFechas()` los lee al crear cada nómina nueva. Las nóminas históricas conservan su `fecha_inicio`/`fecha_fin` originales (no se recalculan al cambiar la config). Si el admin pone valores que se solapan o invierten, el endpoint devuelve **422 `CORTE_QUINCENA_INVALIDO`** con los errores por campo.

### Errores específicos

| Código HTTP | code | Descripción |
|---|---|---|
| 422 | `CORTE_QUINCENA_INVALIDO` | Los días de quincena no son coherentes (`dia_fin_q1 < dia_inicio_q1`, solapamiento Q1/Q2, o `dia_fin_q2 < dia_inicio_q2`). |
| 422 | `ANIO_VIGENTE_VENCIDO` / `ANIO_VIGENTE_NO_COINCIDE` | 🆕 2026-12-14. Se cambia `salario_minimo_vigente` con el año vigente vencido, o con el valor legal de otro año. Error en `errors.salario_minimo_vigente[]` + `anio_sugerido`; el año se cambia en constantes legales (§14). |

---

## 9. Precios de Cosecha

Precio por kilogramo de fruto cosechado, por lote y año. Un lote solo puede tener un precio por año.

### Endpoints

| Método   | URL                              | Descripción |
|----------|----------------------------------|-------------|
| `GET`    | `/precios-cosecha`               | Listar precios de cosecha |
| `GET`    | `/precios-cosecha/{id}`          | Ver detalle |
| `POST`   | `/precios-cosecha`               | Crear precio de cosecha |
| `PUT`    | `/precios-cosecha/{id}`          | Editar precio de cosecha |
| `DELETE` | `/precios-cosecha/{id}`          | Eliminar precio de cosecha |

### Filtros (GET index)

| Parámetro | Tipo    | Descripción |
|-----------|---------|-------------|
| `lote_id` | integer | Filtra por lote |
| `anio`    | integer | Filtra por año |
| `per_page`| integer | Registros por página (default: 15) |

### Crear (POST)

```json
{
  "lote_id": 1,
  "precio": 450.50,
  "anio": 2026
}
```

| Campo     | Tipo    | Requerido | Validación |
|-----------|---------|-----------|------------|
| `lote_id` | integer | **Sí**    | Debe existir en `lotes` |
| `precio`  | decimal | **Sí**    | min: 0, max: 99999999.99 |
| `anio`    | integer | **Sí**    | min: 2000, max: 2100 |

### Editar (PUT)

```json
{
  "precio": 500.00,
  "anio": 2026
}
```

Ambos campos son opcionales (`sometimes`). Si cambia el año, se valida unicidad lote+año.

### Respuesta 201 (crear) / 200 (editar)

```json
{
  "message": "Precio de cosecha creado correctamente",
  "data": {
    "id": 1,
    "lote_id": 1,
    "precio": "450.50",
    "anio": 2026,
    "lote": {
      "id": 1,
      "nombre": "Lote Norte"
    }
  }
}
```

### Errores específicos

| Código HTTP | code | Descripción |
|-------------|------|-------------|
| 409 | `PRECIO_COSECHA_DUPLICADO` | Ya existe un precio para este lote en el año indicado |

---

## 10. Auditoría del Tenant

Historial de acciones realizadas dentro de la finca. Solo lectura — los registros se generan automáticamente al crear, editar o eliminar recursos.

### Endpoints

| Método | URL                      | Descripción |
|--------|--------------------------|-------------|
| `GET`  | `/auditorias`            | Listar historial de auditoría |
| `GET`  | `/auditorias/{id}`       | Ver detalle de un registro |

### Filtros (GET index)

| Parámetro     | Tipo    | Descripción |
|---------------|---------|-------------|
| `search`      | string  | Busca en usuario, correo, observaciones y módulo |
| `accion`      | string  | Filtra por tipo de acción (`CREAR`, `EDITAR`, `ELIMINAR`, etc.) |
| `modulo`      | string  | Filtra por módulo (`LINEAS`, `PALMAS`, `USERS`, etc.) |
| `user_id`     | integer | Filtra por ID del usuario que realizó la acción |
| `fecha_desde` | date    | Fecha inicio (formato `YYYY-MM-DD`) |
| `fecha_hasta` | date    | Fecha fin (formato `YYYY-MM-DD`) |
| `sort_by`     | string  | Ordenar por: `created_at`, `accion`, `modulo`, `usuario` (default: `created_at`) |
| `sort_dir`    | string  | Dirección: `asc` o `desc` (default: `desc`) |
| `per_page`    | integer | Registros por página (default: 15) |
| `page`        | integer | Página actual |

### Respuesta del listado (200)

```json
{
  "data": [
    {
      "id": 45,
      "accion": "CREAR",
      "fecha": "30/03/2026 14:30:00",
      "usuario": "Juan Pérez",
      "correo": "juan@finca.com",
      "modulo": "LINEAS",
      "observaciones": "Se crearon 3 línea(s) con 95 palmas en sublote 'Sublote A1'",
      "direccion_ip": "192.168.1.100",
      "user_agent": "Mozilla/5.0 ...",
      "datos_anteriores": null,
      "datos_nuevos": { "..." }
    }
  ],
  "current_page": 1,
  "last_page": 5,
  "per_page": 15,
  "total": 72
}
```

### Respuesta del detalle (200)

```json
{
  "data": {
    "id": 45,
    "accion": "CREAR",
    "fecha": "30/03/2026 14:30:00",
    "usuario": "Juan Pérez",
    "correo": "juan@finca.com",
    "modulo": "LINEAS",
    "observaciones": "Se crearon 3 línea(s) con 95 palmas en sublote 'Sublote A1'",
    "direccion_ip": "192.168.1.100",
    "user_agent": "Mozilla/5.0 ...",
    "datos_anteriores": null,
    "datos_nuevos": { "..." },
    "created_at": "2026-03-30T14:30:00.000000Z"
  }
}
```

### Tipos de acción

| Acción                  | Descripción |
|-------------------------|-------------|
| `CREAR`                 | Creación de un registro |
| `EDITAR`                | Edición de un registro |
| `ELIMINAR`              | Eliminación de un registro |
| `ACTUALIZAR_PERMISOS`   | Cambio de permisos de usuario |
| `REVOCAR_PERMISOS`      | Revocación de permisos |

---

## 11. Tipos de Hora Extra

Catálogo paramétrico por tenant con los 7 tipos de hora extra reconocidos por la legislación laboral colombiana (Código Sustantivo del Trabajo arts. 168, 179, Ley 789/2002 art. 26 y **Ley 2466 de 2025** — recargo dominical 75% → 90%). Usado por el Paso 4 del wizard de Planilla del Día.

### Endpoints

| Método   | URL                                | Descripción |
|----------|------------------------------------|-------------|
| `GET`    | `/tipos-hora-extra/codigos`        | Lista estática de los 7 códigos legales colombianos (sin paginación, sin DB). Útil para poblar el selector de `codigo` al crear un nuevo tipo. Permiso: `configuracion.editar`. |
| `GET`    | `/tipos-hora-extra/select`         | Dropdown del wizard (sin paginación). Permiso especial: `configuracion.editar` **o** `operaciones.crear` **o** `operaciones.editar`. |
| `GET`    | `/tipos-hora-extra`                | Listar (paginado). |
| `GET`    | `/tipos-hora-extra/{id}`           | Ver detalle. |
| `POST`   | `/tipos-hora-extra`                | Crear. |
| `PUT`    | `/tipos-hora-extra/{id}`           | Actualizar. |
| `DELETE` | `/tipos-hora-extra/{id}`           | Eliminar. Falla con 409 `TIPO_HORA_EXTRA_CON_REGISTROS` si hay horas extras asociadas. |

### Respuesta de `/codigos`

```json
{
  "data": [
    { "codigo": "HED",  "nombre": "Hora Extra Diurna",                     "descripcion": "6:00 AM – 9:00 PM, días hábiles",        "es_extra": true,  "paga_hora_completa": true,  "porcentaje_recargo":  25.00 },
    { "codigo": "HEN",  "nombre": "Hora Extra Nocturna",                   "descripcion": "9:00 PM – 6:00 AM, días hábiles",        "es_extra": true,  "paga_hora_completa": true,  "porcentaje_recargo":  75.00 },
    { "codigo": "RN",   "nombre": "Recargo Nocturno",                      "descripcion": "9:00 PM – 6:00 AM (dentro de jornada)", "es_extra": false, "paga_hora_completa": false, "porcentaje_recargo":  35.00 },
    { "codigo": "HRD",  "nombre": "Hora Ordinaria Dominical/Festivo",      "descripcion": "Jornada ordinaria en domingo o festivo", "es_extra": false, "paga_hora_completa": true,  "porcentaje_recargo":  90.00 },
    { "codigo": "HEDF", "nombre": "Hora Extra Diurna Dominical/Festivo",   "descripcion": "6:00 AM – 9:00 PM en domingo o festivo", "es_extra": true,  "paga_hora_completa": true,  "porcentaje_recargo": 115.00 },
    { "codigo": "HENF", "nombre": "Hora Extra Nocturna Dominical/Festivo", "descripcion": "9:00 PM – 6:00 AM en domingo o festivo", "es_extra": true,  "paga_hora_completa": true,  "porcentaje_recargo": 165.00 },
    { "codigo": "RND",  "nombre": "Recargo Nocturno Dominical/Festivo",    "descripcion": "Jornada ordinaria nocturna en festivo",  "es_extra": false, "paga_hora_completa": false, "porcentaje_recargo": 125.00 }
  ]
}
```

> `es_extra`, `paga_hora_completa` y `porcentaje_recargo` están incluidos para que el frontend pueda **pre-llenar automáticamente** el formulario al seleccionar un código en el modal "Nuevo Tipo de Hora Extra". Los valores de `porcentaje_recargo` corresponden a la **Ley 2466 de 2025** para los tipos dominicales/festivos.

### Campos

| Campo | Tipo | Requerido al crear | Descripción |
|---|---|---|---|
| `codigo` | string(10) | ✔ | Uno de `HED`, `HEN`, `RN`, `HRD`, `HEDF`, `HENF`, `RND`. Único por tenant. |
| `nombre` | string(100) | ✔ | Nombre legible. |
| `porcentaje_recargo` | decimal(5,2) | ✔ | Porcentaje adicional sobre la hora ordinaria (0-200). |
| `franja_horaria` | enum | ✔ | `DIURNO`, `NOCTURNO` o `MIXTO`. |
| `aplica_festivo` | boolean | — | Default `false`. |
| `es_extra` | boolean | — | Default `true`. `false` para RN/RND (solo recargos). |
| `paga_hora_completa` | boolean | — | Default `true`. Si `false`, se paga solo el recargo (no la hora ordinaria). |
| `descripcion` | string(150) | — | Texto libre para la UI (ej. "Lunes a sábado 6:00 AM - 9:00 PM"). Solo display, no afecta cálculo. Sembrado por defecto en los 7 tipos. |
| `estado` | boolean | — | Default `true`. |

### Valores sembrados por default

| codigo | nombre | % | franja | festivo | es_extra | paga_hora_completa |
|---|---|---|---|---|---|---|
| HED  | Hora Extra Diurna (6am-9pm)             |  25.00 | DIURNO   | false | true  | true  |
| HEN  | Hora Extra Nocturna (9pm-6am)           |  75.00 | NOCTURNO | false | true  | true  |
| RN   | Recargo Nocturno                        |  35.00 | NOCTURNO | false | false | false |
| HRD  | Hora Ordinaria Dominical/Festivo        |  **90.00** ¹ | DIURNO   | true  | false | true  |
| HEDF | Hora Extra Diurna Dominical/Festivo     | **115.00** ¹ | DIURNO   | true  | true  | true  |
| HENF | Hora Extra Nocturna Dominical/Festivo   | **165.00** ¹ | NOCTURNO | true  | true  | true  |
| RND  | Recargo Nocturno Dominical/Festivo      | **125.00** ¹ | NOCTURNO | true  | false | false |

> ¹ **Ley 2466 de 2025**: el recargo dominical/festivo subió de 75% a **90%**. Los tipos compuestos se recalculan sobre la nueva base. Migración idempotente aplicada por `2026_06_05_000003_update_tipos_hora_extra_ley2466.php`.

Documentación completa del módulo (registros, máquina de estados, integración con nómina, fórmulas): [API_HORAS_EXTRA.md](./API_HORAS_EXTRA.md).

---

## 12. Paramétricas del Colaborador (EPS, Fondos de Pensión, Fondos de Cesantías, ARL, Entidades Bancarias)

Cinco catálogos paramétricos por tenant que alimentan los selectores del formulario de creación/edición de colaboradores. El **empleado guarda el `nombre`** seleccionado (no el `id`), por lo que renombrar o eliminar una entrada del catálogo NO afecta los empleados ya creados — preservando el histórico.

Las cinco paramétricas comparten exactamente el mismo schema y comportamiento; varían solo en los nombres de tabla y URLs.

### Endpoints

Cada paramétrica expone 6 endpoints (5 CRUD + 1 select):

| Recurso | URL base | Modelo | Tabla |
|---------|----------|--------|-------|
| EPS | `/eps` | `Eps` | `eps` |
| Fondos de Pensión | `/fondos-pension` | `FondoPension` | `fondos_pension` |
| Fondos de Cesantías | `/fondos-cesantias` | `FondoCesantias` | `fondos_cesantias` |
| ARL | `/arl` | `Arl` | `arl` |
| Entidades Bancarias | `/entidades-bancarias` | `EntidadBancaria` | `entidades_bancarias` |

| Método | URL | Permiso | Descripción |
|--------|-----|---------|-------------|
| `GET` | `/{recurso}/select` | `configuracion.editar` **o** `colaboradores.{ver|crear|editar}` | Dropdown sin paginación (solo activos). |
| `GET` | `/{recurso}` | `configuracion.editar` | Listar paginado. |
| `GET` | `/{recurso}/{id}` | `configuracion.editar` | Ver detalle. |
| `POST` | `/{recurso}` | `configuracion.editar` | Crear. |
| `PUT` | `/{recurso}/{id}` | `configuracion.editar` | Actualizar. |
| `DELETE` | `/{recurso}/{id}` | `configuracion.editar` | Eliminar. |

### Campos

| Campo | Tipo | Requerido al crear | Descripción |
|-------|------|--------------------|-------------|
| `nombre` | string(100) | ✔ | Único por tenant. |
| `codigo` | string(10) | — | **Solo Entidades Bancarias.** Código del banco (ej. `001` para Bancolombia). Opcional. |
| `contacto` | string(50) | — | **Solo Entidades Bancarias.** Línea de atención / contacto. Opcional. |
| `estado` | boolean | — | Default `true`. |

> EPS, ARL, Fondos de Pensión y Fondos de Cesantías **no** tienen `codigo`/`contacto` — son exclusivos de Entidades Bancarias.

### Crear / Editar

```json
// POST /eps
{ "nombre": "Sura" }

// PUT /eps/{id}
{ "nombre": "Sura EPS", "estado": false }

// POST /entidades-bancarias
{ "nombre": "Bancolombia", "codigo": "001", "contacto": "01-8000-912345" }

// PUT /entidades-bancarias/{id}
{ "codigo": "007", "contacto": null }
```

### Respuesta del select

```json
// GET /eps/select  (mismo formato para /arl/select, /fondos-pension/select y /fondos-cesantias/select)
{
  "data": [
    { "id": 1, "nombre": "Sura" },
    { "id": 2, "nombre": "Sanitas" }
  ]
}

// GET /entidades-bancarias/select
{
  "data": [
    { "id": 1, "nombre": "Bancolombia",    "codigo": "001", "contacto": "01-8000-912345" },
    { "id": 2, "nombre": "Banco de Bogotá", "codigo": "002", "contacto": "01-8000-911111" }
  ]
}
```

> Sin paginación. Devuelve solo activos. Ordenado alfabéticamente por `nombre`. El frontend toma el `nombre` y lo envía en el campo correspondiente del payload de `POST /colaboradores` (`eps`, `fondo_pension`, `fondo_cesantias`, `arl`, `entidad_bancaria`).

### Provisionamiento al crear tenant

Al crear un tenant nuevo desde `POST /api/admin/tenants`, el backend siembra automáticamente las cinco paramétricas con un catálogo inicial vigente para Colombia (EPS, fondos de pensión, fondos de cesantías, ARLs, bancos). El admin del tenant puede editarlo libremente desde Configuración.

Las listas iniciales viven en constantes del modelo:
- `App\Models\Eps::INICIALES` (17 EPS)
- `App\Models\FondoPension::INICIALES` (5 fondos)
- `App\Models\FondoCesantias::INICIALES` (5 fondos de cesantías)
- `App\Models\Arl::INICIALES` (9 ARLs)
- `App\Models\EntidadBancaria::INICIALES` (23 entidades)

Para sembrarlas en fincas existentes (idempotente):
```bash
php artisan db:seed --class=ParametricasColaboradorSeeder
```

### Nota documental

El consumo desde el formulario del colaborador (qué select va con qué campo del payload) está documentado en [API_COLABORADORES.md § Paramétricas del Colaborador](./API_COLABORADORES.md).

---

## 13. Info Empresa

Datos de identificación de la empresa, representante legal y ubicación/contacto. Corresponde a la sección **Configuración → Info Empresa** del frontend.

### Endpoints

| Método | URL | Descripción |
|--------|-----|-------------|
| `GET`  | `/configuracion/info-empresa` | Ver datos actuales de la empresa |
| `PUT`  | `/configuracion/info-empresa` | Editar datos de la empresa |

> El endpoint legacy `PUT /configuracion/finca` sigue activo como alias.

> **Content-Type — excepción a la cabecera global de esta doc.** Sin logo, el `PUT` va como `application/json`. **Con logo, el request debe enviarse como `POST` con el campo `_method=PUT` y `multipart/form-data`.** PHP solo procesa cuerpos multipart en peticiones `POST`: un `PUT` real con `FormData` llega al backend sin campos ni archivo y responde **422 `NO_DATA`**. Laravel enruta el `POST` + `_method=PUT` al mismo endpoint. Es el mismo patrón del avatar del colaborador ([API_COLABORADORES.md](./API_COLABORADORES.md)).

### Respuesta (GET)

```json
{
  "data": {
    "id": 1,
    "nombre": "AGRO CAMPO S.A.S.",
    "tipo_persona": "JURIDICA",
    "nit": "900.123.456-7",
    "razon_social": "AGRO CAMPO S.A.S.",
    "nombre_comercial": null,
    "actividad_economica": "Cultivo de palma para aceite",
    "representante_nombre": "Juan Carlos Pérez Gómez",
    "representante_cedula": "16.123.456",
    "representante_cargo": "Gerente General",
    "direccion": "Km 5 Vía Palmira - Candelaria",
    "departamento": "Valle del Cauca",
    "municipio": "Palmira",
    "correo_contacto": "contacto@agrocampo.com",
    "telefono": "+57 300 123 4567",
    "telefono_fijo": "+57 (2) 123 4567",
    "sitio_web": "www.agrocampo.com",
    "logo_url": "https://api.tu-dominio.com/storage/tenants/1/logo/abc123.png"
  }
}
```

> `logo_url` es la URL pública **absoluta** del logo, o **`null` si la finca no ha cargado logo** (nunca una URL vacía). Es exactamente el mismo valor que llega en `tenant.logo_url` del login, `select-tenant` y `/me` ([API_AUTH_FINCA.md](./API_AUTH_FINCA.md)), así que el front puede usar cualquiera de las dos fuentes para pintar el logo en el header.

### Editar (PUT)

Todos los campos son opcionales (`sometimes`): enviar solo lo que cambie. `nombre` es obligatorio si `tipo_persona = NATURAL` y `razon_social` si `tipo_persona = JURIDICA`.

| Campo | Tipo | Descripción |
|-------|------|-------------|
| `nombre` | string(100) | Nombre de la empresa. En persona natural: nombre completo del titular (nombres + apellidos) |
| `tipo_persona` | string | `NATURAL` o `JURIDICA` |
| `nit` | string(20) | Número de identificación, único por tenant: NIT (jurídica) o cédula (natural) |
| `razon_social` | string(200) | Razón social (persona jurídica) |
| `nombre_comercial` | string(200) \| null | Nombre comercial (persona natural; equivale a la razón social). Opcional: vacío o `null` lo borra y la finca se presenta con `nombre` |
| `actividad_economica` | string(200) | Actividad económica principal |
| `representante_nombre` | string(200) | Nombre completo del representante legal (persona jurídica) |
| `representante_cedula` | string(20) | Cédula del representante legal (persona jurídica) |
| `representante_cargo` | string(100) | Cargo del representante legal (persona jurídica) |
| `direccion` | string(200) | Dirección física |
| `departamento` | string(100) | Departamento |
| `municipio` | string(100) | Municipio |
| `correo_contacto` | email(100) | Correo electrónico de contacto |
| `telefono` | string(20) | Celular |
| `telefono_fijo` | string(20) | Teléfono fijo |
| `sitio_web` | string(200) | Sitio web |
| `logo` | file | Imagen del logo (jpeg/jpg/png/webp, máx 2MB). Va **solo** en `multipart/form-data` con `POST` + `_method=PUT` (ver nota arriba). El campo se llama `logo`, no `logo_url`. |

> **Persona natural vs. jurídica en los PDF.** Los desprendibles identifican al empleador según `tipo_persona`: la jurídica sale con `razon_social` y `NIT …`; la natural con `nombre_comercial` (o `nombre`) y `C.C. …`, y el pie agrega el nombre completo del titular cuando hay nombre comercial. El mapeo campo a campo del formulario está en [API_CONFIGURACION_PERFIL.md](./API_CONFIGURACION_PERFIL.md#persona-jurídica-y-persona-natural-qué-va-en-cada-campo).

### Subir o cambiar el logo

```javascript
const fd = new FormData();
fd.append('_method', 'PUT');          // obligatorio: PHP no procesa multipart en un PUT real
fd.append('logo', logoFile);          // input.files[0]; puede ir solo, sin más campos
fd.append('nombre', 'AGRO CAMPO S.A.S.'); // opcional: texto y logo en el mismo request

// No fijar Content-Type a mano: axios pone multipart/form-data con el boundary correcto.
const { data } = await axios.post('/api/v1/tenant/configuracion/info-empresa', fd, {
  headers: { Authorization: `Bearer ${token}`, 'X-Tenant-Id': tenantId },
});

tenantStore.logo_url = data.data.logo_url; // ya es la URL pública final, lista para el <img>
```

Reglas del logo:

- Se guarda en el disco público en `tenants/{tenant_id}/logo/` con nombre aleatorio; **el logo anterior se borra** al subir uno nuevo, así que no hace falta cache-busting.
- La respuesta del `PUT` devuelve el objeto completo con el nuevo `logo_url`; con eso el front actualiza el store sin volver a llamar a `/me`.
- No existe endpoint para **quitar** el logo: solo se reemplaza.
- El servidor debe tener el enlace `public/storage` (`php artisan storage:link`); sin él las URLs responden 404.

### Errores específicos

| Código HTTP | code | Descripción |
|-------------|------|-------------|
| 422 | `NIT_DUPLICATED` | Ya existe otra finca con el mismo NIT |
| 422 | `NO_DATA` | No llegó ningún campo. Causa típica: `FormData` enviado con `PUT` real en vez de `POST` + `_method=PUT`. |
| 422 | — | `logo` no es imagen, formato distinto de jpeg/jpg/png/webp, o supera 2MB (`errors.logo`). |

---

## 14. Constantes Legales

Parámetros legales colombianos por tenant: año fiscal, SMMLV, auxilio de transporte, cesantías, primas de servicio, vacaciones y días comerciales. Corresponde a la sub-sección **Configuración → Legal → Constantes Legales**.

### Endpoints

| Método | URL | Descripción |
|--------|-----|-------------|
| `GET`  | `/configuracion/constantes-legales` | Ver constantes actuales |
| `PUT`  | `/configuracion/constantes-legales` | Editar constantes |

### Respuesta (GET)

```json
{
  "data": {
    "anio_vigente": 2026,
    "salario_minimo_vigente": "1750905.00",
    "auxilio_transporte": "249095.00",
    "tasa_interes_cesantias": "12.00",
    "fecha_limite_consignacion_cesantias": "14 de febrero",
    "fecha_limite_pago_intereses_cesantias": "31 de enero",
    "fecha_limite_prima_primer_semestre": "30 de junio",
    "fecha_limite_prima_segundo_semestre": "20 de diciembre",
    "dias_vacaciones_anuales": 15,
    "dias_anio_comercial": 360,
    "dias_mes_comercial": 30,
    "liq_auxilio_modo": "DEVENGADO_REAL",
    "liq_intereses_dias_modo": "DIAS_VINCULACION",
    "liq_descontar_suspensiones": true,
    "liq_promedio_excluye_incapacidad": true,
    "liq_prima_descontar_suspensiones": false,
    "liq_vacaciones_sabado_habil": true,
    "liq_vacaciones_anticipadas": false,
    "liq_vacaciones_descontar_suspensiones": true,
    "liq_descontar_ausencias_injustificadas": true,
    "liq_prima_descontar_ausencias_injustificadas": true,
    "liq_vacaciones_descontar_ausencias_injustificadas": true,
    "uvt_vigente": "52374.00",
    "liq_final_deducir_seguridad_social": true,
    "liq_final_descontar_prestamos": true
  }
}
```

### Editar (PUT)

Todos los campos son opcionales (`sometimes`).

| Campo | Tipo | Valores / Rango | Descripción |
|-------|------|-----------------|-------------|
| `anio_vigente` | integer | 2020–2100 | Año al que corresponden `salario_minimo_vigente` y `auxilio_transporte`. 🆕 2026-12-14: decide con qué valores se calcula lo de **otros** años (ver "Año vigente y valores por año") |
| `salario_minimo_vigente` | decimal | min:0 | SMMLV vigente (COP) |
| `auxilio_transporte` | decimal | min:0 | Auxilio de transporte mensual (COP) |
| `tasa_interes_cesantias` | decimal | 0–100 | Tasa de interés anual sobre cesantías (%) |
| `fecha_limite_consignacion_cesantias` | string(50) | — | Fecha límite de consignación de cesantías (ej: "14 de febrero") |
| `fecha_limite_pago_intereses_cesantias` | string(50) | — | Fecha límite de pago de intereses de cesantías (ej: "31 de enero") |
| `fecha_limite_prima_primer_semestre` | string(50) | — | Fecha límite prima 1er semestre (ej: "30 de junio") |
| `fecha_limite_prima_segundo_semestre` | string(50) | — | Fecha límite prima 2do semestre (ej: "20 de diciembre") |
| `dias_vacaciones_anuales` | integer | 1–365 | Días de vacaciones remuneradas anuales (CST: 15) |
| `dias_anio_comercial` | integer | 1–999 | Días del año comercial para cálculos (estándar: 360) |
| `dias_mes_comercial` | integer | 1–99 | Días del mes comercial para cálculos (estándar: 30) |
| `liq_auxilio_modo` | string | `DEVENGADO_REAL` \| `MENSUAL_COMPLETO` | Cómo entra el auxilio de transporte en la base de cesantías/intereses/prima. `DEVENGADO_REAL` (default): suma lo pagado en las nóminas cerradas del período (el auxilio se causa por día de servicio, Dec. 1258/1959 art. 5). `MENSUAL_COMPLETO`: valor mensual vigente completo si el colaborador tiene derecho (≤ 2 SMLV y `subsidio_transporte`); pro-trabajador, mayor costo. |
| `liq_intereses_dias_modo` | string | `DIAS_VINCULACION` \| `DIAS_COMPUTADOS` | Días de la fórmula de intereses de cesantías. `DIAS_VINCULACION` (default): fracción de año de vínculo (Ley 52/1975); las suspensiones ya redujeron la cesantía y no se descuentan dos veces. `DIAS_COMPUTADOS`: los mismos días de la cesantía (paga menos; sin respaldo en el art. 53 CST). |
| `liq_descontar_suspensiones` | boolean | — | Si las **suspensiones disciplinarias** descuentan días de cesantías (CST art. 53: "pueden descontarse", es una facultad). Desde el 2026-12-21 el permiso no remunerado **no** descuenta en ninguna prestación, con este parámetro como esté; antes descontaba igual que la suspensión ([API_LIQUIDACIONES.md](./API_LIQUIDACIONES.md) v1.18). Default `true`. Se aplica igual todos los años y queda congelado en cada período. |
| `liq_promedio_excluye_incapacidad` | boolean | — | Si los días de incapacidad EPS/ARL y licencias de maternidad/paternidad se excluyen del divisor del promedio salarial (base = "salario normal", CST art. 227). Default `true`. Con `false` el promedio incluye esos días (CSJ SL1659-2025 solo obliga a excluir suspensiones). |
| `liq_prima_descontar_suspensiones` | boolean | — | **Prima de servicios (PR-L7).** Si las suspensiones disciplinarias descuentan días de la **prima** (desde el 2026-12-21 el permiso no remunerado ya no entra: no descuenta nunca). Parámetro propio porque la doctrina está dividida: la CSJ Sala Laboral (18-sep-1980 y 9-nov-1990) sostiene que el art. 53 CST es taxativo y no autoriza el descuento en la prima; el Concepto Mintrabajo 55765/2021 sostiene que el art. 306 paga "proporcionalmente al tiempo trabajado". Default **`false`** (posición jurisprudencial, sin riesgo de reliquidación). Independiente de `liq_descontar_suspensiones` (cesantías). Congelado en cada período de prima y explicado en el comprobante. Neutro en valor para PRODUCCION con `DEVENGADO_REAL` (ambas vías dan Σ devengado ÷ 12); solo cambia la prima del FIJO. |
| `liq_vacaciones_sabado_habil` | boolean | — | **Vacaciones (PR-L8).** Si el sábado cuenta como día hábil al contar los 15 días de vacaciones (CST art. 186). Domingos y festivos (Ley 51/1983) nunca cuentan; el sábado cuenta si la jornada de la empresa lo incluye (Mintrabajo). Default **`true`** (las fincas operan de lunes a sábado). Con `false`, 15 hábiles desde un lunes terminan 4 días calendario más tarde y se pagan más días. Congelado en `vacaciones.parametros_snapshot` de cada liquidación. |
| `liq_vacaciones_anticipadas` | boolean | — | **Vacaciones (PR-L8).** Si se pueden liquidar días del período de causación **en curso** (lo causado proporcionalmente, nunca más). Default **`false`**: solo se liquidan períodos completos. Con `true` la liquidación avisa con `VACACIONES_ANTICIPADAS`; es riesgo del empleador porque si el trabajador se retira antes no puede exigírsele reintegro (Concepto Mintrabajo 14188). Congelado en `vacaciones.parametros_snapshot`. |
| `liq_vacaciones_descontar_suspensiones` | boolean | — | **Descuento de días (2026-12-21).** Si las suspensiones disciplinarias descuentan tiempo de causación de **vacaciones** (CST art. 53: "pueden descontarse", es una facultad). Default **`true`**: hasta ese día descontaban siempre, sin parámetro. Se congela en el `parametros_snapshot` de cada vacación y de cada liquidación final. |
| `liq_descontar_ausencias_injustificadas` | boolean | — | **Descuento de días (2026-12-21).** Si las ausencias injustificadas registradas y aprobadas descuentan días de **cesantías**. Default **`true`** (antes era fijo). El descuento se apoya en conceptos del Ministerio del Trabajo (222804 de 2014; 02EE2023410600000045077 de 2023), que orientan pero no obligan: por eso queda a elección del empleador. No gobierna las suspensiones (`liq_descontar_suspensiones`). |
| `liq_prima_descontar_ausencias_injustificadas` | boolean | — | **Descuento de días (2026-12-21).** Lo mismo para la **prima**. Default **`true`** (antes era fijo). Independiente de `liq_prima_descontar_suspensiones`, que sigue en `false` por defecto. |
| `liq_vacaciones_descontar_ausencias_injustificadas` | boolean | — | **Descuento de días (2026-12-21).** Lo mismo para la causación de **vacaciones**. Default **`true`** (antes era fijo). |
| `uvt_vigente` | decimal | min:0 | **Liquidación final (PR-L9).** UVT del año (2026: **52.374**, Res. DIAN 000238/2025). Solo alimenta advertencias **informativas** de retención en la fuente en la liquidación final: `POSIBLE_RETENCION_INDEMNIZACION` si el salario mensual supera 204 UVT (ET 401-3) y `POSIBLE_RETENCION_PRESTACIONES` si supera 350 UVT (ET 206-4). La retención no se calcula (PR-L10). Congelado en `liquidaciones.parametros_snapshot`. |
| `liq_final_deducir_seguridad_social` | boolean | — | **Liquidación final (PR-L9).** Si en la liquidación final se descuentan salud y pensión del trabajador **solo sobre lo salarial** pagado allí (el `SALARIO_PENDIENTE` manual; Ley 100/1993 art. 17). Las cesantías, sus intereses, la prima, las vacaciones compensadas y la indemnización nunca cotizan. Default **`true`**; el formulario puede sobrescribirlo por liquidación (`deducciones.seguridad_social`). Con `false` y salario pendiente > 0 advierte `SEGURIDAD_SOCIAL_NO_APLICADA`. |
| `liq_final_descontar_prestamos` | boolean | — | **Liquidación final (PR-L9).** Si por defecto se proponen descontar los préstamos `VIGENTE` del colaborador por su **saldo completo** (CST arts. 59, 149 y 151, con `autorizacion_escrita`). Default **`true`**. El formulario decide préstamo a préstamo (`deducciones.prestamos[]`); sin lista explícita se aplica este default. Al pagar la liquidación las cuotas se saldan con medio `LIQUIDACION_FINAL`. |

> **Valores default al crear un tenant:** `anio_vigente = 2026` (el año del salario mínimo y el auxilio por defecto; los tres se actualizan juntos), `tasa_interes_cesantias = 12`, fechas con los valores legales colombianos estándar (`fecha_limite_prima_primer_semestre = "30 de junio"`, `fecha_limite_prima_segundo_semestre = "20 de diciembre"`, que se aplican en el **mismo año** del período; cesantías e intereses vencen en el año siguiente), `dias_vacaciones_anuales = 15`, `dias_anio_comercial = 360`, `dias_mes_comercial = 30`, `liq_auxilio_modo = DEVENGADO_REAL`, `liq_intereses_dias_modo = DIAS_VINCULACION`, `liq_descontar_suspensiones = true`, `liq_promedio_excluye_incapacidad = true`, `liq_prima_descontar_suspensiones = false`, `liq_vacaciones_sabado_habil = true`, `liq_vacaciones_anticipadas = false`, `uvt_vigente = 52374`, `liq_final_deducir_seguridad_social = true`, `liq_final_descontar_prestamos = true`.

> **Módulo Liquidaciones.** Los diez parámetros `liq_*` / `uvt_vigente` se **congelan** al confirmar cada liquidación: los cinco de cesantías, intereses y prima en `liquidacion_periodos.parametros_snapshot` (`liq_prima_descontar_suspensiones` solo en los de prima), los dos de vacaciones en `vacaciones.parametros_snapshot` (PR-L8) y todos ellos más los tres de la liquidación final en `liquidaciones.parametros_snapshot` (PR-L9), de modo que una liquidación ya cerrada no cambia si el tenant modifica la configuración después. `dias_mes_comercial` es además el tope de la cola sin nómina cerrada que la prima, las vacaciones y la liquidación final proyectan (30 días) y el divisor del valor día de vacaciones e indemnización; `dias_vacaciones_anuales` (15) es el numerador de la causación proporcional. Fundamento y fórmulas en [PLAN_CESANTIAS_INTERESES.md](PLAN_CESANTIAS_INTERESES.md) §3 y §6, [PLAN_PRIMA_SERVICIOS.md](PLAN_PRIMA_SERVICIOS.md) §3 y §6, [PLAN_VACACIONES.md](PLAN_VACACIONES.md) §3 y §6 y [PLAN_LIQUIDACION_FINAL.md](PLAN_LIQUIDACION_FINAL.md) §3 y §6. Nota: el flag `afecta_prestaciones` de los motivos de ausencia (§ Motivos de ausencia) **no** lo consume ningún cálculo; la política de días de las prestaciones se decide por `tipo` de ausencia.

### 🆕 Año vigente y valores por año (2026-12-14)

`salario_minimo_vigente` y `auxilio_transporte` son **los del año `anio_vigente`**. Lo que se calcula de ese año usa esos dos valores, como siempre. Lo que se calcula de **otro** año —la nómina de diciembre que se liquida en enero, las cesantías y sus intereses, una liquidación final con retiro en diciembre, la hora extra de una planilla de diciembre— usa el salario mínimo y el auxilio **legales de ese año**, que el backend tiene en una tabla propia (2020 a 2026).

| Caso | Valores que se usan |
|---|---|
| El año de lo que se calcula es `anio_vigente` | Los de la finca |
| Es otro año y el backend lo tiene | Los legales de ese año. Si la finca tiene el auxilio en `0`, el auxilio sigue en `0` |
| Es otro año y el backend no lo tiene | Los de la finca, con el aviso `PARAMETROS_LEGALES_SIN_HISTORIAL` en el preview de la nómina |
| La finca no tiene `anio_vigente` | Los de la finca, siempre (sin año no se sabe de cuándo son) |

**Consecuencia para quien edita:** al empezar el año se cambian **los tres** campos a la vez (año, salario mínimo y auxilio). Lo del año anterior que falte por liquidar se sigue calculando con los valores de ese año.

**Guarda al guardar** (`PUT`, también en `PUT /configuracion/nomina`), solo cuando `salario_minimo_vigente` **cambia**:

| HTTP | `code` | Cuándo | Qué trae |
|---|---|---|---|
| 422 | `ANIO_VIGENTE_VENCIDO` | Se cambia el salario mínimo y el año vigente ya terminó (enero: se sube el valor y se deja el año anterior). | `message`, `errors.anio_vigente[]`, `anio_sugerido` |
| 422 | `ANIO_VIGENTE_NO_COINCIDE` | El valor nuevo es el salario mínimo legal de **otro** año de la tabla. | `message`, `errors.anio_vigente[]`, `anio_sugerido` |

```json
{
  "message": "El año vigente es 2026 y ya terminó. Si el salario mínimo nuevo es el de 2027, cambie también el año vigente a 2027: lo de 2026 se sigue calculando con los valores legales de ese año.",
  "code": "ANIO_VIGENTE_VENCIDO",
  "errors": { "anio_vigente": ["El año vigente es 2026 y ya terminó. …"] },
  "anio_sugerido": 2027
}
```

Guardar el formulario completo **sin** cambiar el salario mínimo nunca dispara la guarda. En `PUT /configuracion/nomina` el error llega en `errors.salario_minimo_vigente[]` (ese endpoint no recibe el año).

---

## 15. Paramétricas de Viajes (Extractoras · Empresas Transportadoras · Transportadores)

Tres catálogos paramétricos por tenant que alimentan el módulo de Viajes: **extractoras** (plantas destino), **empresa_transportadora** (compañías de transporte de carga) y **transportadores** (conductores hijos N:1 de una empresa). Corresponden a la sub-sección **Configuración → Viajes** del frontend.

> **CRUD bajo `configuracion.editar`.** Los endpoints `/select` y `/{empresa}/transportadores` admiten también `viajes.crear` porque el form "Nuevo Viaje" del módulo Viajes los consume directamente (ver [API_VIAJES.md](./API_VIAJES.md) §4.1).
>
> **Soft delete:** las FK `viajes.empresa_transportadora_id`, `viajes.transportador_id` y `viajes.extractora_id` son `restrictOnDelete()`. Por eso `DELETE` no borra físicamente — solo actualiza `estado = false`. Los viajes históricos conservan la referencia.

### 16.1 Extractoras

Plantas extractoras de aceite de palma que reciben el fruto despachado en cada viaje.

#### Endpoints

| Método | URL | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/extractoras/select` | `viajes.crear` **o** `configuracion.editar` | Dropdown sin paginación (solo activas). Campos: `id`, `razon_social`, `nit`, `ubicacion`, `ciudad`, `distancia_km`. |
| `GET` | `/extractoras` | `configuracion.editar` | Listar paginado. |
| `GET` | `/extractoras/{id}` | `configuracion.editar` | Ver detalle (incluye `departamento` y `municipio` cargados). |
| `POST` | `/extractoras` | `configuracion.editar` | Crear. JSON, o `multipart/form-data` si lleva la foto del sticker. |
| `PUT` | `/extractoras/{id}` | `configuracion.editar` | Editar. JSON; con foto del sticker va como `POST` + `_method=PUT` en `multipart/form-data`. |
| `DELETE` | `/extractoras/{id}` | `configuracion.editar` | Inactivar (soft delete: `estado = false`). |

#### Filtros adicionales (GET index)

| Parámetro | Tipo | Descripción |
|---|---|---|
| `search` | string | Busca parcialmente en `razon_social` y `nit` (ilike). |
| `estado` | boolean | Filtra por activas / inactivas. |
| `departamento_codigo` | string(2) | Filtra por departamento (código DANE). |

#### Campos

| Campo | Tipo | Requerido al crear | Descripción |
|---|---|---|---|
| `razon_social` | string(150) | ✔ | Nombre comercial / razón social. |
| `nit` | string(30) | ✔ | Único por tenant (`unique(tenant_id, nit)`). |
| `ubicacion` | string(200) | ✔ | Dirección o punto físico (Km de vía, etc.). |
| `departamento_codigo` | string(2) | — | Código DANE del departamento. FK a `departamentos`. |
| `municipio_codigo` | string(5) | — | Código DANE del municipio. FK a `municipios`. |
| `ciudad` | string(100) | — | Ciudad / municipio en texto libre (alternativo a los códigos DANE). |
| `telefono` | string(30) | — | Celular de contacto. |
| `telefono_fijo` | string(30) | — | Teléfono fijo. |
| `email` | email(150) | — | Correo electrónico. |
| `contacto_nombre` | string(150) | — | Persona de contacto. |
| `distancia_km` | decimal(6,2) | — | Distancia desde la finca, para costeo logístico. |
| `observaciones` | text | — | Notas internas. |
| `estado` | boolean | — | Default `true`. |
| `sticker` | archivo | — | **Solo de entrada.** Foto del sticker de proveedor que sale en la remisión: PNG, JPG o WEBP, máx. 4 MB. |
| `quitar_sticker` | boolean | — | **Solo de entrada, solo al editar.** `true` borra la foto guardada. Se ignora si en la misma petición llega `sticker`. |
| `sticker_path` | string(255) | — | **Solo de salida.** Ruta de la foto dentro del disco público (`tenants/{tenant}/extractoras/stickers/…`). Si se envía en el cuerpo se ignora. |
| `sticker_url` | string | — | **Solo de salida** (`GET /extractoras`, `GET /extractoras/{id}`, crear y editar). URL pública absoluta de la foto, o `null`. |
| `sticker_codigo` | string(60) | — | El número impreso debajo del código de barras del sticker (p. ej. `5561151;0047;1`). Solo caracteres ASCII imprimibles (sin tildes ni `ñ`). |
| `descripcion_articulo` | string(150) | — | Primera línea de la descripción en la remisión. `null` = se usa «Viaje de fruto de palma de aceite». |

#### Sticker de la remisión (2026-12-28)

La foto viaja **en la misma petición del formulario**, no hay endpoint aparte:

- **Crear:** `POST /extractoras` como `multipart/form-data` con el archivo en `sticker`.
- **Editar con foto nueva:** `POST /extractoras/{id}` como `multipart/form-data` con `_method=PUT` y el archivo en `sticker` (PHP no lee archivos en un `PUT` real). La foto anterior se borra del disco.
- **Quitar la foto:** `PUT /extractoras/{id}` con `quitar_sticker: true`.
- **No tocar la foto:** no enviar `sticker` ni `quitar_sticker`; el `PUT` JSON de siempre la conserva.

En multipart todo llega como texto: los booleanos (`estado`, `quitar_sticker`) se aceptan como `1`/`0` o `true`/`false`, y un campo de texto se borra enviándolo vacío (`''`).

Cada cambio queda en auditoría (módulo `EXTRACTORAS`) con la ruta anterior y la nueva en `datos_anteriores` / `datos_nuevos`, y la observación dice si el sticker se cargó, se reemplazó o se quitó. Inactivar la extractora (`DELETE`) conserva la foto.

| HTTP | Campo | Mensaje |
|---|---|---|
| 422 | `sticker` | `El sticker debe ser PNG, JPG o WEBP.` |
| 422 | `sticker` | `El sticker no puede pesar más de 4 MB.` |
| 422 | `sticker_codigo` | `El código del sticker solo admite letras sin tilde, números y símbolos.` |
| 422 | `descripcion_articulo` | `La descripción del artículo no puede exceder los 150 caracteres.` |

> **Pendiente:** la remisión PDF del backend (`GET /viajes/{id}/remision`, API_VIAJES §14.6) todavía no imprime el sticker ni la descripción; estos campos por ahora solo se guardan y se devuelven.

#### Crear / Editar

```json
// POST /extractoras
{
  "razon_social": "Extractora del Cauca S.A.",
  "nit": "800123456-1",
  "ubicacion": "Km 12 Vía Popayán - Cali",
  "ciudad": "Popayán",
  "telefono": "+57 2 123 4567",
  "email": "extractora@cauca.com",
  "contacto_nombre": "Juan Pérez",
  "distancia_km": 45.50
}

// PUT /extractoras/{id}
{
  "telefono": "+57 2 234 5678",
  "distancia_km": 47.00,
  "estado": false
}
```

#### Respuesta del select

```json
{
  "data": [
    {
      "id": 1,
      "razon_social": "Extractora del Cauca S.A.",
      "nit": "800123456-1",
      "ubicacion": "Km 12 Vía Popayán - Cali",
      "ciudad": "Popayán",
      "distancia_km": "45.50"
    }
  ]
}
```

### 16.2 Empresas Transportadoras

Compañías de transporte que mueven el fruto al destino. Cada una agrupa N transportadores (conductores).

#### Endpoints

| Método | URL | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/empresas-transportadoras/select` | `viajes.crear` **o** `configuracion.editar` | Dropdown sin paginación (solo activas). Campos: `id`, `razon_social`, `nit`, `tipo_persona`. |
| `GET` | `/empresas-transportadoras/{empresa}/transportadores` | `viajes.crear` **o** `configuracion.editar` | Lista de conductores activos de la empresa (para el dropdown encadenado del form de viaje). |
| `GET` | `/empresas-transportadoras` | `configuracion.editar` | Listar paginado. Soporta `?with_transportadores_count=1` para incluir contador de conductores en cada item (badge "2 conductores"). |
| `GET` | `/empresas-transportadoras/{id}` | `configuracion.editar` | Ver detalle (siempre con `transportadores_count`). |
| `POST` | `/empresas-transportadoras` | `configuracion.editar` | Crear. |
| `PUT` | `/empresas-transportadoras/{id}` | `configuracion.editar` | Editar. |
| `DELETE` | `/empresas-transportadoras/{id}` | `configuracion.editar` | Inactivar (soft delete). |

#### Filtros adicionales (GET index)

| Parámetro | Tipo | Descripción |
|---|---|---|
| `search` | string | Busca parcialmente en `razon_social` y `nit`. |
| `estado` | boolean | Filtra por activas / inactivas. |
| `tipo_persona` | string | `JURIDICA` o `NATURAL`. |
| `with_transportadores_count` | boolean | Si `true`, incluye `transportadores_count` en cada item. |

#### Campos

| Campo | Tipo | Requerido al crear | Descripción |
|---|---|---|---|
| `tipo_persona` | string | ✔ | `JURIDICA` o `NATURAL`. Define el badge ("P. Jurídica" / "P. Natural") en el UI. |
| `razon_social` | string(150) | ✔ | Nombre comercial / razón social. |
| `nit` | string(30) | ✔ | Único por tenant. |
| `telefono` | string(30) | — | Celular de contacto. |
| `telefono_fijo` | string(30) | — | Teléfono fijo. |
| `direccion` | string(200) | — | Dirección física. |
| `ciudad` | string(100) | — | Ciudad. |
| `email` | email(150) | — | Correo electrónico. |
| `contacto_nombre` | string(150) | — | Persona de contacto. |
| `observaciones` | text | — | Notas internas. |
| `estado` | boolean | — | Default `true`. |
| `sticker` | archivo | — | **Solo de entrada.** Foto del sticker de proveedor que sale en la remisión: PNG, JPG o WEBP, máx. 4 MB. |
| `quitar_sticker` | boolean | — | **Solo de entrada, solo al editar.** `true` borra la foto guardada. Se ignora si en la misma petición llega `sticker`. |
| `sticker_path` | string(255) | — | **Solo de salida.** Ruta de la foto dentro del disco público (`tenants/{tenant}/extractoras/stickers/…`). Si se envía en el cuerpo se ignora. |
| `sticker_url` | string | — | **Solo de salida** (`GET /extractoras`, `GET /extractoras/{id}`, crear y editar). URL pública absoluta de la foto, o `null`. |
| `sticker_codigo` | string(60) | — | El número impreso debajo del código de barras del sticker (p. ej. `5561151;0047;1`). Solo caracteres ASCII imprimibles (sin tildes ni `ñ`). |
| `descripcion_articulo` | string(150) | — | Primera línea de la descripción en la remisión. `null` = se usa «Viaje de fruto de palma de aceite». |

#### Sticker de la remisión (2026-12-28)

La foto viaja **en la misma petición del formulario**, no hay endpoint aparte:

- **Crear:** `POST /extractoras` como `multipart/form-data` con el archivo en `sticker`.
- **Editar con foto nueva:** `POST /extractoras/{id}` como `multipart/form-data` con `_method=PUT` y el archivo en `sticker` (PHP no lee archivos en un `PUT` real). La foto anterior se borra del disco.
- **Quitar la foto:** `PUT /extractoras/{id}` con `quitar_sticker: true`.
- **No tocar la foto:** no enviar `sticker` ni `quitar_sticker`; el `PUT` JSON de siempre la conserva.

En multipart todo llega como texto: los booleanos (`estado`, `quitar_sticker`) se aceptan como `1`/`0` o `true`/`false`, y un campo de texto se borra enviándolo vacío (`''`).

Cada cambio queda en auditoría (módulo `EXTRACTORAS`) con la ruta anterior y la nueva en `datos_anteriores` / `datos_nuevos`, y la observación dice si el sticker se cargó, se reemplazó o se quitó. Inactivar la extractora (`DELETE`) conserva la foto.

| HTTP | Campo | Mensaje |
|---|---|---|
| 422 | `sticker` | `El sticker debe ser PNG, JPG o WEBP.` |
| 422 | `sticker` | `El sticker no puede pesar más de 4 MB.` |
| 422 | `sticker_codigo` | `El código del sticker solo admite letras sin tilde, números y símbolos.` |
| 422 | `descripcion_articulo` | `La descripción del artículo no puede exceder los 150 caracteres.` |

> **Pendiente:** la remisión PDF del backend (`GET /viajes/{id}/remision`, API_VIAJES §14.6) todavía no imprime el sticker ni la descripción; estos campos por ahora solo se guardan y se devuelven.

#### Crear / Editar

```json
// POST /empresas-transportadoras
{
  "tipo_persona": "JURIDICA",
  "razon_social": "Transportes del Valle S.A.S.",
  "nit": "900111222-1",
  "telefono": "+57 300 444 5555"
}

// POST /empresas-transportadoras (persona natural)
{
  "tipo_persona": "NATURAL",
  "razon_social": "Juan Pérez — Transporte JP",
  "nit": "16123456",
  "telefono": "+57 300 555 6666"
}

// PUT /empresas-transportadoras/{id}
{
  "email": "contacto@transportesvalle.com",
  "estado": false
}
```

#### Respuesta del select

```json
{
  "data": [
    {
      "id": 1,
      "razon_social": "Transportes del Valle S.A.S.",
      "nit": "900111222-1",
      "tipo_persona": "JURIDICA"
    }
  ]
}
```

#### Respuesta del listado con contador (GET `?with_transportadores_count=1`)

```json
{
  "data": [
    {
      "id": 1,
      "razon_social": "Transportes del Valle S.A.S.",
      "nit": "900111222-1",
      "tipo_persona": "JURIDICA",
      "telefono": "+57 300 444 5555",
      "estado": true,
      "transportadores_count": 2
    }
  ],
  "meta": { "current_page": 1, "last_page": 1, "per_page": 15, "total": 1 }
}
```

### 16.3 Transportadores (Conductores)

Personas naturales que conducen el vehículo del viaje. Cada uno está asociado a una **única** empresa transportadora (relación N:1) y declara su placa, tipo de vehículo y capacidad.

#### Endpoints

| Método | URL | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/transportadores` | `configuracion.editar` | Listar paginado (incluye `empresa` eager-loaded). |
| `GET` | `/transportadores/{id}` | `configuracion.editar` | Ver detalle (con `empresa`). |
| `POST` | `/transportadores` | `configuracion.editar` | Crear. |
| `PUT` | `/transportadores/{id}` | `configuracion.editar` | Editar. |
| `DELETE` | `/transportadores/{id}` | `configuracion.editar` | Inactivar (soft delete). |

> Para listar los conductores de **una empresa específica** (dropdown encadenado del form de viaje), usar `GET /empresas-transportadoras/{empresa}/transportadores` (sección 16.2).

#### Filtros adicionales (GET index)

| Parámetro | Tipo | Descripción |
|---|---|---|
| `search` | string | Busca parcialmente en `nombres`, `apellidos`, `numero_documento` y `placa_vehiculo`. |
| `estado` | boolean | Filtra por activos / inactivos. |
| `empresa_transportadora_id` | integer | Filtra por empresa. |

#### Campos

| Campo | Tipo | Requerido al crear | Descripción |
|---|---|---|---|
| `empresa_transportadora_id` | integer | ✔ | FK a `empresa_transportadora`. La global scope multi-tenant garantiza aislamiento. |
| `nombres` | string(100) | ✔ | El frontend hace el split del campo "Nombre Completo" (primera palabra = nombres, resto = apellidos). |
| `apellidos` | string(100) | ✔ | — |
| `placa_vehiculo` | string(20) | ✔ | Único por tenant. |
| `tipo_documento` | string | — | `CC`, `CE`, `PPT` o `PASAPORTE`. |
| `numero_documento` | string(30) | — | Cédula / documento. |
| `telefono` | string(30) | — | Teléfono celular. |
| `licencia_conduccion` | string(30) | — | Número de licencia. |
| `licencia_vencimiento` | date | — | Fecha de vencimiento (formato `YYYY-MM-DD`). |
| `tipo_vehiculo` | string(50) | — | "Camión NHR", "Turbo", etc. |
| `capacidad_kg` | decimal(10,2) | — | Capacidad de carga. |
| `observaciones` | text | — | Notas internas. |
| `estado` | boolean | — | Default `true`. |
| `sticker` | archivo | — | **Solo de entrada.** Foto del sticker de proveedor que sale en la remisión: PNG, JPG o WEBP, máx. 4 MB. |
| `quitar_sticker` | boolean | — | **Solo de entrada, solo al editar.** `true` borra la foto guardada. Se ignora si en la misma petición llega `sticker`. |
| `sticker_path` | string(255) | — | **Solo de salida.** Ruta de la foto dentro del disco público (`tenants/{tenant}/extractoras/stickers/…`). Si se envía en el cuerpo se ignora. |
| `sticker_url` | string | — | **Solo de salida** (`GET /extractoras`, `GET /extractoras/{id}`, crear y editar). URL pública absoluta de la foto, o `null`. |
| `sticker_codigo` | string(60) | — | El número impreso debajo del código de barras del sticker (p. ej. `5561151;0047;1`). Solo caracteres ASCII imprimibles (sin tildes ni `ñ`). |
| `descripcion_articulo` | string(150) | — | Primera línea de la descripción en la remisión. `null` = se usa «Viaje de fruto de palma de aceite». |

#### Sticker de la remisión (2026-12-28)

La foto viaja **en la misma petición del formulario**, no hay endpoint aparte:

- **Crear:** `POST /extractoras` como `multipart/form-data` con el archivo en `sticker`.
- **Editar con foto nueva:** `POST /extractoras/{id}` como `multipart/form-data` con `_method=PUT` y el archivo en `sticker` (PHP no lee archivos en un `PUT` real). La foto anterior se borra del disco.
- **Quitar la foto:** `PUT /extractoras/{id}` con `quitar_sticker: true`.
- **No tocar la foto:** no enviar `sticker` ni `quitar_sticker`; el `PUT` JSON de siempre la conserva.

En multipart todo llega como texto: los booleanos (`estado`, `quitar_sticker`) se aceptan como `1`/`0` o `true`/`false`, y un campo de texto se borra enviándolo vacío (`''`).

Cada cambio queda en auditoría (módulo `EXTRACTORAS`) con la ruta anterior y la nueva en `datos_anteriores` / `datos_nuevos`, y la observación dice si el sticker se cargó, se reemplazó o se quitó. Inactivar la extractora (`DELETE`) conserva la foto.

| HTTP | Campo | Mensaje |
|---|---|---|
| 422 | `sticker` | `El sticker debe ser PNG, JPG o WEBP.` |
| 422 | `sticker` | `El sticker no puede pesar más de 4 MB.` |
| 422 | `sticker_codigo` | `El código del sticker solo admite letras sin tilde, números y símbolos.` |
| 422 | `descripcion_articulo` | `La descripción del artículo no puede exceder los 150 caracteres.` |

> **Pendiente:** la remisión PDF del backend (`GET /viajes/{id}/remision`, API_VIAJES §14.6) todavía no imprime el sticker ni la descripción; estos campos por ahora solo se guardan y se devuelven.

#### Crear / Editar

```json
// POST /transportadores
{
  "empresa_transportadora_id": 1,
  "nombres": "Carlos",
  "apellidos": "Martínez",
  "placa_vehiculo": "ABC-123",
  "tipo_documento": "CC",
  "numero_documento": "16123456",
  "telefono": "+57 300 777 8888"
}

// PUT /transportadores/{id}
{
  "telefono": "+57 300 999 0000",
  "tipo_vehiculo": "Turbo",
  "capacidad_kg": 8500.00,
  "estado": false
}
```

#### Respuesta del listado de conductores por empresa (consumida por el form de viaje)

```json
// GET /empresas-transportadoras/1/transportadores
{
  "data": [
    {
      "id": 12,
      "empresa_transportadora_id": 1,
      "nombres": "Carlos",
      "apellidos": "Martínez",
      "placa_vehiculo": "ABC-123",
      "tipo_vehiculo": "Camión NHR",
      "capacidad_kg": "8500.00"
    }
  ]
}
```

### 16.4 Errores específicos del módulo

| Código HTTP | Cuándo | Descripción |
|---|---|---|
| 422 | NIT duplicado (mismo tenant) en `extractoras` o `empresa_transportadora` | `Ya existe una extractora/empresa con este NIT.` |
| 422 | Placa duplicada (mismo tenant) en `transportadores` | `Ya existe un conductor registrado con esta placa.` |
| 422 | `tipo_persona` inválido en `empresa_transportadora` | Solo se aceptan `JURIDICA` o `NATURAL`. |
| 422 | `tipo_documento` inválido en `transportadores` | Solo se aceptan `CC`, `CE`, `PPT` o `PASAPORTE`. |
| 404 | El recurso pertenece a otro tenant | El global scope `BelongsToTenant` filtra automáticamente. |

> **Importante:** los NIT/placas son únicos **por tenant**. Dos fincas distintas pueden tener registros con el mismo NIT/placa sin conflicto.

---

## 16. Motivos de Ausencia (Tipos de Novedades)

Catálogo paramétrico por tenant que alimenta el dropdown "Motivo" del wizard de Ausencias y la sección **Tipos de Novedades** de la pantalla Configuración → Nómina. Cada motivo está anclado a un `tipo_base` del enum fijo (11 valores) que es el discriminador que usa la nómina para aplicar reglas especiales (días 1-2 EPS al 100%, días 3+ al 66.67%, descuentos de permisos no remunerados, etc.).

> **Documentación completa** (snapshots al crear ausencia, integración con nómina, máquina de estados de la ausencia en sí): [API_AUSENCIAS.md §1](./API_AUSENCIAS.md). Esta sección es el **cross-link** para que la pantalla de Configuración → Nómina tenga todos sus CRUD en un solo índice.

### Endpoints

| Método | URL | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/motivos-ausencia/select` | `configuracion.editar` **o** `operaciones.crear` **o** `operaciones.editar` | Dropdown sin paginación (solo activos). Incluye `tipo_base` + flags + `color`. |
| `GET` | `/motivos-ausencia` | `configuracion.editar` | Listar paginado. Filtros: `search`, `tipo_base`, `estado`. |
| `GET` | `/motivos-ausencia/{id}` | `configuracion.editar` | Ver detalle. |
| `POST` | `/motivos-ausencia` | `configuracion.editar` | Crear. 422 `errors.nombre` (`code: MOTIVO_AUSENCIA_DUPLICADO` si llega por la BD) cuando el nombre ya existe en el tenant, incluso inactivo. |
| `PUT` | `/motivos-ausencia/{id}` | `configuracion.editar` | Editar. Misma unicidad de `nombre`, ignorando el propio registro. |
| `DELETE` | `/motivos-ausencia/{id}` | `configuracion.editar` | Eliminar. 409 `MOTIVO_CON_AUSENCIAS` si tiene ausencias asociadas. |

### Campos

| Campo | Tipo | Requerido al crear | Descripción |
|---|---|---|---|
| `nombre` | string(100) | ✔ | Único por tenant. Ej: "Incapacidad EPS - General". |
| `tipo_base` | enum(11) | ✔ | `INCAPACIDAD_EPS`, `INCAPACIDAD_ARL`, `LICENCIA_MATERNIDAD`, `LICENCIA_PATERNIDAD`, `LICENCIA_LUTO`, `PERMISO_REMUNERADO`, `PERMISO_NO_REMUNERADO`, `AUSENCIA_INJUSTIFICADA`, `CALAMIDAD_DOMESTICA`, `SUSPENSION_DISCIPLINARIA`, `OTRO`. Discrimina la regla de cálculo en nómina. |
| `es_remunerada` | boolean | — | Default `false`. Si `true`, suma a `total_incapacidades`. |
| `afecta_nomina` | boolean | — | Default `true`. Si `false`, solo es tracking informativo. |
| `porcentaje_pago_default` | decimal(5,2) | — | Default `0`. Valor por defecto del % de pago (0-100). |
| `requiere_soporte` | boolean | — | Default `false`. Si `true`, el wizard exige PDF para aprobar. |
| `color` | string(7) | — | Hex `#RRGGBB` (ej. `#3b82f6`). Usado por la UI para el punto de color del listado. Regex `/^#[0-9a-fA-F]{6}$/`. |
| `estado` | boolean | — | Default `true`. |
| `condicion` | string(100) | — | Condición legal / restricción de días (ej. "Día 1-2: 100% / Día 3-90: 66.67%"). Solo informativo. |
| `norma_legal` | string(50) | — | Norma de referencia (ej. "Art. 227 CST + Dec. 780", "Ley 1822 de 2017"). Solo informativo. |
| `formula_calculo` | string(200) | — | Descripción libre de la fórmula si aplica. Solo informativo. |
| `afecta_seguridad_social` | boolean | — | Default `false`. Se **snapshottea en `ausencias.afecta_seguridad_social`** al crear la ausencia. Indica si el período cuenta para IBC de salud/pensión. |
| `afecta_parafiscales` | boolean | — | Default `false`. Snapshoteado en `ausencias`. Indica si el período cuenta para parafiscales (SENA, ICBF, Caja de Compensación). |
| `afecta_prestaciones` | boolean | — | Default `false`. Snapshoteado en `ausencias`. **Solo informativo: ningún cálculo lo consume.** El módulo Liquidaciones decide si una ausencia descuenta días de cesantías/intereses por el `tipo_base` de la ausencia (`App\Constants\PoliticaDiasPrestaciones` + `liq_descontar_suspensiones`), no por este flag; ver la nota "Módulo Liquidaciones" de §14 de este documento y [API_LIQUIDACIONES.md](./API_LIQUIDACIONES.md) Anexo A. |
| 🆕 `afecta_auxilio_transporte` | boolean | — | **"Afecta subsidio de transporte"** (módulo Novedades, PR-N1). Default `true` = los días de la ausencia **descuentan** del auxilio de transporte, que es lo que la nómina hace hoy con toda ausencia. `false` = el colaborador **conserva** el auxilio esos días. Snapshoteado en `ausencias.afecta_auxilio_transporte`. Defaults del seeder y de la migración: `false` para `PERMISO_REMUNERADO`, `CALAMIDAD_DOMESTICA` y `LICENCIA_LUTO` (los paga el empleador; Ley 15/1959 art. 2, Dec. 1258/1959 art. 4); `true` para el resto (incapacidades y licencias de maternidad/paternidad las paga la EPS sobre el IBC; suspensiones y faltas no son servicio). Personalizable por tenant: el seeder nunca lo pisa. **La nómina lo consume desde PR-N6** (2026-10-01): `dias_auxilio = min(techo, dias_trabajados + días en rango de ausencias remuneradas de día completo con el flag en false)` y `subsidio = auxilio × dias_auxilio / 30` ([API_NOMINA.md §9.3](./API_NOMINA.md)); las no remuneradas y las parciales no suman, y el piso del IBC no lo mira. Con todos los motivos en `true` el resultado es idéntico al anterior a PR-N6. El cambio aplica a las nóminas que se liquiden después del deploy: una fila ya liquidada no se recalcula. |

### Crear / Editar

```json
// POST /motivos-ausencia
{
  "nombre": "Permiso médico ambulatorio",
  "tipo_base": "PERMISO_REMUNERADO",
  "es_remunerada": true,
  "afecta_nomina": true,
  "porcentaje_pago_default": 100,
  "requiere_soporte": true,
  "color": "#22c55e",
  "condicion": "Según empresa",
  "norma_legal": "CST Art. 57",
  "afecta_seguridad_social": true,
  "afecta_parafiscales": true,
  "afecta_prestaciones": true,
  "afecta_auxilio_transporte": false
}

// PUT /motivos-ausencia/{id}
{
  "color": "#ef4444",
  "estado": false,
  "afecta_prestaciones": false
}
```

### Respuesta del select

```json
// GET /motivos-ausencia/select
{
  "data": [
    {
      "id": 1,
      "nombre": "Incapacidad EPS - General",
      "tipo_base": "INCAPACIDAD_EPS",
      "es_remunerada": true,
      "afecta_nomina": true,
      "porcentaje_pago_default": "66.67",
      "requiere_soporte": true,
      "color": "#3b82f6",
      "afecta_seguridad_social": true,
      "afecta_parafiscales": false,
      "afecta_prestaciones": false,
      "afecta_auxilio_transporte": true
    }
  ]
}
```

> `GET /operaciones/wizard-init` expone la misma proyección en `parametricas.motivos_ausencia[]`, cacheada 15 minutos por tenant (`WizardCache`): tras desplegar PR-N1 la columna nueva aparece en el bundle cuando expira la caché o con `php artisan cache:clear`.

### Catálogo sembrado

`MotivoAusenciaSeeder` crea 11 motivos base por tenant activo (uno por `tipo_base`) con colores, porcentajes y flags de afectación según legislación laboral colombiana. Idempotente vía `updateOrCreate(tenant_id, nombre)`. `afecta_auxilio_transporte` entra como campo **personalizable** (como `nombre`, `color` o `requiere_soporte`): la migración `2026_10_01_000001` fija los defaults en los tenants existentes y el seeder solo lo escribe al crear un motivo nuevo.

Expone `sembrarParaTenant(Tenant $tenant): int` — usado por `TenantController::store()` para que cada finca nueva reciba automáticamente los 11 motivos. Para re-sembrar en tenants existentes tras agregar los nuevos campos:

```bash
php artisan db:seed --class=MotivoAusenciaSeeder
```

Los cuatro flags (`afecta_seguridad_social`, `afecta_parafiscales`, `afecta_prestaciones`, `afecta_auxilio_transporte`) quedan **snapshotteados en `ausencias`** al crear cada ausencia (via `Ausencia::booted() → creating`), preservando el histórico aunque el admin luego edite el motivo. Desde PR-N1 el cambio de motivo de una ausencia PENDIENTE vuelve a snapshotear tipo y flags (`updating`).

### Errores específicos

| Código HTTP | code | Descripción |
|---|---|---|
| 409 | `MOTIVO_CON_AUSENCIAS` | No se puede eliminar porque tiene ausencias asociadas. |
| 422 | — | `color` no cumple el regex hex `#RRGGBB`, o `tipo_base` fuera del enum. |

---

## Sub-módulo "Configuración → Nómina" — índice unificado

Pantalla agrupada del frontend. Todos los endpoints usan **`configuracion.editar`** salvo Conceptos de Nómina (excepción documentada abajo). Mapeo completo:

| # | Sección del mockup | Endpoint(s) | Sección en este doc |
|---|---|---|---|
| 1 | Periodicidad + Fechas de Corte (Q1/Q2) | `GET/PUT /configuracion/nomina` | §8 |
| 2 | Jornada Laboral Semanal (frontend deriva `divisor / 5`) | `GET/PUT /configuracion/nomina` | §8 |
| 3 | Precios de Cosecha (lote × año × $/kg) | `GET/POST/PUT/DELETE /precios-cosecha` | §9 |
| 4 | Rangos de Abonada (gramos × $/palma) | `GET/POST/PUT/DELETE /precios-abono` | §3 |
| 5 | Labores (palma fijas + custom palma + custom finca) — catálogo unificado con `tipo_pago` y `precio_palma` por labor | `GET/POST/PUT/DELETE /labores` | §4 |
| 6 | Tipos de Horas Extras (incluye `descripcion` libre) | `GET/POST/PUT/DELETE /tipos-hora-extra` | §11 |
| 7 | Tipos de Novedades (motivos de ausencia, con `color`) | `GET/POST/PUT/DELETE /motivos-ausencia` | §16 (este doc) |
| 8 | Conceptos de Nómina (deducciones + bonificaciones) | `GET/POST/PUT/DELETE /nomina-conceptos`, `GET /nomina-conceptos/{id}` (detalle para editar, 2026-12-14) | ⚠ Vive en [API_NOMINA.md §8](./API_NOMINA.md) |

> **Excepción intencional — Conceptos de Nómina:** usa el permiso **`nomina-conceptos.gestionar`** (no `configuracion.editar`). Esto existe para que el rol "Contador" pueda gestionar conceptos sin tener que recibir acceso al resto de Configuración. Por esa diferencia de permiso vive documentado en `API_NOMINA.md §8` y no aquí. El detalle (`GET /nomina-conceptos/{id}`) acepta `nomina-conceptos.ver` o `nomina-conceptos.gestionar`.

---

## 17. Bundle inicial — Pantalla "Precios de Labores"

Endpoint único que reemplaza los requests paralelos que la pantalla **Configuración → Precios de Labores** disparaba al cargar. Devuelve los 7 datasets en una sola respuesta cacheada en el servidor (TTL 60 s por tenant). El caché se invalida automáticamente cuando se crea, edita o elimina cualquier labor, **actividad de labor (sublabor)**, precio de cosecha, precio de abono o lote.

### Endpoint

| Método | URL | Permiso |
|--------|-----|---------|
| `GET`  | `/configuracion/precios-labores/init` | `configuracion.editar` |

### Parámetros opcionales

| Parámetro | Tipo | Default | Descripción |
|---|---|---|---|
| `per_page_cosecha` | integer | 100 | Límite de registros de `precios_cosecha` incluidos en el bundle |

### Respuesta (200)

```json
{
  "data": {
    "precios_cosecha": [
      { "id": 1, "lote_id": 1, "anio": 2025, "precio": "4500.00", "lote": { "id": 1, "nombre": "Lote Norte" } }
    ],
    "precios_abono": [
      { "id": 1, "gramos_min": 0, "gramos_max": 200, "precio_palma": "100.00", "estado": true }
    ],
    "labores_palma_fijas": [
      { "id": 13, "nombre": "Cosecha",       "categoria": "PALMA", "tipo": "COSECHA",       "tipo_pago": "POR_PALMA",   "precio_palma": null,    "es_sistema": true },
      { "id": 14, "nombre": "Plateo",        "categoria": "PALMA", "tipo": "PLATEO",        "tipo_pago": "POR_PALMA",   "precio_palma": "50.00", "es_sistema": true },
      { "id": 15, "nombre": "Poda",          "categoria": "PALMA", "tipo": "PODA",          "tipo_pago": "POR_PALMA",   "precio_palma": "80.00", "es_sistema": true },
      { "id": 16, "nombre": "Fertilización", "categoria": "PALMA", "tipo": "FERTILIZACION", "tipo_pago": "POR_PALMA",   "precio_palma": null,    "es_sistema": true },
      { "id": 17, "nombre": "Sanidad",       "categoria": "PALMA", "tipo": "SANIDAD",       "tipo_pago": "JORNAL_FIJO", "precio_palma": null,    "es_sistema": true },
      { "id": 18, "nombre": "Otros",         "categoria": "PALMA", "tipo": "OTROS",         "tipo_pago": "JORNAL_FIJO", "precio_palma": null,    "es_sistema": true }
    ],
    "labores_palma_custom": [
      { "id": 32, "nombre": "Resiembra", "categoria": "PALMA", "tipo": null, "tipo_pago": "POR_PALMA", "precio_palma": "1500.00", "es_sistema": false }
    ],
    "labores_finca": [
      { "id": 7, "nombre": "Reparación de portón", "categoria": "FINCA", "tipo": null, "tipo_pago": "JORNAL_FIJO", "precio_palma": "45000.00", "es_sistema": false }
    ],
    "actividades_por_labor": {
      "17": [
        { "id": 1, "labor_id": 17, "nombre": "Fumigación foliar",  "precio": "1200.00", "estado": true  },
        { "id": 2, "labor_id": 17, "nombre": "Control de chinche", "precio": null,      "estado": true  }
      ],
      "32": [
        { "id": 3, "labor_id": 32, "nombre": "Resiembra manual",   "precio": "800.00",  "estado": false }
      ]
    },
    "lotes": [
      { "id": 1, "nombre": "Lote Norte", "predio_id": 1, "predio": { "id": 1, "nombre": "Predio A" } }
    ]
  }
}
```

### Notas de implementación para el frontend

- **Reemplaza 6 llamadas paralelas** (`/precios-cosecha`, `/precios-abono`, `/labores?categoria=PALMA&es_sistema=true`, `/labores?categoria=PALMA&es_sistema=false`, `/labores?categoria=FINCA`, `/lotes/select`) por una sola.
- **`staleTime` recomendado:** 60 000 ms (igual al TTL del servidor). Ejemplo con TanStack Query:
  ```ts
  useQuery({
    queryKey: ['precios-labores-bundle'],
    queryFn: () => api.get('/configuracion/precios-labores/init').then(r => r.data.data),
    staleTime: 60_000,
    gcTime:    5 * 60_000,
  })
  ```
- **Invalidar tras mutaciones:** después de cada `POST / PUT / DELETE` a `/labores`, `/labores/{labor}/actividades`, `/labor-actividades/{id}`, `/precios-cosecha`, `/precios-abono` o `/lotes`, ejecutar:
  ```ts
  queryClient.invalidateQueries({ queryKey: ['precios-labores-bundle'] })
  ```
- **Endpoints individuales se mantienen:** siguen funcionando para CRUD, búsquedas con filtros y paginación profunda. Solo la carga inicial de la pantalla usa el bundle.
- **`labores_palma_fijas`** contiene siempre las 6 labores del sistema (`es_sistema=true`, `estado=true`). No incluye inactivas.
- **`actividades_por_labor`** es el dataset para editar el precio de las sublabores — el **único** lugar donde `labor_actividades.precio` es editable (vía `PUT /labor-actividades/{id}`, ver §19). Indexado por `labor_id`; solo trae labores que admiten sublabores (SANIDAD, OTROS y custom de PALMA) y activas. A diferencia del wizard, **incluye sublabores inactivas** (`estado: false`) porque esta pantalla las administra. Si el tenant no tiene ninguna, llega como `[]` (array vacío), no como `{}`.
- **`lotes`** contiene solo lotes con `estado=true`, ordenados por nombre, con el predio anidado.

---

## 18. Rangos de Numeración Manual

Configuración de prefijos y consecutivos para los documentos asociados a los viajes (remisiones, facturas, etc.). Permite a cada finca manejar sus propios rangos de numeración en lugar del consecutivo automático `REM-{YYYY}-{NNN}`.

Cuando se crea un viaje con `rango_numeracion_id`, el sistema genera la remisión como `{prefijo}-{numero_zeropaded}`, donde el zero-padding se basa en el ancho del campo `numero_hasta`.

**Ejemplo:** prefijo=`DEV`, numero_desde=1, numero_hasta=333, numero_actual=34 → remisión `DEV-034`.

> El uso del rango en viajes es **opcional**: si no se envía `rango_numeracion_id` al crear un viaje, el sistema sigue usando el formato automático.

### Endpoints

| Método | URL | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/rangos-numeracion/select` | `viajes.crear` **o** `configuracion.editar` | Dropdown sin paginación (solo activos). Filtro opcional `?tipo_documento=REMISION`. |
| `GET` | `/rangos-numeracion` | `configuracion.editar` | Listar paginado. Filtros: `tipo_documento`, `prefijo`, `estado`, `incluir_eliminados`. |
| `GET` | `/rangos-numeracion/{id}` | `configuracion.editar` | Ver detalle. |
| `POST` | `/rangos-numeracion` | `configuracion.editar` | Crear rango. |
| `PUT` | `/rangos-numeracion/{id}` | `configuracion.editar` | Editar rango. |
| `DELETE` | `/rangos-numeracion/{id}` | `configuracion.editar` | Eliminar. Bloqueado con `409 RANGO_CON_VIAJES` solo si el rango tiene viajes **activos**. |

> **Eliminación en tres niveles.** Los viajes no se borran físicamente (`estado_activo = false`), así que el rango decide el tipo de borrado según qué viajes lo referencian:
>
> | Situación | Comportamiento | Respuesta |
> |---|---|---|
> | Tiene viajes activos (`estado_activo = true`) | No se elimina: hay documentos en circulación | `409 RANGO_CON_VIAJES` |
> | Solo tiene viajes anulados (`estado_activo = false`) | **Borrado lógico**: se marca `deleted_at` y `estado = false` | `200` con `tipo_eliminacion: "LOGICA"` |
> | Nunca emitió un consecutivo (sin viajes) | **Borrado físico**: la fila desaparece | `200` con `tipo_eliminacion: "FISICA"` |
>
> El borrado lógico existe porque el rango es el respaldo de las remisiones que emitió, incluso de las anuladas: la fila se conserva para no romper `viajes.rango_numeracion_id`, pero desaparece de `/rangos-numeracion` y de `/rangos-numeracion/select`, y ya no puede generar consecutivos (responde `422 RANGO_INACTIVO` si se intenta usar en un viaje).
>
> El índice único de `prefijo` es **parcial** (`WHERE deleted_at IS NULL`), así que tras eliminar un rango se puede volver a crear otro con el mismo prefijo. Para consultar los eliminados: `GET /rangos-numeracion?incluir_eliminados=true`.
>
> Si solo quieres retirar un rango de circulación sin eliminarlo, edítalo con `PUT` y `estado = false`: deja de aparecer en el select pero sigue visible en el listado.

> **Los consecutivos nunca se reutilizan.** `viajes` tiene `unique(tenant_id, remision)` y los viajes anulados conservan su remisión, así que un prefijo recreado no puede volver a emitir números que ya salieron:
>
> - Al **crear** un rango (o al editar `numero_actual`), si el prefijo ya emitió hasta el número *N*, la API responde `422 RANGO_CONSECUTIVO_EMITIDO` con `data.siguiente_disponible = N+1`.
> - Al **generar** una remisión, el servicio salta los consecutivos ya ocupados y avanza `numero_actual` hasta el primer número libre (lo registra en el log). Si no queda ninguno, marca el rango agotado y responde `422 RANGO_AGOTADO`.
>
> Ejemplo: el prefijo `DEV` emitió `DEV-001`…`DEV-003` y esos viajes se anularon. Al recrear el rango `DEV` desde 1, el próximo viaje obtiene `DEV-004`, no `DEV-001`.

### Tipos de documento válidos

| `tipo_documento` | Descripción |
|---|---|
| `REMISION` | Remisión de viaje de fruto. Extensible a futuro (`FACTURA`, `NOTA_CREDITO`, etc.). |

### Campos

| Campo | Tipo | Requerido al crear | Descripción |
|---|---|---|---|
| `tipo_documento` | string(30) | ✔ | Solo `REMISION` por ahora. |
| `prefijo` | string(20) | ✔ | Único por tenant. Ej: `DEV`, `REM-A`. |
| `numero_desde` | integer | ✔ | Inicio del rango (min: 1). |
| `numero_hasta` | integer | ✔ | Fin del rango. Debe ser ≥ `numero_desde`. |
| `numero_actual` | integer | ✔ | Próximo número a asignar. Debe estar entre `numero_desde` y `numero_hasta`. |
| `descripcion` | string(200) | — | Nota interna sobre el uso del rango. |
| `estado` | boolean | — | Default `true`. |

> `tipo_documento` y `prefijo` son **inmutables** tras la creación (no se pueden editar). Esto garantiza la trazabilidad de los documentos generados.
>
> `numero_actual` **no es editable** una vez que el rango tiene viajes activos asociados. Solo se pueden editar `numero_hasta`, `descripcion` y `estado`.

### Crear (POST)

```json
// POST /rangos-numeracion
{
  "tipo_documento": "REMISION",
  "prefijo": "DEV",
  "numero_desde": 1,
  "numero_hasta": 333,
  "numero_actual": 1,
  "descripcion": "Remisiones DEV para la sede principal"
}
```

**Respuesta 201:**
```json
{
  "data": {
    "id": 1,
    "tenant_id": 5,
    "tipo_documento": "REMISION",
    "prefijo": "DEV",
    "numero_desde": 1,
    "numero_hasta": 333,
    "numero_actual": 1,
    "descripcion": "Remisiones DEV para la sede principal",
    "estado": true
  }
}
```

### Editar (PUT)

Solo `numero_hasta`, `numero_actual` (si no hay viajes activos), `descripcion` y `estado`. Los campos `tipo_documento` y `prefijo` se ignoran silenciosamente.

```json
// PUT /rangos-numeracion/1
{
  "numero_hasta": 500,
  "descripcion": "Rango ampliado a 500"
}
```

### Select (GET)

```json
// GET /rangos-numeracion/select?tipo_documento=REMISION
{
  "data": [
    {
      "id": 1,
      "tipo_documento": "REMISION",
      "prefijo": "DEV",
      "numero_desde": 1,
      "numero_hasta": 333,
      "numero_actual": 35,
      "siguiente_numero": 41,
      "siguiente_remision": "DEV-041",
      "agotado": false
    }
  ]
}
```

> **Para previsualizar la remisión usa `siguiente_remision`, no `numero_actual`.** `numero_actual` es solo el punto de partida; si esos consecutivos ya fueron emitidos (viajes anulados que conservan su remisión), el sistema los salta al guardar. `siguiente_numero` aplica ese mismo salto sin mutar nada, así que es el número que realmente va a quedar en el viaje.
>
> En el ejemplo `numero_actual = 35` pero `DEV-035`…`DEV-040` ya existen, así que el próximo viaje será `DEV-041`. Si el rango se quedó sin números libres, `siguiente_numero` y `siguiente_remision` vienen en `null` y `agotado: true`.

### Errores específicos

| Código HTTP | code | Cuándo |
|---|---|---|
| 409 | `RANGO_CON_VIAJES` | Intento de eliminar un rango o editar `numero_actual` cuando tiene viajes activos asociados. |
| 422 | `RANGO_PREFIJO_DUPLICADO` | Ya existe un rango **no eliminado** con ese prefijo en el tenant (enforced por el unique parcial `(tenant_id, prefijo) WHERE deleted_at IS NULL`). |
| 422 | `RANGO_CONSECUTIVO_EMITIDO` | Se intentó crear un rango (o mover `numero_actual`) sobre consecutivos que el prefijo ya emitió. La respuesta trae `data.ultimo_emitido` y `data.siguiente_disponible`. |
| 422 | `RANGO_INACTIVO` | Se intentó usar al crear un viaje un rango inactivo (`estado = false`) o eliminado lógicamente. |
| 422 | `RANGO_AGOTADO` | No quedan números libres en el rango: `numero_actual > numero_hasta`, o todos los restantes ya fueron emitidos. |

---

## 19. Actividades de Labor (Sublabores)

Catálogo de actividades predefinidas para las tabs **SANIDAD** y **OTROS** del wizard de Operaciones. Reemplaza el campo de texto libre "Trabajo Realizado" por un select poblado desde este catálogo.

### Alcance

Solo aplica a labores donde:
- `tipo = 'SANIDAD'` u `tipo = 'OTROS'` (fijas del sistema), O
- `es_sistema = false` AND `categoria = 'PALMA'` AND `tipo IS NULL` (custom PALMA, que el wizard muestra en la tab "Otros")

Es decir: todo lo que cae en las tabs Sanidad y Otros. Las demás fijas (COSECHA, PLATEO, PODA, FERTILIZACION) y las labores de **finca** no admiten actividades.

> **Diferencia entre SANIDAD y OTROS:** en SANIDAD la actividad es **obligatoria** (el jornal exige `labor_actividad_id` **o** `descripcion`). En OTROS y en las custom de palma ambos campos son **opcionales** — el operador puede elegir del catálogo, escribir texto libre, o no poner nada.

**Fuente única de verdad:** `Labor::admiteActividades()`. El hook `LaborActividad::saving()` y la query de `actividades_por_labor` del wizard se apoyan en ese predicado — no lo dupliques.

### Esquema `labor_actividades`

| Columna | Tipo | Nullable | Descripción |
|---|---|---|---|
| `id` | bigint (PK) | No | |
| `tenant_id` | bigint (FK) | No | |
| `labor_id` | bigint (FK → `labores`) | No | `restrictOnDelete` |
| `nombre` | varchar(150) | No | |
| `precio` | decimal(12,2) | **Sí** | Precio propio de la sublabor. `NULL` **o `0`** → el jornal usa `labores.precio_palma`. Solo editable con `configuracion.editar`. Ver **Precio de la sublabor** abajo |
| `estado` | boolean | No | default: `true` |
| `created_at` / `updated_at` | timestamp | Sí | |

**Constraints:** `UNIQUE (tenant_id, labor_id, nombre)` · CHECK `precio IS NULL OR precio >= 0` · Índice: `(tenant_id, labor_id, estado)`

### Endpoints

| Método | Endpoint | Permiso | Descripción |
|---|---|---|---|
| `GET` | `/labores/{labor}/actividades` | `configuracion.editar` \| `operaciones.crear` \| `operaciones.editar` | Lista activas (sin `?estado`) o todas (`?estado=all`) o inactivas (`?estado=false`) |
| `POST` | `/labores/{labor}/actividades` | `configuracion.editar` | Crea desde pantalla de configuración |
| `POST` | `/labores/{labor}/actividades/wizard` | `operaciones.crear` \| `operaciones.editar` | Quick-create desde el wizard (sin `configuracion.editar`) |
| `GET` | `/labor-actividades/{actividad}` | `configuracion.editar` | Detalle |
| `PUT` | `/labor-actividades/{actividad}` | `configuracion.editar` | Actualizar |
| `DELETE` | `/labor-actividades/{actividad}` | `configuracion.editar` | Eliminar. Borra en cascada los precios pactados con terceros para esa sublabor (`tercero_labor_actividad_precios`) |

### Body POST/PUT

```json
{
  "nombre": "Fumigación foliar",
  "precio": 1200.00,
  "estado": true
}
```

- `precio` es **opcional** (`numeric`, `min:0`, máx. 2 decimales, tope `99999999.99`).
- Omitirlo en un `PUT` lo deja **intacto**; enviar `"precio": null` lo **borra** y restaura el fallback a `labores.precio_palma`.
- **`0` se comporta igual que `null` al calcular**: el jornal hereda `labores.precio_palma`. Cero no es una tarifa de cero pesos — es lo que manda el formulario cuando el campo se deja vacío. Si la **labor padre** tampoco tiene precio, el jornal del colaborador propio se paga al jornal mínimo del día (ver "Labor sin precio — piso del jornal mínimo").
- Solo se acepta en los endpoints bajo `configuracion.editar`. El quick-create del wizard lo ignora.

### Respuesta GET lista

```json
{
  "data": [
    { "id": 1, "labor_id": 5, "nombre": "Fumigación foliar",  "precio": "1200.00", "estado": true },
    { "id": 2, "labor_id": 5, "nombre": "Control de chinche", "precio": null,      "estado": true }
  ]
}
```

### `storeFromWizard` — comportamiento

- Recibe solo `nombre`. **Nunca acepta `precio`**: si el body lo trae, se descarta y la sublabor se crea con `precio = NULL`. Es la separación que pide el módulo — se crean desde Operaciones, se les pone precio en Paramétricas.
- Usa `firstOrCreate`: si el nombre ya existe, devuelve **409 `ACTIVIDAD_DUPLICADA`** con el registro existente en `data` (mismo patrón que `storeFromWizard` de labores de finca e insumos).
- Requiere `operaciones.crear` o `operaciones.editar` (NO `configuracion.editar`).

### Precio de la sublabor y precedencia

`labor_actividades.precio` overridea **solo el monto**. El `tipo_pago` (POR_PALMA vs JORNAL_FIJO) siempre se hereda de la labor padre — por eso esta tabla no tiene `tipo_pago` ni `tarifa_jornal`, a diferencia de `tercero_labor_precios`.

**Aplica únicamente a colaboradores propios.** Un jornal de operario de tercero ignora este precio por completo: lo pactado con el contratista es contractual y sale solo de sus tablas. Desde 2026-11-03 el contratista pacta **su propio** precio por sublabor en `tercero_labor_actividad_precios` (`POST /terceros/{t}/actividad-precios`, [API_TERCEROS.md §6.3](./API_TERCEROS.md)); si no lo pactó, cobra lo pactado por labor o el catálogo.

La cascada que aplica `JornalCalculationService::resolverPrecioLabor()`:

```
jornal de operario (tercero_id != null):
    tercero_labor_actividad_precios  →  tercero_labor_precios  →  labores.precio_palma  →  NULL
        (la sublabor del tenant no participa; la pactada con ese tercero sí, y solo el monto)

jornal de colaborador propio:
    labor_actividades.precio  →  labores.precio_palma  →  NULL
```

Notas:

- `precio = NULL` reproduce exactamente el comportamiento previo a esta columna. Al desplegar, todas las sublabores existentes quedan en `NULL`, así que **ningún jornal histórico cambia de valor**.
- El precio se aplica igual en POR_PALMA (`precio × cantidad_palmas`) que en JORNAL_FIJO (valor plano), según el `tipo_pago` de la labor.
- FERTILIZACION y COSECHA no admiten sublabores, así que sus fórmulas (`precio_abono` por rango de gramos y `precios_cosecha`) no se ven afectadas.
- **Los jornales guardan `valor_total` como snapshot.** Cambiar el precio de una sublabor **no re-liquida** jornales ya guardados: la nómina suma los `valor_total` persistidos. Un jornal solo se re-calcula si su planilla se edita estando en `BORRADOR` — una vez aprobada, el valor queda sellado.
- El precio se ignora si la sublabor no pertenece a la labor del jornal (validación 422 en el request + verificación redundante en el servicio).

### Códigos de error específicos

| Código HTTP | `code` | Cuándo |
|---|---|---|
| 422 | `LABOR_NO_ADMITE_ACTIVIDADES` | La labor no es SANIDAD, OTROS ni custom PALMA |
| 409 | `ACTIVIDAD_DUPLICADA` | Nombre ya existe para esa labor en el tenant |
| 409 | `ACTIVIDAD_CON_JORNALES` | Intento de eliminar una actividad con jornales asociados |

### Integración con `wizardInit`

El endpoint `GET /operaciones[/{id}]/wizard-init` incluye en `parametricas.actividades_por_labor` un diccionario indexado por `labor_id`:

```json
{
  "actividades_por_labor": {
    "5": [
      { "id": 1, "labor_id": 5, "nombre": "Fumigación foliar",  "precio": "1200.00" },
      { "id": 2, "labor_id": 5, "nombre": "Control de chinche", "precio": null }
    ],
    "12": [
      { "id": 3, "labor_id": 12, "nombre": "Limpieza de drenajes", "precio": "800.00" }
    ]
  }
}
```

El frontend indexa por `labor_id` para poblar el select cuando el usuario elige SANIDAD u OTROS. `precio` sirve para el preview del valor del jornal — recordar que **solo aplica si la persona seleccionada es un colaborador propio**, no un operario de tercero.

> El wizard incluye solo las sublabores **activas**; el bundle de Configuración (§17) incluye también las inactivas, porque esa pantalla las administra.

---

## Códigos de error comunes

| HTTP | Significado |
|------|-------------|
| 401  | Token JWT inválido o expirado |
| 403  | Sin permiso `configuracion.editar` |
| 404  | Recurso no encontrado |
| 409  | Conflicto (no se puede eliminar por dependencias) |
| 422  | Error de validación (ver campo `errors`) |
| 500  | Error interno del servidor |
