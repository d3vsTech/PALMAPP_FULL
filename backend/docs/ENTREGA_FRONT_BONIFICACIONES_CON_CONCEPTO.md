# Entrega front — Nómina: bonificaciones con concepto del catálogo (2026-12-14)

Aplica al front de **finca**, módulo Nómina, pantalla de liquidar a un colaborador. Contrato
completo en [API_NOMINA.md](API_NOMINA.md) §5.3, §6.2 y §8.2.

Las rutas de archivos son las del repo del front (`src/…`).

## Qué problema resuelve

En "Bonificación" el liquidador escribe el concepto a mano. La finca puede tener conceptos de
bonificación en Configuración → Conceptos de nómina (auxilio de alimentación, bonificación por
productividad, comisiones…), pero el editor no los mostraba y la liquidación no los usaba: todo
quedaba bajo un único concepto genérico, con el texto que se escribiera.

Ahora cada bonificación puede **elegir un concepto del catálogo**. El texto libre sigue existiendo
como "Otra bonificación".

**El concepto solo clasifica.** El cálculo no cambia: toda bonificación suma al neto y queda fuera
de salud, pensión y prestaciones, igual que antes.

## Compatibilidad

- El backend sale primero y **no rompe nada**: el payload actual (`nombre` + `valor`) se sigue
  aceptando igual. Sin migraciones.
- El front nuevo necesita el backend nuevo: contra un backend anterior, una bonificación con
  `concepto_id` y sin `nombre` responde 422.

## Qué cambió en el backend

### 1. `POST nomina-empleado/{id}/liquidar` y `PUT nomina-empleado/{id}/liquidacion`

`bonificaciones[]` acepta `concepto_id` (opcional):

```json
{
  "bonificaciones": [
    { "concepto_id": 21, "nombre": "Meta de mayo", "valor": 200000 },
    { "concepto_id": 19, "valor": 90000 },
    { "nombre": "Bono de cosecha", "valor": 50000 }
  ]
}
```

| Fila | `concepto_id` | `nombre` | Dónde queda |
|---|---|---|---|
| Del catálogo | id de un concepto `BONIFICACION_FIJA` o `BONIFICACION_VARIABLE` de la finca | Opcional: un detalle ("Meta de mayo") | Bajo ese concepto |
| Texto libre | No se envía | **Obligatorio** | Bajo el genérico `BONIFICACION`, como hoy |

Errores nuevos, en el formato 422 de validación de siempre:

| Caso | Llave en `errors` |
|---|---|
| El concepto no existe, es de otra finca o no es una bonificación | `bonificaciones.N.concepto_id` |
| No viene ni `concepto_id` ni `nombre` | `bonificaciones.N.nombre` |

### 2. `GET nomina-conceptos/select`

- `tipo` acepta **varios separados por coma**.
- Cada concepto trae `valor_referencia`.

`GET nomina-conceptos/select?tipo=BONIFICACION_FIJA,BONIFICACION_VARIABLE&aplica_a=FIJO`

```json
{
  "data": [
    { "id": 19, "codigo": "AUX_ALIMENTACION", "nombre": "Auxilio de alimentación",
      "tipo": "BONIFICACION_FIJA", "operacion": "SUMA", "calculo": "VALOR_FIJO",
      "aplica_a": "AMBOS", "valor_referencia": "90000.0000" },
    { "id": 23, "codigo": "BONIFICACION", "nombre": "Bonificación (genérica)",
      "tipo": "BONIFICACION_VARIABLE", "operacion": "SUMA", "calculo": "VALOR_FIJO",
      "aplica_a": "AMBOS", "valor_referencia": "0.0000" }
  ]
}
```

La lista incluye el genérico (`codigo: "BONIFICACION"`). **No va en el dropdown**: es lo que el
backend usa cuando no llega `concepto_id`.

### 3. `GET nomina-empleado/{id}/desprendible`

Cada fila de `liquidacion.bonificaciones[]` trae tres campos nuevos (y `deducciones[]` trae
`concepto_id`):

```json
{ "concepto_id": 21, "codigo": "BON_PRODUCTIVIDAD", "nombre": "Bonificación por productividad",
  "observacion": "Meta de mayo", "valor": 200000, "es_manual": true,
  "es_generica": false, "etiqueta": "Bonificación por productividad — Meta de mayo" }
```

| Campo | Qué es |
|---|---|
| `concepto_id` | El concepto con el que se guardó la fila |
| `es_generica` | `true` = texto libre (concepto genérico); `false` = concepto elegido del catálogo |
| `etiqueta` | El texto listo para mostrar, el mismo del PDF |

## Qué debe ajustar el front

### 1. Tipos — `api/nomina.ts`

```ts
export interface BonificacionInput {
  /** Concepto del catálogo. Sin él es texto libre y `nombre` es obligatorio. */
  concepto_id?: number;
  nombre?: string;
  valor: number;
}
```

- En `DesprendibleData.liquidacion.bonificaciones[]`: agregar `concepto_id: number | null`,
  `es_generica: boolean` y `etiqueta: string`.
- En `conceptos.select`: `tipo` debe admitir la lista separada por comas (hoy está tipado como un
  solo `TipoConcepto`).

### 2. Editor — `app/pages/nomina/LiquidarColaborador.tsx`

**Cargar el catálogo.** Junto a la carga de deducciones voluntarias (solo si no es operario):

```ts
const bonosRes = await nominaApi.conceptos.select({
  tipo: 'BONIFICACION_FIJA,BONIFICACION_VARIABLE',
  aplica_a: aplicaA,
});
const conceptosBono = (bonosRes.data ?? []).filter((c) => c.codigo !== 'BONIFICACION');
```

**Estado local.**

```ts
interface BonificacionLocal {
  concepto_id: number | '';   // '' = Otra bonificación (texto libre)
  nombre: string;             // con concepto: detalle opcional; sin concepto: obligatorio
  valor: number;
}
```

**Fila.** La misma forma que ya tiene "Otra deducción voluntaria": selector de concepto, texto y
valor. `ConceptosEditables` no sirve aquí porque no tiene selector.

| Control | Comportamiento |
|---|---|
| Selector | Opciones: los `conceptosBono` y, al final, "Otra bonificación" (valor `''`). Una fila nueva nace en "Otra bonificación", para que el flujo de hoy siga siendo igual |
| Texto | Con concepto: placeholder "Detalle (opcional)". Sin concepto: placeholder "Nombre de la bonificación" |
| Valor | Al elegir un concepto con `calculo === 'VALOR_FIJO'` y `valor_referencia > 0`, proponerlo si el valor está en 0. Queda editable |

Si `conceptosBono` llega vacío, no mostrar el selector: la sección queda exactamente como hoy.

**Validación antes de enviar** (reemplaza la actual de bonificaciones):

```ts
const incompleta = (b: BonificacionLocal) => {
  const tieneAlgo = b.concepto_id !== '' || b.nombre.trim() !== '' || b.valor > 0;
  const completa = b.valor > 0 && (b.concepto_id !== '' || b.nombre.trim() !== '');
  return tieneAlgo && !completa;
};
if (bonificaciones.some(incompleta)) {
  toast.error('Completa el concepto (o el nombre) y el valor en las bonificaciones agregadas');
  return;
}
```

**Payload.**

```ts
bonificaciones: bonificaciones
  .filter((b) => b.valor > 0 && (b.concepto_id !== '' || b.nombre.trim()))
  .map((b) => ({
    concepto_id: b.concepto_id === '' ? undefined : b.concepto_id,
    nombre: b.nombre.trim() || undefined,
    valor: Number(b.valor),
  })),
```

**Re-liquidación** — `filasManualesPrevias()`. Hoy reconstruye solo el texto; debe conservar el
concepto:

```ts
const bonificaciones = (liq.bonificaciones ?? [])
  .map((b) => (b.es_generica === false && b.concepto_id != null
    ? { concepto_id: b.concepto_id, nombre: b.observacion ?? '', valor: Number(b.valor) || 0 }
    : { concepto_id: '' as const, nombre: b.observacion || b.nombre, valor: Number(b.valor) || 0 }))
  .filter((b) => b.valor > 0);
```

- `es_generica === false` y no `!b.es_generica`: contra un backend anterior el campo no existe y la
  fila debe caer en texto libre, como hoy.
- Si el concepto de una fila guardada ya no está en `conceptosBono` (lo desactivaron después),
  agregarlo a las opciones del selector con `b.nombre`. El backend lo acepta al re-liquidar; sin
  esto el selector quedaría en blanco y la fila se perdería al guardar.

### 3. Ver liquidación — `app/pages/nomina/VerLiquidacion.tsx`

Hoy arma el texto con `nombre + (observacion)`, y una bonificación libre sale como
"Bonificación (genérica) (Bono de cosecha)". Usar la etiqueta:

```tsx
label={b.etiqueta ?? (b.observacion || b.nombre)}
```

`DesprendiblePago.tsx` solo pinta el total: no cambia.

## Qué probar

1. Finca **sin** conceptos de bonificación activos: la sección se ve y funciona como hoy.
2. Finca con conceptos activos: el selector los lista y no muestra "Bonificación (genérica)".
3. Liquidar con un concepto del catálogo sin detalle: guarda, y en "Ver liquidación" y en el PDF
   sale el nombre del concepto.
4. Liquidar con concepto y detalle: sale "Concepto — detalle".
5. Liquidar con "Otra bonificación": sale el texto escrito, como hoy.
6. Re-liquidar una fila con las tres anteriores: el editor abre con cada una en su concepto y
   guardar sin tocar nada deja los mismos totales.
7. Un concepto que solo aplica a FIJO no aparece al liquidar a un colaborador de PRODUCCION.
8. Operario de contratista: la sección sigue oculta.
