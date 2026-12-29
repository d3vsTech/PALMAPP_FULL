# Entrega al front — Reconteo del viaje desde la foto de la planilla de campo (2026-12-28)

> Para el equipo de front. El backend ya tiene el flujo completo: se sube la foto de la planilla llena, la IA la lee y propone la cosecha de cada renglón, el operador revisa y acepta, y con eso quedan creados los detalles del viaje. Esta guía dice qué pantallas hacen falta y en qué orden llamar. El contrato campo por campo está en [API_VIAJES_CONTEO_DOCUMENTO.md](API_VIAJES_CONTEO_DOCUMENTO.md); la descarga de la planilla en blanco, en [ENTREGA_FRONT_FORMATO_CONTEO.md](ENTREGA_FRONT_FORMATO_CONTEO.md).

---

## 1. Qué cambia para el usuario

Hoy, con el viaje creado, el operador entra a "Conteo cosecha" y por cada cosecha elige la planilla, elige la cosecha y digita los gajos. Con este flujo sube una foto y revisa una tabla ya llena.

**"Conteo cosecha" sigue igual y sigue siendo la alternativa.** Esto es un atajo, no un reemplazo: si la foto sale mal o el operador prefiere digitar, lo hace como hoy.

Todo ocurre con el viaje en estado `CREADO`. Permisos: `viajes.crear` para subir, revisar, aceptar, volver a emparejar y descartar; `viajes.ver` para consultar y ver la foto.

## 2. El recorrido

| Paso | Pantalla | Llamada |
|---|---|---|
| 1 | Botón **"Leer planilla con foto"** en "Conteo cosecha" | — |
| 2 | Elegir de 1 a 5 fotos o PDF y subir | `POST viajes/{viaje}/conteo-documento` (`multipart`, campo `documentos[]`) → `202` con `documento_id` |
| 3 | "Leyendo la planilla…" | `GET viajes/{viaje}/conteo-documento/{id}` cada 2 o 3 s mientras `estado` sea `PENDIENTE` o `PROCESANDO` |
| 4 | **Revisión**: la foto a un lado, la tabla al otro | La `propuesta` de esa misma respuesta; la foto con `archivos[].url` |
| 5 | El operador cambia una cosecha o unos gajos | `POST …/{id}/revisar` con lo que lleva → propuesta recalculada |
| 6 | **Aceptar** | `POST …/{id}/confirmar` → `200` con el viaje y sus detalles |

Al abrir un viaje conviene llamar `GET viajes/{viaje}/conteo-documento`: si ya hay una lectura `COMPLETADO` o `REVISION_MANUAL` sin aceptar, se ofrece continuar la revisión en vez de subir otra foto.

## 3. Subir

- `documentos[]`: PDF, JPG o PNG, hasta 10 MB cada uno, máximo 5. Validar tipo y peso antes de enviar.
- Si la respuesta es `200` con `duplicado: true`, esa foto ya se había subido a este viaje: ir directo a la revisión con el `documento_id` devuelto, sin esperar.
- Errores que conviene mostrar con su `message`: `VIAJE_NO_EDITABLE` (409), `LIMITE_LECTURAS_VIAJE` (429), `ANTHROPIC_SIN_CONFIGURAR` (503).

## 4. Mientras lee

La lectura tarda normalmente menos de un minuto. Según el `estado` al terminar:

| `estado` | Qué mostrar |
|---|---|
| `COMPLETADO` | La revisión. |
| `REVISION_MANUAL` | La revisión, con un aviso arriba con `error_mensaje` (la foto pudo salir cortada o sin renglones legibles). Lo que se leyó se muestra igual. |
| `FALLIDO` | `error_mensaje` y dos salidas: subir otra foto o digitar en "Conteo cosecha". |

## 5. La pantalla de revisión

Es la pieza central. La foto y la tabla tienen que verse **a la vez**: el operador compara cada renglón con el papel.

**La foto.** `archivos[].url` se pide con el token y se muestra como imagen (o PDF). Con varias hojas, una pestaña por hoja; cada renglón de la tabla dice de qué hoja es. Conviene permitir zoom.

**La tabla.** Un renglón por cada fila de `propuesta.filas`, en orden de `hoja` y `n`. Vienen los 10 de cada hoja.

| Columna | De dónde sale |
|---|---|
| N° | `n` |
| Lo escrito | `leido.fecha`, `leido.lote`, `leido.sublote`, `leido.colaboradores` |
| Cosecha | `cosecha` (lote, sublote, fecha, colaboradores). Editable: un selector. |
| Gajos | `gajos_en_viaje`. Editable. Al lado, `cosecha.gajos_reportados` como referencia. |
| Peso (kg) | `peso`. Editable y **opcional**: el mismo campo "Peso en kg (opcional)" de "Conteo cosecha". Viene lleno si la planilla lo traía. |
| Estado | Según `emparejamiento` y las `alertas` (abajo). |
| Incluir | Casilla. Desmarcarla saca el renglón. |

**Cómo pintar cada renglón, según `emparejamiento`:**

| Valor | Aspecto | Qué puede hacer el operador |
|---|---|---|
| `EXACTA` sin alertas | Normal, con un visto. Es el caso que no pide nada. | Nada, o corregir. |
| `EXACTA` con alertas | Normal, con las alertas debajo. | Confirmarlas o corregir. |
| `IA` | **Resaltado**, con una etiqueta "Propuesta por IA" y `motivo_ia` visible. | Confirmar la alerta `EMPAREJADO_POR_IA`, o elegir otra cosecha. |
| `DIFIEREN` | Resaltado en rojo, sin cosecha. Mostrar las dos de `candidatas` como opciones. | Elegir una. |
| `AMBIGUA` | Igual: las opciones de `candidatas`. | Elegir una. |
| `NO_ENCONTRADA` | En rojo, sin cosecha. Ofrecer `sugerencias` y un buscador. | Elegir una o sacar el renglón. |
| `MANUAL` | Normal, con una etiqueta "Elegida a mano". | — |
| `NO_APLICA` | Atenuado (vacío o tachado). | Dejarlo, o incluirlo dándole cosecha y gajos. |

El renglón `IA` debe distinguirse a simple vista del `EXACTA`. Esa diferencia es la que evita que el operador acepte sin mirar una cosecha que el sistema dedujo.

**El selector de cosecha.** Cuando el operador quiere otra cosecha, las opciones salen, en este orden, de `candidatas`, de `sugerencias` y de los selects que ya existen para "Conteo cosecha" (`GET viajes/operaciones-disponibles` y `GET viajes/operaciones/{id}/cosechas`).

**Las alertas.** Cada una trae `severidad` y `mensaje` listo para mostrar.

| `severidad` | Cómo se ve | Qué exige |
|---|---|---|
| `BLOQUEA` | Rojo. | Corregir el dato, elegir otra cosecha o sacar el renglón. No hay casilla para aceptarla. |
| `REQUIERE_CONFIRMACION` | Ámbar, **con una casilla "Revisado"** por alerta. | Marcarla. Su `llave` va en `alertas_aceptadas` al aceptar. |
| `INFORMATIVA` | Gris. | Nada. |

Hay alertas en tres lugares: por renglón (`filas[].alertas`), de la hoja (`controles.alertas`, van al pie junto al total) y del viaje (`viaje.alertas`, van arriba). Las tres cuentan.

**Al pie.** Por cada hoja de `controles.hojas`: "Total escrito: `total_leido` · Suma de los renglones: `total_calculado`". Si no coinciden viene `TOTAL_NO_COINCIDE`, que es la señal de que algún número se leyó mal.

**El peso.** Es opcional, igual que hoy en "Conteo cosecha". La mayoría de las planillas no lo traen: el campo sale vacío y no hay nada que hacer; la cosecha recibe su peso del tiquete de la extractora al finalizar el viaje. Si el renglón sí lo trae, el campo sale lleno y llega la alerta `PESO_POR_CONFIRMAR`, que **requiere confirmación**: un peso digitado reemplaza al que se calcula con la báscula, así que el operador lo verifica contra la foto y marca "Revisado", o borra el campo para no guardarlo. Si lo escrito no se pudo leer llega `PESO_ILEGIBLE`, solo informativa, y el campo sale vacío.

## 6. Recalcular mientras el operador corrige — `revisar`

Las alertas dependen de lo que el operador elija: al cambiar una cosecha desaparecen unas y pueden aparecer otras. El front **no las calcula**: le pregunta al backend.

Cada vez que cambie una cosecha, unos gajos o la casilla "Incluir" (con una pequeña espera para no llamar en cada tecla), enviar lo que hay en pantalla:

```json
{ "detalles": [
    { "hoja": 1, "n": 1, "cosecha_id": null, "gajos_en_viaje": null },
    { "hoja": 1, "n": 2, "cosecha_id": 518,  "gajos_en_viaje": 84 }
] }
```

- Van **solo los renglones marcados para incluir**. El que no va queda excluido.
- En `cosecha_id` y `gajos_en_viaje`, `null` significa "no lo he cambiado": se conserva la cosecha propuesta o los gajos leídos.
- **`peso` va siempre, con lo que muestra el campo:** el número, o `null` si está vacío. Si se omite la llave, el backend asume el peso leído; por eso un campo que el operador borró hay que enviarlo como `"peso": null`.
- La respuesta trae la `propuesta` completa: repintar la tabla con ella.
- Las casillas "Revisado" se conservan por `llave`. Si una alerta desaparece y vuelve, su casilla vuelve desmarcada.

No escribe nada y no gasta en IA: se puede llamar las veces que haga falta.

## 7. Aceptar — `confirmar`

El botón **"Aceptar y guardar"** se habilita cuando:

- `resumen.se_puede_confirmar` es `true` (hay renglones y nada bloquea), y
- todas las alertas `REQUIERE_CONFIRMACION` visibles tienen marcada su casilla.

Junto al botón, la opción **"Aprobar el reconteo"** (`aprobar_reconteo`): marcada, el viaje pasa a validación si no le quedan detalles por aprobar; sin marcar, queda en `CREADO` y se puede seguir ajustando en "Conteo cosecha".

```json
{
  "detalles": [
    { "hoja": 1, "n": 1, "cosecha_id": 512, "gajos_en_viaje": 126, "peso": null },
    { "hoja": 1, "n": 2, "cosecha_id": 518, "gajos_en_viaje": 84,  "peso": null }
  ],
  "alertas_aceptadas": ["EMPAREJADO_POR_IA:1:1", "TOTAL_NO_COINCIDE:1:0"],
  "aprobar_reconteo": true
}
```

Aquí `cosecha_id` y `gajos_en_viaje` van siempre con valor: los de la última `propuesta`. `peso` va con lo que muestra el campo, o `null`.

**Con `200`:** mostrar `message`, las `advertencias` si vienen, y llevar al detalle del viaje con `data.viaje`. Si `auto_en_validacion` es `true` el viaje ya está en `EN_VALIDACION`.

**Con `422 ALERTAS_SIN_ATENDER`:** no se guardó nada. Pasa cuando algo cambió entre la última revisión y el clic (otro viaje tomó una cosecha, por ejemplo). La respuesta trae `propuesta` recalculada, `bloquean[]` y `por_confirmar[]`: repintar la tabla con esa propuesta y mostrar `message`.

**Con `409`:** mostrar `message`. `DOCUMENTO_YA_CONFIRMADO` significa que ya se había aceptado (doble clic u otro operador): llevar al viaje. `VIAJE_NO_EDITABLE`, que el viaje ya salió de `CREADO`.

El botón debe deshabilitarse al primer clic.

## 8. Otras acciones

- **"Volver a emparejar"** (`POST …/reemparejar`): para cuando, con la revisión abierta, se aprueba una planilla que estaba en borrador o se corrige un lote. Responde `202` y hay que volver a consultar como en el paso 3. Mostrarlo solo si `propuesta.emparejamiento_ia.puede_reemparejar` es `true`. Una alerta `OPERACION_NO_APROBADA` se quita sola al aprobar la planilla; para eso basta volver a consultar, sin reemparejar.
- **"Descartar"** (`POST …/descartar`): cierra la lectura sin tocar el viaje. Pedir confirmación.
- **"Digitar a mano"**: siempre visible; lleva a "Conteo cosecha".

## 9. Para probar

1. Crear un viaje y dejarlo en `CREADO`. Debe haber cosechas de planillas aprobadas, con fecha igual o anterior a la del viaje y gajos sin despachar.
2. Descargar la planilla en blanco, llenar dos o tres renglones a mano con esas cosechas y tomarle una foto.
3. Subirla y seguir el recorrido.

Casos que conviene ver: un renglón con el lote mal escrito (debería salir `IA` o `NO_ENCONTRADA`), uno con los gajos ilegibles (`GAJOS_ILEGIBLES`), el total al pie distinto de la suma (`TOTAL_NO_COINCIDE`) y una cosecha de una planilla en borrador (`OPERACION_NO_APROBADA`).
