# API — Reconteo de un viaje leído desde la planilla de campo

> Contrato de los endpoints `viajes/{viaje}/conteo-documento`. Diseño, decisiones y riesgos: [PLAN_VIAJE_DESDE_DOCUMENTO_IA.md](./PLAN_VIAJE_DESDE_DOCUMENTO_IA.md). Formato en blanco: [API_VIAJES.md §16](./API_VIAJES.md).
>
> **Estado (2026-12-28): flujo completo (etapas PR-C2 y PR-C3).** Subir la foto, consultar la propuesta, revisarla con los cambios del operador y **aceptarla**, que es lo que crea los detalles del viaje. Guía de pantalla: [ENTREGA_FRONT_CONTEO_DOCUMENTO.md](./ENTREGA_FRONT_CONTEO_DOCUMENTO.md).

---

## 1. Cómo funciona

1. El operario llena a mano la planilla de campo en el punto de cargue.
2. Con el viaje ya creado y en estado `CREADO`, se sube la foto de la planilla.
3. Un proceso en segundo plano hace dos consultas a la IA: **lee** la foto (texto literal de cada celda) y **empareja** cada renglón con una cosecha pendiente de despacho.
4. El front consulta hasta que termina y muestra la foto junto a la **propuesta**: por renglón, la cosecha propuesta, quién la propuso, los gajos y las alertas.
5. El operador corrige lo que haga falta y **acepta**. Solo entonces se crean los detalles del viaje.

**Solo `confirmar` escribe en el viaje.** Subir, consultar, revisar, volver a emparejar y descartar no crean ni cambian detalles, reconteos ni el estado del viaje.

Todas las rutas van bajo `/api/v1/tenant`.

| Método | Ruta | Permiso | Qué hace |
|---|---|---|---|
| `GET` | `viajes/{viaje}/conteo-documento` | `viajes.ver` | Lecturas que tiene el viaje. |
| `POST` | `viajes/{viaje}/conteo-documento` | `viajes.crear` | Sube la(s) foto(s). Responde `202`. |
| `GET` | `viajes/{viaje}/conteo-documento/{id}` | `viajes.ver` | Estado, lectura y propuesta. Es la consulta de avance. |
| `GET` | `viajes/{viaje}/conteo-documento/{id}/archivo/{n}` | `viajes.ver` | La foto de la hoja `n` (desde 1). |
| `POST` | `viajes/{viaje}/conteo-documento/{id}/reemparejar` | `viajes.crear` | Repite solo el emparejamiento. Responde `202`. |
| `POST` | `viajes/{viaje}/conteo-documento/{id}/descartar` | `viajes.crear` | Descarta la lectura. |
| `POST` | `viajes/{viaje}/conteo-documento/{id}/revisar` | `viajes.crear` | Recalcula la propuesta con los cambios del operador. No escribe. |
| `POST` | `viajes/{viaje}/conteo-documento/{id}/confirmar` | `viajes.crear` | **Acepta: crea los detalles del viaje.** |

---

## 2. Subir la foto — `POST viajes/{viaje}/conteo-documento`

`multipart/form-data` con el campo **`documentos[]`**: de 1 a 5 archivos, PDF, JPG o PNG, hasta 10 MB cada uno. Cada archivo es una hoja; un camión con más de 10 cosechas usa varias.

**202** — la lectura quedó en cola:

```json
{
  "message": "Planilla recibida. La lectura está en cola.",
  "data": {
    "documento_id": 41,
    "estado": "PENDIENTE",
    "poll_url": "/api/v1/tenant/viajes/880/conteo-documento/41",
    "duplicado": false
  }
}
```

**200 con `duplicado: true`** — esa misma foto ya se había subido a este viaje. No se vuelve a leer: se devuelve el `documento_id` de la lectura que ya existe. (Una lectura fallida o descartada sí se vuelve a procesar.)

| HTTP | `code` | Cuándo |
|---|---|---|
| 422 | — | Falta `documentos[]`, hay más de 5, o un archivo no es PDF/JPG/PNG o pasa de 10 MB. En `errors`. |
| 409 | `VIAJE_NO_EDITABLE` | El viaje no está en `CREADO`. |
| 404 | `VIAJE_NOT_FOUND` | El viaje está anulado. |
| 429 | `LIMITE_LECTURAS_VIAJE` | El viaje ya tiene 10 lecturas. |
| 503 | `ANTHROPIC_SIN_CONFIGURAR` | El servidor no tiene la llave de la IA. |

---

## 3. Consultar — `GET viajes/{viaje}/conteo-documento/{id}`

Se consulta cada 2 o 3 segundos mientras `estado` sea `PENDIENTE` o `PROCESANDO`. La lectura tarda normalmente menos de un minuto; con varias hojas puede tardar más.

```json
{
  "data": {
    "id": 41,
    "estado": "COMPLETADO",
    "error_mensaje": null,
    "intentos": 1,
    "procesado_at": "2026-12-19T15:42:10.000000Z",
    "modelo_lectura": "claude-opus-5-5",
    "modelo_emparejamiento": "claude-opus-5-5",
    "archivos": [
      { "hoja": 1, "nombre_original": "planilla.jpg", "mime_type": "image/jpeg", "tamano": 2481932,
        "url": "/api/v1/tenant/viajes/880/conteo-documento/41/archivo/1" }
    ],
    "datos_extraidos": { "hojas": [ "…" ], "notas": null },
    "viaje": { "id": 880, "remision": "REM-2026-123", "estado": "CREADO" },
    "propuesta": { "…": "ver §4" }
  }
}
```

### 3.1 Estados

| `estado` | Significa | `propuesta` |
|---|---|---|
| `PENDIENTE` | En cola. | No |
| `PROCESANDO` | La IA está leyendo o emparejando. | No |
| `COMPLETADO` | Se leyeron los 10 renglones de cada hoja. | Sí |
| `REVISION_MANUAL` | Lectura parcial: foto cortada o sin renglones con datos. Lo leído se muestra igual; `error_mensaje` dice qué pasó. | Sí |
| `FALLIDO` | No se pudo leer. `error_mensaje` dice por qué. Hay que subirla de nuevo o digitar. | No |
| `DESCARTADO` | El operador la descartó. | No |
| `CONFIRMADO` | Aceptada: sus cosechas ya están en el viaje. | No |

El estado es una señal visual. Lo que decide qué se puede hacer es la `propuesta`.

### 3.2 `datos_extraidos` — lo que la IA leyó

Texto literal, sin interpretar. Sirve para mostrar "lo que dice el papel" y para depurar. La pantalla trabaja sobre `propuesta`, que ya trae esto mismo por renglón.

```json
{
  "hojas": [{
    "no_viaje_texto": "REM-2026-123",
    "placa_texto": "JFF319",
    "filas": [
      { "n": 1, "fecha_texto": "15/12/26", "colaboradores_texto": ["JUAN PEREZ", "M LOBO", null],
        "lote_texto": "4", "sublote_texto": "A", "gajos_texto": "126", "peso_texto": null,
        "estado_renglon": "LEGIBLE", "nota": null }
    ],
    "total_gajos_texto": "210",
    "total_peso_texto": null,
    "observaciones": null
  }],
  "notas": null
}
```

`estado_renglon`: `VACIO` · `LEGIBLE` · `DUDOSO` (algo admite dos lecturas; la otra va en `nota`) · `TACHADO`. Unas comillas de "igual al de arriba" llegan como `IGUAL_ARRIBA`.

### 3.3 La foto — `GET …/archivo/{n}`

Devuelve la imagen o el PDF de la hoja `n` con `Content-Disposition: inline`. Está en disco privado: se pide con el token, como `blob`. `404 ARCHIVO_NO_ENCONTRADO` si la hoja no existe.

---

## 4. La propuesta

Se calcula **en cada consulta** contra el estado actual de las cosechas. Si entre la subida y la revisión otro viaje se llevó una cosecha, o se aprobó una planilla, la siguiente consulta ya lo refleja. No llama a la IA: es gratis.

```json
{
  "viaje": { "id": 880, "remision": "REM-2026-123", "placa": "JFF-319", "fecha_viaje": "2026-12-19", "alertas": [] },
  "filas": [
    {
      "hoja": 1, "n": 1,
      "leido": { "fecha": "15/12/26", "lote": "LA VEGA", "sublote": "A", "colaboradores": ["JUAN PEREZ", "M LOBO"], "gajos": "126", "peso": null },
      "estado_renglon": "LEGIBLE",
      "nota": null,
      "emparejamiento": "IA",
      "motivo_ia": "El lote escrito no existe, pero el 15 de diciembre la única cosecha pendiente con Juan Pérez y M. Lobo es la del Lote 4.",
      "cosecha": {
        "id": 512, "fecha": "2026-12-15", "predio": "La Esperanza", "lote": "Lote 4", "sublote": "A",
        "colaboradores": ["Juan Pérez Rojas", "Manuel Lobo Díaz"],
        "gajos_reportados": 124, "gajos_pendientes": 124, "planilla_aprobada": true
      },
      "cuadrilla_coincide": true,
      "candidatas": [],
      "sugerencias": [],
      "gajos_en_viaje": 126,
      "gajos_leidos": 126,
      "peso": null,
      "peso_leido": null,
      "incluida": true,
      "excluida": false,
      "propuesta_original": { "emparejamiento": "IA", "cosecha_id": 512 },
      "alertas": [
        { "code": "EMPAREJADO_POR_IA", "severidad": "REQUIERE_CONFIRMACION", "llave": "EMPAREJADO_POR_IA:1:1",
          "mensaje": "La cosecha la propuso la IA: lo escrito no coincide exactamente con Lote 4, sublote A, del 15/12/2026. Verifíquela antes de aceptar. Motivo: …" },
        { "code": "RECONTEO_SUPERA_PLANILLA", "severidad": "INFORMATIVA", "llave": "RECONTEO_SUPERA_PLANILLA:1:1", "mensaje": "…" }
      ]
    }
  ],
  "controles": {
    "hojas": [ { "hoja": 1, "total_leido_texto": "210", "total_leido": 210, "total_calculado": 210, "renglones_con_dato": 2, "total_peso_texto": null, "observaciones": null } ],
    "total_leido": 210,
    "total_calculado": 210,
    "alertas": []
  },
  "resumen": { "renglones_con_dato": 2, "exactos": 1, "por_ia": 1, "por_elegir": 0, "manuales": 0, "excluidos": 0, "bloqueos": 0, "por_confirmar": 1, "se_puede_confirmar": true },
  "emparejamiento_ia": { "disponible": true, "emparejado_at": "2026-12-19T10:42:00-05:00", "modelo": "claude-opus-5-5", "veces": 1, "puede_reemparejar": true }
}
```

### 4.1 Campos de cada fila

| Campo | Qué es |
|---|---|
| `hoja`, `n` | Hoja (desde 1) y número impreso del renglón. Vienen los 10 renglones de cada hoja, incluidos los vacíos. |
| `leido` | El texto de cada celda. Las comillas de "igual al de arriba" ya vienen reemplazadas en fecha, lote y sublote. `gajos` y `peso` son el texto tal cual. |
| `estado_renglon`, `nota` | Como en §3.2. |
| `emparejamiento` | Cómo quedó: ver §4.2. |
| `motivo_ia` | La explicación de la IA, lista para mostrar. `null` si no aplica. |
| `cosecha` | La cosecha propuesta, o `null` si hay que elegirla. Aquí sí vienen los gajos de la planilla. |
| `cuadrilla_coincide` | `true` algún colaborador escrito está en la cuadrilla · `false` ninguno · `null` no se escribió ninguno con nombre y apellido. |
| `candidatas` | Cosechas entre las que hay que elegir (`DIFIEREN`, `AMBIGUA`), o las otras exactas cuando la IA eligió una. Misma forma que `cosecha`. |
| `sugerencias` | Cosechas parecidas para un renglón `NO_ENCONTRADA`. Son para mostrar; ninguna se elige sola. |
| `gajos_en_viaje` | Los gajos que se guardarían: lo leído, o lo que escribió el operador. `null` si no se pudieron leer. **El sistema nunca los corrige.** |
| `gajos_leidos` | Lo que se leyó en la foto, como entero o `null`. No cambia con las correcciones del operador. |
| `peso` | El peso que se guardaría como peso confirmado de la cosecha: el leído, o el que dejó el operador. `null` = sin peso. **Opcional**, como el campo "Peso en kg" de "Conteo cosecha". |
| `peso_leido` | El peso que se leyó en la foto, o `null`. No cambia con las correcciones del operador. |
| `incluida` | `true` si el renglón se guardaría. `false` en vacíos, tachados y excluidos. |
| `excluida` | `true` si el operador sacó un renglón que tenía datos (solo en `revisar`). |
| `propuesta_original` | Lo que propuso el sistema antes de cualquier cambio del operador: `emparejamiento` y `cosecha_id`. |
| `alertas` | Ver §5. |

### 4.2 `emparejamiento`

| Valor | Qué pasó | Qué ve el operador |
|---|---|---|
| `EXACTA` | Fecha, lote y sublote coinciden exactamente con una cosecha, y la IA no dijo otra cosa. | Renglón listo. Puede traer alertas (cuadrilla, gajos). |
| `IA` | Lo escrito no coincide exactamente; la IA propuso la cosecha. | Renglón **marcado**, con el motivo. Exige confirmación. |
| `DIFIEREN` | La regla exacta dice una cosecha y la IA otra. | Las dos en `candidatas`; hay que elegir. |
| `AMBIGUA` | Varias cosechas posibles y nadie decide. | Las opciones en `candidatas`; hay que elegir. |
| `NO_ENCONTRADA` | Nadie propone ninguna. | `sugerencias`; hay que elegir a mano o excluir. |
| `NO_APLICA` | Renglón vacío o tachado. | Se muestra atenuado; no cuenta. |
| `MANUAL` | El operador eligió una cosecha distinta a la propuesta, o llenó un renglón que no se había leído. Solo aparece en `revisar` y al confirmar. | Renglón decidido por él: sin alertas de emparejamiento. |

Si la regla exacta y la IA coinciden y no hay nada más que avisar, el renglón llega **sin ninguna alerta**: es el que no exige ningún clic.

### 4.3 `resumen`

| Campo | Qué es |
|---|---|
| `renglones_con_dato` | Renglones que cuentan (no vacíos ni tachados). |
| `exactos`, `por_ia`, `por_elegir` | Cuántos quedaron en `EXACTA`, en `IA`, y en `DIFIEREN` + `AMBIGUA` + `NO_ENCONTRADA`. |
| `manuales`, `excluidos` | Cuántos eligió a mano el operador y cuántos sacó. |
| `bloqueos` | Alertas `BLOQUEA` en total (renglones, hoja y viaje). |
| `por_confirmar` | Alertas `REQUIERE_CONFIRMACION` en total. |
| `se_puede_confirmar` | Hay al menos un renglón y ninguna alerta bloquea. Falta además aceptar las que requieren confirmación. |

---

## 5. Alertas

Cada alerta trae `code`, `severidad`, `llave` y `mensaje` (en español, listo para mostrar).

| `severidad` | Qué significa |
|---|---|
| `BLOQUEA` | Hay que corregir el dato, elegir la cosecha o excluir el renglón. |
| `REQUIERE_CONFIRMACION` | El operador debe aceptarla expresamente. Al confirmar se envía su `llave` en `alertas_aceptadas`. |
| `INFORMATIVA` | Solo se muestra. |

`llave` es `CODIGO:hoja:n` (con `n = 0` para las de la hoja y `0:0` para las del viaje).

### 5.1 Por renglón — `filas[].alertas`

| `code` | Severidad | Cuándo |
|---|---|---|
| `EMPAREJADO_POR_IA` | Requiere confirmación | La cosecha la propuso la IA y la regla exacta no la confirma. |
| `IA_NO_CONFIRMA` | Requiere confirmación | La regla exacta encontró la cosecha pero la IA no la propuso. |
| `IA_Y_REGLA_DIFIEREN` | Bloquea | La regla y la IA proponen cosechas distintas. |
| `CUADRILLA_NO_COINCIDE` | Requiere confirmación | Los colaboradores escritos no están en la cuadrilla, o no se escribió ninguno. |
| `COSECHA_AMBIGUA` | Bloquea | Varias cosechas posibles. |
| `COSECHA_NO_ENCONTRADA` | Bloquea | Ninguna cosecha pendiente con esa fecha, lote y sublote. |
| `DATO_ILEGIBLE` | Bloquea | No se pudo leer la fecha, el lote o el sublote. |
| `RENGLON_POR_VERIFICAR` | Requiere confirmación | La IA marcó la lectura del renglón como dudosa. |
| `COSECHA_REPETIDA_EN_DOCUMENTO` | Bloquea | Dos renglones quedaron en la misma cosecha. |
| `COSECHA_POR_ELEGIR` | Bloquea | Un renglón incluido a mano todavía no tiene cosecha. |
| `COSECHA_NO_DISPONIBLE` | Bloquea | La cosecha elegida a mano no existe en esta finca. |
| `OPERACION_NO_APROBADA` | Bloquea | La planilla de la cosecha está en borrador. Se quita sola al aprobarla. |
| `COSECHA_SIN_PENDIENTES` | Bloquea | Otro viaje ya se llevó los gajos de esa cosecha. |
| `COSECHA_YA_EN_ESTE_VIAJE` | Bloquea | La cosecha ya está agregada a este viaje. |
| `COSECHA_INACTIVA` | Bloquea | La cosecha se eliminó de su planilla. |
| `FECHA_VIAJE_ANTERIOR_A_COSECHA` | Bloquea | La cosecha es posterior a la fecha del viaje. |
| `GAJOS_ILEGIBLES` | Bloquea | Sin gajos, o lo escrito no es un entero. |
| `GAJOS_INSUFICIENTES` · `COSECHA_YA_ASIGNADA` | Bloquea | Las mismas reglas de "Conteo cosecha": los gajos superan lo que queda por despachar. |
| `RECONTEO_SUPERA_PLANILLA` · `SOBRECONTEO_TOLERADO` | Informativa | Las mismas advertencias de "Conteo cosecha". |
| `RECONTEO_LEJOS_DE_PLANILLA` | Requiere confirmación | Los gajos leídos se alejan más de 30 % (y al menos 15 gajos) de lo que le quedaba a la cosecha. |
| `PESO_POR_CONFIRMAR` | Requiere confirmación | El renglón va con peso (leído o escrito por el operador). Al aceptar queda como peso confirmado de la cosecha, y **un peso digitado reemplaza al que se calcula con la báscula** al finalizar el viaje. Para no guardarlo se deja vacío. |
| `PESO_ILEGIBLE` | Informativa | El peso escrito no se pudo leer como número. No se guarda, salvo que el operador lo escriba. |

### 5.2 De la hoja — `controles.alertas`

| `code` | Severidad | Cuándo |
|---|---|---|
| `TOTAL_NO_COINCIDE` | Requiere confirmación | La suma de gajos de los renglones no es el total escrito al pie. |
| `CONTROL_SIN_DILIGENCIAR` | Requiere confirmación | No se escribió el total de gajos, o no se pudo leer. |

### 5.3 Del viaje — `viaje.alertas`

| `code` | Severidad | Cuándo |
|---|---|---|
| `REMISION_NO_COINCIDE` | Requiere confirmación | El número de viaje escrito no es la remisión de este viaje. |
| `PLACA_NO_COINCIDE` | Requiere confirmación | La placa escrita no es la del viaje. |
| `EMPAREJAMIENTO_IA_NO_DISPONIBLE` | Informativa | La IA no pudo emparejar: se muestran solo las coincidencias exactas. |
| `CANDIDATAS_TRUNCADAS` | Informativa | Hay demasiadas cosechas pendientes; solo se consideraron las más recientes. |

Si no se escribió el número de viaje o la placa, no hay alerta: no hay con qué comparar.

---

## 6. Volver a emparejar — `POST …/{id}/reemparejar`

Repite **solo** el emparejamiento, sin releer la foto, con las cosechas pendientes de este momento. Sirve cuando, después de subir la foto, se aprobó una planilla, se corrigió un lote o se creó una cosecha que faltaba. Responde `202` y el documento pasa a `PROCESANDO`; se consulta igual que al subir.

Si el nuevo emparejamiento falla, se conserva el anterior.

| HTTP | `code` | Cuándo |
|---|---|---|
| 409 | `DOCUMENTO_ESTADO_INVALIDO` | El documento no está en `COMPLETADO` ni `REVISION_MANUAL`. |
| 409 | `VIAJE_NO_EDITABLE` | El viaje no está en `CREADO`. |
| 429 | `LIMITE_EMPAREJAMIENTOS` | Ya se emparejó 5 veces. `propuesta.emparejamiento_ia.puede_reemparejar` lo anticipa. |
| 503 | `ANTHROPIC_SIN_CONFIGURAR` | El servidor no tiene la llave de la IA. |

---

## 7. Descartar — `POST …/{id}/descartar`

Deja el documento en `DESCARTADO`. El viaje no cambia y los archivos se conservan. Repetirlo responde `200` igual. `409 DOCUMENTO_YA_CONFIRMADO` si la lectura ya se había aceptado.

---

## 8. Revisar — `POST …/{id}/revisar`

Recalcula la propuesta con lo que el operador lleva en pantalla y devuelve cómo quedarían las alertas. No escribe y no llama a la IA: se puede llamar cada vez que el operador cambia algo.

```json
{
  "detalles": [
    { "hoja": 1, "n": 1, "cosecha_id": null, "gajos_en_viaje": null },
    { "hoja": 1, "n": 2, "cosecha_id": 518,  "gajos_en_viaje": 84, "peso": null }
  ]
}
```

- **Van los renglones que el operador quiere guardar.** Uno que tenga datos y no se envíe queda **excluido** (`excluida: true`): se sigue mostrando, pero no cuenta ni avisa.
- `cosecha_id: null` = "dejo la que se propuso". `gajos_en_viaje: null` = "dejo lo que se leyó".
- **`peso` funciona distinto, porque es opcional:** si la llave **no viene**, se propone el peso leído; si viene, vale lo que traiga, y `null` o `0` significan "sin peso". Es decir: para no guardar un peso que traía la planilla hay que enviar `"peso": null`.
- Con `cosecha_id` igual al propuesto, el renglón conserva su emparejamiento y sus alertas. Con uno distinto pasa a `MANUAL` y pierde las alertas de emparejamiento (`EMPAREJADO_POR_IA`, `IA_NO_CONFIRMA`, `IA_Y_REGLA_DIFIEREN`, `CUADRILLA_NO_COINCIDE`, `COSECHA_AMBIGUA`, `COSECHA_NO_ENCONTRADA`, `DATO_ILEGIBLE`, `RENGLON_POR_VERIFICAR`). Las de la cosecha y las de gajos se evalúan igual sobre la elegida.
- Se puede incluir un renglón que salió vacío o tachado, dándole cosecha y gajos.
- `detalles: []` es válido: todo excluido.

**200** → `{ "data": { "propuesta": { … } } }`, con la forma de §4.

| HTTP | `code` | Cuándo |
|---|---|---|
| 422 | — | Cuerpo inválido. En `errors`. |
| 422 | `RENGLON_REPETIDO` | El mismo `hoja` + `n` viene dos veces. |
| 422 | `RENGLON_DESCONOCIDO` | La planilla no tiene ese renglón. |
| 409 | `DOCUMENTO_YA_CONFIRMADO` · `DOCUMENTO_DESCARTADO` · `DOCUMENTO_ESTADO_INVALIDO` | El documento no está para revisar. |

---

## 9. Aceptar — `POST …/{id}/confirmar`

**El único punto que escribe en el viaje.** Todo o nada: se guardan todos los renglones enviados o ninguno.

```json
{
  "detalles": [
    { "hoja": 1, "n": 1, "cosecha_id": 512, "gajos_en_viaje": 126, "peso": 2480 },
    { "hoja": 1, "n": 2, "cosecha_id": 518, "gajos_en_viaje": 84,  "peso": null }
  ],
  "alertas_aceptadas": ["EMPAREJADO_POR_IA:1:1", "PESO_POR_CONFIRMAR:1:1"],
  "aprobar_reconteo": true
}
```

| Campo | Regla |
|---|---|
| `detalles` | Al menos uno. Solo los renglones que se guardan; lo que no se envía no se agrega al viaje. |
| `detalles[].cosecha_id`, `gajos_en_viaje` | **Obligatorios** aquí (en `revisar` podían ir en `null`). Gajos entero mayor que cero. |
| `detalles[].peso` | Opcional. Número con hasta 4 decimales. `null` o `0` = sin peso. Si la llave no viene, vale el peso leído. Conviene enviarla siempre, con lo que muestra la pantalla. |
| `alertas_aceptadas` | Las `llave` de **todas** las alertas `REQUIERE_CONFIRMACION` que queden, incluidas las de la hoja y el viaje. Opcional si no queda ninguna. |
| `aprobar_reconteo` | `true` deja aprobados los detalles creados. Por defecto `false`. |

### 9.1 Qué hace el servidor

1. Bloquea el viaje y el documento. Vuelve a calcular la propuesta con los valores recibidos, **contra el estado de ese instante**.
2. Si queda una alerta que bloquea, o una que requiere confirmación y no viene en `alertas_aceptadas`, responde `422 ALERTAS_SIN_ATENDER` y no escribe.
3. Crea un detalle del viaje por renglón, con las mismas reglas de gajos de "Conteo cosecha".
4. Deja el reconteo de cada cosecha igual a la suma de sus detalles y actualiza el total de gajos y la homogeneidad del viaje.
5. En los renglones que van con peso, lo guarda como peso confirmado de la cosecha con **la misma regla** del campo "Peso en kg (opcional)" de "Conteo cosecha": valor de la cosecha = peso × precio, repartido entre la cuadrilla, y quien va por jornal conserva su tarifa. Los renglones sin peso no tocan nada de eso: la cosecha recibe su peso del tiquete de la extractora al finalizar el viaje, como siempre.
6. Con `aprobar_reconteo`, marca aprobados los detalles creados. Si no queda ningún detalle del viaje sin aprobar, el viaje pasa a `EN_VALIDACION`. Si el viaje tenía otros detalles agregados a mano sin aprobar, se queda en `CREADO`.
7. Deja el documento en `CONFIRMADO` con lo aceptado y las correcciones del operador.

### 9.2 Respuesta 200

```json
{
  "message": "Reconteo guardado: 2 cosecha(s). El viaje pasó a validación.",
  "data": {
    "documento_id": 41,
    "estado": "CONFIRMADO",
    "viaje": { "id": 880, "estado": "EN_VALIDACION", "cantidad_gajos_total": 210, "…": "…" },
    "detalles": [ { "id": 3301, "viaje_id": 880, "cosecha_id": 512, "gajos_en_viaje": 126, "reconteo_aprobado": true, "cosecha": { "…": "…" } } ],
    "auto_en_validacion": true,
    "pendientes_de_aprobar": 0,
    "correcciones": [
      { "hoja": 1, "n": 2, "tipo": "COSECHA_CAMBIADA", "origen": "IA", "propuesta_cosecha_id": 520, "aceptada_cosecha_id": 518 }
    ],
    "advertencias": ["Hoja 1, renglón 1: gajos (126) supera los 124 reportados en planilla: …"]
  }
}
```

`correcciones[].tipo`: `COSECHA_CAMBIADA` · `GAJOS_CORREGIDOS` · `PESO_CORREGIDO` (con `aceptado: null` si traía peso y se decidió no guardarlo) · `RENGLON_EXCLUIDO` · `RENGLON_AGREGADO`. `advertencias` son las alertas informativas de lo guardado.

A partir de aquí el viaje es uno normal: sus detalles se ven en `GET viajes/{id}` y, si quedó en `CREADO`, se editan en "Conteo cosecha".

### 9.3 Errores

| HTTP | `code` | Cuándo | Qué viene además |
|---|---|---|---|
| 422 | — | Cuerpo inválido. | `errors` |
| 422 | `ALERTAS_SIN_ATENDER` | Queda algo por corregir o por confirmar. **No se guardó nada.** | `bloquean[]`, `por_confirmar[]` (alertas completas) y `propuesta` recalculada, para repintar la pantalla sin otra consulta. |
| 422 | `RENGLON_REPETIDO` · `RENGLON_DESCONOCIDO` · `SIN_RENGLONES` | El cuerpo no corresponde a la planilla. | — |
| 409 | `VIAJE_NO_EDITABLE` | El viaje ya no está en `CREADO`. | — |
| 409 | `DOCUMENTO_YA_CONFIRMADO` | Ya se aceptó (doble clic, dos operadores). | — |
| 409 | `DOCUMENTO_DESCARTADO` · `DOCUMENTO_ESTADO_INVALIDO` | La lectura se descartó o todavía no terminó. | — |
| 409 | `GAJOS_INSUFICIENTES` · `COSECHA_YA_ASIGNADA` | Otro viaje tomó la cosecha en el instante de guardar. No se guardó nada: volver a abrir la revisión. | `hoja`, `n`, `cosecha_id` |

Un bloqueo no se puede "aceptar": enviar su `llave` en `alertas_aceptadas` no lo quita. Se corrige el dato, se elige otra cosecha o se saca el renglón.

---

## 10. Listar — `GET viajes/{viaje}/conteo-documento`

Para saber, al abrir un viaje, si ya tiene una lectura en curso o terminada.

```json
{ "data": [ { "id": 41, "estado": "COMPLETADO", "hojas": 1, "error_mensaje": null, "creado_por": "Supervisor",
              "created_at": "…", "procesado_at": "…", "confirmado_at": null } ] }
```

La más reciente primero.

---

## 11. Para operación

- **Costo.** Cada lectura son dos llamadas a la API de Anthropic y cada "volver a emparejar", una. Revisar y aceptar no llaman a la IA. El consumo queda en `anthropic_usage` con `modulo = VIAJES` y `referencia_tipo = viaje_documento_conteo`.
- **Cola.** La lectura corre en `LeerConteoDocumentoJob` (hasta 7 minutos, 3 intentos). Tras el despliegue hace falta `queue:restart`.
- **Configuración.** Bloque `anthropic.conteo_documento` de `config/services.php`: modelos, topes por viaje, ventana de días de las candidatas y umbral de "lejos de planilla". Todo tiene valor por defecto; solo es obligatoria `ANTHROPIC_API_KEY`, que ya usa el OCR de báscula.
- **Si la IA declina una petición**, Anthropic la reintenta en otro modelo dentro de la misma llamada (`fallbacks`). `modelo_lectura` y `modelo_emparejamiento` guardan el modelo que respondió de verdad.
- **Auditoría.** `SUBIR_`, `LEER_`, `EMPAREJAR_`, `DESCARTAR_` y `CONFIRMAR_CONTEO_DOCUMENTO` en el módulo `VIAJES`. La de confirmar guarda los detalles creados, las correcciones del operador y las alertas que aceptó.
- **Qué tanto acierta la IA.** `viaje_documento_conteo.confirmado.resumen` trae, por cada planilla aceptada, cuántos renglones propuso la IA (`propuestos_por_ia`) y cuántos de esos cambió o sacó el operador (`ia_cambiados`).
- **Medir antes de confiar.** `php artisan viajes:evaluar-lectura-conteo {carpeta} --confirmar` corre el flujo sobre fotos reales con su verdad de referencia y reporta cuántos errores salen sin ninguna alerta. Sin `--confirmar` solo simula. Formato de la carpeta: en la ayuda del comando.

## 12. Modelos y servicios

`App\Models\ViajeDocumentoConteo` (tabla `viaje_documento_conteo`, migración `2026_12_28_000002`) · `App\Services\Anthropic\ClienteAnthropic` · `App\Services\Viajes\ConteoDocumento\{LectorConteoDocumentoService, EmparejadorIaService, CandidatasConteo, NormalizadorLectura, ReglaExactaCosecha, ClaveLote, ArmadorPropuesta, ProcesadorConteoDocumento, ConfirmarConteoDocumentoService, PreparadorArchivo, EvaluadorLecturaConteo}` · `App\Jobs\LeerConteoDocumentoJob` · `App\Http\Controllers\Api\Viajes\ConteoDocumentoController` · `App\Http\Requests\Viaje\{SubirConteoDocumentoRequest, RevisarConteoDocumentoRequest, ConfirmarConteoDocumentoRequest}` · `App\Console\Commands\EvaluarLecturaConteoCommand`.

Tests sin base de datos: `tests/Unit/Services/Viajes/ConteoDocumento/**`, `tests/Feature/Services/Anthropic/ClienteAnthropicTest.php`, `tests/Feature/Services/Viajes/ConteoDocumentoLlamadasIaTest.php`. Con base de datos (CI): `tests/Feature/Api/Viajes/ConteoDocumentoApiTest.php`.
