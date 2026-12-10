# Entrega al frontend — Promedio por lote del panel e insights legibles

**Fecha:** 2026-12-10 · **Backend:** sin migración · **Rompe contrato:** no (todo es aditivo o cambio de texto)

Dos arreglos sobre el panel de inicio:

1. `GET /dashboard` respondía producción en `0` y todos los lotes en `0,0` aunque hubiera viajes pesados. Era un error del backend y ya está corregido; las tarjetas se llenan solas al desplegar. Hay tres campos nuevos opcionales para rotular mejor.
2. Los textos de "Hallazgos de tu finca" salían en jerga interna. El backend ahora los pide en lenguaje del dueño de la finca. No cambia ningún campo; hay unos ajustes de rótulos que son del frontend.

Referencia completa: [API_DASHBOARD.md](./API_DASHBOARD.md) y [API_INSIGHTS.md §3.6](./API_INSIGHTS.md).

---

## 1. Dashboard

### 1.1 Qué cambia sin tocar el frontend

| Tarjeta | Antes | Después del deploy |
|---|---|---|
| Producción total | `0,00 kg` | Kilos de la cosecha del período (báscula + lo que falta por pesar, estimado) |
| Promedio por gajo | `0,00 kg` | `produccion_total_kg / gajos` |
| Promedio por lote | Todos en `0,0` | El kg/gajo de cada lote, el mismo de `promedio_lote` que usa la nómina |

Un lote solo queda en `0` si nunca se ha pesado y no tiene valor inicial configurado.

### 1.2 Campos nuevos

```json
"indicadores": {
  "produccion_total_kg":    27150.00,
  "promedio_kg_gajo":       13.374,
  "produccion_pesada_kg":   19250.00,
  "produccion_estimada_kg": 7900.00
},
"lotes": [
  { "id": 20, "codigo": "L-020", "nombre": "Marsella", "kg_promedio": 14.0, "origen": "BASCULA",              "mediciones": 3 },
  { "id": 19, "codigo": "L-019", "nombre": "Bambu",    "kg_promedio": 12.5, "origen": "ULTIMO_PROMEDIO_LOTE", "mediciones": 0 },
  { "id": 25, "codigo": "L-025", "nombre": "primero",  "kg_promedio": 0,    "origen": null,                   "mediciones": 0 }
]
```

```typescript
type OrigenPromedio = 'BASCULA' | 'PESO_CONFIRMADO' | 'ULTIMO_PROMEDIO_LOTE' | 'BASELINE' | null;

interface LoteDashboard {
  id: number;
  codigo: string;
  nombre: string;
  kg_promedio: number;
  origen: OrigenPromedio;   // nuevo
  mediciones: number;       // nuevo
}
```

### 1.3 Ajustes sugeridos

**Tarjeta "Promedio por lote".** El subtítulo dice "kg promedio en el período", pero cuando el lote no tuvo viajes pesados en el período el valor es su última medición. Con `origen` se puede decir la verdad en cada fila:

| `origen` | Texto bajo el valor |
|---|---|
| `BASCULA` | `medido en el período` (o `3 viajes` usando `mediciones`) |
| `PESO_CONFIRMADO` | `pesaje manual` |
| `ULTIMO_PROMEDIO_LOTE` | `última medición` |
| `BASELINE` | `valor inicial` |
| `null` | `sin datos`, y mostrar `—` en vez de `0,0` |

Subtítulo sugerido para la tarjeta: `kilos por gajo`.

**Tarjeta "Producción total".** Cuando `produccion_estimada_kg > 0`, agregar una línea bajo la cifra:

```
incluye 7.900 kg estimados, pendientes de pesar
```

Si `produccion_estimada_kg === produccion_total_kg` (nada ha pasado por báscula todavía), conviene que la línea diga `estimado: la fruta aún no se ha pesado`.

La barra de cada lote puede seguir escalándose contra el mayor `kg_promedio` de la lista.

---

## 2. Insights ("Hallazgos de tu finca")

### 2.1 Qué cambia sin tocar el frontend

Los textos nuevos solo aparecen en insights generados después del deploy: los que ya existen conservan su redacción. Usar **Regenerar**.

| Antes | Ahora |
|---|---|
| `Clavijos pendientes masivos: 3.201 gajos sin asignación a viajes` | `Hay 3.201 gajos cortados que no aparecen en ningún viaje` |
| `Todos los lotes activos del tenant sin cosecha.` | `La última planilla aprobada es del 19 de octubre y hay 4 en borrador. Sin planillas aprobadas no se puede calcular la producción ni el pago de la cosecha. Qué hacer: aprobar las planillas pendientes en Operaciones.` |
| `Lotes 20 (Marsella), 19 (Bambu) y 23 (Tagüi) sin SANIDAD entre 271 y 314 días.` | `Marsella, Bambu y Tagüi no tienen control sanitario registrado hace unos 10 meses; se recomienda cada 30 días. […] Qué hacer: programarlo esta semana. Si ya se hizo, falta registrarlo en la planilla.` |

También cambia el contenido en tres puntos:

- **Menos tarjetas repetidas.** Las labores atrasadas llegan en máximo 2 alertas (antes una por labor: sanidad, poda, plateo y fertilización ocupaban 4 de 6 tarjetas).
- **"Días sin cosecha" y "días sin labor" contados hasta hoy**, no hasta el fin del período. El número grande de la tarjeta baja en períodos en curso.
- **Sin planillas aprobadas** llega una sola alerta `ALTA` que manda a aprobarlas, en vez de una `CRITICA` de "parálisis de cosecha".

### 2.2 Estructura de los textos

| Campo | Forma | Para el frontend |
|---|---|---|
| `titulo` | Una frase, máximo 80 caracteres | Cabe en 2 líneas de la tarjeta; no truncar a 1 |
| `descripcion` | Tres frases: qué pasa · por qué importa · `Qué hacer: …` | La tarjeta puede mostrar la primera frase; el detalle ("Ver →") muestra todo |
| `recomendaciones[].titulo` | Empieza con verbo en infinitivo | — |
| `recomendaciones[].accion_sugerida` | Pasos `1) … 2) … 3) …` en una sola cadena | Se puede partir antes de cada `N) ` y pintar como lista |

Para resaltar el paso a seguir en el detalle de la alerta:

```typescript
const [contexto, queHacer] = alerta.descripcion.split(/\s*Qué hacer:\s*/);
// contexto → párrafo normal
// queHacer → bloque destacado con el rótulo "Qué hacer" (puede venir undefined en insights viejos)
```

Los empleados siguen llegando como `EMP-042` dentro del texto; el reemplazo por el nombre es el de siempre (API_INSIGHTS §8.4), y ahora vale la pena aplicarlo también a `titulo`:

```typescript
const conNombres = (texto: string) =>
  texto.replace(/EMP-0*(\d+)/g, (codigo, id) => empleadosCache.nombre(Number(id)) ?? codigo);
```

### 2.3 Rótulos que son del frontend

Estos textos no vienen del backend y siguen en lenguaje técnico. Propuesta:

| Dónde | Hoy | Propuesta |
|---|---|---|
| Chip de dominio `calidad_medicion` | Calidad de medición | Conteo de gajos |
| Chip de dominio `rendimiento_lotes` | Rendimiento de lotes | Producción por lote |
| Chip de dominio `cobertura_agronomica` | Cobertura agronómica | Labores del cultivo |
| Chip de dominio `calidad_post_cosecha` | (Calidad post cosecha) | Calidad del fruto |
| Chip de dominio `friccion_laboral` | (Fricción laboral) | Personal |
| Chip de dominio `contratistas_vs_propios` | (Contratistas vs propios) | Costo de contratistas |
| Chip de dominio `impacto_lluvia` | (Impacto de lluvia) | Lluvias |
| Chip de dominio `comparativa_ano_ano` | (Comparativa año-año) | Frente al año pasado |
| Unidad del número grande, `metrica = dias_sin_labor` | días sin atender el lote | días sin esa labor |
| Unidad del número grande, `metrica = gajos_pendientes_clavijo` | gajos cortados sin camión | (se queda) |
| Unidad del número grande, `metrica = dias_sin_cosecha` | días sin cosecha | (se queda) |

Los rótulos entre paréntesis no aparecen en las capturas revisadas; se asume el nombre del slug.

### 2.4 Detalles a tener en cuenta

- `valor` y `umbral` siguen siendo numéricos y sin formato. El texto puede decir "unos 10 meses" y `valor` traer `314`: es el mismo dato, redondeado hacia abajo en el texto.
- `evidencia.cosecha_id` es una clave nueva y opcional en las alertas de gajos sin camión. El id ya no aparece escrito en `descripcion`.
- La alerta de "no hay planillas aprobadas" llega con `dominio = rendimiento_lotes` y `metrica = dias_sin_cosecha`. El enlace natural de su botón "Ver →" es **Operaciones**.
- El redactor es un modelo de lenguaje: las reglas reducen la jerga, no la garantizan al 100 %. Si aparece una tarjeta con "tenant", ids de lote o una labor en mayúsculas, avisar a backend con el `id` del insight.

---

## 3. Cómo probar

```bash
# 1. Dashboard: el mes del caso reportado
GET /api/v1/tenant/dashboard?periodo=mensual&mes=2026-09
# → indicadores.produccion_total_kg > 0 y lotes[] con kg_promedio y origen

# 2. Insights: generar uno nuevo y esperar COMPLETADO
POST /api/v1/tenant/insights  { "periodo_tipo": "semanal", "scope_tipo": "TENANT" }
GET  /api/v1/tenant/insights/{id}
# → ningún titulo con "tenant", ids de lote ni labores en mayúsculas;
#   cada descripcion termina con "Qué hacer: …"
```
