# API Reportes — Herramientas → Reportes (descargas en Excel)

Descarga en Excel de la información de la finca, una tarjeta por sección. El módulo se construye por etapas ([PLAN_REPORTES.md](./PLAN_REPORTES.md)); este documento describe **solo lo que ya está disponible**.

> 🆕 **2026-12-16 — Etapa 1:** resumen de tarjetas (§1) y reporte de **Colaboradores** (§2).
> 🆕 **2026-12-16 — Etapa 6:** reporte de **Operaciones** (§7), con rango de fechas y filtro por estado de la planilla.
> 🆕 **2026-12-16 — Etapa 5:** reporte de **Novedades** (§6), con el filtro de período y fechas personalizadas.
> 🆕 **2026-12-16 — Etapa 4:** reporte de **Liquidaciones** (§5): una hoja por tipo, con filtro por tipo **y** rango de fechas; cada tipo aplica el rango sobre su propia fecha.
> 🆕 **2026-12-16 — Etapa 3:** reporte de **Préstamos** (§4), con filtro por estado **y** por rango de fechas. `reportes/resumen` agrega `filtros` (lista) porque una tarjeta puede tener más de un filtro (§1).
> 🆕 **2026-12-16 — Etapa 2:** reporte de **Pagos** (§3) y filtro de período con **fechas personalizadas** (§0.1).

**Base URL:** `/api/v1/tenant/`
**Headers:** `Authorization: Bearer {jwt}` y `X-Tenant-Id: {id}` (como el resto de la API del tenant).

| Sección | Estado | Endpoint | Permiso |
|---|---|---|---|
| Colaboradores | ✅ Disponible | `GET reportes/colaboradores` | `colaboradores.ver` |
| Pagos | ✅ Disponible | `GET reportes/pagos` | `nomina.ver` |
| Préstamos | ✅ Disponible | `GET reportes/prestamos` | `nomina.ver` |
| Liquidaciones | ✅ Disponible | `GET reportes/liquidaciones` | `liquidaciones.ver` |
| Novedades | ✅ Disponible | `GET reportes/novedades` | `novedades.ver` |
| Operaciones | ✅ Disponible | `GET reportes/operaciones` | `operaciones.ver` |
| Viajes | ⏳ Etapa 7 | `GET reportes/viajes` | `viajes.ver` |
| Mi plantación | ⏳ Etapa 8 | `GET reportes/plantacion` | `lotes.ver` |
| Descargar todo | ⏳ Etapa 9 | `GET reportes/todo` | — |
| Tienda de insumos | ⏸ En espera | — | — |

No hay un permiso `reportes.*`: cada descarga exige el permiso `.ver` del módulo del que sale la información.

## 0. Tabla de errores

| Código | HTTP | Cuándo |
|---|---|---|
| `PERMISSION_DENIED` | 403 | El usuario no tiene el permiso de esa sección. Trae `required` con el permiso. |
| *(validación)* | 422 | Un filtro con un valor no admitido. Trae `errors.{parametro}`. |

Las descargas responden un archivo, no JSON: enviar `Accept: application/json` para que los errores 403/422 lleguen como JSON.

### 0.1 Filtro de período (secciones con fechas)

Lo comparten Pagos, Préstamos, Liquidaciones, Novedades, Operaciones y, cuando se implemente, Viajes. Cada sección dice sobre qué fecha se aplica.

| Parámetro | Valores | Por defecto |
|---|---|---|
| `periodo` | `todo`, `este_anio`, `ultimos_3_meses`, `personalizado` | `todo` |
| `fecha_desde` | `AAAA-MM-DD` — **obligatoria** si `periodo=personalizado` | — |
| `fecha_hasta` | `AAAA-MM-DD` — **obligatoria** si `periodo=personalizado`; no puede ser anterior a `fecha_desde` | — |

- `este_anio`: del 1 de enero al 31 de diciembre del año en curso.
- `ultimos_3_meses`: desde hoy menos 3 meses hasta hoy.
- `personalizado`: ambos extremos incluidos. Sin las dos fechas, con formato distinto o con el rango invertido responde 422 (`errors.fecha_desde` / `errors.fecha_hasta`).
- Las fechas se ignoran si `periodo` no es `personalizado`.

En `reportes/resumen` la opción `personalizado` trae `"requiere": ["fecha_desde", "fecha_hasta"]`: al elegirla, el front debe mostrar los dos selectores de fecha.

---

## 1. Resumen de tarjetas

`GET reportes/resumen`

**Permiso:** cualquier usuario del tenant. La respuesta indica, por tarjeta, si ese usuario puede descargarla.

Devuelve **solo las secciones ya implementadas**, en el orden de la pantalla. Las tarjetas que no vengan en la respuesta todavía no tienen descarga.

**Respuesta 200:**

```json
{
  "data": {
    "reportes": [
      {
        "clave": "colaboradores",
        "titulo": "Colaboradores",
        "unidad": "colaboradores",
        "permiso": "colaboradores.ver",
        "disponible": true,
        "total": 7,
        "ruta": "reportes/colaboradores",
        "filtro": {
          "parametro": "estado",
          "por_defecto": "todos",
          "opciones": [
            { "valor": "todos", "etiqueta": "Todos" },
            { "valor": "activos", "etiqueta": "Activos" },
            { "valor": "inactivos", "etiqueta": "Inactivos" }
          ]
        }
      }
    ]
  }
}
```

| Campo | Descripción |
|---|---|
| `clave` | Identificador estable de la sección. |
| `total` + `unidad` | El texto bajo el título: "7 colaboradores". El total **no cambia con el filtro**. |
| `disponible` | `false` si al usuario le falta `permiso`. En ese caso `total` es `null`: deshabilitar la tarjeta. |
| `ruta` | Endpoint de descarga, relativo a la base URL. |
| `filtros` | 🆕 **Todos** los filtros de la descarga, en orden: cada uno con su parámetro de query, valor por defecto y opciones. Lista vacía si la sección no tiene filtro. Préstamos trae dos (estado y período). |
| `filtro` | El primero de `filtros` (el selector principal de la tarjeta), o `null`. Se mantiene por compatibilidad: preferir `filtros`. |
| `filtro.opciones[].requiere` | Solo en la opción `personalizado`: parámetros adicionales que hay que enviar (§0.1). |

La tarjeta de **Pagos** llega así:

```json
{
  "clave": "pagos",
  "titulo": "Pagos",
  "unidad": "períodos",
  "permiso": "nomina.ver",
  "disponible": true,
  "total": 3,
  "ruta": "reportes/pagos",
  "filtro": {
    "parametro": "periodo",
    "por_defecto": "todo",
    "opciones": [
      { "valor": "todo", "etiqueta": "Todo el historial" },
      { "valor": "este_anio", "etiqueta": "Este año" },
      { "valor": "ultimos_3_meses", "etiqueta": "Últimos 3 meses" },
      { "valor": "personalizado", "etiqueta": "Fechas personalizadas", "requiere": ["fecha_desde", "fecha_hasta"] }
    ]
  }
}
```

---

## 2. Reporte de Colaboradores

`GET reportes/colaboradores`

**Permiso:** `colaboradores.ver`

Descarga `Reporte-Colaboradores-{AAAA-MM-DD}.xlsx` con una hoja **"Colaboradores"**: una fila por colaborador, ordenada por primer apellido y primer nombre.

**Query:**

| Parámetro | Valores | Por defecto |
|---|---|---|
| `estado` | `todos`, `activos`, `inactivos` | `todos` |

- **Activo / inactivo** es el mismo estado del listado `GET /colaboradores`. Un inactivo puede serlo por retiro o porque lo desactivaron a mano.
- Los colaboradores **eliminados** no salen en ningún caso.
- Sin colaboradores que cumplan el filtro, el archivo trae solo los encabezados (no es un error).

**Columnas, en orden:**

| Grupo | Columnas |
|---|---|
| Documento | Tipo de documento · Documento · Fecha de expedición · Lugar de expedición |
| Nombre | Primer nombre · Segundo nombre · Primer apellido · Segundo apellido |
| Datos personales | Fecha de nacimiento · Correo electrónico · Teléfono · Dirección · Municipio · Departamento · Contacto de emergencia · Teléfono de emergencia · Talla de camisa · Talla de pantalón · Talla de calzado |
| Vinculación | Cargo · Predio · Tipo de contrato · Inicio del contrato · Fin pactado del contrato |
| Pago | Forma de pago (Fijo / Producción) · Salario base · Subsidio de transporte (Sí / No) |
| Seguridad social | EPS · Fondo de pensión · Fondo de cesantías · ARL · Caja de compensación |
| Banco | Tipo de cuenta · Entidad bancaria · Número de cuenta |
| Estado | Fecha de ingreso · Fecha de retiro · Motivo de retiro · Estado (Activo / Inactivo) |

- **Tipo de contrato, inicio y fin pactado** salen del contrato vigente; quedan vacíos si el colaborador no tiene uno.
- **Salario base** es el salario actual de la ficha (no hay histórico de salarios).
- Documento y número de cuenta van como texto (conservan ceros a la izquierda); las fechas, como fecha de Excel (`dd/mm/aaaa`); el salario, como número con formato de moneda.
- El archivo incluye salario y datos bancarios: los mismos datos que ya entrega `GET /colaboradores` con `colaboradores.ver`.

**Respuesta 200:** el archivo.

```
Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
Content-Disposition: attachment; filename="Reporte-Colaboradores-2026-12-16.xlsx"
```

---

## 3. Reporte de Pagos

`GET reportes/pagos`

**Permiso:** `nomina.ver`

Descarga `Reporte-Pagos-{AAAA-MM-DD}.xlsx` con dos hojas, ambas del período más reciente al más antiguo.

**Query:** el filtro de período de §0.1. El rango se compara con la **fecha de fin** del período: un período entra si termina dentro del rango.

**Hoja "Períodos"** — una fila por período de pago (nómina):

Período · Año · Mes · Quincena · Tipo de pago (Quincenal / Mensual) · Fecha de inicio · Fecha de fin · Estado (En borrador / En progreso / Finalizada) · Fecha de cierre · Colaboradores · Liquidados · Pendientes · Devengado · Deducciones · Neto

**Hoja "Detalle"** — una fila por colaborador en cada período:

Período · Fecha de inicio · Fecha de fin · Documento · Colaborador · Cargo · Predio · Forma de pago · Días trabajados · Salario · Jornales · Cosecha · Horas extra y recargos · Dominicales y festivos · Incapacidades · Vacaciones · Bonificaciones · Auxilio de transporte · **Devengado** · **Deducciones** · **Neto** · Estado (Liquidado / Pendiente) · Pagado (Sí / No) · Fecha de pago

Reglas (las mismas de la pestaña "Pagos" de la ficha del colaborador, [API_COLABORADORES.md](./API_COLABORADORES.md) §13):

- **Devengado** = devengado + bonificaciones + vacaciones compensadas + auxilio de transporte, de modo que `Devengado − Deducciones = Neto`. En una nómina histórica importada el neto es el del archivo y puede no cuadrar.
- Las columnas de Salario a Auxilio de transporte son un desglose informativo; no necesariamente suman el Devengado.
- Una fila **Pendiente** (aún sin liquidar) sale con los días y todos los importes **vacíos**, no en cero.
- **Pagado** = fila liquidada en un período Finalizado. La **fecha de pago** es la del cierre del período (en nóminas históricas importadas, la fecha de pago del archivo). Liquidado en un período aún abierto: tiene valores, pero Pagado = No y sin fecha.
- Los totales de la hoja "Períodos" suman solo las filas liquidadas.
- **Solo colaboradores propios.** Los operarios de contratistas (que se pagan por acta) no aparecen en el detalle ni en los totales.
- Cargo y predio son los del momento de la liquidación; si no quedaron guardados, los actuales de la ficha.
- El total de la tarjeta ("3 períodos") cuenta todos los períodos del tenant, sin filtro.

```
Content-Disposition: attachment; filename="Reporte-Pagos-2026-12-16.xlsx"
```

---

## 4. Reporte de Préstamos

`GET reportes/prestamos`

**Permiso:** `nomina.ver` (el mismo del módulo de Préstamos)

Descarga `Reporte-Prestamos-{AAAA-MM-DD}.xlsx` con dos hojas, del préstamo más reciente al más antiguo.

**Query:** los dos filtros se pueden combinar.

| Parámetro | Valores | Por defecto |
|---|---|---|
| `estado` | `todos`, `vigentes`, `pagados`, `cancelados` | `todos` |
| `periodo`, `fecha_desde`, `fecha_hasta` | El filtro de período de §0.1, sobre la **fecha de registro** del préstamo | `todo` |

Estados (los de [API_PRESTAMOS.md](./API_PRESTAMOS.md) §2):

- `vigentes` — le quedan cuotas por descontar.
- `pagados` — ya no le queda ninguna cuota pendiente (por nómina, abonos, saldado o liquidación final).
- `cancelados` — **anulados a mano**. En el resto del módulo no se ven (quedan ocultos tras cancelarlos); este reporte es el único lugar donde aparecen.
- `todos` — los tres.

> ⚠️ **Para el front:** el selector de la tarjeta hoy muestra "Todos / Vigentes / Cancelados". Falta la opción **Pagados**, y "Cancelados" significa anulados, no pagados. Tomar las opciones de `filtros[0].opciones` del resumen.

**Hoja "Préstamos"** — una fila por préstamo:

Préstamo (`PRE-{id}`, el código del comprobante) · Documento · Colaborador · Cargo · Concepto · Fecha de registro · Frecuencia (Quincenal / Mensual) · Valor del préstamo · Número de cuotas · Valor de la cuota · Primera cuota · Última cuota · Cuotas pagadas · Total abonado · Saldo pendiente · Estado (Vigente / Pagado / Cancelado) · Observaciones

**Hoja "Cuotas"** — una fila por cuota de esos préstamos:

Préstamo · Documento · Colaborador · Concepto · Cuota · Período de descuento · Valor · Estado (Pendiente / Aplicada / Anulada) · Fecha de abono · Medio de pago · Referencia · Nota

Reglas:

- **Total abonado** es la suma de las cuotas aplicadas; **Saldo pendiente**, lo que falta por descontar.
- Un préstamo **cancelado** sale con saldo pendiente 0 y sus cuotas sin aplicar como **Anulada**: ya no se deben. Lo que se alcanzó a abonar antes de cancelarlo sí aparece.
- **Fecha de abono**: en un abono directo, la fecha registrada; en un descuento de nómina, el día en que se liquidó. Vacía en cuotas sin aplicar.
- Primera/Última cuota y Período de descuento son el período del calendario ("1ª quincena de mayo de 2026", "junio de 2026"). En un préstamo reprogramado son los del plan vigente.
- El rango de fechas elige préstamos por su fecha de registro; la hoja "Cuotas" trae **todas** las cuotas de esos préstamos, se descuenten cuando se descuenten.
- El total de la tarjeta cuenta todos los préstamos, cancelados incluidos (lo mismo que descarga "Todos").

```
Content-Disposition: attachment; filename="Reporte-Prestamos-2026-12-16.xlsx"
```

---

## 5. Reporte de Liquidaciones

`GET reportes/liquidaciones`

**Permiso:** `liquidaciones.ver`

Descarga `Reporte-Liquidaciones-{AAAA-MM-DD}.xlsx`.

**Query:** los dos filtros se pueden combinar.

| Parámetro | Valores | Por defecto |
|---|---|---|
| `tipo` | `todas`, `cesantias`, `intereses`, `prima`, `vacaciones`, `final` | `todas` |
| `periodo`, `fecha_desde`, `fecha_hasta` | El filtro de período de §0.1 | `todo` |

- `todas` → cinco hojas, en este orden: **Cesantías · Intereses de cesantías · Prima de servicios · Vacaciones · Liquidación final**. Una hoja sin registros sale solo con encabezados.
- Un tipo específico → solo esa hoja.

### 5.1 Cómo se aplica el rango de fechas

Cada tipo tiene su propia fecha. La regla es la misma en todos: **entra lo que se cruza con el rango** (extremos incluidos).

| Tipo | El rango se compara contra |
|---|---|
| Cesantías, Intereses, Prima | El período que cubren (`Desde`–`Hasta` del período) |
| Vacaciones | Las fechas de disfrute; si fue solo en dinero (sin disfrute), la fecha de liquidación. Igual que `desde`/`hasta` de `GET liquidaciones/vacaciones` |
| Liquidación final | La fecha de retiro |

Ejemplos (hoy = 16 de diciembre de 2026):

- `este_anio` → cesantías e intereses 2026, las dos primas de 2026, vacaciones disfrutadas en 2026 y retiros de 2026.
- `ultimos_3_meses` → cesantías 2026 y prima del 2º semestre (su período toca esos meses), más las vacaciones y retiros de esos meses.
- `personalizado` de enero a junio → incluye las cesantías del año aunque cubran más que el rango, porque se cruzan.

El rango **no** mira la fecha de pago (las cesantías 2025 se consignan en febrero de 2026); la fecha de pago va como columna en todas las hojas.

### 5.2 Qué registros entran

Todos, con su estado: borradores, anuladas, canceladas e históricas (cargadas desde archivo). Única excepción: las **solicitudes de vacaciones** sin aprobar o rechazadas no salen, porque nunca se liquidaron.

Una fila sin liquidar de un período en borrador sale con los importes vacíos y Estado = Pendiente.

### 5.3 Columnas

**Cesantías · Intereses de cesantías · Prima de servicios** — una fila por colaborador en cada período, del período más reciente al más antiguo:

Período · Año · *Semestre (solo prima)* · Desde · Hasta · Estado del período (Borrador / Cerrada) · Origen (Sistema / Histórico) · Documento · Colaborador · Cargo · *Fondo de cesantías (solo cesantías)* · Días computados · Salario básico · Auxilio de transporte · Promedio de variables · Base de liquidación · *Saldo de cesantías y Tasa (%) (solo intereses)* · Valor liquidado · Estado (Liquidado / Pendiente) · Estado de pago (Pendiente / Consignado / Pagado) · Fecha de pago · Valor pagado · Método de pago · Referencia

**Vacaciones** — una fila por liquidación de vacaciones, de la más reciente a la más antigua:

Comprobante (`VAC-{id}`) · Documento · Colaborador · Cargo · Fecha de liquidación · Inicio del disfrute · Fin del disfrute · Días hábiles · Días calendario · Días en dinero · Base mensual · Valor del disfrute · Valor en dinero · Valor total · Deducciones · Neto · Estado (Por pagar / Pagada / Anulada) · Modo de pago (Directo / Nómina) · Origen (Sistema / Histórico / Liquidación final) · Total pagado · Fecha de pago · Método de pago · Referencia

- Origen **Liquidación final** es la compensación de vacaciones que crea una liquidación final al aprobarse: el mismo valor aparece en la columna Vacaciones de la hoja "Liquidación final". No sumar las dos.

**Liquidación final** — una fila por liquidación, del retiro más reciente al más antiguo:

Comprobante (`LIQ-{id}`) · Documento · Colaborador · Cargo · Fecha de ingreso · Fecha de retiro · Motivo de retiro · Días trabajados · Salario base · Salario pendiente · Cesantías · Intereses de cesantías · Prima · Vacaciones · Indemnización · Bonificaciones · Total devengado · Salud · Pensión · Préstamos · Otras deducciones · Total deducciones · Neto · Estado (Borrador / Aprobada / Pagada / Anulada) · Origen · Total pagado · Fecha de pago · Método de pago · Referencia

El total de la tarjeta ("18 registros") suma las filas de las cinco hojas sin filtro.

```
Content-Disposition: attachment; filename="Reporte-Liquidaciones-2026-12-16.xlsx"
```

---

## 6. Reporte de Novedades

`GET reportes/novedades`

**Permiso:** `novedades.ver`

Descarga `Reporte-Novedades-{AAAA-MM-DD}.xlsx` con una hoja **"Novedades"**: una fila por novedad, de la más reciente a la más antigua.

Trae exactamente lo mismo que el listado de la pantalla de Novedades (`GET novedades`, [API_NOVEDADES.md](./API_NOVEDADES.md) §2), sin paginar:

- **Ausencias**: permisos, licencias, incapacidades, ausencias injustificadas y sanciones, en cualquier estado (pendientes y rechazadas incluidas).
- **Vacaciones** con fechas de disfrute, incluidas las solicitudes pendientes o rechazadas. Las liquidaciones de vacaciones anuladas no salen (tampoco en la pantalla).
- **Terminaciones de contrato** (retiros).

**Query:** el filtro de período de §0.1. Una novedad entra si sus fechas **se cruzan** con el rango: una incapacidad del 28 de mayo al 4 de junio sale al pedir solo junio. En un retiro la fecha es la de terminación.

**Columnas, en orden:**

Documento · Colaborador · Categoría · Tipo · Fecha de inicio · Fecha de fin · Días · Días calendario · Horario · Estado · Registrada desde · Tiene soporte (Sí / No)

- **Categoría**: Permisos y Licencias · Incapacidades · Ausencias y Sanciones · Vacaciones · Terminación de Contrato.
- **Tipo**: el nombre del motivo configurado en la finca ("Incapacidad EPS", "Calamidad doméstica"); en un retiro, el motivo de terminación.
- **Días**: en ausencias, días calendario; en vacaciones, días hábiles. Vacío en los retiros.
- **Horario**: solo en novedades por horas ("08:00-12:00").
- **Estado**: Pendiente / Aprobada / Rechazada / Liquidada (ausencias) · Pendiente / Aprobada / Pagada / Rechazada (vacaciones) · Programada / Efectiva / Liquidada (retiros).
- **Registrada desde**: Planilla · Novedades · Importación (ausencias) · Liquidaciones · Histórico (vacaciones) · Contrato · Ficha del colaborador (retiros).

El total de la tarjeta ("10 novedades") cuenta todas las novedades, sin filtro.

```
Content-Disposition: attachment; filename="Reporte-Novedades-2026-12-16.xlsx"
```

---

## 7. Reporte de Operaciones

`GET reportes/operaciones`

**Permiso:** `operaciones.ver`

Descarga `Reporte-Operaciones-{AAAA-MM-DD}.xlsx` con una hoja **"Planillas"**: una fila por planilla diaria, de la más reciente a la más antigua (y por predio cuando hay varias el mismo día).

**Query:** los dos filtros se pueden combinar.

| Parámetro | Valores | Por defecto |
|---|---|---|
| `periodo`, `fecha_desde`, `fecha_hasta` | El filtro de período de §0.1, sobre la **fecha de la planilla** | `todo` |
| `estado` | `todas`, `aprobadas`, `borrador` | `todas` |

> ⚠️ **Para el front:** la tarjeta hoy solo tiene el selector de fechas. El filtro de estado es nuevo (`filtros[1]` del resumen); si no se envía, salen todas las planillas con su columna Estado.

**Columnas, en orden:**

Fecha · Predio · Estado (Aprobada / Borrador) · Colaboradores · Jornales · Cosechas · Novedades · Valor de jornales · Valor de cosechas · Valor total · Hubo lluvia (Sí / No) · Lluvia (mm) · Hora de inicio · Hora de fin · Origen (Manual / Importación) · Creada por · Aprobada por · Fecha de aprobación · Observaciones

- **Colaboradores**: personas distintas que la planilla registra ese día — quienes trabajaron (colaboradores propios y operarios de contratistas, en jornales o cuadrillas de cosecha) y quienes tienen una novedad. Es el mismo número del listado de Operaciones.
- **Jornales / Cosechas**: número de registros **activos** de la planilla. El listado de la pantalla cuenta también los eliminados, así que puede mostrar un número mayor.
- **Novedades**: ausencias registradas en la planilla (permisos, incapacidades, faltas), en cualquier estado.
- **Valor de jornales / de cosechas / total**: suma de los registros activos. Una cosecha sin peso confirmado todavía no tiene valor.
- **Predio** vacío: planilla histórica anterior a la planilla por predio.
- En una planilla en **Borrador** los valores pueden cambiar hasta que se apruebe.

El total de la tarjeta ("4 planillas") cuenta todas las planillas, sin filtro.

```
Content-Disposition: attachment; filename="Reporte-Operaciones-2026-12-16.xlsx"
```

---

## 8. Descarga desde el front

```js
const { data, headers } = await api.get('reportes/colaboradores', {
  params: { estado: 'activos' },
  responseType: 'blob',
});

const nombre = /filename="?([^";]+)"?/.exec(headers['content-disposition'])?.[1] ?? 'Reporte.xlsx';
const url = URL.createObjectURL(data);
const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
a.click();
URL.revokeObjectURL(url);
```

Con `responseType: 'blob'`, un error 403/422 también llega como blob: leerlo con `await error.response.data.text()` antes de mostrar el mensaje.

## 9. CURL de ejemplo

```bash
# Tarjetas
curl -H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: 5" -H "Accept: application/json" \
  "$BASE/api/v1/tenant/reportes/resumen"

# Excel de colaboradores activos
curl -H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: 5" -H "Accept: application/json" \
  -o Reporte-Colaboradores.xlsx \
  "$BASE/api/v1/tenant/reportes/colaboradores?estado=activos"

# Excel de pagos de un rango de fechas
curl -H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: 5" -H "Accept: application/json"   -o Reporte-Pagos.xlsx   "$BASE/api/v1/tenant/reportes/pagos?periodo=personalizado&fecha_desde=2026-01-01&fecha_hasta=2026-06-30"

# Excel de préstamos vigentes registrados este año
curl -H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: 5" -H "Accept: application/json"   -o Reporte-Prestamos.xlsx   "$BASE/api/v1/tenant/reportes/prestamos?estado=vigentes&periodo=este_anio"

# Excel de vacaciones que se cruzan con un rango de fechas
curl -H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: 5" -H "Accept: application/json"   -o Reporte-Liquidaciones.xlsx   "$BASE/api/v1/tenant/reportes/liquidaciones?tipo=vacaciones&periodo=personalizado&fecha_desde=2026-10-01&fecha_hasta=2026-10-31"

# Excel de novedades de un rango de fechas
curl -H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: 5" -H "Accept: application/json"   -o Reporte-Novedades.xlsx   "$BASE/api/v1/tenant/reportes/novedades?periodo=personalizado&fecha_desde=2026-06-01&fecha_hasta=2026-06-30"

# Excel de planillas aprobadas de un rango de fechas
curl -H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: 5" -H "Accept: application/json"   -o Reporte-Operaciones.xlsx   "$BASE/api/v1/tenant/reportes/operaciones?estado=aprobadas&periodo=personalizado&fecha_desde=2026-11-01&fecha_hasta=2026-11-30"
```
