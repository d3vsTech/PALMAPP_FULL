# Entrega al front — Cosecha pagada por jornal (2026-12-21)

> Para el equipo de front. **Backend implementado el 2026-12-21**, pendiente de desplegar y migrar. Responde y cierra [RESPUESTA_FRONT_COSECHA_JORNAL_FIJO_EN_NOMINA.md](RESPUESTA_FRONT_COSECHA_JORNAL_FIJO_EN_NOMINA.md). Plan: [PLAN_COSECHA_JORNAL_FIJO_NOMINA.md](PLAN_COSECHA_JORNAL_FIJO_NOMINA.md). Se apoya en [ENTREGA_FRONT_JORNAL_UNICO_DIARIO.md](ENTREGA_FRONT_JORNAL_UNICO_DIARIO.md), que sigue vigente salvo donde aquí se indica.

---

## 1. Qué cambió

Cuando la labor Cosecha está en `tipo_pago = JORNAL_FIJO`, **la nómina y el acta del contratista ya pagan el valor por jornal**. Antes liquidaban siempre por gajos.

Reglas de negocio confirmadas:

1. **Cada cosechero recibe la tarifa completa.** Tarifa 60.000 y cuadrilla de 3 = 60.000 a cada uno (antes la planilla repartía 20.000).
2. **Varias tarjetas de cosecha por jornal el mismo día pagan una sola** por persona. Siempre.
3. **Cosecha por jornal + otra labor por jornal el mismo día pagan una sola**, la de mayor valor, desde la fecha del jornal único de la finca.
4. **Los operarios de contratista entran al jornal único por día**, con su propia fecha. Antes la regla no les aplicaba.
5. **"Validar cosecha" solo es obligatorio si la nómina tiene alguna cosecha pagada por kilo.**

**La cosecha por kilo no cambia en nada**: mismos campos, mismos valores.

### Sus cuatro casos, ahora

Cosecha en `JORNAL_FIJO`, `precio_palma = 60.000`, cuadrilla de 2, 120 gajos, lote sin precio por kg.

| # | Pregunta | Respuesta |
|---|---|---|
| 1 | ¿Cuánto liquida la nómina a cada cuadrillero? | **60.000 a cada uno.** No 30.000 ni 0. |
| 2 | ¿"Validar cosecha" sigue siendo obligatorio? | **No**, si todas las cosechas de la nómina son por jornal. `requiere_validacion_cosecha` llega en `false`. |
| 3 | Quincena con cosechas de antes y de después del cambio | Manda el modo con el que quedó **cada miembro de cada cosecha** (`cuadrilla[].tipo_pago`). Lo registrado antes de este despliegue es por kilo. |
| 4 | ¿La nómina avisa al liquidar? | **Sí**: advertencia `COSECHA_SIN_VALOR` en el preview (§3.3). |

---

## 2. Resumen por pantalla

| Pantalla | Endpoint | Qué hacer | Tipo |
|---|---|---|---|
| Configuración → Precios de labores | `PUT /labores/{id}` | **Quitar el aviso** de "el valor por jornal no es lo que paga la nómina". Ya lo paga. | Quitar |
| Wizard de planilla, tarjeta de cosecha | `POST /operaciones/{id}/cosechas`, `PUT /cosechas/{id}`, `POST /operaciones/{id}/cosechas/bulk`, `GET /operaciones/{id}` | Leer `cuadrilla[].tipo_pago` y mostrar el valor por persona (§3.1) | ⚠ Cambia el valor por persona |
| Editor de liquidación | `GET /nomina-empleado/{id}/preview` | Bloque `cosecha` y advertencia nueva (§3.3) | Aditivo |
| Resumen de trabajo / desprendible | `GET /nomina-empleado/{id}/resumen-trabajo`, `/desprendible` | Filas de cosecha por jornal; `absorbido_por` cambia de forma (§3.4) | ⚠ Cambio de forma |
| Validar cosecha / checklist de cierre | `GET /nominas/{id}/validar-cosecha` | Respetar `requiere_validacion_cosecha` (§3.5) | Sin campos nuevos |
| Acta de contratista | `GET /nominas/{n}/terceros/{t}/operarios/{o}/detalle` | `total` ahora es lo pagado; filas de cosecha por jornal (§3.6) | ⚠ Cambio de significado |
| Configuración → Nómina | `GET`/`PUT /configuracion/nomina` | Campo opcional para contratistas (§3.7) | Aditivo |
| Planilla diaria de la nómina | `GET /nominas/{id}/planilla-diaria` | `es_por_jornal` por fila de cosecha (§3.8) | Aditivo |
| Configuración del contratista (crear y editar) | `POST`/`DELETE /terceros/{t}/labor-precios`, `/terceros/{t}/precios-cosecha` | Dejar elegir la modalidad de la **Cosecha** del contratista aunque la finca esté por kilo (§3.10) | Solo front |
| Listado de nóminas | `GET /nominas` | Nada. Los montos proyectados ya incluyen la cosecha por jornal. | Sin cambio |

---

## 3. Cambios en la API

### 3.1 Tarjeta de cosecha (planilla)

Cada miembro de `cuadrilla[]` trae un campo nuevo:

| Campo | Valores | Significado |
|---|---|---|
| `tipo_pago` | `"POR_PALMA"` \| `"JORNAL_FIJO"` \| `null` | Con qué modalidad quedó **ese miembro**. `POR_PALMA` = por kilo. `null` = registrada antes de este despliegue; tratar como por kilo. |

Cómo leer los valores según el `tipo_pago` del miembro:

| | Por kilo | Por jornal |
|---|---|---|
| `cuadrilla[].valor_calculado` | `valor_total / N` (sin cambio; referencia) | **La tarifa completa del miembro.** Es lo que le paga la nómina. `0.00` si es un colaborador de salario fijo. |
| `cuadrilla[].peso_calculado_empleado` | `peso / N` | `peso / N` (dato agronómico) |
| `valor_total` de la cosecha | `peso × precio` (sin cambio) | **Suma de las tarifas** de la cuadrilla (60.000 × 3 = 180.000) |
| `precio_cosecha`, `promedio_kg_gajo` | snapshots | `null` |

- La modalidad se resuelve **por persona**: el colaborador propio con la labor de la finca, el operario con lo pactado con su contratista. Una cuadrilla mixta puede traer miembros con `tipo_pago` distinto.
- El front **no envía** `tipo_pago`; lo calcula el backend al crear y al editar.
- `gajos_reportados` sigue siendo obligatorio (mínimo 1) también por jornal: es el registro de lo cosechado.
- La advertencia `SIN_TARIFA_COSECHA` no cambia: la tarjeta se guarda en `0.00` y hay que configurar el valor.

> **Lo que el usuario debe ver:** en una tarjeta por jornal, "Jornal: $60.000 por persona", no kilos × precio. El valor de la tarjeta en el resumen de la planilla es el total registrado; si ese día la persona tiene otra tarjeta u otro jornal, la nómina paga uno solo (igual que ya pasa con los demás jornales: [ENTREGA_FRONT_JORNAL_UNICO_DIARIO.md §4](ENTREGA_FRONT_JORNAL_UNICO_DIARIO.md)).

### 3.2 `PUT /labores/{id}` (Configuración)

Sin cambio de contrato. El valor por jornal de la cosecha es `precio_palma`, como ya lo escriben. Cambiarlo no recalcula tarjetas guardadas: una tarjeta toma el valor nuevo cuando se edita con la planilla en BORRADOR.

### 3.3 `GET /nomina-empleado/{id}/preview`

`total_cosecha` ya incluye la cosecha pagada por jornal. El front no suma ni resta nada.

**a) `jornal_unico_diario` gana campos** (los anteriores no cambian de significado):

```json
"jornal_unico_diario": {
  "aplica": true,
  "vigente_desde": "2026-12-01",
  "dias_afectados": 1,
  "jornales_absorbidos": 1,
  "valor_registrado": 60000,
  "valor_pagado": 0,
  "valor_absorbido": 60000,
  "cosecha": {
    "tarjetas": 2,
    "absorbidas": 1,
    "valor_registrado": 140000,
    "valor_pagado": 70000,
    "valor_absorbido": 70000
  },
  "total_absorbidos": 2,
  "valor_absorbido_total": 130000,
  "detalle": [
    {
      "fecha": "2026-12-03",
      "paga": { "origen": "COSECHA", "jornal_id": null, "cosecha_cuadrilla_id": 811, "labor": "Cosecha", "descripcion": "Lote A", "categoria": "PALMA", "valor": 70000 },
      "absorbidos": [
        { "origen": "JORNAL",  "jornal_id": 9050, "cosecha_cuadrilla_id": null, "labor": "Plateo",  "descripcion": null,     "categoria": "PALMA", "valor": 60000 },
        { "origen": "COSECHA", "jornal_id": null, "cosecha_cuadrilla_id": 812,  "labor": "Cosecha", "descripcion": "Lote B", "categoria": "PALMA", "valor": 70000 }
      ]
    }
  ]
}
```

| Campo | Significado |
|---|---|
| `valor_registrado`, `valor_pagado`, `valor_absorbido`, `jornales_absorbidos` | **Solo jornales**, como antes. `valor_pagado` = `total_jornales`. |
| `cosecha` | La cosecha pagada por jornal. `cosecha.valor_pagado` es la parte por jornal de `total_cosecha`. Todo en `0` en una finca por kilo. |
| `total_absorbidos`, `valor_absorbido_total` | Jornales + tarjetas de cosecha. Usar estos para "cuánto no se suma". |
| `detalle[].paga` / `absorbidos[]` | Cada ítem trae `origen` (`"JORNAL"` \| `"COSECHA"`) y **uno** de `jornal_id` / `cosecha_cuadrilla_id`; el otro llega en `null`. ⚠ `jornal_id` ya no es siempre un número. En una cosecha, `descripcion` es el nombre del lote. |
| `aplica` | También es `true` si hay tarjetas de cosecha unificadas, aunque la regla general esté apagada. |

**b) Advertencia nueva, no bloqueante**, en `advertencias[]`:

```json
{
  "code": "COSECHA_SIN_VALOR",
  "mensaje": "2 cosechas del período no suman nada a esta liquidación: la labor Cosecha está por jornal y no tenía valor configurado.",
  "cosechas": 2,
  "motivos": { "SIN_TARIFA": 2 },
  "fechas": ["2026-12-03", "2026-12-04"]
}
```

`motivos` puede traer `SIN_TARIFA` (cosecha por jornal registrada en 0), `SIN_PROMEDIO` o `SIN_PRECIO` (cosecha por kilo sin promedio o sin precio del lote). Mostrar `mensaje` tal cual. Los dos últimos motivos también salen en fincas por kilo: hasta hoy esas cosechas quedaban en $0 sin aviso.

`JORNALES_MISMO_DIA_UNIFICADOS` no cambia de forma; su monto ahora incluye las tarjetas de cosecha absorbidas.

**c) Fila de operario.** El preview de un operario de contratista trae ahora `jornal_unico_diario` (misma forma, con la vigencia de contratistas) y `advertencias[]`. Antes no los traía.

### 3.4 Resumen de trabajo y desprendible

**a) Filas de `cosecha.filas[]`: campos nuevos en TODAS las filas.**

| Campo | Por kilo | Por jornal |
|---|---|---|
| `cosecha_cuadrilla_id` | id | id |
| `tipo_pago` | `"POR_PALMA"` | `"JORNAL_FIJO"` |
| `es_por_jornal` | `false` | `true` |
| `jornal` | lo que paga (sin cambio) | lo que paga: la tarifa, o `0` si fue absorbida |
| `jornal_registrado` | igual a `jornal` | la tarifa registrada |
| `absorbido` | `false` | `true` si otra tarjeta u otro jornal pagó el día |
| `absorbido_por` | `null` | quién pagó (forma abajo) o `null` |
| `total_cosecha` | valor de la cosecha completa (sin cambio) | la tarifa registrada **de este miembro** (igual a `jornal_registrado`), para que la columna sume su subtotal |
| `promedio_liquidacion`, `precio_kg` | como antes | `null` / `0`: no aplican |
| `racimos`, `racimos_empleado`, `peso_kg` | como antes | se muestran como dato; no entran al pago |

`cosecha.subtotal_registrado` es nuevo: en una finca por kilo es igual a `subtotal_jornal`.

Para una fila con `es_por_jornal: true`, pintar "Jornal" en vez de promedio y precio por kg, y tratar `absorbido` igual que en las filas de jornal (valor registrado tachado y `$ 0`). El PDF ya lo hace.

**b) ⚠ `absorbido_por` cambia de forma en las filas de jornal** (`plateo`, `poda`, `fertilizacion`, `sanidad`, `otros`, `finca`) y es la misma en las de cosecha:

```json
"absorbido_por": { "jornal_id": null, "cosecha_cuadrilla_id": 811, "labor": "Cosecha", "valor": 70000 }
```

Antes era `{ jornal_id, labor, valor }` con `jornal_id` siempre numérico. Ahora trae también `cosecha_cuadrilla_id`, y **uno de los dos es `null`**. Si el front arma un enlace o una clave con `absorbido_por.jornal_id`, debe contemplar el `null`.

**c) `jornal_unico_diario`** en el resumen de trabajo trae los mismos campos nuevos de §3.3 (sin `detalle`).

Se mantiene: `total_general` = `total_jornales + total_cosecha`.

### 3.5 Validar cosecha

- `requiere_validacion_cosecha` (en `GET /nominas/{id}/validar-cosecha`, en el detalle de la fila y en el checklist de cierre) es `true` **solo si algún colaborador u operario de la nómina está en una cuadrilla pagada por kilo** en el rango.
- Con todas las cosechas por jornal llega en `false` y el cierre **no** responde `NOMINA_VALIDACION_COSECHA_REQUERIDA`.
- El bundle no cambia: sigue listando todas las cosechas (también las de jornal) para comparar kilos contra la extractora. La pantalla puede seguir abierta como consulta; lo que cambia es que no debe bloquear el paso.

### 3.6 Acta de contratista — detalle del operario

`GET /nominas/{nomina}/terceros/{tercero}/operarios/{operario}/detalle`

Los totales del acta (`total_jornales`, `total_cosecha`, `subtotal`) ya vienen con las dos reglas aplicadas.

**`cosecha[]`** — tres campos nuevos en todas las filas:

| Campo | Por kilo | Por jornal |
|---|---|---|
| `tipo_pago` | `"POR_PALMA"` | `"JORNAL_FIJO"` |
| `total` | `peso_kg × precio_unit_kg` (sin cambio) | lo pagado: la tarifa pactada, o `0` si fue absorbida |
| `total_registrado` | igual a `total` | la tarifa registrada |
| `absorbido` | `false` | `true` si el día lo pagó otra tarjeta u otro jornal |
| `promedio_kg_gajo`, `peso_kg`, `precio_unit_kg` | como antes | `0`: no aplican |

**`jornales[]`** — ⚠ cambios:

| Campo | Antes | Ahora |
|---|---|---|
| `total` | suma registrada del grupo | **lo pagado** (con el jornal único por día) |
| `total_registrado` | — | suma registrada del grupo (nuevo) |
| `absorbidos` | — | cuántos jornales del grupo quedaron en 0 (nuevo) |
| `tipo_pago` | `JORNAL_FIJO` solo en finca, `POR_PALMA` en todo lo demás | el real del jornal |
| `unidades` / `unidad` | palmas en toda labor de palma | **jornales** (`unidad: "jornal"`) cuando la labor se pagó por jornal, también en palma |

`unidades × precio_unit` ya no siempre da `total`: si `absorbidos > 0`, la diferencia es `total_registrado − total`. Mostrar una nota "mismo día: se paga un solo jornal" cuando `absorbidos > 0`.

### 3.7 `GET` / `PUT /configuracion/nomina`

Campo nuevo:

| Campo | Tipo | Significado |
|---|---|---|
| `jornal_unico_diario_terceros_desde` | `"YYYY-MM-DD"` \| `null` | Desde qué fecha el jornal único rige para operarios de contratista. `null` = no les aplica. |

El front **no está obligado** a mostrarlo. Si solo envía `jornal_unico_diario_desde`:

- al poner `null` (apagar la regla), el de contratistas también queda en `null`;
- al poner una fecha y los contratistas aún no tienen la suya, toman la misma;
- si los contratistas ya tienen fecha, no se toca.

Si se muestra, es un segundo campo de fecha con el rótulo "Contratistas: desde".

### 3.8 `GET /nominas/{id}/planilla-diaria`

Cada fila de cosecha trae `es_por_jornal` (`true` cuando toda la cuadrilla se paga por jornal). En esas filas:

- `total` y `col_neto` son la suma de las tarifas **registradas** (no lo pagado tras el jornal único);
- `pago_por_colaborador` es la tarifa, o `null` si los miembros no cobran lo mismo;
- `kilos`, `promedio` y `precio` pueden llegar en `null`.

### 3.9 Importación de cosechas

En el análisis del archivo, `calculo.por_persona[]` trae `tipo_pago`. Una fila cuya cuadrilla va toda por jornal ya no recibe la advertencia de "no liquidable" por falta de precio o promedio del lote.

### 3.10 Configuración del contratista — modalidad de la cosecha

**Sin cambios de backend: es un ajuste de pantalla.** El backend ya acepta que un contratista tenga la cosecha en una modalidad distinta a la de la finca, y desde hoy el acta la respeta. La pantalla no deja configurarlo en uno de los dos sentidos.

**Qué pasa hoy.** En `EditarTerceroWizard.tsx` (y el wizard de alta), `laboresDePalmaOrdenadas()` saca de la lista a Cosecha cuando la labor de la finca está en `POR_PALMA`:

| La finca tiene la cosecha | Qué deja hacer la pantalla del contratista |
|---|---|
| `JORNAL_FIJO` | Aparece la fila "Cosecha" con el selector de modalidad y el valor. Funciona. |
| `POR_PALMA` | Solo aparece la tabla de precio por kg por lote. **No hay fila "Cosecha"**, así que no se puede pasar ese contratista a jornal. |

**Qué se pide.** Mostrar siempre la modalidad de la cosecha del contratista (Heredar / Por kilo / Por jornal) y, según la modalidad **efectiva**, el control que corresponde:

| Modalidad efectiva del contratista | Qué mostrar | Dónde se guarda |
|---|---|---|
| Por kilo | Tabla de precio por kg por lote (la que ya existe) | `POST /terceros/{t}/precios-cosecha` por lote |
| Por jornal | Un solo campo: valor del jornal | `POST /terceros/{t}/labor-precios` |

"Modalidad efectiva" = el `tipo_pago` del override de la labor Cosecha en `labor_precios` si lo tiene; si no (Heredar), el de la labor de la finca (`labores_contexto[].tipo_pago`).

**Contrato de `POST /terceros/{tercero}/labor-precios`** (ya existente, es un upsert por `labor_id`):

```json
{ "labor_id": 12, "precio_palma": 70000, "tipo_pago": "JORNAL_FIJO" }
```

| Campo | Notas |
|---|---|
| `labor_id` | El id de la labor fija COSECHA de la finca. |
| `tipo_pago` | `"JORNAL_FIJO"` \| `"POR_PALMA"` \| omitido o `null` = heredar el de la finca. |
| `precio_palma` | Obligatorio, `>= 0`. **Es el monto en cualquier modalidad**: con `JORNAL_FIJO` es el valor del jornal. |

Tres cosas a tener en cuenta al armar la pantalla:

1. **Contratista por kilo en una finca por jornal.** Hay que guardar el override con `tipo_pago: "POR_PALMA"` y `precio_palma: 0`. En esa modalidad el monto de `labor-precios` no se usa: el precio sale de `precios-cosecha` por lote (el del contratista, o el de la finca si no tiene). Hoy el wizard trata `precio == 0` como "borrar el override" (`DELETE`); para la fila de Cosecha esa regla no sirve, porque borrarlo lo devuelve a jornal.
2. **Volver a Heredar** = `DELETE /terceros/{t}/labor-precios/{id}`, como en las demás labores.
3. **Valor en 0.** Si existe el override en `JORNAL_FIJO`, **manda aunque esté en 0**: no cae a la tarifa de la finca y la cosecha se registra en `0.00` **sin advertencia** (el backend lo toma como lo pactado). Conviene que la pantalla exija un valor mayor que 0 cuando la modalidad es por jornal.

Cambiar la modalidad no recalcula tarjetas ya guardadas: aplica a las cosechas que se registren después (o a las que se editen con la planilla en BORRADOR).

Ejemplo del resultado: un contratista con la cosecha por jornal a 70.000 que manda tres operarios a cosechar un día cobra 210.000 por ese día (70.000 por operario), aunque hayan cosechado en dos lotes.

> **Fertilización** tiene el mismo filtro y el mismo caso: la pantalla la oculta cuando la finca la tiene en `POR_PALMA`. El backend también acepta el override por contratista. No está pedido; queda anotado por si quieren resolver las dos de una vez.

---

## 4. Qué NO cambia

- Cosecha por kilo: registro, reconteo, viajes, promedios, precios y pago.
- Cosecha **por kilo** + una labor por jornal el mismo día: se pagan las dos.
- `GET /nominas` (listado): sin campos nuevos.
- `jornales[]` de la planilla y su `tipo_pago`.

## 5. Casos para probar

| Caso | Resultado esperado |
|---|---|
| Finca por kilo, nómina con cosechas | Todo igual que antes. `cuadrilla[].tipo_pago` = `POR_PALMA` en lo nuevo, `null` en lo viejo. `jornal_unico_diario.cosecha` en ceros. |
| Cosecha por jornal 60.000, cuadrilla de 3 | Cada miembro `valor_calculado: "60000.00"`; `valor_total: "180000.00"`. |
| Misma persona, dos tarjetas por jornal el mismo día | Nómina paga 60.000. Una fila con `absorbido: true`. |
| Cosecha por jornal 70.000 + plateo por jornal 60.000, regla vigente | Paga 70.000 en `total_cosecha`; el plateo sale con `jornal: 0` y `absorbido_por.cosecha_cuadrilla_id`. |
| Cosecha por jornal 60.000 + cercas 70.000, regla vigente | Paga 70.000 en `total_jornales`; la cosecha sale con `jornal: 0` y `absorbido_por.jornal_id`. |
| Lo mismo con la regla apagada | Se pagan las dos (130.000). Dos tarjetas de cosecha siguen pagando una. |
| Cosecha por jornal sin tarifa configurada | Tarjeta en `0.00` con `SIN_TARIFA_COSECHA`; preview con `COSECHA_SIN_VALOR`. |
| Nómina solo con cosechas por jornal | `requiere_validacion_cosecha: false`; se puede cerrar sin validar. |
| Operario con dos jornales fijos el mismo día, vigencia de contratistas activa | El acta paga uno; `jornales[].absorbidos > 0`. |
| Colaborador de salario fijo en cuadrilla por jornal | `valor_calculado: "0.00"`. |
| Finca por kilo, contratista pasado a jornal 70.000 (§3.10), tarjeta con 3 operarios suyos | Cada operario `tipo_pago: "JORNAL_FIJO"` y `valor_calculado: "70000.00"`; el acta suma 210.000 de cosecha ese día. |
| La misma tarjeta con un colaborador propio en la cuadrilla | El propio queda `POR_PALMA` (por kilo); los operarios, por jornal. |
| Finca por jornal, contratista pasado a por kilo (§3.10) | Sus operarios quedan `POR_PALMA` y el acta los liquida por gajos con el precio por kg. |

## 6. Despliegue

Front y backend deben salir juntos: sin el front, la tarjeta de una cosecha por jornal mostraría el valor por persona como si fuera kilos × precio, y quedaría puesto un aviso de Configuración que ya no es cierto.
