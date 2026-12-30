# API — Operaciones (Planilla del Día)

> Guía para el frontend. Cubre el wizard de 5 pasos para crear una Planilla del Día. **Alcance actual:** Paso 1 (Información General) + Paso 2 (Labores de Palma) + Paso 3 (Labores de Finca) + Paso 4 (Horas Extras) + Paso 5 (Finalización — con Ausencias integradas + validación de cobertura de personal).

> 🆕 **Planilla por predio (2026-12-01, PR-P1 — [PLAN_PLANILLA_POR_PREDIO.md](./PLAN_PLANILLA_POR_PREDIO.md), entrega: [ENTREGA_FRONT_PLANILLA_POR_PREDIO.md](./ENTREGA_FRONT_PLANILLA_POR_PREDIO.md)).** La planilla deja de ser "el día del tenant" y pasa a ser "un día **en un predio**": `predio_id` es **obligatorio** en `POST /operaciones` (§2.1), puede haber varias planillas el mismo día (una por predio), y al guardar cosechas y jornales el lote debe ser del predio de la planilla y el sublote debe ser de su lote (§3). El wizard-init trae `parametricas.predios` y `sublotes[].predio_id` (§1.1). Las planillas anteriores que no se pudieron asignar a un único predio quedan con `predio_id: null` ("histórica sin predio") y se comportan como antes.

---

## 0. Base y autenticación

**Base URL:** `{host}/api/v1/tenant`

**Headers requeridos en TODAS las peticiones:**
```
Authorization: Bearer {jwt_token}
X-Tenant-Id: {tenant_id}
Content-Type: application/json
Accept: application/json
```

**Permisos (Spatie, por tenant):**
| Acción | Permiso |
|---|---|
| Ver planillas y resumen | `operaciones.ver` |
| Crear planilla / agregar jornal o cosecha | `operaciones.crear` |
| Editar info general / jornal / cosecha | `operaciones.editar` |
| Eliminar planilla / jornal / cosecha | `operaciones.eliminar` |
| Aprobar planilla (también `aprobar-rango`, §13.1) | `operaciones.aprobar` |
| 🆕 Importar jornales y cosechas históricos desde Excel (§13) | `operaciones.importar` (la plantilla también con `operaciones.ver`; aprobar desde la importación exige además `operaciones.aprobar`) |
| 🆕 Devolver una planilla APROBADA a BORRADOR (§7.3, 2026-10-12) | `operaciones.desaprobar` — permiso **especial**: no lo incluye `operaciones.aprobar`; solo quien lo tenga ve y ejecuta la acción |

**Formato de errores:**
```json
{ "message": "Mensaje legible", "code": "CODIGO_OPCIONAL", "errors": { "campo": ["detalle"] } }
```
Códigos especiales del módulo:
- `OPERACION_APROBADA` (409) — intento de mutar una planilla ya aprobada.
- 🆕 `OPERACION_NO_APROBADA` (409, 2026-10-12) — `POST /operaciones/{id}/desaprobar` sobre una planilla que no está APROBADA (§7.3).
- 🆕 `OPERACION_EN_NOMINA_LIQUIDADA` (409, 2026-10-12, con `nominas[]` y `fechas[]`) — no se puede devolver a borrador: una nómina que cubre la fecha ya liquidó (está CERRADA o tiene colaboradores LIQUIDADO). Ver §7.3.
- `OPERACION_CON_HIJOS` (409) — (obsoleto para `DELETE /operaciones/{id}`, que ahora es recursivo). Reservado para otros consumidores que validen existencia de hijos.
- `COSECHA_EN_VIAJE` (409) — cosecha está asignada a un viaje. Lo devuelven `DELETE /operaciones/{id}`, `DELETE /cosechas/{id}` y, 🆕 con `viajes[]` (id, remisión, estado, cosechas), `POST /operaciones/{id}/desaprobar` (§7.3).
- `CALC_ERROR` (422) — error de cálculo (falta precio configurado, insumo sin rango en precio_abono, `precios_cosecha` sin registro para el lote+año cuando se envía `peso_confirmado`, o empleado sin `salario_base` y tenant sin SMLV al registrar hora extra).
- 🆕 `COLABORADOR_SIN_CONTRATO_VIGENTE` (422, 2026-09-23) — un `empleado_id` enviado **no estaba vinculado en `operacion.fecha`**: sin contrato activo que cubra ese día, o ficha inactiva sin un retiro que lo explique. `errors` señala el campo exacto con el motivo legible (`empleado_id`, `cuadrilla.{i}.empleado_id`, `miembros.{i}.empleado_id`, `items.{i}.empleado_id`, `items.{i}.cuadrilla.{j}.empleado_id`, `empleado_ids.{i}`) y nada se guarda. Aplica a jornales (individual, edición, grupo, bulk y bulk-update), cosechas (individual, edición de cuadrilla, bulk), ausencias (individual, bulk, faltantes) y horas extra (individual, edición, bulk). Los operarios de tercero no se validan. Es la misma regla de `colaboradores[].vinculacion[]` (§1.1): si el front filtra el selector, nunca lo verá.
- `AUSENCIA_LIQUIDADA` (409) — intento de editar/eliminar una ausencia ya liquidada en nómina.
- `AUSENCIA_ESTADO_INVALIDO` (409) — intento de aprobar/rechazar una ausencia que no está en PENDIENTE.
- 🆕 `NOVEDADES_PENDIENTES_EN_PERIODO` / `NOMINA_CON_NOVEDADES_PENDIENTES` (409, 2026-10-12, PR-N8) — los devuelve la **nómina** (`POST /nomina-empleado/{id}/liquidar`, `POST /nominas/{id}/cerrar`), no este módulo, cuando un colaborador tiene ausencias PENDIENTE de día completo o solicitudes de vacaciones PENDIENTE que cruzan el período. Las ausencias reportadas en una planilla **APROBADA** que nadie aprobó (faltantes registrados después de aprobar, §7.2) cuentan; las de una planilla en BORRADOR no. Ver [API_NOMINA.md §5.1](./API_NOMINA.md).
- `MOTIVO_CON_AUSENCIAS` (409) — intento de eliminar un motivo de ausencia que tiene ausencias asociadas.
- `HORA_EXTRA_LIQUIDADA` (409) — intento de editar/eliminar una hora extra ya liquidada en nómina.
- `HORA_EXTRA_ESTADO_INVALIDO` (409) — intento de aprobar/rechazar una hora extra que no está en PENDIENTE.
- `TIPO_HORA_EXTRA_CON_REGISTROS` (409) — intento de eliminar un tipo paramétrico de hora extra con registros asociados.
- `INSUMO_DUPLICADO` (409) — al crear un insumo desde el wizard ya existe uno con el mismo `nombre` en el tenant. El front debe pedir al usuario que lo seleccione del dropdown en lugar de crearlo.
- 🆕 `OPERACIONES_ARCHIVO_INVALIDO` / `OPERACIONES_ARCHIVO_VACIO` (422), `OPERACIONES_ARCHIVO_CON_ERRORES` (422, con `data`) y `NOMINA_ABIERTA_EN_RANGO` (409) — importación masiva de jornales y cosechas (§13); desde PR-I2 la columna `tercero` admite operarios de contratista (`TERCERO_*`, `OPERARIO_*` como errores de fila).
- `PERMISSION_DENIED` (403) — usuario sin permiso para la acción.

---

## 1. Flujo del wizard (persistencia incremental)

> **Apertura del wizard (1 sola petición):** al montar la pantalla del wizard (creación nueva o edición/lectura), el frontend hace **un único `GET /operaciones[/{id}]/wizard-init`** que devuelve todos los catálogos paramétricos cacheados por tenant + (si hay id) la planilla con sus relaciones + el resumen calculado. Reemplaza las 8–10 peticiones que antes se disparaban (7 `/select` + sublotes + `show` + `resumen`). Ver **§1.1** para el contrato. El detalle por mutación (POST/PUT/DELETE de tarjetas) y el refresh del resumen siguen igual.

Cada "Agregar X" del UI dispara un POST inmediato. El backend devuelve el id creado que el front debe guardar para posibles ediciones o eliminaciones. El panel derecho "Resumen" se obtiene de `GET /operaciones/{id}/resumen` tras cada mutación (el bundle inicial ya lo trae al abrir).

```
┌ Apertura del wizard ──────────────────────────────────┐
│  GET /operaciones[/{id}]/wizard-init                  │
│  → { planilla, resumen, parametricas: {               │
│       colaboradores, operarios,                       │
│       lotes, sublotes, insumos,                       │
│       labores_palma, labores_finca,                   │
│       actividades_por_labor,                          │
│       motivos_ausencia, tipos_hora_extra              │
│    } }                                                │
│  (1 petición; catálogos cacheados 15 min por tenant)  │
└───────────────────────────────────────────────────────┘
            │
┌ Paso 1 — Info General ┐
│  POST /operaciones    │  → crea planilla BORRADOR. Devuelve { id }
└───────────────────────┘
            │
┌ Paso 2 — Labores de Palma ────────────────────────────┐
│  (labores PALMA ya vienen en el bundle del wizard)    │
│                                                        │
│  Tab Cosecha:  POST /operaciones/{id}/cosechas         │
│                (labor.tipo=COSECHA → flujo cuadrilla)  │
│                                                        │
│  Tab Plateo / Poda / Fertilización / Sanidad / Otros:  │
│                POST /operaciones/{id}/jornales         │
│                body = { labor_id, empleado_id, ... }   │
│                                                        │
│  Cada tab filtra el dropdown del select por labor:     │
│    - Plateo  → labor con tipo='PLATEO'         (fija)  │
│    - Poda    → labor con tipo='PODA'           (fija)  │
│    - Fertil. → labor con tipo='FERTILIZACION'  (fija)  │
│    - Sanidad → labor con tipo='SANIDAD'        (fija)  │
│    - Otros   → labores con tipo IS NULL  (custom palma)│
│                                                        │
│  Eliminar tarjeta: DELETE /jornales/{id} o /cosechas/{id} │
│  Editar tarjeta:   PUT /jornales/{id} o /cosechas/{id}    │
│                                                        │
│  Resumen (panel derecho): GET /operaciones/{id}/resumen│
└────────────────────────────────────────────────────────┘
            │
┌ Paso 3 — Labores de Finca ────────────────────────────┐
│  (labores FINCA ya vienen en el bundle del wizard)    │
│  POST /operaciones/{id}/jornales                       │
│      body = { labor_id, empleado_id, ubicacion, ... }  │
│      (categoría FINCA se deriva del labor.categoria)   │
│  Eliminar/Editar: DELETE|PUT /jornales/{id}           │
└───────────────────────────────────────────────────────┘
            │
┌ Paso 4 — Horas Extras ────────────────────────────────┐
│  POST /operaciones/{id}/horas-extra                   │
│  Eliminar/Editar: DELETE|PUT /horas-extra/{id}        │
│  Aprobar/Rechazar: POST /horas-extra/{id}/aprobar|rechazar│
└───────────────────────────────────────────────────────┘
            │
┌ Paso 5 — Finalización (con Ausencias + Cobertura) ────┐
│  Ausencias:                                           │
│  POST /operaciones/{id}/ausencias                     │
│  Eliminar/Editar: DELETE|PUT /ausencias/{id}          │
│  Aprobar/Rechazar: POST /ausencias/{id}/aprobar|rechazar│
│  Subir soporte:   POST /ausencias/{id}/documento       │
│                                                        │
│  Validación de cobertura (ANTES de aprobar):          │
│  GET /operaciones/{id}/cobertura                      │
│  → { tiene_faltantes, colaboradores_faltantes[],      │
│      operarios_faltantes[], con_novedad[],            │
│      con_novedad_pendiente[] }   (por FECHA, PR-N3)   │
│  (aviso, no bloquea el guardado)                      │
│                                                        │
│  Cerrar planilla:                                     │
│  POST /operaciones/{id}/aprobar → APROBADA            │
│  + aprueba en cascada todos los HorasExtra y          │
│    Ausencias en PENDIENTE de esta planilla            │
└────────────────────────────────────────────────────────┘
```

### 1.1 Bundle de inicialización del wizard

`GET /operaciones/wizard-init`           — modo **creación** (sin id).
`GET /operaciones/{operacion}/wizard-init` — modo **edición / lectura**.

**Permiso:** `operaciones.ver` (mismo permiso que los `/select` que reemplaza).

**Respuesta:**

```json
{
  "data": {
    "planilla": { ... } | null,
    "resumen":  { ... } | null,
    "en_vacaciones": [
      { "vacacion_id": 1, "numero_comprobante": "VAC-1", "empleado_id": 7, "origen": "SISTEMA", "estado": "APROBADA",
        "fecha_inicio": "2026-10-05", "fecha_fin": "2026-10-22", "dias_habiles": 15 }
    ],
    "jornal_minimo": { "valor": "58363.50", "anio": 2026 },
    "novedades_vigentes": [
      { "fuente": "AUSENCIA", "id": 88, "empleado_id": 10, "categoria": "INCAPACIDADES",
        "tipo": { "codigo": "INCAPACIDAD_EPS", "nombre": "Incapacidad EPS - General", "color": "#FF6B6B" },
        "fecha_inicio": "2026-10-01", "fecha_fin": "2026-10-10", "estado": "APROBADA", "origen": "NOVEDADES",
        "parcial": false, "horario": null, "operacion_id": null, "de_esta_planilla": false,
        "enlaces": { "detalle": "novedades/ausencias/88" } },
      { "fuente": "AUSENCIA", "id": 91, "empleado_id": 12, "categoria": "PERMISOS_LICENCIAS",
        "tipo": { "codigo": "PERMISO_REMUNERADO", "nombre": "Permiso remunerado", "color": "#3b82f6" },
        "fecha_inicio": "2026-10-05", "fecha_fin": "2026-10-05", "estado": "PENDIENTE", "origen": "PLANILLA",
        "parcial": true, "horario": "07:00-09:00", "operacion_id": 12, "de_esta_planilla": true,
        "enlaces": { "detalle": "novedades/ausencias/91" } },
      { "fuente": "VACACION", "id": 1, "empleado_id": 7, "categoria": "VACACIONES",
        "tipo": { "codigo": "VACACIONES", "nombre": "Vacaciones", "color": "#14b8a6" },
        "fecha_inicio": "2026-10-05", "fecha_fin": "2026-10-22", "estado": "APROBADA", "origen": "SISTEMA",
        "parcial": false, "horario": null, "operacion_id": null, "de_esta_planilla": false,
        "enlaces": { "detalle": "liquidaciones/vacaciones/1" } }
    ],
    "parametricas": {
      "colaboradores":    [{ "id": 10, "nombre_completo": "Carlos Rodríguez", "documento": "1098765432", "modalidad_pago": "PRODUCCION", "fecha_retiro": null, "vinculacion": [{ "desde": "2024-01-01", "hasta": null }] }, ...],
      "predios":          [{ "id": 1,  "nombre": "Finca La Esperanza" }, ...],
      "lotes":            [{ "id": 1,  "nombre": "Lote 1", "predio_id": 1, "predio": { "id": 1, "nombre": "Finca La Esperanza" } }, ...],
      "sublotes":         [{ "id": 3,  "nombre": "Lote 1.1", "lote_id": 1, "cantidad_palmas": 240, "predio_id": 1 }, ...],
      "insumos":          [{ "id": 5,  "nombre": "Urea 46%", "unidad_medida": "GRAMOS" }, ...],
      "labores_palma":    [{ "id": 13, "nombre": "Plateo", "categoria": "PALMA", "tipo": "PLATEO", "tipo_pago": "POR_PALMA", "precio_palma": "50.00", "es_sistema": true, "requiere_cosecha_workflow": false }, ...],
      "labores_finca":    [{ "id": 7,  "nombre": "Reparación portón", "categoria": "FINCA", "tipo": null, "tipo_pago": "JORNAL_FIJO", "precio_palma": "50000.00", "es_sistema": false, "requiere_cosecha_workflow": false }, ...],
      "motivos_ausencia": [{ "id": 3,  "nombre": "Incapacidad EPS - General", "tipo_base": "INCAPACIDAD_EPS", "es_remunerada": true, "afecta_nomina": true, "porcentaje_pago_default": "66.67", "requiere_soporte": true, "color": "#FF6B6B", "afecta_seguridad_social": true, "afecta_parafiscales": false, "afecta_prestaciones": true, "afecta_auxilio_transporte": true }, ...],
      "tipos_hora_extra": [{ "id": 1,  "codigo": "HED", "nombre": "Hora Extra Diurna", "porcentaje_recargo": "25.00", "franja_horaria": "06:00-21:00", "aplica_festivo": false, "es_extra": true, "paga_hora_completa": true, "descripcion": "6:00 AM – 9:00 PM, días hábiles" }, ...],
      "tercero_labor_overrides": [
        { "tercero_id": 1, "labor_id": 13, "tipo_pago": "POR_PALMA",   "precio_palma": "200.00"   },
        { "tercero_id": 1, "labor_id": 7,  "tipo_pago": null,          "precio_palma": "60000.00" },
        { "tercero_id": 2, "labor_id": 13, "tipo_pago": "JORNAL_FIJO", "precio_palma": "45000.00" }
      ],
      "tercero_actividad_overrides": [
        { "tercero_id": 1, "labor_actividad_id": 1, "precio": "1500.00" }
      ],
      "actividades_por_labor": {
        "5":  [{ "id": 1, "labor_id": 5,  "nombre": "Fumigación foliar",   "precio": "1200.00" },
               { "id": 2, "labor_id": 5,  "nombre": "Control de chinche",  "precio": null      }],
        "12": [{ "id": 3, "labor_id": 12, "nombre": "Limpieza de drenajes","precio": "800.00"  }]
      }
    }
  }
}
```

- En modo **creación** (sin id), `planilla` y `resumen` vienen `null` y `parametricas` viene completo.
- 🆕 **Planilla por predio (2026-12-01).** `parametricas.predios` son los predios **activos** del tenant, por nombre: alimenta el selector del Paso 1 (con un solo predio, el front lo deja preseleccionado). `parametricas.lotes` viene agrupado por predio y dentro por nombre; `parametricas.sublotes[].predio_id` es el predio de su lote. **Los tres catálogos son de todo el tenant** (se cachean sin predio): el front los filtra por `planilla.predio_id` —o por el predio elegido en el Paso 1 mientras la planilla no existe—. Si `planilla.predio_id` es `null` (histórica sin predio) se muestran todos, agrupados por predio. `planilla.predio` es `{id, nombre}` o `null`, y `resumen.predio` igual. **El catálogo de colaboradores no depende del predio**: `colaboradores`, `vinculacion[]`, `en_vacaciones[]` y `novedades_vigentes[]` no cambian.
- En modo **edición/lectura**, `planilla` es el mismo payload que [§2.4 `GET /operaciones/{id}`](#24-ver-detalle) con todas las relaciones eager-loaded (sin `anterior_id` ni `siguiente_id`, que van solo en el detalle — §2.4.1):
  - `cosechas` → cuadrilla (empleado + operario + tercero), lote, sublote
  - `jornales` → empleado, operario, tercero, labor, lote, sublote, insumo
  - `ausencias` → empleado, **motivoAusencia** (`{id, nombre, tipo_base}`)
  - **`horasExtra`** → empleado, tipoHoraExtra (`{id, codigo, nombre, porcentaje_recargo}`)

  `resumen` es el mismo shape de [§6 `GET /operaciones/{id}/resumen`](#6-resumen-panel-derecho-del-wizard).
- Los **11 catálogos** se cachean en backend por tenant durante **15 min** (`WizardCache::TTL_PARAMETRICA`) y se invalidan automáticamente cuando se crea/edita/elimina cualquier colaborador, operario, lote, sublote, insumo, labor, actividad de labor, motivo de ausencia, tipo de hora extra o configuración de precios de un tercero. El cliente percibe los cambios al primer refresh siguiente del bundle.
- 🆕 **`en_vacaciones[]`** (PR-L8) vive en `data`, **nunca dentro de `parametricas`**: no se cachea. Una vacación liquidada hace cinco minutos tiene que verse en el wizard de ahora, y 15 minutos de caché bastarían para que el capataz le registrara una falta a alguien que está descansando. Trae las vacaciones vivas (`PENDIENTE`, `APROBADA` o `PAGADA`, cualquier origen; cada ítem lleva **`estado`** desde PR-N3, y una solicitud `PENDIENTE` —PR-N4— se marca igual pero no es una vacación concedida: no bloquear el jornal por ella) con disfrute que cumplan **cualquiera** de las dos: (a) cubren la **fecha de la planilla** —`operacion.fecha` en modo edición, o el query `?fecha=YYYY-MM-DD` en modo creación (la fecha elegida en el paso 1)—, sin importar hace cuánto fue; (b) su `fecha_fin` es de hoy − 45 días en adelante, **futuras incluidas**. Ordenadas por `fecha_inicio`. La condición (a) es la que importa: una planilla de enero cargada en septiembre trae igual al colaborador que estaba de vacaciones ese día. La (b) cubre el wizard abierto sin fecha. Un `?fecha` ausente o inválido no falla: solo aplica (b). El frontend debe comparar el rango con la fecha del tab que esté editando, no asumir que todas aplican al día de hoy. Úsalo para marcar al colaborador en el selector y evitar que se le registre jornal o falta.
- 🆕 **`jornal_minimo`** (2026-12-30) — `{ valor, anio }`: lo que vale el jornal de una labor **sin precio** de FINCA, SANIDAD, OTROS o custom de palma para un colaborador propio de PRODUCCION ([§3.2](#32-jornal-de-palma-plateo--poda--fertilización--sanidad--custom), "Piso del jornal mínimo"). `valor` = salario mínimo del año de la planilla / `dias_mes_comercial`; `anio` es el de la planilla (`null` en creación sin `?fecha=`: va el del año vigente de la finca). `"0.00"` = la finca no tiene salario mínimo configurado y el piso no aplica. Vive en `data`, no en `parametricas`: depende de la fecha. Es **solo para el preview** — el valor que vale es el `valor_total` que devuelve el guardado.
- 🆕 **`novedades_vigentes[]`** (PR-N3, [API_NOVEDADES.md](./API_NOVEDADES.md)) — **toda** novedad que el wizard debe conocer, con el mismo molde y la **misma ventana** que `en_vacaciones[]`: cubre la fecha de la planilla (`operacion.fecha` en edición, `?fecha=` en creación) **o** su `fecha_fin` es de hoy − 45 días en adelante. Vive en `data`, nunca en `parametricas`. Une tres cosas que antes el wizard no veía: (a) **ausencias de cualquier origen** —registradas en el módulo Novedades sin planilla, importadas, o reportadas en **otra** planilla con "Hasta" (una incapacidad del 1 al 10 registrada el día 1 aparece en el wizard del 2 al 10)—, (b) las **parciales** (`parcial: true`, `horario: "07:00-09:00"`) y (c) las vacaciones vivas (`fuente: "VACACION"`). Campos: `fuente` (`AUSENCIA` \| `VACACION`), `id`, `empleado_id`, `categoria` (pestaña de Novedades), `tipo{codigo, nombre, color}`, `fecha_inicio`, `fecha_fin`, `estado`, `origen`, `parcial`, `horario`, `operacion_id`, `de_esta_planilla` (es una ausencia reportada en la planilla que se está editando), `enlaces.detalle`. Ordenadas por `fecha_inicio`. **El front filtra por la fecha del tab**, igual que con `en_vacaciones[]`, y marca al colaborador en el selector; **no bloquea registrar un jornal** (una parcial no cubre el día, y un PENDIENTE es una solicitud). `planilla.ausencias[]` sigue siendo solo lo reportado **en** esta planilla. En `GET /operaciones/{id}` (§2.4) la lista va por la fecha exacta.
- 🆕 **`colaboradores[].vinculacion[]`** (2026-09-23) — ventanas de contrato del colaborador: contratos con `estado = true`, ordenadas por `desde`; `hasta: null` = indefinido; `[]` = sin contratos registrados. **El wizard no filtra en el servidor**: el catálogo se cachea 15 min sin fecha (salvo la ventana de retirados, abajo) y en modo creación se pide antes de elegirla. El front aplica la regla con la fecha de la planilla del tab, igual que hace con `en_vacaciones[]`:

  ```js
  const disponibleEn = (c, fecha /* 'YYYY-MM-DD' de la planilla */) =>
    c.vinculacion.length === 0 ||                   // sin contratos registrados: no se filtra
    c.vinculacion.some(v => v.desde <= fecha && (v.hasta === null || v.hasta >= fecha));
  ```

  Un colaborador que no cumple no debe ofrecerse en ningún selector de la planilla (jornales, grupos, cuadrilla de cosecha, ausencias, horas extra). Reglas: `estado_contrato` **no** participa (un contrato `TERMINADO` cubre las planillas anteriores a su terminación, y una planilla histórica puede caer en un contrato viejo); `fecha_fin_pactada` **tampoco** (el término fijo vencido sin preaviso se prorroga, CST art. 46). El retiro **apaga `estado` cuando la fecha llega** (ver [API_COLABORADORES.md](./API_COLABORADORES.md#finalización-de-contrato-fecha_retiro)), pero eso no borra el pasado: el catálogo trae también a los **retirados desde hoy − 45 días** con la ficha ya inactiva (`fecha_retiro` no nulo), para que una planilla registrada con retraso, de un día anterior al retiro, pueda encontrarlos; su `vinculacion[].hasta` es la fecha de retiro, así que este mismo filtro los oculta en las planillas posteriores. 🆕 **2026-11-05:** si la planilla es **anterior** a esa ventana (`operacion.fecha` en edición, `?fecha=` en creación; una planilla de febrero abierta en noviembre), la ventana se ancla a **su fecha**: entran todos los retirados **en esa fecha o después**, porque quien se retiró el 1 de marzo estaba en la finca el 10 de febrero. Ese catálogo anclado no sale de la caché de 15 min (se consulta al momento); el de la ventana por defecto sigue cacheado. Un inactivo sin retiro (toggle manual) nunca viene. Quien prefiera la lista ya filtrada puede pedir `GET /colaboradores/select?fecha=YYYY-MM-DD` (§8) después del paso 1. Es el mismo criterio que usa `GET /operaciones/{id}/cobertura` (§7.1) y la nómina al imputar inasistencias. **El backend lo hace cumplir:** mandar igual a alguien no vinculado responde 422 `COLABORADOR_SIN_CONTRATO_VIGENTE` con el campo exacto en `errors` (§0), en todos los POST/PUT de jornales, grupos, cosechas, ausencias y horas extra. Tras el deploy, un catálogo cacheado antes del cambio puede venir sin `vinculacion` hasta 15 min: tratar `undefined` como `[]`.
- **`operarios`**: lista de operarios activos de todos los terceros contratistas del tenant. Cada item trae `{id, tercero_id, nombre_completo, cedula, tercero_nombre}`. La UI muestra colaboradores y operarios en el **mismo dropdown** del selector de persona, diferenciados visualmente por `tercero_nombre`. Ver [§3.1 Cosecha](#31-cosecha) y [§3.2 Jornales](#32-jornal-de-palma-plateo--poda--fertilización--sanidad--custom) para el uso de `operario_id` en lugar de `empleado_id`.
- **`actividades_por_labor`**: diccionario `{ labor_id: [{id, labor_id, nombre, precio}] }` con las actividades activas de las labores fijas SANIDAD y OTROS más las custom de PALMA. El frontend indexa por `labor_id` para poblar el select "Trabajo Realizado" en las tabs SANIDAD y OTROS. Si el usuario crea una nueva actividad inline, usa `POST /labores/{labor}/actividades/wizard` y la respuesta devuelve el item para insertarlo en el select sin recargar el bundle — **nace siempre con `precio: null`**, porque el precio solo se configura en Paramétricas. Ver [API_PARAMETRICAS.md §19](./API_PARAMETRICAS.md#19-actividades-de-labor-sublabores).
  - **`precio`** es el precio propio de la sublabor (`null` **o `0`** = hereda `labor.precio_palma`) y reemplaza el monto sin cambiar el `tipo_pago`. **Solo aplica a colaboradores propios:** si la persona seleccionada es un operario de tercero, el preview debe ignorarlo y mirar `tercero_actividad_overrides` — ver el algoritmo de resolución abajo.
- **`tercero_labor_overrides`**: **todos** los overrides activos (`estado=true`) de `tercero_labor_precios`, sin importar la categoría (PALMA + FINCA) ni si tienen `tipo_pago` definido. Tres formas válidas por item:
  - `tipo_pago: "POR_PALMA"` o `"JORNAL_FIJO"` → override **explícito** del modo de pago. Aplica solo a labores PALMA (FINCA siempre es JORNAL_FIJO por invariante del modelo).
  - `tipo_pago: null` → override **solo de monto**. El modo de pago efectivo lo hereda del catálogo (`labor.tipo_pago`). Caso típico para FINCA, o para PALMA cuando el tercero solo paga distinto pero mantiene el mismo modo.
- 🆕 **`tercero_actividad_overrides`** (2026-11-03): pactos activos de `tercero_labor_actividad_precios` — el precio que un tercero cobra por una **sublabor** concreta (`{tercero_id, labor_actividad_id, precio}`). Es el equivalente, para operarios, de `actividades_por_labor[].precio`. Solo monto: nunca cambia el `tipo_pago`. Mismo criterio `> 0` (un pacto en `0` es "sin pacto"). Se configura en Configuración → Terceros ([API_TERCEROS.md §6.3](./API_TERCEROS.md)).

  **Algoritmo de resolución del frontend** al seleccionar una persona en un tab del Paso 2 (Plateo / Poda / Sanidad / Otros / Finca).

  Hay **dos cascadas distintas** según quién hace el jornal, y **cada lado tiene su propio precio de sublabor**: `actividades_por_labor[].precio` es del tenant y aplica solo a colaboradores propios; `tercero_actividad_overrides` y `tercero_labor_overrides` son del contratista y aplican solo a sus operarios. Nunca se cruzan.

  ```js
  // `actividad` = el item de `actividades_por_labor[labor.id]` seleccionado en el
  // select "Trabajo Realizado" (null si la labor no admite sublabores o no se eligió).
  function resolverPrecioYModo(labor, persona, overrides, actividad = null, actividadOverrides = []) {
    // ── Operario de tercero ────────────────────────────────────────────
    // Manda lo pactado con el contratista: por sublabor si la pactó, si no
    // por labor. La sublabor del TENANT (actividad.precio) NO participa.
    if (persona.tipo === 'operario') {
      const ov = overrides.find(o =>
        o.tercero_id === persona.tercero_id && o.labor_id === labor.id
      );
      const tipo_pago   = ov?.tipo_pago    ?? labor.tipo_pago;     // el modo sale SOLO de aquí
      const precioLabor = ov?.precio_palma ?? labor.precio_palma;

      const pacto = actividad && actividadOverrides.find(p =>
        p.tercero_id === persona.tercero_id && p.labor_actividad_id === actividad.id
      );
      // Mismo `> 0` que abajo: 0 = sin pacto → hereda el de la labor.
      const precioSublaborTercero = Number(pacto?.precio) > 0 ? Number(pacto.precio) : null;

      return { tipo_pago, precio_palma: precioSublaborTercero ?? precioLabor };
    }

    // ── Colaborador propio ─────────────────────────────────────────────
    // La sublabor overridea el monto; el modo siempre viene de la labor.
    // OJO: `precio` en 0 cuenta como SIN precio propio y hereda el de la labor.
    // Por eso NO se usa `??` acá — `0 ?? x` devuelve 0 y dejaría el jornal en cero
    // teniendo la labor padre una tarifa válida.
    const precioSublabor = Number(actividad?.precio) > 0 ? Number(actividad.precio) : null;

    return {
      tipo_pago:    labor.tipo_pago,
      precio_palma: precioSublabor ?? labor.precio_palma,
    };
  }
  ```

  El backend hace **exactamente** la misma resolución al validar el POST/PUT de jornal o cosecha (`Labor::resolverTipoPago` + `JornalCalculationService::resolverPrecioLabor`). El preview del frontend siempre coincide con `valor_total` calculado en el servidor; si por caché stale hubiese discrepancia, gana el backend (el frontend re-renderiza con `tipo_pago_efectivo` y `valor_total` que llegan en la respuesta del POST).

  **Aplica a Labores de Finca del Paso 3 igual que a Labores de Palma del Paso 2** — mismo array, mismo algoritmo.
- El header de respuesta incluye `Cache-Control: private, max-age=0, must-revalidate` — fuerza al navegador a revalidar (no a guardar en caché del cliente).
- Los endpoints `/select` listados en §8 **siguen vivos** sin cambios para otros consumidores (apps móviles, exports, módulos administrativos). El wizard de Operaciones es el único que pasa por el bundle.

**Ejemplo cURL:**

```bash
# Modo creación (nueva planilla)
curl "$BASE/operaciones/wizard-init" "${H[@]}"

# Modo edición/lectura (planilla existente)
curl "$BASE/operaciones/12/wizard-init" "${H[@]}"
```

---

## 2. Paso 1 — Información General

### 2.1 Crear planilla

`POST /operaciones`

**Request:**
```json
{
  "predio_id": 1,
  "fecha": "2026-04-17",
  "hora_inicio": "06:00",
  "hora_fin": null,
  "hubo_lluvia": true,
  "cantidad_lluvia": 12.50,
  "observaciones": null
}
```

Reglas:
- 🆕 `predio_id` es **obligatorio siempre** (2026-12-01), tenga el tenant uno o varios predios; el backend no asigna ninguno por defecto. Debe ser un predio **activo** del tenant. Si falta: **422** con `code: "PREDIO_REQUERIDO"` y `errors.predio_id`.
- `fecha` es obligatoria y 🆕 **única por tenant y predio**: puede haber varias planillas el mismo día, una por predio. Repetir fecha + predio responde **422** en `errors.fecha` ("Ya existe una planilla para esa fecha en el predio {nombre}."); si dos peticiones simultáneas chocan, la segunda recibe el mismo 422 con `code: "OPERACION_DUPLICADA"`. Una planilla histórica sin predio de esa fecha no estorba.
- `hora_inicio` / `hora_fin` formato `HH:mm` (24h).
- Si `hubo_lluvia = true`, `cantidad_lluvia` es obligatoria (en milímetros, decimal).
- Si `hubo_lluvia = false`, `cantidad_lluvia` debe venir vacía.

**Respuesta 201:**
```json
{
  "message": "Planilla creada correctamente",
  "data": {
    "id": 12,
    "predio_id": 1,
    "predio": { "id": 1, "nombre": "Finca La Esperanza" },
    "fecha": "2026-04-17",
    "hora_inicio": "06:00:00",
    "hubo_lluvia": true,
    "cantidad_lluvia": "12.50",
    "estado": "BORRADOR",
    "creado_por": 3,
    "creado_por_rel": { "id": 3, "name": "Carlos Rodríguez" }
  }
}
```

### 2.2 Editar info general

`PUT /operaciones/{id}`

Todos los campos son opcionales (`sometimes`). Misma regla de consistencia `hubo_lluvia` ↔ `cantidad_lluvia`. Falla con 409 `OPERACION_APROBADA` si la planilla ya fue aprobada.

🆕 **Planilla por predio (2026-12-01):**
- `predio_id` se puede **cambiar**, o **asignar** a una histórica sin predio, pero no quitar (`null` → 422). El predio de destino debe estar activo. Se rechaza con **422** en `errors.predio_id` si algún jornal o cosecha activos de la planilla está en un lote de otro predio; el mensaje lista los lotes ("…registros en lotes de otro predio (Lote 3, Lote 7)…").
- Si cambia `fecha` o `predio_id`, la pareja final no puede coincidir con otra planilla: **422** en `errors.fecha` (o en `errors.predio_id` si lo que cambió fue el predio). Antes mover la fecha a un día ocupado respondía 500.

### 2.2.1 Indicadores Principales (cards superiores)

Los tres cards de la parte superior ("Planillas en Borrador", "Planillas Aprobadas", "Total Planillas") con el selector de período (Mensual por default) se alimentan de un endpoint dedicado — no uses el listado para eso.

`GET /operaciones/indicadores?periodo={tipo}`

**Parámetro `periodo`** (string, default `mensual`) — 5 opciones:

| Valor | Rango calculado | Ancla opcional |
|---|---|---|
| `semanal` | Lunes 00:00 a domingo 23:59 de la **semana en curso** | — |
| `quincenal` | Q1 = día 1 al 15; Q2 = día 16 al **último día del mes por calendario** (28, 29, 30 ó 31) | `mes`, `quincena` |
| `mensual` (default) | Del día 1 al último día del mes | `mes` |
| `anual` | Del 1 de enero al 31 de diciembre | `anio` |
| `personalizado` | Requiere `fecha_desde` + `fecha_hasta` (formato `YYYY-MM-DD` estricto) | — |

**Parámetros de ancla** (todos opcionales; sin ellos cada período se resuelve sobre **hoy**, exactamente como antes de que existieran):

| Parámetro | Tipo | Aplica a | Default | Qué hace |
|---|---|---|---|---|
| `mes` | string `YYYY-MM` | `mensual`, `quincenal` | mes en curso | Fija el mes del rango |
| `quincena` | int `1` ó `2` | `quincenal` | según el día de hoy (1–15 → `1`, 16+ → `2`) | `1` = del 1 al 15. `2` = del 16 al último día del mes |
| `anio` | int 4 dígitos (2000–2100) | `anual` | año en curso | Fija el año del rango |

Un parámetro que no aplica al período pedido se ignora sin validarlo (p. ej. `mes` con `periodo=semanal`).

**Respuesta.** `periodo.tipo` devuelve lo que se pidió y el rango **ya resuelto**. Ese rango no es informativo: el frontend se lo pasa a `GET /operaciones` como `fecha_desde`/`fecha_hasta` para que la lista muestre lo mismo que cuentan los cards.

```json
// GET /operaciones/indicadores?periodo=quincenal&mes=2026-05&quincena=2
{
  "data": {
    "periodo": {
      "tipo": "quincenal",
      "fecha_desde": "2026-05-16",
      "fecha_hasta": "2026-05-31"
    },
    "planillas_borrador":  1,
    "planillas_aprobadas": 12,
    "total_planillas":     13
  }
}
```

**Mapeo a la UI:**
| Card | Campo API |
|---|---|
| "Planillas en Borrador — X pendientes" | `planillas_borrador` |
| "Planillas Aprobadas — X completadas" | `planillas_aprobadas` |
| "Total Planillas — X registros" | `total_planillas` (ya viene precalculado = borrador + aprobadas del período) |

**Ejemplo cURL:**
```bash
# Mensual, mes en curso (default; igual que siempre)
curl "$BASE/operaciones/indicadores" "${H[@]}"

# Mayo de 2026 completo
curl "$BASE/operaciones/indicadores?periodo=mensual&mes=2026-05" "${H[@]}"

# Segunda quincena de mayo: 16 al 31
curl "$BASE/operaciones/indicadores?periodo=quincenal&mes=2026-05&quincena=2" "${H[@]}"

# Primera quincena de febrero: 1 al 15
curl "$BASE/operaciones/indicadores?periodo=quincenal&mes=2026-02&quincena=1" "${H[@]}"

# Quincena en curso (Q1 o Q2 según el día de hoy; igual que siempre)
curl "$BASE/operaciones/indicadores?periodo=quincenal" "${H[@]}"

# Todo 2026
curl "$BASE/operaciones/indicadores?periodo=anual&anio=2026" "${H[@]}"

# Semanal
curl "$BASE/operaciones/indicadores?periodo=semanal" "${H[@]}"

# Personalizado
curl "$BASE/operaciones/indicadores?periodo=personalizado&fecha_desde=2026-03-01&fecha_hasta=2026-03-15" "${H[@]}"
```

**Errores** (422, cuerpo `{"message": "..."}`):

| Caso | `message` |
|---|---|
| `periodo` inválido | `Período no soportado: {valor}. Use semanal, quincenal, mensual, anual, personalizado.` |
| `mes` no cumple `YYYY-MM` | `El mes debe venir como 2026-05.` |
| `quincena` distinta de `1` ó `2` | `La quincena debe ser 1 o 2.` |
| `anio` no es de 4 dígitos o está fuera de 2000–2100 | `El año está fuera de rango.` |
| `personalizado` sin alguna de las dos fechas | `periodo=personalizado requiere fecha_desde y fecha_hasta (YYYY-MM-DD).` |
| `fecha_desde` / `fecha_hasta` no cumple `YYYY-MM-DD` o no existe (`2026-02-30`) | `El parámetro fecha_desde debe venir como 2026-05-01.` / `El parámetro fecha_hasta debe venir como 2026-05-01.` |

El cálculo vive en `App\Support\RangoPeriodo` (tests: `tests/Unit/Support/RangoPeriodoTest`, `tests/Feature/Api/Operaciones/IndicadoresPeriodoTest`). Lo comparten `GET /viajes/indicadores` (API_VIAJES.md §5.9, con sus propios nombres de parámetro y rangos que cierran hoy) y, desde 2026-11-03, `GET /dashboard` (API_DASHBOARD.md: mismos presets y anclas; conserva sus nombres `fecha_inicio`/`fecha_fin` para el personalizado y responde el 422 por campo).

**Tip de UI:** cuando el usuario cambia el selector, refresca los cards y reenvía `periodo.fecha_desde`/`periodo.fecha_hasta` al listado (`GET /operaciones`) para que ambos muestren el mismo rango.

---

### 2.3 Listar planillas

`GET /operaciones`

Query params:
| Parámetro | Tipo | Descripción |
|---|---|---|
| `estado` | string | `BORRADOR` o `APROBADA` |
| `fecha_desde` | date | Filtro `fecha >= fecha_desde` |
| `fecha_hasta` | date | Filtro `fecha <= fecha_hasta` |
| `predio_id` | int | 🆕 Solo las planillas de ese predio |
| `sin_predio` | bool | 🆕 `1` = solo las históricas sin predio |
| `per_page` | int | Default 15 |
| `page` | int | Default 1 |

**Orden:** `fecha` descendente (la más reciente primero); dentro del mismo día, por `predio_id` y luego por `id`, ambos ascendentes. Es estable entre páginas. Para pasar de una planilla a la anterior o la siguiente no hace falta reconstruirlo: el detalle trae `anterior_id` y `siguiente_id` (§2.4.1).

Cada item del listado trae los agregados necesarios para pintar la tabla "Planillas Recientes" sin llamar al detalle:

```json
{
  "data": [
    {
      "id": 12,
      "predio_id": 1,
      "predio": { "id": 1, "nombre": "Finca La Esperanza" },
      "fecha": "2026-03-08",
      "estado": "BORRADOR",
      "hubo_lluvia": false,
      "cantidad_lluvia": null,
      "creado_por_rel": { "id": 3, "name": "Carlos Rodríguez" },

      "jornales_count": 15,
      "cosechas_count": 2,
      "ausencias_count": 0,

      "colaboradores_count": 8,

      "total_jornales_sum": "450000.00",
      "total_cosechas_sum": "243328.00",
      "total_general":     693328.00
    }
  ],
  "meta": { "current_page": 1, "last_page": 3, "per_page": 15, "total": 42 }
}
```

**Mapeo a la UI:**
| Columna UI | Campo API |
|---|---|
| Fecha | `fecha` |
| Estado | `estado` (formatear: BORRADOR → "Borrador", APROBADA → "Aprobado") |
| Colaboradores | `colaboradores_count` — personas únicas de las que la planilla da cuenta ese día: presentes (colaboradores y operarios de tercero en jornales y cuadrilla de cosecha) **más los colaboradores con ausencia registrada** (🆕 2026-09-28) |
| Total Jornales | `total_general` — suma de `total_jornales_sum + total_cosechas_sum` |

**Sobre `colaboradores_count`** (🆕 2026-09-28): hasta ahora contaba solo a quien tenía jornal o cuadrilla de cosecha, así que una planilla con 17 presentes y 3 ausentes mostraba 17. Ahora suma también a los colaboradores con una ausencia registrada en la planilla, deduplicando: quien trabajó medio día y además tiene una ausencia cuenta una sola vez. La ausencia cuenta en cualquier `estado` (PENDIENTE, APROBADA, RECHAZADA o LIQUIDADA), el mismo criterio con el que `GET /operaciones/{id}/cobertura` (§7.1) da por cubierta a la persona. Las horas extra no suman por sí solas.

**Sobre los sumatorios:**
- `total_jornales_sum` suma `jornales.valor_total` de PLATEO, PODA, FERTILIZACION, SANIDAD, custom de palma y FINCA. Los jornales cuya labor aún no tiene `precio_palma` configurado quedan con `valor_total = null` y no aportan al total. Los jornales de empleados FIJO tienen `valor_total = 0.00` y tampoco aportan. Los jornales de grupos POR_PALMA ya traen el valor dividido por N — la suma es directamente el total correcto de la planilla.
- `total_cosechas_sum` suma `registro_cosecha.valor_total` — solo las cosechas con `peso_confirmado` contribuyen (las que solo tienen gajos aportan `null`, es decir 0).
- `total_general` es el número que debe pintarse en verde en la columna "Total Jornales" (`$693.328` en la captura).
- Si los tres totales son 0, la UI puede mostrar `—` o `$0` según convención.

### 2.4 Ver detalle

`GET /operaciones/{id}` — devuelve la planilla con todas sus relaciones eager-loaded:

| Relación | Campos |
|---|---|
| `cosechas.cuadrilla.empleado` | `id, primer_nombre, primer_apellido, documento` |
| `cosechas.cuadrilla.operario` | `id, nombres, apellidos` |
| `cosechas.cuadrilla.tercero` | `id, tipo_persona, razon_social, nombre_completo` |
| `cosechas.lote` / `cosechas.sublote` | `id, nombre` |
| `jornales.empleado` | `id, primer_nombre, primer_apellido, documento` |
| `jornales.operario` / `jornales.tercero` | identificadores y nombre |
| `jornales.labor` | `id, nombre, categoria, tipo, tipo_pago, precio_palma` |
| `jornales.lote` / `jornales.sublote` / `jornales.insumo` | `id, nombre` |
| `ausencias.empleado` | `id, primer_nombre, primer_apellido` |
| `ausencias.motivoAusencia` | `id, nombre, tipo_base` |
| `horasExtra.empleado` | `id, primer_nombre, primer_apellido` |
| `horasExtra.tipoHoraExtra` | `id, codigo, nombre, porcentaje_recargo` |
| `creadoPor` / `aprobadoPor` | `id, name` |

> **No existe `GET /operaciones/{id}/horas-extra`** — las tarjetas individuales de horas extra vienen dentro de `planilla.horas_extra` en el bundle del wizard-init. El resumen (conteos + totales) viene en `resumen.horas_extra`. **No hacer petición separada.**

> El **wizard del frontend** no llama a este endpoint directamente al abrir el detalle — la misma data viene dentro del bundle `GET /operaciones/{id}/wizard-init` (§1.1). Quien sí lo usa es la **pantalla de lectura** "Planilla del día" (`/operaciones/planilla/{id}`), además de otros consumidores (apps móviles, exports, integraciones).

> 🆕 **`novedades_vigentes[]`** (PR-N3): además de `ausencias[]` (lo reportado **en** esta planilla), la respuesta trae en `data.novedades_vigentes[]` todo lo que cubre **la fecha exacta** de la planilla venga de donde venga —ausencias de Novedades, importadas o de otra planilla, parciales marcadas y vacaciones vivas—, con el mismo molde de §1.1 (`fuente`, `id`, `empleado_id`, `categoria`, `tipo{}`, `fecha_inicio`, `fecha_fin`, `estado`, `origen`, `parcial`, `horario`, `operacion_id`, `de_esta_planilla`, `enlaces`). En el `wizard-init` la misma lista va con la ventana de 45 días.

#### 2.4.1 🆕 Planilla anterior y siguiente (`anterior_id`, `siguiente_id`) — 2026-12-18

Para las flechas de la pantalla de lectura (`/operaciones/planilla/{id}`). Dos campos al mismo nivel que `id` y `fecha`:

```json
{
  "data": {
    "id": 12,
    "fecha": "2026-03-08",
    "predio_id": 3,
    "estado": "APROBADA",

    "anterior_id": 11,
    "siguiente_id": null,

    "jornales": [ ... ],
    "cosechas": [ ... ]
  }
}
```

| Campo | Tipo | Qué es |
|---|---|---|
| `anterior_id` | `integer \| null` | La planilla inmediatamente **más antigua** |
| `siguiente_id` | `integer \| null` | La planilla inmediatamente **más reciente** |

Las dos claves vienen **siempre**; `null` en los extremos (la primera no tiene anterior, la última no tiene siguiente, la única no tiene ninguna). Solo se entregan los ids: el front navega a `/operaciones/planilla/{id}` y vuelve a pedir el detalle.

**Orden.** El recorrido es por `(fecha, id)` ascendente y no depende de la dirección del listado (§2.3): `anterior_id` es la posición previa en esa secuencia y `siguiente_id` la posterior. Cuando varias planillas comparten fecha (una por predio, más la histórica sin predio si la hay), dentro de ese día se recorren por `id` ascendente antes de pasar al día siguiente.

**Alcance por defecto: todas las planillas del tenant.** De cualquier predio, históricas sin predio incluidas, y en cualquier estado: `BORRADOR` y `APROBADA` se mezclan. Una planilla eliminada deja de ser vecina (el borrado es físico).

**Filtros opcionales.** El detalle acepta los mismos query params del listado (§2.3) para que las flechas respeten el filtro con el que el usuario venía mirando:

| Parámetro | Tipo | Descripción |
|---|---|---|
| `predio_id` | int | Solo vecinas de ese predio |
| `sin_predio` | bool | `1` = solo vecinas históricas sin predio |
| `estado` | string | `BORRADOR` o `APROBADA`: solo vecinas en ese estado |
| `fecha_desde` | date `YYYY-MM-DD` | Solo vecinas con `fecha >= fecha_desde` |
| `fecha_hasta` | date `YYYY-MM-DD` | Solo vecinas con `fecha <= fecha_hasta` |

```bash
# Todas las planillas del tenant (default)
GET /operaciones/12

# Solo las del predio 3
GET /operaciones/12?predio_id=3

# Solo aprobadas de marzo del predio 3
GET /operaciones/12?predio_id=3&estado=APROBADA&fecha_desde=2026-03-01&fecha_hasta=2026-03-31
```

- Acotan **solo** dónde se buscan las vecinas. La planilla consultada se devuelve igual aunque no cumpla el filtro (p. ej. un borrador abierto con `estado=APROBADA` trae como vecinas las aprobadas de antes y de después).
- Para que las flechas no salgan del predio de la planilla abierta, el front manda `predio_id` con el `predio_id` de esa planilla (o `sin_predio=1` si es `null`).
- Ausentes o vacíos (`?estado=`, `sin_predio=0`) no filtran. Un `predio_id` que no existe o es de otro tenant no falla: simplemente no hay vecinas.
- Mal formados responden **422** con `errors.<parámetro>`. Sin parámetros el endpoint nunca responde 422.

**Dónde no vienen.** Ni en el listado (`GET /operaciones`) ni en `planilla` del bundle `wizard-init` (§1.1), que por lo demás es el mismo payload.

**Permiso:** el del endpoint, `operaciones.ver`.

### 2.5 Eliminar

`DELETE /operaciones/{id}` — elimina la planilla y **todos sus registros hijos** (jornales, grupos de jornal, cosechas, cuadrilla de cosecha, ajustes de gajos, ausencias, horas extras) en una sola operación atómica.

> 🆕 **PR-N3:** de las ausencias se van con la planilla **solo las que nacieron en ella** (`origen = PLANILLA`, las del Paso 5), y antes se borra su soporte del expediente. Una novedad registrada en el módulo Novedades o importada que cubra la fecha no es de la planilla y no se toca.

Solo bloquea en dos casos:
- **409 `OPERACION_APROBADA`** — la planilla ya fue aprobada (es inmutable).
- **409 `COSECHA_EN_VIAJE`** — una o más cosechas de la planilla están asignadas a un viaje. Desasocia la cosecha del viaje primero y vuelve a intentarlo.

---

## 3. Paso 2 — Labores de Palma

El paso 2 mantiene 6 tabs en la UI (Cosecha + Plateo + Poda + Fertilización + Sanidad + Otros) por razones de UX, pero en backend solo hay **dos endpoints**:

- **Cosecha** → `POST /operaciones/{id}/cosechas` (su propio flujo con cabecera + cuadrilla).
- **Plateo, Poda, Fertilización, Sanidad, Otros** → `POST /operaciones/{id}/jornales` (endpoint unificado).

**Carga del paso (una sola vez):** `GET /labores/select?categoria=PALMA` devuelve todas las labores de palma del tenant (las 5 fijas + las custom). Cada item trae `tipo`, `tipo_pago`, `precio_palma`, `es_sistema` y `requiere_cosecha_workflow` para que el front decida cómo pintar el form.

**Mapeo Tab UI → filtro del select (en memoria, sin nuevas llamadas HTTP):**

| Tab UI | Filtro sobre `/labores/select?categoria=PALMA` |
|---|---|
| Cosecha | `tipo === 'COSECHA'` (única, fija — usa `/cosechas`) |
| Plateo | `tipo === 'PLATEO'` (única, fija) |
| Poda | `tipo === 'PODA'` (única, fija) |
| Fertilización | `tipo === 'FERTILIZACION'` (única, fija) |
| Sanidad | `tipo === 'SANIDAD'` (única, fija) |
| Otros | `tipo === 'OTROS'` (fija) **o** `tipo === null` (todas las custom de palma del tenant) |

Como las primeras 5 tabs corresponden a una sola labor fija, el "dropdown de labor" del form en esos tabs queda implícito (es la única labor del filtro). En el tab **Otros**, el dropdown sí ofrece la lista para que el operador elija cuál registró: la fija "Otros" más las custom de palma.

> ⚠️ **Cambio agosto 2026:** `OTROS` pasó a ser una labor **fija** del catálogo (`es_sistema=true`, `tipo='OTROS'`, default `JORNAL_FIJO`), sembrada en todo tenant. El filtro de la tab Otros debe aceptar **ambos** valores — si sigue siendo solo `tipo === null`, la fija "Otros" no aparece en ninguna tab. La fija **sí admite sub-actividades** (`labor_actividades`), igual que SANIDAD y que las custom de palma: aparece en `actividades_por_labor` y acepta quick-create desde el wizard. A diferencia de SANIDAD, en OTROS la actividad es **opcional** — el operador puede elegirla del select, escribir `descripcion` libre, o dejar ambos vacíos.

### 3.1 Cosecha

Una tarjeta de cosecha = un sublote + varios colaboradores (cuadrilla).

> COSECHA es una de las 5 labores fijas del catálogo unificado (`labores` con `es_sistema=true`). El admin configura su `tipo_pago` en Configuración → Labores. **Por defecto es `POR_PALMA`** y el comportamiento es 100% idéntico al histórico. La rama `JORNAL_FIJO` solo se activa si el admin la cambia explícitamente.

**Reglas de cálculo cuando la labor COSECHA está en `tipo_pago = POR_PALMA` (default):**

- El **peso confirmado** son los kilos reales pesados. Es **opcional al crear la tarjeta** desde la planilla diaria. Si el supervisor ya tiene los kilos (ej. pesó en báscula interna), puede enviarlos al crear y el cálculo se hace inmediatamente — no hay que esperar al viaje.
- `valor_total = peso_confirmado × precios_cosecha.precio`. El cálculo se dispara tanto al crear (POST con `peso_confirmado`) como al editar (PUT agregando/cambiando `peso_confirmado`).
- Si la tarjeta se crea únicamente con gajos, `valor_total = null` y se hidrata más adelante (cuando el peso se confirme vía edición o desde el módulo de Viajes).
- **Sin precio configurado NO se bloquea:** si envías `peso_confirmado` y no existe registro en `precio_cosecha` para el lote+año de la operación, la cosecha **se guarda igual** con `valor_total = null` y la respuesta trae una advertencia `SIN_PRECIO_COSECHA`. El `precio_cosecha` snapshot queda en `null` a propósito, para que la cosecha se re-hidrate al configurar el precio y editarla.
- **No hay estimación provisional con `promedio_lote`** — ese promedio se guarda como snapshot histórico (`promedio_kg_gajo`) pero no se usa para pre-calcular dinero.
- `valor_calculado` de cada fila en `cosecha_cuadrilla` es `round(valor_total / N, 2)` (partes iguales, dinero a 2 decimales). Si `valor_total` es `null`, `valor_calculado` también es `null`. El `peso_calculado_empleado` sigue la misma lógica con `round(peso_confirmado / N, 4)`: son kg y se guardan con 4 decimales.
- **Tipos y precisión.** `peso_confirmado`, `promedio_kg_gajo` y `peso_calculado_empleado` son `numeric(12,4)` (kg y kg/gajo, 4 decimales). `precio_cosecha`, `valor_total` y `valor_calculado` son `numeric(10,2)` (dinero). En las respuestas JSON llegan como string con esa escala (`"1800.5000"`, `"720200.00"`); quien formatee kg a 2 decimales para mostrar sigue igual. Política completa en [API_NOMINA §9](./API_NOMINA.md#9-reglas-de-cálculo-normatividad-colombiana).

**Reglas de cálculo cuando la labor COSECHA está en `tipo_pago = JORNAL_FIJO`:**

> **Cambio del 2026-12-21** ([ENTREGA_FRONT_COSECHA_JORNAL_FIJO.md §3.1](./ENTREGA_FRONT_COSECHA_JORNAL_FIJO.md)): la modalidad se resuelve **por miembro** de la cuadrilla y se devuelve en `cuadrilla[].tipo_pago` (`POR_PALMA` | `JORNAL_FIJO`; `null` en lo registrado antes = por kilo). Un miembro por jornal recibe la tarifa **completa** en `valor_calculado` — ya no se reparte — y ese valor es el que paga la nómina.

- `valor_total` = **suma de las tarifas** de los miembros que van por jornal (tarifa 60.000 y cuadrilla de 3 = 180.000). NO usa `precio_cosecha`.
- `cuadrilla[].valor_calculado` = la tarifa completa del miembro; `0.00` si es un colaborador de salario fijo.
- El `peso_confirmado`, si llega, se persiste como tracking agronómico pero NO afecta el cálculo.
- Si la cosecha es de un operario de tercero, el monto sale de `tercero_labor_precios.tarifa_jornal` (NO de `precio_palma`, que en este modo es una columna residual). Si el tercero no tiene override, cae a `labor.precio_palma` del tenant.
- Si no hay tarifa por ningún lado, **se guarda con `valor_total = "0.00"`** más una advertencia `SIN_TARIFA_COSECHA`. El frontend no debe bloquear el POST por este motivo.
- El peso sí se sigue repartiendo por partes iguales (`peso_calculado_empleado = peso / N`): es dato agronómico.
- En una cuadrilla mixta (colaboradores propios y operarios de un contratista con otra modalidad) cada miembro queda con la suya.

**Crear:** `POST /operaciones/{id}/cosechas`

Caso A — solo gajos (lo más común en campo):
```json
{
  "lote_id": 1,
  "sublote_id": 3,
  "gajos_reportados": 120,
  "cuadrilla": [
    { "empleado_id": 10 },
    { "empleado_id": 11 }
  ]
}
```
→ `valor_total = null`, `cuadrilla[*].valor_calculado = null`. Queda pendiente de hidratar cuando se pese el viaje.

Caso B — gajos + kilos confirmados:
```json
{
  "lote_id": 1,
  "sublote_id": 3,
  "gajos_reportados": 120,
  "peso_confirmado": 1800.50,
  "cuadrilla": [
    { "empleado_id": 10 },
    { "empleado_id": 11 }
  ]
}
```
→ `valor_total = 1800.50 × 800 = 1440400.00`, `cuadrilla[*].valor_calculado = 720200.00`.

Caso C — cuadrilla mixta (colaboradores y operarios de tercero):
```json
{
  "lote_id": 1,
  "sublote_id": 3,
  "gajos_reportados": 120,
  "peso_confirmado": 1800.50,
  "cuadrilla": [
    { "empleado_id": 10 },
    { "empleado_id": 11 },
    { "operario_id": 5 },
    { "operario_id": 6 }
  ]
}
```
Cada miembro de la cuadrilla usa XOR: **exactamente uno** de `empleado_id` u `operario_id` (nunca ambos, nunca ninguno). El `tercero_id` del operario es inyectado automáticamente por el backend. El precio de cosecha usado para el cálculo se deriva del primer `tercero_id` encontrado en la cuadrilla (para cuadrillas 100% de un mismo tercero); para cuadrillas mixtas sin precio de tercero configurado, cae al precio del tenant.

Reglas:
- `peso_confirmado` corresponde al campo UI "Kilos (opcional)". Admite hasta 4 decimales (`decimal:0,4`, tope `99999999.9999`); más decimales → 422.
- `cuadrilla` debe tener al menos 1 miembro; no admite duplicados (la clave de dedup es `CONCAT('E_', empleado_id)` o `CONCAT('O_', operario_id)`).
- `sublote_id` debe pertenecer al `lote_id` (el backend valida).
- 🆕 `lote_id` debe ser del **predio de la planilla** (2026-12-01): si no, **422** en `errors.lote_id` ("El lote no pertenece al predio de la planilla ({nombre})."). No aplica a una planilla histórica sin predio. La misma regla, y la de sublote ∈ lote, rige ahora también para jornales (§3.2, §3.3), grupos y los endpoints bulk (§12), donde el error viene en `errors["items.N.lote_id"]` / `errors["items.N.sublote_id"]`.

**Respuesta 201 (caso B con peso):**
```json
{
  "message": "Cosecha registrada correctamente",
  "data": {
    "id": 55,
    "operacion_id": 12,
    "lote_id": 1,
    "sublote_id": 3,
    "gajos_reportados": 120,
    "peso_confirmado": "1800.5000",
    "precio_cosecha": "800.00",
    "promedio_kg_gajo": "12.5000",
    "valor_total": "1440400.00",
    "cuadrilla": [
      { "id": 91, "empleado_id": 10, "peso_calculado_empleado": "900.2500", "valor_calculado": "720200.00" },
      { "id": 92, "empleado_id": 11, "peso_calculado_empleado": "900.2500", "valor_calculado": "720200.00" }
    ]
  }
}
```

**Respuesta 201 (caso A sin peso):**
```json
{
  "data": {
    "id": 55,
    "gajos_reportados": 120,
    "peso_confirmado": null,
    "precio_cosecha": "800.00",
    "promedio_kg_gajo": "12.5000",
    "valor_total": null,
    "cuadrilla": [
      { "id": 91, "empleado_id": 10, "peso_calculado_empleado": null, "valor_calculado": null },
      { "id": 92, "empleado_id": 11, "peso_calculado_empleado": null, "valor_calculado": null }
    ]
  }
}
```

**Editar:** `PUT /cosechas/{id}` — campos opcionales (`gajos_reportados`, `gajos_reconteo`, `peso_confirmado`, `cuadrilla`). Cuando se envía `peso_confirmado` (ej. al llegar el viaje a báscula) el backend recalcula `valor_total` y re-distribuye en la cuadrilla. Si `peso_confirmado` sigue `null`, `valor_total` permanece `null`. Si llega `cuadrilla`, se **reemplaza** completa; si no llega, solo se recalculan valores sobre la cuadrilla existente.

**Eliminar:** `DELETE /cosechas/{id}` — falla con 409 `COSECHA_EN_VIAJE` si la cosecha ya está asignada a un viaje.

### 3.2 Jornal de Palma (Plateo / Poda / Fertilización / Sanidad / Custom)

Endpoint unificado. **El cliente solo envía `labor_id`**: el backend deriva `categoria` y `tipo` desde la labor y los snapshotea en el jornal. La matriz de campos requeridos se resuelve a partir de `(labor.categoria, labor.tipo, labor.tipo_pago)`.

> **¿1 persona o N personas?** Si la labor la realizó un único colaborador, usa `POST /operaciones/{id}/jornales`. Si la realizaron **N colaboradores juntos** (con el mismo lote y cantidad de palmas compartida), usa `POST /operaciones/{id}/jornal-grupos` — documentado en [§3.2.1](#321-grupo-de-n-colaboradores-jornal-grupos). El backend divide automáticamente el valor entre N y aplica la regla FIJO/VARIABLE.

**Lógica FIJO vs VARIABLE — aplicada automáticamente por el backend:**

El frontend **no envía** `modalidad_pago`. El backend la resuelve consultando el registro del empleado:

| `empleado.modalidad_pago` | `tipo_pago` labor | Resultado `valor_total` |
|---|---|---|
| `FIJO` | cualquiera | `0.00` — la nómina paga por `salario_base`, no por jornales |
| `PRODUCCION` | `JORNAL_FIJO` | `labor.precio_palma` (valor plano) |
| `PRODUCCION` | `POR_PALMA` | `cantidad_palmas × precio` |
| `PRODUCCION` | cualquiera, **labor sin precio** de FINCA / SANIDAD / OTROS / custom de palma | 🆕 jornal mínimo del año de la planilla (valor plano por persona) |
| operario (tercero) | cualquiera | igual que `PRODUCCION`, pero el precio sale de `tercero_labor_precios` |

**Qué pasa cuando el precio no está configurado — ningún caso bloquea el guardado:**

Los 422 `CALC_ERROR` se reservan para payload inválido (falta `cantidad_palmas` en una labor `POR_PALMA`, falta `insumo_id`/`gramos_por_palma` en FERTILIZACION) y para ruteo equivocado (mandar COSECHA a `/jornales`). Un **precio faltante nunca es un error**:

| Caso | `valor_total` | Advertencia |
|---|---|---|
| 🆕 FINCA, SANIDAD, OTROS o custom de palma **sin precio** (`null` o `0`), `POR_PALMA` **o** `JORNAL_FIJO`, **colaborador propio** | jornal mínimo del año de la planilla (`salario_minimo / dias_mes_comercial`) — plano por persona | `JORNAL_MINIMO_APLICADO` |
| La misma labor sin precio, **operario de tercero** | `"0.00"` (`JORNAL_FIJO`) o `null` (`POR_PALMA`) — con un contratista manda lo pactado, el piso no aplica | `SIN_TARIFA_TERCERO` / `SIN_PRECIO_LABOR` |
| PLATEO / PODA `POR_PALMA` sin precio en la labor | `null` — limbo, a la espera del precio | `SIN_PRECIO_LABOR` |
| PLATEO / PODA `JORNAL_FIJO` sin tarifa | `"0.00"` | — |
| FERTILIZACION `POR_PALMA` sin rango en `precio_abono` que cubra los gramos | `null` — limbo | `SIN_RANGO_ABONO` |
| Empleado `FIJO`, cualquier labor | `"0.00"` — gana sobre todo lo anterior | — |

🆕 **Piso del jornal mínimo (2026-12-30).** Un día de trabajo en la finca, en sanidad o en "otros" nunca vale cero para un colaborador propio de PRODUCCION. Antes el piso cubría solo FINCA; SANIDAD, OTROS y las custom de palma quedaban en `"0.00"` o `null` hasta que alguien les ponía precio. Ahora:

- Aplica a toda labor de FINCA, a las fijas SANIDAD y OTROS y a las custom de palma (las tabs "Sanidad" y "Otros" del wizard), pague la labor `POR_PALMA` o `JORNAL_FIJO`. Incluye el caso del trabajo (sublabor) creado desde el wizard: sin precio propio y con la labor sin precio, cae al mínimo.
- **Se fija al guardar el jornal**, no al liquidar: queda en `valor_total` y la nómina lo suma tal cual.
- En `POR_PALMA` es un valor **plano**: no se multiplica por `cantidad_palmas` (que sigue siendo obligatoria) ni se divide entre los miembros del grupo, y el jornal vuelve con `tipo_pago: "JORNAL_FIJO"`.
- El mínimo es el del **año de la planilla** — viene en `data.jornal_minimo` del `wizard-init`.
- Con precio configurado, por bajo que sea, manda el precio.
- PLATEO, PODA y FERTILIZACION no cambian.

🆕 **Aviso `COLABORADOR_CON_AUSENCIA_ESE_DIA` (2026-12-01).** Va en el mismo `advertencias[]` y tampoco bloquea. Sale cuando el colaborador al que se le registra trabajo tiene **ese mismo día una ausencia de día completo no rechazada**, venga de donde venga (otra planilla, esta, Novedades o una importación). El caso típico desde que hay una planilla por predio: la Finca A registró faltantes antes de que la Finca B digitara su planilla, y ahora B registra el jornal. El trabajo **se guarda** y la ausencia **no se toca**: alguien debe anularla en Novedades si no corresponde.

```json
{
  "codigo": "COLABORADOR_CON_AUSENCIA_ESE_DIA",
  "mensaje": "Pedro Pérez tiene una ausencia el 2026-12-01 (Ausencia injustificada, registrada en la planilla de La Esperanza). El trabajo quedó guardado; si la ausencia no corresponde, anúlela en Novedades antes de liquidar la nómina.",
  "detalle": {
    "fecha": "2026-12-01",
    "colaboradores": [
      { "empleado_id": 7, "nombre_completo": "Pedro Pérez",
        "ausencia": { "id": 91, "tipo": "AUSENCIA_INJUSTIFICADA", "motivo": "Ausencia injustificada", "estado": "PENDIENTE",
                      "es_remunerada": false, "fecha_inicio": "2026-12-01", "fecha_fin": "2026-12-01", "origen": "PLANILLA",
                      "operacion_id": 801, "de_esta_planilla": false, "predio": { "id": 1, "nombre": "La Esperanza" },
                      "enlaces": { "detalle": "novedades/ausencias/91" } } }
    ]
  }
}
```

- **Una sola advertencia por petición**, con todos los afectados en `detalle.colaboradores[]` (una entrada por colaborador, con su primera ausencia). Con varios, el `mensaje` dice "N colaboradores tienen una ausencia registrada el …".
- Lo devuelven: `POST`/`PUT` de jornales, `POST`/`PUT` de grupos de jornales (🆕 estos dos endpoints no traían `advertencias[]`; ahora sí, `[]` si no hay nada), `POST …/jornales/bulk`, `PUT …/jornales/bulk`, `POST`/`PUT` de cosechas (por los miembros propios de la cuadrilla) y `POST …/cosechas/bulk`.
- Solo colaboradores propios: un operario de tercero no tiene ausencias.
- Las parciales (con horario) y las vacaciones no lo disparan.
- **Por qué importa:** una ausencia **no remunerada** no se compensa con el jornal del mismo día. Al colaborador FIJO la nómina le descuenta el día del /30 aunque tenga jornal, y a FIJO y PRODUCCION les puede costar el dominical de esa semana. Una **remunerada** con trabajo el mismo día se liquida como día trabajado y la nómina lo avisa aparte (`AUSENCIA_REMUNERADA_CON_TRABAJO_REGISTRADO`).

**Campo `advertencias` en la respuesta:**

`POST`/`PUT` de jornales y cosechas (incluidos los `bulk`) devuelven un array `advertencias` junto a `data`. Son **avisos, no errores** — la fila ya quedó guardada. En los endpoints bulk vienen consolidadas por código (una por tipo de problema, no una por ítem).

```json
{
  "message": "Jornal creado correctamente",
  "data": { "id": 42, "valor_total": "58363.50", ... },
  "advertencias": [
    { "codigo": "JORNAL_MINIMO_APLICADO", "mensaje": "La labor 'Guadañada' no tiene tarifa configurada. Se liquidó al jornal mínimo del tenant." }
  ]
}
```

El frontend debe mostrarlas como banner informativo (ámbar), nunca como modal de error bloqueante.

**Selector de persona — `empleado_id` vs `operario_id` (XOR):**

Desde la lista combinada `parametricas.colaboradores` + `parametricas.operarios` del wizard, el usuario elige una persona. El frontend envía **exactamente uno** de los dos campos:

```json
{ "empleado_id": 10,  "labor_id": 13, ... }   ← colaborador propio
{ "operario_id": 5,   "labor_id": 13, ... }   ← operario de tercero
```

Si se envían ambos o ninguno → `422` con error en `empleado_id`. El `tercero_id` se inyecta automáticamente por el backend a partir del `operario_id` — **no lo envíes**.

**Crear:** `POST /operaciones/{id}/jornales`

**Payload base (común a todos):**
```json
{
  "empleado_id": 10,
  "labor_id": 13,
  "lote_id": 1,
  "sublote_id": 3,
  "observacion": null
}
```

`labor_id` viene de `GET /labores/select?categoria=PALMA` (ver §8). El frontend usa los campos `tipo`, `tipo_pago` y `requiere_cosecha_workflow` que vienen en el payload del select para decidir qué inputs mostrar:

- `requiere_cosecha_workflow: true` (solo COSECHA) → no usar este endpoint; redirigir al flujo `/operaciones/{id}/cosechas`.
- `tipo_pago: "POR_PALMA"` → mostrar input `cantidad_palmas` (requerido). Para FERTILIZACION agregar también `insumo_id` + `gramos_por_palma`.
- `tipo_pago: "JORNAL_FIJO"` → ocultar `cantidad_palmas`. Mostrar `descripcion` (requerida para SANIDAD), `nombre_trabajo` opcional.

> **Tip de UI — autofill de palmas:** al seleccionar `sublote_id` en el dropdown, pre-rellenar el input "Número de Palmas" con `sublote.cantidad_palmas`. Ese campo viene en el payload de `GET /operaciones/sublotes/select` (`{id, nombre, lote_id, cantidad_palmas}`). El input sigue siendo **editable** — el operador puede ajustarlo a la baja si solo trabajó una franja parcial del sublote. Al cambiar el "Lote" (que limpia el "Sublote"), también se debe limpiar "Número de Palmas". Aplica a cualquier labor con `tipo_pago = POR_PALMA`.

#### PLATEO / PODA
```json
{
  "empleado_id": 10,
  "labor_id": 13,
  "lote_id": 1,
  "sublote_id": 3,
  "cantidad_palmas": 200
}
```
- Si `labor.tipo_pago = POR_PALMA` (default): `cantidad_palmas` es requerido. `valor_total = cantidad_palmas × labor.precio_palma`.
- Si `labor.tipo_pago = JORNAL_FIJO`: `cantidad_palmas` es **opcional** (tracking agronómico). `valor_total = labor.precio_palma` (plano, sin multiplicar).

#### FERTILIZACION

**Si `labor.tipo_pago = POR_PALMA` (default):**
```json
{
  "empleado_id": 12,
  "labor_id": 15,
  "lote_id": 2,
  "sublote_id": null,
  "cantidad_palmas": 300,
  "insumo_id": 5,
  "gramos_por_palma": 200
}
```
- `cantidad_palmas`, `insumo_id`, `gramos_por_palma` son requeridos.
- El precio se busca **server-side** en `precio_abono` por rango que contenga `gramos_por_palma` (no hay endpoint expuesto para `precio_abono` — el frontend nunca consulta los rangos).
- Si no hay rango configurado para esos gramos devuelve **422 `CALC_ERROR`**.

**Si `labor.tipo_pago = JORNAL_FIJO`:**
```json
{
  "empleado_id": 12,
  "labor_id": 15,
  "lote_id": 2,
  "insumo_id": 5,
  "gramos_por_palma": 200
}
```
- `cantidad_palmas`, `insumo_id` y `gramos_por_palma` quedan **opcionales** (tracking agronómico — útil para reportes aunque el pago sea plano).
- `valor_total = labor.precio_palma` (plano).

> **Crear fertilizante "on-the-fly" (opción "Otro" del dropdown):** cuando el operador elige **"Otro"** en el dropdown "Tipo de Fertilizante", el front muestra un input de texto y al guardar dispara `POST /operaciones/insumos` con `{ "nombre": "..." }`. La respuesta `201` trae `{id, nombre, unidad_medida}` (con `unidad_medida = "GRAMOS"` por default — el admin puede ajustarla luego desde el módulo de configuración). El front usa el `id` recién creado como `insumo_id` en el siguiente `POST /operaciones/{id}/jornales`. Si el nombre ya existe en el tenant, la respuesta es **409 `INSUMO_DUPLICADO`** y el front debe pedir al usuario que lo seleccione del dropdown.
>
> ```bash
> curl -X POST "$BASE/operaciones/insumos" "${H[@]}" -d '{"nombre": "Urea 46%"}'
> # → 201 { "data": { "id": 8, "nombre": "Urea 46%", "unidad_medida": "GRAMOS" } }
> ```
>
> Permisos del endpoint: `operaciones.crear` u `operaciones.editar` (igual que el resto de selects auxiliares del wizard). El `POST /insumos` admin sigue siendo otro endpoint separado bajo `configuracion.editar`, que requiere también `unidad_medida`.

#### SANIDAD

El comportamiento depende del `tipo_pago` configurado por el admin para la labor SANIDAD (ver `GET /labores/select?categoria=PALMA`).

**Si `labor.tipo_pago = JORNAL_FIJO` (default):**
```json
{
  "empleado_id": 13,
  "labor_id": 17,
  "lote_id": 1,
  "sublote_id": 3,
  "descripcion": "Aplicación preventiva de fungicida foliar"
}
```
- `descripcion` obligatoria.
- `cantidad_palmas` NO se envía.
- `valor_total = labor.precio_palma` (valor plano). Si es `null`, se guarda como `"0.00"` — SANIDAD es una labor de palma y puede ser no remunerada. Ver la tabla de precios faltantes más arriba.

**Si `labor.tipo_pago = POR_PALMA`:**
```json
{
  "empleado_id": 13,
  "labor_id": 17,
  "lote_id": 1,
  "sublote_id": 3,
  "cantidad_palmas": 150,
  "descripcion": "Control preventivo Ganoderma"
}
```
- `cantidad_palmas` requerida.
- `descripcion` obligatoria.
- `valor_total = labor.precio_palma × cantidad_palmas`.

#### Labores Custom de Palma (lo que antes era "OTROS")

El admin crea labores personalizadas de palma desde Configuración (`POST /labores` con `categoria: "PALMA"`, `tipo_pago: ...`). En el wizard aparecen en el mismo dropdown `/labores/select?categoria=PALMA`, identificadas por `tipo: null` y `es_sistema: false`.

**Si la labor custom es `tipo_pago = POR_PALMA`:**
```json
{
  "empleado_id": 14,
  "labor_id": 32,
  "lote_id": 1,
  "sublote_id": 3,
  "cantidad_palmas": 100
}
```
- `cantidad_palmas` requerida.
- `valor_total = cantidad_palmas × labor.precio_palma`.

**Si la labor custom es `tipo_pago = JORNAL_FIJO`:**
```json
{
  "empleado_id": 14,
  "labor_id": 32,
  "lote_id": 1,
  "sublote_id": 3,
  "descripcion": "Pintura anticorrosiva en portería norte",
  "nombre_trabajo": "Pintura de postes"
}
```
- `cantidad_palmas` no se envía.
- `descripcion` y `nombre_trabajo` opcionales (útiles para detallar el trabajo).
- `valor_total = labor.precio_palma` (plano). **Si `precio_palma` es `null`, el backend guarda con `valor_total = "0.00"` — la labor se registra igualmente** (puede ser una labor no remunerada). El frontend no debe bloquear el POST por este motivo.

> **Migración del modo legacy:** los jornales viejos con `tipo='OTROS'` y sin `labor_palma_id` fueron re-apuntados automáticamente a una labor custom "Otros (legacy)" con `estado=false` por tenant. Aparecen en reportes históricos pero no en dropdowns nuevos.

**Respuesta 201:**
```json
{
  "message": "Jornal creado correctamente",
  "data": {
    "id": 201,
    "operacion_id": 12,
    "empleado_id": 10,
    "categoria": "PALMA",
    "tipo": "PLATEO",
    "labor_id": 13,
    "lote_id": 1,
    "sublote_id": 3,
    "cantidad_palmas": 200,
    "valor_unitario": "50.00",
    "valor_total": "10000.00",
    "estado": true,
    "empleado": { "id": 10, "primer_nombre": "...", "primer_apellido": "..." },
    "labor":    { "id": 13, "nombre": "Plateo", "categoria": "PALMA", "tipo": "PLATEO", "tipo_pago": "POR_PALMA", "precio_palma": "50.00" },
    "lote":     { "id": 1, "nombre": "Lote 1" },
    "sublote":  { "id": 3, "nombre": "Lote 1.1" }
  }
}
```

**Editar (individual):** `PUT /jornales/{id}` — mismo payload que store. El backend recalcula `valor_unitario`/`valor_total`.

**Editar múltiples (bulk):** `PUT /operaciones/{id}/jornales/bulk-update` — actualiza N jornales en una sola transacción. Recomendado para el wizard de edición. Ver **§3.2.2**.

**Eliminar:** `DELETE /jornales/{id}` — bloquea con 409 si la operación está APROBADA.

**Intento de registrar COSECHA vía este endpoint:** si `labor_id` apunta a la labor fija COSECHA, responde **422 `CALC_ERROR`** con mensaje "La labor COSECHA se registra vía POST /operaciones/{id}/cosechas, no como jornal."

---

### 3.2.1 Grupo de N Colaboradores (`jornal-grupos`)

Cuando **varios colaboradores realizan la misma labor juntos** (mismo lote, misma cantidad de palmas compartida), se usa el endpoint de grupos. El backend crea un registro maestro `jornal_grupos` y un `jornal` individual por cada miembro, con el `valor_total` ya calculado y dividido.

**Crear:** `POST /operaciones/{id}/jornal-grupos`

**Payload:**
```json
{
  "labor_id": 13,
  "lote_id": 1,
  "sublote_id": 3,
  "cantidad_palmas": 300,
  "observacion": null,
  "miembros": [
    { "empleado_id": 10 },
    { "empleado_id": 11 },
    { "operario_id": 5  }
  ]
}
```

- `miembros` requerido, mínimo 1, máximo 50.
- XOR `empleado_id` / `operario_id` por cada ítem de `miembros`.
- Los campos del grupo (labor, lote, cantidad_palmas, etc.) siguen las mismas reglas que el jornal individual — ver §3.2.
- El backend resuelve la `modalidad_pago` de cada empleado automáticamente.

**Cómo se distribuye el valor (ejemplo):**
```
Labor PLATEO, POR_PALMA, precio = $5.000/palma, 300 palmas
valor_grupo = 300 × 5.000 = $1.500.000

Empleado 10 (PRODUCCION) → valor_total = 1.500.000 / 3 = $500.000
Empleado 11 (FIJO)       → valor_total = 0.00
Operario 5  (tercero)    → valor_total = 1.500.000 / 3 = $500.000
```
> N (divisor) = total de miembros del grupo, independientemente de cuántos sean FIJO.

**JORNAL_FIJO con grupo — NO divide:**
```
Labor SANIDAD, JORNAL_FIJO, precio = $80.000/jornal
Empleado 10 (PRODUCCION) → valor_total = $80.000 (completo)
Empleado 11 (PRODUCCION) → valor_total = $80.000 (completo)
```

**Respuesta 201:**
```json
{
  "message": "Grupo de jornales creado correctamente",
  "data": {
    "id": 15,
    "operacion_id": 12,
    "labor_id": 13,
    "cantidad_palmas": 300,
    "valor_grupo": "1500000.00",
    "valor_unitario": "5000.00",
    "labor": { "id": 13, "nombre": "Plateo", "tipo_pago": "POR_PALMA" },
    "jornales": [
      {
        "id": 201, "empleado_id": 10, "valor_total": "500000.00",
        "empleado": { "id": 10, "primer_nombre": "Juan", "primer_apellido": "Pérez", "modalidad_pago": "PRODUCCION" }
      },
      {
        "id": 202, "empleado_id": 11, "valor_total": "0.00",
        "empleado": { "id": 11, "primer_nombre": "Ana", "primer_apellido": "López", "modalidad_pago": "FIJO" }
      },
      {
        "id": 203, "operario_id": 5, "valor_total": "500000.00",
        "operario": { "id": 5, "nombres": "Carlos", "apellidos": "Ruiz" }
      }
    ]
  }
}
```

**Ver grupo:** `GET /jornal-grupos/{id}` — devuelve el grupo con sus jornales miembro cargados.

**Editar grupo:** `PUT /jornal-grupos/{id}` — mismo payload que el `POST`. Sincroniza miembros: agrega nuevos, elimina los que no aparecen, recalcula `valor_total` de todos con el nuevo N.

**Eliminar grupo:** `DELETE /jornal-grupos/{id}` — elimina el registro maestro **y todos sus jornales miembro** en cascada. Bloquea con 409 `OPERACION_APROBADA` si la planilla está aprobada.

| Método | Endpoint | Permiso |
|---|---|---|
| `POST` | `/operaciones/{id}/jornal-grupos` | `operaciones.crear` |
| `GET` | `/jornal-grupos/{id}` | `operaciones.ver` |
| `PUT` | `/jornal-grupos/{id}` | `operaciones.editar` |
| `DELETE` | `/jornal-grupos/{id}` | `operaciones.eliminar` |

---

### 3.2.2 Actualización masiva de jornales existentes (bulk-update)

> **Contexto de rendimiento:** al editar una planilla, el wizard enviaba un `PUT /jornales/{id}` por **cada jornal existente**, independientemente de si cambió o no (40 jornales = 40 peticiones). Este endpoint lo resuelve: envía todos los jornales modificados en **una sola transacción HTTP**.
>
> Implementar también **dirty tracking** en el frontend para enviar solo los que realmente cambiaron. Ver [FRONTEND_FIX_JORNALES_DIRTY_TRACKING.md](./FRONTEND_FIX_JORNALES_DIRTY_TRACKING.md).

`PUT /operaciones/{id}/jornales/bulk-update`

**Permiso:** `operaciones.editar`

**Request body:**
```json
{
  "items": [
    {
      "id": 346,
      "labor_id": 12,
      "empleado_id": 5,
      "lote_id": 3,
      "cantidad_palmas": 120
    },
    {
      "id": 358,
      "labor_id": 9,
      "operario_id": 3,
      "cantidad_palmas": 85
    }
  ]
}
```

Reglas:
- `items` requerido, array de 1 a 200 elementos.
- `items.*.id` debe pertenecer a la operación indicada en la URL — si no, responde 422.
- Cada item sigue las mismas reglas de XOR `empleado_id`/`operario_id` que el endpoint individual.
- El backend recalcula `valor_unitario`, `precio_insumo_snapshot` y `valor_total` para cada item.
- Toda la operación ocurre en una **única transacción**: si falla un item, se revierten todos.
- Si la planilla está APROBADA: 409 `OPERACION_APROBADA`.

**Respuesta 200:**
```json
{
  "data": [
    {
      "id": 346,
      "labor_id": 12,
      "empleado_id": 5,
      "valor_unitario": "4500.00",
      "valor_total": "540000.00",
      "empleado": { "id": 5, "primer_nombre": "Juan", "primer_apellido": "Pérez" },
      "labor": { "id": 12, "nombre": "Plateo", "categoria": "PALMA", "tipo": "PLATEO", "tipo_pago": "POR_PALMA", "precio_palma": "4500.00" }
    }
  ]
}
```

**Errores posibles:**

| HTTP | `code` | Causa |
|---|---|---|
| 409 | `OPERACION_APROBADA` | Planilla ya aprobada |
| 422 | `CALC_ERROR` | Validación o cálculo fallido (ej: jornal no pertenece a la planilla) |
| 422 | — | Validación de campos (Laravel) |

---

### 3.3 Labores de Finca (Paso 3)

Corresponde al Paso 3 del wizard ("Labores de Finca" — reparaciones, mantenimiento, pintura, transporte interno, etc.). Usa el **mismo endpoint unificado** de jornales: el cliente solo envía `labor_id` (la labor del catálogo) y el backend deriva `categoria=FINCA` automáticamente.

**Crear:** `POST /operaciones/{id}/jornales`

```json
{
  "labor_id": 7,
  "empleado_id": 10,
  "ubicacion": "Portería norte",
  "observacion": null
}
```

Reglas:
- `labor_id` es **obligatorio** (viene de `GET /labores/select?categoria=FINCA`).
- `empleado_id` viene de `GET /colaboradores/select`.
- `ubicacion` (texto libre, máx. 255) corresponde al campo UI "Lugar".
- **Prohibidos** cuando `labor.categoria=FINCA`: `cantidad_palmas`, `insumo_id`, `gramos_por_palma`, `descripcion` (validación 422 si llegan).
- `lote_id` / `sublote_id` opcionales (no aplican a la mayoría de labores de finca, pero se aceptan si el operador quiere geolocalizar).

#### 3.3.1 Crear labor de finca on-the-fly

`POST /operaciones/labores-finca`

Cuando el operador elige **"Otro"** en el dropdown de Labor (Paso 3) y escribe un nombre libre, el front llama a este endpoint **antes del bulk de jornales** para crear la labor en el catálogo y obtener su `id`. Mismo patrón que `POST /operaciones/insumos` para fertilizantes.

**Permiso:** `operaciones.crear` u `operaciones.editar`.

**Request:**
```json
{ "nombre": "Pintura de galpón" }
```

Reglas:
- `nombre` obligatorio, string, máx. 100 caracteres.
- El backend fuerza `categoria=FINCA`, `tipo_pago=JORNAL_FIJO`, `tipo=null`, `es_sistema=false` — no se envían.
- El `precio_palma` queda `null`; el admin puede ajustarlo después desde Configuración → Labores. **Mientras esté en `null` la labor no vale cero:** cada jornal de un colaborador propio se guarda con el jornal mínimo del año de la planilla (`data.jornal_minimo` del `wizard-init`). No se copia el mínimo a `precio_palma` a propósito: quedaría congelado y el año siguiente la labor pagaría por debajo del mínimo nuevo.

**Respuesta 201:**
```json
{
  "message": "Labor de finca creada correctamente",
  "data": {
    "id": 42,
    "nombre": "Pintura de galpón",
    "categoria": "FINCA",
    "tipo": null,
    "tipo_pago": "JORNAL_FIJO",
    "precio_palma": null,
    "es_sistema": false
  }
}
```

**Respuesta 409 `LABOR_FINCA_DUPLICADA`** — ya existe una labor de finca con ese nombre en el tenant:
```json
{
  "message": "Ya existe una labor de finca con ese nombre",
  "code": "LABOR_FINCA_DUPLICADA",
  "data": {
    "id": 42,
    "nombre": "Pintura de galpón",
    "categoria": "FINCA",
    "tipo": null,
    "tipo_pago": "JORNAL_FIJO",
    "precio_palma": "45000.00",
    "es_sistema": false
  }
}
```
El front usa `data.id` del 409 directamente — no hay que crear duplicado.

**Flujo completo (wizard):**
```
1. Usuario selecciona "Otro" → escribe "Pintura de galpón"
2. Al guardar: POST /operaciones/labores-finca  { nombre: "Pintura de galpón" }
   → 201 { data.id: 42 }   ←  agrega 42 al mapa local nombre→id
   → 409 LABOR_FINCA_DUPLICADA { data.id: 42 }  ← mismo resultado
3. POST /operaciones/{op}/jornales/bulk  { labor_id: 42, empleado_id: ..., ubicacion: ... }
```

**Ejemplo cURL:**
```bash
curl -X POST "$BASE/operaciones/labores-finca" "${H[@]}" \
  -d '{"nombre":"Pintura de galpón"}'
# 201 → usar data.id como labor_id en el siguiente jornal
# 409 LABOR_FINCA_DUPLICADA → usar data.id igualmente
```

> **Nota:** este endpoint NO reemplaza `POST /labores` (módulo de Configuración). La diferencia: este endpoint solo acepta `nombre` y es accesible con permiso de operaciones; `POST /labores` requiere `configuracion.editar` y permite definir `precio_palma` desde el inicio.

Cálculo (centralizado en `JornalCalculationService::calcular()`):
- Las labores de FINCA siempre tienen `tipo_pago=JORNAL_FIJO` (forzado por el modelo).
- `valor_unitario = valor_total` = tarifa de la labor.
- Si `precio_palma` no está configurado (o es `0`), el backend **no bloquea el registro**:
  - **Colaborador propio** → se liquida al **jornal mínimo** (salario mínimo del año de la planilla / `dias_mes_comercial`) y la respuesta trae `JORNAL_MINIMO_APLICADO`. Un día de trabajo en la finca nunca vale cero. Desde el 2026-12-30 la misma regla cubre SANIDAD, OTROS y las custom de palma (§3.2).
  - **Operario de tercero** → `"0.00"` con advertencia `SIN_TARIFA_TERCERO`. Con un contratista manda la tarifa pactada en `tercero_labor_precios`; el piso legal es una figura laboral que no le aplica.
  - **Empleado `FIJO`** → `"0.00"`, gana sobre el piso: ya cobra por `salario_base`.
- El piso solo cubre el hueco de configuración: si la labor tiene tarifa, se usa la tarifa aunque sea menor al mínimo. La garantía SMLV del período la sigue aplicando la nómina al cerrar (CST Art. 145-146).

**Respuesta 201:**
```json
{
  "message": "Jornal creado correctamente",
  "data": {
    "id": 342,
    "operacion_id": 12,
    "empleado_id": 10,
    "categoria": "FINCA",
    "tipo": null,
    "labor_id": 7,
    "ubicacion": "Portería norte",
    "valor_unitario": "50000.00",
    "valor_total": "50000.00",
    "estado": true,
    "empleado": { "id": 10, "primer_nombre": "...", "primer_apellido": "..." },
    "labor":    { "id": 7, "nombre": "Reparación portón", "categoria": "FINCA", "tipo": null, "tipo_pago": "JORNAL_FIJO", "precio_palma": "50000.00" }
  }
}
```

**Editar (individual):** `PUT /jornales/{id}` — mismo payload. Si cambia `labor_id`, el backend recalcula `valor_total` con el `precio_palma` de la nueva labor. Para editar múltiples a la vez: `PUT /operaciones/{id}/jornales/bulk-update` (ver **§3.2.2**).

**Eliminar:** `DELETE /jornales/{id}` — bloquea con 409 `OPERACION_APROBADA` si la planilla ya fue aprobada.

**Mapeo UI ↔ API (ver tarjeta del wizard "Labores de Finca"):**

| Campo UI | Origen | Campo en el jornal |
|---|---|---|
| Nombre (colaborador) | `GET /colaboradores/select` | `empleado_id` |
| Labor | `GET /labores/select?categoria=FINCA` | `labor_id` |
| Lugar | input texto libre | `ubicacion` |
| Total | front lo precalcula con `precio_palma` del select — 🆕 y con `data.jornal_minimo.valor` si `precio_palma` es `null` o `0` y la persona es un colaborador propio de PRODUCCION —; el backend lo confirma en la respuesta | `valor_total` |

---

## 4. Paso 4 — Horas Extras

El wizard registra horas extras del día con una UI de 4 campos: tipo de hora, número de horas, colaborador y observación. Los 7 tipos legales colombianos vienen precargados en el catálogo paramétrico `tipos_hora_extra` (ver [API_HORAS_EXTRA.md §1](./API_HORAS_EXTRA.md)).

> **Carga inicial (modo edición):** las tarjetas de horas extra ya registradas vienen en `planilla.horas_extra` dentro del bundle `GET /operaciones/{id}/wizard-init`. **No existe `GET /operaciones/{id}/horas-extra`** — no hacer esa petición (responde 405). El array de tarjetas está disponible en el objeto `planilla` del bundle.

### 4.1 Crear hora extra

`POST /operaciones/{id}/horas-extra`

**Request (payload del wizard):**
```json
{
  "empleado_id": 10,
  "tipo_hora_extra_id": 1,
  "cantidad_horas": 2,
  "observacion": "Cierre de lote tras lluvia"
}
```

Reglas:
- `empleado_id`, `tipo_hora_extra_id`, `cantidad_horas` son obligatorios.
- `cantidad_horas` rango 0.25–12.
- `tipo_hora_extra_id` viene de `GET /tipos-hora-extra/select`.
- El backend **snapshottea** `codigo`, `porcentaje_recargo`, `paga_hora_completa` del tipo al crear; cambios posteriores al tipo paramétrico no afectan registros históricos.
- `valor_hora_base` (snapshot al crear) `= max(empleado.salario_base, SMLV) / tenant_config.divisor_jornada_mensual` (**210 por default**, configurable por tenant a 240 — ver [API_PARAMETRICAS.md §8](./API_PARAMETRICAS.md)). Es un placeholder; al liquidar la nómina, **PRODUCCION** recalcula con `(jornales+cosecha del período) / divisor` — ver [API_HORAS_EXTRA.md §2.3](./API_HORAS_EXTRA.md). Si empleado y tenant no tienen salario configurado → 422 `CALC_ERROR`.
- `valor_calculado = cantidad_horas × valor_hora_base × (1 + porcentaje_recargo/100)` si `paga_hora_completa=true`; si es `false` (RN, RND) solo se paga el recargo: `cantidad_horas × valor_hora_base × (porcentaje_recargo/100)`.
- Estado inicial: `PENDIENTE`.

**Respuesta 201:**
```json
{
  "message": "Hora extra registrada correctamente",
  "data": {
    "id": 77,
    "operacion_id": 12,
    "empleado_id": 10,
    "tipo_hora_extra_id": 1,
    "codigo": "HED",
    "porcentaje_recargo": "25.00",
    "paga_hora_completa": true,
    "cantidad_horas": "2.00",
    "valor_hora_base": "6250.00",
    "valor_calculado": "15625.00",
    "estado": "PENDIENTE",
    "empleado": { "id": 10, "primer_nombre": "…", "primer_apellido": "…" },
    "tipoHoraExtra": { "id": 1, "codigo": "HED", "nombre": "Hora Extra Diurna (6am-9pm)", "porcentaje_recargo": "25.00" }
  }
}
```

### 4.2 Editar hora extra

`PUT /horas-extra/{id}` — campos opcionales (`sometimes`). Si cambia `empleado_id`, `tipo_hora_extra_id` o `cantidad_horas`, el backend re-snapshotea y recalcula `valor_calculado`.

- 409 `OPERACION_APROBADA` si la planilla está APROBADA.
- 409 `HORA_EXTRA_LIQUIDADA` si el registro ya fue liquidado en nómina.

### 4.3 Eliminar hora extra

`DELETE /horas-extra/{id}` — falla con 409 si la planilla está APROBADA o si la hora extra está LIQUIDADA.

### 4.4 Aprobar / Rechazar

> **Aprobación automática:** al hacer `POST /operaciones/{id}/aprobar`, todas las horas extra en `PENDIENTE` de esa planilla se aprueban en cascada. Los endpoints individuales aquí descritos sirven para aprobar **antes** del cierre de la planilla, o para reaprobar manualmente registros que quedaron en `RECHAZADA`.

Endpoints administrativos que funcionan **incluso con la planilla APROBADA** (flujo de decisión independiente del cierre de planilla).

`POST /horas-extra/{id}/aprobar` — sin body. Pasa de `PENDIENTE` → `APROBADA`. Graba `aprobado_por` y `aprobado_at`.

`POST /horas-extra/{id}/rechazar`
```json
{ "motivo_rechazo": "No fue autorizada previamente por el supervisor" }
```
Pasa de `PENDIENTE` → `RECHAZADA`. `motivo_rechazo` requerido (máx. 500 chars).

Ambos devuelven 409 `HORA_EXTRA_ESTADO_INVALIDO` si no están en `PENDIENTE`.

### 4.5 Mapeo UI ↔ API (tarjeta del wizard "Horas Extras")

| Campo UI | Origen | Campo en el registro |
|---|---|---|
| Tipo de Hora | `GET /tipos-hora-extra/select` | `tipo_hora_extra_id` |
| Número de Horas | input numeric | `cantidad_horas` |
| Colaborador | `GET /colaboradores/select` | `empleado_id` |
| Observación | input texto libre | `observacion` |

La documentación completa del módulo (catálogo, máquina de estados, integración con nómina, fórmulas legales) está en [API_HORAS_EXTRA.md](./API_HORAS_EXTRA.md).

---

## 5. Paso 5 — Finalización (con Ausencias integradas)

El Paso 5 del wizard combina la gestión de ausencias del día con el botón de cierre de planilla. El sub-panel de Ausencias usa los mismos endpoints documentados abajo.

### 5.1 Crear ausencia

`POST /operaciones/{id}/ausencias`

**Request (payload del wizard):**
```json
{
  "empleado_id": 10,
  "motivo_ausencia_id": 3,
  "motivo": "Reportó gripa fuerte. Enviará incapacidad mañana."
}
```

Reglas:
- `empleado_id` obligatorio. Viene de `GET /colaboradores/select`.
- `motivo_ausencia_id` obligatorio. Viene de `GET /motivos-ausencia/select`. Debe ser del tenant y estar activo (422 `MOTIVO_INACTIVO`).
- `motivo` (texto libre) se mapea a la columna `motivo` — equivalente a "observación" en la UI.
- `fecha_inicio` **no se envía**: el backend la sincroniza con `operacion.fecha` automáticamente.
- `fecha_fin` opcional (`AAAA-MM-DD`, default = `fecha_inicio`). 🆕 **El wizard debe exponerlo como "Hasta"**: sin él, una incapacidad de 10 días queda de un día y las planillas siguientes la ven como falta. `fecha_fin < operacion.fecha` → 422 `RANGO_INVALIDO`.
- 🆕 `hora_inicio` / `hora_fin` (`HH:MM`, las dos o ninguna) — "Horario": novedad **parcial** de un solo día, informativa (`dias_calendario = 0`, no cuenta como día de ausencia). 422 `HORARIO_INVALIDO`.
- Campos avanzados opcionales: `entidad`, `numero_radicado`, `porcentaje_pago`.
- Estado inicial: `PENDIENTE` (la cascada de `POST /aprobar` la aprueba).
- 🆕 **Solape (PR-N2):** si el colaborador ya tiene una novedad de día completo no rechazada que cubra alguna fecha del rango —de esta planilla, de otra o del módulo Novedades— responde 422 `NOVEDAD_SOLAPADA` con `novedad{}`. Antes se creaban las dos. Mostrar `novedad` en el mensaje.
- 🆕 El vínculo (`COLABORADOR_SIN_CONTRATO_VIGENTE`) se exige en **todo el rango**, no solo el día de la planilla.
- **Snapshot automático desde el motivo**: `tipo` (= `motivo.tipo_base`), `es_remunerada`, `afecta_nomina`, `porcentaje_pago` (= `motivo.porcentaje_pago_default`) y los flags `afecta_*` se copian a la ausencia al crear. Si luego se edita el motivo del catálogo, las ausencias ya creadas **no cambian**.
- La respuesta 201 trae además `advertencias[]` (`SOPORTE_REQUERIDO`, `DIAS_EN_NOMINA_CERRADA`). Detalle completo en [API_NOVEDADES.md](./API_NOVEDADES.md).

**Respuesta 201:**
```json
{
  "message": "Ausencia registrada correctamente",
  "data": {
    "id": 77,
    "operacion_id": 12,
    "empleado_id": 10,
    "motivo_ausencia_id": 3,
    "tipo": "INCAPACIDAD_EPS",
    "fecha_inicio": "2026-04-17",
    "fecha_fin": "2026-04-17",
    "dias_calendario": 1,
    "es_remunerada": true,
    "afecta_nomina": true,
    "porcentaje_pago": "66.67",
    "estado": "PENDIENTE",
    "motivo": "Reportó gripa fuerte. Enviará incapacidad mañana.",
    "documento_soporte": null,
    "empleado":         { "id": 10, "primer_nombre": "...", "primer_apellido": "..." },
    "motivo_ausencia":  { "id": 3,  "nombre": "Incapacidad EPS - General", "tipo_base": "INCAPACIDAD_EPS" }
  }
}
```

### 5.2 Editar ausencia

`PUT /ausencias/{id}` (= `PUT /novedades/ausencias/{id}`; desde PR-N2 lo atiende el controller de Novedades)

Acepta `sometimes`: `empleado_id`, `motivo_ausencia_id`, `fecha_inicio`, `fecha_fin`, `hora_inicio`, `hora_fin`, `entidad`, `numero_radicado`, `porcentaje_pago`, `motivo` (u `observacion`), `documento`. **La planilla aprobada ya no bloquea**: lo que congela es el estado (PENDIENTE todo; APROBADA/LIQUIDADA solo fechas, entidad, radicado, observación y soporte; RECHAZADA nada) y la nómina CERRADA (ningún día agregado o quitado dentro de ella). Matriz y códigos (`NOVEDAD_CAMPO_NO_EDITABLE`, `NOVEDAD_EN_NOMINA_CERRADA`, `NOVEDAD_SOLAPADA`) en [API_NOVEDADES.md §4.3](./API_NOVEDADES.md). Respuesta `{message, data: <detalle>, advertencias[]}`.

### 5.3 Eliminar ausencia

`DELETE /ausencias/{id}` — 409 `AUSENCIA_LIQUIDADA` si está LIQUIDADA; 409 `NOVEDAD_EN_NOMINA_CERRADA` si está APROBADA con días en nómina cerrada. La planilla aprobada ya no bloquea. Elimina también el soporte.

### 5.4 Aprobar / Rechazar

> **Aprobación automática:** al hacer `POST /operaciones/{id}/aprobar`, todas las ausencias en `PENDIENTE` de esa planilla se aprueban en cascada. Los endpoints individuales aquí descritos sirven para aprobar **antes** del cierre de la planilla, o para reaprobar manualmente registros que quedaron en `RECHAZADA`.

Endpoints administrativos que funcionan **incluso con la planilla APROBADA** (flujo de decisión independiente del cierre de planilla).

`POST /ausencias/{id}/aprobar`

Sin body. Pasa de `PENDIENTE` → `APROBADA`. Graba `aprobado_por` y `aprobado_at`.

`POST /ausencias/{id}/rechazar`
```json
{
  "motivo_rechazo": "No llegó la incapacidad después de 5 días hábiles"
}
```
Pasa de `PENDIENTE` → `RECHAZADA`. `motivo_rechazo` requerido (máx. 500 chars).

Ambos devuelven 409 `AUSENCIA_ESTADO_INVALIDO` si la ausencia no está en `PENDIENTE`. Permiso: `configuracion.editar` o `novedades.aprobar`. Aprobar devuelve además `advertencias[]`.

### 5.5 Subir documento soporte

`POST /ausencias/{id}/documento` — multipart.

**Request (multipart form-data):**
```
documento: [PDF, JPG, PNG, WebP, DOC o DOCX, máx 10 MB]
```

Desde PR-N2 el archivo se guarda en el **expediente del colaborador** (`storage/app/tenants/{tenant_id}/empleados/{empleado_id}/documentos/{uuid}.{ext}`, categoría `PERMISOS_LICENCIAS`) y se enlaza por `empleado_documento_id`; `ausencia.documento_soporte` conserva la ruta. Si ya había un soporte previo, se reemplaza. **Permitido en cualquier estado**, también `LIQUIDADA` y con la planilla APROBADA: el PDF de la EPS llega días después. Descarga: `GET /novedades/ausencias/{id}/documento[?inline=1]`. 🆕 **PR-N8 (D8.2, 2026-10-12): sobre una ausencia PENDIENTE, subir el soporte la APRUEBA** si quien lo sube es super admin o tiene `novedades.aprobar` (`aprobado_por` = quien sube); con solo `novedades.editar` / `configuracion.editar` queda adjunto, sigue PENDIENTE y la respuesta trae `advertencias[]` con `SOPORTE_SIN_APROBAR`. Aplica también a una ausencia de una planilla en BORRADOR: la cascada de §7 ya no la encontrará (`aprobaciones_cascada.ausencias` baja). Respuesta `{message, data, advertencias[]}`.

### 5.6 Estados y transiciones

```
        ┌───────── aprobar ────────▶ APROBADA ──(al cerrar nómina)──▶ LIQUIDADA
PENDIENTE
        └───────── rechazar ───────▶ RECHAZADA
```

| Acción | PENDIENTE | APROBADA | RECHAZADA | LIQUIDADA |
|---|---|---|---|---|
| PUT: fechas, entidad, radicado, observación, documento | ✔ | ✔ (sin tocar días de nómina CERRADA) | ❌ | ✔ (ídem) |
| PUT: colaborador, motivo, horario, porcentaje | ✔ | ❌ | ❌ | ❌ |
| DELETE | ✔ | ✔ (sin días en nómina CERRADA) | ✔ | ❌ |
| Aprobar | ✔ | — | ❌ | — |
| Rechazar | ✔ | — | ❌ | — |
| Subir documento | ✔ 🆕 PENDIENTE → APROBADA si quien sube puede aprobar (PR-N8) | ✔ | ✔ | ✔ |

`operacion.estado = APROBADA` solo bloquea **crear** desde la planilla (`POST …/ausencias` y `/bulk`); `faltantes`, editar, eliminar, aprobar, rechazar y documento funcionan con la planilla cerrada (PR-N2, decisión 9 de [PLAN_NOVEDADES.md](./PLAN_NOVEDADES.md)). 🆕 **PR-N8:** una ausencia PENDIENTE de día completo que cruce una nómina **bloquea** liquidar a ese colaborador y cerrar la nómina (409 `NOVEDADES_PENDIENTES_EN_PERIODO` / `NOMINA_CON_NOVEDADES_PENDIENTES`, [API_NOMINA.md §5.1](./API_NOMINA.md)), salvo que su planilla siga en BORRADOR (ahí la decide la cascada).

### 5.7 Mapeo UI ↔ API (tarjeta del wizard "Ausencias")

| Campo UI | Origen | Campo en el jornal |
|---|---|---|
| Nombre (colaborador) | `GET /colaboradores/select` | `empleado_id` |
| Ausencia (motivo) | `GET /motivos-ausencia/select` | `motivo_ausencia_id` |
| 🆕 Hasta | date picker (default = fecha de la planilla) | `fecha_fin` |
| 🆕 Horario (desde / hasta) | time pickers opcionales | `hora_inicio`, `hora_fin` |
| Observación | input texto libre | `motivo` |

---

## 6. Resumen (panel derecho del wizard)

`GET /operaciones/{id}/resumen`

**Respuesta:**
```json
{
  "data": {
    "fecha": "2026-04-17",
    "elaborado_por": "Carlos Rodríguez",
    "hubo_lluvia": true,
    "cantidad_lluvia": "12.50",
    "inicio_labores": "06:00:00",
    "estado": "BORRADOR",
    "labores": {
      "cosecha": 3,
      "plateo": 2,
      "poda": 1,
      "fertilizacion": 0,
      "sanidad": 0,
      "otros": 0,
      "labores_finca": 0
    },
    "ausencias": {
      "pendientes": 2,
      "aprobadas": 1,
      "rechazadas": 0,
      "liquidadas": 0,
      "total": 3
    },
    "horas_extra": {
      "pendientes": 1,
      "aprobadas": 2,
      "rechazadas": 0,
      "liquidadas": 0,
      "total": 3,
      "horas_totales": "8.50",
      "valor_total": "75000.00"
    },
    "novedades_del_dia": {
      "total": 4,
      "pendientes": 1,
      "parciales": 1,
      "de_esta_planilla": 2,
      "de_otras_fuentes": 2
    }
  }
}
```

- 🆕 **`novedades_del_dia`** (PR-N3): lo que cubre la **fecha** de la planilla venga de donde venga (ausencias de cualquier origen, parciales y vacaciones vivas), para el panel derecho. `pendientes` = ítems en `PENDIENTE` (ausencias o solicitudes de vacaciones), `parciales` = con horario, `de_esta_planilla` = ausencias reportadas en esta planilla, `de_otras_fuentes` = el resto (Novedades, importación, otra planilla, vacaciones). El bloque `ausencias` de arriba sigue contando **solo** lo reportado en esta planilla.
- Se recomienda llamar este endpoint **después de cada POST/DELETE** de tarjeta para refrescar el panel derecho. Al **abrir** el wizard el resumen ya viene en el bundle (§1.1), no hay que pedirlo aparte.
- `labores_finca` representa la cantidad de Labores de Finca (jornales con `categoria=FINCA`) registradas en la planilla.
- `otros` agrupa la labor fija OTROS (`tipo='OTROS'`) y las labores custom de palma (`categoria=PALMA` y `tipo=NULL`). Las otras 4 labores fijas (PLATEO, PODA, FERTILIZACION, SANIDAD) van en sus buckets homónimos.
- El bloque `ausencias` se agrega por estado; `total` ya viene precalculado.
- El bloque `horas_extra` incluye además `horas_totales` (suma de `cantidad_horas`) y `valor_total` (suma de `valor_calculado`).

---

## 7. Aprobar planilla

`POST /operaciones/{id}/aprobar`

Sin body. Requiere permiso `operaciones.aprobar`.

**Comportamiento de cascada:** al aprobar la planilla, el backend aprueba automáticamente (en la misma transacción) todas las **HorasExtra** y **Ausencias** de esa planilla que estén en estado `PENDIENTE`. Los registros en `APROBADA`, `RECHAZADA` o `LIQUIDADA` no son modificados. 🆕 **PR-N8 (2026-10-12):** la cascada es **solo de las ausencias de esta planilla** (`operacion_id`); las nacidas en el módulo Novedades o importadas que cubran la fecha no se tocan aunque la planilla se apruebe: siguen PENDIENTE hasta que RR.HH. las apruebe (soporte o botón) y, mientras tanto, **bloquean la nómina** de ese colaborador. En el Paso 5 se ven en `con_novedad_pendiente[]` (§7.1).

**Respuesta:**
```json
{
  "message": "Planilla aprobada correctamente",
  "data": {
    "id": 12,
    "estado": "APROBADA",
    "aprobado_por": 3,
    "aprobado_at": "2026-04-17T18:32:10.000000Z",
    "aprobado_por_rel": { "id": 3, "name": "Carlos Rodríguez" }
  },
  "aprobaciones_cascada": {
    "horas_extra": 2,
    "ausencias": 1
  }
}
```

`aprobaciones_cascada` indica cuántos registros fueron aprobados automáticamente. Si no había pendientes, ambos valores son `0`.

Tras aprobar:
- `PUT /operaciones/{id}`, `PUT /cosechas/{id}`, `PUT /jornales/{id}` → 409 `OPERACION_APROBADA`.
- `DELETE` de hijos → 409 `OPERACION_APROBADA`.
- `DELETE /operaciones/{id}` → 409 `OPERACION_APROBADA`.
- 🆕 La única salida es **devolverla a borrador** con el permiso especial `operaciones.desaprobar` (§7.3), y solo mientras ninguna nómina que cubra la fecha haya liquidado.

---

## 7.1 Validar cobertura de personal (previa al cierre)

`GET /operaciones/{id}/cobertura`

**Permiso:** `operaciones.ver`

Consulta qué colaboradores activos con contrato vigente y qué operarios activos de contratistas activos **no aparecen** en la planilla (sin labor de palma, sin labor de finca ni novedad de ausencia). Debe llamarse en el Paso 5 antes de mostrar el botón "Aprobar", para que el usuario pueda detectar omisiones y decidir si las corrige o procede igual.

> **Es informativo, no bloqueante.** El usuario puede aprobar aunque existan faltantes.
>
> 🆕 **`POST /operaciones/{id}/aprobar` ya devuelve esta misma información** en `advertencias[]` con el código `PLANILLA_CON_PERSONAL_SIN_REGISTRAR` (ver §7.2). Este endpoint sigue existiendo para consultarla **antes** de aprobar, desde el Paso 5 del wizard; el de aprobación la repite para el caso —que es el habitual— en que nadie la consultó.

**Criterio "debe estar en la planilla":**

| Tipo de persona | Condición |
|---|---|
| Colaborador (empleado propio) | activo, **o retirado en `operacion.fecha` o después** (el retiro apaga la ficha, pero el retirado el 20 sí debía estar el 5) **Y** tiene al menos un contrato activo (`estado = true`) **que cubre `operacion.fecha`**: `fecha_inicio <= fecha` y `fecha_terminacion` nula (indefinido) o `>= fecha` |
| Operario (del contratista / tercero) | `operarios.estado = true` **Y** 🆕 **2026-11-16:** su contratista activo (`terceros.estado = true`). Sin fecha: el operario no tiene ingreso ni retiro |

> 🆕 **Operarios: contratista activo y lista agrupada (2026-11-16).** Antes no se miraba `terceros.estado`: desactivar un contratista no sacaba a sus operarios de `operarios_faltantes[]`. Ahora solo entran los de contratistas activos, y la lista sale **agrupada por contratista** (nombre del contratista, luego apellido y nombre) en vez de por apellido. El propósito no cambia: avisar de **todo** operario activo sin registro ese día. La planilla registra operarios uno a uno (jornal o cuadrilla con `operario_id`) y el sistema no sabe si el contratista vino, así que un contratista que no trabajó ese día aparece con toda su planta. Es informativo: `POST …/ausencias/faltantes` solo acepta `empleado_ids` (no hay novedad para operarios) y `aprobar` no advierte por ellos (§7.2). La forma del JSON no cambia.

> 🆕 **Por fecha de la planilla, no por "vigente hoy" (2026-09-23).** Antes se exigía `estado_contrato = 'VIGENTE'` en el momento de consultar: a quien se retiró **después** de la planilla no se le reclamaba la falta de ese día, y a quien ingresó **después** sí. Ahora manda el rango del contrato; `estado_contrato` no participa. Quien no tiene contratos registrados sigue sin entrar en `colaboradores_faltantes[]`, y el inactivo a mano (sin retiro) tampoco se reclama. Es la misma regla de `colaboradores[].vinculacion[]` del bundle (§1.1).

**Criterio "ya está en la planilla":**

| Vía | Aplica a |
|---|---|
| Tiene un jornal activo (`estado=true`) en esta operación | Colaboradores y operarios |
| Está en la cuadrilla de una cosecha activa de esta operación | Colaboradores y operarios |
| 🆕 **Tiene una novedad de día completo que cubre `operacion.fecha`** — ausencia **no RECHAZADA** (PENDIENTE, APROBADA o LIQUIDADA), sin horario, de **cualquier origen**: reportada en esta planilla, en otra planilla con "Hasta", en el módulo Novedades o importada (PR-N3) | Solo colaboradores (`ausencias` no tiene `operario_id`) |
| 🆕 **Está de vacaciones ese día** — vacación `PENDIENTE`, `APROBADA` o `PAGADA` cuyo rango cubre `operacion.fecha` | Solo colaboradores (PR-L8; `PENDIENTE` desde PR-N3/N4) |

> 🆕 **Por fecha, no por `operacion_id` (PR-N3, [PLAN_NOVEDADES.md](./PLAN_NOVEDADES.md) decisiones 2, 10 y 11).** Antes se buscaban las ausencias **de esta planilla**, en cualquier estado: una incapacidad del 1 al 10 reportada el día 1 dejaba al colaborador como faltante del 2 al 10, y una ausencia RECHAZADA lo ocultaba. Ahora la pregunta es la misma que hace la nómina —"¿quién tiene novedad **ese día**?"— y la responde un solo servicio (`NovedadesDelDiaService`, el mismo de `POST …/ausencias/faltantes`). Tres consecuencias visibles: (1) una ausencia **RECHAZADA** ya no cubre: el colaborador vuelve a ser faltante; (2) una **parcial** (horario) no cubre: trabajó, y si no aparece en la planilla es faltante; (3) una solicitud de vacaciones **PENDIENTE** cubre (como una ausencia PENDIENTE) y se reporta aparte en `con_novedad_pendiente[]`.

> 🆕 **Quien está de vacaciones no es un faltante.** Sus días los liquidó y los pagó el módulo de Liquidaciones ([API_LIQUIDACIONES.md §10](./API_LIQUIDACIONES.md)), la nómina ya los neutraliza y no tiene sentido pedirle al capataz que registre una novedad por alguien a quien la finca le concedió las vacaciones. Cuenta como presente en esta validación y no aparece en `colaboradores_faltantes[]`.

**Respuesta 200:**
```json
{
  "data": {
    "tiene_faltantes": true,
    "colaboradores_faltantes": [
      {
        "id": 3,
        "nombre_completo": "Ana Gómez Torres",
        "documento": "10987654",
        "modalidad_pago": "FIJO"
      }
    ],
    "operarios_faltantes": [
      {
        "id": 7,
        "nombre_completo": "Pedro Ruiz",
        "cedula": "88765432",
        "tercero_nombre": "Contratistas XYZ S.A.S."
      }
    ],
    "con_novedad": [
      {
        "id": 10,
        "nombre_completo": "Carlos Rodríguez Pérez",
        "documento": "1098765432",
        "modalidad_pago": "PRODUCCION",
        "novedad": {
          "fuente": "AUSENCIA", "id": 88,
          "tipo": { "codigo": "INCAPACIDAD_EPS", "nombre": "Incapacidad EPS - General", "color": "#FF6B6B" },
          "estado": "APROBADA", "fecha_inicio": "2026-10-01", "fecha_fin": "2026-10-10", "parcial": false
        }
      },
      {
        "id": 7,
        "nombre_completo": "María García Rojas",
        "documento": "1110000111",
        "modalidad_pago": "FIJO",
        "novedad": {
          "fuente": "VACACION", "id": 1,
          "tipo": { "codigo": "VACACIONES", "nombre": "Vacaciones", "color": "#14b8a6" },
          "estado": "PENDIENTE", "fecha_inicio": "2026-10-05", "fecha_fin": "2026-10-22", "parcial": false
        }
      }
    ],
    "con_novedad_pendiente": [
      { "id": 7, "nombre_completo": "María García Rojas", "documento": "1110000111", "modalidad_pago": "FIJO", "novedad": { "...": "la misma de arriba" } }
    ]
  }
}
```

**Cuando todos están cubiertos:**
```json
{
  "data": {
    "tiene_faltantes": false,
    "colaboradores_faltantes": [],
    "operarios_faltantes": [],
    "con_novedad": [],
    "con_novedad_pendiente": []
  }
}
```

**Campos de respuesta:**

| Campo | Tipo | Descripción |
|---|---|---|
| `tiene_faltantes` | boolean | `true` si al menos una lista no está vacía |
| `colaboradores_faltantes[].id` | int | ID del empleado |
| `colaboradores_faltantes[].nombre_completo` | string | Nombre completo (computed) |
| `colaboradores_faltantes[].documento` | string | Número de documento |
| `colaboradores_faltantes[].modalidad_pago` | string | `FIJO` o `PRODUCCION` |
| `operarios_faltantes[].id` | int | ID del operario |
| `operarios_faltantes[].nombre_completo` | string | `nombres + apellidos` |
| `operarios_faltantes[].cedula` | string | Cédula del operario |
| `operarios_faltantes[].tercero_nombre` | string\|null | Nombre del tercero contratista. 🆕 **2026-11-16:** la lista sale **agrupada por contratista** (nombre del contratista y, dentro, apellido y nombre del operario); antes venía por apellido |
| 🆕 `con_novedad[]` | array | **Todos** los colaboradores cubiertos por una novedad ese día (de cualquier fuente), con la misma ficha corta y `novedad{fuente, id, tipo{codigo, nombre, color}, estado, fecha_inicio, fecha_fin, parcial}`: la primera ausencia de día completo del colaborador o, si no tiene, su vacación. Nunca aparecen en `colaboradores_faltantes[]`. Ordenados por apellido. Es el equivalente de `en_vacaciones[]` para el Paso 5: marcar, no bloquear (PR-N3, decisión 21) |
| 🆕 `con_novedad_pendiente[]` | array | Subconjunto de `con_novedad[]` cubierto **solo** por ítems `PENDIENTE` (ausencia sin aprobar o solicitud de vacaciones). "Con novedad pendiente" no es "faltante", pero conviene mostrarlo distinto. 🆕 **PR-N8:** rotularlo "pendiente de aprobación": mientras siga PENDIENTE la nómina no liquidará a ese colaborador; con `novedades.aprobar`, ofrecer el enlace al detalle (`novedades/ausencias/{id}`) |
| 🆕 `presentes_en_otra_planilla[]` | array | **Planilla por predio (2026-12-01, PR-P2).** Colaboradores que no aparecen en esta planilla pero tienen jornal o cuadrilla en **otra planilla de la misma fecha** (la de otro predio), en cualquier estado. **No están en `colaboradores_faltantes[]`**. Cada ítem: `id`, `nombre_completo`, `documento`, `modalidad_pago`, `operacion_id` (la otra planilla) y `predio{id, nombre}` (`null` si la otra es una histórica sin predio). Con una sola planilla ese día viene `[]`. La misma regla aplica a `operarios_faltantes[]`: un operario registrado en otra planilla del día deja de listarse. Quien no aparece en **ninguna** planilla del día sigue siendo faltante en todas: "debía estar" no depende del predio. |

**Flujo recomendado en el frontend (Paso 5):**

```
Al montar el Paso 5
  → GET /operaciones/{id}/cobertura
  ← { tiene_faltantes, colaboradores_faltantes[], operarios_faltantes[] }

Si tiene_faltantes = false
  → mostrar directamente el botón "Aprobar"

Si tiene_faltantes = true
  → mostrar panel/banner amarillo de advertencia:
       "X colaboradores y Y operarios no registraron actividad hoy"
       Lista de nombres
     + botón "Volver a editar"
     + botón "Registrar novedad para todos"  → POST /ausencias/faltantes
     + botón "Aprobar de todas formas" (llama POST /aprobar normalmente)
```

> ⚠ **Lo que está en juego no es cosmético.** Un colaborador que no aparece en una planilla aprobada y no tiene novedad registrada es tratado por la nómina como **inasistencia injustificada**: al FIJO le descuenta el día, y a las dos modalidades les hace perder el **descanso dominical completo de esa semana** (CST art. 173 num. 1). Son dos días de salario por una omisión de digitación. Ver [API_NOMINA.md §9.1](./API_NOMINA.md#91-días-trabajados).
>
> Un día **sin** planilla no penaliza a nadie (la nómina lo lee como "la finca no operó"). Pero un colaborador que no aparece en **ninguna** planilla aprobada del período y no tiene novedad **liquida en cero**, haya o no planillas (regla del 2026-09-24, [API_NOMINA.md §9.1](./API_NOMINA.md#91-días-trabajados)). La planilla es la prueba de que estuvo.
>
> El momento barato de corregirlo es este, con el capataz delante. Si no se corrige, la consecuencia aparece 15 días después, cuando ya nadie recuerda quién estuvo ese miércoles.

### 7.2 Advertencia al aprobar

`POST /operaciones/{id}/aprobar` devuelve la cobertura en su respuesta 200, junto a lo que ya devolvía:

```json
{
  "message": "Planilla aprobada correctamente",
  "data": { "...operacion..." },
  "aprobaciones_cascada": { "horas_extra": 2, "ausencias": 1 },
  "advertencias": [{
    "code": "PLANILLA_CON_PERSONAL_SIN_REGISTRAR",
    "message": "2 colaborador(es) con contrato vigente no aparecen en esta planilla. Si no se registra una novedad, la nómina los tratará como inasistencia injustificada: perderán el día de salario y además el descanso dominical de esa semana (CST art. 173 num. 1).",
    "detalle": { "colaboradores_faltantes": [ /* mismo shape que §7.1 */ ] }
  }]
}
```

- **No bloquea.** La planilla queda APROBADA; la clave `advertencias` solo aparece cuando hay colaboradores faltantes.
- **Solo colaboradores.** Los operarios de tercero no entran: su tarifa es por jornal ejecutado, así que no aparecer simplemente no genera cobro.
- Un fallo al calcular la cobertura **no** tumba la aprobación: se registra en el log y la respuesta llega sin `advertencias`.

> 🆕 **Segundo aviso: otra planilla del mismo día sigue sin aprobar (2026-12-01).** Desde la planilla por predio, aprobar la de la Finca A vuelve el día laborable para **toda** la empresa. Si la de la Finca B sigue en BORRADOR, la nómina tratará como inasistencia a quien solo aparece en ella, hasta que se apruebe ([API_NOMINA.md §6.1](./API_NOMINA.md), 3-quinquies). `advertencias[]` puede traer entonces, sola o junto a la de cobertura:
>
> ```json
> { "code": "OTRA_PLANILLA_DEL_DIA_EN_BORRADOR",
>   "mensaje": "El 05/12/2026 también tiene sin aprobar la planilla de Finca B. Desde ahora la nómina toma ese día como laborable y a quien solo aparece en esa planilla lo trata como inasistencia (pierde el día y puede perder el dominical): apruébela antes de liquidar la nómina.",
>   "message": "…",
>   "detalle": { "fecha": "2026-12-05",
>     "planillas": [ { "operacion_id": 802, "predio": { "id": 2, "nombre": "Finca B" }, "registros": 14,
>                      "enlaces": { "wizard": "operaciones/802/wizard-init", "aprobar": "operaciones/802/aprobar" } } ] } }
> ```
>
> No bloquea. `advertencias[]` deja de ser de un solo elemento: **buscar por `code`**, no por posición. Un fallo al calcularla no tumba la aprobación. `POST /operaciones/aprobar-rango` y la importación masiva no emiten este aviso.

Desde aquí el usuario puede corregir con [`POST /operaciones/{id}/ausencias/faltantes`](./API_AUSENCIAS.md#28-registrar-la-novedad-de-varios-faltantes-a-la-vez), que **sí funciona con la planilla ya aprobada** — justamente porque este es el momento en que uno se entera.

> 🆕 **PR-N8 (D8.4, 2026-10-12):** los faltantes registrados así nacen PENDIENTE y, con la planilla ya aprobada, ninguna cascada los aprobará. Hasta que alguien los apruebe o rechace (desde Novedades, `POST /ausencias/{id}/aprobar` o subiendo el soporte), la nómina del período **no liquida** a esos colaboradores ni se cierra (409 `NOVEDADES_PENDIENTES_EN_PERIODO`, con `enlaces.aprobar` por novedad; [API_NOMINA.md §5.1](./API_NOMINA.md)). Antes se pagaban como falta con un aviso. Es la consecuencia más visible del cambio: registrar el faltante ya no basta, hay que decidirlo.

**Ejemplo cURL:**
```bash
curl "$BASE/operaciones/12/cobertura" "${H[@]}"
```

**Errores:**

| Situación | HTTP | Código |
|---|---|---|
| Planilla no encontrada | 404 | — |
| Sin permiso | 403 | `PERMISSION_DENIED` |
| Error interno | 500 | — |

### 7.3 🆕 Devolver a borrador (desaprobar) — 2026-10-12

Reversión excepcional de §7: una planilla **APROBADA** vuelve a **BORRADOR** y se edita completa en el wizard (jornales, cosechas, cuadrillas, horas extra, ausencias). Permiso **especial `operaciones.desaprobar`**: no lo incluye `operaciones.aprobar`, se asigna aparte y los ADMIN lo reciben por seeder. Plan y decisiones: [PLAN_REVERSION_ESTADOS.md](./PLAN_REVERSION_ESTADOS.md).

```
GET  /operaciones/{id}/desaprobar/verificar   ¿se puede? y qué pasaría (sin efectos)
POST /operaciones/{id}/desaprobar             { "motivo": "texto de 5 a 500 caracteres" }
```

**Guardas (en este orden; el POST responde 409 con la primera que falle):**

| Situación | HTTP | Código | Payload adicional |
|---|---|---|---|
| La planilla no está `APROBADA` | 409 | `OPERACION_NO_APROBADA` | — |
| Alguna cosecha de la planilla va en un viaje activo, **en cualquier estado** del viaje | 409 | `COSECHA_EN_VIAJE` | `viajes: [{ id, remision, estado, cosechas: [cosecha_id] }]` |
| Alguna nómina del tenant cuyo período cubre `fecha` **ya liquidó**: está `CERRADA` o, abierta, tiene al menos un colaborador `LIQUIDADO` | 409 | `OPERACION_EN_NOMINA_LIQUIDADA` | `nominas: [{ id, etiqueta, inicio, fin, estado, filas_liquidadas, motivo: "CERRADA" \| "FILAS_LIQUIDADAS", cubre: [fechas] }]`, `fechas: [...]` |
| Sin permiso | 403 | `PERMISSION_DENIED` | |
| Planilla de otro tenant | 404 | `OPERACION_NO_ENCONTRADA` | |
| `motivo` ausente o fuera de 5–500 caracteres | 422 | — | `errors.motivo` |

- La guarda de nómina mira **cualquier** nómina que cubra la fecha, no solo las de los colaboradores de la planilla: una planilla aprobada es "día operado" para todo contrato vigente (§7.1) y el acta de un contratista liquida a sus operarios. **No hay `forzar`**: la única salida es que ninguna nómina que cubra la fecha haya liquidado (una nómina `EN_PROGRESO` con una sola fila liquidada bloquea igual que una `CERRADA`).
- La guarda de viaje es la misma de `DELETE /operaciones/{id}`: mientras una cosecha esté en un camión, la planilla no vuelve a borrador. Secuencia cuando el viaje ya está `FINALIZADO`: `POST /viajes/{id}/reabrir` ([API_VIAJES §5.10](./API_VIAJES.md)) → `DELETE /viajes/{id}/detalles/{detalleId}` → `POST /operaciones/{id}/desaprobar` → corregir → `POST /operaciones/{id}/aprobar` → volver a enlazar la cosecha al viaje.

**Efectos (una sola transacción, con `FOR UPDATE` sobre la planilla y sobre las nóminas abiertas que cubren la fecha, para que una liquidación en carrera no escriba sobre datos viejos):**

1. `estado = BORRADOR`, `aprobado_por = null`, `aprobado_at = null`.
2. **Cascada inversa** de §7: las horas extra y ausencias de la planilla en `APROBADA` vuelven a `PENDIENTE` (`aprobado_por/at = null`). `LIQUIDADA` y `RECHAZADA` no se tocan. No se distingue "aprobada por la cascada" de "aprobada a mano" (p. ej. desde Novedades): al volver a aprobar, la cascada las aprueba de nuevo. Los faltantes registrados después de aprobar (§7.2) ya estaban `PENDIENTE` y siguen igual.
3. Si la planilla tiene cosechas, la **validación de cosecha** ([API_NOMINA §4.3](./API_NOMINA.md)) de las nóminas abiertas que cubren la fecha queda sin confirmar (`validado_at = null`): hay que confirmarla otra vez antes de cerrar.
4. Auditoría `DESAPROBAR` / `OPERACIONES` con el `motivo` en `observaciones`, snapshot antes y después.

Consecuencia sin acción: mientras la planilla siga en BORRADOR, ese día **no cuenta como día operado ni como presencia** para las nóminas que lo cubran (al liquidar sale el aviso `PLANILLAS_SIN_APROBAR_EN_EL_RANGO`), y dashboard, insights, ajuste de gajos, planilla diaria y Validar Cosecha dejan de verla hasta que se apruebe de nuevo.

**Respuesta 200:**
```json
{
  "message": "Planilla devuelta a borrador",
  "data": { "id": 12, "fecha": "2026-10-05", "estado": "BORRADOR", "aprobado_por": null, "aprobado_at": null, "creado_por_rel": { "id": 3, "name": "Carlos Rodríguez" } },
  "reversion_cascada": { "horas_extra": 2, "ausencias": 1 },
  "advertencias": [
    { "code": "NOMINA_ABIERTA_EN_FECHA", "mensaje": "1 nómina(s) abierta(s) sin liquidar cubren la fecha: Octubre 2026 - Primera quincena (BORRADOR). Mientras la planilla siga en BORRADOR, ese día no cuenta como día operado…", "message": "…", "nominas": [ { "id": 14, "etiqueta": "Octubre 2026 - Primera quincena", "inicio": "2026-10-01", "fin": "2026-10-15", "estado": "BORRADOR", "filas_liquidadas": 0, "cubre": ["2026-10-05"] } ] },
    { "code": "NOVEDADES_LIQUIDADAS_CONSERVADAS", "mensaje": "1 novedad(es) de la planilla ya fueron liquidadas por una nómina que cubre otros días y se conservan como están: 0 hora(s) extra y 1 ausencia(s).", "message": "…", "detalle": { "horas_extra": [], "ausencias": [88] } },
    { "code": "VALIDACION_COSECHA_REINICIADA", "mensaje": "La validación de cosecha de 1 nómina(s) (NOM-14) quedó sin confirmar: sus kilos cambiaron con esta reversión. Hay que volver a confirmarla antes de cerrar.", "message": "…", "nominas": [14] }
  ]
}
```

`advertencias[]` usa la clave `mensaje` (y `message` duplicada), como los avisos de nómina; solo aparecen las que apliquen. `NOVEDADES_LIQUIDADAS_CONSERVADAS` sale cuando una ausencia multi-día de la planilla ya fue liquidada por la nómina de **otro** período (si una nómina que cubre la fecha hubiera liquidado, la guarda habría bloqueado antes).

**`GET /operaciones/{id}/desaprobar/verificar`** devuelve, sin tocar nada, las mismas guardas y avisos:
```json
{
  "data": {
    "permitido": false,
    "bloqueos": [ { "code": "COSECHA_EN_VIAJE", "message": "Una o más cosechas de la planilla van en un viaje: REM-2026-040 (FINALIZADO). Quite la cosecha del viaje (si el viaje está FINALIZADO, reábralo primero) y vuelva a intentarlo.", "viajes": [ { "id": 40, "remision": "REM-2026-040", "estado": "FINALIZADO", "cosechas": [191] } ] } ],
    "advertencias": [],
    "efectos_previstos": { "horas_extra_a_pendiente": 2, "ausencias_a_pendiente": 1, "validaciones_cosecha_a_reiniciar": [14] }
  }
}
```

**Guía de pantalla:**
- El botón "Devolver a borrador" se pinta **solo** si `permisos` (respuesta de login / select-tenant) incluye `operaciones.desaprobar` **y** la fila está `APROBADA`: en el listado (§2.3, columna Acciones de las filas "Aprobado") y en el banner "solo lectura" del wizard (§10).
- Al abrir el diálogo, llamar `verificar`: con `permitido = false`, botón deshabilitado y `bloqueos[0].message` como motivo (con `COSECHA_EN_VIAJE`, un enlace por viaje: "quitar la cosecha del viaje REM-… (CREADO)" o "reabrir el viaje REM-… (FINALIZADO)"); con `advertencias[]`, mostrarlas antes de confirmar.
- Pedir `motivo` (obligatorio, 5–500) y enviar el POST. Tras el 200, recargar `wizard-init`: la planilla vuelve a ser editable y las horas extra y ausencias aparecen `PENDIENTE`.
- Al terminar las correcciones, `POST /operaciones/{id}/aprobar` funciona como siempre (§7).

---

## 8. Datos auxiliares para el wizard

> **Apertura del wizard:** el frontend recibe los 8 catálogos de abajo de una sola vez vía `GET /operaciones[/{id}]/wizard-init` (§1.1). Los endpoints `/select` documentados aquí **siguen vivos** sin cambios para consumidores que necesiten pedirlos sueltos (apps móviles, exports, refresh manual), pero el wizard web ya no los llama uno por uno al abrir la pantalla.

Los dropdowns usan **endpoints `/select` dedicados** — livianos (solo campos necesarios), sin paginación y con permisos compatibles con un operador de campo (no requieren `*.ver` del módulo específico; basta con `operaciones.crear` u `operaciones.editar`).

> **No confundir con `predios/wizard-init`:** el endpoint bundle del wizard de Plantación (`GET /predios/{id}/wizard-init`) devuelve la jerarquía completa de un predio (lotes → sublotes → líneas) para el wizard de creación/edición de predios. El wizard de Operaciones tiene su propio bundle (`GET /operaciones[/{id}]/wizard-init`) descrito en §1.1.

| Dropdown | Endpoint | Filtros útiles |
|---|---|---|
| Colaboradores | `GET /colaboradores/select` | `?modalidad_pago=PRODUCCION`, `?predio_id={id}`, 🆕 `?fecha=YYYY-MM-DD` (solo quienes tienen un contrato que cubre ese día — misma regla que `vinculacion[]` de §1.1; formato inválido → 422). 🆕 Con `fecha`, cada ítem trae además **`novedad_vigente`** (`{fuente, id, tipo{codigo, nombre, color}, estado, fecha_inicio, fecha_fin, parcial}` o `null`): la novedad que lo cubre ese día (ausencia de cualquier origen, parcial marcada o vacación viva), para pintarlo en el selector como se pinta "de vacaciones"; sin `fecha` va `null` (PR-N3, [API_COLABORADORES.md §0](./API_COLABORADORES.md)) |
| Lotes (wizard) | `GET /operaciones/lotes/select` | `?predio_id={id}`. Payload `{id, nombre, predio_id}`. **Endpoint dedicado al wizard** — solo requiere `operaciones.crear|editar` (no toca los permisos del módulo de Plantación). |
| Sublotes — tras elegir lote (wizard) | `GET /operaciones/sublotes/select?lote_id={id}` | Payload `{id, nombre, lote_id, cantidad_palmas}`. **`cantidad_palmas` se usa para autofill** del input "Número de Palmas" en las tarjetas PLATEO/PODA/FERTILIZACION del Paso 2. **Endpoint dedicado al wizard** — solo requiere `operaciones.crear|editar`. |
| Insumos (Tipo de Fertilizante) | `GET /insumos/select` | |
| **Crear insumo (opción "Otro")** | `POST /operaciones/insumos` | Body `{ "nombre": "..." }`. Para el flujo "Otro" del dropdown de FERTILIZACION. Devuelve `{id, nombre, unidad_medida}` (con `unidad_medida = "GRAMOS"` por default). **409 `INSUMO_DUPLICADO`** si el nombre ya existe en el tenant. |
| **Labores (catálogo unificado)** | `GET /labores/select?categoria=PALMA\|FINCA` | Devuelve `{id, nombre, categoria, tipo, tipo_pago, precio_palma, es_sistema, requiere_cosecha_workflow}`. Solo activas por defecto. Requiere `operaciones.crear\|editar` o `configuracion.editar`. **Este endpoint sustituye a los antiguos `/labores-palma/select`, `/precios-palma` y al `/labores/select` legacy.** |
| Motivos de ausencia | `GET /motivos-ausencia/select` | `?estado=false` para inactivos. Incluye `tipo_base`, flags de nómina y `requiere_soporte`. |
| Tipos de hora extra | `GET /tipos-hora-extra/select` | `?estado=false` para inactivos. Incluye `codigo`, `porcentaje_recargo`, `franja_horaria`, `es_extra`, `paga_hora_completa`. |

Todos devuelven `{ "data": [...] }` sin `meta`. Todos filtran `estado=true` por default; pasar `estado=false` para inactivos si se requiere (normalmente no en el wizard).

> **Nota sobre Lotes / Sublotes:** existen dos endpoints separados a propósito.
> - `GET /lotes/select` y `GET /sublotes/select` siguen siendo los del módulo de **Plantación** (CRUD admin) y conservan sus permisos originales (`lotes.ver` / `sublotes.ver` + operaciones).
> - `GET /operaciones/lotes/select` y `GET /operaciones/sublotes/select` son **nuevos**, dedicados al wizard de Operaciones; solo requieren `operaciones.crear` u `operaciones.editar`. Devuelven el mismo payload que los anteriores. **El frontend del wizard debe consumir estos.**

Detalles completos:
- [API_COLABORADORES.md §0](./API_COLABORADORES.md)
- [API_PLANTACION.md §2.0 y §3.0](./API_PLANTACION.md)

---

## 9. Flujo de ejemplo completo (cURL)

```bash
TOKEN="eyJ..."
TENANT="1"
BASE="https://api.example.com/api/v1/tenant"
H=(-H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: $TENANT" -H "Content-Type: application/json")

# 1. Crear planilla
curl -X POST "$BASE/operaciones" "${H[@]}" -d '{
  "fecha": "2026-04-17",
  "hora_inicio": "06:00",
  "hubo_lluvia": true,
  "cantidad_lluvia": 12.5
}'
# → { "data": { "id": 12, ... } }

# 2. Agregar cosecha con cuadrilla (solo gajos — valor_total queda NULL)
curl -X POST "$BASE/operaciones/12/cosechas" "${H[@]}" -d '{
  "lote_id": 1, "sublote_id": 3, "gajos_reportados": 120,
  "cuadrilla": [{"empleado_id": 10}, {"empleado_id": 11}]
}'

# 2b. Luego, cuando llegan los kilos de báscula, actualizar peso_confirmado
#     → backend recalcula valor_total y re-distribuye en la cuadrilla.
curl -X PUT "$BASE/cosechas/55" "${H[@]}" -d '{"peso_confirmado": 1800.5}'

# 3. Agregar plateo (labor_id 13 = labor fija PLATEO del tenant, POR_PALMA)
curl -X POST "$BASE/operaciones/12/jornales" "${H[@]}" -d '{
  "labor_id": 13,
  "empleado_id": 10, "lote_id": 1, "sublote_id": 3, "cantidad_palmas": 200
}'

# 4. Agregar fertilización (labor_id 15 = labor fija FERTILIZACION, POR_PALMA)
curl -X POST "$BASE/operaciones/12/jornales" "${H[@]}" -d '{
  "labor_id": 15,
  "empleado_id": 12, "lote_id": 2, "cantidad_palmas": 300,
  "insumo_id": 5, "gramos_por_palma": 200
}'

# 4b. Agregar labor de finca (Paso 3) — valor_total = labor.precio_palma
curl -X POST "$BASE/operaciones/12/jornales" "${H[@]}" -d '{
  "labor_id": 7,
  "empleado_id": 10, "ubicacion": "Portería norte"
}'

# 5. Registrar una hora extra (Paso 4)
curl -X POST "$BASE/operaciones/12/horas-extra" "${H[@]}" -d '{
  "empleado_id": 10, "tipo_hora_extra_id": 1,
  "cantidad_horas": 2,
  "observacion": "Cierre de lote tras lluvia"
}'
# → { "data": { "id": 77, "codigo": "HED", "valor_calculado": "15625.00", "estado": "PENDIENTE", ... } }

# 5b. Aprobar la hora extra
curl -X POST "$BASE/horas-extra/77/aprobar" "${H[@]}"

# 6. Registrar una ausencia (Paso 5, Finalización)
curl -X POST "$BASE/operaciones/12/ausencias" "${H[@]}" -d '{
  "empleado_id": 10, "motivo_ausencia_id": 3,
  "motivo": "Reportó gripa; enviará incapacidad"
}'
# → { "data": { "id": 90, "estado": "PENDIENTE", ... } }

# 6b. Subir PDF de soporte de la EPS
curl -X POST "$BASE/ausencias/90/documento" "${H[@]}" \
  -F "documento=@/ruta/local/incapacidad.pdf"

# 6c. Aprobar la ausencia
curl -X POST "$BASE/ausencias/90/aprobar" "${H[@]}"

# 7. Ver resumen (panel derecho)
curl "$BASE/operaciones/12/resumen" "${H[@]}"

# 8. Validar cobertura de personal (Paso 5, antes de aprobar)
curl "$BASE/operaciones/12/cobertura" "${H[@]}"
# → { "data": { "tiene_faltantes": true,
#     "colaboradores_faltantes": [{ "id": 3, "nombre_completo": "Ana Gómez Torres", ... }],
#     "operarios_faltantes": [] } }
# Si tiene_faltantes = true → mostrar advertencia; el usuario decide si aprueba igual.

# 9. Aprobar planilla
curl -X POST "$BASE/operaciones/12/aprobar" "${H[@]}"
```

---

## 10. Recomendaciones de implementación frontend

- **Una sola petición al abrir el wizard:** llamar `GET /operaciones[/{id}]/wizard-init` (§1.1) al montar la pantalla. Trae los 8 catálogos (incluyendo `labores_palma` y `labores_finca` separados) + la planilla con relaciones + el resumen. El frontend filtra por `tipo` y `tipo_pago` en memoria al cambiar de tab dentro del Paso 2. No volver a pedir `/labores/select` ni los demás `/select` para abrir el detalle.
- **Repintar el form según `labor.tipo_pago` y `labor.requiere_cosecha_workflow`:** son los dos flags que vienen en el payload del select y reemplazan la lógica fija por tipo. No hardcodear "PLATEO siempre pide cantidad_palmas" — ahora `PLATEO + JORNAL_FIJO` no la pide. Decide en runtime con `labor.tipo_pago`.
- **Tab Cosecha:** si el operador elige una labor con `requiere_cosecha_workflow=true`, redirigir al sub-form de cosecha (con cuadrilla + peso opcional) y enviar a `/cosechas`, no a `/jornales`. Si por error se manda a `/jornales`, el backend responde 422 `CALC_ERROR`.
- **Tab Otros (custom de palma):** el dropdown filtra `tipo === null`. Si el tenant no ha creado labores custom todavía, la lista viene vacía — mostrar un CTA "Crear labor desde Configuración → Labores". **No bloquear el guardado por `precio_palma === null`** — el backend guarda con `valor_total = "0.00"` (una labor custom puede ser no remunerada). El frontend debe renderizar la tarjeta con `$0` o `—` si el total es cero, sin mostrar error.
- **Estado local del wizard:** mantén los ids de cada tarjeta creada (cosechas, jornales) para soportar edición/eliminación inline.
- **Re-fetch del resumen:** llama `GET /resumen` después de cada mutación exitosa. Es un endpoint barato (solo COUNT).
- **Validación previa en UI:** decidir los campos visibles/requeridos solo a partir de la labor cargada (`labor.tipo`, `labor.tipo_pago`). Reglas resumidas:
  - `tipo_pago='POR_PALMA'` → mostrar y requerir `cantidad_palmas` (autofill desde `sublote.cantidad_palmas`).
  - `tipo_pago='JORNAL_FIJO'` → ocultar `cantidad_palmas`.
  - `tipo='FERTILIZACION'` con `POR_PALMA` → mostrar y requerir `insumo_id` + `gramos_por_palma`.
  - `tipo='FERTILIZACION'` con `JORNAL_FIJO` → mostrar `insumo_id` + `gramos_por_palma` como opcionales (tracking).
  - `tipo='SANIDAD'` → mostrar select de actividades (`actividades_por_labor[labor_id]`) y requerir `labor_actividad_id` O `descripcion`. Si hay actividades configuradas, usar el select; si no, mostrar texto libre.
  - `tipo='OTROS'` o `tipo=null` (custom de palma) → mismo select de actividades, pero **sin exigir** ninguno de los dos campos. Si la labor no tiene actividades configuradas, mostrar solo el texto libre.
  - `categoria='FINCA'` → mostrar `ubicacion` (texto libre, opcional).
- **No envíes `categoria` ni `tipo` en el POST:** el backend los deriva de `labor_id`. Si los mandas, son silenciosamente descartados, pero conviene omitirlos.
- **Labor sin precio (`precio_palma` `null` o `0`, y sublabor sin precio propio) — no bloquear el POST.** 🆕 En labores de finca, SANIDAD, OTROS y custom de palma el backend guarda el jornal del colaborador propio de PRODUCCION con el **jornal mínimo** (`data.jornal_minimo.valor` del `wizard-init`), sea la labor `POR_PALMA` o `JORNAL_FIJO`, y responde `JORNAL_MINIMO_APLICADO`: el preview debe mostrar ese valor plano por persona (sin multiplicar por palmas ni dividir entre el grupo) en vez de `$0`. Para un FIJO sigue siendo `$0`, y para un operario manda lo pactado con su tercero. En PLATEO / PODA `POR_PALMA` sin precio el backend sigue guardando `valor_total = null` ("en limbo"); en ese caso muestra un aviso visual en la tarjeta ("Pendiente de precio"). En ningún caso el frontend debe impedir el envío al API — deja que el backend decida y re-renderiza con el `valor_total` que llega en la respuesta.
- **Validar cobertura en el Paso 5 (antes de aprobar):** llamar `GET /operaciones/{id}/cobertura` al montar el Paso 5. Si `tiene_faltantes = true`, mostrar un panel de advertencia con los nombres de `colaboradores_faltantes` y `operarios_faltantes`. El usuario puede corregir (volver al Paso 2/3/5 y agregar la labor o novedad) o aprobar de todas formas. El endpoint de aprobación no bloquea por cobertura — la validación es informativa.
- **Manejo de 409 `OPERACION_APROBADA`:** si aparece, desactiva todos los botones de edición y muestra un banner "Planilla aprobada (solo lectura)". 🆕 Si `permisos` incluye `operaciones.desaprobar`, el banner ofrece "Devolver a borrador" (§7.3): llamar `GET …/desaprobar/verificar` para habilitar o deshabilitar el botón con el motivo, pedir `motivo`, y tras el 200 recargar `wizard-init`.
- **Fecha única por tenant:** si `fecha.unique` devuelve 422, el usuario está intentando crear una planilla que ya existe — redirígelo a abrir la existente.
- **Migración del frontend desde el modelo viejo:** los payloads `categoria`/`tipo`/`labor_palma_id` ya no se aceptan. Reemplazar por `labor_id` apuntando al catálogo unificado. Endpoints removidos: `/precios-palma/*` y `/labores-palma/*` → ahora todo es `/labores/*`. Detalles en [API_PARAMETRICAS.md §4](./API_PARAMETRICAS.md).
- **Offline / PWA (futuro):** los modelos ya tienen `sync_uuid` + `sync_estado`; cuando se habilite la PWA, el cliente podrá generar el UUID localmente y enviarlo.

---

## 11. Referencias cruzadas

- Modelo de datos del catálogo unificado de Labores y del discriminador `categoria/tipo`: [LABORES_JORNALES.md](./LABORES_JORNALES.md).
- **CRUD del catálogo de Labores** (Configuración → Labores: palma fijas + custom palma + custom finca, todas con `tipo_pago` y `precio_palma`): [API_PARAMETRICAS.md §4](./API_PARAMETRICAS.md).
- Documentación dedicada de Ausencias (catálogo + endpoints): [API_AUSENCIAS.md](./API_AUSENCIAS.md).
- Documentación dedicada de Horas Extras (catálogo + endpoints + marco legal colombiano): [API_HORAS_EXTRA.md](./API_HORAS_EXTRA.md).
- Reglas de nómina afectadas por las ausencias (paso 5): ver `CONTEXTO.md` §6.9.
- Validación de cobertura de personal antes de aprobar: ver **§7.1** (`GET /operaciones/{id}/cobertura`).
- Endpoints bulk para guardado masivo eficiente: ver **§12** más abajo.
- 🆕 Importación masiva de jornales y cosechas históricos desde Excel o CSV y aprobación por rango: ver **§13**; formato del archivo en [ESTRUCTURA_EXCEL_OPERACIONES.md](./ESTRUCTURA_EXCEL_OPERACIONES.md); plan en [PLAN_IMPORTACION_OPERACIONES.md](./PLAN_IMPORTACION_OPERACIONES.md).
- 🆕 Devolver una planilla aprobada a borrador (permiso especial `operaciones.desaprobar`, guarda de nómina liquidada): ver **§7.3**; la contraparte de viajes (reabrir un viaje finalizado) en [API_VIAJES.md §5.10](./API_VIAJES.md); plan en [PLAN_REVERSION_ESTADOS.md](./PLAN_REVERSION_ESTADOS.md).

---

## 12. Endpoints Bulk — Guardado eficiente de múltiples ítems

> Disponibles desde julio 2026. Diseñados para el `guardarTodo()` del wizard: reducen N peticiones HTTP secuenciales a **4 llamadas paralelas** (una por tipo), bajando el tiempo de guardado de >15 s a <500 ms en planillas de 20-50 ítems.

**Permiso:** `operaciones.crear` (igual que los `store` individuales).
**Comportamiento:** toda la lista se inserta en una sola `DB::transaction()`. Si cualquier ítem falla, **rollback completo** — ningún ítem queda guardado.
**Límite:** máx. 200 ítems por llamada. Para lotes mayores, dividir en chunks de 200 y enviarlos en paralelo.

> Las rutas bulk se registran **antes** de las rutas individuales en `routes/api.php` para evitar conflictos de matching en Laravel: `operaciones/{operacion}/jornales/bulk` antes de `operaciones/{operacion}/jornales`.

---

### 12.1 POST /operaciones/{id}/jornales/bulk

Crea múltiples jornales en una transacción. Acepta cualquier combinación de tipos de labor (plateo, poda, fertilización, sanidad, custom de palma, finca).

**Request:**
```json
{
  "items": [
    { "labor_id": 13, "empleado_id": 10, "lote_id": 1, "sublote_id": 3, "cantidad_palmas": 200 },
    { "labor_id": 17, "empleado_id": 11, "lote_id": 1, "descripcion": "Aplicación fungicida foliar" },
    { "labor_id": 7,  "empleado_id": 12, "ubicacion": "Portería norte" },
    { "labor_id": 13, "operario_id": 5,  "lote_id": 1, "sublote_id": 3, "cantidad_palmas": 150 }
  ]
}
```

**Response 201:**
```json
{
  "data": [
    { "id": 201, "sync_uuid": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" },
    { "id": 202, "sync_uuid": "..." },
    { "id": 203, "sync_uuid": "..." },
    { "id": 204, "sync_uuid": "..." }
  ]
}
```

El array de respuesta está en el **mismo orden** que `items` del request: `data[i].id` corresponde a `items[i]`.

Campos aceptados por ítem (mismos que `POST /operaciones/{id}/jornales` individual):

| Campo | Tipo | Descripción |
|---|---|---|
| `labor_id` | int, requerido | ID de la labor (palma o finca) |
| `empleado_id` | int, nullable | XOR con `operario_id` |
| `operario_id` | int, nullable | XOR con `empleado_id` |
| `lote_id` | int, nullable | |
| `sublote_id` | int, nullable | |
| `cantidad_palmas` | int, nullable | Requerido si `tipo_pago=POR_PALMA` |
| `insumo_id` | int, nullable | Requerido en FERTILIZACION con `POR_PALMA` |
| `gramos_por_palma` | int, nullable | Requerido en FERTILIZACION con `POR_PALMA` |
| `labor_actividad_id` | int, nullable | Actividad del catálogo (solo SANIDAD, OTROS y custom PALMA). Ver `actividades_por_labor` en wizard-init. **Debe pertenecer a la labor de `labor_id` y al tenant** — si no, `422`. Si la actividad tiene `precio` y el jornal es de un **colaborador propio**, ese monto reemplaza a `labor.precio_palma` en el cálculo. Para un **operario** lo que reemplaza el monto es el pacto del tercero por esa sublabor (`tercero_actividad_overrides`, §1); el `precio` del tenant lo ignora |
| `descripcion` | string, nullable | Requerido en SANIDAD si no viene `labor_actividad_id`. El backend la auto-popula desde el nombre de la actividad si solo se envía `labor_actividad_id` |
| `nombre_trabajo` | string, nullable | Opcional, max 255 |
| `ubicacion` | string, nullable | Para labores FINCA |
| `observacion` | string, nullable | |

Errores específicos:

| Escenario | HTTP | Código |
|---|---|---|
| Ítem sin `empleado_id` ni `operario_id` | 422 | `CALC_ERROR` (`"items.N: debe proveer empleado_id o operario_id"`) |
| Ítem con ambos (`empleado_id` + `operario_id`) | 422 | `CALC_ERROR` |
| `labor_id` con `tipo=COSECHA` | 422 | `CALC_ERROR` (usar `/cosechas/bulk`) |
| Error de cálculo en cualquier ítem | 422 | `CALC_ERROR` + rollback total |

---

### 12.2 POST /operaciones/{id}/cosechas/bulk

Crea múltiples registros de cosecha con sus cuadrillas en una transacción.

**Request:**
```json
{
  "items": [
    {
      "lote_id": 1,
      "sublote_id": 3,
      "gajos_reportados": 120,
      "cuadrilla": [{ "empleado_id": 10 }, { "empleado_id": 11 }]
    },
    {
      "lote_id": 2,
      "sublote_id": 5,
      "gajos_reportados": 80,
      "peso_confirmado": 960.0,
      "cuadrilla": [{ "operario_id": 5 }, { "operario_id": 6 }]
    }
  ]
}
```

**Response 201:**
```json
{
  "data": [
    { "id": 55 },
    { "id": 56 }
  ]
}
```

Campos por ítem: mismos que `POST /operaciones/{id}/cosechas` individual (`lote_id`, `sublote_id`, `gajos_reportados`, `peso_confirmado` opcional, `cuadrilla[]`).

Reglas:
- `cuadrilla` mínimo 1 miembro; XOR `empleado_id`/`operario_id` por miembro.
- `sublote_id` debe pertenecer a `lote_id`.
- Si `peso_confirmado` presente y no existe registro en `precios_cosecha` para lote+año → **422 `CALC_ERROR` + rollback total**.

---

### 12.3 POST /operaciones/{id}/horas-extra/bulk

Crea múltiples horas extras en una transacción. El hook `HoraExtra::booted()` gestiona automáticamente los snapshots (`codigo`, `porcentaje_recargo`, `paga_hora_completa`, `valor_calculado`).

**Request:**
```json
{
  "items": [
    { "empleado_id": 10, "tipo_hora_extra_id": 1, "cantidad_horas": 2, "observacion": "Cierre lote" },
    { "empleado_id": 11, "tipo_hora_extra_id": 2, "cantidad_horas": 1.5 }
  ]
}
```

**Response 201:**
```json
{
  "data": [
    { "id": 77 },
    { "id": 78 }
  ]
}
```

Campos por ítem: `empleado_id` (requerido), `tipo_hora_extra_id` (requerido), `cantidad_horas` (requerido, 0.25–12), `observacion` (opcional).

Validación extra previa a la transacción: todos los `tipo_hora_extra_id` se verifican contra el tenant en **una sola query batch** antes de abrir la transacción. Si alguno es inválido o está inactivo → 422 `VALIDATION_ERROR` (indexado `"items.N: el tipo de hora extra no es válido o está inactivo."`).

---

### 12.4 POST /operaciones/{id}/ausencias/bulk

Crea múltiples ausencias en una transacción.

**Request:**
```json
{
  "items": [
    { "empleado_id": 10, "motivo_ausencia_id": 3, "motivo": "Reportó gripa fuerte" },
    { "empleado_id": 12, "motivo_ausencia_id": 1, "motivo": "Cita médica", "fecha_fin": "2026-04-20" }
  ]
}
```

**Response 201:**
```json
{
  "data": [
    { "id": 90 },
    { "id": 91 }
  ]
}
```

Campos por ítem: `empleado_id` (requerido), `motivo_ausencia_id` (requerido), `motivo` (opcional), `fecha_fin` (opcional, `AAAA-MM-DD`, default = `operacion.fecha`), 🆕 `hora_inicio` / `hora_fin` (opcionales, `HH:MM`, novedad parcial de un día), `entidad` (opcional), `numero_radicado` (opcional), `porcentaje_pago` (opcional). La respuesta 201 trae además `advertencias[]` (cada una con `ausencia_id`).

Reglas (PR-N2, una transacción y un lock; cualquier fila inválida revierte todo; el error trae `fila` = índice del ítem y `errors["items.{i}.*"]`):
- `fecha_fin` anterior a `operacion.fecha` → **422 `RANGO_INVALIDO`** (antes `VALIDATION_ERROR`).
- Dos novedades de día completo del mismo colaborador con fechas cruzadas —en el archivo o contra lo ya registrado— → **422 `NOVEDAD_SOLAPADA`** con `novedad{}` y `fila`.
- Horario incompleto o `hora_fin <= hora_inicio` → **422 `HORARIO_INVALIDO`**; motivo inactivo → **422 `MOTIVO_INACTIVO`**.

---

### 12.5 Tabla de errores bulk

| Escenario | HTTP | Código |
|---|---|---|
| Planilla ya aprobada | 409 | `OPERACION_APROBADA` |
| XOR inválido en jornales (ítem N) | 422 | `CALC_ERROR` (`"items.N: ..."`) |
| Labor COSECHA enviada a `/jornales/bulk` | 422 | `CALC_ERROR` |
| Error de cálculo (precio no configurado, etc.) | 422 | `CALC_ERROR` + rollback |
| Tipo hora extra inválido/inactivo (ítem N) | 422 | `VALIDATION_ERROR` (`"items.N: ..."`) |
| `fecha_fin` anterior a operación (ítem N) | 422 | `VALIDATION_ERROR` |
| Precio cosecha no configurado para lote+año | 422 | `CALC_ERROR` + rollback |
| Error de servidor | 500 | — |

En **todos los casos de error**, ningún ítem queda persistido (transacción haciendo rollback completo).

---

### 12.6 Integración con el wizard (frontend)

El wizard `guardarTodo()` agrupa los ítems nuevos por tipo y dispara las 4 llamadas bulk en paralelo junto con los PUTs de ediciones existentes:

```typescript
// 4 bulk (nuevos) + ediciones existentes (allSettled) → todo en paralelo
const [jornalRes, cosechaRes, heRes, ausenciaRes] = (await Promise.all([
  newJornales.length > 0
    ? jornalesApi.bulkCrear(pid, newJornales.map(i => i.payload)).catch(() => null)
    : Promise.resolve(null),
  newCosechas.length > 0
    ? cosechasApi.bulkCrear(pid, newCosechas.map(i => i.payload)).catch(() => null)
    : Promise.resolve(null),
  newHE.length > 0
    ? horasExtraApi.bulkCrear(pid, newHE.map(i => i.payload)).catch(() => null)
    : Promise.resolve(null),
  newAusencias.length > 0
    ? ausenciasApi.bulkCrear(pid, newAusencias.map(i => i.payload)).catch(() => null)
    : Promise.resolve(null),
  Promise.allSettled(updates),  // PUTs de ediciones existentes
])) as [any, any, any, any, any];

// Mapeo por posición: data[idx].id → newJornales[idx].localId
jornalRes?.data?.forEach((item: { id: number }, idx: number) => {
  const { localId, tipo } = newJornales[idx];
  if (localId) mapeoIdsPorTipo[tipo][localId] = String(item.id);
});
```

**Mejora de rendimiento típica con 30 ítems:**

| Escenario | Peticiones | Tiempo aprox. |
|---|---|---|
| Antes (secuencial) | 30 POST individuales | ~15-20 s |
| Fase 1 (paralelo) | 30 POST simultáneos | ~1-2 s |
| Fase 2 (bulk) | 4 POST bulk + N PUT paralelos | < 500 ms |

---

## 13. Importación masiva de jornales y cosechas históricos (`operaciones/importar/*`, PR-I1)

> Botón **"Importar histórico"** del módulo Operaciones: el cliente trae su historial de jornales y cosechas (por lote y sublote) de antes de usar el sistema y lo carga por archivo en vez de digitar planilla por planilla. Mismo flujo de los cargues históricos de Liquidaciones y de la importación de novedades ([API_NOVEDADES.md §8](./API_NOVEDADES.md)): **plantilla → validar (dry run) → importar (todo o nada)**. **Formato de los dos archivos, columna por columna, alias, reglas y errores comunes: [ESTRUCTURA_EXCEL_OPERACIONES.md](./ESTRUCTURA_EXCEL_OPERACIONES.md).** Diseño y decisiones: [PLAN_IMPORTACION_OPERACIONES.md](./PLAN_IMPORTACION_OPERACIONES.md).

Cada fila se convierte en **la misma tarjeta que crearía el wizard** (mismos servicios de cálculo, misma matriz de campos por labor, misma regla de vínculo), dentro de la planilla de su fecha. La importación **no** crea viajes, **no** toca nóminas y **no** inventa personas ni catálogo.

| Método | URL | Permiso | Qué hace |
|---|---|---|---|
| `GET` | `operaciones/importar/plantilla?tipo=jornales\|cosechas&formato=xlsx\|csv` | `operaciones.importar` o `operaciones.ver` | Descarga `plantilla_jornales.xlsx` / `plantilla_cosechas.xlsx` **generada por tenant**: hoja de datos (cabeceras, formatos, ejemplo), hoja **Catálogos** (colaboradores, labores, actividades, insumos, lotes, sublotes, terceros y operarios de la finca con `id`, etiqueta `{id} · {nombre}` y estado) y **listas desplegables** en las celdas de catálogo (incluida `tercero`); o `.csv` (solo datos, UTF-8 BOM, `sep=;`). `tipo` o `formato` inválidos → 422 de validación. |
| `POST` | `operaciones/importar/validar` | `operaciones.importar` | Multipart `archivo` (xlsx, xls, csv, txt; ≤ 10 MB, ≤ 5.000 filas) + `tipo` (`jornales` \| `cosechas`) + `estado_final` (`APROBADA` default \| `BORRADOR`). **Dry run**: 200 con la tabla de filas (OK / ERROR, errores y advertencias), las planillas por fecha con su estado final y las advertencias globales (la guarda de nómina como aviso). No persiste, no guarda el archivo, no audita. |
| `POST` | `operaciones/importar` | `operaciones.importar` (+ `operaciones.aprobar` si `estado_final = APROBADA`, si no 403) | Mismo multipart + `forzar` (bool, default `false`). Repite el análisis **dentro de la transacción** (advisory lock por tenant, clave 60000), crea las planillas y tarjetas y **aprueba las planillas que él mismo creó**. **Todo o nada**: 422 `OPERACIONES_ARCHIVO_CON_ERRORES {data}` si alguna fila falla; **409 `NOMINA_ABIERTA_EN_RANGO {nominas[], fechas[], colaboradores[], data}`** si con `estado_final = APROBADA` alguna fecha cae en nómina ABIERTA de alguien del archivo, salvo `forzar`. 201 con la misma tabla más ids, estado real y faltantes por planilla. Archivo conservado en `storage/app/private/tenants/{t}/importaciones/operaciones/` solo si se importó; auditoría `IMPORTAR_OPERACIONES` (módulo `OPERACIONES`). |

**Planillas (decisión 9 del plan, ajustada el 2026-10-13):** una por fecha del archivo. Inexistente → se crea (`origen = IMPORTACION`, `observaciones = "Importación histórica: {archivo}"`, `creado_por`, `hubo_lluvia` / `cantidad_lluvia` de las columnas `lluvia` / `lluvia_mm` si vienen) y queda **APROBADA** por defecto (`aprobado_por` = quien importa; dashboard, insights, ajuste de gajos y viajes solo ven planillas aprobadas) o en BORRADOR con `estado_final = BORRADOR` (para revisar en el wizard y aprobar después, o con `aprobar-rango`). BORRADOR existente del wizard → se le agregan las filas y **no se aprueba** (`PLANILLA_EXISTENTE_NO_APROBADA`). **APROBADA existente** (creada por otra importación, por ejemplo el archivo de cosechas del mismo mes, o aprobada en el wizard) → con `estado_final = APROBADA` **recibe las filas y sigue APROBADA** (aviso `PLANILLA_APROBADA_RECIBE_FILAS {operacion_id, fecha, origen}` por fila y global; la cobertura va en `planillas[].faltantes`); con `estado_final = BORRADOR` es error de fila `PLANILLA_APROBADA {operacion_id, origen}`, porque esas filas quedarían aprobadas sin la revisión que se pidió. Nada se aprueba dentro de una nómina abierta sin `forzar`.

🆕 **Planilla por predio en la importación (2026-12-01, PR-P3 — [PLAN_PLANILLA_POR_PREDIO.md](./PLAN_PLANILLA_POR_PREDIO.md) §14).** Las planillas del archivo ya no son una por fecha sino una por **fecha y predio**:

- **Predio de la fila:** el del **lote** (o el del lote de su sublote); si la fila no tiene lote, el de la columna opcional **`predio`** (última columna de los dos archivos; alias `finca`, `predio_id`, `hacienda`); si la finca tiene un solo predio, ese. Errores de fila: **`PREDIO_REQUERIDO`** (sin lote ni sublote, sin `predio`, y la finca tiene varios predios o ninguno), **`PREDIO_NO_COINCIDE {predio_id, predio_del_lote_id}`** (la columna contradice al lote), `PREDIO_NO_ENCONTRADO`, `PREDIO_AMBIGUO {candidatos[]}`. Advertencia `PREDIO_INACTIVO`.
- **Planilla que recibe la fila:** la existente de (fecha, predio); si no hay, la **histórica sin predio** de esa fecha, si existe (recibe las filas como antes; no se crea una segunda planilla ese día); si no, una nueva **con ese predio**.
- **Respuesta:** cada `filas[]` trae `predio {id, nombre, estado, resuelto_por}` con `resuelto_por` = `LOTE` \| `COLUMNA` \| `UNICO` (o `null`). Cada `planillas[]` trae **`predio_id`** y **`predio {id, nombre}`** (`null` en una histórica sin predio): con dos predios el mismo día hay **dos entradas con la misma `fecha`**, así que `fecha` ya no identifica la entrada; use `fecha` + `predio_id`. `PLANILLA_NUEVA` suma `predio_id` a su contexto y los mensajes dicen "planilla del 2026-03-04 (El Retiro)".
- **Lluvia:** se resuelve por planilla, es decir por día **y predio**.
- **Plantilla:** columna `predio` al final (T en jornales, M en cosechas) con lista desplegable, y bloque "Predios" al final de la hoja Catálogos. Las columnas y bloques existentes no se movieron.
- **Idempotencia:** las claves no cambian (no incluyen el predio). Consecuencia: dos filas de finca sin lote, de la misma persona, labor, fecha, ubicación y descripción en dos predios distintos se consideran la misma fila (`FILA_DUPLICADA_EN_ARCHIVO` / `YA_CARGADA`); distíngalas con `ubicacion` o `descripcion`.

**Lluvia del día (columnas `lluvia` SI/NO y `lluvia_mm`, opcionales en los dos archivos):** son datos de la planilla, resueltos por fecha desde sus filas (SI si alguna fila dice SI; los milímetros mayores que traiga una fila; `LLUVIA_INVALIDA` / `LLUVIA_MM_INVALIDA` por celda; `LLUVIA_INCONSISTENTE_EN_LA_FECHA {fecha, filas_si[], filas_no[]}` global si hay SI y NO el mismo día, gana SI). Una planilla nueva nace con esa lluvia; una existente creada por una importación se actualiza (`planillas[].lluvia_actualizada = true`); una del wizard no se toca (`LLUVIA_DIFIERE_DE_LA_PLANILLA {operacion_id, archivo {hubo, mm}, planilla {hubo, mm}}`). Cada `planillas[]` trae `origen`, `hubo_lluvia`, `cantidad_lluvia` (lo que la planilla tendrá tras el cargue) y `lluvia_archivo {hubo, mm, filas_si[], filas_no[]}`; cada fila trae `lluvia {hubo, mm}`.

**Operarios de contratista (PR-I2, columna `tercero`):** opcional en los dos archivos. Se resuelve por **NIT o cédula del tercero** (antes que por id, porque un NIT es un número), `{id} · razón social`, id o nombre único (`TERCERO_NO_ENCONTRADO`, `TERCERO_AMBIGUO {candidatos[]}`, advertencia `TERCERO_INACTIVO`). Con `tercero`, las cédulas de `documento` / `cuadrilla` se cruzan contra los **operarios de ese tercero** (`OPERARIO_NO_ENCONTRADO {documento, tercero_id}`, `OPERARIO_AMBIGUO {operario_ids[]}`, advertencia `OPERARIO_INACTIVO`), no contra los colaboradores; sin ella, una cédula de operario sigue siendo `EMPLEADO_NO_ENCONTRADO`. Una fila no mezcla colaboradores y operarios. Para un operario no corren vínculo, nóminas por colaborador ni novedades (la guarda `NOMINA_ABIERTA_EN_RANGO` solo mira colaboradores propios: lo del tercero se paga por el acta de su nómina). La matriz de campos y el valor usan el **tipo de pago y la tarifa pactados** con el tercero (`tercero_labor_precios`, escala de abono del tercero, `tercero_precios_cosecha` para el precio del lote y el año), como los bulk del wizard: sin piso de jornal mínimo (`SIN_TARIFA_TERCERO` → 0.00), la sublabor no aporta precio y un operario es siempre PRODUCCION. La tarjeta queda con `operario_id` y `tercero_id` (`empleado_id` nulo). En la respuesta: `fila.tercero {id, nombre, tipo_persona, documento, estado, resuelto_por: DOCUMENTO | ID | NOMBRE}`, cada persona lleva `tipo` (`COLABORADOR` | `OPERARIO`, este último con `tercero_id`), `calculo.tercero_id`, `por_persona[] {empleado_id | operario_id, tercero_id}` y el resumen cuenta `operarios` y `terceros`.

**Reglas de cada fila (jornales):** fecha pasada o de hoy (`FECHA_INVALIDA`, `FECHA_FUTURA`); cédula(s) (`DOCUMENTO_REQUERIDO`, `EMPLEADO_NO_ENCONTRADO`, `EMPLEADO_ELIMINADO`, `DOCUMENTO_AMBIGUO`, `DOCUMENTO_REPETIDO_EN_CELDA`; varias con `;` = grupo `jornal_grupos`, D3; con `tercero`: `OPERARIO_NO_ENCONTRADO`, `OPERARIO_AMBIGUO`); labor por id o nombre único (`LABOR_REQUERIDA`, `LABOR_NO_ENCONTRADA`, `LABOR_AMBIGUA {candidatos[]}`, `LABOR_ES_COSECHA`); actividad de la labor (`ACTIVIDAD_NO_ENCONTRADA`, `ACTIVIDAD_AMBIGUA`, `ACTIVIDAD_NO_PERTENECE_A_LABOR`); lote y sublote coherentes (`LOTE_NO_ENCONTRADO`, `LOTE_AMBIGUO`, `SUBLOTE_NO_ENCONTRADO`, `SUBLOTE_AMBIGUO`, `SUBLOTE_NO_PERTENECE_AL_LOTE`); insumo (`INSUMO_NO_ENCONTRADO`, `INSUMO_AMBIGUO`); **matriz de campos por labor** = la del wizard (`CANTIDAD_PALMAS_REQUERIDA`, `INSUMO_REQUERIDO`, `GRAMOS_REQUERIDOS`, `LOTE_O_SUBLOTE_REQUERIDO`, `DESCRIPCION_O_ACTIVIDAD_REQUERIDA`, `CAMPO_NO_APLICA {columna}`); números y textos (`PALMAS_INVALIDAS`, `GRAMOS_INVALIDOS`, `VALOR_TOTAL_INVALIDO`, `TEXTO_INVALIDO {columna, maximo}`); vínculo en la fecha (`SIN_VINCULO_EN_LA_FECHA {documento, motivo}`, misma regla que `COLABORADOR_SIN_CONTRATO_VIGENTE`); duplicados (`FILA_DUPLICADA_EN_ARCHIVO {filas[]}`). **Cosechas:** `SUBLOTE_REQUERIDO`, `GAJOS_O_KILOS_REQUERIDOS`, `GAJOS_INVALIDOS`, `KILOS_INVALIDOS`, `REFERENCIA_DUPLICADA {filas[] | cosecha_id}`; la cuadrilla puede ir vacía (D4).

**Advertencias por fila (no bloquean):** `PLANILLA_NUEVA {fecha, estado_final}`, `PLANILLA_EXISTENTE_NO_APROBADA {operacion_id}`, `PRECIO_ACTUAL_APLICADO {tipo_pago, valor_unitario}` (sin `valor_total` en el archivo: tarifa y modalidad de hoy), `VALOR_HISTORICO_APLICADO {valor_calculado_hoy}` (el `valor_total` del archivo reemplaza el cálculo), `EMPLEADO_FIJO_VALOR_CERO {empleado_id}`, las de los servicios de cálculo tal cual (`SIN_PRECIO_LABOR`, `SIN_RANGO_ABONO`, `JORNAL_MINIMO_APLICADO`, `SIN_TARIFA_TERCERO`, `SIN_PRECIO_COSECHA`, `SIN_TARIFA_COSECHA`), `FECHA_EN_NOMINA_CERRADA {colaboradores[], nominas[]}`, `FECHA_EN_NOMINA_ABIERTA`, `SIN_NOMINA_EN_FECHA {colaboradores[]}`, `NOVEDAD_EN_LA_FECHA {empleado_id, novedad}`, `LABOR_INACTIVA` / `LOTE_INACTIVO` / `SUBLOTE_INACTIVO` / `ACTIVIDAD_INACTIVA` / `INSUMO_INACTIVO` / `TERCERO_INACTIVO` / `OPERARIO_INACTIVO {operario_id}`, `PALMAS_SUPERAN_SUBLOTE {cantidad_palmas_sublote}`, `NOMBRE_DIFIERE_DE_LA_FICHA`, `NOMBRE_DIFIERE_DEL_CATALOGO {columna, texto, nombre_catalogo}`, `YA_CARGADA {jornal_id | jornal_grupo_id | cosecha_id}` (la fila se omite), `POSIBLE_DUPLICADO_EN_PLANILLA {id}`; cosechas: `COSECHA_SIN_CUADRILLA`, `GAJOS_EN_CERO`, `COSECHA_NO_LIQUIDABLE {motivos[]}` (`SIN_CUADRILLA`, `GAJOS_EN_CERO`, `SIN_PRECIO_ANIO`, `SIN_PROMEDIO_ANIO`).

**Advertencias globales (`data.advertencias[]`):** `NOMINA_ABIERTA_EN_RANGO {nominas[], fechas[], colaboradores[]}` (en `validar` siempre aviso; en `importar` con `estado_final = APROBADA` es el 409 salvo `forzar`), `SIN_NOMINA_EN_RANGO {fechas[]}`, `PLANILLAS_NUEVAS {cantidad, fechas[], estado_final}`, `PLANILLA_EXISTENTE_NO_APROBADA {operacion_id, fecha}` por borrador del wizard tocado, `PLANILLA_APROBADA_RECIBE_FILAS {operacion_id, fecha, origen}` por planilla aprobada que recibe filas, `LLUVIA_INCONSISTENTE_EN_LA_FECHA`, `LLUVIA_DIFIERE_DE_LA_PLANILLA` y, en el 201, `PLANILLA_CON_PERSONAL_SIN_REGISTRAR {fecha, operacion_id, cantidad}` por planilla que quedó aprobada (nueva o que recibió filas) con faltantes (detalle en `planillas[].faltantes`, shape de §7.1).

**Valor:** lo calculan los servicios de siempre con la configuración de hoy (`JornalCalculationService`, `CosechaCalculationService`: la cosecha toma el precio del lote del **año de la fecha**). Si la fila trae `valor_total`, se guarda ese como snapshot histórico y `valor_unitario` se deriva; en grupos es el total del grupo (cada miembro recibe total / N); un FIJO queda en 0.00 siempre. **La nómina paga la cosecha por gajos** (`gajos / N × promedio kg/gajo × precio del lote del año`), nunca por kilos: `liquidable` lo anticipa por fila.

**Respuesta de `validar` (200) y de `importar` (201):**

```json
{
  "data": {
    "tipo": "JORNALES",
    "estado_final": "APROBADA",
    "archivo": { "nombre": "jornales marzo 2025.xlsx", "formato": "XLSX", "separador": null, "codificacion": null, "filas_leidas": 3, "cabeceras_ignoradas": ["Supervisor"] },
    "resumen": {
      "filas": 3, "validas": 2, "con_error": 1, "ya_cargadas": 0,
      "planillas": { "total": 2, "nuevas": 1, "existentes": 1, "existentes_aprobadas": 0, "aprobadas": 0, "aprobadas_que_recibieron_filas": 0 },
      "colaboradores": 3, "operarios": 0, "terceros": 0, "jornales": 1, "grupos": 1, "cosechas": 0,
      "valor_total": "22000.00", "advertencias": 6
    },
    "planillas": [
      { "fecha": "2025-03-04", "operacion_id": null, "estado": null,       "origen": null,     "nueva": true,  "estado_final": "APROBADA", "filas": 2, "filas_ok": 2, "hubo_lluvia": true,  "cantidad_lluvia": "12.50", "lluvia_archivo": { "hubo": true, "mm": "12.50", "filas_si": [2], "filas_no": [] } },
      { "fecha": "2025-03-05", "operacion_id": 812,  "estado": "BORRADOR", "origen": "MANUAL", "nueva": false, "estado_final": "BORRADOR", "filas": 1, "filas_ok": 0, "hubo_lluvia": false, "cantidad_lluvia": null,    "lluvia_archivo": { "hubo": null, "mm": null, "filas_si": [], "filas_no": [] } }
    ],
    "filas": [
      {
        "fila": 2, "estado": "OK", "fecha": "2025-03-04", "lluvia": { "hubo": true, "mm": "12.50" }, "documento": "1098765432", "tercero": null,
        "personas": [{ "tipo": "COLABORADOR", "id": 10, "documento": "1098765432", "nombre_completo": "Juan Pérez", "modalidad_pago": "PRODUCCION", "estado": true, "fecha_retiro": null }],
        "grupo": false,
        "labor":   { "id": 13, "nombre": "Plateo", "categoria": "PALMA", "tipo": "PLATEO", "tipo_pago": "POR_PALMA", "estado": true, "resuelto_por": "ID" },
        "actividad": null,
        "lote":    { "id": 1, "nombre": "Lote 1", "estado": true, "resuelto_por": "SUBLOTE" },
        "sublote": { "id": 3, "nombre": "Lote 1.1", "lote_id": 1, "cantidad_palmas": 240, "estado": true, "resuelto_por": "ID" },
        "insumo": null,
        "datos": { "cantidad_palmas": 240, "gramos_por_palma": null, "descripcion": null, "nombre_trabajo": null, "ubicacion": null, "observacion": null },
        "calculo": { "tipo_pago": "POR_PALMA", "tercero_id": null, "valor_unitario": "50.00", "precio_insumo_snapshot": null, "valor_total": "12000.00", "origen_valor": "CALCULADO", "valor_archivo": null, "valor_calculado_hoy": "12000.00",
                     "por_persona": [{ "empleado_id": 10, "operario_id": null, "tercero_id": null, "documento": "1098765432", "modalidad_pago": "PRODUCCION", "valor_unitario": "50.00", "valor_total": "12000.00", "sync_uuid": "6f0c…" }] },
        "omitida": false,
        "errores": [],
        "advertencias": [
          { "code": "PLANILLA_NUEVA", "mensaje": "No existe planilla del 2025-03-04: se creará en APROBADA.", "fecha": "2025-03-04", "estado_final": "APROBADA" },
          { "code": "PRECIO_ACTUAL_APLICADO", "mensaje": "La fila no trae valor_total: se liquidó con la tarifa vigente hoy de 'Plateo' (POR_PALMA, $50.00 por palma).", "tipo_pago": "POR_PALMA", "valor_unitario": "50.00" },
          { "code": "SIN_NOMINA_EN_FECHA", "mensaje": "Ninguna nómina de 1 colaborador(es) cubre el 2025-03-04: …", "colaboradores": [10] }
        ]
      },
      {
        "fila": 3, "estado": "OK", "fecha": "2025-03-04", "grupo": true,
        "personas": [{ "id": 10, "...": "..." }, { "id": 11, "...": "..." }, { "id": 12, "...": "..." }],
        "labor": { "id": 13, "...": "..." }, "sublote": { "id": 5, "...": "..." },
        "datos": { "cantidad_palmas": 300, "...": "..." },
        "calculo": { "tipo_pago": "POR_PALMA", "valor_unitario": "50.00", "valor_total": "15000.00", "origen_valor": "CALCULADO",
                     "por_persona": [{ "empleado_id": 10, "valor_total": "5000.00" }, { "empleado_id": 11, "modalidad_pago": "FIJO", "valor_total": "0.00" }, { "empleado_id": 12, "valor_total": "5000.00" }] },
        "errores": [],
        "advertencias": [{ "code": "EMPLEADO_FIJO_VALOR_CERO", "mensaje": "Ana López es FIJO: su jornal en el grupo queda en 0.00 (cobra por salario base).", "empleado_id": 11 }]
      },
      {
        "fila": 4, "estado": "OK", "fecha": "2025-03-04", "documento": "80000001; 80000002", "grupo": true,
        "tercero": { "id": 2, "nombre": "Cuadrillas del Sur SAS", "tipo_persona": "JURIDICA", "documento": "900123456-7", "estado": true, "resuelto_por": "DOCUMENTO" },
        "personas": [{ "tipo": "OPERARIO", "id": 7, "documento": "80000001", "nombre_completo": "Pedro Pérez", "modalidad_pago": "PRODUCCION", "estado": true, "fecha_retiro": null, "tercero_id": 2 }, { "tipo": "OPERARIO", "id": 8, "...": "..." }],
        "labor": { "id": 13, "...": "..." }, "sublote": { "id": 5, "...": "..." },
        "calculo": { "tipo_pago": "POR_PALMA", "tercero_id": 2, "valor_unitario": "60.00", "valor_total": "24000.00", "origen_valor": "CALCULADO",
                     "por_persona": [{ "empleado_id": null, "operario_id": 7, "tercero_id": 2, "valor_total": "12000.00" }, { "empleado_id": null, "operario_id": 8, "tercero_id": 2, "valor_total": "12000.00" }] },
        "errores": [],
        "advertencias": [{ "code": "PRECIO_ACTUAL_APLICADO", "mensaje": "La fila no trae valor_total: se liquidó con la tarifa pactada hoy con el tercero para 'Plateo' (POR_PALMA, $60.00 por palma).", "tipo_pago": "POR_PALMA", "valor_unitario": "60.00", "tercero_id": 2 }]
      },
      {
        "fila": 5, "estado": "ERROR", "fecha": "2025-03-05", "personas": [], "labor": null, "sublote": null,
        "errores": [
          { "code": "EMPLEADO_NO_ENCONTRADO", "mensaje": "Columna documento: no hay un colaborador con documento 99999 en la finca.", "columna": "documento", "documento": "99999" },
          { "code": "LABOR_AMBIGUA", "mensaje": "Columna labor: Hay 2 labor(s) que se llaman \"Limpieza\": escriba el id (21, 34).", "columna": "labor", "candidatos": [{ "id": 21, "nombre": "Limpieza", "estado": true }, { "id": 34, "nombre": "Limpieza", "estado": true }] }
        ],
        "advertencias": [{ "code": "PLANILLA_EXISTENTE_NO_APROBADA", "mensaje": "La planilla del 2025-03-05 ya existía en BORRADOR (#812): …", "operacion_id": 812, "fecha": "2025-03-05" }]
      }
    ],
    "advertencias": [
      { "code": "NOMINA_ABIERTA_EN_RANGO", "mensaje": "2 fecha(s) del archivo caen en nómina(s) abierta(s) (Marzo 2025 Q1) de 3 colaborador(es). Con estado_final APROBADA la importación se rechazará (409) salvo forzar: esa liquidación pagaría estas tarjetas.", "nominas": [{ "id": 77, "etiqueta": "Marzo 2025 Q1", "inicio": "2025-03-01", "fin": "2025-03-15", "estado": "BORRADOR" }], "fechas": ["2025-03-04", "2025-03-05"], "colaboradores": [10, 11, 12] },
      { "code": "PLANILLAS_NUEVAS", "mensaje": "1 planilla(s) nueva(s) se crearán en APROBADA.", "cantidad": 1, "fechas": ["2025-03-04"], "estado_final": "APROBADA" },
      { "code": "PLANILLA_EXISTENTE_NO_APROBADA", "mensaje": "La planilla del 2025-03-05 ya existía en BORRADOR: se le agregan las filas y sigue en BORRADOR (apruébela en el wizard o con aprobar-rango).", "operacion_id": 812, "fecha": "2025-03-05" }
    ]
  }
}
```

Para `tipo = COSECHAS` cada fila trae `lote`, `sublote`, `cosecha {gajos, kilos, referencia, observacion}`, `tercero`, `cuadrilla[]` (personas con `tipo`), `calculo {anio, tercero_id, precio_cosecha, promedio_kg_gajo, valor_total, origen_valor, valor_archivo, valor_calculado_hoy, por_persona[] {empleado_id, operario_id, tercero_id, documento, valor_calculado, peso_calculado}}` y `liquidable {ok, motivos[]}`; el resumen cuenta `cosechas`.

En el **201** cada fila trae además `jornal_id` + `jornales[] {empleado_id, operario_id, tercero_id, id}` (individual), `jornal_grupo_id` + `jornales[]` (grupo) o `cosecha_id` + `cuadrilla[] {empleado_id, operario_id, tercero_id, id}` (las `omitida: true` traen los ids de lo ya cargado); `planillas[].operacion_id` lleno, `planillas[].estado` real tras el cargue, `planillas[].hubo_lluvia` / `cantidad_lluvia` / `lluvia_actualizada`, `planillas[].faltantes {colaboradores_faltantes[], operarios_faltantes[]}` en las que quedaron aprobadas (null en las demás) y `planillas[].enlaces.wizard = "operaciones/{id}/wizard-init"`; `resumen.insertadas`, `resumen.omitidas_ya_cargadas`, `resumen.planillas.aprobadas`, `resumen.planillas.aprobadas_que_recibieron_filas`; `cargue {archivo, nombre_original, cargado_por, cargado_at, tipo, estado_final, forzado, filas, insertadas, omitidas, planillas_nuevas, planillas_aprobadas, planillas_aprobadas_que_recibieron_filas}`; `message` resume el cargue y `advertencias` (raíz) repite `data.advertencias`. En el **422** `OPERACIONES_ARCHIVO_CON_ERRORES` y en el **409** `NOMINA_ABIERTA_EN_RANGO`, `data` es exactamente la tabla de `validar`.

**Guía de pantalla:** selector de tipo (Jornales / Cosechas) → "Descargar plantilla" (xlsx y csv) → selector de archivo y de `estado_final` → `validar` → tabla de filas (fecha, personas, labor o sublote, valor, estado OK / ERROR, errores y advertencias desplegables) + panel de planillas (fecha, nueva o existente, estado final, lluvia del día) + banner con las advertencias globales → "Importar" habilitado solo con `resumen.con_error = 0` → al 201, lista de planillas con su estado (aprobadas, las que ya estaban aprobadas y recibieron filas, y las que siguen en BORRADOR por ser del wizard), faltantes por fecha y enlace al wizard. **Orden recomendado para un mes:** primero un archivo, luego el otro, los dos con `estado_final = APROBADA`: el segundo entra en las planillas que creó el primero con el aviso `PLANILLA_APROBADA_RECIBE_FILAS`. Si `validar` trae `NOMINA_ABIERTA_EN_RANGO`, mostrar el aviso antes de "Importar" y ofrecer "Importar en BORRADOR" o "Forzar" según el permiso. **Regla para el cliente:** un período que se vaya a liquidar en el sistema se carga completo (jornales, cosechas y novedades), y no se crean nóminas sobre períodos históricos hasta cargar los pagos.

### 13.1 Aprobación por rango (`POST operaciones/aprobar-rango`, PR-I2)

Permiso `operaciones.aprobar`. Body JSON `{ "fecha_desde": "2025-03-01", "fecha_hasta": "2025-03-31", "solo_importadas": true, "forzar": false }` (máximo 366 días). Aprueba en bloque las planillas **BORRADOR** del rango —por defecto solo las de `origen = IMPORTACION` (importadas con `estado_final = BORRADOR`); con `solo_importadas = false` también los borradores del wizard— con **la misma aprobación** de `POST operaciones/{id}/aprobar` (cascada de horas extra y ausencias PENDIENTE, auditoría EDITAR por planilla y `APROBAR_RANGO` global). Antes de tocar nada: **409 `NOMINA_ABIERTA_EN_RANGO {nominas[], fechas[], colaboradores[]}`** si alguna fecha cae en nómina ABIERTA de algún colaborador de esas planillas, salvo `forzar`. Respuesta 200:

```json
{
  "message": "2 planilla(s) aprobada(s)",
  "data": {
    "aprobadas": 2,
    "planillas": [
      { "fecha": "2025-03-04", "operacion_id": 801, "origen": "IMPORTACION", "estado": "APROBADA", "aprobaciones_cascada": { "horas_extra": 0, "ausencias": 0 }, "enlaces": { "wizard": "operaciones/801/wizard-init" }, "faltantes": { "colaboradores_faltantes": [ { "id": 11, "nombre_completo": "Ana López", "documento": "52000001", "modalidad_pago": "FIJO" } ] } }
    ],
    "omitidas": []
  },
  "advertencias": [
    { "code": "PLANILLA_CON_PERSONAL_SIN_REGISTRAR", "mensaje": "1 colaborador(es) con contrato vigente no aparecen en esta planilla. …", "message": "…", "detalle": { "colaboradores_faltantes": [ "…" ] }, "fecha": "2025-03-04", "operacion_id": 801 }
  ]
}
```

Sin planillas BORRADOR en el rango responde 200 con `aprobadas: 0`.
