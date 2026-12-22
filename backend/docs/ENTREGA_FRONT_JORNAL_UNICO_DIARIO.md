# Entrega al front — Jornal único por día en la liquidación de nómina (2026-11-28)

> Para el equipo de front. **Backend implementado el 2026-11-28** (pendiente de desplegar y migrar); la regla nace **apagada** en cada empresa hasta que se fije su fecha (§3.4). Contratos: [API_NOMINA.md §5.1, §5.2, §9.2, §14](API_NOMINA.md) · plan: [PLAN_JORNAL_UNICO_DIARIO.md](PLAN_JORNAL_UNICO_DIARIO.md). Regla nueva: cuando un colaborador **PRODUCCION** (variable) tiene **varias labores de `tipo_pago = JORNAL_FIJO` el mismo día** (de palma o de finca), la nómina paga **una sola: la de mayor valor**. Las demás quedan registradas pero pagan `0` ("absorbidas"). Las labores `POR_PALMA` y la cosecha se siguen sumando todas. Nada cambia en cómo se **registran** los jornales en la planilla.

> **Actualización 2026-12-21** — [ENTREGA_FRONT_COSECHA_JORNAL_FIJO.md](ENTREGA_FRONT_COSECHA_JORNAL_FIJO.md) cambia tres puntos de esta entrega: (1) la regla **sí aplica** a operarios de contratista (el acta deja de ser "sin cambio"); (2) la cosecha **por jornal** entra a la regla (la cosecha por kilo se sigue sumando aparte); (3) `absorbido_por` trae `jornal_id` **o** `cosecha_cuadrilla_id`, uno de los dos en `null`.

---

## 1. Qué va a notar el usuario

Un colaborador el 3 de diciembre:

| Labor | Tipo de pago | Registrado en planilla | Paga en nómina |
|---|---|---|---|
| Sanidad — control de plagas | Jornal | 60.000 | **0** — absorbido |
| Arreglo de cercas (finca) | Jornal | 70.000 | **70.000** — el mayor del día |
| Oficios varios (finca) | Jornal | 50.000 | **0** — absorbido |
| Plateo, 90 palmas | Por palma | 45.000 | 45.000 |
| **Total del día** | | **225.000** | **115.000** |

- En la **planilla** se siguen viendo los 225.000 (lo registrado).
- En la **nómina** (listado, editor de liquidación, resumen de trabajo, desprendible) el total de jornales es 115.000.

La regla se activa **por empresa y desde una fecha** (`jornal_unico_diario_desde`). Los días anteriores se liquidan como siempre, y con la regla apagada ningún número cambia: todos los campos nuevos llegan igual, con `absorbido: false` y valores en cero.

## 2. Resumen de cambios por pantalla

| Pantalla | Endpoint | Qué hacer | Tipo |
|---|---|---|---|
| Editor de liquidación | `GET /nomina-empleado/{id}/preview` | Mostrar el aviso y el detalle de jornales absorbidos (§3.1) | Aditivo |
| Resumen de trabajo (VARIABLE) | `GET /nomina-empleado/{id}/resumen-trabajo` | Pintar filas absorbidas; **revisar cualquier suma local** (§3.2) | ⚠ Cambio de significado |
| Desprendible en pantalla | `GET /nomina-empleado/{id}/desprendible` | Mismo contrato en `resumen_trabajo` (§3.3) | ⚠ Igual que el anterior |
| Listado de nóminas | `GET /nominas` | Nada. Los montos proyectados bajan solos. | Sin cambio |
| Configuración → Nómina | configuración de nómina | Campo de fecha para activar la regla (§3.4) | Aditivo |
| Wizard de planilla / detalle de operación | `GET /operaciones/{id}`, jornales | Campo `tipo_pago`; aviso opcional (§4) | Aditivo / opcional |
| Listado de planillas | `GET /operaciones` | Rótulo opcional (§5) | Opcional |
| Acta de contratista (terceros) | `nominas/{id}/terceros/*` | Nada: la regla **no aplica** a operarios de tercero. | Sin cambio |

## 3. Cambios en la API

### 3.1 `GET /nomina-empleado/{id}/preview`

`total_jornales`, `total_devengado` y todo lo que depende de ellos **ya vienen con la regla aplicada**. El front no resta nada.

Bloque nuevo al nivel de `data`, siempre presente para colaboradores PRODUCCION (`null` para FIJO y operarios):

```json
"jornal_unico_diario": {
  "aplica": true,
  "vigente_desde": "2026-12-01",
  "dias_afectados": 1,
  "jornales_absorbidos": 2,
  "valor_registrado": 225000,
  "valor_pagado": 115000,
  "valor_absorbido": 110000,
  "detalle": [
    {
      "fecha": "2026-12-03",
      "paga":       { "jornal_id": 9012, "labor": "Arreglo de cercas", "descripcion": null, "categoria": "FINCA", "valor": 70000 },
      "absorbidos": [
        { "jornal_id": 9011, "labor": "Sanidad", "descripcion": "Control de plagas", "categoria": "PALMA", "valor": 60000 },
        { "jornal_id": 9013, "labor": "Oficios varios", "descripcion": null, "categoria": "FINCA", "valor": 50000 }
      ]
    }
  ]
}
```

| Campo | Significado |
|---|---|
| `aplica` | `true` si la regla está vigente para algún día del período. Con `false`, el resto viene en cero y `detalle: []`. |
| `vigente_desde` | Fecha desde la que rige en esta empresa. `null` = apagada. |
| `dias_afectados` | Días con al menos un jornal absorbido. |
| `jornales_absorbidos` | Cuántos jornales no pagan. |
| `valor_registrado` | Σ de **todos** los jornales del período tal como están en planilla. |
| `valor_pagado` | Igual a `total_jornales`. |
| `valor_absorbido` | `valor_registrado − valor_pagado`. |
| `detalle[]` | Solo los días afectados. `paga` es el jornal de mayor valor; `absorbidos[]` los que quedaron en 0. `valor` es siempre el registrado. |

Advertencia nueva en `advertencias[]`, misma forma que las demás (clave `code`, texto en `mensaje`), **no bloquea** liquidar:

```json
{
  "code": "JORNALES_MISMO_DIA_UNIFICADOS",
  "mensaje": "En 1 día el colaborador tiene varias labores de jornal. Se paga solo la de mayor valor por día: $110.000 registrados no se suman.",
  "fechas": ["2026-12-03"]
}
```

**Sugerencia de UI:** bajo la línea "Jornales" del devengado, un texto secundario "Incluye 2 jornales del mismo día que no suman (−$110.000)" que abre un desplegable con `detalle[]`. Solo cuando `jornales_absorbidos > 0`.

### 3.2 `GET /nomina-empleado/{id}/resumen-trabajo` ⚠

Aplica a las secciones `plateo`, `poda`, `fertilizacion`, `sanidad`, `otros` y `finca`. **`cosecha` no cambia.**

Campos nuevos en cada fila de `filas[]`:

| Campo | Tipo | Significado |
|---|---|---|
| `jornal_id` | int | Id del jornal (para cruzar con `preview.jornal_unico_diario.detalle`). |
| `tipo_pago` | `"POR_PALMA"` \| `"JORNAL_FIJO"` | Con qué modalidad se registró. Ahora es un dato guardado. |
| `jornal_registrado` | number | El valor de la planilla. |
| `jornal` | number | **Lo que paga la nómina.** `0` si `absorbido`. |
| `absorbido` | bool | El jornal no paga porque otro jornal del mismo día vale más. |
| `absorbido_por` | objeto \| null | `{ "jornal_id": 9012, "labor": "Arreglo de cercas", "valor": 70000 }` cuando `absorbido`. |

Por sección: `subtotal_jornal` es **lo pagado**; nuevo `subtotal_registrado`. Al nivel raíz, el mismo bloque `jornal_unico_diario` del preview (sin `detalle`).

```json
"finca": {
  "filas": [
    { "jornal_id": 9012, "fecha": "03/12/2026", "labor": "Arreglo de cercas", "lugar": "Lindero norte",
      "tipo_pago": "JORNAL_FIJO", "jornal_registrado": 70000, "jornal": 70000,
      "absorbido": false, "absorbido_por": null },
    { "jornal_id": 9013, "fecha": "03/12/2026", "labor": "Oficios varios", "lugar": null,
      "tipo_pago": "JORNAL_FIJO", "jornal_registrado": 50000, "jornal": 0,
      "absorbido": true, "absorbido_por": { "jornal_id": 9012, "labor": "Arreglo de cercas", "valor": 70000 } }
  ],
  "subtotal_jornal": 70000,
  "subtotal_registrado": 120000
},
"total_general": 115000,
"jornal_unico_diario": { "aplica": true, "vigente_desde": "2026-12-01", "dias_afectados": 1,
                         "jornales_absorbidos": 2, "valor_registrado": 225000,
                         "valor_pagado": 115000, "valor_absorbido": 110000 }
```

**Lo que el front debe revisar:**

1. **`jornal` cambió de significado**: antes era siempre el valor registrado; ahora es lo pagado y puede ser `0` en una fila con trabajo real. Si en algún sitio se oculta la fila cuando `jornal === 0`, hay que dejar de hacerlo.
2. **No sumar en el cliente.** Usar `subtotal_jornal` y `total_general` del back. Si hoy se suma `filas[].jornal`, el resultado sigue siendo correcto; si se suma otro campo (`total_palmas`, etc.), no.
3. **`es_por_palma`** (filas de plateo/poda/sanidad/otros) se conserva, pero ahora sale de `tipo_pago` y no de "tiene palmas". Un jornal de pago por jornal que registró palmas como dato agronómico llegará con `es_por_palma: false`, `palmas: 80`, `precio_palma: null`, `total_palmas: null`. Mostrar las palmas como informativas, sin precio.
4. **Fila absorbida**: valor registrado tachado, `$ 0` en la columna de pago y un chip "Mismo día" con tooltip "Paga el jornal de mayor valor del día: Arreglo de cercas ($70.000)".
5. Si `subtotal_registrado !== subtotal_jornal`, mostrar ambos en el pie de la sección ("Registrado $120.000 · Paga $70.000").

Se mantiene: `total_general` = `total_jornales + total_cosecha` de la liquidación.

### 3.3 Desprendible — `GET /nomina-empleado/{id}/desprendible`

`data.resumen_trabajo` trae exactamente el contrato de §3.2. Si el desprendible en pantalla reutiliza el componente del resumen de trabajo, no hay trabajo adicional. El PDF y el enlace de WhatsApp los arma el back con el mismo criterio (fila absorbida visible, en `$ 0`, con su nota).

Las nóminas **cerradas antes de la fecha de vigencia** se ven igual que hoy: ninguna fila sale absorbida.

### 3.4 Configuración → Nómina

Campo nuevo en el `GET`/`PUT` de la configuración de nómina (misma pantalla y permiso `configuracion.editar` de API_NOMINA §14):

| Campo | Tipo | Significado |
|---|---|---|
| `jornal_unico_diario_desde` | `"YYYY-MM-DD"` \| `null` | Fecha desde la que rige la regla. `null` = apagada. |

UI sugerida: interruptor "Pagar un solo jornal por día (el de mayor valor)" + selector de fecha "Aplica desde". Texto de ayuda: "Si un colaborador de producción registra varias labores de jornal el mismo día, la nómina paga solo la de mayor valor. No afecta labores por palma, cosecha ni nóminas ya cerradas." El campo viaja en `GET/PUT /configuracion/nomina` junto a los demás. Ojo: si la fecha cae dentro de una nómina abierta con colaboradores **ya liquidados**, esas filas conservan su total anterior hasta que se re-liquiden; el back no avisa, conviene decirlo en el texto de ayuda.

### 3.5 Jornales (planilla)

Cada jornal en `GET /operaciones/{id}` y en las respuestas de `POST/PUT` de `jornales` y `jornal-grupos` trae un campo nuevo:

| Campo | Significado |
|---|---|
| `tipo_pago` | `"POR_PALMA"` \| `"JORNAL_FIJO"` guardado en el jornal al registrarlo. |

`tipo_pago_efectivo` sigue llegando con el mismo valor; no hay que migrar nada. **El front no envía `tipo_pago`**: lo resuelve el back, como `categoria` y `tipo`.

## 4. Aviso en el wizard de planilla (opcional, recomendado)

Sin cambios de back. Al registrar un jornal, si el mismo colaborador **propio de producción** ya tiene en esa planilla otro jornal con `tipo_pago_efectivo === "JORNAL_FIJO"` y el nuevo también lo es, mostrar un aviso no bloqueante:

> "Este colaborador ya tiene una labor de jornal hoy. En la nómina se pagará solo la de mayor valor."

Condiciones para mostrarlo:

- colaborador con `empleado_id` (no operario de tercero) y `modalidad_pago === "PRODUCCION"`;
- la configuración trae `jornal_unico_diario_desde` no nulo y la fecha de la planilla es igual o posterior;
- ambos jornales son `JORNAL_FIJO` (palma o finca, da igual la labor).

No impedir guardar: registrar varias labores el mismo día es válido y es el dato de campo.

## 5. Listado de planillas (opcional)

`total_jornales` / `total_general` de `GET /operaciones` siguen siendo **lo registrado** en la planilla. Con la regla activa pueden ser mayores que lo que la nómina paga. Si la columna se llama "Total a pagar" o similar, conviene rotularla "Total registrado".

## 6. Lo que NO cambia

- Cómo se crean, editan y validan jornales y grupos de jornales (mismos payloads).
- `valor_total` de cada jornal: sigue siendo el valor de la labor, nunca se pone en 0 por esta regla.
- Colaboradores FIJO (sus jornales ya valían 0) y operarios de tercero.
- Cosecha: registro, validación y pago.
- Días trabajados: un día con tres labores ya contaba como un día.
- Nóminas cerradas.

## 7. Casos de prueba para QA

| Caso | Resultado esperado |
|---|---|
| Un jornal `JORNAL_FIJO` en el día | Paga completo; sin aviso; `absorbido: false`. |
| Dos `JORNAL_FIJO` el mismo día (60.000 y 70.000) | Paga 70.000; la de 60.000 sale absorbida apuntando a la otra. |
| Dos `JORNAL_FIJO` de igual valor | Paga una sola; la otra absorbida. |
| `JORNAL_FIJO` + `POR_PALMA` el mismo día | Se suman las dos. |
| Dos `POR_PALMA` el mismo día | Se suman las dos. |
| `JORNAL_FIJO` + cosecha el mismo día | Se pagan las dos. |
| Dos `JORNAL_FIJO` en días distintos | Paga las dos. |
| Planilla anterior a `jornal_unico_diario_desde` | Suma como siempre; nada absorbido. |
| Regla apagada (`null`) | Todo igual que hoy; `jornal_unico_diario.aplica: false`. |
| Colaborador FIJO | `jornal_unico_diario: null` en el preview. |
| Operario de tercero | Acta sin cambios. |
| Cuadre | `resumen-trabajo.total_general` = `preview.total_jornales + preview.total_cosecha`; `preview.jornal_unico_diario.valor_pagado` = `preview.total_jornales`. |

## 8. Decisiones de negocio

Confirmado el 2026-11-28: el tope es **un jornal por día entre palma y finca juntas** (no uno por categoría). Asumido sin objeción, y si cambia este contrato se ajusta (plan §3): la regla **no** aplica a operarios de tercero y la cosecha del mismo día se paga aparte.
