# API — Novedades

> **Versión 1.10 (2026-12-19).** Módulo **Novedades**: listado unificado por colaborador (ausencias, vacaciones y terminaciones de contrato), bundle del wizard "Registrar Novedad", registro/edición de ausencias por fecha, sin planilla, **solicitud de vacaciones** (§5), **terminación de contrato** (§6) e **importación masiva** desde Excel o CSV (§8). Plan: [PLAN_NOVEDADES.md](./PLAN_NOVEDADES.md). Las ausencias reportadas desde la planilla (Paso 5) siguen documentadas en [API_AUSENCIAS.md](./API_AUSENCIAS.md) y comparten implementación con este módulo. **v1.1 (PR-N3):** la planilla pasa a ser cliente **por fecha** de las novedades (cobertura, `show`, `wizard-init`, resumen, `colaboradores/select?fecha=`) y las parciales salen de todo cálculo; ver §7. **v1.2 (PR-N4):** la pestaña Vacaciones registra una **solicitud** (`vacaciones.estado = PENDIENTE`) que reserva el rango sin consumir saldo ni tocar la nómina; se aprueba liquidándola desde Liquidaciones con `solicitud_id` o se rechaza (§5; [API_LIQUIDACIONES.md](./API_LIQUIDACIONES.md) v1.8 §10.14). **v1.3 (PR-N5):** la pestaña Terminación de contrato registra el retiro (fecha, incluso futura; motivo del catálogo; carta; observaciones) con el **mismo** `RetiroContratoService` que `PUT colaboradores/{id}` y la liquidación final, con las guardas del wizard, y devuelve el enlace a la liquidación final (§6). **v1.4 (PR-N6):** la columna "Afecta subsidio de transporte" del Paso 1 (`afecta_auxilio_transporte`) ya **entra a la nómina**: los días de una ausencia remunerada cuyo motivo la tiene en `false` vuelven a la base del auxilio (§7; [API_NOMINA.md §9.3](./API_NOMINA.md)). Sin endpoints nuevos en este módulo. **v1.5 (PR-N7):** el botón "Importar Novedades" del listado: `GET novedades/importar/plantilla` → `POST novedades/importar/validar` (dry run) → `POST novedades/importar` (todo o nada), una fila por novedad cruzada por cédula, con las mismas reglas que `POST novedades/ausencias` (§8; formato del archivo en [ESTRUCTURA_EXCEL_NOVEDADES.md](./ESTRUCTURA_EXCEL_NOVEDADES.md)). Con esto el módulo queda completo (PR-N1..N7). **v1.6 (PR-L15, 2026-10-07):** `GET novedades` expone `modo_pago` (`DIRECTO` | `NOMINA`) en las filas `VACACION` y una solicitud se puede aprobar con pago en nómina (§5.4). Sin endpoints nuevos ni cambios de forma en este módulo. **v1.7 (PR-N8, 2026-10-12):** registrar y aprobar son dos actos distintos: una ausencia del wizard nace **PENDIENTE** salvo que traiga el soporte y quien registra pueda aprobar; **subir el soporte aprueba** (si quien lo sube puede aprobar) y el botón "Aprobar" aprueba sin soporte, que nunca es obligatorio; la importación conserva D5; y la **nómina bloquea** liquidar y cerrar con ausencias o solicitudes de vacaciones PENDIENTE en el período (§0, §4.6, §5.4, §7; [API_NOMINA.md §5.1 y §6.1](./API_NOMINA.md)). `init` añade `estado_inicial_con_soporte`; `POST …/documento` responde `advertencias[]` (nueva `SOPORTE_SIN_APROBAR`). Sin endpoints nuevos. **v1.8 (2026-10-26):** el Paso 2 rellena "Entidad (EPS o ARL)" con la afiliación de la ficha: `GET colaboradores/select` trae ahora `eps` y `arl` de cada colaborador y filtra de verdad por `q` (palabra a palabra sobre nombres y cédula; antes se ignoraba). Sin endpoints nuevos ni cambios en `POST novedades/ausencias` (§3, §4.1; [API_COLABORADORES.md §0](./API_COLABORADORES.md)). **v1.9 (2026-10-27):** el **"Soporte de novedad laboral"** (el PDF que firman el empleador y el colaborador, antes armado por el front) sale del backend: `GET novedades/ausencias/{id}/comprobante` (JSON) y `…/comprobante/pdf` (§4.7), con el membrete de la empresa y el formato nuevo de los PDF ([PDF_DESPRENDIBLES.md](./PDF_DESPRENDIBLES.md)). **v1.10 (2026-12-19):** **registro tardío** de la solicitud de vacaciones: `fecha_inicio` admite hasta **30 días antes de hoy** (antes exigía ≥ hoy), para anotar al armar la nómina un disfrute que ya empezó; nace con la advertencia `VACACIONES_RETROACTIVAS` y `init` publica la ventana en `parametros.vacaciones` (§3, §5.1, §5.2). Sin endpoints ni migraciones nuevas.

---

## 0. Base, permisos y códigos

**Base URL:** `{host}/api/v1/tenant` · **Headers:** `Authorization: Bearer …`, `X-Tenant-Id: …`, JSON (multipart donde se indica).

**Permisos** (`check.permission` = "cualquiera de"; el super admin pasa sin permisos; seeder `AddNovedadesPermissionsSeeder`):

| Ruta | Permiso |
|---|---|
| `GET novedades/init` | `novedades.ver` o `novedades.crear` |
| `GET novedades` | `novedades.ver` |
| `POST novedades/ausencias` | `novedades.crear` |
| `GET novedades/ausencias/{ausencia}` · `GET …/documento` · `GET …/comprobante[/pdf]` (v1.9) | `novedades.ver` o `operaciones.ver` |
| `PUT novedades/ausencias/{ausencia}` | `novedades.editar` o `operaciones.editar` |
| `DELETE novedades/ausencias/{ausencia}` | `novedades.eliminar` o `operaciones.eliminar` |
| `POST …/aprobar` · `POST …/rechazar` | `novedades.aprobar` o `configuracion.editar` |
| `POST …/documento` | `novedades.editar` o `configuracion.editar` |
| `POST novedades/vacaciones` (v1.2) | `novedades.crear` |
| `PUT novedades/vacaciones/{vacacion}` (v1.2) | `novedades.editar` |
| `POST novedades/vacaciones/{vacacion}/rechazar` (v1.2) | `novedades.aprobar` |
| Aprobar la solicitud = `GET liquidaciones/vacaciones/colaboradores/{e}/preview?solicitud_id=` + `POST liquidaciones/vacaciones` | `liquidaciones.liquidar` (`init` lo anticipa en `permisos.puede_liquidar_vacaciones`) |
| `POST novedades/terminaciones` (v1.3) | `novedades.crear` |
| `GET novedades/terminaciones/{contrato}` (v1.3) | `novedades.ver` |
| Corregir o deshacer una terminación = `PUT colaboradores/{id}` | `colaboradores.editar` ([API_COLABORADORES.md §4](./API_COLABORADORES.md)) |
| Liquidar el retiro = `liquidaciones/finales/*` | `liquidaciones.*` (`init` lo anticipa en `permisos.puede_liquidar_final`) |
| `GET novedades/importar/plantilla` (v1.5) | `novedades.importar` o `novedades.ver` |
| `POST novedades/importar/validar` · `POST novedades/importar` (v1.5) | `novedades.importar` (`init` lo anticipa en `permisos.puede_importar`; el estado inicial de lo importado depende además de `novedades.aprobar`, D5, que la importación conserva en v1.7: D8.5) |
| Legacy `PUT/DELETE ausencias/{id}`, `/aprobar`, `/rechazar`, `/documento` | mismas combinaciones (misma URL, mismo controller) |
| `POST operaciones/{id}/ausencias[/bulk\|/faltantes]` | `operaciones.crear` o `novedades.crear` |
| `GET motivos-ausencia/select` · `GET colaboradores/select` | + `novedades.crear`, `novedades.editar` |

**Estado inicial de una ausencia (D5, ajustada por PR-N8 el 2026-10-12):** desde el wizard de Novedades nace **PENDIENTE** siempre, salvo que `POST novedades/ausencias` traiga `documento` **y** quien registra pueda aprobar (super admin o `novedades.aprobar`): entonces nace **APROBADA** (`aprobado_por` = creador). Se aprueba de dos maneras: **subiendo el soporte** (`POST …/documento`, o `documento` en el `PUT`; aprueba solo si quien lo sube puede aprobar, si no queda adjunto con la advertencia `SOPORTE_SIN_APROBAR`) o con el **botón "Aprobar"** (`POST …/aprobar`, sin soporte: `SOPORTE_REQUERIDO` solo advierte). El soporte **nunca** es obligatorio. Desde la planilla siempre PENDIENTE (la aprueba la cascada al aprobar la planilla). La **importación conserva D5** (APROBADA si quien importa puede aprobar, §8). `GET novedades/init` lo anticipa en `estado_inicial_ausencias` (siempre `PENDIENTE`) y `estado_inicial_con_soporte`. **Mientras una ausencia de día completo o una solicitud de vacaciones esté PENDIENTE, la nómina no liquida al colaborador ni se cierra** (409 `NOVEDADES_PENDIENTES_EN_PERIODO` / `NOMINA_CON_NOVEDADES_PENDIENTES`, [API_NOMINA.md §5.1 y §6.1](./API_NOMINA.md)); solo quedan fuera las ausencias PENDIENTE de una planilla aún en BORRADOR (las decide la cascada) y las parciales.

**Códigos:**

| HTTP | `code` | Dónde |
|---|---|---|
| 404 | `NOVEDAD_NO_ENCONTRADA` · `EMPLEADO_NO_ENCONTRADO` · `DOCUMENTO_NO_ENCONTRADO` · `OPERACION_NO_ENCONTRADA` | binding de otro tenant; novedad sin soporte; 🆕 **(2026-12-17)** `NOVEDAD_NO_ENCONTRADA` también si otra operación eliminó la novedad mientras se eliminaba, aprobaba, rechazaba, editaba o se le adjuntaba el soporte |
| 409 | `OPERACION_APROBADA` | **solo** `POST operaciones/{id}/ausencias` y `/bulk` (decisión 9) |
| 409 | `AUSENCIA_ESTADO_INVALIDO` | aprobar/rechazar fuera de PENDIENTE; editar una RECHAZADA |
| 409 | `AUSENCIA_LIQUIDADA` | DELETE de una LIQUIDADA |
| 409 | `NOVEDAD_DESACTUALIZADA {campo, estado_actual}` | 🆕 **(2026-12-17)** PUT sobre una novedad que cambió de estado, colaborador, fechas u horario mientras se editaba (otra persona la aprobó, la rechazó o la editó, o se cerró la nómina). No guarda nada: recargar el detalle y reintentar |
| 409 | `NOVEDAD_CAMPO_NO_EDITABLE {campos_rechazados[], campos_editables[]}` | PUT con un campo que el estado no admite (matriz §4.3) |
| 409 | `NOVEDAD_EN_NOMINA_CERRADA {dias[], nominas[]}` | PUT que agrega o quita días dentro de una nómina CERRADA; DELETE de una APROBADA con días en nómina CERRADA |
| 415 | `MIME_NOT_PREVIEWABLE` | `GET …/documento?inline=1` con un mime no previsualizable |
| 422 | `NOVEDAD_SOLAPADA {novedad{}}` | el colaborador ya tiene una novedad de **día completo** no rechazada que cubre alguna fecha del rango (D6); en todos los caminos de escritura, planilla incluida |
| 422 | `RANGO_INVALIDO {errors.fecha_fin}` · `HORARIO_INVALIDO {errors.hora_inicio}` · `MOTIVO_INACTIVO {errors.motivo_ausencia_id}` | normalización |
| 422 | `COLABORADOR_SIN_CONTRATO_VIGENTE {errors.empleado_id, dias_sin_vinculo[]}` | algún día del rango sin contrato activo (sin contratos registrados: solo se exige no superar `fecha_retiro` ni ficha inactiva sin retiro) |
| 404 | `VACACION_NO_ENCONTRADA` | (v1.2) `{vacacion}` de otro tenant en `novedades/vacaciones/*` |
| 409 | `VACACION_SOLICITUD_NO_PENDIENTE {estado}` | (v1.2) editar o rechazar una solicitud que ya no está PENDIENTE |
| 409 | `VACACIONES_SOLAPADAS {vacaciones[]}` · `VACACION_EN_NOMINA_CERRADA {nominas[]}` | (v1.2) solicitud sobre otra vacación viva (solicitudes incluidas) o sobre una nómina CERRADA |
| 422 | `VACACIONES_DIAS_INVALIDOS` · `VACACIONES_SOLICITUD_RETROACTIVA` · `VACACIONES_INICIO_NO_HABIL` · `EMPLEADO_NO_ELEGIBLE` · `VACACIONES_FUERA_DE_CONTRATO` · `VACACIONES_CON_AUSENCIA_EN_RANGO` · `CONFIG_LEGAL_INCOMPLETA` | (v1.2) solicitud de vacaciones (§5.1) |
| 404 | `TERMINACION_NO_ENCONTRADA` | (v1.3) `{contrato}` de otro tenant, inactivo o que no es un contrato TERMINADO |
| 409 | `COLABORADOR_YA_RETIRADO {fecha_retiro, motivo_retiro, enlaces{corregir, liquidacion_final}}` | (v1.3) la ficha ya registra un retiro: corregir o deshacer es del `PUT colaboradores/{id}` |
| 409 | `COLABORADOR_SIN_CONTRATO_VIGENTE {contratos[], enlaces{corregir}}` | (v1.3) lleva contratos pero ninguno VIGENTE (sin contratos registrados sí se termina: solo la ficha) |
| 409 | `VACACION_POSTERIOR_AL_RETIRO {vacaciones[]}` · `VACACION_SOLICITUD_PENDIENTE {vacaciones[]}` | (v1.3) vacación APROBADA/PAGADA, o solicitud PENDIENTE, con disfrute después de la fecha de retiro |
| 422 | `MOTIVO_RETIRO_INVALIDO {motivos[]}` · `FECHA_RETIRO_INVALIDA {fecha_retiro, fecha_inicio, errors.fecha_retiro}` · `NOVEDAD_POSTERIOR_AL_RETIRO {ausencias[], errors.fecha_retiro}` | (v1.3) terminación (§6.1) |
| 422 | `NOVEDADES_ARCHIVO_INVALIDO {motivo: NO_LEGIBLE \| CABECERAS_FALTANTES \| MAX_FILAS, faltantes[]?, cabeceras_encontradas[]?, filas?}` · `NOVEDADES_ARCHIVO_VACIO` | (v1.5) el archivo no se puede leer, le faltan cabeceras obligatorias, no tiene filas o supera las 1.000 (§8) |
| 422 | `NOVEDADES_ARCHIVO_CON_ERRORES {data}` | (v1.5) `POST novedades/importar` con al menos una fila con error: `data` es la misma tabla de `validar` y **no se insertó nada** |
| 403 | `PERMISSION_DENIED` | middleware |

**Advertencias** (`advertencias[]` en crear, editar, aprobar y, desde v1.7, subir soporte; cada una `{code, mensaje, ...}`): `SOPORTE_REQUERIDO` (el motivo exige soporte y no se adjuntó: advierte, no bloquea; decisión 12), `DIAS_EN_NOMINA_CERRADA {dias[], nominas[]}` (días dentro de nóminas ya cerradas, que no se recalculan; decisión 15), `SOPORTE_SIN_APROBAR` (v1.7, D8.2: el soporte quedó adjunto pero quien lo subió no puede aprobar y la novedad sigue PENDIENTE; en crear con `documento`, editar con `documento` y `POST …/documento`). En la solicitud de vacaciones (v1.2, §5.1): `VACACIONES_SALDO_INSUFICIENTE`, `VACACIONES_FECHA_FIN_AJUSTADA`, `AUSENCIAS_PENDIENTES_EN_RANGO`, `VACACIONES_SIN_AVISO_15_DIAS`, `VACACIONES_DISFRUTE_MENOR_6_DIAS`, `CALENDARIO_FESTIVOS_AUSENTE`. En la terminación (v1.3, §6.1): `RETIRO_FUTURO {fecha_retiro, dias}`, `VACACION_SOLICITUD_PENDIENTE {vacaciones[]}` (solicitud anterior al retiro: la liquidación final la bloqueará), `VACACIONES_PENDIENTES_DE_PAGO {vacaciones[]}`, `NOVEDAD_PENDIENTE_POSTERIOR_AL_RETIRO {ausencias[]}`, `NOMINA_POSTERIOR_AL_RETIRO {nominas[]}`, `NOMINA_BORRADOR_REQUIERE_RELIQUIDAR {nominas[]}`, `LIQUIDACION_EN_CURSO {liquidacion_id, numero_comprobante, fecha_retiro, misma_fecha}`. En la importación (v1.5, §8, por fila): `SOPORTE_REQUERIDO`, `DIAS_EN_NOMINA_CERRADA {dias[], nominas[]}`, `NOVEDAD_FUTURA {fecha_inicio}`, `TRABAJO_REGISTRADO_EN_EL_RANGO {fechas[]}`.

---

## 1. Conceptos

- **Novedades no es una tabla**: `GET novedades` es un `UNION ALL` de `ausencias`, `vacaciones` y las terminaciones (`empleado_contratos` TERMINADO, o la ficha con `fecha_retiro` cuando el tenant no lleva contratos). Cada fuente sigue siendo dueña de su dato.
- **Categorías (pestañas)** derivadas del `tipo_base` por `App\Constants\CategoriasNovedad`: `PERMISOS_LICENCIAS` (permiso remunerado y no remunerado, calamidad, licencias de maternidad, paternidad y luto, OTRO) · `INCAPACIDADES` (EPS, ARL) · `AUSENCIAS_SANCIONES` (injustificada, suspensión) · `VACACIONES` · `TERMINACION_CONTRATO`. Los motivos custom del tenant heredan la pestaña de su `tipo_base`.
- **Origen** de una ausencia: `PLANILLA` (nació en el Paso 5 y conserva `operacion_id`), `NOVEDADES` (este módulo, `operacion_id` nulo) o `IMPORTACION` (PR-N7).
- **Parcial (horario, D3)**: `hora_inicio`/`hora_fin` presentes ⇒ un solo día, `dias_calendario = 0`, `parcial: true`, `horario: "07:00-09:30"`. Es informativa: no cuenta como día de ausencia, no cubre el día en cobertura, no bloquea ni es bloqueada por el solape.
- **Un solo criterio para "¿quién tiene novedad hoy?"** (`NovedadesDelDiaService`): ausencia de día completo no RECHAZADA que cubra la fecha, de cualquier origen, más vacación PENDIENTE | APROBADA | PAGADA. Lo usa ya `POST operaciones/{id}/ausencias/faltantes` y, desde PR-N3, la cobertura y el wizard de la planilla.

---

## 2. `GET novedades` — listado unificado

**Query:** `q` (nombre o documento, ILIKE) · `empleado_id` · `categoria` (código de pestaña) · `tipo` (id de motivo, `tipo_base`, `VACACIONES` o código de `MotivosRetiro`) · `fuente` (`AUSENCIA` \| `VACACION` \| `TERMINACION`) · `estado` · `origen` (`PLANILLA` \| `NOVEDADES` \| `IMPORTACION` \| `SISTEMA` \| `HISTORICO` \| `LIQUIDACION_FINAL` \| `CONTRATO` \| `FICHA`) · `desde` / `hasta` (solape con el rango de la fila, `AAAA-MM-DD`) · `per_page` (1-100, default 15) · `page` · `con_totales=1` (totales por categoría con los mismos filtros).

Orden: `fecha_inicio DESC, id DESC`. Un `tipo` desconocido o una combinación imposible (`fuente=AUSENCIA&categoria=VACACIONES`) devuelve vacío, no error.

```json
// GET /novedades?empleado_id=10&desde=2026-05-01&hasta=2026-05-31&con_totales=1
{
  "data": [
    {
      "fuente": "AUSENCIA", "id": 77,
      "empleado": { "id": 10, "nombre_completo": "Ana María Pérez Gómez", "documento": "52000001", "eliminado": false },
      "categoria": "INCAPACIDADES",
      "tipo": { "codigo": "INCAPACIDAD_EPS", "nombre": "Incapacidad EPS - General", "color": "#3b82f6", "motivo_ausencia_id": 3 },
      "fecha_inicio": "2026-05-13", "fecha_fin": "2026-05-20", "dias": 8, "dias_calendario": 8,
      "parcial": false, "horario": null,
      "estado": "APROBADA", "origen": "NOVEDADES", "tiene_soporte": true,
      "contrato_id": null, "liquidacion_id": null, "reingreso": false,
      "enlaces": { "detalle": "novedades/ausencias/77", "colaborador": "colaboradores/10", "operacion": null }
    },
    {
      "fuente": "AUSENCIA", "id": 78, "empleado": { "...": "..." },
      "categoria": "PERMISOS_LICENCIAS",
      "tipo": { "codigo": "PERMISO_REMUNERADO", "nombre": "Permiso remunerado", "color": "#22c55e", "motivo_ausencia_id": 6 },
      "fecha_inicio": "2026-05-06", "fecha_fin": "2026-05-06", "dias": 0, "dias_calendario": 0,
      "parcial": true, "horario": "07:00-09:30",
      "estado": "APROBADA", "origen": "PLANILLA", "tiene_soporte": false,
      "enlaces": { "detalle": "novedades/ausencias/78", "colaborador": "colaboradores/10", "operacion": "operaciones/412" }
    },
    {
      "fuente": "VACACION", "id": 15, "empleado": { "...": "..." },
      "categoria": "VACACIONES",
      "tipo": { "codigo": "VACACIONES", "nombre": "Vacaciones", "color": "#14b8a6", "motivo_ausencia_id": null },
      "fecha_inicio": "2026-05-04", "fecha_fin": "2026-05-21", "dias": 15, "dias_calendario": 18,
      "parcial": false, "horario": null, "estado": "PAGADA", "origen": "SISTEMA", "tiene_soporte": false,
      "enlaces": { "detalle": "liquidaciones/vacaciones/15", "colaborador": "colaboradores/10", "operacion": null }
    },
    {
      "fuente": "TERMINACION", "id": 31, "empleado": { "...": "..." },
      "categoria": "TERMINACION_CONTRATO",
      "tipo": { "codigo": "RENUNCIA", "nombre": "Renuncia voluntaria", "color": "#6b7280", "motivo_ausencia_id": null },
      "fecha_inicio": "2026-05-31", "fecha_fin": "2026-05-31", "dias": null, "dias_calendario": null,
      "parcial": false, "horario": null, "estado": "LIQUIDADA", "origen": "CONTRATO", "tiene_soporte": true,
      "contrato_id": 31, "liquidacion_id": 9, "reingreso": false,
      "enlaces": { "detalle": "novedades/terminaciones/31", "colaborador": "colaboradores/10", "operacion": null, "liquidacion": "liquidaciones/finales/9" }
    }
  ],
  "meta": {
    "current_page": 1, "last_page": 1, "per_page": 15, "total": 4,
    "totales": { "total": 4, "PERMISOS_LICENCIAS": 1, "INCAPACIDADES": 1, "AUSENCIAS_SANCIONES": 0, "VACACIONES": 1, "TERMINACION_CONTRATO": 1 }
  }
}
```

Por fuente:

| Fuente | `tipo.codigo` | `dias` | `estado` | `origen` | `enlaces.detalle` |
|---|---|---|---|---|---|
| `AUSENCIA` | `tipo_base` | `dias_calendario` (0 si parcial) | PENDIENTE \| APROBADA \| RECHAZADA \| LIQUIDADA | PLANILLA \| NOVEDADES \| IMPORTACION | `novedades/ausencias/{id}` |
| `VACACION` | `VACACIONES` | días hábiles | PENDIENTE \| APROBADA \| PAGADA \| **RECHAZADA** (CANCELADA sin `liquidado_at`: solicitud rechazada, PR-N4). Las anulaciones de una liquidación (CANCELADA con `liquidado_at`) no se listan; las liquidaciones solo en dinero (sin fechas) tampoco | SISTEMA \| HISTORICO \| LIQUIDACION_FINAL | `liquidaciones/vacaciones/{id}` |

**`modo_pago`** (v1.6, PR-L15): cada fila trae `modo_pago` = `DIRECTO` | `NOMINA` en `fuente = VACACION` (cómo se paga la vacación: desde Liquidaciones o en la nómina que cubre cada tramo; [API_LIQUIDACIONES.md §10.15](./API_LIQUIDACIONES.md)) y `null` en las demás fuentes. Solo lectura: se escoge al liquidar desde Liquidaciones; una solicitud `PENDIENTE` siempre dice `DIRECTO` hasta que se apruebe.
| `TERMINACION` | código de `MotivosRetiro` resuelto desde la etiqueta de `motivo_terminacion` (`OTRO` si no coincide) | `null` | **PROGRAMADA** (fecha futura) \| **EFECTIVA** \| **LIQUIDADA** (hay liquidación final no anulada) | `CONTRATO` (contrato TERMINADO) \| `FICHA` (ficha con `fecha_retiro` sin contratos registrados) | `novedades/terminaciones/{contrato}` (§6.2) o `null` para FICHA; `enlaces.liquidacion` cuando está liquidada |

`empleado.eliminado = true` cuando la ficha está eliminada: la historia se conserva. `reingreso = true` cuando existe un contrato posterior a la terminación. `tiene_soporte` de una terminación es el adjunto del **contrato** (`empleado_contratos.adjunto_path`), no la carta de terminación: esa se ve en el detalle (§6.2, `documento`).

---

## 3. `GET novedades/init` — bundle del wizard (Paso 1)

```json
{
  "categorias": [
    {
      "codigo": "PERMISOS_LICENCIAS", "etiqueta": "Permisos y Licencias", "fuente": "AUSENCIA", "orden": 1, "color": null,
      "motivos": [
        { "id": 6, "nombre": "Permiso remunerado", "tipo_base": "PERMISO_REMUNERADO", "es_remunerada": true, "porcentaje_pago_default": "100.00",
          "afecta_auxilio_transporte": false, "afecta_nomina": true, "requiere_soporte": false, "color": "#22c55e", "condicion": "Según empresa", "norma_legal": "CST Art. 57" }
      ]
    },
    { "codigo": "INCAPACIDADES", "etiqueta": "Incapacidades", "fuente": "AUSENCIA", "orden": 2, "color": null, "motivos": [ "..." ] },
    { "codigo": "AUSENCIAS_SANCIONES", "etiqueta": "Ausencias y Sanciones", "fuente": "AUSENCIA", "orden": 3, "color": null, "motivos": [ "..." ] },
    { "codigo": "VACACIONES", "etiqueta": "Vacaciones", "fuente": "VACACION", "orden": 4, "color": "#14b8a6", "motivos": [] },
    { "codigo": "TERMINACION_CONTRATO", "etiqueta": "Terminación de Contrato", "fuente": "TERMINACION", "orden": 5, "color": "#6b7280", "motivos": [],
      "motivos_retiro": [ { "codigo": "RENUNCIA", "etiqueta": "Renuncia voluntaria", "indemniza": false, "norma": "CST art. 61-1h" }, "..." ] }
  ],
  "parametros": {
    "liq_vacaciones_sabado_habil": false, "dias_vacaciones_anuales": 15,
    "soporte": { "mimes": ["pdf","jpg","jpeg","png","webp","doc","docx"], "max_kb": 10240 },
    "vacaciones": { "dias_retroactivos_max": 30, "fecha_inicio_minima": "2026-11-19" }
  },
  "permisos": { "puede_aprobar": true, "puede_importar": true, "puede_liquidar_vacaciones": true, "puede_liquidar_final": true },
  "estado_inicial_ausencias": "PENDIENTE",
  "estado_inicial_con_soporte": "APROBADA"
}
```

Solo motivos activos. Las columnas de la tabla del mock: **REMUNERADO** = `es_remunerada`, **% REMUNERACIÓN** = `porcentaje_pago_default`, **AFECTA SUBSIDIO DE TRANSPORTE** = `afecta_auxilio_transporte`. El Paso 2 usa `GET colaboradores/select?q=&fecha=` ([API_COLABORADORES.md §0](./API_COLABORADORES.md)); **v1.8:** cada ítem trae `eps` y `arl` de la ficha (o `null`), con los que el front rellena "Entidad (EPS o ARL)" al elegir el colaborador (§4.1), y `q` filtra en el servidor por nombre o cédula. `motivos_retiro[]` (pestaña TERMINACION_CONTRATO) es el catálogo que acepta `POST novedades/terminaciones` (§6.1); `permisos.puede_liquidar_vacaciones` y `puede_liquidar_final` (= `liquidaciones.liquidar`) dicen si mostrar los botones que llevan a Liquidaciones. **v1.7:** `estado_inicial_ausencias` es siempre `PENDIENTE` (D8.1); `estado_inicial_con_soporte` dice con qué estado nacerá la novedad si el Paso 2 adjunta el certificado (`APROBADA` solo cuando `permisos.puede_aprobar`). `permisos.puede_aprobar` decide además si mostrar el botón "Aprobar" en el detalle y si subir el soporte aprueba. **v1.10:** `parametros.vacaciones` trae la ventana del registro tardío de la solicitud (§5.1): `fecha_inicio_minima` = hoy − `dias_retroactivos_max` (30) según la fecha del servidor; es el `min` del selector de fecha de inicio de la pestaña Vacaciones (el ejemplo es el de un `init` pedido el 2026-12-19).

---

## 4. Ausencias (`novedades/ausencias`)

### 4.1 Crear — `POST novedades/ausencias` (JSON o multipart)

| Campo | Regla |
|---|---|
| `empleado_id` | requerido |
| `motivo_ausencia_id` | requerido; del tenant y activo (422 `MOTIVO_INACTIVO`) |
| `fecha_inicio` | requerido, `AAAA-MM-DD`; libre (sin planilla) |
| `fecha_fin` | opcional, default = `fecha_inicio`; `>= fecha_inicio` (422 `RANGO_INVALIDO`) |
| `hora_inicio`, `hora_fin` | opcionales, `HH:MM`; las dos o ninguna, `hora_fin > hora_inicio`, un solo día (422 `HORARIO_INVALIDO`) |
| `entidad` (100) · `numero_radicado` (50) · `porcentaje_pago` (0-100, default del motivo) · `observacion` (2000) | opcionales. **v1.8 — `porcentaje_pago` en una `INCAPACIDAD_EPS`:** es la tasa del tramo general (días 3 a 90 del evento; legal 66,67). La nómina pone siempre los días 1-2 al 100 % (a cargo del empleador), baja al 50 % del día 91 en adelante salvo que esta tasa sea mayor que la legal (política de la empresa), y nunca paga un día por debajo de SMLV/30 ([API_NOMINA.md §9.6](./API_NOMINA.md)). *Hasta 2026-10-26 la nómina ignoraba este campo para EPS.* No hace falta registrar aparte los días 91+. **v1.8 — prellenado de `entidad`:** al elegir el colaborador en el Paso 2, el front toma `eps` o `arl` del ítem de `GET colaboradores/select` según el `tipo_base` del motivo elegido en el Paso 1 (`INCAPACIDAD_EPS` → `eps`, `INCAPACIDAD_ARL` → `arl`; otros motivos no prellenan) y lo deja editable; si viene `null`, el campo queda vacío. El backend **no** rellena nada: guarda lo que llegue en `entidad` |
| `documento` | opcional; pdf, jpg, jpeg, png, webp, doc, docx; 10 MB. Se guarda en el expediente del colaborador (categoría `PERMISOS_LICENCIAS`, `tipo_documento` = `tipo_base`). **v1.7 (D8.1):** con `documento` la novedad nace **APROBADA** si quien registra puede aprobar; si no, PENDIENTE con el soporte adjunto y la advertencia `SOPORTE_SIN_APROBAR`. Sin `documento` nace **PENDIENTE** siempre |

Guardas en orden: rango y horario → motivo → vínculo en **todo el rango** → solape (D6) → estado inicial (D5 ajustada: PENDIENTE; APROBADA solo con `documento` y permiso de aprobar) → transacción con lock por tenant (re-chequeo del solape) → advertencias.

**Respuesta 201** `{message, data: <detalle §4.2>, advertencias[]}`.

```bash
curl -X POST "$HOST/api/v1/tenant/novedades/ausencias" -H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: 5" \
  -F empleado_id=10 -F motivo_ausencia_id=3 -F fecha_inicio=2026-05-13 -F fecha_fin=2026-05-22 \
  -F entidad="EPS SURA" -F numero_radicado="INC-2026-0412" -F observacion="Incapacidad por cirugía" -F documento=@incapacidad.pdf
```

Solape (422):
```json
{
  "message": "El colaborador ya tiene una novedad (Permiso remunerado, APROBADA) del 2026-05-15 al 2026-05-15 que cruza las fechas indicadas.",
  "code": "NOVEDAD_SOLAPADA",
  "novedad": { "fuente": "AUSENCIA", "id": 70, "empleado_id": 10, "categoria": "PERMISOS_LICENCIAS", "tipo": { "codigo": "PERMISO_REMUNERADO", "nombre": "Permiso remunerado", "color": "#22c55e" },
               "fecha_inicio": "2026-05-15", "fecha_fin": "2026-05-15", "estado": "APROBADA", "origen": "PLANILLA", "parcial": false, "horario": null,
               "operacion_id": 410, "de_esta_planilla": false, "enlaces": { "detalle": "novedades/ausencias/70" } }
}
```

### 4.2 Detalle — `GET novedades/ausencias/{ausencia}`

`{data}` = columnas de la ausencia (`hora_inicio`/`hora_fin` como `HH:MM`; `aprobado_por_id`, `creado_por_id` con los ids) más:

```json
{
  "data": {
    "id": 77, "operacion_id": null, "empleado_id": 10, "motivo_ausencia_id": 3, "origen": "NOVEDADES",
    "tipo": "INCAPACIDAD_EPS", "fecha_inicio": "2026-05-13", "fecha_fin": "2026-05-22", "hora_inicio": null, "hora_fin": null,
    "dias_calendario": 10, "es_remunerada": true, "afecta_nomina": true, "porcentaje_pago": "66.67", "afecta_auxilio_transporte": true,
    "entidad": "EPS SURA", "numero_radicado": "INC-2026-0412", "motivo": "Incapacidad por cirugía", "observacion": "Incapacidad por cirugía",
    "estado": "APROBADA", "aprobado_at": "2026-05-13T14:02:11-05:00", "aprobado_por_id": 2, "creado_por_id": 2, "nomina_id": null,
    "categoria": "INCAPACIDADES", "parcial": false, "horario": null,
    "empleado": { "id": 10, "nombre_completo": "Ana María Pérez Gómez", "documento": "52000001", "primer_nombre": "Ana María", "primer_apellido": "Pérez", "modalidad_pago": "FIJO", "cargo": "Administrativo" },
    "motivo_ausencia": { "id": 3, "nombre": "Incapacidad EPS - General", "tipo_base": "INCAPACIDAD_EPS", "color": "#3b82f6", "requiere_soporte": true, "es_remunerada": true, "afecta_nomina": true, "porcentaje_pago_default": "66.67", "afecta_auxilio_transporte": true },
    "operacion": null, "nomina": null,
    "aprobado_por": { "id": 2, "name": "RR.HH." }, "creado_por": { "id": 2, "name": "RR.HH." },
    "documento": { "id": 501, "nombre_archivo": "incapacidad.pdf", "mime_type": "application/pdf", "archivo_tamano": 183221, "previsualizable": true,
                   "enlaces": { "descargar": "novedades/ausencias/77/documento", "visualizar": "novedades/ausencias/77/documento?inline=1", "expediente": "colaboradores/10/documentos/501" } },
    "editable": { "campos": ["fecha_inicio","fecha_fin","entidad","numero_radicado","motivo","documento"], "motivo_bloqueo": "ESTADO_APROBADA", "puede_eliminar": true, "nominas_cerradas": [] },
    "enlaces": { "detalle": "novedades/ausencias/77", "colaborador": "colaboradores/10", "operacion": null, "nomina": null }
  }
}
```

`editable.motivo_bloqueo`: `null` (PENDIENTE: todo editable) · `ESTADO_APROBADA` · `ESTADO_LIQUIDADA` (solo los campos de `campos[]`) · `RECHAZADA` (nada). `nominas_cerradas[]` = nóminas CERRADAS del colaborador que cruzan el rango: los días dentro de ellas no se pueden agregar ni quitar. El ejemplo corresponde a una incapacidad registrada **con** el certificado adjunto por quien puede aprobar (nace APROBADA, v1.7); sin `documento` nace PENDIENTE: `aprobado_por` y `aprobado_at` nulos, `documento: null`, `editable.motivo_bloqueo: null` y todos los campos editables.

### 4.3 Editar — `PUT novedades/ausencias/{ausencia}` (y legacy `PUT ausencias/{ausencia}`)

Todo `sometimes`: `empleado_id`, `motivo_ausencia_id`, `fecha_inicio`, `fecha_fin`, `hora_inicio`, `hora_fin`, `entidad`, `numero_radicado`, `porcentaje_pago`, `observacion` (o `motivo`), `documento` (multipart: `POST` + `_method=PUT`).

**Matriz de mutabilidad (D7, ajustada 2026-10-01):**

| Estado | Puede cambiar | Condición |
|---|---|---|
| PENDIENTE | todo | — |
| APROBADA / LIQUIDADA | `fecha_inicio`, `fecha_fin`, `entidad`, `numero_radicado`, `observacion`, `documento` | ningún día **agregado ni quitado** (diferencia simétrica entre el rango viejo y el nuevo) dentro de una nómina CERRADA del colaborador → 409 `NOVEDAD_EN_NOMINA_CERRADA {dias[], nominas[]}` |
| APROBADA / LIQUIDADA | `empleado_id`, `motivo_ausencia_id`, `hora_inicio`, `hora_fin`, `porcentaje_pago` | ❌ 409 `NOVEDAD_CAMPO_NO_EDITABLE {campos_rechazados[], campos_editables[]}` |
| RECHAZADA | nada | 409 `AUSENCIA_ESTADO_INVALIDO`: registre una nueva |

Al cambiar fechas o colaborador se revalidan vínculo y solape sobre el rango nuevo (excluyendo la propia). `dias_calendario` se recalcula siempre. Cambiar el motivo (PENDIENTE) re-snapshotea tipo y flags; el `porcentaje_pago` del mismo payload prevalece. **Una ausencia nacida en la planilla conserva `origen = PLANILLA` y `operacion_id`** aunque su rango ya no empiece ese día: es el caso de la incapacidad reportada como un solo día por el capataz y corregida después por RR.HH. con las fechas del certificado, con la planilla ya aprobada. La planilla aprobada **ya no bloquea** la edición (decisión 9).

**Respuesta 200** `{message, data: <detalle>, advertencias[]}`.

```bash
# Prórroga de la incapacidad #77 (APROBADA) hasta el 29
curl -X PUT "$HOST/api/v1/tenant/novedades/ausencias/77" -H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: 5" \
  -H "Content-Type: application/json" -d '{"fecha_fin":"2026-05-29","numero_radicado":"INC-2026-0412-P"}'
```

### 4.4 Eliminar — `DELETE novedades/ausencias/{ausencia}` (y legacy)

No LIQUIDADA (409 `AUSENCIA_LIQUIDADA`); una APROBADA tampoco si tiene días en nómina CERRADA (409 `NOVEDAD_EN_NOMINA_CERRADA`). Borra el soporte del expediente. 200 `{message}`. 🆕 **(2026-12-17)** Las dos guardas se comprueban sobre la novedad bloqueada: si la nómina la liquida o alguien la aprueba a la vez, el borrado espera y responde el 409 que corresponda.

### 4.5 Aprobar / Rechazar — `POST …/aprobar` · `POST …/rechazar {motivo_rechazo}` (y legacy)

**El botón "Aprobar" (D8.3):** aprueba **sin** exigir soporte; es la segunda vía de aprobación junto a subir el soporte (§4.6). Solo desde PENDIENTE (409 `AUSENCIA_ESTADO_INVALIDO`); 🆕 **(2026-12-17)** se comprueba sobre la novedad bloqueada, así que de un aprobar y un rechazar simultáneos gana el primero y el otro recibe ese 409. Aprobar devuelve `{message, data, advertencias[]}` (`SOPORTE_REQUERIDO`, `DIAS_EN_NOMINA_CERRADA`); rechazar `{message, data}`.

### 4.6 Soporte — `POST …/documento` (multipart `documento`) · `GET …/documento[?inline=1]`

Se puede adjuntar **en cualquier estado** (antes bloqueaba LIQUIDADA): el PDF de la EPS llega días después. Reemplaza el anterior. **v1.7 (D8.2): sobre una PENDIENTE, subir el soporte la APRUEBA** (`aprobado_por` = quien lo sube; auditoría "Se adjuntó soporte y se aprobó la novedad #id") **si quien lo sube puede aprobar** (super admin o `novedades.aprobar`). Si solo tiene `novedades.editar` o `configuracion.editar`, el archivo queda adjunto, la novedad sigue PENDIENTE y la respuesta trae `SOPORTE_SIN_APROBAR` para que el aprobador la apruebe con el botón (§4.5). En APROBADA, LIQUIDADA o RECHAZADA solo se adjunta. La misma regla aplica a `documento` en el `PUT` (§4.3). Respuesta 200 `{message, data: <detalle>, advertencias[]}` (`message` dice si quedó APROBADA). El archivo queda en el expediente (`colaboradores/{id}/documentos`, categoría `PERMISOS_LICENCIAS`) y `ausencias.documento_soporte` conserva la ruta por compatibilidad. `GET …/documento` descarga; `?inline=1` lo sirve inline solo si es pdf/jpeg/png/webp (415 `MIME_NOT_PREVIEWABLE`). Sin soporte: 404 `DOCUMENTO_NO_ENCONTRADO`. Eliminar el documento desde el expediente deja la novedad sin soporte **y no cambia su estado**.

### 4.7 Soporte de novedad laboral en PDF — `GET …/comprobante` · `GET …/comprobante/pdf[?inline=1]` (v1.9)

El documento que firman el empleador y el colaborador por la novedad registrada (suspensión, permiso, licencia, incapacidad…). **No es el soporte adjunto** de §4.6 (el certificado o la carta que se sube): es el formato que la finca imprime para firmar. Hasta el 2026-10-27 lo armaba el front; ahora sale del backend sobre el layout común con el **membrete y el logo de la empresa** ([PDF_DESPRENDIBLES.md](./PDF_DESPRENDIBLES.md)). Permiso `novedades.ver` u `operaciones.ver`; 404 `NOVEDAD_NO_ENCONTRADA` si la novedad es de otro tenant. Existe en **todo estado**: PENDIENTE sale con un aviso ámbar, RECHAZADA con uno rojo y el motivo. No se comparte por WhatsApp.

`GET …/comprobante` devuelve el JSON con la misma estructura que el PDF; `GET …/comprobante/pdf` el PDF `attachment` (`?inline=1` → `inline`), archivo `soporte_novedad_{documento}_{fecha_inicio}.pdf`.

```json
{
  "data": {
    "id": 77, "numero": "NOV-2026-012", "titulo": "Soporte de novedad laboral",
    "estado": "APROBADA", "estado_label": "Aprobada",
    "categoria": "AUSENCIAS_SANCIONES", "categoria_label": "Ausencias y Sanciones", "origen": "NOVEDADES", "origen_label": "Módulo de novedades",
    "empleado": { "id": 10, "nombre_completo": "Luis Pérez", "tipo_documento": "CC", "documento": "1098765432", "documento_label": "C.C. 1098765432", "cargo": "Podador" },
    "novedad": {
      "tipo": "SUSPENSION_DISCIPLINARIA", "tipo_label": "Suspensión disciplinaria", "motivo": "Suspensión disciplinaria",
      "fecha_inicio": "2026-09-12", "fecha_fin": "2026-09-14", "dias_calendario": 3, "dias_label": "3 días",
      "parcial": false, "hora_inicio": null, "hora_fin": null,
      "es_remunerada": false, "porcentaje_pago": 0, "remuneracion_label": "No remunerada",
      "afecta_nomina": true, "afecta_auxilio_transporte": true,
      "entidad": null, "numero_radicado": null, "observacion": "Llegadas tarde reiteradas"
    },
    "registro":   { "fecha": "2026-09-11", "fecha_humana": "11 de septiembre de 2026", "registrado_por": "RR.HH." },
    "aprobacion": { "fecha": "2026-09-11", "fecha_humana": "11 de septiembre de 2026", "aprobado_por": "RR.HH." },
    "rechazo": null, "nomina": null, "documento": null,
    "generado_el": "2026-10-27", "filename": "soporte_novedad_1098765432_2026-09-12.pdf"
  }
}
```

- `numero` (2026-11-16): consecutivo formal `NOV-AAAA-NNN` **por empresa y por año de registro** (el año en que se creó la novedad, no el de `fecha_inicio`). Lo reciben todas las novedades, de cualquier origen (planilla, módulo, importación), al crearse. Un número emitido no se reutiliza aunque la novedad se elimine o se rechace. Antes era `NOV-{id}`; las existentes se renumeraron en orden de registro con la migración `2026_11_16_000001`. Para enlazar o consultar se sigue usando `id`.
- `tipo_label` por `tipo_base` (Incapacidad EPS / ARL, Licencia de maternidad / paternidad / luto, Permiso remunerado / no remunerado, Ausencia injustificada, Calamidad doméstica, Suspensión disciplinaria, Otra novedad); `motivo` es el nombre del motivo paramétrico (o el tipo si no hay).
- `dias_label`: "3 días" / "1 día"; en una **parcial** "Parcial · 08:00 a. m. a 10:00 a. m. (no descuenta días)" con `dias_calendario = 0`.
- `remuneracion_label`: "No remunerada" · "Remunerada (100 %)" · "Remunerada al 66,67 %" (el `porcentaje_pago` de la novedad).
- `aprobacion` solo en APROBADA / LIQUIDADA; `rechazo { motivo, rechazado_por }` solo en RECHAZADA; `nomina { id, etiqueta }` cuando ya se liquidó; `documento` = soporte adjunto (§4.6) o `null`.

**Contenido del PDF:** membrete (logo o nombre de la finca y "Soporte de novedad laboral"; desde el 2026-11-16 sin el motivo como subtítulo ni "Generado: fecha"); banda con el motivo en mayúsculas, sin "Registrada el …" desde el 2026-11-16 (ámbar en PENDIENTE, rojo en RECHAZADA, con el aviso correspondiente); **Datos del colaborador** (nombre, documento, cargo); **Detalle de la novedad** (tipo, motivo si difiere del tipo, fecha inicio y fin en letras, días de novedad u horario, remuneración, afecta subsidio de transporte, entidad y N.º de radicado si los hay, observaciones, estado con la fecha de aprobación); **Firmas de aceptación** (Empleador con razón social y NIT o nombre y cédula según `tipo_persona`; Colaborador con nombre y cédula) y la declaración "Este documento constituye el soporte formal de la novedad laboral registrada. Ambas partes declaran estar de acuerdo con la información consignada."; pie con finca · NIT · generado el · Página n de N. Nada del cálculo de nómina (valor día, descuentos) se imprime.

Servicio `App\Services\Novedades\ComprobanteNovedadService` (`data()`, `pdf()`, `filename()`), controller `App\Http\Controllers\Api\Novedades\NovedadComprobanteController`, vista `resources/views/desprendible/novedad.blade.php`. Tests: `tests/Feature/Pdf/ComprobanteNovedadPdfTest.php` (sin BD) y `tests/Feature/Api/Novedades/NovedadComprobanteTest.php` (con BD, CI).

---

## 5. Vacaciones — solicitud de disfrute (`novedades/vacaciones`, PR-N4)

La pestaña **Vacaciones** del wizard **no liquida**: registra una **solicitud** (decisión 19) como fila de `vacaciones` con `estado = PENDIENTE`, sin valores. RR.HH. la aprueba **liquidándola** desde Liquidaciones con `solicitud_id` ([API_LIQUIDACIONES.md §10.14](./API_LIQUIDACIONES.md)) o la rechaza. Mientras está PENDIENTE: **reserva el rango** (nadie liquida otras vacaciones ni registra una falta encima; la planilla la cuenta como novedad con `estado: PENDIENTE`), **no consume saldo**, **no neutraliza nómina** y no tiene comprobante ni pago. **La carta no aprueba** (v1.7, D8.7): a diferencia de las ausencias (§4.6), el `documento` de la solicitud solo queda en el expediente; aprobar es liquidarla desde Liquidaciones. Y mientras siga PENDIENTE **bloquea la nómina que la cruza** (§5.4).

### 5.1 Crear — `POST novedades/vacaciones` (JSON o multipart) · permiso `novedades.crear`

| Campo | Regla |
|---|---|
| `empleado_id` | obligatorio; del tenant (404 `EMPLEADO_NO_ENCONTRADO`) |
| `fecha_inicio` | `YYYY-MM-DD`, **≥ hoy − 30 días** (v1.10, registro tardío; antes ≥ hoy) y día hábil (422 `VACACIONES_INICIO_NO_HABIL`). Más atrás: 422 `VACACIONES_SOLICITUD_RETROACTIVA {fecha_inicio, hoy, fecha_minima, dias_retroactivos_max}` (ese disfrute se liquida desde Liquidaciones). La ventana la publica `init` en `parametros.vacaciones` (§3) |
| `dias_habiles` **o** `fecha_fin` | exactamente uno (422 `VACACIONES_DIAS_INVALIDOS`). `dias_habiles` 1-60. Con `fecha_fin` se cuentan los hábiles del rango (sin domingos ni festivos; sábado según `liq_vacaciones_sabado_habil`) y, si el fin pedido no es hábil, el disfrute termina en el último hábil contado con la advertencia `VACACIONES_FECHA_FIN_AJUSTADA {fecha_fin_solicitada, fecha_fin, dias_habiles}` |
| `observacion` | ≤ 2000 |
| `documento` | carta de solicitud, opcional: pdf, jpg, png, webp, doc, docx ≤ 10 MB; queda en el expediente del colaborador (categoría `PERMISOS_LICENCIAS`, tipo `SOLICITUD_VACACIONES`) |

Guardas, en orden: 404 colaborador · 422 `CONFIG_LEGAL_INCOMPLETA` · 422 `VACACIONES_DIAS_INVALIDOS` · 422 `VACACIONES_SOLICITUD_RETROACTIVA` · 422 `VACACIONES_INICIO_NO_HABIL` · 422 `EMPLEADO_NO_ELEGIBLE` (retirado, inactivo, sin contrato) · 422 `VACACIONES_FUERA_DE_CONTRATO` · 409 `VACACIONES_SOLAPADAS {vacaciones[]}` (otra vacación viva, solicitudes incluidas) · 409 `VACACION_EN_NOMINA_CERRADA {nominas[]}` · 422 `VACACIONES_CON_AUSENCIA_EN_RANGO {ausencias[]}` (ausencia de **día completo** APROBADA o LIQUIDADA en el rango; las parciales no cuentan). **El saldo insuficiente solo advierte** (`VACACIONES_SALDO_INSUFICIENTE {dias_solicitados, dias_sin_saldo, dias_disponibles_exigibles, dias_causados_periodo_actual, anticipadas_habilitadas}`): el saldo sigue creciendo hasta el inicio y se exige de verdad al liquidar. Otras advertencias: `AUSENCIAS_PENDIENTES_EN_RANGO {ausencias[]}`, `VACACIONES_SIN_AVISO_15_DIAS {dias}` (solo con inicio ≥ hoy), `VACACIONES_RETROACTIVAS {fecha_inicio, dias}` (v1.10: el inicio es anterior a hoy; `dias` = días de atraso; reemplaza a la del aviso), `VACACIONES_DISFRUTE_MENOR_6_DIAS {dias}`, `CALENDARIO_FESTIVOS_AUSENTE {anios[]}`.

**Registro tardío (v1.10, 2026-12-19).** La solicitud puede empezar hasta **30 días antes de hoy** (`SolicitudVacacionesService::DIAS_RETROACTIVOS_MAX`; hoy 19-dic admite desde el 19-nov). Es el caso de quien arma la nómina del 30 de noviembre y anota que un colaborador salió a vacaciones el 16. Nada más cambia: la solicitud nace PENDIENTE, **bloquea la nómina que cruza** hasta liquidarla o rechazarla (§5.4) y se aprueba liquidándola desde Liquidaciones, que ya aceptaba un disfrute empezado (advertencia `VACACIONES_RETROACTIVAS` también allí). Si algún día del rango cae en una nómina ya **CERRADA** sigue respondiendo 409 `VACACION_EN_NOMINA_CERRADA`: la ventana no reabre lo pagado. Un disfrute de más de 30 días atrás se registra como liquidación desde Liquidaciones.

**Respuesta 201:**

```json
{ "message": "Solicitud de vacaciones registrada: queda PENDIENTE hasta que Liquidaciones la liquide o se rechace",
  "data": { "id": 9, "numero_comprobante": "VAC-9", "origen": "SISTEMA", "estado": "PENDIENTE", "es_solicitud": true,
            "empleado": { "id": 7, "nombre_completo": "Carlos Martínez", "documento": "1012345678", "cargo": "…", "modalidad_pago": "FIJO" },
            "fecha_liquidacion": "2026-09-15", "fecha_base": null,
            "fecha_inicio": "2026-10-05", "fecha_fin": "2026-10-22", "dias_habiles": 15, "dias_calendario": 18, "dias_dinero": 0,
            "base_mensual": 0, "valor_dia": 0, "valor_disfrute": 0, "valor_dinero": 0, "valor_total": 0, "calculo_hash": null,
            "calendario": { "fecha_inicio": "2026-10-05", "fecha_fin": "2026-10-22", "dias_habiles": 15, "dias_calendario": 18, "sabado_habil": true,
                            "dias_no_habiles": [ { "fecha": "2026-10-11", "motivo": "DOMINGO" }, { "fecha": "2026-10-12", "motivo": "FESTIVO" }, { "fecha": "2026-10-18", "motivo": "DOMINGO" } ], "festivos_hash": "…" },
            "periodos_afectados": [ { "periodo": 1, "inicio": "2024-01-14", "fin": "2025-01-13", "completo": true, "dias_generados": 15, "dias_disfrute": 15, "dias_dinero": 0, "saldo_restante": 0 } ],
            "observacion": "Viaje familiar", "liquidado_por": null, "liquidado_at": null, "pago": { "…": "nulos" }, "anulacion": null,
            "solicitud": { "solicitado_por": 1, "solicitado_at": "2026-09-15T10:00:00-05:00", "rechazada": false,
                           "documento": { "id": 31, "nombre_archivo": "carta.pdf", "mime_type": "application/pdf", "archivo_tamano": 40960, "previsualizable": true,
                                          "enlaces": { "descargar": "colaboradores/7/documentos/31/descargar", "visualizar": "colaboradores/7/documentos/31/visualizar", "expediente": "colaboradores/7/documentos/31" } } },
            "advertencias": [ … ], "…": "resto del mapa de API_LIQUIDACIONES.md §10.8" },
  "enlaces": { "detalle": "liquidaciones/vacaciones/9",
               "liquidar": "liquidaciones/vacaciones/colaboradores/7/preview?solicitud_id=9",
               "rechazar": "novedades/vacaciones/9/rechazar" },
  "advertencias": [ { "code": "VACACIONES_SALDO_INSUFICIENTE", "mensaje": "…", "dias_solicitados": 15, "dias_sin_saldo": 5, "dias_disponibles_exigibles": 10 } ] }
```

`data` es el mismo mapa de `GET liquidaciones/vacaciones/{id}` con `es_solicitud` y `solicitud{}`; `periodos_afectados` es la **simulación** de qué períodos consumiría (el saldo real no se mueve hasta liquidar). `enlaces.liquidar` es la pantalla de aprobación: `GET …/preview?solicitud_id=` rellena fechas y días (409 `VACACION_SOLICITUD_DIFIERE` si se envían distintos), la compensación en dinero se pacta ahí, y `POST liquidaciones/vacaciones {empleado_id, solicitud_id, calculo_hash}` deja la **misma fila** en APROBADA (mismo id). Auditoría `SOLICITAR_VACACIONES` (módulo `NOVEDADES`).

### 5.2 Editar — `PUT novedades/vacaciones/{vacacion}` · permiso `novedades.editar`

Solo PENDIENTE (409 `VACACION_SOLICITUD_NO_PENDIENTE`). Todo opcional; lo que no viene se conserva. `fecha_fin` sin `dias_habiles` reemplaza los días por los hábiles del rango. Mismas guardas y advertencias que crear (la propia solicitud no cuenta como solape). **v1.10:** la ventana de 30 días se exige solo cuando el `PUT` **cambia** `fecha_inicio`; conservando el inicio se pueden editar días, observación o carta aunque ese inicio ya haya quedado a más de 30 días (antes, una solicitud cuyo inicio había pasado no se podía editar). `documento` reemplaza la carta (multipart: enviar `POST` con `_method=PUT`). Respuesta 200 con la misma forma de §5.1. 404 `VACACION_NO_ENCONTRADA` si no es del tenant. Auditoría `EDITAR_SOLICITUD_VACACIONES`.

### 5.3 Rechazar — `POST novedades/vacaciones/{vacacion}/rechazar {motivo}` · permiso `novedades.aprobar`

`motivo` 5-500. Solo PENDIENTE (409 `VACACION_SOLICITUD_NO_PENDIENTE`). Deja la fila `CANCELADA` con `anulacion{anulado_por, anulado_at, motivo}` y `liquidado_at` nulo (`solicitud.rechazada = true`); el rango queda libre. En `GET novedades` aparece como `RECHAZADA`. Es lo mismo que `POST liquidaciones/vacaciones/{id}/anular` desde PENDIENTE. **Sin DELETE.** Auditoría `RECHAZAR_SOLICITUD_VACACIONES`.

### 5.4 Qué pasa mientras está PENDIENTE

| Dónde | Efecto |
|---|---|
| `GET novedades` | fila `fuente: VACACION`, `estado: PENDIENTE`, `dias` = hábiles, `tiene_soporte` si hay carta, `enlaces.detalle = liquidaciones/vacaciones/{id}` |
| Planilla (PR-N3) | cubre el día en la cobertura (y va en `con_novedad_pendiente[]`), `registrarFaltantes` la omite, `en_vacaciones[]` y `novedades_vigentes[]` la traen con `estado: PENDIENTE`, `colaboradores/select?fecha=` la marca. **No bloquea un jornal**: es una solicitud |
| Otra vacación o solicitud en las mismas fechas | 409 `VACACIONES_SOLAPADAS` (reserva el rango por el EXCLUDE) |
| Saldo (`GET liquidaciones/vacaciones/colaboradores/{id}`, turnos pendientes) | no consume: `dias_disponibles_exigibles` igual; `causacion.solicitudes_pendientes[]` la lista |
| Nómina | no neutraliza días; `pendientes_por_aprobar.vacaciones {total, fechas[], dias_impactados, solicitudes[]}` avisa al liquidador y, **desde v1.7 (D8.4), bloquea**: `POST nomina-empleado/{id}/liquidar` responde 409 `NOVEDADES_PENDIENTES_EN_PERIODO` con `vacaciones[]` (cada una con `enlaces.liquidar` = `preview?solicitud_id=` y `enlaces.rechazar`) y `POST nominas/{id}/cerrar` 409 `NOMINA_CON_NOVEDADES_PENDIENTES` mientras la solicitud cruce el período; el preview lo anticipa en `bloqueos[]`. Una vez cerrada la nómina la solicitud ya no se podría liquidar (`VACACION_EN_NOMINA_CERRADA`): hay que liquidarla o rechazarla antes ([API_NOMINA.md §5.1](./API_NOMINA.md)) |
| Histórico `GET liquidaciones/vacaciones` | fuera por defecto; `meta.totales.solicitudes_pendientes`; con `estado=PENDIENTE` se lista |
| Comprobante y pago | 409 `VACACION_ESTADO_INVALIDO` |
| Liquidación final | bloqueante no forzable `VACACION_SOLICITUD_PENDIENTE`: rechazar o liquidar antes del retiro |
| `GET novedades/init` | `permisos.puede_liquidar_vacaciones` (= `liquidaciones.liquidar`) para mostrar u ocultar "Aprobar" (que lleva a `enlaces.liquidar`) |
| Aprobarla **pagándola en la nómina** (v1.6, PR-L15) | `POST liquidaciones/vacaciones {empleado_id, solicitud_id, modo_pago: "NOMINA", calculo_hash}`: la misma fila se promueve a `APROBADA` con `modo_pago = NOMINA` y cada nómina que cubre el disfrute paga su tramo ([API_LIQUIDACIONES.md §10.15](./API_LIQUIDACIONES.md)). `PUT novedades/vacaciones/{id}` **no** acepta `modo_pago`: se escoge al liquidar |

---

## 6. Terminación de contrato (`novedades/terminaciones`, PR-N5)

La pestaña **Terminación de contrato** del wizard registra el **retiro** del colaborador (decisiones 2 y 20) con el **mismo** `RetiroContratoService::terminar()` que usan `PUT colaboradores/{id}` y la aprobación de la liquidación final: escribe `fecha_retiro` y la **etiqueta** del motivo (p. ej. "Renuncia voluntaria") en la ficha, deja el contrato VIGENTE en `TERMINADO` con esa fecha y esa etiqueta, y si el retiro ya llegó apaga la ficha en el mismo acto (con fecha futura la apaga la verificación oportunista ese día; [API_COLABORADORES.md §4](./API_COLABORADORES.md)). Lo propio de este camino: las guardas de abajo, las **observaciones** en `empleado_contratos.observacion_terminacion` (columna nueva, migración `2026_10_03_000001`) y la carta en el expediente. **No liquida**: devuelve `enlaces.liquidacion_final` para seguir en Liquidaciones, donde aprobar con la misma fecha **no vuelve a aplicar el retiro** ([API_LIQUIDACIONES.md §11](./API_LIQUIDACIONES.md)). **Corregir o deshacer** una terminación (otra fecha u otro motivo, reingreso con `fecha_retiro = null`) sigue siendo del `PUT colaboradores/{id}`, que queda intacto y sin estas guardas.

### 6.1 Registrar — `POST novedades/terminaciones` (JSON o multipart) · permiso `novedades.crear`

| Campo | Regla |
|---|---|
| `empleado_id` | obligatorio; del tenant y no eliminado (404 `EMPLEADO_NO_ENCONTRADO`) |
| `fecha_retiro` | `YYYY-MM-DD`, obligatoria; ≥ inicio del contrato vigente (o `fecha_ingreso` si no lleva contratos): 422 `FECHA_RETIRO_INVALIDA`; **futura permitida** con advertencia `RETIRO_FUTURO {fecha_retiro, dias}` |
| `motivo` | código del catálogo `MotivosRetiro` (`GET novedades/init` → `motivos_retiro[]`, o `GET liquidaciones/finales/motivos`): RENUNCIA, RENUNCIA_MOTIVADA, DESPIDO_SIN_JUSTA_CAUSA, DESPIDO_CON_JUSTA_CAUSA, MUTUO_ACUERDO, VENCIMIENTO_PLAZO, TERMINACION_OBRA, PERIODO_PRUEBA, FALLECIMIENTO, PENSION, OTRO. La ficha y el contrato reciben la **etiqueta** |
| `observaciones` | ≤ 500; van a `empleado_contratos.observacion_terminacion` (sin contrato registrado solo quedan en la respuesta y la auditoría) |
| `soporte` | carta o acta, **solo PDF** ≤ 10 MB (mismo límite que `soporte_finalizacion` del PUT); queda en el expediente como `CONTRATACION_LABORAL` / `TERMINACION_DE_CONTRATO` con `fecha_documento = fecha_retiro` y `observacion` = etiqueta del motivo. Multipart: `POST` normal (no hay `_method`) |

Guardas, en orden: 404 colaborador · 422 `MOTIVO_RETIRO_INVALIDO` · 409 `COLABORADOR_YA_RETIRADO` (la ficha ya tiene `fecha_retiro`: corregir por el PUT; trae `enlaces.corregir` y `enlaces.liquidacion_final`) · 409 `COLABORADOR_SIN_CONTRATO_VIGENTE {contratos[]}` (lleva contratos pero todos TERMINADO; **sin contratos registrados** se termina solo la ficha, `contrato: null`) · 422 `FECHA_RETIRO_INVALIDA` · 409 `VACACION_POSTERIOR_AL_RETIRO {vacaciones[]}` (APROBADA/PAGADA con `fecha_fin` después del retiro: anularla o cambiar la fecha) · 409 `VACACION_SOLICITUD_PENDIENTE {vacaciones[]}` (solicitud PENDIENTE con días después del retiro: rechazarla o liquidarla) · 422 `NOVEDAD_POSTERIOR_AL_RETIRO {ausencias[]}` (ausencia de **día completo** APROBADA o LIQUIDADA con `fecha_fin` después del retiro: ajustar su fin o eliminarla; las parciales no cuentan). "Después del retiro" = `fecha_fin > fecha_retiro`, el mismo criterio de la liquidación final.

**Advertencias** (no impiden el registro): `RETIRO_FUTURO` · `VACACION_SOLICITUD_PENDIENTE {vacaciones[]}` (solicitud que termina antes del retiro: la liquidación final la bloqueará hasta rechazarla o liquidarla) · `VACACIONES_PENDIENTES_DE_PAGO {vacaciones[]}` (APROBADA sin pagar) · `NOVEDAD_PENDIENTE_POSTERIOR_AL_RETIRO {ausencias[]}` · `NOMINA_POSTERIOR_AL_RETIRO {nominas[]}` (nómina CERRADA con días después del retiro: la liquidación final exigirá forzar) · `NOMINA_BORRADOR_REQUIERE_RELIQUIDAR {nominas[]}` (nómina en borrador con la fila del colaborador ya liquidada desde la fecha) · `LIQUIDACION_EN_CURSO {liquidacion_id, numero_comprobante, fecha_retiro, misma_fecha}` (ya hay una liquidación final en BORRADOR: con `misma_fecha` basta volver a previsualizarla; con otra fecha hay que editarla con la de la ficha, porque el contrato ya terminó ese día y aprobarla responde 422 `LIQUIDACION_FECHA_RETIRO_INVALIDA`).

**Respuesta 201:**

```json
{ "message": "Terminación de contrato registrada: la ficha del colaborador quedó inactiva",
  "data": {
    "empleado": { "id": 7, "nombre_completo": "Carlos Martínez", "documento": "1012345678", "cargo": "Cosechero", "modalidad_pago": "FIJO",
                  "fecha_ingreso": "2024-01-14", "fecha_retiro": "2026-09-10", "motivo_retiro": "Renuncia voluntaria", "estado": false, "eliminado": false },
    "contrato":  { "id": 31, "fecha_inicio": "2024-01-14", "fecha_terminacion": "2026-09-10", "motivo_terminacion": "Renuncia voluntaria",
                   "observacion_terminacion": "Entregó carta el 1 de septiembre", "tipo_contrato": "INDEFINIDO", "fecha_fin_pactada": null, "salario": 1750905, "estado_contrato": "TERMINADO" },
    "terminacion": { "fecha_retiro": "2026-09-10",
                     "motivo": { "codigo": "RENUNCIA", "etiqueta": "Renuncia voluntaria", "indemniza": false, "norma": "CST art. 61-1h" },
                     "observaciones": "Entregó carta el 1 de septiembre", "estado": "EFECTIVA", "ficha_inactivada": true, "reingreso": false, "coincide_con_ficha": true },
    "documento": { "id": 44, "categoria": "CONTRATACION_LABORAL", "tipo_documento": "TERMINACION_DE_CONTRATO", "nombre_archivo": "Terminación de contrato 2026-09-10",
                   "archivo_nombre_original": "carta_renuncia.pdf", "mime_type": "application/pdf", "archivo_tamano": 204800, "fecha_documento": "2026-09-10T00:00:00.000000Z",
                   "observacion": "Renuncia voluntaria", "subido_por": { "id": 5, "name": "Admin" }, "estado": true, "created_at": "…", "updated_at": "…",
                   "enlaces": { "descargar": "colaboradores/7/documentos/44/descargar", "visualizar": "colaboradores/7/documentos/44/visualizar", "expediente": "colaboradores/7/documentos/44" } },
    "liquidacion": null
  },
  "enlaces": { "detalle": "novedades/terminaciones/31", "colaborador": "colaboradores/7",
               "liquidacion_final": "liquidaciones/finales/colaboradores/7", "liquidacion": null, "corregir": "colaboradores/7" },
  "advertencias": [] }
```

`terminacion.estado`: `PROGRAMADA` (fecha futura) · `EFECTIVA` · `LIQUIDADA` (hay liquidación final no anulada del contrato; entonces `liquidacion{id, numero_comprobante, estado, fecha_retiro}` y `enlaces.liquidacion`). `ficha_inactivada`: el retiro ya llegó y la ficha quedó inactiva (con fecha futura es `false` y el `message` lo dice). `coincide_con_ficha`: la fecha del contrato es la de la ficha (deja de serlo si después se corrige o se reingresa por el PUT). Sin contratos registrados `contrato` y `enlaces.detalle` vienen `null`. En `GET novedades` la terminación aparece de inmediato (`fuente: TERMINACION`, `origen: CONTRATO` o `FICHA`). Auditoría `TERMINAR_CONTRATO` (módulo `COLABORADORES`, con los códigos de las advertencias) y, si hubo carta, `CREAR` del documento como en el PUT.

### 6.2 Detalle — `GET novedades/terminaciones/{contrato}` · permiso `novedades.ver`

Misma `data` y `enlaces` de §6.1 (sin `advertencias`), leídos del contrato TERMINADO: `terminacion.motivo.codigo` se resuelve desde la etiqueta (`OTRO` si no coincide), `observaciones` = `observacion_terminacion`, `documento` = el soporte del expediente de tipo TERMINACION_DE_CONTRATO con `fecha_documento` = fecha de terminación (el más reciente), `ficha_inactivada` = la ficha está inactiva hoy. Funciona también para terminaciones registradas por el PUT o por la liquidación final, y para colaboradores eliminados (`empleado.eliminado`). 404 `TERMINACION_NO_ENCONTRADA` si el contrato no es del tenant, está inactivo o no es un contrato TERMINADO (las filas `origen: FICHA` del listado no tienen detalle).

### 6.3 Después de la terminación

| Dónde | Efecto |
|---|---|
| Ficha y contrato | `fecha_retiro` + etiqueta; contrato `TERMINADO`; ficha inactiva si el retiro ya llegó (igual que el PUT, [API_COLABORADORES.md §4](./API_COLABORADORES.md)) |
| Planilla, cobertura, nómina | el retirado sigue visible para fechas anteriores al retiro (`vinculacion[]`, `select?fecha=`); desde la fecha ya no se exige su presencia |
| Liquidación final | `GET liquidaciones/finales/colaboradores/{id}` avisa `RETIRO_EN_FICHA` y corta en esa fecha; `POST liquidaciones/finales` con la **misma** fecha y `aprobar` **no vuelven a aplicar el retiro** (`retiro_aplicado_por_liquidacion = false`); con otra fecha responde 422 `LIQUIDACION_FECHA_RETIRO_INVALIDA` (el contrato terminó otro día). Anular esa liquidación no revierte el retiro (no lo aplicó ella) |
| Solicitud de vacaciones PENDIENTE anterior al retiro | se registró con advertencia; la liquidación final bloquea con `VACACION_SOLICITUD_PENDIENTE` hasta rechazarla o liquidarla |
| Corregir fecha o motivo · reingreso | `PUT colaboradores/{id}` (`fecha_retiro`, `motivo_retiro`; `fecha_retiro: null` reingresa y reactiva la ficha); `GET …/terminaciones/{contrato}` lo refleja en `coincide_con_ficha` y `reingreso` |

---

## 7. Relación con la planilla y la nómina

- **Planilla (Paso 5)**: `POST operaciones/{id}/ausencias` y `/bulk` crean con `origen = PLANILLA`, `fecha_inicio` = fecha de la planilla y, desde PR-N2, aceptan `fecha_fin` ("Hasta") y `hora_inicio`/`hora_fin` ("Horario"); responden además `advertencias[]`; dos novedades del mismo colaborador el mismo día responden 422 `NOVEDAD_SOLAPADA` (antes se creaban ambas); el bulk responde 422 `RANGO_INVALIDO` (antes `VALIDATION_ERROR`) con `fila` e `items.{i}.fecha_fin`. `POST …/ausencias/faltantes` omite (`YA_TIENE_NOVEDAD_ESE_DIA`) a quien ya está cubierto por **cualquier** novedad de día completo no rechazada que cubra la fecha o por una vacación viva. Ver [API_OPERACIONES.md §5](./API_OPERACIONES.md) y [API_AUSENCIAS.md](./API_AUSENCIAS.md).
- **Nómina**: lee ausencias por fecha (APROBADA ∪ LIQUIDADA) y recorta cada una al rango de la nómina: una incapacidad de 10 días registrada aquí se paga y descuenta igual que si viniera de la planilla. **Una PENDIENTE no entra al cálculo y, desde PR-N8 (D8.4), bloquea**: `POST nomina-empleado/{id}/liquidar` responde 409 `NOVEDADES_PENDIENTES_EN_PERIODO {ausencias[], vacaciones[], fechas[]}` (cada ausencia con `enlaces.aprobar` / `enlaces.rechazar`) mientras el colaborador tenga ausencias PENDIENTE de día completo o solicitudes de vacaciones PENDIENTE que crucen el período, y `POST nominas/{id}/cerrar` 409 `NOMINA_CON_NOVEDADES_PENDIENTES {colaboradores[]}` (también en `paso-4-checklist.bloqueos_cierre[]` y en `cierre_automatico.code`); el preview lo anticipa en `bloqueos[]` y `pendientes_por_aprobar` sigue avisando. Quedan fuera las ausencias PENDIENTE de una planilla aún en BORRADOR (las decide la cascada; la nómina ya avisa `PLANILLAS_SIN_APROBAR_EN_EL_RANGO`) y las parciales. Sin `forzar` ([API_NOMINA.md §5.1 y §6.1](./API_NOMINA.md)). **Las parciales están fuera de todo cálculo** (PR-N3, D3): días trabajados, descuento o pago, dominical, `pendientes_por_aprobar`, prestaciones, guardas de vacaciones, devengado de nóminas cerradas e insights las excluyen con `diaCompleto()`; quedan LIQUIDADAS al cerrar y salen en el desprendible como `afecta: INFORMATIVA` ([API_NOMINA.md §9.1](./API_NOMINA.md)). **Auxilio de transporte (PR-N6, D4):** el flag `afecta_auxilio_transporte` que muestra el Paso 1 (snapshot del motivo en la fila) decide si los días de una ausencia **remunerada** de día completo descuentan el auxilio (`true`, lo de siempre: incapacidades, maternidad, paternidad) o lo conservan (`false`: permiso remunerado, calamidad doméstica y luto por defecto). La nómina prorratea el subsidio por `dias_auxilio_transporte = min(techo, dias_trabajados + días que lo conservan)` y lo persiste en `nomina_empleado.dias_auxilio`; el preview expone `dias_ausencia_remunerados_con_auxilio`, `dias_auxilio_transporte` y, por fila de `detalle_ausencias[]`, `afecta_auxilio_transporte` y `dias_con_auxilio`; el desprendible imprime `SUBSIDIO TRANSPORTE (n DÍA(S))`. Las no remuneradas y las parciales no suman; el IBC no cambia. Con todos los motivos en `true` la nómina es idéntica a la anterior ([API_NOMINA.md §9.3](./API_NOMINA.md), [API_PARAMETRICAS.md §16](./API_PARAMETRICAS.md)).
- **Planilla por fecha (PR-N3, [API_OPERACIONES.md](./API_OPERACIONES.md))**: `GET operaciones/{id}/cobertura` cuenta como cubierto a quien tiene una ausencia de día completo no RECHAZADA que cubra la fecha, **de cualquier origen**, o una vacación viva (PENDIENTE incluida), y devuelve `con_novedad[]` / `con_novedad_pendiente[]`; una RECHAZADA deja de cubrir y una parcial no cubre. `POST operaciones/{id}/aprobar` advierte con el mismo criterio. `GET operaciones/{id}` trae `novedades_vigentes[]` por la fecha exacta; `wizard-init` lo trae con la ventana de 45 días de `en_vacaciones[]` (que ahora lleva `estado`); el resumen trae `novedades_del_dia`; `GET colaboradores/select?fecha=` marca `novedad_vigente`. `DELETE operaciones/{id}` borra solo las ausencias nacidas en esa planilla (y sus soportes). Nada de esto bloquea registrar un jornal: solo marca.
- **Vacaciones (PR-N4, §5)**: la solicitud PENDIENTE se comporta en la planilla como una vacación (cubre, se marca, con `estado: PENDIENTE`) y para la nómina y las prestaciones como si no existiera (solo avisa). Aprobarla desde Liquidaciones la convierte en una vacación normal (misma fila): desde ese momento neutraliza nómina, consume saldo y entra a la base de cesantías y prima como cualquier `APROBADA`.

---

## 8. Importación masiva (`novedades/importar/*`, PR-N7)

El botón **"Importar Novedades"** del listado: plantilla → validar → importar, el mismo flujo de los cargues históricos de Liquidaciones ([API_LIQUIDACIONES.md §12–§15](./API_LIQUIDACIONES.md)), sobre `ausencias`. **Formato del archivo, columna por columna, alias y errores comunes: [ESTRUCTURA_EXCEL_NOVEDADES.md](./ESTRUCTURA_EXCEL_NOVEDADES.md).** Una fila = una novedad (incapacidad, licencia, permiso, calamidad, inasistencia o suspensión); las vacaciones y las terminaciones **no** se importan aquí (§5 y §6). Sin año en el formulario: cada fila trae sus fechas.

| Método | URL | Permiso | Qué hace |
|---|---|---|---|
| `GET` | `novedades/importar/plantilla?formato=xlsx\|csv` | `novedades.importar` o `novedades.ver` | Descarga `plantilla_novedades.xlsx` (hoja **Novedades** con cabeceras y una fila de ejemplo + hoja **Instrucciones**) o `plantilla_novedades.csv` (UTF-8 con BOM, `sep=;`). `formato` inválido → 422 de validación. |
| `POST` | `novedades/importar/validar` | `novedades.importar` | Multipart `archivo` (xlsx, xls, csv, txt; ≤ 5 MB). **Dry run**: lee, cruza y valida; responde 200 con la tabla de filas (OK / ERROR), errores y advertencias por fila y el estado con el que nacerían. **No persiste nada**, no guarda el archivo ni audita. |
| `POST` | `novedades/importar` | `novedades.importar` | Mismo multipart. Repite el análisis **dentro de la transacción** (advisory lock por tenant, clave 50000: la misma que serializa el wizard y la planilla) y crea una `ausencias` por fila. **Todo o nada**: con una fila con error responde 422 `NOVEDADES_ARCHIVO_CON_ERRORES {data}` y no inserta nada; el archivo se conserva en `storage/app/tenants/{t}/importaciones/novedades/` solo si se importó. Auditoría `IMPORTAR_NOVEDADES` (módulo `NOVEDADES`). |

**Reglas de cada fila** (las de `POST novedades/ausencias`, aplicadas en lote): cédula cruzada contra la ficha (`DOCUMENTO_REQUERIDO`, `DOCUMENTO_INVALIDO` en CSV, `EMPLEADO_NO_ENCONTRADO`, `EMPLEADO_ELIMINADO`, `DOCUMENTO_AMBIGUO`); `tipo_novedad` resuelto por **nombre del motivo** o por **tipo base / alias** (`MOTIVO_REQUERIDO`, `MOTIVO_NO_ENCONTRADO`, `MOTIVO_AMBIGUO {candidatos[]}` cuando el tipo tiene varios motivos activos, `MOTIVO_INACTIVO {candidatos[]}`); fechas (`FECHA_INVALIDA`, `RANGO_INVALIDO`) y horario de un solo día (`HORARIO_INVALIDO`, D3); textos (`TEXTO_INVALIDO {columna, maximo}`: entidad 100, radicado 50, observación 2.000); vínculo en todo el rango (`SIN_VINCULO_EN_EL_RANGO {dias_sin_vinculo[]}`, mismo criterio que `COLABORADOR_SIN_CONTRATO_VIGENTE`); solape con una novedad de día completo no rechazada del colaborador, de cualquier origen (`NOVEDAD_SOLAPADA {novedad{}}`, D6) y entre filas de día completo del archivo (`RANGO_SOLAPADO_EN_ARCHIVO {filas[]}`). Las **parciales** (con horario) no se cruzan con nada. **Advertencias** (no bloquean): `SOPORTE_REQUERIDO` (el soporte se adjunta después desde el detalle), `DIAS_EN_NOMINA_CERRADA {dias[], nominas[]}` (decisión 15), `NOVEDAD_FUTURA {fecha_inicio}`, `TRABAJO_REGISTRADO_EN_EL_RANGO {fechas[]}` (jornal o cuadrilla en la planilla esos días).

**Estado inicial (D5; la importación la conserva, D8.5, a diferencia del wizard desde v1.7):** todas las filas del archivo nacen `APROBADA` (`aprobado_por` = quien importa) si el usuario es super admin o tiene `novedades.aprobar`; si no, `PENDIENTE`. `validar` lo anticipa en `estado_inicial` y `puede_aprobar`. Lo importado lleva `origen = IMPORTACION`, `operacion_id` nulo, `creado_por`, el snapshot del motivo (tipo, porcentaje por defecto y flags, incluido `afecta_auxilio_transporte`) y se comporta desde ese momento igual que una novedad del wizard: se lista en `GET novedades`, cubre el día en la planilla (las de día completo), entra a la nómina por fecha, se edita y se aprueba por `novedades/ausencias/{id}`.

**Respuesta de `validar` (200) y de `importar` (201):**

```json
{
  "data": {
    "archivo": { "nombre": "novedades mayo.xlsx", "formato": "XLSX", "separador": null, "codificacion": null, "filas_leidas": 3, "cabeceras_ignoradas": ["Nombre"] },
    "estado_inicial": "APROBADA",
    "puede_aprobar": true,
    "resumen": { "filas": 3, "validas": 2, "con_error": 1, "colaboradores": 2, "parciales": 1, "dias_calendario": 3, "por_categoria": { "INCAPACIDADES": 1, "PERMISOS_LICENCIAS": 1 }, "advertencias": 2 },
    "filas": [
      {
        "fila": 2, "estado": "OK", "documento": "1012345678",
        "empleado": { "id": 10, "nombre_completo": "Juan Pérez", "documento": "1012345678", "modalidad_pago": "FIJO", "fecha_ingreso": "2024-01-15", "fecha_retiro": null, "estado": true },
        "novedad": {
          "tipo_novedad": "Incapacidad EPS - General", "motivo_ausencia_id": 3,
          "motivo": { "id": 3, "nombre": "Incapacidad EPS - General", "tipo_base": "INCAPACIDAD_EPS", "color": "#3b82f6", "es_remunerada": true, "porcentaje_pago_default": "66.67", "afecta_nomina": true, "requiere_soporte": true, "afecta_auxilio_transporte": true },
          "resuelto_por": "NOMBRE", "categoria": "INCAPACIDADES",
          "fecha_inicio": "2026-05-11", "fecha_fin": "2026-05-13", "dias_calendario": 3,
          "parcial": false, "hora_inicio": null, "hora_fin": null, "horario": null,
          "entidad": "EPS Sanitas", "numero_radicado": "INC-2026-00123", "observacion": "Certificado en físico",
          "estado_inicial": "APROBADA"
        },
        "errores": [],
        "advertencias": [
          { "code": "SOPORTE_REQUERIDO", "mensaje": "El motivo 'Incapacidad EPS - General' requiere soporte y la importación no adjunta archivos: súbalo después desde el detalle de la novedad." },
          { "code": "DIAS_EN_NOMINA_CERRADA", "mensaje": "3 día(s) de la novedad caen en nómina(s) ya cerrada(s) (Mayo 2026 Q1), que no se recalculan.", "dias": ["2026-05-11", "2026-05-12", "2026-05-13"], "nominas": [{ "id": 41, "etiqueta": "Mayo 2026 Q1", "inicio": "2026-05-01", "fin": "2026-05-15" }] }
        ]
      },
      {
        "fila": 3, "estado": "OK", "documento": "52000002", "empleado": { "id": 12, "...": "..." },
        "novedad": { "tipo_novedad": "Permiso remunerado", "motivo_ausencia_id": 6, "resuelto_por": "NOMBRE", "categoria": "PERMISOS_LICENCIAS", "fecha_inicio": "2026-05-12", "fecha_fin": "2026-05-12", "dias_calendario": 0, "parcial": true, "hora_inicio": "07:00", "hora_fin": "09:30", "horario": "07:00-09:30", "...": "..." },
        "errores": [], "advertencias": []
      },
      {
        "fila": 4, "estado": "ERROR", "documento": "99999", "empleado": null,
        "novedad": { "tipo_novedad": "Incapacidad", "motivo_ausencia_id": null, "motivo": null, "resuelto_por": null, "fecha_inicio": "2026-05-11", "...": "..." },
        "errores": [{ "code": "EMPLEADO_NO_ENCONTRADO", "mensaje": "No hay un colaborador con documento 99999 en la finca." }],
        "advertencias": []
      }
    ],
    "advertencias": []
  }
}
```

En el **201** de `importar` cada fila trae además `ausencia_id`, `novedad.estado` y `enlaces.detalle` (`novedades/ausencias/{id}`); `resumen.insertadas` y `cargue {archivo, nombre_original, cargado_por, cargado_at, filas, insertadas, estado_inicial}`; `message` resume el cargue y `advertencias` (global) llega vacío. En el **422** `NOVEDADES_ARCHIVO_CON_ERRORES`, `data` es exactamente la tabla de `validar`.

**Guía de pantalla:** botón "Descargar plantilla" (xlsx y csv) → selector de archivo → `validar` → tabla con las filas (punto de color de la categoría, estado OK/ERROR, errores y advertencias desplegables, aviso con `estado_inicial`) → botón "Importar" habilitado solo con `resumen.con_error = 0` → al 201, volver al listado filtrado por `origen=IMPORTACION`. `init.permisos.puede_importar` decide si el botón "Importar Novedades" se muestra.

---

## 9. Flujo de ejemplo (cURL)

```bash
H='-H "Authorization: Bearer $TOKEN" -H "X-Tenant-Id: 5"'
# 1. Bundle del wizard
curl "$HOST/api/v1/tenant/novedades/init" $H
# 2. Colaborador por nombre o cédula (vinculado en la fecha)
curl "$HOST/api/v1/tenant/colaboradores/select?q=perez&fecha=2026-05-13" $H
# 3. Registrar incapacidad de 10 días con certificado (nace APROBADA: trae el soporte y el usuario puede aprobar; sin -F documento nacería PENDIENTE, v1.7)
curl -X POST "$HOST/api/v1/tenant/novedades/ausencias" $H -F empleado_id=10 -F motivo_ausencia_id=3 -F fecha_inicio=2026-05-13 -F fecha_fin=2026-05-22 -F documento=@eps.pdf
# 3b. Una PENDIENTE se aprueba subiendo el soporte (si quien lo sube puede aprobar) o con el botón
curl -X POST "$HOST/api/v1/tenant/novedades/ausencias/78/documento" $H -F documento=@eps.pdf
curl -X POST "$HOST/api/v1/tenant/novedades/ausencias/79/aprobar" $H
# 4. Listado del colaborador con totales
curl "$HOST/api/v1/tenant/novedades?empleado_id=10&con_totales=1" $H
# 5. Prórroga
curl -X PUT "$HOST/api/v1/tenant/novedades/ausencias/77" $H -H "Content-Type: application/json" -d '{"fecha_fin":"2026-05-29"}'
# 6. Soporte inline
curl "$HOST/api/v1/tenant/novedades/ausencias/77/documento?inline=1" $H -o eps.pdf
# 7. Solicitud de vacaciones (15 hábiles desde el 5-oct, con carta) → PENDIENTE, reserva el rango
curl -X POST "$HOST/api/v1/tenant/novedades/vacaciones" $H -F empleado_id=10 -F fecha_inicio=2026-10-05 -F dias_habiles=15 -F documento=@carta.pdf
# 8. Aprobarla = liquidarla desde Liquidaciones (enlaces.liquidar)
curl "$HOST/api/v1/tenant/liquidaciones/vacaciones/colaboradores/10/preview?solicitud_id=9" $H
curl -X POST "$HOST/api/v1/tenant/liquidaciones/vacaciones" $H -H "Content-Type: application/json" -d '{"empleado_id":10,"solicitud_id":9,"calculo_hash":"<hash>"}'
# 9. O rechazarla
curl -X POST "$HOST/api/v1/tenant/novedades/vacaciones/9/rechazar" $H -H "Content-Type: application/json" -d '{"motivo":"Sin cobertura en campo"}'
# 10. Terminación de contrato (renuncia el 10-sep, con carta) → ficha retirada, contrato TERMINADO, enlace a la liquidación final
curl -X POST "$HOST/api/v1/tenant/novedades/terminaciones" $H -F empleado_id=10 -F fecha_retiro=2026-09-10 -F motivo=RENUNCIA -F "observaciones=Entregó carta el 1 de septiembre" -F soporte=@carta_renuncia.pdf
# 11. Detalle de la terminación y liquidación final (misma fecha: no vuelve a aplicar el retiro)
curl "$HOST/api/v1/tenant/novedades/terminaciones/31" $H
curl "$HOST/api/v1/tenant/liquidaciones/finales/colaboradores/10" $H
# 12. Importación masiva (PR-N7): plantilla → validar (nada persistido) → importar (todo o nada)
curl "$HOST/api/v1/tenant/novedades/importar/plantilla" $H -o plantilla_novedades.xlsx
curl -X POST "$HOST/api/v1/tenant/novedades/importar/validar" $H -F archivo=@novedades_mayo.xlsx
curl -X POST "$HOST/api/v1/tenant/novedades/importar" $H -F archivo=@novedades_mayo.xlsx
```
