# API de Colaboradores

> Base URL: `/api/v1/tenant`
> Requiere: `Authorization: Bearer {token}` + `X-Tenant-Id: {id}`

---

## Endpoints

| Método | Ruta | Permiso | Descripción |
|--------|------|---------|-------------|
| GET | `/colaboradores/wizard-init` | `colaboradores.crear` | Bundle para el wizard de **creación** (paramétricas) |
| GET | `/colaboradores/{id}/wizard-init` | `colaboradores.ver` | Bundle para el wizard de **edición** (colaborador + paramétricas) |
| GET | `/colaboradores/select` | `colaboradores.ver`, `operaciones.crear`, `operaciones.editar`, `novedades.crear` o `novedades.editar` | Listado liviano para dropdowns (wizard) |
| GET | `/colaboradores` | `colaboradores.ver` | Listar colaboradores (paginado) |
| GET | `/colaboradores/{id}` | `colaboradores.ver` (+ `nomina.ver` para `pagos`) | Detalle de un colaborador. 🆕 Trae `pagos`: sus nóminas con el total general (pestaña "Pagos", §13) |
| POST | `/colaboradores` | `colaboradores.crear` | Crear colaborador |
| PUT | `/colaboradores/{id}` | `colaboradores.editar` | Editar colaborador |
| DELETE | `/colaboradores/{id}` | `colaboradores.eliminar` | Eliminar colaborador (soft delete) |
| POST | `/colaboradores/{id}/restaurar` | `colaboradores.crear` | Restaurar colaborador eliminado |
| PATCH | `/colaboradores/{id}/toggle` | `colaboradores.editar` | Activar/Desactivar |
| POST | `/colaboradores/{id}/avatar` | `colaboradores.editar` | Subir avatar del colaborador |
| DELETE | `/colaboradores/{id}/avatar` | `colaboradores.editar` | Eliminar avatar del colaborador |

Los endpoints de documentos del expediente están en su propia tabla, más abajo ("Documentos del Colaborador").

---

## 0. Wizard Init — Bundle de inicialización

Endpoint diseñado para **reemplazar las peticiones paralelas** (8 al crear, 9 al editar: las mismas más `colaboradores/{id}`) que el frontend hace al montar el wizard de creación/edición de colaboradores. Devuelve en una sola respuesta el colaborador (si aplica) más todas las paramétricas necesarias. Internamente cada paramétrica está cacheada en el servidor (TTL 15 min las del tenant, 6 h las ubicaciones); por lo general la respuesta es prácticamente instantánea después del primer hit.

### Modo edición

```
GET /api/v1/tenant/colaboradores/{id}/wizard-init
```

**Permiso:** `colaboradores.ver`

### Modo creación

```
GET /api/v1/tenant/colaboradores/wizard-init
```

**Permiso:** `colaboradores.crear`

En modo creación no hay colaborador que cargar; `data.colaborador` viene `null`.

### Response 200

```json
{
  "data": {
    "colaborador": {
      "id": 18,
      "primer_nombre": "Juan",
      "segundo_nombre": "Carlos",
      "primer_apellido": "Pérez",
      "segundo_apellido": "López",
      "tipo_documento": "CC",
      "documento": "1098765432",
      "...": "... resto del colaborador igual que GET /colaboradores/{id} ...",
      "predio": { "id": 1, "nombre": "Finca El Palmar" },
      "contrato_vigente": { "...": "..." }
    },
    "parametricas": {
      "predios": [
        { "id": 1, "nombre": "Finca El Palmar", "estado": true }
      ],
      "eps":                  [ { "id": 1, "nombre": "Sura" } ],
      "arl":                  [ { "id": 1, "nombre": "Positiva" } ],
      "fondos_pension":       [ { "id": 1, "nombre": "Porvenir" } ],
      "fondos_cesantias":     [ { "id": 1, "nombre": "Porvenir" } ],
      "entidades_bancarias":  [ { "id": 1, "nombre": "Bancolombia" } ],
      "departamentos":        [ { "codigo": "68", "nombre": "Santander" } ],
      "documento_categorias": {
        "DATOS_BASE":          { "label": "Datos base", "unico_por_tipo": true, "tipos": { "...": "..." } },
        "CONTRATACION_LABORAL":{ "label": "Contratación laboral", "...": "..." },
        "...": "..."
      }
    }
  }
}
```

### Notas para el frontend

- **Reemplaza estas 9 peticiones individuales** (ver `consultas-editar-colaborador.md`): `predios?per_page=100`, `documento-categorias`, `eps/select`, `arl/select`, `fondos-pension/select`, `fondos-cesantias/select`, `entidades-bancarias/select`, `auth/departamentos` y `colaboradores/{id}`.
- **`parametricas.predios` trae todos los predios, activos e inactivos**; cada ítem lleva `estado`. Para el selector "Predio asignado" conviene ofrecer solo los de `estado: true`, más el que el colaborador ya tenga asignado aunque esté inactivo. Crear, editar o eliminar un predio refresca esta lista de inmediato (2026-12-14; antes podía tardar hasta 15 minutos). No hay parámetro para filtrarla en el servidor.
- **NO incluye** municipios (se cargan condicionalmente cuando cambia el departamento) ni documentos del colaborador (se cargan al llegar al paso 7). Esos endpoints siguen igual.
- Los selects de paramétricas pueden recibir valores legacy que ya no existen en el catálogo (ej. una EPS retirada). El frontend debe seguir el patrón actual: mostrar el valor pre-cargado aunque no esté en la lista.
- El header `Cache-Control: private, max-age=0, must-revalidate` indica al navegador que NO cachee la respuesta — el caché vive en el servidor a nivel de paramétricas, no en el cliente, para no servir datos del colaborador desactualizados.
- Endpoints legacy individuales (`/predios`, `/eps/select`, etc.) siguen funcionando y soportados — otros consumidores (paneles de configuración, dashboards) los siguen usando.

---

## 0. Listado liviano para Dropdowns (`/select`)

Endpoint pensado para poblar el componente "Agregar colaborador" del wizard de Operaciones y cualquier otro select. **Sin paginación**, devuelve todos los empleados que coincidan con los filtros, con solo los campos imprescindibles.

```
GET /api/v1/tenant/colaboradores/select
```

**Permiso:** acepta cualquiera de: `colaboradores.ver`, `operaciones.crear`, `operaciones.editar`, `novedades.crear`, `novedades.editar` — así un operador que solo tenga permisos de Operaciones o de Novedades también puede usar el dropdown.

### Query Parameters

| Parámetro | Tipo | Default | Descripción |
|-----------|------|---------|-------------|
| `estado` | boolean | `true` | Por defecto devuelve solo **activos**. Enviar `false` para inactivos. Con `fecha` y sin `estado` explícito, además de los activos entran los **retirados en esa fecha o después** aunque su ficha ya esté inactiva (el retiro la apaga, pero el retirado el 20 estaba el 19); con `estado` explícito manda `estado`. |
| `modalidad_pago` | string | — | Filtra por `FIJO` o `PRODUCCION` (útil para wizards de nómina) |
| `predio_id` | integer | — | Solo los asignados a un predio |
| 🆕 `fecha` | date `YYYY-MM-DD` | — | Solo quienes tienen un contrato que **cubre ese día**: contrato con `estado = true`, `fecha_inicio <= fecha` y `fecha_terminacion` nula (indefinido) o `>= fecha`. Quien no tiene contratos registrados pasa el filtro. Pensado para la planilla de esa fecha; es la misma regla de `colaboradores[].vinculacion[]` en el `wizard-init` de Operaciones ([API_OPERACIONES.md §1.1](./API_OPERACIONES.md)). Formato inválido → 422. 🆕 Con `fecha`, cada ítem trae además **`novedad_vigente`** (PR-N3, ver abajo). |
| 🆕 `q` (2026-10-26) | string (≤ 100) | — | Búsqueda por nombre o cédula. El texto se parte por espacios y **cada palabra** debe aparecer (`ILIKE`, parcial, sin distinguir mayúsculas) en alguna de las cuatro columnas de nombre o en `documento`: `q=Ariel Quevedo` encuentra a quien tiene "Ariel" en un nombre y "Quevedo" en un apellido, en cualquier orden. Vacío o solo espacios = sin filtro. Más de 100 caracteres → 422. Se combina con los demás filtros. *Antes se aceptaba pero se ignoraba (devolvía la lista completa).* |

### Response 200

```json
{
  "data": [
    { "id": 10, "nombre_completo": "Juan Carlos Pérez López", "documento": "1098765432", "modalidad_pago": "PRODUCCION",
      "eps": "EPS Sura", "arl": "ARL Sura",
      "novedad_vigente": { "fuente": "AUSENCIA", "id": 88, "tipo": { "codigo": "INCAPACIDAD_EPS", "nombre": "Incapacidad EPS - General", "color": "#FF6B6B" },
                           "estado": "APROBADA", "fecha_inicio": "2026-10-01", "fecha_fin": "2026-10-10", "parcial": false } },
    { "id": 11, "nombre_completo": "María García Rojas",     "documento": "1110000111", "modalidad_pago": "FIJO", "eps": null, "arl": null, "novedad_vigente": null }
  ]
}
```

**Importante:**
- 🆕 **`eps` y `arl`** (2026-10-26): las afiliaciones tal como están en la ficha (`empleados.eps`, `empleados.arl`: texto libre que elige el wizard de Colaboradores entre las paramétricas, **no** una FK a `eps/select` ni `arl/select`). `null` cuando la ficha no la tiene. Van siempre, con o sin `fecha`. Su consumidor es el Paso 2 del wizard de Novedades ([API_NOVEDADES.md §4.1](./API_NOVEDADES.md)): al elegir el colaborador, el front rellena el campo "Entidad (EPS o ARL)" de una incapacidad con `eps` si el motivo es `INCAPACIDAD_EPS` o con `arl` si es `INCAPACIDAD_ARL`, y el usuario puede corregirlo; lo que se guarda en la novedad es lo que el front envíe en `entidad`. Así el registrador que solo tiene `novedades.crear` no necesita `GET /colaboradores/{id}` (que exige `colaboradores.ver`) ni una segunda llamada.
- 🆕 **`novedad_vigente`** (PR-N3, [API_NOVEDADES.md](./API_NOVEDADES.md)): solo se resuelve cuando se envía `fecha`; sin `fecha` es `null` para todos. Es la novedad que cubre ese día al colaborador —ausencia de **cualquier origen** (planilla, Novedades, importación) no rechazada, o vacación viva (`PENDIENTE`, `APROBADA`, `PAGADA`)—, y se resuelve en dos consultas para toda la lista. Prioridad si tiene varias: ausencia de día completo, luego vacación, luego parcial. `fuente` es `AUSENCIA` o `VACACION`; `tipo.codigo` es el `tipo_base` del motivo o `VACACIONES`; `parcial: true` = tiene horario (no cubre el día, solo se marca). **No filtra ni bloquea**: el selector lo pinta como pinta "de vacaciones" con `en_vacaciones[]`, y el usuario decide. Una advertencia al registrar un jornal sobre un día con novedad queda fuera de alcance.
- Sin `meta` (no es paginado).
- Se recomienda cachear la respuesta en el cliente y refrescar solo cuando cambie el formulario de colaboradores.
- Para vistas administrativas con paginación, filtros avanzados y todos los campos del empleado, usa `GET /colaboradores` (sección 1).

---

## 1. Listar Colaboradores

```
GET /api/v1/tenant/colaboradores
```

### Query Parameters

| Parámetro | Tipo | Descripción |
|-----------|------|-------------|
| `search` | string | Busca por primer nombre, segundo nombre, primer apellido, segundo apellido o documento |
| `cargo` | string | Filtra por cargo (búsqueda parcial) |
| `modalidad_pago` | string | Enum: `FIJO` o `PRODUCCION` |
| `predio_id` | integer | Filtra por predio asignado |
| `estado` | boolean | `true` = activos, `false` = inactivos |
| `incluir_eliminados` | boolean | `true` incluye colaboradores soft-deleted en el resultado (junto con los vigentes) |
| `solo_eliminados` | boolean | `true` retorna **únicamente** los colaboradores eliminados (soft delete) |
| `per_page` | integer | Registros por página (default: 15) |

### Response 200

```json
{
  "data": [
    {
      "id": 1,
      "primer_nombre": "Juan",
      "segundo_nombre": "Carlos",
      "primer_apellido": "Pérez",
      "segundo_apellido": "López",
      "tipo_documento": "CC",
      "documento": "1098765432",
      "fecha_nacimiento": "1990-05-15",
      "fecha_expedicion_documento": "2008-06-01",
      "lugar_expedicion": "Bucaramanga",
      "cargo": "Jornalero",
      "salario_base": "1423500.00",
      "subsidio_transporte": true,
      "modalidad_pago": "PRODUCCION",
      "correo_electronico": "juan@email.com",
      "telefono": "3001234567",
      "direccion": "Calle 45 #12-30",
      "municipio": "Barrancabermeja",
      "departamento": "Santander",
      "eps": "Sura",
      "fondo_pension": "Porvenir",
      "fondo_cesantias": "Porvenir",
      "arl": "Sura",
      "caja_compensacion": "Cafam",
      "talla_camisa": "M",
      "talla_pantalon": "32",
      "talla_calzado": "42",
      "tipo_cuenta": "AHORROS",
      "entidad_bancaria": "Bancolombia",
      "numero_cuenta": "04512345678",
      "contacto_emergencia_nombre": "María López",
      "contacto_emergencia_telefono": "3109876543",
      "fecha_ingreso": "2025-01-15",
      "fecha_retiro": null,
      "motivo_retiro": null,
      "estado": true,
      "created_at": "2026-04-06T10:00:00.000000Z",
      "updated_at": "2026-04-06T10:00:00.000000Z",
      "predio": {
        "id": 1,
        "nombre": "Finca El Palmar"
      }
    }
  ],
  "meta": {
    "current_page": 1,
    "last_page": 3,
    "per_page": 15,
    "total": 42
  }
}
```

> **Nota para el frontend:** La tarjeta de colaborador obtiene:
> - **Iniciales**: primera letra de `primer_nombre` + primera letra de `primer_apellido`
> - **Nombre completo**: `primer_nombre` + `segundo_nombre` (si existe) + `primer_apellido` + `segundo_apellido` (si existe)
> - **Cédula**: `documento`
> - **Cargo**: `cargo`
> - **Modalidad de pago**: `modalidad_pago` (`FIJO` = "Fijo", `PRODUCCION` = "Producción")
> - **Salario base**: `salario_base`
> - **Predio**: `predio.nombre` (puede ser null)
> - **Estado**: `estado`

---

## 2. Detalle de Colaborador

```
GET /api/v1/tenant/colaboradores/{id}
```

### Response 200

```json
{
  "data": {
    "id": 1,
    "primer_nombre": "Juan",
    "segundo_nombre": "Carlos",
    "primer_apellido": "Pérez",
    "segundo_apellido": "López",
    "tipo_documento": "CC",
    "documento": "1098765432",
    "fecha_nacimiento": "1990-05-15",
    "fecha_expedicion_documento": "2008-06-01",
    "lugar_expedicion": "Bucaramanga",
    "cargo": "Jornalero",
    "salario_base": "1423500.00",
    "subsidio_transporte": true,
    "modalidad_pago": "PRODUCCION",
    "correo_electronico": "juan@email.com",
    "telefono": "3001234567",
    "direccion": "Calle 45 #12-30",
    "municipio": "Barrancabermeja",
    "departamento": "Santander",
    "eps": "Sura",
    "fondo_pension": "Porvenir",
    "fondo_cesantias": "Porvenir",
    "arl": "Sura",
    "caja_compensacion": "Cafam",
    "talla_camisa": "M",
    "talla_pantalon": "32",
    "talla_calzado": "42",
    "tipo_cuenta": "AHORROS",
    "entidad_bancaria": "Bancolombia",
    "numero_cuenta": "04512345678",
    "contacto_emergencia_nombre": "María López",
    "contacto_emergencia_telefono": "3109876543",
    "fecha_ingreso": "2025-01-15",
    "fecha_retiro": null,
    "motivo_retiro": null,
    "estado": true,
    "created_at": "2026-04-06T10:00:00.000000Z",
    "updated_at": "2026-04-06T10:00:00.000000Z",
    "predio": {
      "id": 1,
      "nombre": "Finca El Palmar"
    },
    "contrato_vigente": {
      "id": 5,
      "empleado_id": 1,
      "fecha_inicio": "2025-01-15",
      "fecha_terminacion": null,
      "motivo_terminacion": null,
      "salario": "1423500.00",
      "tipo_contrato": "INDEFINIDO",
      "fecha_fin_pactada": null,
      "estado_contrato": "VIGENTE",
      "adjunto_path": "tenants/1/empleados/1/contratos/abc123.pdf",
      "adjunto_nombre_original": "contrato_juan_2025.pdf",
      "observacion": null,
      "estado": true
    },
    "pagos": {
      "filas":   [ { "...": "una fila por nómina, ver §13" } ],
      "totales": { "...": "total general, ver §13" },
      "meta":    { "current_page": 1, "last_page": 2, "per_page": 15, "total": 24 }
    }
  }
}
```

🆕 **`pagos`** (2026-12-14): las nóminas en las que ha estado el colaborador, para la pestaña "Pagos" de la ficha. Viene en esta misma respuesta; `null` si el usuario no tiene `nomina.ver`. Contrato completo, filtros y paginación en la [sección 13](#13-pagos-en-la-ficha-nóminas-del-colaborador--2026-12-14). `wizard-init` **no** lo trae.

---

## 3. Crear Colaborador

```
POST /api/v1/tenant/colaboradores
```

### Body (JSON)

```json
{
  "primer_nombre": "Juan",
  "segundo_nombre": "Carlos",
  "primer_apellido": "Pérez",
  "segundo_apellido": "López",
  "tipo_documento": "CC",
  "documento": "1098765432",
  "fecha_nacimiento": "1990-05-15",
  "fecha_expedicion_documento": "2008-06-01",
  "lugar_expedicion": "Bucaramanga",
  "cargo": "Jornalero",
  "salario_base": 1423500,
  "subsidio_transporte": true,
  "modalidad_pago": "PRODUCCION",
  "predio_id": 1,
  "fecha_ingreso": "2025-01-15",
  "fecha_retiro": null,
  "eps": "Sura",
  "fondo_pension": "Porvenir",
  "fondo_cesantias": "Porvenir",
  "arl": "Sura",
  "caja_compensacion": "Cafam",
  "talla_camisa": "M",
  "talla_pantalon": "32",
  "talla_calzado": "42",
  "tipo_cuenta": "AHORROS",
  "entidad_bancaria": "Bancolombia",
  "numero_cuenta": "04512345678",
  "correo_electronico": "juan@email.com",
  "telefono": "3001234567",
  "direccion": "Calle 45 #12-30",
  "municipio": "Barrancabermeja",
  "departamento": "Santander",
  "contacto_emergencia_nombre": "María López",
  "contacto_emergencia_telefono": "3109876543"
}
```

### Campos obligatorios

| Campo | Tipo | Reglas |
|-------|------|--------|
| `primer_nombre` | string | Máx. 50 caracteres |
| `primer_apellido` | string | Máx. 50 caracteres |
| `tipo_documento` | string | `CC`, `TI`, `PASAPORTE`, `CE`, `PPT` |
| `documento` | string | Máx. 50, único por tenant |
| `fecha_nacimiento` | date | Mínimo 14 años de edad |
| `fecha_expedicion_documento` | date | No puede ser futura |
| `cargo` | string | Máx. 100 caracteres |
| `salario_base` | decimal | **Obligatorio solo si `modalidad_pago=FIJO`**. Mín. 0. Para `PRODUCCION` es opcional — ver nota abajo. |
| `modalidad_pago` | string | Enum: `FIJO` o `PRODUCCION` |
| `fecha_ingreso` | date | No puede ser futura |

### Campos opcionales

| Campo | Tipo | Reglas |
|-------|------|--------|
| `segundo_nombre` | string | Máx. 50 |
| `segundo_apellido` | string | Máx. 50 |
| `lugar_expedicion` | string | Máx. 100 |
| `predio_id` | integer | ID de predio existente (nullable) |
| `fecha_retiro` | date | Debe ser >= fecha_ingreso |
| `tipo_contrato` | string | `INDEFINIDO` (default) · `TERMINO_FIJO` · `OBRA_LABOR`. **No es columna de la ficha**: se guarda en el contrato que se crea (`contrato_vigente.tipo_contrato`). Lo exige la indemnización del CST art. 64 en la liquidación final (PR-L9). |
| `fecha_fin_pactada` | date | **Obligatoria si `tipo_contrato = TERMINO_FIJO`** (`required_if`), >= `fecha_ingreso`; se limpia si el tipo no es término fijo. Va al contrato (`contrato_vigente.fecha_fin_pactada`). |
| `eps` | string | Máx. 50 |
| `fondo_pension` | string | Máx. 50 |
| `fondo_cesantias` | string | Máx. 50 |
| `arl` | string | Máx. 50 |
| `subsidio_transporte` | boolean | Default `true`. **Interruptor de la nómina**: con `false` la nómina **no le paga** el auxilio de transporte, aunque gane menos de 2 salarios mínimos (🆕 2026-12-30; antes el campo se guardaba y la nómina lo ignoraba). `false` es para quien la ley exceptúa: vive en la finca o la empresa le da el transporte. Con `true` se paga si además está bajo el tope y tiene días con derecho ([API_NOMINA.md §9.3](API_NOMINA.md#93-subsidio-de-transporte)). Cambiarlo rige para lo que se liquide después; no toca nóminas ya liquidadas. Un `null` explícito se trata como "no enviado" (alta: queda `true`; edición: conserva el valor). |
| `caja_compensacion` | string | Máx. 50 |
| `talla_camisa` | string | Máx. 10 |
| `talla_pantalon` | string | Máx. 10 |
| `talla_calzado` | string | Máx. 5 |
| `tipo_cuenta` | string | `AHORROS`, `CORRIENTE`, `EFECTIVO` |
| `entidad_bancaria` | string | Máx. 50 |
| `numero_cuenta` | string | Máx. 30 |
| `correo_electronico` | string | Email válido, máx. 100 |
| `telefono` | string | Máx. 50 |
| `direccion` | string | Máx. 200 |
| `municipio` | string | Máx. 100 |
| `departamento` | string | Máx. 100 |
| `contacto_emergencia_nombre` | string | Máx. 100 |
| `contacto_emergencia_telefono` | string | Máx. 50 |

### Regla especial: `salario_base` por modalidad

- `modalidad_pago = FIJO` → `salario_base` **obligatorio**. Si falta, responde 422 con `errors.salario_base = ["El salario base es obligatorio para modalidad FIJO"]`.
- `modalidad_pago = PRODUCCION` → `salario_base` **opcional**. Si se omite, el backend lo auto-completa con `tenant_config.salario_minimo_vigente` (SMLV configurado a nivel de tenant). El contrato vigente que se genera al crear el colaborador también usa ese mismo salario.
- `modalidad_pago = PRODUCCION` sin `salario_base` **y** el tenant no tiene `salario_minimo_vigente` configurado → responde 422 con `errors.salario_base = ["No hay salario mínimo vigente configurado en el tenant. Configúralo en Ajustes o envía salario_base explícito."]`.

Aplica igual en `PUT /colaboradores/{id}`: si se cambia la modalidad a `PRODUCCION` sin enviar `salario_base`, se defaultea al SMLV del tenant; si se cambia a `FIJO`, `salario_base` pasa a ser obligatorio en ese update.

### Response 201

```json
{
  "message": "Colaborador creado correctamente",
  "data": { "...colaborador con predio cargado..." }
}
```

### Response 422 (validación)

```json
{
  "message": "Error de validación",
  "errors": {
    "documento": ["Ya existe un colaborador con este número de documento"],
    "fecha_nacimiento": ["El colaborador debe tener al menos 14 años"]
  }
}
```

---

## 4. Editar Colaborador

```
PUT /api/v1/tenant/colaboradores/{id}
```

### Body (JSON)

Enviar solo los campos que se desean actualizar. Las mismas reglas que crear, pero todos los campos son opcionales (usan `sometimes`).

Se puede incluir `estado` (boolean) para activar/desactivar.

```json
{
  "primer_nombre": "Juan",
  "cargo": "Supervisor",
  "salario_base": 1800000,
  "predio_id": 2
}
```

### Finalización de contrato (`fecha_retiro`)

Cuando se registra una fecha de finalización el backend exige el **motivo** y acepta
un **soporte documental** opcional. Campos:

| Campo | Tipo | Obligatorio | Reglas |
|-------|------|-------------|--------|
| `fecha_retiro` | date | No | Debe ser >= `fecha_ingreso`. Enviar `null` para quitarla (reingreso). |
| `motivo_retiro` | string | **Sí, si `fecha_retiro` es nueva o cambió** | Texto libre tal como lo envía el front, máx. 255. |
| `soporte_finalizacion` | file | No | Solo **PDF**, máx. **10 MB**. Solo se acepta junto con `fecha_retiro`. |

**Reglas de obligatoriedad del motivo:**

- Si `fecha_retiro` viene con valor y es distinta a la guardada (o el colaborador no tenía fecha), `motivo_retiro` es obligatorio → 422.
- Si el wizard reenvía la **misma** `fecha_retiro` ya guardada y el colaborador ya tiene `motivo_retiro`, no se exige de nuevo. Si se envía, se actualiza.
- Si `fecha_retiro` viene `null`, `motivo_retiro` se limpia automáticamente.

**Qué hace el backend al finalizar:**

1. Guarda `fecha_retiro` y `motivo_retiro` en el colaborador (se devuelven en `GET /colaboradores/{id}` y en `wizard-init`, para pre-cargar el formulario).
2. Termina el contrato vigente: `estado_contrato = TERMINADO`, `fecha_terminacion = fecha_retiro`, `motivo_terminacion = motivo_retiro`. A partir de ahí `contrato_vigente` viene `null`. Desde PR-L9 esta rama vive en `App\Services\Colaboradores\RetiroContratoService::terminar()`, el **mismo código** que usa la liquidación final al aprobar.
3. Si llega `soporte_finalizacion`, lo guarda en el expediente del colaborador como documento de categoría **`CONTRATACION_LABORAL`** y tipo **`TERMINACION_DE_CONTRATO`**, con `fecha_documento = fecha_retiro` y `observacion = motivo_retiro`. Se ve en `GET /colaboradores/{id}/documentos?categoria=CONTRATACION_LABORAL` y se descarga/visualiza con los endpoints de documentos. Se acumula: cada finalización conserva su soporte.
4. 🆕 **Inactiva la ficha si el retiro ya llegó (2026-09-23).** Cuando `fecha_retiro <= hoy` y no queda ningún contrato `VIGENTE`, `estado` pasa a `false` en el mismo acto. Con `fecha_retiro` futura la ficha sigue activa hasta ese día: la apaga la **verificación oportunista** (se dispara al abrir el listado de colaboradores, el `select`, el wizard de planilla o los disponibles de nómina, a lo sumo una vez por hora por tenant, vía cola) o `php artisan colaboradores:inactivar-retirados [--tenant=] [--dry-run]`. Nunca inactiva por `fecha_fin_pactada` (el término fijo vencido sin preaviso se prorroga, CST art. 46). Quitar `fecha_retiro` (reingreso) vuelve a activar la ficha salvo que el body traiga `estado` explícito; anular una liquidación final que aplicó el retiro también la reactiva. Reactivar con `PATCH /toggle` a un retirado **sin** quitarle `fecha_retiro` no dura: la siguiente verificación lo vuelve a apagar; el camino correcto es el reingreso. Auditoría: acción `INACTIVACION_POR_RETIRO` (módulo `COLABORADORES`, usuario "Sistema") cuando lo hace el job o el comando; en el `PUT` y en la aprobación de la liquidación queda dentro de la edición ya auditada. **La inactivación no borra el pasado:** la planilla, la cobertura y la nómina siguen viendo al retirado para fechas anteriores a su retiro (`colaboradores[].vinculacion[]` del `wizard-init` de Operaciones, `GET /colaboradores/select?fecha=` (§0), [API_NOMINA.md §3.1](./API_NOMINA.md)). Ver [PLAN_DISPONIBILIDAD_COLABORADORES_PLANILLA.md](./PLAN_DISPONIBILIDAD_COLABORADORES_PLANILLA.md).

> **La liquidación final también termina contratos (PR-L9).** Aprobar una liquidación final (`POST liquidaciones/finales/{id}/aprobar`, ver [API_LIQUIDACIONES.md §11](API_LIQUIDACIONES.md)) aplica este mismo retiro (fecha + **etiqueta** del motivo del catálogo, p. ej. "Renuncia voluntaria") en la ficha y en el contrato, y anularla lo revierte si nadie tocó la ficha ni el contrato después. Si el colaborador ya está retirado en la ficha, la liquidación debe usar la **misma** fecha (409 `LIQUIDACION_FECHA_RETIRO_DISTINTA`). Editar `tipo_contrato` / `fecha_fin_pactada` con `PUT` actualiza el contrato vigente (el contrato corregido al cambiar `fecha_ingreso`, o el nuevo del reingreso).
>
> **Y el módulo Novedades (PR-N5, 2026-10-01).** `POST novedades/terminaciones` ([API_NOVEDADES.md §6](API_NOVEDADES.md)) registra el retiro con este mismo `RetiroContratoService` pero exige el **código** del catálogo (`motivo`), escribe la etiqueta, guarda las observaciones en `empleado_contratos.observacion_terminacion` (columna nueva) y la carta en el expediente igual que `soporte_finalizacion` (el guardado del PDF vive ahora en `App\Services\Colaboradores\SoporteFinalizacionService`, compartido por los dos caminos, sin cambio de comportamiento aquí). Aplica guardas que el `PUT` **no** tiene (ficha ya retirada, contrato sin VIGENTE, vacaciones o ausencias posteriores al retiro, nóminas y liquidación en curso): este `PUT` sigue siendo el camino para **corregir** la fecha o el motivo y para el **reingreso**. `GET novedades/terminaciones/{contrato}` muestra cualquier terminación, también las hechas por este `PUT` o por la liquidación.

### Corrección de `fecha_ingreso` (2026-10-28)

Cambiar `fecha_ingreso` **corrige** `fecha_inicio` del contrato que la ficha representa: el `VIGENTE` o, si el colaborador está retirado, el último `TERMINADO`. No crea un contrato nuevo ni termina el existente. Solo nace un contrato cuando la ficha no tenía ninguno, o en un **reingreso** (`fecha_retiro = null`): con `fecha_ingreso` nueva en el mismo `PUT` el contrato vigente arranca en esa fecha; sin ella, arranca en la `fecha_ingreso` original y las liquidaciones lo advierten como `CONTRATOS_SOLAPADOS`. Ingreso corregido y `fecha_retiro` en el mismo `PUT` dejan un solo contrato `TERMINADO` con ambas fechas.

> Hasta el 2026-10-28 cada cambio de `fecha_ingreso` terminaba el contrato vigente **con la fecha del día** y creaba otro desde la fecha corregida. Tres correcciones seguidas dejaban tres `TERMINADO` el mismo día más un `VIGENTE` solapado, y cesantías, prima y liquidación final sumaban los mismos días varias veces (926 días de vínculo en un año). Los contratos duplicados que ya existen se depuran en la base (`estado = false` en los sobrantes); desde esa fecha el motor de días también une los solapados sin contar dos veces ([API_LIQUIDACIONES.md Anexo A](API_LIQUIDACIONES.md)).

#### Envío con archivo: `POST` + `_method=PUT`

PHP solo procesa archivos en peticiones `POST`. Cuando se adjunta `soporte_finalizacion`
el front debe enviar **`POST /colaboradores/{id}`** con `Content-Type: multipart/form-data`
y el campo `_method=PUT`. Laravel lo enruta al mismo endpoint de edición. Sin archivo,
el `PUT` JSON de siempre sigue funcionando.

```js
const fd = new FormData();
fd.append('_method', 'PUT');
fd.append('fecha_retiro', '2026-09-08');
fd.append('motivo_retiro', 'Renuncia voluntaria');
if (archivo) fd.append('soporte_finalizacion', archivo);   // File del input, PDF
// Cualquier otro campo del formulario puede ir en el mismo FormData.
// Booleanos: enviar "1"/"0" (o "true"/"false"). Vacíos: enviar "" y el backend los toma como null.

await axios.post(`/api/v1/tenant/colaboradores/${id}`, fd, {
  headers: {
    'Authorization': `Bearer ${token}`,
    'X-Tenant-Id': tenantId,
    // No fijar Content-Type: axios pone multipart/form-data con el boundary correcto.
  },
});
```

### Response 200

```json
{
  "message": "Colaborador actualizado correctamente",
  "data": {
    "...colaborador actualizado con predio...": "...",
    "fecha_retiro": "2026-09-08",
    "motivo_retiro": "Renuncia voluntaria",
    "contrato_vigente": null
  },
  "documento_finalizacion": {
    "id": 12,
    "categoria": "CONTRATACION_LABORAL",
    "tipo_documento": "TERMINACION_DE_CONTRATO",
    "nombre_archivo": "Terminación de contrato 2026-09-08",
    "archivo_nombre_original": "carta_renuncia.pdf",
    "mime_type": "application/pdf",
    "archivo_tamano": 204800,
    "fecha_documento": "2026-09-08",
    "observacion": "Renuncia voluntaria",
    "subido_por": { "id": 5, "name": "Admin" },
    "estado": true,
    "created_at": "2026-09-08T10:00:00.000000Z",
    "updated_at": "2026-09-08T10:00:00.000000Z"
  }
}
```

`documento_finalizacion` viene `null` cuando no se adjuntó soporte. El front puede usarlo
para refrescar la pestaña de documentos sin volver a listar.

### Response 422 (finalización)

```json
{
  "message": "Error de validación",
  "errors": {
    "motivo_retiro": ["El motivo de finalización es obligatorio cuando se registra una fecha de finalización"],
    "soporte_finalizacion": ["El soporte documental debe ser un archivo PDF"]
  }
}
```

Otros mensajes posibles en `soporte_finalizacion`: `El soporte documental no puede superar los 10 MB`,
`El soporte documental solo se puede adjuntar junto con una fecha de finalización`.

---

## 5. Eliminar Colaborador

```
DELETE /api/v1/tenant/colaboradores/{id}
```

> **Comportamiento:** El colaborador se elimina de manera **lógica (soft delete)**.
> Esto preserva todo el historial asociado: jornales, nómina, cosechas, contratos,
> documentos y archivos físicos quedan intactos. El colaborador deja de aparecer en
> listados, dropdowns y reportes operativos. Se puede restaurar con
> `POST /colaboradores/{id}/restaurar`.
>
> Para reportes históricos donde se necesite seguir mostrando el nombre del colaborador
> eliminado, los controladores correspondientes pueden cargar la relación con
> `withTrashed()`.

### Confirmación obligatoria desde el frontend

Antes de invocar este endpoint, el frontend **debe** mostrar un diálogo de
confirmación al usuario advirtiendo del impacto de la acción. Sugerencia de copy:

> ⚠️ **¿Eliminar al colaborador "{nombre_completo}"?**
>
> Esta acción **es irreversible** desde la interfaz operativa: el colaborador
> dejará de aparecer en listados, dropdowns y reportes activos, y se podría
> perder el acceso rápido a su historial (jornales, nómina, cosechas, contratos,
> documentos).
>
> Si tienes dudas, considera **desactivarlo** en su lugar (`PATCH /toggle`) — eso
> lo oculta de las vistas operativas pero lo mantiene en el listado de inactivos.
>
> [Cancelar]   [Sí, eliminar]

> **Nota técnica:** aunque el copy habla en términos de "irreversible" para que
> el usuario lo piense dos veces, internamente es soft delete y un administrador
> puede restaurarlo vía `POST /colaboradores/{id}/restaurar` (visible solo en la
> vista de "Eliminados" usando `?solo_eliminados=true`). El frontend puede
> elegir mostrar este detalle o no según el rol del usuario.

El diálogo debe ser **bloqueante** (modal) y la acción destructiva debe estar
visualmente diferenciada (botón rojo, no-default).

### Response 200

```json
{
  "message": "Colaborador 'Juan Carlos Pérez López' eliminado correctamente"
}
```

---

## 5.5. Restaurar Colaborador

```
POST /api/v1/tenant/colaboradores/{id}/restaurar
```

> **Permiso:** `colaboradores.crear`. Quien pueda crear colaboradores también puede
> restaurarlos (es conceptualmente "volver a darle de alta").

Restaura un colaborador previamente eliminado (soft delete). Mantiene su historial
intacto y vuelve a aparecer en los listados.

### Response 200

```json
{
  "message": "Colaborador 'Juan Carlos Pérez López' restaurado correctamente",
  "data": { "...colaborador con predio y contrato vigente..." }
}
```

### Response 409 — colaborador no eliminado

```json
{
  "message": "El colaborador no está eliminado",
  "code": "EMPLEADO_NO_ELIMINADO"
}
```

### Response 409 — documento duplicado

Cuando, mientras el colaborador estaba eliminado, se creó otro colaborador activo
con el mismo `documento`. No se puede restaurar porque rompería la unicidad.

```json
{
  "message": "No se puede restaurar: ya existe un colaborador activo con este documento",
  "code": "DOCUMENTO_DUPLICADO"
}
```

---

## 6. Activar / Desactivar Colaborador

```
PATCH /api/v1/tenant/colaboradores/{id}/toggle
```

Invierte el estado actual del colaborador (activo ↔ inactivo).

### Response 200

```json
{
  "message": "Colaborador desactivó correctamente",
  "data": {
    "id": 1,
    "estado": false,
    "..."
  }
}
```

---

## Mapeo del Formulario a Secciones

### Sección 1: Datos Personales
- `primer_nombre`, `segundo_nombre`, `primer_apellido`, `segundo_apellido`

### Sección 2: Identificación
- `tipo_documento`, `documento`, `fecha_nacimiento`, `fecha_expedicion_documento`, `lugar_expedicion`

### Sección 3: Contratación
- `cargo` (texto libre), `salario_base` (decimal), `subsidio_transporte` (boolean), `modalidad_pago` (`FIJO` / `PRODUCCION`), `predio_id` (select de predios)

### Sección 4: Fechas Laborales
- `fecha_ingreso`, `fecha_retiro`
- Al editar, si hay `fecha_retiro`: `motivo_retiro` (obligatorio) y `soporte_finalizacion` (PDF opcional). Ver sección 4 del endpoint de edición.

### Sección 5: Seguridad Social
- `eps`, `arl`, `fondo_pension`, `fondo_cesantias`, `caja_compensacion`

### Sección 6: Dotación
- `talla_camisa`, `talla_pantalon`, `talla_calzado`

### Sección 7: Bancario
- `entidad_bancaria`, `tipo_cuenta`, `numero_cuenta`

### Sección 8: Contacto
- `correo_electronico`, `telefono`, `direccion`, `municipio`, `departamento`
- `contacto_emergencia_nombre`, `contacto_emergencia_telefono`

---

## Tipos de Documento

| Código | Nombre |
|--------|--------|
| `CC` | Cédula de Ciudadanía |
| `TI` | Tarjeta de Identidad |
| `PASAPORTE` | Pasaporte |
| `CE` | Cédula de Extranjería |
| `PPT` | Permiso por Protección Temporal |

---

## Avatar del Colaborador

El colaborador tiene un campo opcional `avatar_url` (URL pública generada a partir de
`avatar_path` interno) que puede usarse para mostrar su foto en listados y vistas de
detalle. La imagen se almacena en el disco `public` (URL accesible directamente, sin
endpoint autenticado).

> Si el colaborador no tiene avatar, `avatar_url` viene `null`. El frontend debe caer
> en las iniciales (primer_nombre + primer_apellido) como fallback.

### Endpoints

| Método | Ruta | Permiso |
|--------|------|---------|
| POST | `/colaboradores/{id}/avatar` | `colaboradores.editar` |
| DELETE | `/colaboradores/{id}/avatar` | `colaboradores.editar` |

### Subir / reemplazar avatar

```
POST /api/v1/tenant/colaboradores/{id}/avatar
Content-Type: multipart/form-data
```

#### Body (form-data)

| Campo | Tipo | Obligatorio | Reglas |
|-------|------|-------------|--------|
| `avatar` | file (image) | Sí | Solo `jpg`, `jpeg`, `png`, `webp`. Máx. **3 MB**. |

> Si el colaborador ya tenía un avatar previo, el archivo anterior se elimina del disco
> automáticamente y se reemplaza por el nuevo.

#### Response 200

```json
{
  "message": "Avatar actualizado correctamente",
  "data": {
    "id": 1,
    "primer_nombre": "Juan",
    "...": "...",
    "avatar_url": "https://api.tu-dominio.com/storage/tenants/3/empleados/1/avatar/abc123.png"
  }
}
```

#### Response 422

```json
{
  "message": "Error de validación",
  "errors": {
    "avatar": ["El avatar no puede superar los 3 MB"]
  }
}
```

### Eliminar avatar

```
DELETE /api/v1/tenant/colaboradores/{id}/avatar
```

Borra el archivo del disco y deja `avatar_url` en `null`.

#### Response 200

```json
{
  "message": "Avatar eliminado correctamente",
  "data": { "...colaborador con avatar_url: null..." }
}
```

#### Response 409

```json
{
  "message": "El colaborador no tiene avatar asignado",
  "code": "AVATAR_NOT_FOUND"
}
```

---

## Documentos del Colaborador

### Endpoints de Documentos

| Método | Ruta | Permiso | Descripción |
|--------|------|---------|-------------|
| GET | `/colaboradores/documento-categorias` | `colaboradores.ver` | Categorías y tipos de documento |
| GET | `/colaboradores/{id}/documentos` | `colaboradores.ver` | Listar documentos del colaborador |
| POST | `/colaboradores/{id}/documentos` | `colaboradores.editar` | Subir documento |
| GET | `/colaboradores/{id}/documentos/{docId}` | `colaboradores.ver` | Detalle de un documento |
| GET | `/colaboradores/{id}/documentos/{docId}/descargar` | `colaboradores.ver` | Descargar archivo (Content-Disposition: attachment) |
| GET | `/colaboradores/{id}/documentos/{docId}/visualizar` | `colaboradores.ver` | Visualizar archivo inline (preview en navegador) |
| DELETE | `/colaboradores/{id}/documentos/{docId}` | `colaboradores.editar` | Eliminar documento |

---

### 7. Categorías de Documentos

```
GET /api/v1/tenant/colaboradores/documento-categorias
```

Retorna la estructura de categorías y tipos disponibles. El frontend usa esto para renderizar las pestañas y tipos de documento por cada sección.

### Response 200

```json
{
  "data": {
    "DATOS_BASE": {
      "label": "Datos base",
      "unico_por_tipo": true,
      "tipos": {
        "DOCUMENTO_DE_IDENTIDAD": "Documento de identidad",
        "HOJA_DE_VIDA": "Hoja de vida",
        "ANTECEDENTES": "Antecedentes",
        "AUTORIZACION_DATOS_PERSONALES": "Autorización de datos personales"
      }
    },
    "CONTRATACION_LABORAL": {
      "label": "Contratación laboral",
      "unico_por_tipo": false,
      "tipos": {
        "CONTRATO_DE_TRABAJO": "Contrato de trabajo",
        "ACUERDO_DE_CONFIDENCIALIDAD": "Acuerdo de confidencialidad",
        "TERMINACION_DE_CONTRATO": "Terminación de contrato"
      }
    },
    "SST": {
      "label": "SST",
      "unico_por_tipo": false,
      "tipos": {
        "EXAMEN_DE_INGRESO": "Examen de ingreso"
      }
    },
    "PERMISOS_LICENCIAS": {
      "label": "Permisos, Licencias e Incapacidades",
      "unico_por_tipo": false,
      "permite_tipo_personalizado": true,
      "tipos": {}
    },
    "FINALIZACION_CONTRATO": {
      "label": "Finalización de contrato",
      "unico_por_tipo": false,
      "tipos": {
        "FINALIZACION_CONTRATO": "Finalización de contrato"
      }
    },
    "DESPRENDIBLES": {
      "label": "Desprendibles",
      "unico_por_tipo": false,
      "tipos": {
        "DESPRENDIBLES": "Desprendibles"
      }
    },
    "PRESTAMOS": {
      "label": "Préstamos y adelantos",
      "unico_por_tipo": false,
      "tipos": {
        "SOPORTE_PRESTAMO": "Soporte de préstamo (pagaré / autorización de descuento)"
      }
    },
    "OTROS": {
      "label": "Otros",
      "unico_por_tipo": false,
      "permite_tipo_personalizado": true,
      "tipos": {}
    }
  }
}
```

> **Nota para el frontend:**
> - `unico_por_tipo: true` → Solo puede existir un documento por tipo. Al subir uno nuevo, el backend reemplaza el anterior automáticamente.
> - `unico_por_tipo: false` → Se pueden subir múltiples documentos del mismo tipo.
> - `permite_tipo_personalizado: true` → El usuario puede escribir un tipo libre (categorías "Permisos/Licencias" y "Otros").
> - **PERMISOS_LICENCIAS**: El `tipo_documento` viene del frontend (texto libre).
> - **CONTRATACION_LABORAL / TERMINACION_DE_CONTRATO**: es el tipo que crea automáticamente `PUT /colaboradores/{id}` cuando se adjunta `soporte_finalizacion` junto a `fecha_retiro`. También puede subirse manualmente por este endpoint.
> - **FINALIZACION_CONTRATO**: El `tipo_documento` siempre es `FINALIZACION_CONTRATO`.
> - **DESPRENDIBLES**: El `tipo_documento` siempre es `DESPRENDIBLES`.
> - **PRESTAMOS / SOPORTE_PRESTAMO**: es el tipo que crea `POST /prestamos/{id}/documento` ([API_PRESTAMOS.md §11](API_PRESTAMOS.md)); el documento queda enlazado al préstamo (`prestamos.empleado_documento_id`) y borrarlo desde aquí deja el préstamo sin soporte. Un documento subido manualmente a esta categoría **no** se enlaza a ningún préstamo.

---

### 8. Listar Documentos del Colaborador

```
GET /api/v1/tenant/colaboradores/{id}/documentos
```

### Query Parameters

| Parámetro | Tipo | Descripción |
|-----------|------|-------------|
| `categoria` | string | Filtra por categoría (ej: `DATOS_BASE`, `SST`, `CONTRATACION_LABORAL`) |

### Response 200

```json
{
  "data": [
    {
      "id": 1,
      "categoria": "DATOS_BASE",
      "tipo_documento": "DOCUMENTO_DE_IDENTIDAD",
      "nombre_archivo": "Documento de identidad",
      "archivo_nombre_original": "cedula_scan.pdf",
      "mime_type": "application/pdf",
      "archivo_tamano": 245760,
      "fecha_documento": "2024-03-15",
      "observacion": null,
      "subido_por": {
        "id": 5,
        "name": "Admin"
      },
      "estado": true,
      "created_at": "2026-04-06T10:30:00.000000Z",
      "updated_at": "2026-04-06T10:30:00.000000Z"
    }
  ]
}
```

---

### 9. Subir Documento

```
POST /api/v1/tenant/colaboradores/{id}/documentos
```

> **Content-Type:** `multipart/form-data`

### Body (form-data)

| Campo | Tipo | Obligatorio | Reglas |
|-------|------|-------------|--------|
| `archivo` | file | Sí | Máx. 10 MB. Tipos: pdf, jpg, jpeg, png, webp, doc, docx, xls, xlsx |
| `categoria` | string | Sí | Categoría válida de `DocumentoCategoria` |
| `tipo_documento` | string | Sí | Tipo válido para la categoría, máx. 80 caracteres |
| `nombre_archivo` | string | No | Nombre descriptivo (default: nombre original del archivo) |
| `fecha_documento` | date | No | Fecha del documento, no puede ser futura |
| `observacion` | string | No | Máx. 500 caracteres |

> **Comportamiento con documentos únicos:** Si la categoría tiene `unico_por_tipo: true` (actualmente solo `DATOS_BASE`) y ya existe un documento del mismo tipo para ese colaborador, el archivo anterior se elimina automáticamente y se reemplaza por el nuevo. El resto de las categorías (`CONTRATACION_LABORAL`, `SST`, `PERMISOS_LICENCIAS`, `FINALIZACION_CONTRATO`, `DESPRENDIBLES`, `PRESTAMOS`, `OTROS`) permiten acumular varios documentos del mismo tipo.

### Response 201

```json
{
  "message": "Documento subido correctamente",
  "data": {
    "id": 2,
    "categoria": "DATOS_BASE",
    "tipo_documento": "DOCUMENTO_DE_IDENTIDAD",
    "nombre_archivo": "Documento de identidad",
    "archivo_nombre_original": "cedula_scan.pdf",
    "mime_type": "application/pdf",
    "archivo_tamano": 245760,
    "fecha_documento": "2024-03-15",
    "observacion": null,
    "subido_por": {
      "id": 5,
      "name": "Admin"
    },
    "estado": true,
    "created_at": "2026-04-06T11:00:00.000000Z",
    "updated_at": "2026-04-06T11:00:00.000000Z"
  }
}
```

### Response 422 (validación)

```json
{
  "message": "Error de validación",
  "errors": {
    "archivo": ["El archivo no puede superar los 10 MB"],
    "categoria": ["La categoría seleccionada no es válida"]
  }
}
```

---

### 10. Detalle de Documento

```
GET /api/v1/tenant/colaboradores/{id}/documentos/{docId}
```

### Response 200

```json
{
  "data": {
    "id": 1,
    "categoria": "DATOS_BASE",
    "tipo_documento": "DOCUMENTO_DE_IDENTIDAD",
    "nombre_archivo": "Documento de identidad",
    "archivo_nombre_original": "cedula_scan.pdf",
    "mime_type": "application/pdf",
    "archivo_tamano": 245760,
    "fecha_documento": "2024-03-15",
    "observacion": null,
    "subido_por": {
      "id": 5,
      "name": "Admin"
    },
    "estado": true,
    "created_at": "2026-04-06T10:30:00.000000Z",
    "updated_at": "2026-04-06T10:30:00.000000Z"
  }
}
```

---

### 11. Descargar Documento

```
GET /api/v1/tenant/colaboradores/{id}/documentos/{docId}/descargar
```

Retorna una respuesta **binaria** (`BinaryFileResponse`), **no JSON**, con los siguientes headers:

| Header | Valor |
|--------|-------|
| `Content-Type` | El mime original del archivo (ej. `application/pdf`, `image/png`) |
| `Content-Disposition` | `attachment; filename="<archivo_nombre_original>"` (fuerza descarga) |
| `Content-Length` | Tamaño del archivo en bytes |

### Almacenamiento privado

Los archivos se guardan en `storage/app/private/tenants/{tenantId}/empleados/{empleadoId}/documentos/` usando el disco `local` de Laravel, que apunta a esa carpeta privada.

**¿Por qué privado?** Los documentos contienen datos sensibles (cédulas, contratos, exámenes médicos, desprendibles). La carpeta `private` **no está expuesta** por el servidor web (a diferencia de `storage/app/public/`), por lo que no existe una URL pública directa al archivo. El único acceso es a través de este endpoint, que valida:

1. Autenticación (`Authorization: Bearer {token}`).
2. Tenant correcto (`X-Tenant-Id`).
3. Que el documento pertenezca al colaborador solicitado.
4. Permiso `colaboradores.ver`.

### Uso desde el frontend

> **Importante:** No abrir la URL en una nueva pestaña con `window.open()` ni `<a href>` directo. El navegador **no enviará** los headers `Authorization` ni `X-Tenant-Id`, y la respuesta será `401 Unauthorized`.

Debe hacerse la petición por JS solicitando la respuesta como `blob` y luego disparar la descarga manualmente.

**Ejemplo con Axios:**

```js
const { data, headers } = await axios.get(
  `/api/v1/tenant/colaboradores/${empleadoId}/documentos/${docId}/descargar`,
  {
    responseType: 'blob',
    headers: {
      'Authorization': `Bearer ${token}`,
      'X-Tenant-Id': tenantId,
    },
  }
);

// Extraer el nombre del archivo del header Content-Disposition
const match = /filename="(.+)"/.exec(headers['content-disposition'] || '');
const filename = match ? match[1] : 'documento';

// Disparar descarga
const url = window.URL.createObjectURL(new Blob([data]));
const a = document.createElement('a');
a.href = url;
a.download = filename;
a.click();
window.URL.revokeObjectURL(url);
```

**Ejemplo con Fetch:**

```js
const res = await fetch(url, {
  headers: {
    'Authorization': `Bearer ${token}`,
    'X-Tenant-Id': tenantId,
  },
});
const blob = await res.blob();
// ... mismo patrón con createObjectURL
```

> **Errores comunes en el frontend:**
> - **"Unexpected token in JSON"** → El cliente intentó parsear el binario como JSON. Solución: usar `responseType: 'blob'`.
> - **401 Unauthorized** → Se abrió por URL directa sin headers. Solución: descargar por JS.
> - **404 `Archivo no encontrado en el servidor`** → El registro existe en BD pero el archivo físico se borró del disco.

### Response 200

Archivo binario (descarga directa).

### Response 404

```json
{
  "message": "Archivo no encontrado en el servidor"
}
```

---

### 11.5. Visualizar Documento (preview inline)

```
GET /api/v1/tenant/colaboradores/{id}/documentos/{docId}/visualizar
```

A diferencia de `descargar` (que envía `Content-Disposition: attachment` y fuerza el
diálogo "Guardar como"), este endpoint retorna `Content-Disposition: inline`, lo que
permite renderizar el archivo directamente en el navegador (PDF en `<iframe>`, imagen
en `<img>`).

### Mime types soportados

Solo se permite la previsualización para los siguientes tipos:

| Mime type | Render típico |
|-----------|----------------|
| `application/pdf` | `<iframe>` |
| `image/jpeg` / `image/png` / `image/webp` | `<img>` |

Para otros mime types (docx, xlsx, doc, xls, etc.) responde `415` con código
`MIME_NOT_PREVIEWABLE` y el frontend debe redirigir al endpoint `/descargar`.

### Headers de respuesta (200)

| Header | Valor |
|--------|-------|
| `Content-Type` | El mime original del documento |
| `Content-Disposition` | `inline; filename="<archivo_nombre_original>"` |
| `Content-Length` | Tamaño del archivo en bytes |

### Uso desde el frontend

> **Importante:** Igual que `descargar`, este endpoint requiere `Authorization` y
> `X-Tenant-Id`. **No se puede usar la URL directamente en `<iframe src=...>` ni
> `<embed>`** porque el navegador no envía esos headers en una navegación de iframe
> y la respuesta sería `401 Unauthorized`.

El front debe pedir el archivo como `blob`, generar un `objectURL` con
`URL.createObjectURL` y asignarlo al elemento de UI.

```js
const { data } = await axios.get(
  `/api/v1/tenant/colaboradores/${empleadoId}/documentos/${docId}/visualizar`,
  {
    responseType: 'blob',
    headers: {
      'Authorization': `Bearer ${token}`,
      'X-Tenant-Id': tenantId,
    },
  }
);

const objectUrl = URL.createObjectURL(data);

// PDF:    <iframe :src="objectUrl" />
// Imagen: <img    :src="objectUrl" />

// Acuérdate de revocarlo al desmontar la vista para liberar memoria:
// URL.revokeObjectURL(objectUrl);
```

### Manejo de 415 (mime no previsualizable)

```js
try {
  const res = await axios.get(visualizarUrl, { responseType: 'blob', headers });
  // ... preview
} catch (err) {
  if (err.response?.status === 415) {
    // Caer al endpoint de descarga
    window.location.href = descargarUrl;  // o axios + blob + a.click()
  }
}
```

> **Tip:** como axios devuelve el body 415 como `Blob`, para leer el `code` hay que
> parsearlo: `const text = await err.response.data.text(); JSON.parse(text)`.
> Una alternativa más simple es chequear `mime_type` antes de pedir `/visualizar` y
> elegir el endpoint adecuado en el cliente.

### Response 200

Archivo binario (renderizado inline en navegador).

### Response 415 — mime no previsualizable

```json
{
  "message": "Este tipo de archivo no se puede visualizar inline. Use el endpoint de descarga.",
  "code": "MIME_NOT_PREVIEWABLE",
  "mime_type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
}
```

### Response 404 — archivo no encontrado

```json
{
  "message": "Archivo no encontrado en el servidor"
}
```

---

### 12. Eliminar Documento

```
DELETE /api/v1/tenant/colaboradores/{id}/documentos/{docId}
```

Elimina el registro y el archivo físico del servidor.

### Response 200

```json
{
  "message": "Documento 'DOCUMENTO_DE_IDENTIDAD' eliminado correctamente"
}
```

---

## 13. `pagos` en la ficha: nóminas del colaborador 🆕 2026-12-14

```
GET /api/v1/tenant/colaboradores/{id}
```

No es un endpoint nuevo: el **detalle del colaborador** (§2) trae ahora el bloque `data.pagos`, con una fila por cada nómina en la que ha estado (de la más reciente a la más antigua), el total general y la paginación. Lo consume la pestaña "Pagos" de la ficha.

**Permiso:** la ficha sigue pidiendo `colaboradores.ver`. `pagos` es dato de nómina (devengado, deducciones, neto) y cada fila enlaza a un desprendible que exige `nomina.ver`, así que:

- con `nomina.ver` → `pagos` viene lleno;
- sin `nomina.ver` → **`pagos: null`** y el resto de la ficha responde igual. El front oculta la pestaña cuando llega `null`.

### Query Parameters (todos opcionales)

Sin parámetros, `pagos` trae la primera página (15 filas) de todas las nóminas. Para paginar o filtrar se repite este mismo GET con:

| Parámetro | Tipo | Default | Descripción |
|-----------|------|---------|-------------|
| `pagos_anio` | integer (2000–2100) | — | Solo las nóminas de ese año (`nominas.anio`) |
| `pagos_estado` | string | — | Estado de la **fila** del colaborador: `PENDIENTE` o `LIQUIDADO` |
| `pagos_page` | integer ≥ 1 | `1` | Página |
| `pagos_per_page` | integer 1–100 | `15` | Filas por página |

Un valor inválido responde 422 con el error por campo (`{"message": "Error de validación", "errors": {"pagos_anio": [...]}}`); `pagos_per_page` mayor a 100 también. Quien no envía ninguno no nota cambio alguno en la ficha, salvo la llave nueva.

### Response 200

```json
{
  "data": {
    "id": 64,
    "primer_nombre": "Anderson",
    "...": "... resto de la ficha, igual que en §2 ...",
    "predio": null,
    "contrato_vigente": { "...": "..." },
    "pagos": {
      "filas": [
        {
          "id": 1482,
          "nomina_id": 131,
          "nomina": { "estado": "EN_PROGRESO", "etiqueta": "Campo", "tipo_pago": "QUINCENAL", "anio": 2026, "mes": 3, "quincena": 2, "historico": false },
          "periodo": { "label": "Marzo 2026 – Segunda quincena · Campo (16 al 31)", "fecha_inicio": "2026-03-16", "fecha_fin": "2026-03-31" },
          "salario_tipo": "VARIABLE",
          "estado": "LIQUIDADO",
          "pagado": false,
          "fecha_liquidacion": "2026-04-01",
          "fecha_pago": null,
          "dias_trabajados": 15,
          "devengado": 830000,
          "auxilio_transporte": 0,
          "deducciones": 64000,
          "neto": 766000,
          "desprendible_disponible": true
        },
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
        "nominas": 2,
        "liquidadas": 2,
        "pendientes": 0,
        "devengado": 1904547.5,
        "auxilio_transporte": 124547.5,
        "deducciones": 136000,
        "neto": 1768547.5,
        "neto_pagado": 1002547.5,
        "neto_por_pagar": 766000
      },
      "meta": { "current_page": 1, "last_page": 1, "per_page": 15, "total": 2 }
    }
  }
}
```

Un colaborador que nunca ha estado en una nómina trae `pagos.filas: []` y `pagos.totales` en cero (no `null`: `null` significa "sin permiso").

### Campos de cada fila

| Campo | Qué es |
|-------|--------|
| `id` | Id de la fila del colaborador en esa nómina (`nomina_empleado.id`). **Con este id se pide el desprendible**, no con `nomina_id`. |
| `nomina_id` | Id de la nómina, para navegar a ella (`GET /nominas/{id}`). |
| `nomina.estado` | `BORRADOR`, `EN_PROGRESO` o `CERRADA` (el front la muestra como "Finalizada"). |
| `nomina.historico` | `true` = nómina cargada por archivo (importación de nóminas históricas, [API_NOMINA.md §16](./API_NOMINA.md)). |
| `periodo.label` | El mismo texto que imprime el desprendible. Un mes puede tener varias nóminas con cortes distintos, por eso lleva la etiqueta y los días reales. |
| `salario_tipo` | `FIJO` o `VARIABLE`: cómo se liquidó en esa nómina (puede diferir de la modalidad actual de la ficha). |
| `estado` | Estado de la fila: `PENDIENTE` (aún sin liquidar) o `LIQUIDADO`. |
| `pagado` | `true` cuando la fila está `LIQUIDADO` **y** la nómina está `CERRADA`. |
| `fecha_liquidacion` | Día en que se liquidó la fila. `null` en `PENDIENTE`. |
| `fecha_pago` | Ver "Fecha de pago" abajo. `null` mientras `pagado` sea `false`. |
| `devengado` | Todo lo que suma al neto: devengado salarial + bonificaciones + vacaciones compensadas en dinero + auxilio de transporte. Es la misma definición de `resumen.devengado` en `GET /nominas` ([API_NOMINA.md §2.2](./API_NOMINA.md)). |
| `auxilio_transporte` | La parte de `devengado` que es auxilio de transporte (informativo, ya está sumado). |
| `deducciones` | Total deducido (salud, pensión, FSP, préstamos, otras). |
| `neto` | Neto de la fila: `devengado − deducciones`. |
| `desprendible_disponible` | `true` si la fila está `LIQUIDADO`. En `PENDIENTE` el desprendible responde 409 `EMPLEADO_NO_LIQUIDADO`. |

**Importante:**

- **Dinero en `null`, no en `0`, cuando la fila está `PENDIENTE`.** `dias_trabajados`, `devengado`, `auxilio_transporte`, `deducciones` y `neto` van `null`: todavía no hay liquidación. Pintar "—", no "$0".
- **Nada se recalcula ni se proyecta.** Los valores son los guardados al liquidar, los mismos del desprendible. (A diferencia de `resumen` en `GET /nominas`, que sí proyecta las filas pendientes.)
- **Fecha de pago.** La nómina no registra el giro por colaborador (no existe una fecha de pago como la de vacaciones o la liquidación final). La regla del módulo, la misma de `GET /nominas/indicadores`, es que lo pagado es lo liquidado en nóminas cerradas. Por eso `fecha_pago` es la fecha de **cierre de la nómina**; en una nómina histórica es la columna `fecha_pago` del archivo de cargue (vacía = último día del período). Si el colaborador está liquidado pero la nómina sigue abierta, `pagado` es `false` y `fecha_pago` es `null`.
- **Nóminas históricas.** El neto es el del archivo y puede no ser exactamente `devengado − deducciones` (el cargue lo avisa como `NETO_NO_CUADRA`); se muestra lo que se pagó.
- **Solo nómina.** No incluye prima, cesantías, intereses, vacaciones pagadas por comprobante (`VAC-n`) ni liquidación final: esos pagos viven en el módulo de Liquidaciones ([API_LIQUIDACIONES.md](./API_LIQUIDACIONES.md)). Las vacaciones pagadas **dentro** de una nómina sí están en el `devengado` de esa fila.
- No incluye las filas de operarios de contratistas: un colaborador es siempre un empleado propio.

### Totales

`pagos.totales` es el **total general de todo lo que cumple los filtros** (`pagos_anio`, `pagos_estado`), no de la página que se está viendo.

| Campo | Qué es |
|-------|--------|
| `nominas` | Nóminas en las que está (= `pagos.meta.total`) |
| `liquidadas` / `pendientes` | Cuántas de esas filas están `LIQUIDADO` / `PENDIENTE` |
| `devengado`, `auxilio_transporte`, `deducciones`, `neto` | Suma de las filas `LIQUIDADO` |
| `neto_pagado` | De `neto`, lo que está en nóminas `CERRADA` (lo efectivamente pagado) |
| `neto_por_pagar` | De `neto`, lo liquidado en nóminas todavía abiertas (`neto − neto_pagado`) |

### Enlace al desprendible

Con el `id` de la fila (no con `nomina_id`), solo si `desprendible_disponible` es `true`. Los tres exigen `nomina.ver` ([API_NOMINA.md](./API_NOMINA.md)):

| Para | Endpoint |
|------|----------|
| Verlo en pantalla (JSON) | `GET /nomina-empleado/{id}/desprendible` |
| Descargar o imprimir el PDF | `GET /nomina-empleado/{id}/desprendible/pdf` (`?inline=1` para imprimir) |
| Enlace para WhatsApp | `POST /nomina-empleado/{id}/desprendible/whatsapp` |

### Errores

| HTTP | code | Cuándo |
|------|------|--------|
| 403 | `PERMISSION_DENIED` | El usuario no tiene `colaboradores.ver` (sin `nomina.ver` no hay 403: `pagos` va en `null`) |
| 404 | `NO_ENCONTRADO` | El colaborador no existe, está eliminado o es de otra finca |
| 422 | — | `pagos_anio`, `pagos_estado`, `pagos_page` o `pagos_per_page` inválidos |

---

## Paramétricas del Colaborador (dropdowns del formulario)

Estos endpoints alimentan los selectores de **EPS**, **fondo de pensión**, **fondo de cesantías**, **ARL** y **entidad bancaria** del formulario de creación/edición de colaboradores. No forman parte del módulo de colaboradores en sí: la edición del catálogo se hace desde Configuración (permiso `configuracion.editar`). El colaborador guarda el **nombre** seleccionado, no el `id` — esto preserva el histórico aunque el catálogo cambie en el futuro.

### Selects (lectura para dropdowns)

| Método | Ruta | Permiso |
|--------|------|---------|
| GET | `/eps/select` | `configuracion.editar` o `colaboradores.{ver|crear|editar}` |
| GET | `/fondos-pension/select` | idem |
| GET | `/fondos-cesantias/select` | idem |
| GET | `/arl/select` | idem |
| GET | `/entidades-bancarias/select` | idem |

#### Response 200

Todos los selects devuelven el mismo formato:

```json
{
  "data": [
    { "id": 1, "nombre": "Sura" },
    { "id": 2, "nombre": "Sanitas" },
    { "id": 3, "nombre": "Compensar" }
  ]
}
```

**Comportamiento:**
- Devuelven **solo activos** (`estado = true`).
- Sin paginación.
- Ordenados alfabéticamente por `nombre`.
- El frontend toma el `nombre` del item seleccionado y lo envía en el campo correspondiente del payload de `POST /colaboradores`:
  - `eps/select` → campo `eps`
  - `fondos-pension/select` → campo `fondo_pension`
  - `fondos-cesantias/select` → campo `fondo_cesantias`
  - `arl/select` → campo `arl`
  - `entidades-bancarias/select` → campo `entidad_bancaria`

> Nota: empleados creados antes de existir el catálogo pueden tener un valor que ya no esté en el dropdown. El frontend debe permitir mostrarlo (input pre-cargado con el valor legacy).

### CRUD de las paramétricas

Para administrar el catálogo (crear/editar/eliminar EPS, fondos, ARL o entidades bancarias) hay endpoints CRUD bajo permiso `configuracion.editar`:

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/eps`, `/fondos-pension`, `/fondos-cesantias`, `/arl`, `/entidades-bancarias` | Listar paginado (acepta `?search=` y `?estado=true|false`) |
| GET | `/eps/{id}` (idem otros) | Detalle |
| POST | `/eps` (idem otros) | Crear (`{ "nombre": "...", "estado": true }`) |
| PUT | `/eps/{id}` (idem otros) | Editar |
| DELETE | `/eps/{id}` (idem otros) | Eliminar |

#### Reglas de validación
- `nombre`: requerido, máx. 100, único por tenant.
- `estado`: opcional, boolean (default `true` al crear).

#### Auditoría
Toda creación, edición y eliminación queda registrada en `auditorias` con módulo `EPS`, `FONDOS_PENSION`, `FONDOS_CESANTIAS`, `ARL` o `ENTIDADES_BANCARIAS`.

---

## Códigos de Error

| Código HTTP | code | Descripción |
|-------------|------|-------------|
| 403 | `PERMISSION_DENIED` | El usuario no tiene el permiso de la ruta (`required` trae los que sirven) |
| 404 | `NO_ENCONTRADO` | El colaborador no existe, está eliminado o es de otra finca |
| 409 | `EMPLEADO_NO_ELIMINADO` | Se intentó restaurar un colaborador que no está eliminado |
| 409 | `DOCUMENTO_DUPLICADO` | Al restaurar, ya existe otro colaborador activo con el mismo documento |
| 409 | `AVATAR_NOT_FOUND` | Se intentó borrar el avatar de un colaborador que no tiene avatar asignado |
| 415 | `MIME_NOT_PREVIEWABLE` | El documento no es visualizable inline (use el endpoint de descarga) |
| 422 | — | Error de validación (ver campo `errors`) |
| 500 | — | Error interno del servidor |
