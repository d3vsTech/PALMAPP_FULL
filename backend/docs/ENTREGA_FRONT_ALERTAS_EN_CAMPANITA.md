# Entrega al frontend — Alertas en la campanita, recomendaciones en el panel

**Fecha:** 2026-12-23 · **Backend:** sin migración · **Rompe contrato:** no (dos endpoints nuevos; lo demás no cambia)

Hoy el panel de inicio muestra "Hallazgos de tu finca" con dos pestañas, Alertas y Recomendaciones, y la campanita solo trae "planillas por aprobar". El cambio:

| Dónde | Antes | Ahora |
|---|---|---|
| Campanita "Pendientes" | Planillas por aprobar | Planillas por aprobar **y las alertas de la IA** |
| Panel de inicio | Pestañas Alertas / Recomendaciones | **Solo recomendaciones** |

Contrato completo: [API_INSIGHTS.md §2.6 y §8.5](./API_INSIGHTS.md).

---

## 1. Campanita

### 1.1 El número

```
GET /api/v1/tenant/insights/alertas/resumen        permiso: alertas.ver
```

```json
{
  "data": {
    "total": 4,
    "por_severidad": { "CRITICA": 1, "ALTA": 2, "MEDIA": 1, "BAJA": 0 },
    "insight": { "id": 190, "periodo_tipo": "SEMANAL", "periodo_desde": "2026-12-21", "periodo_hasta": "2026-12-27", "procesado_at": "2026-12-23T10:02:11+00:00" }
  }
}
```

El número rojo de la campanita cuenta **grupos de pendientes**, como hoy: 1 por "planillas por aprobar" si hay alguna, más `total` de este endpoint. Si se prefiere que no crezca tanto, sumar 1 cuando `total > 0`; es decisión de diseño.

Pedirlo al cargar la aplicación y volver a pedirlo después de "Regenerar" y después de resolver o descartar una alerta. No hace falta refrescarlo por tiempo: las alertas solo cambian en esos tres momentos.

Si el usuario no tiene `alertas.ver` el endpoint responde 403: no pedirlo y dejar la campanita como está.

### 1.2 La lista

Al abrir la campanita:

```
GET /api/v1/tenant/insights/alertas?limit=20       permiso: alertas.ver
```

Devuelve `data[]` (alertas), `resumen` (el mismo de 1.1) e `insight`. Cada alerta trae los mismos campos que ya se pintaban en la pestaña Alertas del panel (`severidad`, `dominio`, `titulo`, `descripcion`, `metrica`, `valor`, `lote_id`, `evidencia_verificada`, …) más `insight_id`. Llegan ordenadas por severidad.

Propuesta para el contenido del desplegable:

```
Pendientes
────────────────────────────────────────────
● 28 planillas por aprobar
  La más antigua es del 01/10/2026.
  Ir a la planilla →
────────────────────────────────────────────
Alertas de tu finca · hace 5 h
● Crítica  Hay 4.289 gajos cortados que no aparecen en ningún viaje
           Qué hacer: revisarlas en Viajes → Ajuste de gajos.
           Ver →                                     Descartar
● Alta     Marsella, Bambu y Tagüi sin control sanitario hace 10 meses
           Qué hacer: programarlo esta semana. Si ya se hizo, …
           Ver →                                     Descartar
Ver las 4 alertas →
```

- **Texto de cada fila:** `titulo` y, debajo, solo la parte de "Qué hacer" (`descripcion.split(/\s*Qué hacer:\s*/)[1]`). La descripción completa va en el detalle ("Ver →"), el mismo que ya abría la tarjeta.
- **Color del punto:** el de `severidad` (API_INSIGHTS §5).
- **"hace 5 h":** de `insight.procesado_at`.
- **Cuántas mostrar:** 3 o 4 en el desplegable; si `resumen.total` es mayor, el enlace "Ver las N alertas" abre la lista completa (panel lateral o modal, con los chips por severidad que usan `resumen.por_severidad` y el parámetro `?severidad=`).
- **Descartar / Resolver:** el `PATCH /insights/alertas/{id}/estado` de siempre (permiso `alertas.gestionar`). Al responder 200, quitar la fila y volver a pedir el resumen.
- **Sin alertas** (`resumen.total === 0`): no pintar la sección. Si tampoco hay planillas, el vacío de hoy.
- **Sin ningún análisis todavía** (`insight === null`): igual que sin alertas.
- **`evidencia_verificada === false`:** la marca de advertencia de siempre y sin enlace a la entidad.
- **Empleados `EMP-042`** en los textos: el reemplazo por el nombre de siempre.

Las alertas de la campanita son las del **último análisis de toda la finca**, sin importar el período elegido en el panel. No cambian al mover el selector Semanal / Mensual.

---

## 2. Panel de inicio

Sigue usando el `GET /insights/{id}` de hoy; solo cambia qué se pinta.

- Quitar el conmutador Alertas / Recomendaciones y los chips por severidad. Queda una sola lista con `recomendaciones[]`.
- Título sugerido: **"Recomendaciones para tu finca"**, con la insignia "Análisis con IA" y el botón "Regenerar" donde están.
- El texto "4 alertas por revisar · hace 5 h" pasa a "5 recomendaciones · hace 5 h" (las que están en `PENDIENTE`).
- Cada tarjeta: `titulo`, `accion_sugerida` partida en pasos (antes de cada `N) `), chip de `prioridad` (Alta, Media, Baja) y los botones "Marcar aplicada" / "Descartar" (`PATCH /insights/recomendaciones/{id}/estado`, permiso `insights.gestionar`).
- Ocultar las que ya están `APLICADA` o `DESCARTADA`.
- Opcional: una línea bajo el título, "Tienes 4 alertas por revisar →", que abra la campanita. Usa el `resumen.total` de 1.1 y evita que las alertas queden escondidas para quien no mira la campanita.

**Después de "Regenerar":** cuando el insight nuevo llegue a `COMPLETADO`, volver a pedir el resumen de la campanita. Las alertas vigentes pasan a ser las del insight nuevo.

---

## 3. Cómo probar

```bash
# 1. Con un insight ya generado
GET /api/v1/tenant/insights/alertas/resumen
# → total igual a las alertas ACTIVA del último insight

GET /api/v1/tenant/insights/alertas?severidad=ALTA
# → solo las ALTA; resumen.total no cambia

# 2. Descartar una y volver a pedir
PATCH /api/v1/tenant/insights/alertas/{id}/estado   { "estado": "DESCARTADA" }
GET   /api/v1/tenant/insights/alertas/resumen
# → total baja en 1

# 3. Regenerar (POST /insights, esperar COMPLETADO) y volver a pedir
# → insight.id es el nuevo
```

---

## 4. A tener en cuenta

- El número solo se actualiza cuando alguien regenera el análisis; todavía no hay generación automática. Por eso conviene mostrar el "hace 5 h".
- Una alerta descartada puede reaparecer en el siguiente análisis si el problema sigue.
- "Planillas por aprobar" no cambia: sigue saliendo de donde sale hoy.
