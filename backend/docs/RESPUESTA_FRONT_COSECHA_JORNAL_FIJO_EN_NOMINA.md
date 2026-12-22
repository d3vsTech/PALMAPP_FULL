# Respuesta al front — Cosecha en JORNAL_FIJO: qué paga la nómina

**Responde a:** `BACKEND_COSECHA_JORNAL_FIJO_EN_NOMINA.md` (pedido del front, 2026-12-21).
**Fecha:** 2026-12-21.
**Estado:** respondido con el comportamiento que había ese día.

> **Actualización, mismo día:** la corrección de backend **ya está implementada** (pendiente de desplegar). El contrato definitivo, con los nombres de campo reales y las respuestas finales a los cuatro casos, está en [ENTREGA_FRONT_COSECHA_JORNAL_FIJO.md](./ENTREGA_FRONT_COSECHA_JORNAL_FIJO.md). Lo que sigue describe el comportamiento **hasta ese despliegue**; el aviso de §1 solo hace falta si el front sale antes que el backend. Las tres decisiones abiertas de §4 se resolvieron así: tarifa completa por cuadrillero, contratistas dentro del jornal único, y "Validar cosecha" obligatorio solo si hay cosechas por kilo.

---

## 1. Respuesta corta

**La nómina no respeta la tarifa plana de la cosecha. Sigue liquidando por gajos**, sin mirar el `tipo_pago` de la labor COSECHA.

Hoy el campo "valor por jornal" de la cosecha solo cambia el valor de referencia de la planilla (`registro_cosecha.valor_total`). No cambia lo que se paga. Lo mismo pasa en el acta del contratista.

Corresponde entonces el segundo camino de su §5: **poner el aviso en Configuración**. Texto sugerido:

> El valor por jornal de la cosecha se muestra en la planilla, pero la nómina todavía liquida la cosecha por gajos (promedio kg/gajo × precio del lote). Si el lote no tiene precio por kg, la cosecha se paga en $0.

**FERTILIZACION no tiene este problema.** En `JORNAL_FIJO` la nómina sí paga el valor por jornal, igual que plateo, poda, sanidad, otros y las labores de finca. Para esa labor no hace falta aviso.

---

## 2. Sus cuatro casos, con el comportamiento de hoy

Escenario: COSECHA en `JORNAL_FIJO`, `precio_palma = 60.000`, cuadrilla de 2, 120 gajos, lote sin fila en `precios_cosecha` para el año.

| # | Pregunta | Respuesta hoy |
|---|---|---|
| 1 | ¿Cuánto liquida la nómina a cada cuadrillero? | **$0.** Ni 30.000 ni 60.000. Sin precio del lote la cosecha se omite del cálculo, sin error. |
| 2 | ¿"Validar cosecha" sigue siendo obligatorio? | **Sí.** El cierre lo exige sin mirar el `tipo_pago`. |
| 3 | Quincena con cosechas de antes y de después del cambio de `tipo_pago` | **No manda ninguno.** Todas se liquidan por gajos. No existe snapshot del modo. |
| 4 | ¿La nómina avisa al liquidar? | **No.** El preview no trae ninguna advertencia de cosecha sin precio, sin promedio o sin tarifa. |

Detalle de cada uno:

**Caso 1.** La fórmula es siempre `gajos / N × promedio kg/gajo × precio del lote del año`. Si falta el precio o el promedio, esa cosecha suma 0 y no se informa. Si el lote sí tuviera precio y promedio, cada cuadrillero cobraría `60 gajos × promedio × precio`, que tampoco es la tarifa plana.

**Caso 2.** `requiere_validacion_cosecha` sale en `true` siempre que algún colaborador de la nómina esté en la cuadrilla de una cosecha aprobada del rango. Sin confirmar el paso, el cierre responde 409 `NOMINA_VALIDACION_COSECHA_REQUERIDA`. El paso **no** exige que existan promedios: se puede confirmar con los kilos en 0. Lo único que impide confirmar es que la nómina ya esté cerrada.

**Caso 3.** `registro_cosecha.labor_id` guarda qué labor se usó, no con qué modo se calculó. Como la nómina no consulta el `tipo_pago` en ningún momento, cambiarlo a mitad de quincena no altera el pago.

**Caso 4.** Las únicas advertencias son las de la planilla, al crear o editar la cosecha: `SIN_TARIFA_COSECHA` (jornal fijo sin tarifa) y `SIN_PRECIO_COSECHA` (por kg, con peso y sin precio del lote).

---

## 3. Una precisión sobre lo que el front asume

Su §2 está bien. Un dato adicional de la planilla: cuando la cuadrilla incluye operarios de un contratista, el `tipo_pago` y la tarifa de **toda la tarjeta** se resuelven con lo pactado con ese contratista (`tercero_labor_precios`), no con la labor del tenant. En una cuadrilla mixta, los empleados propios quedan con el valor de referencia del contratista.

---

## 4. Lo que backend propone corregir

Nada de esto está implementado ni aprobado. No construyan contra estos nombres todavía; cuando salga, llegará una `ENTREGA_FRONT_*.md` con el contrato definitivo.

| Tema | Propuesta |
|---|---|
| Snapshot del modo | Por miembro de la cuadrilla, no por registro: `cosecha_cuadrilla.tipo_pago` (nombre tentativo). Resuelve la cuadrilla mixta de §3. |
| Pago | Con snapshot `JORNAL_FIJO`, la nómina y el acta pagan la tarifa guardada. Sin snapshot (todo lo registrado hasta hoy) se sigue por gajos. |
| Quincena mixta (su caso 3) | Manda el modo con el que quedó cada registro, no el vigente al liquidar. |
| Varias tarjetas el mismo día | Un solo jornal de cosecha por persona y día. |
| Cosecha por jornal + otra labor por jornal el mismo día | Entra al jornal único por día: paga solo la de mayor valor ([ENTREGA_FRONT_JORNAL_UNICO_DIARIO.md](./ENTREGA_FRONT_JORNAL_UNICO_DIARIO.md)). |
| Aviso al liquidar (su caso 4) | Advertencia en el preview cuando una cosecha quede en $0 por falta de tarifa, precio o promedio. |
| Cosecha por kg | Sin cambios. |

Decisiones de negocio aún abiertas, que cambian el contrato:

1. **Reparto en cuadrilla.** Hoy la planilla guarda `valor_total / N` (30.000 a cada uno en su ejemplo). La alternativa es tarifa completa por cuadrillero (60.000 a cada uno), como ya funciona en los grupos de las demás labores en `JORNAL_FIJO`.
2. **Contratistas.** Si "un solo jornal al día" aplica también a operarios entre labores distintas, o solo se unifican sus tarjetas de cosecha del mismo día.
3. **Validar cosecha.** Si el paso deja de ser obligatorio cuando todas las cosechas de la nómina están en jornal fijo.

---

## 5. Qué hacer ahora en el front

- Poner el aviso de §1 junto al campo "valor por jornal" de COSECHA.
- No poner aviso en FERTILIZACION.
- No mostrar todavía ningún campo de "modo de registro" en el detalle de la cosecha: no existe.
