# API — Liquidaciones (Cesantías · Intereses de cesantías · Prima de servicios · Vacaciones · Liquidación final)

> **v1.19 (2026-12-21): cuadrícula de interruptores para qué novedades descuentan días.** Había dos interruptores de suspensiones (`liq_descontar_suspensiones` para cesantías, `liq_prima_descontar_suspensiones` para prima); en vacaciones la suspensión descontaba siempre y la ausencia injustificada descontaba siempre en las tres prestaciones. Ahora cada combinación tiene el suyo, en `GET/PUT configuracion/constantes-legales` ([API_PARAMETRICAS.md](API_PARAMETRICAS.md)): suspensión disciplinaria → `liq_descontar_suspensiones` (cesantías), `liq_prima_descontar_suspensiones` (prima) y el nuevo `liq_vacaciones_descontar_suspensiones` (vacaciones); ausencia injustificada → los nuevos `liq_descontar_ausencias_injustificadas` (cesantías), `liq_prima_descontar_ausencias_injustificadas` (prima) y `liq_vacaciones_descontar_ausencias_injustificadas` (vacaciones). **Los cuatro nuevos nacen en `true`**, que es lo que el sistema hacía fijo: nada cambia hasta que la finca apague alguno. Fundamento: la suspensión está en el CST art. 53 como facultad; el descuento de la ausencia injustificada viene de conceptos del Ministerio del Trabajo, que orientan pero no obligan. Una novedad con su interruptor apagado sale en las fuentes de días con `efecto: NO_DESCUENTA` y `regla: POLITICA_TENANT_OFF`, y en `parametros.politica_tipos` como `NO_DESCUENTA`. Los interruptores se congelan en el `parametros_snapshot` de cada período (cesantías: `liq_descontar_ausencias_injustificadas`; prima: `liq_prima_descontar_ausencias_injustificadas`), de cada vacación (los dos de vacaciones) y de cada liquidación final (los seis), y `metodo_liquidacion.texto` dice qué descontó. En la liquidación final `politica_tipos` ahora refleja los interruptores de la finca (antes salía siempre el mapa por defecto). El permiso no remunerado sigue sin descontar nunca y no tiene interruptor (v1.18). Lo ya liquidado no cambia. Una migración (`2026_12_21_000002`). Lo que toca al front: [ENTREGA_FRONT_INTERRUPTORES_DESCUENTO_DIAS.md](ENTREGA_FRONT_INTERRUPTORES_DESCUENTO_DIAS.md).
>
> **v1.18 (2026-12-21): el permiso no remunerado ya no descuenta días en ninguna prestación.** Hasta hoy un `PERMISO_NO_REMUNERADO` aprobado descontaba días igual que una `SUSPENSION_DISCIPLINARIA`: en cesantías según `liq_descontar_suspensiones`, en prima según `liq_prima_descontar_suspensiones` y en vacaciones siempre. Las dos son la misma causal de suspensión del contrato (CST art. 51 num. 4) y el art. 53 permite descontarlas, pero es una facultad del empleador y el sistema deja de ejercerla para el permiso: ya le costó al trabajador el salario del día en la nómina y no vuelve a restarle prestaciones. Vale para todas las fincas, sin parámetro nuevo. **Siguen descontando** la ausencia injustificada (cesantías, prima y vacaciones) y la suspensión disciplinaria (con los mismos parámetros de antes; en vacaciones, siempre). En las fuentes de días la ausencia sale con `efecto: NO_DESCUENTA` y la regla nueva `PERMISO_NO_REMUNERADO_NO_SE_DESCUENTA`; en `parametros.politica_tipos`, `PERMISO_NO_REMUNERADO` pasa a `NO_DESCUENTA`. Aplica a cesantías, prima, causación y base de vacaciones y liquidación final. **Lo ya liquidado no cambia:** los períodos confirmados, las vacaciones liquidadas y las liquidaciones aprobadas conservan sus días y su `politica_tipos`, y su comprobante sigue nombrando el permiso entre las suspensiones descontadas; los borradores se recalculan con la regla nueva (una liquidación final en BORRADOR con un permiso en el tramo responde 409 `LIQUIDACION_DESACTUALIZADA` al aprobar y hay que volver a guardarla). Efecto en el valor: en un salario fijo cada día que deja de descontarse suma un día de cesantías y de vacaciones; en un salario variable es casi neutro, porque el día sin pago entra al divisor del promedio. La nómina no cambia: el permiso sigue sin pagarse. Sin migraciones ni cambios de contrato. Lo que toca al front (dos textos de ayuda): [ENTREGA_FRONT_PERMISO_NO_REMUNERADO_NO_DESCUENTA.md](ENTREGA_FRONT_PERMISO_NO_REMUNERADO_NO_DESCUENTA.md).
>
> **v1.17 (2026-12-21): la nómina partida por el ingreso o el retiro del colaborador ya no se recorta por días calendario.** Una nómina que cruza el borde del rango aporta a la base solo la parte que cae dentro (`factor_prorrateo` de la fuente `NOMINA`). Ese factor era siempre días calendario dentro del rango ÷ días de la nómina, y castigaba a quien ingresa a mitad de quincena: con ingreso el 22 de abril, la liquidación final arranca el 22 y la nómina del 16 al 30 entraba al 60 % (9 de 15), aunque esa nómina solo le pagó desde el 22. La base de cesantías salía por debajo de la real (caso que lo destapó: $19.843 menos de cesantías y $1.151 menos de intereses). Ahora, cuando los contratos del colaborador no cubren toda la nómina, el factor se mide sobre los días de la nómina en que estaba vinculado: en ese caso 9 de 9 = 1, y `NOMINA_PRORRATEADA` deja de salir. Lo mismo al otro lado: un retiro a mitad de quincena ya no recorta la última nómina cerrada; la liquidación final toma la fecha de retiro como fin del vínculo aunque el contrato siga abierto (el retiro se aplica al aprobar). **No cambia** el corte de un período a la medida para quien estuvo vinculado toda la nómina (sigue lineal), ni los períodos anuales o semestrales, donde las nóminas caen enteras dentro del rango. Afecta cesantías, prima, la base de vacaciones y la de indemnización de la liquidación final, y los períodos con fechas a la medida. Sin migraciones ni cambios de contrato: mismas claves, otro valor en `factor_prorrateo`, `valor_ordinario`, `valor_variables` y `valor_auxilio` de esa fuente. Una liquidación final en BORRADOR afectada cambia de `calculo_hash`: al aprobar responde 409 `LIQUIDACION_DESACTUALIZADA` y hay que volver a guardarla. Con las mismas fechas de contrato, `FALTAS_IMPLICITAS_NO_DESCONTADAS` deja de contar las faltas que una nómina cerrada guardó en días anteriores al ingreso o posteriores al retiro (pasa cuando la nómina se liquidó antes de corregir la fecha del contrato); esa advertencia nunca restó días ni valor, así que ningún cálculo cambia por esto.
>
> **v1.16 (2026-12-21): la autorización escrita de los descuentos ya no corta el preview de la liquidación final, y la cita legal pasa a ser `CST arts. 59, 149 y 151`.** Antes `POST liquidaciones/finales/preview` respondía 422 `DEDUCCION_SIN_AUTORIZACION` si había un préstamo marcado para descontar (o una deducción manual) sin `autorizacion_escrita: true`, y el formulario no mostraba ningún concepto hasta marcar la casilla. Ahora el preview responde **200 con el cálculo completo**: el descuento sale aplicado, su fila trae `detalle.autorizacion_escrita: false` y una advertencia propia, y `bloqueantes[]` trae `DEDUCCION_SIN_AUTORIZACION` (no forzable, con `deducciones[]`). En una **simulación** llega en `advertencias[]`, porque nunca se guarda. **Guardar (`POST` / `PUT`) y aprobar siguen respondiendo 422 `DEDUCCION_SIN_AUTORIZACION`**, con los mismos campos de antes más `deducciones[]` (§11.6, §11.7, §11.8). La cita: el art. 150 trata de cuotas sindicales, cooperativas, seguridad social y sanciones, no de préstamos; los que aplican son el 59-1 (salarios y prestaciones), el 149 y el 151. Cambia en `norma` de las filas `PRESTAMO` / `OTRA_DEDUCCION`, en `metodo_liquidacion` y en la declaración impresa de la liquidación final y del comprobante de préstamo; las filas ya guardadas conservan el texto anterior en `norma`. Sin migraciones ni endpoints nuevos; el `calculo_hash` no cambia. Lo que toca al front: [ENTREGA_FRONT_LIQUIDACION_FINAL_AUTORIZACION_DESCUENTOS.md](ENTREGA_FRONT_LIQUIDACION_FINAL_AUTORIZACION_DESCUENTOS.md).
>
> **v1.15 (2026-12-19): los números de comprobante son consecutivos por empresa.** `numero_comprobante` ya no se arma con el `id` de la fila, que es global entre empresas (la primera vacación de una finca podía salir como `VAC-50`): ahora cuenta los comprobantes **de la finca**. **Vacaciones** `VAC-{n}` (`vacaciones.consecutivo`, §10.8). **Liquidación final** `LIQ-{n}` (`liquidaciones.consecutivo`); es también la `referencia` de las cuotas de préstamo que salda el pago (§11.10). **Cesantías, intereses y prima** `CES-{n}` / `INT-{n}` / `PRI-{n}` (`liquidacion_periodo_empleados.consecutivo`, una serie por tipo); **cambia de forma**: antes era `CES-{periodo_id}-{fila_id}` (§6.1). Todo comprobante recibe su número al crearse y lo conserva; anular, rechazar o eliminar no lo libera. Las existentes se renumeraron por empresa en orden de creación (migraciones `2026_12_19_000001` y `_000002`) y las copias guardadas del número se actualizaron con ellas. En el comprobante de la liquidación final la deducción de un préstamo se llama "Préstamo PRE-{n} — concepto" (antes "Préstamo #{id} — concepto"), con el número del préstamo de la finca ([API_PRESTAMOS.md §12](API_PRESTAMOS.md)). El número **no identifica** el registro en la API: rutas e ids siguen igual. Sin endpoints nuevos; SQL previo y posterior al despliegue en `verificacion_consecutivo_vacaciones.sql`, `verificacion_consecutivo_liquidaciones.sql` y `verificacion_consecutivo_prestamos_y_actas.sql`. Lo que toca al front: [ENTREGA_FRONT_NUMEROS_DE_COMPROBANTE.md](ENTREGA_FRONT_NUMEROS_DE_COMPROBANTE.md).
>
> **v1.14 — contrato cerrado (2026-11-19; v1.13 = base manual en el preview, v1.12 = permiso `liquidaciones.importar`, v1.11 = ajuste A de PR-L15, v1.10 = PR-L15, v1.9 = nombres en los cargues, v1.8 = PR-N4, v1.7 = PR-L14, v1.6 = PR-L13, v1.5 = PR-L12, v1.4 = PR-L11, v1.3 = PR-L9, v1.2 = PR-L8, v1.1 = PR-L7, v1.0 = PR-L6).** v1.14 (PR-V1 de [PLAN_VACACIONES_INTERRUPCION.md](PLAN_VACACIONES_INTERRUPCION.md), decisiones D1-D9 del usuario del 2026-11-19): **interrupción del disfrute de vacaciones (CST art. 188), §10.16**. Un colaborador que vuelve a trabajar antes de la `fecha_fin` de una vacación liquidada (o pagada) ya no obliga a anular y re-liquidar: `GET …/vacaciones/{vacacion}/interrumpir/preview?fecha_reintegro=` muestra cómo quedaría y `POST …/{vacacion}/interrumpir {fecha_reintegro, motivo, autorizacion_descuento?}` **acorta la misma vacación por el final** (nueva `fecha_fin` = último hábil anterior al reintegro, días y valores recalculados con el `valor_dia` congelado, dinero intacto), **devuelve los días hábiles no disfrutados al saldo** (el FIFO se re-deriva) y **cuantifica el reintegro** de lo pagado de más (`interrupcion.reintegro {estado, bruto, deducciones, neto}`), que se cierra con `POST …/{vacacion}/reintegro {estado: DESCONTADO_EN_NOMINA | CONDONADO}`. Mismo comprobante `VAC-{id}` con banda "DISFRUTE INTERRUMPIDO" y la liquidación original en `interrupcion.original`; la nómina BORRADOR del rango devuelto vuelve a PENDIENTE (D10) y los días devueltos dentro de una nómina **CERRADA** bloquean (409 `VACACION_EN_NOMINA_CERRADA`). Nuevo en el mapa de la vacación (§10.8): `interrumpida`, `interrupcion{}`; en el histórico (§10.7): filtros `interrumpida` y `reintegro_pendiente`, `meta.totales.interrumpidas / reintegros_pendientes / reintegros_pendientes_valor`; códigos `VACACION_YA_INTERRUMPIDA`, `VACACION_REINTEGRO_INVALIDO`, `VACACION_REINTEGRO_NO_PENDIENTE` (§0.1) y advertencias `VACACION_INTERRUMPIDA`, `VACACION_REINTEGRO_PENDIENTE`, `VACACION_REINTEGRO_FUTURO` (A.1.1). Migración `2026_11_19_000001` (columnas `interrumpida_at`, `interrumpida_por`, `interrupcion`). Sin permisos nuevos (`liquidaciones.liquidar`). Todo aditivo. **PR-V2 (mismo día, en [API_NOMINA.md](API_NOMINA.md) §5.1 y §6.1):** la advertencia `VACACIONES_CON_TRABAJO_REGISTRADO` de la nómina trae `fecha_reintegro_sugerida` y `enlaces.interrumpir` (el preview de §10.16 con esa fecha), y `POST nominas/{id}/cerrar` responde 409 `NOMINA_CON_VACACION_TRABAJADA` (forzable con `forzar` + `motivo_forzado`) mientras haya jornal o cosecha en días de una vacación del sistema: así la interrupción se registra **antes** de que los días devueltos queden en una nómina cerrada. Que el reintegro se proponga por defecto en la nómina (PR-V3) queda para después. v1.13 (2026-11-19, decisión del usuario): **base manual al liquidar vacaciones, también en el preview, custodiada por el permiso nuevo `liquidaciones.ajustar_base`** (§10.4-§10.5). `GET liquidaciones/vacaciones/colaboradores/{empleado}/preview` acepta `ajuste[base_mensual]` + `ajuste[motivo]` y recalcula valor día, valores y deducciones con esa base (`base.metodo_base = MANUAL`, `base.bloquea_cobertura = false`, `bloqueantes[]` sin `SIN_DEVENGADO` ni `LIQUIDACION_COBERTURA_INCOMPLETA`) con el **mismo `calculo_hash`** que sin ajuste (el ajuste no es un insumo); `POST liquidaciones/vacaciones` recibe el mismo `ajuste`. Nuevo en `base`: `base_mensual_sistema` (lo que el motor habría usado; igual a `base_mensual` sin ajuste, también en §10.3 y en `base_snapshot`), y en `resultado.ajuste_manual` / `vacaciones.ajuste_manual`: `base_mensual_sistema`. Advertencias informativas nuevas (A.1.1): `BASE_MANUAL_INFERIOR_SMLV` y `BASE_MANUAL_DIFIERE_DEL_CALCULO` (desviación > 20 %). `ajuste.base_mensual` pasa a exigir **> 0** (antes ≥ 0). **Cambio no aditivo:** mandar `ajuste.base_mensual` (en el preview o al confirmar) sin `liquidaciones.ajustar_base` responde 403 `PERMISSION_DENIED` con `permiso`; antes bastaba `liquidaciones.liquidar` al confirmar. `php artisan db:seed --class=AddLiquidacionesAjustarBasePermissionSeeder` lo da a los ADMIN. Sin migración. Guía para el front (campo, recálculo al vuelo y etiquetas de la tarjeta de base): [ENTREGA_FRONT_VACACIONES_BASE_MANUAL.md](ENTREGA_FRONT_VACACIONES_BASE_MANUAL.md). v1.12 (2026-10-16, decisión del usuario): **permiso nuevo `liquidaciones.importar` para los cuatro cargues históricos (§12-§15)**. `validar` e `importar` lo exigen (middleware y FormRequest) en lugar de `liquidaciones.editar`, y la plantilla se descarga con `liquidaciones.importar` o `liquidaciones.ver`. Es el único cambio **no aditivo** desde v1.0: un usuario que cargaba con `liquidaciones.editar` recibe 403 `PERMISSION_DENIED` hasta que se le asigne el permiso nuevo (`php artisan db:seed --class=AddLiquidacionesImportarPermissionSeeder` lo da a los ADMIN). Mismo criterio que `nomina.importar` y `viajes.importar`: cargar deja períodos CERRADOS, vacaciones y liquidaciones PAGADAS con los valores del archivo, es administrativo y se asigna aparte. No cambian el registro individual `POST liquidaciones/vacaciones/historico` (§10.6, sigue con `liquidaciones.editar`) ni las correcciones de lo cargado (eliminar, quitar, anular). Sin migración. v1.11 (ajuste A de PR-L15, decisión del usuario del 2026-10-07, [PLAN_VACACIONES_PAGO_NOMINA.md](PLAN_VACACIONES_PAGO_NOMINA.md) §14.3): **el comprobante de una vacación `modo_pago = DIRECTO` descuenta los aportes del trabajador y paga el neto**, para que liquidar en los dos modos valga lo mismo. Sobre el disfrute (IBC; la compensación en dinero no cotiza) descuenta salud y pensión con las tasas de `nomina_concepto` del tenant por modalidad (fallback 4 % / 4 %, las mismas de la nómina y de la liquidación final) y el tramo del Fondo de Solidaridad Pensional cuando la base mensual supera 4 SMLV (`FSP_1`…`FSP_6`, solo si el concepto está activo; si no, advertencia `VACACIONES_FSP_SIN_CONCEPTO`). Nuevo en preview, detalle, listado y comprobante: `resultado.deducciones {salud, pension, fsp, total}` y `resultado.valor_neto`; `seguridad_social` trae `fsp_trabajador`, `total_trabajador`, `tasas {salud, pension, fsp, fsp_codigo, fuente}` y **`aplicadas: true` en `DIRECTO`** (`false` en `NOMINA`, donde descuenta la nómina); `pago.neto_pagado` (lo girado) junto a `pago.total_pagado`, que **sigue siendo el bruto**; `meta.totales.total_deducciones` y `valor_neto` en el histórico. **`valor_total` no cambia de significado** (bruto: es lo que entra a nómina, cesantías, prima, base CST 192 y liquidación final) y las vacaciones liquidadas antes de v1.11 quedan con deducciones en 0 y su comprobante bruto. Las tasas entran al `calculo_hash`. Columnas `vacaciones.deduccion_salud / deduccion_pension / deduccion_fsp` (migración `2026_10_07_000003`). El PDF imprime "TOTAL DEVENGADO", las deducciones con su porcentaje y "NETO A PAGAR" cuando las hay. v1.10 (PR-L15, [PLAN_VACACIONES_PAGO_NOMINA.md](PLAN_VACACIONES_PAGO_NOMINA.md)) añade el **pago de las vacaciones a través de la nómina (§10.15)**: una vacación nace con **`modo_pago`** (`DIRECTO` = como hasta ahora, el módulo la paga; `NOMINA` = cada nómina que cubre el disfrute paga su tramo como devengado con sus deducciones de salud y pensión, el cierre acumula `total_pagado` y la nómina que completa el total la deja `PAGADA` con `metodo_pago = NOMINA`), que **se escoge por vacación en el preview y en `POST liquidaciones/vacaciones`** (default `DIRECTO`, sin parámetro del tenant). Con `NOMINA` el preview trae `nomina.plan_pago[]` / `sin_nomina`, `POST …/pago` paga el **saldo** que las nóminas no pagaron (advertencia `VACACIONES_PAGO_MANUAL_DEL_SALDO`), `DELETE …/pago` responde 409 `VACACION_PAGO_POR_NOMINA` si lo completó una nómina, anular con tramos pagados responde 409 `VACACION_EN_NOMINA_CERRADA`, y `pago.total_pagado` / `pago.pendiente` / `pago.nominas[]` exponen el avance. Además (**D1**) toda liquidación nueva paga los **días comerciales** del disfrute (`dias_pago` = `Dias360`, mínimo 1: 16..31-oct paga 15, 16..28-feb paga 15) en lugar de los calendario; las vacaciones ya liquidadas no cambian (`dias_pago` nulo = calendario). 422 `VACACION_MODO_PAGO_INVALIDO` para `NOMINA` sin disfrute o de un solo día 31. Todo aditivo: `modo_pago` **no** entra al `calculo_hash`, `pago.total_pagado` sigue `null` en `DIRECTO APROBADA` y sin vacaciones `NOMINA` ninguna nómina, liquidación ni comprobante cambia. v1.9 añade, en los **cuatro cargues históricos (§12-§15)**, las columnas opcionales e **informativas `nombres` y `apellidos`** junto a la cédula (B y C de las cuatro plantillas, con alias `nombre`, `nombre_completo`, `apellido`…): se devuelven en `filas[].nombres` / `filas[].apellidos`, quedan en la traza de la fila (`nombre_archivo`) y, cuando no se parecen al nombre de la ficha de esa cédula, producen la advertencia `NOMBRE_DIFIERE_DE_LA_FICHA` (Anexo A.1.3-A.1.6). **El cruce sigue siendo únicamente por `documento`**: el nombre nunca bloquea ni redirige una fila. Una cabecera `nombre` ya no cae en `cabeceras_ignoradas`. Todo aditivo. v1.8 añade la **solicitud de vacaciones PENDIENTE (§10.14)**, registrada desde el módulo Novedades ([API_NOVEDADES.md](API_NOVEDADES.md) §5): una fila de `vacaciones` con `estado = PENDIENTE`, sin valores, que **reserva el rango** (EXCLUDE), **no consume saldo** ni neutraliza nómina y no tiene comprobante. Aprobarla es liquidarla: `preview` y `POST liquidaciones/vacaciones` aceptan **`solicitud_id`** (rellenan `fecha_inicio` / `dias_disfrute`, 409 `VACACION_SOLICITUD_DIFIERE` si difieren) y la misma fila se **promueve en sitio** a `APROBADA` (201 con el **mismo id**); rechazarla es `POST …/{vacacion}/anular` desde `PENDIENTE` (queda `CANCELADA` sin `liquidado_at`). Sin `solicitud_id`, la solicitud bloquea por solape como cualquier vacación viva. El histórico (§10.7) la **excluye por defecto** y cuenta `meta.totales.solicitudes_pendientes`; `GET …/{vacacion}` y el detalle del colaborador la exponen con `es_solicitud` y `solicitud{}`; la causación lista `solicitudes_pendientes[]`; la nómina avisa en `pendientes_por_aprobar.vacaciones`; la liquidación final la bloquea con `VACACION_SOLICITUD_PENDIENTE` (no forzable). Todo aditivo: ni un campo ni un código de v1.7 cambió, y los `calculo_hash` existentes no se mueven (el canon solo gana `solicitud_id`, nulo en las liquidaciones directas). v1.7 añade el **cargue masivo del histórico de liquidaciones finales de contrato desde Excel o CSV (§15)**: un archivo por **año de la fecha de retiro**, una fila por liquidación (varias por colaborador si se retiró y reingresó), cruzado por cédula, con el **desglose por concepto** (todo opcional) y `neto_pagado` obligatorio como **total de control**; crea liquidaciones `origen = HISTORICO` ya `PAGADA`, enlazadas al contrato terminado en esa fecha o **sin contrato** cuando ninguno coincide, con validación previa y todo o nada. En la pestaña Liquidación (§11) las liquidaciones exponen `origen`, el listado y el resumen admiten el filtro `origen` y años desde 2000, las históricas no se editan, aprueban, anulan ni se les registra o anula el pago (409 `LIQUIDACION_HISTORICA`) pero **se eliminan aunque estén pagadas**, y la liquidación de un contrato anterior ya no deja "ya liquidado" a quien reingresó. Los cargues de cesantías (§12.4) y prima (§13.4) distinguen qué pagó una final cargada desde archivo. Todo aditivo. v1.6 añadió el **cargue masivo del histórico de vacaciones desde Excel o CSV (§14)**: un archivo por **año de inicio del disfrute**, una fila por vacación (varias por colaborador), cruzado por cédula, que crea vacaciones `origen = HISTORICO` ya `PAGADA`, con el **valor pagado opcional e informativo** (`valor_pagado`, también en el registro individual de §10.6; no entra a ninguna base ni cálculo), con las mismas reglas de validación previa y todo o nada de los otros históricos, deriva `fecha_fin` o `dias_habiles` con el calendario de festivos cuando falta una de las dos, y **simula el saldo antes y después** por colaborador; además las tres plantillas se descargan también en CSV (`GET …/plantilla?formato=csv`). Todo aditivo. v1.5 añadió el **cargue masivo del histórico de prima de servicios desde Excel o CSV (§13)**: un archivo por semestre ya terminado (el 1° semestre de 2026 incluido), cruzado por cédula, que crea períodos `PRIMA` `origen = HISTORICO` ya cerrados y pagados con las mismas reglas de todo o nada del histórico de cesantías; y el cargue de cesantías (§12) acepta también CSV (`archivo.formato`, `separador`, `codificacion` en la respuesta). Todo aditivo. v1.4 añadió el **cargue masivo del histórico de cesantías e intereses desde Excel (§12)**: un archivo por año cruzado por cédula, que crea períodos `origen = HISTORICO` ya cerrados y consignados; los períodos exponen `origen` y admiten el filtro `origen`; los HISTORICO no se editan, liquidan, reabren ni pagan desde el wizard (409 `PERIODO_HISTORICO`) pero se eliminan aunque estén cerrados; la ficha de la liquidación final muestra los períodos de **todos** los años; el desprendible lleva `historico: true`. Todo aditivo. Cubre las cinco pestañas del módulo. **Cesantías**, **Intereses** y **Prima de servicios** comparten **exactamente los mismos 18 endpoints** por período con `tipo = CESANTIAS` / `INTERESES_CESANTIAS` / `PRIMA`: listado con cards, nuevo período, wizard de 3 pasos (información → colaboradores → confirmación con desprendibles), reabrir, consignación al fondo / pago al trabajador y anulación, desprendible JSON/PDF por colaborador y PDF del período; sus diferencias están reunidas en §2.7 y §2.8. **Vacaciones (§10)** es un flujo por colaborador con **13 endpoints propios** bajo `liquidaciones/vacaciones`. **Liquidación final (§11, nueva en v1.3)** es un flujo **por contrato** con **16 endpoints** bajo `liquidaciones/finales` más **una ruta pública firmada** (`v1/public/liquidaciones/{id}/comprobante.pdf`) para el botón WhatsApp: cesantías e intereses al retiro, prima proporcional, vacaciones compensadas con el saldo total, indemnización del CST art. 64 según motivo y tipo de contrato, deducciones (salud/pensión solo sobre lo salarial, préstamos con autorización, otras manuales), estados `BORRADOR → APROBADA → PAGADA` (+ `ANULADA`), comprobante `LIQ-{n}` (consecutivo por empresa desde v1.15; antes `LIQ-{id}`) JSON = PDF y **simulación** ("Liquidación Normal" del mock) sin persistir. Todos los cambios de v1.3 son **aditivos**: ni un campo ni un código de v1.2 cambió de nombre o de semántica; los `calculo_hash` de cesantías, intereses, prima y vacaciones no se mueven. Marco técnico y legal: [PLAN_CESANTIAS_INTERESES.md](PLAN_CESANTIAS_INTERESES.md), [PLAN_PRIMA_SERVICIOS.md](PLAN_PRIMA_SERVICIOS.md), [PLAN_VACACIONES.md](PLAN_VACACIONES.md) y [PLAN_LIQUIDACION_FINAL.md](PLAN_LIQUIDACION_FINAL.md); secuencia de PRs: [ROADMAP_LIQUIDACIONES.md](ROADMAP_LIQUIDACIONES.md); parámetros `liq_*`: [API_PARAMETRICAS.md](API_PARAMETRICAS.md) §14.
>
> **Índice:** §0 Base, permisos, códigos, enumeraciones y validaciones · §1 Ciclo de vida, mapeo de estados y guía por pantalla · §2 Períodos (incluye §2.7 Intereses y §2.8 Prima) · §3 Colaboradores · §4 Liquidar · §5 Consignación / pago · §6 Desprendible · §7 Auditoría · §8 cURL · §9 Alcance y verificación · **§10 Pestaña Vacaciones** · **§11 Pestaña Liquidación (final de contrato)** · **§12 Histórico de cesantías e intereses desde Excel o CSV (PR-L11)** · **§13 Histórico de prima de servicios desde Excel o CSV (PR-L12)** · **§14 Histórico de vacaciones desde Excel o CSV (PR-L13)** · **§15 Histórico de liquidaciones finales desde Excel o CSV (PR-L14)** · Anexo A catálogo de advertencias · Anexo B discrepancias con el mock.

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
| Ver períodos, resumen, fecha límite | `liquidaciones.ver` |
| Crear período | `liquidaciones.crear` |
| Editar período, listar/agregar/quitar colaboradores | `liquidaciones.editar` |
| Eliminar borrador | `liquidaciones.eliminar` |
| Preview, confirmar, reabrir | `liquidaciones.liquidar` |
| Registrar / anular consignación o pago | `liquidaciones.pagar` |
| Desprendible JSON / PDF por colaborador, PDF del período | `liquidaciones.ver` |
| **Vacaciones** — turnos pendientes, calendario, detalle del colaborador, histórico, comprobante | `liquidaciones.ver` |
| **Vacaciones** — preview, confirmar, anular | `liquidaciones.liquidar` |
| **Vacaciones** — capturar una **base mensual manual** (`ajuste[base_mensual]` en el preview, `ajuste.base_mensual` al confirmar; v1.13) | `liquidaciones.liquidar` **y** `liquidaciones.ajustar_base` (2026-11-19). Reemplaza la base del art. 192 que calcula el motor: administrativo, se asigna aparte. Sin él, la petición que trae el ajuste responde 403 `PERMISSION_DENIED` con `permiso: "liquidaciones.ajustar_base"`; la misma petición sin ajuste pasa |
| **Vacaciones** — interrumpir el disfrute (preview y `POST …/interrumpir`) y cerrar el reintegro (`POST …/reintegro`) (v1.14, §10.16) | `liquidaciones.liquidar` (D6: como anular) |
| **Vacaciones** — registrar histórico previo al sistema | `liquidaciones.editar` |
| **Vacaciones** — registrar / anular pago | `liquidaciones.pagar` |
| **Liquidación final** — resumen, listado, motivos, buscador, ficha, detalle, PDF, PDF de la simulación | `liquidaciones.ver` |
| **Liquidación final** — `POST liquidaciones/finales` (borrador) | `liquidaciones.crear` |
| **Liquidación final** — `PUT` (volver a editar) | `liquidaciones.editar` |
| **Liquidación final** — `DELETE` borrador, o una liquidación `HISTORICO` en cualquier estado (v1.7) | `liquidaciones.eliminar` |
| **Liquidación final** — preview, aprobar ("Aceptar"), anular | `liquidaciones.liquidar` |
| **Liquidación final** — registrar / anular pago | `liquidaciones.pagar` |
| **Liquidación final** — `GET v1/public/liquidaciones/{id}/comprobante.pdf` | **Sin permiso ni sesión**: firma temporal de 72 h (§11.11) |
| **Cargues históricos** (§12 cesantías, §13 prima, §14 vacaciones, §15 liquidaciones finales) — descargar la plantilla (`.xlsx` o `?formato=csv`) | `liquidaciones.importar` **o** `liquidaciones.ver` |
| **Cargues históricos** (§12-§15) — validar e importar el archivo | **`liquidaciones.importar`** (v1.12, 2026-10-16; antes `liquidaciones.editar`). Un solo permiso para los cuatro: cargar deja períodos CERRADOS, vacaciones y liquidaciones PAGADAS con los valores del archivo, es administrativo y se asigna aparte, como `nomina.importar` y `viajes.importar` |
| **Histórico de cesantías** (§12) — eliminar un período HISTORICO / quitar una de sus filas | `liquidaciones.eliminar` / `liquidaciones.editar` (los endpoints de §2.6 y §3.3) |
| **Histórico de prima** (§13) — eliminar un período HISTORICO / quitar una de sus filas | `liquidaciones.eliminar` / `liquidaciones.editar` |
| **Histórico de vacaciones** (§14) — corregir lo cargado (anular la vacación histórica desde §10.10, o reenviar con `sobrescribir`) | `liquidaciones.liquidar` / `liquidaciones.importar` |
| **Histórico de liquidaciones finales** (§15) — corregir lo cargado (eliminar la liquidación histórica con `DELETE liquidaciones/finales/{id}`, o reenviar con `sobrescribir`) | `liquidaciones.eliminar` / `liquidaciones.importar` |

Instalaciones existentes: `php artisan db:seed --class=AddLiquidacionesPermissionsSeeder` (idempotente, asigna los seis del módulo al rol `ADMIN`), desde v1.12 `php artisan db:seed --class=AddLiquidacionesImportarPermissionSeeder` (idempotente, asigna `liquidaciones.importar` al rol `ADMIN`) y, desde v1.13, `php artisan db:seed --class=AddLiquidacionesAjustarBasePermissionSeeder` (idempotente, asigna `liquidaciones.ajustar_base` al rol `ADMIN`). **Ni PR-L8, ni PR-L9, ni PR-L11, ni PR-L12, ni PR-L13 ni PR-L14 añadieron permisos**; el séptimo, `liquidaciones.importar`, llegó el 2026-10-16 para los cuatro cargues históricos, y el octavo, `liquidaciones.ajustar_base`, el 2026-11-19 para la base manual de vacaciones. El módulo no tiene toggle propio en `tenant_config`: cuelga del módulo Nómina.

**Formato de errores:** `{ "message": "...", "code": "CODIGO", ...extra }`. Las validaciones de entrada de Laravel responden 422 con `errors{}` y **sin** `code` (§0.3). Un 500 trae `{message, error}` y queda en el log.

### 0.1 Códigos del módulo

| Código | HTTP | Cuándo | Extra en el cuerpo |
|---|---|---|---|
| `LIQUIDACION_PERIODO_DUPLICADO` | 409 | Ya existe período del mismo `tipo`, `anio` **y `semestre`** (0 en cesantías/intereses; 1|2 en prima: la S1 y la S2 del mismo año conviven) y no viene `permitir_multiple: true`. | `periodos_existentes[]` (descriptor §0.2, con `semestre`) |
| `LIQUIDACION_SEMESTRE_REQUERIDO` | 422 | `tipo = PRIMA` sin `semestre` ∈ {1, 2} en `GET fecha-limite` (en `POST periodos` lo intercepta antes la validación de entrada, `errors.semestre`). | — |
| `LIQUIDACION_RANGO_FUERA_DE_SEMESTRE` | 422 | `fecha_inicio` / `fecha_fin` de una prima fuera de `[01-01, 06-30]` (S1) o `[07-01, 12-31]` (S2), al crear o al editar. | `semestre`, `rango_semestre{inicio, fin}` |
| `LIQUIDACION_PERIODO_CERRADO` | 409 | Editar / eliminar / listar disponibles / agregar / quitar / preview / confirmar sobre una `CERRADA`. 🆕 **(2026-12-17)** Editar, eliminar, agregar y quitar lo comprueban con el período bloqueado: si se confirma a la vez, esperan y responden este 409. | — |
| `LIQUIDACION_PERIODO_NO_CERRADO` | 409 | Reabrir, registrar pagos o pedir el PDF del período sobre un `BORRADOR`. | — |
| `LIQUIDACION_PAGO_YA_REGISTRADO` | 200 ⚠ | La fila ya está consignada/pagada. Viaja en `omitidas[]` del pago masivo (nunca 409). | — |
| `SIN_FONDO_CESANTIAS` | 200 ⚠ | Cesantías: la fila no tiene fondo elegido y no vino `fondo_consignacion`. Viaja en `omitidas[]`. | — |
| `LIQUIDACION_PAGO_NO_REGISTRADO` | 409 | Anular el pago de una fila con `estado_pago = PENDIENTE`. | — |
| `LIQUIDACION_FILA_NO_LIQUIDADA` | 409 / 200 ⚠ | Desprendible (JSON o PDF) de una fila `PENDIENTE` (período sin confirmar). En el pago masivo viaja en `omitidas[]` (defensivo: no ocurre en un período `CERRADA`). | — |
| `LIQUIDACION_DESACTUALIZADA` | 409 | `calculo_hash` enviado ≠ huella actual de los insumos. Volver a pedir el preview. | `hash_actual` |
| `LIQUIDACION_ADVERTENCIAS_BLOQUEANTES` | 409 | Alguna fila con `SIN_DIAS_COMPUTADOS` o `SIN_DEVENGADO` (cesantías) / `SIN_CESANTIAS_LIQUIDADAS` o `SIN_SALDO_CESANTIAS` (intereses). **No se puede forzar.** | `detalle[]` `{fila_id, empleado_id, nombre_completo, codes[]}` |
| `LIQUIDACION_COBERTURA_INCOMPLETA` | 409 | Alguna fila con cobertura **exigible** < 100 % y sin `forzar`. En cesantías/intereses la exigible es la real (`cobertura_nominas_pct`); en prima la cola final sin nómina cerrada de ≤ 30 días cuenta como cubierta (§2.8) y no bloquea. | `colaboradores[]` `{fila_id, empleado_id, nombre_completo, cobertura_pct}` |
| `LIQUIDACION_CON_PAGOS` | 409 | Reabrir con filas consignadas/pagadas. | — |
| `LIQUIDACION_PERIODO_REFERENCIADO` | 409 | Reabrir cesantías con un período de intereses **CERRADA** sobre sus filas; eliminar un borrador de cesantías o quitar una de sus filas mientras un período de intereses (en cualquier estado) las tome como base. En un período `HISTORICO` (§12): eliminarlo o quitar una fila cuando un período o una fila **del sistema** lo toma como base (los intereses históricos del mismo cargue se arrastran). | — |
| `PERIODO_HISTORICO` | 409 | `PUT`, colaboradores disponibles, agregar, preview, confirmar, reabrir, pagos o anular pago sobre un período `origen = HISTORICO` (§12): un histórico solo se ve, se imprime, se elimina o se le quitan filas; para corregirlo se vuelve a cargar el archivo. | — |
| `PERIODO_CESANTIAS_REQUERIDO` | 422 | Crear intereses sin período de cesantías `CERRADA` del año; `periodo_base_id` enviado que no es cesantías `CERRADA` del año y del tenant; varios cerrados sin indicar cuál (adjunta `periodos_cesantias[]`); disponibles/agregar de un período de intereses cuyo padre fue reabierto. | `periodos_cesantias[]?` |
| `COLABORADOR_EN_LIQUIDACION_SOLAPADA` | 201 ⚠ / 409 | El colaborador ya tiene otra fila de la misma prestación con días cruzados (EXCLUDE de la BD). Al agregar viaja en `omitidos[]`; al mover las fechas de un período con `PUT` es un 409 que bloquea. | `liquidacion?` |
| `LIQUIDACION_FILA_NO_ENCONTRADA` | 404 | `{fila}` no pertenece al período (quitar) o no es del tenant del header (pago / desprendible). 🆕 **(2026-12-17)** También al quitar una fila que otra operación ya quitó en ese instante (doble clic). | — |
| `LIQUIDACION_PERIODO_NO_ENCONTRADO` | 404 | El período no es del tenant del header. 🆕 **(2026-12-17)** También al editar, eliminar, agregar o quitar sobre un período que otra operación eliminó en ese instante. | — |
| `LIQUIDACION_PERIODO_MODIFICADO` | 409 | 🆕 **(2026-12-17)** `POST …/colaboradores`: las fechas del período cambiaron mientras se agregaban colaboradores. No agrega ninguno: recargar el período y reintentar. | — |
| `LIQUIDACION_SIN_COLABORADORES` | 422 | Preview / confirmar sin filas; PDF del período sin filas liquidadas. | — |
| `LIQUIDACION_TIPO_NO_SOPORTADO` | 422 | Tipo sin calculador registrado (ninguno de los tres del enum desde PR-L7; reservado para fases futuras). | — |
| `CONFIG_LEGAL_INCOMPLETA` | 422 | Tenant sin `tenant_config`; cesantías o prima con `salario_minimo_vigente = 0` y ninguna nómina cerrada del rango con snapshot del SMLV; intereses con `tasa_interes_cesantias` nula. | — |
| `AJUSTE_SIN_MOTIVO` | 422 | Ajuste manual sin `motivo`, o `forzar: true` sin `motivo_forzado`. | — |
| `LIQUIDACION_RANGO_INVALIDO` | 422 | `fecha_fin < fecha_inicio` (defensivo: la validación de entrada lo atrapa antes). | — |
| `PERMISSION_DENIED` | 403 | Sin el permiso del endpoint. | — |
| `CALC_ERROR` | 422 | Error de dominio no clasificado del motor (mensaje legible). | — |

**Códigos propios de Vacaciones (§10).** Los de arriba que reutiliza con la misma semántica: `LIQUIDACION_DESACTUALIZADA`, `LIQUIDACION_ADVERTENCIAS_BLOQUEANTES`, `LIQUIDACION_COBERTURA_INCOMPLETA`, `LIQUIDACION_PAGO_YA_REGISTRADO` (aquí **409**, no `omitidas[]`: el pago es de una sola vacación), `LIQUIDACION_PAGO_NO_REGISTRADO`, `AJUSTE_SIN_MOTIVO`, `CONFIG_LEGAL_INCOMPLETA`, `PERMISSION_DENIED`, `CALC_ERROR`.

| Código | HTTP | Cuándo | Extra en el cuerpo |
|---|---|---|---|
| `VACACION_NO_ENCONTRADA` | 404 | `{vacacion}` no es del tenant del header o no existe. | — |
| `EMPLEADO_NO_ENCONTRADO` | 404 | `{empleado}` no es del tenant del header, no existe o está eliminado. También en `POST liquidaciones/vacaciones` con un `empleado_id` ajeno. | — |
| `EMPLEADO_NO_ELEGIBLE` | 422 | El colaborador no puede liquidar vacaciones hoy. | `motivo` ∈ `RETIRADO` · `INACTIVO` · `SIN_CONTRATO` · `ELIMINADO` |
| `VACACIONES_SALDO_INSUFICIENTE` | 422 | La solicitud supera los días disponibles (exigibles, o totales con anticipadas). | `dias_disponibles_exigibles`, `dias_causados_periodo_actual`, `anticipadas_habilitadas` |
| `VACACIONES_COMPENSACION_EXCEDE_MITAD` | 422 | `dias_dinero` por encima de la mitad compensable del período (CST 189), calculada **después** de asignar el disfrute de la misma solicitud. | `dias_dinero_max` |
| `VACACIONES_COMPENSACION_SIN_ACUERDO` | 422 | `dias_dinero > 0` sin `acuerdo_escrito: true`. | `dias_dinero` |
| `VACACIONES_INICIO_NO_HABIL` | 422 | `fecha_inicio` cae en un día no hábil. | `motivo` ∈ `DOMINGO` · `FESTIVO` · `SABADO` |
| `VACACIONES_DIAS_INVALIDOS` | 422 | Días negativos, ambos en cero, `dias_dinero` que no es múltiplo de 0,5, disfrute sin `fecha_inicio`, `fecha_liquidacion` futura, o (histórico) días hábiles fuera de `[1, días calendario]`. | según el caso |
| `VACACIONES_VALOR_INVALIDO` | 422 | (histórico, v1.6) `valor_pagado` negativo o mayor que 999.999.999,99. En el cargue por archivo es error **de fila** (§14.4), también cuando la celda no es un número. | `valor_pagado` |
| `VACACIONES_FUERA_DE_CONTRATO` | 422 | El rango de disfrute no está cubierto por los contratos del colaborador. | `fecha_inicio`, `fecha_fin` |
| `VACACIONES_CON_AUSENCIA_EN_RANGO` | 422 | Ausencia `APROBADA`/`LIQUIDADA` dentro del rango: evitaría la doble resta al FIJO. Las `PENDIENTE` solo advierten. | `ausencias[]` |
| `VACACIONES_HISTORICO_EN_NOMINA` | 422 | El histórico previo al sistema cruza una nómina del colaborador ya existente. | `nominas[]` |
| `CALENDARIO_FESTIVOS_AUSENTE` | 422 / ⚠ | Advertencia en preview y calendario; **422 al confirmar**: falta el calendario de festivos de algún año del rango. | `anios[]` |
| `VACACIONES_SOLAPADAS` | 409 | El rango cruza otra vacación no cancelada del colaborador (pre-chequeo o EXCLUDE `vac_empleado_rango_excl`, 23P01). | `vacaciones[]` |
| `VACACION_EN_NOMINA_CERRADA` | 409 | Confirmar o anular con días dentro de una nómina **CERRADA** del colaborador: esos días ya se pagaron o se descontaron. **v1.10:** también anular una vacación `modo_pago = NOMINA` con tramos ya pagados por una nómina (`total_pagado > 0`), y confirmar / anular / pagar el saldo cuando la nómina BORRADOR del rango pasó a CERRADA en carrera. **v1.14:** interrumpir cuando algún **día devuelto** (`fecha_fin nueva + 1 … fecha_fin original`) cae en una nómina CERRADA (los días ya disfrutados sí pueden estar en nóminas cerradas). | `nominas[]` (+ `total_pagado`, `valor_total` en el caso del pago en nómina) |
| `VACACION_YA_INTERRUMPIDA` | 409 | **v1.14.** La vacación ya fue interrumpida una vez (D9): si el colaborador vuelve a salir es otra vacación con los días devueltos. | `fecha_reintegro` |
| `VACACION_REINTEGRO_INVALIDO` | 422 | **v1.14.** `fecha_reintegro` fuera del disfrute: `SIN_DISFRUTE` (≤ `fecha_inicio`: no hubo disfrute, anule la vacación) o `POSTERIOR_AL_FIN` (> `fecha_fin`: nada que interrumpir). También `POST …/reintegro` con un `estado` fuera del catálogo. | `motivo`, `fecha_reintegro`, `fecha_inicio` / `fecha_fin` |
| `VACACION_REINTEGRO_NO_PENDIENTE` | 409 | **v1.14.** `POST …/reintegro` sobre una vacación sin interrupción o cuyo reintegro ya no está `PENDIENTE` (`NO_APLICA`, `DESCONTADO_EN_NOMINA`, `CONDONADO`). | `estado_reintegro` |
| `VACACION_PAGADA` | 409 | Anular una vacación `PAGADA` del sistema: anular antes el pago. En una `NOMINA` pagada por **saldo manual** también; si la completó una nómina es `VACACION_EN_NOMINA_CERRADA`. | `estado` |
| `VACACION_MODO_PAGO_INVALIDO` | 422 | **v1.10.** `modo_pago = NOMINA` en una liquidación sin disfrute (`SIN_DISFRUTE`: una compensación solo en dinero se paga desde el módulo) o de un solo día 31 (`DIA_31`: vale 0 días comerciales y ninguna nómina lo pagaría). | `motivo` ∈ `SIN_DISFRUTE` · `DIA_31` · `MODO_DESCONOCIDO`, `modo_pago` |
| `VACACION_PAGO_POR_NOMINA` | 409 | **v1.10.** `DELETE …/pago` de una vacación cuyo pago lo completó el cierre de una nómina (`metodo_pago = NOMINA`): no hay giro manual que anular. | `referencia_pago`, `nominas[]` |
| `VACACIONES_DESACTUALIZADAS_EN_NOMINA` | 409 | **v1.10.** Lo responde `POST nominas/{id}/cerrar` ([API_NOMINA.md §6.1](API_NOMINA.md)): una fila liquidó un tramo de vacaciones que ya no coincide con la vacación viva; re-liquidar esas filas. | `nomina_empleado_ids[]`, `vacaciones[]` |
| `VACACION_ESTADO_INVALIDO` | 409 | Anular una `CANCELADA`, registrar el pago de una que no está `APROBADA`, (**v1.8**) pedir el comprobante de una solicitud `PENDIENTE`, o (**v1.14**) interrumpir una que no sea del sistema, con disfrute y `APROBADA` o `PAGADA` (solo dinero, `HISTORICO`, `PENDIENTE`, `CANCELADA`). | `estado` (+ `origen` en v1.14) |
| `VACACION_SOLICITUD_NO_PENDIENTE` | 409 | **v1.8.** `solicitud_id` apunta a una vacación que ya no está `PENDIENTE` (ya se aprobó o se rechazó); también al editar o rechazar la solicitud desde Novedades. | `solicitud_id`, `estado` |
| `VACACION_SOLICITUD_DIFIERE` | 409 | **v1.8.** Con `solicitud_id` se enviaron `fecha_inicio` o `dias_disfrute` distintos de los de la solicitud: liquidarla tal como está o editarla antes desde Novedades. | `solicitud_id`, `difiere{}` |
| `VACACION_SOLICITUD_EMPLEADO_DISTINTO` | 422 | **v1.8.** `solicitud_id` es de otro colaborador. | `solicitud_id`, `empleado_id` |
| `VACACIONES_SOLICITUD_RETROACTIVA` | 422 | **v1.8.** (Novedades) la solicitud empieza más de 30 días antes de hoy (desde el 2026-12-19; antes bastaba con que empezara antes de hoy): un disfrute más antiguo se liquida aquí con `VACACIONES_RETROACTIVAS`. | `fecha_inicio`, `hoy`, `fecha_minima`, `dias_retroactivos_max` |

**Códigos propios de la liquidación final (§11, PR-L9).** Reutiliza con la misma semántica: `LIQUIDACION_DESACTUALIZADA` (con `hash_actual`), `LIQUIDACION_ADVERTENCIAS_BLOQUEANTES` (con `detalle[]` de códigos y `bloqueantes[]`), `LIQUIDACION_COBERTURA_INCOMPLETA` (409 forzable), `LIQUIDACION_PAGO_YA_REGISTRADO` / `LIQUIDACION_PAGO_NO_REGISTRADO` (409), `AJUSTE_SIN_MOTIVO`, `CONFIG_LEGAL_INCOMPLETA`, `EMPLEADO_NO_ENCONTRADO` (404), `PERMISSION_DENIED`, `CALC_ERROR`.

| Código | HTTP | Cuándo | Extra en el cuerpo |
|---|---|---|---|
| `LIQUIDACION_NO_ENCONTRADA` | 404 | `{liquidacion}` no es del tenant del header o no existe. | — |
| `EMPLEADO_NO_ELEGIBLE` | 422 | El colaborador no se puede liquidar a esa fecha. | `motivo` ∈ `SIN_CONTRATO_NI_FECHAS` · `ELIMINADO` · `RETIRO_ANTERIOR_AL_CONTRATO` (+ `fecha_inicio`) |
| `MOTIVO_RETIRO_INVALIDO` | 422 | `motivo_retiro` fuera del catálogo (§11.3). | `motivos[]` |
| `TIPO_CONTRATO_REQUERIDO` | 422 | `tipo_contrato` del formulario fuera de `INDEFINIDO` / `TERMINO_FIJO` / `OBRA_LABOR`. | — |
| `FECHA_FIN_PACTADA_REQUERIDA` | 422 | Indemnización de un término fijo sin `fecha_fin_pactada` (ni en el contrato ni en el formulario). | — |
| `DIAS_INDEMNIZACION_REQUERIDOS` | 422 | El motivo indemniza y la ley exige días manuales: obra o labor (≥ 15), término fijo ya vencido sin renovación (CST 46-2) o posible régimen de transición (ingreso ≤ 27-dic-1992). | `motivo` ∈ `DIAS_INDEMNIZACION_REQUERIDOS` · `TERMINO_FIJO_VENCIDO_SIN_RENOVAR` · `POSIBLE_REGIMEN_TRANSICION_ART64`, `minimo?`, `fecha_fin_pactada?` |
| `DEDUCCION_SIN_AUTORIZACION` | 422 | **Solo al guardar (`POST` / `PUT`) y al aprobar** (v1.16; el preview ya no lo lanza: lo trae en `bloqueantes[]`). Se descuenta un préstamo o una deducción manual sin `autorizacion_escrita: true` (CST arts. 59, 149 y 151). | `prestamo_id?`, `saldo_pendiente?` / `indice?`, `nombre?`; `deducciones[]` con todos los descuentos sin autorización |
| `PRESTAMO_NO_VIGENTE` | 422 / 409 | `deducciones.prestamos[].prestamo_id` no es un préstamo `VIGENTE` del colaborador (422 en preview / POST / PUT); al **pagar**, el préstamo descontado ya no está vigente (409: anular, recalcular y aprobar de nuevo). | `prestamo_id`, `estado?` |
| `LIQUIDACION_FECHA_RETIRO_INVALIDA` | 422 | Sin `fecha_retiro` / `fecha_corte`, o el contrato liquidado ya terminó en **otra** fecha (la fecha de retiro debe coincidir con `fecha_terminacion`). | `contrato_id?`, `fecha_terminacion?` |
| `LIQUIDACION_ESTADO_INVALIDO` | 409 | Mutación fuera del estado permitido: `PUT`/`DELETE`/aprobar sobre una que no está `BORRADOR` (el `DELETE` de una `HISTORICO` sí procede en cualquier estado, v1.7); pagar una que no está `APROBADA`; anular una `ANULADA`. | `estado` |
| `LIQUIDACION_HISTORICA` | 409 | **v1.7.** `PUT`, aprobar, anular, registrar el pago o anular el pago de una liquidación `origen = HISTORICO` (§15): es el registro de un pago hecho antes del sistema y no pasa por el ciclo de vida. Se evalúa **antes** que el estado. Para corregirla: eliminarla y volver a cargarla, o recargar el archivo con `sobrescribir`. | `estado`, `origen = HISTORICO` |
| `LIQUIDACION_CONTRATO_YA_LIQUIDADO` | 409 | Ya existe una liquidación **no anulada** del mismo contrato (o del mismo colaborador y fecha de retiro sin contratos): pre-chequeo o único parcial `liq_contrato_activa_unq` / `liq_empleado_retiro_activa_unq` (23505). Si la existente es `HISTORICO` el mensaje pide **eliminarla** (no anularla). También lo responde `POST …/historico/finales` (§15.3) en una carrera con la pestaña. | `liquidacion_id`, `numero_comprobante`, `estado`, `origen` (v1.7) |
| `LIQUIDACION_RETIRO_FUTURO` | 409 | Aprobar con `fecha_retiro` posterior a hoy (se puede previsualizar y guardar en borrador). | `fecha_retiro` |
| `LIQUIDACION_FECHA_RETIRO_DISTINTA` | 409 | Aprobar cuando la ficha ya registra un retiro en **otra** fecha. | `fecha_retiro_ficha`, `fecha_retiro` |
| `LIQUIDACION_CON_PAGO` | 409 | Anular una `PAGADA`: anular antes el pago. | `estado`, `fecha_pago` |
| `ULTIMA_NOMINA_SIN_CERRAR` · `NOMINA_POSTERIOR_AL_RETIRO` | 409 | Bloqueantes **forzables** de `aprobar` sin `forzar` (viajan también en `bloqueantes[]` del preview). | `bloqueantes[]`, `nominas[]` |
| `ENLACE_INVALIDO_O_VENCIDO` | 403 | Ruta pública del PDF con firma inválida, alterada o vencida (render JSON de `InvalidSignatureException`). | — |
| `LIQUIDACION_NO_DISPONIBLE` | 403 | Ruta pública con firma válida pero la liquidación no existe o no está `APROBADA` / `PAGADA`. | — |

**Códigos propios de los históricos cargados desde archivo (§12 cesantías e intereses, PR-L11; §13 prima, PR-L12; §14 vacaciones, PR-L13; §15 liquidaciones finales, PR-L14).** Reutilizan `CONFIG_LEGAL_INCOMPLETA` (422), `COLABORADOR_EN_LIQUIDACION_SOLAPADA` (409, EXCLUDE por carrera con otro cargue o con el wizard; en vacaciones es `VACACIONES_SOLAPADAS`, el EXCLUDE de `vacaciones`; en liquidaciones finales es `LIQUIDACION_CONTRATO_YA_LIQUIDADO`, los únicos parciales de `liquidaciones`), `PERMISSION_DENIED` y `PERIODO_HISTORICO` / `LIQUIDACION_PERIODO_REFERENCIADO` de la tabla principal; el de prima, además, `LIQUIDACION_SEMESTRE_REQUERIDO` (semestre fuera de 1 | 2). Los códigos **por fila** no son HTTP: viajan en `filas[].errores[].code` y `filas[].advertencias[].code` (§12.4, §13.4, §14.4, §15.4).

| Código | HTTP | Cuándo | Extra en el cuerpo |
|---|---|---|---|
| `HISTORICO_ARCHIVO_INVALIDO` | 422 | El archivo no se lee como Excel ni (con extensión `.csv` / `.txt`) como CSV (`motivo = NO_LEGIBLE`: un CSV renombrado a `.xlsx`, un CSV en UTF-32), faltan cabeceras obligatorias (`CABECERAS_FALTANTES`) o supera 1.000 filas de datos (`MAX_FILAS`; en CSV también más de 10.000 líneas físicas). | `motivo`, `faltantes[]?`, `cabeceras_encontradas[]?`, `cabeceras_ignoradas[]?`, `filas?` |
| `HISTORICO_ARCHIVO_VACIO` | 422 | Sin cabecera o sin ninguna fila con datos. | — |
| `HISTORICO_ARCHIVO_CON_ERRORES` | 422 | `POST …/historico/cesantias`, `POST …/historico/prima`, `POST …/historico/vacaciones` o `POST …/historico/finales` con al menos una fila `ERROR`: **nada se cargó** (ni períodos, ni filas, ni vacaciones, ni liquidaciones, ni auditoría; el archivo subido se borra). | `data` (el mismo bloque que devuelve `validar`, §12.2 / §13.2 / §14.2 / §15.2) |
| `HISTORICO_SEMESTRE_NO_CERRADO` | 422 | Histórico de prima de un semestre que todavía no termina (defensa del servicio; la validación de entrada lo responde antes como `errors.semestre`). | `anio`, `semestre`, `fin_semestre` |
| `HISTORICO_ANIO_INVALIDO` | 422 | Histórico de vacaciones o de liquidaciones finales con un año fuera de 2000 … año en curso (defensa del servicio; la validación de entrada lo responde antes como `errors.anio`). | `anio`, `anio_minimo`, `anio_maximo` |

### 0.2 Enumeraciones

| Campo | Valores | Notas |
|---|---|---|
| `tipo` (período y fila) | `CESANTIAS` · `INTERESES_CESANTIAS` · `PRIMA` | Los tres se liquidan (PR-L7). |
| `semestre` (período) | `0` · `1` · `2` | `0` en cesantías e intereses (período anual); `1` (ene–jun) o `2` (jul–dic) **obligatorio** en prima. |
| `estado` (período) | `BORRADOR` → `CERRADA` | Reabrir vuelve a `BORRADOR`. |
| `origen` (período, **PR-L11**) | `SISTEMA` · `HISTORICO` | `SISTEMA` = liquidado por el wizard. `HISTORICO` = cargado desde Excel (§12): nace `CERRADA` con filas `LIQUIDADO` ya consignadas/pagadas, sin `calculo_hash` ni base salarial; solo admite ver, desprendibles, eliminar (aunque esté cerrado) y quitar filas (409 `PERIODO_HISTORICO` en lo demás). Viaja en el ítem del listado, el detalle, el descriptor y `periodo.origen` del desprendible. |
| `estado_pago` (período, **derivado**) | `NA` · `PENDIENTE` · `PARCIAL` · `COMPLETO` | `NA` en borrador; luego según cuántas filas tienen pago. No se persiste. |
| `estado` (fila) | `PENDIENTE` → `LIQUIDADO` | Solo cambia al confirmar / reabrir. |
| `estado_pago` (fila) | `PENDIENTE` · `CONSIGNADO` (cesantías) · `PAGADO` (intereses y prima) | Lo fija el tipo del período, no el body. |
| `metodo_pago` | `TRANSFERENCIA` · `EFECTIVO` · `CHEQUE` · `PILA` | Opcional. |
| `metodo_base` | `ULTIMO_SALARIO` · `PROMEDIO` · `MANUAL` · `null` | `null` solo en intereses sin ajuste. |
| `fuente_base` | `NOMINAS` · `MIXTA` · `MANUAL` | `MIXTA` = nóminas + `devengado_previo`. |
| `fuentes[].tipo_fuente` | `NOMINA` · `CONTRATO` · `AUSENCIA` · `FALTA_IMPLICITA` · `MANUAL` · `VACACION` | Traza persistida al confirmar (§4.2). `VACACION` (PR-L8): el valor del disfrute de unas vacaciones ya pagadas por el módulo, que **es salario** y entra al ordinario de cesantías y prima (§10.12); `ref_id` es el id de la vacación y `regla = VACACIONES_DISFRUTADAS_SON_SALARIO`. |
| `fuentes[].efecto` | `SUMA` · `DESCUENTA` · `NO_DESCUENTA` · `INFORMATIVO` | `NO_DESCUENTA` = ausencia que por política no resta días; `INFORMATIVO` = falta implícita. |
| `fuentes[].regla` | `CONTRATO` · `CST_53_SUSPENSION` · `CST_51_NO_SUSPENDE` · `MINTRABAJO_INJUSTIFICADA` · `POLITICA_TENANT_OFF` · `AFECTA_NOMINA_FALSE` · `SIN_POLITICA` · `FALTA_IMPLICITA_SOLO_ADVIERTE` · `HISTORICO_ARCHIVO` · `null` | Por qué una fuente suma o descuenta. `HISTORICO_ARCHIVO` (PR-L11): fuente `MANUAL` / `INFORMATIVO` de una fila histórica cuyo `detalle` apunta al archivo, la fila del Excel, el valor y quién lo cargó. |
| `origen.modo_dias` (intereses) | `DIAS_VINCULACION` · `DIAS_COMPUTADOS` | Copia de `liq_intereses_dias_modo` al calcular. |
| `fecha-limite.fuente` | `CONFIG` · `DEFAULT` | Si la fecha salió del texto de constantes legales o del valor legal por defecto. |
| `parametros_snapshot.divisor_modo` (prima) | `DIAS_CUBIERTOS` | Opción del motor congelada en prima (§2.8); no existe en cesantías/intereses. |
| `estado` (**vacación**, §10) | `APROBADA` · `PAGADA` · `CANCELADA` · (`PENDIENTE` reservado) | Ciclo propio, sin período: `APROBADA` (liquidada, pendiente de pago) → `PAGADA` → `CANCELADA` (anulada, solo desde `APROBADA`). `PENDIENTE` queda reservado a la solicitud del trabajador (fuera de v1) y hoy no lo produce ningún endpoint. |
| `origen` (**vacación**) | `SISTEMA` · `HISTORICO` | `SISTEMA` = liquidada por el módulo, con valores. `HISTORICO` = disfrutada **antes** del sistema (registro CST art. 187-3): consume saldo, nace `PAGADA`, sin base salarial, con el valor pagado que reportó el empleador o en cero si no lo reportó, y la nómina no la neutraliza (§10.6). |
| `estado_vencimiento` (**vacación**) | `VENCIDA` · `URGENTE` · `PROXIMA` · `CON_TIEMPO` · `AL_DIA` | Días hasta `fecha_vencimiento` (= fin del período de causación + 1 año, CST 187): < 0 · ≤ 30 · ≤ 90 · > 90 · sin saldo exigible. Ordena "Turnos pendientes". |
| `metodo_pago` (**vacación**) | `TRANSFERENCIA` · `EFECTIVO` · `CHEQUE` (+ `NOMINA` solo de lectura) | **Obligatorio** en el pago; sin `PILA`: las vacaciones se pagan a la persona, no a un fondo. **v1.10:** `NOMINA` lo escribe el cierre de la nómina que completa el pago de una vacación `modo_pago = NOMINA`; el request de pago manual lo rechaza (422). |
| `modo_pago` (**vacación**, **v1.10**) | `DIRECTO` · `NOMINA` | Cómo se paga, escogido al liquidar (default `DIRECTO`). `DIRECTO` = el módulo la paga con `POST …/pago`. `NOMINA` = cada nómina que cubre el disfrute paga su tramo (§10.15); solo en vacaciones `SISTEMA` con disfrute (CHECKs). Filtro `modo_pago` en §10.7. |
| `dias_pago` (**vacación**, **v1.10**) | entero ≥ 1 · `null` | Días **comerciales** remunerados del disfrute (`Dias360`, mínimo 1) en las liquidaciones nuevas, sea cual sea el modo (D1): `valor_disfrute = valor_dia × dias_pago`. `null` = liquidada antes de v1.10 con los días calendario, o sin disfrute. |
| `deducciones` · `valor_neto` (**vacación**, **v1.11**) | `{salud, pension, fsp, total}` · decimal | Lo que el comprobante `DIRECTO` descuenta al trabajador sobre el disfrute (tasas de `nomina_concepto`, fallback 4/4; tramo FSP por base mensual) y `valor_neto = valor_total − deducciones.total` = lo que se le gira. Todo en 0 y `valor_neto = valor_total` en `NOMINA` (descuenta la nómina), `HISTORICO`, `LIQUIDACION_FINAL` y en las liquidadas antes de v1.11. `valor_total` y `pago.total_pagado` siguen siendo el **bruto**. |
| `metodo_base` / `fuente_base` (**vacación**) | `ULTIMO_SALARIO` · `PROMEDIO` · `MANUAL` / `NOMINAS` · `MIXTA` · `MANUAL` | Mismos valores que en los períodos, con la base del art. 192 (§10.4). |
| `origen` (**vacación**, PR-L9) | + `LIQUIDACION_FINAL` | Compensación **total** al retiro creada al aprobar una liquidación final (§11.7): solo dinero, `dias_dinero` con dos decimales (34,46), sin acuerdo escrito ni tope de la mitad; `liquidacion_id` apunta a la liquidación. |
| `tipo` (**liquidación final**, §11) | `FINAL` · `SIMULACION` | `FINAL` (default) liquida el retiro; `SIMULACION` es la "Liquidación Normal" del mock: estado de cuenta a `fecha_corte`, sin motivo, sin indemnización, sin persistir ni pagar. |
| `estado` (**liquidación final**) | `BORRADOR` → `APROBADA` → `PAGADA` · `ANULADA` | `BORRADOR` editable y recalculable; `APROBADA` inmutable (retiro aplicado, vacación creada, hash congelado); `PAGADA` pago único; `ANULADA` desde `BORRADOR` o `APROBADA` sin pago. |
| `origen` (**liquidación final**, **PR-L14**) | `SISTEMA` · `HISTORICO` | `SISTEMA` = calculada por la pestaña. `HISTORICO` = cargada desde archivo (§15): nace `PAGADA` con los valores que reportó el empleador, sin nóminas ni bases, sin aplicar el retiro, sin vacación compensada y sin saldar préstamos; solo admite ver, imprimir, compartir y eliminar (409 `LIQUIDACION_HISTORICA` en lo demás). Viaja en el listado, el comprobante, `liquidacion_activa` del buscador y el extra de `LIQUIDACION_CONTRATO_YA_LIQUIDADO`. |
| `historico.contrato_enlace` (**liquidación final** `HISTORICO`) | `EXACTO` · `FICHA` · `SIN_CONTRATO` | Cómo se enlazó el contrato en el cargue (§15): el terminado en la fecha de retiro · colaborador sin contratos cuya ficha registra ese retiro · ninguno coincide (`contrato.id = null`). |
| `historico.fecha_ingreso_origen` · `historico.salario_base_origen` | `CONTRATO` · `ARCHIVO` · `FICHA` · `DESCONOCIDO` | De dónde salió el dato. `DESCONOCIDO` solo en el salario: ni el archivo ni el contrato lo informan y `empleado.salario_contractual` viaja `null`. |
| `motivo_retiro` (**liquidación final**) | `RENUNCIA` · `RENUNCIA_MOTIVADA` · `DESPIDO_SIN_JUSTA_CAUSA` · `DESPIDO_CON_JUSTA_CAUSA` · `MUTUO_ACUERDO` · `VENCIMIENTO_PLAZO` · `TERMINACION_OBRA` · `PERIODO_PRUEBA` · `FALLECIMIENTO` · `PENSION` · `OTRO` | Catálogo de `GET liquidaciones/finales/motivos` con `etiqueta` e `indemniza` (solo `DESPIDO_SIN_JUSTA_CAUSA` y `RENUNCIA_MOTIVADA`). Al aprobar, la ficha y el contrato reciben la **etiqueta**. |
| `tipo_contrato` (**contrato y liquidación final**) | `INDEFINIDO` · `TERMINO_FIJO` · `OBRA_LABOR` | Columna nueva `empleado_contratos.tipo_contrato` (default `INDEFINIDO`) + `fecha_fin_pactada` (obligatoria en término fijo). La liquidación lo congela (`contrato.tipo_contrato`) y admite override con `motivo_override` (`tipo_contrato_origen = MANUAL`). |
| `conceptos[].codigo` (**liquidación final**) | Devengados: `SALARIO_PENDIENTE` · `CESANTIAS` · `INTERESES_CESANTIAS` · `PRIMA` · `VACACIONES` · `INDEMNIZACION` · `OTRO_DEVENGADO` · Deducciones: `SALUD` · `PENSION` · `PRESTAMO` · `OTRA_DEDUCCION` | Orden fijo del comprobante. `SALARIO_PENDIENTE` y `OTRO_DEVENGADO` solo existen como captura manual (`devengados_manuales[]`); `OTRO_DEVENGADO`, `PRESTAMO` y `OTRA_DEDUCCION` pueden repetirse (`ref_id`). |
| `metodo_pago` (**liquidación final**) | `TRANSFERENCIA` · `EFECTIVO` · `CHEQUE` | Obligatorio en el pago; sin `PILA`. |

**Descriptor de período** (usado en `periodos_existentes[]`, `periodos_cesantias[]`, `periodo_base`, `excluidos[].liquidacion`, `omitidos[].liquidacion`, `periodos{cesantias, intereses}` de §12): `{id, tipo, anio, semestre, descripcion, fecha_inicio, fecha_fin, estado, origen, total_colaboradores}` (`origen` desde v1.4).

### 0.3 Validación de entrada (422 de Laravel, `errors{}` sin `code`)

| Endpoint | Reglas |
|---|---|
| `GET periodos/resumen` | `tipo` opcional ∈ `tipo`; `anio` opcional entero 2020–2099; `semestre` opcional ∈ {1, 2}; `origen` opcional ∈ `SISTEMA`/`HISTORICO` (v1.4). |
| `POST historico/cesantias/validar` · `POST historico/cesantias` (§12) | **Multipart.** `archivo` **obligatorio**, `.xlsx`/`.xls`, ≤ 5 MB; `anio` **obligatorio** entero entre 2020 y el **año anterior al actual** ("solo años ya cerrados"); `sobrescribir` booleano (`"1"`/`"0"` en multipart). |
| `POST historico/vacaciones/validar` · `POST historico/vacaciones` (§14) | **Multipart.** `archivo` **obligatorio**, `.xlsx`/`.xls`/`.csv`, ≤ 5 MB; `anio` **obligatorio** entero entre **2000 y el año en curso** (es el año de la fecha de inicio del disfrute; la fila decide con `fecha_inicio ≤ hoy`); `sobrescribir` booleano. |
| `POST historico/finales/validar` · `POST historico/finales` (§15) | **Multipart.** `archivo` **obligatorio**, `.xlsx`/`.xls`/`.csv`, ≤ 5 MB; `anio` **obligatorio** entero entre **2000 y el año en curso** (es el año de la fecha de retiro; la fila decide con `fecha_retiro ≤ hoy`); `sobrescribir` booleano. |
| `GET historico/{cesantias\|prima\|vacaciones\|finales}/plantilla` | `formato` opcional ∈ `xlsx` (default) / `csv` (v1.6; `finales` desde v1.7). |
| `GET periodos/fecha-limite` | `tipo` **obligatorio** ∈ {`CESANTIAS`, `INTERESES_CESANTIAS`, `PRIMA`}; `anio` **obligatorio** entero 2020–2099; `semestre` ∈ {1, 2} (**obligatorio para PRIMA**, si falta 422 `LIQUIDACION_SEMESTRE_REQUERIDO`). |
| `POST periodos` | `tipo` obligatorio ∈ `tipo`; `anio` obligatorio 2020–2099; `semestre` ∈ {1, 2} **obligatorio si `tipo = PRIMA`** (`errors.semestre`; se ignora en los demás tipos); `descripcion` ≤ 150; `notas` ≤ 2000; `fecha_inicio` / `fecha_fin` fechas **dentro del año** y `fecha_fin ≥ fecha_inicio` (en prima además dentro del semestre → 422 `LIQUIDACION_RANGO_FUERA_DE_SEMESTRE` con `code`); `fecha_limite_legal` fecha; `periodo_base_id` entero; `permitir_multiple` booleano. |
| `PUT periodos/{id}` | `descripcion` ≤ 150; `notas` ≤ 2000; `fecha_inicio` / `fecha_fin` dentro del año del período y coherentes (prima: dentro del semestre); `fecha_limite_legal` fecha. |
| `POST …/colaboradores` | `empleado_ids[]` de enteros **o** `todos: true` (uno de los dos; `errors.empleado_ids` si falta). |
| `POST …/confirmar` | `calculo_hash` string de 64 caracteres (nullable, ver §4.2); `ajustes[]` con `empleado_id` obligatorio, `motivo` ≤ 500, `fecha_computo_desde` fecha, `dias_computados` 0–720, `base_prestacional` ≥ 0, `devengado_previo{desde, hasta, ordinario, dias(1–360)}` obligatorios dentro del objeto y `variables`/`auxilio` ≥ 0; `forzar` booleano; `motivo_forzado` ≤ 500. |
| `POST …/reabrir` | `motivo` **obligatorio**, 5–500. |
| `POST …/pagos` | `empleado_ids[]` **o** `todos: true`; `fecha_pago` **obligatoria**, fecha **≤ hoy** ("La fecha de pago no puede ser futura."); `metodo_pago` ∈ `metodo_pago`; `referencia_pago` ≤ 100; `fondo_consignacion` ≤ 50; `observacion` ≤ 500. |
| `GET vacaciones/pendientes` | `q` ≤ 100; `estado` ∈ `estado_vencimiento`; `page` ≥ 1; `per_page` 1–100 (default 15). |
| `GET vacaciones/calendario` | `fecha_inicio` **obligatoria**, fecha; `dias_habiles` **obligatorio**, entero 1–60. |
| `GET vacaciones/colaboradores/{empleado}/preview` | `fecha_inicio` fecha (obligatoria **si** `dias_disfrute > 0`); `dias_disfrute` **obligatorio**, entero 0–60; `dias_dinero` numérico 0–30 **en múltiplos de 0,5**; `fecha_liquidacion` fecha ≤ hoy; **v1.13:** `ajuste[base_mensual]` numérico **> 0** ("La base mensual manual debe ser mayor que cero.") y `ajuste[motivo]` ≤ 500 (opcional aquí); con `ajuste[base_mensual]` no vacío el request exige además `liquidaciones.ajustar_base` (403, antes de validar). `withValidator`: alguno de los dos días > 0. |
| `POST vacaciones` | Lo anterior + `empleado_id` **obligatorio** entero; `calculo_hash` **obligatorio**, 64 caracteres; `acuerdo_escrito` booleano; `observacion` ≤ 2000; `ajuste.base_mensual` numérico **> 0** (v1.13; antes ≥ 0) y `ajuste.motivo` ≤ 500 (la validación lo deja opcional a propósito: el servicio responde 422 `AJUSTE_SIN_MOTIVO` con `code`); con `ajuste.base_mensual` el request exige además `liquidaciones.ajustar_base` (403); `forzar` booleano; `motivo_forzado` ≤ 500 (`required_if:forzar,true`). |
| `POST vacaciones/historico` | `empleado_id`, `fecha_inicio` y `fecha_fin` (≥ inicio) **obligatorios**; `dias_habiles` **obligatorio** entero 1–120; `dias_dinero` numérico 0–30 en múltiplos de 0,5; `valor_pagado` numérico 0–999.999.999,99 (opcional, v1.6); `fecha_pago` fecha ≤ hoy; `observacion` ≤ 2000. |
| `GET vacaciones` | `q` ≤ 100; `desde` / `hasta` fechas; `estado` ∈ `estado` de vacación; `origen` ∈ `origen`; `empleado_id` entero; **v1.14:** `interrumpida` booleano, `reintegro_pendiente` booleano; `page` ≥ 1; `per_page` 1–100. |
| `POST vacaciones/{vacacion}/pago` | `fecha_pago` **obligatoria**, fecha ≤ hoy; `metodo_pago` **obligatorio** ∈ `TRANSFERENCIA`/`EFECTIVO`/`CHEQUE`; `referencia_pago` ≤ 100; `observacion` ≤ 500. |
| `POST vacaciones/{vacacion}/anular` | `motivo` **obligatorio**, ≤ 500. |
| `GET vacaciones/{vacacion}/interrumpir/preview` (v1.14) | `fecha_reintegro` **obligatoria**, fecha. Que esté dentro del disfrute lo responde el servicio (422 `VACACION_REINTEGRO_INVALIDO`). |
| `POST vacaciones/{vacacion}/interrumpir` (v1.14) | `fecha_reintegro` **obligatoria**, fecha; `motivo` **obligatorio**, 5–500; `autorizacion_descuento` booleano. |
| `POST vacaciones/{vacacion}/reintegro` (v1.14) | `estado` **obligatorio** ∈ `DESCONTADO_EN_NOMINA` / `CONDONADO`; `nomina_empleado_id` entero; `motivo` ≤ 500 (**obligatorio si** `estado = CONDONADO`). |
| `GET finales/resumen` · `GET finales` | `anio` entero **2000**–2099 (v1.7; antes desde 2020); `origen` ∈ `SISTEMA`/`HISTORICO` (v1.7); `estado` ∈ `estado` de liquidación final; `motivo_retiro` ∈ catálogo; `q` ≤ 100; `page` ≥ 1; `per_page` 1–50 (default 15). `resumen` solo lee `anio` y `origen`. |
| `GET finales/colaboradores` | `q` ≤ 100 (nombre, cédula o cargo; máx. 30 resultados). |
| `POST finales/preview` · `POST finales` · `PUT finales/{id}` · `POST finales/simulacion/pdf` | Mismo body (§11.6): `tipo` ∈ `FINAL`/`SIMULACION`; `empleado_id` **obligatorio** entero (en `PUT` viene de la fila); `fecha_retiro` fecha **obligatoria salvo** `SIMULACION`; `fecha_corte` fecha **obligatoria si** `SIMULACION`; `motivo_retiro` ∈ catálogo, **obligatorio salvo** `SIMULACION`; `tipo_contrato` ∈ 3 valores; `fecha_fin_pactada` fecha; `motivo_override` ≤ 500; `dias_indemnizacion` numérico 0–3600; `ajustes.{CESANTIAS,INTERESES_CESANTIAS,PRIMA,VACACIONES,INDEMNIZACION}` objetos con numéricos ≥ 0 (`dias_computados` ≤ 720, `fecha_computo_desde` fecha) y `motivo` ≤ 500; `devengados_manuales[]` (≤ 20) con `codigo` ∈ `SALARIO_PENDIENTE`/`OTRO_DEVENGADO` **obligatorio**, `dias` 0–60, `valor` ≥ 0, `nombre` ≤ 100, `motivo` ≤ 500; `deducciones.seguridad_social` booleano, `deducciones.autorizacion_escrita` booleano, `deducciones.prestamos[].prestamo_id` **obligatorio** entero + `descontar` booleano, `deducciones.otras[]` (≤ 20) con `nombre` ≤ 100 y `valor` ≥ 0 **obligatorios**, `motivo` ≤ 500, `autorizacion_escrita` booleano; `observaciones` ≤ 2000; `forzar` booleano; `motivo_forzado` ≤ 500 (`required_if:forzar,true`); `calculo_hash` 64 caracteres (opcional). |
| `POST finales/{id}/aprobar` | `calculo_hash` **obligatorio**, 64 caracteres; `forzar` booleano; `motivo_forzado` ≤ 500 (`required_if:forzar,true`). |
| `POST finales/{id}/anular` | `motivo` **obligatorio**, 5–500. |
| `POST finales/{id}/pago` | `fecha_pago` **obligatoria**, fecha ≤ hoy; `metodo_pago` **obligatorio** ∈ `TRANSFERENCIA`/`EFECTIVO`/`CHEQUE`; `referencia_pago` ≤ 100; `observacion` ≤ 500. |
| `GET finales/{id}/comprobante/pdf` · `POST finales/simulacion/pdf` | `inline` booleano (`?inline=1` = PDF en el navegador, "Imprimir"). |

La validación de entrada corre **antes** que las guardas de negocio: un `fecha_pago` futuro sobre un borrador responde 422 de validación, no 409. En vacaciones, el request solo valida la **forma**; la coherencia de negocio (saldo, mitad compensable, día hábil, contrato, acuerdo escrito) la resuelve el servicio con sus códigos 422 de §0.1.

---

## 1. Ciclo de vida — wizard de 3 pasos + post-wizard

```
Listado ──► POST periodos (BORRADOR)
             │
   Wizard "Liquidar"
   1. GET  periodos/{id}                           información del período (solo lectura)
   2. GET  periodos/{id}/colaboradores-disponibles  elegibles + excluidos con motivo
      POST periodos/{id}/colaboradores             {empleado_ids[]} | {todos: true}
      DELETE periodos/{id}/colaboradores/{fila}
   3. GET  periodos/{id}/preview                   un desprendible por fila + calculo_hash
      POST periodos/{id}/confirmar                 {calculo_hash, ajustes?, forzar?}  → CERRADA
             │
   Post-wizard (período CERRADA)
      POST   periodos/{id}/pagos  {todos|empleado_ids, fecha_pago, …}   consignar al fondo / pagar (éxito parcial)
      DELETE periodo-empleados/{fila}/pago                              anular una consignación registrada por error
      GET    periodo-empleados/{fila}/desprendible[/pdf]                comprobante por colaborador
      GET    periodos/{id}/desprendibles/pdf                            PDF del período (una página por colaborador)
      POST   periodos/{id}/reabrir  {motivo}         → BORRADOR (solo sin pagos y sin intereses cerrados)
```

**Estados del período:** `BORRADOR` → `CERRADA`. `estado_pago` es derivado: `NA` en borrador; `PENDIENTE` / `PARCIAL` / `COMPLETO` según las filas consignadas. `vencida = true` cuando hoy > `fecha_limite_legal` y `estado_pago ≠ COMPLETO`.

**Estados de la fila:** `PENDIENTE` (agregada) → `LIQUIDADO` (al confirmar). `estado_pago` de la fila: `PENDIENTE` / `CONSIGNADO` (cesantías) / `PAGADO` (intereses). Registrar o anular un pago **no** cambia el `estado` de la fila ni del período: la liquidación es inmutable y el pago es un hecho posterior que se anota encima.

### 1.1 Mapeo de estados a la UI

| Situación | `estado` | `estado_pago` | `vencida` | Acciones habilitadas |
|---|---|---|---|---|
| Recién creado, sin filas | `BORRADOR` | `NA` | `false` | **Liquidar** (abre el wizard en el paso 1), Editar, Eliminar |
| Borrador con colaboradores | `BORRADOR` | `NA` | `false` | Liquidar (paso 2/3), Editar, Eliminar |
| Cerrado sin pagos | `CERRADA` | `PENDIENTE` | según fecha | **Ver**, Consignar/Pagar todos, Registrar por fila, Desprendibles (fila y período), **Reabrir** |
| Cerrado con pagos parciales | `CERRADA` | `PARCIAL` | según fecha | Ver, Consignar/Pagar pendientes, Anular por fila, Desprendibles; Reabrir **deshabilitado** (409 `LIQUIDACION_CON_PAGOS`) |
| Cerrado y todo pagado | `CERRADA` | `COMPLETO` | `false` | Ver, Anular por fila, Desprendibles |
| Cerrado y vencido | `CERRADA` | `PENDIENTE` / `PARCIAL` | `true` | Igual que la fila correspondiente + badge "Vencida" con `advertencias_globales[FECHA_LIMITE_VENCIDA].dias_mora` |
| Cesantías con intereses cerrados encima | `CERRADA` | cualquiera | — | Reabrir **deshabilitado** (409 `LIQUIDACION_PERIODO_REFERENCIADO`); el detalle no lo anticipa: manejar el 409 |

Por fila del período cerrado: `estado_pago = PENDIENTE` → botón *Registrar consignación / pago* (`POST …/pagos {empleado_ids:[empleado.id]}`); `CONSIGNADO` / `PAGADO` → *Anular* (`DELETE periodo-empleados/{fila.id}/pago`) y los datos del giro (`fecha_pago`, `metodo_pago`, `referencia_pago`, `fondo_consignacion`, `dias_mora`). *Desprendible* siempre que `estado = LIQUIDADO`.

### 1.2 Guía por pantalla

**Pantalla 1 — Listado (una pestaña por `tipo`).** Al entrar y al cambiar de pestaña: `GET periodos/resumen?tipo=` (cards) y `GET periodos?tipo=&anio=&estado=&q=&per_page=` (tabla). Columnas: `descripcion`, `anio`, `estado`, `total_colaboradores`, `total_liquidado`, `total_consignado`, `fecha_limite_operativa` (tooltip con `fecha_limite_legal` y `dias_para_limite`), `vencida`. Acción por fila según §1.1. El botón "Nuevo período" abre la pantalla 2 con el `tipo` de la pestaña.

**Pantalla 2 — Nuevo período.** Al abrir: `GET periodos/fecha-limite?tipo=&anio=` para precargar la fecha límite (pintar legal y operativa; si `es_dia_habil = false` mostrar `advertencias[]`). Enviar `POST periodos`. Manejar: 409 `LIQUIDACION_PERIODO_DUPLICADO` → mostrar `periodos_existentes[]` y ofrecer "crear otro" reenviando con `permitir_multiple: true`; 422 `PERIODO_CESANTIAS_REQUERIDO` **sin** `periodos_cesantias[]` → "primero confirme las cesantías del año"; **con** `periodos_cesantias[]` → selector y reenvío con `periodo_base_id`; 422 de validación → errores por campo. Con 201, navegar al wizard con `data.id`. No hay campo "fondo": va por colaborador (§2.4).

**Pantalla 3 — Wizard "Liquidar" (BORRADOR) / "Ver" (CERRADA).**
- *Paso 1*: `GET periodos/{id}`; pintar `data` (solo lectura) y `advertencias_globales[]`. Si `estado = CERRADA` la misma llamada alimenta la vista "Ver" con `filas[]` y `totales`, y las acciones post-wizard de §1.1.
- *Paso 2*: `GET …/colaboradores-disponibles` (tabla de elegibles con checkbox; `meta.excluidos[]` en un panel aparte con el `motivo`); "Agregar todos" → `POST …/colaboradores {todos:true}`; selección → `{empleado_ids}`; mostrar `omitidos[]` como toast; quitar → `DELETE …/colaboradores/{fila}`. Los ya agregados vuelven en `GET periodos/{id}.filas[]`, no en disponibles (`YA_EN_PERIODO`).
- *Paso 3*: `GET …/preview`; una tarjeta/desprendible por `filas[]` (mismo contrato que el comprobante final, §6); `bloqueantes[]` y `cobertura_incompleta[]` arriba del botón Confirmar; capturar `ajustes[]` por colaborador (siempre con `motivo`); enviar `POST …/confirmar {calculo_hash, ajustes, forzar, motivo_forzado}`. Manejar 409 `LIQUIDACION_DESACTUALIZADA` (recargar el preview), 409 `LIQUIDACION_ADVERTENCIAS_BLOQUEANTES` (`detalle[]`: quitar o ajustar), 409 `LIQUIDACION_COBERTURA_INCOMPLETA` (`colaboradores[]`: capturar `devengado_previo` o confirmar con `forzar` + `motivo_forzado`). Con 200 mostrar `data` (ya `CERRADA`) y habilitar el post-wizard.

Intereses: el mismo wizard; en el paso 2 la tabla trae `saldo_cesantias`, `dias_base_intereses`, `tasa` e `intereses_estimados` (§2.7); en el paso 3 la tarjeta pinta `origen` en lugar de la base con nóminas.

Prima: el mismo wizard con `tipo = PRIMA`. Listado con el filtro **Semestre** (`?semestre=1|2`) y la columna "Días prom." (`dias_promedio`); formulario con el select **Semestre** (`semestre` obligatorio) y `GET fecha-limite?tipo=PRIMA&anio=&semestre=`; paso 2 con `dias_computados` (180 en semestre completo) y `dias_proyectados`; paso 3 con `base.dias_proyectados` y la advertencia `PRIMA_TRAMO_PROYECTADO` cuando la última nómina del semestre aún no está cerrada (no bloquea, §2.8); post-wizard con **pago** al trabajador (`PAGADO`, sin fondo) y desprendible `PRI-…`.

**Mapeo del mock (acciones por fila del período cerrado):** botón *Registrar consignación* → `POST …/pagos {empleado_ids:[id]}` (o *Consignar todos* → `{todos:true}`); botón *Desprendible* → `GET …/desprendible` (pantalla) y `…/desprendible/pdf` (descarga); *Anular* → `DELETE periodo-empleados/{fila}/pago`.

**Pantalla 4 — Vacaciones (§10).** No usa el wizard ni `liquidaciones/periodos`: son cuatro vistas encadenadas por colaborador.
- *Turnos pendientes*: `GET liquidaciones/vacaciones/pendientes?q=&estado=&per_page=` al entrar. La tabla ya viene ordenada por vencimiento (nulos al final); pintar `estado_vencimiento` como badge y `dias_para_vencimiento` (negativo = vencida) como "Vence en N días" / "Venció hace N días". `meta.totales.por_estado` alimenta los contadores de la cabecera. El botón *Liquidar* de cada fila abre la vista siguiente con `empleado.id`.
- *Liquidar un colaborador*: `GET …/colaboradores/{empleado}` una vez (card de salario, valor día, días disponibles, `dias_dinero_max`, períodos de causación e histórico). El datepicker de "días de disfrute" llama `GET …/calendario?fecha_inicio=&dias_habiles=` en cada cambio para pintar la fecha fin, los días calendario y (v1.10) `dias_pago` **sin** tocar al colaborador. **Selector "Forma de pago" (v1.10, imprescindible):** *Pago directo* (`modo_pago = DIRECTO`, default) / *En nómina* (`NOMINA`); sin el selector todo sigue siendo `DIRECTO`. Al completar el formulario, `GET …/colaboradores/{empleado}/preview?…&modo_pago=` devuelve el comprobante completo más `bloqueantes[]` y `calculo_hash` (idéntico en los dos modos): pintar esa misma vista que el comprobante final (§10.11) y, en `NOMINA`, la tabla `nomina.plan_pago[]` + `nomina.sin_nomina` ("qué nómina pagará cada tramo"); deshabilitar *Confirmar* mientras haya un bloqueante no forzable. `POST liquidaciones/vacaciones` con el hash y `modo_pago` cierra la operación.
- *Histórico*: `GET liquidaciones/vacaciones?q=&desde=&hasta=&estado=&origen=&modo_pago=&empleado_id=&per_page=` con `meta.totales` para las cards (v1.10: `pendientes_pago_nomina`). Columnas nuevas (v1.10): "Forma de pago" (`modo_pago`) y "Pagado / Pendiente" (`pago.total_pagado` / `pago.pendiente`, solo con valor en `NOMINA`). Por fila: *Registrar pago* (`POST …/{id}/pago`; en una `NOMINA` el botón es **"Pagar saldo"** y paga `pago.pendiente`), *Anular pago* (`DELETE …/{id}/pago`; oculto si `pago.metodo_pago = NOMINA`), *Anular* (`POST …/{id}/anular`; oculto en una `NOMINA` con `pago.total_pagado > 0`) y *Comprobante* (`GET …/{id}/comprobante[/pdf]`), habilitados según `estado` (§10.1).
- *Comprobante*: el JSON de `GET …/{id}/comprobante` es el mismo array que imprime el PDF; el botón de descarga pide `…/comprobante/pdf` con el header `Authorization`.

El colaborador que está de vacaciones **no** desaparece de la planilla ni de la nómina: la cobertura lo cuenta como presente, "registrar faltantes" lo omite y la nómina del período neutraliza sus días (§10.12). Ver [API_OPERACIONES.md](API_OPERACIONES.md) y [API_NOMINA.md](API_NOMINA.md).

**Pantalla 5 — Liquidación (final de contrato, §11).** Flujo **por contrato**, sin wizard; cinco vistas del mock:
- *Listado*: `GET liquidaciones/finales/resumen?anio=` (cards *Borradores · Aprobadas · Pagadas · Monto por pagar*) y `GET liquidaciones/finales?q=&estado=&anio=&motivo_retiro=&per_page=` (tabla `empleado.nombre_completo` + `cargo` · `motivo_etiqueta` · `fecha_retiro` · `total_neto` · `estado`). *Ver detalle* → `GET …/{id}`. El botón **Nueva Liquidación** abre la vista de tipo.
- *Tipo de liquidación*: dos tarjetas. **Liquidación Final** → formulario con `tipo = FINAL`. **Liquidación Normal** → el mismo formulario con `tipo = SIMULACION` y `fecha_corte` en lugar de retiro/motivo: es un **estado de cuenta** que nunca se guarda ni se paga (§11.9).
- *Formulario*: `GET …/colaboradores?q=` (buscador; deshabilitar a quien traiga `liquidacion_activa`), `GET …/colaboradores/{empleado}` (ficha: contrato con `tipo_contrato`, retiro ya registrado, saldo de vacaciones, préstamos vigentes con saldo, última nómina, períodos del año, liquidaciones previas, `motivos`), `GET …/motivos` (select *Motivo de Retiro*). Los inputs *Salario / Aux. Transporte / Días* de cada bloque **no se calculan en el navegador**: viajan como `ajustes[CODIGO]` con `motivo` y el backend re-pinta `data.conceptos`. Cada cambio del formulario → `POST …/preview`; el botón *Guardar* → `POST liquidaciones/finales` (201 BORRADOR).
- *Detalle*: `GET …/{id}` es el comprobante completo (§11.8). Botones: **Volver a Editar** → `PUT …/{id}` (solo BORRADOR) · **Aceptar** → `POST …/{id}/aprobar {calculo_hash}` (aplica el retiro en la ficha y el contrato; manejar 409 `LIQUIDACION_DESACTUALIZADA` recargando, 409 `LIQUIDACION_ADVERTENCIAS_BLOQUEANTES` mostrando `detalle[]`, y los forzables `ULTIMA_NOMINA_SIN_CERRAR` / `NOMINA_POSTERIOR_AL_RETIRO` / `LIQUIDACION_COBERTURA_INCOMPLETA` ofreciendo `forzar` + `motivo_forzado`) · **Imprimir** → `GET …/{id}/comprobante/pdf?inline=1` · **Descargar PDF** → `GET …/{id}/comprobante/pdf` · **WhatsApp** → `window.open(data.compartir.whatsapp_url)` (solo cuando `compartir` no es `null`: APROBADA/PAGADA; el enlace abre sin sesión) · *Registrar pago* → `POST …/{id}/pago` · *Anular pago* → `DELETE …/{id}/pago` · *Anular* → `POST …/{id}/anular {motivo}`.
- *PDF*: el mismo dato que el JSON (`resources/views/desprendible/liquidacion_final.blade.php`): DATOS DEL TRABAJADOR, CONCEPTOS DEVENGADOS (Concepto · Detalle · Base · Días · Valor), CONCEPTOS DEDUCIDOS, NETO A PAGAR, nómina y seguridad social, método de liquidación, observaciones, pago, firmas; marca de agua en la simulación.

---

## 2. Períodos

### 2.1 `GET liquidaciones/periodos/resumen?tipo=CESANTIAS[&anio=2026][&semestre=1]`

Cards del listado (una consulta agregada). `tipo` por defecto `CESANTIAS`. `semestre` (1|2) filtra la pestaña Prima; sin él suma los dos semestres.

```json
{ "data": { "total_liquidado": 2000000, "total_consignado": 0, "monto_pendiente": 2000000,
            "periodos_pendientes": 1, "periodos_borrador": 0, "periodos_cerrados": 1 },
  "meta": { "filtros": { "tipo": "CESANTIAS", "anio": 2026, "semestre": null } } }
```

`periodos_pendientes` = borradores + cerradas con `total_consignado < total_liquidado`. Los totales solo suman períodos `CERRADA`. Con `?tipo=INTERESES_CESANTIAS` o `?tipo=PRIMA` las mismas cards (`total_consignado` = pagado a los trabajadores; en el mock de prima: *Total Prima* = `total_liquidado`, *Pagadas* = `total_consignado`, *Períodos Pendientes* = `periodos_pendientes`, *Monto Pendiente* = `monto_pendiente`, que es una cifra).

### 2.2 `GET liquidaciones/periodos/fecha-limite?tipo=CESANTIAS&anio=2026[&semestre=]`

Precarga del formulario "Nuevo período".

```json
{ "data": { "tipo": "CESANTIAS", "anio": 2026, "semestre": null,
            "fecha_limite_legal": "2027-02-14", "fecha_limite_operativa": "2027-02-12", "es_dia_habil": false,
            "texto_config": "14 de febrero", "fuente": "CONFIG",
            "advertencias": [ { "code": "FECHA_LIMITE_EN_DIA_NO_HABIL", "mensaje": "…" } ] } }
```

Prima (`?tipo=PRIMA&anio=2026&semestre=2`): `{ "semestre": 2, "fecha_limite_legal": "2026-12-20", "fecha_limite_operativa": "2026-12-18", "es_dia_habil": false, "texto_config": "20 de diciembre", … }`; con `semestre=1`: `2026-06-30` / `2026-06-30`. La prima vence dentro del **mismo año** del período (CST art. 306); sin `semestre` → 422 `LIQUIDACION_SEMESTRE_REQUERIDO`.

> ⚠ **Discrepancia con el mock:** el mock pinta 13/2/2027. La ley dice "antes del 15 de febrero" ⇒ **legal = 14 de febrero** (domingo en 2027) y ninguna norma corre el plazo hacia adelante: la **operativa** es el último día hábil anterior o igual (12/2/2027). Pintar ambas. Intereses: 31/1 legal, 29/1 operativa. Prima: 30/6 y 20/12 legales (no 29/6 ni 19/12); en 2026 la operativa del segundo semestre es el viernes 18/12. Posible advertencia `CALENDARIO_FESTIVOS_AUSENTE` si el año límite no tiene calendario materializado (solo descuenta fines de semana). Ver Anexo B.

### 2.3 `GET liquidaciones/periodos?tipo=&anio=&semestre=&estado=&origen=&q=&per_page=`

`tipo`, `estado` y `origen` se comparan en mayúsculas; `q` busca en `descripcion` y `anio`; `semestre` (1|2) filtra las primas; `origen` (`SISTEMA` | `HISTORICO`, v1.4) separa los períodos del wizard de los cargados desde Excel (§12), que por defecto se listan juntos con la marca `origen`. `per_page` ≤ 50 (default 15). Orden: año desc, semestre desc, id desc. Sin `tipo` devuelve todos los tipos (el listado por pestaña debe enviarlo).

```json
{ "data": [ {
    "id": 1, "tipo": "CESANTIAS", "anio": 2026, "semestre": 0, "descripcion": "Cesantías año 2026",
    "fecha_inicio": "2026-01-01", "fecha_fin": "2026-12-31",
    "fecha_limite_legal": "2027-02-14", "fecha_limite_operativa": "2027-02-12",
    "estado": "CERRADA", "origen": "SISTEMA", "estado_pago": "PENDIENTE",
    "total_colaboradores": 12, "dias_promedio": 352.5,
    "total_liquidado": 24500000, "total_consignado": 0, "monto_pendiente": 24500000,
    "dias_para_limite": 156, "vencida": false,
    "periodo_base_id": null, "cerrado_at": "2026-09-11T15:20:00-05:00", "created_at": "…"
  } ],
  "meta": { "current_page": 1, "last_page": 1, "per_page": 15, "total": 1 } }
```

`dias_para_limite` es negativo cuando la fecha legal ya pasó; `semestre` es `0` en cesantías e intereses y `1`|`2` en prima. Un período `origen = HISTORICO` (§12) llega `CERRADA` con `estado_pago = COMPLETO`, `total_consignado = total_liquidado` y `vencida = false`; el front debe pintarle una marca "Histórico" y ofrecer solo **Ver** y **Eliminar**. `dias_promedio` (columna "Días prom." del mock de prima) es el promedio de `dias_computados` de las filas liquidadas, con un decimal; `null` en `BORRADOR` (la UI muestra "—"). Mapeo para la tabla del mock: `Estado` = `estado` (Borrador/Cerrada) · `Semestre` = `semestre` · `Colaboradores` = `total_colaboradores` · `Total` = `total_liquidado` · `Consignado` / `Pagado` = `total_consignado` · `Fecha límite` = `fecha_limite_operativa` (con tooltip de la legal) · acción **Liquidar** si `BORRADOR`, **Ver** si `CERRADA`.

### 2.4 `POST liquidaciones/periodos` → 201

```json
{ "tipo": "CESANTIAS", "anio": 2026,
  "semestre": null,                           // obligatorio (1|2) solo si tipo = PRIMA; ignorado (0) en los demás
  "descripcion": "Cesantías año 2026",        // opcional; default "Cesantías año YYYY" / "Intereses de cesantías año YYYY" / "Prima de servicios N° semestre YYYY"
  "fecha_inicio": "2026-01-01",               // opcional; default 1-ene del año (intereses: la del padre; prima: 1-ene o 1-jul); debe estar dentro del año (prima: del semestre)
  "fecha_fin": "2026-12-31",                  // opcional; default 31-dic del año (intereses: la del padre; prima: 30-jun o 31-dic); ≥ fecha_inicio
  "notas": "…",                               // opcional
  "fecha_limite_legal": "2027-02-14",         // opcional; si no viene se toma de constantes-legales; la operativa se calcula siempre
  "periodo_base_id": null,                    // solo intereses: período de cesantías CERRADA del año (§2.7)
  "permitir_multiple": false }                // true para crear un segundo período del mismo año (prima: del mismo semestre)
```

Respuesta: `{ message, data: <detalle §2.5>, advertencias: [FECHA_LIMITE_EN_DIA_NO_HABIL?] }`. **El campo "Fondos de cesantías" del mock se omite:** el fondo es de cada colaborador (`empleados.fondo_cesantias`) y viaja en cada fila.

Errores: 409 `LIQUIDACION_PERIODO_DUPLICADO` (con `periodos_existentes[]` → ofrecer "¿crear otro?" y reintentar con `permitir_multiple: true`); 422 `LIQUIDACION_TIPO_NO_SOPORTADO`, `CONFIG_LEGAL_INCOMPLETA`, `PERIODO_CESANTIAS_REQUERIDO` (intereses), `LIQUIDACION_RANGO_FUERA_DE_SEMESTRE` (prima), validación de fechas y de `semestre`. Al crear se congela `parametros_snapshot = null` (se llena al confirmar) y se registra auditoría `CREAR` ("PRIMA 2026 S2" en el texto).

### 2.5 `GET liquidaciones/periodos/{id}`

Paso 1 del wizard y vista "Ver". Todo lo del ítem del listado más:

```json
{ "data": {
    "…ítem del listado…",
    "notas": null, "parametros_snapshot": null, "calculo_hash": null,
    "creado_por": { "id": 1, "name": "Admin" }, "cerrado_por": null,
    "filas": [ {
      "id": 10, "empleado": { "id": 7, "nombre_completo": "Carlos Martínez", "documento": "1012345678", "cargo": "Operario de Cosecha",
                              "modalidad_pago": "PRODUCCION", "fondo_cesantias": "Porvenir", "fecha_ingreso": "2024-03-01" },
      "fecha_computo_desde": null, "fecha_computo_hasta": null, "dias_vinculacion": 0, "dias_computados": 0,
      "metodo_base": null, "base_prestacional": 0, "valor_calculado": 0, "valor_final": 0, "cobertura_nominas_pct": null,
      "saldo_cesantias": null, "tasa_aplicada": null, "dias_base_intereses": null, "periodo_empleado_base_id": null,
      "estado": "PENDIENTE", "estado_pago": "PENDIENTE", "fecha_pago": null, "valor_pagado": null,
      "metodo_pago": null, "referencia_pago": null, "fondo_consignacion": null, "dias_mora": null, "observacion_pago": null,
      "ajuste_manual": null, "advertencias_count": 0, "advertencias": []
    } ],
    "periodo_base": null,
    "totales": { "liquidado": 0, "consignado": 0, "pendiente": 0 },
    "advertencias_globales": [ { "code": "FECHA_LIMITE_EN_DIA_NO_HABIL", "mensaje": "…" } ]
} }
```

`filas[]` viene ordenado por nombre. `empleado.*` son **snapshots** tomados al agregar (no cambian si después se edita la ficha). En un período `origen = HISTORICO` (§12) `parametros_snapshot` no trae SMLV ni política de cálculo sino `{origen, version_algoritmo: "historico.v1", tasa_interes_cesantias, liq_intereses_dias_modo, fecha_limite_*, cargues[]{archivo, nombre_original, cargado_por, cargado_at, filas, insertadas, sobrescritas}}` (uno por archivo subido) y `calculo_hash` es `null`; cada fila viene `LIQUIDADO` con `metodo_base = MANUAL`, `base_prestacional = 0`, `valor_final` = el valor del archivo y su pago ya registrado. `advertencias_globales`: `FECHA_LIMITE_EN_DIA_NO_HABIL`; `FECHA_LIMITE_VENCIDA` (con `dias_mora` informativo, corte 3 años) cuando hoy > legal y el período no está completamente consignado. Tras confirmar, `parametros_snapshot` trae la configuración congelada (§4.2) y cada fila sus días, base, resultado, `ajuste_manual` y `advertencias[]` (mismo formato que el preview). `periodo_base` es el descriptor (§0.2) del período de cesantías padre en los períodos de intereses; `saldo_cesantias`, `tasa_aplicada`, `dias_base_intereses` y `periodo_empleado_base_id` solo vienen con valor en filas de intereses (§2.7).

### 2.6 `PUT liquidaciones/periodos/{id}` · `DELETE liquidaciones/periodos/{id}`

Solo `BORRADOR` (409 `LIQUIDACION_PERIODO_CERRADO`). `PUT` acepta `descripcion`, `fecha_inicio`, `fecha_fin` (dentro del año del período; en prima además dentro del semestre, 422 `LIQUIDACION_RANGO_FUERA_DE_SEMESTRE`), `notas`, `fecha_limite_legal` (recalcula la operativa); responde `{message, data: <detalle §2.5>}`. Si cambian las fechas y ya hay colaboradores, sus rangos se mueven con el período; si alguno queda cruzado con otra liquidación → 409 `COLABORADOR_EN_LIQUIDACION_SOLAPADA` y nada cambia. `DELETE` borra el período con sus filas y responde `{message, data: {eliminados[]{id, tipo, anio, semestre, origen, descripcion}}}` (409 `LIQUIDACION_PERIODO_REFERENCIADO` si un período de intereses lo toma como base). Auditoría `EDITAR` / `ELIMINAR`.

**Períodos `HISTORICO` (§12, v1.4).** `PUT` responde 409 `PERIODO_HISTORICO`. `DELETE` sí se admite **aunque esté `CERRADA`**: borra el período con sus filas y fuentes y **arrastra su período de intereses histórico** del mismo año (`eliminados[]` los trae a los dos, el hijo primero); 409 `LIQUIDACION_PERIODO_REFERENCIADO` si un período o una fila de intereses **del sistema** toma el histórico como base. Además, desde v1.4 `POST periodos` **no** considera duplicado (`LIQUIDACION_PERIODO_DUPLICADO`) a un período HISTORICO del mismo tipo y año: el wizard del sistema puede convivir con el histórico y sus colaboradores salen excluidos con `EN_LIQUIDACION_SOLAPADA` (`liquidacion.origen = HISTORICO`).

### 2.7 Pestaña Intereses — `tipo = INTERESES_CESANTIAS`

Mismos endpoints, mismo wizard de 3 pasos, mismo post-wizard. Lo que cambia:

| Punto | Cesantías | Intereses |
|---|---|---|
| Origen del cálculo | Nóminas cerradas + contratos + ausencias (`BasePrestacionalService`) | La **fila LIQUIDADO de cesantías** del mismo colaborador en el período padre: `saldo_cesantias = valor_final` y días del padre. No lee nóminas; `fuentes[] = []`. |
| Fórmula | `base × días_computados ÷ 360` | `saldo × tasa % × días_base_intereses ÷ 360` (Ley 52/1975; Dec. 116/1976). `días_base_intereses` = **`dias_vinculacion` del padre** por defecto (`liq_intereses_dias_modo = DIAS_VINCULACION`): usar los computados descontaría dos veces las suspensiones; con `DIAS_COMPUTADOS` viaja la advertencia `INTERESES_SOBRE_DIAS_COMPUTADOS`. |
| `POST periodos` | — | Exige un período de **cesantías `CERRADA` del mismo año**: si hay uno, se toma solo; si hay varios (tandas) responde 422 `PERIODO_CESANTIAS_REQUERIDO` con `periodos_cesantias[]` y el front reenvía `periodo_base_id`; si no hay ninguno, 422 sin la lista. `fecha_inicio`/`fecha_fin` por defecto = las del padre. Descripción "Intereses de cesantías año YYYY"; fecha límite **31 de enero** legal (`2027-01-31`, domingo) y operativa `2027-01-29`. Solo exige la tasa en config (no el SMLV). El detalle trae `periodo_base` (descriptor del padre). |
| `colaboradores-disponibles` | `salario_base`, `promedio_mensual_devengado`, `base_prestacional_estimada`… | Por elegible: `id, nombre_completo, documento, cargo, modalidad_pago, fondo_cesantias, estado, eliminado, saldo_cesantias, dias_vinculacion, dias_computados, dias_base_intereses, tasa, intereses_estimados, periodo_empleado_base_id, cesantias_estado_pago, advertencias[]` (`INTERESES_SOBRE_DIAS_COMPUTADOS` cuando aplica). Elegible = pasa las reglas de cesantías (retiro, estado, contrato, ya en período, solapado) **y** tiene fila LIQUIDADO en el padre; sin fila → `excluidos[].motivo = SIN_CESANTIAS_LIQUIDADAS` (con `periodo_base_id`). 422 `PERIODO_CESANTIAS_REQUERIDO` si el padre dejó de estar `CERRADA`. |
| `POST colaboradores` | Snapshots de la ficha del colaborador | Snapshots **copiados de la fila de cesantías padre** y `periodo_empleado_base_id`; omitido `SIN_CESANTIAS_LIQUIDADAS`. CESANTIAS e INTERESES conviven sobre el mismo rango (el EXCLUDE es por tipo). |
| `preview` / fila | `base.metodo_base` ∈ ULTIMO_SALARIO/PROMEDIO/MANUAL, `fuentes[]` | `base.metodo_base = null` (o `MANUAL` con ajuste), `base.base_prestacional = saldo`, `base.cobertura_nominas_pct = 100`, `resultado.valor_base_calculo = saldo`, `resultado.dias = resultado.dias_base_intereses`, `resultado.tasa_aplicada = 12`, `formula_aplicada = "(2.000.000 × 12 % × 360) ÷ 360"`, y el bloque **`origen`** `{periodo_empleado_base_id, periodo_base_id, saldo_cesantias, cesantias_valor_final, cesantias_liquidado_at, cesantias_estado_pago, dias_vinculacion, dias_computados, dias_base_intereses, modo_dias}`. `dias.*` repite los contadores del padre con `detalle_descuentos = []`. Bloqueantes: `SIN_CESANTIAS_LIQUIDADAS` (padre inexistente, PENDIENTE o con período reabierto), `SIN_SALDO_CESANTIAS`, `SIN_DIAS_COMPUTADOS`. |
| `confirmar` ajustes | `fecha_computo_desde`, `dias_computados`, `base_prestacional`, `devengado_previo` | `base_prestacional` = **saldo manual** (`metodo_base = MANUAL`, advertencia `SALDO_CESANTIAS_AJUSTADO`) y `dias_computados` = **días base manuales** (`DIAS_INTERESES_AJUSTADOS`); `devengado_previo` y `fecha_computo_desde` se ignoran con `AJUSTE_NO_APLICABLE_EN_INTERESES`. `motivo` sigue siendo obligatorio. Persistidos: `saldo_cesantias`, `tasa_aplicada`, `dias_base_intereses`; sin fuentes; `parametros_snapshot.version_algoritmo = "intereses_cesantias.v1"`. |
| `calculo_hash` | Huella de nóminas, contratos, ausencias, ficha, config | Huella de la **fila padre** (estado, `valor_final`, días, `liquidado_at`), del período padre (estado, `calculo_hash`) y de tasa + modo. Reconfirmar las cesantías o cambiar el modo invalida el preview. |
| `reabrir` / `DELETE` / quitar | — | Reabrir **cesantías** con intereses `CERRADA` → 409 `LIQUIDACION_PERIODO_REFERENCIADO`; reabrir primero los intereses (sin pagos) libera a las cesantías. Con intereses en BORRADOR sobre sus filas, las cesantías reabiertas no se pueden eliminar ni se puede quitar la fila referenciada (409); mientras las cesantías no vuelvan a `CERRADA`, el preview de intereses queda bloqueado y disponibles/agregar responden 422. |
| Pago | `estado_pago = CONSIGNADO`, fondo obligatorio | `estado_pago = PAGADO` al trabajador, sin fondo (`fondo_consignacion = null`, nunca `SIN_FONDO_CESANTIAS`); `dias_mora` contra el 31 de enero; sin advertencias de fondo. |
| Desprendible | `base` + `fuentes[]` | `origen` + `resultado` con tasa; `fuentes = []`; `titulo = "Liquidación de intereses de cesantías"`, comprobante `INT-{n}` (consecutivo por empresa desde v1.15; antes `INT-{periodo}-{fila}`), PDF `intereses_cesantias_{documento}_{anio}.pdf`; `metodo_liquidacion.texto` cita Ley 52/1975 y Dec. 116/1976. |
| Resumen / listado | `?tipo=CESANTIAS` | `?tipo=INTERESES_CESANTIAS`: mismas cards (`total_consignado` = pagado), `estado_pago` derivado igual, `periodo_base_id` con valor. |

> ⚠ **Discrepancia con el mock:** el mock pinta 30/1/2027 como fecha límite de intereses. La ley dice "en el mes de enero" ⇒ **legal = 31 de enero** (domingo en 2027) y **operativa = viernes 29**. Pintar ambas. Los ejemplos del mock (2.000.000 → 240.000; 1.800.000 → 216.000) coinciden con el cálculo.

### 2.8 Pestaña Prima de servicios — `tipo = PRIMA` (PR-L7)

Mismos endpoints, mismo wizard de 3 pasos, mismo post-wizard. La prima es **semestral** (CST art. 306, Ley 1788/2016: 30 días de salario por año, pagaderos por mitades, proporcional al tiempo trabajado; cubre expresamente a "trabajadores por días o trabajadores de fincas"). Lo que cambia frente a cesantías:

| Punto | Cesantías | Prima |
|---|---|---|
| Período | Anual (`semestre = 0`), `01-01 → 12-31` | `semestre` **obligatorio** 1 (ene–jun) o 2 (jul–dic). Defaults `01-01 → 06-30` / `07-01 → 12-31`; las fechas enviadas deben caer dentro del semestre (422 `LIQUIDACION_RANGO_FUERA_DE_SEMESTRE`, también en `PUT`). Duplicado por `(tipo, anio, semestre)`: la S1 y la S2 del mismo año conviven sin `permitir_multiple`. Descripción "Prima de servicios 2° semestre 2026". |
| Fecha límite | 14-feb del año siguiente (consignación) | **30-jun** (S1) y **20-dic** (S2) del **mismo año** (`fecha_limite_prima_{primer,segundo}_semestre` de constantes legales, con fallback legal); operativa = último hábil anterior o igual (2026: 06-30 y **12-18**; 2025: 06-30 y 12-19). `GET fecha-limite` exige `semestre`. |
| Fórmula | `base × días_computados ÷ 360` | Igual, `base × días_computados del semestre ÷ 360` (`PrimaCalculador`, `version_algoritmo = "prima.v1"`; semestre completo = 180 días = 15 días de salario). `tasa_aplicada` y `dias_base_intereses` nulos. |
| Días | `dias_vinculacion − suspensiones (si liq_descontar_suspensiones) − injustificadas` | `dias_vinculacion del semestre − injustificadas registradas − suspensiones solo si `liq_prima_descontar_suspensiones` (**parámetro propio, default `false`**: CSJ Sala Laboral 18-sep-1980 y 9-nov-1990 sobre el art. 53, frente al Concepto Mintrabajo 55765/2021). Con `false` la ausencia queda como fuente `NO_DESCUENTA` / `POLITICA_TENANT_OFF`; con `true`, `DESCUENTA` / `CST_53_SUSPENSION` y `DIAS_DESCONTADOS`. Incapacidades y licencias cuentan como servicio; faltas implícitas solo advierten. Para PRODUCCION con `DEVENGADO_REAL` el parámetro es neutro en valor (ambas vías dan Σ devengado ÷ 12); solo cambia la prima del FIJO. |
| Base | FIJO: último salario si no varió en los **últimos 3 meses** (CST 253) | FIJO: último salario si no varió **dentro del semestre**; si cambió (p. ej. aumento en agosto) → `PROMEDIO` del semestre con `SALARIO_VARIO_EN_PERIODO` (la regla de 3 meses es de cesantías y no aplica). PRODUCCION: promedio del semestre. Misma composición (`salario_basico + promedio_variables + auxilio_transporte`) y mismos `liq_auxilio_modo` / `liq_promedio_excluye_incapacidad`. |
| Cola sin nómina cerrada | Cualquier tramo sin nómina cerrada baja `cobertura_nominas_pct`, diluye el promedio y bloquea (`LIQUIDACION_COBERTURA_INCOMPLETA`) salvo `devengado_previo` o `forzar` | La prima se paga antes de que cierre el semestre (20-dic con diciembre en borrador; 30-jun con la última quincena sin cerrar). El **tramo final** entre la última nómina cerrada y `fecha_fin`, si mide **≤ 30 días** (`dias_mes_comercial`), se **proyecta**: sale del divisor del promedio (`dias_base_promedio` baja; `dias_computados` no cambia), la cobertura exigible se toma como 100 % (**no bloquea, sin `forzar`**) y la fila trae `base.dias_proyectados` y la advertencia `PRIMA_TRAMO_PROYECTADO {desde, hasta, dias, nominas_borrador[]}` junto a `NOMINAS_BORRADOR_EN_RANGO`. `cobertura_nominas_pct` **persiste el valor real** (p. ej. 83,33) y `detalle_calculo` guarda `dias_proyectados`, `fecha_ultima_nomina_cerrada` y `cobertura_exigible_pct`. Huecos intermedios (septiembre en borrador con diciembre cerrada) y colas > 30 días siguen bloqueando. Al cerrar la nómina de la cola el `calculo_hash` cambia (`LIQUIDACION_DESACTUALIZADA` en un preview abierto); tras confirmar, `reabrir` + preview + confirmar da el valor definitivo. Una incapacidad o permiso dentro de la cola se resta una sola vez. |
| `calculo_hash` | Insumos + `liq_auxilio_modo`, `liq_descontar_suspensiones`, `liq_promedio_excluye_incapacidad` | Los mismos **más `liq_prima_descontar_suspensiones`** (cambiar la política invalida el preview). Los hashes de cesantías no cambian. |
| `parametros_snapshot` | §4.2 | §4.2 más `semestre`, `liq_prima_descontar_suspensiones`, `divisor_modo = "DIAS_CUBIERTOS"`, `tolerar_cola_dias = 30`, `ventana_variacion_meses = null`; `politica_tipos` sale de la política de prima (`PERMISO_NO_REMUNERADO: "NO_DESCUENTA"` con el default). |
| Elegibilidad (paso 2) | Reglas de §3.1 con el rango anual | Las mismas con el rango del semestre: retirado **dentro** del semestre → `RETIRADO_EN_EL_ANIO` (su prima proporcional va en la liquidación final); retirado **después** de `fecha_fin` (5-jul para la S1) → elegible. Sin ramas por tipo de contrato ni antigüedad (no hay mínimo de tiempo desde la Ley 1788/2016). `colaboradores-disponibles[]` trae además `dias_proyectados`. |
| Solapamientos | EXCLUDE por `(empleado, tipo, rango)` | El mismo colaborador está en la S1, en la S2 y en las CESANTIAS 2026 (rangos disjuntos o tipo distinto); dos primas del mismo semestre chocan (`COLABORADOR_EN_LIQUIDACION_SOLAPADA`). |
| Pago | `CONSIGNADO`, fondo obligatorio | `estado_pago = PAGADO` al trabajador, sin fondo (nunca `SIN_FONDO_CESANTIAS`), `dias_mora` contra la legal del **mismo año** (pagar la S1 el 5-jul = 5 días); sin sanción en pesos. Sin retención en la fuente, deducciones ni embargos en v1 (PR-L10). |
| Desprendible | `CES-…`, "CESANTÍAS 2026", consignación | `titulo = "Liquidación de prima de servicios"`, comprobante `PRI-{n}` (consecutivo por empresa desde v1.15; antes `PRI-{periodo}-{fila}`), `periodo.semestre`, título del total "PRIMA DE SERVICIOS 2° SEMESTRE 2026", "Fecha límite de pago" / "Estado de pago" / "Pago", sin fondo, `base.dias_proyectados` (y la fila "Tramo final proyectado" en el PDF), `metodo_liquidacion.texto` con CST art. 306 / Ley 1788/2016, la política de suspensiones vigente y la proyección; `normas[0] = "CST art. 306 (Ley 1788/2016)"`; PDF `prima_{documento}_{anio}_S{n}.pdf` y `prima_periodo_{id}_{anio}_S{n}.pdf` (los nombres de cesantías e intereses no cambian). |
| Listado / resumen | `?tipo=CESANTIAS` | `?tipo=PRIMA&semestre=1|2`; `dias_promedio` por período; `meta.filtros.semestre`. |

Ejemplos 2026 (SMLV 1.750.905 + auxilio 249.095 = 2.000.000): FIJO al mínimo, semestre completo → base 2.000.000 × 180 ÷ 360 = **1.000.000** (mock ✓); ingreso 1-may (S1) → 60 días → 333.333,33; ingreso 1-oct (S2) → 90 días → 500.000; PRODUCCION (1.900.000 + 150.000 + auxilio al mes) → base 2.299.095 → **1.149.547,50** (= Σ del semestre ÷ 12); FIJO con aumento a 2.100.000 el 1-ago → base (1.750.905 + 5 × 2.100.000) ÷ 6 + 249.095 = 2.290.912,50 → 1.145.456,25; permiso no remunerado de 20 días en agosto, FIJO al mínimo: 986.161,39 con el default y 888.888,89 con `liq_prima_descontar_suspensiones = true`.

> **Primas pagadas antes del sistema (PR-L12).** La prima de junio de 2026 y las de 2020-2025 se cargan desde Excel o CSV, un archivo por semestre ya terminado (§13). Quedan como períodos `origen = HISTORICO`, ya cerrados y pagados, y el wizard del mismo semestre excluye a esos colaboradores (`EN_LIQUIDACION_SOLAPADA`). Antes de liquidar en el sistema un semestre que ya se pagó por fuera, cárguelo como histórico.

> ⚠ **Discrepancias con el mock de prima** (detalle en Anexo B): el subtítulo "Ley 1° de 1963" (esa ley solo incorpora el auxilio de transporte a la base; la prima es CST art. 306 / Ley 1788/2016); las fechas 29/6 y 19/12 (legales 30/6 y 20/12; operativa 18/12 en 2026); la card "Monto Pendiente" es una cifra; "Salario base" de PRODUCCION es `promedio_mensual_devengado`; falta la fila "Promedio variables"; el auxilio $0 con salario 2.500.000 es un dato de ejemplo (tiene derecho: tope 2 SMLV = 3.501.810); `semestre` no existía en el contrato.

---

## 3. Colaboradores (paso 2)

### 3.1 `GET liquidaciones/periodos/{id}/colaboradores-disponibles?incluir_inactivos=0&incluir_eliminados=0`

Solo `BORRADOR` (409 `LIQUIDACION_PERIODO_CERRADO`).

```json
{ "data": { "empleados": [ {
      "id": 7, "nombre_completo": "Carlos Martínez", "documento": "1012345678", "cargo": "Operario de Cosecha",
      "modalidad_pago": "PRODUCCION", "fondo_cesantias": "Porvenir", "estado": true, "eliminado": false,
      "salario_base": 1750905, "salario_base_es_contractual": false,
      "promedio_mensual_devengado": 2299095, "base_prestacional_estimada": 2299095,
      "cobertura_nominas_pct": 100, "dias_vinculacion": 360, "dias_computados": 360, "dias_proyectados": 0,
      "advertencias": ["BONIFICACIONES_EXCLUIDAS_DE_BASE"]
  } ] },
  "meta": { "excluidos": [
      { "id": 3, "nombre_completo": "Ana Ruiz", "documento": "…", "modalidad_pago": "FIJO", "motivo": "RETIRADO_EN_EL_ANIO", "fecha_retiro": "2026-06-30" },
      { "id": 4, "…": "…", "motivo": "SIN_CONTRATO_EN_RANGO" },
      { "id": 5, "…": "…", "motivo": "INACTIVO" },
      { "id": 6, "…": "…", "motivo": "ELIMINADO" },
      { "id": 8, "…": "…", "motivo": "YA_EN_PERIODO", "fila_id": 11 },
      { "id": 9, "…": "…", "motivo": "EN_LIQUIDACION_SOLAPADA",
        "liquidacion": { "id": 2, "tipo": "CESANTIAS", "anio": 2026, "descripcion": "Segunda tanda", "fecha_inicio": "…", "fecha_fin": "…", "estado": "BORRADOR", "total_colaboradores": 3 } }
  ] } }
```

> ⚠ **Discrepancia con el mock:** para `PRODUCCION` el `salario_base` es un placeholder al SMLV (`salario_base_es_contractual = false`); la columna "Salario base" debe pintar `promedio_mensual_devengado`. `FIJO` trae `salario_base_es_contractual = true`.

`advertencias[]` de cada elegible son solo códigos (Anexo A); el preview trae el mensaje. `dias_proyectados` (PR-L7) es el tramo final sin nómina cerrada que la prima proyecta (§2.8); siempre `0` en cesantías. Motivos de exclusión: `RETIRADO_EN_EL_ANIO` (sus cesantías van por liquidación final; **nunca** es elegible) · `SIN_CONTRATO_EN_RANGO` · `INACTIVO` (elegible con `incluir_inactivos=1`) · `ELIMINADO` (solo se lista si tiene nóminas cerradas en el rango; elegible con `incluir_eliminados=1`) · `YA_EN_PERIODO` · `EN_LIQUIDACION_SOLAPADA` · `SIN_CESANTIAS_LIQUIDADAS` (solo intereses). Los operarios de terceros no aparecen nunca (su empleador es el contratista).

### 3.2 `POST liquidaciones/periodos/{id}/colaboradores` → 201 (éxito parcial)

Body: `{ "empleado_ids": [7, 8] }` o `{ "todos": true }` (= todos los elegibles con los flags por defecto). Ids explícitos aceptan inactivos y eliminados (los que el front vio con los flags).

```json
{ "message": "2 colaborador(es) agregado(s) al período, 1 omitido(s)",
  "data": { "creados": [ <fila §2.5 en PENDIENTE> ] },
  "omitidos": [ { "id": 3, "nombre_completo": "Ana Ruiz", "code": "RETIRADO_EN_EL_ANIO", "liquidacion": null } ] }
```

Códigos en `omitidos[].code`: los motivos de §3.1 (salvo `YA_EN_PERIODO`, que se salta en silencio — el endpoint es idempotente), `COLABORADOR_EN_LIQUIDACION_SOLAPADA` (con `liquidacion`) y `EMPLEADO_NO_ENCONTRADO`. La fila guarda snapshots del colaborador (nombre, documento, cargo, modalidad, fondo, fecha de ingreso, salario contractual, contrato) que no cambian aunque después se edite al colaborador. Auditoría `AGREGAR_COLABORADORES`.

### 3.3 `DELETE liquidaciones/periodos/{id}/colaboradores/{fila}`

`{ message, data: { filas_eliminadas[] } }`. 404 `LIQUIDACION_FILA_NO_ENCONTRADA` si la fila no es del período; 409 `LIQUIDACION_PERIODO_CERRADO` si `CERRADA`; 409 `LIQUIDACION_PERIODO_REFERENCIADO` si una fila de intereses toma esta fila de cesantías como base (quitar primero al colaborador del período de intereses). Auditoría `QUITAR_COLABORADOR`. **En un período `HISTORICO`** (§12, v1.4) se admite aunque esté `CERRADA` y borra también la fila de intereses histórica del mismo cargue (`filas_eliminadas` = `[hija, fila]`, con los totales de ambos períodos recalculados); una hija en un período de intereses **del sistema** sigue respondiendo 409 `LIQUIDACION_PERIODO_REFERENCIADO`.

---

## 4. Liquidar (paso 3)

### 4.1 `GET liquidaciones/periodos/{id}/preview`

Calcula **todas** las filas sin persistir nada. 422 `LIQUIDACION_SIN_COLABORADORES`; 409 `LIQUIDACION_PERIODO_CERRADO`.

```json
{ "data": {
    "periodo": { "…ítem del listado…" },
    "filas": [ {
      "fila_id": 10, "empleado_id": 7, "tipo": "CESANTIAS",
      "empleado": { "id": 7, "nombre_completo": "Carlos Martínez", "documento": "1012345678", "cargo": "…", "modalidad_pago": "PRODUCCION", "fondo_cesantias": "Porvenir", "fecha_ingreso": "2024-03-01" },
      "dias": { "fecha_computo_desde": "2026-01-01", "fecha_computo_hasta": "2026-12-31",
                "dias_vinculacion": 360, "dias_descontados": 20, "dias_computados": 340, "dias_incapacidad": 0, "dias_base_promedio": 340,
                "detalle_descuentos": [ { "tipo": "PERMISO_NO_REMUNERADO", "desde": "2026-08-01", "hasta": "2026-08-20", "dias": 20, "regla": "CST_53_SUSPENSION" } ],
                "contrato_id": 15 },
      "base": { "metodo_base": "PROMEDIO", "salario_basico": 1867647.06, "auxilio_transporte": 249095, "promedio_variables": 179411.76,
                "base_prestacional": 2296153.82, "meses_base": 11.33, "fuente_base": "NOMINAS", "cobertura_nominas_pct": 100, "dias_proyectados": 0,
                "componentes": { "ordinario": 21166666.67, "variables": 2033333.33, "auxilio_devengado": 2823076.67, "no_salarial_excluido": 0, "bonificaciones_excluidas": 0 } },
      "resultado": { "valor_base_calculo": 2296153.82, "dias": 340, "tasa_aplicada": null, "dias_base_intereses": null,
                     "formula_aplicada": "(2.296.153,82 × 340) ÷ 360", "valor_calculado": 2168589.72, "valor_final": 2168589.72, "ajuste_manual": null },
      "fuentes": [ { "tipo_fuente": "NOMINA", "ref_id": 501, "nomina_id": 12, "fecha_desde": "2026-01-01", "fecha_hasta": "2026-01-31", "factor_prorrateo": 1, "dias": 30,
                     "efecto": "SUMA", "regla": null, "salario_tipo": "VARIABLE", "valor_ordinario": 1900000, "valor_variables": 150000, "valor_auxilio": 249095, "valor_no_salarial": 0, "detalle": { "origen": "MANUAL", "…columnas de nomina_empleado…": "…" } },
                   { "tipo_fuente": "CONTRATO", "ref_id": 15, "fecha_desde": "2026-01-01", "fecha_hasta": "2026-12-31", "dias": 360, "efecto": "SUMA", "regla": "CONTRATO" },
                   { "tipo_fuente": "AUSENCIA", "ref_id": 77, "fecha_desde": "2026-08-01", "fecha_hasta": "2026-08-20", "dias": -20, "efecto": "DESCUENTA", "regla": "CST_53_SUSPENSION", "detalle": { "tipo": "PERMISO_NO_REMUNERADO", "estado": "APROBADA", "afecta_nomina": true } } ],
      "metodo_liquidacion": { "texto": "Base = promedio mensual de lo devengado salarial … Cesantías = base × días computados ÷ 360 (CST art. 249; Ley 50/1990 art. 99). …",
                              "normas": [ "CST arts. 249 y 253", "Ley 50/1990 art. 99", "…" ],
                              "parametros": { "…igual a parametros_snapshot (§4.2), como quedaría si se confirmara ahora…" } },
      "advertencias": [ { "code": "DIAS_DESCONTADOS", "mensaje": "20 día(s) descontados del tiempo de servicio.", "descuentos": [ "…" ] } ],
      "bloqueantes": [],
      "pago": { "estado_pago": "PENDIENTE", "fecha_pago": null, "metodo_pago": null, "referencia_pago": null, "fondo_consignacion": null, "valor_pagado": null, "dias_mora": null, "pagado_por": null, "observacion": null }
    } ],
    "totales": { "colaboradores": 1, "base": 2296153.82, "dias": 340, "valor": 2168589.72 },
    "bloqueantes": [],
    "cobertura_incompleta": [],
    "advertencias_globales": [],
    "calculo_hash": "9f2c…(64 hex)"
} }
```

Fórmula del desprendible (mock): `(Base × Días) ÷ 360` = `resultado.formula_aplicada`. "Promedio extras" del mock = `base.promedio_variables` (HE + recargos + recargo dominical). Total general = `totales.valor`. `base.componentes` son las sumas brutas del período (antes de dividir por `meses_base`); en FIJO `ordinario` incluye dominicales y festivos. Cada fila del preview es ya un desprendible completo (§6): los bloques `metodo_liquidacion` y `pago` (en `PENDIENTE`) son los mismos que devuelve `GET periodo-empleados/{fila}/desprendible` tras confirmar, así que el paso 3 puede pintar la misma vista que el comprobante final.

`bloqueantes[]` del preview repite, por fila, `{fila_id, empleado_id, nombre_completo, codes[]}`; `cobertura_incompleta[]` trae `{fila_id, empleado_id, nombre_completo, cobertura_pct}` de las filas cuya cobertura **exigible** es menor al 100 % (en prima la cola proyectada no cuenta, §2.8; `cobertura_pct` sigue siendo la real). Son exactamente los `detalle[]` / `colaboradores[]` que devolverían los 409 de confirmar, para que el front los pinte antes del clic. `base.dias_proyectados` (PR-L7) es `0` salvo en prima con cola proyectada.

**`calculo_hash`** es una huella de los **insumos** del cálculo (filas, salario y modalidad de cada colaborador, contratos, ausencias, nóminas cerradas usadas, nóminas sin cerrar, parámetros del tenant). Enviarlo siempre en `confirmar`: si alguien cerró una nómina, aprobó una ausencia o cambió un salario entre el preview y el clic, el backend responde 409 `LIQUIDACION_DESACTUALIZADA` y el front debe recargar el paso 3. Los `ajustes[]` del confirmar **no** lo invalidan.

Advertencias por fila (no bloquean; catálogo con significado en el Anexo A): `SIN_NOMINAS_CERRADAS`, `COBERTURA_NOMINA_INCOMPLETA`, `NOMINAS_BORRADOR_EN_RANGO`, `NOMINAS_SIN_DESGLOSE_HISTORICO`, `NOMINA_PRORRATEADA`, `VARIACION_SALARIAL_NO_VERIFICABLE`, `SALARIO_VARIO_ULTIMOS_3_MESES`, `SALARIO_VARIO_EN_PERIODO` (prima), `CAMBIO_MODALIDAD_EN_PERIODO`, `SALARIO_INFERIOR_SMLV`, `POSIBLE_SALARIO_INTEGRAL`, `SIN_CONTRATOS_USA_FECHAS_EMPLEADO`, `CONTRATO_ANTERIOR_EN_EL_ANIO`, `CONTRATOS_SOLAPADOS`, `INGRESO_EN_PERIODO`, `DIAS_DESCONTADOS`, `FALTAS_IMPLICITAS_NO_DESCONTADAS`, `AUSENCIAS_PENDIENTES_EN_RANGO`, `AUSENCIA_TIPO_OTRO_SIN_POLITICA`, `PROMEDIO_INCLUYE_DIAS_INCAPACIDAD`, `BONIFICACIONES_EXCLUIDAS_DE_BASE`, `PRIMA_TRAMO_PROYECTADO` (prima). **Bloqueantes** (en `bloqueantes[]` de la fila y del preview): `SIN_DIAS_COMPUTADOS`, `SIN_DEVENGADO` (cesantías y prima); `SIN_CESANTIAS_LIQUIDADAS`, `SIN_SALDO_CESANTIAS`, `SIN_DIAS_COMPUTADOS` (intereses).

### 4.2 `POST liquidaciones/periodos/{id}/confirmar`

```json
{ "calculo_hash": "9f2c…",
  "ajustes": [ {
      "empleado_id": 7, "motivo": "Ene–jun se liquidó en el sistema anterior",     // motivo obligatorio (422 AJUSTE_SIN_MOTIVO)
      "fecha_computo_desde": "2026-03-01",                                          // opcional: mueve el inicio del cómputo
      "dias_computados": 300,                                                       // opcional: sobrescribe los días
      "base_prestacional": 2100000,                                                 // opcional: sobrescribe la base (metodo_base = MANUAL)
      "devengado_previo": { "desde": "2026-01-01", "hasta": "2026-06-30",           // opcional: meses fuera del sistema
                            "ordinario": 11400000, "variables": 900000, "auxilio": 1494570, "dias": 180 }
  } ],
  "forzar": false, "motivo_forzado": null }                                         // forzar exige motivo_forzado
```

Orden de las guardas: período `BORRADOR` → `forzar` con motivo → filas > 0 → motivos de ajustes → recálculo con el período bloqueado (`lockForUpdate`) → hash → bloqueantes (nunca forzables) → cobertura < 100 % (forzable). Respuesta 200: `{ message, data: <detalle §2.5 con estado CERRADA>, advertencias }`.

`calculo_hash` es técnicamente opcional (si viene `null` o vacío el backend no compara). **El front debe enviarlo siempre**: es la única protección contra confirmar sobre un preview obsoleto. Un ajuste para un `empleado_id` que no está en el período se ignora.

Al confirmar se persisten por fila: días (3 contadores), base, resultado, `formula_aplicada`, `advertencias`, `ajuste_manual`, `detalle_calculo`, `liquidado_at` y las **fuentes** (traza NOMINA / CONTRATO / AUSENCIA / MANUAL / FALTA_IMPLICITA verificable por SQL, §9); y en el período `parametros_snapshot`, `calculo_hash`, `total_liquidado = Σ valor_final`, `cerrado_por`, `cerrado_at`. Con `devengado_previo` la fila queda con `fuente_base = MIXTA` (o `MANUAL` si no había nóminas). Auditoría `CONFIRMAR`.

> 🆕 **Salario mínimo y auxilio del año liquidado (2026-12-14).** `smlv` y `auxilio_transporte` son los del **año del período** (`anio`), no los que la finca tenga configurados el día que se liquida: las cesantías y los intereses de un año se liquidan en enero y febrero del siguiente. Misma regla en vacaciones (año de `fecha_liquidacion`) y en la liquidación final (año de `fecha_retiro` / `fecha_corte`). Para el año vigente de la finca nada cambia. Cuando el salario mínimo no sale de las nóminas, `smlv_fuente` puede ser `tenant_config.salario_minimo_vigente` (año vigente de la finca) o `parametros_legales_anuales.salario_minimo` (otro año). Regla completa: [API_PARAMETRICAS §14](./API_PARAMETRICAS.md).

`parametros_snapshot` (congelado):
```json
{ "version_algoritmo": "cesantias.v1", "convencion_dias": "DIAS360_INCLUSIVA",
  "smlv": 1750905, "smlv_fuente": "nomina_empleado.salario_minimo_snapshot", "smlv_norma": "Decreto 1469 de 2025 / Decreto 0159 de 2026",
  "auxilio_transporte": 249095, "auxilio_norma": "Decreto 1470 de 2025",
  "tasa_interes_cesantias": 12, "dias_anio_comercial": 360, "dias_mes_comercial": 30,
  "liq_auxilio_modo": "DEVENGADO_REAL", "liq_intereses_dias_modo": "DIAS_VINCULACION",
  "liq_descontar_suspensiones": true, "liq_promedio_excluye_incapacidad": true,
  "faltas_implicitas_descuentan": false, "bonificaciones_en_base": false,
  "politica_tipos": { "PERMISO_NO_REMUNERADO": "DESCUENTA", "SUSPENSION_DISCIPLINARIA": "DESCUENTA", "AUSENCIA_INJUSTIFICADA": "DESCUENTA", "INCAPACIDAD_EPS": "NO_DESCUENTA", "…": "…" },
  "fecha_limite_legal": "2027-02-14", "fecha_limite_operativa": "2027-02-12",
  "config_tomada_at": "2026-09-11T15:20:00-05:00", "forzado": false, "motivo_forzado": null }
```

En intereses `version_algoritmo = "intereses_cesantias.v1"` y `smlv` es el de la configuración (no se leen nóminas). En prima `version_algoritmo = "prima.v1"` y se añaden `semestre`, `liq_prima_descontar_suspensiones`, `divisor_modo`, `tolerar_cola_dias` y `ventana_variacion_meses` (§2.8); `politica_tipos` refleja la política de prima (con el default, `PERMISO_NO_REMUNERADO` y `SUSPENSION_DISCIPLINARIA` = `NO_DESCUENTA`). Por fila, `detalle_calculo` guarda además `dias_proyectados`, `fecha_ultima_nomina_cerrada` y `cobertura_exigible_pct`.

### 4.3 `POST liquidaciones/periodos/{id}/reabrir` — `{ "motivo": "…" }` (obligatorio, 5-500)

Solo `CERRADA` (409 `LIQUIDACION_PERIODO_NO_CERRADO`); 409 `LIQUIDACION_CON_PAGOS` si alguna fila está consignada/pagada; 409 `LIQUIDACION_PERIODO_REFERENCIADO` si un período de intereses `CERRADA` usa sus filas. Borra las fuentes, deja las filas en `PENDIENTE` con sus snapshots del colaborador, limpia `parametros_snapshot`/`calculo_hash`/totales y vuelve a `BORRADOR`. Responde `{message, data: <detalle §2.5>}`. Queda en auditoría (`REABRIR`) con el motivo. Un ciclo reabrir → preview → confirmar sin cambios reproduce el mismo hash y el mismo total.

---

## 5. Consignación al fondo / pago (post-wizard)

Solo sobre un período **`CERRADA`** (409 `LIQUIDACION_PERIODO_NO_CERRADO`). Es la única mutación permitida tras el cierre —el mismo criterio que el pago del acta a terceros sobre una nómina cerrada—: la liquidación no se toca, el pago se anota encima. **`valor_pagado = valor_final` siempre**: no hay pagos parciales por fila; un giro por menos se corrige anulando y volviendo a registrar.

### 5.1 `POST liquidaciones/periodos/{id}/pagos` → 200 (éxito parcial)

```json
{ "todos": true,                              // o "empleado_ids": [7, 8]  (al menos uno de los dos)
  "fecha_pago": "2027-02-10",                 // obligatoria, ≤ hoy (422 si es futura)
  "metodo_pago": "TRANSFERENCIA",             // opcional: TRANSFERENCIA | EFECTIVO | CHEQUE | PILA
  "referencia_pago": "TRX-001",               // opcional, ≤ 100
  "fondo_consignacion": "Porvenir",           // opcional, ≤ 50; default = fondo elegido por cada colaborador (fila.empleado.fondo_cesantias)
  "observacion": "Consignación anual" }       // opcional, ≤ 500
```

```json
{ "message": "2 consignación(es) registrada(s), 1 omitida(s)",
  "data": {
    "pagadas":  [ <fila §2.5 con estado_pago CONSIGNADO, fecha_pago, valor_pagado, metodo_pago, referencia_pago, fondo_consignacion, dias_mora, observacion_pago> ],
    "omitidas": [ { "id": 3, "fila_id": 12, "nombre_completo": "Ana Ruiz", "code": "LIQUIDACION_PAGO_YA_REGISTRADO" },
                  { "id": 4, "fila_id": 13, "nombre_completo": "Luis Gómez", "code": "SIN_FONDO_CESANTIAS" },
                  { "id": 999, "nombre_completo": null, "code": "EMPLEADO_NO_ENCONTRADO" } ],
    "periodo":  { "…ítem del listado (§2.3) actualizado: total_consignado, monto_pendiente, estado_pago, vencida…" }
  },
  "advertencias": [
    { "code": "FONDO_DISTINTO_AL_ELEGIDO", "mensaje": "…", "colaboradores": [ { "fila_id": 10, "empleado_id": 7, "nombre_completo": "…", "fondo_elegido": "Porvenir", "fondo_consignacion": "Colfondos" } ] },
    { "code": "FONDO_NO_CATALOGADO", "mensaje": "…", "fondos": [ "Colfondos" ] },
    { "code": "PAGO_CON_MORA", "mensaje": "…", "dias_mora": 15, "fecha_limite_legal": "2027-02-14" }
  ] }
```

Reglas:
- `todos: true` = todas las filas del período todavía `PENDIENTE` de pago. Reintentar es idempotente: las ya pagadas van a `omitidas[]` con `LIQUIDACION_PAGO_YA_REGISTRADO`; **nunca** un 409 global. `empleado_ids` son ids de **empleado** (no de fila); el que no esté en el período → `EMPLEADO_NO_ENCONTRADO`.
- **Fondo (solo cesantías):** se persiste el fondo real del giro (`fondo_consignacion` del body, o el elegido por el colaborador si no viene). Sin ninguno de los dos → omitida `SIN_FONDO_CESANTIAS` (el front debe pedir el fondo). Fondo distinto del elegido → se registra y advierte `FONDO_DISTINTO_AL_ELEGIDO` (lista de afectados). Fondo que no está en `fondos_cesantias` del tenant (comparación sin mayúsculas, fondos inactivos incluidos) → se registra y advierte `FONDO_NO_CATALOGADO`. Ninguna de las dos bloquea: el dato del giro manda sobre el de la ficha.
- **Mora:** si `fecha_pago > fecha_limite_legal`, cada fila guarda `dias_mora` (corte de prescripción a 3 años) y viaja `PAGO_CON_MORA`. Es **informativo**: nunca se calcula ni muestra una sanción en pesos (la sanción moratoria del art. 99-3 no es automática; CSJ SL076-2023).
- Tras el pago, `total_consignado = Σ valor_pagado` de las filas no pendientes y `estado_pago` del período pasa a `PARCIAL` / `COMPLETO`. Con `COMPLETO` el período deja de contar en `periodos_pendientes` y `vencida` vuelve a `false`.
- Para `INTERESES_CESANTIAS` y `PRIMA` el mismo endpoint deja `estado_pago = PAGADO`, no exige fondo y no emite advertencias de fondo; `message` dice "pago(s)" en vez de "consignación(es)". En prima `dias_mora` se cuenta contra el 30-jun / 20-dic del mismo año.
- Auditoría `REGISTRAR_PAGO` con filas, empleados, fecha, método, referencia, fondo, omitidas, códigos de advertencia y `total_consignado` resultante.

### 5.2 `DELETE liquidaciones/periodo-empleados/{fila}/pago` → 200

Vuelve la fila a `estado_pago = PENDIENTE` y limpia fecha, método, referencia, fondo, valor, `dias_mora`, observación y usuario; recalcula `total_consignado`. El período sigue `CERRADA` y la fila sigue `LIQUIDADO` con su `valor_final` intacto. 409 `LIQUIDACION_PAGO_NO_REGISTRADO` si no había pago; 404 `LIQUIDACION_FILA_NO_ENCONTRADA` si la fila no es del tenant. Auditoría `ANULAR_PAGO` con el pago borrado en `datos_anteriores`.

```json
{ "message": "Consignación/pago anulado: la fila vuelve a PENDIENTE",
  "data": { "fila": <fila §2.5 en PENDIENTE>, "periodo": <ítem del listado actualizado> } }
```

Con todas las filas anuladas, `POST …/reabrir` vuelve a estar disponible.

---

## 6. Desprendible (comprobante legal)

### 6.1 `GET liquidaciones/periodo-empleados/{fila}/desprendible`

Solo filas `LIQUIDADO` (409 `LIQUIDACION_FILA_NO_LIQUIDADA` mientras el período esté en borrador). **Nunca recalcula**: lee lo persistido al confirmar (días, base, resultado, fuentes, advertencias, `parametros_snapshot`), así que si después cambian nóminas, ausencias, salario o configuración, el comprobante sigue diciendo lo que se liquidó. JSON = PDF: el mismo array alimenta la vista Blade.

```json
{ "data": {
    "tipo": "CESANTIAS", "titulo": "Liquidación de cesantías",
    "finca": "Puerto Arturo", "nit": "900123456-7", "documento_tipo": "NIT", "numero_comprobante": "CES-10",
    "periodo": { "id": 1, "tipo": "CESANTIAS", "anio": 2026, "semestre": 0, "descripcion": "Cesantías año 2026", "fecha_inicio": "2026-01-01", "fecha_fin": "2026-12-31",
                 "fecha_limite_legal": "2027-02-14", "fecha_limite_operativa": "2027-02-12", "estado": "CERRADA" },
    "empleado": { "id": 7, "nombre_completo": "Carlos Martínez", "documento": "1012345678", "cargo": "Operario de Cosecha",
                  "modalidad_pago": "PRODUCCION", "fondo_cesantias": "Porvenir", "fecha_ingreso": "2024-03-01", "salario_contractual": 1750905 },
    "dias": { "fecha_computo_desde": "2026-01-01", "fecha_computo_hasta": "2026-12-31",
              "dias_vinculacion": 360, "dias_descontados": 20, "dias_computados": 340, "dias_incapacidad": 0, "dias_base_promedio": 340,
              "detalle_descuentos": [ { "tipo": "PERMISO_NO_REMUNERADO", "desde": "2026-08-01", "hasta": "2026-08-20", "dias": 20, "regla": "CST_53_SUSPENSION" } ],
              "contrato_id": 15 },
    "base": { "metodo_base": "PROMEDIO", "salario_basico": 1867647.06, "auxilio_transporte": 249095, "promedio_variables": 179411.76,
              "base_prestacional": 2296153.82, "meses_base": 11.33, "fuente_base": "NOMINAS", "cobertura_nominas_pct": 100, "dias_proyectados": 0,
              "componentes": { "ordinario": 21166666.67, "variables": 2033333.33, "auxilio_devengado": 2823076.67, "no_salarial_excluido": 0, "bonificaciones_excluidas": 0 } },
    "resultado": { "valor_base_calculo": 2296153.82, "dias": 340, "tasa_aplicada": null, "dias_base_intereses": null,
                   "formula_aplicada": "(2.296.153,82 × 340) ÷ 360", "valor_calculado": 2168589.72, "valor_final": 2168589.72, "ajuste_manual": null },
    "metodo_liquidacion": { "texto": "Base = promedio mensual de lo devengado salarial en las nóminas cerradas del período (CST art. 253) + auxilio de transporte realmente devengado … Cesantías = base × días computados ÷ 360 (CST art. 249; Ley 50/1990 art. 99). Días descontados: suspensiones del contrato … (CST arts. 51 y 53) …",
                            "normas": [ "CST arts. 249 y 253", "Ley 50/1990 art. 99", "CST arts. 51 y 53", "Ley 1/1963 art. 7", "CST art. 127" ],
                            "parametros": { "…parametros_snapshot del período (§4.2)…" } },
    "fuentes": [ { "id": 900, "tipo_fuente": "NOMINA", "ref_id": 501, "nomina_id": 12, "fecha_desde": "2026-01-01", "fecha_hasta": "2026-01-31", "factor_prorrateo": 1, "dias": 30,
                   "efecto": "SUMA", "regla": null, "salario_tipo": "VARIABLE", "valor_ordinario": 1900000, "valor_variables": 150000, "valor_auxilio": 249095, "valor_no_salarial": 0, "detalle": { "…" } },
                 { "id": 912, "tipo_fuente": "CONTRATO", "ref_id": 15, "…": "…", "dias": 360, "efecto": "SUMA", "regla": "CONTRATO" },
                 { "id": 913, "tipo_fuente": "AUSENCIA", "ref_id": 77, "fecha_desde": "2026-08-01", "fecha_hasta": "2026-08-20", "dias": -20, "efecto": "DESCUENTA", "regla": "CST_53_SUSPENSION", "detalle": { "tipo": "PERMISO_NO_REMUNERADO", "estado": "APROBADA", "afecta_nomina": true } } ],
    "advertencias": [ { "code": "DIAS_DESCONTADOS", "mensaje": "…" } ],
    "pago": { "estado_pago": "CONSIGNADO", "fecha_pago": "2027-02-10", "metodo_pago": "TRANSFERENCIA", "referencia_pago": "TRX-001",
              "fondo_consignacion": "Porvenir", "valor_pagado": 2168589.72, "dias_mora": null, "pagado_por": "Admin", "observacion": null },
    "liquidacion": { "fecha": "2027-01-20", "fecha_humana": "20 de enero de 2027", "liquidado_por": "Admin", "estado_fila": "LIQUIDADO" }
} }
```

`finca` = razón social del tenant (o su nombre); `numero_comprobante` = `CES-{n}` (`INT-{n}` en intereses, `PRI-{n}` en prima): desde v1.15 (2026-12-19) `n` es el consecutivo **de la empresa** para ese tipo de prestación (`liquidacion_periodo_empleados.consecutivo`), no los ids del período y de la fila (antes `CES-{periodo_id}-{fila_id}`). La fila lo recibe al entrar al período y lo conserva; quitar a un colaborador de un borrador no libera su número. Para enlazar se sigue usando `fila_id`. `periodo.semestre` es `0` salvo en prima. Desde v1.4 el desprendible trae `historico` (booleano) y `periodo.origen`: en una fila cargada desde Excel (§12) `historico = true`, `titulo` termina en " — registro histórico", `base.*` viene en `0` con `metodo_base = MANUAL` (el front **no** debe pintar la base), `metodo_liquidacion.texto` explica que el valor se consignó/pagó fuera del sistema y solo los días salen de los contratos (normas `["CST art. 249", "Ley 50/1990 art. 99"]` o `["Ley 52/1975 art. 1"]`), `metodo_liquidacion.parametros` es el snapshot histórico (§2.5) y las fuentes son las `CONTRATO` del año más una `MANUAL` con `regla = HISTORICO_ARCHIVO`. **El PDF (§6.2) es el documento del colaborador y desde el 2026-09-28 imprime solo días, base y lo pagado**: título sin el sufijo "— registro histórico", período sin "— histórico", sin banner, sin método de liquidación, sin fuentes, sin advertencias, sin parámetros ni fórmula (en un histórico tampoco imprime el bloque de base). Todo eso sigue en este JSON para el front ([PDF_DESPRENDIBLES.md §3](PDF_DESPRENDIBLES.md)). `metodo_liquidacion.texto` varía con `base.metodo_base` (`ULTIMO_SALARIO` / `PROMEDIO` / `MANUAL`) y con los parámetros congelados (`liq_auxilio_modo`, `liq_descontar_suspensiones`; en prima `liq_prima_descontar_suspensiones`, `divisor_modo` y `fecha_limite_legal`, con normas `["CST art. 306 (Ley 1788/2016)", "CST art. 127", "Ley 1/1963 art. 7", "CST arts. 51 y 53", "Concepto Mintrabajo 55765/2021"]`). `base.dias_proyectados` (PR-L7) es el tramo final proyectado en prima (`0` en los demás tipos). `dias.detalle_descuentos[]` se reconstruye desde las fuentes `AUSENCIA` con efecto `DESCUENTA`. Para `INTERESES_CESANTIAS` se agrega `origen: {periodo_empleado_base_id, periodo_base_id, saldo_cesantias, dias_vinculacion, dias_computados, dias_base_intereses}`, `resultado.tasa_aplicada = 12`, `resultado.valor_base_calculo = saldo_cesantias`, `resultado.dias = dias_base_intereses` y `fuentes = []`. Para `PRIMA` la variante es la de cesantías con `titulo = "Liquidación de prima de servicios"`, sin `origen`, y con las etiquetas de pago (§2.8).

### 6.2 `GET liquidaciones/periodo-empleados/{fila}/desprendible/pdf`

PDF (`application/pdf`, `Content-Disposition: attachment`), nombre `cesantias_{documento}_{anio}.pdf` (`intereses_cesantias_…` para intereses; `prima_{documento}_{anio}_S{n}.pdf` para prima). Ruta nombrada `liquidaciones.desprendible.descarga`. Es el **documento del colaborador** (uno por fila, sin cambios el 2026-10-28): membrete con el logo de la empresa, banda `CES-10 · CONSIGNADO AL FONDO`, colaborador y período (etiqueta "Fecha límite de consignación" en cesantías, "Fecha límite de pago" en intereses y prima; fondo solo en cesantías), tiempo de servicio con el detalle de descuentos, base de liquidación (cesantías del año y tasa en intereses; no se imprime en un histórico), el valor destacado ("CESANTÍAS 2026" / "INTERESES DE CESANTÍAS 2026" / "PRIMA DE SERVICIOS 2° SEMESTRE 2026"), consignación/pago (si hay) y firmas del empleador y el colaborador. Sin método de liquidación, fuentes, advertencias ni fórmula ([PDF_DESPRENDIBLES.md §3](PDF_DESPRENDIBLES.md)). Mismos errores que el JSON. Descargar con el header `Authorization` (no es una URL pública).

### 6.3 `GET liquidaciones/periodos/{id}/desprendibles[/pdf]` — soporte del período en tabla

**Desde el 2026-10-28 el PDF del período ya no es un desprendible por colaborador y por página: es el soporte de liquidación del período**, una sola tabla con todos los colaboradores, pensado para el empleador y el contador (el documento que se archiva con la consignación o el pago). Formato de los mocks del front: membrete con el logo de la empresa, "Información del período", "Detalle por colaborador", total, firmas **Empleador** / **Contador / Revisor** y el marco legal al pie. El desprendible individual de cada colaborador sigue en §6.1-§6.2 sin cambios.

- `GET …/desprendibles` → JSON con la misma estructura que el PDF (`data` de abajo). `GET …/desprendibles/pdf` → PDF `attachment`, nombre `cesantias_periodo_{id}_{anio}.pdf` (`intereses_cesantias_periodo_…`; `prima_periodo_{id}_{anio}_S{n}.pdf`). Permiso `liquidaciones.ver`.
- Solo períodos `CERRADA`: 409 `LIQUIDACION_PERIODO_NO_CERRADO` en borrador; 422 `LIQUIDACION_SIN_COLABORADORES` sin filas liquidadas. **Nunca recalcula**: lee días, base y valor persistidos al confirmar y el pago registrado. Síncrono.

```json
{ "data": {
    "tipo": "CESANTIAS", "titulo": "Soporte de liquidación de cesantías", "historico": false,
    "finca": "Puerto Arturo", "nit": "900123456-7", "documento_tipo": "NIT",
    "periodo": { "id": 3, "tipo": "CESANTIAS", "anio": 2025, "semestre": 0, "descripcion": "Cesantías año 2025", "etiqueta": "Cesantías 2025",
                 "fecha_inicio": "2025-01-01", "fecha_fin": "2025-12-31", "fecha_limite_legal": "2026-02-14", "fecha_limite_operativa": "2026-02-13",
                 "estado": "CERRADA", "origen": "SISTEMA" },
    "fondos": ["Porvenir", "Protección"],
    "tasa_interes": null,
    "filas": [
      { "fila_id": 20, "numero_comprobante": "CES-20",
        "empleado": { "id": 7, "nombre_completo": "Carlos Martínez", "documento": "1012345678", "cargo": "Operario de cosecha", "fondo_cesantias": "Porvenir" },
        "dias": 360, "salario_basico": 1800000, "promedio_variables": 0, "salario_promedio": 1800000, "auxilio_transporte": 200000, "base_prestacional": 2000000,
        "saldo_cesantias": null, "tasa_aplicada": null, "valor": 2000000,
        "pago": { "estado_pago": "CONSIGNADO", "fecha_pago": "2026-02-09", "metodo_pago": "TRANSFERENCIA", "referencia_pago": "TRX-1", "fondo_consignacion": "Porvenir", "valor_pagado": 2000000 } }
    ],
    "totales": { "colaboradores": 5, "valor": 10215761.66, "pagado": 10215761.66, "pendiente": 0 },
    "pago": { "estado": "COMPLETO", "filas_pagadas": 5, "filas_pendientes": 0, "fecha_pago": "2026-02-09", "fecha_pago_primera": "2026-02-09" },
    "liquidacion": { "fecha": "2026-02-05", "fecha_humana": "5 de febrero de 2026", "liquidado_por": "Admin" },
    "marco_legal": "Marco legal: Ley 50 de 1990, art. 99 — Las cesantías se consignan al fondo elegido por el trabajador a más tardar el 14 de febrero del año siguiente.",
    "generado_el": "2026-10-28", "filename": "cesantias_periodo_3_2025.pdf"
} }
```

- `filas[]` en orden alfabético (`nombre_snapshot`), una por fila `LIQUIDADO`; `dias` = días computados (en intereses, los días base de intereses); `salario_promedio` = salario básico + promedio de variables (la base sin auxilio); `saldo_cesantias` y `tasa_aplicada` solo en intereses. `pago.fondo_consignacion` cae al fondo de la ficha mientras no se consigne.
- `fondos[]` (solo cesantías) = fondos distintos de las filas; `tasa_interes` (solo intereses) = la del snapshot del período; `pago.estado` = `PENDIENTE` / `PARCIAL` / `COMPLETO` (§2.8) con cuántas filas y la primera y última fecha de pago; `totales.pagado` suma `valor_pagado`.
- En un período **histórico** (`origen = HISTORICO`, §12-§13) `historico = true` y la base viene en 0: el PDF imprime "—" en las columnas de base y no menciona el archivo.

**Contenido del PDF:** título "Soporte de liquidación de cesantías / de intereses de cesantías / de prima de servicios" con la etiqueta del período; **Información del período** (Descripción, Período, Semestre en prima, Fondos en cesantías, Tasa de interés en intereses, Fecha límite de consignación / de pago con la legal entre paréntesis si difiere, Fecha de consignación / de pago — una fecha, un rango "Del … al …", "Parcial: n de N colaboradores (última …)" o "Pendiente" —, Colaboradores liquidados, Fecha de liquidación y quién la hizo); **Detalle por colaborador**, con columnas por tipo: cesantías `Colaborador · Cédula · Fondo · Días · Promedio prest. · Cesantías` y total **TOTAL A CONSIGNAR**; intereses `Colaborador · Cédula · Fondo · Saldo cesantías · Días · Intereses 12 %` y **TOTAL INTERESES**; prima `Colaborador · Cédula · Cargo · Sal. promedio · Aux. transp. · Días · Prima` y **TOTAL PRIMA**; firmas Empleador (razón social y NIT, o nombre y cédula de la persona natural) y Contador / Revisor; marco legal (Ley 50/1990 art. 99 · Ley 52/1975 · CST art. 306). Vista `resources/views/desprendible/liquidacion_periodo.blade.php`; servicio `DesprendibleLiquidacionService::dataPeriodo()` / `pdfPeriodo()`. Tests: `tests/Feature/Pdf/ResumenPeriodoLiquidacionPdfTest.php` (sin BD) y `tests/Feature/Api/Liquidaciones/DesprendiblePeriodoResumenTest.php` (con BD, CI).

---

## 7. Auditoría

Módulo `LIQUIDACIONES` (consultable con el filtro `modulo=LIQUIDACIONES` del endpoint de auditorías, ver [API_AUDITORIAS.md](API_AUDITORIAS.md)):

| Acción | Cuándo | `datos_nuevos` relevantes |
|---|---|---|
| `CREAR` / `EDITAR` / `ELIMINAR` | Período | modelo completo (`EDITAR` trae `datos_anteriores`) |
| `AGREGAR_COLABORADORES` | `POST …/colaboradores` | `{creados[] (ids de fila), omitidos[]}` |
| `QUITAR_COLABORADOR` | `DELETE …/colaboradores/{fila}` | `datos_anteriores: {id, empleado_id, nombre}` |
| `CONFIRMAR` | `POST …/confirmar` | `{estado, calculo_hash, total_liquidado, total_colaboradores, forzado, motivo_forzado, ajustes}` |
| `REABRIR` | `POST …/reabrir` | `{estado, motivo}` |
| `REGISTRAR_PAGO` | `POST …/pagos` | `{filas[], empleados[], fecha_pago, metodo_pago, referencia_pago, fondo_consignacion, omitidas[], advertencias[] (códigos), total_consignado}` |
| `ANULAR_PAGO` | `DELETE …/pago` | `datos_anteriores` con el pago borrado; `{fila, empleado_id, estado_pago}` |

Vacaciones (§10): `LIQUIDAR_VACACIONES` (**v1.10:** + `modo_pago`, `dias_pago`), `REGISTRAR_VACACIONES_HISTORICO`, `REGISTRAR_PAGO_VACACIONES` (**v1.10:** + `modo_pago`, `pagado_en_nomina`, `saldo` cuando la vacación se paga en nómina; `datos_anteriores.total_pagado`), `ANULAR_PAGO_VACACIONES`, `ANULAR_VACACIONES`, `RECHAZAR_SOLICITUD_VACACIONES`. El **cierre de la nómina** que paga tramos queda en el módulo `NOMINA` (acción `EDITAR`) con `datos_nuevos.vacaciones_pagadas[]` ([API_NOMINA.md §6.1](API_NOMINA.md)).

---

## 8. Ejemplo cURL (flujo mínimo)

```bash
H='-H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: 1" -H "Content-Type: application/json" -H "Accept: application/json"'
BASE=https://host/api/v1/tenant/liquidaciones/periodos
FILAS=https://host/api/v1/tenant/liquidaciones/periodo-empleados

curl $H "$BASE/resumen?tipo=CESANTIAS&anio=2026"                                  # cards
curl $H "$BASE?tipo=CESANTIAS&anio=2026&per_page=15"                              # tabla
curl $H "$BASE/fecha-limite?tipo=CESANTIAS&anio=2026"                             # 2027-02-14 / 2027-02-12
curl $H -X POST $BASE -d '{"tipo":"CESANTIAS","anio":2026}'                       # → id 1
curl $H "$BASE/1"                                                                  # paso 1
curl $H "$BASE/1/colaboradores-disponibles"                                        # paso 2
curl $H -X POST $BASE/1/colaboradores -d '{"todos":true}'
curl $H -X DELETE $BASE/1/colaboradores/11                                         # quitar una fila
curl $H "$BASE/1/preview"                                                          # paso 3 → calculo_hash
curl $H -X POST $BASE/1/confirmar -d '{"calculo_hash":"<hash>"}'                   # → CERRADA
curl $H -X POST $BASE/1/confirmar -d '{"calculo_hash":"<hash>","forzar":true,"motivo_forzado":"Nóminas de enero en el sistema anterior","ajustes":[{"empleado_id":7,"motivo":"Ene–jun fuera del sistema","devengado_previo":{"desde":"2026-01-01","hasta":"2026-06-30","ordinario":11400000,"variables":900000,"auxilio":1494570,"dias":180}}]}'
curl $H -X POST $BASE/1/pagos -d '{"todos":true,"fecha_pago":"2027-02-10","metodo_pago":"TRANSFERENCIA","referencia_pago":"TRX-001"}'
curl $H -X POST $BASE/1/pagos -d '{"empleado_ids":[7],"fecha_pago":"2027-02-10","fondo_consignacion":"Colfondos"}'   # → FONDO_DISTINTO_AL_ELEGIDO
curl $H "$FILAS/10/desprendible"                                                   # JSON del comprobante
curl $H -o cesantias_1012345678_2026.pdf "$FILAS/10/desprendible/pdf"
curl $H -o cesantias_periodo_1_2026.pdf "$BASE/1/desprendibles/pdf"
curl $H -X DELETE $FILAS/10/pago                                                   # anular por error
curl $H -X POST $BASE/1/reabrir -d '{"motivo":"Faltó una nómina por cerrar"}'      # → BORRADOR (solo sin pagos)

# Intereses (sobre el período 1 CERRADA)
curl $H "$BASE/fecha-limite?tipo=INTERESES_CESANTIAS&anio=2026"                   # 2027-01-31 / 2027-01-29
curl $H -X POST $BASE -d '{"tipo":"INTERESES_CESANTIAS","anio":2026}'             # → id 2, periodo_base_id 1
curl $H -X POST $BASE -d '{"tipo":"INTERESES_CESANTIAS","anio":2026,"periodo_base_id":1,"permitir_multiple":true}'   # con varias tandas de cesantías
curl $H "$BASE/2/colaboradores-disponibles"                                        # saldo_cesantias, intereses_estimados
curl $H -X POST $BASE/2/colaboradores -d '{"todos":true}'
curl $H "$BASE/2/preview"                                                          # (2.000.000 × 12 % × 360) ÷ 360 = 240.000
curl $H -X POST $BASE/2/confirmar -d '{"calculo_hash":"<hash>"}'
curl $H -X POST $BASE/2/pagos -d '{"todos":true,"fecha_pago":"2027-01-20","metodo_pago":"TRANSFERENCIA"}'   # → PAGADO
curl $H -o intereses_cesantias_1012345678_2026.pdf "$FILAS/20/desprendible/pdf"
curl $H "$BASE/resumen?tipo=INTERESES_CESANTIAS&anio=2026"

# Prima de servicios (PR-L7): dos períodos semestrales por año
curl $H "$BASE/fecha-limite?tipo=PRIMA&anio=2026&semestre=2"                      # 2026-12-20 / 2026-12-18 (mismo año)
curl $H -X POST $BASE -d '{"tipo":"PRIMA","anio":2026,"semestre":1}'              # → id 3, 01-01..06-30, límite 06-30
curl $H -X POST $BASE -d '{"tipo":"PRIMA","anio":2026,"semestre":1}'              # → 409 LIQUIDACION_PERIODO_DUPLICADO (periodos_existentes[].semestre = 1)
curl $H -X POST $BASE -d '{"tipo":"PRIMA","anio":2026,"semestre":2}'              # → id 4, 07-01..12-31, límite 12-20 (S1 y S2 conviven)
curl $H -X POST $BASE -d '{"tipo":"PRIMA","anio":2026,"semestre":1,"fecha_fin":"2026-07-15"}'   # → 422 LIQUIDACION_RANGO_FUERA_DE_SEMESTRE
curl $H "$BASE/4/colaboradores-disponibles"                                        # dias_computados 180, dias_proyectados
curl $H -X POST $BASE/4/colaboradores -d '{"todos":true}'
curl $H "$BASE/4/preview"                                                          # (2.000.000 × 180) ÷ 360 = 1.000.000; PRIMA_TRAMO_PROYECTADO si diciembre está en borrador
curl $H -X POST $BASE/4/confirmar -d '{"calculo_hash":"<hash>"}'                   # → CERRADA sin forzar aunque diciembre no haya cerrado (cola ≤ 30 días)
curl $H -X POST $BASE/4/pagos -d '{"todos":true,"fecha_pago":"2026-12-18","metodo_pago":"TRANSFERENCIA"}'   # → PAGADO, sin fondo
curl $H -o prima_1012345678_2026_S2.pdf "$FILAS/30/desprendible/pdf"               # "PRIMA DE SERVICIOS 2° SEMESTRE 2026", CST art. 306
curl $H "$BASE?tipo=PRIMA&anio=2026&semestre=2"                                   # listado con dias_promedio
curl $H "$BASE/resumen?tipo=PRIMA&anio=2026&semestre=2"
```

---

## 9. Alcance y verificación

**Cubierto por este contrato (fases 1 y 3):** cesantías anuales, intereses de cesantías y prima de servicios semestral para colaboradores propios (`empleados`, modalidades `FIJO` y `PRODUCCION`) sobre nóminas `CERRADA`. Los operarios de terceros no participan (su empleador es el contratista). Un colaborador retirado dentro del período (año o semestre) nunca entra al período: sus cesantías, intereses y prima proporcionales se pagan en la liquidación final (fase 5).

**Fuera de este contrato:** vacaciones (fase 4), liquidación final (fase 5), exportación por fondo, alertas de vencimiento en el dashboard, salario integral, régimen retroactivo, retención en la fuente / deducciones / embargos sobre la prima (es renta gravada, ET 385; CST 344) y su campo en la nómina electrónica DIAN (PR-L10). Ver [ROADMAP_LIQUIDACIONES.md](ROADMAP_LIQUIDACIONES.md).

**Verificación con datos reales.** Antes de dar por buena la primera liquidación de un tenant, correr las consultas de solo lectura de [PLAN_CESANTIAS_INTERESES.md](PLAN_CESANTIAS_INTERESES.md) §13.2 (cesantías e intereses) y [PLAN_PRIMA_SERVICIOS.md](PLAN_PRIMA_SERVICIOS.md) §13.2 (prima: además, cola proyectada ≤ 30 días solo en filas con `PRIMA_TRAMO_PROYECTADO` y base reconstruida con el divisor neto de la cola) contra la base de producción: (a) ninguna nómina cerrada del rango queda fuera de `liquidacion_periodo_empleado_fuentes`; (b) `total_liquidado = Σ valor_final` y `total_consignado = Σ valor_pagado`; (c) las cards del resumen coinciden con las sumas SQL por tipo, año y semestre. Las mismas identidades están cubiertas por la suite `tests/Feature/Api/Liquidaciones/*` (CI, PostgreSQL `agro_app_test`).

**Compatibilidad.** Los endpoints y campos de este documento son estables desde v1.0; v1.1 (prima) solo añadió campos (`semestre` con valor, `dias_promedio`, `dias_proyectados`, `PRI-…`, `liq_prima_descontar_suspensiones`, códigos `LIQUIDACION_SEMESTRE_REQUERIDO` / `LIQUIDACION_RANGO_FUERA_DE_SEMESTRE`); ningún campo documentado cambió de nombre o semántica y los hashes de cesantías e intereses no cambian. **v1.2 (vacaciones)** es igualmente aditiva: 13 endpoints nuevos bajo `liquidaciones/vacaciones` que no tocan los 18 existentes, `VACACION` como valor nuevo de `fuentes[].tipo_fuente` (aparece solo si el colaborador tiene vacaciones liquidadas por el módulo dentro del rango), dos parámetros `liq_vacaciones_*` en constantes legales y los campos aditivos `dias_vacaciones`, `detalle_vacaciones[]` y `total_recargo_nocturno` en la nómina ([API_NOMINA.md](API_NOMINA.md)). Sin filas en `vacaciones`, cesantías, intereses, prima y nómina devuelven exactamente lo mismo que en v1.1 — hay tests de invariante que lo fijan.

---

## 10. Pestaña Vacaciones — flujo por colaborador (PR-L8)

Las vacaciones **no pasan por `liquidacion_periodos`**: no hay período, ni wizard de 3 pasos, ni reabrir. Cada liquidación es una fila de `vacaciones` con sus días de disfrute (hábiles, calendario y, desde v1.10, comerciales remunerados `dias_pago`), sus días compensados en dinero (CST art. 189), la base del art. 192, los valores, los snapshots y el `calculo_hash` del preview que la firmó. El pago depende del **`modo_pago`** escogido al liquidar (v1.10, §10.15): con `DIRECTO` (default) es **directo desde el módulo** (comprobante `VAC-{n}`, consecutivo por empresa desde v1.15; §10.8) y la nómina del período solo **neutraliza** los días, sin devengado nuevo (§10.12); con `NOMINA`, cada nómina que cubre el disfrute **paga su tramo** como devengado y el cierre deja la vacación `PAGADA`.

Marco legal aplicado: 15 días hábiles por año de servicio causados proporcionalmente (CST 186); época dentro del año siguiente al de causación y aviso con 15 días (CST 187); compensación en dinero de hasta la mitad, por escrito y a solicitud del trabajador (CST 189, Ley 1429/2010 art. 20); al menos 6 días hábiles continuos (CST 190); remuneración de los días **calendario** del disfrute al salario ordinario, sin auxilio de transporte ni trabajo en descanso (CST 192); las suspensiones descuentan tiempo (CST 53); festivos de la Ley 51/1983; IBC de las disfrutadas según UGPP Acuerdo 1035/2015. Detalle y fuentes en [PLAN_VACACIONES.md](PLAN_VACACIONES.md) §3 y §16.

```
Turnos pendientes ──► GET  vacaciones/pendientes                      (ver)       ordenado por vencimiento
                       │
   Liquidar un colaborador
      GET  vacaciones/colaboradores/{empleado}                        (ver)       causación, saldo, base, histórico
      GET  vacaciones/calendario?fecha_inicio=&dias_habiles=          (ver)       datepicker: fecha fin y días calendario
      GET  vacaciones/colaboradores/{empleado}/preview?…              (liquidar)  comprobante + bloqueantes + calculo_hash
      POST vacaciones  {empleado_id, …, calculo_hash}                 (liquidar)  → 201 APROBADA
                       │
   Solicitud desde Novedades (v1.8, §10.14)
      POST novedades/vacaciones  {empleado_id, fecha_inicio, dias_habiles|fecha_fin}   (novedades.crear)  → 201 PENDIENTE (reserva el rango)
      GET  vacaciones/colaboradores/{empleado}/preview?solicitud_id=  (liquidar)  rellena fechas y días
      POST vacaciones  {empleado_id, solicitud_id, calculo_hash}      (liquidar)  → 201 APROBADA con el MISMO id
      POST vacaciones/{vacacion}/anular  {motivo}                     (liquidar)  desde PENDIENTE = rechazo
                       │
   Histórico
      GET    vacaciones?q&desde&hasta&estado&origen&empleado_id       (ver)       + meta.totales
      GET    vacaciones/{vacacion}                                    (ver)
      POST   vacaciones/historico                                     (editar)    → 201 HISTORICO/PAGADA (previo al sistema)
      POST   vacaciones/{vacacion}/pago                               (pagar)     → PAGADA
      DELETE vacaciones/{vacacion}/pago                               (pagar)     → APROBADA
      POST   vacaciones/{vacacion}/anular  {motivo}                   (liquidar)  → CANCELADA
      GET    vacaciones/{vacacion}/interrumpir/preview?fecha_reintegro= (liquidar) v1.14: cómo quedaría al acortar (CST 188)
      POST   vacaciones/{vacacion}/interrumpir {fecha_reintegro, motivo} (liquidar) v1.14: acorta por el final, devuelve días, reintegro
      POST   vacaciones/{vacacion}/reintegro  {estado, …}             (liquidar)  v1.14: cierra el reintegro (DESCONTADO_EN_NOMINA | CONDONADO)
      GET    vacaciones/{vacacion}/comprobante[/pdf]                  (ver)       JSON = PDF, nunca recalcula
```

**Estados y acciones habilitadas** (`estado` de la vacación, §0.2):

| `estado` | Significado | Acciones |
|---|---|---|
| `PENDIENTE` (**v1.8**) | Solicitud de disfrute registrada desde Novedades: reserva el rango, sin valores, no consume saldo ni neutraliza nómina | Liquidar con `solicitud_id` (→ `APROBADA`, mismo id) · Anular = rechazar (→ `CANCELADA`) · Editar desde Novedades. **Sin comprobante ni pago** (409 `VACACION_ESTADO_INVALIDO`) |
| `APROBADA` | Liquidada, pendiente de pago. **v1.10:** en `modo_pago = NOMINA`, `pago.total_pagado` acumula lo que ya pagaron las nóminas CERRADAS (`pago.pendiente` = lo que falta) | Registrar pago (en `NOMINA`: **pagar el saldo**) · Anular (en `NOMINA` solo con `total_pagado = 0`; si no → 409 `VACACION_EN_NOMINA_CERRADA`) · **Interrumpir** (v1.14, §10.16: una sola vez, sin tocar días en nómina CERRADA) · Comprobante |
| `PAGADA` | Pagada al trabajador (`total_pagado = valor_total`). **v1.10:** por giro manual (`metodo_pago` TRANSFERENCIA/EFECTIVO/CHEQUE) o por el cierre de la nómina que completó el total (`metodo_pago = NOMINA`, `referencia_pago = NOM-{id}`) | Anular pago (solo el manual; por nómina → 409 `VACACION_PAGO_POR_NOMINA`) · **Interrumpir** (v1.14: sin anular el pago; `total_pagado` baja al nuevo total y lo pagado de más queda como `interrupcion.reintegro`) · Comprobante. **Anular directo → 409 `VACACION_PAGADA`** (o `VACACION_EN_NOMINA_CERRADA` si la pagó una nómina) |
| `CANCELADA` | Anulada; el saldo volvió a estar disponible | Solo Comprobante (con la marca ANULADA) |

Un `origen = HISTORICO` nace `PAGADA` (con `total_pagado = valor_total`, que es el `valor_pagado` reportado o 0) y, por ser un registro de algo pagado fuera del sistema, **sí** se puede anular desde `PAGADA` (no hubo pago que anular primero).

### 10.1 `GET liquidaciones/vacaciones/pendientes?q=&estado=&page=&per_page=`

Todos los colaboradores **activos y no retirados** con vínculo, con su causación calculada al día. Refresca `vacacion_acumulado` con un `upsert` (4 lecturas + 1 escritura para N colaboradores). Ordena por `fecha_vencimiento` ascendente con los nulos al final y desempata por nombre; pagina en memoria.

```json
{ "data": [ {
    "empleado": { "id": 7, "nombre_completo": "Carlos Martínez", "documento": "1012345678", "cargo": "Operario de Cosecha",
                  "modalidad_pago": "FIJO", "salario_base": 1750905, "fecha_ingreso": "2024-01-14", "fecha_retiro": null, "estado": true },
    "fecha_computo_desde": "2024-01-14", "fecha_computo_hasta": "2026-09-15", "contrato_id": 15,
    "dias_vinculacion": 602, "dias_descontados": 0, "dias_computados": 602,
    "dias_generados": 25.08, "dias_disfrutados": 0, "dias_compensados": 0,
    "dias_disponibles": 40.08, "dias_disponibles_exigibles": 30, "dias_causados_periodo_actual": 10.08,
    "dias_dinero_max": 15, "anticipadas_habilitadas": false,
    "fecha_vencimiento": "2026-01-13", "fecha_prescripcion": "2028-01-13",
    "dias_para_vencimiento": -245, "estado_vencimiento": "VENCIDA",
    "periodos": [ { "periodo": 1, "inicio": "2024-01-14", "fin": "2025-01-13", "completo": true, "cubierto": true,
                    "dias_vinculacion": 360, "dias_descontados": 0, "dias_computados": 360, "dias_generados": 15,
                    "dias_disfrutados": 0, "dias_compensados": 0, "saldo": 15,
                    "fecha_vencimiento": "2026-01-13", "fecha_prescripcion": "2028-01-13", "descuentos": [] } ],
    "advertencias": [ { "code": "VACACIONES_ACUMULACION_MAYOR_2_ANIOS", "mensaje": "…", "dias_exigibles": 30 } ]
  } ],
  "meta": { "current_page": 1, "last_page": 1, "per_page": 15, "total": 1,
            "fecha_corte": "2026-09-15", "anticipadas_habilitadas": false, "dias_vacaciones_anuales": 15,
            "totales": { "colaboradores": 12, "dias_exigibles": 187.5,
                         "por_estado": { "VENCIDA": 1, "URGENTE": 0, "PROXIMA": 2, "CON_TIEMPO": 4, "AL_DIA": 5 } } } }
```

`dias_disponibles_exigibles` (suma de los saldos de los períodos **completos**) es lo que se puede liquidar hoy; `dias_causados_periodo_actual` se informa aparte y solo se puede usar con `liq_vacaciones_anticipadas = true`. `meta.totales` se calcula sobre **todos** los elegibles, antes de aplicar `q` y `estado`, para que los contadores de la cabecera no cambien al filtrar. Los retirados, inactivos y sin contrato no aparecen (para consultarlos, §10.3).

### 10.2 `GET liquidaciones/vacaciones/calendario?fecha_inicio=2026-10-05&dias_habiles=15`

Datepicker: dónde termina un disfrute de N días hábiles. No toca al colaborador ni su saldo.

```json
{ "data": { "fecha_inicio": "2026-10-05", "fecha_fin": "2026-10-22", "dias_habiles": 15, "dias_calendario": 18, "sabado_habil": true,
            "dias_no_habiles": [ { "fecha": "2026-10-11", "motivo": "DOMINGO" }, { "fecha": "2026-10-12", "motivo": "FESTIVO" }, { "fecha": "2026-10-18", "motivo": "DOMINGO" } ],
            "festivos_hash": "ab12…",
            "advertencias": [] } }
```

Hábil = no domingo, no festivo, y sábado según `liq_vacaciones_sabado_habil` (default `true`). `fecha_fin` es el **n-ésimo día hábil**, no el último día del rango: los no hábiles posteriores no se incluyen. Se pagan los `dias_calendario`, no los hábiles (CST 192). 422 `VACACIONES_INICIO_NO_HABIL` si el inicio cae en domingo, festivo o sábado no hábil; advertencia `CALENDARIO_FESTIVOS_AUSENTE` si algún año del rango no tiene calendario materializado.

### 10.3 `GET liquidaciones/vacaciones/colaboradores/{empleado}`

Card y tablas de la pantalla "Liquidación de un colaborador". **No exige elegibilidad**: un retirado se puede consultar (`elegible: false` con `motivo_no_elegible`), solo no se puede liquidar.

```json
{ "data": {
    "empleado": { "id": 7, "nombre_completo": "…", "documento": "…", "cargo": "…", "modalidad_pago": "FIJO", "salario_base": 1750905, "fecha_ingreso": "2024-01-14", "fecha_retiro": null, "estado": true },
    "elegible": true, "motivo_no_elegible": null, "fecha_corte": "2026-09-15",
    "causacion": { "…igual que la fila de §10.1…", "consumo": [ { "vacacion_id": 1, "numero_comprobante": "VAC-1", "periodos": [ … ] } ], "tramos": [ … ] },
    "base": { "metodo_base": "ULTIMO_SALARIO", "fuente_base": "NOMINAS", "modalidad": "FIJO", "fecha_base": "2026-09-15",
              "ventana": { "inicio": "2025-09-15", "fin": "2026-09-14", "dias": 360 },
              "salario_basico": 1750905, "promedio_recargo_nocturno": 0, "base_mensual": 1750905, "base_mensual_sistema": 1750905, "dias_mes": 30, "valor_dia": 58363.5,
              "meses_base": 11.53, "cobertura_nominas_pct": 96.11, "cobertura_exigible_pct": 91.67, "cobertura_incompleta": true, "bloquea_cobertura": false,
              "dias_proyectados": 14, "fecha_ultima_nomina_cerrada": "2026-08-31", "nominas_borrador": [], "smlv_anio": 1750905, "ajuste_aplicado": null,
              "dias": { "…" },
              "componentes": { "ordinario": 20193771, "vacaciones_previas": 0, "recargo_nocturno": 0,
                               "excluido_192": { "horas_extra": 0, "recargo_dominical": 0, "recargos_descanso": 0, "auxilio": 2872895.67 },
                               "no_salarial_excluido": 0, "bonificaciones_excluidas": 0 } },
    "valor_dia": 58363.5, "dias_dinero_max": 15, "bloqueantes_base": [],
    "parametros": { "sabado_habil": true, "anticipadas_habilitadas": false, "dias_vacaciones_anuales": 15, "dias_mes_comercial": 30 },
    "fuentes": [ { "tipo_fuente": "NOMINA", "nomina_id": 40, "…": "…", "valor_recargo_nocturno": 0 } ],
    "vacaciones": [ <mapa de vacación §10.8> ],
    "advertencias": [ … ]
} }
```

La **base del art. 192** se ancla en la fecha de liquidación (ventana de 360 días hacia atrás), no en el año calendario: así la cola sin nómina cerrada es a lo sumo la quincena abierta. FIJO = salario contractual vigente (sin la regla de 3 meses del art. 253, que es de cesantías) más el promedio del recargo nocturno ordinario; PRODUCCION = promedio del ordinario del año anterior. Quedan **fuera** horas extra, recargo dominical, recargos por trabajo en descanso y auxilio de transporte: viajan en `componentes.excluido_192` para que se vea qué se excluyó y por qué. **Ojo con las etiquetas:** `salario_basico` es el *último salario* en un FIJO y el *promedio* en un PRODUCCION (etiquetar según `metodo_base`, como hace el comprobante), y `componentes.excluido_192.auxilio` es la **suma** del auxilio de la ventana (prorrateada por los meses cerrados: en el ejemplo, 2.872.895,67 por 11,53 meses), no un valor mensual: no mostrarlo al lado de la base como si lo fuera. **v1.13:** `base_mensual_sistema` = lo que el motor calcula; aquí siempre coincide con `base_mensual` (este endpoint no recibe ajuste) y difiere solo en un preview o una vacación con base manual (§10.4). 404 `EMPLEADO_NO_ENCONTRADO` si no es del tenant del header.

### 10.4 `GET liquidaciones/vacaciones/colaboradores/{empleado}/preview?fecha_inicio=&dias_disfrute=&dias_dinero=&fecha_liquidacion=&solicitud_id=&modo_pago=&ajuste[base_mensual]=&ajuste[motivo]=`

Calcula **sin persistir** y devuelve el comprobante completo (§10.11 sin número; `pago` solo trae `modo_pago`) más `bloqueantes[]`, `advertencias[]` y `calculo_hash`. **`modo_pago`** (v1.10, §10.15): `DIRECTO` (default) o `NOMINA`; con `NOMINA`, `nomina.plan_pago[]` lista qué nómina del colaborador pagará cada tramo (`{nomina_id, nomina_empleado_id, etiqueta, periodo{fecha_inicio, fecha_fin}, estado_nomina, estado_fila, fecha_desde, fecha_hasta, dias, valor_tramo, paga_dinero, valor_dinero}`) y `nomina.sin_nomina {dias, valor, paga_dinero}` lo que ninguna fila cubre todavía; si una nómina ya **CERRADA** del tenant cruza el rango sin la fila del colaborador viaja la advertencia `VACACIONES_SIN_NOMINA_PARA_TRAMO {nominas[]}` (ese tramo solo podrá pagarse a mano). **D1:** `calendario.dias_pago` y `resultado.dias_pago` son los días comerciales remunerados (`Dias360`, mínimo 1) y `resultado.valor_disfrute = valor_dia × dias_pago`; `formula_aplicada` conserva "× 18 días calendario" cuando coinciden y dice "× 15 días remunerados (16 calendario, mes de 30 días)" cuando no. `fecha_liquidacion` (≤ hoy) permite registrar una liquidación con fecha atrasada; por defecto es hoy. **`solicitud_id`** (v1.8, §10.14): aprueba una solicitud `PENDIENTE` de Novedades: `fecha_inicio` y `dias_disfrute` salen de ella (si se envían y difieren → 409 `VACACION_SOLICITUD_DIFIERE`; `dias_dinero` sigue siendo libre), la propia solicitud no cuenta como solape y `solicitud{}` trae además `id`, `solicitado_por`, `solicitado_at` y `observacion` (`id: null` en una liquidación directa).

**`ajuste[base_mensual]` + `ajuste[motivo]` (v1.13, 2026-11-19; permiso `liquidaciones.ajustar_base`).** Base mensual manual del art. 192 para **re-liquidar al vuelo con otra base antes de confirmar**. El preview recalcula con ella `base.valor_dia`, todo `resultado.*` y las deducciones (incluido el tramo del FSP) y responde `base.metodo_base = "MANUAL"`, `base.fuente_base = "MANUAL"`, `base.bloquea_cobertura = false` y `bloqueantes[]` **sin** `SIN_DEVENGADO` ni `LIQUIDACION_COBERTURA_INCOMPLETA` (la base manual no depende de las nóminas; `cobertura_incompleta` se sigue informando). `base.base_mensual_sistema` conserva lo que el motor habría usado (igual a `base_mensual` sin ajuste; `0` cuando no hay devengado) y `base.salario_basico` sigue siendo el componente calculado; `resultado.ajuste_manual` trae `{base_mensual, motivo, base_mensual_sistema}`. **El `calculo_hash` no cambia** (el ajuste no es un insumo): el front puede recalcular cuantas veces quiera y confirma con el mismo hash enviando el mismo `ajuste` en el body de §10.5. `motivo` es opcional aquí (se puede teclear después de ver el recálculo) y obligatorio al confirmar (422 `AJUSTE_SIN_MOTIVO`). Advertencias informativas, nunca bloqueantes: `BASE_MANUAL_INFERIOR_SMLV` (la base manual queda por debajo del SMLV del año) y `BASE_MANUAL_DIFIERE_DEL_CALCULO` (más del 20 % de desviación frente a `base_mensual_sistema`; trae `desviacion_pct` con signo y `cobertura_pct`; no se emite si el sistema no tenía base). Sin el permiso, la petición que trae `ajuste[base_mensual]` responde 403 `PERMISSION_DENIED` con `permiso: "liquidaciones.ajustar_base"` **antes de validar**; la misma petición sin ajuste responde 200. Un `ajuste[base_mensual]` vacío no cuenta como ajuste (vuelve la base del sistema). Ejemplo D con `ajuste[base_mensual]=2100000`: `base.base_mensual: 2100000`, `base.base_mensual_sistema: 1900000`, `base.valor_dia: 70000`, `resultado.valor_disfrute: 1260000` (× 18), `resultado.deducciones: {salud: 50400, pension: 50400, fsp: 0, total: 100800}`, `resultado.valor_neto: 1159200`, `resultado.ajuste_manual: {base_mensual: 2100000, motivo: "…", base_mensual_sistema: 1900000}`; con `2500000` (+31,58 %) se añade `BASE_MANUAL_DIFIERE_DEL_CALCULO {base_mensual: 2500000, base_mensual_sistema: 1900000, desviacion_pct: 31.58, cobertura_pct: 96.11}` y con `1400000` además `BASE_MANUAL_INFERIOR_SMLV {base_mensual: 1400000, smlv: 1750905}`.

```json
{ "data": {
    "tipo": "VACACIONES", "origen": "SISTEMA", "estado": null,
    "empleado": { "…" },
    "fechas": { "fecha_liquidacion": "2026-09-15", "fecha_base": "2026-09-15", "fecha_corte": "2026-09-15" },
    "calendario": { "…§10.2…" },
    "solicitud": { "dias_disfrute": 15, "dias_dinero": 7.5, "id": null, "solicitado_por": null, "solicitado_at": null, "observacion": null },
    "saldo": { "dias_disponibles_exigibles_antes": 30, "dias_disponibles_antes": 40.08, "dias_causados_periodo_actual": 10.08,
               "dias_disponibles_exigibles_despues": 7.5, "dias_disponibles_despues": 17.58, "dias_dinero_max": 7.5,
               "usa_periodo_en_curso": false, "anticipadas_habilitadas": false,
               "fecha_vencimiento_antes": "2026-01-13", "estado_vencimiento_antes": "VENCIDA",
               "fecha_vencimiento_despues": "2027-01-13", "dias_para_vencimiento_despues": 120, "estado_vencimiento_despues": "CON_TIEMPO" },
    "periodos_afectados": [ { "periodo": 1, "inicio": "2024-01-14", "fin": "2025-01-13", "dias_generados": 15, "dias_disfrute": 15, "dias_dinero": 0, "saldo_restante": 0 },
                            { "periodo": 2, "inicio": "2025-01-14", "fin": "2026-01-13", "dias_generados": 15, "dias_disfrute": 0, "dias_dinero": 7.5, "saldo_restante": 7.5 } ],
    "base": { "…§10.3…" },
    "resultado": { "dias_disfrute": 15, "dias_calendario": 18, "dias_pago": 18, "valor_disfrute": 1050543, "dias_dinero": 7.5, "valor_dinero": 437726.25,
                   "valor_total": 1488269.25, "valor_dia": 58363.5,
                   "deducciones": { "salud": 0, "pension": 0, "fsp": 0, "total": 0 }, "valor_neto": 1488269.25,          // v1.11: en NOMINA no descuenta el comprobante
                   "formula_aplicada": "58.363,50 × 18 días calendario + 58.363,50 × 7,5 días en dinero", "ajuste_manual": null },
    "seguridad_social": { "ibc": 1050543, "salud_trabajador": 42021.72, "pension_trabajador": 42021.72, "fsp_trabajador": 0, "total_trabajador": 84043.44,
                          "tasas": { "salud": 4, "pension": 4, "fsp": 0, "fsp_codigo": null, "fuente": "default_4_4" },
                          "aplicadas": false, "nota": "…UGPP, Acuerdo 1035/2015… la nómina que paga cada tramo aplica las deducciones…" },
    "parametros": { "version_algoritmo": "vacaciones.v1", "…": "…snapshot como quedaría si se confirmara ahora…" },
    "fuentes": [ … ],
    "pago": { "modo_pago": "NOMINA" },
    "nomina": { "nominas_en_rango": [ … ], "nominas_cerradas": [], "borradores_a_reliquidar": [ { "nomina_id": 41, "nomina_empleado_id": 88, "…": "…" } ],
                "plan_pago": [ { "nomina_id": 41, "nomina_empleado_id": 88, "etiqueta": "Q1 oct", "periodo": { "fecha_inicio": "2026-10-01", "fecha_fin": "2026-10-15" },
                                 "estado_nomina": "BORRADOR", "estado_fila": "PENDIENTE", "fecha_desde": "2026-10-05", "fecha_hasta": "2026-10-15",
                                 "dias": 11, "valor_tramo": 641998.5, "paga_dinero": true, "valor_dinero": 437726.25 } ],
                "sin_nomina": { "dias": 7, "valor": 408544.5, "paga_dinero": false } },
    "advertencias": [ { "code": "VACACIONES_ACUMULACION_MAYOR_2_ANIOS", "…": "…" } ],
    "bloqueantes": [],
    "calculo_hash": "9f2c…(64 hex)"
} }
```

`plan_pago` y `sin_nomina` son `null` en `DIRECTO`. Con `fecha_inicio = 2026-10-16` y 14 hábiles (fin el sábado 31): `dias_calendario: 16`, `dias_pago: 15`, `valor_disfrute: 875452.5`, `formula_aplicada: "58.363,50 × 15 días remunerados (16 calendario, mes de 30 días)"`.

**Deducciones del comprobante (v1.11, `DIRECTO`).** El mismo ejemplo C con `modo_pago = DIRECTO` responde `resultado.deducciones: { "salud": 42021.72, "pension": 42021.72, "fsp": 0, "total": 84043.44 }`, `resultado.valor_neto: 1404225.81` (1.488.269,25 − 84.043,44: la compensación en dinero no cotiza) y `seguridad_social.aplicadas: true` con la nota "…este comprobante descuenta los aportes del trabajador… y paga el neto…". Las tasas son las de `nomina_concepto` del tenant por modalidad (`tasas.fuente = "nomina_concepto"`; sin conceptos, `"default_4_4"`) y el FSP aplica por tramo sobre la **base mensual** (> 4 SMLV ⇒ `FSP_1` 1 %, > 16 ⇒ `FSP_2`…, igual que la nómina) solo si el tenant tiene activo ese concepto; si corresponde y falta, viaja `VACACIONES_FSP_SIN_CONCEPTO {fsp_codigo, base_mensual, smlv}` y el comprobante descuenta solo salud y pensión (como haría la nómina). Ejemplo: FIJO a 8.000.000 con `FSP_1` activo ⇒ disfrute 4.800.000,06, deducciones 192.000 + 192.000 + 48.000, neto 4.368.000,06. El IBC se acota a 25 SMLV proporcionales a `dias_pago`, como en la nómina. Una liquidación solo en dinero no tiene IBC (`deducciones.total: 0`, `valor_neto = valor_total`).

**422 inmediato vs. `bloqueantes[]`.** Lo que es un error de la **solicitud** responde 422 ya en el preview: `EMPLEADO_NO_ELEGIBLE`, `VACACIONES_INICIO_NO_HABIL`, `VACACIONES_SALDO_INSUFICIENTE`, `VACACIONES_COMPENSACION_EXCEDE_MITAD`, `VACACIONES_FUERA_DE_CONTRATO`, `VACACIONES_DIAS_INVALIDOS`, `VACACION_MODO_PAGO_INVALIDO` (v1.10: `NOMINA` sin disfrute o de un solo día 31). Lo que depende del **estado** del sistema viaja en `bloqueantes[]` `{code, mensaje, forzable, …extra}` para que el front lo pinte antes del clic, y `confirmar` lo convierte en su propio código: `VACACIONES_SOLAPADAS` (409), `VACACION_EN_NOMINA_CERRADA` (409), `VACACIONES_CON_AUSENCIA_EN_RANGO` (422), `CALENDARIO_FESTIVOS_AUSENTE` (422), `LIQUIDACION_ADVERTENCIAS_BLOQUEANTES` (409, motor sin base: `SIN_DEVENGADO` / `SIN_DIAS_COMPUTADOS`, **no forzable**) y `LIQUIDACION_COBERTURA_INCOMPLETA` (409, **forzable** con `forzar` + `motivo_forzado`).

**`calculo_hash`** es la huella de los **insumos**, igual que en los períodos (§4.1): configuración, ficha del colaborador, contratos, ausencias, vacaciones previas, nóminas cerradas usadas por la base, nóminas en borrador, nóminas/vacaciones/ausencias que tocan el rango, hash de los festivos y la solicitud (fechas y días). No depende del resultado, así que los `ajuste` del confirmar no lo invalidan; **`modo_pago` tampoco entra** (es un atributo del pago, no del cálculo: el mismo preview firma igual en los dos modos). **v1.11:** las tasas del trabajador (`salud`, `pension`, `fsp`, `fsp_codigo`) **sí entran**, como configuración: cambiar un porcentaje en `nomina_concepto` entre el preview y el confirmar responde 409 `LIQUIDACION_DESACTUALIZADA`. Enviarlo siempre.

### 10.5 `POST liquidaciones/vacaciones` → 201

```json
{ "empleado_id": 7,
  "solicitud_id": null,                  // v1.8: id de una solicitud PENDIENTE de Novedades; con él fecha_inicio y dias_disfrute pueden omitirse
  "fecha_inicio": "2026-10-05",          // obligatoria si dias_disfrute > 0
  "dias_disfrute": 15,
  "dias_dinero": 7.5,                    // múltiplos de 0,5; exige acuerdo_escrito
  "acuerdo_escrito": true,               // CST 189: por escrito y a solicitud del trabajador
  "modo_pago": "NOMINA",                 // v1.10: DIRECTO (default) | NOMINA; también con solicitud_id
  "fecha_liquidacion": null,             // opcional, ≤ hoy
  "observacion": "Solicitud del trabajador del 1-sep",
  "calculo_hash": "9f2c…",
  "ajuste": { "base_mensual": 1900000, "motivo": "Nóminas de 2025 en el sistema anterior" },   // opcional; deja metodo_base = MANUAL. v1.13: exige liquidaciones.ajustar_base (403) y base_mensual > 0; el preview (§10.4) acepta el mismo ajuste para ver el recálculo antes
  "forzar": false, "motivo_forzado": null }
```

Respuesta `{ message, data: <§10.8>, advertencias[] }`. **v1.13:** el mismo `ajuste` que se envió al preview se envía aquí con el `calculo_hash` de ese preview (el ajuste no entra al hash, así que también vale el hash de un preview sin ajuste); `ajuste_manual` persiste `{base_mensual, motivo, base_mensual_sistema}` y `base_snapshot` lleva `base_mensual_sistema` junto a `salario_basico` (el componente calculado), de modo que el comprobante y la auditoría `LIQUIDAR_VACACIONES` (`ajuste`) muestran "sistema → manual". Orden de las guardas: motivo del ajuste → motivo del forzado → **bloqueo del colaborador** (`lockForUpdate`) → (v1.8) **bloqueo de la solicitud** y re-verificación de que sigue `PENDIENTE` (409 `VACACION_SOLICITUD_NO_PENDIENTE`) → recálculo del preview (v1.10: 422 `VACACION_MODO_PAGO_INVALIDO` si `NOMINA` sin disfrute o de un solo día 31) → `hash_equals` → acuerdo escrito → solape → nómina cerrada → ausencia → calendario → bloqueantes del motor → cobertura. **v1.10:** se persisten `modo_pago` y `dias_pago`; con `modo_pago = NOMINA` la fila nace `APROBADA` con `total_pagado = 0` y cada cierre de nómina que pague un tramo lo acumula (§10.15). **v1.11:** se persisten `deduccion_salud`, `deduccion_pension` y `deduccion_fsp` (0 en `NOMINA`); la respuesta y la auditoría traen `deducciones` y `valor_neto`. La reversión de la fila LIQUIDADO de una nómina BORRADOR (D10) bloquea ahora la fila de `nominas` y responde 409 `VACACION_EN_NOMINA_CERRADA` si el cierre ganó la carrera. Con `solicitud_id` la fila `PENDIENTE` se **promueve en sitio** (UPDATE: mismo `id`, conserva `solicitado_por`, `solicitado_at` y la carta; `observacion` del body manda si viene) y la respuesta es 201 con el mismo id, `message` "Solicitud de vacaciones aprobada y liquidada" y auditoría `LIQUIDAR_VACACIONES` con `datos_anteriores {estado: PENDIENTE, solicitud_id}`. Al confirmar se persisten la fila `APROBADA` con `periodos_afectados`, `calendario_snapshot`, `base_snapshot` (base + fuentes + seguridad social + saldo), `parametros_snapshot`, `advertencias`, `ajuste_manual` y `calculo_hash`, y se refresca `vacacion_acumulado`. Si alguna nómina **BORRADOR** del rango tenía la fila del colaborador ya `LIQUIDADO`, vuelve a `PENDIENTE` y los totales de esa nómina se recalculan: el cierre exigirá re-liquidarla (advertencia `NOMINA_BORRADOR_REQUIERE_RELIQUIDAR`). Auditoría `LIQUIDAR_VACACIONES`.

### 10.6 `POST liquidaciones/vacaciones/historico` → 201 — permiso `liquidaciones.editar`

Vacaciones disfrutadas **antes** de poner el módulo en marcha (registro del CST art. 187-3). Sin ellas, los saldos de los colaboradores antiguos salen inflados y "Turnos pendientes" marca vencimientos falsos: conviene cargarlas antes de usar la pestaña.

```json
{ "empleado_id": 7, "fecha_inicio": "2025-02-03", "fecha_fin": "2025-02-20",
  "dias_habiles": 15, "dias_dinero": 0, "valor_pagado": 780000,   // opcional (v1.6)
  "fecha_pago": "2025-01-31", "observacion": "Cargado desde el archivo físico" }
```

Nace `origen = HISTORICO`, `estado = PAGADA`, sin base salarial (`base_mensual = 0`, `metodo_base = null`), con `fecha_liquidacion = fecha_inicio`.

**Valor pagado (v1.6).** `valor_pagado` es opcional: lo que el empleador pagó por esa vacación, disfrute y días en dinero en una sola cifra. Se guarda en `valor_total` y en `pago.total_pagado`. Sin `dias_dinero` todo va a `valor_disfrute`; con `dias_dinero` el backend lo reparte **por días al mismo valor día** (`valor_dia = valor_pagado ÷ (dias_calendario + dias_dinero)`, `valor_dinero = valor_dia × dias_dinero`, `valor_disfrute` = el resto) y lo dice en `formula_aplicada`. Sin `valor_pagado` los cinco valores quedan en 0 y `formula_aplicada` en `null`, como antes. **Es informativo:** sale en el listado, en los totales y en el comprobante, y no entra al saldo de días, a la base de cesantías o prima, a la nómina ni a la liquidación final. Negativo o mayor que 999.999.999,99 → 422 `errors.valor_pagado`.

Consume saldo por FIFO igual que una del sistema y queda sujeta al mismo EXCLUDE (409 `VACACIONES_SOLAPADAS`). **No puede cruzar ninguna nómina del colaborador** ya existente en el sistema (422 `VACACIONES_HISTORICO_EN_NOMINA`): esos días ya los trató la nómina, así que ese caso es una liquidación del sistema, no un histórico. Exige disfrute (`dias_habiles ≥ 1`): no hay histórico solo en dinero. La nómina **no** lo neutraliza (esos días no tienen nómina en el módulo) pero sí cuenta sus fechas como novedad. Auditoría `REGISTRAR_VACACIONES_HISTORICO` (incluye `valor_pagado`).

#### 10.6.1 Guía para la pantalla de carga del histórico (módulo temporal de puesta en marcha)

**Por qué existe.** El sistema causa vacaciones desde la fecha de inicio del contrato. Un colaborador que ingresó en 2021 y ya disfrutó cuatro vacaciones antes de que existiera el módulo aparece hoy en "Turnos pendientes" con 75 días y estado VENCIDA, porque el sistema no sabe de esas cuatro. Esta pantalla sirve para registrarlas una vez, al arrancar. No requiere endpoints nuevos: usa §10.1, §10.3, §10.6 y §10.10.

**Flujo sugerido (una pantalla, dos paneles).**

1. **Panel izquierdo — lista.** `GET liquidaciones/vacaciones/pendientes?q=` ordenado como viene (vencimiento ascendente). Mostrar `empleado.nombre_completo`, `empleado.documento`, `empleado.fecha_ingreso`, `dias_disponibles_exigibles` y `estado_vencimiento`. Los que tienen saldo alto y estado VENCIDA son los candidatos a cargar.
2. **Panel derecho — colaborador seleccionado.** `GET liquidaciones/vacaciones/colaboradores/{empleado}`. Pintar `causacion.periodos[]` como una tabla `Período · Inicio · Fin · Generados · Disfrutados · Compensados · Saldo`: le dice al usuario **qué períodos le faltan por cubrir** y contra cuál se va a imputar cada registro (FIFO: el más antiguo con saldo). Debajo, `vacaciones[]` filtrado por `origen = HISTORICO` como "Ya cargado".
3. **Formulario "Agregar histórico"** con estos campos y validaciones (las mismas del backend, para no llegar al 422):

| Campo | Tipo | Regla | Nota de UI |
|---|---|---|---|
| `empleado_id` | fijo | del colaborador seleccionado | oculto |
| `fecha_inicio` | date | obligatoria | primer día del disfrute real |
| `fecha_fin` | date | obligatoria, `≥ fecha_inicio` | último día del disfrute (calendario) |
| `dias_habiles` | entero | obligatorio, 1..120 y **≤ días calendario del rango** | default 15; el backend rechaza si supera `fecha_fin − fecha_inicio + 1` |
| `dias_dinero` | decimal | opcional, 0..30, múltiplos de 0,5 | solo si en ese momento se compensó parte en dinero |
| `valor_pagado` | decimal | opcional, 0..999.999.999,99 | "Valor pagado por esta vacación (disfrute y días en dinero)". Texto de ayuda: "Es informativo; no cambia ningún cálculo" |
| `fecha_pago` | date | opcional, `≤ hoy` | dato del registro legal, no calcula nada |
| `observacion` | texto | opcional, ≤ 2000 | sugerir "Cargado desde archivo físico, período AAAA" |

   Un botón "Guardar y agregar otro" que mantenga el colaborador y limpie fechas hace la carga en serie mucho más rápida.

4. **Al guardar** (`POST liquidaciones/vacaciones/historico` → 201): refrescar el panel derecho (§10.3) para que la tabla de períodos muestre el saldo nuevo, y la fila del panel izquierdo (§10.1). Mostrar `advertencias[]` de la respuesta si viene alguna.

**Respuesta 201.**

```json
{ "message": "Vacaciones históricas registradas",
  "data": { "id": 41, "numero_comprobante": "VAC-41", "origen": "HISTORICO", "estado": "PAGADA",
            "empleado": { "id": 12, "nombre_completo": "Rodrigo Contreras Jaimes", "documento": "1007571423", "…": "…" },
            "fecha_liquidacion": "2022-03-07", "fecha_inicio": "2022-03-07", "fecha_fin": "2022-03-24",
            "dias_habiles": 15, "dias_calendario": 18, "dias_dinero": 0,
            "base_mensual": 0, "valor_dia": 43333.33, "valor_disfrute": 780000, "valor_dinero": 0, "valor_total": 780000,
            "formula_aplicada": "Valor pagado 780.000 reportado por el empleador",
            "pago": { "estado": "PAGADA", "fecha_pago": "2022-03-04", "total_pagado": 780000, "…": "…" }, "…": "…" },
  "advertencias": [] }
```

Sin `valor_pagado` en el body, `valor_dia`, `valor_disfrute`, `valor_dinero`, `valor_total` y `pago.total_pagado` vienen en 0 y `formula_aplicada` en `null`.

**Errores que la pantalla debe manejar.**

| HTTP · `code` | Cuándo | Qué mostrar |
|---|---|---|
| 422 (validación) | Fecha fin anterior, `dias_habiles` fuera de 1..120, `valor_pagado` negativo o por encima del tope, `fecha_pago` futura | `errors.{campo}` bajo el campo |
| 422 `VACACIONES_DIAS_INVALIDOS` | `dias_habiles` mayor que los días calendario del rango, o `dias_dinero` no múltiplo de 0,5 | El `message` del backend; trae `dias_habiles` y `dias_calendario` en `detalle` |
| 422 `VACACIONES_HISTORICO_EN_NOMINA` | El rango cae dentro de una nómina que ya existe en el sistema | "Ese rango ya lo liquidó una nómina del sistema (…): mueva las fechas a antes de la primera nómina cargada." Pintar `detalle.nominas[]` |
| 409 `VACACIONES_SOLAPADAS` | Cruza otra vacación no cancelada del colaborador | "Ya hay una vacación registrada en esas fechas." Pintar `detalle.vacaciones[]` |
| 404 `EMPLEADO_NO_ENCONTRADO` | El id no es del tenant | genérico |
| ⚠ `VACACIONES_CONSUMO_SIN_SALDO` (en `advertencias[]`, no es error) | Se registraron más días de los que el colaborador tenía causados | Aviso amarillo: "Este registro supera lo causado; revise los datos." El saldo no baja de cero |

**Corregir un error de digitación.** `POST liquidaciones/vacaciones/{vacacion}/anular` con `{ "motivo": "…" }`. Un `HISTORICO` se anula directamente desde `PAGADA` (no hubo pago que revertir) y el saldo vuelve a estar disponible. No hay edición: anular y volver a crear.

**Reglas de negocio que el usuario debe conocer (texto de ayuda en la pantalla).**

- Cargar el histórico **antes** de liquidar vacaciones nuevas. Si se liquida primero una vacación de 2026, el sistema la imputa al período más antiguo y muestra saldos y `dias_dinero_max` inflados.
- Un registro por cada vacación disfrutada. Si un colaborador tomó 15 días en 2022, 2023, 2024 y 2025, son cuatro registros.
- Si solo se conoce el año, usar una fecha razonable dentro de ese año y decirlo en `observacion`. Lo que importa es que sea anterior a la primera nómina del sistema y que el orden entre históricos del mismo colaborador sea el correcto.
- Quien nunca salió a vacaciones **no se toca**: su saldo vencido es real y el módulo lo muestra a propósito.
- Para cargar muchas de una vez está el **cargue masivo desde Excel o CSV** (§14, PR-L13; permiso `liquidaciones.importar` desde v1.12): un archivo por año de inicio del disfrute, una fila por vacación, con validación previa, simulación del saldo y todo o nada. Este `POST` sigue siendo la vía para los casos puntuales.

**Permiso:** `liquidaciones.editar` (no es un cargue masivo: una vacación por petición; el permiso `liquidaciones.importar` de v1.12 no lo cubre ni hace falta). La pantalla puede ocultarse cuando la puesta en marcha termine; el endpoint sigue disponible para casos puntuales.

### 10.7 `GET liquidaciones/vacaciones?q=&desde=&hasta=&estado=&origen=&modo_pago=&empleado_id=&interrumpida=&reintegro_pendiente=&page=&per_page=`

Histórico paginado, ordenado por `fecha_liquidacion` descendente. `q` busca en el nombre y el documento congelados en la fila; `desde` / `hasta` comparan contra `COALESCE(fecha_inicio, fecha_liquidacion)` y `COALESCE(fecha_fin, fecha_liquidacion)`, así que una liquidación solo en dinero (sin rango) también entra por su fecha de liquidación. **v1.10:** filtro `modo_pago` (`DIRECTO` | `NOMINA`). **v1.14:** `interrumpida=1` solo las de disfrute interrumpido (`0` = las no interrumpidas), `reintegro_pendiente=1` solo las que tienen dinero pagado de más sin descontar ni condonar; `meta.totales` suma `interrumpidas`, `reintegros_pendientes` y `reintegros_pendientes_valor` (Σ `interrupcion.reintegro.neto` de las pendientes) sobre el mismo filtro.

```json
{ "data": [ <§10.8> ],
  "meta": { "current_page": 1, "last_page": 1, "per_page": 15, "total": 3,
            "totales": { "registros": 3, "total_pagado": 1488269.25, "valor_total": 2780087.25,
                         "dias_disfrute": 30, "dias_dinero": 7.5,
                         "pendientes_pago": 1, "pendientes_pago_nomina": 0, "pagadas": 1, "canceladas": 1, "solicitudes_pendientes": 0,
                         "interrumpidas": 0, "reintegros_pendientes": 0, "reintegros_pendientes_valor": 0 } } }
```

**v1.8:** sin `estado`, las solicitudes `PENDIENTE` (§10.14) **no se listan ni suman** (nada se liquidó); se cuentan aparte en `meta.totales.solicitudes_pendientes` sobre el mismo filtro. Con `estado=PENDIENTE` se listan. `meta.totales` se calcula sobre **todo el filtro**, no sobre la página. Las `CANCELADA` no suman en `valor_total`, `dias_disfrute` ni `dias_dinero`. **v1.10:** `total_pagado` suma lo pagado de **toda vacación no cancelada** (una `NOMINA` APROBADA ya puede tener pagos parciales acumulados por el cierre; para `DIRECTO` e `HISTORICO` es el mismo número de antes), y `pendientes_pago_nomina` cuenta, de las `pendientes_pago`, las `NOMINA` que todavía esperan una nómina o el pago del saldo. Cada fila `NOMINA` cuyo disfrute ya terminó con saldo lleva la advertencia `VACACIONES_PAGO_EN_NOMINA_PENDIENTE` en `advertencias[]`. Desde v1.6 las `HISTORICO` con `valor_pagado` suman en `valor_total` y `total_pagado` como cualquier otra: para ver solo lo liquidado por el sistema, filtrar `origen=SISTEMA`.

### 10.8 `GET liquidaciones/vacaciones/{vacacion}`

**`numero_comprobante` (v1.15, 2026-12-19).** `VAC-{n}`: `n` es el **consecutivo de la empresa** (`vacaciones.consecutivo`), no el `id` de la fila. Lo recibe toda fila de `vacaciones` al crearse —solicitud desde Novedades, liquidación, registro histórico o compensación al retiro— y lo conserva: la solicitud que se liquida sigue con su número, y una vacación anulada o una solicitud rechazada no lo liberan. Dos empresas tienen cada una su `VAC-1`; el número **no identifica** la vacación en la API: las rutas, `vacacion_id` y `solicitud_id` siguen usando `id`. El mismo número sale en el nombre del PDF, en `detalle_vacaciones[]` y el dominical de la nómina, en las fuentes de prima y cesantías, en el reporte de liquidaciones y en los avisos. Contador: `consecutivos_comprobante (tenant_id, serie = VAC, ultimo)`, incrementado por `ConsecutivoComprobanteService` con un upsert atómico. La migración renumeró las existentes por empresa en orden de `id` y reescribió las copias guardadas (`nomina_empleado.detalle_vacaciones`, `liquidacion_periodo_empleado_fuentes.detalle`, `nomina_empleado_descanso.observacion`); la auditoría y los textos de advertencias ya guardados conservan el número anterior.

```json
{ "data": {
    "id": 1, "numero_comprobante": "VAC-1", "origen": "SISTEMA", "estado": "APROBADA",
    "empleado": { "id": 7, "nombre_completo": "Carlos Martínez", "documento": "1012345678", "cargo": "…", "modalidad_pago": "FIJO" },
    "fecha_liquidacion": "2026-09-15", "fecha_base": "2026-09-15",
    "fecha_inicio": "2026-10-05", "fecha_fin": "2026-10-22", "dias_habiles": 15, "dias_calendario": 18, "dias_pago": 18,
    "modo_pago": "NOMINA",
    "dias_dinero": 7.5, "acuerdo_escrito": true,
    "base_mensual": 1750905, "valor_dia": 58363.5, "valor_disfrute": 1050543, "valor_dinero": 437726.25, "valor_total": 1488269.25,
    "metodo_base": "ULTIMO_SALARIO", "fuente_base": "NOMINAS", "cobertura_nominas_pct": 96.11,
    "formula_aplicada": "58.363,50 × 18 días calendario + 58.363,50 × 7,5 días en dinero",
    "periodos_afectados": [ … ], "calendario": { "…", "dias_pago": 18 }, "ajuste_manual": null,
    "contrato_id": 15, "nomina_id": null, "observacion": "…",
    "liquidado_por": 1, "liquidado_at": "2026-09-15T10:00:00-05:00",
    "pago": { "estado": "APROBADA", "modo_pago": "NOMINA", "fecha_pago": null, "metodo_pago": null, "referencia_pago": null, "observacion": null,
              "total_pagado": 1079724.75, "pendiente": 408544.5,
              "nominas": [ { "nomina_id": 41, "nomina_empleado_id": 88, "etiqueta": "Q1 oct", "periodo": { "fecha_inicio": "2026-10-01", "fecha_fin": "2026-10-15" },
                             "fecha_desde": "2026-10-05", "fecha_hasta": "2026-10-15", "dias": 11, "valor_disfrute": 641998.5,
                             "dias_dinero": 7.5, "valor_dinero": 437726.25, "total": 1079724.75, "cerrada_at": "2026-10-16T09:00:00-05:00" } ],
              "pagado_por": null, "pagado_at": null },
    "anulacion": null,
    "interrumpida": false, "interrupcion": null,                                   // v1.14, §10.16
    "es_solicitud": false,
    "solicitud": null,
    "advertencias_count": 1, "advertencias": [ … ], "calculo_hash": "9f2c…", "created_at": "…"
} }
```

**v1.14 — `interrupcion`** (solo cuando `interrumpida = true`): `{ fecha_reintegro, motivo, autorizacion_descuento, interrumpida_por, interrumpida_at, dias_devueltos, dias_calendario_devueltos, dias_pago_devueltos, fechas_devueltas{desde, hasta}, original{fecha_inicio, fecha_fin, dias_habiles, dias_calendario, dias_pago, valor_dia, valor_disfrute, dias_dinero, valor_dinero, valor_total, deducciones{}, valor_neto, estado, total_pagado, neto_pagado, formula_aplicada}, reintegro{estado, bruto, deducciones, neto, autorizacion_descuento, nomina_empleado_id, motivo, marcado_por, marcado_at} }`. Los campos de primer nivel de la vacación (`fecha_fin`, `dias_*`, `valor_*`, `deducciones`, `valor_neto`, `pago.total_pagado`, `calendario`, `periodos_afectados`, `formula_aplicada`) ya son los **nuevos**; `calendario.original` conserva el calendario inicial. Mientras `reintegro.estado = PENDIENTE` la fila lleva la advertencia derivada `VACACION_REINTEGRO_PENDIENTE` (A.1.1).

`nomina_id` lo fija el **cierre** de la nómina que contiene `fecha_fin` (informativo; con pago directo el cierre no paga nada). **v1.10:** `modo_pago` y `dias_pago` (`null` en las liquidadas antes de v1.10 y en las solo en dinero). **v1.11:** `deducciones {salud, pension, fsp, total}` y `valor_neto` (lo que el comprobante `DIRECTO` descontó y lo que se gira; 0 y `= valor_total` en `NOMINA`, históricos y filas anteriores) y `pago.neto_pagado` (= `valor_neto` en una `PAGADA` por el módulo; `null` en `NOMINA` y mientras no esté pagada). `valor_total` y `pago.total_pagado` siguen siendo el bruto. `pago.total_pagado` es `null` mientras no esté `PAGADA` **salvo en `modo_pago = NOMINA`**, donde es numérico desde el inicio (0, luego la suma de lo que pagaron las nóminas CERRADAS); `pago.pendiente` (= `valor_total − total_pagado`) y `pago.nominas[]` (una entrada por nómina CERRADA que pagó un tramo, con el disfrute y, en la del inicio, la compensación) viajan **solo** en `NOMINA` (`null` en `DIRECTO`). Cuando una nómina completa el pago: `estado = PAGADA`, `pago.metodo_pago = "NOMINA"`, `pago.referencia_pago = "NOM-{id}"` de la que completó (puede no ser la de `fecha_fin`: Q2 puede cerrarse antes que Q1), `pago.fecha_pago` = día del cierre y `pago.observacion` = "Pagada en nómina: NOM-41 (11 días + 7,5 en dinero), NOM-42 (7 días)". 404 `VACACION_NO_ENCONTRADA` si no es del tenant del header. **v1.8:** `es_solicitud` = sigue `PENDIENTE`; `solicitud` viaja mientras la fila tenga rastro de haber nacido como solicitud (también tras aprobarla o rechazarla): `{ solicitado_por, solicitado_at, rechazada, documento{id, nombre_archivo, mime_type, archivo_tamano, previsualizable, enlaces{descargar, visualizar, expediente}}|null }`; `rechazada` = `CANCELADA` sin `liquidado_at`.

### 10.9 `POST liquidaciones/vacaciones/{vacacion}/pago` · `DELETE …/pago`

```json
{ "fecha_pago": "2026-09-30", "metodo_pago": "TRANSFERENCIA", "referencia_pago": "TRX-8841", "observacion": "Pago junto con la quincena" }
```

Deja la vacación en `PAGADA` con `total_pagado = valor_total` (**sin pagos parciales**, como en los períodos) y registra quién y cuándo. **v1.11:** `total_pagado` es el **bruto**; lo que se gira al trabajador es `pago.neto_pagado` = `valor_neto` (bruto menos las deducciones que el comprobante `DIRECTO` congeló al liquidar: en el ejemplo B, 1.050.543 pagado, 966.499,56 girado). La auditoría lleva `neto_pagado` y `deducciones`; `message` no cambia. Solo desde `APROBADA`: una `PAGADA` responde 409 `LIQUIDACION_PAGO_YA_REGISTRADO` y una `CANCELADA` 409 `VACACION_ESTADO_INVALIDO`. Si `fecha_pago` es posterior al inicio del disfrute viaja la advertencia `VACACIONES_PAGO_POSTERIOR_AL_INICIO` (informativa: el art. 192 pide pagar antes de salir). **Sin fondo y sin mora**: las vacaciones se pagan a la persona y no tienen fecha límite legal propia. `DELETE …/pago` devuelve la vacación a `APROBADA` con `total_pagado = 0` (409 `LIQUIDACION_PAGO_NO_REGISTRADO` si no había pago). Auditoría `REGISTRAR_PAGO_VACACIONES` / `ANULAR_PAGO_VACACIONES`.

**v1.10 — vacación `modo_pago = NOMINA` (salida de emergencia):** `POST …/pago` paga el **saldo** que las nóminas no pagaron (nómina nunca creada, colaborador no agregado, cierre que no llega): `total_pagado` pasa a `valor_total`, `metodo_pago` es el del giro (`NOMINA` no se acepta: 422), `observacion_pago` deja constancia ("Saldo pagado manualmente: 408.544,50 de 1.050.543; pagado en nómina: NOM-41 (11 días)…") y viaja la advertencia `VACACIONES_PAGO_MANUAL_DEL_SALDO {pagado_en_nomina, saldo, nominas[]}`; `message` = "Saldo pagado: la vacación queda PAGADA". Como una `PAGADA` ya no tiene tramos que pagar, la fila `LIQUIDADO` de una nómina BORRADOR del rango vuelve a `PENDIENTE` (si no, pagaría el tramo otra vez; el cierre lo detectaría igual con `VACACIONES_DESACTUALIZADAS_EN_NOMINA`). `VACACIONES_PAGO_POSTERIOR_AL_INICIO` no se emite en este modo (el pago es posterior por definición). `DELETE …/pago` solo anula un giro manual: si el pago lo completó una nómina (`metodo_pago = NOMINA`) → 409 `VACACION_PAGO_POR_NOMINA`; al anular el saldo manual la vacación vuelve a `APROBADA` con `total_pagado = Σ nóminas CERRADAS` y los borradores del rango se revierten otra vez. Auditoría con `modo_pago`, `pagado_en_nomina` y `saldo`.

### 10.10 `POST liquidaciones/vacaciones/{vacacion}/anular` — `{ "motivo": "…" }`

Deja la vacación en `CANCELADA` con motivo, quién y cuándo; el saldo del colaborador vuelve a estar disponible y el acumulado se re-deriva de las filas no canceladas (no hay nada que "revertir"). Guardas: `CANCELADA` → 409 `VACACION_ESTADO_INVALIDO`; **v1.10:** `NOMINA` con tramos ya pagados por una nómina (`total_pagado > 0`, esté `APROBADA` o `PAGADA` por nómina) → 409 `VACACION_EN_NOMINA_CERRADA` con `nominas[]`, `total_pagado` y `valor_total` (una `PAGADA` por saldo manual cae en la guarda siguiente: anular ese pago y entonces aplica esta); `PAGADA` del sistema → 409 `VACACION_PAGADA` (anular el pago primero); días dentro de una nómina **CERRADA** → 409 `VACACION_EN_NOMINA_CERRADA` con `nominas[]`, porque esa nómina ya neutralizó esos días y es inmutable. Igual que al confirmar, una nómina BORRADOR con la fila ya `LIQUIDADO` vuelve a `PENDIENTE` (con lock de la nómina desde v1.10). Auditoría `ANULAR_VACACIONES`. **v1.8:** desde `PENDIENTE` es el **rechazo de la solicitud** (§10.14): sin guardas de nómina (nunca neutralizó nada), queda `CANCELADA` con `liquidado_at` nulo (`solicitud.rechazada = true`, RECHAZADA en Novedades), `message` "Solicitud de vacaciones rechazada" y auditoría `RECHAZAR_SOLICITUD_VACACIONES`.

### 10.11 `GET liquidaciones/vacaciones/{vacacion}/comprobante[/pdf]`

Comprobante legal de la liquidación. **Nunca recalcula**: lee solo lo persistido al confirmar, así que si después cambian el salario, las nóminas o la configuración, sigue diciendo lo que se liquidó. El mismo array alimenta la vista Blade, pero **el PDF imprime un subconjunto para el colaborador** (2026-09-28): calendario, saldo de días, base salarial, liquidación, pago y firmas; sin método de liquidación, fuentes, advertencias, parámetros, fórmula, seguridad social estimada ni mención al histórico (título "Liquidación de vacaciones" para todo origen y guiones donde no hay valor). Existe para **todo origen y estado** (una `CANCELADA` conserva sus valores con la marca ANULADA y el bloque `anulacion`; un `HISTORICO` sale en el JSON como "Registro histórico de vacaciones" con `base`, `saldo` y `seguridad_social` en `null`). Los valores de un `HISTORICO` (v1.6) son el `valor_pagado` reportado al registrarlo, repartido por días: `resultado.valor_total = pago.total_pagado`, `resultado.formula_aplicada` lo explica y `metodo_liquidacion.texto` dice que el valor lo reportó el empleador y es informativo; el PDF los imprime. Sin `valor_pagado` van en cero y el PDF imprime guiones.

```json
{ "data": {
    "tipo": "VACACIONES", "titulo": "Liquidación de vacaciones", "finca": "Puerto Arturo", "nit": "900123456-7", "documento_tipo": "NIT",
    "id": 1, "numero_comprobante": "VAC-1", "estado": "APROBADA", "origen": "SISTEMA",
    "empleado": { "id": 7, "nombre_completo": "…", "documento": "…", "cargo": "…", "modalidad_pago": "FIJO", "salario_contractual": 1750905, "fecha_ingreso": "2024-01-14" },
    "fechas": { "fecha_liquidacion": "2026-09-15", "fecha_liquidacion_humana": "15 de septiembre de 2026", "fecha_base": "2026-09-15",
                "liquidado_por": "Admin", "liquidado_at": "2026-09-15T10:00:00-05:00" },
    "calendario": { "…§10.2 sin festivos_hash…" },
    "solicitud": { "dias_disfrute": 15, "dias_dinero": 7.5 },
    "saldo": { "…§10.4…" }, "periodos_afectados": [ … ], "base": { "…§10.3…" },
    "resultado": { "…§10.4…", "deducciones": { "salud": 42021.72, "pension": 42021.72, "fsp": 0, "total": 84043.44 }, "valor_neto": 1404225.81, "acuerdo_escrito": true },
    "seguridad_social": { "ibc": 1050543, "salud_trabajador": 42021.72, "pension_trabajador": 42021.72, "fsp_trabajador": 0, "total_trabajador": 84043.44,
                          "tasas": { "salud": 4, "pension": 4, "fsp": 0, "fsp_codigo": null, "fuente": "default_4_4" }, "aplicadas": true, "nota": "…paga el neto…" },
    "metodo_liquidacion": { "texto": "15 días hábiles de vacaciones por cada año de servicio … (CST art. 186); el sábado es hábil … Se pagan los días calendario del disfrute (CST art. 192) …",
                            "normas": [ "CST art. 186", "CST art. 187", "CST art. 189 (Ley 1429/2010 art. 20)", "CST art. 190", "CST art. 192", "CST art. 53", "Ley 51/1983", "UGPP Acuerdo 1035/2015" ],
                            "parametros": { "…parametros_snapshot congelado…" } },
    "fuentes": [ … ], "advertencias": [ … ], "observacion": "…",
    "pago": { "estado": "APROBADA", "modo_pago": "DIRECTO", "fecha_pago": null, "metodo_pago": null, "referencia_pago": null, "total_pagado": null, "neto_pagado": null, "pendiente": null, "nominas": null, "pagado_por": null, "pagado_at": null, "observacion": null },
    "anulacion": null,
    "nomina": { "nomina_id": null, "nota": "La nómina no paga estos días: los descuenta del salario del FIJO, no los cuenta como faltas y suspende el descanso dominical y el auxilio de transporte mientras duran." }
} }
```

**v1.10:** `resultado.dias_pago`; `pago.modo_pago`, y en `NOMINA` `pago.total_pagado` numérico, `pago.pendiente` y `pago.nominas[]` como en §10.8; `nomina.nota` por modo (`NOMINA`: "Se paga en la nómina que cubre cada tramo del disfrute, en la fecha ordinaria de pago de esa nómina (CST art. 134; Concepto Mintrabajo 69463/2023), con las deducciones de salud y pensión de esa nómina; la compensación en dinero va en la nómina del inicio…"); `seguridad_social.nota` por modo (`aplicadas` sigue `false` al liquidar: todavía ninguna nómina las aplicó) y `metodo_liquidacion.texto` añade la frase "Forma de pago: en nómina…" / "Forma de pago: directo desde el módulo…". El **PDF** imprime el bloque "Pago" también en una `APROBADA` de `NOMINA` ("Forma de pago: En nómina", una línea por nómina que pagó, "Pagado hasta hoy" y "Pendiente"), muestra "Días remunerados (mes comercial de 30 días)" junto a los calendario cuando difieren (D1) y, en una `PAGADA` por nómina, "Fecha de pago (cierre de la última nómina)". El preview trae `nomina.plan_pago` y `nomina.sin_nomina` (§10.4).

**v1.11:** `resultado.deducciones`, `resultado.valor_neto` y `pago.neto_pagado` (§10.8); `seguridad_social` del snapshot con `aplicadas: true`, `tasas`, `fsp_trabajador` y `total_trabajador` en una `DIRECTO` liquidada desde v1.11 (las anteriores conservan su bloque de cuatro claves con `aplicadas: false`); `metodo_liquidacion.texto` dice "…con las deducciones de salud y pensión del trabajador sobre el disfrute a las tasas de la nómina (Ley 100/1993 art. 22)… el comprobante descuenta los aportes del trabajador… y paga el neto…" (o "paga el valor bruto" en las anteriores). El **PDF**, cuando `deducciones.total > 0`, muestra "Neto a pagar" en el encabezado (con el devengado y las deducciones en gris), la tabla "TOTAL DEVENGADO" → "Salud del trabajador (4 %)" → "Pensión del trabajador (4 %)" → "Fondo de Solidaridad Pensional (1 %)" si aplica → "NETO A PAGAR", y en el bloque "Pago" "Devengado pagado", "Deducciones del trabajador" y "Neto girado". Sin deducciones el PDF es el de siempre ("TOTAL A PAGAR").

El PDF (`application/pdf`, `Content-Disposition: attachment`, ruta nombrada `liquidaciones.vacaciones.comprobante.descarga`) se llama `vacaciones_{documento}_{fecha_inicio}.pdf`, o `vacaciones_{documento}_{fecha_liquidacion}.pdf` cuando la liquidación es solo en dinero y no tiene rango. Secciones: encabezado con finca, NIT, comprobante y estado; colaborador y fechas; calendario del disfrute con los días no hábiles; períodos de causación afectados y saldo antes/después; base con componentes y exclusiones del art. 192; tabla concepto/días/valor día/valor con la fila "Compensación en dinero (CST art. 189)"; seguridad social informativa; método de liquidación con normas y parámetros congelados; fuentes; observaciones; nota de nómina; pago; y firmas del empleador y el colaborador, con la leyenda del acuerdo escrito cuando hubo compensación. `metodo_liquidacion.parametros` es `null` en un `HISTORICO`.

El **preview** (§10.4) es el mismo contrato sin `numero_comprobante`, sin `estado` y con el bloque `pago` vacío: el paso previo a confirmar puede pintar exactamente la misma vista que el comprobante final.

### 10.12 Efecto en la nómina y en las demás prestaciones

Con `modo_pago = DIRECTO` las vacaciones se **pagan aquí** y la nómina del período solo las neutraliza; no hay devengado nuevo en ninguna nómina. Con `modo_pago = NOMINA` (v1.10) todo lo de esta tabla sigue igual **y además** cada nómina paga su tramo (§10.15; [API_NOMINA.md §9.10](API_NOMINA.md)).

| Dónde | Qué pasa |
|---|---|
| **Vacación `DIRECTO` (v1.11)** | El comprobante descuenta salud, pensión y FSP del trabajador sobre el disfrute y paga `valor_neto`; la nómina del período **no** vuelve a descontar nada por esos días (solo neutraliza) ni los suma a su IBC: el IBC de esos días y el aporte retenido quedan en el comprobante (`seguridad_social.ibc`, `resultado.deducciones`) y se reportan en la PILA del mes con la novedad VAC junto a la nómina. El neto del mes para el trabajador es el mismo que en `NOMINA`. |
| **Vacación `NOMINA` (v1.10)** | La nómina que cubre cada tramo suma `total_vacaciones = valor_dia × días comerciales del tramo` al devengado (salario: entra al IBC y los días pagados vuelven al piso del SMLV), paga la compensación en dinero en la que contiene `fecha_inicio` (`total_vacaciones_compensadas`, fuera del IBC, en el neto) y el **cierre** acumula `total_pagado`; la que completa el total deja la vacación `PAGADA` (`metodo_pago = NOMINA`, `referencia_pago = NOM-{id}`). Una `PAGADA` por saldo manual solo se neutraliza (su tramo vale 0). |
| Faltas de nómina | Los días de vacación (de cualquier origen) **nunca** son inasistencia injustificada, aunque la finca haya operado y el colaborador no aparezca en la planilla. |
| FIJO | `dias_trabajados` baja en `dias_vacaciones` (conteo comercial: el día 31 vale 0, igual que el `salario/30`), así que el salario y el auxilio de transporte se prorratean solos por los días restantes. Los días de vacación también salen del tope del IBC, para que un FIJO de vacaciones toda la quincena no quede con devengado 0 y deducciones > 0. |
| PRODUCCION | Sin cambios: esos días no son productivos y ni el complemento del SMLV ni el auxilio los ven. |
| Domingo o festivo dentro del rango | Resultado `SUSPENDIDO_VACACIONES`: no se paga aquí (el art. 192 ya lo remuneró dentro del valor de las vacaciones), no se pierde y no genera recargo. |
| Tasa del art. 176 | Un día de vacación del sistema cuenta en la ventana con su `valor_dia`, para que el domingo siguiente a una semana entera de vacaciones no valga 0. Un `HISTORICO` (valor 0) cubre el día pero no entra al promedio. |
| Jornal o cosecha en un día de vacación | Se paga igual (lo registró la planilla) y la nómina emite `VACACIONES_CON_TRABAJO_REGISTRADO`: o la planilla está mal o las vacaciones se interrumpieron. **v1.14:** si se interrumpieron, `POST …/interrumpir` con la fecha de reintegro (§10.16) acorta el disfrute sin anular ni re-liquidar; hacerlo **antes de cerrar** esa nómina (después, los días devueltos dentro de la CERRADA bloquean). **PR-V2 (mismo día):** la advertencia trae `fecha_reintegro_sugerida` y `enlaces.interrumpir` (el preview de §10.16 con el primer día trabajado) y el cierre de la nómina responde 409 `NOMINA_CON_VACACION_TRABAJADA` hasta interrumpir o corregir la planilla, forzable con motivo ([API_NOMINA.md §6.1](API_NOMINA.md) paso 3-ter). |
| Cierre de nómina | Fija `vacaciones.nomina_id` en las vacaciones del sistema cuya `fecha_fin` cae dentro del rango (informativo). Desde ese momento, anularlas responde 409. |
| Cesantías y prima | El `valor_disfrute` de las vacaciones del sistema **es salario** (CST 127) y entra al ordinario de la base, prorrateado por los días del rango (calendario, o `Dias360` cuando la vacación tiene `dias_pago`, v1.10), con fuente `VACACION`. Los días compensados **en dinero** nunca entran. **v1.10:** en una `NOMINA` el ordinario de la fila de nómina del FIJO **resta** `total_vacaciones` para no contar el disfrute dos veces: cesantías, prima y la base CST 192 son idénticas en ambos modos. |
| Desprendible de nómina | `DIRECTO`: línea informativa sin valor: "VACACIONES (n DÍA(S)) — VAC-n · pagadas por liquidaciones". **v1.10 `NOMINA`:** "VACACIONES (n DÍAS) — VAC-n" **con valor** (los días son los remunerados del tramo) y, en la nómina del inicio, "COMPENSACIÓN VACACIONES EN DINERO (7,5 DÍAS) — VAC-n"; el total bruto suma la compensación. |
| Planilla | Quien está de vacaciones cuenta como **presente** en la cobertura, "registrar faltantes" lo omite con `YA_TIENE_NOVEDAD_ESE_DIA` y `wizard-init` lo trae en `en_vacaciones[]` (con `estado` desde PR-N3; una solicitud `PENDIENTE` también se marca, pero no es una vacación concedida). |
| Solicitud `PENDIENTE` (v1.8) | **Nada de lo anterior**: no neutraliza días, no suspende el domingo, no entra a la base de cesantías y prima ni al cierre; solo reserva el rango y la nómina lo avisa en `pendientes_por_aprobar.vacaciones {total, fechas[], dias_impactados, solicitudes[]}` para que se liquide o rechace antes de confirmar. |

Contrato completo de esos campos en [API_NOMINA.md](API_NOMINA.md) y [API_OPERACIONES.md](API_OPERACIONES.md).

### 10.13 Ejemplo cURL (flujo de vacaciones)

```bash
VAC=https://host/api/v1/tenant/liquidaciones/vacaciones

curl $H "$VAC/pendientes?per_page=15"                                              # turnos ordenados por vencimiento
curl $H "$VAC/calendario?fecha_inicio=2026-10-05&dias_habiles=15"                   # → 2026-10-22, 18 calendario
curl $H "$VAC/colaboradores/7"                                                      # causación, base, valor día, histórico
curl $H "$VAC/colaboradores/7/preview?fecha_inicio=2026-10-05&dias_disfrute=15&dias_dinero=7.5"
curl $H -X POST $VAC -d '{"empleado_id":7,"fecha_inicio":"2026-10-05","dias_disfrute":15,"dias_dinero":7.5,"acuerdo_escrito":true,"calculo_hash":"<hash>"}'
curl $H -X POST $VAC -d '{"empleado_id":7,"fecha_inicio":"2026-10-05","dias_disfrute":15,"dias_dinero":8,"acuerdo_escrito":true,"calculo_hash":"<hash>"}'   # → 422 VACACIONES_COMPENSACION_EXCEDE_MITAD
curl $H -X POST $VAC/historico -d '{"empleado_id":7,"fecha_inicio":"2025-02-03","fecha_fin":"2025-02-20","dias_habiles":15}'
curl $H "$VAC?desde=2026-01-01&estado=APROBADA"                                     # histórico + meta.totales
curl $H "$VAC/1"
curl $H -X POST $VAC/1/pago -d '{"fecha_pago":"2026-09-30","metodo_pago":"TRANSFERENCIA","referencia_pago":"TRX-8841"}'   # → PAGADA
curl $H -X POST $VAC/1/anular -d '{"motivo":"Error en las fechas"}'                 # → 409 VACACION_PAGADA
curl $H -X DELETE $VAC/1/pago                                                       # → APROBADA
curl $H -X POST $VAC/1/anular -d '{"motivo":"Error en las fechas del disfrute"}'    # → CANCELADA
curl $H "$VAC/1/comprobante"                                                        # JSON del comprobante
curl $H -o vacaciones_1012345678_2026-10-05.pdf "$VAC/1/comprobante/pdf"

# v1.8 — solicitud desde Novedades y aprobación con solicitud_id
curl $H -X POST https://host/api/v1/tenant/novedades/vacaciones -d '{"empleado_id":7,"fecha_inicio":"2026-10-05","dias_habiles":15}'   # → 201 PENDIENTE (VAC-9)
curl $H "$VAC?estado=PENDIENTE"                                                     # las solicitudes (fuera del histórico por defecto)
curl $H "$VAC/colaboradores/7/preview?solicitud_id=9"                               # rellena fechas y días
curl $H -X POST $VAC -d '{"empleado_id":7,"solicitud_id":9,"calculo_hash":"<hash>"}'   # → 201 APROBADA con id 9
curl $H -X POST $VAC/9/anular -d '{"motivo":"Sin cobertura en campo"}'              # desde PENDIENTE = rechazo

# v1.10 — pago en nómina (§10.15)
curl $H "$VAC/colaboradores/7/preview?fecha_inicio=2026-10-05&dias_disfrute=15&dias_dinero=7.5&modo_pago=NOMINA"   # pago.modo_pago, nomina.plan_pago[], calendario.dias_pago 18
curl $H "$VAC/colaboradores/7/preview?dias_disfrute=0&dias_dinero=5&modo_pago=NOMINA"                              # → 422 VACACION_MODO_PAGO_INVALIDO {motivo: SIN_DISFRUTE}
curl $H -X POST $VAC -d '{"empleado_id":7,"fecha_inicio":"2026-10-05","dias_disfrute":15,"dias_dinero":7.5,"acuerdo_escrito":true,"modo_pago":"NOMINA","calculo_hash":"<hash>"}'   # → 201 APROBADA, pago.total_pagado 0, pago.pendiente 1488269.25
# … cerrar la nómina Q1 de octubre (API_NOMINA.md §6.1): data.vacaciones_pagadas[] …
curl $H "$VAC/2"                                                                    # APROBADA, pago.total_pagado 1079724.75, pago.nominas[0]
curl $H -X POST $VAC/2/anular -d '{"motivo":"x"}'                                   # → 409 VACACION_EN_NOMINA_CERRADA
# … cerrar la Q2 → PAGADA, metodo_pago NOMINA, referencia_pago NOM-{Q2} …
curl $H -X DELETE $VAC/2/pago                                                       # → 409 VACACION_PAGO_POR_NOMINA
curl $H -X POST $VAC/3/pago -d '{"fecha_pago":"2026-11-02","metodo_pago":"TRANSFERENCIA"}'   # otra NOMINA cuya Q2 cerró sin el colaborador: paga el saldo + VACACIONES_PAGO_MANUAL_DEL_SALDO
curl $H "$VAC?modo_pago=NOMINA"                                                     # meta.totales.pendientes_pago_nomina
```

### 10.14 Solicitud desde Novedades (PR-N4, v1.8)

La pestaña **Vacaciones** del wizard "Registrar Novedad" ([API_NOVEDADES.md §5](API_NOVEDADES.md)) no liquida: registra una **solicitud de disfrute** como fila de `vacaciones` con `estado = PENDIENTE` (`POST novedades/vacaciones`: colaborador, `fecha_inicio ≥ hoy − 30 días` desde el 2026-12-19 ([API_NOVEDADES.md §5.1](API_NOVEDADES.md)), `dias_habiles` **o** `fecha_fin`, observación y carta opcional). La solicitud:

| | |
|---|---|
| Reserva el rango | Está viva para el EXCLUDE y el pre-chequeo de solape: nadie puede liquidar otras vacaciones ni registrar una falta encima (la planilla la cuenta como novedad, con `estado`). |
| No consume saldo | La causación la salta (`solicitudes_pendientes[]` en `causacion` de §10.1 y §10.3); `vacacion_acumulado` no cambia. El saldo insuficiente al solicitar solo **advierte** (`VACACIONES_SALDO_INSUFICIENTE`) y se exige al liquidar. |
| No neutraliza nómina | `dias_vacaciones` no la ve; la nómina avisa en `pendientes_por_aprobar.vacaciones` y, **desde PR-N8 (2026-10-12), bloquea**: `POST nomina-empleado/{id}/liquidar` → 409 `NOVEDADES_PENDIENTES_EN_PERIODO` (con `vacaciones[].enlaces.liquidar` = este preview con `solicitud_id` y `enlaces.rechazar`) y `POST nominas/{id}/cerrar` → 409 `NOMINA_CON_NOVEDADES_PENDIENTES` mientras la solicitud cruce el período. Hay que liquidarla o rechazarla antes: cerrada la nómina ya no se podría liquidar (`VACACION_EN_NOMINA_CERRADA`). Ver [API_NOMINA.md §5.1](API_NOMINA.md). |
| No tiene valores ni comprobante | `base_mensual`, `valor_*` en 0, `fecha_base` nula, `calculo_hash` nulo; `GET …/{id}/comprobante` → 409 `VACACION_ESTADO_INVALIDO`; el pago → 409. |
| Se aprueba liquidándola | `GET …/colaboradores/{empleado}/preview?solicitud_id=` + `POST liquidaciones/vacaciones {empleado_id, solicitud_id, calculo_hash, dias_dinero?, acuerdo_escrito?, …}`: `fecha_inicio` y `dias_disfrute` salen de la solicitud (409 `VACACION_SOLICITUD_DIFIERE` si se envían distintos; para cambiarlos se edita la solicitud en Novedades), la compensación en dinero se pacta aquí, y la **misma fila** pasa a `APROBADA` con valores, snapshots y hash (mismo `id`, conserva `solicitado_por/at` y la carta). Sin `solicitud_id`, la solicitud bloquea la liquidación por solape (`VACACIONES_SOLAPADAS` con la pista "apruébela con `solicitud_id` o rechácela"). |
| Se rechaza | `POST novedades/vacaciones/{id}/rechazar {motivo}` (permiso `novedades.aprobar`) o `POST liquidaciones/vacaciones/{id}/anular {motivo}`: `CANCELADA` con `liquidado_at` nulo (`solicitud.rechazada = true`; RECHAZADA en el listado de Novedades). Sin DELETE. |
| Solo se edita en PENDIENTE | `PUT novedades/vacaciones/{id}`; cualquier otro estado → 409 `VACACION_SOLICITUD_NO_PENDIENTE`. |
| Liquidación final | Bloqueante **no forzable** `VACACION_SOLICITUD_PENDIENTE {vacaciones[]}` (§11, A.1.2) y `vacaciones.vacaciones_solicitudes_pendientes[]` en el preview: rechazar o liquidar antes de aprobar el retiro. Una solicitud no cuenta como "posterior al retiro" ni como "pendiente de pago". |
| Columnas | `solicitado_por`, `solicitado_at`, `empleado_documento_id` (migración `2026_10_02_000001`, que aborta si ya hubiera filas `PENDIENTE`). |

### 10.15 Pago en nómina (PR-L15, v1.10)

Decisión del usuario (2026-10-06): el **modo de pago se escoge por vacación al liquidar**, sin parámetro del tenant ni endpoint de cambio de modo (anular + re-liquidar cubre los casos en que hoy se puede anular; la salida de emergencia es el pago manual del saldo). Marco legal: CST 134 y 192, Conceptos Mintrabajo 1662/2023 y 69463/2023 (pagar en la fecha ordinaria de la nómina que cubre cada tramo es lícito), Dec. 780/2016 art. 3.2.5.1 (las disfrutadas cotizan salud y pensión), CST 189 y UGPP Acuerdo 1035/2015 (la compensación en dinero no es IBC). Plan completo: [PLAN_VACACIONES_PAGO_NOMINA.md](PLAN_VACACIONES_PAGO_NOMINA.md).

| | `DIRECTO` (default, como hasta v1.9) | `NOMINA` |
|---|---|---|
| Quién paga | El módulo: `POST …/pago` deja la vacación `PAGADA` | Cada nómina que cubre el disfrute paga su tramo (`total_vacaciones` = `valor_dia` × días comerciales del tramo, al devengado y al IBC); la compensación en dinero va con la nómina que contiene `fecha_inicio` (`total_vacaciones_compensadas`, al neto, fuera del IBC) |
| Deducciones del trabajador (**v1.11**) | **El comprobante** descuenta salud, pensión y FSP sobre el disfrute con las tasas de `nomina_concepto` (`resultado.deducciones`, `valor_neto`, `seguridad_social.aplicadas = true`) y el módulo gira el neto (`pago.neto_pagado`); `total_pagado` sigue siendo el bruto | **La nómina** que paga cada tramo las descuenta en sus conceptos legales (el disfrute entra al IBC); el comprobante no descuenta (`deducciones` en 0, `aplicadas = false`). **El neto del mes es el mismo en los dos modos** (ejemplo B al mínimo: 1.710.470,60) |
| Cuándo queda `PAGADA` | Al registrar el pago | Al **cerrar** la nómina cuya suma completa `valor_total` (`metodo_pago = NOMINA`, `referencia_pago = NOM-{id}`, `fecha_pago` = día del cierre); mientras tanto `APROBADA` con `pago.total_pagado` parcial y `pago.nominas[]` |
| Exige | — | Disfrute (`dias_habiles ≥ 1`); no admite un disfrute de un solo día 31 (422 `VACACION_MODO_PAGO_INVALIDO`) |
| Preview | — | `nomina.plan_pago[]` + `nomina.sin_nomina`; advertencia `VACACIONES_SIN_NOMINA_PARA_TRAMO` si una CERRADA del tenant cruza el rango sin la fila del colaborador |
| `POST …/pago` | Paga todo | Paga el **saldo** (advertencia `VACACIONES_PAGO_MANUAL_DEL_SALDO`); los borradores LIQUIDADO del rango vuelven a PENDIENTE |
| `DELETE …/pago` | Vuelve a `APROBADA` con 0 | Solo el saldo manual (vuelve a `APROBADA` con Σ nóminas); por nómina → 409 `VACACION_PAGO_POR_NOMINA` |
| Anular | `APROBADA` sin días en CERRADA | Además `total_pagado = 0`; con tramos pagados → 409 `VACACION_EN_NOMINA_CERRADA` |
| Nómina | Neutraliza (§10.12) | Neutraliza **y paga**; `VACACIONES_CON_TRABAJO_REGISTRADO` con `doble_pago: true` si hay jornal en un día pagado aquí; `POST nominas/{id}/cerrar` → 409 `VACACIONES_DESACTUALIZADAS_EN_NOMINA` si una fila liquidó un tramo que ya no coincide con la vacación (re-liquidar) y `data.vacaciones_pagadas[]` en el 200 |
| Prestaciones | Fuente `VACACION` | Igual: el ordinario del FIJO resta `total_vacaciones` (sin doble conteo) |
| Liquidación final / terminación | Bloqueante `VACACIONES_PENDIENTES_DE_PAGO` | Mismo bloqueante con `modo_pago`, `total_pagado`, `pendiente`, `nominas_pendientes[]`, `dias_sin_nomina`; se desbloquea cerrando la nómina o pagando el saldo. D6: con tramos ya pagados el retiro se fecha ≥ `fecha_fin` (o, si nada se pagó, se anula y se re-liquida más corta); el recorte CST 188 queda como seguimiento |
| Histórico / Novedades | `modo_pago = DIRECTO` | Filtro `modo_pago`, `pendientes_pago_nomina`, advertencia `VACACIONES_PAGO_EN_NOMINA_PENDIENTE`; `GET novedades` expone `modo_pago` |

Columnas: `vacaciones.modo_pago` (CHECKs: solo `SISTEMA`, solo con disfrute), `vacaciones.dias_pago`, `vac_metodo_pago_check` con `NOMINA`; `nomina_empleado.total_vacaciones` y `total_vacaciones_compensadas` (migraciones `2026_10_07_000001/2`); **v1.11:** `vacaciones.deduccion_salud / deduccion_pension / deduccion_fsp` (CHECKs: ≥ 0, ≤ `valor_disfrute`, solo `SISTEMA` + `DIRECTO`; migración `2026_10_07_000003`). Sin permisos nuevos. Consultas de verificación: plan §13.2.

### 10.16 Interrupción del disfrute (CST art. 188; PR-V1, v1.14)

El colaborador volvió a trabajar antes de la `fecha_fin`. En vez de anular y re-liquidar (que exige anular el pago y falla si una nómina cerrada cruzó el rango), la vacación **se acorta por el final en sitio**: misma fila, mismo número `VAC-{n}`, misma base y mismo `valor_dia` (CST 192: el salario del día en que empezó). Marco y decisiones D1-D9 en [PLAN_VACACIONES_INTERRUPCION.md](PLAN_VACACIONES_INTERRUPCION.md).

```
GET  liquidaciones/vacaciones/{vacacion}/interrumpir/preview?fecha_reintegro=2026-10-19         (liquidar)
POST liquidaciones/vacaciones/{vacacion}/interrumpir  { fecha_reintegro, motivo, autorizacion_descuento? }   (liquidar)  → 200
POST liquidaciones/vacaciones/{vacacion}/reintegro    { estado, nomina_empleado_id?, motivo? }               (liquidar)  → 200
```

**Qué cambia en la fila** (`fecha_reintegro` = primer día que volvió a trabajar; `fecha_inicio < fecha_reintegro ≤ fecha_fin`):

| Dato | Nuevo valor |
|---|---|
| `fecha_fin` | **Último día hábil anterior** a `fecha_reintegro` (D1, misma convención del datepicker §10.2). Vuelve el lunes 19 ⇒ termina el sábado 17; el domingo 18 vuelve a ser dominical de nómina. |
| `dias_habiles`, `dias_calendario`, `calendario` | Recontados sobre el nuevo rango con el `sabado_habil` congelado en `parametros_snapshot`; `calendario.original` conserva el inicial. |
| `dias_pago` | `Dias360(inicio, fin nueva)`, mínimo 1 (filas anteriores a v1.10 siguen en calendario). |
| `valor_dia` | **No cambia.** `valor_disfrute = valor_dia × dias_pago`; `dias_dinero` / `valor_dinero` **intactos** (D8); `valor_total` = suma. |
| `deducciones`, `valor_neto`, `base_snapshot.seguridad_social` | Recalculadas sobre el nuevo disfrute con las **tasas congeladas** en el snapshot (solo `DIRECTO` con `aplicadas`); en `NOMINA` siguen en 0. |
| `formula_aplicada`, `advertencias` | Fórmula nueva + "(interrumpida el dd/mm/aaaa: N días hábiles devueltos)"; se añade `VACACION_INTERRUMPIDA`. |
| `periodos_afectados` | Re-derivado del FIFO de la causación (`saldo_restante` = saldo del período tras la interrupción). |
| `total_pagado`, `estado` | `DIRECTO PAGADA`: `total_pagado` baja al nuevo `valor_total` (CHECK `vac_pago_check`) y sigue `PAGADA`. `NOMINA`: conserva lo que pagaron las nóminas (≤ nuevo total) y, si ya lo cubre, pasa a `PAGADA` (`metodo_pago = NOMINA`, `referencia_pago` de la última que pagó). `DIRECTO APROBADA`: sin cambio. |
| `interrumpida_at`, `interrumpida_por`, `interrupcion` | Traza (§10.8): fecha, motivo, `original{…}` (todo lo que tenía), días devueltos, `reintegro{}`. |
| `calculo_hash` | Se conserva: firmó la liquidación original. |

**Saldo.** Los días hábiles devueltos (`dias_habiles original − nuevos`) vuelven solos al período del que salieron: la causación re-corre el FIFO desde `dias_habiles` en cada lectura; el POST refresca `vacacion_acumulado`. El preview trae `saldo {dias_disponibles_exigibles_antes, dias_disponibles_antes, dias_devueltos, dias_disponibles_exigibles_despues, dias_disponibles_despues}`.

**Dinero (`reintegro`).** `bruto = max(0, total_pagado − valor_total nuevo)`; en una `DIRECTO PAGADA` se restan las `deducciones` que el comprobante retuvo por los días devueltos y `neto` es lo que el trabajador recibió de más; en `NOMINA` el bruto es el neto. `estado`: `NO_APLICA` (nada pagado cubre días devueltos: `DIRECTO APROBADA`, `NOMINA` con tramos solo sobre días disfrutados) o `PENDIENTE`. **Fase 1 (PR-V1):** el reintegro se calcula, se persiste y se muestra; el liquidador lo descuenta a mano en la nómina del reintegro (`deducciones_voluntarias[]`, concepto `DEDUCCION_VOLUNTARIA`, observación "Reintegro VAC-n"; CST 149: con `autorizacion_descuento`) y lo cierra con `POST …/reintegro {estado: "DESCONTADO_EN_NOMINA", nomina_empleado_id}` o `{estado: "CONDONADO", motivo}`. Proponerlo por defecto en el preview de nómina y marcarlo al cerrar es PR-V3.

**Guardas (preview `bloqueantes[]` → POST con su código).** `VACACION_ESTADO_INVALIDO` (409): no es del sistema, sin disfrute, o no está `APROBADA`/`PAGADA`. `VACACION_YA_INTERRUMPIDA` (409, D9). `VACACION_REINTEGRO_INVALIDO` (422, `motivo` `SIN_DISFRUTE` | `POSTERIOR_AL_FIN`). `VACACION_EN_NOMINA_CERRADA` (409, D2, `forzable: false`): algún **día devuelto** cae en una nómina CERRADA del colaborador (los disfrutados pueden estar en cerradas). `CALENDARIO_FESTIVOS_AUSENTE` (422). Una BORRADOR con la fila `LIQUIDADO` cruzando los días devueltos **vuelve a `PENDIENTE`** (D10, advertencia `NOMINA_BORRADOR_REQUIERE_RELIQUIDAR`). `fecha_reintegro` posterior a hoy se acepta con `VACACION_REINTEGRO_FUTURO` (registro por anticipado).

**Preview** (`GET …/interrumpir/preview`), escenario A del plan (FIJO 2.100.000, 5 al 22 de octubre de 2026 pagada, vuelve el 19):

```json
{ "data": {
    "vacacion": { "id": 1, "numero_comprobante": "VAC-1", "estado": "PAGADA", "modo_pago": "DIRECTO", "empleado": { "…" } },
    "fecha_reintegro": "2026-10-19",
    "original": { "fecha_inicio": "2026-10-05", "fecha_fin": "2026-10-22", "dias_habiles": 15, "dias_calendario": 18, "dias_pago": 18,
                  "valor_dia": 70000, "valor_disfrute": 1260000, "dias_dinero": 0, "valor_dinero": 0, "valor_total": 1260000,
                  "deducciones": { "salud": 50400, "pension": 50400, "fsp": 0, "total": 100800 }, "valor_neto": 1159200,
                  "estado": "PAGADA", "total_pagado": 1260000, "neto_pagado": 1159200, "formula_aplicada": "70.000,00 × 18 días calendario" },
    "nuevo":    { "fecha_inicio": "2026-10-05", "fecha_fin": "2026-10-17", "dias_habiles": 11, "dias_calendario": 13, "dias_pago": 13,
                  "valor_dia": 70000, "valor_disfrute": 910000, "dias_dinero": 0, "valor_dinero": 0, "valor_total": 910000,
                  "deducciones": { "salud": 36400, "pension": 36400, "fsp": 0, "total": 72800 }, "valor_neto": 837200,
                  "formula_aplicada": "70.000,00 × 13 días calendario (interrumpida el 19/10/2026: 4 días hábiles devueltos)",
                  "calendario": { "fecha_inicio": "2026-10-05", "fecha_fin": "2026-10-17", "dias_habiles": 11, "dias_calendario": 13, "dias_pago": 13,
                                  "sabado_habil": true, "dias_no_habiles": [ { "fecha": "2026-10-11", "motivo": "DOMINGO" }, { "fecha": "2026-10-12", "motivo": "FESTIVO" } ] } },
    "devueltos": { "dias_habiles": 4, "dias_calendario": 5, "dias_pago": 5, "desde": "2026-10-18", "hasta": "2026-10-22" },
    "saldo": { "dias_disponibles_exigibles_antes": 15, "dias_disponibles_antes": 25.08, "dias_devueltos": 4,
               "dias_disponibles_exigibles_despues": 19, "dias_disponibles_despues": 29.08 },
    "reintegro": { "estado": "PENDIENTE", "bruto": 350000, "deducciones": 28000, "neto": 322000 },
    "pago_despues": { "estado": "PAGADA", "total_pagado": 910000, "pendiente": 0, "se_completa": false },
    "seguridad_social": { "ibc": 910000, "salud_trabajador": 36400, "pension_trabajador": 36400, "fsp_trabajador": 0, "total_trabajador": 72800, "tasas": { "…" }, "aplicadas": true, "nota": "…" },
    "nomina": { "nominas_cerradas": [], "borradores_a_reliquidar": [ { "nomina_id": 41, "nomina_empleado_id": 88, "…": "…" } ] },
    "advertencias": [ { "code": "NOMINA_BORRADOR_REQUIERE_RELIQUIDAR", "…": "…" } ],
    "bloqueantes": []
} }
```

**Confirmar** (`POST …/interrumpir`): `{ "fecha_reintegro": "2026-10-19", "motivo": "La finca lo necesitó en cosecha", "autorizacion_descuento": true }` → 200 `{ message: "Vacaciones interrumpidas: 4 día(s) hábil(es) vuelven al saldo del colaborador; queda un reintegro pendiente de 322.000,00", data: <§10.8 con interrumpida = true>, advertencias[] }`. Orden: bloqueo de la fila → recálculo (= preview) → bloqueantes → reversión de las BORRADOR LIQUIDADO del rango devuelto → UPDATE → refresco del acumulado y de `periodos_afectados`. Auditoría `INTERRUMPIR_VACACIONES` (`datos_anteriores` con `fecha_fin`, `dias_habiles`, `dias_pago`, `valor_total`, `valor_neto`, `total_pagado`; `datos_nuevos` con los nuevos, `dias_devueltos`, `reintegro` y `autorizacion_descuento`).

**Cerrar el reintegro** (`POST …/reintegro`): `{ "estado": "DESCONTADO_EN_NOMINA", "nomina_empleado_id": 90 }` → 200 "Reintegro marcado como descontado en nómina"; `{ "estado": "CONDONADO", "motivo": "Regresó por necesidad de la finca" }` → 200 "Reintegro condonado: no se descontará al colaborador". Solo desde `PENDIENTE` (409 `VACACION_REINTEGRO_NO_PENDIENTE`); `interrupcion.reintegro` guarda `estado`, `nomina_empleado_id`, `motivo`, `marcado_por`, `marcado_at`. Auditoría `MARCAR_REINTEGRO_VACACIONES`.

**Comprobante (§10.11).** Mismo número (D7). El JSON trae `interrupcion` (con `interrumpida_por` como nombre) y `metodo_liquidacion.texto` añade la frase de la interrupción y `CST art. 188` a `normas`. El **PDF** imprime la banda ámbar "DISFRUTE INTERRUMPIDO EL dd/mm/aaaa", el período real con "interrumpido: reintegro el …", la fila gris "Liquidación original (…)" bajo el total y el bloque "Interrupción del disfrute" (fecha de reintegro, días devueltos, días que ya no son de vacaciones, motivo y, si lo hay, el reintegro con su estado).

**Efectos.** Nómina BORRADOR del rango devuelto: deja de neutralizar esos días (jornal o salario normal, domingo normal) y re-liquida; cierre: la guarda `VACACIONES_DESACTUALIZADAS_EN_NOMINA` protege contra tramos viejos. Cesantías, prima y base CST 192 siguiente: fuente `VACACION` con los días y el valor nuevos. Liquidación final: `VACACIONES_PENDIENTES_DE_PAGO` y `VACACION_POSTERIOR_AL_RETIRO` leen los campos nuevos. Planilla y Novedades: el colaborador está disponible desde `fecha_reintegro`. PILA (manual): menos días VAC en el mes; el aporte retenido por los días devueltos vuelve al trabajador dentro de `reintegro.neto`.

---

## 11. Pestaña Liquidación — liquidación final de contrato, flujo por contrato (PR-L9)

> Plan y marco legal: [PLAN_LIQUIDACION_FINAL.md](PLAN_LIQUIDACION_FINAL.md) (decisiones D1-D12 del 2026-09-20). Tablas `liquidaciones` (una fila por **contrato** liquidado) y `liquidacion_detalle` (un concepto por fila, con `detalle.fuentes[]` en jsonb). No usa `liquidacion_periodos` ni el wizard. **Efectos al aprobar** (misma transacción): termina el contrato vigente y escribe `fecha_retiro` / `motivo_retiro` (etiqueta) en la ficha con el mismo código que `PUT colaboradores/{id}` (`RetiroContratoService`), crea la vacación compensada `origen = LIQUIDACION_FINAL` con el saldo total, devuelve a `PENDIENTE` la fila `LIQUIDADO` de una nómina `BORRADOR` que contenga el retiro, refresca `vacacion_acumulado`. **Al pagar** salda los préstamos descontados (`PrestamoService::liquidarSaldoEnLiquidacionFinal()`, medio `LIQUIDACION_FINAL`, referencia = `numero_comprobante` de la liquidación, `LIQ-{n}`). El cálculo de nómina no cambia.

```
GET    liquidaciones/finales/resumen?anio=&origen=                           (ver)      cards
GET    liquidaciones/finales?q=&estado=&origen=&anio=&motivo_retiro=&page=&per_page= (ver) listado (fecha_retiro desc, id desc)
GET    liquidaciones/finales/motivos                                          (ver)      catálogo {codigo, etiqueta, indemniza, norma}
GET    liquidaciones/finales/colaboradores?q=                                 (ver)      buscador (máx. 30) con liquidacion_activa
GET    liquidaciones/finales/colaboradores/{empleado}                         (ver)      ficha previa
POST   liquidaciones/finales/preview                                          (liquidar) cálculo sin persistir (FINAL | SIMULACION) + calculo_hash
POST   liquidaciones/finales/simulacion/pdf                                   (ver)      PDF "Estado de prestaciones sociales" con marca (D1)
POST   liquidaciones/finales                                                  (crear)    → 201 BORRADOR
GET    liquidaciones/finales/{liquidacion}                                    (ver)      detalle = comprobante JSON (nunca recalcula) + compartir
PUT    liquidaciones/finales/{liquidacion}                                    (editar)   solo BORRADOR: recalcula y guarda el nuevo hash
DELETE liquidaciones/finales/{liquidacion}                                    (eliminar) solo BORRADOR, o una HISTORICO en cualquier estado (v1.7)
POST   liquidaciones/finales/{liquidacion}/aprobar                            (liquidar) {calculo_hash, forzar?, motivo_forzado?} → APROBADA
POST   liquidaciones/finales/{liquidacion}/anular                             (liquidar) {motivo} → ANULADA (BORRADOR o APROBADA sin pago)
POST   liquidaciones/finales/{liquidacion}/pago                               (pagar)    {fecha_pago, metodo_pago, referencia_pago?, observacion?} → PAGADA
DELETE liquidaciones/finales/{liquidacion}/pago                               (pagar)    → APROBADA
GET    liquidaciones/finales/{liquidacion}/comprobante/pdf?inline=1           (ver)      PDF (descarga; inline=1 = "Imprimir")
GET    v1/public/liquidaciones/{liquidacion}/comprobante.pdf  [signed, throttle:30,1, sin auth ni tenant]  PDF inline del enlace compartido
```

`{empleado}` y `{liquidacion}` se resuelven antes de `SetTenant`: cada acción verifica el tenant y responde 404 (`EMPLEADO_NO_ENCONTRADO` / `LIQUIDACION_NO_ENCONTRADA`).

> **Liquidaciones cargadas desde archivo (v1.7, §15).** Conviven en la misma tabla y salen por las mismas rutas de lectura con `origen = HISTORICO`. Ninguno de los efectos de arriba les aplica: el cargue **no** termina contratos, **no** escribe el retiro en la ficha, **no** crea la vacación compensada y **no** salda préstamos. Sobre ellas `PUT`, `aprobar`, `anular`, `POST …/pago` y `DELETE …/pago` responden 409 `LIQUIDACION_HISTORICA`; `DELETE liquidaciones/finales/{id}` las elimina aunque estén `PAGADA`.

### 11.1 Ciclo de vida y acciones por estado

```
POST …/preview (FINAL)  →  POST liquidaciones/finales  →  BORRADOR  ──PUT / DELETE──
                                                             │ POST …/aprobar {calculo_hash}   (retiro aplicado, vacación creada)
                                                             ▼
                                                          APROBADA  ──POST …/anular (revierte el retiro con guardas)──▶ ANULADA
                                                             │ POST …/pago                       ▲
                                                             ▼                                   │ (solo sin pago)
                                                           PAGADA  ──DELETE …/pago──▶ APROBADA ──┘
POST …/preview (SIMULACION) · POST …/simulacion/pdf   →  nada se persiste
```

| `estado` | Acciones habilitadas | `compartir` |
|---|---|---|
| `BORRADOR` | Volver a editar (`PUT`), Eliminar, **Aceptar** (`aprobar`), Anular | `null` |
| `APROBADA` | Registrar pago, Anular (revierte el retiro), Imprimir / Descargar PDF, WhatsApp | `{pdf_url, expires_at, whatsapp_url, telefono}` |
| `PAGADA` | Anular pago, Imprimir / Descargar PDF, WhatsApp | ídem |
| `ANULADA` | Solo lectura (el comprobante conserva las cifras y el bloque `anulacion`) | `null` |
| `PAGADA` con `origen = HISTORICO` (v1.7) | **Eliminar**, Imprimir / Descargar PDF, WhatsApp. Sin "Anular pago", sin "Anular", sin "Volver a editar". | `{pdf_url, …}` |

### 11.2 `GET liquidaciones/finales/resumen?anio=&origen=`

```json
{ "data": { "anio": null, "origen": null, "borradores": 1, "aprobadas": 2, "pagadas": 5, "anuladas": 0, "monto_por_pagar": 6742412.44, "monto_pagado": 18482302.63, "monto_total": 25224715.07,
            "historicas": 2, "monto_historico": 8682302.63 } }
```

`monto_por_pagar` = Σ `total_neto` de las `APROBADA`; `monto_pagado` = Σ `total_pagado` de las `PAGADA`; `monto_total` = Σ neto de las no anuladas. `anio` (2000–2099) filtra por el año de `fecha_retiro`.

**v1.7.** Las históricas nacen `PAGADA` y **cuentan** en `pagadas`, `monto_pagado` y `monto_total`. `historicas` y `monto_historico` dicen cuánto de eso vino de archivo; `origen = SISTEMA` deja las cards como antes del cargue y `origen = HISTORICO` muestra solo lo cargado. `origen` y `anio` se devuelven tal como llegaron (`null` sin filtro).

### 11.3 `GET liquidaciones/finales/motivos`

`{ "data": [ { "codigo": "RENUNCIA", "etiqueta": "Renuncia voluntaria", "indemniza": false, "norma": "CST art. 61-1h" }, … ] }` — 11 motivos (§0.2). Solo `DESPIDO_SIN_JUSTA_CAUSA` y `RENUNCIA_MOTIVADA` liquidan la indemnización del art. 64; `FALLECIMIENTO` añade la advertencia `PAGO_A_BENEFICIARIOS_ART_212` y comparte sin teléfono.

### 11.4 `GET liquidaciones/finales/colaboradores?q=` y `GET …/colaboradores/{empleado}`

Buscador (nombre, cédula o cargo, colaboradores no eliminados, máx. 30):

```json
{ "data": [ { "id": 7, "nombre_completo": "Juan Pérez García", "documento": "52000001", "cargo": "Cosechero", "modalidad_pago": "FIJO", "salario_base": 1750905,
              "fecha_ingreso": "2024-01-14", "fecha_retiro": null, "estado": true,
              "contrato_vigente": { "id": 15, "fecha_inicio": "2024-01-14", "tipo_contrato": "INDEFINIDO", "fecha_fin_pactada": null },
              "liquidacion_activa": null, "elegible": true } ] }
```

`liquidacion_activa` (`{id, numero_comprobante, estado, origen, fecha_retiro}`) cuando su **vínculo actual** ya tiene una liquidación no anulada; `elegible = false` en ese caso o si no tiene contrato ni retiro.

**Cuál es la liquidación del vínculo actual (v1.7).** Antes cualquier liquidación no anulada dejaba al colaborador "ya liquidado", también la de un contrato anterior de quien reingresó. Ahora se compara contra el **contrato de referencia** (el `VIGENTE` de inicio más reciente y, si no hay ninguno, el de inicio más reciente):

| La liquidación… | ¿Es la activa? |
|---|---|
| tiene `contrato_id` y es el contrato de referencia | Sí. |
| tiene `contrato_id` de **otro** contrato (uno anterior) | No: sigue en `liquidaciones[]` de la ficha, pero no bloquea. |
| no tiene contrato (o el colaborador no lleva contratos) y su `fecha_retiro` es la de la ficha | Sí. |
| no tiene con qué compararse y es del `SISTEMA` | Sí, como antes. |
| no tiene con qué compararse y es `HISTORICO` (cargada sin contrato) | No: no dice nada del vínculo actual. |

La regla vale para las del sistema y para las cargadas desde archivo. `POST liquidaciones/finales` sigue protegido por el contrato: 409 `LIQUIDACION_CONTRATO_YA_LIQUIDADO` si ese contrato (o ese colaborador en esa fecha de retiro) ya tiene una.

Ficha previa: `data { empleado{…, fecha_retiro, motivo_retiro}, contrato{id, tipo_contrato, fecha_inicio, fecha_terminacion, fecha_fin_pactada, estado_contrato, salario}, fecha_corte, vacaciones{saldo_dias, dias_disponibles_exigibles, dias_causados_periodo_actual, dias_generados, dias_disfrutados, dias_compensados, periodos[]}, prestamos[]{prestamo_id, concepto, valor_total, saldo_pendiente, cuotas_pendientes}, nomina{ultima_nomina, nominas_borrador[], nominas_posteriores_al_retiro[], borradores_a_reliquidar[], nominas[]}, periodos[] (filas del colaborador en períodos de **todos los años** desde v1.4 — antes solo el del corte y el anterior —, ordenadas por fecha, con `origen`, `estado_periodo`, `estado_fila` y `estado_pago`: es el "estado de cuenta" de cesantías e intereses, incluido el histórico cargado desde Excel, §12), liquidaciones[] (previas de **todos** los contratos, forma del listado, con `origen`), liquidacion_activa (la del vínculo actual, forma del listado; `null` si no hay), motivos[], parametros{liq_final_deducir_seguridad_social, liq_final_descontar_prestamos, dias_mes_comercial}, advertencias[] }`. `fecha_corte` = hoy, o la `fecha_retiro` de la ficha si ya está retirado. Advertencias propias: `YA_LIQUIDADO`, `RETIRO_EN_FICHA`, `COLABORADOR_EN_PERIODO_BORRADOR`, más las de la causación de vacaciones.

> **Retiro registrado desde Novedades (PR-N5, 2026-10-01).** `POST novedades/terminaciones` ([API_NOVEDADES.md §6](API_NOVEDADES.md)) deja la ficha retirada y el contrato `TERMINADO` con la etiqueta del motivo, exactamente como el `PUT` de colaboradores, y responde `enlaces.liquidacion_final = liquidaciones/finales/colaboradores/{id}`. Desde ahí el flujo es el de un colaborador ya retirado: la ficha avisa `RETIRO_EN_FICHA` y corta en esa fecha; `preview`/`POST` con la misma `fecha_retiro` calculan normal y `aprobar` **no vuelve a aplicar el retiro** (`retiro.retiro_aplicado_por_liquidacion = false`, `fecha_retiro_ficha` con la fecha); con otra fecha, como el contrato ya terminó ese día, `preview`, `POST`, `PUT` y `aprobar` responden 422 `LIQUIDACION_FECHA_RETIRO_INVALIDA` (sin contratos registrados, 409 `LIQUIDACION_FECHA_RETIRO_DISTINTA` al aprobar). Una liquidación que ya estaba en BORRADOR queda desactualizada (la ficha y el contrato entran al hash): con la misma fecha basta el `PUT`; con otra, editarla con la fecha de la ficha. Anular esa liquidación no revierte el retiro, porque no lo aplicó ella. Novedades avisa de todo esto al registrar la terminación (`LIQUIDACION_EN_CURSO`, `NOMINA_POSTERIOR_AL_RETIRO`, `VACACIONES_PENDIENTES_DE_PAGO`, `VACACION_SOLICITUD_PENDIENTE`) y bloquea lo que aquí sería bloqueante no forzable (vacación o solicitud con disfrute posterior al retiro).

### 11.5 `GET liquidaciones/finales?…`

`data[]`: `{id, numero_comprobante, estado, origen, empleado{id, nombre_completo, documento, cargo, modalidad_pago}, contrato_id, motivo_retiro, motivo_etiqueta, indemniza, fecha_ingreso, fecha_retiro, dias_servicio, total_devengado, total_deducciones, total_neto, fecha_pago, aprobado_at, anulado_at, advertencias_count, created_at}` + `meta{current_page, last_page, per_page, total}`. Filtros: `q` (nombre, cédula o cargo del snapshot), `estado`, `origen` (v1.7), `anio` (de `fecha_retiro`, desde 2000), `motivo_retiro`.

En una `HISTORICO`: `contrato_id` puede ser `null` (cargada sin contrato), `aprobado_at` es la fecha del cargue, `advertencias_count` cuenta las advertencias del cargue y `motivo_etiqueta` es `"Otro"` a secas cuando el archivo no trajo motivo (la etiqueta del catálogo, "Otro (indicar en observaciones)", es una instrucción para el formulario).

### 11.6 Body de `preview` / `POST` / `PUT` (el formulario)

```json
{ "tipo": "FINAL",
  "empleado_id": 7, "fecha_retiro": "2026-04-30", "motivo_retiro": "RENUNCIA",
  "tipo_contrato": null, "fecha_fin_pactada": null, "motivo_override": null,
  "dias_indemnizacion": null,
  "ajustes": {
    "CESANTIAS":           { "salario_basico": 1750905, "auxilio_transporte": 249095, "promedio_variables": null, "dias_computados": 120, "fecha_computo_desde": null, "motivo": "…" },
    "INTERESES_CESANTIAS": { "saldo_cesantias": null, "dias_base_intereses": null, "motivo": "…" },
    "PRIMA":               { "salario_basico": null, "auxilio_transporte": null, "promedio_variables": null, "dias_computados": null, "fecha_computo_desde": null, "motivo": "…" },
    "VACACIONES":          { "base_mensual": null, "dias": null, "motivo": "…" },
    "INDEMNIZACION":       { "base": null, "dias": null, "motivo": "…" } },
  "devengados_manuales": [ { "codigo": "SALARIO_PENDIENTE", "dias": 1, "valor": null, "motivo": "Último día no incluido en nómina" },
                           { "codigo": "OTRO_DEVENGADO", "nombre": "Bonificación de retiro", "valor": 200000, "motivo": "…" } ],
  "deducciones": { "seguridad_social": true,
                   "prestamos": [ { "prestamo_id": 3, "descontar": true } ], "autorizacion_escrita": true,
                   "otras": [ { "nombre": "Dotación no devuelta", "valor": 80000, "motivo": "…", "autorizacion_escrita": true } ] },
  "observaciones": "Renuncia voluntaria con preaviso",
  "forzar": false, "motivo_forzado": null,
  "calculo_hash": "…" }
```

- **Simulación** (`tipo = SIMULACION`): `fecha_corte` en lugar de `fecha_retiro`; `motivo_retiro`, `tipo_contrato`, `dias_indemnizacion` y el bloque `INDEMNIZACION` se ignoran.
- **Ajustes**: cada bloque con algún valor exige `motivo` (422 `AJUSTE_SIN_MOTIVO`, extra `concepto`). `salario_basico` / `auxilio_transporte` / `promedio_variables` son los inputs *Salario / Aux. Transporte* del mock: se suman en la base del concepto (`metodo_base = MANUAL`, `es_manual = true`); los que falten se toman del cálculo. `dias_computados` / `fecha_computo_desde` entran al motor. `VACACIONES.dias` sobrescribe el saldo (con `0` no se crea vacación al aprobar); `INDEMNIZACION.dias` equivale a `dias_indemnizacion`.
- **Tipo de contrato**: se toma del contrato (`INDEFINIDO` por defecto); sobrescribirlo o cambiar `fecha_fin_pactada` exige `motivo_override` (advertencia `TIPO_CONTRATO_SOBRESCRITO`, `contrato.tipo_contrato_origen = MANUAL`). Término fijo con indemnización sin fecha pactada → 422 `FECHA_FIN_PACTADA_REQUERIDA`; obra o labor, término fijo vencido o régimen de transición exigen `dias_indemnizacion` (422 `DIAS_INDEMNIZACION_REQUERIDOS`).
- **Devengados manuales** (D3): el salario del último período **lo paga la nómina**; `SALARIO_PENDIENTE` (uno solo, `dias` → `salario_base ÷ 30 × dias`, o `valor` libre) es la única base de salud y pensión. `OTRO_DEVENGADO` se repite libremente (bonificaciones, cesantías del año anterior no consignadas…).
- **Deducciones** (D8): `seguridad_social` (default `liq_final_deducir_seguridad_social`); `prestamos[]` marca qué préstamos `VIGENTE` se descuentan **por su saldo completo** (sin lista, se proponen todos si `liq_final_descontar_prestamos`); cualquier descuento exige `autorizacion_escrita: true` (CST arts. 59, 149 y 151); `otras[]` con `motivo` y `autorizacion_escrita`. **Sin la autorización (v1.16)** el `preview` calcula igual y muestra el descuento aplicado, con `detalle.autorizacion_escrita: false` en la fila, `prestamos[].autorizacion_escrita: false` y el bloqueante no forzable `DEDUCCION_SIN_AUTORIZACION` (`deducciones[]` = `{ codigo: PRESTAMO, prestamo_id, nombre, valor, saldo_pendiente }` o `{ codigo: OTRA_DEDUCCION, indice, nombre, valor }`); `POST`, `PUT` y `aprobar` responden 422 `DEDUCCION_SIN_AUTORIZACION` y no guardan nada.
- `calculo_hash` es opcional en `POST` / `PUT` (se recalcula y se guarda el nuevo) y **obligatorio en `aprobar`**: el hash de la fila es el del último cálculo guardado (`data.calculo_hash` de la respuesta de `POST` / `PUT` / `GET`).

### 11.7 Reglas de cálculo (resumen; detalle en el plan §6)

| Concepto | Regla |
|---|---|
| Tiempo de servicio | `Dias360` de los tramos del contrato liquidado (reingreso limpio: desde el último contrato) hasta la fecha de retiro; `tiempo_servicio {dias, anios, meses, dias_resto, anios_decimal, texto}`. |
| Cesantías | Tramo `[max(inicio contrato, 1-ene, corte de un período CESANTIAS cerrado), retiro]` con el motor de PR-L2 (`divisor_modo = DIAS_CUBIERTOS`, cola ≤ `dias_mes_comercial` proyectada con `LIQ_FINAL_TRAMO_PROYECTADO`, regla de 3 meses del FIJO cruzada con las nóminas de los 12 meses anteriores) × días ÷ 360. Un período `BORRADOR` que cruce el tramo bloquea; uno cerrado que ya cubra el retiro deja el concepto en 0 (`PERIODO_CERRADO_EXCEDE_RETIRO`). |
| Intereses | `cesantías × tasa × días ÷ 360` (`liq_intereses_dias_modo`). |
| Prima | Tramo del semestre en curso `[max(inicio, 1-ene / 1-jul, corte de una PRIMA cerrada), retiro]` × días ÷ 360, cualquiera sea el motivo (CST 306). |
| Vacaciones | **Saldo total** causado al retiro, **incluida la fracción del período en curso** aunque `liq_vacaciones_anticipadas = false` (CST 189-2), × valor día del art. 192 a la fecha de retiro (`BaseVacacionesService`: 12 meses, FIJO último salario, sin HE, descanso ni auxilio). Al aprobar: fila `vacaciones` `origen = LIQUIDACION_FINAL` (sin tope de mitad ni acuerdo) sincronizada con el pago y la anulación. Bloquean `VACACIONES_PENDIENTES_DE_PAGO` y `VACACION_POSTERIOR_AL_RETIRO`. Las compensadas no son IBC (`VACACIONES_COMPENSADAS_SIN_IBC`). |
| Indemnización | Solo con `indemniza = true`. Base: último salario mensual (FIJO sin variación en 3 meses) o promedio de los 12 meses anteriores de lo salarial **sin auxilio**. Días: INDEFINIDO < 10 SMLV → `30 + 20 × (años − 1)`; ≥ 10 SMLV → `20 + 15 × (años − 1)` (fracción proporcional, 2 decimales); TERMINO_FIJO → días hasta `fecha_fin_pactada`; OBRA_LABOR → manual ≥ 15. Valor = `base ÷ 30 × días`. |
| Deducciones | Salud y pensión (`nomina_concepto` SALUD/PENSION por modalidad, fallback 4 % / 4 %) **solo sobre `SALARIO_PENDIENTE`**; préstamos por saldo completo; otras manuales. Retención en la fuente: no se calcula, solo `POSIBLE_RETENCION_INDEMNIZACION` (> 204 UVT) y `POSIBLE_RETENCION_PRESTACIONES` (> 350 UVT). |
| Totales | `total_devengado − total_deducciones = total_neto ≥ 0` (`NETO_NEGATIVO` bloquea y no se puede guardar). |
| Autorización de descuentos | Un préstamo o una deducción manual sin `autorizacion_escrita` se calcula y se muestra en el preview, pero `DEDUCCION_SIN_AUTORIZACION` bloquea y no se puede guardar ni aprobar (422). En simulación es solo advertencia (CST arts. 59, 149 y 151). |

Ejemplo del mock (FIJO al mínimo 2026, ingreso 2024-01-14, retiro 2026-04-30, Q2 de abril en borrador): 827 días (2,30 años) · cesantías **666.666,67** · intereses **26.666,67** · prima **666.666,67** · vacaciones 34,46 días × 58.363,50 = **2.011.206,21** · devengado **3.371.206,22** · con despido sin justa causa: 55,94 días = **3.264.854,19** de indemnización.

**Orden de guardas de `aprobar`:** BORRADOR → `forzar` con motivo → `lockForUpdate` (liquidación y colaborador) → recálculo con la solicitud guardada → `hash_equals` (409 `LIQUIDACION_DESACTUALIZADA` + `hash_actual`) → retiro no futuro → ficha sin otro retiro → única activa del contrato → descuentos sin autorización escrita (422 `DEDUCCION_SIN_AUTORIZACION`) → bloqueantes no forzables (`SIN_DEVENGADO` / `SIN_DIAS_COMPUTADOS` sin base manual, `NETO_NEGATIVO`, `COLABORADOR_EN_PERIODO_BORRADOR`, `VACACIONES_PENDIENTES_DE_PAGO`, `VACACION_POSTERIOR_AL_RETIRO`, `CONTRATOS_SOLAPADOS`) → forzables (`LIQUIDACION_COBERTURA_INCOMPLETA`, `ULTIMA_NOMINA_SIN_CERRAR`, `NOMINA_POSTERIOR_AL_RETIRO`) → escritura. **Anular** una APROBADA revierte el retiro solo si la ficha conserva esa fecha y esa etiqueta, el contrato sigue TERMINADO con esa fecha y no hay otro VIGENTE; si no, `advertencias[RETIRO_NO_REVERTIDO]` con el motivo y la ficha se corrige a mano.

### 11.8 Respuesta de `preview`, `POST`, `GET …/{id}`, `PUT`, `aprobar`, `pago`, `anular` (`data` = comprobante)

```json
{ "data": {
    "tipo": "FINAL", "titulo": "Liquidación final de contrato", "marca": null, "finca": "…", "nit": "…", "documento_tipo": "NIT", "fecha_generacion": "…",
    "id": 12, "numero_comprobante": "LIQ-12", "estado": "BORRADOR",
    "empleado":  { "id": 7, "nombre_completo": "Juan Pérez García", "documento": "…", "cargo": "Cosechero", "modalidad_pago": "FIJO", "salario_contractual": 1750905, "subsidio_transporte": true, "telefono": "…", "fecha_ingreso": "2024-01-14" },
    "contrato":  { "id": 15, "tipo_contrato": "INDEFINIDO", "tipo_contrato_etiqueta": "Término indefinido", "tipo_contrato_origen": "CONTRATO", "fecha_inicio": "2024-01-14", "fecha_fin_pactada": null, "estado_contrato": "VIGENTE", "fecha_terminacion": null, "tramos": [] },
    "retiro":    { "fecha_retiro": "2026-04-30", "fecha_retiro_humana": "30 de abril de 2026", "motivo_retiro": "RENUNCIA", "motivo_etiqueta": "Renuncia voluntaria", "indemniza": false,
                   "tiempo_servicio": { "dias": 827, "anios": 2, "meses": 3, "dias_resto": 17, "anios_decimal": 2.3, "texto": "2 años, 3 meses y 17 días" },
                   "fecha_retiro_ficha": null, "retiro_aplicado_por_liquidacion": false },
    "conceptos": { "devengados": [ { "codigo": "CESANTIAS", "tipo": "DEVENGO", "orden": 20, "nombre": "Cesantías", "detalle_texto": "120 días", "dias": 120, "base": 2000000, "porcentaje": null, "valor": 666666.67,
                                     "formula_aplicada": "(2.000.000 × 120) ÷ 360", "norma": "CST arts. 249 y 253; Ley 50/1990 art. 99-4", "es_manual": false, "ref_id": null, "concepto_id": null, "ajuste_manual": null,
                                     "detalle": { "fecha_computo_desde": "2026-01-01", "fecha_computo_hasta": "2026-04-30", "dias": {}, "base": { "metodo_base": "ULTIMO_SALARIO", "salario_basico": 1750905, "promedio_variables": 0, "auxilio_transporte": 249095, "base_prestacional": 2000000 }, "fuentes": [], "cobertura_nominas_pct": 87.5, "cobertura_exigible_pct": 100, "dias_proyectados": 15, "periodos": [] },
                                     "advertencias": [ { "code": "LIQ_FINAL_TRAMO_PROYECTADO", "mensaje": "…" } ] },
                                   { "codigo": "INTERESES_CESANTIAS", "detalle_texto": "12 % anual · 120 días", "porcentaje": 12, "valor": 26666.67 },
                                   { "codigo": "PRIMA", "detalle_texto": "120 días del semestre", "valor": 666666.67 },
                                   { "codigo": "VACACIONES", "detalle_texto": "34,46 días × 58.363,50", "dias": 34.46, "base": 1750905, "valor": 2011206.21 } ],
                   "deducciones": [ { "codigo": "SALUD", "nombre": "Salud (4 %)", "detalle_texto": "No aplica: sin salario pendiente", "porcentaje": 4, "base": 0, "valor": 0 },
                                    { "codigo": "PENSION", "nombre": "Pensión (4 %)", "porcentaje": 4, "base": 0, "valor": 0 },
                                    { "codigo": "PRESTAMO", "nombre": "Préstamo #3 — Calamidad", "ref_id": 3, "valor": 500000, "detalle": { "saldo_pendiente": 500000, "cuotas_pendientes": 5, "autorizacion_escrita": true } } ] },
    "totales":   { "total_devengado": 3371206.22, "total_deducciones": 500000, "total_neto": 2871206.22 },
    "nomina":    { "ultima_nomina": { "nomina_id": 41, "nomina_empleado_id": 90, "etiqueta": null, "estado": "BORRADOR", "fecha_inicio": "2026-04-16", "fecha_fin": "2026-04-30", "fila_estado": "PENDIENTE", "total_neto": null }, "nominas_borrador": [41], "nominas_posteriores_al_retiro": [], "borradores_a_reliquidar": [], "nominas": [] },
    "vacaciones": { "saldo_dias": 34.46, "saldo_causado": 34.46, "dias_disponibles_exigibles": 30, "dias_causados_periodo_actual": 4.46, "periodos": [], "valor_dia": 58363.5, "base_mensual": 1750905, "metodo_base": "ULTIMO_SALARIO", "vacacion_id": null, "vacaciones_pendientes_pago": [], "vacaciones_posteriores": [], "vacaciones_solicitudes_pendientes": [] },
    "prestamos": [ { "prestamo_id": 3, "concepto": "Calamidad", "valor_total": 500000, "saldo_pendiente": 500000, "cuotas_pendientes": 5, "cuotas_pagadas": 0, "num_cuotas": 5, "descontar": true, "valor": 500000, "autorizacion_escrita": true } ],
    "seguridad_social": { "aplica": false, "ibc": 0, "salud": 0, "pension": 0, "tasas": { "salud_trabajador": 4, "pension_trabajador": 4, "fuente": "default_4_4" }, "nota": "…" },
    "retencion":  { "aplica": false, "uvt": 52374, "umbral_indemnizacion_uvt": 204, "umbral_indemnizacion_valor": 10684296, "umbral_prestaciones_uvt": 350, "umbral_prestaciones_valor": 18330900, "salario_mensual_referencia": 1750905, "nota": "…" },
    "metodo_liquidacion": { "texto": "…", "normas": [ "CST arts. 249 y 253", "Ley 50/1990 art. 99", "Ley 52/1975 · Dec. 116/1976", "CST art. 306 (Ley 1788/2016)", "CST arts. 186, 189 y 192", "CST art. 64", "CST arts. 59, 149 y 151", "CST art. 65", "Ley 100/1993 art. 17" ], "parametros": { "version_algoritmo": "liquidacion_final.v1", "smlv": 1750905, "uvt_vigente": 52374, "forzado": false, "…": "…" } },
    "advertencias": [ { "code": "VACACIONES_COMPENSADAS_SIN_IBC", "mensaje": "…" } ],
    "bloqueantes":  [ { "code": "ULTIMA_NOMINA_SIN_CERRAR", "mensaje": "…", "nominas": [41], "forzable": true } ],
    "cobertura_incompleta": [],
    "calculo_hash": "9f2c…", "observaciones": "…",
    "pago": { "estado": "BORRADOR", "fecha_pago": null, "metodo_pago": null, "referencia_pago": null, "observacion": null, "total_pagado": null, "pagado_por": null, "pagado_at": null, "dias_desde_retiro": 5 },
    "compartir": null,
    "anulacion": null,
    "auditoria": { "creado_por": "Admin", "created_at": "…", "updated_at": "…", "aprobado_por": null, "aprobado_at": null }
} }
```

`preview` devuelve el mismo bloque con `id`, `numero_comprobante` y `estado` en `null` y el pago vacío; `POST` responde 201 con `advertencias[]`; `aprobar`, `pago` y `anular` responden 200 con `data` actualizada más `advertencias[]` (y `prestamos[]` en el pago: `{prestamo_id, valor_liquidado, valor_aplicado, cuotas, estado}`). `bloqueantes[]` solo se publican en `BORRADOR` (y en el preview). `compartir` solo en APROBADA/PAGADA (§11.11). `GET …/{id}` **nunca recalcula**: lee `liquidacion_detalle` y los snapshots; cambiar el salario, la configuración o las nóminas después no lo mueve.

**Comprobante de una liquidación `HISTORICO` (v1.7).** Mismo contrato, con dos campos nuevos en la raíz — `origen` (`SISTEMA` en todas las demás) e `historico` (`null` en las del sistema) — y estas diferencias:

```json
{ "data": {
    "tipo": "FINAL", "titulo": "Liquidación final de contrato", "id": 41, "numero_comprobante": "LIQ-41", "estado": "PAGADA",
    "origen": "HISTORICO",
    "historico": { "nombre_original": "liquidaciones_2023.xlsx", "fila": 3, "anio": 2023, "cargado_por": "Esteban Bohórquez", "cargado_at": "2026-09-29T10:15:00-05:00",
                   "sin_desglose": false, "neto_archivo": 4479158, "diferencia_neto": 0,
                   "contrato_enlace": "EXACTO", "fecha_ingreso_origen": "CONTRATO", "salario_base_origen": "ARCHIVO",
                   "motivo_por_defecto": false, "fecha_pago_por_defecto": false },
    "empleado":  { "…": "…", "salario_contractual": 1300000 },
    "contrato":  { "id": 21, "tipo_contrato": "INDEFINIDO", "tipo_contrato_etiqueta": "Término indefinido", "tipo_contrato_origen": "CONTRATO", "tipo_contrato_asumido": false, "fecha_inicio": "2021-02-01", "fecha_fin_pactada": null },
    "retiro":    { "fecha_retiro": "2023-06-30", "motivo_retiro": "DESPIDO_SIN_JUSTA_CAUSA", "motivo_etiqueta": "Despido sin justa causa", "indemniza": true,
                   "tiempo_servicio": { "dias": 870, "anios": 2, "meses": 5, "dias_resto": 0, "anios_decimal": 2.42, "texto": "2 años y 5 meses" }, "retiro_aplicado_por_liquidacion": false },
    "conceptos": { "devengados":  [ { "codigo": "CESANTIAS", "nombre": "Cesantías", "valor": 720303, "dias": null, "base": null, "formula_aplicada": null, "detalle_texto": null, "es_manual": false, "ref_id": null,
                                      "detalle": { "origen": "HISTORICO", "fila": 3, "columna": "liq_cesantias" }, "advertencias": [] },
                                    { "codigo": "VACACIONES", "nombre": "Vacaciones compensadas", "valor": 346667, "dias": 8 },
                                    { "codigo": "INDEMNIZACION", "nombre": "Indemnización", "valor": 2450000 } ],
                   "deducciones": [ { "codigo": "PRESTAMO", "nombre": "Préstamos", "valor": 200000, "ref_id": null } ] },
    "totales":   { "total_devengado": 4713824, "total_deducciones": 234666, "total_neto": 4479158 },
    "nomina": null, "prestamos": [], "seguridad_social": null, "retencion": null,
    "vacaciones": { "vacacion_id": null },
    "metodo_liquidacion": { "texto": "Registro de una liquidación final de contrato pagada antes del sistema. Los valores son los que reportó el empleador; el sistema no los calculó ni los verificó contra nóminas.", "normas": [], "parametros": { "…la traza del archivo…": "…" } },
    "advertencias": [ { "code": "PAGO_POSTERIOR_AL_RETIRO", "mensaje": "…", "dias": 5 }, { "code": "PRESTAMO_VIGENTE_NO_SALDADO", "mensaje": "…", "prestamos": [ { "prestamo_id": 90, "saldo_pendiente": 350000 } ] } ],
    "bloqueantes": [], "cobertura_incompleta": [],
    "pago": { "estado": "PAGADA", "fecha_pago": "2023-07-05", "metodo_pago": "CHEQUE", "referencia_pago": "CH-4471", "observacion": null, "total_pagado": 4479158, "pagado_por": null, "pagado_at": null, "dias_desde_retiro": 5 },
    "compartir": { "pdf_url": "…", "expires_at": "…", "whatsapp_url": "…", "telefono": "…" },
    "auditoria": { "creado_por": "Esteban Bohórquez", "aprobado_por": "Esteban Bohórquez", "aprobado_at": "2026-09-29T10:15:00-05:00" }
} }
```

| Campo | En una histórica |
|---|---|
| `historico` | La traza del cargue, **solo para el front del administrador** (el PDF no la imprime): archivo y fila de origen, quién y cuándo lo cargó, y qué datos se asumieron (`sin_desglose`, `contrato_enlace`, `*_origen`, `motivo_por_defecto`, `fecha_pago_por_defecto`). `neto_archivo` es el `neto_pagado` del archivo y `diferencia_neto` lo que difiere del calculado (≤ 1 peso). |
| `empleado.salario_contractual` | `null` cuando `salario_base_origen = DESCONOCIDO`: ni el archivo ni el contrato lo informan. **No es cero.** |
| `contrato.id` | `null` cuando `contrato_enlace` es `SIN_CONTRATO` o `FICHA`. |
| `contrato.tipo_contrato_asumido` | `true` cuando nadie informó el tipo: se guardó `INDEFINIDO` porque la columna es obligatoria, pero no es un dato. El front no debe mostrarlo como cierto; el PDF imprime "—". |
| `conceptos[]` | Solo los que el archivo trajo con valor, con el nombre sin normas ni paréntesis. `base`, `porcentaje`, `formula_aplicada`, `detalle_texto` y `ajuste_manual` van en `null` y `detalle` solo dice de qué fila y columna salió; `norma` trae la del concepto (`null` en `OTRO_DEVENGADO`); `dias` solo en `VACACIONES` si vino `liq_vacaciones_dias`. `PRESTAMO` no enlaza préstamos (`ref_id = null`, `prestamos = []`). Con `sin_desglose = true` hay un único `OTRO_DEVENGADO` llamado "Liquidación de prestaciones sociales". |
| `nomina`, `seguridad_social`, `retencion` | `null`: no se calculó contra nóminas. |
| `metodo_liquidacion` | Texto propio del registro, sin normas; `parametros` repite la traza. |
| `advertencias[]` | Las del cargue (Anexo A.1.6). |
| `pago.pagado_por` / `pagado_at` | `null`: quien cargó el archivo no es quien pagó. |
| `compartir` | Igual que cualquier `PAGADA` (§11.11). |

`titulo` no cambia y el PDF es el mismo de las liquidaciones del sistema, sin el bloque de la última nómina y con "—" en el salario y en el tipo de contrato cuando no se conocen ([PDF_DESPRENDIBLES.md](PDF_DESPRENDIBLES.md) §3).

### 11.9 Simulación ("Liquidación Normal", D1)

`POST …/preview {tipo: "SIMULACION", empleado_id, fecha_corte}` sobre un colaborador activo (o retirado) devuelve el mismo contrato de §11.8 con `titulo = "Estado de prestaciones sociales"`, `marca = "SIMULACIÓN — no constituye pago"`, sin `INDEMNIZACION`, sin motivo y con la advertencia `SIMULACION_NO_CONSTITUYE_PAGO`. No persiste, no paga, no toca la ficha, los períodos ni las vacaciones, y no choca con una liquidación activa. `POST …/simulacion/pdf` (mismo body; permiso `ver`) devuelve el PDF `estado_prestaciones_{documento}_{fecha_corte}.pdf` con marca de agua. Pagar cesantías a un activo fuera de los casos del Dec. 1562/2019 está prohibido (CST 254): por eso la "Liquidación Normal" no es un pago.

### 11.10 Pago y anulación del pago

`POST …/{id}/pago {fecha_pago ≤ hoy, metodo_pago, referencia_pago?, observacion?}` → `PAGADA` con `total_pagado = total_neto` (sin parciales; CHECK `liq_pago_check`); la vacación `LIQUIDACION_FINAL` pasa a `PAGADA` con los mismos datos del giro y cada préstamo descontado se salda por completo (`prestamos[]` en la respuesta; `GET prestamos/{id}/abonos` muestra las cuotas con `medio_pago = LIQUIDACION_FINAL`, `referencia = LIQ-{n}` (el `numero_comprobante`; con esa referencia las encuentra la anulación del pago) y `tipo = LIQUIDACION_FINAL`). Advertencias: `PAGO_POSTERIOR_AL_RETIRO {dias}` (la mora del CST 65 exige mala fe y no se calcula) y `PRESTAMO_SALDO_DISTINTO_AL_LIQUIDADO` (se aplicaron cuotas por nómina entre la aprobación y el pago). `DELETE …/{id}/pago` → `APROBADA`, vacación `APROBADA`, cuotas de vuelta a `PENDIENTE`.

**`prestamos[]` de la respuesta.** Una entrada por préstamo descontado; `[]` si la liquidación no descontó ninguno. Desde el 2026-12-19 cada entrada trae `numero_comprobante` (`PRE-{n}`, el mismo de `GET prestamos/{id}` y el que el comprobante imprime en la deducción "Préstamo PRE-{n} — concepto"); `prestamo_id` se conserva para navegar al detalle.

```json
// POST …/{id}/pago
"prestamos": [ { "prestamo_id": 3, "numero_comprobante": "PRE-4", "valor_liquidado": 500000, "valor_aplicado": 500000, "cuotas": 5, "estado": "PAGADO" } ]

// DELETE …/{id}/pago
"prestamos": [ { "prestamo_id": 3, "numero_comprobante": "PRE-4", "valor_revertido": 500000, "cuotas": 5, "estado": "VIGENTE" } ]
```

### 11.11 Compartir (WhatsApp) y ruta pública

En APROBADA/PAGADA el detalle trae `compartir { pdf_url, expires_at, whatsapp_url, telefono }`. `pdf_url` es un enlace **firmado de 72 h** (`URL::temporarySignedRoute`) a `GET v1/public/liquidaciones/{id}/comprobante.pdf`, que sirve el PDF inline **sin `Authorization` ni `X-Tenant-Id`** (el ex-trabajador no tiene usuario) con `throttle:30,1`; firma inválida o vencida → 403 `ENLACE_INVALIDO_O_VENCIDO`; liquidación no firme → 403 `LIQUIDACION_NO_DISPONIBLE`. `whatsapp_url = https://wa.me/57{telefono}?text=…` con el saludo, el número de comprobante y el enlace (`https://wa.me/?text=…` sin teléfono o en `FALLECIMIENTO`). **El botón WhatsApp del front solo redirige** (decisión del usuario 2026-09-20); no hay integración con WhatsApp Business. En despliegues tras un proxy TLS, revisar `trustProxies` para que la URL se firme como `https://`.

> **Diseño unificado (2026-09-26, PR-D4 de [PLAN_DESPRENDIBLES_UNIFICADOS.md](PLAN_DESPRENDIBLES_UNIFICADOS.md)).** Todos los PDF del módulo (cesantías / intereses / prima por colaborador y por período, vacaciones, liquidación final y simulación) salen sobre el layout común con el membrete y el logo de la empresa ([PDF_DESPRENDIBLES.md](PDF_DESPRENDIBLES.md)). Los nombres de archivo, los JSON, los sellos ANULADA / SIMULACIÓN y las declaraciones legales no cambian; `pdf()` de los tres servicios acepta `inline`. **Desde el 2026-09-28 los PDF imprimen solo lo que el colaborador debe ver** (días, base, conceptos, valor y pago): sin método de liquidación, normas, fórmulas, parámetros, fuentes, advertencias, marcas de ajuste manual ni sello HISTÓRICO; en la liquidación final el bloque de nómina queda reducido a las fechas del último período. El JSON conserva todo para el front.

### 11.12 Auditoría

Módulo `LIQUIDACIONES`: `CREAR_LIQUIDACION_FINAL`, `EDITAR_LIQUIDACION_FINAL`, `ELIMINAR_LIQUIDACION_FINAL`, `APROBAR_LIQUIDACION_FINAL` (con `retiro_aplicado`, `vacacion_id`, `forzado`, `motivo_forzado`), `ANULAR_LIQUIDACION_FINAL` (con `retiro_revertido`), `REGISTRAR_PAGO_LIQUIDACION_FINAL` (con `prestamos[]`), `ANULAR_PAGO_LIQUIDACION_FINAL`. El retiro aplicado o revertido se audita además en `COLABORADORES` (`EDITAR`).

**v1.7.** `ELIMINAR_LIQUIDACION_FINAL_HISTORICA`: el `DELETE` de una liquidación cargada desde archivo. Como el registro desaparece, `datos_anteriores` lo guarda completo: la cabecera (`id`, `numero_comprobante`, `empleado_id`, `nombre`, `contrato_id`, `estado`, `fecha_retiro`, `fecha_ingreso`, `motivo_retiro`, totales, `calculo_hash`), el pago (`fecha_pago`, `metodo_pago`, `referencia_pago`), `observacion`, `detalles[]` (`{codigo, nombre, tipo, dias, valor}`) y `cargue` (la traza del archivo). El cargue se audita como `IMPORTAR_HISTORICO_LIQUIDACION_FINAL` (§15.3).

### 11.13 Ejemplo cURL (flujo de la liquidación final)

```bash
FIN=https://host/api/v1/tenant/liquidaciones/finales

curl $H "$FIN/resumen" ; curl $H "$FIN?estado=APROBADA&per_page=15"
curl $H "$FIN/motivos"
curl $H "$FIN/colaboradores?q=Pérez" ; curl $H "$FIN/colaboradores/7"
curl $H -X POST $FIN/preview -d '{"tipo":"FINAL","empleado_id":7,"fecha_retiro":"2026-04-30","motivo_retiro":"RENUNCIA","deducciones":{"prestamos":[{"prestamo_id":3,"descontar":true}],"autorizacion_escrita":true}}'
curl $H -X POST $FIN -d '{"tipo":"FINAL","empleado_id":7,"fecha_retiro":"2026-04-30","motivo_retiro":"RENUNCIA","deducciones":{"prestamos":[{"prestamo_id":3,"descontar":true}],"autorizacion_escrita":true}}'   # → 201 LIQ-1 BORRADOR
curl $H -X PUT $FIN/1 -d '{"fecha_retiro":"2026-04-30","motivo_retiro":"RENUNCIA","ajustes":{"CESANTIAS":{"dias_computados":100,"motivo":"Permiso no registrado"}}}'
curl $H -X POST $FIN/1/aprobar -d '{"calculo_hash":"<hash>"}'                                    # → 409 ULTIMA_NOMINA_SIN_CERRAR (forzable)
curl $H -X POST $FIN/1/aprobar -d '{"calculo_hash":"<hash>","forzar":true,"motivo_forzado":"La Q2 se cierra el lunes"}'   # → APROBADA
curl $H "$FIN/1"                                                                                 # comprobante + compartir.pdf_url / whatsapp_url
curl -o liq.pdf "<compartir.pdf_url>"                                                            # sin sesión: PDF inline
curl $H -o liquidacion_final_52000001_2026-04-30.pdf "$FIN/1/comprobante/pdf"
curl $H -X POST $FIN/1/pago -d '{"fecha_pago":"2026-05-05","metodo_pago":"TRANSFERENCIA","referencia_pago":"TRX-LIQ-1"}'   # → PAGADA, préstamo #3 PAGADO
curl $H -X DELETE $FIN/1/pago                                                                    # → APROBADA
curl $H -X POST $FIN/1/anular -d '{"motivo":"Se retracta de la renuncia"}'                       # → ANULADA, contrato VIGENTE de nuevo
curl $H -X POST $FIN/preview -d '{"tipo":"SIMULACION","empleado_id":7,"fecha_corte":"2026-09-20"}'  # estado de cuenta, nada persistido
curl $H -X POST $FIN/simulacion/pdf -d '{"empleado_id":7,"fecha_corte":"2026-09-20"}' -o estado.pdf
```

---

## 12. Histórico de cesantías e intereses cargado desde Excel o CSV (PR-L11; CSV desde PR-L12)

**Por qué existe.** La empresa consignó cesantías (febrero) y pagó intereses (enero) de los años anteriores al sistema fuera del módulo. Sin ese histórico la ficha del colaborador (§11.4) no muestra esos años y la liquidación final de un retiro en el año N advierte `CESANTIAS_ANIO_ANTERIOR_SIN_LIQUIDAR` para N−1 aunque ya estén consignadas. Este cargue registra ese histórico **una vez, un archivo por año**, cruzando cada fila con el colaborador por cédula. No calcula ni sanciona nada: el valor es el que se consignó o pagó.

**Qué crea.** Un período `origen = HISTORICO` por tipo y año ("Cesantías 2023 — histórico" / "Intereses de cesantías 2023 — histórico"), que nace `CERRADA`, se **reutiliza entre cargues del mismo año** y acumula en `parametros_snapshot.cargues[]` cada archivo subido. Por colaborador, una fila `LIQUIDADO` de cesantías `CONSIGNADO` y, si el archivo trae intereses, una de intereses `PAGADO` enlazada a ella (`periodo_empleado_base_id`). `valor_final = valor_pagado` = el valor del archivo; `metodo_base = fuente_base = MANUAL` y base salarial en 0 (la de la época no se registró); los **días del año** sí los calcula el sistema desde los contratos con el mismo motor del wizard (fuentes `CONTRATO`, advertencias de A.1) más una fuente `MANUAL` con `regla = HISTORICO_ARCHIVO` que apunta al archivo, la fila del Excel y quién lo cargó. Todo lo cargado queda consignado/pagado (decisión del usuario, 2026-09-21).

**Flujo en dos pasos, todo o nada.** (1) `POST …/validar` es una **simulación**: lee, cruza y valida sin guardar nada (ni el archivo) y devuelve la tabla completa `filas[]` con `estado` `OK` / `ERROR` / `SOBRESCRIBIR`, `errores[]` y `advertencias[]` por fila. (2) `POST …/historico/cesantias` repite la misma validación dentro de la transacción y solo inserta si `resumen.con_error = 0`; con **una sola fila con error** responde 422 `HISTORICO_ARCHIVO_CON_ERRORES` con la misma tabla en `data` y **no queda nada**: ni períodos, ni filas, ni auditoría, y el archivo subido se borra. Error ≠ advertencia: los errores bloquean el archivo; las advertencias se guardan en la fila. Dos cargues simultáneos del mismo tenant y año se serializan (advisory lock): el segundo ve las filas del primero.

### 12.1 `GET liquidaciones/historico/cesantias/plantilla` — permiso `liquidaciones.importar` o `liquidaciones.ver`

Descarga `plantilla_historico_cesantias.xlsx` (`Content-Type` xlsx, `Content-Disposition: attachment`; con `?formato=csv`, desde v1.6, `plantilla_historico_cesantias.csv`: UTF-8 con BOM, `sep=;`, separador `;`, solo cabeceras y fila de ejemplo): hoja **Historico** con la fila 1 de cabeceras, una fila 2 de ejemplo (borrarla antes de cargar) y la hoja **Instrucciones**. El lector reconoce las cabeceras **por nombre** (ascii, minúsculas, `_`), con alias (`cédula`, `valor cesantías`, `fecha consignación`, `fondo`, `valor intereses`, `fecha pago intereses`, `observaciones`…); las columnas desconocidas se ignoran y se reportan en `archivo.cabeceras_ignoradas`. Solo se lee la primera hoja.

| Columna | Obligatoria | Regla | Nota de UI |
|---|---|---|---|
| `documento` | **sí** (cabecera y celda) | Cédula tal como está en la ficha; se ignoran puntos, espacios y guiones y se comparan en mayúsculas ("1.012.345-678" = "1012345678"). Excel puede devolverla como número: se acepta. Dos filas con la misma cédula → `DOCUMENTO_DUPLICADO_EN_ARCHIVO` en ambas. | Formatear la columna como texto para no perder ceros a la izquierda. |
| `nombres` · `apellidos` | no | **Informativos (v1.9, 2026-10-06):** texto libre, no se validan y **no entran al cruce**, que es solo por `documento`. Si no se parecen al nombre de la ficha de esa cédula, la fila lleva la advertencia `NOMBRE_DIFIERE_DE_LA_FICHA` (con `nombre_archivo` y `nombre_ficha`) y se carga igual. Van en B y C de la plantilla y se devuelven en `filas[].nombres` / `filas[].apellidos`. Alias: `nombre`, `nombre_completo`, `nombres_y_apellidos`, `nombre_colaborador`, `colaborador`, `trabajador` · `apellido`. Un nombre completo en una sola columna va en `nombres`. | Mostrar el nombre del archivo junto al de la ficha cuando difieran; es la señal de una cédula mal digitada. |
| `cesantias_valor` | **sí** (cabecera y celda) | Número > 0 en pesos. Acepta `1.234.567,89`, `1,234,567.89`, `$ 1.234.567`, `1.234` (= 1234) y `1234.5`. | — |
| `cesantias_fecha_consignacion` | no | Fecha de Excel, `AAAA-MM-DD` o `DD/MM/AAAA` (**día/mes**, nunca mes/día), entre el 1-ene del año y hoy. Vacía = fecha límite legal (14-feb del año siguiente) + advertencia. | — |
| `cesantias_fondo` | no | ≤ 50 caracteres. Vacío = fondo de la ficha; distinto de la ficha o fuera del catálogo solo advierte. | — |
| `intereses_valor` | **sí** (cabecera; la celda puede ir vacía) | Número ≥ 0. Vacío o 0 = no se cargan intereses para ese colaborador (`INTERESES_NO_CARGADOS`). Si difiere en más de 1 % del 12 % legal proporcional a los días, advierte `INTERESES_DIFIEREN_DEL_LEGAL` y se carga tal cual. | — |
| `intereses_fecha_pago` | no | Misma regla que la fecha de consignación. Vacía = 31-ene del año siguiente + advertencia. Se ignora si no hay intereses. | — |
| `observacion` | no | ≤ 500 caracteres; queda en `observacion_pago` de las filas y en la fuente `HISTORICO_ARCHIVO`. | — |

Máximo **1.000 filas de datos** por archivo (dividir en varios si hace falta) y 5 MB. Formatos `.xlsx` / `.xls` / **`.csv`** (PR-L12). El archivo se intenta leer primero como Excel por su contenido y, solo si no lo es y el nombre termina en `.csv` / `.txt`, como CSV: un CSV renombrado a `.xlsx` sigue sin leerse (`HISTORICO_ARCHIVO_INVALIDO`, `motivo = NO_LEGIBLE`). Reglas del CSV (las mismas en §13):

- **Separador:** se toma de la fila de cabeceras (`;`, `,`, tabulador o `|`, el que más aparezca fuera de comillas) o de una primera línea `sep=;` como la que escribe Excel.
- **Codificación:** UTF-8 con o sin BOM, UTF-16 con BOM o Windows-1252 (el "CSV (delimitado por comas)" del Excel en español); UTF-32 → `NO_LEGIBLE`.
- **Celdas:** todas se leen como texto y las normaliza el mismo `NormalizadorCeldas` del Excel. Así "250.000" son doscientos cincuenta mil y los ceros a la izquierda de la cédula se conservan.
- **Error de celda:** una cédula, un valor o una fecha que empieza con `=` (fórmula: el CSV guarda la fórmula, no su resultado), que está en notación científica (`1,01E+09`: dígitos perdidos) o un valor entre paréntesis (`(1.000)`) es error de su fila: `DOCUMENTO_INVALIDO`, `*_VALOR_INVALIDO` o `FECHA_INVALIDA`.
- **Campos entre comillas:** pueden llevar `;`, `,`, comillas dobladas (`""`) y saltos de línea; el número de fila es el del registro, como lo muestra Excel.

Detalle columna por columna, alias, ejemplo completo y errores comunes: [ESTRUCTURA_EXCEL_HISTORICO_CESANTIAS.md](ESTRUCTURA_EXCEL_HISTORICO_CESANTIAS.md).

### 12.2 `POST liquidaciones/historico/cesantias/validar` → 200 — permiso `liquidaciones.importar` (v1.12; antes `liquidaciones.editar`)

Multipart: `archivo`, `anio` (2020 … año actual − 1), `sobrescribir` (opcional). No guarda nada ni audita.

```json
{ "data": {
  "anio": 2023, "sobrescribir": false,
  "archivo": { "nombre": "cesantias_2023.xlsx", "formato": "XLSX", "separador": null, "codificacion": null, "filas_leidas": 3, "cabeceras_ignoradas": ["cargo"] },
  "fechas_limite": { "cesantias": { "legal": "2024-02-14", "operativa": "2024-02-14" }, "intereses": { "legal": "2024-01-31", "operativa": "2024-01-31" } },
  "periodos": { "cesantias": { "id": 12, "tipo": "CESANTIAS", "anio": 2023, "semestre": 0, "descripcion": "Cesantías 2023 — histórico", "fecha_inicio": "2023-01-01", "fecha_fin": "2023-12-31", "estado": "CERRADA", "origen": "HISTORICO", "total_colaboradores": 40 }, "intereses": null },
  "resumen": { "filas": 3, "validas": 1, "a_sobrescribir": 0, "con_error": 2, "con_intereses": 1, "total_cesantias": 1234567.89, "total_intereses": 148000, "advertencias": 3 },
  "filas": [
    { "fila": 2, "estado": "OK", "documento": "1012345678", "nombres": "Carlos", "apellidos": "Martínez",
      "empleado": { "id": 7, "nombre_completo": "Carlos Martínez", "documento": "1.012.345.678", "modalidad_pago": "FIJO", "fecha_ingreso": "2021-03-01", "fecha_retiro": null, "fondo_cesantias": "Porvenir" },
      "cesantias": { "valor": 1234567.89, "fecha_consignacion": "2024-02-10", "fecha_por_defecto": false, "fondo": "Porvenir", "dias_mora": null },
      "intereses": { "valor": 148000, "fecha_pago": "2024-01-25", "fecha_por_defecto": false, "esperado": 148148.15, "dias_base": 360, "dias_mora": null },
      "dias": { "fecha_computo_desde": "2023-01-01", "fecha_computo_hasta": "2023-12-31", "dias_vinculacion": 360, "dias_descontados": 0, "dias_computados": 360, "contrato_id": 15 },
      "observacion": null, "existente": null, "errores": [], "advertencias": [] },
    { "fila": 3, "estado": "ERROR", "documento": "99999", "empleado": null,
      "cesantias": { "valor": 500000, "fecha_consignacion": "2024-02-14", "fecha_por_defecto": true, "fondo": null, "dias_mora": null }, "intereses": null, "dias": null, "observacion": null, "existente": null,
      "errores": [ { "code": "EMPLEADO_NO_ENCONTRADO", "mensaje": "No hay un colaborador con documento 99999 en la finca." } ],
      "advertencias": [ { "code": "FECHA_CONSIGNACION_POR_DEFECTO", "mensaje": "Sin fecha de consignación: se usa la fecha límite legal 2024-02-14." }, { "code": "INTERESES_NO_CARGADOS", "mensaje": "…" } ] },
    { "fila": 4, "estado": "ERROR", "documento": "52000002", "empleado": { "…": "…" }, "…": "…",
      "existente": { "fila_id": 90, "periodo_id": 12, "origen": "HISTORICO", "valor_final": 1200000, "intereses_fila_id": 91 },
      "errores": [ { "code": "YA_CARGADO", "mensaje": "El colaborador ya tiene cesantías 2023 cargadas (fila #90, $1.200.000). Reenvíe con sobrescribir = true para reemplazarlas.", "fila_id": 90, "periodo_id": 12, "origen": "HISTORICO", "valor_final": 1200000, "intereses_fila_id": 91 } ],
      "advertencias": [] }
  ],
  "advertencias": [ { "code": "CALENDARIO_FESTIVOS_AUSENTE", "mensaje": "…" } ]
} }
```

`archivo.formato` es `XLSX`, `XLS` o `CSV`; en CSV, `separador` (`;`, `,`, `TAB`, `|`) y `codificacion` (`UTF-8`, `UTF-16LE`, `UTF-16BE`, `WINDOWS-1252`) dicen cómo se leyó (en Excel, `null`): la pantalla puede mostrarlos para que el usuario confirme antes de cargar (PR-L12). `fila` es el número de fila **real** del Excel (las filas vacías se saltan). `periodos.*` son los períodos HISTORICO ya existentes del año (o `null`); `fechas_limite` son las que se usarán como default (las del período existente, o las calculadas desde constantes legales). `existente` solo viene cuando el colaborador ya tiene fila histórica ese año. `advertencias[]` de la raíz son las globales del año (p. ej. `CALENDARIO_FESTIVOS_AUSENTE` del año siguiente) y no bloquean.

### 12.3 `POST liquidaciones/historico/cesantias` → 201 — permiso `liquidaciones.importar` (v1.12; antes `liquidaciones.editar`)

Mismo multipart. Con `sobrescribir = true` las filas `SOBRESCRIBIR` **reemplazan** la fila histórica del colaborador y su hija de intereses histórica (ids nuevos); sin él, un colaborador ya cargado es error `YA_CARGADO`.

```json
{ "message": "Histórico de cesantías 2023 cargado: 40 colaborador(es), 38 con intereses",
  "data": { "…igual que validar…",
            "periodos": { "cesantias": { "…descriptor…", "origen": "HISTORICO" }, "intereses": { "…descriptor…" } },
            "resumen": { "…", "insertadas": 40 },
            "cargue": { "archivo": "tenants/5/importaciones/liquidaciones/historico_cesantias_2023_20260921_153000_….xlsx", "nombre_original": "cesantias_2023.xlsx", "cargado_por": 1, "cargado_at": "…", "filas": 40, "insertadas": 38, "sobrescritas": 2 },
            "filas": [ { "…", "fila_id": 120, "intereses_fila_id": 121 } ] },
  "advertencias": [] }
```

El archivo se conserva en el disco `local` (`tenants/{tenant}/importaciones/liquidaciones/`) como soporte. Auditoría `IMPORTAR_HISTORICO_CESANTIAS` (módulo `LIQUIDACIONES`) con el año, el archivo, el resumen, los ids de período y de fila y los códigos de advertencia. Errores: 422 validación (`errors.archivo` / `errors.anio`), 422 `HISTORICO_ARCHIVO_INVALIDO` / `HISTORICO_ARCHIVO_VACIO` / `HISTORICO_ARCHIVO_CON_ERRORES` (con `data`), 422 `CONFIG_LEGAL_INCOMPLETA`, 409 `COLABORADOR_EN_LIQUIDACION_SOLAPADA` (carrera), 403 `PERMISSION_DENIED`.

### 12.4 Códigos por fila

**Errores** (`filas[].errores[].code`; cualquiera bloquea todo el archivo):

| Código | Cuándo | Extra |
|---|---|---|
| `DOCUMENTO_REQUERIDO` | Celda de cédula vacía. | — |
| `DOCUMENTO_INVALIDO` | Solo CSV (PR-L12): la cédula viene como fórmula (`=…`) o en notación científica (`1,01E+09`, dígitos perdidos). | `columna` |
| `EMPLEADO_NO_ENCONTRADO` · `EMPLEADO_ELIMINADO` | Ninguna ficha viva del tenant tiene esa cédula · la ficha está eliminada (restaurarla antes). | — |
| `DOCUMENTO_AMBIGUO` | Dos fichas vivas normalizan a la misma cédula (formatos distintos): corregir las fichas. | `empleado_ids[]` |
| `DOCUMENTO_DUPLICADO_EN_ARCHIVO` | La cédula se repite en el archivo (todas sus filas). | `filas[]` |
| `CESANTIAS_VALOR_INVALIDO` · `INTERESES_VALOR_INVALIDO` | Vacío / no numérico / ≤ 0 · no numérico / negativo. En CSV también fórmula, notación científica o valor entre paréntesis. | `columna` |
| `FECHA_INVALIDA` | No interpretable, anterior al 1-ene del año o futura (en CSV también una fórmula). | `columna` |
| `FONDO_INVALIDO` · `OBSERVACION_INVALIDA` | > 50 · > 500 caracteres. | `columna` |
| `SIN_VINCULO_EN_EL_ANIO` | Retirado antes del año, ingresado después, contratos que no tocan el año o 0 días de vínculo. | — |
| `YA_LIQUIDADO_EN_SISTEMA` | Ya tiene ese año liquidado por el wizard (`origen = PERIODO`, con `tipo` y el descriptor en `liquidacion`) o una liquidación final no anulada con retiro en ese año que ya pagó esas cesantías (`origen = LIQUIDACION_FINAL`, con `origen_registro`, `liquidacion_id`, `numero_comprobante`, `estado`, `fecha_retiro` y `tipos[]`). Desde v1.7 la final puede venir de un archivo y se evalúa con la matriz de abajo. | `origen`, … |
| `YA_CARGADO` | Ya tiene fila histórica ese año y no vino `sobrescribir`. | `fila_id`, `periodo_id`, `valor_final`, `intereses_fila_id` |
| `INTERESES_EN_SISTEMA` | Con `sobrescribir`: una fila de intereses **del sistema** toma como base la fila histórica; quitar al colaborador de ese período antes. | `liquidacion` |

**Advertencias** (`filas[].advertencias[].code`; no bloquean y se guardan en la fila): Anexo A.1.3.

**Cruce con las liquidaciones finales del año (v1.7).** Un colaborador puede tener varias finales con retiro en el año (retiro, reingreso y nuevo retiro) y cada una se evalúa contra la fila del archivo. `tipos[]` dice qué conceptos de la fila producen el resultado (`CESANTIAS`, `INTERESES_CESANTIAS`; los intereses solo si la fila los trae):

| La liquidación final… | Resultado |
|---|---|
| tiene el retiro **antes** del tramo que se computa (es de un contrato anterior; reingreso) | Advertencia `LIQUIDACION_FINAL_CONTRATO_ANTERIOR`. Antes de v1.7 era error: cualquier final del año bloqueaba. |
| es del `SISTEMA` y su retiro cae en el tramo | Error `YA_LIQUIDADO_EN_SISTEMA`, como siempre: el motor liquida todos los conceptos del tramo. |
| es `HISTORICO` y pagó el concepto (valor > 0) | Error `YA_LIQUIDADO_EN_SISTEMA` con `origen_registro = HISTORICO`. |
| es `HISTORICO` y **no** pagó el concepto (valor 0) | Advertencia `CONCEPTO_PAGADO_EN_PERIODO`: se carga aquí. |
| es `HISTORICO` **sin desglose** | Advertencia `SIN_DESGLOSE_CON_PERIODO`: no se sabe si el total ya lo incluía. |

Con varios conceptos gana el más grave, en ese orden (error, sin desglose, en cero, contrato anterior). El cargue de liquidaciones finales aplica la misma matriz en el sentido contrario (§15.4).

### 12.5 Guía para la pantalla de cargue (módulo de puesta en marcha)

1. **Selector de año** (2020 … año anterior al actual) y botón **Descargar plantilla** (§12.1). El usuario la llena, una fila por colaborador, o adapta su propio Excel conservando los nombres de cabecera.
2. **Subir archivo → `POST …/validar`.** Pintar `resumen` (filas, válidas, con error, a sobrescribir, totales) y la tabla `filas[]`: fila del Excel, cédula, colaborador encontrado (o "no encontrado"), días del año, valor y fecha de cesantías, valor y fecha de intereses, `estado` con color (OK verde, SOBRESCRIBIR ámbar, ERROR rojo), y debajo de cada fila sus `errores[]` y `advertencias[]` con el `mensaje` del backend. Si `periodos.cesantias` no es `null`, avisar que el año ya tiene un histórico y que las filas nuevas se **agregan** a él.
3. **Checkbox "Sobrescribir los colaboradores ya cargados"** solo si alguna fila trae `YA_CARGADO`; al marcarlo, volver a validar con `sobrescribir=1` (las filas pasan a SOBRESCRIBIR).
4. **Botón "Cargar"** habilitado solo con `resumen.con_error = 0` → `POST …/historico/cesantias`. Un 422 `HISTORICO_ARCHIVO_CON_ERRORES` trae en `data` la misma tabla: repintarla y explicar que no se cargó nada. Tras el 201, enlazar a los períodos creados (`data.periodos.cesantias.id` / `intereses.id`, `GET periodos/{id}`) y mostrar `advertencias[]`.
5. **Corregir.** Un histórico no se edita: para reemplazar a un colaborador, volver a subir el archivo con `sobrescribir`; para quitarlo, `DELETE periodos/{id}/colaboradores/{fila}` (§3.3, borra también su fila de intereses histórica); para deshacer el año completo, `DELETE periodos/{id}` sobre el período de cesantías histórico (§2.6, arrastra el de intereses). Los botones Liquidar / Reabrir / Consignar / Pagar / Anular pago deben ocultarse cuando `origen = HISTORICO` (el backend responde 409 `PERIODO_HISTORICO`).
6. **Dónde se ve el resultado.** Listado de cesantías e intereses con la marca "Histórico" (`origen`, filtro `?origen=`), detalle del período con `parametros_snapshot.cargues[]`, desprendibles por fila y del período (JSON con `historico = true` y título "— registro histórico"; el PDF del colaborador no lo menciona, §6), y la ficha del colaborador en la pestaña Liquidación (`periodos[]` de todos los años, §11.4). Con el histórico de N−1 cargado, la liquidación final de un retiro en N deja de advertir `CESANTIAS_ANIO_ANTERIOR_SIN_LIQUIDAR`.

**Reglas que el usuario debe conocer (texto de ayuda).** Un archivo por año y solo años ya cerrados; una fila por colaborador; todo lo cargado queda consignado/pagado; los días del año salen de los contratos (un reingreso con dos contratos en el mismo año cuenta solo el último, `CONTRATO_ANTERIOR_EN_EL_ANIO`); quien ya tiene ese año liquidado en el sistema no se puede cargar; una sola fila con error impide el cargue completo.

### 12.6 cURL

```bash
# plantilla
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -o plantilla.xlsx "$H/api/v1/tenant/liquidaciones/historico/cesantias/plantilla"
# simulación
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -H "Accept: application/json" -F "archivo=@cesantias_2023.xlsx" -F "anio=2023" "$H/api/v1/tenant/liquidaciones/historico/cesantias/validar"
# cargue (todo o nada)
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -H "Accept: application/json" -F "archivo=@cesantias_2023.xlsx" -F "anio=2023" -F "sobrescribir=0" "$H/api/v1/tenant/liquidaciones/historico/cesantias"
# el mismo cargue desde un CSV (PR-L12)
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -H "Accept: application/json" -F "archivo=@cesantias_2023.csv" -F "anio=2023" "$H/api/v1/tenant/liquidaciones/historico/cesantias/validar"
# ver el histórico del año y deshacerlo
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" "$H/api/v1/tenant/liquidaciones/periodos?tipo=CESANTIAS&anio=2023&origen=HISTORICO"
curl -X DELETE -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" "$H/api/v1/tenant/liquidaciones/periodos/12"
```

---

## 13. Histórico de prima de servicios cargado desde Excel o CSV (PR-L12)

**Por qué existe.** La pestaña Prima (PR-L7) existe desde el 2026-09-14. La prima de junio de 2026 (1° semestre) y las de 2020-2025 se pagaron fuera del sistema. Sin este histórico pasan dos cosas:

- la ficha del colaborador (§11.4) no las muestra;
- nada impide volver a liquidar en el wizard un semestre ya pagado.

Este cargue las registra **un archivo por semestre**, cruzando cada fila por cédula. No calcula nada: el valor es el que se pagó.

**Qué crea.**

- **Período:** uno por año y semestre, con `tipo = PRIMA` y `origen = HISTORICO` ("Prima de servicios 1° semestre 2026 — histórico"). Nace `CERRADA` y se **reutiliza entre cargues del mismo semestre**. En `parametros_snapshot.cargues[]` acumula cada archivo, con la política de días vigente en ese cargue.
- **Fila por colaborador:** queda `LIQUIDADO` y `PAGADO`, sin fondo, con `valor_final = valor_pagado` = el valor del archivo. Lleva `metodo_base = fuente_base = MANUAL` y base en 0.
- **Días del semestre:** los calcula el sistema desde los contratos, con la política de prima (`liq_prima_descontar_suspensiones`). Quedan como fuentes `CONTRATO` / `AUSENCIA`, más la fuente `MANUAL` `HISTORICO_ARCHIVO`.

Todo lo cargado queda pagado (decisión del usuario, 2026-09-22).

**Solo semestres terminados.**

- `anio` va de 2020 al año en curso y `semestre` es 1 o 2.
- El semestre debe estar cerrado: su último día ya pasó.
- El 1° semestre del año en curso se puede cargar desde el 1 de julio; el 2°, desde el 1 de enero siguiente.
- Si no está cerrado: 422 `errors.semestre`, o `HISTORICO_SEMESTRE_NO_CERRADO` si se llama al servicio directamente.

**Flujo en dos pasos, todo o nada.** Igual que §12:

1. `POST …/validar` simula sin guardar nada.
2. `POST …/historico/prima` repite la validación dentro de la transacción y solo inserta si `resumen.con_error = 0`. Con una sola fila con error responde 422 `HISTORICO_ARCHIVO_CON_ERRORES` con la tabla en `data`, y no queda nada guardado.

Dos cargues simultáneos del mismo tenant y semestre se serializan con un advisory lock. Su clave (`año × 10 + semestre`) no choca con la de cesantías.

### 13.1 `GET liquidaciones/historico/prima/plantilla` — permiso `liquidaciones.importar` o `liquidaciones.ver`

Descarga `plantilla_historico_prima.xlsx` (o `plantilla_historico_prima.csv` con `?formato=csv`, desde v1.6), con la hoja **Historico** (cabeceras y una fila de ejemplo que hay que borrar) y la hoja **Instrucciones**. Usa el mismo lector que §12.1: cabeceras por nombre con alias, solo la primera hoja, y Excel o CSV con las reglas de §12.1. Ningún alias coincide con una cabecera del archivo de cesantías, así que un archivo de cesantías subido aquí falla con `CABECERAS_FALTANTES`.

| Columna | Obligatoria | Regla |
|---|---|---|
| `documento` | **sí** (cabecera y celda) | Igual que §12.1. |
| `nombres` · `apellidos` | no | Igual que §12.1: informativos (v1.9), en B y C; el cruce es solo por `documento` y un nombre distinto solo advierte `NOMBRE_DIFIERE_DE_LA_FICHA`. |
| `prima_valor` | **sí** (cabecera y celda) | Número > 0 en pesos. Alias: `valor_prima`, `prima`, `prima_servicios`, `prima_de_servicios`, `valor_prima_servicios`, `valor_pagado`, `valor`. |
| `prima_fecha_pago` | no | Fecha de Excel, `AAAA-MM-DD` o `DD/MM/AAAA`, entre el inicio del semestre (1-ene / 1-jul) y hoy. Vacía = fecha límite legal del semestre (30-jun / 20-dic del mismo año, CST 306) + advertencia. Posterior a la legal = `PAGO_CON_MORA` (informativo). Alias: `fecha_pago`, `fecha_pago_prima`, `fecha_prima`, `fecha`. |
| `observacion` | no | ≤ 500 caracteres; queda en `observacion_pago` y en la fuente `HISTORICO_ARCHIVO`. |

Máximo 1.000 filas y 5 MB. Detalle columna por columna, ejemplo, cómo guardar como CSV y errores comunes: [ESTRUCTURA_EXCEL_HISTORICO_PRIMA.md](ESTRUCTURA_EXCEL_HISTORICO_PRIMA.md).

### 13.2 `POST liquidaciones/historico/prima/validar` → 200 — permiso `liquidaciones.importar` (v1.12; antes `liquidaciones.editar`)

Multipart: `archivo` (`.xlsx` / `.xls` / `.csv`), `anio`, `semestre` (1 | 2) y `sobrescribir` (opcional). No guarda nada ni audita.

```json
{ "data": {
  "anio": 2026, "semestre": 1, "sobrescribir": false,
  "archivo": { "nombre": "prima_junio_2026.csv", "formato": "CSV", "separador": ";", "codificacion": "WINDOWS-1252", "filas_leidas": 2, "cabeceras_ignoradas": ["cargo"] },
  "fechas_limite": { "prima": { "legal": "2026-06-30", "operativa": "2026-06-30" } },
  "periodos": { "prima": null },
  "resumen": { "filas": 2, "validas": 1, "a_sobrescribir": 0, "con_error": 1, "total_prima": 1000000, "advertencias": 2 },
  "filas": [
    { "fila": 2, "estado": "OK", "documento": "1012345678", "nombres": "Carlos", "apellidos": "Martínez",
      "empleado": { "id": 7, "nombre_completo": "Carlos Martínez", "documento": "1.012.345.678", "modalidad_pago": "FIJO", "fecha_ingreso": "2021-03-01", "fecha_retiro": null },
      "prima": { "valor": 1000000, "fecha_pago": "2026-06-26", "fecha_por_defecto": false, "dias_mora": null, "base_implicita": 2000000 },
      "dias": { "fecha_computo_desde": "2026-01-01", "fecha_computo_hasta": "2026-06-30", "dias_vinculacion": 180, "dias_descontados": 0, "dias_computados": 180, "contrato_id": 15 },
      "observacion": "Planilla de junio", "existente": null, "errores": [], "advertencias": [] },
    { "fila": 3, "estado": "ERROR", "documento": "52000002", "empleado": { "…": "…" },
      "prima": { "valor": 87545, "fecha_pago": "2026-06-30", "fecha_por_defecto": true, "dias_mora": null, "base_implicita": 175090 },
      "dias": { "…": "…" }, "observacion": null, "existente": null,
      "errores": [ { "code": "YA_LIQUIDADO_EN_SISTEMA", "mensaje": "El colaborador está en el período del sistema \"Prima de servicios 1° semestre 2026\" (en borrador): quítelo de ese período para cargar su prima histórica, o liquídela allí.", "origen": "PERIODO", "tipo": "PRIMA", "liquidacion": { "id": 40, "estado": "BORRADOR", "origen": "SISTEMA", "…": "…" } } ],
      "advertencias": [ { "code": "FECHA_PAGO_PRIMA_POR_DEFECTO", "mensaje": "…" }, { "code": "PRIMA_INFERIOR_AL_MINIMO", "mensaje": "…", "base_implicita": 175090, "smlv": 1750905, "umbral": 1750905, "modalidad_pago": "FIJO", "dias_computados": 180 } ] }
  ],
  "advertencias": []
} }
```

Qué trae cada bloque:

- `prima.base_implicita`: valor × 360 ÷ días computados. Es la base mensual que "explica" la prima cargada; sirve para detectar un dígito de más o de menos, y la pantalla puede mostrarla como columna.
- `periodos.prima`: el período HISTORICO que ya existe para el semestre (o `null`).
- `fechas_limite.prima`: las fechas que se usan por defecto.
- `archivo`: igual que §12.2.

### 13.3 `POST liquidaciones/historico/prima` → 201 — permiso `liquidaciones.importar` (v1.12; antes `liquidaciones.editar`)

Mismo multipart. Con `sobrescribir = true`, las filas en `SOBRESCRIBIR` **reemplazan** la fila histórica del colaborador (queda con id nuevo). Sin él, un colaborador ya cargado es error `YA_CARGADO`.

```json
{ "message": "Histórico de prima 1° semestre 2026 cargado: 40 colaborador(es)",
  "data": { "…igual que validar…",
            "periodos": { "prima": { "id": 51, "tipo": "PRIMA", "anio": 2026, "semestre": 1, "descripcion": "Prima de servicios 1° semestre 2026 — histórico", "estado": "CERRADA", "origen": "HISTORICO", "total_colaboradores": 40, "…": "…" } },
            "resumen": { "…", "insertadas": 40 },
            "cargue": { "archivo": "tenants/5/importaciones/liquidaciones/historico_prima_2026_S1_20260922_153000_….csv", "nombre_original": "prima_junio_2026.csv", "cargado_por": 1, "cargado_at": "…", "filas": 40, "insertadas": 40, "sobrescritas": 0, "liq_prima_descontar_suspensiones": false },
            "filas": [ { "…", "fila_id": 812 } ] },
  "advertencias": [] }
```

El archivo se conserva en el disco `local` como soporte.

**Auditoría:** `IMPORTAR_HISTORICO_PRIMA` (módulo `LIQUIDACIONES`), con año, semestre, archivo, formato, resumen, id del período, ids de fila y códigos de advertencia.

**Errores:**

- 422 de validación: `errors.archivo`, `errors.anio` o `errors.semestre` (incluido el semestre sin terminar).
- 422 `HISTORICO_ARCHIVO_INVALIDO`, `HISTORICO_ARCHIVO_VACIO` o `HISTORICO_ARCHIVO_CON_ERRORES` (este último con `data`).
- 422 `CONFIG_LEGAL_INCOMPLETA`.
- 409 `COLABORADOR_EN_LIQUIDACION_SOLAPADA` (carrera con otro cargue o con el wizard).
- 403 `PERMISSION_DENIED`.

### 13.4 Códigos por fila

**Errores** (cualquiera bloquea todo el archivo). Se reutilizan estos de §12.4, con el mismo significado:

- `DOCUMENTO_REQUERIDO` y `DOCUMENTO_INVALIDO` (este solo en CSV);
- `EMPLEADO_NO_ENCONTRADO` y `EMPLEADO_ELIMINADO`;
- `DOCUMENTO_AMBIGUO` y `DOCUMENTO_DUPLICADO_EN_ARCHIVO`;
- `FECHA_INVALIDA` (fecha anterior al inicio del semestre o futura);
- `OBSERVACION_INVALIDA`;
- `YA_CARGADO` (con `existente{fila_id, periodo_id, origen, valor_final}`).

Además:

| Código | Cuándo | Extra |
|---|---|---|
| `PRIMA_VALOR_INVALIDO` | Vacío, 0, negativo o no numérico. En CSV, también fórmula, notación científica o valor entre paréntesis. | `columna` |
| `SIN_VINCULO_EN_EL_ANIO` | El colaborador no tiene días de vínculo en el **semestre**: se retiró antes, ingresó después o sus contratos no lo tocan. El nombre conserva "AÑO" por la convención de PR-L7 para los períodos semestrales; el mensaje dice "semestre". | — |
| `YA_LIQUIDADO_EN_SISTEMA` | Tres casos: (1) está en un período `PRIMA` **del sistema** que cruza el semestre, en `BORRADOR` (quitarlo de ese período o liquidarlo allí); (2) está en uno así en `CERRADA` (`origen = PERIODO`, descriptor en `liquidacion`); (3) tiene una liquidación final no anulada con retiro dentro del semestre que cubre los días computados y que pagó la prima (`origen = LIQUIDACION_FINAL`, con `origen_registro`). Si la final es de un contrato **anterior** al vigente (reingreso), no bloquea: advierte `LIQUIDACION_FINAL_CONTRATO_ANTERIOR`. | `origen`, … |

**Advertencias** (no bloquean y se guardan en la fila): Anexo A.1.4.

**Cruce con las liquidaciones finales del semestre (v1.7).** La misma matriz de §12.4 con el concepto `PRIMA`: una final del `SISTEMA` bloquea siempre; una `HISTORICO` bloquea solo si trae `liq_prima` con valor, advierte `CONCEPTO_PAGADO_EN_PERIODO` si no la pagó y `SIN_DESGLOSE_CON_PERIODO` si se cargó sin desglose.

### 13.5 Guía para la pantalla de cargue

Es la misma pantalla de §12.5, con dos cambios:

- **Selector de año y semestre:** solo semestres cerrados; hoy, de 2020-S1 a 2026-S1.
- **Columnas de la tabla:** las de prima (valor, fecha de pago, días del semestre y `base_implicita`).

Lo demás igual:

1. Descargar la plantilla (§13.1).
2. `validar` pinta `resumen` y `filas[]` con su `estado`, errores y advertencias. Si `periodos.prima` ya existe, avisar que las filas se **agregan** a ese histórico. En CSV, mostrar `archivo.formato`, `separador` y `codificacion`.
3. Mostrar el checkbox "Sobrescribir" solo si alguna fila trae `YA_CARGADO`.
4. **Cargar** queda habilitado solo con `con_error = 0`. Un 422 `HISTORICO_ARCHIVO_CON_ERRORES` repinta la tabla.
5. Tras el 201, enlazar al período (`data.periodos.prima.id`).
6. Para corregir: volver a subir con `sobrescribir`, quitar la fila (§3.3) o eliminar el período (§2.6). Ocultar Liquidar / Reabrir / Pagar / Anular pago cuando `origen = HISTORICO`.

**Dónde se ve el resultado:**

- listado de la pestaña Prima con la marca "Histórico" (filtros `?origen=` y `?semestre=`);
- desprendibles con `historico = true`, título "— registro histórico" y el texto "días de servicio del semestre" en el JSON (el PDF del colaborador no menciona el histórico, §6);
- ficha del colaborador en la pestaña Liquidación (`periodos[]`, §11.4);
- **wizard del mismo semestre:** convive con el histórico (`POST periodos` no lo cuenta como duplicado) y excluye a los ya cargados con `EN_LIQUIDACION_SOLAPADA` (`liquidacion.origen = HISTORICO`). Así nadie vuelve a pagar la prima de junio de 2026.

**Reglas que el usuario debe conocer (texto de ayuda):**

- Un archivo por semestre, y solo semestres terminados.
- Todo lo cargado queda pagado.
- Los días del semestre salen de los contratos. En un reingreso cuenta solo el último contrato; si el anterior tiene liquidación final, se advierte.
- Quien ya tiene ese semestre en el sistema no se puede cargar.
- Una sola fila con error impide el cargue completo.

### 13.6 cURL

```bash
# plantilla
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -o plantilla_prima.xlsx "$H/api/v1/tenant/liquidaciones/historico/prima/plantilla"
# simulación (Excel o CSV)
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -H "Accept: application/json" -F "archivo=@prima_junio_2026.csv" -F "anio=2026" -F "semestre=1" "$H/api/v1/tenant/liquidaciones/historico/prima/validar"
# cargue (todo o nada)
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -H "Accept: application/json" -F "archivo=@prima_junio_2026.csv" -F "anio=2026" -F "semestre=1" -F "sobrescribir=0" "$H/api/v1/tenant/liquidaciones/historico/prima"
# ver el histórico del semestre
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" "$H/api/v1/tenant/liquidaciones/periodos?tipo=PRIMA&anio=2026&semestre=1&origen=HISTORICO"
```

---

## 14. Histórico de vacaciones cargado desde Excel o CSV, un archivo por año (PR-L13)

**Por qué existe.** El histórico individual de §10.6 registra **una** vacación por petición. Un colaborador que ingresó en 2021 y disfrutó cuatro vacaciones antes del módulo aparece en "Turnos pendientes" con 75 días y estado `VENCIDA` hasta que se registren; con 80 colaboradores son cientos de `POST`. Este cargue las registra **un archivo por año de inicio del disfrute**, una fila por vacación (varias por colaborador), cruzando cada fila por cédula, con las mismas reglas que el individual.

**Qué crea.** Una fila de `vacaciones` por fila del archivo, exactamente como la de §10.6: `origen = HISTORICO`, `estado = PAGADA`, `fecha_liquidacion = fecha_inicio`, sin base salarial, con `valor_total = total_pagado = valor_pagado` del archivo (0 si la celda viene vacía) repartido como en §10.6, sujeta al EXCLUDE y consumiendo saldo por FIFO. Además trae lo que el individual deja vacío: `contrato_id`, `periodos_afectados` (el consumo FIFO real, en la forma de §10.5), `calendario_snapshot` (días no hábiles, sábado hábil, qué se derivó), `parametros_snapshot` (traza del archivo: ruta, nombre, fila, año, usuario, fecha, `liq_vacaciones_sabado_habil`, `valor_pagado` y `reparto_valor`) y `advertencias`. Al final, un solo refresco de `vacacion_acumulado` para todos los colaboradores del archivo. Nada más cambia: la nómina no lo neutraliza (esos días no tienen nómina en el módulo), sí cuenta sus fechas como novedad, el comprobante JSON es el "Registro histórico de vacaciones" (el PDF sale como "Liquidación de vacaciones", con los valores cuando hay `valor_pagado` y con guiones cuando no, §10.11) y se anula desde §10.10.

**El valor es informativo.** `valor_pagado` completa el registro del CST art. 187-3 (que pide la remuneración) y alimenta el listado, sus totales y el comprobante. No entra al saldo de días, a la base de cesantías o prima (esas bases solo leen vacaciones `SISTEMA`; los años anteriores se cargan con §12 y §13), a la nómina ni a la liquidación final.

**El año.** `anio` (2000 … año en curso) es el año de **`fecha_inicio`**: una vacación del 16 de diciembre de 2024 al 3 de enero de 2025 va en el archivo de 2024. Cada fila exige `fecha_inicio` dentro del año y no posterior a hoy.

**Fechas y días.** `fecha_inicio` es obligatoria y basta **una** de `fecha_fin` / `dias_habiles`:

- solo `dias_habiles` → el sistema calcula `fecha_fin` con el calendario de festivos y `liq_vacaciones_sabado_habil` (el inicio debe ser hábil);
- solo `fecha_fin` → el sistema cuenta los hábiles del rango;
- ambas → **el archivo manda** (es el registro de un hecho pasado) y, si el calendario cuenta otra cifra, solo advierte `VACACIONES_HABILES_DIFIEREN_DEL_CALENDARIO`.

Sin calendario de festivos del año, es error de fila `CALENDARIO_FESTIVOS_AUSENTE` **solo cuando hay que derivar algo**; con las dos columnas no se compara y solo se advierte.

**Flujo en dos pasos, todo o nada.** Igual que §12 y §13: (1) `POST …/validar` simula sin guardar nada y, además, **simula el saldo después del cargue** por colaborador (`saldo_antes` → `saldo_despues`) con las filas nuevas en memoria; (2) `POST …/historico/vacaciones` repite la validación dentro de la transacción y solo inserta si `resumen.con_error = 0`; con una sola fila con error responde 422 `HISTORICO_ARCHIVO_CON_ERRORES` con la tabla en `data` y no queda nada. La transacción toma un advisory lock **por tenant** (clave `30000`) y bloquea las filas de `empleados` del archivo, así que serializa con otros cargues de vacaciones y con la pestaña; una carrera residual con el EXCLUDE responde 409 `VACACIONES_SOLAPADAS`.

### 14.1 `GET liquidaciones/historico/vacaciones/plantilla?formato=xlsx|csv` — permiso `liquidaciones.importar` o `liquidaciones.ver`

Descarga `plantilla_historico_vacaciones.xlsx` (hoja **Historico** con cabeceras y una fila de ejemplo que hay que borrar, y hoja **Instrucciones**) o, con `?formato=csv`, `plantilla_historico_vacaciones.csv` (UTF-8 con BOM, primera línea `sep=;`, separador `;`, solo cabeceras y ejemplo). `formato` fuera de `xlsx` / `csv` → 422 `errors.formato`. Mismo lector que §12.1: cabeceras por nombre con alias, solo la primera hoja, Excel o CSV con las reglas de §12.1.

| Columna | Obligatoria | Regla |
|---|---|---|
| `documento` | **sí** (cabecera y celda) | Igual que §12.1. **La misma cédula puede repetirse** (una fila por vacación); lo que no puede es que dos filas del mismo colaborador se crucen en fechas (`RANGO_SOLAPADO_EN_ARCHIVO`). |
| `nombres` · `apellidos` | no | Igual que §12.1: informativos (v1.9), en B y C; el cruce es solo por `documento` y un nombre distinto solo advierte `NOMBRE_DIFIERE_DE_LA_FICHA`. |
| `fecha_inicio` | **sí** (cabecera y celda) | Primer día del disfrute. Fecha de Excel, `AAAA-MM-DD` o `DD/MM/AAAA` (día/mes). Dentro del año cargado y ≤ hoy. Alias: `inicio`, `desde`, `fecha_desde`, `inicio_vacaciones`, `fecha_inicio_vacaciones`, `fecha_inicio_disfrute`, `fecha_salida`. |
| `fecha_fin` | una de las dos (cabecera) | **Último día calendario** del disfrute (no el de regreso); ≥ `fecha_inicio`, puede ser del año siguiente. Vacía → la calcula el sistema. Alias: `fin`, `hasta`, `fecha_hasta`, `fin_vacaciones`, `fecha_fin_vacaciones`, `fecha_fin_disfrute`, `ultimo_dia`. |
| `dias_habiles` | una de las dos (cabecera) | **Entero** 1..120; nunca mayor que los días calendario del rango. Vacío → los cuenta el sistema. Alias: `dias`, `habiles`, `dias_disfrute`, `dias_de_disfrute`, `dias_disfrutados`, `dias_vacaciones`. |
| `dias_dinero` | no | 0..30 en múltiplos de 0,5 (CST 189). Vacío = 0. Alias: `dinero`, `dias_en_dinero`, `dias_compensados`, `compensados`, `dias_pagados_en_dinero`. |
| `valor_pagado` | no | Lo pagado en pesos por esa vacación, disfrute y días en dinero juntos: 0..999.999.999,99. Vacío o 0 = sin valor. Informativo. Alias: `valor`, `valor_total`, `total_pagado`, `valor_vacaciones`, `valor_de_vacaciones`, `valor_liquidado`, `remuneracion`. |
| `fecha_pago` | no | No futura; sin valor por defecto. Posterior al inicio → advertencia. Alias: `fecha_de_pago`, `pagado_el`, `fecha_pago_vacaciones`. |
| `observacion` | no | ≤ 500 caracteres; queda en `observacion` de la vacación. |

Máximo 1.000 filas y 5 MB. Detalle columna por columna, ejemplo verificado contra el calendario, CSV y errores comunes: [ESTRUCTURA_EXCEL_HISTORICO_VACACIONES.md](ESTRUCTURA_EXCEL_HISTORICO_VACACIONES.md).

### 14.2 `POST liquidaciones/historico/vacaciones/validar` → 200 — permiso `liquidaciones.importar` (v1.12; antes `liquidaciones.editar`)

Multipart: `archivo` (`.xlsx` / `.xls` / `.csv`), `anio` y `sobrescribir` (opcional). No guarda nada ni audita.

```json
{ "data": {
  "anio": 2024, "sobrescribir": false,
  "archivo": { "nombre": "vacaciones_2024.csv", "formato": "CSV", "separador": ";", "codificacion": "WINDOWS-1252", "filas_leidas": 3, "cabeceras_ignoradas": ["cargo"] },
  "parametros": { "liq_vacaciones_sabado_habil": true, "dias_vacaciones_anuales": 15, "anios_sin_calendario": [] },
  "resumen": { "filas": 3, "validas": 2, "a_sobrescribir": 0, "con_error": 1, "colaboradores": 2, "total_dias_habiles": 21, "total_dias_dinero": 7.5, "total_valor_pagado": 1061667, "advertencias": 2 },
  "filas": [
    { "fila": 2, "estado": "OK", "documento": "1012345678", "nombres": "Carlos", "apellidos": "Martínez",
      "empleado": { "id": 7, "nombre_completo": "Carlos Martínez", "documento": "1.012.345.678", "modalidad_pago": "FIJO", "fecha_ingreso": "2021-03-15", "fecha_retiro": null, "estado": true },
      "vacacion": { "fecha_inicio": "2024-03-04", "fecha_fin": "2024-03-20", "fecha_fin_calculada": true, "dias_habiles": 15, "dias_habiles_calculados": false, "dias_calendario": 17, "dias_dinero": 7.5,
                   "valor_pagado": 1061667, "valor_dia": 43333.35, "valor_disfrute": 736666.9, "valor_dinero": 325000.1, "reparto_valor": "PROPORCIONAL_A_DIAS",
                   "fecha_pago": null, "contrato_id": 15,
                   "dias_no_habiles": [ { "fecha": "2024-03-10", "motivo": "DOMINGO" }, { "fecha": "2024-03-17", "motivo": "DOMINGO" } ] },
      "saldo": { "periodos_afectados": [
                   { "periodo": 1, "inicio": "2021-03-15", "fin": "2022-03-14", "completo": true, "dias_generados": 15, "dias_disfrute": 15, "dias_dinero": 0, "saldo_restante": 0 },
                   { "periodo": 2, "inicio": "2022-03-15", "fin": "2023-03-14", "completo": true, "dias_generados": 15, "dias_disfrute": 0, "dias_dinero": 7.5, "saldo_restante": 7.5 } ],
                 "dias_sin_saldo": { "disfrute": 0, "dinero": 0 } },
      "observacion": "Compensó 7,5 días por escrito", "existentes": [], "errores": [], "advertencias": [] },
    { "fila": 3, "estado": "OK", "documento": "1012345678", "empleado": { "…": "…" },
      "vacacion": { "fecha_inicio": "2024-09-02", "fecha_fin": "2024-09-07", "fecha_fin_calculada": false, "dias_habiles": 6, "dias_habiles_calculados": false, "dias_calendario": 6,
                   "valor_pagado": 0, "valor_dia": 0, "valor_disfrute": 0, "valor_dinero": 0, "reparto_valor": "SIN_VALOR", "…": "…" },
      "saldo": { "periodos_afectados": [ { "periodo": 2, "…": "…", "dias_disfrute": 6, "saldo_restante": 1.5 } ], "dias_sin_saldo": { "disfrute": 0, "dinero": 0 } },
      "observacion": null, "existentes": [], "errores": [], "advertencias": [] },
    { "fila": 4, "estado": "ERROR", "documento": "52000002", "empleado": { "…": "…" },
      "vacacion": { "fecha_inicio": "2024-02-05", "fecha_fin": "2024-02-23", "…": "…" }, "saldo": null, "existentes": [],
      "errores": [ { "code": "VACACIONES_HISTORICO_EN_NOMINA", "mensaje": "El disfrute 2024-02-05 a 2024-02-23 cruza nóminas del colaborador ya registradas en el sistema: …", "nominas": [ { "nomina_id": 40, "nomina_empleado_id": 811, "etiqueta": "Febrero 2024", "fecha_inicio": "2024-02-01", "fecha_fin": "2024-02-29", "estado_nomina": "CERRADA", "estado_fila": "LIQUIDADO" } ] } ],
      "advertencias": [] }
  ],
  "colaboradores": [
    { "empleado_id": 7, "documento": "1012345678", "nombre_completo": "Carlos Martínez", "filas": [2, 3],
      "saldo_antes":   { "dias_generados": 82.5, "dias_disfrutados": 0, "dias_compensados": 0, "dias_disponibles": 82.5, "dias_disponibles_exigibles": 75, "dias_causados_periodo_actual": 7.5, "dias_dinero_max": 37.5, "fecha_vencimiento": "2023-03-14", "dias_para_vencimiento": -1281, "estado_vencimiento": "VENCIDA", "elegible": true, "motivo_no_elegible": null },
      "saldo_despues": { "dias_generados": 82.5, "dias_disfrutados": 21, "dias_compensados": 7.5, "dias_disponibles": 54, "dias_disponibles_exigibles": 46.5, "dias_causados_periodo_actual": 7.5, "dias_dinero_max": 22.5, "fecha_vencimiento": "2024-03-14", "dias_para_vencimiento": -915, "estado_vencimiento": "VENCIDA", "elegible": true, "motivo_no_elegible": null },
      "advertencias": [ { "code": "VACACIONES_ACUMULACION_MAYOR_2_ANIOS", "mensaje": "…", "dias_exigibles": 46.5 } ] },
    { "empleado_id": 9, "documento": "52000002", "nombre_completo": "…", "filas": [4], "saldo_antes": { "…": "…" }, "saldo_despues": null, "advertencias": [] }
  ],
  "advertencias": []
} }
```

Qué trae cada bloque:

- `vacacion.fecha_fin_calculada` / `dias_habiles_calculados`: qué derivó el sistema; `dias_no_habiles[]` explica el conteo.
- `vacacion.valor_pagado`: lo leído del archivo (0 si la celda viene vacía; `null` si la celda es inválida). `valor_disfrute`, `valor_dinero` y `valor_dia` son el reparto que se guardaría y `reparto_valor` dice cómo se hizo: `SIN_VALOR`, `SOLO_DISFRUTE` (sin días en dinero) o `PROPORCIONAL_A_DIAS` (con días en dinero, al mismo valor día). Los cuatro van en `null` si la fila no tiene un rango válido. `resumen.total_valor_pagado` suma las filas cargables.
- `existentes[]` (filas `YA_CARGADO` o `SOBRESCRIBIR`): las históricas que se reemplazarían, con su `valor_total`.
- `saldo` (por fila): a qué períodos de causación se imputaría la vacación (misma forma que `periodos_afectados` de §10.5) y cuánto no cabe (`dias_sin_saldo`). `null` en filas con error.
- `colaboradores[]`: `saldo_antes` (estado actual) y `saldo_despues` (simulado con las filas válidas del archivo; `null` si el colaborador no tiene ninguna fila cargable) con los mismos campos del acumulado (§10.1); `advertencias` de la causación, y en `VACACIONES_CONSUMO_SIN_SALDO` / `VACACIONES_PREVIAS_AL_COMPUTO` cada vacación del archivo viene con `fila` (y `vacacion_id: null`).
- `parametros.anios_sin_calendario`: años del rango sin calendario de festivos generado (informativo cuando no bloquea).
- `archivo`: igual que §12.2.

### 14.3 `POST liquidaciones/historico/vacaciones` → 201 — permiso `liquidaciones.importar` (v1.12; antes `liquidaciones.editar`)

Mismo multipart. Con `sobrescribir = true`, las filas en `SOBRESCRIBIR` **reemplazan** las vacaciones históricas que crucen sus fechas (se borran, todas antes de insertar, y la nueva queda con id nuevo). Sin él, es error `YA_CARGADO`. Nunca se toca una vacación `SISTEMA` ni `LIQUIDACION_FINAL` (`YA_LIQUIDADO_EN_SISTEMA`).

```json
{ "message": "Histórico de vacaciones 2024 cargado: 2 vacación(es) de 1 colaborador(es)",
  "data": { "…igual que validar…",
            "resumen": { "…", "insertadas": 2 },
            "filas": [ { "…", "vacacion_id": 812, "numero_comprobante": "VAC-812", "saldo": { "…consumo real…" } } ],
            "colaboradores": [ { "…", "saldo_despues": { "…real, ya refrescado en vacacion_acumulado…" } } ],
            "cargue": { "archivo": "tenants/5/importaciones/liquidaciones/historico_vacaciones_2024_20260928_153000_….csv", "nombre_original": "vacaciones_2024.csv", "cargado_por": 1, "cargado_at": "…", "filas": 2, "insertadas": 2, "sobrescritas": 0, "total_valor_pagado": 1061667, "liq_vacaciones_sabado_habil": true } },
  "advertencias": [] }
```

El archivo se conserva en el disco `local` como soporte; `parametros_snapshot` de cada vacación apunta a él y a su fila.

**Auditoría:** `IMPORTAR_HISTORICO_VACACIONES` (módulo `LIQUIDACIONES`), con año, archivo, formato, resumen, ids de las vacaciones creadas y su `valor_pagado`, las históricas reemplazadas por fila (con su `valor_total`), el saldo final por colaborador y los códigos de advertencia.

**Errores:**

- 422 de validación: `errors.archivo` o `errors.anio`.
- 422 `HISTORICO_ARCHIVO_INVALIDO`, `HISTORICO_ARCHIVO_VACIO`, `HISTORICO_ANIO_INVALIDO` o `HISTORICO_ARCHIVO_CON_ERRORES` (este último con `data`).
- 422 `CONFIG_LEGAL_INCOMPLETA`.
- 409 `VACACIONES_SOLAPADAS` (carrera con la pestaña u otro cargue).
- 403 `PERMISSION_DENIED`.

### 14.4 Códigos por fila

**Errores** (cualquiera bloquea todo el archivo). Se reutilizan estos de §12.4: `DOCUMENTO_REQUERIDO`, `DOCUMENTO_INVALIDO` (CSV), `EMPLEADO_NO_ENCONTRADO`, `EMPLEADO_ELIMINADO`, `DOCUMENTO_AMBIGUO`, `OBSERVACION_INVALIDA` y `YA_CARGADO` (aquí con `existentes[]`: las vacaciones históricas que cruzan la fila). **No** existe `DOCUMENTO_DUPLICADO_EN_ARCHIVO`: varias filas por cédula son válidas.

| Código | Cuándo | Extra |
|---|---|---|
| `FECHA_INVALIDA` | `fecha_inicio` vacía, no interpretable, fuera del año cargado o posterior a hoy; `fecha_fin` anterior a `fecha_inicio`; `fecha_pago` futura. | `columna` |
| `VACACIONES_DIAS_INVALIDOS` | `dias_habiles` no entero, < 1, > 120 o mayor que los días calendario; `dias_dinero` < 0, > 30 o no múltiplo de 0,5; fila sin `fecha_fin` ni `dias_habiles`; rango sin ningún día hábil. | `columna`, `dias_habiles?`, `dias_calendario?` |
| `VACACIONES_VALOR_INVALIDO` | `valor_pagado` no numérico, negativo o mayor que 999.999.999,99; en CSV, además, fórmula, notación científica o número entre paréntesis. La celda vacía **no** es error. | `columna` |
| `VACACIONES_INICIO_NO_HABIL` | Hay que calcular `fecha_fin` y `fecha_inicio` cae en domingo, festivo o sábado no hábil (no se puede contar desde ahí). Con `fecha_fin` en el archivo es solo advertencia. | `fecha_inicio`, `motivo`, `sabado_habil`, `columna` |
| `CALENDARIO_FESTIVOS_AUSENTE` | Hay que derivar `fecha_fin` o `dias_habiles` y el año del rango no tiene calendario generado. Con las dos columnas es solo advertencia. | `anios[]`, `columna` |
| `VACACIONES_FUERA_DE_CONTRATO` | El rango no toca ningún contrato del colaborador (sin contratos: fuera de `fecha_ingreso`..`fecha_retiro`). Retirados e inactivos **sí** se cargan. | `fecha_inicio`, `fecha_fin`, `contratos[]` |
| `VACACIONES_HISTORICO_EN_NOMINA` | El rango cruza una fila de nómina del colaborador (cualquier estado): esos días ya los trató la nómina. **No aplica a nóminas importadas** (`origen = IMPORTACION`, PR-P1: el histórico cargado por archivo no trató esos días; su valor de vacaciones va en sueldo o jornales). | `nominas[]` |
| `YA_LIQUIDADO_EN_SISTEMA` | El rango cruza una vacación viva `SISTEMA` o `LIQUIDACION_FINAL`. | `origen = VACACION`, `vacacion{id, numero_comprobante, origen, estado, fecha_inicio, fecha_fin, dias_habiles, dias_dinero, valor_total}` |
| `RANGO_SOLAPADO_EN_ARCHIVO` | Dos filas del mismo colaborador se cruzan en fechas (en ambas). | `filas[]` |

**Advertencias** (no bloquean y se guardan en la fila): Anexo A.1.5.

### 14.5 Guía para la pantalla de cargue

Es la misma pantalla de §12.5 / §13.5 con estos cambios:

- **Selector de año** (2000 … año en curso) con el texto "año en que iniciaron las vacaciones".
- **Columnas de la tabla:** `fecha_inicio`, `fecha_fin` (con la marca "calculada" cuando `fecha_fin_calculada`), `dias_habiles` (ídem con `dias_habiles_calculados`), `dias_dinero`, `valor_pagado` (vacío si es 0; con `reparto_valor = PROPORCIONAL_A_DIAS`, un tooltip con `valor_disfrute`, `valor_dinero` y `valor_dia`), `fecha_pago`, y un tooltip con `dias_no_habiles[]`. En el pie, `resumen.total_valor_pagado`.
- **Panel por colaborador** (`colaboradores[]`): `saldo_antes.dias_disponibles_exigibles` → `saldo_despues.dias_disponibles_exigibles`, el `estado_vencimiento` antes y después, y sus advertencias (`VACACIONES_CONSUMO_SIN_SALDO` con la `fila` que se pasa; `VACACIONES_PREVIAS_AL_COMPUTO` cuando una vacación es de un vínculo anterior y no consume saldo).
- Mostrar el checkbox "Sobrescribir" solo si alguna fila trae `YA_CARGADO`; listar `existentes[]` para que el usuario vea qué se reemplaza.
- **Cargar** queda habilitado solo con `con_error = 0`. Un 422 `HISTORICO_ARCHIVO_CON_ERRORES` repinta la tabla.
- Tras el 201, enlazar a `GET liquidaciones/vacaciones?origen=HISTORICO&desde=&hasta=` (§10.7) y refrescar "Turnos pendientes" (§10.1).
- Para corregir: anular la vacación histórica (§10.10, se anula directamente desde `PAGADA`) o reenviar con `sobrescribir`. No hay edición.

**Reglas que el usuario debe conocer (texto de ayuda):**

- Un archivo por año; el año es el de la fecha de inicio. Una fila por vacación; un colaborador puede tener varias.
- Cargar el histórico **antes** de liquidar vacaciones nuevas en la pestaña: el FIFO imputa por fecha y un histórico posterior no reescribe los `periodos_afectados` de una vacación del sistema ya liquidada (el acumulado sí queda bien).
- `fecha_fin` es el último día del disfrute, no el de regreso. Si vienen fecha fin y días, manda el archivo.
- Quien nunca salió a vacaciones **no se toca**: su saldo vencido es real.
- Todo lo cargado queda `PAGADA`; las fechas no pueden cruzar nóminas del sistema.
- El valor pagado es opcional. Es la cifra total que se pagó por esa vacación y solo sirve de registro: no cambia saldos, cesantías, prima ni nómina. Si no se conoce, la celda va vacía.

### 14.6 cURL

```bash
# plantilla (xlsx | csv)
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -o plantilla_vacaciones.xlsx "$H/api/v1/tenant/liquidaciones/historico/vacaciones/plantilla"
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -o plantilla_vacaciones.csv  "$H/api/v1/tenant/liquidaciones/historico/vacaciones/plantilla?formato=csv"
# simulación (Excel o CSV)
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -H "Accept: application/json" -F "archivo=@vacaciones_2024.csv" -F "anio=2024" "$H/api/v1/tenant/liquidaciones/historico/vacaciones/validar"
# cargue (todo o nada)
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -H "Accept: application/json" -F "archivo=@vacaciones_2024.csv" -F "anio=2024" -F "sobrescribir=0" "$H/api/v1/tenant/liquidaciones/historico/vacaciones"
# ver lo cargado
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" "$H/api/v1/tenant/liquidaciones/vacaciones?origen=HISTORICO&desde=2024-01-01&hasta=2024-12-31"
```

---

## 15. Histórico de liquidaciones finales cargado desde Excel o CSV, un archivo por año (PR-L14)

> Plan y decisiones: [PLAN_HISTORICO_LIQUIDACION_FINAL.md](PLAN_HISTORICO_LIQUIDACION_FINAL.md). Formato del archivo, columna por columna: [ESTRUCTURA_EXCEL_HISTORICO_LIQUIDACION_FINAL.md](ESTRUCTURA_EXCEL_HISTORICO_LIQUIDACION_FINAL.md). Migración: `2026_09_29_000001_add_origen_to_liquidaciones` (columna `liquidaciones.origen`, default `SISTEMA`).

```
GET  liquidaciones/historico/finales/plantilla?formato=xlsx|csv   (ver)     plantilla con cabeceras y una fila de ejemplo
POST liquidaciones/historico/finales/validar                      (editar)  dry run: tabla de filas, nada persistido
POST liquidaciones/historico/finales                              (editar)  → 201 | 422 todo o nada
```

Lo cargado se consulta, imprime, comparte y elimina por las rutas de la pestaña (§11): `GET liquidaciones/finales?origen=HISTORICO`, `GET …/{id}`, `GET …/{id}/comprobante/pdf`, `DELETE …/{id}`.

**Por qué existe.** La pestaña Liquidación (§11) **calcula** la liquidación con el salario de la ficha y las nóminas cerradas del sistema: no sirve para una liquidación de 2021 que ya se pagó. Sin el histórico, la ficha de un ex-colaborador no muestra su liquidación, el sistema deja volver a liquidar un contrato ya pagado por fuera, y los cargues de cesantías y prima no saben qué se pagó al retiro.

**Qué crea.** Una fila de `liquidaciones` por fila del archivo, con `origen = HISTORICO` y `estado = PAGADA`, y un `liquidacion_detalle` por cada concepto con valor, con los mismos `codigo`, orden y tipo de las liquidaciones del sistema. `total_pagado = total_neto`, `aprobado_at` = momento del cargue, `calculo_hash` = huella propia de la fila (la misma liquidación cargada desde otro archivo da la misma huella) y la traza del archivo en `parametros_snapshot`. El número del comprobante es `LIQ-{n}`, el consecutivo de la empresa, como en las del sistema.

**Lo que no hace.** Es un registro, no una operación: **no** termina contratos, **no** escribe el retiro ni inactiva al colaborador, **no** salda préstamos (`ded_prestamos` es solo una cifra), **no** crea la vacación compensada, **no** toca `vacacion_acumulado` y **no** recalcula nada. Tampoco certifica que la liquidación se calculó bien: certifica que se pagó esa cifra.

**El año.** `anio` (2000 … año en curso) es el año de **`fecha_retiro`**. Cada fila exige `fecha_retiro` dentro del año y no posterior a hoy.

**Total de control.** El desglose es opcional, `neto_pagado` es obligatorio y debe ser lo pagado menos lo descontado. Es la defensa contra la fila corrida o la columna omitida:

| Diferencia entre el neto calculado y el del archivo | Resultado |
|---|---|
| Ninguna (≤ 0,005) | Se carga. |
| Hasta 1 peso | Advertencia `NETO_DIFIERE_POR_REDONDEO`; se guarda el neto **calculado** (los CHECK de la tabla exigen igualdad exacta) y el del archivo queda en `historico.neto_archivo`. |
| Más de 1 peso | Error `NETO_NO_CUADRA`. |
| Lo descontado supera lo pagado | Error `NETO_NEGATIVO`. |
| Fila sin ningún concepto y `neto_pagado > 0` | Se carga con un único concepto `OTRO_DEVENGADO` llamado "Liquidación de prestaciones sociales" y la advertencia `LIQUIDACION_SIN_DESGLOSE`. |

**El contrato.** Se enlaza el contrato `TERMINADO` cuya `fecha_terminacion` es exactamente `fecha_retiro` (`contrato_enlace = EXACTO`). Si ninguno coincide, la fila **se carga sin contrato** (`SIN_CONTRATO`, advertencia `LIQUIDACION_SIN_CONTRATO`) y `fecha_ingreso` pasa a ser obligatoria (decisión del usuario, 2026-09-28). Un colaborador sin contratos cuya ficha registra ese retiro usa las fechas de la ficha (`FICHA`). Con contrato enlazado manda la fecha de inicio del contrato; el tipo de contrato y el salario salen del archivo y, si no vienen, del contrato. Una liquidación enlazada impide volver a liquidar ese contrato desde la pestaña; una cargada sin contrato no.

**Flujo en dos pasos, todo o nada.** Igual que §12-§14: (1) `POST …/validar` simula sin guardar nada; (2) `POST …/historico/finales` repite la validación dentro de la transacción y solo inserta si `resumen.con_error = 0`. La transacción toma un advisory lock **por tenant** (clave `40000`), los de los períodos del año (cesantías y las dos primas, para serializarse con esos cargues) y bloquea las filas de `empleados` del archivo; una carrera residual con la pestaña cae en los únicos parciales y responde 409 `LIQUIDACION_CONTRATO_YA_LIQUIDADO`.

### 15.1 `GET liquidaciones/historico/finales/plantilla?formato=xlsx|csv` — permiso `liquidaciones.importar` o `liquidaciones.ver`

Descarga `plantilla_historico_liquidaciones_finales.xlsx` (hoja **Historico** con cabeceras y una fila de ejemplo que hay que borrar, y hoja **Instrucciones**) o, con `?formato=csv`, `plantilla_historico_liquidaciones_finales.csv` (UTF-8 con BOM, primera línea `sep=;`, separador `;`). `formato` fuera de `xlsx` / `csv` → 422 `errors.formato`. Mismo lector que §12.1.

| Columna | Obligatoria | Regla |
|---|---|---|
| `documento` | **sí** (cabecera y celda) | Igual que §12.1. La misma cédula puede repetirse con fechas de retiro distintas. |
| `nombres` · `apellidos` | no | Igual que §12.1: informativos (v1.9), en B y C; el cruce es solo por `documento` y un nombre distinto solo advierte `NOMBRE_DIFIERE_DE_LA_FICHA`. |
| `fecha_retiro` | **sí** (cabecera y celda) | Último día del contrato. Dentro del año cargado y ≤ hoy. |
| `motivo_retiro` | no | Código o etiqueta del catálogo de §11.3. Vacío → `OTRO` + advertencia. |
| `fecha_ingreso` | condicional | Obligatoria solo si ningún contrato termina en `fecha_retiro`. ≤ `fecha_retiro`. |
| `tipo_contrato` | no | `INDEFINIDO`, `TERMINO_FIJO`, `OBRA_LABOR` o su nombre. |
| `salario_base` | no | Último salario mensual. Informativo. |
| `liq_salario_pendiente` · `liq_cesantias` · `liq_intereses` · `liq_prima` · `liq_vacaciones` · `liq_indemnizacion` · `liq_otros_devengados` | no | Lo pagado por concepto: 0..999.999.999,99. Vacío = 0 = el concepto no se pagó. |
| `liq_vacaciones_dias` | no | Días compensados (0..999,99; admite `17,5`). Informativo; sin `liq_vacaciones` no se registran. |
| `ded_salud` · `ded_pension` · `ded_prestamos` · `ded_otras` | no | Lo descontado, **en positivo**. |
| `neto_pagado` | **sí** (cabecera y celda) | Total de control. |
| `fecha_pago` | no | No futura. Vacía → `fecha_retiro` + advertencia (una `PAGADA` exige fecha). |
| `metodo_pago` | no | `TRANSFERENCIA`, `EFECTIVO`, `CHEQUE` o su nombre. |
| `referencia_pago` | no | ≤ 100 caracteres. |
| `observacion` | no | ≤ 500 caracteres. **Se imprime en el PDF del colaborador.** |

Máximo 1.000 filas y 5 MB. **Los prefijos `liq_` / `ded_` son deliberados:** los lectores de cesantías y prima aceptan `cesantias`, `valor_cesantias`, `prima`, `valor_prima`, `valor_pagado` y `valor` como nombres de sus columnas obligatorias; con esos nombres un archivo de liquidaciones subido a la pantalla equivocada se cargaría como cesantías consignadas. Así, un archivo en la pantalla que no es responde 422 `HISTORICO_ARCHIVO_INVALIDO` (`CABECERAS_FALTANTES`) en las cuatro.

### 15.2 `POST liquidaciones/historico/finales/validar` → 200 — permiso `liquidaciones.importar` (v1.12; antes `liquidaciones.editar`)

Multipart: `archivo` (`.xlsx` / `.xls` / `.csv`), `anio` y `sobrescribir` (opcional). No guarda nada ni audita.

```json
{ "data": {
  "anio": 2023, "sobrescribir": false,
  "archivo": { "nombre": "liquidaciones_2023.xlsx", "formato": "XLSX", "separador": null, "codificacion": null, "filas_leidas": 3, "cabeceras_ignoradas": ["cargo"] },
  "resumen": { "filas": 3, "validas": 2, "a_sobrescribir": 0, "con_error": 1, "colaboradores": 3, "sin_contrato": 1, "sin_desglose": 1,
               "total_devengado": 5963824, "total_deducciones": 234666, "total_neto": 5729158, "advertencias": 7 },
  "filas": [
    { "fila": 2, "estado": "OK", "documento": "52000001", "nombres": "Ana", "apellidos": "Prueba",
      "empleado": { "id": 8, "nombre_completo": "Ana Prueba", "documento": "52.000.001", "modalidad_pago": "FIJO", "fecha_ingreso": "2021-02-01", "fecha_retiro": "2023-06-30", "estado": false },
      "liquidacion": {
        "fecha_retiro": "2023-06-30", "fecha_ingreso": "2021-02-01", "fecha_ingreso_origen": "CONTRATO", "dias_servicio": 870,
        "motivo_retiro": "DESPIDO_SIN_JUSTA_CAUSA", "motivo_etiqueta": "Despido sin justa causa", "motivo_por_defecto": false, "indemniza": true,
        "tipo_contrato": "INDEFINIDO", "tipo_contrato_origen": "CONTRATO", "tipo_contrato_asumido": false,
        "salario_base": 1300000, "salario_base_origen": "ARCHIVO",
        "contrato_id": 21, "contrato_enlace": "EXACTO",
        "conceptos": {
          "devengados":  [ { "codigo": "SALARIO_PENDIENTE", "nombre": "Salario pendiente", "valor": 433333 }, { "codigo": "CESANTIAS", "nombre": "Cesantías", "valor": 720303 },
                           { "codigo": "INTERESES_CESANTIAS", "nombre": "Intereses de cesantías", "valor": 43218 }, { "codigo": "PRIMA", "nombre": "Prima de servicios", "valor": 720303 },
                           { "codigo": "VACACIONES", "nombre": "Vacaciones compensadas", "valor": 346667, "dias": 8 }, { "codigo": "INDEMNIZACION", "nombre": "Indemnización", "valor": 2450000 } ],
          "deducciones": [ { "codigo": "SALUD", "nombre": "Salud", "valor": 17333 }, { "codigo": "PENSION", "nombre": "Pensión", "valor": 17333 }, { "codigo": "PRESTAMO", "nombre": "Préstamos", "valor": 200000 } ] },
        "totales": { "total_devengado": 4713824, "total_deducciones": 234666, "total_neto": 4479158, "neto_archivo": 4479158, "diferencia": 0 },
        "sin_desglose": false,
        "fecha_pago": "2023-07-05", "fecha_pago_por_defecto": false, "metodo_pago": "CHEQUE", "referencia_pago": "CH-4471" },
      "observacion": null, "existentes": [], "errores": [],
      "advertencias": [ { "code": "PAGO_POSTERIOR_AL_RETIRO", "mensaje": "…", "fecha_pago": "2023-07-05", "fecha_retiro": "2023-06-30", "dias": 5 },
                        { "code": "PRESTAMO_VIGENTE_NO_SALDADO", "mensaje": "…", "prestamos": [ { "prestamo_id": 90, "saldo_pendiente": 350000 } ] } ] },
    { "fila": 3, "estado": "OK", "documento": "52000002", "empleado": { "…": "…" },
      "liquidacion": {
        "fecha_retiro": "2023-11-30", "fecha_ingreso": "2023-05-02", "fecha_ingreso_origen": "ARCHIVO", "dias_servicio": 209,
        "motivo_retiro": "OTRO", "motivo_etiqueta": "Otro", "motivo_por_defecto": true, "indemniza": false,
        "tipo_contrato": "INDEFINIDO", "tipo_contrato_origen": "MANUAL", "tipo_contrato_asumido": true,
        "salario_base": null, "salario_base_origen": "DESCONOCIDO",
        "contrato_id": null, "contrato_enlace": "SIN_CONTRATO",
        "conceptos": { "devengados": [ { "codigo": "OTRO_DEVENGADO", "nombre": "Liquidación de prestaciones sociales", "valor": 1250000 } ], "deducciones": [] },
        "totales": { "total_devengado": 1250000, "total_deducciones": 0, "total_neto": 1250000, "neto_archivo": 1250000, "diferencia": 0 },
        "sin_desglose": true,
        "fecha_pago": "2023-11-30", "fecha_pago_por_defecto": true, "metodo_pago": null, "referencia_pago": null },
      "observacion": "Solo se conserva el recibo por el total", "existentes": [], "errores": [],
      "advertencias": [ { "code": "MOTIVO_RETIRO_POR_DEFECTO", "mensaje": "…" }, { "code": "FECHA_PAGO_LIQUIDACION_POR_DEFECTO", "mensaje": "…" }, { "code": "LIQUIDACION_SIN_DESGLOSE", "mensaje": "…" },
                        { "code": "LIQUIDACION_SIN_CONTRATO", "mensaje": "…" }, { "code": "TIPO_CONTRATO_ASUMIDO", "mensaje": "…" } ] },
    { "fila": 4, "estado": "ERROR", "documento": "1012345678", "empleado": { "…": "…" },
      "liquidacion": { "fecha_retiro": "2023-08-15", "…": "…",
                       "totales": { "total_devengado": 1000000, "total_deducciones": 200000, "total_neto": 800000, "neto_archivo": 1000000, "diferencia": 200000 } },
      "observacion": null, "existentes": [],
      "errores": [ { "code": "NETO_NO_CUADRA", "mensaje": "El neto_pagado del archivo ($1.000.000) no es lo pagado menos lo descontado ($1.000.000 − $200.000 = $800.000): diferencia de $200.000. Revise que no falte una columna o que la fila no esté corrida.",
                     "columna": "neto_pagado", "total_devengado": 1000000, "total_deducciones": 200000, "calculado": 800000, "archivo": 1000000, "diferencia": 200000 } ],
      "advertencias": [] }
  ],
  "advertencias": []
} }
```

Qué trae cada bloque:

- `resumen`: `colaboradores` cuenta las personas que el archivo cruzó, con o sin error (un colaborador con dos retiros es uno); `sin_contrato` y `sin_desglose` cuentan filas cargables; los tres totales suman **solo** las filas cargables (`OK` y `SOBRESCRIBIR`).
- `liquidacion.*_origen`, `motivo_por_defecto`, `tipo_contrato_asumido`, `fecha_pago_por_defecto`: qué puso el sistema y de dónde lo sacó, para que la tabla lo marque. `salario_base` es `null` cuando nadie lo informó.
- `liquidacion.conceptos`: los conceptos con valor, en el orden del comprobante. `dias` solo en `VACACIONES`.
- `liquidacion.totales`: lo calculado desde los conceptos frente a `neto_archivo`. `null` si alguna celda de valor es inválida (no se puede sumar).
- `existentes[]` (filas `YA_CARGADO` o `SOBRESCRIBIR`): las liquidaciones históricas que se reemplazarían: `{id, numero_comprobante, origen, estado, fecha_retiro, contrato_id, total_devengado, total_deducciones, total_neto, conceptos{codigo: valor}}`.
- `archivo`: igual que §12.2.

### 15.3 `POST liquidaciones/historico/finales` → 201 — permiso `liquidaciones.importar` (v1.12; antes `liquidaciones.editar`)

Mismo multipart. Con `sobrescribir = true`, las filas en `SOBRESCRIBIR` **reemplazan** la liquidación histórica del mismo contrato o de la misma fecha de retiro: se borra (cabecera y detalles, todas antes de insertar) y la nueva queda con **id y número `LIQ-` nuevos**. Sin él, es error `YA_CARGADO`. Nunca se toca una liquidación del `SISTEMA` (`YA_LIQUIDADO_EN_SISTEMA`, también con `sobrescribir`).

```json
{ "message": "Histórico de liquidaciones finales 2023 cargado: 2 liquidación(es) de 2 colaborador(es)",
  "data": { "…igual que validar…",
            "resumen": { "…", "insertadas": 2 },
            "filas": [ { "…", "liquidacion": { "…", "id": 41, "numero_comprobante": "LIQ-41" } } ],
            "cargue": { "archivo": "tenants/5/importaciones/liquidaciones/historico_liquidacion_final_2023_20260929_101500_….xlsx", "nombre_original": "liquidaciones_2023.xlsx",
                        "cargado_por": 1, "cargado_at": "…", "filas": 2, "insertadas": 2, "sobrescritas": 0, "total_neto": 5729158 } },
  "advertencias": [] }
```

El archivo se conserva en el disco `local` como soporte; `parametros_snapshot` de cada liquidación apunta a él y a su fila.

**Auditoría:** `IMPORTAR_HISTORICO_LIQUIDACION_FINAL` (módulo `LIQUIDACIONES`), con año, archivo, formato, resumen, y por fila `{fila, empleado_id, liquidacion_id, numero_comprobante, estado, fecha_retiro, contrato_id, contrato_enlace, total_neto, reemplazadas[]}` (las reemplazadas ya no existen: ahí queda lo que tenían, concepto por concepto) y los códigos de advertencia.

**Errores:**

- 422 de validación: `errors.archivo` o `errors.anio`.
- 422 `HISTORICO_ARCHIVO_INVALIDO`, `HISTORICO_ARCHIVO_VACIO`, `HISTORICO_ANIO_INVALIDO` o `HISTORICO_ARCHIVO_CON_ERRORES` (este último con `data`).
- 409 `LIQUIDACION_CONTRATO_YA_LIQUIDADO` (carrera con la pestaña u otro cargue): volver a validar.
- 403 `PERMISSION_DENIED`.

### 15.4 Códigos por fila

**Errores** (cualquiera bloquea todo el archivo). Se reutilizan estos de §12.4: `DOCUMENTO_REQUERIDO`, `DOCUMENTO_INVALIDO` (CSV), `EMPLEADO_NO_ENCONTRADO`, `EMPLEADO_ELIMINADO`, `DOCUMENTO_AMBIGUO`, `OBSERVACION_INVALIDA` y `YA_CARGADO` (aquí con `existentes[]`). **No** existe `DOCUMENTO_DUPLICADO_EN_ARCHIVO`: varias filas por cédula son válidas.

| Código | Cuándo | Extra |
|---|---|---|
| `FECHA_INVALIDA` | `fecha_retiro` vacía, no interpretable, fuera del año cargado o posterior a hoy; `fecha_ingreso` posterior al retiro, o vacía cuando ningún contrato termina en la fecha de retiro; `fecha_pago` futura. | `columna` |
| `LIQUIDACION_VALOR_INVALIDO` | Una celda de valor (`salario_base`, `liq_*`, `ded_*`, `neto_pagado`) no numérica, negativa o mayor que el tope; `neto_pagado` vacío; fila sin conceptos con `neto_pagado` ≤ 0. En CSV, además, fórmula, notación científica o número entre paréntesis. | `columna` |
| `MOTIVO_RETIRO_INVALIDO` · `TIPO_CONTRATO_INVALIDO` · `METODO_PAGO_INVALIDO` | El texto no es un código ni un nombre del catálogo. | `columna`, `valor`, `permitidos[]` |
| `REFERENCIA_PAGO_INVALIDA` | Más de 100 caracteres. | `columna` |
| `NETO_NO_CUADRA` | `neto_pagado` difiere en más de 1 peso de lo pagado menos lo descontado. | `columna`, `total_devengado`, `total_deducciones`, `calculado`, `archivo`, `diferencia` |
| `NETO_NEGATIVO` | Lo descontado supera lo pagado. | `total_devengado`, `total_deducciones`, `calculado` |
| `RETIRO_DUPLICADO_EN_ARCHIVO` | El mismo colaborador con la misma fecha de retiro en dos filas (en ambas). Se compara por colaborador, no por la cédula escrita. | `filas[]` |
| `YA_LIQUIDADO_EN_SISTEMA` | (1) El contrato enlazado o esa fecha de retiro ya tiene una liquidación no anulada **del sistema**, en cualquier estado (`origen = LIQUIDACION_FINAL`, `origen_registro = SISTEMA`, `liquidacion_id`, `numero_comprobante`, `estado`, `fecha_retiro`, `liquidacion{…}`). (2) El colaborador tiene cesantías, intereses o prima en un período cuyo tramo cubre la fecha de retiro y la fila trae ese mismo concepto con valor (`origen = PERIODO`, `origen_registro`, `tipo`, descriptor en `liquidacion`). | `origen`, … |

**Cruce con los períodos (caso 2).** Es la matriz de §12.4 en el sentido contrario: por cada fila de cesantías, intereses o prima del colaborador que toque el año,

| La fila de período… | Resultado |
|---|---|
| tiene su tramo **después** del retiro (es del contrato nuevo de quien reingresó) o **antes** | Nada. |
| cubre el retiro y la fila del archivo trae ese concepto con valor | Error `YA_LIQUIDADO_EN_SISTEMA`: el mismo dinero quedaría dos veces. |
| cubre el retiro y la fila trae ese concepto en cero | Advertencia `CONCEPTO_PAGADO_EN_PERIODO` (una por fila del archivo, con `tipos[]` y `periodos[]`). |
| cubre el retiro y la fila no trae desglose | Advertencia `SIN_DESGLOSE_CON_PERIODO`. |

El tramo es el computado de la fila (`fecha_computo_desde` … `fecha_computo_hasta`). Una fila `PENDIENTE` de un período en borrador todavía no lo tiene: se usa el rango del período, que es el caso conservador.

**Advertencias** (no bloquean y se guardan en `advertencias` de la liquidación): Anexo A.1.6.

### 15.5 Guía para la pantalla de cargue

Es la misma pantalla de §12.5 / §14.5 con estos cambios:

- **Selector de año** (2000 … año en curso) con el texto "año de la fecha de retiro".
- **Columnas de la tabla:** colaborador, `fecha_retiro`, `motivo_etiqueta` (marca "por defecto" con `motivo_por_defecto`), contrato (`contrato_enlace`: "enlazado" / "de la ficha" / **"sin contrato"** en ámbar), `fecha_ingreso` con su origen, `dias_servicio`, `total_devengado`, `total_deducciones`, `total_neto` (con `neto_archivo` al lado cuando `diferencia ≠ 0`), `fecha_pago` (marca "por defecto") y `estado`. Al expandir la fila, `conceptos.devengados[]` y `conceptos.deducciones[]`; con `sin_desglose`, la leyenda "solo el total".
- **Pie:** `resumen.total_devengado`, `total_deducciones`, `total_neto`, y los contadores `sin_contrato` y `sin_desglose`.
- Mostrar el checkbox "Sobrescribir" solo si alguna fila trae `YA_CARGADO`; listar `existentes[]` con su número `LIQ-` y avisar que **el número cambia**.
- **Cargar** queda habilitado solo con `con_error = 0`. Un 422 `HISTORICO_ARCHIVO_CON_ERRORES` repinta la tabla.
- Tras el 201, enlazar a `GET liquidaciones/finales?origen=HISTORICO&anio=` (§11.5).
- En el listado de la pestaña: una etiqueta "Histórico" con `origen = HISTORICO`; en esas filas ocultar "Volver a editar", "Aceptar", "Anular", "Registrar pago" y "Anular pago" y mostrar **"Eliminar"** (con confirmación: el registro desaparece y queda en la auditoría). En el detalle, el bloque `historico` va en un panel "Origen del registro" visible solo para el administrador.

**Reglas que el usuario debe conocer (texto de ayuda):**

- Un archivo por año; el año es el de la fecha de retiro. Una fila por liquidación; quien se retiró y reingresó tiene una por cada retiro.
- El colaborador debe existir. Los ex-colaboradores anteriores al sistema se importan primero desde Colaboradores con su fecha de retiro: así queda el contrato terminado y el cruce sale exacto.
- El cargue no cambia la ficha, los contratos, los préstamos ni las vacaciones.
- Los descuentos van en positivo. El neto es lo que recibió el colaborador.
- La observación se imprime en el comprobante que recibe el colaborador.
- Todo lo cargado queda `PAGADA`. Para corregir: eliminar y volver a cargar, o recargar con "sobrescribir".

### 15.6 cURL

```bash
# plantilla (xlsx | csv)
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -o plantilla_liquidaciones.xlsx "$H/api/v1/tenant/liquidaciones/historico/finales/plantilla"
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -o plantilla_liquidaciones.csv  "$H/api/v1/tenant/liquidaciones/historico/finales/plantilla?formato=csv"
# simulación (Excel o CSV)
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -H "Accept: application/json" -F "archivo=@liquidaciones_2023.xlsx" -F "anio=2023" "$H/api/v1/tenant/liquidaciones/historico/finales/validar"
# cargue (todo o nada)
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -H "Accept: application/json" -F "archivo=@liquidaciones_2023.xlsx" -F "anio=2023" -F "sobrescribir=0" "$H/api/v1/tenant/liquidaciones/historico/finales"
# ver lo cargado, el comprobante y el PDF
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" "$H/api/v1/tenant/liquidaciones/finales?origen=HISTORICO&anio=2023"
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" "$H/api/v1/tenant/liquidaciones/finales/41"
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -o liquidacion.pdf "$H/api/v1/tenant/liquidaciones/finales/41/comprobante/pdf"
# una histórica no pasa por el ciclo de vida
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -H "Accept: application/json" -X DELETE "$H/api/v1/tenant/liquidaciones/finales/41/pago"   # → 409 LIQUIDACION_HISTORICA
# eliminarla (queda completa en la auditoría)
curl -H "Authorization: Bearer $T" -H "X-Tenant-Id: 5" -H "Accept: application/json" -X DELETE "$H/api/v1/tenant/liquidaciones/finales/41"        # → 200
```

---

## Anexo A — Catálogo de advertencias y motivos

Todas viajan como `{code, mensaje, ...extra}` (en `advertencias[]` de fila, período o pago) o como código suelto (`excluidos[].motivo`, `omitidos[].code`, `bloqueantes[]`, `colaboradores-disponibles[].advertencias[]`). Ninguna advertencia bloquea salvo las marcadas **bloqueante**.

### A.1 Cálculo por fila (preview, fila confirmada, desprendible)

| Código | Origen | Significado / qué hacer | Extra |
|---|---|---|---|
| `SIN_DIAS_COMPUTADOS` | días | **Bloqueante.** El colaborador no tiene días computados en el rango (sin vínculo, o todo descontado). Quitarlo o ajustar `dias_computados`. | — |
| `SIN_DEVENGADO` | base | **Bloqueante.** Colaborador a destajo sin ninguna nómina cerrada: no hay devengado que promediar. Capturar `devengado_previo` o quitarlo. | — |
| `SIN_NOMINAS_CERRADAS` | base | FIJO sin nóminas cerradas en el rango: se usa el salario contractual con variables y auxilio en 0. | — |
| `COBERTURA_NOMINA_INCOMPLETA` | base | Las nóminas cerradas cubren menos del 100 % del vínculo (en prima: menos del 100 % exigible, es decir, hay un hueco intermedio o una cola > 30 días). Confirmar exige `devengado_previo` o `forzar` + `motivo_forzado`. | `cobertura` |
| `NOMINAS_BORRADOR_EN_RANGO` | nóminas | Hay nóminas sin cerrar que solapan el período: no entran a la base hasta cerrarlas (cerrarlas cambia el `calculo_hash`). | `nominas[]` |
| `NOMINAS_SIN_DESGLOSE_HISTORICO` | nóminas | Nóminas cerradas antes del desglose de complemento SMLV / dominicales: se suman como están y la base puede quedar corta. | `nominas[]` |
| `NOMINA_PRORRATEADA` | nóminas | Nómina(s) que cruzan el borde del rango: se toman proporcionalmente por días (`factor_prorrateo`). Desde v1.17 la proporción se mide sobre los días de la nómina en que el colaborador estaba vinculado: si el borde es su ingreso o su retiro, la nómina entra completa y esta advertencia no sale. | `nominas[]` |
| `BONIFICACIONES_EXCLUIDAS_DE_BASE` | nóminas | Las bonificaciones de nómina no entran (no salariales por defecto, CST 128). | `total` |
| `VARIACION_SALARIAL_NO_VERIFICABLE` | base FIJO | Las nóminas del período no traen `salario_contractual_snapshot` (anteriores a PR-L1): se asume sin variación en los últimos 3 meses (último salario). | — |
| `SALARIO_VARIO_ULTIMOS_3_MESES` | base FIJO | El salario contractual cambió en los últimos 3 meses: se liquida por promedio (CST 253). Cesantías. | — |
| `SALARIO_VARIO_EN_PERIODO` | base FIJO (prima) | El salario contractual cambió dentro del semestre: se liquida por el promedio del semestre (doctrina de prima; la regla de 3 meses es de cesantías). | — |
| `PRIMA_TRAMO_PROYECTADO` | base (prima) | El tramo final del semestre (≤ 30 días) no tiene nómina cerrada: se proyecta sobre el promedio de lo ya liquidado, sin bloquear. Al cerrar esa nómina, reabrir y reliquidar da el valor definitivo. | `desde`, `hasta`, `dias`, `nominas_borrador[]` |
| `CAMBIO_MODALIDAD_EN_PERIODO` | base | El colaborador tuvo nóminas FIJO y VARIABLE en el período: se liquida por promedio. | — |
| `SALARIO_INFERIOR_SMLV` | base | Salario contractual inferior al SMLV del año: se liquida con el dato registrado, sin elevarlo. | — |
| `POSIBLE_SALARIO_INTEGRAL` | base | Salario ≥ 13 SMLV: posible salario integral (excluido de cesantías, CST 132), régimen no modelado. Revisar antes de confirmar. | — |
| `SIN_CONTRATOS_USA_FECHAS_EMPLEADO` | días | Sin contratos registrados: los días salen de `fecha_ingreso` / `fecha_retiro` de la ficha. | — |
| `CONTRATO_ANTERIOR_EN_EL_ANIO` | días | Reingreso: existe un contrato terminado dentro del período; el cómputo arranca en el contrato vigente y el tramo anterior va por liquidación final. | — |
| `CONTRATOS_SOLAPADOS` | días | Contratos activos con fechas cruzadas (reingreso sin nueva fecha de ingreso, o correcciones de `fecha_ingreso` anteriores al 2026-10-28): el vínculo es la **unión** de los contratos solapados, cada día contado una sola vez; `dias_vinculacion` nunca supera el rango. Corregir la ficha. | `contratos[]` |
| `INGRESO_EN_PERIODO` | días | El vínculo arranca después de `fecha_inicio`: días desde el ingreso. | — |
| `DIAS_DESCONTADOS` | días | Días descontados del tiempo de servicio (suspensiones e injustificadas registradas). | `descuentos[]` (= `dias.detalle_descuentos`) |
| `FALTAS_IMPLICITAS_NO_DESCONTADAS` | días | Días con planilla aprobada sin presencia ni novedad. **No se descuentan** (presunción sin soporte); registrar la ausencia si procede. Desde v1.17 no cuenta las faltas guardadas en una nómina cerrada que caen antes del ingreso o después del retiro del colaborador (nómina liquidada antes de corregir la fecha del contrato). | `dias`, `fechas[]` |
| `AUSENCIAS_PENDIENTES_EN_RANGO` | días | Ausencias `PENDIENTE` de aprobación en el rango: no cuentan hasta aprobarlas (aprobarlas cambia el hash). | `fechas[]` |
| `AUSENCIA_TIPO_OTRO_SIN_POLITICA` | días | Ausencias de tipo `OTRO` sin política de descuento: se reportan sin descontar. | `fechas[]` |
| `PROMEDIO_INCLUYE_DIAS_INCAPACIDAD` | días | `liq_promedio_excluye_incapacidad = false`: el divisor del promedio incluye los días de incapacidad. | — |
| `SIN_CESANTIAS_LIQUIDADAS` | intereses | **Bloqueante.** La fila de cesantías padre no existe, está `PENDIENTE` o su período fue reabierto. Volver a confirmar las cesantías. | — |
| `SIN_SALDO_CESANTIAS` | intereses | **Bloqueante.** La cesantía padre quedó en 0. | — |
| `INTERESES_SOBRE_DIAS_COMPUTADOS` | intereses | `liq_intereses_dias_modo = DIAS_COMPUTADOS` y hubo descuentos: los intereses se calculan sobre menos días que el vínculo. | — |
| `SALDO_CESANTIAS_AJUSTADO` | intereses | Ajuste manual `base_prestacional`: el saldo de cesantías usado no es el de la fila padre. | — |
| `DIAS_INTERESES_AJUSTADOS` | intereses | Ajuste manual `dias_computados`: días base distintos de los del padre. | — |
| `AJUSTE_NO_APLICABLE_EN_INTERESES` | intereses | Se envió `devengado_previo` o `fecha_computo_desde` en un período de intereses: se ignora. | — |

### A.1.1 Vacaciones (preview, fila confirmada, comprobante — §10)

Las de A.1 que también aparecen aquí, con el mismo significado: `SIN_DEVENGADO` y `SIN_DIAS_COMPUTADOS` (**bloqueantes**, en `bloqueantes[]`), `COBERTURA_NOMINA_INCOMPLETA`, `NOMINAS_BORRADOR_EN_RANGO`, `CAMBIO_MODALIDAD_EN_PERIODO`, `SALARIO_INFERIOR_SMLV`, `SIN_CONTRATOS_USA_FECHAS_EMPLEADO`, `CONTRATO_ANTERIOR_EN_EL_ANIO`, `CONTRATOS_SOLAPADOS`, `AUSENCIAS_PENDIENTES_EN_RANGO`, `CALENDARIO_FESTIVOS_AUSENTE`.

| Código | Origen | Significado / qué hacer | Extra |
|---|---|---|---|
| `VACACIONES_ACUMULACION_MAYOR_2_ANIOS` | causación | El colaborador acumula dos períodos completos o más sin disfrutar (≥ 30 días exigibles). Programar el disfrute: el primero puede estar vencido. | `dias_exigibles` |
| `VACACIONES_ANTICIPADAS` | saldo | La solicitud consume días del período **en curso** (solo posible con `liq_vacaciones_anticipadas = true`). El trabajador no tiene que reintegrarlas si se retira antes (Concepto Mintrabajo 14188). | `dias` |
| `VACACIONES_SIN_AVISO_15_DIAS` | solicitud | Menos de 15 días entre la fecha de liquidación y el inicio del disfrute (CST art. 187-2). No bloquea. | `dias_aviso` |
| `VACACIONES_DISFRUTE_MENOR_6_DIAS` | solicitud | Disfrute de 1 a 5 días hábiles: el art. 190 exige al menos 6 hábiles continuos al año. | `dias_disfrute` |
| `VACACIONES_RETROACTIVAS` | solicitud | `fecha_inicio` anterior a la fecha de liquidación: registro tardío de unas vacaciones ya tomadas. | `fecha_inicio` |
| `VACACIONES_TRAMO_PROYECTADO` | base | El tramo final de la ventana del art. 192 (≤ 30 días) no tiene nómina cerrada: se proyecta sobre el promedio consolidado, sin bloquear. | `desde`, `hasta`, `dias` |
| `RECARGO_NOCTURNO_APROXIMADO` | base | Nóminas anteriores a PR-L8 sin `total_recargo_nocturno`: el recargo se aproximó desde `nomina_hora_extra_ref`. Marginal; no bloquea. | `nominas[]` |
| `NOMINA_BORRADOR_REQUIERE_RELIQUIDAR` | nómina | Una nómina BORRADOR del rango tenía la fila del colaborador ya `LIQUIDADO`: volvió a `PENDIENTE` y hay que re-liquidarla antes de cerrar. | `nominas[]` |
| `VACACIONES_CONSUMO_SIN_SALDO` | causación | Lo registrado como disfrutado supera lo causado (histórico mal cargado o reingreso): revisar las filas señaladas. | `vacaciones[]` |
| `VACACIONES_PREVIAS_AL_COMPUTO` | causación | Hay vacaciones de un vínculo anterior al contrato vigente: se ignoran en el saldo actual. | `vacaciones[]` |
| `VACACIONES_PAGO_POSTERIOR_AL_INICIO` | pago | `fecha_pago` posterior al inicio del disfrute: el art. 192 pide pagar antes de salir. Informativa. | `dias` |
| `VACACIONES_CON_TRABAJO_REGISTRADO` | nómina | Hay jornal o cosecha registrados en días que el módulo pagó como vacaciones. El jornal se paga igual; o la planilla está mal o el colaborador se reintegró antes. **v1.10:** `doble_pago: true` y `fechas_doble_pago[]` cuando el día cae en un tramo que **esta nómina paga** (`NOMINA`): la nómina paga el jornal y el día de vacaciones. **PR-V2 (2026-11-19):** sugiere la fecha de reintegro (primer día trabajado) y enlaza el preview de la interrupción (§10.16); `bloquea_cierre: true` cuando la vacación es del sistema (409 `NOMINA_CON_VACACION_TRABAJADA` al cerrar, forzable). Detalle en [API_NOMINA.md §5.1](API_NOMINA.md). | `fechas[]`, `comprobantes[]`, `doble_pago`, `fechas_doble_pago[]`, `fecha_reintegro_sugerida`, `interrumpible`, `enlaces{detalle, interrumpir, anular?}`, `vacaciones[]`, `bloquea_cierre` |
| `VACACIONES_SIN_NOMINA_PARA_TRAMO` | preview (v1.10) | Con `modo_pago = NOMINA`, una nómina ya **CERRADA** del tenant cruza el disfrute sin la fila del colaborador: ese tramo no lo pagará ninguna nómina; pagar el saldo a mano o liquidar en `DIRECTO`. | `nominas[]` |
| `VACACIONES_FSP_SIN_CONCEPTO` | preview (v1.11) | Con `modo_pago = DIRECTO`, la base mensual supera 4 SMLV y correspondería el Fondo de Solidaridad Pensional, pero el empleador no tiene activo el concepto `FSP_n` en Configuración → Nómina: el comprobante descuenta solo salud y pensión (igual que lo haría la nómina). Activar el concepto y volver a previsualizar. | `fsp_codigo`, `base_mensual`, `smlv` |
| `VACACIONES_PAGO_MANUAL_DEL_SALDO` | pago (v1.10) | `POST …/pago` sobre una `NOMINA`: el giro cubre el saldo que las nóminas no pagaron; los borradores LIQUIDADO del rango vuelven a PENDIENTE. | `pagado_en_nomina`, `saldo`, `nominas[]` |
| `VACACIONES_PAGO_EN_NOMINA_PENDIENTE` | histórico / detalle (v1.10) | Una `NOMINA` `APROBADA` cuyo disfrute ya terminó y todavía tiene saldo: cerrar la nómina que cubre el tramo o pagar el saldo. Se calcula al leer (no se persiste). | `pendiente`, `fecha_fin` |
| `VACACIONES_FECHA_FIN_AJUSTADA` | solicitud (v1.8) | La `fecha_fin` pedida en `POST novedades/vacaciones` no era un día hábil: el disfrute termina en el último hábil contado. | `fecha_fin_solicitada`, `fecha_fin`, `dias_habiles` |
| `VACACIONES_SALDO_INSUFICIENTE` | solicitud (v1.8) | En la **solicitud** es advertencia (el saldo crece hasta el inicio y se exige al liquidar); en `preview` / `POST` sigue siendo 422. | `dias_solicitados`, `dias_sin_saldo`, `dias_disponibles_exigibles` |
| `BASE_MANUAL_INFERIOR_SMLV` | base (v1.13) | La base mensual manual (`ajuste[base_mensual]`) queda por debajo del SMLV del año: se liquida con el dato capturado, sin elevarlo. Informativa; revisar el motivo del ajuste. | `base_mensual`, `smlv` |
| `BASE_MANUAL_DIFIERE_DEL_CALCULO` | base (v1.13) | La base manual se desvía más del 20 % de la que el motor calcula (`base_mensual_sistema`, promedio sobre las nóminas cerradas al `cobertura_pct` % de la ventana). Informativa: una cobertura baja explica una desviación grande; si no, revisar la cifra. No se emite cuando el sistema no tenía base (`SIN_DEVENGADO`). | `base_mensual`, `base_mensual_sistema`, `desviacion_pct` (con signo), `cobertura_pct` |
| `VACACION_INTERRUMPIDA` | fila (v1.14) | El disfrute se acortó por el final (§10.16): N días hábiles devueltos al saldo; se liquidan los días realmente disfrutados al mismo valor día. Persistida en `advertencias` de la vacación. | `fecha_reintegro`, `dias_devueltos`, `dias_pago_devueltos`, `reintegro{}` |
| `VACACION_REINTEGRO_PENDIENTE` | fila / histórico (v1.14) | La vacación interrumpida tiene dinero pagado de más sin descontar ni condonar: descontarlo en la nómina del reintegro (con autorización escrita, CST 149) y marcarlo con `POST …/reintegro`, o condonarlo con motivo. Se calcula al leer (no se persiste). | `neto`, `bruto`, `fecha_reintegro` |
| `VACACION_REINTEGRO_FUTURO` | preview (v1.14) | `fecha_reintegro` posterior a hoy: la interrupción se registra por anticipado. Informativa. | `fecha_reintegro` |

### A.1.2 Liquidación final (preview, fila, comprobante — §11)

Reutiliza las de A.1 y A.1.1 con el mismo significado (por concepto en `conceptos[].advertencias[]` y deduplicadas en `advertencias[]`). Los **bloqueantes** viajan en `bloqueantes[]` con `forzable`.

| Código | Origen | Significado / qué hacer | Extra |
|---|---|---|---|
| `LIQ_FINAL_TRAMO_PROYECTADO` | base | El tramo final (≤ 30 días) del concepto no tiene nómina cerrada: se proyecta sobre el promedio consolidado (es `PRIMA_TRAMO_PROYECTADO` del motor renombrada). Cerrar la última nómina antes de aprobar da el valor definitivo. | `desde`, `hasta`, `dias`, `nominas_borrador[]` |
| `ULTIMA_NOMINA_SIN_CERRAR` | nómina | **Bloqueante forzable.** La nómina que contiene el retiro (o la última anterior) está en BORRADOR. | `nominas[]` |
| `NOMINA_POSTERIOR_AL_RETIRO` | nómina | **Bloqueante forzable.** Hay nóminas CERRADAS que empiezan después de la fecha de retiro. | `nominas[]` |
| `NOMINA_BORRADOR_REQUIERE_RELIQUIDAR` | nómina | Una nómina BORRADOR tiene la fila del colaborador LIQUIDADO con días desde el retiro: al aprobar vuelve a PENDIENTE. | `nominas[]` |
| `COLABORADOR_EN_PERIODO_BORRADOR` | cortes | **Bloqueante.** Fila del colaborador en un período CESANTIAS/PRIMA en BORRADOR que cruza el tramo: quitarlo o confirmarlo. | `periodos[]` |
| `CESANTIAS_YA_LIQUIDADAS_EN_PERIODO` · `PRIMA_YA_LIQUIDADA_EN_PERIODO` | cortes | Un período cerrado ya liquidó parte del tramo: la liquidación final arranca el día siguiente al corte. | `periodo` |
| `PERIODO_CERRADO_EXCEDE_RETIRO` | cortes | Un período cerrado ya cubre hasta después del retiro: el concepto queda en 0 (corregir a mano si pagó de más). | `desde` |
| `CESANTIAS_ANIO_ANTERIOR_SIN_CONSIGNAR` · `CESANTIAS_ANIO_ANTERIOR_SIN_LIQUIDAR` · `INTERESES_ANIO_ANTERIOR_SIN_PAGAR` | cortes | Retiro con el año anterior sin consignar / liquidar / pagar: se pagan directo al trabajador; capturar como `OTRO_DEVENGADO`. | `anio`, `periodo_empleado_id?`, `valor_final?` |
| `VACACIONES_PENDIENTES_DE_PAGO` | vacaciones | **Bloqueante.** Vacaciones liquidadas (`APROBADA`) sin pagar. **v1.10:** cada entrada trae `modo_pago`, `total_pagado` y `pendiente`; en una `NOMINA`, además `nominas_pendientes[]` (filas del colaborador en nóminas no cerradas que cruzan el disfrute) y `dias_sin_nomina`, y el mensaje pide cerrar la nómina o pagar el saldo. | `vacaciones[]` |
| `VACACION_POSTERIOR_AL_RETIRO` | vacaciones | **Bloqueante.** Vacaciones con disfrute posterior al retiro: anularlas (o ajustar `VACACIONES.dias` si ya están en nómina cerrada). | `vacaciones[]` |
| `VACACION_SOLICITUD_PENDIENTE` | vacaciones | **Bloqueante, no forzable (v1.8).** El colaborador tiene solicitudes de vacaciones `PENDIENTE` (§10.14): rechazarlas desde Novedades o liquidarlas con `solicitud_id` antes de aprobar el retiro. | `vacaciones[]` |
| `VACACIONES_COMPENSADAS_SIN_IBC` | vacaciones | Informativa: las compensadas al retiro no son IBC de salud/pensión/ARL; sí base de parafiscales. | — |
| `NETO_NEGATIVO` | totales | **Bloqueante (y no se puede guardar).** Las deducciones superan lo devengado. | — |
| `DEDUCCION_SIN_AUTORIZACION` | deducciones | **Bloqueante, no forzable (y no se puede guardar; v1.16).** Hay préstamos marcados para descontar o deducciones manuales sin autorización escrita del trabajador: el cálculo los muestra descontados, pero guardar y aprobar responden 422. En simulación llega como advertencia. La fila afectada lo repite en sus `advertencias[]`. | `deducciones[]` |
| `SIN_DEVENGADO` · `SIN_DIAS_COMPUTADOS` | motor | **Bloqueantes** por concepto (`concepto` en el bloqueante), salvo base manual del concepto. | `concepto` |
| `LIQUIDACION_COBERTURA_INCOMPLETA` | motor | **Bloqueante forzable** por concepto: hueco intermedio o cola > 30 días en las nóminas cerradas del tramo (también en `cobertura_incompleta[]`). | `concepto`, `cobertura_pct`, `cobertura_exigible_pct` |
| `CONTRATOS_SOLAPADOS` | vínculo | **Bloqueante** (reingreso sucio): corregir la ficha antes de liquidar. | — |
| `LIQUIDACION_RETIRO_FUTURO` · `FICHA_CON_OTRO_RETIRO` | retiro | La fecha de retiro es futura / la ficha registra otro retiro: aprobar responderá 409 hasta corregirlo. | `fecha_retiro_ficha?` |
| `TIPO_CONTRATO_SOBRESCRITO` | contrato | El tipo o la fecha fin pactada vienen del formulario, no del contrato (`motivo_override`). | `contrato`, `formulario` |
| `TERMINO_FIJO_SUPERA_4_ANIOS` | contrato | Término fijo con más de 4 años acumulados: por la Ley 2466/2025 art. 4 es indefinido. | `dias_servicio` |
| `POSIBLE_REGIMEN_TRANSICION_ART64` | indemnización | Ingreso ≤ 27-dic-1992: posible tabla de transición (Ley 789/2002 art. 28 par.); exige `dias_indemnizacion`. | — |
| `SALARIO_VARIO_ULTIMOS_3_MESES` | base | Además del uso de A.1: cruce con las nóminas de los 12 meses anteriores al retiro (una variación de nov-dic que el tramo desde el 1-ene no ve) pasa las cesantías a promedio. | — |
| `SALARIO_PENDIENTE_MANUAL` | manual | Se paga salario pendiente en la liquidación: verificar que la nómina del último período no lo pague también. | `valor` |
| `SEGURIDAD_SOCIAL_NO_APLICADA` · `FSP_NO_CALCULADO` | deducciones | Salud/pensión apagadas con salario pendiente (gestionar en PILA) / salario pendiente > 4 SMLV (FSP fuera de v1). | `ibc` |
| `PRESTAMOS_CON_SALDO` · `PRESTAMO_NO_DESCONTADO` | deducciones | Préstamos vigentes con saldo que no se descuentan. | `prestamos[]` |
| `POSIBLE_RETENCION_INDEMNIZACION` · `POSIBLE_RETENCION_PRESTACIONES` | retención | Salario mensual > 204 UVT / > 350 UVT: retención en la fuente aplicable, **no calculada** (PR-L10). | `salario_mensual`, `umbral` |
| `PAGO_A_BENEFICIARIOS_ART_212` | retiro | Fallecimiento: pago a los beneficiarios (publicación y 30 días). | — |
| `SIMULACION_NO_CONSTITUYE_PAGO` | simulación | Estado de cuenta a una fecha de corte, sin efectos. | — |
| `RETIRO_NO_REVERTIDO` | anulación | La liquidación se anuló pero la ficha o el contrato cambiaron después de aprobar: el retiro no se revirtió (corregir la ficha a mano). | `motivo` ∈ `FICHA_CON_OTRO_RETIRO` · `CONTRATO_MODIFICADO` · `OTRO_CONTRATO_VIGENTE` |
| `PAGO_POSTERIOR_AL_RETIRO` · `PRESTAMO_SALDO_DISTINTO_AL_LIQUIDADO` | pago | Días entre el retiro y el pago (informativo; CST 65 exige mala fe) / el saldo aplicado al préstamo no coincide con el descontado. | `dias` / `prestamo_id`, `valor_liquidado`, `valor_aplicado` |

### A.1.3 Histórico de cesantías e intereses (`filas[].advertencias[]` de §12; se guardan en `advertencias` de la fila)

| Código | Significado | Extra |
|---|---|---|
| `NOMBRE_DIFIERE_DE_LA_FICHA` (v1.9) | El archivo trae `nombres` / `apellidos` y no se parecen al nombre de la ficha de esa cédula (comparación por palabras, sin tildes ni mayúsculas, ignorando partículas). **Informativa:** la fila se carga igual, por la cédula; suele ser una cédula mal digitada. La emiten los cuatro cargues desde el cruce. | `nombre_archivo`, `nombre_ficha` |
| `FECHA_CONSIGNACION_POR_DEFECTO` · `FECHA_PAGO_INTERESES_POR_DEFECTO` | La celda de fecha venía vacía: se usa la fecha límite legal del año (14-feb / 31-ene del año siguiente) y no se calcula mora. | — |
| `INTERESES_NO_CARGADOS` | `intereses_valor` vacío o 0: no se crea fila de intereses para ese colaborador. | — |
| `INTERESES_DIFIEREN_DEL_LEGAL` | Los intereses cargados difieren en más de 1 % (o de $1.000) de `cesantías × tasa % × días base ÷ 360`. Se cargan tal cual. | `esperado`, `diferencia` |
| `RETIRADO_EN_EL_ANIO` | `fecha_retiro` dentro del año cargado: los días llegan hasta la terminación del contrato. Aquí es advertencia, no exclusión. | `fecha_retiro` |
| `SIN_FONDO_CESANTIAS` · `FONDO_DISTINTO_AL_ELEGIDO` · `FONDO_NO_CATALOGADO` | Sin fondo en el archivo ni en la ficha · el del archivo no es el de la ficha · el fondo no está en el catálogo del tenant. Se registra igual. | `fondo_elegido`, `fondo_consignacion` / `fondo` |
| `PAGO_CON_MORA` | La fecha del archivo es posterior a la fecha límite legal. Informativo. | `tipo`, `dias_mora` |
| `LIQUIDACION_FINAL_CONTRATO_ANTERIOR` (v1.7) | Reingreso: hay una liquidación final no anulada (del sistema o cargada desde archivo) con retiro en el año, pero de un contrato **anterior** al tramo que se computa. Las cesantías de ese tramo se pagaron allí; se cargan las del contrato vigente. | `origen = LIQUIDACION_FINAL`, `origen_registro`, `liquidacion_id`, `numero_comprobante`, `estado`, `fecha_retiro`, `tipos[]` |
| `CONCEPTO_PAGADO_EN_PERIODO` (v1.7) | El colaborador tiene una liquidación final `HISTORICO` con retiro en el tramo que **no** pagó cesantías (ni intereses): se cargan aquí. | ídem |
| `SIN_DESGLOSE_CON_PERIODO` (v1.7) | El colaborador tiene una liquidación final `HISTORICO` cargada **sin desglose**: no se sabe si el total ya incluía sus cesantías. Revisar que no queden dos veces. | ídem |
| Las de A.1 sobre días (`SIN_CONTRATOS_USA_FECHAS_EMPLEADO`, `CONTRATO_ANTERIOR_EN_EL_ANIO`, `CONTRATOS_SOLAPADOS`, `INGRESO_EN_PERIODO`, `DIAS_DESCONTADOS`…) | Los días del año salen del mismo motor que el wizard. | — |

### A.1.4 Histórico de prima de servicios (`filas[].advertencias[]` de §13; se guardan en `advertencias` de la fila)

| Código | Significado | Extra |
|---|---|---|
| `NOMBRE_DIFIERE_DE_LA_FICHA` (v1.9) | Igual que en A.1.3: el nombre del archivo no se parece al de la ficha de esa cédula; informativa, la fila se carga por la cédula. | `nombre_archivo`, `nombre_ficha` |
| `FECHA_PAGO_PRIMA_POR_DEFECTO` | La celda de fecha venía vacía: se usa la fecha límite legal del semestre (30-jun / 20-dic del mismo año) y no se calcula mora. | — |
| `RETIRADO_EN_EL_ANIO` | `fecha_retiro` dentro del **semestre** cargado (prima pagada en una liquidación de retiro externa): los días llegan hasta la terminación del contrato. Advertencia, no exclusión. | `fecha_retiro` |
| `PAGO_CON_MORA` | La fecha del archivo es posterior a la fecha límite legal. Informativo: la prima no tiene sanción diaria (CST 65 / 486). | `tipo = PRIMA`, `dias_mora` |
| `PRIMA_INFERIOR_AL_MINIMO` | La base mensual implícita (valor × 360 ÷ días computados) es menor que el SMLMV del año (colaborador FIJO) o que la mitad del SMLMV (destajo u otra modalidad; con 1 % o $1.000 de tolerancia). Suele ser un dígito de menos; un jornalero por días o de medio tiempo puede estar por debajo legítimamente. SMLMV: `tenant_config` para el año en curso y la tabla `SalarioMinimoLegal` (2020-2026) para los anteriores; sin dato, no se evalúa. La modalidad es la de la ficha hoy. | `base_implicita`, `smlv`, `umbral`, `modalidad_pago`, `dias_computados` |
| `LIQUIDACION_FINAL_CONTRATO_ANTERIOR` | Reingreso: hay una liquidación final no anulada con retiro dentro del semestre, pero de un contrato **anterior** a los días que se computan (el motor solo cuenta el último contrato). La prima de ese tramo se pagó en la final; se carga la del contrato vigente. Desde v1.7 la final puede ser `HISTORICO`. | `origen = LIQUIDACION_FINAL`, `origen_registro` (v1.7), `liquidacion_id`, `numero_comprobante`, `estado`, `fecha_retiro` |
| `CONCEPTO_PAGADO_EN_PERIODO` · `SIN_DESGLOSE_CON_PERIODO` (v1.7) | El colaborador tiene una liquidación final `HISTORICO` con retiro en el tramo que no pagó prima (se carga aquí) · cargada sin desglose (no se sabe si el total ya la incluía). | ídem |
| Las de A.1 sobre días (`SIN_CONTRATOS_USA_FECHAS_EMPLEADO`, `CONTRATO_ANTERIOR_EN_EL_ANIO`, `INGRESO_EN_PERIODO`, `DIAS_DESCONTADOS`, `FALTAS_IMPLICITAS_NO_DESCONTADAS`, `AUSENCIAS_PENDIENTES_EN_RANGO`…) | Los días del semestre salen del mismo motor que el wizard, con la política de prima (`liq_prima_descontar_suspensiones`). | — |

### A.1.5 Histórico de vacaciones (`filas[].advertencias[]` y `colaboradores[].advertencias[]` de §14; las de fila se guardan en `advertencias` de la vacación)

| Código | Significado | Extra |
|---|---|---|
| `NOMBRE_DIFIERE_DE_LA_FICHA` (v1.9) | Igual que en A.1.3: el nombre del archivo no se parece al de la ficha de esa cédula; informativa, la fila se carga por la cédula. | `nombre_archivo`, `nombre_ficha` |
| `VACACIONES_HABILES_DIFIEREN_DEL_CALENDARIO` | El archivo trae `fecha_fin` y `dias_habiles`, y el calendario cuenta otra cifra de hábiles entre las dos fechas (sábado hábil según la finca hoy). Se carga lo que dice el archivo. | `archivo`, `calendario`, `sabado_habil` |
| `VACACIONES_INICIO_NO_HABIL` | `fecha_inicio` cae en domingo, festivo o sábado no hábil, pero `fecha_fin` venía en el archivo: se carga tal cual (como error solo cuando hay que calcular `fecha_fin`). | `fecha_inicio`, `motivo`, `sabado_habil` |
| `CALENDARIO_FESTIVOS_AUSENTE` | El año del rango no tiene calendario de festivos generado; como el archivo trae las dos columnas, no se compara. | `anios[]` |
| `VACACIONES_DISFRUTE_EN_CURSO` | `fecha_fin` es posterior a hoy: la vacación sigue en curso y se registra como histórico. | `fecha_fin` |
| `VACACIONES_DISFRUTE_MENOR_6_DIAS` | Menos de 6 hábiles continuos (CST art. 190). | `dias_habiles` |
| `VACACIONES_PAGO_POSTERIOR_AL_INICIO` | `fecha_pago` posterior a `fecha_inicio` (las vacaciones se pagan por anticipado). | `fecha_pago`, `fecha_inicio` |
| `VACACIONES_CONSUMO_SIN_SALDO` (colaborador) | Las vacaciones registradas (incluidas las del archivo) superan lo causado; el saldo queda en 0. Cada vacación del archivo trae su `fila`. | `vacaciones[{vacacion_id\|null, fila?, origen, dias_disfrute_sin_saldo, dias_dinero_sin_saldo}]` |
| `VACACIONES_PREVIAS_AL_COMPUTO` (colaborador) | Vacaciones anteriores a `fecha_computo_desde` (reingreso limpio): se cargan como registro pero no consumen saldo del vínculo actual. | `vacaciones[{…, fila?}]` |
| Las de A.1.1 de la causación (`VACACIONES_ACUMULACION_MAYOR_2_ANIOS`, `SIN_CONTRATOS_USA_FECHAS_EMPLEADO`, `CONTRATO_ANTERIOR_EN_EL_ANIO`, `CONTRATOS_SOLAPADOS`…) | Viajan en `colaboradores[].advertencias`. | — |

### A.1.6 Histórico de liquidaciones finales (`filas[].advertencias[]` de §15; se guardan en `advertencias` de la liquidación y salen en el comprobante JSON, nunca en el PDF)

| Código | Significado | Extra |
|---|---|---|
| `NOMBRE_DIFIERE_DE_LA_FICHA` (v1.9) | Igual que en A.1.3: el nombre del archivo no se parece al de la ficha de esa cédula; informativa, la fila se carga por la cédula. Queda en `advertencias` de la liquidación (JSON), nunca en el PDF. | `nombre_archivo`, `nombre_ficha` |
| `LIQUIDACION_SIN_CONTRATO` | Ningún contrato del colaborador termina en la fecha de retiro: la liquidación se carga sin contrato (`contrato_id = null`) y no impide liquidar ese contrato desde la pestaña. | — |
| `CONTRATO_CON_FECHA_CERCANA` | Acompaña a la anterior: hay un contrato terminado a 31 días o menos de la fecha del archivo. Una de las dos fechas está mal. | `contrato_id`, `fecha_terminacion`, `dias_diferencia` |
| `RETIRO_DENTRO_DE_CONTRATO_VIGENTE` | Acompaña a `LIQUIDACION_SIN_CONTRATO`: la fecha de retiro cae dentro de un contrato vigente; para el sistema el vínculo no se interrumpió. Si fue un reingreso, falta registrar el contrato anterior. | `contrato_id`, `fecha_inicio` |
| `CONTRATO_AMBIGUO_SE_USA_EL_MAS_RECIENTE` | Varios contratos terminan ese día: se enlaza el de inicio más reciente. | `contrato_id`, `contratos[]` |
| `SIN_CONTRATOS_USA_FECHAS_EMPLEADO` | El colaborador no lleva contratos y su ficha registra ese retiro: se usan las fechas de la ficha (`contrato_enlace = FICHA`). | — |
| `FECHA_INGRESO_DIFIERE_DEL_CONTRATO` | El archivo trae una fecha de ingreso distinta del inicio del contrato enlazado: manda el contrato. | `archivo`, `contrato`, `contrato_id` |
| `TIPO_CONTRATO_SOBRESCRITO` | El archivo trae un tipo de contrato distinto del contrato enlazado: manda el archivo (`tipo_contrato_origen = MANUAL`). | `archivo`, `contrato` |
| `TIPO_CONTRATO_ASUMIDO` | Ni el archivo ni un contrato informan el tipo: se guarda `INDEFINIDO` y el comprobante no lo imprime. | — |
| `MOTIVO_RETIRO_POR_DEFECTO` | `motivo_retiro` vacío: se registra `OTRO`. | — |
| `FECHA_PAGO_LIQUIDACION_POR_DEFECTO` | `fecha_pago` vacía: se usa la fecha de retiro. | — |
| `PAGO_ANTERIOR_AL_RETIRO` · `PAGO_POSTERIOR_AL_RETIRO` | La fecha de pago es anterior / posterior a la de retiro. Informativo. | `fecha_pago`, `fecha_retiro`, `dias` |
| `LIQUIDACION_SIN_DESGLOSE` | La fila solo trae el total: un único concepto, sin cesantías, prima, vacaciones ni descuentos por separado. | — |
| `NETO_DIFIERE_POR_REDONDEO` | `neto_pagado` difiere hasta 1 peso de lo calculado: se guarda lo calculado. | `calculado`, `archivo`, `diferencia` |
| `INDEMNIZACION_SIN_MOTIVO_QUE_INDEMNICE` · `MOTIVO_INDEMNIZA_SIN_VALOR` | La fila trae indemnización y el motivo no la genera (p. ej. bonificación por mutuo acuerdo) · el motivo la genera y la fila no trae ninguna. Se carga tal cual; `indemniza` refleja lo pagado, no el motivo. | `motivo_retiro` |
| `VACACIONES_DIAS_SIN_VALOR` | `liq_vacaciones_dias` sin `liq_vacaciones`: los días no se registran. | `dias` |
| `PAGO_A_BENEFICIARIOS_ART_212` | Motivo `FALLECIMIENTO`: la liquidación se paga a los beneficiarios. | — |
| `PRESTAMO_VIGENTE_NO_SALDADO` | La fila descuenta préstamos y el colaborador tiene préstamos `VIGENTE` en el sistema: el cargue no los salda. | `prestamos[{prestamo_id, saldo_pendiente}]` |
| `CONCEPTO_PAGADO_EN_PERIODO` | El colaborador tiene cesantías, intereses o prima en un período que cubre el retiro y la fila no trae ese concepto: se entiende que se pagó en el período. | `tipos[]`, `periodos[]` |
| `SIN_DESGLOSE_CON_PERIODO` | Igual, pero la fila no trae desglose: no se sabe si el total ya las incluye. | `tipos[]`, `periodos[]` |

### A.2 Período (`advertencias_globales[]`, `POST periodos`, `fecha-limite`)

| Código | Significado | Extra |
|---|---|---|
| `FECHA_LIMITE_EN_DIA_NO_HABIL` | La fecha legal cae en fin de semana o festivo: consignar (cesantías) o pagar (intereses, prima) a más tardar en la operativa. | — |
| `FECHA_LIMITE_VENCIDA` | Hoy > fecha legal y el período no está completamente consignado/pagado. | `dias_mora` (corte 3 años) |
| `CALENDARIO_FESTIVOS_AUSENTE` | El año de la fecha límite no tiene calendario de festivos materializado: la operativa solo descuenta fines de semana. | — |

### A.3 Consignación / pago (`advertencias[]` de `POST …/pagos`)

| Código | Significado | Extra |
|---|---|---|
| `FONDO_DISTINTO_AL_ELEGIDO` | Se consignó en un fondo distinto del que el colaborador tiene en su ficha (se registra igual). | `colaboradores[] {fila_id, empleado_id, nombre_completo, fondo_elegido, fondo_consignacion}` |
| `FONDO_NO_CATALOGADO` | El fondo del giro no está en `fondos_cesantias` del tenant (se registra igual). | `fondos[]` |
| `PAGO_CON_MORA` | `fecha_pago` posterior a la fecha legal. Informativo, sin sanción en pesos. | `dias_mora`, `fecha_limite_legal` |

### A.4 Motivos de exclusión y omisión

| Código | Dónde | Significado |
|---|---|---|
| `RETIRADO_EN_EL_ANIO` | excluidos / omitidos | Tiene `fecha_retiro` dentro del **rango del período** (el año, o el semestre en prima): va por liquidación final. Nunca elegible. Retirado después de `fecha_fin` → elegible. |
| `SIN_CONTRATO_EN_RANGO` | excluidos / omitidos | Ningún contrato ni fechas de la ficha cubren el rango. |
| `INACTIVO` | excluidos / omitidos | `estado = false`; elegible con `incluir_inactivos=1` o por id explícito. |
| `ELIMINADO` | excluidos / omitidos | Soft-deleted; se lista solo si tiene nóminas cerradas en el rango; elegible con `incluir_eliminados=1` o por id explícito. |
| `YA_EN_PERIODO` | excluidos | Ya tiene fila en este período (`fila_id`); al agregar se salta en silencio. |
| `EN_LIQUIDACION_SOLAPADA` / `COLABORADOR_EN_LIQUIDACION_SOLAPADA` | excluidos / omitidos / 409 | Otra liquidación de la misma prestación con días cruzados (`liquidacion` descriptor). |
| `SIN_CESANTIAS_LIQUIDADAS` | excluidos / omitidos (intereses) | Sin fila `LIQUIDADO` en el período de cesantías padre (`periodo_base_id`). |
| `EMPLEADO_NO_ENCONTRADO` | omitidos / omitidas | El id no es un empleado del tenant (o, en pagos, no está en el período). |
| `LIQUIDACION_PAGO_YA_REGISTRADO` | omitidas | La fila ya tenía consignación/pago. |
| `SIN_FONDO_CESANTIAS` | omitidas | Cesantías sin fondo en la ficha ni en el body. |
| `LIQUIDACION_FILA_NO_LIQUIDADA` | omitidas | Fila sin liquidar (defensivo). |
| `RETIRADO` · `INACTIVO` · `SIN_CONTRATO` · `ELIMINADO` | `EMPLEADO_NO_ELEGIBLE.motivo` (vacaciones) | Por qué el colaborador no puede liquidar vacaciones hoy. Se evalúan a la fecha de corte; los tres primeros lo sacan además de "Turnos pendientes" (§10.1), aunque su detalle se sigue pudiendo consultar (§10.3). |

---

## Anexo B — Discrepancias con el mock del frontend

| Pantalla del mock | Lo que pinta | Lo que devuelve el backend | Qué hacer |
|---|---|---|---|
| Nuevo período (cesantías) | Fecha límite 13/2/2027 | `fecha_limite_legal = 2027-02-14` (domingo), `fecha_limite_operativa = 2027-02-12` | Precargar desde `GET fecha-limite`; pintar la operativa con la legal en tooltip; nunca correr el plazo hacia adelante. |
| Nuevo período (intereses) | Fecha límite 30/1/2027 | `2027-01-31` legal (domingo), `2027-01-29` operativa | Igual. |
| Nuevo período | Campo "Fondos de cesantías" | No existe en `POST periodos` | Quitar el campo: el fondo es por colaborador y viaja en cada fila; se puede sobrescribir por giro en `POST …/pagos.fondo_consignacion`. |
| Seleccionar colaboradores | Columna "Salario base" para `PRODUCCION` | `salario_base` es un placeholder al SMLV (`salario_base_es_contractual = false`) | Pintar `promedio_mensual_devengado`; para FIJO sí es el contractual. |
| Confirmación | Fórmula `(Base × Días) ÷ 360` | `resultado.formula_aplicada` ya viene armada (en intereses incluye la tasa) | Pintar el string tal cual. |
| Confirmación | "Promedio extras" | `base.promedio_variables` (HE + recargos + recargo dominical) | Renombrar a "Promedio variables" o mantener la etiqueta con ese dato. |
| Período cerrado | Botón "Reabrir" siempre visible | 409 `LIQUIDACION_CON_PAGOS` / `LIQUIDACION_PERIODO_REFERENCIADO` | Deshabilitar cuando `estado_pago ≠ PENDIENTE`; manejar el 409 de referenciado. |
| Período cerrado | "Pago parcial" por fila | No existe: `valor_pagado = valor_final` | Un solo botón registrar/anular por fila. |
| Ejemplos de intereses | 2.000.000 → 240.000; 1.800.000 → 216.000 | Coinciden | — |
| Listado (prima) | Subtítulo "Liquidación semestral de prima de servicios (Ley 1° de 1963)" | La Ley 1/1963 art. 7 solo incorpora el auxilio de transporte a la base; la prima es **CST art. 306, modificado por la Ley 1788/2016** (`metodo_liquidacion.normas[0]`) | Cambiar el subtítulo. |
| Nuevo período / paso 1 (prima) | Fecha límite 29/6/2026 y 19/12/2026 (y 29/6/2025, 19/12/2025) | Legales **30-jun** y **20-dic** del mismo año; operativa = último hábil anterior o igual: 2026 → 06-30 y **12-18** (el 20 es domingo); 2025 → 06-30 y 12-19 | Precargar desde `GET fecha-limite?tipo=PRIMA&semestre=`; pintar ambas. |
| Listado (prima) | Card "Monto Pendiente" con el texto "Pendiente" | `resumen.data.monto_pendiente` es una cifra | Pintar el número. |
| Seleccionar colaboradores (prima) | "Salario base" de PRODUCCION | `salario_base` es un placeholder al SMLV (`salario_base_es_contractual = false`) | Pintar `promedio_mensual_devengado`, igual que en cesantías. |
| Confirmación (prima) | Solo "Salario promedio" + "Auxilio de transporte" | La base tiene tres componentes: `base.salario_basico` (etiqueta según `metodo_base`: "Último salario" / "Salario promedio"), `base.promedio_variables` y `base.auxilio_transporte` | Añadir la fila "Promedio variables". |
| Confirmación (prima) | Ana Gómez: salario 2.500.000 con auxilio $0 | Tope 2026 = 2 SMLV = 3.501.810 (Dec. 1470/2025): con 2.500.000 tiene derecho; el backend replica lo pagado en nómina (`DEVENGADO_REAL`), así que con auxilio la prima sería 1.374.547,50 y no 1.250.000 | Dato de ejemplo, no regla. |
| Todas (prima) | Sin `semestre` en el contrato | `semestre` en `POST periodos`, `GET fecha-limite`, filtros de listado y resumen, descriptor y desprendible (`periodo.semestre`; "PRIMA DE SERVICIOS 2° SEMESTRE 2026") | Select "Semestre" en el formulario y filtro en el listado. |
| Liquidación (vacaciones) | Nota "Art. 189 CST: los días compensados en dinero no pueden superar los días de disfrute efectivo" | El art. 189 (Ley 1429/2010 art. 20) permite compensar **hasta la mitad de las vacaciones de cada período** (7,5 de 15), por escrito y a solicitud del trabajador. La regla del mock bloquea combinaciones legales (8 de disfrute hoy y 7 en dinero después) | Cambiar el texto de la nota y usar `saldo.dias_dinero_max` como tope del campo; manejar 422 `VACACIONES_COMPENSACION_EXCEDE_MITAD` y `VACACIONES_COMPENSACION_SIN_ACUERDO`, y enviar `acuerdo_escrito`. |
| Liquidación (vacaciones) | Total pagado = días de disfrute × valor día (15 × 83.333 = 1.250.000) | Durante el disfrute se paga el salario de **todos los días calendario** del rango: 15 hábiles desde un lunes son 17 o 18 días calendario. Solo los días **en dinero** se pagan a `dias_dinero × valor_dia` | Pintar `calendario.fecha_fin` y `calendario.dias_calendario`; tomar `resultado.valor_disfrute`, `valor_dinero` y `valor_total` del backend, sin recalcular. |
| Turnos pendientes (vacaciones) | "Vence en 4 días — 19 de sept de 2026" para un ingreso del 14-ene-2024 | El vencimiento es el fin del período de causación **más un año** (CST 187): el período 2024-01-14..2025-01-13 venció el 2026-01-13 (`VENCIDA`) y el siguiente vence el 2027-01-13 | Datos del mock, no una regla: pintar `fecha_vencimiento`, `dias_para_vencimiento` (negativo si venció) y `estado_vencimiento`. |
| Liquidación (vacaciones) | "Salario promedio $1.750.905" para un operario de cosecha | Es el SMLV placeholder de `empleados.salario_base`; para PRODUCCION el backend promedia el año anterior (CST 192) | Etiquetar "Salario promedio" solo si `base.metodo_base = PROMEDIO` y "Salario" si `ULTIMO_SALARIO`; pintar `base.base_mensual` y `base.valor_dia`. |
| Histórico (vacaciones) | Estado "Anulada"; columna "Fecha pago" | El estado es `CANCELADA`; `fecha_pago` solo existe tras `POST …/pago` (es `null` mientras esté `APROBADA`) | Mapear `CANCELADA` → "Anulada" y dejar la columna vacía mientras no haya pago. |
| Turnos pendientes (vacaciones) | "Días pendientes" enteros (15, 8, 22, 12) | La causación es proporcional y viaja con dos decimales (10,63; 14,17) | Formatear con 2 decimales o redondear en el front, pero enviar al backend el número tal cual. |
| Comprobante (vacaciones) | Sin fecha fin, días calendario, períodos ni seguridad social; "Total a pagar" sin deducciones | El comprobante trae `calendario` (con los días no hábiles), `periodos_afectados[]`, `base.componentes` con las exclusiones del art. 192, la fila de compensación, `metodo_liquidacion` y el bloque `seguridad_social`. **v1.11:** en `DIRECTO` el comprobante **descuenta** salud, pensión y FSP del trabajador sobre el disfrute (`aplicadas: true`) y paga `resultado.valor_neto`; en `NOMINA` el bloque es informativo porque descuenta la nómina | Pintar "Total devengado" (`valor_total`), las filas de `resultado.deducciones` con `seguridad_social.tasas` y "Neto a pagar" (`valor_neto`); al pagar mostrar `pago.neto_pagado`. Las vacaciones liquidadas antes de v1.11 traen deducciones en 0 (su valor pagado fue bruto). |
| Formulario (liquidación final) | Inputs *Salario / Aux. Transporte / Días* editables con totales calculados en el navegador (`$-0` con `-2`) | El backend es la única fuente de cálculo: un valor editado es un **ajuste con motivo** (`ajustes[CODIGO]`), auditado y congelado en el comprobante | Enviar `POST …/preview` en cada cambio y re-pintar `data.conceptos`; nunca multiplicar en el front. |
| Tipo (liquidación final) | "Liquidación Normal — para colaboradores activos: cesantías, intereses, prima y vacaciones" | Pagar cesantías a un activo fuera del Dec. 1562/2019 está prohibido (CST 254); la prima se paga por semestres y las vacaciones tienen su pestaña | Es una **simulación** (`tipo = SIMULACION`, `fecha_corte`): estado de cuenta con marca "no constituye pago", sin guardar. Cambiar el subtítulo. |
| Detalle (liquidación final) | "Salario Pendiente — 1 días" como primer devengado automático | La nómina del período contiene al colaborador hasta la fecha de retiro: pagarlo aquí duplicaría el salario (D3) | Pintar `nomina.ultima_nomina` y la advertencia `ULTIMA_NOMINA_SIN_CERRAR`; `SALARIO_PENDIENTE` solo como captura manual con motivo en `devengados_manuales[]`. |
| Detalle (liquidación final) | "Tipo de Contrato: INDEFINIDO" | Ahora existe `empleado_contratos.tipo_contrato` (default `INDEFINIDO`) + `fecha_fin_pactada`; la liquidación lo congela y admite override con `motivo_override` | Pintar `contrato.tipo_contrato_etiqueta`; ofrecer el override solo con motivo. |
| Formulario y listado (liquidación final) | "Motivo de Retiro" select y "Causa Terminación" | `empleados.motivo_retiro` es texto libre; la indemnización depende de un catálogo | Select desde `GET …/motivos` (`codigo`, `etiqueta`, `indemniza`); en el listado pintar `motivo_etiqueta`. |
| Detalle (liquidación final) | Cesantías $3.650.000, intereses $438.000, prima $1.850.000, vacaciones $875.000 para un FIJO al mínimo con 2,3 años | Valores de ejemplo: con SMLV 2026 el mismo colaborador da 666.666,67 / 26.666,67 / 666.666,67 / 2.011.206,21 (34,46 días) | Pintar `data.conceptos` y `data.totales` tal cual. |
| Detalle (liquidación final) | "Seguridad Social −$280.000" sobre las prestaciones | Salud y pensión del trabajador solo gravan lo **salarial** (Ley 100 art. 17): cesantías, intereses, prima, vacaciones compensadas e indemnización no cotizan | `conceptos.deducciones[SALUD|PENSION]` con `base = SALARIO_PENDIENTE` (0 si no hay); mostrar `seguridad_social.nota`. |
| Detalle (liquidación final) | Botón "Aceptar" | Es la **aprobación**: congela el cálculo, termina el contrato y registra el retiro en la ficha (D4) | `POST …/{id}/aprobar {calculo_hash}` → APROBADA; luego `POST …/{id}/pago` → PAGADA. Confirmar con el usuario antes de aprobar. |
| Detalle (liquidación final) | Botón "WhatsApp" | El ex-trabajador no tiene usuario: el enlace debe abrir sin sesión | `window.open(compartir.whatsapp_url)`; el enlace firmado dura 72 h; solo en APROBADA/PAGADA. |
| PDF (liquidación final) | Nro. "LIQ1" | Numeración por id (como lo era `VAC-{id}` hasta el 2026-12-19) | `numero_comprobante = LIQ-{id}`. |
