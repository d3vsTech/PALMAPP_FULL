# API — Nómina

> Guía para el frontend. Cubre el flujo completo de Nómina: crear período (quincenal/mensual), agregar empleados activos, liquidar empleado por empleado (FIJO o VARIABLE) con cálculo automático de deducciones legales colombianas, generar desprendible (PDF / WhatsApp), y cerrar la nómina como evento inmutable que liquida ausencias y horas extras del período.
>
> **Vacaciones (PR-L8).** Las vacaciones las liquida el módulo de Liquidaciones ([API_LIQUIDACIONES.md §10](./API_LIQUIDACIONES.md)) con su propio comprobante `VAC-n`. Con `modo_pago = DIRECTO` (el único modo hasta PR-L14) el módulo también las paga y la nómina solo las **neutraliza**, sin devengado nuevo: sus días nunca son faltas, al FIJO le salen del `salario × días/30` (y del auxilio y del tope del IBC), el domingo o festivo dentro del rango queda `SUSPENDIDO_VACACIONES` y el desprendible lleva una línea informativa. Campos aditivos `dias_vacaciones`, `detalle_vacaciones[]` y `total_recargo_nocturno` en `nomina_empleado`. Sin vacaciones liquidadas, **ninguna nómina cambia**.
>
> **Vacaciones pagadas en la nómina (PR-L15, 2026-10-07; [PLAN_VACACIONES_PAGO_NOMINA.md](./PLAN_VACACIONES_PAGO_NOMINA.md)).** Una vacación liquidada con **`modo_pago = NOMINA`** además **se paga aquí**: cada nómina que cubre el disfrute suma `total_vacaciones` (= `valor_dia` del comprobante × días comerciales del tramo) al devengado y al IBC, sus días vuelven al piso del SMLV, la compensación en dinero (CST 189) va en `total_vacaciones_compensadas` fuera del IBC y dentro del neto en la nómina que contiene `fecha_inicio`, el desprendible valoriza la línea y el **cierre** paga los tramos (acumula `vacaciones.total_pagado` y deja la vacación `PAGADA` cuando completa el total; `data.vacaciones_pagadas[]`, 409 `VACACIONES_DESACTUALIZADAS_EN_NOMINA`). Claves aditivas en el preview y la fila (§5.1, §5.3): `total_vacaciones`, `total_vacaciones_compensadas`, `dias_vacaciones_pagados` y `detalle_vacaciones[]` enriquecido (`modo_pago`, `dias_pago`, `dias_remunerados`, `valor_tramo`, `paga_dinero_aqui`, `valor_dinero`, `pagada_aqui`). Regla de oro: **sin vacaciones `NOMINA` las columnas nuevas valen 0 y ninguna nómina cambia** (§9.10).
>
> **Resumen en el listado (2026-10-07).** `GET /nominas` trae por fila un bloque `resumen` (devengado **con auxilio de transporte**, deducciones, neto, progreso `liquidados_count / empleados_count` y la marca `estimado`) con lo real de las filas liquidadas más una proyección de las pendientes, para que la tabla "Nóminas Creadas" se pinte con **una sola petición** y sin abrir `GET /nominas/{id}` por cada borrador ([§2.2](#22-listado-tabla-nóminas-creadas)). Los operarios de terceros cuentan pero no suman dinero. De paso, la proyección del FIJO que ya devolvían `GET /nominas/{id}` y `empleados-disponibles` en `salario_base` ahora tiene techo en los días del período (una quincena de 16 días calendario proyecta 15/30), igual que liquida.
>
> **Cifras unificadas de la fila pendiente (2026-12-30; [ENTREGA_FRONT_NOMINA_CIFRAS_UNIFICADAS.md](./ENTREGA_FRONT_NOMINA_CIFRAS_UNIFICADAS.md)).** El `salario_base` de `empleados-disponibles` ([§3.1](#31-colaboradores-disponibles)) y el de una fila pendiente en `GET /nominas/{id}` ([§2.4](#24-detalle)) ya no son estimaciones aparte: salen del mismo `previewLiquidacion()` que usa el editor (§5.1). Un FIJO con días descontados deja de mostrar la quincena completa en esas dos pantallas, y el de PRODUCCION ya trae el complemento a salario mínimo. El bloque `proyeccion` del detalle suma días, devengado, auxilio, deducciones y neto, de modo que la tabla se pinta sin pedir el preview fila por fila. El bloque `resumen` del listado `GET /nominas` ([§2.2](#22-listado-tabla-nóminas-creadas)) también suma el preview de cada fila pendiente, así que cuadra con el detalle; la marca `estimado` se conserva y ahora significa que el total todavía puede moverse.
>
> **Importación masiva de nóminas históricas (PR-P1, 2026-10-16; [PLAN_IMPORTACION_NOMINAS.md](./PLAN_IMPORTACION_NOMINAS.md)).** Los períodos que el cliente pagó antes de usar el sistema entran por archivo (`GET nominas/importar/plantilla` → `POST nominas/importar/validar` → `POST nominas/importar`, permiso `nomina.importar`, §16) como **nóminas reales CERRADAS con `origen = IMPORTACION`** y filas LIQUIDADO con los valores del archivo como snapshot (devengado total + desglose opcional, deducciones y bonificaciones como conceptos, `gajos_liquidados` y `promedio_kg_gajo` nuevos en `nomina_empleado`). Las prestaciones los leen sin cambios; el desprendible dice `historico: true` (§6.2); una importada se borra con `nomina.importar` (§2.5). Sin archivo cargado **ninguna nómina cambia**.
>
> **Auxilio de transporte por días servidos (PR-N6 del módulo Novedades, 2026-10-01).** El subsidio se prorratea por `dias_auxilio_transporte` = `dias_trabajados` **más** los días de ausencias remuneradas cuyo motivo tiene `afecta_auxilio_transporte = false` (por defecto permiso remunerado, calamidad doméstica y luto; paramétrico por tenant en [API_PARAMETRICAS.md §16](./API_PARAMETRICAS.md)). Con todos los motivos en `true` —el estado de todo tenant antes de PR-N6— el número es igual a `dias_trabajados` y **ninguna nómina cambia**. Claves aditivas en el preview (§5.1), columna `nomina_empleado.dias_auxilio` (§5.3, §11), `dias_auxilio_transporte` en el desprendible (§6.2, §6.3) y fórmula en §9.3.
>
> **Acta de contratista calculada (2026-10-24).** La fila de `nomina_tercero` nace en ceros al agregar operarios (paso 4) y solo `POST /nominas/{id}/terceros/{tercero}/liquidar` la calcula (`calculada_at`). Un acta sin calcular **se puede ver y recibir descuentos, pero no se paga ni se imprime**: `registrar-pago` y el PDF responden `409 ACTA_NO_CALCULADA`; `terceros-actas` y el detalle traen `calculada` / `calculada_at` (§7.1, §7.2). Flujo obligatorio: agregar operarios → descuentos (si los hay) → **liquidar** → registrar pago → PDF (§7.9). Cambio de contrato único: el 409 en las dos operaciones. El `Retry-After` del 429 de autenticación ya se expone por CORS.
>
> **Promedio del lote: la medición manda y el baseline es el último recurso (2026-11-11).** El promedio automático de un lote en el período ya **no** promedia el baseline del admin con las mediciones (el baseline del 1 de mayo diluía la única medición de la quincena) y, cuando el período no tiene mediciones, toma **la última medición anterior del lote** en vez de saltar al baseline (Siembra 2012 pagaba 12,30 del baseline teniendo 12,2868 medido en abril). El baseline solo aplica a un lote que nunca se ha pesado. Misma regla en el pago, el cierre, el acta, el desprendible, Validar Cosecha, la Planilla Diaria y el promedio que congela un viaje mixto al finalizar (antes ese iba al revés). Para el front: `promedios_por_lote[].origen` gana el valor `ULTIMO_PROMEDIO_LOTE`, pierde `MIXTO` y puede ser `null`; el aviso del "cero falso" aplica a todo `origen` distinto de `BASCULA` (§4.1). Las nóminas LIQUIDADAS que se reliquiden pueden cambiar de valor; las CERRADAS conservan su snapshot.
>
> **Jornal único por día (2026-11-28; [PLAN_JORNAL_UNICO_DIARIO.md](./PLAN_JORNAL_UNICO_DIARIO.md)).** Cuando un colaborador PRODUCCION tiene **varias labores `JORNAL_FIJO` el mismo día** (de palma o de finca), la nómina paga **una sola: la de mayor valor**; las demás quedan registradas y pagan `0` ("absorbidas"). Las `POR_PALMA` y la cosecha se siguen sumando todas. Rige por empresa desde `jornal_unico_diario_desde` (`GET/PUT /configuracion/nomina`; `null` = apagada, todo igual que antes); no aplica a operarios de tercero ni a días anteriores a esa fecha. `total_jornales` ya viene neto; el preview suma el bloque `jornal_unico_diario` y la advertencia `JORNALES_MISMO_DIA_UNIFICADOS` (§5.1), y en el resumen de trabajo / desprendible **`jornal` y `subtotal_jornal` pasan a ser lo pagado** (§5.2). Entrega para el front: [ENTREGA_FRONT_JORNAL_UNICO_DIARIO.md](./ENTREGA_FRONT_JORNAL_UNICO_DIARIO.md).
>
> **Jornal o cosecha en días de vacación: la nómina sugiere interrumpir y el cierre lo exige (PR-V2 de [PLAN_VACACIONES_INTERRUPCION.md](./PLAN_VACACIONES_INTERRUPCION.md), 2026-11-19).** Cuando la planilla registra trabajo en días que una vacación del sistema ya pagó, o el colaborador se reintegró antes (CST art. 188) o la planilla está mal. La advertencia `VACACIONES_CON_TRABAJO_REGISTRADO` (§5.1) trae ahora `fecha_reintegro_sugerida` (el primer día trabajado dentro del disfrute), `enlaces.interrumpir` (el preview de la interrupción de [API_LIQUIDACIONES.md §10.16](./API_LIQUIDACIONES.md) con esa fecha) y el detalle por vacación en `vacaciones[]`; y `POST /nominas/{id}/cerrar` (también el cierre automático) responde **409 `NOMINA_CON_VACACION_TRABAJADA`** con `colaboradores[]` mientras exista jornal o cosecha en días de vacación del sistema dentro del período (§6.1, paso 3-ter), porque después de cerrar los días devueltos quedan en una nómina inmutable y la interrupción ya no es posible. Es el primer bloqueo **forzable** del cierre: `{ "forzar": true, "motivo_forzado": "…" }` lo salta (la planilla puede tener razón: un día suelto que sí se trabajó) y el 200 trae `forzado {motivo, bloqueos[]}`, auditado. `paso-4-checklist.bloqueos_cierre[]` lo anticipa con `forzable: true`. Sin trabajo en días de vacación **ninguna nómina cambia**.

>
> **Complemento de salario mínimo opcional y garantía por mes (2026-12-01; [PLAN_COMPLEMENTO_SMLV_OPCIONAL.md](./PLAN_COMPLEMENTO_SMLV_OPCIONAL.md)).** El complemento SMLV del colaborador PRODUCCION (CST 145-146) deja de ser obligatorio nómina por nómina: el liquidador decide por fila con **`aplicar_complemento_smlv`** (`POST /liquidar` y `GET /preview?aplicar_complemento_smlv=0|1`), y el preview trae el bloque **`garantia_smlv`** (decisión, lo que habría pagado, acumulado del mes y base de cotización; §5.1). La nómina que **cierra el mes** (su `fecha_fin` es el último día del mes) mide el piso sobre el **mes acumulado**: paga lo que le falta al mes, no a la quincena (§9.2). El valor inicial del interruptor sale de `complemento_smlv_modo` (`GET/PUT /configuracion/nomina`): `POR_PERIODO` (default, siempre encendido: **ninguna nómina cambia**) o `CIERRE_DE_MES` (apagado salvo en la nómina que cierra el mes). Avisos nuevos `COMPLEMENTO_SMLV_NO_APLICADO`, `GARANTIA_MINIMO_MES_NO_CUMPLIDA` y `GARANTIA_MINIMO_MES_INCOMPLETA`; el cierre responde **409 `NOMINA_BAJO_MINIMO_MENSUAL`** forzable con `forzar` y **motivo opcional** (§6.1, 3-quater). Salud y pensión siguen cotizando sobre el mínimo aunque el complemento esté apagado (§9.4). Entrega para el front: [ENTREGA_FRONT_COMPLEMENTO_SMLV.md](./ENTREGA_FRONT_COMPLEMENTO_SMLV.md).
>
> **Planillas sin aprobar el mismo día que otra ya aprobada (2026-12-01; [RIESGO_PLANILLAS_EN_BORRADOR_NOMINA.md](./RIESGO_PLANILLAS_EN_BORRADOR_NOMINA.md)).** Desde la planilla por predio un día puede tener una planilla APROBADA (Finca A) y otra en BORRADOR (Finca B). Ese día es laborable para toda la empresa, pero la nómina solo ve el trabajo de las planillas aprobadas: a quien solo aparece en la que sigue en borrador le figura **inasistencia** (pierde el día y puede perder el dominical). **El cálculo no cambia**; cambian los avisos y el cierre. La advertencia `PLANILLAS_SIN_APROBAR_EN_EL_RANGO` del preview (§5.1) distingue ahora esos **días mixtos** (`dias_mixtos`, `fechas_mixtas[]`, `detalle[]` por fecha y predio, `colaborador_en_borrador[]`, `bloquea_cierre`) y su texto ya no dice que "no cuentan como laborables" cuando sí cuentan. `POST /nominas/{id}/cerrar` (también el cierre automático) responde **409 `NOMINA_CON_PLANILLAS_EN_BORRADOR`** con `colaboradores[]` mientras algún colaborador propio de la nómina esté registrado en la planilla sin aprobar de un día mixto del período (§6.1, 3-quinquies); es **forzable con motivo obligatorio**. Los días sin ninguna planilla aprobada siguen solo avisando. Un tenant con una sola planilla por día **no ve ningún cambio**. Entrega para el front: [ENTREGA_FRONT_PLANILLAS_EN_BORRADOR_NOMINA.md](./ENTREGA_FRONT_PLANILLAS_EN_BORRADOR_NOMINA.md).
>
> **Gajos sin despachar: el aviso dice qué se paga y qué no (2026-12-10).** Una cosecha que nunca se cargó a un camión se liquida **completa** (sin reconteo se paga lo reportado), pero el aviso decía "se pagarán 0 de 159" y sumaba los clavijos de otras cosechas ("168 gajos en 1 cosecha"). **El cálculo no cambia**; cambia lo que se informa: `alertas_cosecha` trae por cosecha `gajos_a_liquidar`, `gajos_fuera_de_liquidacion`, `se_liquida_completa` y `mensaje`, y en la raíz `total_gajos_pendientes_alta`, `total_gajos_fuera_de_liquidacion_alta` y `mensaje`; la `advertencia` de liquidar/cerrar cuenta solo las cosechas `ALTA` y su texto distingue los dos casos; Validar Cosecha suma `gajos_fuera_de_liquidacion` y `total_gajos_fuera_de_liquidacion` ([§4.4](#qué-se-paga-y-qué-no-2026-12-10)). Entrega para el front: [ENTREGA_FRONT_ALERTA_GAJOS_SIN_DESPACHAR.md](./ENTREGA_FRONT_ALERTA_GAJOS_SIN_DESPACHAR.md).
>
> **El cierre ya no marca como pagada una novedad que la fila no leyó (2026-12-16; [PLAN_CORRECCION_AUDITORIA_BACKEND.md §11](./PLAN_CORRECCION_AUDITORIA_BACKEND.md)).** Al cerrar, toda hora extra y ausencia aprobada del período queda `LIQUIDADA` en esa nómina. Antes se elegían por rango y estado: una ausencia aprobada **después** de liquidar la fila (nace aprobada con soporte, o se aprueba en cascada al aprobar una planilla que estaba en borrador) quedaba "pagada" sin haber entrado a ningún total, y ya no volvía a ninguna nómina. Ahora cada fila guarda al liquidarse qué horas extra y ausencias leyó, y `POST /nominas/{id}/cerrar` (también el cierre automático) responde **409 `NOVEDADES_DESACTUALIZADAS_EN_NOMINA`** con `nomina_empleado_ids[]` y `colaboradores[]` cuando las de hoy son otras (§6.1, paso 3-sexies). Se resuelve **volviendo a liquidar** esas filas; **no es forzable**. `paso-4-checklist.bloqueos_cierre[]` lo anticipa. **El cálculo no cambia** y las filas liquidadas antes de este cambio no se comparan. Entrega para el front: [ENTREGA_FRONT_NOVEDADES_DESACTUALIZADAS_NOMINA.md](./ENTREGA_FRONT_NOVEDADES_DESACTUALIZADAS_NOMINA.md).
>
> **Salario mínimo y auxilio del año de la nómina (2026-12-14; [PLAN_CORRECCION_AUDITORIA_BACKEND.md §9](./PLAN_CORRECCION_AUDITORIA_BACKEND.md)).** La nómina se liquida con el salario mínimo y el auxilio de transporte **del año de su `fecha_fin`**, no con los que la finca tenga configurados el día que se liquida: la segunda quincena de diciembre se liquida en enero, cuando la finca ya subió sus constantes. Para el año vigente de la finca nada cambia. El preview trae el bloque **`parametros_legales`** y, cuando el año no es el vigente, un aviso en `advertencias[]` (§5.1). La fila guarda además `auxilio_transporte_snapshot` (§11). Regla completa: [API_PARAMETRICAS §14](./API_PARAMETRICAS.md).
>
> **Liquidar sin descontar salud o pensión, una a una (2026-12-30).** La ley obliga a descontar salud y pensión; aun así la finca puede decidir, **por colaborador y por nómina**, no hacer uno de esos descuentos. El preview marca cada deducción legal con `clave`, `excluido` y `valor_no_descontado` y trae el bloque **`exclusion_deducciones_legales`**; se simula con `GET /preview?excluir_deducciones_legales=SALUD,PENSION` y se guarda con **`excluir_deducciones_legales`** + **`motivo_exclusion_deducciones`** en `POST /liquidar` (§5.1, §5.3). Solo sube el neto: devengado, base de cotización y prestaciones no cambian. Exige el permiso nuevo **`nomina.excluir_deducciones`**; el motivo es **opcional**. Queda guardado en la fila (qué, cuánto, quién, cuándo y el motivo si se escribió) y en la bitácora (`EXCLUIR_DEDUCCION_LEGAL` / `RESTABLECER_DEDUCCION_LEGAL`), y el preview lo avisa con `DEDUCCIONES_LEGALES_EXCLUIDAS`. Regla completa en [§9.4](#94-salud-y-pensión). Sin exclusiones **ninguna nómina cambia**. Deploy: migración `2026_12_30_000001` + `php artisan db:seed --class=AddNominaExcluirDeduccionesPermissionSeeder`. Entrega para el front: [ENTREGA_FRONT_EXCLUIR_DEDUCCIONES_LEGALES.md](./ENTREGA_FRONT_EXCLUIR_DEDUCCIONES_LEGALES.md).
>
> **Validar Cosecha solo se exige a la nómina que tiene cosecheros (2026-12-12).** Con varias nóminas en la misma quincena, la de los colaboradores que no cosecharon (administrativos, operarios de un contratista sin cosecha) seguía viendo "falta validar cosecha": `paso-4-checklist` calculaba `requiere_validacion_cosecha` para toda la finca, mientras el cierre ya lo acotaba a los colaboradores de la nómina. Ahora los dos usan la misma regla y `GET /validar-cosecha` también la devuelve (`requiere_validacion_cosecha`, aditivo), para que el wizard pueda saltar el paso ([§3.6](#36-checklist-del-paso-4-del-wizard--get-nominasidpaso-4-checklist), [§4.1](#41-bundle-de-comparación), [§4.3](#43-confirmar-validación)). **Ningún cálculo ni cierre cambia**: lo que cerraba sigue cerrando y lo que se bloqueaba se sigue bloqueando. Entrega para el front: [ENTREGA_FRONT_VALIDAR_COSECHA_POR_NOMINA.md](./ENTREGA_FRONT_VALIDAR_COSECHA_POR_NOMINA.md).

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
| Ver nóminas, indicadores, desprendibles | `nomina.ver` |
| Crear nómina | `nomina.crear` |
| Editar período / agregar/quitar empleados | `nomina.editar` |
| Eliminar nómina BORRADOR (sin filas liquidadas) | `nomina.eliminar` |
| Liquidar empleado / re-liquidar (la última liquidación cierra la nómina sola, §6.1) | `nomina.liquidar` |
| Cerrar nómina manualmente (`POST /cerrar`) | `nomina.cerrar` |
| Registrar pago a tercero | `nomina.pagar-tercero` |
| Importar nóminas históricas (pagos hechos fuera del sistema) y borrar lo importado (§16) | `nomina.importar` |
| Ver catálogo de conceptos | `nomina-conceptos.ver` |
| CRUD de conceptos paramétricos | `nomina-conceptos.gestionar` |

**Formato de errores:**
```json
{ "message": "Mensaje legible", "code": "CODIGO_OPCIONAL", "errors": { "campo": ["detalle"] } }
```

Códigos especiales del módulo:

| Código | HTTP | Cuándo |
|---|---|---|
| `NOMINA_DUPLICADA` | 409 | Ya existe una nómina con (tenant, año, mes, quincena) y el body **no** trae `permitir_multiple: true`. La respuesta incluye `nominas_existentes[]` para que el front ofrezca crear una adicional. Ver [§2.6](#26-varias-nóminas-en-un-mismo-período). |
| `COLABORADOR_EN_NOMINA_SOLAPADA` | 201 ⚠ / 409 | Un colaborador ya está en otra nómina cuyos días se cruzan. Al agregar colaboradores viaja como `omitidos[]` dentro de un 201 (éxito parcial); al mover el período de una nómina con `PUT` es un 409 que bloquea. Ver [§2.6](#26-varias-nóminas-en-un-mismo-período). |
| `TERCERO_EN_NOMINA_SOLAPADA` | 201 ⚠ | El contratista del operario ya tiene gente en una nómina con días cruzados. Viaja en `omitidos[]`: un tercero no se parte entre dos nóminas del mismo período. |
| `NOMINA_CERRADA` | 409 | Intento de mutar una nómina que ya está CERRADA. |
| `NOMINA_CON_LIQUIDADOS` | 409 | Intento de editar/eliminar una nómina que tiene empleados ya LIQUIDADOS. |
| `NOMINA_CON_PENDIENTES` | 409 | Intento de cerrar una nómina con empleados aún PENDIENTES. |
| `NOMINA_CON_VACACION_TRABAJADA` | 409 | 🆕 **PR-V2 (2026-11-19):** intento de cerrar con jornal o cosecha registrados en días de una vacación del sistema dentro del período. Trae `colaboradores[]` y `forzable: true`; es el único bloqueo del cierre que se salta con `forzar` + `motivo_forzado`. Ver [§6.1](#61-cerrar-nómina) paso 3-ter. |
| `NOMINA_CON_PLANILLAS_EN_BORRADOR` | 409 | 🆕 **(2026-12-01):** intento de cerrar con colaboradores de la nómina registrados en una planilla **sin aprobar** de un día que ya tiene otra planilla aprobada (día mixto). Trae `colaboradores[]`, `fechas[]`, `forzable: true` y `motivo_requerido: true`. Ver [§6.1](#61-cerrar-nómina) paso 3-quinquies. |
| `NOVEDADES_DESACTUALIZADAS_EN_NOMINA` | 409 | 🆕 **(2026-12-16):** intento de cerrar con filas que se liquidaron con horas extra o ausencias distintas de las que hay hoy (aprobadas, rechazadas, borradas o editadas después de liquidar la fila). Trae `nomina_empleado_ids[]` y `colaboradores[]`. **No es forzable**: se resuelve re-liquidando esas filas. Ver [§6.1](#61-cerrar-nómina) paso 3-sexies. |
| `MOTIVO_FORZADO_REQUERIDO` | 422 | `forzar: true` sin `motivo_forzado` al cerrar, cuando lo que se fuerza lo exige (`NOMINA_CON_VACACION_TRABAJADA`, `NOMINA_CON_PLANILLAS_EN_BORRADOR`). Trae `errors.motivo_forzado`, la misma forma de un error de validación. |
| `EMPLEADO_LIQUIDADO` | 409 | Intento de quitar de la nómina un empleado ya liquidado. |
| `NOMINA_EMPLEADO_NO_ENCONTRADO` | 404 | 🆕 **(2026-12-17):** `DELETE /nomina-empleado/{id}` sobre una fila que otra operación ya quitó en ese instante (doble clic). |
| `NOMINA_NO_ENCONTRADA` | 404 | 🆕 **(2026-12-17):** agregar o quitar a un colaborador o a un contratista en una nómina que otra operación eliminó en ese instante. |
| `EMPLEADO_NO_LIQUIDADO` | 409 | Intento de pedir el desprendible de un empleado aún PENDIENTE. |
| `EMPLEADO_NO_VARIABLE` | 422 | Intento de pedir resumen-trabajo a un empleado FIJO. |
| `CALC_ERROR` | 422 | Falta `tenant_config.salario_minimo_vigente` o el empleado FIJO no tiene `salario_base`. |
| `CONCEPTO_BONIFICACION_INVALIDO` | 422 | 🆕 2026-12-14. Defensa del motor al liquidar: el `concepto_id` de una bonificación no es un concepto de bonificación de la finca (trae `concepto_id`). Por API normalmente no se ve: el request lo rechaza antes con 422 de validación en `errors["bonificaciones.N.concepto_id"]` (§5.3). |
| `CONCEPTO_EN_USO` | 409 | Intento de eliminar un concepto referenciado por nóminas existentes. |
| `CONCEPTO_OBLIGATORIO` | 409 | Intento de eliminar SALUD/PENSIÓN u otro concepto obligatorio. |
| `NOMINA_VALIDACION_COSECHA_REQUERIDA` | 409 | Intento de cerrar nómina cuando **algún colaborador de esa nómina** cosechó en el período y no se confirmó el paso 3. |
| `COSECHA_GAJOS_SIN_DESPACHAR` | 200 ⚠ | **No es un error.** Advertencia que viaja dentro del cuerpo de respuestas exitosas (`GET /validar-cosecha`, `GET /preview`, `POST /liquidar`, `POST /cerrar`) cuando hay cosechas del período con gajos que nunca se cargaron a un camión. No bloquea ninguna operación. Ver [§4.4](#44-alerta-de-gajos-sin-despachar). |
| `CALENDARIO_FESTIVOS_AUSENTE` | 409 | Crear (o mover el rango de) una nómina en un año sin calendario de festivos materializado. El mensaje incluye el comando artisan exacto. Ver [§2.1](#21-crear). |
| `CALENDARIO_FESTIVOS_DESACTUALIZADO` | 200 ⚠ | **No es un error.** Advertencia dentro de respuestas exitosas (`GET /nominas/{id}`, `GET /preview`, `POST /cerrar`) cuando la última conciliación contra la fuente externa reportó discrepancia. No bloquea. Ver [§9.9](#99-descanso-dominical-y-festivos-cst-arts-172-179). |
| `RECARGO_DOMINICAL_DESACTUALIZADO` | 200 ⚠ | **No es un error.** Viaja en `advertencias[]` del preview cuando `tipos_hora_extra.HRD` diverge del escalón legal vigente para las fechas liquidadas (esa tabla no tiene vigencia temporal). |
| `INCAPACIDAD_EPS_POSIBLE_FRAGMENTACION` | 200 ⚠ | **No es un error.** Viaja en `advertencias[]` del preview cuando hay dos incapacidades EPS del colaborador separadas por 1–3 días. Si son el mismo evento médico registrado en tramos, cada tramo reinicia los 2 días al 100% y se liquida de más; conviene consolidar el registro en una sola ausencia. Ver [§9.6](#96-ausencias). |
| 🆕 `INCAPACIDAD_EPS_SUPERA_180_DIAS` | 200 ⚠ | **No es un error** (2026-10-26). En `advertencias[]` del preview cuando un evento de incapacidad EPS llega al día 181 o más dentro del período: pasado el día 180 cambia el pagador (EPS / fondo de pensiones). La nómina sigue liquidando al 50 % desde el día 91 (CST art. 227) y pide confirmar el trámite con la EPS. `fechas: [inicio del evento, último día en el período]`. Ver [§9.6](#96-ausencias). |
| `DESCANSO_DOMINICAL_PERDIDO` | 200 ⚠ | **No es un error.** Viaja en `advertencias[]` del preview cuando se perdieron dominicales por inasistencia sin justa causa (art. 173 num. 1). Es el aviso que explica un devengado menor. |
| 🆕 `AUSENCIA_REMUNERADA_CON_TRABAJO_REGISTRADO` | 200 ⚠ | **No es un error** (2026-11-11). En `advertencias[]` del preview cuando hay jornal o cosecha en días cubiertos por una ausencia **remunerada** (licencia, incapacidad, calamidad, permiso remunerado). Esos días se liquidan como trabajados y salen de la línea de la ausencia (ni se pagan dos veces ni consumen el techo). Trae `fechas[]` y `ausencias[] { id, ausencia_ids[], tipo, motivo_nombre, fecha_inicio, fecha_fin, fechas[] }`. Pide corregir la planilla o acortar la novedad. Ver [§9.6](#96-ausencias). |
| 🆕 `PARAMETROS_LEGALES_DE_OTRO_ANIO` | 200 ⚠ | **No es un error** (2026-12-14). En `advertencias[]` del preview cuando la nómina es de un año distinto del vigente de la finca: se liquida con el salario mínimo y el auxilio legales del año de la nómina. Trae `anio`, `anio_config`, `salario_minimo`, `auxilio_transporte`. |
| 🆕 `PARAMETROS_LEGALES_SIN_HISTORIAL` | 200 ⚠ | **No es un error** (2026-12-14). Igual que el anterior, pero el backend no tiene los valores legales de ese año: se liquida con los que la finca tiene configurados. Lo normal en enero, antes de actualizar las constantes legales. Mismos campos. |
| `FESTIVO_NACIONAL_INMUTABLE` | 403 | Un admin de tenant intentó mutar una fila del calendario nacional. Debe crear su propia configuración para esa fecha. |
| `FESTIVO_DUPLICADO` | 409 | El tenant ya tiene configuración de festivo para esa fecha. |
| `FESTIVO_FUERA_DE_RANGO` | 422 | Año fuera de [1984, año actual + 5]. |
| `REGLAS_FESTIVOS_AUSENTES` | exit 1 | `festivos:generar` sin reglas sembradas. Ejecutar `db:seed --class=FestivoReglaSeeder`. |
| `OPERARIO_NO_PERTENECE_A_TERCERO` | 422 | `operario_ids[]` incluye un operario cuyo `tercero_id` no está habilitado en el tenant. |
| `OPERARIO_LIQUIDADO_EN_TERCERO` | 409 | Intento de eliminar un tercero de la nómina con al menos un operario ya LIQUIDADO. |
| `TERCERO_SIN_OPERARIOS_EN_NOMINA` | 404/422 | Intento de eliminar/liquidar un tercero que no tiene operarios en esa nómina. |
| `NOMINA_TERCERO_NO_LIQUIDADO` | 409 | Intento de cerrar la nómina con al menos un contratista sin acta calculada (`nomina_tercero` ausente o con `calculada_at` NULL, es decir, nunca pasó por `POST /liquidar`). |
| `ACTA_TERCERO_YA_PAGADA` | 409 | Acta ya en estado PAGADO: intento de registrar el pago otra vez o, desde 2026-12-14, de **agregar o eliminar un descuento** (§7.5, §7.6). |
| `ACTA_PAGADA_TOTAL_DIFIERE` | 200 (advertencia) | 🆕 2026-12-14. `POST /liquidar` sobre un acta PAGADA dejó un total distinto del que se giró (`acta.monto_pagado`). No bloquea; viaja en `advertencias[]` (§7.3). |
| `DESPRENDIBLE_NO_APLICA_OPERARIO` | 409 | 🆕 2026-12-14. Desprendible, PDF, WhatsApp o resumen de trabajo sobre la fila de un **operario de contratista**: no tiene desprendible, su documento es el acta. Trae `enlaces.acta` (§6.5). Antes respondía 500. |
| `ACTA_NO_CALCULADA` | 409 / 404 | **409** (2026-10-24): `registrar-pago` o el PDF sobre un acta que existe pero nunca pasó por `POST /liquidar` (`calculada: false`). **404**: la fila de `nomina_tercero` no existe (solo nóminas anteriores a PR-3.5; hoy el paso 4 la pre-hidrata). |
| `DESCUENTO_CONCEPTO_INVALIDO` | 422 | `concepto_id` no existe, no es `DEDUCCION_VOLUNTARIA` o está inactivo. |
| `DESCUENTO_NO_ENCONTRADO` | 404 | El id de descuento no existe o no pertenece a esta acta. |
| `NOMINAS_ARCHIVO_INVALIDO` / `NOMINAS_ARCHIVO_VACIO` | 422 | Importación de nóminas históricas (§16): archivo ilegible, cabeceras obligatorias ausentes (`faltantes[]`), más de 5.000 filas, o sin filas. |
| `NOMINAS_ARCHIVO_CON_ERRORES` | 422 | `POST nominas/importar` con alguna fila en error: no se importó nada; `data` trae la tabla completa de `validar`. |
| `CONCEPTO_AUSENTE` | 422 | El archivo trae `salud` o `pension` y el tenant no tiene ese concepto en su catálogo (`codigo`). |
| `NOMINA_IMPORTADA_CONSUMIDA` | 409 | `DELETE` de una nómina o fila importada que una liquidación (cesantías, prima) ya usó como fuente (`liquidaciones[]`). |
| `PERMISSION_DENIED` | 403 | Usuario sin permiso para la acción. |

---

## 1. Ciclo de vida — Wizard (4 pasos) + post-wizard

El **wizard frontend tiene 4 pasos**: los 3 primeros son solo UI (estado local, sin llamadas al backend); el paso 4 "Confirmación" es el único que persiste, ejecutando 4 llamadas encadenadas al backend. Después del wizard, las pantallas de **liquidación individual** y **cierre** son operaciones separadas sobre la nómina ya creada.

```
═══════════════════════ WIZARD (frontend) ═══════════════════════

┌ Paso 1 — Elegir período (solo UI) ────────────────────┐
│  { mes, anio, periodicidad, quincena? }               │  → estado local
└───────────────────────────────────────────────────────┘
            │
┌ Paso 2 — Elegir colaboradores (solo UI) ──────────────┐
│  GET /nominas/select/empleados-disponibles            │  → empleados propios + operarios de terceros
│  El usuario marca; se acumula { empleado_ids, operario_ids } en estado local
└───────────────────────────────────────────────────────┘
            │
┌ Paso 3 — Validar Cosecha (solo UI) ───────────────────┐
│  Bundle calculado en cliente o via nómina temporal    │
│  Ajustes de promedio → estado local { lote_id, promedio }[]
│                                                        │
│  Paso condicional: se salta si no hay cosechas.       │
└───────────────────────────────────────────────────────┘
            │
┌ Paso 4 — Confirmación → "Crear Período de Pago" ──────┐
│  Al hacer clic, el frontend encadena EN ORDEN:        │
│                                                        │
│  (a) POST /nominas                                     │  → BORRADOR. Devuelve { id, fecha_inicio, fecha_fin }
│  (b) POST /nominas/{id}/empleados                      │  → nomina_empleado + pre-hidrata nomina_tercero(_operario)
│      ó POST /nominas/{id}/terceros                     │    (alias con 3 shapes: operario_ids | tercero_ids | terceros[])
│  (c) PUT  /nominas/{id}/promedios-lote/{lote} × N     │  → persiste ajustes en nomina_promedio_lote
│  (d) POST /nominas/{id}/validar-cosecha/confirmar     │  → persiste snapshot en nomina_validacion_cosecha
│                                                        │
│  GET /nominas/{id}/paso-4-checklist  → diagnóstico    │
└───────────────────────────────────────────────────────┘

═════════════════ POST-WIZARD (pantallas separadas) ═════════════

┌ Liquidar empleado / operario individualmente ─────────┐
│  GET /nomina-empleado/{id}/preview                    │  → cálculo propuesto (sin persistir)
│  GET /nomina-empleado/{id}/resumen-trabajo            │  → solo VARIABLE: planilla diaria agrupada
│  POST /nomina-empleado/{id}/liquidar                  │  → estado del colaborador pasa a LIQUIDADO
│                                                          (la 1.ª liquidación: nómina BORRADOR → EN_PROGRESO;
│                                                           la última: cierre automático → CERRADA, §6.1)
│  PUT  /nomina-empleado/{id}/liquidacion               │  → re-liquidar (mismo body)
└───────────────────────────────────────────────────────┘
            │
┌ Liquidación de Terceros (acta agrupada) ──────────────┐
│  GET  /nominas/{id}/terceros-actas                                          │  → resumen agrupado (una fila por contratista)
│  GET  /nominas/{id}/terceros/{tercero}                                      │  → detalle del acta + líneas por operario (solo-lectura)
│  POST /nominas/{id}/terceros/{tercero}/liquidar                             │  → calcula totales del acta (idempotente) + intenta el cierre automático
│  GET  /nominas/{id}/terceros/{tercero}/operarios/{op}/detalle               │  → desglose por labor/lote (acordeón)
│  POST /nominas/{id}/terceros/{tercero}/descuentos                           │  → agregar descuento al acta del contratista
│  DELETE /nominas/{id}/terceros/{tercero}/descuentos/{desc}                  │  → eliminar descuento del acta
│  POST /nominas/{id}/terceros/{tercero}/registrar-pago                       │  → marca PAGADO (permitido post-cierre)
│  GET  /nominas/{id}/terceros/{tercero}/acta/pdf                             │  → PDF del acta (DomPDF)
└───────────────────────────────────────────────────────┘
            │
┌ Cerrar nómina + desprendibles ────────────────────────┐
│  (automático al liquidar la última fila — §6.1)        │  → estado=CERRADA, snapshots, ausencias→LIQUIDADA
│  POST /nominas/{id}/cerrar                             │  → cierre manual: solo si el automático quedó bloqueado
│                                                          exige nomina_tercero calculado por contratista
│                                                        │
│  GET  /nomina-empleado/{id}/desprendible               │  → JSON
│  GET  /nomina-empleado/{id}/desprendible/pdf           │  → PDF descargable (DomPDF)
│  POST /nomina-empleado/{id}/desprendible/whatsapp      │  → URL firmada (placeholder de WA Business API)
└───────────────────────────────────────────────────────┘
```

> **Nota terminológica.** Las secciones §2 a §7 de este documento están organizadas por **etapa del ciclo de vida** de la nómina (crear → agregar colaboradores → validar cosecha → liquidar → cerrar → acta de tercero), no por los 4 pasos del wizard frontend. El wizard mapea así:
>
> | Wizard frontend | Etapas backend |
> |---|---|
> | Paso 1 (elegir período)   | §2 (Crear nómina) — se dispara solo en Confirmación |
> | Paso 2 (elegir colabs)    | §3 (Agregar colaboradores) — se dispara solo en Confirmación |
> | Paso 3 (validar cosecha)  | §4 (Validar Cosecha) — se dispara solo en Confirmación |
> | Paso 4 (Confirmación)     | dispara §2 + §3 + §4 en cadena |
> | (post-wizard)             | §5 (Liquidar colaborador) |
> | (post-wizard)             | §7 (Acta de tercero — pantalla dedicada) |
> | (post-wizard)             | §6 (Cerrar) |

**Estados de la nómina:** `BORRADOR → EN_PROGRESO → CERRADA` (CERRADA es inmutable). El frontend los muestra como **"En borrador"**, **"En progreso"** y **"Finalizada"**; el código en BD de la última sigue siendo `CERRADA`. Detalle en [§10.1](#101-nómina).

- `BORRADOR` — recién creada, ninguna fila LIQUIDADO.
- `EN_PROGRESO` — al menos una fila LIQUIDADO. Si el módulo de vacaciones devuelve a PENDIENTE la única fila liquidada, la nómina vuelve a `BORRADOR`.
- `CERRADA` — **automática** al liquidar la última fila PENDIENTE, si nada bloquea el cierre ([§6.1](#61-cerrar-nómina)). `POST /nominas/{id}/cerrar` queda para cuando el automático se bloqueó.

**Estados del empleado en la nómina:** `PENDIENTE → LIQUIDADO` (puede re-liquidarse mientras la nómina no esté CERRADA).

---

## 2. Paso 1 — Crear nómina

### 2.1 Crear

`POST /nominas`

**Request (quincenal):**
```json
{
  "mes": 5,
  "anio": 2026,
  "periodicidad": "QUINCENAL",
  "quincena": 1,
  "observacion": null,

  "fecha_inicio": null,
  "fecha_fin": null,
  "etiqueta": null,
  "permitir_multiple": false
}
```

**Request (mensual):**
```json
{
  "mes": 5,
  "anio": 2026,
  "periodicidad": "MENSUAL"
}
```

Reglas:
- **`periodicidad` es REQUERIDA**. Lo que envía el frontend es lo que prevalece — el endpoint **no consulta** `tenant_config.tipo_pago_nomina`. La config del tenant solo sirve como default informativo que el front puede leer (vía `GET /configuracion/nomina`) para pre-llenar el dropdown del modal "Nueva Nómina"; pero al llegar al `POST` el body es la fuente de verdad.
- `quincena` solo aplica si `periodicidad=QUINCENAL` (1 o 2).
- `quincena` debe ser `null` o ausente si `periodicidad=MENSUAL`.
- Un período **puede** tener varias nóminas, pero crear la segunda es opt-in: sin `permitir_multiple: true` la respuesta sigue siendo 409 `NOMINA_DUPLICADA`. Ver [§2.6](#26-varias-nóminas-en-un-mismo-período).
- `fecha_inicio` y `fecha_fin` se calculan automáticamente a partir de `periodicidad` + `mes` + `anio` (+ `quincena` si aplica):
  - Mensual: día 1 → último día del mes.
  - Quincenal Q1: día 1 → día 15.
  - Quincenal Q2: día 16 → último día del mes.
- **Corte de días a la medida:** si el body trae `fecha_inicio` **y** `fecha_fin`, mandan sobre el rango derivado. Las dos son obligatorias juntas (`required_with`), `fecha_fin >= fecha_inicio`, y ambas deben caer dentro del `mes`/`anio` declarados — fuera del mes es 422. Sirve para el caso "esta quincena a este trabajador se le liquida hasta el 27".
- `etiqueta` (≤ 60 caracteres, opcional) distingue dos nóminas del mismo mes en el listado y en los encabezados de desprendibles y actas. Sin ella, dos nóminas de Mayo Q1 se ven idénticas.
- `tipo_pago_snapshot` se persiste con el valor de `periodicidad` que mandó el front. Esto blinda la nómina histórica: aunque el tenant cambie luego su `tipo_pago_nomina`, la nómina recordará cómo fue creada (también lo usa `PUT /nominas/{id}` al recalcular el rango de fechas).
- ⚠ **409 `CALENDARIO_FESTIVOS_AUSENTE` — bloqueo duro.** Si algún año del rango no tiene calendario de festivos materializado, la nómina **no se crea**. Un calendario ausente y uno sin festivos son indistinguibles al mirar el resultado de una liquidación, y esa ambigüedad es la que produce nóminas mal pagadas que nadie detecta. El mismo bloqueo aplica en `PUT /nominas/{id}` al mover el rango.

```json
{
  "message": "No hay calendario de festivos para 2029. Ejecute `php artisan festivos:generar --anio=2029` antes de crear esta nómina.",
  "code": "CALENDARIO_FESTIVOS_AUSENTE",
  "detalle": { "anio": 2029 }
}
```

> El mensaje trae el comando exacto a propósito: quien recibe este 409 casi nunca es quien puede correr artisan, así que el texto debe poder reenviarse tal cual.

- **El calendario de festivos se congela al CREAR la nómina**, no al cerrarla, en `nominas.festivos_snapshot` + `festivos_hash`. Si se tomara al cierre, los empleados liquidados uno por uno a lo largo de días podrían calcularse contra calendarios distintos si alguien editó el calendario a mitad del borrador. Tomándolo al crear, **todos los colaboradores de una nómina se liquidan contra el mismo calendario por construcción**. `PUT /nominas/{id}` lo reescribe si cambia el rango (solo posible en BORRADOR sin liquidados).

**Respuesta 201:**
```json
{
  "message": "Nómina creada correctamente",
  "data": {
    "id": 12,
    "tenant_id": 1,
    "mes": 5, "anio": 2026, "quincena": 1,
    "tipo_pago_snapshot": "QUINCENAL",
    "fecha_inicio": "2026-05-01", "fecha_fin": "2026-05-15",
    "estado": "BORRADOR",
    "total_fijos": "0.00", "total_variables": "0.00",
    "total_bonificaciones": "0.00", "total_deducciones": "0.00",
    "total_general": "0.00"
  }
}
```

### 2.2 Listado (tabla "Nóminas Creadas")

`GET /nominas`

Query params: `estado` (`BORRADOR`/`EN_PROGRESO`/`CERRADA`), `mes`, `anio`, `per_page` (default 15, máximo 50), `page`.

**Una sola petición para la tabla.** Cada item trae las columnas de `nominas`, los conteos legados `empleados_count` / `empleados_liquidados_count` (todas las filas, operarios incluidos) y el bloque `resumen` con lo que la tabla pinta: devengado, deducciones, neto y progreso. **No abrir `GET /nominas/{id}` por fila**: el listado ya trae el mismo cálculo y abrir además el detalle lo repetiría entero por cada nómina.

```json
{
  "data": [
    {
      "id": 67, "anio": 2026, "mes": 5, "quincena": 1,
      "estado": "EN_PROGRESO",
      "fecha_inicio": "2026-05-01", "fecha_fin": "2026-05-15",
      "total_general": "1013661.60",
      "total_deducciones": "78036.28",
      "empleados_count": 20,
      "empleados_liquidados_count": 1,
      "resumen": {
        "empleados_count": 19,
        "liquidados_count": 1,
        "pendientes_count": 18,
        "operarios_count": 1,
        "devengado": 18120311.43,
        "auxilio_transporte": 2093631.33,
        "deducciones": 1298098.09,
        "neto": 16822213.34,
        "estimado": true
      }
    }
  ],
  "meta": { "current_page": 1, "last_page": 1, "per_page": 15, "total": 1 }
}
```

| Campo de `resumen` | Descripción |
|---|---|
| `empleados_count` | Filas de empleados propios (sin operarios). |
| `liquidados_count` / `pendientes_count` | Progreso de la nómina: "1 liquidado, 18 pendientes". |
| `operarios_count` | Operarios de terceros en la nómina. **Solo cuentan**: su dinero va por el acta ([§7](#7-acta-de-tercero-liquidación-de-contratistas)) y por `GET /nominas/indicadores`. |
| `devengado` | Σ filas LIQUIDADO (`total_devengado + total_bonificaciones + total_vacaciones_compensadas + subsidio_transporte`) **más** lo que dice el preview de cada PENDIENTE. **Incluye el auxilio de transporte.** |
| `auxilio_transporte` | La parte de `devengado` que es auxilio (informativa). |
| `deducciones` | Σ `total_deducciones` de las LIQUIDADO más SALUD/PENSION/FSP del preview de las PENDIENTES. |
| `neto` | `devengado − deducciones`. En una nómina CERRADA coincide con `total_general`. |
| `estimado` | `true` mientras quede una fila PENDIENTE de empleado propio; `false` con todo liquidado o la nómina CERRADA. Etiquetar "(est.)" **solo** cuando es `true`. Desde el 2026-12-30 significa "todavía puede moverse", no "es una aproximación" (abajo). |

🆕 **Cómo suma una fila PENDIENTE (2026-12-30) — su preview.** Cada fila pendiente aporta lo que hoy devuelve `GET /nomina-empleado/{id}/preview` (§5.1): `neto` += `total_neto_propuesto`, `deducciones` += `total_deducciones_legales`, `auxilio_transporte` += `subsidio_transporte` y `devengado` += `total_neto_propuesto + total_deducciones_legales`. Son los mismos números de `proyeccion` en el detalle ([§2.4](#24-detalle)), así que **el listado cuadra con la suma del detalle**.

- **Antes de 2026-12-30** era una proyección aparte: el FIJO con presencia plena (`salario × días del período / 30`) y el de PRODUCCION con un descanso y una garantía aproximados, sin ausencias, vacaciones ni horas extra. Un FIJO con días descontados inflaba el total del listado frente al detalle.
- **Por qué sigue `estimado: true`**: el total es el real de hoy, pero cambia si se aprueba una planilla o una novedad, y no incluye lo que el liquidador decide en el editor (préstamos, conceptos manuales, complemento a salario mínimo, deducciones excluidas). El valor definitivo es el que guarda `POST /liquidar`.
- **Respaldo**: si el preview de una fila no se puede calcular (finca sin salario mínimo configurado), esa fila —y solo esa— suma la proyección anterior.
- **Costo**: una consulta agregada para lo liquidado y **un preview completo por cada fila pendiente** de las nóminas de la página. Las CERRADAS y las que no tienen pendientes no calculan nada. Con varias nóminas abiertas y muchos pendientes la carga del listado se nota.

### 2.3 Indicadores (cards superiores)

`GET /nominas/indicadores`

Requiere permiso `nomina.ver`. Devuelve un bundle con 4 cards principales (Pagado a Colaboradores, Pagado a Terceros, Neto pagado, Pendiente por pagar) más los conteos legados de períodos y estados.

**Query params (todos opcionales, combinables):**

| Param | Ejemplo | Efecto |
|---|---|---|
| `anio` | `?anio=2026` | Restringe todos los agregados a nóminas de ese año. |
| `mes` | `?mes=7` | Restringe a nóminas del mes indicado (1-12). |
| `estado` | `?estado=CERRADA` | Restringe a nóminas en ese estado (`BORRADOR`, `EN_PROGRESO` o `CERRADA`). |

**Response 200:**
```json
{
  "data": {
    "total_nominas": 4,
    "total_periodos": 4,
    "borradores": 1,
    "en_progreso": 1,
    "cerradas": 2,
    "total_devengado": 55500000,
    "total_colaboradores": 33150000,
    "total_terceros": 7870000,
    "neto_pagar": 41020000,
    "pendiente_pagar": 19550000
  },
  "meta": {
    "filtros": { "anio": 2026, "mes": 7 }
  }
}
```

| Campo | Descripción |
|---|---|
| `total_nominas` | `borradores + en_progreso + cerradas` sobre las nóminas que pasan los filtros. |
| `total_periodos` | **Deprecated** — mismo valor que `total_nominas`. El nombre dejó de ser exacto desde que un período puede tener varias nóminas ([§2.6](#26-varias-nóminas-en-un-mismo-período)). Migrar a `total_nominas`. |
| `borradores` | Conteo de nóminas en estado `BORRADOR` (ninguna fila liquidada). |
| `en_progreso` | Conteo de nóminas en estado `EN_PROGRESO` (al menos una fila liquidada, aún sin cerrar). |
| `cerradas` | Conteo de nóminas en estado `CERRADA`. |
| `total_colaboradores` | SUM(`nomina_empleado.total_neto`) solo de filas con `empleado_id IS NOT NULL` en nóminas **CERRADAS** que pasan los filtros. Es lo pagado a colaboradores propios. |
| `total_terceros` | SUM(`nomina_tercero.total_a_transferir`) donde `estado_pago=PAGADO` en nóminas **CERRADAS** que pasan los filtros. Es lo efectivamente girado a contratistas. |
| `neto_pagar` | `total_colaboradores + total_terceros`. Representa el "neto pagado" del período filtrado. |
| `pendiente_pagar` | SUM(`nomina_tercero.total_a_transferir`) donde `estado_pago=PENDIENTE` y `total_a_transferir > 0` sobre las nóminas que pasan los filtros. Excluye las actas pre-hidratadas por §3.4 (totales 0) y considera tanto nóminas abiertas (acta ya liquidada, aún sin cerrar) como CERRADA (giro post-cierre pendiente — excepción documentada en §6). |
| `total_devengado` | **Deprecated** — SUM(`nominas.total_general`) de las CERRADAS. Se mantiene por compatibilidad con el frontend legado; migrar a `total_colaboradores` (empleados propios) o `neto_pagar` (total efectivamente pagado). |
| `meta.filtros` | Eco de los filtros aplicados (útil para debug y para pintar chips en la UI). Solo incluye los que vinieron con valor. |

**Notas de implementación:**
- Los agregados se calculan con queries agregadas (`SUM(CASE WHEN ...)`), no con N+1.
- Si el resultado filtrado no tiene nóminas CERRADAS, todos los totales quedan en `0` (no falla).
- El campo `pendiente_pagar` filtra `total_a_transferir > 0` para no contar las filas de `nomina_tercero` pre-hidratadas por §3.4 (que arrancan en 0 al agregar operarios y solo se llenan al ejecutar §7.3 `POST /liquidar`).

### 2.4 Detalle

`GET /nominas/{id}` — incluye empleados con datos del empleado, modalidad, salario, estado y `liquidado_por`.

**Filas PENDIENTE: `salario_base` proyectado y bloque `proyeccion`.** Mientras la fila no esté liquidada, `empleados[].salario_base` no es lo guardado sino una proyección, y su desglose viaja en `empleados[].proyeccion`.

🆕 **2026-12-30 — una sola fuente: el preview de la fila.** La proyección del colaborador propio dejó de ser una estimación aparte: es el resultado de `previewLiquidacion()` (§5.1), resumido. Antes el FIJO proyectaba la quincena completa aunque el preview le descontara días, y el detalle mostraba un "salario base" de 15 días junto a un neto calculado sobre 10. FIJO al mínimo con 10 de 15 días:

```json
"salario_base": "583635.00",
"proyeccion": {
  "total_jornales": 0.00,
  "total_cosecha": 0.00,
  "total_dominicales": 0.00,
  "total_festivos": 0.00,
  "total_recargo_dominical": 0.00,
  "complemento_smlv": 0.00,
  "total_ganado": 583635.00,
  "dias_trabajados": 10,
  "dias_periodo": 15,
  "total_devengado": 583635.00,
  "subsidio_transporte": 83031.67,
  "total_deducciones_legales": 46690.80,
  "total_neto_propuesto": 619975.87,
  "origen": "PREVIEW"
}
```

- `salario_base` = `proyeccion.total_ganado` = el `salario_base` del preview de la fila: lo mismo que muestra el editor y lo que quedará guardado al liquidar sin tocar nada.
  - **FIJO:** `salario × dias_trabajados / 30` + recargo del descanso trabajado + complemento. Ya descuenta faltas, ausencias, vacaciones, dominical perdido y días fuera de contrato. **Antes de 2026-12-30 era `salario × días del período / 30`, con presencia plena.**
  - **PRODUCCION:** jornales + cosecha + dominicales + festivos + recargo + `complemento_smlv`. **Antes de 2026-12-30 no incluía el complemento.** El complemento sale con la decisión por defecto de la fila (§9.2); si el liquidador lo cambia en el editor, cambia.
- `total_devengado`, `subsidio_transporte`, `total_deducciones_legales`, `total_neto_propuesto`, `dias_trabajados` y `dias_periodo` son los campos homónimos del preview. `total_neto_propuesto` **no** resta préstamos ni conceptos manuales.
- `origen`: `PREVIEW` en el caso normal. `ESTIMADO` si el preview de esa fila no se pudo calcular (finca sin salario mínimo configurado): `total_ganado` es entonces la estimación anterior (FIJO con presencia plena; PRODUCCION jornales + cosecha) y los seis campos del punto anterior van en `null`.
- Operarios de terceros: jornales + cosecha, sin cambio. `total_devengado` = `total_neto_propuesto` = `total_ganado`, auxilio y deducciones en `0`, días en `null`.
- Las columnas `total_dominicales`, `total_festivos`, etc. **de la fila** siguen en `0.00` hasta liquidar: son lo persistido. Para pintar la fila pendiente se lee `proyeccion`.
- Filas LIQUIDADO: `proyeccion: null` y todos los campos son los guardados.
- **Costo:** el endpoint calcula un preview completo por fila pendiente. A cambio el front ya no necesita pedir `GET /nomina-empleado/{id}/preview` fila por fila para pintar la tabla ([ENTREGA_FRONT_NOMINA_CIFRAS_UNIFICADAS.md](./ENTREGA_FRONT_NOMINA_CIFRAS_UNIFICADAS.md)).

### 2.5 Editar / Eliminar

`PUT /nominas/{id}` — todos los campos opcionales. Bloqueado si CERRADA o si ya hay empleados LIQUIDADOS (recalcular el período corrompería los snapshots).

Acepta también `fecha_inicio`, `fecha_fin` y `etiqueta` con las mismas reglas de §2.1. Si el rango se mueve y algún colaborador de la nómina quedaría en dos nóminas con días cruzados, responde 409 `COLABORADOR_EN_NOMINA_SOLAPADA` con el detalle y **no** escribe nada.

`DELETE /nominas/{id}` — solo si BORRADOR sin liquidados. Borra en cascada (en una sola transacción) todas las tablas dependientes:

- `nomina_empleado_concepto`, `nomina_jornal_ref`, `nomina_cosecha_ref`, `nomina_hora_extra_ref` (vía `nomina_empleado`)
- `nomina_tercero_operario` → `nomina_tercero` (acta y detalle del contratista)
- `nomina_validacion_cosecha` (snapshot del Paso 3)
- `nomina_promedio_lote` (overrides manuales de promedio por lote)
- `nomina_empleado` (empleados + operarios PENDIENTES)
- `nomina` (fila raíz)

Además desvincula defensivamente `ausencias.nomina_id` y `horas_extra.nomina_id` en `NULL` (en BORRADOR no deberían estar seteados, pero se blindan por seguridad). `vacaciones.nomina_id` queda en `NULL` por el `ON DELETE SET NULL` del FK.

🆕 **Nóminas importadas (`origen = IMPORTACION`, PR-P1, §16).** Una nómina histórica cargada por archivo nace CERRADA y no se edita; **sí se borra**, para deshacer un cargue, con el permiso `nomina.importar` (las rutas `DELETE` aceptan `nomina.eliminar` **o** `nomina.importar`; el controller decide por origen): `DELETE /nominas/{id}` borra conceptos, filas y la nómina; `DELETE /nomina-empleado/{id}` quita la fila, recalcula los totales y, si era la última, borra la nómina. Ambos responden **409 `NOMINA_IMPORTADA_CONSUMIDA {liquidaciones[]}`** si una cesantía, intereses o prima ya usó alguna fila como fuente (esas liquidaciones no se recalculan nunca: reábralas o elimínelas primero). Sin el permiso, 403 `PERMISSION_DENIED`. Auditoría `ELIMINAR` / `NOMINA`.

### 2.6 Varias nóminas en un mismo período

#### El caso que lo motiva

Casi todos los trabajadores se liquidan del 1 al 15, pero uno o dos se liquidan **hasta el 27**. Ese corte anticipado a veces arranca el 16 y a veces cubre el mes corrido desde el 1. Con una sola nómina por quincena no había forma de representarlo.

#### La regla: solapamiento de días, no "misma quincena"

Un período admite N nóminas. Lo único prohibido es que **un colaborador esté en dos nóminas cuyos días se crucen**.

El matiz importa y es contraintuitivo: si los rangos son **disjuntos**, el mismo trabajador **sí** puede estar en las dos. Son días distintos, no hay doble pago.

| Nómina A | Nómina B | ¿El mismo trabajador en ambas? |
|---|---|---|
| 1 → 15 mayo | 16 → 27 mayo | ✅ Sí — días disjuntos |
| 1 → 15 mayo | 1 → 27 mayo | ❌ No — se cruzan los días 1-15 |
| 1 → 15 mayo | 10 → 20 mayo | ❌ No — se cruzan los días 10-15 |
| 1 → 15 mayo | 1 → 15 mayo | ❌ No — se cruzan todos |

Los extremos son **inclusivos**: el 15 y el 16 no chocan.

#### Por qué el invariante tuvo que mudarse

El único `nominas_tenant_periodo_unique` hacía un trabajo silencioso además de evitar duplicados: era lo **único** que garantizaba que nadie cobrara dos veces. Toda la liquidación consulta por `(colaborador, [fecha_inicio, fecha_fin])` sin ninguna marca de "ya consumido". Un colaborador en dos nóminas cruzadas produciría:

| Concepto | Qué pasaría |
|---|---|
| Jornales | **Se paga dos veces** — `nomina_jornal_ref` es único por `(nomina_empleado_id, jornal_id)`, no global |
| Cosecha | **Se paga dos veces** — mismo caso en `nomina_cosecha_ref` |
| Horas extra | La segunda nómina queda **corta en silencio**: la primera ya las pasó a `LIQUIDADA` |
| Ausencias | Igual — se filtran por `nomina_id IS NULL` |
| Cuotas de préstamo | Igual — se la lleva la que liquide primero |

Nada de eso lanza un error. Se descubre conciliando la transferencia del banco. Por eso el invariante no se eliminó: se mudó del período al colaborador.

#### Doble blindaje

1. **En el API** — produce el mensaje legible y hace que el selector de colaboradores no ofrezca a quien va a rebotar.
2. **En Postgres** — dos `EXCLUDE` sobre `nomina_empleado.periodo` (`daterange`), uno para `empleado_id` y otro para `operario_id`. La base es incapaz de guardar el doble pago aunque el código falle o alguien inserte por fuera del API. Un choque sale como SQLSTATE `23P01`, que el controller traduce a 409 `COLABORADOR_EN_NOMINA_SOLAPADA`.

#### Contratistas: acta completa o nada

Un tercero **no se parte** entre dos nóminas con días cruzados. Si se partiera, el contratista recibiría dos actas y dos giros por la misma quincena y la conciliación de pagos dejaría de cuadrar. Al agregar un operario cuyo tercero ya tiene gente en una nómina solapada, se omite con `TERCERO_EN_NOMINA_SOLAPADA`.

Entre rangos **disjuntos** sí se puede repartir: son quincenas distintas y cada una lleva su acta.

#### Crear la segunda: 409 y reintento

`POST /nominas` sigue respondiendo 409 por defecto. Eso es deliberado — es lo que atrapa el doble clic y el error de dedo, que era el propósito original del código.

```jsonc
// POST /nominas  { mes: 5, anio: 2026, periodicidad: "QUINCENAL", quincena: 1 }
// → 409
{
  "message": "Ya existe una nómina para ese período",
  "code": "NOMINA_DUPLICADA",
  "nominas_existentes": [
    {
      "id": 12, "etiqueta": "Campo",
      "mes": 5, "anio": 2026, "quincena": 1,
      "fecha_inicio": "2026-05-01", "fecha_fin": "2026-05-15",
      "estado": "BORRADOR",
      "empleados_count": 20
    }
  ]
}
```

El front usa `nominas_existentes` para preguntar *"Ya existe la nómina Campo (1 al 15 de mayo) con 20 colaboradores. ¿Crear una adicional para este período?"* y reintenta con `permitir_multiple: true`.

#### Efecto en la validación de cosecha

El bloqueo al cerrar dejó de ser tenant-wide. Antes preguntaba *"¿alguien en la finca cosechó en este rango?"*; ahora pregunta *"¿algún colaborador **de esta nómina** cosechó en este rango?"*. Una nómina de puros administrativos ya no queda bloqueada exigiendo validar cosecha ajena.

El paso 3 (`GET /validar-cosecha`) **no cambió su filtrado**: sigue mostrando el período completo, porque la conciliación es finca-vs-extractora y una remisión cubre el viaje entero. Solo se le agregaron campos de contexto — ver [§4.1](#41-bundle-de-comparación).

Como la pantalla muestra la finca entera, no basta mirarla para saber si el paso le toca a esta nómina: para eso está `requiere_validacion_cosecha` (2026-12-12), que el wizard debe usar para saltar el paso en una nómina sin cosecheros — p. ej. la de los operarios de un contratista que no cosecharon, creada después de pagar a los cosecheros en otra nómina de la misma quincena.

### 2.7 Checklist de cambios para el frontend

#### Pantalla 1 — Modal "Nueva Nómina"

1. Agregar campos opcionales **fecha de inicio**, **fecha de fin** y **etiqueta**. Sugerencia: un toggle *"Usar corte de días personalizado"* que, apagado, no envía las fechas y deja al backend derivarlas como siempre.
2. Al recibir 409 `NOMINA_DUPLICADA`, **dejar de mostrar el error genérico**. Leer `nominas_existentes[]` y abrir un diálogo:

   > Ya existe la nómina **{etiqueta ?? "sin etiqueta"}** para Mayo Q1, del **{fecha_inicio}** al **{fecha_fin}**, con **{empleados_count}** colaboradores.
   >
   > **¿Crear una nómina adicional para este mismo período?**

   Si el usuario acepta, reenviar el mismo body con `permitir_multiple: true`.

#### Pantalla 2 — Listado de nóminas

3. Mostrar `etiqueta` y el rango real de fechas en cada fila. Dos nóminas de Mayo Q1 se ven idénticas sin eso.
4. En los indicadores, migrar de `total_periodos` a `total_nominas` (mismo valor; el nombre viejo quedó deprecado).

#### Pantalla 3 — Selector de colaboradores — **prioridad alta**

5. Pintar `meta.excluidos[]` de `GET /empleados-disponibles`. Sin esto el usuario busca a Juan, no lo encuentra y no sabe por qué. Sugerencia: una nota bajo el selector — *"3 colaboradores no aparecen porque ya están en la nómina Campo (1 al 15 de mayo)."*
6. **Leer `omitidos[]` en la respuesta 201 de `POST /empleados` y `POST /terceros`.** Este es el cambio más importante: el 201 ya no significa "todos entraron". Si se ignora, el usuario cree que agregó 20 personas y liquida con 18.
7. Contemplar también el 409 `COLABORADOR_EN_NOMINA_SOLAPADA` (caso raro de carrera).

#### Pantalla 4 — Editar nómina

8. Permitir editar `fecha_inicio`/`fecha_fin`/`etiqueta`, y manejar el 409 `COLABORADOR_EN_NOMINA_SOLAPADA` mostrando `conflictos` — el movimiento se rechaza completo, nada se guardó a medias.

#### Pantalla 5 — Paso 3, Validar cosecha

9. Opcional pero recomendado cuando el período está partido: usar `en_esta_nomina` para atenuar o marcar las filas de colaboradores que pertenecen a otra nómina, y mostrar `total_kg_de_esta_nomina` junto a `total_kg_colaboradores`.
10. 🆕 2026-12-12 — **prioridad alta:** con `requiere_validacion_cosecha: false` el paso no debe pedir ajustar ni confirmar. Detalle en [ENTREGA_FRONT_VALIDAR_COSECHA_POR_NOMINA.md](./ENTREGA_FRONT_VALIDAR_COSECHA_POR_NOMINA.md).

#### Resumen de esfuerzo

| Pantalla | Cambio | Prioridad |
|---|---|---|
| Selector de colaboradores | Leer `omitidos[]` y `meta.excluidos[]` | **Alta** — sin esto se liquida gente de menos sin darse cuenta |
| Modal Nueva Nómina | Diálogo de `nominas_existentes` + reintento con flag | **Alta** — sin esto no se puede usar la funcionalidad |
| Modal Nueva Nómina | Campos de corte personalizado + etiqueta | **Alta** — es el caso que motivó el cambio |
| Listado | Mostrar etiqueta y rango | Media — evita confundir dos nóminas |
| Editar nómina | Manejar 409 al mover el período | Media |
| Paso 3 | `en_esta_nomina` y subtotal | Baja — solo aplica con período partido |
| Indicadores | `total_periodos` → `total_nominas` | Baja — el valor no cambia |

---

## 3. Paso 2 — Agregar colaboradores (empleados + operarios de terceros)

### 3.1 Colaboradores disponibles

`GET /nominas/{id}/empleados-disponibles`

Devuelve **dos bloques** separados: empleados propios de nómina y operarios de empresas contratistas que aún no están en esta nómina.

> **Nota importante sobre `salario_base`:** este campo **NO** es el salario contractual del empleado. Contiene lo que la persona lleva ganado en el rango de fechas de la nómina (`fecha_inicio`..`fecha_fin`), sin auxilio de transporte ni deducciones.
>
> 🆕 **2026-12-30 — mismo cálculo que el editor.** Para el empleado propio es el `salario_base` del preview de la fila que se crearía al agregarlo (§5.1), sin guardarla. Es el mismo número que después muestran el detalle de la nómina (§2.4) y el editor de liquidación:
> - **Empleado FIJO**: `Empleado.salario_base × dias_trabajados / 30` (+ recargo del descanso trabajado). `dias_trabajados` ya descuenta faltas, ausencias, vacaciones, dominical perdido y días fuera de contrato. Ej: salario 1 750 905 con 10 de 15 días → 583 635. Quien no aparece en ninguna planilla ni novedad del período sale en `0` (regla de presencia). **Antes de 2026-12-30 era siempre el período completo.**
> - **Empleado PRODUCCION**: jornales + cosecha + dominicales + festivos + recargo + complemento a salario mínimo (con la decisión por defecto de la finca), contando solo operaciones **APROBADAS**. **Antes de 2026-12-30 era solo jornales + cosecha.**
> - **Operario**: jornales + cosecha, sin cambio. Es el análogo a `NominaTerceroOperario.subtotal`.
>
> Cada empleado trae además `dias_trabajados`, `dias_periodo` (explican un valor menor al período completo: "10 de 15 días") y `origen` (`PREVIEW`; `ESTIMADO` si el preview no se pudo calcular: en ese caso `salario_base` es la estimación anterior y los días van en `null`).
>
> El salario contractual real permanece en la ficha del empleado (`GET /empleados/{id}`).

> 🆕 **Quién aparece — por contrato en el rango, no por `estado` (2026-09-23).** Empleados propios con un contrato activo que **toca el rango de la nómina** (`fecha_inicio <= fecha_fin` de la nómina y `fecha_terminacion` nula o `>= fecha_inicio`), estén activos o **inactivos por un retiro dentro del rango** (`estado = true`, o `fecha_retiro >= fecha_inicio` de la nómina). Antes se listaba a todo `estado = true` sin mirar contratos. Consecuencias: el retirado el 20 —cuya ficha el retiro ya apagó— sí aparece en la nómina del 16 al 31 y se puede liquidar sus últimos días; quien se retiró antes del rango o ingresa después **ya no aparece aunque siga activo** en la ficha; el inactivo a mano (sin retiro) no aparece; quien no tiene contratos registrados sigue apareciendo si está activo. Cada item trae `fecha_retiro` (`null` si no se ha retirado) para que el wizard lo marque. `POST /nominas/{id}/empleados` (§3.2) acepta a esos mismos: un inactivo por retiro dentro del rango entra; un inactivo sin retiro se omite en silencio, como siempre. Ver [API_COLABORADORES.md — Finalización de contrato](./API_COLABORADORES.md#finalización-de-contrato-fecha_retiro).

```json
{
  "data": {
    "empleados": [
      {
        "id": 10,
        "nombre_completo": "Carlos Rodríguez García",
        "documento": "1098765432",
        "cargo": "Operario de palma",
        "modalidad_pago": "PRODUCCION",
        "salario_base": 856400,
        "dias_trabajados": 13,
        "dias_periodo": 15,
        "origen": "PREVIEW",
        "predio": { "id": 1, "nombre": "Puerto Arturo" },
        "fecha_retiro": null
      }
    ],
    "operarios": [
      {
        "id": 3,
        "nombre_completo": "Pedro Ramírez",
        "cedula": "1234567890",
        "cargo": "Cosechero",
        "salario_base": 742500,
        "tercero": { "id": 2, "razon_social": "Contratistas del Sur SAS" }
      }
    ]
  },
  "meta": {
    "excluidos": [
      {
        "tipo": "empleado",
        "id": 7,
        "nombre_completo": "Juan Pérez",
        "motivo": "EN_NOMINA_SOLAPADA",
        "nomina": {
          "id": 12, "etiqueta": "Campo",
          "mes": 5, "anio": 2026, "quincena": 1,
          "fecha_inicio": "2026-05-01", "fecha_fin": "2026-05-15",
          "estado": "BORRADOR"
        }
      }
    ]
  }
}
```

**`meta.excluidos`** lista a los colaboradores que se filtraron de `data` por estar en otra nómina cuyos días se cruzan con los de esta ([§2.6](#26-varias-nóminas-en-un-mismo-período)). Los que ya están en **esta** nómina simplemente no aparecen y tampoco se listan aquí — eso siempre fue así.

El array llega vacío cuando no hay nóminas solapadas, que es el caso normal. El front debe pintarlo (aunque sea como una nota discreta bajo el selector): sin eso, el usuario busca a Juan, no lo encuentra y no tiene forma de saber por qué.

### 3.2 Agregar empleados y/o operarios

`POST /nominas/{id}/empleados`

Acepta cualquier combinación de los dos arrays. Al menos uno debe tener elementos.

```json
{
  "empleado_ids": [10, 11],
  "operario_ids": [3, 4]
}
```

Comportamiento por tipo:

| Tipo | `salario_tipo` | `tercero_id` | Deducciones legales |
|---|---|---|---|
| Empleado | `FIJO` o `VARIABLE` según `modalidad_pago` | `null` | Sí (SALUD, PENSION, FSP) |
| Operario | `VARIABLE` | Snapshotteado de `operario.tercero_id` | No |

Idempotente por tipo: si el empleado/operario ya estaba en **esta** nómina, se omite en silencio. Bloqueado si `NOMINA_CERRADA`.

**Respuesta 201:**
```json
{
  "message": "2 empleado(s) y 2 operario(s) agregado(s) a la nómina",
  "data": [
    { "id": 45, "empleado_id": 10, "operario_id": null, "salario_tipo": "VARIABLE", "estado": "PENDIENTE" },
    { "id": 46, "empleado_id": null, "operario_id": 3, "tercero_id": 2, "salario_tipo": "VARIABLE", "estado": "PENDIENTE" }
  ],
  "omitidos": []
}
```

> **`salario_tipo` de un operario (corregido 2026-12-14).** La fila de un operario se guarda con `salario_tipo = "VARIABLE"`, como dice la tabla de arriba; los ejemplos mostraban `null` por error. El `null` solo aparece en `empleado.salario_tipo` del **preview** (§5.1), que es un objeto armado para el editor. Para saber si una fila es de operario use **`operario_id !== null`** (o `tercero_id`), no `salario_tipo`.

#### `omitidos[]` — éxito parcial

Cuando un colaborador no entra porque ya está en una nómina con días cruzados, **el lote no se cae**: se agregan los demás y el rechazado viaja en `omitidos[]`. Un lote de 20 no debe fallar entero por un nombre.

```json
{
  "message": "18 empleado(s) y 0 operario(s) agregado(s) a la nómina, 2 omitido(s)",
  "data": [ /* los 18 que sí entraron */ ],
  "omitidos": [
    {
      "tipo": "empleado",
      "id": 7,
      "nombre_completo": "Juan Pérez",
      "code": "COLABORADOR_EN_NOMINA_SOLAPADA",
      "nomina": {
        "id": 12, "etiqueta": "Campo",
        "fecha_inicio": "2026-05-01", "fecha_fin": "2026-05-15",
        "estado": "BORRADOR"
      }
    },
    {
      "tipo": "operario",
      "id": 4,
      "nombre_completo": "Pedro Ramírez",
      "tercero_id": 2,
      "code": "TERCERO_EN_NOMINA_SOLAPADA",
      "nomina": { "id": 12, "etiqueta": "Campo", "fecha_inicio": "2026-05-01", "fecha_fin": "2026-05-15", "estado": "BORRADOR" }
    }
  ]
}
```

> ⚠️ **Cambio de contrato.** Hasta ahora el 201 significaba "todos entraron" y el front podía asumirlo. Ya no: hay que leer `omitidos` y avisar. Si se ignora, el usuario cree que agregó 20 personas y liquida con 18.

Los dos motivos posibles:

| `code` | Significa |
|---|---|
| `COLABORADOR_EN_NOMINA_SOLAPADA` | Esa persona ya está en la nómina indicada y los días se cruzan |
| `TERCERO_EN_NOMINA_SOLAPADA` | El contratista de ese operario ya tiene gente en la nómina indicada — un tercero no se parte ([§2.6](#26-varias-nóminas-en-un-mismo-período)) |

Si la constraint de Postgres llega a dispararse (carrera entre dos peticiones simultáneas), la respuesta es 409 `COLABORADOR_EN_NOMINA_SOLAPADA` en vez del 201 con `omitidos`. El front debe contemplar los dos caminos.

### 3.3 Quitar un colaborador

`DELETE /nomina-empleado/{id}` — solo si está PENDIENTE y la nómina no está CERRADA. Quitar la última fila PENDIENTE no dispara el cierre automático (§6.1). Aplica igual para filas de empleado y de operario. Errores: 409 `NOMINA_CERRADA` / `EMPLEADO_LIQUIDADO`. 🆕 **(2026-12-17)** Los dos se comprueban con la nómina y la fila bloqueadas: si la fila se liquida o la nómina se cierra a la vez, el borrado espera y responde el 409 que corresponda. 404 `NOMINA_EMPLEADO_NO_ENCONTRADO` si otra operación ya quitó la fila.

Cuando la fila eliminada es de un operario, el backend también borra su línea en `nomina_tercero_operario` y, si el acta queda sin operarios, elimina también la fila de `nomina_tercero`. Esta limpieza es atómica dentro de una transacción y no requiere llamadas adicionales del frontend.

### 3.4 Alias — `POST /nominas/{id}/terceros` (agregar solo operarios)

`POST /nominas/{id}/terceros` — fachada equivalente a `POST /empleados` cuando el frontend quiere agregar **solo** operarios de terceros sin mezclarlos con empleados propios. Acepta 3 shapes de body y el backend los normaliza a una lista plana de `operario_ids`:

```jsonc
// A — lista plana de operarios individuales
{ "operario_ids": [3, 4, 5] }

// B — lista de contratistas (expande a TODOS sus operarios activos)
{ "tercero_ids": [1, 2] }

// C — anidado por contratista (validación XOR de pertenencia)
{ "terceros": [
    { "tercero_id": 1, "operario_ids": [3, 4] },
    { "tercero_id": 2, "operario_ids": [5] }
] }
```

Comportamiento (además de crear filas `nomina_empleado`):

- **Pre-hidrata `nomina_tercero`** (una fila por contratista incluido) con `estado_pago=PENDIENTE` y totales en 0. La liquidación real del acta llega en PR-4 vía `POST /nominas/{id}/terceros/{tercero}/liquidar` que hace `updateOrCreate` sobre la misma fila.
- **Pre-hidrata `nomina_tercero_operario`** (una fila por operario incluido) con `dias=0`, `subtotal=0`, y `tarifa_dia` resuelta desde la primera fila `tercero_labor_precios` con `tipo_pago=JORNAL_FIJO` del contratista (o `0` si no hay ninguna).
- Es idempotente: llamar dos veces no duplica filas ni pisa datos ya calculados por PR-4.

**Response 201:**
```jsonc
{
  "message": "5 operario(s) agregado(s) a la nómina",
  "data": [
    { "id": 46, "nomina_id": 12, "empleado_id": null, "operario_id": 3, "tercero_id": 1, "salario_tipo": "VARIABLE", "estado": "PENDIENTE" },
    ...
  ],
  "omitidos": []
}
```

`omitidos[]` tiene la misma forma y semántica que en [§3.2](#32-agregar-empleados-yo-operarios), incluido `TERCERO_EN_NOMINA_SOLAPADA` cuando el contratista ya tiene gente en una nómina con días cruzados.

**Errores:**
- `409 NOMINA_CERRADA`
- `409 COLABORADOR_EN_NOMINA_SOLAPADA` — solo si se dispara la constraint de Postgres por una carrera; el camino normal es el 201 con `omitidos`
- `422 OPERARIO_NO_PERTENECE_A_TERCERO` (variante C)
- `422` — al menos uno de los 3 arrays debe venir con elementos

**Nota:** este endpoint es un alias de compatibilidad para el contrato del frontend. El endpoint canónico sigue siendo `POST /empleados` con `{ empleado_ids, operario_ids }`. Ambos comparten la misma lógica de inserción (métodos privados `insertarEmpleados()` e `insertarOperarios()`) y comportamiento de pre-hidratación.

### 3.5 Eliminar TODOS los operarios de un contratista — `DELETE /nominas/{id}/terceros/{tercero}`

Borra en una única transacción: todas las filas `nomina_empleado` con `nomina_id={id}` AND `tercero_id={tercero}` PENDIENTES, sus líneas `nomina_tercero_operario` y el acta `nomina_tercero`.

**Errores:**
- `409 NOMINA_CERRADA` — nómina en CERRADA.
- `409 OPERARIO_LIQUIDADO_EN_TERCERO` — al menos un operario del contratista ya fue liquidado.
- `404 TERCERO_SIN_OPERARIOS_EN_NOMINA` — no hay filas de ese tercero en esa nómina.

🆕 **(2026-12-17)** Los tres se comprueban dentro de la transacción, con la nómina y las filas del contratista bloqueadas: si su acta se liquida o la nómina se cierra a la vez, el borrado espera y responde el 409 que corresponda.

**Response 200:**
```jsonc
{ "message": "Tercero #1 eliminado de la nómina (3 operario(s))" }
```

### 3.6 Checklist del paso 4 del wizard — `GET /nominas/{id}/paso-4-checklist`

Devuelve el estado de hidratación de las 4 tablas que el paso "Confirmación" del wizard frontend debe dejar consistentes antes de que el usuario pueda cerrar la nómina. Útil para mostrar un banner "Acciones pendientes antes de cerrar".

**Response 200:**
```jsonc
{
  "data": {
    "nomina_empleado_empleados": 3,
    "nomina_empleado_operarios": 5,
    "nomina_tercero_creados": 2,
    "nomina_tercero_operario_creados": 5,
    "nomina_promedio_lote_ajustados": 2,
    "nomina_validacion_cosecha_confirmada": false,
    "requiere_validacion_cosecha": true,
    "dias_descanso_fuera_de_rango": [
      { "fecha": "2026-05-31", "tipo": "DOMINICAL", "nombre": "Descanso dominical" }
    ],
    "listo_para_cerrar": false,
    "estado": "EN_PROGRESO",
    "bloqueos_cierre": [
      { "code": "NOMINA_CON_PENDIENTES", "message": "NOMINA_CON_PENDIENTES: hay 2 empleado(s) pendientes de liquidar." },
      { "code": "NOMINA_VALIDACION_COSECHA_REQUERIDA", "message": "NOMINA_VALIDACION_COSECHA_REQUERIDA: debe confirmar la validación de cosecha antes de cerrar la nómina." }
    ]
  }
}
```

`listo_para_cerrar = true` cuando hay al menos un colaborador y (`requiere_validacion_cosecha=false` OR `nomina_validacion_cosecha_confirmada=true`). El frontend puede usar este flag para habilitar/deshabilitar el botón "Cerrar" del paso 5.

**`requiere_validacion_cosecha` — por nómina, no por finca (corregido 2026-12-12).** Es `true` solo si algún colaborador **de esta nómina** (empleado u operario de tercero) está en la cuadrilla de una cosecha APROBADA dentro del rango. Es exactamente la regla del cierre ([§4.3](#43-confirmar-validación)) y la misma que devuelve `GET /validar-cosecha`. Hasta esta fecha el checklist preguntaba por toda la finca: una nómina de terceros que no cosecharon, en una quincena donde otros sí, salía con `requiere_validacion_cosecha: true` y `listo_para_cerrar: false` aunque `POST /cerrar` la cerraba sin pedir nada (`bloqueos_cierre[]` ya venía bien). Entrega para el front: [ENTREGA_FRONT_VALIDAR_COSECHA_POR_NOMINA.md](./ENTREGA_FRONT_VALIDAR_COSECHA_POR_NOMINA.md).

**`bloqueos_cierre[]`** — lo que **hoy** impediría cerrar la nómina, sea el cierre automático ([§6.1](#61-cerrar-nómina)) o el manual: las mismas validaciones 1-3 del cierre, con su `code`. Vacío en una nómina CERRADA. Con todas las filas liquidadas y esta lista vacía, la nómina ya debería estar CERRADA; si no lo está (p. ej. la validación de cosecha se confirmó después de liquidar a todos), basta `POST /nominas/{id}/cerrar`. No incluye `VACACIONES_DESACTUALIZADAS_EN_NOMINA`, que solo se detecta dentro de la transacción del cierre. 🆕 **(2026-12-16)** Sí incluye `NOVEDADES_DESACTUALIZADAS_EN_NOMINA` con `nomina_empleado_ids[]` y `colaboradores[]` ([§6.1](#61-cerrar-nómina), 3-sexies): el front debería ofrecer ahí "Volver a liquidar" por colaborador (`colaboradores[].enlaces.reliquidar`); no es forzable. 🆕 **PR-V2 (2026-11-19):** incluye `NOMINA_CON_VACACION_TRABAJADA` con `colaboradores[]` y **`forzable: true`**, el único bloqueo que `POST /nominas/{id}/cerrar` acepta saltar con `forzar` + `motivo_forzado` ([§6.1](#61-cerrar-nómina), 3-ter); el front debería ofrecer ahí mismo "Interrumpir vacación" (`colaboradores[].vacaciones[].enlaces.interrumpir`) y "Cerrar de todas formas".

**`dias_descanso_fuera_de_rango[]` — aviso, NO bloqueo.** Domingos y festivos del mes que **ninguna** nómina del tenant cubre. Con cortes personalizados (§2.1) un domingo puede caer en el hueco entre dos nóminas y no pagarse nunca. No entra en `listo_para_cerrar` porque el hueco puede ser deliberado; el frontend debería mostrarlo como advertencia junto al botón "Cerrar".

### 3.7 Secuencia obligatoria del paso "Confirmación" del wizard

Cuando el usuario hace clic en "Crear Período de Pago" (paso 4 del wizard frontend, equivalente al paso 2 + paso 3 del backend), el frontend **debe** ejecutar esta secuencia — cada llamada depende de la anterior:

```
1. POST   /nominas                                → id
2. POST   /nominas/{id}/empleados  (o /terceros)  → hidrata nomina_empleado + nomina_tercero + nomina_tercero_operario
3. PUT    /nominas/{id}/promedios-lote/{lote_id}  × N  → hidrata nomina_promedio_lote
4. POST   /nominas/{id}/validar-cosecha/confirmar  → hidrata nomina_validacion_cosecha
```

**Warning:** si el frontend salta 4 en una nómina con cosecheros, no podrá cerrarse: al liquidar la última fila el cierre automático vendrá con `cierre_automatico.code = NOMINA_VALIDACION_COSECHA_REQUERIDA` y `POST /nominas/{id}/cerrar` devolverá `409 NOMINA_VALIDACION_COSECHA_REQUERIDA`. Usa `GET /paso-4-checklist` para diagnosticar cuáles llamadas faltan.

**Las llamadas 3 y 4 solo aplican cuando `requiere_validacion_cosecha` es `true`** ([§3.6](#36-checklist-del-paso-4-del-wizard--get-nominasidpaso-4-checklist), también en `GET /validar-cosecha`). En una nómina cuyos colaboradores no cosecharon en el rango el front debe saltarlas: no hay cosecha propia que validar ni promedio que afecte un pago de esa nómina. La 3 nunca fue requisito del cierre: es opcional incluso con cosecheros (sin ajuste manual rige el promedio automático).

Las llamadas 3 y 4 son idempotentes (upsert), así que reintentos son seguros.

---

## 4. Paso 3 — Validar Cosecha

Paso opcional pero requerido al cerrar si hay cosechas **pagadas por kilo** en el período (2026-12-21: una nómina cuyas cosechas son todas por jornal, `cosecha_cuadrilla.tipo_pago = JORNAL_FIJO`, no lo exige y `requiere_validacion_cosecha` llega en `false`; el bundle sigue listando todas). Compara los kg reportados por los colaboradores contra los kg recibidos en la extractora (viajes FINALIZADOS). Permite ajustar el promedio efectivo de un lote **por nómina** antes de confirmar.

### 4.1 Bundle de comparación

`GET /nominas/{id}/validar-cosecha`

Requiere permiso `nomina.editar`. Calcula sin persistir.

> ⚠️ **Cambio de contrato (2026-09-04).** `total_kg_extractora` incorpora la conciliación entre períodos, `diferencia_kg` vuelve a ser `colaboradores − extractora`, `kg_extractora` por fila incluye la fruta despachada en camiones de otra quincena, y desaparecen `total_kg_despachado_fuera_del_periodo` y `kg_trabajado_fuera_del_periodo`. Ver [§4.6](#46-conciliación-entre-períodos--breaking-change). El front debe actualizarse en el mismo deploy.

```json
{
  "data": {
    "total_kg_colaboradores": 3330.00,
    "total_kg_extractora": 3330.00,
    "total_kg_extractora_viajes_del_periodo": 3330.00,
    "total_kg_extractora_de_viajes_fuera_del_periodo": 0.00,
    "total_kg_extractora_de_cosechas_fuera_del_periodo": 0.00,
    "cosechas_despachadas_fuera_del_periodo": 0,
    "viajes_conciliados_entre_periodos": [],
    "diferencia_kg": 0.00,
    "cosechas_sin_despachar": 0,
    "total_kg_sin_despachar": 0.00,
    "cosechas_con_gajos_pendientes": 1,
    "total_gajos_pendientes_enviar": 150,
    "total_gajos_fuera_de_liquidacion": 150,
    "colaboradores_de_esta_nomina": 1,
    "total_kg_de_esta_nomina": 1200.00,
    "promedios_por_lote": [
      {
        "lote_id": 1,
        "lote_nombre": "Lote 1 - Norte",
        "promedio_auto": 14.53,
        "promedio_manual": null,
        "promedio_efectivo": 14.53,
        "mediciones_bascula": 2,
        "origen": "BASCULA"
      }
    ],
    "detalle_por_colaborador": [
      {
        "tipo": "EMPLEADO",
        "colaborador_id": 5,
        "en_esta_nomina": true,
        "nombre_completo": "María González López",
        "cargo": "Operaria de Campo",
        "kg": 1200.00,
        "gajos": 86.0,
        "kg_extractora": 1200.00,
        "diferencia_kg": 0.00,
        "cosechas": [
          {
            "fecha": "2026-05-03",
            "lote": "Lote 1 - Norte",
            "sublote": "Sublote A",
            "remision": "GE-001",
            "gajos_trabajados": 86,
            "gajos_verificados": 86,
            "diferencia_gajos": 0,
            "n_cuadrilla": 1,
            "gajos_persona": 86.0,
            "splits_pendientes": 0,
            "sin_despachar": false,
            "gajos_pendientes_enviar": 0,
            "gajos_fuera_de_liquidacion": 0,
            "alerta_despacho": null,
            "ajuste_gajos": null,
            "fecha_viaje": "2026-05-04",
            "viaje_homogeneo": true,
            "promedio_efectivo": 14.53,
            "promedio_aplicado": 14.53,
            "origen_kg_extractora": "BASCULA",
            "despachado_fuera_del_periodo": false,
            "kg_trabajado": 1200.00,
            "kg_extractora": 1200.00,
            "kg_extractora_fuera_del_periodo": 0.00,
            "regla_fuera_del_periodo": null,
            "diferencia_kg": 0.00
          }
        ]
      },
      {
        "tipo": "OPERARIO",
        "colaborador_id": 3,
        "nombre_completo": "Pedro Ramírez",
        "cargo": "Cosechero",
        "kg": 2130.00,
        "cosechas": [...]
      }
    ],
    "validado_at": "2026-06-10T14:32:00+00:00",
    "validado_por": "Carlos Rodríguez",
    "requiere_validacion_cosecha": true
  }
}
```

- `validado_at` y `validado_por` son `null` si el paso aún no fue confirmado.
- 🆕 2026-12-12 — `requiere_validacion_cosecha`: `true` si algún colaborador **de esta nómina** cosechó en el rango; es lo que decide si el cierre exige la confirmación ([§4.3](#43-confirmar-validación)). Con `false` el bundle sigue trayendo la cosecha de toda la finca (el filtrado no cambia, ver abajo), pero el paso es **solo informativo** para esta nómina: no hay que ajustar promedios ni confirmar. Mismo valor que en `paso-4-checklist` ([§3.6](#36-checklist-del-paso-4-del-wizard--get-nominasidpaso-4-checklist)). ⚠ Se calcula con los colaboradores **ya guardados** en la nómina: en una nómina sin nadie guardado vale siempre `false`. Si el wizard muestra el paso 3 con la selección todavía en estado local, debe cruzar esa selección con `detalle_por_colaborador[].tipo` + `colaborador_id` en vez de leer el campo ([ENTREGA_FRONT_VALIDAR_COSECHA_POR_NOMINA.md](./ENTREGA_FRONT_VALIDAR_COSECHA_POR_NOMINA.md)).
- `diferencia_kg = total_kg_colaboradores − total_kg_extractora`. Objetivo: tender a 0. `total_kg_extractora` ya incluye la conciliación entre períodos: ver [§4.6](#46-conciliación-entre-períodos--breaking-change).
- **Totales por colaborador** (`detalle_por_colaborador[]`): `kg` (Σ `kg_trabajado` de sus filas), `gajos` (Σ `gajos_persona`), `kg_extractora` y `diferencia_kg` (Σ de sus filas). Vienen redondeados (kg a 2, gajos a 4): la UI no necesita sumar filas para pintar la cabecera de cada colaborador.
- El peso por colaborador se reparte **exacto** entre los miembros activos de la cuadrilla: `gajos_efectivos / N`, sin truncar (315 gajos entre 2 son 157,5 por persona). Esa porción viaja en cada fila como `gajos_persona`, junto con `n_cuadrilla`. Hasta 2026-09-04 se hacía `floor(gajos_efectivos / N)` y el residuo no se le atribuía a nadie; ese residuo ya no existe en ningún lado de la conciliación.
- **Precisión.** Los promedios kg/gajo viajan con **4 decimales** en toda la cascada (`promedio_lote.promedio` → `AVG` del período → `promedio_aplicado` del viaje → `promedio_efectivo` / `promedio_aplicado` de cada fila). Los **kg** de la conciliación (`kg_trabajado`, `kg_extractora`, `diferencia_kg`, `total_kg_*`) se calculan con esos promedios finos y se **presentan a 2 decimales**. Antes `promedio_lote.promedio` se guardaba a 2 y el recorte (hasta 0,005 kg/gajo × miles de gajos) aparecía como descuadre. Ver la política y el **checklist para el frontend** en [§9](#9-reglas-de-cálculo-normatividad-colombiana).

**Alcance del bundle cuando el período tiene varias nóminas ([§2.6](#26-varias-nóminas-en-un-mismo-período)):**

El filtrado **no cambió**: el bundle sigue recorriendo todas las cosechas del rango `[fecha_inicio, fecha_fin]` **de esta nómina**, sin importar en qué nómina esté cada cuadrillero. Es deliberado — la conciliación es finca-vs-extractora y una remisión cubre el viaje completo, que puede llevar fruta de cuadrillas repartidas entre dos nóminas. Recortarla por nómina haría que `total_kg_extractora` dejara de corresponder a ninguna remisión real.

Como cada nómina tiene su propio rango de días, dos nóminas del mismo mes ven conciliaciones distintas de forma natural: *la misma conciliación, solo cambian los días*.

Lo que se agregó es contexto para la UI:

| Campo | Nivel | Descripción |
|---|---|---|
| `en_esta_nomina` | por colaborador | `true` si ese cuadrillero está en la nómina que se está validando. |
| `colaboradores_de_esta_nomina` | resumen | Cuántos de los colaboradores del detalle pertenecen a esta nómina. |
| `total_kg_de_esta_nomina` | resumen | Recorte de `total_kg_colaboradores` a esos colaboradores. |

Con una sola nómina por período, `en_esta_nomina` es `true` en todas las filas y `total_kg_de_esta_nomina == total_kg_colaboradores`. Cuando el período está partido, permite que la UI no dé a entender que toda esa fruta se va a liquidar aquí.

**Qué es por nómina y qué es de la finca** — con varias nóminas en el mismo rango de días:

| Cosa | Alcance | Consecuencia |
|---|---|---|
| Totales, diferencia y filas del bundle | Finca (rango de días) | Todas las nóminas del mismo rango ven la misma conciliación. |
| `requiere_validacion_cosecha` | Nómina | Solo la exige la nómina que tiene cosecheros. |
| Confirmación (`POST /confirmar`) | Nómina | Cada nómina con cosecheros confirma la suya; no se comparte. |
| Ajuste manual (`PUT /promedios-lote/{lote}`) | Nómina × lote | **No se propaga.** Si se ajusta un lote en una nómina y no en otra del mismo rango, dos cosecheros de la misma cuadrilla cobran la misma cosecha a kg/gajo distintos. Hoy nada lo avisa: hay que repetir el ajuste a mano en cada nómina con cosecheros de ese lote. |

**Cómo se calcula `kg_trabajado` por cuadrillero:**

```
kg_trabajado = (gajos_efectivos / N) × promedio_efectivo_del_lote     ← reparto exacto, sin floor
```

`promedio_efectivo_del_lote` se resuelve en este orden de prioridad (`PromedioLoteResolver`, la misma escalera que paga la nómina):

| Prioridad | Fuente | Descripción |
|---|---|---|
| 1 | `nomina_promedio_lote.promedio_efectivo` | Ajuste manual del admin para esta nómina × lote (si existe). |
| 2 | `AVG(promedio_lote.promedio)` de las **mediciones** del período | Promedio de las filas generadas por viajes homogéneos (`viaje_id IS NOT NULL`) con `fecha` en `[fecha_inicio, fecha_fin]`. El baseline **no** entra aunque su fecha caiga en el rango. |
| 3 | Última medición anterior al período | La fila de viaje más reciente del lote con `fecha < fecha_inicio` (a igual fecha, id mayor), de cualquier año. Solo si no hay mediciones en el período. |
| 4 | Baseline del año (`viaje_id IS NULL`) | El baseline del admin creado más recientemente para el año (el del fin del rango primero, luego el del inicio). Solo si el lote **nunca se ha pesado**. |

> Hasta el 2026-11-11 el paso 2 promediaba también los baselines con fecha en el rango y el paso 3 no existía: un lote sin camión homogéneo en la quincena pagaba el baseline del año aunque tuviera meses de mediciones.

**Cómo se calcula `kg_extractora` por cuadrillero** — prioridad:

Se calcula en vivo desde los `viaje_detalle` **de todos los viajes FINALIZADOS que tocaron la cosecha**. Ya no se lee `cosecha_cuadrilla.peso_calculado_empleado` (valor guardado que se desincroniza en silencio). Los detalles de viajes **dentro del rango** entran con su `promedio_aplicado`; los de viajes **de otra quincena** entran con el promedio de conciliación de [§4.6](#46-conciliación-entre-períodos--breaking-change), y su porción se reporta aparte en `kg_extractora_fuera_del_periodo`.

| Prioridad | Condición | Valor | `origen_kg_extractora` |
|---|---|---|---|
| 1 | Ningún viaje FINALIZADO tocó la cosecha | 0 kg | `SIN_DESPACHAR` |
| 2 | `registro_cosecha.peso_confirmado` tiene valor | `round(peso_confirmado / N, 2)`. El pesaje confirmado a mano manda sobre cualquier estimado. | `PESO_CONFIRMADO` |
| 3 | Hay detalles finalizados con promedio | `Σ round((gajos_del_detalle / N) × promedio_aplicado, 2)` sobre los del rango **+** `Σ aporte` de los de otra quincena ([§4.6](#46-conciliación-entre-períodos--breaking-change)) | `BASCULA`, `BASELINE` o `MIXTO` |
| 4 | Detalles sin ningún promedio (dato legacy) | `(gajos_efectivos / N) × promedio_kg_gajo` | `FALLBACK_SNAPSHOT` |
| 5 | Nada de lo anterior | 0 kg | `SIN_DATOS` |

`gajos_del_detalle` = `viaje_detalle.gajos_en_viaje ?? gajos_reconteo ?? gajos_reportados`.

**Qué significa cada `origen_kg_extractora`** — es la diferencia entre un número medido y uno estimado:

| Valor | Significa |
|---|---|
| `BASCULA` | Todos los camiones que la pesaron eran **homogéneos** (un solo lote), así que su promedio es `peso_viaje / gajos`: una medición real. Incluye el camión de otra quincena si fue homogéneo. |
| `BASELINE` | Todos eran **mixtos** (2+ lotes). El peso de un camión revuelto no se puede repartir entre lotes, así que se aplicó una **estimación**: la última medición del lote al día del camión o, si el lote nunca se había pesado, el baseline anual del admin (la misma regla para el camión del rango y para el de otra quincena desde el 2026-11-11). En la práctica se desvía ±6 %. |
| `MIXTO` | Cosecha partida entre un viaje homogéneo y uno mixto. |
| `PESO_CONFIRMADO` | Pesaje registrado a mano sobre la cosecha. |
| `SIN_DESPACHAR` / `SIN_DATOS` | No hay medición aplicable; `kg_extractora` es 0. |

> Una diferencia grande contra un `BASCULA` es una señal real. Contra un `BASELINE` puede ser solo el error de la estimación.

**Campos del detalle por cosecha (`cosechas[]`):**

| Campo | Descripción |
|---|---|
| `fecha` | Fecha de la operación (APROBADA). |
| `lote` | Nombre del lote. |
| `sublote` | Nombre del sublote (puede ser `null`). |
| `remision` | `viaje.numero_remision_extractora` del viaje vinculado a esta cosecha (puede ser `null` si no hay viaje). |
| `gajos_trabajados` | `cosecha.gajos_reportados` (lo que reportó el empleado). |
| `gajos_verificados` | `gajos_reconteo ?? gajos_reportados`. De la **cosecha completa**, igual que los dos anteriores. |
| `diferencia_gajos` | `gajos_verificados − gajos_trabajados`. |
| `n_cuadrilla` | Miembros activos de la cuadrilla de esa cosecha (N). |
| `gajos_persona` | Porción de **este** cuadrillero: `gajos_verificados / N`, exacta (157.5 si son 315 entre 2). Es la base de `kg_trabajado` y `kg_extractora` de la fila. |
| `splits_pendientes` | Cuántos `viaje_detalle` activos de esta cosecha pertenecen a viajes que **aún no están FINALIZADOS**. Si es > 0, la fruta ya está asignada a un camión pero todavía no pasó por báscula: `kg_extractora` está incompleto. |
| `sin_despachar` | `true` si **ningún** viaje FINALIZADO tocó esta cosecha. `kg_extractora` se fuerza a 0. |
| `despachado_fuera_del_periodo` | `true` si la cosecha **sí** se despachó, pero todos sus viajes FINALIZADOS son de otra quincena. **Informativo** (chip "despachado 16/05"): la fruta concilia igual acá, con el promedio de su camión. Ver [§4.6](#46-conciliación-entre-períodos--breaking-change). |
| `gajos_pendientes_enviar` | Gajos reportados en campo que **no están cargados a ningún camión**. Ver [§4.4](#44-alerta-de-gajos-sin-despachar). |
| `gajos_fuera_de_liquidacion` | 🆕 2026-12-10. De esos pendientes, los que **no se van a pagar** (`gajos_trabajados − gajos_verificados`, cuando hay pendientes). `0` en la cosecha que nunca se cargó a un camión: sin reconteo se liquida completa. En el resumen, `total_gajos_fuera_de_liquidacion`. Ver [§4.4](#qué-se-paga-y-qué-no-2026-12-10). |
| `alerta_despacho` | `"ALTA"`, `"BAJA"` o `null`. Severidad derivada de `gajos_pendientes_enviar`. Ver [§4.4](#44-alerta-de-gajos-sin-despachar). |
| `ajuste_gajos` | Contexto del ajuste `MANTENIDO` **más reciente** sobre esta cosecha, o `null`. Objeto `{ accion, motivo, ajustado_por, ajustado_at }`. Ver [§4.4](#44-alerta-de-gajos-sin-despachar). |
| `fecha_viaje` | `Y-m-d` del viaje vinculado, o `null`. Decide en qué quincena entra el **remanente** del peso del camión ([§4.6](#46-conciliación-entre-períodos--breaking-change)). |
| `viaje_homogeneo` | `true` si el viaje llevaba un solo lote. Con `false`, `kg_extractora` viene de una estimación, no de la báscula. |
| `promedio_efectivo` | El kg/gajo con el que se calculó `kg_trabajado` (el del lote, para toda la quincena). |
| `promedio_aplicado` | El kg/gajo que aplicó el viaje al calcular `kg_extractora`. `null` si no hay nada conciliable. |
| `origen_kg_extractora` | De dónde salió `kg_extractora` (ver tabla arriba). |
| `kg_trabajado` | Calculado con `promedio_efectivo` ajustable. **Se paga siempre.** |
| `kg_extractora` | Lo que la báscula recibió de esta cosecha, de **todos** los camiones que la tocaron: los del rango con su `promedio_aplicado`, los de otra quincena con el promedio de conciliación. |
| `kg_extractora_fuera_del_periodo` | Porción de `kg_extractora` que llegó en camiones de otra quincena. `0.00` en el caso normal. |
| `regla_fuera_del_periodo` | Con qué se estimó esa porción: `VIAJE_HOMOGENEO` (promedio del propio camión, medición), `ULTIMO_PROMEDIO_LOTE` (última medición del lote anterior al camión), `BASELINE`, `PESO_CONFIRMADO`, `MIXTO` (más de una regla) o `null` si no hay porción cruzada. Ver [§4.6](#46-conciliación-entre-períodos--breaking-change). |
| `diferencia_kg` | `kg_trabajado − kg_extractora`. Siempre un número. |

**Toda la diferencia de una fila es esto:**

```
diferencia_kg = gajos_persona × (promedio_efectivo − promedio_aplicado)
```

Los dos lados usan los mismos gajos y la misma cuadrilla. Lo único que cambia es el promedio: `promedio_efectivo` es el AVG del lote para toda la quincena, `promedio_aplicado` es lo que aplicó ese camión concreto.

**`promedios_por_lote[]`:** array con un elemento por cada lote distinto en las cosechas del período.

| Campo | Descripción |
|---|---|
| `promedio_auto` | El promedio automático del lote: AVG de las mediciones del período, o la última medición anterior, o el baseline del año (prioridades 2–4 de arriba). `null` si no resolvió nada. |
| `promedio_manual` | Ajuste del admin para esta nómina, o `null`. |
| `promedio_efectivo` | El que se usa en los cálculos (manual si existe, si no el auto). |
| `mediciones_bascula` | Cuántas mediciones de báscula (viajes homogéneos del rango) alimentan `promedio_auto`. `0` cuando es una estimación. |
| `origen` | `BASCULA` (hay mediciones en el rango), `ULTIMO_PROMEDIO_LOTE` (ninguna en el rango; manda la última anterior), `BASELINE` (el lote **nunca se ha pesado**) o `null` (nada que aplicar). 🆕 2026-11-11: `MIXTO` ya no existe, porque el baseline dejó de entrar al AVG. |

> ⚠️ **Todo `origen` distinto de `BASCULA` puede producir ceros falsos.** Sin mediciones en el rango, `promedio_efectivo` es una estimación (la última medición o el baseline) y los camiones mixtos congelaron esa misma estimación en `promedio_aplicado`, así que `diferencia_kg` da **0 en todas las filas de ese lote** — no porque cuadre, sino porque nadie pesó esa fruta por separado. En pantalla se ve mejor que un lote que sí se midió, y es al revés. El front no debe pintar esas filas en verde: `mediciones_bascula = 0` es la señal. Ver [§4.5](#45-checklist-de-cambios-para-el-frontend).

Al llamar `PUT /promedios-lote/{lote}` y luego re-llamar este endpoint, `promedio_efectivo` reflejará el valor manual.

### 4.2 Ajustar promedio efectivo de un lote (por nómina)

`PUT /nominas/{id}/promedios-lote/{lote}`

Requiere permiso `nomina.editar`. La nómina debe estar en BORRADOR.

```json
{ "promedio": 18.50 }
```

Reglas:
- `promedio` es requerido, numérico y mayor a 0.
- Guarda el ajuste en `nomina_promedio_lote` (tabla exclusiva para overrides manuales por nómina × lote). **No escribe en `promedio_lote`**, que es de solo lectura y se genera automáticamente por `ViajeCalculationService` al finalizar viajes.
- Idempotente: llamar dos veces actualiza el registro existente, nunca duplica (UNIQUE por `nomina_id × lote_id`).
- Al ajustar, el `promedio_efectivo` cambia para esta nómina. Llamar nuevamente `GET /validar-cosecha` mostrará la diferencia actualizada. `NominaCalculationService` y `CerrarNominaService` también usan este promedio efectivo, por lo que el pago calculado de cada colaborador y el snapshot de cierre quedarán consistentes con el ajuste.

**Respuesta 200** — devuelve solo el registro actualizado. El frontend debe llamar `GET /validar-cosecha` después para refrescar la tabla de diferencias y los totales:
```json
{
  "message": "Promedio ajustado correctamente",
  "data": {
    "lote_id": 3,
    "lote_nombre": "Lote Norte",
    "promedio_auto": 14.53,
    "promedio_manual": 18.50,
    "promedio_efectivo": 18.50,
    "ajustado_at": "2026-06-30T14:32:00+00:00"
  }
}
```

**Error si CERRADA:** 409 `NOMINA_CERRADA`.

### 4.3 Confirmar validación

`POST /nominas/{id}/validar-cosecha/confirmar`

Requiere permiso `nomina.editar`. La nómina debe estar en BORRADOR.

Persiste el snapshot calculado por el bundle en `nomina_validacion_cosecha`. **Idempotente:** un segundo POST reemplaza al primero con los datos más recientes — nunca duplica (UNIQUE por `nomina_id`).

**Respuesta 200:**
```json
{
  "message": "Validación de cosecha confirmada",
  "data": {
    "id": 7,
    "nomina_id": 12,
    "total_kg_colaboradores": "4250.5000",
    "total_kg_extractora": "4100.0000",
    "diferencia_kg": "150.5000",
    "validado_por": 3,
    "validado_at": "2026-06-10T14:32:00.000000Z"
  }
}
```

`total_kg_colaboradores`, `total_kg_extractora` y `diferencia_kg` son `numeric(16,4)` (son kg; ver [§9](#9-reglas-de-cálculo-normatividad-colombiana)) y se serializan como string con 4 decimales. Reciben los totales del bundle, que hoy se calculan a 2 decimales, así que el cuarto decimal llega en cero.

**Error si CERRADA:** 409 `NOMINA_CERRADA`.

> **Cuándo es obligatorio:** el `POST /nominas/{id}/cerrar` verifica si existen `cosecha_cuadrilla` con operación APROBADA en el rango **cuyo cuadrillero esté en esta nómina**. Si las hay y no hay confirmación → 409 `NOMINA_VALIDACION_COSECHA_REQUERIDA`. Si no las hay, el paso 3 se puede omitir.
>
> El acotamiento por colaborador se introdujo con [§2.6](#26-varias-nóminas-en-un-mismo-período): antes la pregunta era tenant-wide y una nómina de puros administrativos quedaba bloqueada exigiendo validar cosecha ajena. También corrige el caso de una sola nómina a la que solo se le agregaron administrativos.
>
> **🆕 2026-12-12 — una sola regla, expuesta.** La regla vive en `CerrarNominaService::requiereValidacionCosecha()` y sale como `requiere_validacion_cosecha` en `GET /validar-cosecha` ([§4.1](#41-bundle-de-comparación)) y en `paso-4-checklist` ([§3.6](#36-checklist-del-paso-4-del-wizard--get-nominasidpaso-4-checklist)), que antes tenía su propia copia sin acotar. Aplica igual a empleados y a operarios de terceros, y basta **un** colaborador de la nómina con cosecha en el rango para que sea `true`. Con `false`, confirmar sigue permitido (guarda la foto de la conciliación de la finca) pero no hace falta.

> **🆕 2026-10-12 — Reversiones que dejan la confirmación sin efecto.** Si después de confirmar alguien **devuelve a borrador una planilla con cosechas** ([API_OPERACIONES §7.3](./API_OPERACIONES.md)) o **reabre un viaje finalizado** ([API_VIAJES §5.10](./API_VIAJES.md)) cuya fecha cae en el rango de esta nómina (o la de alguna cosecha que transportaba), el backend pone `validado_at = null` en esta nómina: los kilos del bundle cambiaron y el cierre vuelve a exigir `POST /validar-cosecha/confirmar` (`NOMINA_VALIDACION_COSECHA_REQUERIDA`). Esas reversiones solo son posibles mientras la nómina siga **sin colaboradores liquidados**; con una fila `LIQUIDADO` o con la nómina `CERRADA` responden 409 (`OPERACION_EN_NOMINA_LIQUIDADA` / `VIAJE_EN_NOMINA_LIQUIDADA`). Plan: [PLAN_REVERSION_ESTADOS.md](./PLAN_REVERSION_ESTADOS.md).

### 4.4 Alerta de gajos sin despachar

#### El problema que resuelve

La nómina toma las cosechas por **fecha de la operación**, no por fecha del viaje. Una cosecha del 15 de mayo pertenece íntegra a la quincena 1–15 aunque parte de su fruta viaje el 16 o el 17. Eso es correcto y no cambia.

Lo que sí falla es el conteo cuando se liquida a mitad del ciclo de despacho:

```
Cosecha del 15 de mayo — 400 gajos reportados en planilla
  ├─ 250 gajos → cargados al camión del 15  → viaje FINALIZADO
  └─ 150 gajos → siguen en el lote, sin asignar a ningún camión
```

`registro_cosecha.gajos_reconteo` se sincroniza como `SUM(viaje_detalle.gajos_en_viaje)` de los detalles que **existen**. Como el segundo tramo todavía no está enganchado a ningún viaje, el reconteo vale **250**, no 400. Y la liquidación resuelve los gajos como `gajos_reconteo ?? gajos_reportados` — el reconteo tiene prioridad, así que paga **250**.

Los 150 restantes no se recuperan después: la cosecha es del 15, y la nómina de la quincena siguiente filtra por fecha de operación, así que nunca los verá. Si la nómina se cierra en ese estado, `nomina_cosecha_ref` congela los 250 y el faltante es definitivo.

Hasta hoy nada avisa. `splits_pendientes` da 0 porque el único detalle que existe sí está finalizado, y `sin_despachar` da `false` porque el camión del 15 sí pasó por báscula. La cosecha se ve completa y despachada en pantalla.

**Esta alerta hace visible ese estado. No cambia lo que se paga ni bloquea ninguna operación.**

#### Cómo se detecta

```
gajos_pendientes_enviar = MAX(0, gajos_reportados − SUM(viaje_detalle.gajos_en_viaje activos y explícitos))
```

Tres reglas que no son obvias y que el frontend conviene que conozca para interpretar el número:

1. **El techo es `gajos_reportados`, nunca `gajos_reconteo`.** El reconteo *es* la suma de lo asignado, así que restar contra él da siempre 0 y la alerta jamás dispararía. Mismo criterio que `gajos_pendientes_enviar` en `GET /viajes/cosechas-disponibles`.
2. **Un `viaje_detalle` activo con `gajos_en_viaje = NULL` significa "toda la cosecha asignada"** (es lo que valida `COSECHA_YA_ASIGNADA` al asignar). Si existe uno, `gajos_pendientes_enviar = 0` sin importar la resta.
3. **Sobreconteo no alerta.** Si el camión recibió 410 donde se reportaron 400, la resta da negativo y el `MAX(0, …)` lo lleva a 0.

#### Severidades

La fórmula no puede distinguir *"150 gajos siguen en el lote"* de *"10 gajos nunca existieron"* — un faltante por despachar y un **clavijo** (error de conteo de campo, ver [API_VIAJES §13](./API_VIAJES.md#13-ajuste-de-gajos-pendientes)) se ven idénticos en la base. Lo único que los separa es la magnitud: un clavijo son unidades o decenas bajas; un tramo sin despachar es una camionada.

| `alerta_despacho` | Condición | Lectura |
|---|---|---|
| `"ALTA"` | `gajos_pendientes_enviar > 10` | Probablemente hay fruta sin despachar. **Acción sugerida.** |
| `"BAJA"` | `1 <= gajos_pendientes_enviar <= 10` | Probablemente clavijo. Informativa. |
| `null` | `gajos_pendientes_enviar = 0` | Sin pendientes. |

El umbral es **10 gajos**, constante en código. Reutiliza `ViajeController::TOLERANCIA_SOBRECONTEO`, que ya calibra ese mismo margen en el sentido contrario (cuánto sobreconteo se acepta al asignar un split). No es configurable por tenant: es el mismo margen de error de conteo humano en toda finca, y tenerlo en un solo sitio evita que las dos mitades de la balanza se desincronicen.

#### Interacción con los ajustes de gajos

La pantalla de ajuste de gajos ([API_VIAJES §13](./API_VIAJES.md#13-ajuste-de-gajos-pendientes)) ofrece tres acciones. No todas significan lo mismo para la nómina:

| Acción | ¿Silencia la alerta? | Por qué |
|---|---|---|
| `CLAVIJO` | **Sí** | Es una decisión tomada: alguien declaró que esos gajos no existían. Pagar sobre el reconteo pasa a ser lo correcto, no un faltante. |
| `REASIGNADO` | **Sí**, por sí solo | Crea el `viaje_detalle` del tramo faltante, así que `gajos_pendientes_enviar` baja a 0 por la propia fórmula. No hace falta una regla especial. |
| `MANTENIDO` | **No** | Es un *snooze*, no una resolución. |

**Por qué `MANTENIDO` no silencia.** Las dos pantallas hacen preguntas distintas. La de viajes pregunta *"¿quieres arreglar esto ahora?"* — y "después" es una respuesta válida, no se pierde nada esperando. La nómina pregunta *"¿pago 250 en vez de 400 y lo congelo para siempre?"* — ahí no hay después. Un aplazamiento sobre una pregunta sin fecha límite no debe callar una que sí la tiene.

Además el snooze se mide **en viajes finalizados, no en días** (`silenciar_hasta_conteo`), así que no guarda ninguna relación con el calendario de quincenas: en temporada alta puede vencerse en una tarde y en temporada baja no vencerse nunca.

**Pero sí se muestra.** Cuando existe un `MANTENIDO`, el campo `ajuste_gajos` de la fila trae su contexto para que el liquidador decida sin investigar desde cero:

```json
"ajuste_gajos": {
  "accion": "MANTENIDO",
  "motivo": "Esperando confirmar conteo con el supervisor del lote",
  "ajustado_por": "Juan Pérez",
  "ajustado_at": "2026-05-03T16:20:00Z"
}
```

Se devuelve el `MANTENIDO` más reciente **haya expirado o no su snooze**. Verificar la vigencia exigiría contar los viajes finalizados posteriores a la operación por cada cosecha, y no cambiaría la decisión: lo que el liquidador necesita es saber que alguien miró esta cosecha y qué anotó. La fecha viene en el objeto para que juzgue qué tan fresco es el contexto.

#### Dónde aparece

| Superficie | Qué trae |
|---|---|
| `GET /nominas/{id}/validar-cosecha` (§4.1) | `gajos_pendientes_enviar`, `alerta_despacho` y `ajuste_gajos` por fila de `cosechas[]`, más `cosechas_con_gajos_pendientes` y `total_gajos_pendientes_enviar` en el resumen. **Superficie principal.** |
| `GET /nomina-empleado/{id}/preview` (§5.1) | Objeto `alertas_cosecha` acotado a las cosechas de ese colaborador. |
| `POST /nomina-empleado/{id}/liquidar` (§5.3) | Campo `advertencia` en el 200. Liquida igual. |
| `POST /nominas/{id}/cerrar` (§6.1) | Campo `advertencia` en el 200. Cierra igual. |

#### Casos de uso

Sobre el ejemplo de 400 gajos reportados, con umbral en 10:

| # | Situación | Asignado | `gajos_pendientes_enviar` | `alerta_despacho` | Gajos que se liquidan |
|---|---|---|---|---|---|
| 1 | Un solo viaje con toda la cosecha | 400 | 0 | `null` | 400 |
| 2 | Partida, ambos tramos cargados, el 2º aún en CREADO | 250 + 150 | 0 | `null` — avisa `splits_pendientes = 1` | 400 |
| 3 | **Partida, el 2º tramo sin cargar a ningún viaje** | 250 | **150** | **`"ALTA"`** | **250** ⚠ |
| 4 | Nunca asignada a ningún camión | 0 | 400 | `"ALTA"` — avisa `sin_despachar` | 400 |
| 5 | Partida, ambos finalizados, reconteo total 390 | 250 + 140 | 10 | `"BAJA"` (clavijo) | 390 |
| 6 | Sobreconteo: el camión recibió 410 | 410 | 0 | `null` | 410 |
| 7 | Asignación total legacy (`gajos_en_viaje = NULL`) | toda | 0 | `null` | 400 |
| 8 | Ya tiene ajuste `CLAVIJO` aplicado | 250 | 0 | `null` | 250 |
| 9 | Caso 3 + `MANTENIDO` vigente | 250 | 150 | `"ALTA"` + `ajuste_gajos` poblado | 250 ⚠ |

**El caso 3 es el que motiva la alerta y el único que liquida de menos.**

Nótese por qué el caso 4 **no** pierde plata aunque tenga más gajos pendientes: cuando la cosecha nunca se asignó a nada, `gajos_reconteo` queda en `NULL` y el `??` cae a `gajos_reportados`, liquidando los 400 correctamente. El daño aparece solo cuando el reconteo **existe pero está a medias** — exactamente el split partido por el corte de quincena.

#### Qué se paga y qué no (2026-12-10)

"Sin despachar" y "sin pagar" son preguntas distintas, y el aviso las confundía. Caso real (tenant 5, segunda quincena de septiembre de 2026): la cosecha C-1926 del 30, 159 gajos sin ningún camión (caso 4). La nómina la liquidó completa (159 / 2 × 13,00 × $40 = $41.340 por cuadrillero), pero la pantalla decía *"168 gajos sin despachar en 1 cosecha… no se van a pagar… se pagarán 0 de 159"*. Tres errores:

1. **"Se pagarán 0 de 159"** salía de `gajos_asignados_a_viajes` (0). Lo que la nómina paga es `gajos_reconteo ?? gajos_reportados`: sin camión no hay reconteo y se pagan los 159.
2. **"168 gajos en 1 cosecha"** mezclaba los gajos de todas las cosechas con pendientes (159 + 9 de clavijos `BAJA`) con el conteo de las `ALTA` (1).
3. **"No se van a pagar"** es cierto solo en la cosecha cargada a medias (caso 3).

Desde hoy el backend lo dice explícitamente. Cada fila de `alertas_cosecha.cosechas[]` trae:

| Campo | Significado |
|---|---|
| `gajos_a_liquidar` | Gajos de la cosecha completa que la nómina paga: `gajos_reconteo ?? gajos_reportados` (antes de repartir entre la cuadrilla). |
| `gajos_fuera_de_liquidacion` | Gajos sin camión que **no** se pagan. `0` en el caso 4; igual a `gajos_pendientes_enviar` en el caso 3. |
| `se_liquida_completa` | `true` cuando `gajos_fuera_de_liquidacion = 0`: falta despachar, no se descuenta nada. |
| `mensaje` | Texto listo para pintar, ya con la distinción hecha. |

Y en la raíz de `alertas_cosecha`:

| Campo | Significado |
|---|---|
| `total_gajos_pendientes_enviar` | Sin cambio: gajos pendientes de **todas** las cosechas (`ALTA` y `BAJA`). No usarlo junto a `total_alta`. |
| `total_gajos_pendientes_alta` | Gajos pendientes de las cosechas `ALTA`. Es la cifra que acompaña a `total_alta`. |
| `total_gajos_fuera_de_liquidacion_alta` | De esos, los que no se pagan. `0` = todo se liquida. |
| `mensaje` | Texto del aviso previo a liquidar; `null` si `total_alta = 0`. |

| Situación (400 reportados) | `gajos_pendientes_enviar` | `gajos_a_liquidar` | `gajos_fuera_de_liquidacion` | `se_liquida_completa` |
|---|---|---|---|---|
| Caso 3 — 250 cargados, 150 sin camión | 150 | 250 | 150 | `false` |
| Caso 4 — nunca cargada | 400 | 400 | 0 | `true` |
| Caso 5 — clavijo, 390 cargados | 10 | 390 | 10 | `false` |

La `advertencia` de `POST /liquidar` y `POST /cerrar` cambia en lo mismo: `total_gajos_pendientes_enviar` pasa a contar **solo las `ALTA`** (las mismas de `cosecha_ids`), se agrega `total_gajos_fuera_de_liquidacion` y el `texto` (repetido en `mensaje`) ya no dice que se perdieron gajos cuando se pagaron completos. En Validar Cosecha se agregan `gajos_fuera_de_liquidacion` por fila y `total_gajos_fuera_de_liquidacion` en el resumen.

**No cambia lo que se paga**: solo lo que se informa. Entrega para el front: [ENTREGA_FRONT_ALERTA_GAJOS_SIN_DESPACHAR.md](./ENTREGA_FRONT_ALERTA_GAJOS_SIN_DESPACHAR.md).

#### Principios de uso

- **No es un error.** Llega en respuestas 200 y ninguna operación se bloquea. Discriminar por presencia del campo, no por `code`.
- **Solo las `"ALTA"` son incidentes.** Las `"BAJA"` son clavijos esperados; convertirlas en alertas visibles hace que el liquidador deje de leer las que importan.
- **Se resuelve cargando la fruta al camión**, no dentro de la nómina. Tras hacerlo, `gajos_reconteo` se recalcula entero (no acumula) y basta con volver a liquidar — funciona mientras la nómina siga en BORRADOR.
- **El cierre es el único punto de no retorno.** Ahí la confirmación explícita no es opcional.

> **Lista de tareas concreta por pantalla:** [§4.5](#45-checklist-de-cambios-para-el-frontend).

### 4.5 Checklist de cambios para el frontend

Consolidado de todo lo que cambia por esta feature, por pantalla. **Ningún endpoint nuevo y ninguna ruta modificada** — solo campos adicionales en respuestas que ya se consumen, así que nada de lo existente se rompe si se ignoran.

#### Pantalla 1 — Wizard paso 3 "Validar Cosecha"

`GET /nominas/{id}/validar-cosecha`

| Campo | Dónde | Estado | Qué hacer |
|---|---|---|---|
| `gajos_pendientes_enviar` | cada `cosechas[]` | 🆕 nuevo | Columna nueva en la tabla de cosechas del colaborador. Ocultar la celda si es 0. |
| `alerta_despacho` | cada `cosechas[]` | 🆕 nuevo | `"ALTA"` → fila destacada + icono de advertencia. `"BAJA"` → texto gris, sin icono. `null` → nada. |
| `ajuste_gajos` | cada `cosechas[]` | 🆕 nuevo | Si no es `null`, tooltip o línea secundaria: *"{ajustado_por} marcó MANTENIDO el {ajustado_at}: {motivo}"*. |
| `cosechas_con_gajos_pendientes` | resumen | 🆕 nuevo | Banner en el encabezado del paso si es > 0. |
| `total_gajos_pendientes_enviar` | resumen | 🆕 nuevo | Cifra del banner. |
| `splits_pendientes` | cada `cosechas[]` | ⚠️ ya existía, sin documentar | Ver nota abajo. |
| `sin_despachar` | cada `cosechas[]` | ⚠️ ya existía, sin documentar | Ver nota abajo. |
| `cosechas_sin_despachar` | resumen | ⚠️ ya existía, sin documentar | Ver nota abajo. |
| `total_kg_sin_despachar` | resumen | ⚠️ ya existía, sin documentar | Ver nota abajo. |

**Banner sugerido** cuando `cosechas_con_gajos_pendientes > 0`:

> ⚠️ **{total_gajos_pendientes_enviar} gajos sin despachar en {cosechas_con_gajos_pendientes} cosecha(s).**
> Esa fruta se cortó en este período pero no está cargada a ningún camión. *(si `total_gajos_fuera_de_liquidacion > 0`)* **{total_gajos_fuera_de_liquidacion} de esos gajos no entran en la liquidación**: cárgalos a un viaje y vuelve a liquidar, o continúa si ya sabes que no van a despacharse. *(si es 0)* Se liquidan completos sobre lo reportado en la planilla; falta despacharlos.

> **Corregido 2026-12-10.** El copy anterior decía sin más que esa fruta "no entra en la liquidación". Es falso para la cosecha que nunca se cargó a un camión, que se liquida completa ([§4.4](#qué-se-paga-y-qué-no-2026-12-10)).

**Acción de resolución:** desde la fila alertada, enlace a la pantalla de viajes filtrada por esa cosecha (`GET /viajes/cosechas-disponibles` la lista con su `gajos_pendientes_enviar`). Cargar la fruta con `POST /viajes/{id}/detalles` es lo que cierra el caso.

**🆕 2026-12-03 — Botón "Revisar" del banner.** Si el banner lleva a la pantalla de Ajustes de cosecha (`GET /viajes/ajuste-gajos`), debe abrirla con `?fecha_desde={fecha_inicio}&fecha_hasta={fecha_fin}` de la nómina. Sin esos parámetros el listado es de todo el tenant y muestra pendientes de otras quincenas que no tienen nada que ver con esta nómina. Con las dos fechas queda solo el período, que es lo que cuenta el banner. Detalle del parámetro y de por qué las cifras del banner y del listado pueden no coincidir: [API_VIAJES §13.7](./API_VIAJES.md).

#### Pantalla 2 — Editor de liquidación (modal por colaborador)

`GET /nomina-empleado/{id}/preview` → `alertas_cosecha` (🆕 nuevo, **siempre presente, nunca `null`**)

1. Si `alertas_cosecha.total_alta > 0`, mostrar advertencia **antes** de habilitar el botón de confirmar. Mismo patrón visual que `pendientes_por_aprobar` (§5.1), que ya está implementado.
2. Listar `alertas_cosecha.cosechas[]` filtrando por `alerta_despacho = "ALTA"`, con fecha, lote y gajos pendientes.
3. **No bloquear el botón.** El liquidador puede continuar; la advertencia es para que decida con la información a la vista.

**Copy (corregido 2026-12-10): pintar los textos del backend.**

- Título del aviso: `alertas_cosecha.mensaje` (o armarlo con `total_gajos_pendientes_alta` y `total_alta`; **no** con `total_gajos_pendientes_enviar`, que incluye los clavijos).
- Línea por cosecha: `{fecha} · {lote} · {sublote}: {cosechas[].mensaje}`.

> ⚠️ **159 gajos sin despachar en 1 cosecha. Se liquidan completos sobre lo reportado en la planilla; falta cargar la fruta a un camión.**
> 2026-09-30 · Bambu · Bambu 1: 159 gajos sin cargar a ningún camión. Se liquidan los 159 reportados en la planilla: falta despachar la fruta.

> ⚠️ **150 gajos sin despachar en 1 cosecha. Si liquidas ahora, 150 gajos no se pagan. Carga la fruta al camión y vuelve a liquidar para incluirlos.**
> 2026-05-15 · Lote 1 - Norte · Sublote A: 150 gajos sin cargar a ningún camión. Si se liquida ahora se pagan 250 de 400: 150 gajos quedan fuera hasta que se carguen.

El copy anterior (*"se pagarán {gajos_asignados_a_viajes} de {gajos_reportados}"*) queda **derogado**: en la cosecha sin camión daba "0 de 159" cuando se pagan los 159. Si se arma el texto en el cliente, usar `gajos_a_liquidar` y `gajos_fuera_de_liquidacion`, y resaltar "no se pagan" solo cuando `se_liquida_completa = false`.

`POST /liquidar` y `PUT /liquidacion` devuelven `advertencia` (🆕 nuevo, **presente solo si hubo ALTA**). Mostrarla como toast tras el guardado exitoso — no como error.

#### Pantalla 3 — Diálogo de cierre de nómina

**Este es el cambio importante**, porque el cierre es el único paso irreversible.

1. **Antes** de disparar `POST /nominas/{id}/cerrar`, llamar `GET /validar-cosecha` y revisar `cosechas_con_gajos_pendientes`.
2. Si es > 0, diálogo de confirmación explícita — no el confirm genérico de cierre:

> **Vas a cerrar con {total_gajos_pendientes_enviar} gajos sin despachar.**
> Esos gajos quedarán fuera de la liquidación de forma permanente: la cosecha pertenece a este período por fecha de operación, así que la nómina siguiente no los va a tomar.
> **¿Cerrar de todas formas?**

3. El backend **no bloquea**: si se dispara el POST igual, responde 200 con `advertencia`. Mostrarla también en la pantalla de resultado.

#### Nota sobre los 4 campos marcados ⚠️

`splits_pendientes`, `sin_despachar`, `cosechas_sin_despachar` y `total_kg_sin_despachar` **ya venían en la respuesta** — estaban implementados en el backend pero no documentados aquí, así que probablemente la UI actual los ignora. Se documentaron en §4.1 junto con los nuevos porque se leen juntos y responden preguntas distintas sobre la misma cosecha:

| Campo | Pregunta que responde | ¿Implica que se paga de menos? |
|---|---|---|
| `sin_despachar` | ¿Pasó algo de esta cosecha por báscula? | No — sin detalles, `gajos_reconteo` queda `NULL` y se liquida sobre `gajos_reportados`. |
| `splits_pendientes` | ¿Hay fruta ya asignada a un camión que aún no llegó? | No en gajos; sí deja `kg_extractora` incompleto. |
| `gajos_pendientes_enviar` | ¿Hay fruta que ni siquiera tiene camión? | **Solo si la cosecha está cargada a medias** (`gajos_fuera_de_liquidacion > 0`). Es el único de los tres que puede costar plata. |

Renderizar los otros dos es opcional y es una tarea aparte de esta feature.

#### Resumen de esfuerzo

| Pantalla | Cambio | Prioridad |
|---|---|---|
| Cierre de nómina | Confirmación previa leyendo `GET /validar-cosecha` | **Alta** — es lo que evita la pérdida |
| Paso 3 | Columna + banner + enlace a viajes | Alta — es donde se resuelve |
| Editor de liquidación | Advertencia no bloqueante + toast | Media |
| Paso 3 (campos ⚠️) | Renderizar `splits_pendientes` / `sin_despachar` | Baja, opcional |

---

### 4.6 Conciliación entre períodos — ⚠️ breaking change

#### El caso

Cortar el día 15 y despachar el 16 es rutina en campo. La remisión 0076 (viaje 76: `fecha_viaje` 16/05, homogéneo, 13 960 kg, 1 502 gajos) llevó **967 gajos cortados el 15** y 535 cortados el 16. Esa fruta del 15 **pertenece a la quincena 1–15**: se paga ahí (`gajos × promedio × precio`, por fecha de la operación) y se tiene que conciliar ahí. Y en la quincena 16–31 el camión no puede entrar completo, porque parte de su báscula ya se concilió en la anterior.

La versión anterior de este contrato (2026-09-01) restaba esa fruta del lado colaborador (`total_kg_despachado_fuera_del_periodo`) y dejaba sus filas en `kg_extractora = 0`, `diferencia_kg = null`. **Queda derogada.**

#### La regla

Para una nómina con rango `P`, un detalle es **cruzado** cuando la fecha de la cosecha y la `fecha_viaje` caen en lados distintos de `P`:

```
total_kg_extractora = Σ peso_viaje                      viajes con fecha_viaje ∈ P             (A) total_kg_extractora_viajes_del_periodo
                    + Σ aporte(d)  cosecha ∈ P, viaje ∉ P  fruta de P en camiones de otra quincena  (B) total_kg_extractora_de_viajes_fuera_del_periodo
                    − Σ aporte(d)  cosecha ∉ P, viaje ∈ P  fruta ajena ya conciliada en su quincena (C) total_kg_extractora_de_cosechas_fuera_del_periodo

diferencia_kg       = total_kg_colaboradores − total_kg_extractora
```

`aporte(d) = N × round((gajos_del_detalle / N) × promedio_conciliacion, 2)` — el mismo redondeo por persona de las filas, así que `Σ kg_extractora_fuera_del_periodo` de las filas es exactamente (B).

**`promedio_conciliacion`, en orden (las tres reglas del negocio):**

| # | Condición | Promedio | `regla` |
|---|---|---|---|
| 1 | `peso_confirmado` | proporcional: `peso_confirmado × gajos_del_detalle / gajos_efectivos` | `PESO_CONFIRMADO` |
| 2 | viaje **homogéneo** | `promedio_aplicado` del detalle = promedio del propio camión (`peso_viaje / gajos`): medición real | `VIAJE_HOMOGENEO` |
| 3 | viaje **mixto** | último `promedio_lote` generado por un viaje homogéneo del lote con `fecha ≤ fecha_viaje` (incluye el mismo día) | `ULTIMO_PROMEDIO_LOTE` |
| 4 | mixto sin medición previa | baseline del lote del año del viaje (`viaje_id IS NULL`) | `BASELINE` |
| 5 | nada de lo anterior | `promedio_aplicado` del detalle, o el snapshot `promedio_kg_gajo` | `PROMEDIO_APLICADO` / `FALLBACK_SNAPSHOT` |

> El mixto **no** lee `promedio_aplicado` sino que vuelve a resolver la regla 3–4 con la misma función (`PromedioLoteResolver::aFecha`). Desde el 2026-11-11 `ViajeCalculationService::procesarNoHomogeneo()` congela exactamente eso al finalizar (antes congelaba el baseline primero), así que para viajes nuevos los dos números coinciden; para viajes mixtos finalizados antes de esa fecha `promedio_aplicado` puede seguir siendo el baseline.

**La regla 3 (quincena siguiente) es el término (C).** El camión entra completo en (A) y se le resta lo que su fruta ajena ya aportó en (B) de la otra quincena, calculado con la **misma función**. La quincena del viaje se queda con el remanente y las dos quincenas suman exactamente `peso_viaje`. Como `promedio_aplicado` y `promedio_lote` quedan congelados al finalizar, `aporte(d)` es determinista: no se lee el snapshot de ninguna nómina (un período puede tener varias).

`sin_despachar` sigue siendo otra cosa: fruta que **nunca** pasó por báscula. Entra a `diferencia_kg` porque el descuadre es lo único que la delata ([§4.4](#44-alerta-de-gajos-sin-despachar)).

#### El ejemplo real — viaje 76, tenant 5

| Quincena | (A) | (B) | (C) | `total_kg_extractora` |
|---|---|---|---|---|
| 1–15 mayo (nómina 61) | 90 240,00 | +8 983,44 (967 gajos × 9,29) | 0 | **99 223,44** |
| 16–31 mayo | 13 960,00 + los demás camiones del rango | 0 | −8 983,44 | el viaje 76 aporta 13 960 − 8 983,44 = **4 976,56** |

`promedio_aplicado` del viaje 76 está guardado a 2 decimales (9,29): se finalizó antes de la migración de precisión. Por eso sus 535 gajos del 16 suman 4 970,18 en filas y la cabecera se queda con 4 976,56: los 6,38 kg son el residuo del promedio recortado (`1 502 × 9,29 = 13 953,58 ≠ 13 960`), el mismo que ya existe entre Σ filas y `peso_viaje` de cualquier viaje viejo. Con viajes nuevos (4 decimales) es de centavos.

Para la nómina 61 la diferencia pasa de +1 427 kg (1,6 %) a **+2 607 kg (2,6 %)**. Es la señal real: esos 967 gajos se pagan a 10,51 (AVG de la quincena) y la báscula del 16 los pesó a 9,29.

#### `viajes_conciliados_entre_periodos[]`

Un elemento por camión cruzado. Es lo que explica por qué `total_kg_extractora` no es la suma de las remisiones del rango:

```json
{
  "viaje_id": 76, "remision": "0076", "fecha_viaje": "2026-05-16", "es_homogeneo": true, "peso_viaje": 13960.00,
  "direccion": "SUMA",
  "cosechas": 3, "gajos": 967, "promedio": 9.29, "kg": 8983.44, "regla": "VIAJE_HOMOGENEO"
}
```

| Campo | Descripción |
|---|---|
| `direccion` | `SUMA` = el camión salió fuera del rango y trae fruta de esta quincena (B). `RESTA` = salió dentro del rango y trae fruta ajena (C). Un camión va en una sola dirección. |
| `cosechas`, `gajos` | Cuántas cosechas cruzadas y cuántos gajos aportó ese camión. |
| `promedio` | Derivado: `kg / gajos`, a 4 decimales. |
| `kg` | Lo que sumó o restó a `total_kg_extractora`. |
| `regla` | La de la tabla de arriba, o `MIXTO` si dentro del camión se aplicó más de una. |

El snapshot de `POST /validar-cosecha/confirmar` guarda los tres términos y este array en `nomina_validacion_cosecha.conciliacion_entre_periodos` (JSON; `null` en snapshots anteriores a 2026-09-04).

#### Qué cambia para el front

| Campo | Antes (2026-09-01) | Ahora |
|---|---|---|
| `total_kg_extractora` | Σ peso_viaje del rango | (A) + (B) − (C) |
| `diferencia_kg` (cabecera) | `colaboradores − fuera − extractora` | `colaboradores − extractora` |
| `total_kg_despachado_fuera_del_periodo` | número | **eliminado** |
| `kg_extractora` (fila) | 0 si el camión era de otra quincena | incluye la porción cruzada con su promedio |
| `diferencia_kg` (fila) | `null` cuando `despachado_fuera_del_periodo` | siempre número |
| `kg_trabajado_fuera_del_periodo` (fila) | número | **eliminado** |
| `origen_kg_extractora` | incluía `FUERA_DEL_PERIODO` | ese valor ya no existe |
| nuevos en cabecera | — | `total_kg_extractora_viajes_del_periodo`, `total_kg_extractora_de_viajes_fuera_del_periodo`, `total_kg_extractora_de_cosechas_fuera_del_periodo`, `viajes_conciliados_entre_periodos[]` |
| nuevos por fila | — | `kg_extractora_fuera_del_periodo`, `regla_fuera_del_periodo` |

**Cabecera sugerida** — la tarjeta "Despachado fuera" desaparece como resta; Extractora se explica sola:

```
Colaboradores                              101 830,6 kg
Extractora                                  99 223,4 kg
   Viajes del período                       90 240,0
   Fruta del 15 en la 0076 del 16/05        +8 983,4   ⓘ 967 gajos × 9,29 (camión homogéneo)
   Ya conciliado en la quincena anterior        −0,0
──────────────────────────────────────────────────────
Diferencia                                  +2 607,1 kg  (2,6 %)
```

Mostrar las líneas de desglose solo cuando (B) o (C) ≠ 0; el detalle por camión sale de `viajes_conciliados_entre_periodos[]` (tooltip o expandible). El chip "despachado 16/05" de la fila se mantiene con `despachado_fuera_del_periodo` / `fecha_viaje`; en el detalle expandible, `kg_extractora_fuera_del_periodo` y `regla_fuera_del_periodo` dicen cuánto y con qué promedio.

**Semáforo por porcentaje, no por kilos absolutos.** Evaluar sobre `diferencia_kg / total_kg_colaboradores`:

| Umbral | Estado |
|---|---|
| < 2 % | Normal — es el ruido esperado de los camiones mixtos |
| 2–5 % | Revisar |
| > 5 % | Significativa |

#### Por qué queda una diferencia residual

Un viaje **mixto** (2+ lotes) no permite repartir el peso de la báscula entre los lotes, así que aplica una estimación: la última medición del lote al día del camión o, si nunca se había pesado, el baseline anual del admin (en la auditoría el camión del rango todavía congelaba el baseline primero; desde el 2026-11-11 usa la misma regla que el de otra quincena). En la quincena auditada, los 3 viajes homogéneos cuadraron a ≤ 0,7 % (residuo del `floor(gajos/N)` que existía en ese momento; desde 2026-09-04 el reparto es exacto y ese residuo desapareció) y los 4 mixtos fallaron entre −5,4 % y +6,0 %.

Eso **no se arregla con código**: despachar homogéneo es lo que hace que la conciliación cuadre sola. `origen_kg_extractora`, `viaje_homogeneo` y `regla_fuera_del_periodo` existen para que la pantalla pueda distinguir un descuadre medido de uno estimado.

#### Validación relacionada — `fecha_viaje`

Como `fecha_viaje` decide en qué quincena entra el remanente del peso de un viaje, se valida su coherencia. `POST /viajes/{id}/detalles` y `POST /viajes/{id}/finalizar` responden **422 `FECHA_VIAJE_ANTERIOR_A_COSECHA`** si el viaje figura saliendo antes de que se cortara la fruta que transporta:

```json
{
  "message": "El viaje es del 2026-05-01 y transporta la cosecha #191, cortada el 2026-05-04. Corrija la fecha del viaje antes de finalizarlo.",
  "code": "FECHA_VIAJE_ANTERIOR_A_COSECHA",
  "detalle": { "fecha_viaje": "2026-05-01", "cosecha_id": 191, "fecha_cosecha": "2026-05-04" }
}
```

Para datos ya cargados: `php artisan viajes:auditar-fechas --tenant=5` los lista (solo lectura; la corrección es manual porque mover una fecha cambia en qué quincena se concilia ese remanente).

---

## 5. Liquidar colaborador (empleado u operario, 1 a 1)

Pantalla dedicada post-wizard: liquidación **individual** de cada fila de `nomina_empleado` (sea empleado propio u operario de tercero). El editor abre cargando `GET /preview` y (para VARIABLE) `GET /resumen-trabajo` en paralelo, muestra los valores propuestos, permite ajustes manuales, y persiste con `POST /liquidar` (o `PUT /liquidacion` para re-liquidar mientras la nómina siga BORRADOR).

El motor ramifica automáticamente: si `nomina_empleado.operario_id !== null`, el cálculo omite conceptos legales obligatorios (SALUD/PENSION/FSP), subsidio de transporte, ausencias y horas extras — el operario cobra solo jornales + cosecha (ver §9.8).

### 5.1 Preview de cálculo

`GET /nomina-empleado/{id}/preview`

Calcula sin persistir. Es **idempotente** y no requiere permiso `nomina.liquidar` para leerlo (sí lo requiere para confirmar después). Devuelve los valores propuestos para el editor.

```json
{
  "data": {
    "dias_periodo": 15,
    "dias_trabajados": 15,
    "salario_base": 750000,
    "total_jornales": 0,
    "total_cosecha": 0,
    "complemento_smlv": 0,
    "total_horas_extra": 0,
    "total_recargos": 0,
    "total_incapacidades": 0,
    "dias_ausencia_descontados": 0,
    "dias_ausencia_remunerados": 0,
    "dias_ausencia_remunerados_con_auxilio": 0,
    "dias_auxilio_transporte": 15,
    "total_ausencias_descuento": 0,
    "total_devengado": 750000,
    "subsidio_transporte": 81000,
    "subsidio_transporte_estado": "APLICA",
    "subsidio_transporte_mensaje": null,
    "conceptos_legales": [
      { "concepto_id": 1, "codigo": "SALUD",   "nombre": "Descuento Salud (4%)",   "porcentaje": 4, "base": 750000, "valor": 30000, "clave": "SALUD",   "excluido": false, "valor_no_descontado": 0 },
      { "concepto_id": 2, "codigo": "PENSION", "nombre": "Descuento Pensión (4%)", "porcentaje": 4, "base": 750000, "valor": 30000, "clave": "PENSION", "excluido": false, "valor_no_descontado": 0 }
    ],
    "exclusion_deducciones_legales": {
      "disponibles": ["SALUD", "PENSION"],
      "excluidas": [],
      "guardadas": [],
      "cambia": false,
      "total_no_descontado": 0,
      "motivo": null,
      "puede_excluir": true,
      "permiso": "nomina.excluir_deducciones"
    },
    "total_deducciones_legales": 60000,
    "total_neto_propuesto": 771000,
    "empleado": {
      "id": 5, "nombre_completo": "María González López",
      "documento": "1098765432", "cargo": "Administradora",
      "salario_tipo": "FIJO",
      "predio": { "id": 1, "nombre": "Puerto Arturo" }
    },
    "prestamos_pendientes": [
      {
        "prestamo_cuota_id": 42,
        "prestamo_id": 7,
        "concepto": "Préstamo personal",
        "numero_cuota": 4,
        "total_cuotas": 10,
        "anio": 2026, "mes": 5, "quincena": 1,
        "monto": 150000,
        "saldo_restante_prestamo": 900000,
        "atrasada": false,
        "aplicada_en_esta_liquidacion": false,
        "aplicar_por_defecto": true
      }
    ],
    "prestamos_vigentes": [
      {
        "prestamo_id": 7,
        "concepto": "Préstamo personal",
        "valor_total": 1500000,
        "saldo_pendiente": 900000,
        "cuota_valor": 150000,
        "cuotas_pagadas": 4,
        "num_cuotas": 10,
        "cuotas_pendientes": 6,
        "cuotas_atrasadas": 0,
        "proxima_cuota": { "prestamo_cuota_id": 42, "numero_cuota": 4, "anio": 2026, "mes": 5, "quincena": 1, "monto": 150000 },
        "cuotas_aplicadas_en_esta_liquidacion": 0,
        "saldado_en_esta_liquidacion": false
      }
    ],
    "total_prestamos_propuesto": 150000,
    "total_neto_propuesto_con_prestamos": 621000,
    "detalle_horas_extra": [
      {
        "id": 77,
        "fecha": "2026-04-17",
        "codigo": "HED",
        "tipo_nombre": "Hora Extra Diurna",
        "es_extra": true,
        "cantidad_horas": 2.0,
        "valor_hora_base": 6250.00,
        "porcentaje_recargo": 25.00,
        "paga_hora_completa": true,
        "valor_calculado": 15625.00,
        "observacion": "Cierre de lote tras lluvia"
      }
    ],
    "detalle_ausencias": [
      {
        "id": 90,
        "ausencia_ids": [90],
        "tipo": "INCAPACIDAD_EPS",
        "motivo_nombre": "Incapacidad EPS - General",
        "fecha_inicio": "2026-04-15",
        "fecha_fin": "2026-04-17",
        "dias_en_rango": 3,
        "es_remunerada": true,
        "porcentaje_pago": 66.67,
        "porcentaje_efectivo": 88.89,
        "valor_dia": 75000.00,
        "valor_calculado": 200002.50,
        "afecta": "INCAPACIDAD",
        "afecta_auxilio_transporte": true,
        "dias_con_auxilio": 0,
        "dias_evento": 3,
        "posicion_desde": 1,
        "posicion_hasta": 3,
        "dias_empleador": 2,
        "dias_eps": 1,
        "dias_eps_prolongada": 0,
        "piso_smlv_aplicado": false,
        "tramos": [
          { "tramo": "EMPLEADOR", "posicion_desde": 1, "posicion_hasta": 2, "fecha_desde": "2026-04-15", "fecha_hasta": "2026-04-16",
            "dias": 2, "porcentaje": 100.0, "valor_dia": 75000.00, "valor_dia_pagado": 75000.00, "piso_smlv": false, "valor": 150000.00 },
          { "tramo": "EPS", "posicion_desde": 3, "posicion_hasta": 3, "fecha_desde": "2026-04-17", "fecha_hasta": "2026-04-17",
            "dias": 1, "porcentaje": 66.67, "valor_dia": 50002.50, "valor_dia_pagado": 50002.50, "piso_smlv": false, "valor": 50002.50 }
        ],
        "resumen": "Evento del 15/04/2026 al 17/04/2026 (3 días): días 1-2 al 100 % (a cargo del empleador) · día 3 al 66,67 % (EPS)"
      },
      {
        "id": 91,
        "tipo": "PERMISO_NO_REMUNERADO",
        "motivo_nombre": "Permiso personal no remunerado",
        "fecha_inicio": "2026-04-10",
        "fecha_fin": "2026-04-10",
        "dias_en_rango": 1,
        "es_remunerada": false,
        "porcentaje_pago": 0.0,
        "valor_dia": 50000.00,
        "valor_calculado": 0.00,
        "afecta": "SIN_PAGO",
        "resumen": "No se paga ni se descuenta: el día no produjo (CST art. 53). Valor de referencia del día: $50.000,00.",
        "afecta_auxilio_transporte": true,
        "dias_con_auxilio": 0
      }
    ],
    "dias_productivos": 12,
    "dias_descanso_pagados": 2,
    "dias_descanso_trabajados": 1,
    "dias_descanso_perdidos": 0,
    "total_dominicales": 80000.00,
    "total_festivos": 0.00,
    "total_descanso_perdido": 0.00,
    "total_recargo_dominical": 64000.00,
    "clasificacion_descanso": "OCASIONAL",
    "detalle_dominicales_festivos": [
      {
        "fecha": "2026-05-10",
        "tipo": "DOMINICAL",
        "nombre": "Descanso dominical",
        "coincide_domingo": false,
        "trabajado": true,
        "valor_dia_base": 80000.00,
        "origen_promedio": "SEMANA",
        "ventana_inicio": "2026-05-04",
        "ventana_fin": "2026-05-09",
        "dias_trabajados_ventana": 6,
        "dias_laborables_ventana": 6,
        "dias_falta_injustificada": 0,
        "resultado": "PAGADO",
        "motivo": null,
        "valor_descanso": 80000.00,
        "porcentaje_recargo": 80.00,
        "base_recargo": 80000.00,
        "valor_recargo": 64000.00,
        "origen_recargo": "AUTOMATICO",
        "observacion": null
      }
    ],
    "advertencias": [],
    "dias_injustificados": 2,
    "detalle_faltas_injustificadas": [
      {
        "fecha": "2026-08-04",
        "origen": "NO_REGISTRADO_EN_PLANILLA",
        "valor_dia": 100000.00,
        "impacto": "DIA_DESCONTADO",
        "consecuencia_dominical": "2026-08-09"
      }
    ],
    "dias_vacaciones": 7,
    "detalle_vacaciones": [
      {
        "vacacion_id": 1,
        "numero_comprobante": "VAC-1",
        "origen": "SISTEMA",
        "estado": "APROBADA",
        "modo_pago": "NOMINA",
        "fecha_desde": "2026-10-16",
        "fecha_hasta": "2026-10-22",
        "dias": 7,
        "dias_calendario": 7,
        "valor_dia": 58363.50,
        "dias_pago": 18,
        "dias_remunerados": 7,
        "valor_tramo": 408544.50,
        "paga_dinero_aqui": false,
        "valor_dinero": 0.00,
        "dias_dinero": 0.0,
        "valor_disfrute": 1050543.00,
        "pagada_aqui": true
      }
    ],
    "total_vacaciones": 408544.50,
    "total_vacaciones_compensadas": 0.00,
    "dias_vacaciones_pagados": 7,
    "pendientes_por_aprobar": {
      "horas_extra": 2,
      "ausencias": {
        "total": 1,
        "fechas": ["2026-08-05"],
        "dias_impactados": 1,
        "impacto_estimado": 100000.00
      }
    },
    "bloqueos": [
      {
        "code": "NOVEDADES_PENDIENTES_EN_PERIODO",
        "mensaje": "El colaborador tiene 1 ausencia(s) PENDIENTE(s) de aprobación que cruzan el período (2026-08-05): apruebe o rechace las ausencias en Novedades antes de liquidar. Una novedad sin aprobar no entra al cálculo y ese día se pagaría como falta injustificada.",
        "message": "…",
        "ausencias": [
          { "id": 91, "tipo": "CALAMIDAD_DOMESTICA", "motivo": { "id": 4, "nombre": "Calamidad doméstica", "color": "#f59e0b" },
            "fecha_inicio": "2026-08-05", "fecha_fin": "2026-08-05", "dias_en_periodo": 1, "origen": "NOVEDADES", "operacion_id": null,
            "enlaces": { "detalle": "novedades/ausencias/91", "aprobar": "novedades/ausencias/91/aprobar", "rechazar": "novedades/ausencias/91/rechazar" } }
        ],
        "vacaciones": [],
        "fechas": ["2026-08-05"]
      }
    ]
  }
}
```

> **`prestamos_pendientes`:** cuotas PENDIENTE de préstamos VIGENTES cuyo período `(anio, mes, quincena)` coincide con el de la nómina actual **o es anterior** (🆕 **atrasadas**, 2026-11-19: quedaron sin descontar en liquidaciones pasadas; llegan con `atrasada: true`, ordenadas por préstamo y `numero_cuota`, así que van antes de la del período). Solo aparece en el preview de **colaboradores internos** (no operarios). El liquidador decide si incluye o no cada cuota en `deducciones_voluntarias` al confirmar (ver §5.3). `[]` si no hay ninguna. 🆕 **2026-11-19:** el editor **aplica por defecto** la cuota del período y las atrasadas, y el liquidador quita, una por una, las que no corresponden ([ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md](./ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md)). Cada cuota trae su período (`anio`, `mes`, `quincena`; `null` en MENSUAL), `atrasada`, `aplicar_por_defecto` (lo que el editor marca al abrir: `true` en toda cuota listada de una fila PENDIENTE; en una fila LIQUIDADO, solo en lo que esa fila aplicó) y `aplicada_en_esta_liquidacion` (la cuota está APLICADA **por esta misma fila**; se lista aunque sea futura, p. ej. una adelantada). Una cuota MENSUAL cuenta como atrasada desde la primera quincena del mes siguiente (`ReglaReliquidacionPrestamo::indicePeriodo()`).

> **`prestamos_vigentes`:** todo préstamo VIGENTE del colaborador, tenga o no cuota en este período, con `saldo_pendiente` (suma de los montos pendientes: el `valor` exacto que exige `saldar`, §5.3) y `proxima_cuota` (la primera PENDIENTE, por si se adelanta). Solo colaboradores internos; `[]` si no tiene. 🆕 **2026-11-19:** `cuotas_atrasadas` (cuántas de las pendientes son de períodos anteriores al de la nómina), `cuotas_aplicadas_en_esta_liquidacion` (cuántas cuotas del préstamo aplicó esta fila; 0 en una fila PENDIENTE) y `saldado_en_esta_liquidacion` (esta fila descontó **todo el saldo**: el préstamo se lista aunque hoy esté PAGADO y sus cuotas **no** van en `prestamos_pendientes[]`). Detalle en [API_PRESTAMOS.md §7.1](./API_PRESTAMOS.md).

> 🆕 **Preview de una fila LIQUIDADO (2026-11-19).** `PUT …/liquidacion` devuelve a PENDIENTE toda cuota que la fila aplicó y reaplica solo lo que traiga el nuevo payload (§5.3). Para que el editor no la "desaplique" en silencio, el bloque de préstamos de una fila LIQUIDADO se calcula **como si esa reversión ya hubiera ocurrido**: las cuotas que la fila aplicó vuelven a listarse (`aplicada_en_esta_liquidacion: true`, `aplicar_por_defecto: true`), `saldo_restante_prestamo`, `saldo_pendiente`, `cuotas_pendientes`, `cuotas_pagadas` y `proxima_cuota` las cuentan como pendientes, y un préstamo que la fila saldó aparece con `saldado_en_esta_liquidacion: true` y el saldo completo que `saldar` volverá a exigir. La cuota del período que esa liquidación **omitió** se lista con `aplicar_por_defecto: false` (reabrir una liquidación no le agrega descuentos). Las cuotas aplicadas por abono directo, por otra nómina o por la liquidación final no se tocan. Servicio: `PrestamoService::bloquePreview()`; regla pura `ReglaReliquidacionPrestamo` (un concepto que aplicó ≥ 2 cuotas fue un `saldar`; con una sola fue una cuota).

> 🆕 **`total_prestamos_propuesto` y `total_neto_propuesto_con_prestamos` (2026-11-19).** Lo que las cuotas con `aplicar_por_defecto` y los saldos con `saldado_en_esta_liquidacion` restan del neto, y `total_neto_propuesto − total_prestamos_propuesto`: el neto que el editor muestra **al abrir**. `total_neto_propuesto` sigue sin incluir ninguna deducción voluntaria; tras cualquier clic el front recalcula localmente, como ya lo hace. Solo colaboradores internos.

> **`detalle_horas_extra`:** array con una entrada por cada hora extra APROBADA que está siendo incluida en el cálculo. Campos: `id`, `fecha` (de la planilla), `codigo` (HED/HEN/RD…), `tipo_nombre`, `es_extra` (true = hora extra legal, false = recargo), `cantidad_horas`, `valor_hora_base`, `porcentaje_recargo`, `paga_hora_completa`, `valor_calculado`, `observacion`. Array vacío `[]` si no hay horas extras en el período. Solo aparece en colaboradores internos.

> **`detalle_ausencias`:** array con una entrada por cada ausencia APROBADA que afecta la nómina en el rango. Campos: `id`, `tipo` (constante del modelo p.ej. `INCAPACIDAD_EPS`), `motivo_nombre` (nombre del catálogo), `fecha_inicio`, `fecha_fin`, `dias_en_rango` (días que caen dentro del período), `es_remunerada`, `porcentaje_pago`, `valor_dia` (valor diario base de §9.6), `valor_calculado` (monto que suma o descuenta), `afecta`: `"INCAPACIDAD"` si es remunerada y suma al devengado; `"DESCUENTO"` si es no remunerada de un **FIJO** (el día sale del /30 y `valor_calculado` = salario/30 × días es ese costo); 🆕 **`"SIN_PAGO"` (2026-11-10)** si es no remunerada de un **PRODUCCION**: `valor_calculado: 0`, `valor_dia` solo como referencia y `resumen` listo para pintar (*"No se paga ni se descuenta: el día no produjo (CST art. 53). Valor de referencia del día: $76.059,65."*). A destajo el día no produjo y el devengado ya no lo contiene; no hay nada que restar. *Hasta el 2026-11-10 esa fila salía `DESCUENTO` con `valor_dia × días`, y ningún total lo restaba: la pantalla mostraba "−$76.059,65" en rojo dentro de un bruto que lo sumaba completo.* **Guía de pantalla:** `DESCUENTO` en rojo con signo menos; `SIN_PAGO` sin valor, con el texto "No se paga" y `resumen` en gris; nunca un negativo. 🆕 **`fechas_con_trabajo[]` (2026-11-11):** en una fila remunerada, los días del rango con jornal o cosecha registrados, que se liquidaron como **trabajados** y **no** están en `dias_en_rango` ni en `valor_calculado` (§9.6); `[]` si no hubo solape. Una licencia del 16 al 30 con cosecha el 30 llega `dias_en_rango: 14, fechas_con_trabajo: ["2026-03-30"]`, y la advertencia `AUSENCIA_REMUNERADA_CON_TRABAJO_REGISTRADO` lo explica. El desprendible trae los mismos dos campos junto a `dias_calendario`. Array vacío `[]` si no hay ausencias. Solo aparece en colaboradores internos.

> 🆕 **`ausencias_remuneradas_resumen[]` y `etiqueta_ausencias_remuneradas` (2026-11-10).** `total_incapacidades` agrupa **toda** ausencia remunerada (EPS, ARL, licencias, calamidad y permiso remunerado), y la pantalla la pintaba como "INCAPACIDADES · Permiso remunerado" cuando lo único que había era un permiso remunerado de un día. Ahora el preview y el desprendible traen el desglose por tipo, `[{ "tipo": "PERMISO_REMUNERADO", "etiqueta": "Permiso remunerado", "filas": 1, "dias": 1, "valor": 76059.65 }]` (la suma de `valor` es `total_incapacidades`; en el desprendible de una nómina ya liquidada `valor` llega solo cuando hay un único tipo, porque el valor por fila no se persiste), y el nombre correcto de la línea: `"Incapacidades"` si solo hay EPS/ARL, la etiqueta del tipo si hay uno solo (`"Permiso remunerado"`, `"Licencia de maternidad"`), `"Incapacidades y licencias"` si se mezclan, `"Licencias y permisos remunerados"` si hay varios y ninguno es incapacidad. **Guía de pantalla:** o una línea de devengado por entrada del resumen (`ETIQUETA (n días) · valor`), o una sola línea con `etiqueta_ausencias_remuneradas` en vez del literal "INCAPACIDADES"; nunca "Incapacidades" para un permiso. El PDF del backend ya imprime `ETIQUETA (n DÍA(S))`. 🆕 **PR-N6:** cada fila trae además `afecta_auxilio_transporte` (snapshot del flag del motivo; en una línea EPS por evento vale `true` si **al menos un día** del tramo descuenta auxilio) y `dias_con_auxilio` (días de la fila en el rango que **conservan** el auxilio: `dias_en_rango` si es remunerada con el flag en `false`, en un evento EPS el conteo por fecha, y siempre `0` en una no remunerada aunque su flag sea `false`).

> **Bloque del auxilio de transporte** (`dias_ausencia_remunerados`, `dias_ausencia_remunerados_con_auxilio`, `dias_auxilio_transporte`; PR-N6, aditivo, solo colaboradores internos). `dias_ausencia_remunerados` son los días de incapacidades y licencias del rango (ya existía: es la segunda mitad del piso del IBC del FIJO, §9.4); `dias_ausencia_remunerados_con_auxilio` es el subconjunto cuyo motivo conserva el auxilio (`afecta_auxilio_transporte = false`); `dias_auxilio_transporte = min(techo, dias_trabajados + dias_ausencia_remunerados_con_auxilio)` es la base real de `subsidio_transporte` (§9.3). **Con todos los motivos en `true` es igual a `dias_trabajados`.** El techo es el del período (15/30) en FIJO y los días **comerciales** del rango en PRODUCCION (`Dias360`, 2026-11-11/12: 16→31 = 15 y 16→28-feb = 15), los mismos que acotan `dias_trabajados`. Un FIJO con 3 días de permiso remunerado que conserva el auxilio en una quincena muestra `dias_trabajados: 12` y `dias_auxilio_transporte: 15`: cobra 12/30 de salario + 3 días de permiso por su línea, y el auxilio completo. El front debería mostrar la base cuando difiera de `dias_trabajados`.

> **Bloque de descanso dominical y festivos** (`dias_productivos`, `dias_descanso_*`, `total_dominicales`, `total_festivos`, `total_descanso_perdido`, `total_recargo_dominical`, `clasificacion_descanso`, `detalle_dominicales_festivos`). Aditivo: no rompe el contrato existente. Las reglas completas están en [§9.9](#99-descanso-dominical-y-festivos-cst-arts-172-179). Solo aparece en colaboradores internos — `previewLiquidacionOperario()` no lo emite.
>
> - **`detalle_dominicales_festivos[]`** trae una fila por cada domingo/festivo del rango, pagado o no, con la ventana, el divisor, cuántas faltas hubo y `resultado`. Es lo que sostiene la liquidación frente a una inspección del Ministerio de Trabajo, y se congela en `nomina_empleado_descanso` al liquidar.
> - **`total_descanso_perdido` es INFORMATIVO y nunca se resta de nada.** Es lo que el trabajador habría recibido de no haber faltado, y es lo único que permite a la UI contestar *"¿por qué este mes me llegó menos?"*. **Se emite también para FIJO**, aunque ahí `total_dominicales` sea 0 y la pérdida viaje como días descontados.
> - Para **FIJO**, `total_dominicales` y `total_festivos` son **siempre 0** (su descanso ya está dentro del salario mensual); `total_recargo_dominical` sí puede ser > 0.

> **Bloque de faltas injustificadas** (`dias_injustificados`, `detalle_faltas_injustificadas`). **Es la "ausencia implícita": días con planilla APROBADA en los que el colaborador no aparece y nadie registró una novedad.** Siempre se descontaron —forman la resta más grande de `dias_trabajados` del FIJO— pero antes eran una variable interna que no salía en ninguna respuesta, así que un colaborador podía reportar 11 de 15 días sin una sola línea que lo explicara. Ver [§9.1](#91-días-trabajados). El caso "no tiene ni un registro en todo el período" se reporta aparte (`COLABORADOR_SIN_REGISTRO_EN_EL_PERIODO`) y puede venir con `dias_injustificados = 0` si la finca no digitó planillas.
>
> - **`origen`** es un enum. Hoy solo emite `NO_REGISTRADO_EN_PLANILLA`; es un enum desde el principio para que agregar orígenes no cambie el tipo de un campo ya publicado.
> - **`impacto`**: `DIA_DESCONTADO` (FIJO) o `SIN_IMPACTO_DIRECTO` (PRODUCCION — no cobra salario fijo, así que no aparecer no le resta nada por esta vía; le cuesta el dominical, y eso viaja en el campo siguiente).
> - **`consecuencia_dominical`**: la fecha del domingo que **esta falta** hizo perder, o `null` si no causó pérdida liquidable en este período (porque el domingo cae fuera del rango, o porque el día era festivo y el art. 177 lo protege). Es el campo que une `dias_descanso_perdidos` con la falta que lo causó: antes vivían en dos cálculos distintos y nada los relacionaba.
> - `dias_injustificados` se emite para **ambas modalidades**, y se persiste en `nomina_empleado.dias_injustificados` / `.detalle_faltas_injustificadas` al liquidar. En nóminas liquidadas antes de esta versión el detalle llega `null` — que significa *"esto no se registraba entonces"*, y es distinto de `[]` (*"no hubo faltas"*).

> **Bloque de vacaciones** (`dias_vacaciones`, `detalle_vacaciones[]`; PR-L15: `total_vacaciones`, `total_vacaciones_compensadas`, `dias_vacaciones_pagados`). Son los días del período cubiertos por vacaciones del sistema (comprobante `VAC-n`) que esta nómina **neutraliza** (§9.10) y, si la vacación se liquidó con `modo_pago = NOMINA`, también **paga**. Aditivo y solo para colaboradores internos.
>
> - **`dias_vacaciones`** es el conteo **comercial** del tramo dentro del período (base 360: el día 31 vale 0), porque es lo que hay que restarle a un `salario × días/30`. No coincide necesariamente con los días calendario de una vacación anterior a PR-L15 (esa diferencia de un día en meses de 31 está documentada en [PLAN_VACACIONES.md](./PLAN_VACACIONES.md) §14); desde PR-L15 el módulo liquida con la misma convención (`dias_pago`).
> - **`detalle_vacaciones[]`** trae un tramo por vacación del **sistema** que toca el período, ya recortado a él: `vacacion_id`, `numero_comprobante`, `origen`, `estado`, `fecha_desde`, `fecha_hasta`, `dias` (comerciales), `dias_calendario` y `valor_dia`; **PR-L15:** `modo_pago`, `dias_pago` (de la vacación; `null` en las anteriores), `dias_remunerados` (del tramo: comerciales si la vacación tiene `dias_pago`, calendario si no), `valor_tramo` (`valor_dia × dias_remunerados` solo en una `NOMINA` todavía `APROBADA`; 0 en `DIRECTO` y en una `PAGADA`), `paga_dinero_aqui` / `valor_dinero` / `dias_dinero` (la compensación CST 189 va con el período que contiene `fecha_inicio`), `valor_disfrute` y `pagada_aqui`. Una vacación que cruza dos quincenas aparece en las dos, cada una con su tramo. Las de `origen = HISTORICO` **no** aparecen (no tienen valor que neutralizar) aunque sus fechas sí cuenten como novedad. **El cierre lee estos tramos para pagar (nunca recalcula)**: si la vacación cambió después de liquidar, `POST nominas/{id}/cerrar` responde 409 `VACACIONES_DESACTUALIZADAS_EN_NOMINA` (§6.1).
> - **`total_vacaciones`** = Σ `valor_tramo` de los tramos `pagada_aqui`: es **salario** y ya está dentro de `total_devengado` y del IBC (`conceptos_legales[].base`); `dias_vacaciones_pagados` = Σ `dias_remunerados` de esos tramos (vuelven al piso del IBC, §9.4). **`total_vacaciones_compensadas`** = Σ `valor_dinero` de los tramos con `paga_dinero_aqui`: **no es IBC** y va fuera de `total_devengado`, dentro de `total_neto_propuesto` (como el subsidio). Un FIJO al mínimo con la vacación B (05..22-oct) en `NOMINA` reporta en Q1 `dias_trabajados: 4`, `salario_base: 233454`, `total_vacaciones: 641998.5`, `total_devengado: 875452.5` y `conceptos_legales[0].base: 875452.5` (tope sobre 4 + 11 = 15 días).
> - Llega `0` / `[]` cuando no hay vacaciones en el período; `total_vacaciones`, `total_vacaciones_compensadas` y `dias_vacaciones_pagados` valen 0 con vacaciones `DIRECTO`. En filas liquidadas antes de PR-L8, `detalle_vacaciones` llega `null`.

> 🆕 **`parametros_legales`** (2026-12-14, aditivo; `null` no llega nunca en filas de colaborador propio, y el bloque no existe en el preview de un operario): con qué salario mínimo y qué auxilio mensual se calculó este preview.
>
> ```json
> "parametros_legales": { "anio": 2026, "anio_config": 2027, "salario_minimo": 1750905, "auxilio_transporte": 249095, "fuente": "TABLA_LEGAL" }
> ```
>
> `anio` = año de `fecha_fin` de la nómina · `anio_config` = año vigente de la finca (`null` si no lo tiene) · `fuente`: `TENANT_CONFIG` (el año de la nómina es el de la finca, o la finca no tiene año: valores de la finca), `TABLA_LEGAL` (otro año: valores legales de ese año; aviso `PARAMETROS_LEGALES_DE_OTRO_ANIO`), `TENANT_CONFIG_SIN_HISTORIAL` (otro año sin valores registrados: los de la finca; aviso `PARAMETROS_LEGALES_SIN_HISTORIAL`). Sugerencia de UI: mostrar el aviso tal cual; no hay nada que elegir.
>
> **`advertencias[]`:** lista de avisos que **no bloquean** nada. Códigos posibles: `DESCANSO_DOMINICAL_PERDIDO`, `RECARGO_DOMINICAL_DESACTUALIZADO`, `CALENDARIO_FESTIVOS_DESACTUALIZADO`, `FALTAS_NO_REGISTRADAS_EN_PLANILLA`, `COLABORADOR_SIN_REGISTRO_EN_EL_PERIODO`, `PLANILLAS_SIN_APROBAR_EN_EL_RANGO`, 🆕 `VIAJES_SIN_FINALIZAR_EN_EL_RANGO`, `VACACIONES_CON_TRABAJO_REGISTRADO`, 🆕 `AUSENCIA_REMUNERADA_CON_TRABAJO_REGISTRADO`. Cada entrada trae `{ code, mensaje, fechas[] | detalle }` (**`mensaje`**, no `message`: así lo emiten los cinco avisos del motor desde el principio; `PLANILLAS_SIN_APROBAR_EN_EL_RANGO` y `CALENDARIO_FESTIVOS_DESACTUALIZADO` emitían `message` hasta el 2026-10-08 y el front los pintaba como caja vacía). Llega vacío `[]` cuando no hay nada que advertir. **El frontend debería renderizarlas junto al editor de liquidación**, porque son exactamente lo que explica un devengado inesperado.
>
> - **`VACACIONES_CON_TRABAJO_REGISTRADO`** (PR-L8) avisa de días con jornal o cosecha registrados que el módulo de Liquidaciones ya pagó como vacaciones. Trae `fechas[]` y `comprobantes[]`. **El jornal se liquida igual** — lo registró la planilla y no se suprime en silencio: o la planilla está mal, o el colaborador se reintegró antes (CST art. 188). **PR-L15:** trae además `doble_pago` y `fechas_doble_pago[]`; `doble_pago: true` cuando el día cae en un tramo que **esta nómina paga** (`modo_pago = NOMINA`): la nómina paga el jornal **y** el día de vacaciones. 🆕 **PR-V2 (2026-11-19):** trae además **`fecha_reintegro_sugerida`** (el primer día trabajado dentro del disfrute), **`interrumpible`**, **`enlaces { detalle, interrumpir }`** (`interrumpir` = `liquidaciones/vacaciones/{id}/interrumpir/preview?fecha_reintegro=…`, el preview de la interrupción de [API_LIQUIDACIONES.md §10.16](./API_LIQUIDACIONES.md) con esa fecha; `null` si no se puede interrumpir), **`vacaciones[]`** con el detalle por vacación (`vacacion_id`, `numero_comprobante`, `origen`, `estado`, `modo_pago`, `fecha_inicio` / `fecha_fin` de la vacación, `fecha_desde` / `fecha_hasta` del tramo en el período, `fechas[]`, `doble_pago`, `fechas_doble_pago[]`, `fecha_reintegro_sugerida`, `interrumpible`, `motivo_no_interrumpible` = `null` | `SIN_DISFRUTE` (trabajó desde el primer día: lo que corresponde es anular, `enlaces.anular`) | `YA_INTERRUMPIDA` | `HISTORICO` | `ESTADO`, `enlaces{}`) y **`bloquea_cierre`** (`true` si alguna es del sistema: `POST /nominas/{id}/cerrar` responderá 409 `NOMINA_CON_VACACION_TRABAJADA`, [§6.1](#61-cerrar-nómina) paso 3-ter). Los campos de primer nivel `fecha_reintegro_sugerida`, `interrumpible` y `enlaces` son los de la primera vacación (la única, casi siempre). El mensaje ya pide la acción: *"Hay jornal o cosecha registrados en 4 día(s) que el módulo de liquidaciones ya pagó como vacaciones. El jornal se liquida igual. Si el colaborador volvió a trabajar el 19/10/2026, interrumpa VAC-7 con esa fecha de reintegro (los días no disfrutados vuelven a su saldo y esta fila se vuelve a liquidar); si la planilla está mal, corríjala. Mientras tanto la nómina no se puede cerrar (salvo forzar con motivo)."* `comprobantes[]` lista desde PR-V2 solo las vacaciones con trabajo registrado (antes, todas las del período). **El front debería ofrecer el botón "Interrumpir vacación" con `enlaces.interrumpir`** junto a la advertencia ([ENTREGA_FRONT_VACACIONES_INTERRUPCION.md §7](./ENTREGA_FRONT_VACACIONES_INTERRUPCION.md)).
>
> - 🆕 **`AUSENCIA_REMUNERADA_CON_TRABAJO_REGISTRADO`** (2026-11-11) es el espejo de la anterior para licencias, incapacidades, calamidad y permiso remunerado: días del rango con jornal o cosecha dentro de una ausencia remunerada. A diferencia de la vacación, aquí la nómina **sí resuelve**: el día se liquida como trabajado y sale de la línea de la ausencia (§9.6), porque pagarlo por las dos vías lo cobraba dos veces y, con el techo comercial, una licencia que cubría toda la quincena dejaba `dias_trabajados` en 0 y el auxilio en $0 aunque el colaborador hubiera vuelto a trabajar (caso Dimas Villarreal, tenant 5, 16→31-mar-2026). Trae `fechas[]` (unión) y `ausencias[]` con `{ id, ausencia_ids[], tipo, motivo_nombre, fecha_inicio, fecha_fin, fechas[] }` por novedad (en una EPS por evento, `ausencia_ids[]` son las filas del evento). El mensaje pide corregir la planilla si el colaborador sí estaba ausente, o acortar la novedad si se reincorporó antes: lo que **no** hace el aviso es ocultar que hay dos registros que se contradicen.
> - **`FALTAS_NO_REGISTRADAS_EN_PLANILLA`** acompaña a `detalle_faltas_injustificadas`. Es la que contesta *"le descontaron 2 días y no hay ninguna novedad registrada"*.
> - **`COLABORADOR_SIN_REGISTRO_EN_EL_PERIODO`** (2026-09-24): ni un jornal, ni una cuadrilla, ni una novedad en ningún día hábil del período, **haya o no planillas**. **Liquida en cero**, festivos incluidos (al FIJO: salario, auxilio, descansos y piso del IBC). Antes ese FIJO cobraba el período completo en silencio "porque la finca no operó". Trae en `fechas` los hábiles del período dentro del contrato; si el colaborador sí trabajó, hay que registrar las planillas (o la novedad) antes de liquidar. No depende de `FALTAS_NO_REGISTRADAS_EN_PLANILLA`: en una finca sin planillas sale solo. **2026-10-08:** la vacación **no** cuenta como registro: la condición se evalúa solo sobre los hábiles que la vacación no cubre, y `fechas` lista esos. Un FIJO de vacaciones del 8 al 15 sin nada del 1 al 7 liquida 0 días de sueldo (la vacación `NOMINA` se paga igual por `total_vacaciones`); antes cobraba los 7 días. Ver [PLAN_PRESENCIA_EXIGIBLE_NOMINA.md](./PLAN_PRESENCIA_EXIGIBLE_NOMINA.md) decisión 7.
> - **`PLANILLAS_SIN_APROBAR_EN_EL_RANGO`** avisa de días del período con planilla en BORRADOR. Hay dos casos y el aviso los separa (🆕 2026-12-01):
>   - **Día solo en borrador** (ninguna planilla del día está aprobada): no es día laborable, así que nadie puede faltar en él, y el jornal que cuelga de la BORRADOR tampoco cuenta como presencia. La consecuencia es que **el cálculo cambia al aprobar esa planilla**, sin que nadie haya tocado la nómina. Es el caso de siempre.
>   - 🆕 **Día mixto** (otra planilla del mismo día ya está APROBADA; posible desde la planilla por predio): el día **sí es laborable** para toda la empresa, y quien solo aparece en la planilla sin aprobar figura como si hubiera faltado: sale en `detalle_faltas_injustificadas`, pierde el día (FIJO) y puede perder el dominical de la semana. Es una falta que no existe: se corrige **aprobando esa planilla y volviendo a liquidar** la fila.
>
>   Forma: `{ code, mensaje, fechas[], dias_mixtos, dias_solo_borrador, fechas_mixtas[], detalle[], semana_previa[], colaborador_en_borrador[], bloquea_cierre }`. `fechas[]` no cambia (días del período con alguna planilla sin aprobar). `detalle[]` trae una entrada por fecha: `{ fecha, tipo: "MIXTO" | "SOLO_BORRADOR", aprobadas[] { operacion_id, predio {id, nombre} | null }, en_borrador[] { operacion_id, predio, registros, enlaces { wizard, aprobar } } }` (`registros` = jornales + cosechas activos de la planilla: `0` es un borrador vacío; `predio: null` es una histórica sin predio). `semana_previa[]` (misma forma) lista los días **mixtos** de los 6 días anteriores al período: una falta ahí puede costar el dominical de esta nómina. `colaborador_en_borrador[]` `{ fecha, operacion_id, predio, enlaces }` dice en qué planillas sin aprobar de días mixtos está **este** colaborador, y `bloquea_cierre` es `true` cuando alguna cae dentro del período: el cierre responderá 409 `NOMINA_CON_PLANILLAS_EN_BORRADOR` ([§6.1](#61-cerrar-nómina), 3-quinquies). **El front debería ofrecer "Abrir planilla" con `enlaces.wizard`** junto al aviso. Las nóminas CERRADAS son inmunes; los borradores no.
> - 🆕 **`VIAJES_SIN_FINALIZAR_EN_EL_RANGO`** (2026-10-12) es el espejo anterior para viajes: viajes activos en `CREADO` o `EN_VALIDACION` que salieron en el período **o** transportan fruta cortada en el período. Su promedio kg/gajo todavía no existe y su báscula no entra a Validar Cosecha, así que la cosecha se liquida con el promedio de otros camiones o con el baseline del lote, y **el cálculo cambia al finalizarlos**. Trae `viajes[] { id, remision, estado, fecha_viaje, cosechas_del_periodo }`. Aparece sobre todo después de **reabrir** un viaje ([API_VIAJES §5.10](./API_VIAJES.md), "la ventana"): la contraparte es `NOMINA_LIQUIDADA_EN_FECHA` en la respuesta de `POST /viajes/{id}/finalizar`, que avisa al que finaliza de que hay filas ya liquidadas sin ese promedio. Solo en el preview de colaboradores propios, como el resto de `advertencias[]`.

> **`pendientes_por_aprobar`:** horas extras y ausencias del empleado en estado `PENDIENTE` dentro del período que **no están siendo incluidas** en el cálculo. El cálculo solo toma registros con `estado = APROBADA` (o `LIQUIDADA`, ver §9.1); los `PENDIENTE` quedan fuera hasta que alguien los apruebe vía `POST /horas-extra/{id}/aprobar` o `POST /ausencias/{id}/aprobar` (ver §4.4 y §5.4 de API_OPERACIONES.md). Solo aparece en colaboradores internos. Si no hay nada pendiente el objeto igual llega (no es null).
>
> ⚠ **`ausencias` es un objeto, no un entero** — `{ total, fechas[], dias_impactados, impacto_estimado }`. Cambió porque una ausencia PENDIENTE se castiga **dos veces**: cuenta como falta injustificada *y* hace perder el dominical de esa semana. Un contador desnudo no le sirve al liquidador — sin las fechas no puede cruzarlas con las faltas que está a punto de pagar. `impacto_estimado` es una **cota inferior deliberada**: solo el día de salario, sin intentar estimar el dominical, porque eso depende de qué otras faltas tenga esa semana.
>
> **Si `horas_extra > 0` o `ausencias.total > 0`, el frontend debe advertir** antes de confirmar: *"Hay 2 horas extras y 1 ausencia pendientes de aprobación. La ausencia del 05/08 se está contando como inasistencia injustificada (−$100.000 y el dominical de esa semana). Apruébala en la planilla y vuelve a calcular."*

> 🆕 **`bloqueos[]`** (PR-N8, 2026-10-12, D8.4 de [PLAN_NOVEDADES.md](./PLAN_NOVEDADES.md) §17.8): lo que impedirá `POST …/liquidar` (409). Lista vacía cuando nada bloquea; hoy una sola entrada posible, **`NOVEDADES_PENDIENTES_EN_PERIODO`** `{code, mensaje, message, ausencias[], vacaciones[], fechas[]}`: el colaborador tiene **ausencias PENDIENTE de día completo** (cualquier origen; cada una con `id`, `tipo`, `motivo{}`, `fecha_inicio`, `fecha_fin`, `dias_en_periodo`, `origen`, `operacion_id` y `enlaces{detalle, aprobar, rechazar}`) **o solicitudes de vacaciones PENDIENTE** (`id`, `numero_comprobante`, fechas, `dias_habiles`, `dias_en_periodo`, `enlaces{detalle, liquidar, rechazar}`) que cruzan el período; `fechas[]` es la unión de los días afectados dentro del período. Quedan fuera las ausencias PENDIENTE de una planilla aún en **BORRADOR** (ese día no es laborable y la cascada las decidirá al aprobarla: ya avisa `PLANILLAS_SIN_APROBAR_EN_EL_RANGO`) y las parciales. A diferencia de `pendientes_por_aprobar.ausencias`, **no filtra `afecta_nomina`**: una PENDIENTE con el flag en `false` también deja el día como falta mientras nadie la apruebe. **Si no está vacío, el front debe deshabilitar "Liquidar"** y ofrecer los enlaces: aprobar o rechazar la ausencia en Novedades, liquidar (`preview?solicitud_id=`) o rechazar la solicitud de vacaciones. No hay `forzar`: la decisión tiene dueño y es un clic. `pendientes_por_aprobar` no cambia (sigue siendo el aviso con impacto). Solo colaboradores propios: el preview de operarios no lo emite.

> **`alertas_cosecha`** — ver [§4.4](#44-alerta-de-gajos-sin-despachar). Cosechas de **este colaborador** dentro del período que tienen gajos sin cargar a ningún camión. Llega tanto para empleados propios como para operarios de tercero (ambos cobran cosecha). Si no hay ninguna, `cosechas[]` viaja vacío y los contadores en 0 — el objeto igual llega, no es `null`. **El frontend debe mostrar advertencia antes de confirmar** cuando `total_alta > 0`, pintando `mensaje` (raíz) y `cosechas[].mensaje`. 🆕 2026-12-10: `gajos_a_liquidar`, `gajos_fuera_de_liquidacion`, `se_liquida_completa`, `mensaje` por cosecha y `total_gajos_pendientes_alta`, `total_gajos_fuera_de_liquidacion_alta`, `mensaje` en la raíz — una cosecha que nunca se cargó a un camión **se liquida completa**, y el aviso ya no dice lo contrario ([§4.4](#qué-se-paga-y-qué-no-2026-12-10)).
>
> ```json
> "alertas_cosecha": {
>   "total_alta": 1,
>   "total_baja": 0,
>   "total_gajos_pendientes_enviar": 150,
>   "total_gajos_pendientes_alta": 150,
>   "total_gajos_fuera_de_liquidacion_alta": 150,
>   "mensaje": "150 gajos sin despachar en 1 cosecha. Si liquidas ahora, 150 gajos no se pagan. Carga la fruta al camión y vuelve a liquidar para incluirlos.",
>   "cosechas": [
>     {
>       "cosecha_id": 88,
>       "fecha": "2026-05-15",
>       "lote": "Lote 1 - Norte",
>       "sublote": "Sublote A",
>       "gajos_reportados": 400,
>       "gajos_asignados_a_viajes": 250,
>       "gajos_pendientes_enviar": 150,
>       "gajos_a_liquidar": 250,
>       "gajos_fuera_de_liquidacion": 150,
>       "se_liquida_completa": false,
>       "alerta_despacho": "ALTA",
>       "mensaje": "150 gajos sin cargar a ningún camión. Si se liquida ahora se pagan 250 de 400: 150 gajos quedan fuera hasta que se carguen.",
>       "ajuste_gajos": null
>     }
>   ]
> }
> ```
>
> Sin ninguna `ALTA`, `mensaje` de la raíz es `null`.

> **El `total_neto_propuesto` ya cuadra con el mockup de la UI:** $1.500.000 + $162.000 − ($60.000 + $60.000) = **$1.542.000**.

#### Preview para operario (estructura reducida)

Si `empleado.salario_tipo === null` la fila pertenece a un **operario de tercero**. La respuesta omite los campos `conceptos_legales`, `subsidio_transporte`, `dias_ausencia_descontados`, `total_ausencias_descuento`, `total_incapacidades`, `total_horas_extra`, `total_recargos` y `total_deducciones_legales`. `total_neto_propuesto === total_devengado` (sin deducciones). El campo `empleado.tercero` estará presente con `{id, razon_social}`.

```json
{
  "data": {
    "dias_periodo": 15,
    "dias_trabajados": 8,
    "salario_base": 0,
    "total_jornales": 350000,
    "total_cosecha": 120000,
    "total_devengado": 470000,
    "total_neto_propuesto": 470000,
    "empleado": {
      "id": 3,
      "nombre_completo": "Pedro Ramírez",
      "documento": "1234567890",
      "cargo": "Cosechero",
      "salario_tipo": null,
      "predio": null,
      "tercero": { "id": 2, "razon_social": "Contratistas del Sur SAS" }
    }
  }
}
```

#### Complemento de salario mínimo opcional — `garantia_smlv` (2026-12-01)

`GET /nomina-empleado/{id}/preview?aplicar_complemento_smlv=0|1` simula el interruptor **sin guardar**. Sin el parámetro, el preview usa lo que la fila guardó la última vez que se liquidó y, si nunca se decidió, la regla de la empresa (`complemento_smlv_modo`). Para operarios de terceros el parámetro se ignora y `garantia_smlv` es `null`.

> 🆕 **[2026-12-30] El FIJO también trae `garantia_smlv`.** Mismo bloque y misma fórmula del período (`max(0, SMLV × dias_trabajados / 30 − sueldo de esos días)`), con tres diferencias frente a PRODUCCION:
>
> - **Nace apagado siempre** (`aplica_por_defecto: false`), en `POR_PERIODO` y en `CIERRE_DE_MES`. Un fijo por debajo del mínimo es casi siempre de medio tiempo: encenderlo por defecto le pagaría el doble sin que nadie lo decidiera. Quien liquida lo activa fila por fila con `aplicar_complemento_smlv` (query del preview, body de `liquidar`) y la fila lo recuerda (`origen_decision: GUARDADA`).
> - **Se mide solo sobre esta nómina**: `base` es siempre `PERIODO` y `mes` siempre `null`, también en la nómina que cierra el mes. No entra al 409 `NOMINA_BAJO_MINIMO_MENSUAL`.
> - **No genera avisos** (`COMPLEMENTO_SMLV_NO_APLICADO` y los de fin de mes son solo de PRODUCCION).
>
> Con el salario pactado en el mínimo o por encima `complemento_calculado` es `0` siempre —faltar baja los días y el piso baja con ellos—, así que el interruptor sale sin nada que completar. Ejemplo, fijo de medio tiempo con salario 900.000 y 15 días: apagado `salario_base: 450000`, `complemento_calculado: 425452.5`, `complemento_smlv: 0`; encendido `complemento_smlv: 425452.5` y `salario_base: 875452.5` (el complemento va dentro de `salario_base` y de `total_devengado`, igual que en PRODUCCION). Con ajuste manual de `dias_trabajados` el complemento se recalcula sobre los días ajustados. **Front:** no requiere cambios si ya pinta el interruptor cuando llega `garantia_smlv` y manda `aplicar_complemento_smlv` al liquidar; `POST liquidar` ya no responde 422 por mandarlo en una fila FIJO.

#### 🆕 Deducciones legales excluidas — `exclusion_deducciones_legales` (2026-12-30)

`GET /nomina-empleado/{id}/preview?excluir_deducciones_legales=SALUD,PENSION` simula liquidar **sin descontar** esas deducciones, **sin guardar**. También acepta la forma de arreglo (`excluir_deducciones_legales[]=SALUD&excluir_deducciones_legales[]=PENSION`). Regla y motivos: [§9.4](#94-salud-y-pensión).

| Parámetro | Efecto |
|---|---|
| Ausente | Lo que la fila tiene guardado (nada, en una fila que nunca se liquidó con exclusión). |
| `excluir_deducciones_legales=` (vacío) | Descontar todo lo de ley, aunque la fila tenga algo guardado. |
| `excluir_deducciones_legales=SALUD` | Simular sin salud. Claves: `SALUD`, `PENSION`, `FSP` (cualquier tramo del fondo de solidaridad). |

- **422 `EXCLUSION_DEDUCCIONES_INVALIDA`** con `admitidas[]` si llega una clave desconocida.
- **403 `PERMISSION_DENIED`** con `permiso: "nomina.excluir_deducciones"` si la lista pedida es **distinta de la guardada** y el usuario no tiene ese permiso. Pedir la misma lista que ya está guardada, o no mandar el parámetro, no lo exige.
- Para operarios de terceros el parámetro se ignora (no tienen deducciones legales).

Cada elemento de `conceptos_legales[]` trae tres campos nuevos, y `total_deducciones_legales` y `total_neto_propuesto` ya reflejan la simulación:

| Campo | Qué es |
|---|---|
| `clave` | La clave para mandar de vuelta: `SALUD`, `PENSION` o `FSP`. |
| `excluido` | `true` = esta deducción no se descuenta. |
| `valor` | Lo que **se descuenta**: `0` cuando está excluida. |
| `valor_no_descontado` | Lo que la ley mandaba descontar y no se descontó. `0` si no está excluida. |

`base` y `porcentaje` no cambian al excluir: la base de cotización es la misma.

```json
"conceptos_legales": [
  { "concepto_id": 1, "codigo": "SALUD",   "porcentaje": 4, "base": 875452.5, "valor": 0,       "clave": "SALUD",   "excluido": true,  "valor_no_descontado": 35018.1 },
  { "concepto_id": 2, "codigo": "PENSION", "porcentaje": 4, "base": 875452.5, "valor": 35018.1, "clave": "PENSION", "excluido": false, "valor_no_descontado": 0 }
],
"exclusion_deducciones_legales": {
  "disponibles": ["SALUD", "PENSION"],
  "excluidas": ["SALUD"],
  "guardadas": [],
  "cambia": true,
  "total_no_descontado": 35018.1,
  "motivo": null,
  "puede_excluir": true,
  "permiso": "nomina.excluir_deducciones"
},
"total_deducciones_legales": 35018.1
```

| Campo del bloque | Qué es |
|---|---|
| `disponibles` | Deducciones que este cálculo trae y que se pueden quitar. `FSP` solo aparece si el colaborador supera 4 salarios mínimos. |
| `excluidas` | Las que este preview no descuenta (lo pedido o, sin parámetro, lo guardado). |
| `guardadas` | Las que la fila tiene guardadas de su última liquidación. |
| `cambia` | `true` = lo que se ve es una simulación distinta de lo guardado; para dejarla hay que liquidar. |
| `total_no_descontado` | Suma de `valor_no_descontado`. |
| `motivo` | El motivo guardado, solo cuando `cambia = false` y hay algo excluido. `null` si la decisión se guardó sin motivo. |
| `decidido_por` / `decidido_at` | Nombre de quien tomó la decisión guardada y cuándo. `null` si no hay nada excluido o si se está viendo una simulación. |
| `puede_excluir` | El usuario tiene `nomina.excluir_deducciones`. El front muestra u oculta el control con esto. |

Con algo excluido, `advertencias[]` trae **`DEDUCCIONES_LEGALES_EXCLUIDAS`** (`mensaje`, `excluidas[]`, `total_no_descontado`). No bloquea.

`complemento_smlv` es **lo que se paga** (0 con el interruptor apagado) y ya está dentro de `salario_base` y `total_devengado`. El bloque dice todo lo demás:

```json
"complemento_smlv": 0,
"garantia_smlv": {
  "aplica": false,
  "aplica_por_defecto": false,
  "origen_decision": "POR_DEFECTO",
  "modo": "CIERRE_DE_MES",
  "cierra_mes": false,
  "base": "PERIODO",
  "complemento_calculado": 112695.31,
  "complemento_aplicado": 0,
  "periodo": { "dias": 13, "devengado": 646030.19, "piso": 758725.5, "faltante": 112695.31 },
  "mes": null,
  "ibc": { "base": 758725.5, "devengado": 646030.19, "cotiza_sobre_piso": true, "ajuste_mes": 0 }
}
```

| Campo | Qué es |
|---|---|
| `aplica` | Posición del interruptor con la que se calculó este preview. |
| `aplica_por_defecto` | Lo que dicta la regla de la empresa para esta nómina. Si difiere de `aplica`, el usuario (o la fila guardada) lo cambió. |
| `origen_decision` | `SOLICITUD` (vino en la query / el body) · `GUARDADA` (lo que la fila liquidó) · `POR_DEFECTO` (regla de la empresa). |
| `modo` | `POR_PERIODO` \| `CIERRE_DE_MES` (`tenant_config.complemento_smlv_modo`). |
| `cierra_mes` | `true` si `fecha_fin` de la nómina es el último día calendario del mes (Q2, la mensual o un corte a la medida que llegue a fin de mes). |
| `base` | `PERIODO` = fórmula de siempre, solo esta nómina. `MES` = acumulado del mes (solo con `cierra_mes` y el mes completo). |
| `complemento_calculado` | Lo que el complemento paga con el interruptor **encendido**. Es el valor a mostrar junto al interruptor. |
| `complemento_aplicado` | Igual a `complemento_smlv`: `complemento_calculado` si `aplica`, si no `0`. |
| `periodo` | Días pagados, devengado (producción + descansos, **sin** complemento), piso `SMLV × días / 30` y lo que falta, de **esta** nómina. |
| `mes` | `null` si la nómina no cierra mes. Si lo cierra: `completo`, `dias`, `devengado` (con los complementos pagados, incluido el de esta nómina), `piso`, `faltante` (**después** de la decisión) y `nominas[]` con las filas anteriores del mes (`nomina_id`, `nomina_empleado_id`, `fecha_inicio`, `fecha_fin`, `estado_fila`, `dias_trabajados`, `devengado`, `complemento_smlv`, `complemento_omitido`). Con `completo: false` (una fila anterior del mes sigue PENDIENTE) los totales van en `null` y `base` cae a `PERIODO`. |
| `ibc.base` / `ibc.devengado` | Sobre cuánto cotiza salud y pensión frente a lo que se paga. |
| `ibc.cotiza_sobre_piso` | `true` cuando `base` > `devengado`: se cotiza sobre el mínimo proporcional aunque se pague menos (§9.4). |
| `ibc.ajuste_mes` | Complemento que una nómina anterior del mes no pagó pero sí cotizó, y que esta nómina **no vuelve a cotizar** (§9.4). `0` fuera del cierre de mes. |

**Avisos en `advertencias[]`** (ninguno bloquea liquidar):

```json
{ "code": "COMPLEMENTO_SMLV_NO_APLICADO",
  "mensaje": "No se aplica el complemento de salario mínimo ($112.695,31). Salud y pensión se siguen cotizando sobre el mínimo proporcional ($758.725,50). El mínimo de noviembre se verifica en la nómina que cierra el mes.",
  "complemento_calculado": 112695.31, "ibc_base": 758725.5 }

{ "code": "GARANTIA_MINIMO_MES_NO_CUMPLIDA",
  "mensaje": "En noviembre devengó $1.596.030,19 en 28 días; el mínimo proporcional es $1.634.178,00. Faltan $38.147,81. Active el complemento de salario mínimo para pagarlos en esta nómina.",
  "dias_mes": 28, "devengado_mes": 1596030.19, "piso_mes": 1634178.0, "faltante": 38147.81 }

{ "code": "GARANTIA_MINIMO_MES_INCOMPLETA",
  "mensaje": "Este colaborador tiene filas sin liquidar en nóminas anteriores de noviembre. El mínimo del mes no se pudo verificar: el complemento se calculó solo con esta nómina.",
  "nominas": [ … ] }
```

- `COMPLEMENTO_SMLV_NO_APLICADO`: interruptor apagado y había complemento que pagar, en una nómina que **no** cierra mes (o que lo cierra con el mes incompleto).
- `GARANTIA_MINIMO_MES_NO_CUMPLIDA`: solo en la nómina que cierra el mes, cuando tras la decisión el mes queda bajo el piso. Es lo que después bloquea el cierre (§6.1, 3-quater).
- `GARANTIA_MINIMO_MES_INCOMPLETA`: la nómina cierra el mes pero una fila anterior del colaborador sigue PENDIENTE. Liquide primero esa nómina.

#### Jornal único por día — `jornal_unico_diario` (2026-11-28)

`total_jornales` (y todo lo que depende de él) **ya trae la regla aplicada**: por cada día, `Σ POR_PALMA + MAX(JORNAL_FIJO)`. El bloque `jornal_unico_diario` solo explica la diferencia con lo registrado en planilla. Viene en todo preview de un colaborador PRODUCCION; es `null` para FIJO y operarios.

```json
"jornal_unico_diario": {
  "aplica": true,
  "vigente_desde": "2026-11-01",
  "dias_afectados": 1,
  "jornales_absorbidos": 1,
  "valor_registrado": 111726.5,
  "valor_pagado": 58363.5,
  "valor_absorbido": 53363,
  "detalle": [
    {
      "fecha": "2026-11-06",
      "paga":       { "jornal_id": 9012, "labor": "Arreglo de cercas", "descripcion": null, "categoria": "FINCA", "valor": 58363.5 },
      "absorbidos": [ { "jornal_id": 9013, "labor": "Oficios varios", "descripcion": null, "categoria": "FINCA", "valor": 53363 } ]
    }
  ]
}
```

| Campo | Significado |
|---|---|
| `aplica` | La regla está vigente para algún día con jornales del período. Con `false` no hay nada absorbido y `detalle` es `[]`. |
| `vigente_desde` | `tenant_config.jornal_unico_diario_desde`. `null` = regla apagada. |
| `valor_registrado` / `valor_pagado` / `valor_absorbido` | Σ de los jornales tal como están en planilla · lo que paga la nómina (= `total_jornales`) · la diferencia. |
| `detalle[]` | Solo los días con jornales absorbidos. `paga` es el de mayor valor (empate: el de menor id); `valor` es siempre el registrado. |

Si hay jornales absorbidos, `advertencias[]` trae además (no bloquea):

```json
{ "code": "JORNALES_MISMO_DIA_UNIFICADOS",
  "mensaje": "En 1 día el colaborador tiene varias labores de jornal. Se paga solo la de mayor valor por día: $53.363 registrados no se suman.",
  "fechas": ["2026-11-06"] }
```

### 5.2 Resumen de trabajo (solo VARIABLE)

`GET /nomina-empleado/{id}/resumen-trabajo`

Devuelve los jornales y cosechas del empleado en el rango de la nómina, agrupados por categoría/tipo (idéntico a la sección "Resumen de Trabajo - Planilla Diaria" del mockup).

> **Solo colaboradores propios.** Para la fila de un **operario de contratista** responde **409 `DESPRENDIBLE_NO_APLICA_OPERARIO`** (2026-12-14; antes 500). El desglose equivalente del operario es `enlaces.detalle_operario` del 409 = `GET /nominas/{id}/terceros/{tercero}/operarios/{op}/detalle` (§7.4). Cuerpo del 409 en §6.5.

```json
{
  "data": {
    "cosecha": {
      "filas": [
        {
          "fecha": "04/05/2026", "lote": "Siembra 2017 (Piscinas)", "sublote": "Casino",
          "cosecha": "C-0189",
          "racimos": 412, "racimos_verificados": 415,
          "cuadrilla": 2, "racimos_empleado": 207.5,
          "promedio_kg": 10.33, "promedio_liquidacion": 10.51,
          "peso_kg": 4255.96, "precio_kg": 42,
          "total_cosecha": 178750.32, "jornal": 91594.65
        }
      ],
      "subtotal_valor": 159930, "subtotal_jornal": 488000,
      "subtotal_racimos": 2786,
      "subtotal_racimos_verificados": 2790,
      "subtotal_racimos_empleado": 1395,
      "subtotal_peso": 35028.56
    },
    "plateo": { "filas": [], "subtotal_valor": 0, "subtotal_jornal": 0, "subtotal_palmas": 0 },
    "poda":   { "filas": [...], "subtotal_jornal": 53000, "subtotal_palmas": 56 },
    "fertilizacion": { "filas": [...] },
    "sanidad": {
      "filas": [
        { "fecha": "08/04/2026", "lote": "SEMBRIO A", "sublote": "SA-02",
          "descripcion": "Control de plagas con insecticida", "jornal": 50000 }
      ],
      "subtotal_jornal": 50000
    },
    "otros": { "filas": [], "subtotal_jornal": 0 },
    "finca": { "filas": [], "subtotal_jornal": 0 },
    "total_general": 641000
  }
}
```

Solo incluye operaciones con `estado=APROBADA`. Si el empleado es FIJO → 422 `EMPLEADO_NO_VARIABLE`.

**⚠ Jornal único por día (2026-11-28) — `jornal` es lo que PAGA la nómina.** En las secciones `plateo`, `poda`, `fertilizacion`, `sanidad`, `otros` y `finca` (no en `cosecha`) cada fila trae, además de lo anterior:

| Campo | Significado |
|---|---|
| `jornal_id` | Id del jornal. |
| `tipo_pago` | `POR_PALMA` \| `JORNAL_FIJO`, del snapshot `jornales.tipo_pago`. |
| `jornal_registrado` | El valor de la planilla. |
| `jornal` | **Lo pagado.** `0` si `absorbido`. Antes era siempre el valor registrado. |
| `absorbido` | Otro jornal `JORNAL_FIJO` del mismo día vale más y es el que paga. |
| `absorbido_por` | `{ jornal_id, labor, valor }` del que pagó, o `null`. |

Cada sección suma `subtotal_registrado` (lo de planilla); `subtotal_jornal` y `total_general` son lo pagado, así que `total_general` sigue siendo `total_jornales + total_cosecha`. Al nivel raíz viene `jornal_unico_diario` (mismo bloque del preview, sin `detalle`). `es_por_palma` ahora sale de `tipo_pago`: un `JORNAL_FIJO` que registró palmas como dato agronómico llega con `es_por_palma: false`, `palmas` con su número y `precio_palma` / `total_palmas` en `null`. Una fila absorbida **se lista** (el colaborador hizo ese trabajo); el PDF la pinta con el valor registrado tachado, `$ 0` y una nota al pie.

**⚠ Cada fila de `cosecha.filas[]` mezcla DOS niveles de información** — la UI debe distinguirlos o el usuario va a creer que la fila está descuadrada:

| Nivel | Campos | Qué son |
|---|---|---|
| **Cosecha completa** (informativo) | `racimos`, `promedio_kg`, `peso_kg`, `total_cosecha` | El valor bruto de TODA la cuadrilla: `gajos_reportados × promedio_kg_gajo × precio` con los **snapshots guardados** en `registro_cosecha`. No es dinero de este empleado. |
| **Lo que cobra este empleado** | `racimos_verificados`, `cuadrilla`, `racimos_empleado`, `promedio_liquidacion`, `jornal` | La liquidación real: `jornal = racimos_empleado × promedio_liquidacion × precio_kg`, con `racimos_empleado = racimos_verificados / cuadrilla` (fracción exacta, sin truncar). Misma fórmula que el pago. |

| Campo | Descripción |
|---|---|
| `racimos` | `gajos_reportados` — lo declarado en campo por la cuadrilla completa. |
| `racimos_verificados` | `gajos_reconteo ?? gajos_reportados` — **el conteo que paga**. Puede diferir de `racimos` si hubo reconteo en el viaje. |
| `cuadrilla` | N — miembros activos entre los que se reparte. |
| `racimos_empleado` | `racimos_verificados / cuadrilla` — la porción **exacta** de este empleado, con hasta 4 decimales (`415 / 2 = 207.5`). **Ya no es entero**: el front debe formatearlo como número, no asumir `int`. |
| `promedio_kg` | Snapshot `registro_cosecha.promedio_kg_gajo` (informativo; lo escriben los viajes homogéneos y puede diferir del que liquida). |
| `promedio_liquidacion` | El promedio que **paga**: misma cascada de la liquidación (ajuste de la nómina → AVG de mediciones del período → última medición anterior → baseline del año, [§4.1](#41-bundle-de-comparación)). `null` si no resolvió. |
| `total_cosecha` | Bruto informativo de la cuadrilla entera. **No** dividir por `cuadrilla` para obtener el jornal: usa otro conteo y otro promedio. |
| `jornal` | Lo que cobra este empleado por esta cosecha. `Σ jornal` = `total_cosecha` de la liquidación. |

Verificación a ojo con la fila del ejemplo: `415 / 2 = 207,5` → `207,5 × 10.51 × 42 = 91 594,65` ✓.

> Hasta 2026-09-04 se hacía `floor(415/2) = 207` y el jornal daba `91 373,94`: el gajo 415 no se le pagaba a nadie. El reparto exacto es la regla en toda la cadena de cosecha (ver [FLUJO_COSECHA_NOMINA §4.2](./FLUJO_COSECHA_NOMINA.md#42-liquidación-individual--la-fórmula-del-dinero)).

### 5.3 Confirmar liquidación

`POST /nomina-empleado/{id}/liquidar`

```json
{
  "dias_trabajados": 15,
  "bonificaciones": [
    { "concepto_id": 21, "nombre": "Meta de mayo", "valor": 200000 },
    { "concepto_id": 19, "valor": 90000 },
    { "nombre": "Bono de cosecha", "valor": 50000 }
  ],
  "deducciones_voluntarias": [
    { "concepto_id": 17, "valor": 50000, "observacion": "Adelanto del 1 de mayo" },
    { "concepto_id": 17, "valor": 150000, "observacion": "Cuota 4/10 - Préstamo personal", "prestamo_cuota_id": 42 },
    { "concepto_id": 17, "valor": 600000, "observacion": "Saldo del préstamo de herramientas", "prestamo_id": 9, "saldar": true },
    { "concepto_id": 18, "valor": 30000 }
  ]
}
```

Reglas:
- `dias_trabajados` es opcional; si no llega, el backend usa el calculado en el preview.
- 🆕 **`aplicar_complemento_smlv`** (boolean, opcional, 2026-12-01): interruptor del complemento de salario mínimo, **solo PRODUCCION** (422 en `aplicar_complemento_smlv` para FIJO y operarios). `false` = no se paga el complemento (`complemento_smlv = 0`); `true` = se paga. Ausente = lo que la fila ya tenía guardado o la regla de la empresa (§5.1 `garantia_smlv`). No requiere permiso adicional a `nomina.liquidar`. Se persiste en `nomina_empleado.aplica_complemento_smlv` junto con `complemento_smlv_calculado` (lo que habría pagado) y `complemento_smlv_base` (`PERIODO` \| `MES`); las tres vuelven en `data` de la respuesta. Apagarlo en la nómina que cierra el mes no impide liquidar, pero el cierre automático se detiene con `cierre_automatico.code = "NOMINA_BAJO_MINIMO_MENSUAL"` (§6.1).
- 🆕 **`excluir_deducciones_legales`** (arreglo de `SALUD` \| `PENSION` \| `FSP`, opcional, 2026-12-30) y **`motivo_exclusion_deducciones`** (texto, opcional, hasta 500 caracteres): liquida la fila **sin descontar** esas deducciones legales (§5.1, [§9.4](#94-salud-y-pensión)). Ejemplo: `{ "excluir_deducciones_legales": ["SALUD"], "motivo_exclusion_deducciones": "Pensionado: ya no cotiza a salud por la finca" }`.
  - **Ausente** = se conserva lo que la fila tenía guardado (reliquidar no deshace la decisión). **`[]`** = volver a descontar todo lo de ley.
  - **Cambiar la lista —en cualquier sentido— exige el permiso `nomina.excluir_deducciones`**: sin él, **403 `PERMISSION_DENIED`** con `permiso`. También lo exige mandar un motivo distinto del guardado sobre una fila que ya tiene algo excluido (la decisión pasa a nombre de quien lo escribe). Mandar la misma lista guardada sin motivo, o no mandar nada, solo necesita `nomina.liquidar`.
  - **El motivo es opcional** (decisión de la finca). Si llega, queda en la fila y en la bitácora; si no, la decisión se guarda igual con su autor y su fecha, y la bitácora dice "sin motivo registrado". Al cambiar la lista sin escribir motivo, el de la lista anterior **no** se arrastra.
  - Una clave desconocida responde **422** en `excluir_deducciones_legales.N`. En una fila de operario, **422** si la lista no viene vacía.
  - Una clave pedida que la fila no trae (por ejemplo `FSP` de alguien bajo 4 salarios mínimos) no hace nada y no se guarda.
  - Se persiste en `nomina_empleado.deducciones_legales_excluidas` (una línea por deducción con `valor_no_descontado`), `deducciones_excluidas_motivo`, `deducciones_excluidas_por` y `deducciones_excluidas_at`; las cuatro vuelven en `data`. La deducción excluida **no** se escribe en `nomina_empleado_concepto`. `total_deducciones` y `total_neto` ya vienen sin ella.
  - Deja una entrada propia en la bitácora: `EXCLUIR_DEDUCCION_LEGAL` en **cada** liquidación que deje algo excluido (también al reliquidar sin cambiar la lista) y `RESTABLECER_DEDUCCION_LEGAL` cuando se vuelve a descontar.
- ⚠ **`dias_trabajados` SOLO se acepta para colaboradores FIJO. Para VARIABLE se rechaza con 422.** Es un cambio de contrato deliberado: con el módulo de dominicales, `dias_trabajados` de un destajero dejó de ser *"días en que apareció"* y pasó a ser *"días que se le pagan"* — la unión de días productivos con los descansos efectivamente pagados (§9.1). Un override rompería a la vez el piso del IBC, el prorrateo del auxilio de transporte y la coherencia con el devengado. Además se valida que no exceda los días calendario reales del rango de la nómina (que puede ser de 15 días o un corte a la medida).
- Para **operarios** (`salario_tipo === null`): `bonificaciones` y `deducciones_voluntarias` son rechazadas con **422**. Solo se acepta `dias_trabajados` opcional.
- `bonificaciones[]`: cada fila se persiste como `nomina_empleado_concepto` con `operacion = SUMA`. Hay dos formas, y se pueden mezclar en la misma liquidación:
  - 🆕 **Con concepto del catálogo (2026-12-14):** `concepto_id` de un concepto de la finca de tipo `BONIFICACION_FIJA` o `BONIFICACION_VARIABLE` (dropdown: `GET /nomina-conceptos/select?tipo=BONIFICACION_FIJA,BONIFICACION_VARIABLE`, §8.2). `nombre` pasa a ser un detalle **opcional** ("Meta de mayo"); vacío se guarda como `null`.
  - **Texto libre (como siempre):** sin `concepto_id`, con `nombre` **obligatorio**. Va al concepto genérico `BONIFICACION`. Si la finca borró ese concepto del catálogo, el backend **lo vuelve a crear** al liquidar (2026-12-14; antes la bonificación se descartaba sin error).
  - `nombre` (o `observacion` si `nombre` no viene) se guarda en `observacion` de la fila. Una fila con `valor` 0 se ignora.
  - **422** en `errors["bonificaciones.N.concepto_id"]` si el concepto no existe, es de otra finca o no es una bonificación (una deducción o un aporte legal); **422** en `errors["bonificaciones.N.nombre"]` si no viene ni `concepto_id` ni `nombre`. El backend **no** rechaza un concepto inactivo de la propia finca (el select solo ofrece los activos): así re-liquidar una fila que ya lo tenía no falla.
  - ⚠ **El concepto solo clasifica; no cambia el cálculo.** Toda bonificación, sea cual sea su concepto, suma al neto y queda fuera del IBC (salud y pensión) y de la base de prestaciones. `valor` es siempre el que llega en el body: `calculo`, `valor_referencia` y `base_calculo` del concepto no se aplican (el front puede usar `valor_referencia` para proponer el monto). Qué bonificaciones son salario es la pregunta 15 de [PREGUNTAS_CONTADORA_NOMINA_LIQUIDACIONES.md](./PREGUNTAS_CONTADORA_NOMINA_LIQUIDACIONES.md).
- `deducciones_voluntarias[]` debe referenciar conceptos del catálogo (subtipo `PRESTAMO`, `AHORRO_VOLUNTARIO`, `LIBRANZA`, etc.). El frontend obtiene el dropdown desde `GET /nomina-conceptos/select?tipo=DEDUCCION_VOLUNTARIA`.
- **`prestamo_cuota_id`** (opcional por ítem): la deducción es **una cuota** del módulo de Préstamos (ver §15); el backend la marca `APLICADA` y baja el saldo. **`prestamo_id` + `saldar: true`** (opcional por ítem): la deducción es **todo el saldo** del préstamo; todas sus cuotas pendientes pasan a `APLICADA` bajo ese concepto y el préstamo queda `PAGADO`. En ambas formas `concepto_id` puede omitirse (se usa `DCTO_ADELANTO`), y el backend valida **antes de persistir nada**, con 422 y código: préstamo del colaborador (`PRESTAMO_CUOTA_EMPLEADO_MISMATCH` / `PRESTAMO_EMPLEADO_MISMATCH`), VIGENTE (`PRESTAMO_NO_VIGENTE`), cuota PENDIENTE (`PRESTAMO_CUOTA_NO_PENDIENTE`), saldo con cuotas (`PRESTAMO_SIN_CUOTAS_PENDIENTES`) y **`valor` exactamente igual** al `monto` de la cuota o a `prestamos_vigentes[].saldo_pendiente` (`PRESTAMO_VALOR_NO_COINCIDE`, con `esperado` y `recibido`). La cuota no tiene que ser del período (se puede adelantar). Un ítem no lleva `prestamo_cuota_id` y `prestamo_id` a la vez, y `prestamo_id` exige `saldar: true`. **Re-liquidar** devuelve a PENDIENTE las cuotas que la fila había aplicado antes de reescribir los conceptos (un PAGADO vuelve a VIGENTE); el preview de esa fila ya las vuelve a proponer (`aplicada_en_esta_liquidacion` / `saldado_en_esta_liquidacion`, §5.1), así que reenviarlas tal cual no responde `PRESTAMO_CUOTA_NO_PENDIENTE`. Detalle y diagramas en [API_PRESTAMOS.md §7.2](./API_PRESTAMOS.md).
- Las **deducciones legales** (SALUD, PENSIÓN, FSP) **no llegan en el body**: el motor las calcula y persiste automáticamente.
- El subsidio de transporte **no es concepto**: se persiste como columna `subsidio_transporte` en `nomina_empleado` (mismo motivo: el desprendible lo muestra como ítem propio en "Devengado"). 🆕 **PR-N6:** junto a él se persiste `dias_auxilio` (la base del prorrateo, §9.3). Con `dias_trabajados` manual (solo FIJO) la base se recalcula como `min(dias_periodo, override + dias_ausencia_remunerados_con_auxilio)`: el ajuste manual mueve el auxilio con él, pero no le quita los días de permiso remunerado que lo conservan.
- Re-liquidación (`PUT /nomina-empleado/{id}/liquidacion`): borra los `nomina_empleado_concepto` previos y reescribe. Permitido mientras la nómina no esté CERRADA (`BORRADOR` o `EN_PROGRESO`). ⚠ Como la última liquidación cierra la nómina sola, **re-liquidar solo es posible antes de liquidar la última fila** (o si el cierre automático se bloqueó).
- **El descanso dominical NO llega en el body**: el motor lo calcula (§9.9) y persiste `total_dominicales`, `total_festivos`, `total_recargo_dominical`, `dias_descanso_*` y `total_descanso_perdido` como columnas de `nomina_empleado`. Son **columnas propias y no conceptos** porque los conceptos `SUMA` se aplican después de `total_devengado` y quedarían **fuera del IBC** — y el dominical es salario, así que cotiza.
- **Las vacaciones tampoco llegan en el body**: el motor lee las vacaciones liquidadas por el módulo de Liquidaciones y persiste `dias_vacaciones` y `detalle_vacaciones` (§9.10). En `DIRECTO` no producen devengado ni deducción; ya están restadas de `dias_trabajados`. `dias_trabajados` manual (solo FIJO) se topa en `días del rango − dias_vacaciones`. 🆕 **PR-L15:** con una vacación `modo_pago = NOMINA` se persisten además `total_vacaciones` (dentro de `total_devengado`) y `total_vacaciones_compensadas` (fuera, dentro de `total_neto`); el override de `dias_trabajados` no toca el disfrute pagado (se suma al devengado recalculado y sus días siguen entrando al piso del IBC).
- Al liquidar se escribe además la traza día por día en `nomina_empleado_descanso` (una fila por domingo/festivo del rango, pagado o no), dentro de la misma transacción y con `delete()` previo para soportar re-liquidación. Se congela **al liquidar y no al cerrar** porque la ventana del art. 176 vive fuera del rango de la nómina y puede pertenecer a una quincena ya cerrada: si esa planilla se corrige después, re-liquidar daría otro número.
- 🆕 **PR-N8 (2026-10-12, D8.4):** si el colaborador tiene **ausencias PENDIENTE de día completo** (cualquier origen, salvo las de una planilla aún en BORRADOR) **o solicitudes de vacaciones PENDIENTE** que crucen el período, el POST (y el `PUT …/liquidacion`) responde **409 `NOVEDADES_PENDIENTES_EN_PERIODO`** `{message, code, ausencias[], vacaciones[], fechas[]}` y no persiste nada; es lo mismo que el preview anticipa en `bloqueos[]` (§5.1). Se evalúa dentro del lock de la nómina. Sin `forzar`: aprobar o rechazar la ausencia en Novedades (`enlaces.aprobar` / `enlaces.rechazar`), o liquidar / rechazar la solicitud (`enlaces.liquidar` / `enlaces.rechazar`), y volver a liquidar.

**Respuesta 200:**
```json
{
  "message": "Empleado liquidado correctamente",
  "data": {
    "id": 45,
    "estado": "LIQUIDADO",
    "dias_trabajados": 15,
    "salario_base": "750000.00",
    "total_jornales": "0.00",
    "total_cosecha": "0.00",
    "complemento_smlv": "0.00",
    "dias_productivos": 12,
    "total_dominicales": "0.00",
    "total_festivos": "0.00",
    "total_recargo_dominical": "0.00",
    "dias_descanso_pagados": 0,
    "dias_descanso_trabajados": 0,
    "dias_descanso_perdidos": 0,
    "total_descanso_perdido": "0.00",
    "total_recargo_nocturno": "0.00",
    "dias_vacaciones": 0,
    "detalle_vacaciones": [],
    "total_vacaciones": "0.00",
    "total_vacaciones_compensadas": "0.00",
    "total_devengado": "750000.00",
    "subsidio_transporte": "81000.00",
    "dias_auxilio": 15,
    "total_bonificaciones": "200000.00",
    "total_deducciones": "200000.00",
    "total_neto": "771000.00",
    "cargo_snapshot": "Administradora",
    "predio_snapshot": "Puerto Arturo",
    "salario_minimo_snapshot": "1423500.00",
    "liquidado_por": 3,
    "liquidado_at": "2026-05-06T11:32:10Z",
    "empleado": { "id": 5, "primer_nombre": "María", "primer_apellido": "González" },
    "conceptos": [
      { "id": 100, "concepto_id": 1, "operacion": "RESTA", "valor_calculado": "30000.00", "porcentaje_aplicado": "4.00", "base_aplicada": "750000.00", "es_manual": false, "concepto": { "codigo": "SALUD", "nombre": "Descuento Salud (4%)" } }
    ]
  }
}
```

> **`advertencia`** — ver [§4.4](#44-alerta-de-gajos-sin-despachar). Campo hermano de `message` en el 200, presente **solo** si el colaborador tenía cosechas con `alerta_despacho = "ALTA"` al momento de liquidar. La liquidación se ejecuta normalmente: es un aviso posterior, no una validación previa.
>
> ```json
> {
>   "message": "Empleado liquidado correctamente",
>   "advertencia": {
>     "code": "COSECHA_GAJOS_SIN_DESPACHAR",
>     "texto": "Se liquidó con 150 gajos sin despachar en 1 cosecha: 150 gajos quedaron fuera de la liquidación. Carga la fruta al camión y vuelve a liquidar para incluirlos.",
>     "mensaje": "Se liquidó con 150 gajos sin despachar en 1 cosecha: 150 gajos quedaron fuera de la liquidación. Carga la fruta al camión y vuelve a liquidar para incluirlos.",
>     "total_gajos_pendientes_enviar": 150,
>     "total_gajos_fuera_de_liquidacion": 150,
>     "cosecha_ids": [88]
>   },
>   "data": { }
> }
> ```
>
> 🆕 2026-12-10: `total_gajos_pendientes_enviar` cuenta **solo las cosechas `ALTA`** (las de `cosecha_ids`; antes sumaba también los clavijos), se agregan `total_gajos_fuera_de_liquidacion` y `mensaje` (igual a `texto`). Cuando todo se pagó completo (cosecha sin camión, `total_gajos_fuera_de_liquidacion = 0`) el texto es *"Se liquidó con 159 gajos sin despachar en 1 cosecha. Se pagaron completos sobre lo reportado en la planilla; falta cargar la fruta a un camión."* Lo mismo en la `advertencia` de `POST /cerrar`.
>
> Ausente por completo cuando no hay alertas — el frontend debe discriminar por presencia del campo, no por valor.

> **`cierre_automatico`** — siempre presente en el 200 de `POST /liquidar` y `PUT /liquidacion` (y en `POST /nominas/{id}/terceros/{tercero}/liquidar`, §7). Dice si esta liquidación cerró la nómina ([§6.1](#61-cerrar-nómina)):
>
> ```jsonc
> "cierre_automatico": {
>   "intentado": true,          // false si aún quedan filas PENDIENTES (o la nómina ya estaba CERRADA)
>   "cerrada": false,           // true ⇒ esta liquidación cerró la nómina
>   "estado": "EN_PROGRESO",    // estado de la nómina tras la operación
>   "pendientes": 0,            // filas PENDIENTES que quedan
>   "code": "NOMINA_TERCERO_NO_LIQUIDADO",  // null si cerró o no se intentó
>   "message": "NOMINA_TERCERO_NO_LIQUIDADO: …",
>   "vacaciones_pagadas": [],   // mismo contrato que en §6.1 cuando cerró
>   "advertencia": null,        // COSECHA_GAJOS_SIN_DESPACHAR del cierre, §4.4
>   "detalle": { }              // con VACACIONES_DESACTUALIZADAS_EN_NOMINA: nomina_empleado_ids[], vacaciones[];
>                               // con NOMINA_CON_NOVEDADES_PENDIENTES: colaboradores[];
>                               // con NOVEDADES_DESACTUALIZADAS_EN_NOMINA (2026-12-16): nomina_empleado_ids[], colaboradores[];
>                               // con NOMINA_CON_VACACION_TRABAJADA (PR-V2): colaboradores[], forzable: true
> }
> ```
>
> **Un cierre bloqueado no deshace la liquidación**: la fila queda LIQUIDADO, la nómina sigue `EN_PROGRESO` y el frontend muestra `message`. Con `VACACIONES_DESACTUALIZADAS_EN_NOMINA`, re-liquidar las filas de `detalle.nomina_empleado_ids`: esa re-liquidación vuelve a intentar el cierre. 🆕 Con `NOMINA_CON_VACACION_TRABAJADA` (PR-V2): interrumpir la vacación desde `detalle.colaboradores[].vacaciones[].enlaces.interrumpir` (la fila vuelve a PENDIENTE y se re-liquida: esa re-liquidación cierra) o corregir la planilla y re-liquidar (`detalle.colaboradores[].enlaces.reliquidar`); si la planilla tiene razón, `POST /nominas/{id}/cerrar` con `forzar` + `motivo_forzado` — el cierre automático **nunca** fuerza. Para los otros bloqueos, resolverlos y usar `POST /nominas/{id}/cerrar`, o liquidar el acta del tercero que falta (también intenta el cierre).
>
> **Operario con acta ya calculada:** al liquidar (o re-liquidar) individualmente un operario cuyo contratista ya tiene el acta calculada, el acta se **recalcula** antes de intentar el cierre, para no cerrar con los totales anteriores. Un acta solo pre-hidratada (totales 0) no se toca.

---

## 6. Paso 5 — Cerrar nómina + desprendible

### 6.1 Cerrar nómina

**Cierre automático.** La nómina se cierra **sola** cuando una liquidación deja **cero filas PENDIENTES**: `POST /nomina-empleado/{id}/liquidar`, `PUT /nomina-empleado/{id}/liquidacion` o `POST /nominas/{id}/terceros/{tercero}/liquidar`. Corre **después** del commit de la liquidación, con las mismas validaciones y efectos que el cierre manual descritos abajo. Si alguna validación falla, la liquidación queda guardada, la nómina sigue `EN_PROGRESO` y el motivo viaja en `cierre_automatico` (§5.3). Es una acción del sistema: la dispara quien liquida (`nomina.liquidar`) aunque no tenga `nomina.cerrar`; la auditoría `EDITAR` / `NOMINA` la registra como "Cierre automático de nómina #N…" con `datos_nuevos.cierre_automatico = true`. Quitar de la nómina la última fila PENDIENTE **no** dispara el cierre.

> ⚠ **Ya no hay ventana de revisión antes de cerrar.** Al liquidar la última fila, la nómina queda CERRADA e inmutable (no se puede reabrir). Antes de liquidar al último colaborador deben estar listos: los descuentos del acta del tercero (§7.5), la validación de cosecha (§4) y la revisión de gajos sin despachar (`GET /validar-cosecha`, §4.4).

**Cierre manual** — `POST /nominas/{id}/cerrar`

Queda para cuando el cierre automático se bloqueó y el bloqueo se resolvió por otra vía (p. ej. se confirmó la validación de cosecha después de liquidar a todos), o para **forzar** un bloqueo forzable. `GET /paso-4-checklist` expone `bloqueos_cierre[]` (§3.6). Requiere permiso `nomina.cerrar`. 🆕 **Body opcional (PR-V2):** `{ "forzar": true, "motivo_forzado": "El 19 vino a recoger herramienta; las vacaciones sí terminaron el 22" }` salta los bloqueos **forzables** (`NOMINA_CON_VACACION_TRABAJADA`, paso 3-ter; `NOMINA_BAJO_MINIMO_MENSUAL`, 3-quater; `NOMINA_CON_PLANILLAS_EN_BORRADOR`, 3-quinquies); `motivo_forzado` (≤ 500) es obligatorio para 3-ter y 3-quinquies (422) y opcional para 3-quater. Los demás bloqueos no se fuerzan.

Cierre transaccional (manual o automático). Acciones realizadas (todas en una sola transacción):

1. Valida que **todos los empleados y operarios** estén LIQUIDADOS. Si hay PENDIENTES → 409 `NOMINA_CON_PENDIENTES`.
2. Valida que la validación de cosecha esté confirmada si hay `cosecha_cuadrilla` APROBADAS en el rango **cuyo cuadrillero esté en esta nómina** (→ 409 `NOMINA_VALIDACION_COSECHA_REQUERIDA`). Si la nómina no tiene gente que haya cosechado, el paso 3 no se exige — ver [§2.6](#26-varias-nóminas-en-un-mismo-período).
3. Valida que **cada contratista con operarios en la nómina tenga su `nomina_tercero` liquidada** (`total_a_transferir > 0` o `total_dias > 0`). Si falta → 409 `NOMINA_TERCERO_NO_LIQUIDADO` con la lista de `tercero_ids` faltantes. Estados aceptados: `PENDIENTE` o `PAGADO` — no se exige que el acta esté PAGADA para poder cerrar.
3-bis. 🆕 **(PR-N8, D8.4, 2026-10-12)** Valida que ningún colaborador propio tenga **ausencias PENDIENTE de día completo** (salvo las de una planilla en BORRADOR) ni **solicitudes de vacaciones PENDIENTE** que crucen el período → 409 **`NOMINA_CON_NOVEDADES_PENDIENTES`** con `colaboradores[] {nomina_empleado_id, empleado_id, nombre_completo, documento, ausencias[], vacaciones[], fechas[]}` (mismas formas que `bloqueos[]` de §5.1). Es la red para la novedad **registrada después de liquidar la fila**: esa fila quedó desactualizada, así que hay que aprobar o rechazar la novedad (o liquidar/rechazar la solicitud) y **volver a liquidar** a ese colaborador. Se repite dentro de la transacción. Sale también en `paso-4-checklist.bloqueos_cierre[]` (con `colaboradores[]`) y, en el cierre automático, en `cierre_automatico.code` con `detalle.colaboradores[]`. Sin `forzar`.
3-ter. 🆕 **(PR-V2, D5 de [PLAN_VACACIONES_INTERRUPCION.md](./PLAN_VACACIONES_INTERRUPCION.md), 2026-11-19)** Valida que ningún colaborador propio tenga **jornal o cosecha registrados en días de una vacación del sistema** (`APROBADA` o `PAGADA`, cualquier `modo_pago`) dentro del período → 409 **`NOMINA_CON_VACACION_TRABAJADA`** con **`forzable: true`** y `colaboradores[] {nomina_empleado_id, empleado_id, nombre_completo, documento, estado_fila, fechas[], fecha_reintegro_sugerida, vacaciones[] {vacacion_id, numero_comprobante, origen, estado, modo_pago, fecha_inicio, fecha_fin, fecha_desde, fecha_hasta, fechas[], doble_pago, fechas_doble_pago[], fecha_reintegro_sugerida, interrumpible, motivo_no_interrumpible, enlaces {detalle, interrumpir, anular?}}, enlaces {reliquidar}}`. Es la misma lectura de la advertencia `VACACIONES_CON_TRABAJO_REGISTRADO` (§5.1) para todas las filas: o el colaborador **se reintegró antes** y hay que **interrumpir la vacación** con `enlaces.interrumpir` ([API_LIQUIDACIONES.md §10.16](./API_LIQUIDACIONES.md); la fila vuelve a PENDIENTE y se re-liquida), o la planilla está mal y hay que corregirla y re-liquidar. Se evalúa sobre la vacación viva y la planilla de hoy (no sobre lo que la fila liquidó: si la vacación cambió después, D10 ya devolvió la fila a PENDIENTE), fuera y dentro de la transacción. Sin interrumpir **antes** de cerrar, los días devueltos caen en una nómina CERRADA y la interrupción se bloquea (D2): por eso el cierre para. **Forzable:** `{ "forzar": true, "motivo_forzado": "…" }` cierra igual (la planilla puede tener razón: un día suelto que sí se trabajó); `forzar` sin motivo → 422. Lo forzado vuelve en `forzado {motivo, bloqueos[]}` del 200 y en la auditoría (`datos_nuevos.forzado`, `motivo_forzado`, `bloqueos_forzados[]`; observación "Se cerró de nómina #N — FORZADO (NOMINA_CON_VACACION_TRABAJADA): motivo"). El **cierre automático nunca fuerza**: deja el código en `cierre_automatico.code` con `detalle.colaboradores[]` y `detalle.forzable`. Una vacación `HISTORICO` con trabajo registrado avisa (§5.1) pero **no bloquea** (no se puede interrumpir). Sale en `paso-4-checklist.bloqueos_cierre[]` con `forzable: true`.
3-quater. 🆕 **(2026-12-01, [PLAN_COMPLEMENTO_SMLV_OPCIONAL.md](./PLAN_COMPLEMENTO_SMLV_OPCIONAL.md) §3.3)** Solo en la nómina que **cierra el mes** (`fecha_fin` = último día del mes): valida que ningún colaborador PRODUCCION quede, con lo **liquidado** en sus filas del mes (esta + las anteriores), por debajo de `SMLV × días del mes / 30` → 409 **`NOMINA_BAJO_MINIMO_MENSUAL`** con **`forzable: true`**, **`motivo_requerido: false`** y `colaboradores[] {nomina_empleado_id, empleado_id, nombre_completo, documento, aplica_complemento_smlv, dias_mes, devengado_mes, piso_mes, faltante, enlaces.reliquidar}`. Ocurre cuando el liquidador apagó el complemento en esta nómina, o cuando una nómina anterior del mes se volvió a liquidar después de esta. Salida normal: re-liquidar la fila con `aplicar_complemento_smlv: true`. Para cerrar así, repetir con **`{ "forzar": true }`**: a diferencia de 3-ter, **el motivo es opcional** (si llega, queda en la auditoría). Se salta al colaborador cuyo mes no se puede medir (fila anterior PENDIENTE). El cierre automático nunca fuerza: el bloqueo viaja en `cierre_automatico {code, message, detalle}` y la nómina sigue `EN_PROGRESO`. `paso-4-checklist.bloqueos_cierre[]` lo anticipa.
   > ⚠ **Cambio menor de contrato en `motivo_forzado`.** Antes `forzar: true` sin motivo era siempre 422. Ahora el motivo solo es obligatorio cuando lo que se fuerza es `NOMINA_CON_VACACION_TRABAJADA`: ahí la respuesta sigue siendo **422** con `errors.motivo_forzado` (y `code: "MOTIVO_FORZADO_REQUERIDO"`). Con `forzar: true`, sin motivo y solo `NOMINA_BAJO_MINIMO_MENSUAL` (o nada que forzar) el cierre procede.
3-quinquies. 🆕 **(2026-12-01, [RIESGO_PLANILLAS_EN_BORRADOR_NOMINA.md](./RIESGO_PLANILLAS_EN_BORRADOR_NOMINA.md))** Valida que ningún colaborador propio de la nómina esté registrado (jornal o cuadrilla activos) en una planilla **sin aprobar** de un **día mixto** del período, es decir, un día que ya tiene otra planilla APROBADA → 409 **`NOMINA_CON_PLANILLAS_EN_BORRADOR`** con **`forzable: true`**, **`motivo_requerido: true`**, `fechas[]` y `colaboradores[] {nomina_empleado_id, empleado_id, nombre_completo, documento, estado_fila, fechas[], planillas[] {fecha, operacion_id, predio {id, nombre} | null, enlaces {wizard, aprobar}}, enlaces {reliquidar}}`. Ese día es laborable para toda la empresa y la nómina no ve ese trabajo: la fila se liquidó con una inasistencia que no existe (día descontado al FIJO y, a cualquiera, el dominical en riesgo). Abierta se corrige; cerrada ya no, y como el cierre es automático al liquidar la última fila, sin esta guarda el error quedaba congelado sin que nadie pulsara "cerrar". **Salida normal:** aprobar la planilla (`planillas[].enlaces.aprobar`) y **volver a liquidar** a esos colaboradores (`enlaces.reliquidar`); la nómina se cierra sola al terminar. **Forzable:** `{ "forzar": true, "motivo_forzado": "…" }` cierra así (la planilla en borrador puede ser un duplicado o estar mal digitada); `forzar` sin motivo → 422 `MOTIVO_FORZADO_REQUERIDO`. Lo forzado vuelve en `forzado {motivo, bloqueos[]}` y en la auditoría, igual que 3-ter. **Qué no bloquea:** los días sin ninguna planilla aprobada (solo avisan, §5.1), un borrador vacío o con gente que no está en esta nómina, los operarios de tercero (no tienen faltas ni dominical) y los días mixtos anteriores al período. Se evalúa fuera y dentro de la transacción. El cierre automático nunca fuerza: deja el código en `cierre_automatico {code, message, detalle}` y la nómina sigue `EN_PROGRESO`. `paso-4-checklist.bloqueos_cierre[]` lo anticipa.
3-sexies. 🆕 **(2026-12-16, auditoría N2, [PLAN_CORRECCION_AUDITORIA_BACKEND.md §11](./PLAN_CORRECCION_AUDITORIA_BACKEND.md))** Valida que cada fila de colaborador propio se haya liquidado con **las mismas horas extra y ausencias que hay hoy** → 409 **`NOVEDADES_DESACTUALIZADAS_EN_NOMINA`** con `nomina_empleado_ids[]` y `colaboradores[] {nomina_empleado_id, empleado_id, nombre_completo, documento, liquidado_at, resumen, horas_extra[], ausencias[], enlaces {reliquidar}}`. Cada fila guarda al liquidarse la huella de las novedades que leyó su cálculo (horas extra `APROBADA` de planillas `APROBADA` del período; ausencias de día completo `APROBADA` o `LIQUIDADA` que cruzan el período) y el cierre la compara con las de ese momento. `horas_extra[]` y `ausencias[]` traen **solo lo que cambió**, con `cambio`: `AGREGADA` (aprobada después de liquidar la fila), `MODIFICADA` (editada después) o `RETIRADA` (rechazada, borrada o de una planilla que dejó de estar aprobada; solo trae `id` y `cambio`). Una hora extra trae además `fecha`, `codigo`, `cantidad_horas` y `operacion_id`; una ausencia, `numero`, `tipo`, `fecha_inicio`, `fecha_fin`, `origen` y `enlaces.detalle`. `resumen` es la frase para mostrar ("1 hora extra nueva y 1 ausencia modificada"). **Salida:** volver a liquidar esas filas (`enlaces.reliquidar`); la última re-liquidación cierra la nómina. **No es forzable** (`forzar` no lo salta): cerrar así es dejar marcada como pagada una novedad que no se pagó. **Qué no bloquea:** las filas liquidadas antes de este cambio y las importadas (no tienen huella), las filas de operario de tercero, las ausencias parciales (con horario) y las novedades `PENDIENTE` (esas las bloquea 3-bis). Una ausencia que cruza dos quincenas y queda `LIQUIDADA` al cerrar la primera **no** desactualiza la segunda: el estado no entra a la huella. Se evalúa después de 3-bis, fuera y dentro de la transacción. En el cierre automático viaja en `cierre_automatico {code, message, detalle}` y la nómina sigue `EN_PROGRESO`. `paso-4-checklist.bloqueos_cierre[]` lo anticipa con el mismo cuerpo.
4. Crea snapshots de los jornales en `nomina_jornal_ref` (`valor_snapshot = jornales.valor_total` actual). Para filas de operario, filtra por `operario_id` en vez de `empleado_id`.
5. Crea snapshots de la cuadrilla de cosecha en `nomina_cosecha_ref` (usa `NominaPromedioLote.promedio_efectivo` con prioridad; ver §10). Para operarios, filtra por `operario_id`.
6. Marca cada `HoraExtra` APROBADA del rango como **LIQUIDADA** (estado + `nomina_id`) y crea snapshot en `nomina_hora_extra_ref` — **solo aplica a empleados propios** (operarios no reportan horas extras). 🆕 **(2026-12-16)** Son exactamente las que el paso 3-sexies leyó y comparó con la huella de la fila, no una segunda consulta por rango.
7. Marca cada `Ausencia` APROBADA del rango como **LIQUIDADA** (estado + `nomina_id`) — **solo aplica a empleados propios**. 🆕 **(2026-12-16)** De las de día completo, solo las leídas en el paso 3-sexies; las parciales se marcan todas, como siempre. Una ausencia aprobada mientras corre el cierre queda `APROBADA` y sin nómina, a la vista, en vez de marcada como pagada.
7-bis. **(PR-L8)** Enlaza las **vacaciones** del sistema no canceladas de los colaboradores de esta nómina cuya `fecha_fin` cae dentro del rango: les escribe `vacaciones.nomina_id`. Es **informativo** (con pago directo el cierre no paga nada) e idempotente (solo toca las que aún lo tienen en `NULL`). Desde ese momento, anular esa vacación responde 409 `VACACION_EN_NOMINA_CERRADA`: sus días ya quedaron neutralizados en una nómina inmutable. Una vacación que cruza dos quincenas se enlaza a la que la termina.
7-ter. **(PR-L15) Paga los tramos de vacaciones `modo_pago = NOMINA`** que las filas de esta nómina liquidaron (operarios excluidos). Lee de cada fila los tramos de `detalle_vacaciones[]` con `pagada_aqui` —**lo que la fila liquidó, nunca un recálculo**—, bloquea las vacaciones y comprueba que cada tramo siga coincidiendo con la vacación viva (modo, estado `APROBADA`, fechas recortadas al período, días remunerados, `valor_dia`, `valor_tramo`, compensación): cualquier diferencia (anulada, pagada a mano, re-liquidada, otro modo) → **409 `VACACIONES_DESACTUALIZADAS_EN_NOMINA`** con `nomina_empleado_ids[]` y `vacaciones[] {vacacion_id, numero_comprobante, empleado_id, nomina_empleado_id, estado_actual, modo_pago_actual, diferencias{}}`: re-liquidar esas filas y cerrar de nuevo (con D10 —la fila vuelve a PENDIENTE al confirmar, anular o pagar la vacación— es la red, no el camino). Luego **recalcula** `vacaciones.total_pagado` (no `+=`) como la suma de los tramos pagados en las filas LIQUIDADO de nóminas CERRADAS del colaborador que cruzan el disfrute, esta incluida; si la suma iguala `valor_total` la vacación pasa a `PAGADA` con `metodo_pago = NOMINA`, `referencia_pago = NOM-{id}` de **esta** nómina (la que completa, que puede no ser la de `fecha_fin`: Q2 puede cerrarse antes que Q1), `fecha_pago` = hoy y `observacion_pago` = "Pagada en nómina: NOM-12 (11 días + 7,5 en dinero), NOM-13 (7 días)". Una vacación `DIRECTO` no entra aquí.
8. Recalcula los totales globales de la nómina sumando empleados + operarios (`total_fijos` / `total_variables` incluyen el disfrute pagado; `total_general` incluye además la compensación, PR-L15).
9. Cambia `nomina.estado=CERRADA`, setea `cerrada_por` y `cerrada_at`.

> **Concurrencia (PR-L15).** Las comprobaciones 1-3 corren fuera de la transacción (fallo rápido) y las de estado **se repiten dentro**, con la fila de `nominas` bloqueada `FOR UPDATE`. El módulo de vacaciones bloquea esa misma fila antes de devolver una fila LIQUIDADO a PENDIENTE (confirmar, anular, pagar el saldo), así que o el cierre ve la fila PENDIENTE (`NOMINA_CON_PENDIENTES`) o el módulo ve la nómina CERRADA (`VACACION_EN_NOMINA_CERRADA`); nunca las dos.

**Respuesta 200:**
```json
{
  "message": "Nómina cerrada correctamente",
  "data": {
    "id": 12, "estado": "CERRADA",
    "cerrada_por": 3, "cerrada_at": "2026-05-06T11:32:10Z",
    "total_fijos": "1500000.00", "total_variables": "1300000.00",
    "total_bonificaciones": "200000.00", "total_deducciones": "200000.00",
    "total_general": "2800000.00",
    "cerrada_por_rel": { "id": 3, "name": "Carlos Rodríguez" },
    "vacaciones_pagadas": [
      { "vacacion_id": 2, "numero_comprobante": "VAC-2", "empleado_id": 7, "nomina_empleado_id": 88,
        "dias": 11, "valor_disfrute": 641998.5, "valor_dinero": 437726.25, "pagado_aqui": 1079724.75,
        "total_pagado": 1079724.75, "valor_total": 1488269.25, "pendiente": 408544.5, "estado": "APROBADA" }
    ]
  }
}
```

`vacaciones_pagadas[]` (PR-L15) lista los tramos de vacaciones `NOMINA` que **este** cierre pagó, con el acumulado y el estado resultante (`PAGADA` cuando completó el total); `[]` si ninguna fila pagó tramos. La auditoría `EDITAR` del módulo `NOMINA` lo lleva en `datos_nuevos.vacaciones_pagadas`.

> 🆕 **`forzado`** (PR-V2) aparece en el 200 solo cuando el cierre vino con `forzar` **y** había algo que forzar: `"forzado": { "motivo": "El 19 vino a recoger herramienta…", "bloqueos": [ { "code": "NOMINA_CON_VACACION_TRABAJADA", "message": "…", "forzable": true, "colaboradores": [ … ] } ] }` — el mismo cuerpo que habría sido el 409 — y `message` dice "Nómina cerrada correctamente (forzada)". Ausente en un cierre normal (también si se mandó `forzar` sin nada que forzar). Discriminar por presencia del campo.

> **`advertencia` al cerrar** — ver [§4.4](#44-alerta-de-gajos-sin-despachar). Mismo contrato que en `POST /liquidar` (§5.3), pero agregado sobre **todas** las cosechas del período en vez de las de un colaborador. A diferencia de las validaciones 1–3 de arriba, **no bloquea**: el cierre se ejecuta y la advertencia viaja en el 200 ya consumado.
>
> Por eso el frontend debe mostrarla **antes** de disparar el `POST` —y, con el cierre automático, **antes de liquidar la última fila PENDIENTE**—, leyéndola de `GET /validar-cosecha` (§4.1) y pidiendo confirmación explícita. Cerrar es el único paso irreversible del flujo: una vez creado el `nomina_cosecha_ref`, los gajos faltantes ya no se pueden recuperar por la vía normal — la cosecha pertenece a este período por fecha de operación y la nómina siguiente nunca la verá.

> **`advertencias[]` del calendario.** `GET /nominas/{id}` y `POST /nominas/{id}/cerrar` incluyen además una lista `advertencias[]` con `CALENDARIO_FESTIVOS_DESACTUALIZADO` cuando la última conciliación contra la fuente externa reportó discrepancia para alguno de los años del rango. **No bloquea**; es el canal que pone el aviso delante de quien está a punto de pagarle mal a toda la nómina. Se llena desde `festivo_verificaciones`, que se refresca de forma oportunista al abrir `GET /tenant/configuracion/festivos`.

> **El cierre NO recalcula la liquidación.** Los montos del descanso ya están en `nomina_empleado` y su traza en `nomina_empleado_descanso`, ambas escritas al liquidar. `CerrarNominaService` solo crea los snapshots de jornales/cosechas/horas extra.

Tras cerrar:
- `PUT /nominas/{id}` → 409 `NOMINA_CERRADA`.
- `PUT /nomina-empleado/{id}/liquidacion` → 409 `NOMINA_CERRADA`.
- `DELETE` de la nómina o sus empleados → 409.
- Las ausencias/horas extras ya no se pueden editar (entran en su propia regla `AUSENCIA_LIQUIDADA` / `HORA_EXTRA_LIQUIDADA`).
- **Excepción documentada:** `POST /nominas/{id}/terceros/{tercero}/registrar-pago` sigue habilitado incluso con la nómina CERRADA — permite coordinar la transferencia bancaria al contratista después del cierre contable. Ver §7 "Acta de Tercero".

### 6.2 Desprendible — datos JSON

`GET /nomina-empleado/{id}/desprendible`

Solo permitido si el empleado está LIQUIDADO. Devuelve la estructura completa para renderizar el desprendible en la UI. La fila de un operario de contratista responde 409 `DESPRENDIBLE_NO_APLICA_OPERARIO` (§6.5).

```json
{
  "data": {
    "finca": "PUERTO ARTURO",
    "empleado": {
      "id": 10, "nombre_completo": "Luis Martínez Pérez",
      "documento": "1098765432", "cargo": "Operario de palma",
      "salario_tipo": "VARIABLE", "salario_base": 1300000
    },
    "nomina": {
      "id": 12, "periodo_label": "Febrero 2026 – Primera quincena",
      "mes": 2, "anio": 2026, "quincena": 1, "tipo_pago": "QUINCENAL",
      "fecha_inicio": "2026-02-01", "fecha_fin": "2026-02-15", "estado": "CERRADA"
    },
    "liquidacion": {
      "fecha": "2026-05-06", "fecha_humana": "miércoles, 06 de mayo de 2026",
      "liquidado_por": "Carlos Rodríguez",
      "dias_trabajados": 8,
      "total_jornales": 641000, "total_cosecha": 11000,
      "total_horas_extra": 0, "total_recargos": 0, "total_incapacidades": 0,
      "subsidio_transporte": 162000,
      "dias_auxilio_transporte": 8,
      "total_devengado": 652000,
      "total_bonificaciones": 0,
      "total_deducciones": 52160,
      "total_neto": 761840,
      "bonificaciones": [],
      "deducciones": [
        { "codigo": "SALUD",   "nombre": "Descuento Salud (4%)",   "porcentaje": 4, "base": 652000, "valor": 26080, "es_manual": false, "prestamo_id": null, "prestamo_cuota_id": null, "saldar": false },
        { "codigo": "PENSION", "nombre": "Descuento Pensión (4%)", "porcentaje": 4, "base": 652000, "valor": 26080, "es_manual": false, "prestamo_id": null, "prestamo_cuota_id": null, "saldar": false }
      ],
      "detalle_horas_extra": [
        {
          "id": 77, "fecha": "2026-02-03", "codigo": "HED", "tipo_nombre": "Hora Extra Diurna",
          "es_extra": true, "cantidad_horas": 2.0, "valor_hora_base": 5416.67,
          "porcentaje_recargo": 25.00, "paga_hora_completa": true,
          "valor_calculado": 13541.68, "observacion": "Cierre de lote"
        }
      ],
      "detalle_ausencias": [
        {
          "id": 90, "tipo": "INCAPACIDAD_EPS", "motivo_nombre": "Incapacidad EPS - General",
          "fecha_inicio": "2026-02-10", "fecha_fin": "2026-02-12",
          "dias_calendario": 3, "es_remunerada": true, "porcentaje_pago": 66.67,
          "afecta": "INCAPACIDAD"
        }
      ],
      "dias_productivos": 12,
      "dias_descanso_pagados": 2,
      "dias_descanso_trabajados": 1,
      "dias_descanso_perdidos": 0,
      "total_dominicales": 80000.00,
      "total_festivos": 0.00,
      "total_descanso_perdido": 0.00,
      "total_recargo_dominical": 64000.00,
      "dias_vacaciones": 0,
      "detalle_vacaciones": [],
      "total_vacaciones": 0.00,
      "total_vacaciones_compensadas": 0.00,
      "detalle_descansos": [
        {
          "fecha": "2026-05-10", "tipo": "DOMINICAL",
          "coincide_domingo": false, "trabajado": true,
          "valor_dia_base": 80000.00, "origen_promedio": "SEMANA",
          "ventana_inicio": "2026-05-04", "ventana_fin": "2026-05-09",
          "dias_trabajados_ventana": 6, "dias_laborables_ventana": 6,
          "dias_falta_injustificada": 0, "resultado": "PAGADO", "motivo": null,
          "valor_descanso": 80000.00,
          "porcentaje_recargo": 80.00, "valor_recargo": 64000.00,
          "origen_recargo": "AUTOMATICO", "observacion": null
        }
      ]
    },
    "resumen_trabajo": { "cosecha": { ... }, "poda": { ... }, ... }
  }
}
```

`resumen_trabajo` solo viene poblado para empleados VARIABLE (es null para FIJO).

**`deducciones[].porcentaje` y `deducciones[].base` son nulos** en toda deducción que el motor no calculó por porcentaje: las voluntarias y cuotas de préstamo que el liquidador agrega a mano (`es_manual: true`) y **todas** las de una nómina importada (§16). Solo SALUD, PENSIÓN y FSP calculadas por el motor los traen. El front debe omitir el paréntesis cuando lleguen `null` en vez de imprimir "null% sobre $0"; el PDF del backend ya lo hace (imprime solo el nombre, y el porcentaje entre paréntesis cuando existe).

🆕 **`deducciones[].prestamo_id`, `prestamo_cuota_id` y `saldar` (2026-11-19).** Qué deducción descontó un préstamo, para que el editor de re-liquidación reconstruya la fila ([ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md §3.2](./ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md)): `{ "codigo": "DCTO_ADELANTO", "observacion": "Cuota 4/10 - Préstamo personal", "valor": 150000, "es_manual": true, "prestamo_id": 7, "prestamo_cuota_id": 42, "saldar": false }` descontó **una** cuota; `"prestamo_cuota_id": null, "saldar": true` descontó **todo el saldo** (dos o más cuotas bajo ese concepto); `null / null / false` en SALUD, PENSIÓN, un adelanto suelto o cualquier deducción sin préstamo. El enlace vive en `prestamo_cuotas.nomina_empleado_concepto_id`, no en el concepto. Las bonificaciones no traen estas llaves.

🆕 **`concepto_id` en bonificaciones y deducciones; `es_generica` y `etiqueta` en bonificaciones (2026-12-14).** Cada fila de `bonificaciones[]` y `deducciones[]` trae el `concepto_id` con el que se guardó, para que el editor de re-liquidación la reconstruya sin buscar por `codigo`. Las bonificaciones traen además:

```json
"bonificaciones": [
  { "concepto_id": 21, "codigo": "BON_PRODUCTIVIDAD", "nombre": "Bonificación por productividad", "observacion": "Meta de mayo",
    "porcentaje": null, "base": null, "valor": 200000, "es_manual": true,
    "es_generica": false, "etiqueta": "Bonificación por productividad — Meta de mayo" },
  { "concepto_id": 19, "codigo": "AUX_ALIMENTACION", "nombre": "Auxilio de alimentación", "observacion": null,
    "porcentaje": null, "base": null, "valor": 90000, "es_manual": true,
    "es_generica": false, "etiqueta": "Auxilio de alimentación" },
  { "concepto_id": 23, "codigo": "BONIFICACION", "nombre": "Bonificación (genérica)", "observacion": "Bono de cosecha",
    "porcentaje": null, "base": null, "valor": 50000, "es_manual": true,
    "es_generica": true, "etiqueta": "Bono de cosecha" }
]
```

- `es_generica`: `true` si quedó bajo el concepto genérico `BONIFICACION` (texto libre); `false` si el liquidador eligió un concepto del catálogo.
- `etiqueta`: el texto listo para mostrar, el mismo que imprime el PDF. Genérica → lo que escribió el liquidador (el nombre del concepto solo si no escribió nada). Del catálogo → nombre del concepto y, si hay detalle, `" — detalle"`. El front debe pintar `etiqueta` en vez de armar el texto con `nombre` y `observacion`.

🆕 **`dias_auxilio_transporte`** (PR-N6): la base sobre la que se prorrateó `subsidio_transporte`, leída de la columna `nomina_empleado.dias_auxilio` congelada al liquidar (no se recalcula). Igual a `dias_trabajados` salvo que hubiera ausencias remuneradas que conservan el auxilio (§9.3). `null` = fila liquidada antes de PR-N6 (allí la base fue `dias_trabajados`), y se distingue de `0` (sin auxilio).

🆕 **Nómina histórica importada (PR-P1, §16).** `nomina.origen` (`MANUAL` | `IMPORTACION`) y `nomina.historico` (bool) dicen si la nómina entró por archivo. En una importada `resumen_trabajo` es **`null` también para VARIABLE** (no hubo planillas ni viajes detrás), `detalle_descansos`, `detalle_horas_extra` y `detalle_ausencias` llegan vacíos, los conceptos vienen con `porcentaje` y `base` en `null` y `es_manual: true`, y `liquidacion.cosecha_historica` trae cómo se liquidó la cosecha según el archivo: `{ "gajos": 1000.0, "promedio_kg_gajo": 14.8, "kg": 14800.0 }` (`null` en nóminas del sistema o si el archivo no lo trajo). El PDF imprime la línea "Cosecha: 1.000 gajos × 14,8000 kg/gajo = 14.800,00 kg" bajo los devengados. La pantalla debería ocultar Liquidar, Cerrar y Validar cosecha en una importada y mostrar "Eliminar importación" a quien tenga `nomina.importar` (§2.5).

**`detalle_descansos`** se lee de `nomina_empleado_descanso` — **no se recalcula**. El desprendible debe mostrar lo que se pagó, aunque las planillas de la ventana de referencia hayan cambiado después de liquidar. Llega vacío `[]` si el rango no tenía domingos ni festivos, o si el tenant tiene `liquida_dominicales = false`.

**`detalle_horas_extra` y `detalle_ausencias` en el desprendible:** mismo contrato de campos que en el preview (§5.1), pero la fuente es la BD (registros con `nomina_id` ya seteado porque la nómina está CERRADA). El campo `dias_calendario` en ausencias es el del modelo (días totales de la ausencia), no los días en rango. Ambos arrays llegan vacíos `[]` si el empleado no tuvo horas extras / ausencias en el período. 🆕 **PR-N3:** cada ausencia trae además `parcial` (bool), `hora_inicio` y `hora_fin` (`HH:MM` o `null`); una **parcial** (horario) nunca entró al cálculo —no está en el preview— pero quedó `LIQUIDADA` en esta nómina y se lista con `afecta: "INFORMATIVA"`, `dias_calendario: 0` y sin valor. El PDF la imprime como línea informativa debajo de los devengados. 🆕 **2026-11-10:** una no remunerada de un colaborador **PRODUCCION** llega con `afecta: "SIN_PAGO"` (mismo criterio que el preview, §5.1 y §9.6); solo el FIJO conserva `"DESCUENTO"`. El PDF no imprime ninguna de las dos como fila de valor. 🆕 **2026-11-10:** el desprendible trae además `ausencias_remuneradas_resumen[]` y `etiqueta_ausencias_remuneradas` (§5.1) para que la línea de `total_incapacidades` se llame por lo que contiene; el PDF imprime `PERMISO REMUNERADO (1 DÍA(S))` en vez de `INCAPACIDADES`.

**`liquidacion.fecha_humana`** (2026-10-19): fecha de liquidación en **español fijo** con el día de la semana y el día a dos cifras (`Formato::fechaLarga(conDia: true)`: `"sábado, 17 de octubre de 2026"`), sin depender de `APP_LOCALE` ni del locale de Carbon. Antes se armaba con `translatedFormat` y en producción salía en inglés ("Saturday, 17 October 2026"). `null` solo si la fila no tiene `liquidado_at` (no ocurre: el endpoint exige LIQUIDADO).

### 6.3 Desprendible — PDF

`GET /nomina-empleado/{id}/desprendible/pdf`

Devuelve el PDF binario con `Content-Disposition: attachment; filename="desprendible_{cedula}_{anio}_{mes}_Q{n}.pdf"`. Con `?inline=1` responde `inline` (botón "Imprimir"). Generado con DomPDF a partir del template `resources/views/desprendible/nomina.blade.php` sobre el **layout común con el membrete y el logo de la empresa** (PR-D3 de [PLAN_DESPRENDIBLES_UNIFICADOS.md](./PLAN_DESPRENDIBLES_UNIFICADOS.md), guía en [PDF_DESPRENDIBLES.md](./PDF_DESPRENDIBLES.md)): la cabecera lleva la razón social de la empresa y el predio del colaborador pasa al cuerpo como campo "Predio".

El PDF incluye, en orden:
1. Banda con el nombre y la cédula del colaborador y, a la derecha, **solo la fecha de liquidación** (`fecha_humana`, en español; sin la palabra "Liquidado" — usuario, 2026-10-19); debajo, PERÍODO, PREDIO, BASE (FIJO/VARIABLE) y DÍAS CANCELADOS.
2. Para VARIABLE: tablas agrupadas de Cosecha, Plateo, Poda, Fertilización, Sanidad, Otros, Finca.
3. Sección **Devengado**:
   - FIJO: `SUELDO BÁSICO` (salario_base mensual).
   - VARIABLE: `BASE JORNALES (DESTAJO)` y/o `BASE COSECHA` — se imprimen solo las líneas con total > 0.
   - Luego: horas extras, recargos, **`DOMINICALES (n)`**, **`FESTIVOS`**, **`RECARGO DOMINICAL/FESTIVO (n)`**, incapacidades, bonificaciones (si aplican; solo las líneas con total > 0).
   - **`VACACIONES (n DÍA(S)) — VAC-n`** cuando `dias_vacaciones > 0`: en una vacación `DIRECTO` es una línea **informativa sin valor**, con la leyenda "pagadas por liquidaciones" en la columna del monto (no es un devengado —esos días los pagó el módulo de Liquidaciones con su propio comprobante— pero sin ella el trabajador no puede explicarse por qué su quincena trae menos días). **PR-L15:** un tramo que **esta nómina paga** (`pagada_aqui`, `modo_pago = NOMINA`) sale **con valor** (`valor_tramo`; `n` = días remunerados del tramo), y si el período mezcla tramos pagados y neutralizados salen las dos líneas; en la nómina del inicio se imprime además **`COMPENSACIÓN VACACIONES EN DINERO (7,5 DÍA(S)) — VAC-n`** con `valor_dinero`.
   - `TOTAL BRUTO` = total_devengado + total_bonificaciones (+ `total_vacaciones_compensadas`, PR-L15).
   - **`SUBSIDIO TRANSPORTE (n DÍA(S))`** (si > 0) por debajo del total bruto; `n` = `dias_auxilio_transporte` (PR-N6), que puede superar los "días cancelados" cuando un permiso remunerado, calamidad o luto conserva el auxilio. En filas anteriores a PR-N6 (sin el dato) la línea sale sin paréntesis, como antes.
   - **Nota al pie** cuando `dias_descanso_perdidos > 0`, citando el art. 173 num. 1. **No es una fila de devengado ni de deducción**: el dominical perdido no es dinero que se resta, es dinero que nunca se causó — ponerlo entre los devengados en negativo sería contablemente falso e invitaría a sumarlo dos veces. Aplica a las dos modalidades, y en **FIJO es donde más falta hace**: ahí no hay ninguna línea `DOMINICALES` que explique el faltante.
4. Sección **Deducciones** (salud, pensión, FSP si aplica, deducciones voluntarias manuales).
5. **TOTAL NETO** destacado.
6. Líneas de firma (Recibido / Huella).

### 6.4 Desprendible — WhatsApp (URL firmada)

`POST /nomina-empleado/{id}/desprendible/whatsapp`

```json
{
  "message": "URL del desprendible generada. Abre wa.me con el texto que contenga la URL.",
  "data": {
    "url": "https://app.example.com/api/v1/public/desprendibles/nomina/45.pdf?expires=1747836000&signature=abc123",
    "filename": "desprendible_1098765432_2026_05_Q1.pdf",
    "expires_at": "2026-05-13T11:32:10+00:00"
  }
}
```

Devuelve **solo la URL firmada** (válida 7 días) a la ruta pública `GET v1/public/desprendibles/nomina/{id}.pdf` (middleware `signed` + `throttle:30,1`, **sin `Authorization` ni `X-Tenant-Id`**), que genera el PDF al vuelo y lo sirve inline. El front abre `https://wa.me/?text=` + `encodeURIComponent(url)` y el usuario elige el contacto; el backend no maneja teléfono ni texto (decisión del 2026-09-26, D7 de [PLAN_DESPRENDIBLES_UNIFICADOS.md](./PLAN_DESPRENDIBLES_UNIFICADOS.md)). **No se guarda ningún archivo en disco.**

Errores del enlace: firma alterada o vencida → 403 `ENLACE_INVALIDO_O_VENCIDO`; colaborador que ya no está `LIQUIDADO` (o fila borrada) → 403 `DOCUMENTO_NO_DISPONIBLE`. Quien tenga el enlace durante su vigencia puede abrirlo (mismo criterio que el comprobante de la liquidación final, §11.11 de API_LIQUIDACIONES).

> **Historia (PR-L10, cerrada el 2026-09-26 en PR-D3).** Hasta esa fecha el endpoint respondía 500 (firmaba la ruta autenticada `nomina.desprendible.descarga` con un nombre de parámetro equivocado) y antes de fallar escribía el PDF, con nombre predecible, en `storage/app/public/tenants/{tenant}/desprendibles/`. Esos archivos se limpian con `php artisan desprendibles:limpiar-archivos --force` (sin `--force` solo lista).

> **No es integración real con WhatsApp Business API.** Si algún día se automatiza el envío, el contrato añadirá `provider`.

### 6.5 🆕 Operarios de contratista: no hay desprendible (2026-12-14)

La fila de un operario (`operario_id !== null`) **no tiene desprendible**: no hay contrato laboral ni deducciones, y lo liquidado se le paga al contratista en su acta (§7). Los cuatro endpoints que parten de la fila responden lo mismo, esté LIQUIDADA o PENDIENTE:

| Endpoint | Antes | Ahora |
|---|---|---|
| `GET /nomina-empleado/{id}/desprendible` (§6.2) | 500 | 409 |
| `GET /nomina-empleado/{id}/desprendible/pdf` (§6.3) | 500 | 409 |
| `POST /nomina-empleado/{id}/desprendible/whatsapp` (§6.4) | 200 con una URL que luego daba 500 | 409 (no se genera URL) |
| `GET /nomina-empleado/{id}/resumen-trabajo` (§5.2) | 500 | 409 |

```jsonc
// 409
{
  "message": "Esta fila es de un operario de contratista: no tiene desprendible de pago. Su liquidación está en el acta del contratista.",
  "code": "DESPRENDIBLE_NO_APLICA_OPERARIO",
  "nomina_empleado_id": 46,
  "nomina_id": 12,
  "tercero_id": 2,
  "operario_id": 3,
  "enlaces": {
    "acta": "nominas/12/terceros/2",                               // §7.2
    "acta_pdf": "nominas/12/terceros/2/acta/pdf",                  // §7.8
    "detalle_operario": "nominas/12/terceros/2/operarios/3/detalle" // §7.4
  }
}
```

`enlaces` son rutas relativas a `/api/v1/tenant/`, como en el resto de la API. Con `nomina_id` y `tercero_id` el front arma su propia ruta a la pantalla del acta. Un enlace público firmado que apunte a la fila de un operario responde 403 `DOCUMENTO_NO_DISPONIBLE`. Guía para el front: [ENTREGA_FRONT_NOMINA_OPERARIO_Y_ACTA_PAGADA.md](./ENTREGA_FRONT_NOMINA_OPERARIO_Y_ACTA_PAGADA.md).

---

## 7. Acta de Tercero (Liquidación de Contratistas)

Vista y flujo dedicados a pagar a las empresas contratistas cuyos operarios trabajaron en el período. El acta agrega **por contratista** los jornales y cosechas de sus operarios y persiste en:

- `nomina_tercero` — cabecera con totales y estado de pago
- `nomina_tercero_operario` — una línea por operario con `total_jornales`, `total_cosecha`, `subtotal`, `labores_realizadas` (JSON)
- `nomina_tercero_descuento` — N descuentos aplicados al acta completa del contratista (no por operario individual)

Las filas se pre-hidratan al agregar operarios en el paso 4 del wizard (ver §3.4) con totales en 0 — el usuario luego llega a la pantalla "Liquidación de Terceros" y ejecuta `POST /liquidar` para calcular los totales reales.

> **Acta calculada (2026-10-24).** Hasta que no se ejecute `POST /liquidar`, el acta tiene `calculada: false` y `calculada_at: null`, y sus totales en 0 **no son reales**. En ese estado se puede consultar (§7.2) y recibir descuentos (§7.5), pero **`registrar-pago` y el PDF responden `409 ACTA_NO_CALCULADA`**. Antes el backend aceptaba el pago y emitía un comprobante en $0 (nómina 86 en producción: pago registrado trece segundos después de agregar al operario). El desglose en vivo de §7.4 no sustituye al acta: la pantalla debe mostrar `total_a_transferir` del acta y, si `calculada` es `false`, ofrecer "Liquidar" en vez de "Registrar pago" o "Generar comprobante".

> 🆕 **La cosecha del operario salía en $0 (2026-11-11).** Un acta liquidada desde su pantalla pagaba los jornales y dejaba la cosecha en cero, y así se imprimía (AGROSERVICIOS VIDASINAI, tenant 5, nóminas 96 y 97 de marzo 2026, con 1.277.816,90 y 2.221.346,25 de cosecha en el desglose en vivo). El acta cargaba al operario sin `tenant_id` y el cálculo buscaba promedio y precio con `tenant_id IS NULL`; además solo miraba el precio del tenant, no el pactado con el contratista. Corregido: tenant y contratista salen de la fila de nómina, el precio sigue `tercero_precios_cosecha → precio_cosecha → snapshot de la planilla`, el desglose de §7.4 usa la misma cadena que el acta, los días cuentan jornal **o** cosecha, y **`POST /liquidar` reliquida a cada operario** (no solo a los PENDIENTES), que es la forma de refrescar un acta vieja. Ver PLAN_NOMINA_TERCEROS "Ajuste 2026-11-11".

**Vista solo-lectura:** las líneas por operario NO son editables directamente. El usuario puede agregar/eliminar descuentos al acta del contratista (§7.5 y §7.6) y expandir el acordeón para ver el desglose de labores (§7.4).

**Fórmula (PR-4.3):**
```
subtotal_operario     = total_jornales + total_cosecha   ← sin descuentos a nivel operario
total_bruto           = SUM(subtotal_operario)
total_a_transferir    = total_bruto − SUM(descuentos_tercero.valor)
```

### 7.1 Resumen agrupado — `GET /nominas/{id}/terceros-actas`

Devuelve una fila por cada `nomina_tercero` de la nómina con totales y estado. Requiere `nomina.ver`.

**Response 200:**
```jsonc
{
  "data": [
    {
      "id": 42,
      "tercero_id": 1,
      "tercero_nombre": "Servicios Agro S.A.S",
      "total_dias": 12,
      "total_jornales": 720000.00,
      "total_cosecha": 155000.00,
      "total_bruto": 875000.00,
      "total_a_transferir": 875000.00,
      "calculada": true,
      "calculada_at": "2026-07-16 09:12",
      "estado_pago": "PENDIENTE",
      "orden_pago_numero": null,
      "metodo_pago": null,
      "pagado_at": null,
      "monto_pagado": null,            // 🆕 lo que se giró al registrar el pago
      "diferencia_con_pagado": null    // 🆕 total_a_transferir − monto_pagado
    }
  ],
  "resumen": {
    "total_a_transferir_global": 875000.00,
    "pendiente": 875000.00,
    "pagado": 0.00,
    "contratistas": 1,
    "sin_calcular": 0
  }
}
```

> **Nota de ruta:** este endpoint es `/terceros-actas` (no `/terceros`) porque `POST /nominas/{id}/terceros` (§3.4) sirve para AGREGAR operarios al paso 4 del wizard. Separarlos evita colisión de rutas y clarifica la semántica.

> 🆕 **`calculada` / `calculada_at` / `resumen.sin_calcular` (2026-10-24).** `calculada: false` = la fila es la pre-hidratada del paso 4 y nadie ha ejecutado `POST /liquidar`: sus totales en 0 no son reales, y pagar o imprimir responde `409 ACTA_NO_CALCULADA`. `resumen.sin_calcular` cuenta esas filas para el semáforo de la pantalla.

> 🆕 **`monto_pagado` / `diferencia_con_pagado` (2026-12-14).** `monto_pagado` es el `total_a_transferir` que tenía el acta cuando se registró el pago; nada lo cambia después. `diferencia_con_pagado = total_a_transferir − monto_pagado`: distinto de 0 significa que el acta **se reliquidó después de pagada** (positivo = falta girar; negativo = se giró de más). Ambos son `null` en un acta PENDIENTE y en las que se pagaron antes de esta fecha (no se guardó cuánto se giró). Los agregados de `resumen` siguen sumando `total_a_transferir`.

### 7.2 Detalle del acta — `GET /nominas/{id}/terceros/{tercero}`

Devuelve el acta completa: datos del contratista (incluyendo bancarios si aplica), datos de la nómina, totales del acta y las líneas por operario. Requiere `nomina.ver`.

**Response 200:**
```jsonc
{
  "data": {
    "tercero": {
      "id": 1, "tipo_persona": "JURIDICA",
      "nombre": "Servicios Agro S.A.S",
      "nit": "900123456", "cedula": null,
      "representante": "Juan Pérez",
      "telefono": "3001234567", "email": "contacto@serviciosagro.co",
      "banco": "Bancolombia", "tipo_cuenta": "AHORROS",
      "numero_cuenta": "12345678901", "titular_cuenta": "Servicios Agro S.A.S"
    },
    "nomina": {
      "id": 12, "periodo_label": "Julio 2026 – Primera quincena",
      "mes": 7, "anio": 2026, "quincena": 1,
      "fecha_inicio": "2026-07-01", "fecha_fin": "2026-07-15",
      "estado": "BORRADOR"
    },
    "acta": {
      "id": 42,
      "total_dias": 12,
      "total_jornales": 720000.00,
      "total_cosecha": 155000.00,
      "total_bruto": 875000.00,
      "total_descuentos": 50000.00,
      "total_a_transferir": 825000.00,
      "calculada": true,
      "calculada_at": "2026-07-16 09:12",
      "descuentos": [
        {
          "id": 88,
          "concepto_id": 17,
          "concepto_codigo": "DCTO_ADELANTO",
          "concepto_nombre": "Descuento Adelantos / Préstamo",
          "valor": 50000.00,
          "observacion": "Herramienta extraviada"
        }
      ],
      "estado_pago": "PENDIENTE",
      "orden_pago_numero": null,
      "metodo_pago": null,
      "referencia_pago": null,
      "pagado_at": null,
      "pagado_por": null,
      "monto_pagado": null,            // 🆕 ver §7.1
      "diferencia_con_pagado": null,   // 🆕 ver §7.1
      "observacion": null
    },
    "operarios": [
      {
        "id": 501,
        "operario_id": 3,
        "nombre_completo": "Andrés Morales Ruiz",
        "cedula": "1023456789",
        "cargo": "Cosechero",
        "labores_realizadas": ["Cosecha", "Plateo"],
        "total_jornales": 360000.00,
        "total_cosecha": 48690.00,
        "subtotal": 408690.00,
        "observacion": null
      }
    ]
  }
}
```

Errores:
- `404 ACTA_NO_CALCULADA` — **solo si la fila de `nomina_tercero` no existe** (nóminas anteriores a PR-3.5). Desde PR-3.5 la fila siempre existe: un acta sin liquidar responde **200 con `acta.calculada: false`** y totales en 0, para que la pantalla pueda listar los operarios y registrar descuentos antes de liquidar (§7.3). No pintar esos ceros como un total real.
- `404 TERCERO_SIN_OPERARIOS_EN_NOMINA` — el tercero no está en la nómina.

### 7.3 Liquidar acta — `POST /nominas/{id}/terceros/{tercero}/liquidar`

Calcula y persiste el acta. Body vacío (`{}` o sin body). Requiere `nomina.liquidar`.

Comportamiento (`LiquidarTerceroService::liquidar()`):
- Lee las filas `nomina_empleado` con `tercero_id={tercero}` en la nómina y 🆕 **reliquida a cada operario desde las planillas** (2026-11-11; antes solo auto-liquidaba los PENDIENTES y una fila ya LIQUIDADA arrastraba su cosecha vieja). Un operario LIQUIDADO conserva sus `dias_trabajados` (override del admin); jornales y cosecha se recalculan siempre.
- Para cada operario, toma `total_jornales` y `total_cosecha` de la fila `nomina_empleado` recién calculada. La cosecha es `(gajos/N) × promedio × precio` con el promedio de §4.1 (override de Validar Cosecha → AVG de las mediciones del rango → última medición anterior → baseline del año) y el **precio del contratista** (`tercero_precios_cosecha`, el que aplicó la planilla) antes que el del tenant; los días cuentan fechas con jornal **o** cosecha.
- Preserva los descuentos existentes en `nomina_tercero_descuento` al recalcular (son del acta, no del operario).
- `subtotal_operario = total_jornales + total_cosecha` (sin descuentos individuales).
- `total_bruto = SUM(subtotales_operarios)`.
- `total_a_transferir = total_bruto − SUM(descuentos_tercero.valor)`.
- Escanea `jornales` del operario en el rango y snapshotea etiquetas distintas de labores en `labores_realizadas`.
- Hace `updateOrCreate` con `UNIQUE(nomina_id, tercero_id)` / `UNIQUE(nomina_tercero_id, operario_id)` → idempotente.
- **Marca `calculada_at`** (2026-10-24), aunque todo dé cero: un contratista sin trabajo en el período queda calculado y no bloquea el cierre. Es el único paso que habilita `registrar-pago` y el PDF.
- **Preserva** `observacion` de la línea y `estado_pago` + datos de pago de la cabecera si ya existían, incluido **`monto_pagado`** (🆕 2026-12-14).
- 🆕 **Acta ya PAGADA (2026-12-14):** se recalcula igual (decisión vigente, §7.9), pero si el total nuevo no es `monto_pagado` la respuesta trae la advertencia no bloqueante **`ACTA_PAGADA_TOTAL_DIFIERE`** y `acta.diferencia_con_pagado` queda distinto de 0. El PDF del acta muestra entonces "Valor pagado" y "Saldo por pagar" o "Pagado de más".
- **Intenta el cierre automático** (§6.1) después de guardar el acta: la respuesta 200 trae `cierre_automatico` con el mismo contrato de §5.3. Si el acta era lo último pendiente, la nómina queda CERRADA y **ya no admite descuentos** (§7.5): regístrelos antes de liquidar el acta.

**Response 200** — el acta completa recién calculada, **mismo shape que `GET /nominas/{id}/terceros/{tercero}` (§7.2)**, más `advertencias[]` (🆕, siempre presente; `[]` si no hay nada que avisar) y `cierre_automatico`. La pantalla se pinta con este `data`; **no hace falta volver a llamar al GET**:

```jsonc
{
  "message": "Acta del tercero liquidada correctamente",
  "data": {
    "tenant": { "...": "..." },
    "tercero": { "id": 8, "nombre": "Agroservicios SAS", "...": "..." },
    "nomina": { "id": 90, "estado": "CERRADA", "...": "..." },      // estado DESPUÉS del cierre automático
    "acta": {
      "id": 78, "numero_comprobante": "COMP-12",
      "total_dias": 5, "total_jornales": 6080000.00, "total_cosecha": 0.00,
      "total_bruto": 6080000.00, "total_descuentos": 0.00, "total_a_transferir": 6080000.00,
      "calculada": true, "calculada_at": "2026-10-24 16:40",
      "descuentos": [], "estado_pago": "PENDIENTE", "...": "..."
    },
    "operarios": [
      { "id": 78, "operario_id": 8, "nombre_completo": "Wilson Delgado",
        "labores_realizadas": ["Poda"], "total_jornales": 6080000.00, "total_cosecha": 0.00, "subtotal": 6080000.00, "observacion": null }
    ]
  },
  "advertencias": [],
  "cierre_automatico": { "intentado": true, "cerrada": true, "estado": "CERRADA", "pendientes": 0, "code": null, "message": null, "vacaciones_pagadas": [], "advertencia": null }
}
```

**`acta.numero_comprobante` (2026-12-19).** `COMP-{n}`: `n` es el consecutivo de la empresa (`nomina_tercero.consecutivo`, migración `2026_12_19_000003`). Antes era `COMP-N{nomina_id}-ET{acta_id}`, dos ids globales entre empresas. El acta recibe el número cuando nace (al hidratarse o al liquidarse por primera vez) y lo conserva al reliquidarse; las existentes se renumeraron por empresa en orden de creación. El pie del PDF dice "Nómina {período} · Comprobante COMP-{n}" (antes "Nómina #{id}"). Para enlazar se siguen usando los ids de la ruta.

`advertencias[]` cuando se reliquida un acta PAGADA y el total cambió:

```jsonc
"advertencias": [
  {
    "code": "ACTA_PAGADA_TOTAL_DIFIERE",
    "mensaje": "El acta ya está PAGADA por $3.661.300,00, pero su total ahora es $3.851.300,00: faltan $190.000,00 por girar al contratista.",
    "monto_pagado": 3661300.00,
    "total_a_transferir": 3851300.00,
    "diferencia": 190000.00          // negativa = se giró de más
  }
]
```

Secuencia recomendada para la pantalla "Liquidar — {contratista}":
1. Al entrar: `GET /terceros/{tercero}`. Con `acta.calculada: false` mostrar "Sin liquidar" (y, si se quiere, el estimado de §7.4 como referencia), nunca los ceros como total.
2. Botón "Liquidar": `POST /liquidar` → pintar `data` tal cual (acta, operarios, `calculada: true`). Si `cierre_automatico.cerrada` es `true`, refrescar también el estado de la nómina en la cabecera: ya no admite descuentos.
3. "Registrar pago" (§7.7) y "Agregar descuento" (§7.5) también devuelven el acta completa en `data`: mismo criterio, se pinta la respuesta.
4. Al volver al listado, recargar `GET /terceros-actas` (§7.1) o actualizar en memoria `total_a_transferir`, `calculada` y `estado_pago` de esa fila.

Errores:
- `409 NOMINA_CERRADA`
- `422 TERCERO_SIN_OPERARIOS_EN_NOMINA`

### 7.4 Desglose de labores — `GET /nominas/{id}/terceros/{tercero}/operarios/{op}/detalle`

Endpoint de solo-lectura. Devuelve el desglose de lo que hizo el operario durante el período, organizado por cosecha y jornales. Lo usa el frontend para mostrar el acordeón de detalle al expandir la fila de un operario. Requiere `nomina.ver`.

**Response 200:**
```jsonc
{
  "data": {
    "cosecha": [
      {
        "lote_id": 1, "lote": "PISCINAS",
        "sublote_id": 2, "sublote": "PS-01",
        "gajos": 36,
        "promedio_kg_gajo": 14.5,
        "peso_kg": 522.0,
        "precio_unit_kg": 45.0,
        "total": 23490.0
      }
    ],
    "jornales": [
      {
        "labor_id": 5, "labor_nombre": "Poda", "categoria": "PALMA",
        "tipo_pago": "POR_PALMA",
        "lote": "PISCINAS", "sublote": "PS-01",
        "unidades": 850, "unidad": "palmas",
        "precio_unit": 1900.0, "total": 1615000.0
      },
      {
        "labor_id": 8, "labor_nombre": "Pintura instalaciones", "categoria": "FINCA",
        "tipo_pago": "JORNAL_FIJO",
        "lote": null, "sublote": null,
        "unidades": 1, "unidad": "jornal",
        "precio_unit": 150000.0, "total": 150000.0
      }
    ]
  }
}
```

`gajos` es la porción **exacta** del operario: `gajos_efectivos / N` con hasta 4 decimales (315 gajos entre 2 → `157.5`). No asumir entero. `peso_kg = round(gajos × promedio_kg_gajo, 2)` y `total = round(peso_kg × precio_unit_kg, 2)`.

> 🆕 **Misma cadena que el acta (2026-11-11).** `promedio_kg_gajo` y `precio_unit_kg` se resuelven igual que en `POST /liquidar`: promedio = override de la nómina → AVG de las mediciones del rango → última medición anterior → baseline del año → snapshot del registro; precio = pactado con el contratista → del tenant → snapshot del registro. Antes el acordeón prefería los snapshots de la planilla y podía no sumar el `subtotal` del acta. Si el acta sigue sin liquidar (`calculada: false`), este desglose es el estimado que la pantalla puede mostrar como referencia; en cuanto se liquide, `operarios[].total_cosecha` del acta coincide con la suma de `cosecha[].total` de aquí.

Errores:
- `422 OPERARIO_NO_PERTENECE_A_TERCERO`
- `404 ACTA_NO_CALCULADA` — solo si la fila de `nomina_tercero` no existe. El desglose en vivo **no exige acta calculada**: por eso la pantalla ve cifras correctas aunque el acta siga en ceros; no son lo mismo (§7.9).

### 7.5 Agregar descuento — `POST /nominas/{id}/terceros/{tercero}/descuentos`

Agrega un descuento con concepto identificado al acta del contratista. Recalcula `total_a_transferir = total_bruto − SUM(descuentos.valor)`. Requiere `nomina.liquidar`.

**Request:**
```jsonc
{
  "concepto_id": 17,
  "valor": 50000.00,
  "observacion": "Herramienta extraviada"  // opcional
}
```

Reglas del request (`AgregarDescuentoTerceroRequest`):
- `concepto_id`: debe existir en el catálogo del tenant con `tipo=DEDUCCION_VOLUNTARIA` y `activo=true` → usa `GET /nomina-conceptos/select?tipo=DEDUCCION_VOLUNTARIA` para el dropdown.
- `valor`: `> 0`. No hay límite relativo al total bruto — `total_a_transferir` puede quedar negativo.
- Un acta puede tener **N descuentos** del mismo o distinto concepto.

**Response 201:** acta completa (mismo shape que `GET /nominas/{id}/terceros/{tercero}`).

Errores:
- `409 NOMINA_CERRADA`
- 🆕 `409 ACTA_TERCERO_YA_PAGADA` — el acta ya está PAGADA (2026-12-14). Un descuento cambiaría lo que se le debe al contratista después de girarle. No hay forma de agregarlo por API una vez pagada: regístrelo **antes** de registrar el pago.
- `422 DESCUENTO_CONCEPTO_INVALIDO` — concepto no existe, no es `DEDUCCION_VOLUNTARIA` o está inactivo.
- `404 ACTA_NO_CALCULADA` — solo si la fila no existe; un acta sin calcular **sí** admite descuentos (§7.3 recomienda registrarlos antes de liquidar).

### 7.6 Eliminar descuento — `DELETE /nominas/{id}/terceros/{tercero}/descuentos/{descuento}`

Elimina un descuento del acta del contratista. Recalcula `total_a_transferir`. Requiere `nomina.liquidar`.

Sin body. `{descuento}` es el `id` de la fila en `nomina_tercero_descuento`.

**Response 200:** acta completa actualizada.

Errores:
- `409 NOMINA_CERRADA`
- 🆕 `409 ACTA_TERCERO_YA_PAGADA` — el acta ya está PAGADA (2026-12-14); el descuento no se elimina.
- `404 DESCUENTO_NO_ENCONTRADO` — el descuento no existe o no pertenece a esta acta.
- `404 ACTA_NO_CALCULADA` — solo si la fila no existe; un acta sin calcular **sí** admite descuentos (§7.3 recomienda registrarlos antes de liquidar).

### 7.7 Registrar pago — `POST /nominas/{id}/terceros/{tercero}/registrar-pago`

Marca el acta como `PAGADO` y persiste los datos del giro. Requiere permiso **`nomina.pagar-tercero`** (nuevo en PR-4) y **acta calculada** (`calculada: true`, es decir, `POST /liquidar` ejecutado; 2026-10-24).

**Request (todos los campos son opcionales — body vacío `{}` es válido):**
```jsonc
{
  "metodo_pago": "TRANSFERENCIA",       // opcional: TRANSFERENCIA | EFECTIVO | CHEQUE; null si omitido
  "referencia_pago": "TX20260731-0042", // opcional
  "orden_pago_numero": "OP-2026-155",   // opcional
  "pagado_at": "2026-07-31T14:30:00Z",  // opcional, default = now()
  "observacion": "Transferencia confirmada por banco"
}
```

**Excepción documentada — cierre inmutable:** este endpoint sigue habilitado incluso cuando `nomina.estado=CERRADA`. Es la única mutación permitida sobre una nómina cerrada. Motivo: el usuario cierra el período contablemente antes de coordinar la transferencia bancaria; el pago se registra en cuanto el tesorero confirme.

🆕 **`monto_pagado` (2026-12-14):** al registrar el pago el acta guarda en `acta.monto_pagado` el `total_a_transferir` de ese momento. No se envía en el body. Dos registros simultáneos del mismo pago ya no se pisan: el segundo recibe `409 ACTA_TERCERO_YA_PAGADA`. Un body vacío `{}` funciona (antes respondía 500 al faltar `metodo_pago`).

**Sin validación de datos bancarios:** el endpoint NUNCA revisa los datos bancarios del tercero. Cualquier combinación de body es aceptada — incluido `metodo_pago=TRANSFERENCIA` con el tercero sin bancarios cargados. La responsabilidad de confirmar que la transferencia sea viable queda en el operador que registra el pago.

Errores adicionales:
- `409 ACTA_TERCERO_YA_PAGADA` — el acta ya está en `PAGADO`.
- `409 ACTA_NO_CALCULADA` — el acta nunca pasó por `POST /liquidar` (`calculada: false`). Hasta el 2026-10-24 el backend aceptaba el pago y dejaba PAGADO un acta en $0; ahora exige liquidar primero. Con la nómina abierta basta ejecutar `POST /liquidar` y repetir el pago.
- `403 PERMISSION_DENIED` — falta `nomina.pagar-tercero`.

### 7.8 PDF del acta — `GET /nominas/{id}/terceros/{tercero}/acta/pdf`

PDF descargable con el detalle del acta. Requiere `nomina.ver`. Template: `resources/views/desprendible/acta_tercero.blade.php`. Contiene:

- Cabecera: contratista (nombre + identificación + representante + contacto) y período.
- Tabla de operarios: nombre, cédula, cargo, labores realizadas, **Jornales**, **Cosecha**, **Subtotal**.
- Sección de descuentos al pie del acta (fondo rojo) cuando `acta.descuentos` no está vacío: una fila por descuento con concepto y valor.
- Totales: subtotal bruto, total descuentos (si aplica) y **Total a transferir** destacado.
- 🆕 Si el acta está PAGADA y se reliquidó por otro valor (`diferencia_con_pagado ≠ 0`): líneas **"Valor pagado"** y **"Saldo por pagar"** o **"Pagado de más"** (2026-12-14).
- Líneas de firma "Elaborado por (Finca)" y "Recibido por (Contratista)".

Filename: `acta_tercero_{nit|cedula|id}_{anio}_{mes}[_Q{n}].pdf`.

Errores:
- `409 ACTA_NO_CALCULADA` — el acta nunca pasó por `POST /liquidar`: no hay comprobante que imprimir (antes salía en $0; 2026-10-24).
- `404 ACTA_NO_CALCULADA` / `404 TERCERO_SIN_OPERARIOS_EN_NOMINA` — como en §7.2.

### 7.9 Diagrama de estados

**Acta sin calcular (`calculada: false`), en cualquier estado de la nómina (2026-10-24):** `GET /terceros/{tercero}` ✅ (200 con ceros y `calculada: false`), `GET /operarios/{op}/detalle` ✅, descuentos ✅ (nómina abierta), `POST /registrar-pago` ❌ `409 ACTA_NO_CALCULADA`, `GET /acta/pdf` ❌ `409 ACTA_NO_CALCULADA`, `POST /cerrar` ❌ `NOMINA_TERCERO_NO_LIQUIDADO`. La tabla de abajo describe un acta ya calculada.

```
       ┌── agregar operarios (§3.4) ──▶ PENDIENTE (totales 0)
START ─┘                                     │
                                             │ ─── liquidar (§7.3) ──▶ PENDIENTE (totales calculados)
                                             │                                │
                                             │                                │ ─── registrar-pago (§7.7) ──▶ PAGADO
                                             │                                │
                                             │ ◀── ajustar operario (§7.4) ───┘  (permitido en PENDIENTE)
                                             │
                                        (post-cierre)
                                             │
                                             └── registrar-pago (§7.7) ──▶ PAGADO
                                                 (única excepción a "CERRADA = inmutable")
```

| Acción | PENDIENTE + nómina abierta (BORRADOR / EN_PROGRESO) | PENDIENTE + nómina CERRADA | PAGADO |
|---|---|---|---|
| `POST /liquidar` | ✅ (recalcula; 🆕 reliquida a cada operario) | ❌ `NOMINA_CERRADA` | ✅ si la nómina sigue abierta: recalcula y **conserva PAGADO**, sus datos de giro y `monto_pagado` (así se corrigen las actas pagadas en cero, 2026-10-24 y 2026-11-11); 🆕 avisa con `ACTA_PAGADA_TOTAL_DIFIERE` si el total ya no es el pagado · ❌ `NOMINA_CERRADA` si cerró |
| `GET /operarios/{op}/detalle` (§7.4) | ✅ | ✅ | ✅ |
| `POST /descuentos` (§7.5) | ✅ | ❌ `NOMINA_CERRADA` | ❌ `ACTA_TERCERO_YA_PAGADA` con la nómina abierta (🆕 2026-12-14; antes se aceptaba) · ❌ `NOMINA_CERRADA` si cerró |
| `DELETE /descuentos/{d}` (§7.6) | ✅ | ❌ `NOMINA_CERRADA` | ❌ `ACTA_TERCERO_YA_PAGADA` con la nómina abierta (🆕 2026-12-14; antes se aceptaba) · ❌ `NOMINA_CERRADA` si cerró |
| `POST /registrar-pago` (§7.7) | ✅ | ✅ (excepción) | ❌ `ACTA_TERCERO_YA_PAGADA` |
| `GET /acta/pdf` (§7.8) | ✅ | ✅ | ✅ |
| `DELETE /nominas/{id}/terceros/{tercero}` (§3.5) | ✅ (si operarios PENDIENTES) | ❌ `NOMINA_CERRADA` | ❌ `NOMINA_CERRADA` |

---

## 8. Catálogo de Conceptos

### 8.1 Listar

`GET /nomina-conceptos` — query params: `tipo` (filtrar por APORTE_LEGAL, DEDUCCION_LEGAL, DEDUCCION_VOLUNTARIA, BONIFICACION_FIJA, BONIFICACION_VARIABLE; 🆕 2026-12-14: acepta **varios separados por coma**), `activo` (true/false).

Cada concepto incluye los porcentajes y la vigencia directamente:

```json
{
  "data": [
    {
      "id": 1, "codigo": "SALUD", "nombre": "Salud",
      "tipo": "APORTE_LEGAL", "subtipo": "SALUD",
      "operacion": "RESTA", "calculo": "PORCENTAJE",
      "valor_referencia": "4.0000", "base_calculo": "TOTAL_DEVENGADO",
      "aplica_a": "AMBOS", "es_obligatorio": true, "activo": true,
      "porcentaje_empleado": "4.00", "porcentaje_empresa": "8.50",
      "vigente_desde": "2022-12-31", "vigente_hasta": null,
      "afecta_salario_minimo": false, "tipo_remuneracion": "REMUNERADO"
    }
  ]
}
```

> **Tipo `APORTE_LEGAL`** (nuevo) representa conceptos con aporte de empleado **y** empresa: SALUD, PENSION, ARL. Usa los dos porcentajes. `DEDUCCION_LEGAL` queda reservado para descuentos solo al empleado (FSP, RETEFUENTE, EMBARGO).

### 8.2 Select para el editor de liquidación

`GET /nomina-conceptos/select?tipo=DEDUCCION_VOLUNTARIA&aplica_a=FIJO`

Devuelve solo conceptos `activo=true`, livianos para dropdown (incluye `porcentaje_empleado`/`porcentaje_empresa` para que la UI pueda mostrar el porcentaje aplicable como hint):

```json
{
  "data": [
    { "id": 17, "codigo": "DCTO_ADELANTO", "nombre": "Descuento Adelantos / Préstamo",
      "tipo": "DEDUCCION_VOLUNTARIA", "subtipo": "PRESTAMO", "operacion": "RESTA",
      "calculo": "VALOR_FIJO", "aplica_a": "AMBOS",
      "porcentaje_empleado": null, "porcentaje_empresa": null },
    { "id": 18, "codigo": "AHORRO", "nombre": "Ahorro Voluntario",
      "tipo": "DEDUCCION_VOLUNTARIA", "subtipo": "AHORRO_VOLUNTARIO", "operacion": "RESTA",
      "calculo": "VALOR_FIJO", "aplica_a": "AMBOS",
      "porcentaje_empleado": null, "porcentaje_empresa": null }
  ]
}
```

`aplica_a` filtra por modalidad (FIJO/VARIABLE) e incluye automáticamente los AMBOS.

🆕 **2026-12-14 — bonificaciones en el editor.** `tipo` acepta **varios tipos separados por coma**, y cada concepto trae `valor_referencia`:

`GET /nomina-conceptos/select?tipo=BONIFICACION_FIJA,BONIFICACION_VARIABLE&aplica_a=FIJO`

```json
{
  "data": [
    { "id": 19, "codigo": "AUX_ALIMENTACION", "nombre": "Auxilio de alimentación",
      "tipo": "BONIFICACION_FIJA", "subtipo": "ALIMENTACION", "operacion": "SUMA",
      "calculo": "VALOR_FIJO", "aplica_a": "AMBOS", "valor_referencia": "90000.0000",
      "porcentaje_empleado": null, "porcentaje_empresa": null },
    { "id": 23, "codigo": "BONIFICACION", "nombre": "Bonificación (genérica)",
      "tipo": "BONIFICACION_VARIABLE", "subtipo": "OTRO", "operacion": "SUMA",
      "calculo": "VALOR_FIJO", "aplica_a": "AMBOS", "valor_referencia": "0.0000",
      "porcentaje_empleado": null, "porcentaje_empresa": null }
  ]
}
```

- La lista incluye el genérico `BONIFICACION` cuando existe y está activo. El front lo saca del dropdown y lo ofrece como "Otra bonificación" (texto libre, sin `concepto_id`): así el genérico se sigue creando solo si la finca lo borró.
- `valor_referencia` no lo aplica el backend: es el monto que el editor puede **proponer** al elegir un concepto de `VALOR_FIJO` (el liquidador lo puede cambiar).
- Si la finca no tiene conceptos de bonificación activos además del genérico, la lista llega sin opciones propias y el editor queda como antes: solo texto libre.

### 8.3 CRUD admin

🆕 **2026-12-14 — detalle para el formulario de edición.** `GET /nomina-conceptos/{id}` — requiere `nomina-conceptos.ver` **o** `nomina-conceptos.gestionar` (quien solo gestiona también abre el formulario). Antes la ruta no existía y respondía 405.

```json
{
  "data": {
    "id": 75, "tenant_id": 5, "codigo": "SALUD", "nombre": "Salud",
    "tipo": "APORTE_LEGAL", "subtipo": "SALUD",
    "operacion": "RESTA", "calculo": "PORCENTAJE",
    "valor_referencia": "4.0000", "base_calculo": "TOTAL_DEVENGADO",
    "aplica_a": "AMBOS", "es_obligatorio": true, "activo": true,
    "porcentaje_empleado": "4.00", "porcentaje_empresa": "8.50",
    "vigente_desde": "2022-12-31T05:00:00.000000Z", "vigente_hasta": null,
    "afecta_salario_minimo": false, "tipo_remuneracion": "REMUNERADO",
    "created_at": "2026-06-03T15:20:11.000000Z", "updated_at": "2026-06-03T15:20:11.000000Z",
    "en_uso": true,
    "eliminable": false
  }
}
```

- Trae los mismos campos que cada fila de §8.1, más dos que solo existen aquí:
  - `en_uso`: alguna fila de nómina ya tiene este concepto (es lo que hace responder `CONCEPTO_EN_USO` al `DELETE`).
  - `eliminable`: `false` si está en uso o es obligatorio. Sirve para deshabilitar "Eliminar" sin esperar el 409.
- `vigente_desde` / `vigente_hasta` llegan como fecha-hora ISO, igual que en el listado (el ejemplo de §8.1 las abrevia). Para un `<input type="date">` basta con los primeros 10 caracteres; el `PUT` las acepta como `yyyy-mm-dd` o `dd/mm/yyyy`.
- De lo que devuelve, el `PUT` solo deja cambiar los campos de "Campos editables vía PUT" (abajo): `codigo`, `tipo`, `subtipo`, `operacion` y `calculo` van de solo lectura en el formulario.

| Caso | Respuesta |
|---|---|
| El concepto no existe, es de otra finca o el id no es numérico | 404 |
| Sin `nomina-conceptos.ver` ni `nomina-conceptos.gestionar` | 403 `PERMISSION_DENIED` |

`POST /nomina-conceptos`, `PUT /nomina-conceptos/{id}`, `DELETE /nomina-conceptos/{id}` — requieren `nomina-conceptos.gestionar`. La eliminación se bloquea si el concepto está en uso (`CONCEPTO_EN_USO`) o es obligatorio (`CONCEPTO_OBLIGATORIO`).

**Request (`POST` — ejemplo de un nuevo aporte legal):**
```json
{
  "codigo": "PARAFISCAL",
  "nombre": "Parafiscal SENA/ICBF",
  "tipo": "APORTE_LEGAL",
  "subtipo": "OTRO",
  "operacion": "RESTA",
  "calculo": "PORCENTAJE",
  "base_calculo": "TOTAL_DEVENGADO",
  "aplica_a": "AMBOS",
  "porcentaje_empleado": 0,
  "porcentaje_empresa": 9,
  "vigente_desde": "01/01/2026",
  "vigente_hasta": null,
  "afecta_salario_minimo": false,
  "tipo_remuneracion": "REMUNERADO"
}
```

> `vigente_desde` / `vigente_hasta` aceptan tanto `dd/mm/yyyy` como `yyyy-mm-dd`. El FormRequest normaliza el formato `d/m/Y` a `Y-m-d` en `prepareForValidation()`.

**Reglas condicionales:**
- Si `tipo ∈ {APORTE_LEGAL, DEDUCCION_LEGAL}` **y** `calculo = PORCENTAJE`, entonces `porcentaje_empleado` y `vigente_desde` son requeridos.
- `porcentaje_empleado` y `porcentaje_empresa` aceptan rango 0–100.
- `vigente_hasta` debe ser ≥ `vigente_desde` cuando se envía.

> La validación vive en `StoreNominaConceptoRequest` y `UpdateNominaConceptoRequest` (FormRequests). El `authorize()` valida el permiso `nomina-conceptos.gestionar` — un usuario sin él recibe 403 antes de cualquier consulta.
>
> **Campos editables vía PUT** (los demás son inmutables tras crear): `nombre`, `valor_referencia`, `base_calculo`, `aplica_a`, `es_obligatorio`, `activo`, `porcentaje_empleado`, `porcentaje_empresa`, `vigente_desde`, `vigente_hasta`, `afecta_salario_minimo`, `tipo_remuneracion`. `codigo`, `tipo`, `subtipo`, `operacion` y `calculo` solo se pueden definir al crear — para cambiarlos hay que eliminar el concepto y crear uno nuevo.

### 8.4 Catálogo sembrado por defecto

`NominaConceptoSeeder` crea **24 conceptos por tenant**, idempotente con `updateOrCreate(tenant_id, codigo)`.

Cuando se crea un tenant nuevo vía `POST /api/admin/tenants`, el controlador llama a `NominaConceptoSeeder::sembrarParaTenant($tenant, soloActivos: true)` — eso siembra **solo los 9 conceptos activos** (SALUD, PENSION, ARL, FSP_1..FSP_6). El resto del catálogo (plantilla inactiva) se aprovisiona vía `migrate:fresh --seed` para tenants existentes, o el admin los crea bajo demanda.

**Activos automáticos (9)** — los aplica el motor sin intervención y se siembran al crear cada tenant:

| Código | Nombre | Tipo | % empleado | % empresa | Notas |
|---|---|---|---|---|---|
| `SALUD` | Salud | APORTE_LEGAL | 4% | 8.5% | Obligatorio |
| `PENSION` | Pensión | APORTE_LEGAL | 4% | 12% | Obligatorio |
| `ARL` | ARL | APORTE_LEGAL | 0% | 0.522% | Riesgo I (típico — el tenant ajusta según clasificación) |
| `FSP_1` | FSP (>4 SMLV) | DEDUCCION_LEGAL | 1.0% | 0% | Solo si IBC > 4 SMLV |
| `FSP_2` | FSP (>16 SMLV) | DEDUCCION_LEGAL | 1.2% | 0% | Solo si IBC > 16 SMLV |
| `FSP_3` | FSP (>17 SMLV) | DEDUCCION_LEGAL | 1.4% | 0% | Solo si IBC > 17 SMLV |
| `FSP_4` | FSP (>18 SMLV) | DEDUCCION_LEGAL | 1.6% | 0% | Solo si IBC > 18 SMLV |
| `FSP_5` | FSP (>19 SMLV) | DEDUCCION_LEGAL | 1.8% | 0% | Solo si IBC > 19 SMLV |
| `FSP_6` | FSP (>20 SMLV) | DEDUCCION_LEGAL | 2.0% | 0% | Solo si IBC > 20 SMLV |

> Los 6 niveles del Fondo de Solidaridad Pensional (Ley 100/1993 art. 27, modif. Ley 797/2003) se siembran activos pero el motor aplica **uno solo**, según el tramo del IBC mensualizado.

**Plantilla precargada (15)** — `activo=false` por defecto, sin porcentajes/vigencia cargados; el admin las activa y configura desde Configuración → Nómina. Tres de ellas (`DCTO_ADELANTO`, `AHORRO`, `BONIFICACION`) vienen `activo=true` porque la UI las usa directamente.

| Código | Tipo | Subtipo |
|---|---|---|
| `RETEFUENTE` | DEDUCCION_LEGAL | OTRO |
| `EMBARGO` | DEDUCCION_LEGAL | EMBARGO |
| `LIBRANZA` | DEDUCCION_VOLUNTARIA | LIBRANZA |
| `CUOTA_SINDICAL` | DEDUCCION_VOLUNTARIA | OTRO |
| `AFC` | DEDUCCION_VOLUNTARIA | OTRO |
| `PENSION_VOL` | DEDUCCION_VOLUNTARIA | OTRO |
| `DCTO_ADELANTO` ★ | DEDUCCION_VOLUNTARIA | PRESTAMO |
| `AHORRO` ★ | DEDUCCION_VOLUNTARIA | AHORRO_VOLUNTARIO |
| `AUX_ALIMENTACION` | BONIFICACION_FIJA | ALIMENTACION |
| `BON_PRODUCTIVIDAD` | BONIFICACION_VARIABLE | PRODUCTIVIDAD |
| `BON_ANTIGUEDAD` | BONIFICACION_FIJA | ANTIGUEDAD |
| `COMISIONES` | BONIFICACION_VARIABLE | OTRO |
| `PRIMA_EXTRALEGAL` | BONIFICACION_VARIABLE | OTRO |
| `AUX_EDUCATIVO` | BONIFICACION_FIJA | OTRO |
| `BONIFICACION` ★ | BONIFICACION_VARIABLE | OTRO |

★ = activo por defecto (lo usa la UI).

---

## 9. Reglas de cálculo (normatividad colombiana)

Todas implementadas en `App\Services\Nomina\NominaCalculationService`. Configurables por tenant en `tenant_config` (ver [API_PARAMETRICAS.md §8](./API_PARAMETRICAS.md)).

**Precisión numérica (política transversal).** La frontera es física vs. monetaria: los kg se miden y se promedian, así que la precisión se acumula; los pesos colombianos se pagan, y no existen fracciones de centavo.

| Magnitud | Precisión | Columnas |
|---|---|---|
| Promedios kg/gajo | **4 decimales** | `promedio_lote.promedio`, `registro_cosecha.promedio_kg_gajo`, `viaje_detalle.promedio_aplicado`, `nomina_promedio_lote.promedio_*`, `nomina_cosecha_ref.promedio_promedios_snapshot` |
| Pesos y kg | **4 decimales** | `viajes.peso_viaje`, `registro_cosecha.peso_confirmado`, `cosecha_cuadrilla.peso_calculado_empleado`, `nomina_validacion_cosecha.total_kg_*` / `diferencia_kg` |
| Gajos por cuadrillero | **4 decimales** — fracción exacta de `gajos_efectivos / N`, **nunca `floor`** | `nomina_cosecha_ref.gajos_asignados`; en respuestas: `racimos_empleado` (resumen-trabajo), `gajos_por_colaborador` (planilla diaria), `gajos` (acta del tercero) |
| Dinero (precios, valores, jornales, netos, deducciones) | **2 decimales** | `precio_cosecha`, `valor_total`, `valor_calculado`, todo `nomina_*` en pesos |

Regla para el código: un `round(..., 4)` va donde el resultado es kg o kg/gajo y se **persiste**; un `round(..., 2)` va donde el resultado es dinero (`gajos × promedio × precio`) o donde los kg solo se **presentan** (bundle de Validar Cosecha). El reparto de gajos entre la cuadrilla es `gajos_efectivos / N` **exacto**: 315 gajos entre 2 son 157,5 por persona. No se trunca en ningún punto de la cadena; con `floor` se perdían hasta N−1 gajos por cosecha, siempre contra el trabajador. El snapshot `nomina_validacion_cosecha.total_kg_*` es `numeric(16,4)` por ser kg, pero guarda lo que el bundle produjo, así que hoy llega con el cuarto decimal en cero. El promedio entra a la fórmula de pago con sus 4 decimales; el resultado en pesos se redondea a 2 al final, no antes. `capacidad_kg` de los vehículos queda en (10,2): es catálogo, no cálculo. Ver [`docs/PLAN_PRECISION_DECIMALES.md`](./PLAN_PRECISION_DECIMALES.md).

#### Checklist de cambios para el frontend — precisión de decimales

Consolidado de lo que el front ve tras las migraciones `2026_09_04`. **Ningún endpoint nuevo, ninguna ruta modificada, ningún campo nuevo.** Cambian dos cosas: la escala de algunos strings numéricos en las respuestas, y una validación de entrada que antes no existía. Si el front ya hace `Number(x)` y formatea al mostrar, y envía lo que el usuario digita, no hay nada que tocar.

**1. Strings numéricos que ahora llegan con 4 decimales**

Eloquent serializa los decimales como string con la escala de la columna. Nada de esto es un campo nuevo: son los mismos campos con más decimales.

| Campo | Endpoints | Antes | Ahora | Qué hacer |
|---|---|---|---|---|
| `peso_viaje` | `GET /viajes`, `GET /viajes/{id}` y las respuestas de `PATCH /viajes/{id}/validar` y `POST /viajes/{id}/finalizar` | `"12070.00"` | `"12070.0000"` | Formatear al mostrar (kg a 2 decimales sigue siendo lo legible). No comparar strings. |
| `peso_confirmado`, `promedio_kg_gajo` | `POST /operaciones/{id}/cosechas`, `POST .../cosechas/bulk`, `PUT /cosechas/{id}`, detalle de operación | `"1800.50"`, `"12.50"` | `"1800.5000"`, `"12.5000"` | Ídem. |
| `cuadrilla[].peso_calculado_empleado` | los mismos de cosechas | `"900.25"` | `"900.2500"` | Ídem. |
| `promedio` | `GET/POST/PUT /promedios-lote` | `"14.56"` | `"14.5557"` | **Mostrar con 4 decimales.** Acá el cuarto decimal es información real: es lo que se concilia contra la báscula. |
| `total_kg_colaboradores`, `total_kg_extractora`, `diferencia_kg` | `POST /nominas/{id}/validar-cosecha/confirmar` | `"4250.50"` | `"4250.5000"` | Formatear al mostrar. |

**Sin cambio de formato:** `GET /nominas/{id}/validar-cosecha` (el bundle) sigue entregando kg a 2 decimales y `promedio_efectivo` / `promedio_aplicado` a 4, como antes. Los números pueden moverse unos gramos o centavos respecto a lo que mostraba ayer, porque los promedios ya no se recortan; es el valor correcto. Todo el dinero (`valor_total`, `valor_calculado`, `nomina_*`) sigue con 2 decimales.

**2. Validación nueva: máximo 4 decimales en la entrada**

| Campo | Endpoints | Regla |
|---|---|---|
| `peso_viaje` | `PATCH /viajes/{id}/validar` | `decimal:0,4`, tope `99999999.9999` |
| `peso_confirmado` | `POST /operaciones/{id}/cosechas`, `POST .../cosechas/bulk`, `PUT /cosechas/{id}`, `PUT /viajes/{id}/detalles/{detalle}/reconteo` | ídem |
| `promedio` | `POST /promedios-lote`, `PUT /promedios-lote/{id}`, `PUT /nominas/{id}/promedios-lote/{lote}` | ídem |

Antes la BD recortaba en silencio a 2 decimales; ahora el backend responde **422** con `errors.{campo}` (*"admite máximo 4 decimales"*). Lo que digita un usuario en un input pasa sin problema. El único caso que rompe es enviar el resultado de un cálculo en JavaScript sin redondear (`14.555555…`): redondear a 4 antes de enviar.

**3. Opcional, para aprovechar la precisión**

- Inputs de peso y promedio: `step="0.0001"` en vez de `step="0.01"`, para poder capturar 4 decimales cuando la báscula o el admin los tengan.
- En promedios por lote y en el detalle de Validar Cosecha, mostrar el kg/gajo con 4 decimales.

#### Resumen de esfuerzo

| Pantalla | Cambio | Prioridad |
|---|---|---|
| Cualquiera que pinte `peso_*` / `promedio` sin formatear | Pasar por `Number()` + formato antes de mostrar | **Alta** solo si hoy se pinta el string crudo; si ya se formatea, ninguna |
| Formularios que envíen valores calculados en JS | Redondear a 4 decimales antes del POST/PUT | Media — revisar; con inputs digitados no aplica |
| Promedios por lote / Validar Cosecha | Mostrar promedio a 4 decimales, `step="0.0001"` | Baja, opcional |

### 9.1 Días trabajados

Los días trabajados se calculan **validando la presencia en las Operaciones (planilla diaria) aprobadas** del período, no solo restando ausencias del período calendario.

> ⚠ **Regla de presencia (2026-09-24): quien no tiene ni un registro en el período liquida en cero, haya o no planillas.** Los días laborables siguen siendo los días con planilla APROBADA (un día sin planilla —lluvia, sábado cerrado— no es falta para nadie), pero un colaborador sin jornal, sin cuadrilla y sin novedad en ningún hábil del período **no cobra nada**, festivos incluidos, aunque la finca no haya digitado una sola planilla. Antes un FIJO en esa situación cobraba los 15 días completos, mientras el PRODUCCION de al lado liquidaba cero. Ver [PLAN_PRESENCIA_EXIGIBLE_NOMINA.md](./PLAN_PRESENCIA_EXIGIBLE_NOMINA.md).

**FIJO:**

```
dias_trabajados = dias_periodo
                - dias_fuera_contrato                         ← 🆕 2026-12-30: antes del ingreso o después del retiro
                - dias_operativos_sin_presencia_ni_novedad    ← "injustificados"
                - dias_ausencia_no_remunerada
                - dias_descanso_perdidos                      ← CST art. 173 num. 1
                - dias_vacaciones                             ← PR-L8: los paga Liquidaciones

sin registro alguno en el período  ⇒  dias_trabajados = 0    ← 2026-09-24
  ("registro" se busca solo en los hábiles que la vacación NO cubre;
   la vacación no prueba presencia en los demás días)         ← 2026-10-08
```

- 🆕 **`dias_fuera_contrato` (2026-12-30)**: días **comerciales** del período que no cubre ningún contrato activo del colaborador (`Dias360`: el 31 no existe y el último día de febrero vale también el 29 y el 30). No son faltas —no era trabajador— pero tampoco se pagan. Antes se quedaban dentro del `/30`: un FIJO que se retiraba el día 5 cobraba la quincena completa (tenant 1, nómina 149: contrato terminado el 5-ene-2026, 14 días de sueldo + 1 novedad). Al bajar `dias_trabajados` bajan con él el auxilio de transporte y el piso del IBC. Se expone en el preview como `dias_fuera_contrato` (aditivo; siempre `0` en PRODUCCION) y con el aviso `DIAS_FUERA_DE_CONTRATO` (`mensaje`, `dias`) cuando es mayor que 0. Sin contratos registrados no se descuenta nada. **Front:** basta con pintar el `mensaje` del aviso como los demás; ningún campo existente cambia de forma. Regla en `NominaCalculationService::diasFueraDeContrato()`.
- `dias_operativos_sin_presencia_ni_novedad`: días con Operacion APROBADA en el período donde el empleado no tiene **jornal ni cuadrilla de cosecha** ni ausencia/vacación registrada. **Es la "ausencia implícita"**, y se expone en `dias_injustificados` + `detalle_faltas_injustificadas[]` (§5.1) en vez de restarse en silencio.
- **`dias_vacaciones`**: días del período cubiertos por vacaciones liquidadas por el módulo de Liquidaciones (§9.10). Se restan porque **esos días se pagan como vacaciones y no como salario** —fuera de esta nómina en `DIRECTO`, en la línea `total_vacaciones` de esta misma nómina en `NOMINA` (PR-L15)—, con el domingo incluido (CST art. 192); dejarlos dentro del `/30` los pagaría dos veces. No se solapan con `dias_descanso_perdidos`: un domingo dentro de vacaciones sale `SUSPENDIDO_VACACIONES`, nunca `PERDIDO`.
- **Los domingos y festivos se restan del conjunto de días operativos.** Si la cuadrilla cosecha un domingo, el FIJO que legítimamente descansó no pierde ese día.
- **Los días fuera del contrato se restan también.** Un colaborador que ingresa el día 8 de la quincena no arrastra los días operativos 1-7 como faltas, ni pierde el dominical de la semana anterior a su ingreso. Simétrico al retiro. Si el empleado **no tiene ningún contrato registrado** no se filtra nada — un tenant que no lleva contratos no puede quedarse sin días laborables.
- **`dias_descanso_perdidos`**: dominicales que se perdieron por inasistencia sin justa causa (§9.9). El domingo del FIJO no es una línea del desprendible — vive disuelto dentro de `salario_base × dias/30`, así que "no pagarlo" solo se puede expresar sacándolo del conteo.
- Días sin ninguna Operacion (lluvia, finca cerrada, planilla en BORRADOR) **no** generan penalización: no son días laborables para nadie. El sistema no distingue "la finca no abrió" de "nadie digitó", y resuelve a favor del trabajador. 🆕 **Salvo para quien tiene ese día una falta registrada** (`AUSENCIA_INJUSTIFICADA` o `SUSPENSION_DISCIPLINARIA` aprobada): la novedad ya le descontaba el día y desde el 2026-12-21 también le cuesta el dominical de esa semana (§9.9).
- **Sin registro alguno ⇒ 0 días, festivos incluidos.** Un colaborador que no aparece en ninguna planilla aprobada del período y no tiene novedad en ningún hábil liquida en cero, tenga la finca planillas todos los días (Carmen: 12 faltas, 2 dominicales perdidos) o ninguna (Keiner: 0 faltas, 0 dominicales, y aun así cero). El art. 177 protege el festivo de "descuento por falta al trabajo" a quien presta el servicio; a quien no apareció un solo día ni tiene novedad no hay servicio que proteger (mismo criterio que el nivel `CERO` de la escalera del PRODUCCION, §9.9). El piso del IBC también queda en 0 (§9.4), así que el neto es 0, nunca negativo. Advertencia `COLABORADOR_SIN_REGISTRO_EN_EL_PERIODO` (§5.1). **La vacación no es registro (2026-10-08):** la condición se evalúa sobre los hábiles que la vacación no cubre. Una FIJO al mínimo de vacaciones del 8 al 26 (`NOMINA`), sin planilla aprobada del 1 al 7 y sin jornal, liquidaba 7 días de sueldo + 8 de vacación (IBC sobre 15); ahora 0 días de sueldo, `total_vacaciones` 466.908, auxilio 0 y tope del IBC sobre 0 + 8 = 8. Si la vacación cubre todos los hábiles no hay nada que preguntar (15 − 15 = 0, como antes); incapacidad, licencia o ausencia sí cuentan como registro; y si aparece **un** día, los demás días sin planilla se pagan como siempre.
- Si el colaborador aparece **al menos un día** del período (o tiene alguna novedad), el festivo se paga aunque haya faltado el resto de la semana (art. 177): un FIJO con 12 faltas y 1 día presente liquida 15 − 12 − 2 dominicales = 1 día más los festivos que caigan en el rango.
- **Día de lluvia o finca cerrada:** no hace falta registrar nada; sin planilla no hay falta. Si se quiere dejar constancia, se puede crear la planilla y registrar la novedad masiva (`POST /operaciones/{id}/ausencias/faltantes`), pero el resultado de nómina es el mismo.

> ⚠ **Un FIJO puede reportar 13 de 15 días sin tener 2 días de ausencia registrados.** La diferencia no cuadra contra `dias_ausencia_descontados` y no es un error: son las otras dos restas. Todo reporte que muestre `dias_trabajados` de un FIJO debería poder mostrar también `dias_injustificados` y `dias_descanso_perdidos`, que existen justamente para explicarlo. Las tres restas son **disjuntas por construcción**: el filtro de domingos/festivos separa la tercera de la primera, y las fechas con ausencia registrada separan la segunda.

#### Qué cuenta como "ausencia" (y qué no)

Hay **dos** vías por las que un día no laborado afecta la nómina, y ambas están activas:

| Vía | Cómo se detecta | Efecto FIJO | Efecto PRODUCCION |
|---|---|---|---|
| **Explícita** — hay fila en `ausencias` | Estado `APROBADA` **o** `LIQUIDADA`, y `afecta_nomina = true` | Descuenta o paga según `tipo`/`porcentaje_pago`. 🆕 Una `AUSENCIA_INJUSTIFICADA` o `SUSPENSION_DISCIPLINARIA` hace perder además el dominical de esa semana, **haya o no planilla ese día** (2026-12-21, §9.9) | Idem |
| **Implícita** — no aparece en la planilla | Día con `Operacion` APROBADA, sin jornal, sin cosecha y sin ninguna ausencia registrada | Descuenta el día **y** el dominical de esa semana | No descuenta salario, pero **pierde el dominical** de esa semana |
| **Sin registro alguno** (2026-09-24) | Ningún jornal, cuadrilla ni novedad en ningún hábil del período, haya o no planillas | **0 días**, festivos y piso del IBC incluidos | Ya valía 0; se avisa |
| **Vacaciones** (PR-L8) — hay fila en `vacaciones` | Estado `APROBADA` **o** `PAGADA`, cualquier `origen`, con el día dentro del rango de disfrute | Resta el día (ya lo pagó Liquidaciones) y **conserva** el dominical, que sale `SUSPENDIDO_VACACIONES` | No resta nada (esos días no son productivos) y **conserva** el dominical |
| 🆕 **Parcial** (PR-N3, D3) — fila en `ausencias` con `hora_inicio`/`hora_fin` (permiso de unas horas) | **No cuenta para nada**: la única puerta de lectura (`AusenciasDelPeriodoService`) la excluye con `diaCompleto()` | Ni descuenta ni paga ni resta días; tampoco **justifica** el día: si ese día no aparece en la planilla, es implícita (día y dominical) | Idem; se lista en el desprendible como `afecta: INFORMATIVA`, sin valor |

> Una vacación **nunca** es falta injustificada, aunque la finca haya operado y el colaborador no aparezca en la planilla: el empleador se la concedió. Es la tercera vía y la única que no nace de `ausencias`.

> ⚠ **`LIQUIDADA` cuenta igual que `APROBADA`.** Al cerrar una nómina, toda ausencia que **se solape** con el rango se marca `LIQUIDADA` — incluidas las que se extienden al período siguiente. Si el cálculo preguntara solo por `APROBADA`, una incapacidad de 30 días o una licencia de maternidad se pagaría en la primera quincena y sería **inasistencia injustificada en todas las demás**. `LIQUIDADA` es trazabilidad ("ya se pagó en la nómina X"), no vigencia. No hay riesgo de doble pago: cada ausencia se recorta al rango de la nómina que la liquida, y el `EXCLUDE USING GiST` sobre `nomina_empleado.periodo` impide que dos nóminas del mismo colaborador compartan días.

> ⚠ **`afecta_nomina = false` NO convierte el día en falta.** Que alguien con autoridad aprobara la novedad y además decidiera no descontarla es, por acto propio del empleador, el reconocimiento de que no es una inasistencia sancionable. Aplica al motivo **"Otro"** del catálogo base y a cualquier motivo que el tenant cree con esa bandera. El día no se descuenta y el dominical se conserva.

> ⚠ **`PENDIENTE` sí se castiga.** Una ausencia sin aprobar es invisible para las dos vías: el día cuenta como falta injustificada **y** hace perder el dominical. Aprobarla es una decisión con dueño y el sistema no la toma solo; lo que sí hace es avisar con fecha e impacto en `pendientes_por_aprobar.ausencias` (§5.1). 🆕 **PR-N8 (D8.4, 2026-10-12): y además bloquea.** Mientras exista una PENDIENTE de día completo que cruce el período, `POST /nomina-empleado/{id}/liquidar` responde 409 `NOVEDADES_PENDIENTES_EN_PERIODO` y `POST /nominas/{id}/cerrar` 409 `NOMINA_CON_NOVEDADES_PENDIENTES`; el preview lo anticipa en `bloqueos[]` (§5.1). Quedan fuera las PENDIENTE de una planilla aún en BORRADOR (ese día no es laborable y la cascada las decide al aprobarla) y las parciales. No se filtra `afecta_nomina`: una PENDIENTE con el flag en `false` también deja el día como falta mientras nadie la apruebe. Desde el wizard de Novedades toda ausencia nace PENDIENTE salvo con soporte ([API_NOVEDADES.md §0](./API_NOVEDADES.md)), así que esto deja de ser un caso raro.

> ⚠ **Una novedad parcial no es una ausencia (PR-N3, D3).** Un permiso de dos horas (`hora_inicio`/`hora_fin`, `dias_calendario = 0`) no es una falta ni una suspensión del día: el colaborador trabajó. Por eso sale de **todos** los lectores de nómina y prestaciones (días trabajados, descuento/pago, art. 173, `pendientes_por_aprobar`, prestaciones, base de vacaciones, insights) y no cubre el día en la cobertura de la planilla. Sí se aprueba en cascada, queda `LIQUIDADA` con `nomina_id` al cerrar y aparece en `detalle_ausencias` del **desprendible** con `parcial: true`, `hora_inicio`, `hora_fin` y `afecta: "INFORMATIVA"` (§6). El descuento proporcional por horas queda fuera de alcance. Se registra desde el módulo Novedades o desde el Paso 5 con "Horario" ([API_NOVEDADES.md](./API_NOVEDADES.md)).

**PRODUCCION (VARIABLE):**

```
dias_productivos = count(distinct fecha de Operacion APROBADA donde el empleado tiene
                         al menos un JORNAL activo  OR  aparece en una COSECHA_CUADRILLA activa)

dias_trabajados  = |dias_productivos  ∪  fechas de descanso PAGADAS|     ← unión, nunca suma
                 + días comerciales 29/30 de febrero, si el último día de febrero está pagado   ← 2026-11-12
                   (topado a días COMERCIALES del rango − dias_ausencia_remunerados)           ← 2026-11-11 / 12
```

- 🆕 **2026-11-11: el 31 no cuenta.** El techo pasó de los días calendario reales a los días comerciales del rango (`App\Support\Dias360`, base 360, la misma convención de vacaciones y cesantías), 16→31 vale **15**, 1→15 vale 15, 1→31 vale 30. Antes, en la segunda quincena de un mes de 31, un destajero presente todos los días reportaba **"16 de 15"**, cobraba 16/30 de auxilio y cotizaba 16 días, 31 al mes, que la PILA no admite (caso Anderson Padilla, tenant 5, 16→31-ene-2026: 14 productivos + 2 domingos). El mismo techo acota la base del auxilio (§9.3) y los días del piso del IBC (§9.4). Efecto: 7 días de auxilio menos al año para el destajero que no falta nunca, los que nunca debió cobrar.
- 🆕 **2026-11-12: febrero completo vale 15, y la ausencia remunerada descuenta del techo.** Dos reglas que cierran la convención de 30 días por el otro lado: **(a)** del 16 al 28 de febrero hay 13 fechas reales pero 15 comerciales; si el colaborador está **pagado el último día de febrero** (jornal, cosecha o descanso pagado), `dias_trabajados` suma los días comerciales que el calendario no tiene (2, o 1 en bisiesto), igual que el FIJO, cuyo /30 ya los trae. Quien no está pagado el 28 se queda en sus fechas reales, y un 28 cubierto por incapacidad tampoco los recibe (la EPS paga días calendario). Caso Anderson Padilla, 16→28-feb-2026: pasa de 13 días y 107.941,17 de auxilio a **15 y 124.547,50**, lo que paga el Excel de la finca. **(b)** el techo es `días comerciales − dias_ausencia_remunerados`: 12 días pagados + 4 de incapacidad EPS ya no suman 16 en una quincena de 15 (caso Paulino Rueda, 16→31-ene-2026: queda en **11**, como el FIJO en la misma situación, 15 − 4). El día que sobra en los dos casos es siempre el 31. Los días de vacación no entran en el techo de PRODUCCION: siguen fuera de `dias_trabajados` como hasta ahora (§9.10).
- 🆕 **2026-11-11: un día con trabajo dentro de una ausencia remunerada es un día trabajado.** Si hay jornal o cosecha en una fecha cubierta por una licencia, incapacidad, calamidad o permiso remunerado, esa fecha se liquida como productiva y **sale** de la ausencia: no suma a `dias_ausencia_remunerados`, no se paga por `total_incapacidades` y no consume el techo. Es lo que cierra el caso Dimas Villarreal (tenant 5, 16→31-mar-2026): paternidad registrada del 16 al 30 y cosecha el 30 daban 15 días de licencia + 1 productivo = 16 en un techo de 15 ⇒ `min(1, 15 − 15) = 0` días, $0 de auxilio y el 30 pagado dos veces. Ahora: 14 días de licencia, `dias_trabajados = min(1, 15 − 14) = 1`, 1/30 de auxilio. Aplica a las dos modalidades (al FIJO el día vuelve al /30) y siempre con la advertencia `AUSENCIA_REMUNERADA_CON_TRABAJO_REGISTRADO` (§5.1, §9.6). Las no remuneradas no cambian.
- Incluye jornales de palma/finca y días de cosecha en cuadrilla.
- **Cambió de significado**: antes era *"días en que apareció"*; ahora es *"días que se le pagan"*. Un destajero con 12 días productivos y 2 domingos pagados reporta **14**. Es lo que sostiene el piso del IBC y el reporte de días cotizados en PILA.
- **Es una unión de conjuntos, no una suma**: un domingo trabajado está en las dos listas y se cuenta **una** vez. Su mayor remuneración se refleja en el devengado, no en el conteo.
- Los descansos **perdidos** (§9.9) no entran: `fechas_pagadas` solo trae los de resultado `PAGADO`.
- **Un día hábil sin planilla aprobada en la finca no entra** (decisión 2026-09-24, [PLAN_PRESENCIA_EXIGIBLE_NOMINA.md](./PLAN_PRESENCIA_EXIGIBLE_NOMINA.md) §3 decisión 6). No es falta ni cuesta el dominical, pero tampoco genera devengado. Por eso, en una quincena con festivo trabajado y un sábado sin planilla, quien está en todas las planillas reporta **14** si es PRODUCCION (12 fechas ∪ 3 descansos) y **15** si es FIJO (su salario/30 cubre el sábado). La diferencia solo toca el prorrateo del auxilio, el piso SMLV del complemento y los días del IBC.
- El campo `dias_productivos` se expone aparte, por si un reporte necesita la asistencia pura.

`dias_periodo` = 15 (quincenal) o 30 (mensual).

### 9.2 Devengado y `salario_base` por modalidad

> **Regla fundamental:** el campo `salario_base` en la respuesta de preview/desprendible **NO es siempre el campo `empleado.salario_base` de la BD**. Su significado cambia por modalidad:

**FIJO:**
```
salario_base (respuesta) = empleado.salario_base × (dias_trabajados / 30)
                           ← proporcional al período; base siempre 30 días (norma colombiana)
                           ← NO es el salario mensual del contrato
                         + complemento_smlv   ← 🆕 2026-12-30: solo si el liquidador lo enciende
                                                (apagado por defecto; 0 con el salario en el mínimo
                                                o por encima). Ver `garantia_smlv` en §5.1.

devengado = salario_base   ← ya proporcional (ver arriba)
          + total_recargo_dominical      ← art. 179, solo si trabajó un domingo/festivo
          + total_incapacidades_remuneradas
          + total_horas_extra
          + total_recargos

total_jornales     = 0
total_cosecha      = 0
total_dominicales  = 0   ← SIEMPRE 0 en FIJO: su descanso ya está dentro del /30
total_festivos     = 0   ← idem
```

> **Vacaciones (PR-L8):** `dias_trabajados` ya viene con `dias_vacaciones` restados (§9.1), así que el salario proporcional sale solo. Un FIJO al mínimo con 7 días de vacaciones en una quincena reporta 8 días y `salario_base = 1.750.905 × 8/30 = 466.908`; los otros 7 los pagó el módulo de Liquidaciones con su comprobante, **con el domingo incluido**. Si estuvo de vacaciones la quincena entera, `dias_trabajados = 0` y todo el bloque queda en cero — incluido el piso del IBC, para que no salga un neto negativo (§9.10). **PR-L15 (`modo_pago = NOMINA`):** `salario_base` es el mismo (466.908) y el devengado suma aparte `total_vacaciones = 7 × 58.363,50 = 408.544,50`, con lo que salario + vacaciones = 15 días del período; en la quincena entera (16..31-oct) el FIJO cobra 0 de salario y 15 días de vacaciones (875.452,50) con el piso del IBC sobre esos 15 días y neto positivo.

> **Por qué `total_dominicales = 0` para FIJO y aun así hay `total_recargo_dominical`.** El salario mensual ya remunera los domingos **como descanso** (art. 173), así que pagarlos otra vez los duplicaría. Pero si el FIJO **trabaja** ese domingo, el domingo deja de ser descanso: se le debe el trabajo del día (1.00) más el recargo (0.90) = **1.90 × valor_día adicional**, *"sin perjuicio del salario ordinario a que tenga derecho por haber laborado la semana completa"* (art. 179).

**PRODUCCION (VARIABLE):**
```
devengado_produccion = total_jornales + total_cosecha        ← BASE CRUDA

descanso = total_dominicales + total_festivos + total_recargo_dominical    ← §9.9

complemento_smlv = max(0, salario_minimo_vigente × (dias_trabajados / 30)
                        − (devengado_produccion + descanso))
                 ← 0 cuando ya supera el mínimo o cuando dias_trabajados = 0
                 ← base siempre 30 (mes comercial colombiano, independiente de periodicidad)
                 ← 🆕 2026-12-01: OPCIONAL por fila (`aplicar_complemento_smlv`); apagado vale 0
                 ← 🆕 en la nómina que cierra el mes el piso es el del MES (abajo)

salario_base (respuesta) = devengado_produccion + descanso + complemento_smlv

devengado = salario_base
          + total_incapacidades_remuneradas
          + total_horas_extra
          + total_recargos
```

> **El orden importa y no es intercambiable.** El complemento se calcula **después** del descanso y **después** de que los días de descanso entren a `dias_trabajados`. Al revés, el trabajador recibiría complemento **y** descanso, superando la garantía sin base legal e inflando el IBC.
>
> El dominical **re-atribuye, no duplica**: cada peso de descanso desplaza un peso de complemento hasta que el complemento llega a 0. Para un trabajador bajo el mínimo el total no cambia — pero la re-atribución sí importa para PILA/UGPP y para el desprendible, porque el dominical es salario y el complemento es una garantía.

> **Las horas extra siguen usando la base CRUDA.** `valor_hora = devengado_produccion / divisor(210)`, sin descanso ni complemento: 210 es la jornada **ordinaria** mensual, y alimentarla con una base que ya contiene recargos produciría recargos en cascada sobre recargos.

> El campo `empleado.salario_base` de la BD **no entra en el cálculo** de un empleado PRODUCCION. Su ingreso base es la suma de lo que produjo más el complemento de garantía SMLV si aplica.

> **`complemento_smlv`:** garantía legal (CST Art. 145-146). Si la producción del período es inferior a `SMLV × (dias_trabajados / 30)`, el sistema eleva el devengado hasta ese piso. El campo se persiste en `nomina_empleado` para auditoría e impresión del desprendible.

> 🆕 **Complemento opcional y garantía por mes (2026-12-01, `GarantiaSmlvService`).** La garantía del mínimo es mensual y en la primera quincena no se sabe cuánto se ganará en la segunda, así que:
>
> 1. **El complemento es un interruptor por fila.** Valor inicial según `tenant_config.complemento_smlv_modo`: `POR_PERIODO` → siempre encendido (comportamiento histórico); `CIERRE_DE_MES` → apagado, salvo en la nómina que cierra el mes. El liquidador lo cambia fila por fila en cualquier nómina.
> 2. **La nómina que cierra el mes** (`fecha_fin` = último día calendario del mes; una nómina nunca cruza dos meses) mide el piso sobre el mes acumulado:
>    ```
>    dias_mes      = Σ dias_trabajados de las filas VARIABLE liquidadas del mes + los de esta nómina
>    devengado_mes = Σ (jornales + cosecha + dominicales + festivos + recargo dominical
>                       + complemento YA PAGADO) de esas filas
>                  + (devengado_produccion + descanso) de esta nómina
>    complemento   = max(0, SMLV × dias_mes / 30 − devengado_mes)     ← 0 si esta nómina tiene 0 días
>    ```
>    Si Q1 no pagó complemento, Q2 paga exactamente lo que le falta al mes; si Q1 lo pagó, no se duplica; si Q2 queda bajo su propio piso pero el mes cumple, no paga nada. Sin filas anteriores (nómina mensual, ingreso a mitad de mes) el resultado es idéntico a la fórmula por período.
> 3. **Mes incompleto.** Si el colaborador tiene una fila PENDIENTE en una nómina anterior del mes, no se sabe cuánto ganó ahí: la base cae a `PERIODO` y sale el aviso `GARANTIA_MINIMO_MES_INCOMPLETA`.
>
> Ejemplo (SMLV 1.750.905): Q1 = 646.030,19 en 13 días sin complemento (habrían sido 112.695,31). Q2 = 950.000 en 15 días → mes 1.596.030,19 contra piso de 28 días 1.634.178,00 → complemento **38.147,81**. Con Q2 = 1.100.000 el mes supera el piso → **0**.
>
> Las prestaciones (`DevengadoNominasCerradasService`) suman `complemento_smlv` tal como quedó: lo no pagado no entra a ninguna base.

> Solo se incluyen jornales/cosechas de operaciones con `estado=APROBADA`.

> **`jornales.valor_total` ya viene pre-calculado al crear el jornal:**
> - Empleado `FIJO` → `0.00` (labor para tracking; no suma al devengado).
> - Empleado `PRODUCCION` + labor `POR_PALMA` en grupo de N → `(total_grupo / N)`.
> - Empleado `PRODUCCION` + labor `JORNAL_FIJO` en grupo de N → `labor.precio_palma` (sin dividir).
> - Jornal individual → cálculo normal.
>
> `DevengadoProduccionService::sumarJornales()` no recalcula ningún jornal, pero **ya no es una suma plana** (2026-11-28): desde `jornal_unico_diario_desde`, de los jornales `JORNAL_FIJO` de un mismo día (palma y finca juntos) suma solo el de mayor valor; los `POR_PALMA` se suman todos y la cosecha va aparte. `total_jornales = Σ_días ( Σ POR_PALMA + MAX JORNAL_FIJO )`. Antes de esa fecha, o con el campo en `null`, es `Σ valor_total`. La regla vive en `JornalUnicoDiarioService` y la heredan el complemento SMLV, el promedio del dominical (art. 176), el recargo del domingo trabajado (art. 179) y el valor de la hora extra.
>
> **Cosecha por jornal y contratistas (2026-12-21, [PLAN_COSECHA_JORNAL_FIJO_NOMINA.md](PLAN_COSECHA_JORNAL_FIJO_NOMINA.md)).** Lo anterior describe la cosecha **por kilo**, que no cambia. Una cuadrilla con `cosecha_cuadrilla.tipo_pago = JORNAL_FIJO` no se liquida por gajos: paga la tarifa guardada en `valor_calculado` (completa por miembro), **una sola por persona y día** aunque haya varias tarjetas, y desde la vigencia compite con los demás `JORNAL_FIJO` del día: `pago_del_día = Σ POR_PALMA + Σ cosecha por kilo + MAX(MAX JORNAL_FIJO, jornal de cosecha)`. Si paga la cosecha, el valor va en `total_cosecha`; si paga un jornal, en `total_jornales`. La regla **ya aplica a operarios de tercero**, desde `tenant_config.jornal_unico_diario_terceros_desde`. El preview avisa con `COSECHA_SIN_VALOR` las cosechas que quedan en $0 por falta de tarifa, promedio o precio. Contrato para el front: [ENTREGA_FRONT_COSECHA_JORNAL_FIJO.md](ENTREGA_FRONT_COSECHA_JORNAL_FIJO.md).

### 9.3 Subsidio de transporte

Se paga solo si se cumplen **cuatro condiciones**. El preview dice cuál falló en `subsidio_transporte_estado` (la primera, en este orden) y lo explica en `subsidio_transporte_mensaje` (`null` cuando se paga):

| # | Condición | Si falla: `subsidio_transporte_estado` |
|---|---|---|
| 1 | La finca paga auxilio: `tenant_config.auxilio_transporte > 0` | `NO_APLICA_FINCA` |
| 2 | 🆕 La ficha del colaborador lo tiene encendido: `empleados.subsidio_transporte = true` ([API_COLABORADORES.md](API_COLABORADORES.md)) | `NO_APLICA_COLABORADOR` |
| 3 | Su ingreso mensual efectivo ≤ 2 × SMLV | `NO_APLICA_TOPE` |
| 4 | Tiene días con derecho en el período (`dias_auxilio_transporte > 0`) | `SIN_DIAS` |
| — | Se cumplen las cuatro | `APLICA` |

> 🆕 **2026-12-30 — la nómina respeta el interruptor de la ficha.** Hasta esta fecha la condición 2 no existía: el campo "Subsidio de transporte" del colaborador se guardaba pero la nómina lo ignoraba y pagaba a todo el que estuviera bajo el tope. Ahora "No" significa que **no se le paga** (el caso legal es quien vive en la finca o recibe el transporte de la empresa; Ley 15/1959, Dec. 1258/1959). Regla: `NominaCalculationService::resolverSubsidioTransporte()`.
>
> - **Solo cambia el neto.** El subsidio no es salario ni entra al IBC: `total_devengado`, la cotización y el complemento de salario mínimo quedan iguales. `dias_auxilio_transporte` se sigue informando (son los días que *tendrían* derecho); lo que manda es el estado.
> - **Nada guardado cambia.** Una fila `LIQUIDADO` conserva lo que pagó; el interruptor rige para las filas `PENDIENTE` y para lo que se liquide o reliquide después. Cambiar la ficha **no** reliquida nada por sí solo.
> - **Prestaciones.** Con `liq_auxilio_modo = DEVENGADO_REAL` (default) la base de cesantías, intereses y prima suma el auxilio efectivamente pagado, así que sigue al interruptor sin más cambios; `MENSUAL_COMPLETO` ya lo consultaba.
> - **El listado** (`GET /nominas`, [§2.2](#22-listado-tabla-nóminas-creadas)) proyecta las filas pendientes con la misma regla.
> - **Antes del deploy** hay que revisar quién quedó en "No" sin querer: el formulario de alta nacía con el campo en "No". Consultas en `verificacion_subsidio_transporte_colaboradores.sql`; ajustes del front en [ENTREGA_FRONT_SUBSIDIO_TRANSPORTE.md](ENTREGA_FRONT_SUBSIDIO_TRANSPORTE.md).

La condición 3 mensualiza el ingreso antes de comparar, para que la comparación sea justa en períodos quincenales:

```
Elegibilidad (FIJO):   ingreso_mensual = empleado.salario_base   ← salario contractual mensual completo
Elegibilidad (VARIABLE): ingreso_mensual = salario_base_respuesta × (30 / dias_periodo)
                         ← INCLUYE dominicales, festivos, recargo y complemento

Si empleado.subsidio_transporte  Y  ingreso_mensual ≤ 2 × salario_minimo_vigente:
  dias_auxilio = min(techo, max(0, dias_trabajados + dias_ausencia_remunerados_con_auxilio))
    techo = dias_periodo (15 | 30)            si FIJO        ← el mismo que acota dias_trabajados
          = días COMERCIALES del rango         si PRODUCCION  ← 2026-11-11/12 (Dias360): 16→31 = 15 y 16→28-feb = 15;
                                                                 antes calendario: 16/30 en meses de 31 y 13/30 en febrero
    dias_ausencia_remunerados_con_auxilio = Σ días en rango de ausencias REMUNERADAS, de día
      completo, con afecta_nomina = true y afecta_auxilio_transporte = false (snapshot del motivo)
  subsidio = tenant_config.auxilio_transporte × (dias_auxilio / 30)
  ← PR-N6 (módulo Novedades, D4): el auxilio se debe por los días de servicio (Ley 15/1959
    art. 2, Dec. 1258/1959 art. 4). `dias_trabajados` resta TODA ausencia; las que el
    catálogo marca como "no afecta subsidio" (permiso remunerado, calamidad doméstica y
    luto por defecto, API_PARAMETRICAS.md §16) vuelven a la base: el empleador las paga y
    el trabajador sigue vinculado al servicio. Incapacidades y licencias de maternidad y
    paternidad (las paga la EPS) y toda ausencia NO remunerada siguen descontando.
    Con todos los motivos en `true` ⇒ dias_auxilio = dias_trabajados y nada cambia.
  ← PR-L8: como dias_trabajados ya excluye los días de vacaciones, el auxilio
    se prorratea solo. No se paga auxilio de transporte por días en que el
    trabajador no se transportó, y la base del art. 192 tampoco lo incluye.
    PR-L15: igual con una vacación pagada en nómina (los días de vacación NO
    vuelven a `dias_auxilio`; Ley 15/1959, Dec. 1258/1959).
  ← base siempre 30 (no dias_periodo), para quincena = auxilio/2 con 15 días de base
```

Persiste como columnas directas `nomina_empleado.subsidio_transporte` y `nomina_empleado.dias_auxilio` (PR-N6; `NULL` = fila anterior). **No** es concepto y **no** suma al IBC. El piso del IBC del FIJO (§9.4) **no** usa `dias_auxilio`: sigue siendo `dias_trabajados + dias_ausencia_remunerados`, porque las incapacidades cotizan aunque no den auxilio.

> **Ejemplo PR-N6.** FIJO al mínimo, quincena de 15 días, 3 días de permiso remunerado (100 %) cuyo motivo conserva el auxilio: `dias_trabajados = 12`, `dias_ausencia_remunerados = 3`, `dias_ausencia_remunerados_con_auxilio = 3`, `dias_auxilio_transporte = 15` ⇒ salario 12/30 + 3 días por la línea de permiso + **auxilio completo** (antes: 12/30 del auxilio). Si en vez de permiso fuera incapacidad EPS: `dias_auxilio_transporte = 12`, idéntico a antes. El techo importa cuando la quincena tiene 16 días calendario y la licencia que conserva el auxilio la cubre entera: `dias_trabajados = max(0, 15 − 16) = 0` y la base vuelve a 16, que se recorta a 15.

> ⚠ **Efecto adverso a comunicar: un destajero puede PERDER el auxilio.** El dominical es salario (art. 127), así que entra a la base de elegibilidad que se compara contra 2 SMLV. Un trabajador justo bajo el umbral puede quedar por encima al activarse el módulo de descansos. **Es el único cambio que reduce el pago de alguien que no faltó** — decidir si se comunica al trabajador o se absorbe.

> El subsidio también sube por la otra vía: `dias_trabajados` de un VARIABLE ahora incluye los días de descanso pagados, así que el prorrateo `/30` da más. Los dos efectos van en direcciones opuestas y el neto depende de cada caso.

### 9.4 Salud y Pensión

**Base de cálculo (IBC):** `total_devengado` excluyendo subsidio de transporte (no es salario). **Sí incluye dominicales, festivos y su recargo** — son salario por el art. 127 y cotizan.

**Topes:** mínimo 1 SMLV proporcional al período, máximo 25 SMLV proporcional.

```
smlv_periodo = smlv × (dias_para_tope / 30)
  dias_remunerados = dias_trabajados + dias_ausencia_remunerados   ← días que ESTA nómina remunera, en las DOS modalidades (2026-11-11)
                     (VARIABLE: `dias_trabajados` ya incluye los descansos pagados y viene neto de la ausencia
                      remunerada por el techo de §9.1, así que la suma se acota a los días comerciales del rango)
  dias_para_tope   = dias_remunerados                                                        si dias_vacaciones_pagados = 0
                   = min(dias_remunerados + dias_vacaciones_pagados, max(techo, dias_remunerados))   si > 0   ← PR-L15
                     techo = dias_periodo (15/30) en FIJO · días comerciales del rango (Dias360) en VARIABLE (2026-11-11/12: nunca 31 al mes, febrero completo = 15)

ibc = clamp(total_devengado, 1 × smlv_periodo, 25 × smlv_periodo)      ← total_devengado ya incluye total_vacaciones (PR-L15)
salud   = ibc × (porcentaje_salud   / 100)
pension = ibc × (porcentaje_pension / 100)
```

> **PR-L15 — vacaciones pagadas en la nómina.** Las disfrutadas cotizan salud y pensión en su totalidad (Dec. 780/2016 art. 3.2.5.1; UGPP Acuerdo 1035/2015): el disfrute que esta nómina paga (`total_vacaciones`) está dentro de `total_devengado` y sus días (`dias_vacaciones_pagados`) **vuelven al piso**, con techo en el período para que el SMLV proporcional cubra 15/30 días y no más. Un FIJO al mínimo con 11 días de vacación `NOMINA` y 4 trabajados en Q1 cotiza sobre 15 días (875.452,50), no sobre 4; de vacaciones toda la quincena cotiza sobre los 15 días pagados. Con `dias_vacaciones_pagados = 0` (vacación `DIRECTO` o sin vacaciones) la fórmula es exactamente la anterior. La compensación en dinero (`total_vacaciones_compensadas`) **no** entra al IBC (C. de E. 20487/2016). Para PRODUCCION el IBC sale del valor pagado (promedio CST 192) y no del "último IBC reportado" del Dec. 806/1998: simplificación documentada; PILA sigue siendo manual.

> **[2026-09-24] Piso del FIJO proporcional a los días remunerados.** Antes `dias_para_tope` del FIJO era el período completo (15 ó 30) menos los días de vacaciones (PR-L8). Con la regla de presencia (§9.1) un FIJO al mínimo con 0 ó 1 día trabajado seguía cotizando sobre `SMLV × 15/30`: deducciones de $70.036 sobre un devengado de $58.363 y **neto negativo**. Ahora el piso sigue a `dias_trabajados` (ya neto de faltas, dominicales perdidos, ausencias no remuneradas y vacaciones) más `dias_ausencia_remunerados` (incapacidades y licencias, que se pagan por su propia línea y sí cotizan). El preview expone `dias_ausencia_remunerados` (aditivo) para que el front pueda reconstruir la base. Para un FIJO por encima del mínimo no cambia nada: su devengado supera el piso.

> 🆕 **[2026-11-11] El VARIABLE también suma la ausencia remunerada al piso, y con ella deja de existir el IBC en cero.** Hasta hoy `dias_para_tope` del VARIABLE era solo `dias_trabajados`. Con una licencia o incapacidad que cubría toda la quincena, `dias_trabajados = 0`, el tope **máximo** (25 SMLV × 0/30) también valía 0 y el IBC se desplomaba a cero: 875.452,50 de licencia de paternidad o de incapacidad **sin un peso de salud ni pensión** (Dimas Villarreal y Manuel Lobo, tenant 5, 16→31-mar-2026; el Excel de la finca descontaba 35.018 de cada una). Durante la incapacidad o la licencia se cotiza sobre su valor (Dec. 780/2016 art. 3.2.1.10), que es lo que ya hacía el FIJO. Ahora ese destajero cotiza sobre `max(SMLV × 15/30, 875.452,50)`. Para el que tiene producción no cambia nada: su devengado ya superaba el piso.
>
> **Por qué esto importa para la UGPP.** Un jornalero con 12 días productivos + 2 domingos pagados que reportara un piso de IBC de 12/30 SMLV mientras recibe 14/30 SMLV de salario estaría **subreportando días cotizados en PILA** — un hallazgo directo en inspección. Es el argumento más fuerte a favor de que los días de descanso entren a `dias_trabajados`.

**Origen del porcentaje:** el motor lee `nomina_concepto.porcentaje_empleado` directamente. Si la columna está NULL (concepto recién creado sin porcentaje, o de tipo VALOR_FIJO), cae a `nomina_concepto.valor_referencia` como fallback (típicamente 4% para SALUD/PENSION sembrado por `NominaConceptoSeeder`).

> **Configura los porcentajes y la vigencia** vía `PUT /nomina-conceptos/{id}` (campos `porcentaje_empleado`, `porcentaje_empresa`, `vigente_desde`, `vigente_hasta` — ver §7 de este doc). Mientras el porcentaje esté NULL el cálculo cae al `valor_referencia` sembrado y la nómina sigue funcionando.

> 🆕 **El piso del IBC no depende del complemento (2026-12-01).** Con `aplicar_complemento_smlv: false` el devengado baja pero la base sigue siendo, como mínimo, `SMLV × días / 30`: la PILA no acepta cotizar por debajo. Ejemplo: 646.030,19 devengados en 13 días → base 758.725,50, salud + pensión 60.698,04 (el 9,4 % de lo pagado, no el 8 %). El preview lo expone en `garantia_smlv.ibc` (`cotiza_sobre_piso: true`) y en el aviso `COMPLEMENTO_SMLV_NO_APLICADO`; el front debe mostrarlo para que no parezca un error.
>
> **Ajuste en la nómina que cierra el mes (`garantia_smlv.ibc.ajuste_mes`).** Lo que una nómina anterior del mes cotizó sin haberlo pagado (complemento omitido, acotado por el exceso real de su base sobre su devengado) se descuenta de la base de la nómina que cierra el mes, sin bajar nunca de su propio piso:
> ```
> ibc = max(piso, min(tope_25_smlv, total_devengado − ajuste_mes))
> ```
> Así el IBC del mes queda en `max(piso del mes, devengado del mes)` y no se cotiza dos veces sobre la misma plata. Con el ejemplo de §9.2: Q1 cotiza 758.725,50; Q2 devenga 950.000 + 38.147,81 y cotiza 988.147,81 − 112.695,31 = 875.452,50; mes = 1.634.178,00, exactamente el piso. Sin complemento omitido en el mes, `ajuste_mes = 0` y nada cambia.

#### 🆕 Liquidar sin descontar salud, pensión o FSP (2026-12-30)

> ⚠ **Va contra la norma, y el sistema lo sabe.** El descuento de salud y pensión es obligatorio (Ley 100/1993 arts. 18, 20 y 204) y el empleador responde por el aporte completo ante la PILA y la UGPP aunque no se lo descuente al trabajador. La finca pidió poder no descontarlo, una deducción a la vez. El sistema lo permite, pero **nunca en silencio**.

Regla: `App\Services\Nomina\Reglas\ReglaExclusionDeducciones` (pura, con pruebas unitarias).

| Garantía | Cómo |
|---|---|
| Es por fila | Se decide por colaborador y por nómina. No hay interruptor por finca ni en la ficha del colaborador: cada nómina vuelve a exigir la decisión explícita o conserva la guardada. |
| Una a una | Claves `SALUD`, `PENSION` y `FSP`. Excluir pensión **no** arrastra el fondo de solidaridad: es otra decisión. |
| Permiso propio | `nomina.excluir_deducciones`, aparte de `nomina.liquidar`. Lo exige **cambiar** la lista, en cualquier sentido. |
| Motivo opcional | `motivo_exclusion_deducciones`, hasta 500 caracteres. El backend no lo exige: se dejó a criterio de quien liquida. |
| Rastro en la fila | `deducciones_legales_excluidas` (qué y cuánto se dejó de descontar), `deducciones_excluidas_motivo`, `_por`, `_at` (§11). |
| Rastro en la bitácora | `EXCLUIR_DEDUCCION_LEGAL` / `RESTABLECER_DEDUCCION_LEGAL`, módulo `NOMINA`, con el antes y el después. |
| Visible | Aviso `DEDUCCIONES_LEGALES_EXCLUIDAS` en el preview; las columnas viajan en cada fila de `GET /nominas/{id}` junto con `decisor_exclusion_deducciones {id, name}`; `GET /desprendible` trae `deducciones_legales_excluidas {lineas[], total_no_descontado, motivo, decidido_por, decidido_at}`. |

**Qué cambia y qué no:**

```
deducción excluida:  valor = 0 · valor_no_descontado = ibc × porcentaje / 100   ← se sigue calculando
total_deducciones_legales = Σ valor de las NO excluidas
total_neto                = sube exactamente en total_no_descontado
```

- **No cambian** `total_devengado`, la base de cotización (`base` de cada concepto, `garantia_smlv.ibc`), el subsidio de transporte, el complemento de salario mínimo ni la base de cesantías, intereses, prima y vacaciones (ninguna depende de las deducciones).
- **`nomina_empleado_concepto` guarda solo lo que se descontó.** La deducción excluida no tiene fila ahí; por eso el desprendible, los reportes y los totales por concepto salen correctos sin tocarlos.
- **Reliquidar conserva la decisión.** Sin `excluir_deducciones_legales` en el body, la fila mantiene lo guardado, con su motivo (si lo tenía), su autor y su fecha originales; solo se refresca el valor no descontado. La decisión se deshace mandando `[]`.
- **El PDF del colaborador no menciona la exclusión**: simplemente no trae la línea de la deducción.
- **No toca** las vacaciones liquidadas aparte ni la liquidación final: sus deducciones se calculan en sus propios módulos.
- **El aporte del empleador y la PILA siguen siendo manuales**: el sistema no los liquida, así que no hay nada que ajustar ahí; la finca debe decidir cómo cubre el aporte que no descontó.

> **Ejemplo.** FIJO al mínimo, quincena completa: devengado 875.452,50, auxilio 124.547,50, salud 35.018,10, pensión 35.018,10 → neto 929.963,80. Sin salud: deducciones 35.018,10, neto **964.981,90**. Sin salud ni pensión: deducciones 0, neto **1.000.000,00**.

### 9.5 Fondo de Solidaridad Pensional (FSP)

Solo si `IBC mensualizado > 4 SMLV`. Tramos según IBC en SMLV mensualizado:

| IBC mensual | % | Concepto |
|---|---|---|
| 4–16 SMLV | 1.0% | `FSP_1` |
| 16–17 SMLV | 1.2% | `FSP_2` |
| 17–18 SMLV | 1.4% | `FSP_3` |
| 18–19 SMLV | 1.6% | `FSP_4` |
| 19–20 SMLV | 1.8% | `FSP_5` |
| > 20 SMLV | 2.0% | `FSP_6` |

El motor aplica **un único tramo** (el más alto que cumpla la condición).

### 9.6 Ausencias

**Valor diario base para ausencias** según modalidad:

| Modalidad | `valor_dia` usado |
|---|---|
| FIJO | `empleado.salario_base / 30` |
| PRODUCCION | `max( (total_jornales + total_cosecha) / dias_productivos , smlv/30 )` |

> ⚠ **El divisor de PRODUCCION cambió: son los días TRABAJADOS, no `dias_periodo`.** El art. 176 dice *"tomando en cuenta solamente los días trabajados"*. Dividir entre 15 a quien trabajó 8 días reducía el valor del día al 53% y **subvaloraba las incapacidades hasta ese punto**. Efecto del cambio: las incapacidades y licencias **suben** en quincenas parcialmente trabajadas; los descuentos por ausencia no remunerada **también suben**, mismo fundamento pero desfavorable — de ahí el tope de la fila siguiente.

**Días que se cuentan por tipo de ausencia:**

| Tipo | Días a contar |
|---|---|
| Remunerada (incapacidad, licencias) | Días **calendario**, domingos incluidos — así se paga la EPS |
| No remunerada | Días calendario **menos los días de descanso que ya se perdieron** por el art. 173 num. 1 |

> **La exclusión es quirúrgica, no "solo días hábiles".** Un día de descanso sale del conteo **si y solo si** ese día ya tiene `resultado = PERDIDO_INASISTENCIA`. `PERMISO_NO_REMUNERADO` y `SUSPENSION_DISCIPLINARIA` suspenden el contrato (art. 51), su domingo queda `SUSPENDIDO` y nadie más lo cobra — excluirlo lo dejaría pagado dentro del `/30`.
>
> Verificación, ausencia de viernes a lunes cubriendo un domingo: `AUSENCIA_INJUSTIFICADA` → 3 días + 1 dominical perdido = **4**. `PERMISO_NO_REMUNERADO` → 4 días calendario + 0 dominicales = **4**. Mismo costo por vías distintas; ninguna regresión frente al comportamiento anterior.

> 🆕 **[2026-11-11] Un día con jornal o cosecha dentro de una ausencia remunerada se liquida como trabajado, no como licencia.** Las fechas productivas del período (las mismas de `dias_productivos`) se restan del conteo de toda ausencia remunerada de día completo, en las dos modalidades: la fila paga `dias_en_rango` = calendario − trabajados, lista los trabajados en `fechas_con_trabajo[]` y el preview emite `AUSENCIA_REMUNERADA_CON_TRABAJO_REGISTRADO` (§5.1). En una EPS por evento el día trabajado **parte el tramo** (`tramos[]` queda con un hueco) y **no corre la posición** de los siguientes: el escalón cuenta días calendario desde el inicio real de la incapacidad, así que quien trabajó el día 4 de un evento de 7 cobra los días 1-2 al 100 %, el 3 y del 5 al 7 al 66,67 %; `posicion_hasta` sigue siendo calendario y `dias_en_rango` cuenta los pagados. Si todo el tramo tiene trabajo, la fila no sale y el aviso sí. Los días con el flag `afecta_auxilio_transporte = false` tampoco "conservan" el auxilio ese día: entra por `dias_trabajados`. Antes (caso Dimas Villarreal, tenant 5, 16→31-mar-2026: paternidad del 16 al 30 y cosecha el 30) el 30 se pagaba dos veces y la licencia completa dejaba `dias_trabajados` en 0 (§9.1). La regla no toca las **no remuneradas**: a destajo ya no cobran nada (`SIN_PAGO`) y al FIJO le descuentan el día por el /30, que un jornal del mismo día no devuelve. Tampoco toca el desprendible de filas ya liquidadas más allá de mostrar `dias_en_rango` y `fechas_con_trabajo` con la misma regla, porque los totales persistidos no se recalculan.

| Tipo de ausencia | Modalidad | Efecto sobre el devengado |
|---|---|---|
| No remunerada (`PERMISO_NO_REMUNERADO`, `AUSENCIA_INJUSTIFICADA`, `SUSPENSION_DISCIPLINARIA`) | FIJO | Descuenta `valor_dia × días`; reduce `dias_trabajados` |
| `INCAPACIDAD_EPS` días 1–2 **del evento** | FIJO y PRODUCCION | Suma `max(valor_dia × 100 %, SMLV/30) × días` a `total_incapacidades` (a cargo del empleador); en FIJO **reduce `dias_trabajados`** |
| 🆕 `INCAPACIDAD_EPS` días 3–90 **del evento** | FIJO y PRODUCCION | Suma `max(valor_dia × porcentaje_pago, SMLV/30) × días`. `porcentaje_pago` es el de la **novedad** (legal 66,67 %, CST art. 227; la EPS reembolsa al empleador). *Hasta 2026-10-26 se ignoraba y mandaba la constante 66,67.* En FIJO **reduce `dias_trabajados`** |
| 🆕 `INCAPACIDAD_EPS` días 91+ **del evento** | FIJO y PRODUCCION | Suma `max(valor_dia × 50 %, SMLV/30) × días` (art. 227: la mitad del día 91 al 180). Si la novedad trae una tasa **mayor** que la legal (política de la empresa) se mantiene; una menor que 50 se respeta. Pasado el día 180 sigue al 50 % y avisa `INCAPACIDAD_EPS_SUPERA_180_DIAS` |
| `INCAPACIDAD_ARL`, licencias remuneradas, calamidad | FIJO | Suma `valor_dia × días × %pago` a `total_incapacidades`; **reduce `dias_trabajados`** |
| No remunerada | PRODUCCION | 🆕 **No descuenta nada (2026-11-10).** El día no produjo y el devengado ya no lo contiene (CST art. 53: la suspensión del art. 51 num. 4 libera al empleador del salario de ese lapso, cosa que a destajo ocurre sola). La fila sale `afecta: SIN_PAGO`, `valor_calculado: 0`, con `valor_dia` de referencia y `resumen`; `total_ausencias_descuento` queda en **0** y `dias_ausencia_descontados` sigue contando los días. *Hasta el 2026-11-10 emitía `valor_dia × días` como `DESCUENTO` topado al devengado [FIX D4], que ningún total restó nunca: era un negativo falso en pantalla.* |
| `INCAPACIDAD_ARL` / licencias remuneradas | PRODUCCION | Suma `valor_dia × días × %pago` a `total_incapacidades` |

> ⚠ **[FIX A] Las ausencias remuneradas del FIJO ahora también reducen `dias_trabajados`.** Esos días se pagan por su línea de incapacidad/licencia; dejarlos además dentro del `salario_base × días/30` los pagaba **dos veces** — un FIJO con 7 días de incapacidad en la quincena cobraba 21 días (14 de sueldo + 7 de incapacidad) en un período de 15, quedando por encima de una quincena perfecta. La reducción arrastra también el piso proporcional del IBC (que suma de vuelta `dias_ausencia_remunerados`, §9.4) y el prorrateo del subsidio de transporte, **salvo** los días de ausencias remuneradas cuyo motivo conserva el auxilio (`afecta_auxilio_transporte = false`), que desde PR-N6 vuelven a la base del subsidio (§9.3).

> ⚠ **[FIX B] La regla EPS 100%/66.67% se aplica por EVENTO, no por fila de ausencia.** Un evento = ausencias EPS **contiguas** del mismo empleado (la siguiente empieza a más tardar un día después de que termina la anterior); la posición del día se cuenta desde el inicio real del evento, aunque haya empezado en la quincena anterior. Dos consecuencias:
> 1. Siete ausencias de 1 día contiguas ya no cobran 7 días al 100% — son un evento de 7 días: 2 al 100% + 5 al 66.67%. La fila de `detalle_ausencias` resultante trae `ausencia_ids[]` con las filas agrupadas.
> 2. Una incapacidad que cruza el corte de quincena ya no reinicia sus 2 días al 100% en cada período: si los días 1-2 corrieron en la quincena anterior, en esta todo va al 66.67%.
>
> Los tramos EPS separados por 1 a 3 días **no se agrupan** (pueden ser eventos médicos distintos) pero generan la advertencia `INCAPACIDAD_EPS_POSIBLE_FRAGMENTACION` en `advertencias[]` del preview: si son la misma incapacidad registrada salteando el fin de semana, conviene consolidar el registro — por separado, cada tramo reinicia los 2 días al 100%.

> 🆕 **[2026-10-26] Escalón completo, piso del SMLV y desglose en el preview.** Tres correcciones sobre FIX B, todas en la posición del día dentro del evento:
> 1. **`porcentaje_pago` de la novedad gobierna los días 3–90.** Antes se ignoraba (siempre 66,67). Cada día toma la tasa de la fila que lo cubre, así que un evento armado con varias filas puede mezclar tasas. Una fila sin tasa usa el legal. El 100 % de los días 1–2 no depende de la tasa.
> 2. **Del día 91 al 180 baja al 50 %** (CST art. 227), salvo que la novedad traiga una tasa por encima de la legal (política de la empresa), que se mantiene. **No hace falta registrar aparte los días 91+ con 50 %**: la nómina lo hace sola. Pasado el día 180 sigue al 50 % y avisa.
> 3. **Piso del salario mínimo** (Sentencia C-543/2007): ningún día de incapacidad EPS se paga por debajo de `SMLV/30`. Quien gana el mínimo cobra el 100 % también desde el día 3 (el 66,67 % de su día queda por debajo del piso). El de PRODUCCION sin días productivos en la quincena (`valor_dia = 0`) ya no cobra cero. El piso **no** aplica a ARL ni a licencias (van al 100 %).
>
> **Desglose en `detalle_ausencias[]`** para que el preview explique la línea, sobre todo en incapacidades de 1 a 3 días, donde "66,67 %" con un valor al 100 % confundía:
> - `porcentaje_pago` sigue siendo la tasa de la novedad (la del wizard). Lo pagado está en **`tramos[]`**, una entrada por corrida de días con el mismo escalón, tasa y piso: `{tramo: EMPLEADOR | EPS | EPS_PROLONGADA, posicion_desde, posicion_hasta, fecha_desde, fecha_hasta, dias, porcentaje, valor_dia, valor_dia_pagado, piso_smlv, valor}`.
> - **`porcentaje_efectivo`**: promedio real pagado sobre `valor_dia × dias_en_rango` (100 en una incapacidad de 1 o 2 días; `null` si `valor_dia = 0`). **`valor_dia`** en todas las líneas remuneradas y de descuento.
> - **`dias_evento`**, **`posicion_desde`/`posicion_hasta`** (posición del tramo de este período dentro del evento completo), **`dias_empleador`**, **`dias_eps`**, **`dias_eps_prolongada`**, **`piso_smlv_aplicado`**.
> - **`resumen`**: frase lista para pintar debajo de la línea, p. ej. `Evento del 11/05/2026 al 13/05/2026 (3 días): días 1-2 al 100 % (a cargo del empleador) · día 3 al 66,67 % (EPS)`; con offset: `Evento del 28/04/2026 al 07/05/2026 (10 días): días 4-10 al 66,67 % (EPS)`; con piso: `… (EPS, pagados al mínimo diario por el piso del SMLV)`.
>
> **Guía de pantalla:** en la tabla de ausencias del preview, bajo cada línea `INCAPACIDAD_EPS` mostrar `resumen` y, desplegable, una subfila por `tramos[]` (`días N-M · % · valor día pagado · subtotal`), con la insignia "piso SMLV" cuando `piso_smlv` sea `true`. La columna "% pago" de la línea debe mostrar `porcentaje_efectivo`, no `porcentaje_pago`, o las dos ("66,67 % novedad · 88,89 % pagado").

> **Una `AUSENCIA_INJUSTIFICADA` ahora cuesta también el dominical de esa semana** (§9.9). Es el dato que más necesita quien registra ausencias: el mismo registro pasó a costar aproximadamente el doble. Un criterio laxo al registrarlas dejó de ser inocuo. 🆕 **Desde el 2026-12-21 vale también cuando el día no tiene planilla** (novedad registrada desde el módulo Novedades), igual que la `SUSPENSION_DISCIPLINARIA`; antes, sin planilla ese día, descontaba el día y conservaba el dominical. Si la falta cae en lunes al final de una quincena, el domingo se pierde en la quincena siguiente.

> **El art. 173 num. 3 anula el dominical de los días incapacitados.** `procesarAusencias` cuenta días calendario, así que una incapacidad EPS del 8 al 12 de mayo **ya paga el domingo 10** al 66.67%; añadirle el dominical sería exactamente el doble pago que el numeral prohíbe.

### 9.7 Horas extras y recargos

Ya snapshotteados en `horas_extra.valor_calculado` (boot logic de `App\Models\HoraExtra`). El service de nómina solo agrega los registros APROBADOS del rango, separándolos en dos columnas:

- `total_horas_extra` ← horas con `tipo_hora_extra.es_extra = true` (HED, HEN, HEDF, HENF).
- `total_recargos` ← recargos con `es_extra = false` (RN, HRD, RND).
- `total_recargo_nocturno` (PR-L8) ← **subconjunto** de `total_recargos`: solo el código `RN`, el recargo nocturno de la jornada **ordinaria**. No suma aparte ni entra dos veces al devengado; es una columna de desglose. Existe porque la base de vacaciones del CST art. 192 **incluye** el recargo nocturno ordinario y **excluye** `HRD`/`RND`, que son trabajo en día de descanso, y `total_recargos` los mezcla. Se escribe siempre al liquidar (`0.00` si no hubo RN); `null` significa "fila liquidada antes de PR-L8", y en ese caso el módulo de Liquidaciones lo aproxima desde `nomina_hora_extra_ref` y lo advierte con `RECARGO_NOCTURNO_APROXIMADO`.

La separación es necesaria para reportes legales (UGPP/DIAN) y para las **vacaciones** (CST art. 192: su base excluye el trabajo suplementario y el trabajo en días de descanso obligatorio; fase 4 del módulo Liquidaciones). Para **cesantías, intereses y prima** las dos columnas son salario (CST art. 127) y **ambas entran a la base prestacional**, junto con dominicales, festivos y recargo dominical: `BasePrestacionalService` toma `total_horas_extra + total_recargos + total_recargo_dominical` como "variables" y `total_dominicales + total_festivos` dentro del ordinario. Ver [API_LIQUIDACIONES.md](./API_LIQUIDACIONES.md) §4.1 y [PLAN_CESANTIAS_INTERESES.md](./PLAN_CESANTIAS_INTERESES.md) §6.4.

**Interacción con el recargo automático de dominicales (§9.9) — regla asimétrica por código:**

| Códigos APROBADOS ese día | Recargo automático | Por qué |
|---|---|---|
| `HRD` o `RND` | **suprimido** (`origen_recargo = HORA_EXTRA_MANUAL`) | Son las horas **ordinarias** del día de descanso. `HRD` tiene `paga_hora_completa = true`, así que su factor es `(1 + %)` por hora — el gemelo horario del `1.90` diario del FIJO. Sumar ambos duplica el trabajo ordinario del domingo. |
| solo `HEDF` o `HENF` | **se paga** | Son horas **más allá** de la jornada ordinaria. El recargo diario cubre la jornada ordinaria; suprimirlo dejaría el trabajo ordinario del domingo sin recargo. |
| ninguno | se paga | camino normal |

> Corrige la regla ingenua *"cualquier `aplica_festivo = true` suprime"*, que sub-pagaría a quien trabajó el domingo **y además** hizo extras.

> **El descanso NUNCA se suprime por horas extra.** La `HoraExtra` paga el TRABAJO (art. 179); el descanso paga el DESCANSO (art. 176). Son conceptos legalmente distintos y coexisten.

**Porcentajes del catálogo.** Los tres códigos que la Ley 2466 no tocó son fijos (HED 25, HEN 75, RN 35). Los cuatro de día de descanso se **derivan** del escalón legal vigente, aditivamente sobre la hora ordinaria:

| Código | Fórmula | Hoy (2026) | Desde 2027-07-01 |
|---|---|---|---|
| `HRD` | dominical | 90% | 100% |
| `HEDF` | dominical + 25 | 115% | 125% |
| `HENF` | dominical + 75 | 165% | 175% |
| `RND` | dominical + 35 | 125% | 135% |

`TipoHoraExtraSeeder` los calcula con el mismo método que el recargo automático de §9.9, así que las dos vías no pueden divergir. `TenantController` delega en el seeder al crear una finca: hay **una sola definición del catálogo** en todo el repo.

> ⚠ **`tipos_hora_extra` no tiene vigencia temporal.** Guarda UN porcentaje —el vigente hoy— y lo aplica a toda fecha, incluidas las anteriores al 2026-07-01 donde el parágrafo transitorio del art. 179 exige 80%. El recargo automático **no** lee esa tabla: resuelve el escalón por fecha del día (§9.9). Cuando ambas vías divergen, el preview emite `RECARGO_DOMINICAL_DESACTUALIZADO`.
>
> Como `horas_extra` snapshotea el porcentaje al registrarse, corregir el catálogo **no** corrige lo ya capturado — y eso es correcto: el histórico de una nómina cerrada no debe moverse solo. Para revisarlo: `php artisan nomina:sincronizar-catalogos --auditar-horas`.

### 9.8 Operarios de terceros — conceptos NO aplicables

Los operarios de terceros incluidos en una nómina **no** son sujeto de:
- §9.3 Subsidio de transporte
- §9.4 Salud y Pensión
- §9.5 Fondo de Solidaridad Pensional (FSP)
- §9.9 Descanso dominical, festivos y su recargo

Su devengado = Σ jornales APROBADOS + valor cosecha (gajos × promedio × precio). `total_neto = total_devengado` (sin ninguna deducción legal).

> **La exclusión del dominical es una DECISIÓN, no un olvido.** El descanso dominical lo debe el empleador, y el empleador del operario es el contratista, no la finca. Consecuencia a tener presente: si el grueso de los destajeros de una finca son operarios de tercero, el módulo de §9.9 cubre solo una fracción de su nómina.

Su liquidación completa con tarifa por labor, acta y registro de pago al contratista se realiza en el flujo de PR-4 (`POST /nominas/{id}/terceros/{tercero}/liquidar`).

### 9.9 Descanso dominical y festivos (CST arts. 172-179)

Aplica **solo a colaboradores propios**, en las dos modalidades. Lo calcula `App\Services\Nomina\DominicalFestivoService` a partir del calendario congelado en la nómina (§2.1).

> 🆕 **[2026-12-30] Un domingo o festivo fuera del contrato no se liquida.** Los días de descanso anteriores al ingreso (o posteriores al retiro) ya no entran al cálculo: no salen en `detalle_dominicales_festivos`, no se pagan y no cuentan en `dias_trabajados`. Antes solo se recortaban por contrato los días laborables de la ventana; el festivo previo al ingreso bajaba por la escalera hasta el promedio del período y el variable lo cobraba. Caso que lo motivó (tenant 1, nómina 149): contrato desde el 7-ene-2026, Año Nuevo pagado a $53.363 y 10 días en vez de 9. Sin contratos registrados no se filtra nada. Regla en `DominicalFestivoService::descansosDentroDelContrato()`. **No cambia el contrato de ningún endpoint.**

#### Las tres preguntas, que son independientes

| # | Pregunta | Norma | Naturaleza |
|---|---|---|---|
| 1 | ¿Cuánto vale el día? | art. 176 | una **tasa** |
| 2 | ¿Se paga o no? | art. 173 num. 1 | un **booleano** |
| 3 | ¿Hay recargo? | art. 179 | solo si además **trabajó** ese día |

Consecuencia útil: **faltar no diluye la tasa.** El destajero que produjo $400.000 en 5 de 6 días tiene `valor_dia_base = 80.000`, no 66.666 — el art. 176 dice *"tomando en cuenta solamente los días trabajados"*.

#### 1. Cuánto vale el día — escalera de fallbacks

Primer nivel con base positiva gana; se reporta en `origen_promedio`.

| # | `origen_promedio` | Cálculo |
|---|---|---|
| 1 | `SEMANA` | `Σ(jornales+cosecha de la ventana) / días productivos de la ventana` |
| 2 | `SEMANA_ANTERIOR` | Igual sobre la semana previa. **Un solo nivel, sin recursión.** |
| 3 | `PERIODO` | `(total_jornales + total_cosecha) / días productivos del período` |
| 4 | `SMLV` | `smlv / 30`, solo si el período tiene ≥1 día productivo |
| 5 | `CERO` | `0` — sin actividad en ninguna ventana |

Para **FIJO**: `valor_dia_base = salario_base / 30`, `origen = SALARIO_FIJO`, sin escalera.

> **[Revisión 2026-09-04] Tres cambios de negocio sobre la tasa del descanso de PRODUCCION** (el FIJO nunca usa la escalera; nada de esto lo toca):
>
> 1. **Piso SMLV retirado de los niveles 1–3.** Antes cada nivel aplicaba `max(promedio, smlv/30)`; ahora se paga el promedio **puro** (lectura literal del art. 176). El trabajador bajo el mínimo no pierde un peso — el `complemento_smlv` del período (§9.3) sigue garantizando `smlv × dias_trabajados/30`; quitar el piso solo re-atribuye. A quien sí le baja el pago es al destajero **por encima** del mínimo con una semana floja: su dominical es el promedio real, sin tope inferior. Nota legal: el piso era una interpretación conservadora derivada de los arts. 127/145 CST, no letra expresa; queda el rastro con las líneas originales comentadas en [DominicalFestivoService::resolverTasa](../app/Services/Nomina/DominicalFestivoService.php).
> 2. **Los niveles 2–4 de la escalera aplican SOLO a FESTIVOS.** Un `DOMINICAL` sin un solo día trabajado en su propia ventana Lun–Sáb vale **0** (`origen = CERO`), sin fallbacks: el dominical de una semana sin información anterior (quincena que arranca en viernes, ingreso nuevo) no se paga. El festivo sí baja por `SEMANA_ANTERIOR → PERIODO → SMLV`: el festivo en lunes tiene ventana vacía por definición y el art. 177 es el régimen generoso. *(Si la finca operó esa semana y el trabajador no apareció ni tiene novedad, el domingo sale `PERDIDO_INASISTENCIA`, no `PAGADO` a 0 — ver el punto 2 abajo. Si la finca no operó, `PAGADO` a 0.)*
> 3. **Un día PAGADO a $0 no cuenta como día trabajado.** `fechas_pagadas` y `dias_descanso_pagados` solo incluyen días con `valor_dia_base > 0`. Antes, un trabajador sin ninguna actividad en el período reportaba 2 "días trabajados" por sus descansos a $0 y cobraba `complemento_smlv` (y días de IBC en PILA) que nunca devengó. El detalle día por día (`detalle_dominicales_festivos` / `nomina_empleado_descanso`) sigue trayendo TODAS las filas, incluidas las de $0, para auditoría.
>
> El **piso del recargo** del art. 179 (tabla más abajo) no se tocó: estas decisiones cubren únicamente el valor del descanso.

**Ventana de referencia** — lunes a sábado de la semana del día, topada en el día anterior. **Nunca mira hacia adelante**, y esa es la propiedad que la hace usable: liquidar hoy o mañana da el mismo número.

| Día de descanso | Ventana |
|---|---|
| Domingo 10-may-2026 | `[04-may, 09-may]` — 6 días |
| Festivo **lunes** 13-jul-2026 | vacía → cae al nivel 2 |
| Festivo **viernes** 01-may-2026 | `[27-abr, 30-abr]` — 4 días |

> **La ventana produce una TASA, no un monto.** Los jornales del 27–30 abr se usan como dividendo y divisor; **ni un peso de ellos se suma a esta nómina**. `total_jornales` sigue acotado al rango de la nómina.

#### 2. Si se paga o no — art. 173 num. 1, todo o nada

```
festivosVentana = festivos ∩ ventana                          # art. 173 num. 4
faltaRegistrada = fechas con AUSENCIA_INJUSTIFICADA o SUSPENSION_DISCIPLINARIA vigente,
                  de día completo y con afecta_nomina = true  # 🆕 2026-12-21
diasLaborables  = |(fechas con Operacion APROBADA ∪ faltaRegistrada) en ventana, dentro del contrato| \ festivosVentana

si diasLaborables == 0:  derecho = true    # la finca no operó ⇒ disposición del empleador

noImputables = ausencias APROBADAS en ventana de tipo no imputable  (+ vacaciones)
computables  = |(fechasProductivas ∪ noImputables) ∩ ventana \ festivosVentana|
faltas       = max(0, diasLaborables − computables)
derecho      = (faltas == 0)
```

> **Nota histórica (2026-09-23/24).** Durante un día `diasLaborables` fue "todo día no festivo dentro del contrato, exista o no planilla". Un sábado sin planilla le costó el dominical a toda la nómina fija de una finca, y se volvió a la definición por planilla. Quien no tiene ni un registro en el período liquida en cero por la vía de [§9.1](#91-días-trabajados), no por esta.

> 🆕 **[2026-12-21] Una falta registrada vuelve laborable el día aunque no haya planilla.** La regla "sin planilla no hay falta" existe porque el sistema no distingue "la finca no abrió" de "nadie digitó" y resuelve a favor del trabajador. Con una `AUSENCIA_INJUSTIFICADA` o una `SUSPENSION_DISCIPLINARIA` aprobada esa duda no existe: el empleador dejó escrito que ese día debía presentarse y no lo hizo. Desde hoy ese día cuenta en `dias_laborables_ventana` y como falta **para ese colaborador**, en FIJO y en PRODUCCION; para los demás el día sigue sin ser laborable. Condiciones: novedad vigente (`APROBADA` o `LIQUIDADA`), de día completo, con `afecta_nomina = true` y dentro del contrato. Las excusas son las de siempre (jornal o cosecha ese día, otra novedad no imputable, vacaciones) y el festivo sigue saliendo de los dos lados. Los demás tipos **no** vuelven laborable un día sin planilla.
>
> Caso que lo motivó (tenant 6, Keiner Rodríguez, FIJO): ausencia injustificada registrada desde Novedades el **lunes 30-nov-2026**, día sin planilla. La quincena 16→30-nov descontó el día (14 días), pero la del 1→15-dic pagó el domingo 6 (`dias_laborables_ventana = 5`, `PAGADO`, 15 días): el día se saltaba antes de mirar la novedad. Con la regla nueva ese domingo sale `PERDIDO_INASISTENCIA` con `fechas_falta_injustificada = ["2026-11-30"]` y la quincena liquida 14. **No cambia el contrato de ningún endpoint**: mismos campos, otro resultado. Las filas `LIQUIDADO` que se reliquiden pueden bajar un día; las nóminas `CERRADA` conservan lo pagado.

**Es un `==`, no una división. Una falta y cinco producen el mismo cero.** El num. 1 es una lista cerrada de supuestos que *conservan* el derecho —no faltar, faltar por justa causa, o faltar por culpa o disposición del empleador— y quien no encaja en ninguno queda fuera de la hipótesis de la norma. El num. 5, que sí gradúa, regula otra cosa: la jornada parcial **pactada**, no la inasistencia.

**La regla es idéntica para FIJO y PRODUCCION.** El art. 173 no menciona modalidad en ninguno de sus cinco numerales; el art. 176 solo cambia cómo se calcula el **monto**. Lo que difiere es la mecánica contable:

| Falta 1 día hábil sin justa causa | Efecto |
|---|---|
| **PRODUCCION** | el domingo no se suma → `total_dominicales = 0` |
| **FIJO** | el domingo ya venía dentro del `/30` → `dias_trabajados` baja **2**, no 1 |

**Una falta NO le es imputable al trabajador cuando se cumple cualquiera de estas tres:**

1. **Por tipo** — `INCAPACIDAD_EPS`, `INCAPACIDAD_ARL`, `LICENCIA_MATERNIDAD`, `LICENCIA_PATERNIDAD`, `LICENCIA_LUTO`, `CALAMIDAD_DOMESTICA`, `PERMISO_REMUNERADO` (justa causa, num. 2) y `PERMISO_NO_REMUNERADO` (autorizada por el empleador). **`SUSPENSION_DISCIPLINARIA` sí cuenta como falta**: una sanción presupone una falta del trabajador ya establecida.
2. **Por bandera** — la ausencia está **APROBADA** y tiene **`afecta_nomina = false`**. Que alguien con autoridad la aprobara y además decidiera no descontarla es, por acto propio del empleador, el reconocimiento de que no es una inasistencia sancionable.

3. 🆕 **Por pago (2026-12-30)** — la ausencia tiene **`es_remunerada = true`**, sea del tipo que sea, salvo `AUSENCIA_INJUSTIFICADA` y `SUSPENSION_DISCIPLINARIA`. Si la nómina paga ese día como novedad, el empleador ya reconoció que no es una inasistencia: no puede pagarlo y a la vez cobrarle el domingo. Regla en `DominicalFestivoService::esNoImputable()`.

> 🆕 **Caso que motivó la tercera regla (tenant 1, nómina 149, 1→15-ene-2026).** La finca registró el **"Día de la familia"** (Ley 1857 de 2017) del viernes 2-ene con un motivo propio de tipo base `OTRO`, remunerado y con `afecta_nomina = true`. La nómina pagaba el día como "Otra novedad" y al mismo tiempo lo contaba como falta de la semana: 17 colaboradores perdieron el dominical del 4-ene (los FIJO, un día de sueldo), mientras que el único que ese día tenía un permiso **no** remunerado lo conservó. **No cambia el contrato de ningún endpoint**: mismos campos, otro resultado. Las filas `LIQUIDADO` de nóminas abiertas que se reliquiden pueden subir un día; las `CERRADA` conservan lo pagado. Un `OTRO` **no** remunerado con `afecta_nomina = true` sigue siendo falta.

> **La segunda regla es la que evita el error más caro.** El motivo **"Otro"** del catálogo base viene con `afecta_nomina = false`, y es al que echa mano el operario cuando no encuentra el motivo exacto. Sin esa rama, registrar "Otro" haría perder el dominical **en silencio**. Lo mismo con cualquier motivo que un tenant cree con esa bandera. Es una regla sobre un campo que el operario ya diligencia, no sobre una lista de tipos que hay que mantener sincronizada con el catálogo de cada tenant.

> ⚠ **Cuentan las ausencias APROBADAS y las LIQUIDADAS** (ver la tabla de §9.1). Una ausencia en `PENDIENTE` no justifica nada — el sistema no puede darla por buena antes de que alguien la apruebe. `pendientes_por_aprobar.ausencias` del preview (§5.1) es lo que avisa al liquidador **antes** de confirmar; si `total` es > 0, aprobar primero y volver a calcular. 🆕 **PR-N8:** desde el 2026-10-12 la fila además **no se puede liquidar** mientras haya una PENDIENTE de día completo en el período (`bloqueos[]` de §5.1, 409 `NOVEDADES_PENDIENTES_EN_PERIODO`), salvo las de planilla en BORRADOR.

> ⚠ **No aparecer en la planilla también es faltar.** No hace falta una novedad registrada: un día con `Operacion` APROBADA en el que el colaborador no tiene jornal ni cosecha ni ausencia es una falta imputable y hace perder el dominical de esa semana, en FIJO y en PRODUCCION por igual. `detalle_dominicales_festivos[].fechas_falta_injustificada` trae las fechas exactas que causaron la pérdida.

> ⚠ **"Día laborable" = día en que la FINCA operó, no día en que este trabajador fue convocado.** Consecuencia aceptada: el destajero al que no llamaron un día que la finca sí operó **pierde el dominical de esa semana**. Donde muerde en agro: cosecha por lotes con cuadrillas rotativas y destajeros de jornada parcial de facto. Señal de alarma: si el ratio `dias_descanso_perdidos / dias_descanso_pagados` de un tenant es alto y estable, no está midiendo ausentismo — está midiendo convocatoria parcial.

> **El festivo NUNCA se pierde por inasistencia.** El art. 177 prohíbe expresamente el descuento por falta al trabajo. Un trabajador puede perder el dominical de la semana y cobrar íntegro el festivo de esa **misma** semana. No es una inconsistencia: son dos artículos distintos. `dias_falta_injustificada` se registra igual, para que el auditor vea que se conocía.

**Un festivo que cae en domingo sale UNA sola vez**, bajo régimen `FESTIVO` y con `coincide_domingo = true`. El monto es idéntico (art. 177: *"se liquidará como para el descanso dominical"*); lo que cambia es la regla de descuento.

#### Los cuatro valores de `resultado`

| `resultado` | Significa | `valor_descanso` | ¿Resta días al FIJO? |
|---|---|---|---|
| `PAGADO` | Camino normal | `valor_dia_base` (0 en FIJO) | no |
| `PERDIDO_INASISTENCIA` | art. 173 num. 1 | `0` | **sí** |
| `SUSPENDIDO_INCAPACIDAD` | art. 173 num. 3 / contrato suspendido. **Pese al nombre, no es solo incapacidad**: ver `motivo` abajo | `0` | **no** |
| `SUSPENDIDO_VACACIONES` | Día dentro de unas vacaciones (PR-L8, arts. 186 y 192) | `0` | **no** (ya los restó `dias_vacaciones`) |

> ⚠ **`SUSPENDIDO` no es `PERDIDO`, y confundirlos le cuesta un día de salario a un incapacitado.** Los dos dan cero, pero solo `PERDIDO` entra en `dias_descanso_perdidos`. Un domingo dentro de una incapacidad EPS ya se paga por la vía de las ausencias; restarle además un día al `salario_base × dias/30` sería descontarle el domingo a quien está incapacitado. Cuando ambos caminos aplican a la vez, **gana el num. 3** (el resultado más conservador).

#### 🆕 `motivo` — qué novedad dejó el día sin descanso (2026-12-22)

`SUSPENDIDO_INCAPACIDAD` es un código histórico que cubre **toda** novedad que suspende el descanso, no solo las incapacidades. Mostrado tal cual, el liquidador leía "incapacidad" en el domingo de alguien que estaba de permiso. Para eso cada fila de `detalle_dominicales_festivos[]` (preview, §5.1) y de `detalle_descansos[]` (desprendible, §6.2) trae ahora **`motivo`**: el nombre de la novedad real.

| `resultado` | `motivo` | `observacion` |
|---|---|---|
| `SUSPENDIDO_INCAPACIDAD` | El nombre con el que la finca registró la novedad (el del catálogo de motivos; si no tiene, la etiqueta del tipo): `"Incapacidad EPS"`, `"Permiso no remunerado"`, `"Suspensión disciplinaria"`, `"Licencia de maternidad"`… | Empieza por el mismo nombre y dice por qué no hay descanso (abajo) |
| `SUSPENDIDO_VACACIONES` | `"Vacaciones"` | Cita el comprobante `VAC-n` (sin cambio) |
| `PAGADO`, `PERDIDO_INASISTENCIA` | `null` | Sin cambio |

La `observacion` de un `SUSPENDIDO_INCAPACIDAD` ya no es el texto legal genérico; depende de la novedad:

| Novedad | `observacion` |
|---|---|
| Incapacidad EPS / ARL, licencia de maternidad o paternidad | `"{motivo}: ese día se paga por la novedad, no como descanso remunerado (CST art. 173 num. 3)."` |
| Permiso no remunerado, suspensión disciplinaria | `"{motivo}: el contrato está suspendido ese día, no hay descanso remunerado (CST art. 51 y art. 173 num. 3)."` |

Ejemplo — domingo dentro de un permiso no remunerado:

```json
{ "fecha": "2026-05-10", "tipo": "DOMINICAL", "resultado": "SUSPENDIDO_INCAPACIDAD",
  "motivo": "Permiso no remunerado", "valor_descanso": 0,
  "observacion": "Permiso no remunerado: el contrato está suspendido ese día, no hay descanso remunerado (CST art. 51 y art. 173 num. 3)." }
```

**Para el front** (guía completa: [ENTREGA_FRONT_MOTIVO_DESCANSO_SUSPENDIDO.md](./ENTREGA_FRONT_MOTIVO_DESCANSO_SUSPENDIDO.md)): pintar `motivo` como rótulo del día cuando venga (en vez de traducir el código `resultado`) y `observacion` como detalle o tooltip. El código `resultado` **no cambia**: sigue sirviendo para el color/ícono y para distinguir suspendido de perdido.

- **Qué novedades suspenden el descanso:** `INCAPACIDAD_EPS`, `INCAPACIDAD_ARL`, `LICENCIA_MATERNIDAD`, `LICENCIA_PATERNIDAD`, `PERMISO_NO_REMUNERADO` y `SUSPENSION_DISCIPLINARIA`, vigentes (APROBADA o LIQUIDADA), de día completo y con `afecta_nomina = true`. Un **permiso remunerado**, una licencia de luto o una calamidad **no** suspenden: ese domingo sale `PAGADO` con `motivo: null`.
- **Varias novedades el mismo día:** se nombra la primera por fecha de inicio.
- **Filas liquidadas antes del 2026-12-22:** `detalle_descansos[].motivo` llega `null` y su `observacion` conserva el texto genérico anterior (la traza no se recalcula). El front debe caer al rótulo del código; **no** debe rotularlo "Incapacidad" a secas — usar algo neutro como "Descanso suspendido". Reliquidar la fila (nómina abierta) lo completa.
- Migración: `2026_12_22_000002_add_motivo_to_nomina_empleado_descanso.php` (columna `motivo`, nullable). No cambia ningún valor liquidado.

> **`SUSPENDIDO_VACACIONES` gana sobre todos los demás.** El módulo de Liquidaciones ya remuneró ese día calendario dentro del valor de las vacaciones (CST art. 192), así que no se paga aquí, no se pierde y no genera recargo aunque haya un jornal registrado (`origen_recargo = EN_VACACIONES`; la advertencia sale por `VACACIONES_CON_TRABAJO_REGISTRADO`). Su `observacion` cita el comprobante: *"CST arts. 186 y 192: día dentro de las vacaciones remuneradas (comprobante VAC-1)…"*.

#### 3. El recargo — art. 179, factores por modalidad

Porcentaje **por fecha del día**, no por fecha de la nómina (parágrafo transitorio, Ley 2466 de 2025 art. 14):

| Fecha del día | % |
|---|---|
| < 2025-07-01 | 75% |
| < 2026-07-01 | 80% |
| < 2027-07-01 | 90% |
| ≥ 2027-07-01 | 100% |

> Una nómina 26-jun → 10-jul-2027 aplica **90% a los días de junio y 100% a los de julio**. Resolverlo por `fecha_fin` sería incorrecto.

| Modalidad | `base_recargo` | Factor | Con 90% |
|---|---|---|---|
| **FIJO** | `salario_base / 30` | **`1 + %/100`** | `1.90 × valor_día` |
| **PRODUCCION** | `devengado del día`, piso `smlv/30` | **`%/100`** | `0.90 × devengado_del_día` |

> **Por qué `1 + %` para FIJO y `%` a secas para PRODUCCION** — el punto que más se malinterpreta. En PRODUCCION, `total_jornales`/`total_cosecha` **ya sumaron el 100%** de lo producido ese domingo (están acotados por fecha, sin filtro de día de la semana). Ese 100% **es** *"el salario ordinario en proporción a las horas laboradas"* del art. 179; aplicar `1 + %` pagaría el trabajo dos veces.

**Ejemplo (PRODUCCION, recargo 90%):**

```
Semana L-S: produjo $360.000 en 6 días
Domingo:    cosechó $80.000

Descanso dominical (art. 176)     360.000 / 6 = $ 60.000   → total_dominicales
Producción del domingo (ya en total_cosecha)  = $ 80.000
Recargo 90% s/ producción          80.000 × 0,90 = $ 72.000 → total_recargo_dominical
                                                  ──────────
                              Total del domingo    $212.000
```

#### Clasificación (art. 179 par. 1)

`clasificacion_descanso` cuenta los días de descanso **trabajados** en el **mes calendario completo** de `fecha_fin`: `≥3 ⇒ HABITUAL`, `1-2 ⇒ OCASIONAL`, `0 ⇒ NINGUNO`. Se cuenta por mes y no por quincena porque una quincena nunca contiene 3 domingos. Informativo: el `HABITUAL` genera además descanso compensatorio (art. 181), que **este módulo no gestiona**.

#### Interruptor

`tenant_config.liquida_dominicales` (default `true`) apaga el módulo por completo. Existe solo para reproducir liquidaciones históricas: dejarlo en `false` es enviar a producción un cálculo conocidamente ilegal.

#### Vacaciones y la tasa del art. 176

Un día de vacación del **sistema** cuenta en la ventana de referencia con su `valor_dia`, como si se hubiera prestado el servicio. Sin esa regla, el domingo siguiente a una semana entera de vacaciones caería en `ORIGEN_CERO` y valdría 0 justo por haber salido a descansar. Una vacación de `origen = HISTORICO` (valor 0) cubre el día para la asistencia pero **no** entra al promedio: no diluye la tasa. Y un día de vacación nunca cuenta como falta en la condición del num. 1.

### 9.10 Vacaciones — neutralización (PR-L8) o pago (PR-L15)

> **Ajuste A (2026-10-07, [API_LIQUIDACIONES.md](API_LIQUIDACIONES.md) v1.11 §10.15):** una vacación `modo_pago = DIRECTO` ya **no** se paga bruta: el comprobante del módulo descuenta salud, pensión y FSP del trabajador sobre el disfrute con las mismas tasas y tramos de `nomina_concepto` que usa esta nómina, y paga el neto. La nómina no cambia en `DIRECTO` (sigue solo neutralizando, sin devengado ni IBC por esos días); lo que cambia es que el neto del mes para el trabajador es ahora **el mismo** en los dos modos (ejemplo B al mínimo: 1.710.470,60) y que el IBC de los días de vacación `DIRECTO` queda en el comprobante, no en la nómina, para la PILA del mes.

Las vacaciones las liquida el módulo de Liquidaciones ([API_LIQUIDACIONES.md §10](./API_LIQUIDACIONES.md)), con comprobante propio `VAC-n`, y desde PR-L15 cada vacación dice cómo se paga (`modo_pago`). Con **`DIRECTO`** el módulo la paga y **la nómina no crea ningún devengado por ella**: solo deja de pagar lo que ya se pagó. Con **`NOMINA`** la nómina además **paga su tramo** con el `valor_dia` que congeló el comprobante (nunca recalcula la base): es el molde de las incapacidades remuneradas (`total_remunerado` en el devengado y en el IBC, sus días fuera de `dias_trabajados` y de vuelta al piso). Las reglas de neutralización aplican en los dos modos.

| Regla | Efecto |
|---|---|
| **`NOMINA`: la nómina paga el tramo** (PR-L15) | `total_vacaciones = Σ valor_dia × días comerciales del tramo` de las vacaciones `NOMINA` todavía `APROBADA` que tocan el período; entra a `total_devengado` y al IBC; sus días vuelven al piso del tope (§9.4). Una `PAGADA` (p. ej. por saldo manual) solo se neutraliza. |
| **`NOMINA`: compensación en dinero** (PR-L15) | `total_vacaciones_compensadas = valor_dinero` de la vacación cuyo `fecha_inicio` cae en el período (CST 189): fuera de `total_devengado` y del IBC, dentro de `total_neto` (como el subsidio). |
| **`NOMINA`: el cierre paga** (PR-L15) | `POST nominas/{id}/cerrar` acumula `vacaciones.total_pagado` con los tramos que las filas liquidaron y deja la vacación `PAGADA` al completar el total (§6.1, paso 7-ter); 409 `VACACIONES_DESACTUALIZADAS_EN_NOMINA` si un tramo ya no coincide con la vacación. |
| Los días de vacación (todo origen) no son faltas | No entran a `dias_injustificados` ni hacen perder el dominical (§9.1). |
| FIJO: `dias_trabajados −= dias_vacaciones` | El salario y el auxilio se prorratean por los días restantes (§9.2, §9.3). |
| FIJO: el tope del IBC también descuenta esos días | Sin esto, un FIJO de vacaciones toda la quincena tendría devengado 0 y deducciones sobre el piso del SMLV: neto negativo. Su IBC y sus aportes por los días de vacación se gestionan en PILA, fuera del módulo. |
| PRODUCCION | Sin cambios: esos días no son productivos y ni el complemento del SMLV ni el auxilio los ven. |
| Domingo o festivo dentro del rango | `SUSPENDIDO_VACACIONES` (§9.9): sin valor, sin pérdida y sin recargo. |
| Jornal o cosecha en un día de vacación | Se paga igual y se advierte con `VACACIONES_CON_TRABAJO_REGISTRADO` (§5.1); en un día que esta nómina paga (`NOMINA`) la advertencia lleva `doble_pago: true`. 🆕 **PR-V2:** la advertencia sugiere la fecha de reintegro y enlaza la interrupción de la vacación ([API_LIQUIDACIONES.md §10.16](./API_LIQUIDACIONES.md)), y el cierre responde 409 `NOMINA_CON_VACACION_TRABAJADA` (forzable con motivo) hasta interrumpir la vacación o corregir la planilla (§6.1, 3-ter). Una vacación interrumpida deja de neutralizar los días devueltos: vuelven a ser trabajados, faltas o dominical según la planilla. |
| Cierre de la nómina | Fija `vacaciones.nomina_id` en las vacaciones del sistema cuya `fecha_fin` cae en el rango (§6.1) y, en `NOMINA`, paga los tramos (7-ter). |
| Desprendible | `DIRECTO`: línea informativa sin valor; `NOMINA`: línea valorizada + compensación (§6.3). |
| Cesantías y prima | El agregador de nóminas cerradas resta `total_vacaciones` del ordinario del FIJO: el disfrute entra una sola vez, por la fuente `VACACION` ([API_LIQUIDACIONES.md §10.12](./API_LIQUIDACIONES.md)). |

**Conteo.** `dias_vacaciones` usa la convención comercial de 360 (`App\Support\Dias360`): el día 31 aporta 0, igual que el `salario/30` que hay que compensar. Las vacaciones liquidadas antes de PR-L15 pagaron los días **calendario**, así que una que incluye un 31 pagó un día más de los que la nómina resta ([PLAN_VACACIONES.md](./PLAN_VACACIONES.md) §14). **Desde PR-L15 (D1) el módulo liquida con la misma convención** (`vacaciones.dias_pago`): 16..31-oct son 15 días tanto para restar como para pagar, y salario + vacaciones suman siempre 15/30 por período, en los dos modos.

**Una vacación que cruza dos quincenas** se neutraliza en ambas, cada una con su tramo recortado; `nomina_id` lo fija la que contiene `fecha_fin`. En `NOMINA` cada quincena paga su tramo (11 + 7 días en el ejemplo B) y la que **completa** el total la deja `PAGADA` (puede ser la Q2 antes que la Q1).

**Override manual de días del FIJO.** `POST /nomina-empleado/{id}/liquidar` con `dias_trabajados` se topa en `días del rango − dias_vacaciones`: el override no puede volver a cobrar como salario unos días que ya se pagan como vacaciones (422 de validación con el mensaje del tope). El disfrute pagado en nómina no depende del override.

**Totales de la nómina.** `total_fijos` / `total_variables` (Σ `total_devengado`) incluyen el disfrute pagado; `total_general` (Σ `total_neto`) incluye además la compensación en dinero.

**Invariante.** Sin filas en `vacaciones`, todo lo anterior es un no-op: `dias_vacaciones = 0`, `detalle_vacaciones = []` y ningún cálculo de nómina cambia respecto a la versión anterior. **Y sin vacaciones `NOMINA`** (todas `DIRECTO`, como toda vacación anterior a PR-L15) `total_vacaciones`, `total_vacaciones_compensadas` y `dias_vacaciones_pagados` valen 0 y el resultado es el de PR-L8.

---

## 10. Estados y transiciones

### 10.1 Nómina

```
                          1.ª fila liquidada                 última fila liquidada
       ┌── crear ──▶ BORRADOR ─────────────────▶ EN_PROGRESO ─────────────────────▶ CERRADA (inmutable)
START ─┘                ▲                            │      (cierre automático; si se       "Finalizada" en UI
                        └────────────────────────────┘       bloquea, POST /cerrar)
                  vacaciones devuelve la única fila
                  liquidada a PENDIENTE
```

Las transiciones viven en `EstadoNominaService` (BORRADOR ↔ EN_PROGRESO, estado derivado de las filas: EN_PROGRESO si hay al menos una LIQUIDADO) y `CierreAutomaticoNominaService` (→ CERRADA). Para los demás módulos (Liquidaciones, Vacaciones, Novedades, Festivos) `EN_PROGRESO` es "no cerrada", igual que `BORRADOR`: todos consultan `estado = 'CERRADA'` / `<> 'CERRADA'`.

| Acción | BORRADOR | EN_PROGRESO | CERRADA |
|---|---|---|---|
| `PUT /nominas/{id}` | ✅ | ❌ `NOMINA_CON_LIQUIDADOS` | ❌ `NOMINA_CERRADA` |
| `DELETE /nominas/{id}` | ✅ | ❌ `NOMINA_CON_LIQUIDADOS` | ❌ |
| `POST /nominas/{id}/empleados` | ✅ | ✅ | ❌ |
| `POST /nomina-empleado/{id}/liquidar` | ✅ (→ EN_PROGRESO) | ✅ (la última → CERRADA) | ❌ `NOMINA_CERRADA` |
| `POST /nominas/{id}/cerrar` | ❌ `NOMINA_CON_PENDIENTES` | ✅ (si todos LIQUIDADOS y sin bloqueos) | ❌ |
| `GET .../desprendible/*` | — | ✅ (si empleado LIQUIDADO) | ✅ |

### 10.2 NominaEmpleado

```
       ┌──── agregar ──▶ PENDIENTE ──── liquidar ────▶ LIQUIDADO
START ─┘                      │
                              └── re-liquidar ◀──── (si nómina no CERRADA)
```

| Acción | PENDIENTE | LIQUIDADO |
|---|---|---|
| `POST /liquidar` | ✅ | ❌ (usar `PUT /liquidacion` para re-liquidar) |
| `PUT /liquidacion` | ✅ | ✅ (solo si nómina no CERRADA) |
| `DELETE /nomina-empleado/{id}` | ✅ | ❌ `EMPLEADO_LIQUIDADO` |
| `GET /desprendible` | ❌ `EMPLEADO_NO_LIQUIDADO` | ✅ |

---

## 11. Snapshots

Una nómina CERRADA debe ser reproducible años después aunque la BD cambie. Los snapshots se toman en **tres momentos distintos**, y el momento es parte de la garantía:

| Momento | Qué se congela | Por qué ahí |
|---|---|---|
| **Al CREAR la nómina** | `nominas.festivos_snapshot` + `festivos_hash` | Si se tomara al cierre, empleados liquidados en días distintos podrían calcularse contra calendarios distintos si alguien editó el calendario a mitad del borrador. Al crear, **todos** se liquidan contra el mismo calendario por construcción. |
| **Al LIQUIDAR** | `nomina_empleado_descanso` (una fila por día de descanso) | La ventana de referencia del art. 176 vive **fuera** del rango de la nómina y puede pertenecer a una quincena ya cerrada. Si esa planilla se corrige después, re-liquidar daría otro número; congelar la tasa aquí preserva el monto realmente pagado. |
| **Al CERRAR** | las tablas `*_ref` de abajo | Fuentes que pertenecen al propio período. |

> **`nomina_jornal_ref` (2026-11-28):** `valor_snapshot` sigue siendo el valor **registrado** del jornal; `valor_pagado` es lo que la nómina pagó por él (`0.00` si fue absorbido por otro `JORNAL_FIJO` del mismo día), `tipo_pago` la modalidad y `absorbido_por_jornal_id` el jornal que pagó ese día. `Σ valor_pagado = nomina_empleado.total_jornales`. En cierres anteriores las tres columnas son `NULL` (léase `valor_pagado = valor_snapshot`).

> ⚠ La frase *"estas tablas nunca se rellenan durante el editor de liquidación"* ya **no** aplica a todo: `nomina_empleado_descanso` se escribe al liquidar, con `delete()` + reescritura para soportar re-liquidación.

**`festivos_hash`** (sha256 de las fechas ordenadas, unidas por `|`) responde barato una pregunta cara: *¿el calendario cambió después de cerrar esta nómina?* — sin recalcular nada y sin alterarla. Solo depende de las FECHAS: renombrar un festivo no mueve un peso, y un hash que se moviera por eso daría falsas alarmas.

**Sin backfill.** `festivos_snapshot IS NULL` significa literalmente *"esta nómina se liquidó antes de que existiera el calendario"*. Inventarle un snapshot sería falsificar historia.

**Al cerrar** se persisten además:

| Tabla | Qué guarda | Por qué |
|---|---|---|
| `nomina_jornal_ref` | (jornal_id, valor_snapshot) | Si alguien edita el jornal después, la nómina vieja conserva el valor. |
| `nomina_cosecha_ref` | (cosecha_cuadrilla_id, valor_snapshot, promedio_promedios_snapshot) | Idem para la cuadrilla de cosecha. `promedio_promedios_snapshot` usa `nomina_promedio_lote.promedio_efectivo` si existe, o el promedio automático del período (§4.1). |
| `nomina_hora_extra_ref` | (hora_extra_id, valor_snapshot) | Idem para horas extras. |
| `nomina_promedio_lote` | (nomina_id, lote_id, promedio_auto, promedio_manual, promedio_efectivo) | Override manual del admin para el promedio de un lote, discriminado por nómina. Tiene prioridad sobre el promedio automático de `promedio_lote` en todos los cálculos de pago y de cierre. |
| `nomina_empleado.cargo_snapshot` | string | Si el empleado cambia de cargo, el desprendible histórico sigue diciendo el cargo correcto. |
| `nomina_empleado.predio_snapshot` | string | Idem para la "FINCA" del desprendible. |
| `nomina_empleado.salario_minimo_snapshot` | decimal | Permite recalcular topes legales con el SMLV vigente al momento. Desde 2026-12-14 es el salario mínimo **del año de la nómina** (§5.1 `parametros_legales`). |
| `nomina_empleado.auxilio_transporte_snapshot` | decimal, nullable | 🆕 2026-12-14. Auxilio de transporte **mensual** con el que se liquidó la fila (`subsidio_transporte` es lo pagado, ya prorrateado). Se escribe **al liquidar**. `NULL` = fila anterior al cambio. |
| `nomina_empleado.dias_vacaciones` / `.detalle_vacaciones` | smallint / jsonb | PR-L8: días del período neutralizados y su traza con el comprobante `VAC-n`. Se escriben **al liquidar**, no al cerrar, por el mismo motivo que el descanso: si la vacación se anula o se vuelve a liquidar después, el desprendible debe seguir diciendo lo que se pagó. `detalle_vacaciones` en `null` = fila anterior a PR-L8; `[]` = no hubo vacaciones. |
| `nomina_empleado.total_recargo_nocturno` | decimal | PR-L8: el recargo nocturno de jornada ordinaria (RN) que ya está dentro de `total_recargos`, separado porque la base de vacaciones del art. 192 lo incluye y a HRD/RND no (§9.7). `null` = fila anterior a PR-L8. |
| `nomina_empleado.total_vacaciones` / `.total_vacaciones_compensadas` | decimal, default 0 | PR-L15: disfrute de vacaciones `modo_pago = NOMINA` pagado por **esta** nómina (salario, dentro de `total_devengado` y del IBC) y compensación en dinero pagada aquí (fuera del devengado, dentro del neto). Se escriben **al liquidar**; el cierre paga leyendo los tramos `pagada_aqui` de `detalle_vacaciones` (§6.1). **Sin backfill:** 0 = fila anterior a PR-L15 o vacación `DIRECTO`. |
| `nomina_empleado.dias_auxilio` | smallint, nullable | PR-N6: base del prorrateo de `subsidio_transporte` (`dias_trabajados` + días de ausencias remuneradas que conservan el auxilio, §9.3). Se escribe **al liquidar**, siempre, en filas nuevas; **sin backfill**: `NULL` = fila anterior a PR-N6, en la que la base fue `dias_trabajados`. El desprendible lo imprime como `SUBSIDIO TRANSPORTE (n DÍA(S))`. |
| `nomina_empleado.deducciones_legales_excluidas` / `.deducciones_excluidas_motivo` / `.deducciones_excluidas_por` / `.deducciones_excluidas_at` | jsonb / string(500) / FK users / timestamp, todas nullable | 🆕 2026-12-30. Deducciones legales que **no** se descontaron por decisión manual (§9.4). El jsonb trae una línea por deducción: `{clave, codigo, concepto_id, nombre, porcentaje, base, valor_no_descontado}`. `_por` y `_at` son de quien **tomó la decisión**, que puede no ser quien liquidó la fila la última vez (`liquidado_por`): reliquidar sin cambiar la lista no los mueve. Se escriben **al liquidar**. Las cuatro en `NULL` = se descontó todo lo de ley (toda fila anterior al cambio). |
| `nomina_empleado.salario_contractual_snapshot` | decimal, nullable | Salario contractual (`empleados.salario_base`) al **agregar** el colaborador a la nómina y de nuevo al **liquidar**. `salario_base` de esta tabla es el devengado proporcional, así que sin esta columna no queda rastro del salario del contrato en cada nómina. La consume el módulo Liquidaciones para el CST art. 253 ("último salario si no varió en los tres últimos meses"). **Sin backfill:** `NULL` = la nómina se liquidó antes de que existiera la columna. No participa en ningún cálculo de nómina. |
| `ausencias.nomina_id` + `ausencias.estado=LIQUIDADA` | FK + flag | Bloquea la edición de ausencias ya liquidadas. |
| `horas_extra.nomina_id` + `horas_extra.estado=LIQUIDADA` | FK + flag | Idem para horas extras. |

Estas tablas (las `*_ref`) se crean **solo al cerrar la nómina**, en una sola transacción dentro de `CerrarNominaService`. `nomina_empleado_descanso` es la excepción documentada arriba.

---

## 12. Flujo de ejemplo completo (cURL)

```bash
TOKEN="eyJ..."
TENANT="1"
BASE="https://api.example.com/api/v1/tenant"
H=(-H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: $TENANT" -H "Content-Type: application/json")

# 1. Crear nómina QUINCENAL (1ª quincena de mayo 2026)
curl -X POST "$BASE/nominas" "${H[@]}" -d '{
  "mes": 5, "anio": 2026, "periodicidad": "QUINCENAL", "quincena": 1
}'
# → 201 { "data": { "id": 12, "fecha_inicio": "2026-05-01", "fecha_fin": "2026-05-15", "estado": "BORRADOR" } }

# 2. Listar empleados disponibles
curl "$BASE/nominas/12/empleados-disponibles" "${H[@]}"
# → { "data": [ { "id": 5, "nombre_completo": "...", "modalidad_pago": "FIJO", "salario_base": 1500000 } ] }

# 3. Agregar 3 empleados
curl -X POST "$BASE/nominas/12/empleados" "${H[@]}" -d '{
  "empleado_ids": [5, 10, 11]
}'

# 4. (Paso 3) Verificar cosechas vs extractora
curl "$BASE/nominas/12/validar-cosecha" "${H[@]}"
# → { "data": { "total_kg_colaboradores": 3330, "total_kg_extractora": 3330, "diferencia_kg": 0,
#               "promedios_por_lote": [...], "detalle_por_colaborador": [{..., "cosechas": [...]}] } }

# 4a. Ajustar promedio de un lote y refrescar bundle
curl -X PUT "$BASE/nominas/12/promedios-lote/3" "${H[@]}" -d '{ "promedio": 18.50 }'
# → { "data": { "lote_id": 3, "promedio_auto": 14.53, "promedio_manual": 18.50, "promedio_efectivo": 18.50 } }
curl "$BASE/nominas/12/validar-cosecha" "${H[@]}"
# → diferencia_kg actualizada con el nuevo promedio_efectivo

# 4b. Confirmar validación de cosecha (requerido antes de cerrar si hay cosechas)
curl -X POST "$BASE/nominas/12/validar-cosecha/confirmar" "${H[@]}"

# 5. Preview del cálculo del empleado #5 (FIJO)
curl "$BASE/nomina-empleado/45/preview" "${H[@]}"
# → muestra devengado, deducciones legales propuestas, neto

# 6. Liquidar empleado #5
curl -X POST "$BASE/nomina-empleado/45/liquidar" "${H[@]}" -d '{
  "dias_trabajados": 15,
  "bonificaciones": [],
  "deducciones_voluntarias": []
}'

# 6a. Para empleado VARIABLE: ver resumen de trabajo antes de liquidar
curl "$BASE/nomina-empleado/46/resumen-trabajo" "${H[@]}"
# → tablas de cosecha/plateo/poda/sanidad agrupadas

# 6b. Liquidar empleado VARIABLE con un descuento de adelanto
curl -X POST "$BASE/nomina-empleado/46/liquidar" "${H[@]}" -d '{
  "deducciones_voluntarias": [
    { "concepto_id": 17, "valor": 50000, "observacion": "Adelanto del 1 de mayo" }
  ]
}'

# 7. La liquidación de la última fila PENDIENTE (6b) cerró la nómina sola:
# → 200 { ..., "cierre_automatico": { "intentado": true, "cerrada": true, "estado": "CERRADA", ... } }
# Solo si vino "cerrada": false (p. ej. code NOMINA_VALIDACION_COSECHA_REQUERIDA) y el
# bloqueo se resolvió después, cerrar a mano:
curl -X POST "$BASE/nominas/12/cerrar" "${H[@]}"
# → 200 { "data": { "estado": "CERRADA", "cerrada_at": "..." } }

# 8. Descargar desprendible PDF del empleado #5
curl "$BASE/nomina-empleado/45/desprendible/pdf" "${H[@]}" -o desprendible_maria.pdf

# 9. Generar URL para WhatsApp
curl -X POST "$BASE/nomina-empleado/45/desprendible/whatsapp" "${H[@]}"
# → { "data": { "url": "https://...", "expires_at": "..." } }

# 10. Ver indicadores (opcionalmente filtrados)
curl "$BASE/nominas/indicadores" "${H[@]}"
curl "$BASE/nominas/indicadores?anio=2026&mes=7" "${H[@]}"
# → { "data": { "total_nominas": 1, "total_periodos": 1, "borradores": 0, "en_progreso": 0, "cerradas": 1,
#              "total_colaboradores": 3300000, "total_terceros": 875000,
#              "neto_pagar": 4175000, "pendiente_pagar": 0,
#              "total_devengado": 4175000 }, "meta": { "filtros": {"anio":2026,"mes":7} } }
```

---

## 13. Recomendaciones de implementación frontend

- **Re-fetch del preview**: cuando el operador edita "Días trabajados" en el editor de liquidación, vuelve a llamar `GET /preview` (o re-calcula localmente con la fórmula). Esto mantiene el "Total Neto" actualizado en vivo.
- **Re-liquidación**: si el operador cierra el modal de liquidación sin guardar y luego vuelve a abrirlo de un empleado ya LIQUIDADO, carga `GET /desprendible` (no `/preview`) para **mostrar** lo que se guardó. Para **modificar** (`PUT /liquidacion`), abre el editor con `GET /preview`: desde 2026-11-19 su bloque de préstamos vuelve a proponer lo que esa fila aplicó (`aplicada_en_esta_liquidacion` / `saldado_en_esta_liquidacion`, §5.1) y las demás filas manuales se reconstruyen desde `desprendible.liquidacion.bonificaciones[]` y `deducciones[]` con `es_manual: true` y `prestamo_id: null` (§6.2). Guía completa: [ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md §4.4](./ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md).
- **Cuota del préstamo aplicada por defecto** (2026-11-19): el editor entra con cada `prestamos_pendientes[]` que tenga `aplicar_por_defecto: true` (la del período y las atrasadas, `atrasada: true`) ya restada del neto (`total_neto_propuesto_con_prestamos`) y un botón **Quitar**; una cuota quitada **no se envía** (nunca con `valor: 0`, que responde 422 `PRESTAMO_VALOR_NO_COINCIDE`). "Saldar todo" y la cuota del mismo préstamo son excluyentes. [ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md](./ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md).
- **Cards superiores del detalle de nómina**: tras cada `POST /liquidar`, recarga `GET /nominas/{id}` para que los totales sumen lo recién liquidado.
- **Tabla "Nóminas Creadas"**: pintar `resumen.devengado`, `resumen.deducciones`, `resumen.neto` y `resumen.liquidados_count / resumen.empleados_count` de `GET /nominas` ([§2.2](#22-listado-tabla-nóminas-creadas)), y etiquetar "(est.)" solo cuando `resumen.estimado = true`. **No** llamar `GET /nominas/{id}` por fila ni sumar `salario_base` en el cliente: ese campo es una proyección sin auxilio ni deducciones y, en los operarios, es el acta del contratista. Las cards superiores ("Pagado a colaboradores", "Pagado a terceros", "Neto", "Pendiente") salen de `GET /nominas/indicadores` ([§2.3](#23-indicadores-cards-superiores)), no de la suma de la tabla.
- **Estados de la nómina en UI**: `BORRADOR` → badge "En borrador", `EN_PROGRESO` → "En progreso", `CERRADA` → "Finalizada". El filtro del listado acepta los tres códigos.
- **Bloqueo de UI por estado**:
  - Si `nomina.estado=CERRADA`: oculta botones de editar/liquidar/eliminar; deja solo "Ver" y "Descargar PDF".
  - Si `empleado.estado=LIQUIDADO` y nómina no CERRADA: muestra "Re-liquidar" + "Ver desprendible".
- **Cierre automático** ([§6.1](#61-cerrar-nómina)): tras cada `POST /liquidar` / `PUT /liquidacion` / liquidar acta, leer `cierre_automatico`. Con `cerrada: true`, mostrar "Nómina finalizada" y refrescar el detalle (ya es inmutable). Con `intentado: true` y `cerrada: false`, mostrar `message` y la acción según `code` (re-liquidar `detalle.nomina_empleado_ids`, liquidar el acta del tercero, confirmar la cosecha y luego "Cerrar"). Al liquidar la **última** fila PENDIENTE, advertir antes que la nómina se cerrará y no se podrá modificar. El botón "Cerrar" manual solo hace falta cuando `estado = EN_PROGRESO`, no quedan pendientes y `bloqueos_cierre` (checklist) está vacío.
- **Subsidio de transporte**: no es editable. El editor lo muestra como readonly en "Devengado" cuando aplica.
- **Bonificaciones**: la UI permite varias por fila. 🆕 2026-12-14: cada una puede elegir un concepto del catálogo de la finca (`concepto_id`, §5.3 y §8.2) o seguir siendo texto libre; las libres se consolidan bajo el código genérico `BONIFICACION` con `observacion` distinta por fila. Para mostrarlas usar `etiqueta` (§6.2). Guía: [ENTREGA_FRONT_BONIFICACIONES_CON_CONCEPTO.md](./ENTREGA_FRONT_BONIFICACIONES_CON_CONCEPTO.md).
- **Errores 409 con `code`**: usa el campo `code` (no `message`) para discriminar el caso y mostrar mensaje contextual al usuario.
- **Ajuste de promedio en Paso 3**: después de `PUT /promedios-lote/{lote}`, el frontend debe hacer una segunda llamada a `GET /validar-cosecha` para refrescar la tabla de diferencias, los totales y el array `promedios_por_lote`. El PUT solo devuelve el registro guardado; la vista actualizada requiere el GET. Este patrón de dos llamadas mantiene la respuesta del PUT liviana y evita recalcular el bundle completo en cada escritura.
- **Alerta de gajos sin despachar (§4.4)** — checklist de tareas por pantalla en [§4.5](#45-checklist-de-cambios-para-el-frontend): llega en respuestas **200**, no en errores — discriminar por presencia del campo (`alertas_cosecha`, `advertencia`), nunca por `code` de error. Destacar solo las `"ALTA"`; las `"BAJA"` son clavijos esperados y convertirlas en incidentes hace que el liquidador deje de leer la alerta. Antes de liquidar la última fila PENDIENTE (que dispara el cierre automático) o de `POST /cerrar`, leer `GET /validar-cosecha` y pedir confirmación explícita si `cosechas_con_gajos_pendientes > 0`: el backend no bloquea y el cierre es irreversible.
- **`promedio_lote` es de solo lectura**: la tabla `promedio_lote` ya no es escribible desde el wizard de nómina. Solo `ViajeCalculationService` escribe en ella al finalizar viajes. Los ajustes manuales del admin van exclusivamente a `nomina_promedio_lote` (una por nómina × lote). Esto garantiza que los promedios históricos de viajes no se contaminen con overrides puntuales de nóminas.

---

## 14. Pantalla "Configuración → Nómina" (índice cruzado)

El frontend agrupa **7 sub-secciones** bajo una sola pantalla `Configuración → Nómina`. Todas reutilizan endpoints ya existentes — no hay un endpoint "raíz" propio del sub-módulo.

| # | Sección del mockup | Endpoint(s) | Doc |
|---|---|---|---|
| 1 | Periodicidad de la Nómina + Fechas de Corte | `GET/PUT /configuracion/nomina` (`tipo_pago_nomina`) | [API_PARAMETRICAS §8](./API_PARAMETRICAS.md) |
| 1b | **Jornal único por día** (2026-11-28): `jornal_unico_diario_desde` (`"YYYY-MM-DD"` \| `null`). Fecha desde la que varias labores `JORNAL_FIJO` del mismo día pagan solo la mayor; `null` = apagada | `GET/PUT /configuracion/nomina` | §5.1 / [PLAN_JORNAL_UNICO_DIARIO.md](./PLAN_JORNAL_UNICO_DIARIO.md) |
| 1b-bis | 🆕 **Jornal único para contratistas** (2026-12-21): `jornal_unico_diario_terceros_desde` (`"YYYY-MM-DD"` \| `null`). Lo mismo para operarios de tercero; `null` = no les aplica. Si el `PUT` solo trae `jornal_unico_diario_desde`: `null` apaga las dos; una fecha se copia a contratistas solo si aún no tenían la suya | `GET/PUT /configuracion/nomina` | [ENTREGA_FRONT_COSECHA_JORNAL_FIJO.md §3.7](./ENTREGA_FRONT_COSECHA_JORNAL_FIJO.md) |
| 1c | 🆕 **Complemento de salario mínimo** (2026-12-01): `complemento_smlv_modo` (`"POR_PERIODO"` \| `"CIERRE_DE_MES"`). Valor inicial del interruptor del complemento en cada fila PRODUCCION: `POR_PERIODO` = siempre encendido (default, comportamiento histórico); `CIERRE_DE_MES` = apagado en las nóminas intermedias y encendido en la que termina el último día del mes, que ajusta el mes completo. No cambia nóminas ya liquidadas; el usuario puede cambiar el interruptor fila por fila (§5.1 `garantia_smlv`, §9.2). 422 con otro valor. | `GET/PUT /configuracion/nomina` (`complemento_smlv_modo`) | [API_PARAMETRICAS §8](./API_PARAMETRICAS.md) |
| 2 | Jornada Laboral Semanal (42h derivado de `divisor_jornada_mensual / 5`, default 210) | `GET/PUT /configuracion/nomina` (`divisor_jornada_mensual`) | [API_PARAMETRICAS §8](./API_PARAMETRICAS.md) |
| 3 | Precios de Cosecha (lote × año × $/kg) | `GET/POST/PUT/DELETE /precios-cosecha` | [API_PARAMETRICAS §9](./API_PARAMETRICAS.md) |
| 4 | Rangos de Abonada (gramos × $/palma) | `GET/POST/PUT/DELETE /precios-abono` | [API_PARAMETRICAS §3](./API_PARAMETRICAS.md) |
| 5 | Labores de Palma (Cosecha / Plateo / Poda / Fertilización / Sanidad fijas + custom) y Labores de Finca (custom). Cada labor con `tipo_pago` y `precio_palma` | `GET/POST/PUT/DELETE /labores`, `GET /labores/select?categoria=...` | [API_PARAMETRICAS §4](./API_PARAMETRICAS.md) |
| 6 | Conceptos de Nómina (deducciones + bonificaciones) | `GET/POST/PUT/DELETE /nomina-conceptos`, `GET /nomina-conceptos/{id}` (detalle para editar) | §8 de este doc |
| 7 | Tipos de Horas Extras | `GET/POST/PUT/DELETE /tipos-hora-extra` | [API_PARAMETRICAS §11](./API_PARAMETRICAS.md) |
| 8 | Tipos de Novedades (motivos de ausencia, con `color`) | `GET/POST/PUT/DELETE /motivos-ausencia` | [API_AUSENCIAS §1](./API_AUSENCIAS.md) |
| 9 | Préstamos a colaboradores | `GET/POST/PUT/DELETE /prestamos` | §15 de este doc / [API_PRESTAMOS.md](./API_PRESTAMOS.md) |
| 10 | **Calendario de Festivos** | `GET/POST/PUT/DELETE /configuracion/festivos` | §14.1 abajo |

### 14.1 Calendario de festivos

`GET /api/v1/tenant/configuracion/festivos?anio=2026`

Devuelve los festivos **nacionales** (solo lectura) más el delta propio del tenant, y el estado de la última conciliación contra la fuente externa.

```jsonc
{
  "data": {
    "anio": 2026,
    "total": 19,
    "festivos": [
      {
        "id": 140, "fecha": "2026-07-13",
        "nombre": "Día de Nuestra Señora del Rosario de Chiquinquirá",
        "origen": "NACIONAL", "activo": true,
        "base_legal": "Ley 2578 de 2026",
        "trasladado_desde": "2026-07-09",
        "observacion": null,
        "editable": false,   // UX; el backend igual revalida
        "vigente": true      // ¿gana en la resolución nacional+tenant?
      }
    ],
    "verificacion": {
      "estado": "COINCIDE", "fuente": "nager.date",
      "verificado_at": "2026-08-20 03:11:04",
      "total_local": 19, "total_remoto": 19,
      "solo_local": [], "solo_remoto": []
    }
  }
}
```

| Ruta | Permiso |
|---|---|
| `GET /configuracion/festivos?anio=` | `configuracion.editar` \| `nomina.ver` \| `nomina.liquidar` |
| `POST /configuracion/festivos` | `configuracion.editar` |
| `PUT /configuracion/festivos/{id}` | `configuracion.editar` |
| `DELETE /configuracion/festivos/{id}` | `configuracion.editar` |

La lectura está abierta a `nomina.ver` / `nomina.liquidar` a propósito: quien liquida necesita ver por qué el 13-jul salió con recargo, sin tener permiso de configuración.

**Qué puede y qué no puede un tenant.** Nunca puede mutar una fila nacional (`403 FESTIVO_NACIONAL_INMUTABLE`) — si pudiera, "corregir" el calendario de una finca cambiaría la nómina de otra. Lo que sí puede es crear **su propia fila** para una fecha, que gana sobre la nacional en la resolución:

| `activo` | Fecha con festivo nacional | Fecha sin festivo nacional |
|---|---|---|
| `false` | **Suprime** el festivo para esta finca (opera ese día por convenio) | — |
| `true` | **Renombra** el festivo para esta finca | **Agrega** un festivo local (fiesta patronal) |

**Verificación oportunista.** Cada `GET` dispara a la cola una conciliación contra Nager.Date si la última tiene más de 30 días. Sustituye a un scheduler que el repo no tiene: cuelga la conciliación del acto humano que más probablemente ocurre cerca de una decisión de nómina. Nunca sincroniza sola — solo mira y deja constancia.

**Comandos artisan** (los corre un administrador del servidor, no el tenant):

| Comando | Para qué |
|---|---|
| `php artisan db:seed --class=FestivoReglaSeeder` | Siembra las 19 reglas nacionales. Idempotente. |
| `php artisan festivos:generar [--anio=] [--desde=] [--hasta=] [--forzar] [--dry-run]` | Materializa el calendario. Sin opciones: año actual + 2. Nunca toca las filas de un tenant ni las sincronizadas. |
| `php artisan festivos:verificar [--anio=*] [--sincronizar] [--json]` | Concilia contra la fuente externa. **Exit 0** = coincide · **1** = discrepancia (ojo humano) · **2** = fuente no disponible (no es lo mismo). |
| `php artisan nomina:sincronizar-catalogos [--tenant=] [--forzar] [--dry-run] [--auditar-horas]` | Pone al día `tipos_hora_extra` y `motivos_ausencia` de los tenants **ya existentes**. Ver §14.2. |

### 14.2 Poner al día los tenants existentes

`TenantController@store` siembra los catálogos al crear una finca, pero los tenants creados **antes** de que existiera un catálogo —o antes de un cambio de ley— se quedan con lo que tenían. Ese es el hueco que cierra `nomina:sincronizar-catalogos`.

| Qué | Cuándo se toca |
|---|---|
| Filas que faltan | **Siempre** se crean |
| Campos **estructurales** — `es_extra`, `paga_hora_completa`, `aplica_festivo`, `es_remunerada`, `afecta_nomina` | **Siempre** se corrigen |
| `porcentaje_recargo`, `porcentaje_pago_default`, nombres, colores | Solo con `--forzar`; sin la bandera se **reportan** |

> **Por qué la distinción.** Los estructurales no son preferencias: `paga_hora_completa` decide entre el factor `1+%` y el factor `%`, y `afecta_nomina` decide si una falta le es imputable al trabajador (§9.6). Un tenant con esas banderas mal puestas paga mal sin que nada lo avise. Los porcentajes sí pueden ser una convención colectiva mejor que el mínimo legal, y pisarla sería destruir un acuerdo — por eso hay que pedirlo explícitamente.

**Exit code 1** cuando quedan divergencias sin resolver, para que un pipeline pueda fallar en vez de seguir en silencio.

**`--dry-run`** ejecuta el mismo código que escribe, dentro de una transacción que revierte al final. El diagnóstico sale del camino real y no de una segunda implementación "de solo lectura" que podría mentir.

**`--auditar-horas`** revisa las `horas_extra` de domingo/festivo ya registradas y lista aquellas cuyo porcentaje snapshoteado no coincide con el escalón legal de **su** fecha, separando las editables de las ya `LIQUIDADA`. Motivo concreto: la migración de la Ley 2466 fijó `HRD = 90%` *"vigente desde su promulgación"*, pero el parágrafo transitorio exige **80% hasta el 2026-06-30** — toda hora dominical capturada en esa ventana quedó un escalón por encima. El comando **no las modifica**: una diferencia a favor del trabajador en una nómina cerrada se decide y se documenta como ajuste, no se revierte sola.

```bash
# Diagnóstico primero, sin escribir nada
php artisan nomina:sincronizar-catalogos --dry-run --auditar-horas

# Aplicar (crea faltantes y corrige estructurales)
php artisan nomina:sincronizar-catalogos

# Alinear también porcentajes con el mínimo legal
php artisan nomina:sincronizar-catalogos --forzar
```

> ⚠ **Orden de despliegue.** El bloqueo `CALENDARIO_FESTIVOS_AUSENTE` (§2.1) impide crear nóminas si el calendario no está sembrado. **Correr el seeder y el generador ANTES de liberar el backend**, o incluir `festivos:generar` en el pipeline de deploy.

> **Reglas ≠ días.** La Ley 51/1983 puede empujar dos festivos al mismo lunes: en **2025** el Sagrado Corazón (viernes 27-jun) y San Pedro y San Pablo (domingo 29-jun) caen ambos el **lunes 30-jun**, así que el año tiene 18 reglas pero **17 días de descanso**. `festivos:generar` imprime esas colisiones con `≡`.

### Notas para el frontend

- **"Control de Plagas" = `SANIDAD`** — es solo el label que el mockup pone sobre el `tipo` del backend. Las 6 labores fijas (COSECHA, PLATEO, PODA, FERTILIZACION, SANIDAD, OTROS) son inmutables en estructura: solo se editan `tipo_pago`, `precio_palma` y `estado` vía `PUT /labores/{id}`. No se borran ni se renombran. Las labores **custom de palma o de finca** sí se crean / editan / eliminan libremente con el mismo endpoint `/labores`.
- **Jornada Laboral Semanal**: input del mockup = `divisor / 5`. Al guardar, frontend envía `divisor_jornada_mensual` (42h → 210 default, 48h → 240 para tenants que sigan la postura MinTrabajo).
- **Fechas de Corte de quincena**: configurables vía `PUT /configuracion/nomina` (campos `dia_inicio_q1`, `dia_fin_q1`, `dia_inicio_q2`, `dia_fin_q2`). Defaults `1/15/16/31`. El motor `Nomina::calcularRangoFechas` los lee al crear cada nómina nueva. **Las nóminas ya creadas conservan su rango original** (no se recalculan). Si los días se solapan, el endpoint devuelve `422 CORTE_QUINCENA_INVALIDO`.
- **Permisos**: todos los endpoints del sub-módulo requieren `configuracion.editar`, excepto el CRUD de Conceptos de Nómina (`nomina-conceptos.gestionar`) y la **lectura** del calendario de festivos, que acepta además `nomina.ver` / `nomina.liquidar`.
- **Interruptor de dominicales**: `tenant_config.liquida_dominicales` (default `true`) apaga por completo el cálculo de §9.9. Existe solo para reproducir liquidaciones históricas — dejarlo en `false` es enviar a producción un cálculo conocidamente ilegal.

---

## 15. Préstamos a colaboradores

> Documento completo: [API_PRESTAMOS.md](./API_PRESTAMOS.md)

Módulo independiente accesible desde el botón **"Préstamos"** de la pantalla de Pagos/Nómina. Registra adelantos y préstamos a colaboradores internos (solo `Empleado`, nunca operarios de terceros). Los préstamos generan un calendario de cuotas quincenales que aparecen en el **preview de liquidación** del colaborador (§5.1 `prestamos_pendientes[]`, y todo préstamo vigente con su saldo en `prestamos_vigentes[]`). El liquidador decide en cada quincena si aplica o no la cuota, adelanta otra, o **descuenta todo el saldo** (`saldar`). Desde el 2026-11-19 el editor **aplica la cuota del período por defecto** y el liquidador la quita si no corresponde ([ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md](./ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md)).

### Endpoints

| Método | Ruta | Permiso | Descripción |
|--------|------|---------|-------------|
| `GET` | `/prestamos/indicadores` | `nomina.ver` | 2 cards: préstamos vigentes + saldo total |
| `GET` | `/prestamos/opciones` | `nomina.ver` | 🆕 2026-12-07 · Frecuencias que el formulario puede ofrecer y quincenas con sus días (API_PRESTAMOS §9) |
| `GET` / `PUT` | `/prestamos/modo-descuento` | `nomina.ver` / `nomina.editar` | 🆕 2026-12-07 · Descuento de préstamos simultáneos de un colaborador: `SIMULTANEO` o `SECUENCIAL` (primero el más antiguo), con `simular` (API_PRESTAMOS §13) |
| `GET` | `/prestamos` | `nomina.ver` | Listado con filtros `?empleado_id`, `?estado`, `?anio` |
| `POST` | `/prestamos` | `nomina.editar` | Crear préstamo + generar cuotas |
| `GET` | `/prestamos/{id}` | `nomina.ver` | Detalle con calendario de cuotas |
| `PUT` | `/prestamos/{id}` | `nomina.editar` | Editar. Con cuotas aplicadas, los campos sueltos se limitan a `concepto`/`observaciones`; 🆕 2026-12-07 el plan se cambia reprogramando el saldo con `plan_pendiente` (+ `simular`), API_PRESTAMOS §5.1 |
| `DELETE` | `/prestamos/{id}` | `nomina.editar` | Cancelar (soft-delete) |
| `GET` | `/prestamos/{id}/abonos` | `nomina.ver` | Historial de abonos (nómina + directos + liquidación final) |
| `POST` | `/prestamos/{id}/abonos` | `nomina.editar` | Abono directo de una cuota, o de todas con `saldar: true` (API_PRESTAMOS §8.3) |
| `POST` / `GET` / `DELETE` | `/prestamos/{id}/documento` | `nomina.editar` / `nomina.ver` | Documento soporte del préstamo (API_PRESTAMOS §11) |

### Request `POST /prestamos`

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
  "observaciones": "Aprobado por gerencia"
}
```

- 🆕 **2026-12-07 — `frecuencia` es de cada préstamo** (`QUINCENAL` | `MENSUAL`, opcional; sin ella se usa `tipo_pago_nomina` del tenant). Un tenant QUINCENAL admite las dos; uno MENSUAL, solo `MENSUAL` (422 `PRESTAMO_FRECUENCIA_NO_PERMITIDA`). `inicio_quincena` solo aplica a préstamos quincenales. En el preview (§5.1) las cuotas se emparejan por período: una nómina Q2 recoge también las cuotas de préstamos mensuales de ese mes, y una nómina mensual recoge las dos quincenas (API_PRESTAMOS §7.1).
- 🆕 **2026-12-07 — descuento secuencial.** Si el colaborador tiene dos o más préstamos y su modo es `SECUENCIAL`, el preview (§5.1) solo propone las cuotas del préstamo más antiguo; los demás están **en espera**, con sus cuotas re-fechadas para después. `prestamos_vigentes[]` trae `en_espera` y `orden_cola`, y cada cuota de `prestamos_pendientes[]` trae `en_espera` (con `aplicar_por_defecto: false` si lo está). Liquidar la fila reordena la cola: no cambia el contrato de `liquidar` ni los `prestamo_cuota_id` (API_PRESTAMOS §13).
- `cuota_valor` se calcula automáticamente: `floor(valor_total / num_cuotas)`. La última cuota absorbe el residuo del redondeo.
- Si `cuotas_pagadas > 0`, con los campos sueltos solo se pueden editar `concepto` y `observaciones` (422 `PRESTAMO_NO_EDITABLE` si intenta cambiar campos financieros). 🆕 **2026-12-07:** para cambiar plazo, fechas, frecuencia o valor se envía `plan_pendiente` y el saldo se reprograma conservando las cuotas aplicadas (API_PRESTAMOS §5.1). **Los `id` de las cuotas pendientes cambian**: un editor de liquidación abierto debe recargar el preview (§5.1 de este doc) o `liquidar` responde 422 `PRESTAMO_CUOTA_EMPLEADO_MISMATCH`.

### Errores específicos

| Código | HTTP | Cuándo |
|--------|------|--------|
| `PRESTAMO_NO_EDITABLE` | 422 | Intento de cambiar `valor_total`/`num_cuotas`/`frecuencia` con cuotas ya aplicadas |
| `PRESTAMO_FRECUENCIA_NO_PERMITIDA` | 422 | `frecuencia` que el tenant no admite; trae `permitidas` y `recibida` |
| `PRESTAMO_VALOR_MENOR_QUE_ABONADO` | 422 | Reprogramación con `valor_total` menor o igual a lo abonado; trae `abonado` y `recibido` |
| `PRESTAMOS_NO_SIMULTANEOS` | 422 | Activar el descuento `SECUENCIAL` con menos de dos préstamos vigentes |
| `PRESTAMO_CUOTA_NO_PENDIENTE` | 422 | `prestamo_cuota_id` en liquidación referencia cuota ya APLICADA |
| `CUOTA_YA_APLICADA` | 409 | Carrera al liquidar: otra operación aplicó o reprogramó la cuota después de validarla. La liquidación de la fila no se guarda; trae `prestamo_cuota_id` y `prestamo_id`. Recargar el preview y liquidar de nuevo |
| `PRESTAMO_CUOTA_EMPLEADO_MISMATCH` | 422 | La cuota no existe en el tenant o no pertenece al colaborador que se liquida |
| `PRESTAMO_EMPLEADO_MISMATCH` | 422 | `prestamo_id` + `saldar` sobre un préstamo inexistente en el tenant o de otro colaborador |
| `PRESTAMO_NO_VIGENTE` | 422 / 409 | Cuota o saldo de un préstamo CANCELADO o PAGADO (422); 409 si dejó de estar vigente mientras se aplicaba la cuota |
| `PRESTAMO_SIN_CUOTAS_PENDIENTES` | 422 | `saldar` sobre un préstamo sin cuotas pendientes |
| `PRESTAMO_VALOR_NO_COINCIDE` | 422 | `valor` ≠ `monto` de la cuota, o ≠ suma de las pendientes al saldar; trae `esperado` y `recibido` |

### Flujo integrado con liquidación

1. `GET /nomina-empleado/{id}/preview` devuelve `prestamos_pendientes[]` (cuotas de este período y atrasadas, con `atrasada` y `aplicar_por_defecto`) y `prestamos_vigentes[]` (cada préstamo con `saldo_pendiente` y `proxima_cuota`), más `total_neto_propuesto_con_prestamos`
2. El editor entra con la cuota ya aplicada; el liquidador la quita, o la cambia por todo el saldo, y confirma en `POST /liquidar`:
   ```json
   { "deducciones_voluntarias": [
     { "concepto_id": 17, "valor": 150000, "prestamo_cuota_id": 42 },
     { "concepto_id": 17, "valor": 900000, "prestamo_id": 7, "saldar": true }
   ] }
   ```
3. El backend valida (colaborador, vigencia, estado de la cuota y `valor` exacto; 422 con código) y luego marca la(s) cuota(s) `APLICADA`, actualiza `saldo_pendiente` y `cuotas_pagadas`
4. Cuando `cuotas_pagadas == num_cuotas` (última cuota, o `saldar`), el préstamo pasa a `estado=PAGADO`
5. Re-liquidar la fila devuelve a PENDIENTE lo que esa fila había aplicado y vuelve a aplicar lo que llegue en el nuevo payload; el preview de esa fila ya lo vuelve a proponer (`aplicada_en_esta_liquidacion` / `saldado_en_esta_liquidacion`) y el desprendible dice qué deducción fue cuota o saldo (§6.2)

---

## 16. 🆕 Importación masiva de nóminas históricas (`nominas/importar/*`, PR-P1, 2026-10-16)

> Botón **"Importar histórico"** del módulo Nómina: el cliente trae los **períodos de nómina que pagó antes de usar el sistema** (por colaborador y período: devengado, auxilio, deducciones, neto y, si los tiene, los gajos y el promedio kg/gajo con que le liquidó la cosecha) y los carga por archivo. Tercero y último de los tres cargues (operaciones → viajes → **pagos**). Mismo flujo de las otras importaciones ([API_VIAJES.md §15](./API_VIAJES.md)): **plantilla → validar (dry run) → importar (todo o nada)**. **Formato del archivo, columna por columna, alias, reglas y errores comunes: [ESTRUCTURA_EXCEL_NOMINAS.md](./ESTRUCTURA_EXCEL_NOMINAS.md).** Diseño, decisiones, cargue de ejemplo paso a paso (§4.4, con los archivos de [ejemplos/](./ejemplos/)) e impacto proceso por proceso (§9): [PLAN_IMPORTACION_NOMINAS.md](./PLAN_IMPORTACION_NOMINAS.md).

**Qué deja.** Cada `(fecha_inicio, fecha_fin)` distinto del archivo es **una nómina real CERRADA con `origen = IMPORTACION`** (etiqueta "Histórico"; se reutiliza si ya existe con esas fechas, nunca una del wizard) y cada fila es **la misma `nomina_empleado` LIQUIDADO que deja una liquidación cerrada**, con los valores del archivo como snapshot (devengado total + desglose opcional en sus columnas, `gajos_liquidados` y `promedio_kg_gajo` nuevos, snapshots de SMLV, salario contractual, cargo y predio) y sus deducciones y bonificaciones como conceptos hijos (`es_manual = true`). Así la base de cesantías, prima y vacaciones (`DevengadoNominasCerradasService`) **lee esos períodos sin cambios**, el EXCLUDE impide que una nómina nueva cruce esos días y las importaciones de operaciones y viajes avisan `FECHA_EN_NOMINA_CERRADA`. **No** recalcula nada, no crea `*_ref`, no marca novedades, no paga vacaciones ni aplica cuotas de préstamos, no crea colaboradores ni conceptos legales, no toca nóminas MANUAL. Lo que ya pagó el cliente es la verdad: solo es error lo que impediría guardar algo coherente; lo que no cuadra **avisa** y entra tal cual (U6 del plan).

| Método | URL | Permiso | Qué hace |
|---|---|---|---|
| `GET` | `nominas/importar/plantilla?formato=xlsx\|csv` | `nomina.importar` o `nomina.ver` | Descarga `plantilla_nominas.xlsx` **generada por tenant**: hoja **Nominas** (32 cabeceras, formatos, ejemplo con la primera cédula real), hoja **Catálogos** (Colaboradores con cédula, nombre, modalidad, salario, ingreso, retiro, contratos y estado —retirados e inactivos incluidos—, Modalidades `FIJO` / `PRODUCCION`, Conceptos del tenant con la columna del archivo que los alimenta), **listas desplegables** en `documento` y `modalidad`, hoja **Instrucciones** (reglas generales) y hoja **Columnas** (una fila por columna: obligatoria, tipo de dato, qué va, ejemplo; la misma tabla de abajo); o `.csv` (solo datos, UTF-8 BOM, `sep=;`). `formato` inválido → 422. |
| `POST` | `nominas/importar/validar` | `nomina.importar` | Multipart `archivo` (xlsx, xls, csv, txt; ≤ 10 MB, ≤ 5.000 filas) + `sobrescribir` (bool, default `false`). **Dry run**: 200 con la tabla por período y por fila (OK / ERROR / SOBRESCRIBIR, valores y conceptos que se escribirían, errores y advertencias), la cobertura por período y las advertencias globales. No persiste, no guarda el archivo, no audita. |
| `POST` | `nominas/importar` | `nomina.importar` | Mismo multipart. Repite el análisis **dentro de la transacción** (advisory lock por tenant, clave 62000) y escribe por período en orden cronológico. **Todo o nada**: 422 `NOMINAS_ARCHIVO_CON_ERRORES {data}` si alguna fila falla; 409 `COLABORADOR_EN_NOMINA_SOLAPADA` si el EXCLUDE rechaza una fila en carrera con el wizard. 201 con la misma tabla más ids. Archivo conservado en `storage/app/private/tenants/{t}/importaciones/nominas/` en todo 201; auditoría `IMPORTAR_NOMINAS` (módulo `NOMINA`). |

**Columnas del archivo (para el panel de ayuda del front).** Una fila = un colaborador en un período pagado. Solo **cuatro son obligatorias** (en negrita); todas las demás pueden ir vacías. Tipos: *cédula* = texto sin puntos ni guiones; *fecha* = celda de fecha de Excel, `AAAA-MM-DD` o `DD/MM/AAAA`, pasada; *entero* = sin decimales; *valor* = pesos sin símbolo ni negativos (`711750`, `711.750`, `711.750,50` y `711750.50` valen); *decimal4* = número con hasta cuatro decimales. Es la misma tabla que la hoja **Columnas** de la plantilla (`PlantillaNominas::AYUDA_COLUMNAS`).

| Columna | Obligatoria | Tipo | Qué va | Ejemplo |
|---|---|---|---|---|
| **`documento`** | **Sí** | cédula | Cédula tal como está en la ficha. Retirados e inactivos se cargan igual. | `1098765432` |
| `nombres`, `apellidos` | No | texto | Informativos: el cruce es por cédula; si no coinciden con la ficha, avisa. | `Carlos`, `Martínez` |
| **`fecha_inicio`** | **Sí** | fecha | Primer día del período pagado. | `2025-03-01` |
| **`fecha_fin`** | **Sí** | fecha | Último día; ≥ `fecha_inicio`, mismo año. Las filas con las mismas dos fechas forman una nómina (1–15 = Q1, 16–fin = Q2, 1–31 = mensual). | `2025-03-15` |
| `modalidad` | No | texto `FIJO` \| `PRODUCCION` | Modalidad con que se pagó; vacía = la de la ficha (`VARIABLE` y `DESTAJO` = PRODUCCION). | `FIJO` |
| `dias_trabajados` | No | entero | Días pagados; vacío = días del período (máx. 15 quincena / 30 mes). | `15` |
| `salario_contractual` | No | valor | Salario mensual del contrato en esa época (recomendado en FIJO); vacío = el del contrato que cubre `fecha_fin`. | `1423500` |
| `sueldo` | No | valor | Sueldo básico del período (FIJO). Desglose. | `711750` |
| `jornales` | No | valor | Jornales o labores a destajo (PRODUCCION). Desglose. | `320000` |
| `cosecha` | No | valor | Valor pagado por cosecha (PRODUCCION). Desglose. | `500172` |
| `gajos` | No | decimal4 | Gajos pagados. Informativo, no suma. | `820` |
| `promedio_kg_gajo` | No | decimal4 | Kilos por gajo con que se pagó la cosecha. Informativo; fuera de 3–60 avisa. En CSV con 1, 2 o 4 decimales. | `14.5230` |
| `complemento_smlv` | No | valor | Complemento al mínimo. Desglose. | `0` |
| `dominicales_festivos` | No | valor | Descanso dominical y festivos pagados. Desglose. | `60000` |
| `recargo_dominical` | No | valor | Recargo por trabajo en domingo o festivo. Desglose. | `20000` |
| `horas_extra` | No | valor | Horas extra. Desglose. | `45000` |
| `recargos` | No | valor | Recargos pagados (incluye el nocturno). Desglose. | `25000` |
| `recargo_nocturno` | No | valor | La parte de `recargos` que es nocturno de jornada ordinaria; si viene sola, también es el total de recargos. | `10000` |
| `incapacidades` | No | valor | Auxilio de incapacidad EPS/ARL (no salarial). Desglose. | `126535` |
| **`devengado_total`** | **Sí** | valor | Total devengado **sin auxilio ni bonificaciones**. Con desglose debe ser su suma (si no, se guarda el total y avisa `DEVENGADO_NO_CUADRA`); sin desglose va a `sueldo` (FIJO) o `jornales` (PRODUCCION) con `DEVENGADO_SIN_DESGLOSE`. | `880172` |
| `auxilio_transporte` | No | valor | Auxilio de transporte pagado. | `100000` |
| `bonificaciones` | No | valor | Bonificaciones (fuera de la base de prestaciones). | `50000` |
| `detalle_bonificaciones` | No | texto ≤ 255 | Concepto de la bonificación. | `Bono de cosecha` |
| `salud` | No | valor | Descuento de salud (EPS). | `35207` |
| `pension` | No | valor | Descuento de pensión (AFP). | `35207` |
| `fondo_solidaridad` | No | valor | Descuento del Fondo de Solidaridad Pensional. | `0` |
| `prestamos` | No | valor | Descuento por préstamos o adelantos (solo como concepto; no cruza cuotas). | `50000` |
| `otras_deducciones` | No | valor | Otros descuentos. | `30000` |
| `detalle_otras_deducciones` | No | texto ≤ 255 | Concepto de los otros descuentos. | `Dotación` |
| `neto` | No (recomendada) | valor | Lo que se le pagó; si viene manda (avisa `NETO_NO_CUADRA` si difiere), si no se calcula. | `909758` |
| `fecha_pago` | No | fecha | Fecha del pago, no futura; vacía = `fecha_fin`. | `2025-03-16` |

Las cabeceras se reconocen por nombre con alias (`Cédula`, `Desde`, `Hasta`, `Salario`, `Devengado`, `Auxilio`, `EPS`, `AFP`, `Neto pagado`…; lista completa en [ESTRUCTURA_EXCEL_NOMINAS.md](./ESTRUCTURA_EXCEL_NOMINAS.md)); las desconocidas se ignoran y vuelven en `archivo.cabeceras_ignoradas`.

**Reglas de cada fila** (detalle en ESTRUCTURA_EXCEL_NOMINAS): cédula de la ficha (retirados e inactivos entran: `PERIODO_FUERA_DE_VINCULACION`); `fecha_inicio` / `fecha_fin` pasadas, `fin ≥ inicio`, mismo año (`FECHA_INVALIDA`, `FECHA_FUTURA`, `PERIODO_INVALIDO`, `PERIODO_CRUZA_ANIO`; cruzar el mes avisa `PERIODO_CRUZA_MES`); `quincena` = 1 si `fin ≤ 15`, 2 si `inicio ≥ 16` del mismo mes, NULL (`MENSUAL`, etiqueta "Histórico (1 al 27)") en otro corte; `modalidad` del archivo o de la ficha; `devengado_total` ≥ 0 obligatorio **sin auxilio ni bonificaciones**; desglose opcional (`sueldo`, `jornales`, `cosecha`, `complemento_smlv`, `dominicales_festivos`, `recargo_dominical`, `horas_extra`, `recargos`, `recargo_nocturno`, `incapacidades`) que si no suma el total avisa `DEVENGADO_NO_CUADRA` y se guarda el total del archivo; sin desglose, `DEVENGADO_SIN_DESGLOSE` (el total va a `salario_base` en FIJO o a `total_jornales` en VARIABLE); `salario_base` = `sueldo` o jornales + cosecha + dominicales + recargo dominical + complemento; `neto` del archivo manda (`NETO_NO_CUADRA` si difiere en más de un peso) o se calcula; `dias_trabajados` o `min(días calendario, 15 | 30)` (`DIAS_POR_DEFECTO`); celdas negativas (`VALOR_NEGATIVO`) o no numéricas (`VALOR_INVALIDO`) son error; `gajos` y `promedio_kg_gajo` (cuatro decimales) son el snapshot de cómo se liquidó la cosecha y no entran a ninguna suma (`PROMEDIO_FUERA_DE_RANGO` fuera de 3–60). **Conceptos:** `salud` → SALUD, `pension` → PENSION (deben existir: 422 `CONCEPTO_AUSENTE`), `fondo_solidaridad` → tramo `FSP_n` del devengado mensualizado (creado inactivo si falta, `CONCEPTO_FSP_CREADO_INACTIVO`), `prestamos` → DCTO_ADELANTO (sin tocar `prestamo_cuotas`), `otras_deducciones` → `OTRA_DEDUCCION` (creado inactivo si falta), `bonificaciones` → BONIFICACION (SUMA); `total_deducciones` = Σ RESTA. **Contra la base:** `FILA_DUPLICADA_EN_ARCHIVO` / `PERIODO_SOLAPADO_EN_ARCHIVO {filas[]}` (misma persona con fechas iguales o cruzadas), `COLABORADOR_EN_NOMINA_SOLAPADA {nomina{id, etiqueta, fecha_inicio, fecha_fin, estado, origen}}` (cualquier nómina del colaborador que cruce el período y no sea la misma clave importada), `VACACION_PENDIENTE_DE_PAGO_EN_NOMINA {vacacion}` (una vacación `modo_pago = NOMINA` sin pagar que cruce el período quedaría "cubierta" por una nómina que nunca la pagará). **Idempotencia** por `(colaborador, fecha_inicio, fecha_fin)` sobre nóminas IMPORTACION: la clave ya cargada se omite (`YA_CARGADA {nomina_empleado_id, nomina_id}`, `omitida: true`); con `sobrescribir = true` **toda** fila ya cargada pasa a `SOBRESCRIBIR` y se reescriben sus columnas y conceptos (el contenido no entra en la clave; `NOMINA_CONSUMIDA_POR_LIQUIDACION {liquidaciones[]}` si una cesantía o prima ya la usó: esa liquidación conserva su snapshot). Otros avisos de fila: `NOMBRE_DIFIERE_DE_LA_FICHA`, `MODALIDAD_DIFIERE_DE_LA_FICHA`, `MODALIDAD_NO_RECONOCIDA`, `SIN_CONTRATO_EN_EL_PERIODO {motivo}`, `SMLV_DESCONOCIDO_PARA_EL_ANIO`.

**Cobertura por período (decisión 16 del plan).** Cada período trae `faltantes[]`: los colaboradores con vínculo en esas fechas (contrato activo que las toca; sin contratos registrados, ficha activa con ingreso ≤ fin y retiro nulo o ≥ inicio) que **no vienen en el archivo ni están en otra nómina de esas fechas**, cada uno `{id, documento, nombre_completo, modalidad_pago, contrato {id, fecha_inicio, fecha_terminacion} | null, novedad: null | {fuente: AUSENCIA | VACACION, id, tipo, fecha_inicio, fecha_fin, estado, origen}}`. Advertencias globales **`PERIODO_CON_PERSONAL_SIN_NOMINA {fecha_inicio, fecha_fin, cantidad, colaboradores[]}`** (sin ausencia aprobada ni vacación que cruce: hay que revisarlos) y **`PERIODO_CON_PERSONAL_CON_NOVEDAD {…}`** (con la novedad al lado, informativo). **No bloquea**: el cliente agrega la fila, registra la novedad o importa igual. Otras globales: `NOMINAS_NUEVAS {cantidad, periodos[]}`, `NOMINAS_HISTORICAS_EXISTENTES {periodos[{fecha_inicio, fecha_fin, nomina_id, etiqueta}]}`, `FILAS_YA_CARGADAS {cantidad, filas[]}`.

**Respuesta de `validar` (200) y de `importar` (201):**

```json
{
  "data": {
    "tipo": "NOMINAS", "sobrescribir": false,
    "archivo": { "nombre": "nominas_historicas_2025-03.xlsx", "formato": "XLSX", "separador": null, "codificacion": null, "filas_leidas": 8, "cabeceras_ignoradas": ["Cargo"] },
    "resumen": {
      "filas": 8, "validas": 8, "con_error": 0, "a_sobrescribir": 0, "ya_cargadas": 0,
      "nominas": { "total": 2, "nuevas": 2, "existentes": 0 },
      "colaboradores": 4, "total_devengado": "6112957.00", "total_auxilio": "780000.00", "total_bonificaciones": "50000.00", "total_deducciones": "619036.00", "total_neto": "6323921.00", "advertencias": 7
    },
    "nominas": [
      { "fecha_inicio": "2025-03-01", "fecha_fin": "2025-03-15", "mes": 3, "anio": 2025, "quincena": 1, "tipo_pago": "QUINCENAL", "etiqueta": "Histórico",
        "nueva": true, "nomina_id": null, "filas": [2, 3, 4, 5],
        "totales": { "fijos": "1407685.00", "variables": "1530172.00", "bonificaciones": "0.00", "deducciones": "285028.00", "general": "3032829.00" },
        "faltantes": [ { "id": 15, "documento": "79000123", "nombre_completo": "Pedro Gómez", "modalidad_pago": "PRODUCCION", "contrato": { "id": 40, "fecha_inicio": "2024-08-01", "fecha_terminacion": null }, "novedad": null } ] },
      { "fecha_inicio": "2025-03-16", "fecha_fin": "2025-03-31", "mes": 3, "anio": 2025, "quincena": 2, "tipo_pago": "QUINCENAL", "etiqueta": "Histórico",
        "nueva": true, "nomina_id": null, "filas": [6, 7, 8, 9],
        "totales": { "fijos": "1468500.00", "variables": "1706600.00", "bonificaciones": "50000.00", "deducciones": "334008.00", "general": "3291092.00" },
        "faltantes": [ { "id": 15, "documento": "79000123", "nombre_completo": "Pedro Gómez", "modalidad_pago": "PRODUCCION", "contrato": { "id": 40, "fecha_inicio": "2024-08-01", "fecha_terminacion": null },
                        "novedad": { "fuente": "AUSENCIA", "id": 301, "tipo": "PERMISO_NO_REMUNERADO", "fecha_inicio": "2025-03-16", "fecha_fin": "2025-03-25", "estado": "APROBADA", "origen": "NOVEDADES" } } ] }
    ],
    "filas": [
      {
        "fila": 7, "estado": "OK", "omitida": false, "sobrescribir": false, "documento": "52000001", "nombre_archivo": "Ana López", "nomina_indice": 1,
        "empleado": { "id": 11, "nombre_completo": "Ana López", "documento": "52000001", "modalidad_pago": "PRODUCCION", "salario_base": "1423500.00", "fecha_ingreso": "2022-06-01", "fecha_retiro": null, "estado": true },
        "periodo": { "fecha_inicio": "2025-03-16", "fecha_fin": "2025-03-31", "dias_calendario": 16, "mes": 3, "anio": 2025, "quincena": 2, "tipo_pago": "QUINCENAL" },
        "modalidad": { "salario_tipo": "VARIABLE", "resuelta_por": "ARCHIVO" },
        "valores": { "dias_trabajados": 14, "salario_base": "986600.00", "total_jornales": "280000.00", "total_cosecha": "621600.00", "gajos_liquidados": "1000.0000", "promedio_kg_gajo": "14.8000", "complemento_smlv": "0.00", "total_dominicales": "65000.00", "total_festivos": "0.00", "total_recargo_dominical": "20000.00", "total_horas_extra": "0.00", "total_recargos": "0.00", "total_recargo_nocturno": null, "total_incapacidades": "0.00", "total_ausencias_remunerado": "0.00", "total_devengado": "986600.00", "subsidio_transporte": "100000.00", "total_bonificaciones": "50000.00", "total_deducciones": "108928.00", "total_neto": "1027672.00", "desglose": true },
        "snapshots": { "salario_contractual": "1423500.00", "salario_minimo": "1423500.00", "cargo": "Cosechera", "predio": "Puerto Arturo", "liquidado_at": "2025-04-01" },
        "conceptos": [
          { "codigo": "BONIFICACION", "operacion": "SUMA", "valor": "50000.00", "observacion": "Bono de cosecha" },
          { "codigo": "SALUD", "operacion": "RESTA", "valor": "39464.00", "observacion": null },
          { "codigo": "PENSION", "operacion": "RESTA", "valor": "39464.00", "observacion": null },
          { "codigo": "OTRA_DEDUCCION", "operacion": "RESTA", "valor": "30000.00", "observacion": "Dotación" }
        ],
        "existente": null, "errores": [], "advertencias": []
      },
      {
        "fila": 4, "estado": "OK", "omitida": false, "sobrescribir": false, "documento": "52000002", "nombre_archivo": "Luis Ardila", "nomina_indice": 0,
        "empleado": { "id": 12, "nombre_completo": "Luis Ardila", "...": "..." },
        "modalidad": { "salario_tipo": "VARIABLE", "resuelta_por": "FICHA" },
        "valores": { "dias_trabajados": 15, "salario_base": "650000.00", "total_jornales": "650000.00", "total_devengado": "650000.00", "subsidio_transporte": "100000.00", "total_deducciones": "52000.00", "total_neto": "698000.00", "desglose": false, "...": "..." },
        "errores": [],
        "advertencias": [
          { "code": "DEVENGADO_SIN_DESGLOSE", "mensaje": "La fila no desglosa el devengado: los 650.000,00 se registran como jornales (PRODUCCION).", "salario_tipo": "VARIABLE" },
          { "code": "DIAS_POR_DEFECTO", "mensaje": "Sin dias_trabajados: se registran 15 (los días del período).", "dias": 15 }
        ]
      }
    ],
    "advertencias": [
      { "code": "NOMINAS_NUEVAS", "mensaje": "Se crearán 2 nómina(s) histórica(s) CERRADA(S): 2025-03-01 a 2025-03-15 y 2025-03-16 a 2025-03-31.", "cantidad": 2, "periodos": [{ "fecha_inicio": "2025-03-01", "fecha_fin": "2025-03-15" }, { "fecha_inicio": "2025-03-16", "fecha_fin": "2025-03-31" }] },
      { "code": "PERIODO_CON_PERSONAL_SIN_NOMINA", "mensaje": "1 colaborador(es) con contrato vigente en 2025-03-01 a 2025-03-15 no vienen en el archivo, no están en otra nómina de esas fechas y no tienen ninguna novedad que lo explique (Pedro Gómez (79000123)). …", "fecha_inicio": "2025-03-01", "fecha_fin": "2025-03-15", "cantidad": 1, "colaboradores": [ { "id": 15, "...": "..." } ] },
      { "code": "PERIODO_CON_PERSONAL_CON_NOVEDAD", "mensaje": "…", "fecha_inicio": "2025-03-16", "fecha_fin": "2025-03-31", "cantidad": 1, "colaboradores": [ { "id": 15, "novedad": { "fuente": "AUSENCIA", "...": "..." } } ] }
    ]
  }
}
```

`filas[].estado` es `OK`, `ERROR` o `SOBRESCRIBIR`; `omitida: true` con `YA_CARGADA` (la fila no se escribe y `existente {nomina_empleado_id, nomina_id, total_neto}` dice cuál es); `modalidad.resuelta_por` `ARCHIVO` | `FICHA`; `valores` y `snapshots` son exactamente lo que se escribiría en `nomina_empleado`; `resumen.con_error` cuenta filas con error, `validas` las demás, `ya_cargadas` las omitidas, `a_sobrescribir` las que se reescribirán; los totales del resumen y de cada período suman solo las filas que se escribirían.

Solo en el **201**: `nominas[].nomina_id`, `nominas[].enlaces.detalle = "nominas/{id}"`, `nominas[].totales` reales de la nómina (incluye las filas que ya tenía), `filas[].nomina_empleado_id`, `filas[].sobrescrita`, `filas[].omitida`, `resumen.insertadas`, `resumen.sobrescritas`, `resumen.omitidas_ya_cargadas`, `resumen.nominas_creadas`, `resumen.nominas_reutilizadas` y `cargue {archivo, nombre_original, cargado_por, cargado_at, sobrescribir, filas, insertadas, sobrescritas, omitidas, nominas_creadas, nominas_reutilizadas}`; `message` resume el cargue y `advertencias` (raíz) repite `data.advertencias`. En el **422** `NOMINAS_ARCHIVO_CON_ERRORES`, `data` es exactamente la tabla de `validar`.

**Qué se ve después.** `GET /nominas` lista las históricas con `etiqueta "Histórico"`, `origen "IMPORTACION"`, `estado "CERRADA"` y `resumen.estimado = false`; `GET /nominas/indicadores` las suma; `GET /nomina-empleado/{id}/desprendible` trae `nomina.historico: true` y `liquidacion.cosecha_historica` (§6.2); el preview de cesantías, intereses y prima lee esas filas como cualquier nómina cerrada (en el FIJO importado el auxilio de incapacidad se resta de `total_incapacidades`, que en una importada es solo auxilio EPS/ARL) y `fuentes[].detalle.origen` dice `IMPORTACION`; mientras falten meses, `cobertura_nominas_pct` bajo y `COBERTURA_NOMINA_INCOMPLETA` señalan qué falta por importar. El histórico de vacaciones (§14 de API_LIQUIDACIONES) **sí** puede cruzar una nómina importada (`VACACIONES_HISTORICO_EN_NOMINA` solo aplica a las del sistema); conceder o anular una vacación del sistema sobre esos días sigue bloqueado (período pagado). Desaprobar una planilla, reabrir un viaje e importar viajes **no** se bloquean por una nómina importada (bucket `importadas` de la guarda). `preview`, `resumen-trabajo`, `validar-cosecha` y `paso-4-checklist` sobre una importada devuelven ceros o bloquean (PR-P2); los préstamos con cuotas en períodos históricos siguen PENDIENTE (el archivo solo deja el descuento como concepto).

**Guía de pantalla:** "Descargar plantilla" (xlsx y csv) → selector de archivo → `validar` → tabla por período (fechas, nueva o existente, filas, totales, **faltantes en dos colores**: sin novedad / con novedad) con sus filas (cédula, colaborador, modalidad, devengado, auxilio, deducciones, neto, estado OK / ERROR / SOBRESCRIBIR, avisos desplegables) → banner con las advertencias globales → checkbox "Sobrescribir los ya cargados" solo si alguna fila trae `YA_CARGADA` (revalidar con `sobrescribir=1`) → "Importar" habilitado solo con `resumen.con_error = 0`. Al 201, lista de nóminas con enlace al detalle. En el listado y el detalle, una importada muestra "Histórico" y oculta Liquidar, Cerrar y Validar cosecha; "Eliminar importación" solo a quien tenga `nomina.importar` (§2.5). **Orden para el cliente:** contratos (fechas y salario) e históricos de vacaciones antes; validar siempre; empezar por un mes.

**Modelos y servicios:** `App\Services\Nomina\Importacion\{LectorArchivoNominas, ReglaPeriodoNomina, ReglaDevengadoNomina, AgrupadorPeriodos, CatalogosNominas, CatalogosPlantillaNominas, PlantillaNominas, ResolucionConceptos, ContextoNominas, AnalizadorNominas, PersistenciaNominas, ImportarNominasService, EliminarNominaImportadaService}`; `Nomina::origen` (+ `scopeDeOrigen`, `isImportada()`) y `NominaEmpleado::gajos_liquidados` / `promedio_kg_gajo` (migración `2026_10_16_000001`); `App\Http\Controllers\Api\Nomina\ImportarNominasController`; `App\Http\Requests\Nomina\ImportarNominasRequest`; seeder `AddNominaImportarPermissionSeeder`; `OTRA_DEDUCCION` en `NominaConceptoSeeder`; `TIPO_VALOR_4` (cuatro decimales) en el lector base. Tests: `tests/Unit/Services/Nomina/Importacion/**` (puros), `tests/Feature/Api/Nomina/Importacion/ImportarNominasApiTest.php` y `tests/Feature/Liquidaciones/NominasImportadasEnConsumidoresTest.php` (con BD, CI).

---

## 17. Referencias cruzadas

- Configuración del tenant relevante a nómina (SMLV, auxilio de transporte, divisor de jornada, y `tipo_pago_nomina` como **default informativo del front**): [docs/API_PARAMETRICAS.md §8](./API_PARAMETRICAS.md). El endpoint `POST /nominas` ya no lee `tipo_pago_nomina` — el frontend envía `periodicidad` explícitamente en el body.
- Ausencias (estados, snapshot al motivo, `nomina_id` al liquidar): [docs/API_AUSENCIAS.md](./API_AUSENCIAS.md).
- Vacaciones (liquidación, pago y comprobante; lo que la nómina neutraliza en §9.10): [docs/API_LIQUIDACIONES.md §10](./API_LIQUIDACIONES.md) y [docs/PLAN_VACACIONES.md](./PLAN_VACACIONES.md).
- Horas extras (los 7 códigos legales colombianos, fórmula de `valor_calculado` con snapshot): [docs/API_HORAS_EXTRA.md](./API_HORAS_EXTRA.md).
- Cómo se generan los jornales y cosechas que alimentan la base VARIABLE: [docs/API_OPERACIONES.md](./API_OPERACIONES.md).
- Viajes, splits de cosecha, reconteo y ajuste de gajos/clavijos — origen del `gajos_reconteo` que consume la liquidación y de la alerta de §4.4: [docs/API_VIAJES.md §5 y §13](./API_VIAJES.md).
- Recorrido end-to-end cosecha → viaje → nómina con las fórmulas de pago: [docs/FLUJO_COSECHA_NOMINA.md](./FLUJO_COSECHA_NOMINA.md).
- Importación masiva de nóminas históricas (§16): [docs/PLAN_IMPORTACION_NOMINAS.md](./PLAN_IMPORTACION_NOMINAS.md) y [docs/ESTRUCTURA_EXCEL_NOMINAS.md](./ESTRUCTURA_EXCEL_NOMINAS.md).
- Modelo de datos del módulo (qué tablas, qué FKs, snapshots): [docs/CONTEXTO.md §6.6, §6.9, §6.13](./CONTEXTO.md).
