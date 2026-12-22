# Plan — Cosecha pagada por jornal en la nómina y en el acta del contratista

> **Estado (2026-12-21):** implementado el mismo día, **sin commit, sin migrar, sin desplegar**. Unit sin BD en verde (§8); todo lo que toca la base está sin verificar (§9). Decisiones del usuario en §2. Entrega para el front: [ENTREGA_FRONT_COSECHA_JORNAL_FIJO.md](ENTREGA_FRONT_COSECHA_JORNAL_FIJO.md). Complementa [PLAN_JORNAL_UNICO_DIARIO.md](PLAN_JORNAL_UNICO_DIARIO.md) y cambia dos de sus decisiones (D1 y D3).

---

## 0. Qué se quiere

Hay fincas que pagan la cosecha por jornal, y fincas que pagan todo por jornal. En esas fincas:

- el cosechero cobra su jornal del día, no los kilos;
- si cosecha en varios lotes el mismo día cobra **un** jornal, no uno por tarjeta;
- si además hizo otra labor por jornal ese día, cobra **uno solo**: el de mayor valor.

**No se quiere** tocar la cosecha por kilo, que funciona bien.

## 1. Qué hacía el sistema

La pantalla de Configuración deja pasar la labor COSECHA a `JORNAL_FIJO`, pero solo la planilla lo respetaba:

| Sitio | Qué hacía con COSECHA en `JORNAL_FIJO` |
|---|---|
| Planilla (`CosechaCalculationService`) | Guardaba la tarifa como `registro_cosecha.valor_total` y la **dividía** entre la cuadrilla (60.000 entre 3 = 20.000). |
| Nómina (`DevengadoProduccionService::sumarCosecha`) | La ignoraba: siempre `gajos/N × promedio × precio por kg`. Sin precio del lote pagaba **$0** sin avisar. |
| Acta del contratista (`sumarCosechaOperario`) | Igual que la nómina. |
| Jornal único por día | Excluía la cosecha a propósito (D3 del plan anterior). |
| Cuadrilla mixta | Toda la tarjeta tomaba la modalidad del primer contratista de la cuadrilla. |

Ya estaba anotado como divergencia en [FLUJO_COSECHA_NOMINA.md §8.3](FLUJO_COSECHA_NOMINA.md). En PROD (2026-12-21) las fincas 3 y 6 tienen COSECHA en `JORNAL_FIJO`, sin tarifa y con 0 cosechas aprobadas; ningún contratista tiene la cosecha pactada aparte. No hay dinero mal pagado que corregir.

## 2. Decisiones (usuario, 2026-12-21)

| # | Pregunta | Decisión |
|---|---|---|
| C1 | ¿Cuánto recibe cada cosechero de una cuadrilla por jornal? | **La tarifa completa**, no repartida. Tarifa 60.000 y cuadrilla de 3 = 60.000 cada uno. |
| C2 | ¿A los operarios de contratista les aplica "un solo jornal al día"? | **Sí, igual que a los colaboradores**, también entre labores distintas. Cambia D1 del plan del jornal único. |
| C3 | ¿"Validar cosecha" es obligatorio en una nómina con cosecha por jornal? | **Solo si la nómina tiene alguna cosecha pagada por kilo**, mirando cada cosecha, no la configuración de hoy de la finca. |
| C4 | Cosecha por jornal + otra labor por jornal el mismo día | Un solo jornal, el mayor. Cambia D3 del plan del jornal único (solo para la cosecha **por jornal**; por kilo se sigue pagando aparte). |

Decisiones de diseño tomadas al implementar, sin consulta (cambiarlas es barato):

- **D-a. El snapshot va por miembro, no por tarjeta** (`cosecha_cuadrilla.tipo_pago`). Una cuadrilla puede mezclar colaboradores propios y operarios de un contratista con otra modalidad.
- **D-b. Varias tarjetas de cosecha por jornal el mismo día pagan una SIEMPRE**, aunque la finca no tenga activo el jornal único. Es un modo de pago nuevo: no hay nóminas anteriores que proteger, y pagar un jornal por lote nunca es correcto.
- **D-c. Los contratistas tienen su propia fecha de vigencia** (`jornal_unico_diario_terceros_desde`). Sin ella, C2 habría cambiado el desglose de actas ya liquidadas en las fincas con la regla activa.
- **D-d. Colaborador de salario fijo en una cosecha por jornal = 0**, igual que en los demás jornales.

## 3. La regla

Para una persona (colaborador u operario) y una fecha de planilla aprobada:

```
CJ = cuadrillas de cosecha del día con tipo_pago = JORNAL_FIJO   (valor = tarifa guardada)
JF = jornales del día con tipo_pago = JORNAL_FIJO
PP = jornales del día con tipo_pago = POR_PALMA
CK = cuadrillas de cosecha por kilo                              (gajos/N × promedio × precio)

jornal_cosecha = MAX valor(CJ)                                   ← siempre
día vigente:    pago = Σ PP + Σ CK + MAX( MAX valor(JF), jornal_cosecha )
día no vigente: pago = Σ PP + Σ CK + Σ valor(JF) + jornal_cosecha
```

- "Vigente" = fecha ≥ `jornal_unico_diario_desde` (colaboradores) o `jornal_unico_diario_terceros_desde` (operarios).
- Empates: el de menor id; entre un jornal y una cosecha con el mismo valor paga el jornal. No cambia el dinero.
- Lo pagado se reporta en el total de su origen: si paga la cosecha entra en `total_cosecha`; si paga un jornal, en `total_jornales`.
- Es una regla por día: partir el rango en días no cambia el total (de eso depende `devengadoDelDia`).

Ejemplo (finca todo por jornal, regla vigente, un trabajador, un día):

| Registro | Valor registrado | Antes pagaba | Ahora paga |
|---|---|---|---|
| Cosecha lote A, cuadrilla de 3, tarifa 70.000 | 70.000 | 0 | **70.000** |
| Cosecha lote B, tarifa 70.000 | 70.000 | 0 | 0 (mismo día) |
| Plateo por jornal | 60.000 | 60.000 | 0 (absorbido por la cosecha) |
| **Total del día** | **200.000** | **60.000** | **70.000** |

## 4. Modelo de datos

Migración `2026_12_21_000001_add_cosecha_jornal_fijo_a_nomina.php`. Aditiva.

| Columna | Tipo | Notas |
|---|---|---|
| `cosecha_cuadrilla.tipo_pago` | varchar(20), NULL, CHECK | `POR_PALMA` \| `JORNAL_FIJO`. **NULL = por kilo.** Lo anterior queda en NULL: ninguna cosecha ya liquidada cambia. Con `JORNAL_FIJO`, `valor_calculado` es la tarifa completa del miembro y es lo que paga la nómina. |
| `nomina_cosecha_ref.tipo_pago` | varchar(20), NULL | Copia al cerrar. |
| `nomina_cosecha_ref.valor_pagado` | decimal(12,2), NULL | Lo que pagó la nómina. En jornal, `valor_snapshot` pasa a ser lo **registrado**; por kilo son iguales. |
| `nomina_cosecha_ref.absorbido_por_cosecha_cuadrilla_id` / `absorbido_por_jornal_id` | FK, NULL | Quién pagó el día. |
| `nomina_jornal_ref.absorbido_por_cosecha_cuadrilla_id` | FK, NULL | Un jornal puede quedar absorbido por una cosecha por jornal. |
| `tenant_config.jornal_unico_diario_terceros_desde` | date, NULL | Vigencia para operarios. Backfill: en fincas con la regla activa = la mayor entre hoy (Bogotá) y `jornal_unico_diario_desde`; el resto NULL. |

`registro_cosecha.valor_total` con miembros por jornal = Σ tarifas de esos miembros (+ la parte por kilo de los demás). Con toda la cuadrilla por kilo no cambia.

## 5. Cambios por sitio

| Sitio | Cambio |
|---|---|
| `CosechaCalculationService` | `repartirCuadrilla()`: modalidad y valor por miembro. `calcular()` devuelve además `tipo_pago` (el de la tarjeta). |
| `RegistroCosechaController` (store, update, bulk) | Guardan `tipo_pago` y el valor por miembro. Al editar, si la tarjeta tiene o tuvo miembros por jornal, se rehace fila por fila. |
| `ViajeController` (reconteo con peso) | El recálculo por kilo ya no pisa la tarifa de un miembro por jornal. |
| Importación de operaciones | `por_persona[].tipo_pago`; una tarjeta solo por jornal no exige precio ni promedio para ser liquidable. |
| `JornalUnicoDiarioService` | `resolverConCosecha()` (pura), lecturas para colaborador y operario, vigencia de contratistas, `resumen()` con bloque `cosecha`. `resolver()` se conserva. |
| `DevengadoProduccionService::sumarCosecha` | Las cuadrillas por jornal salen del cálculo por kilo y pagan vía la regla. Nuevo `cosechasSinValor()` para el aviso del preview. |
| `NominaCalculationService` | `sumarJornalesOperario` y `sumarCosechaOperario` con la regla; preview del colaborador con `cosecha` y `COSECHA_SIN_VALOR`; preview del operario con `jornal_unico_diario`. |
| `ResumenListadoNominasService` | La réplica en SQL incluye la cosecha por jornal. |
| `AgrupadorJornalesService` + blade del desprendible | Filas de cosecha por jornal con lo registrado, lo pagado y quién absorbió. |
| `CerrarNominaService` | Snapshots con lo pagado; `requiereValidacionCosecha()` solo cuenta cuadrillas por kilo. |
| `LiquidarTerceroService` | Desglose del acta con lo pagado; `tipo_pago` de los jornales sale del snapshot. |
| `NominaPlanillaDiariaController` | La fila de una cosecha por jornal vale su tarifa registrada. |
| Configuración de nómina / alta de tenant | Campo `jornal_unico_diario_terceros_desde`. |

### 5.1 Qué NO cambia

- **Cosecha por kilo**: fórmula, promedios, precios, reconteo, viajes y Validar cosecha. El camino por kilo quedó línea por línea igual; el jornal entra como una bifurcación al inicio que solo se activa con `tipo_pago = JORNAL_FIJO`.
- Cosecha por kilo + una labor por jornal el mismo día: se pagan las dos.
- `Validar cosecha` (pantalla y bundle): sigue mostrando todas las cosechas; solo cambia cuándo es obligatorio.
- Insights y el `total_cosechas` del listado de planillas: siguen con lo registrado.

## 6. Invariantes

1. Finca por kilo (ninguna cuadrilla en `JORNAL_FIJO`): todos los totales dan exactamente lo de antes.
2. `preview.total_cosecha` = cosecha por kilo + `jornal_unico_diario.cosecha.valor_pagado`.
3. `preview.total_jornales` = `jornal_unico_diario.valor_pagado` (sin cambio).
4. `resumen_trabajo.total_general` = `total_jornales + total_cosecha`.
5. Listado de nóminas (fila PENDIENTE) = preview de esa fila.
6. Tras el cierre: `Σ nomina_cosecha_ref.valor_pagado` = `nomina_empleado.total_cosecha` y `Σ nomina_jornal_ref.valor_pagado` = `total_jornales`.
7. Acta: `Σ detalle.cosecha[].total + Σ detalle.jornales[].total` = subtotal del operario.
8. `jornal_unico_diario_terceros_desde = NULL` y sin cosecha por jornal: el acta da lo de antes.

## 7. Efectos a tener presentes

- **Contratistas (C2)**: desde su fecha, un operario con dos labores por jornal el mismo día cobra una. En las fincas con la regla ya activa la fecha queda en el día de la migración; las actas ya liquidadas de nóminas abiertas que alcancen ese día conservan el total viejo hasta que se reliquiden (`POST /nominas/{n}/terceros/{t}/liquidar` recalcula siempre).
- **Fincas 3 y 6**: tienen la cosecha por jornal **sin tarifa**. Hasta que se configure (Configuración → Labores), la cosecha se registra en 0 y la nómina avisa `COSECHA_SIN_VALOR`.
- Complemento SMLV, dominical, recargo y hora extra heredan el nuevo `total_cosecha`, igual que con el jornal único.
- Una tarjeta registrada por kilo no pasa a jornal por cambiar la configuración: solo al editarla en una planilla en BORRADOR (se recalcula con la modalidad del día de la edición).

## 8. Verificación hecha

Unit sin BD (PHP 8.4 de Laragon), en verde:

- `tests/Unit/Services/Nomina/CosechaPorJornalTest.php` — 14 pruebas de la regla.
- `tests/Unit/Services/CosechaRepartoPorMiembroTest.php` — 8 pruebas del reparto (incluye "por kilo es idéntico a `distribuirCuadrilla`").
- `tests/Unit/Services/Nomina/JornalUnicoDiarioTest.php` — las 14 anteriores siguen pasando sin cambios.
- Toda la suite Unit sin BD: 1.052 pruebas en verde.

SQL de solo lectura para PROD: `verificacion_cosecha_jornal_fijo.sql` (raíz del repo).

Además: los 13 servicios y controladores tocados se resuelven por el contenedor y el blade del desprendible compila.

**Revisión independiente del diff** (mismo día, solo lectura). Cuatro hallazgos, todos corregidos:

1. **Dinero, solo operarios.** `validated()` de `Store`/`UpdateRegistroCosechaRequest` no devuelve el `tercero_id` que el FormRequest inyecta con `merge()`, así que al crear o editar una tarjeta desde el wizard el operario se resolvía con la modalidad y la tarifa de la finca, no con lo pactado con su contratista. `repartirCuadrilla()` busca ahora el contratista de todo operario que no lo traiga (`tercerosDeOperarios()`).
2. El orden de `liquidable.motivos` en la importación había cambiado para filas por kilo (rompía un Feature existente). Restaurado.
3. En el desprendible, la columna "Total" de una cosecha por jornal no sumaba su subtotal. `total_cosecha` de esas filas es ahora la tarifa del miembro.
4. El reconteo de un viaje con peso pisaba el `valor_total` de una tarjeta mixta. Se conserva jornales + parte por kilo.

La revisión confirmó para una finca por kilo: mismos totales de colaboradores y operarios, misma consulta del listado, mismo resultado de `requiereValidacionCosecha` y mismos valores al registrar.

## 9. Sin verificar

- La migración y todo lo que consulta la base: no existe `agro_app_test` en este equipo y la BD local no se migra.
- Feature sin escribir. Deberían cubrir: invariantes 1-8; editar una tarjeta que pasa de jornal a kilo y al revés; cuadrilla mixta con contratista en otra modalidad; colaborador de salario fijo en cosecha por jornal; cierre con `requiere_validacion_cosecha = false`.
- El PDF del desprendible con filas de cosecha por jornal no se ha renderizado.

Observación previa a este cambio, sin tocar: las cuadrillas creadas desde el wizard (`POST`/`PUT` de una cosecha, no el bulk) guardan `cosecha_cuadrilla.tercero_id` en NULL para los operarios, y por lo mismo la tarjeta no toma el precio por kg pactado con el contratista como referencia. No afecta el pago (nómina y acta leen el contratista del operario), pero el dato queda incompleto. Corregirlo cambiaría el valor de referencia de tarjetas por kilo, así que se dejó fuera.

Otra observación previa, sin tocar: `CerrarNominaService::snapshotCosechas` valora la cuadrilla por kilo de un **operario** con el precio de la finca, no con el pactado con el contratista. No afecta el pago (el acta usa el pactado), solo el `valor_snapshot` de ese ref.

## 10. Despliegue

1. Correr la sección A de `verificacion_cosecha_jornal_fijo.sql` en PROD y guardar el resultado.
2. Desplegar y `php artisan migrate`.
3. Correr la sección B: los totales por kilo de las nóminas abiertas deben ser iguales a los de la sección A.
4. Front: publicar la entrega en el mismo despliegue (quita el aviso de Configuración y pinta las filas por jornal).
5. Fincas que pagan cosecha por jornal: configurar la tarifa en Configuración → Labores y, si aún no la tienen, fijar `jornal_unico_diario_desde`.
