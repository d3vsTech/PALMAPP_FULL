# Entrega al front — Labor sin precio se paga al jornal mínimo (2026-12-30)

> Para el equipo de front. Un jornal de **Finca, Sanidad u Otros** cuya labor no tiene precio ya no se guarda en `$0`: el backend lo guarda con el **salario mínimo diario**. No cambia ningún envío ni ningún endpoint; el wizard sigue funcionando sin tocar nada. Los ajustes de abajo son para que la pantalla **diga** lo que el backend ya hace: un texto de ayuda, un tipo nuevo y una precaución.

Regla completa: [LABORES_JORNALES.md §4.3.1](./LABORES_JORNALES.md). Contrato: [API_OPERACIONES.md §3.2](./API_OPERACIONES.md).

---

## 1. Qué cambió en el backend

Al guardar un jornal (individual, grupo o bulk), si la labor **no tiene precio** —`precio_palma` en `null` o `0`, y el trabajo elegido tampoco tiene precio propio— el `valor_total` es el jornal mínimo del año de la planilla (58.363,50 en 2026).

| | |
|---|---|
| Labores | Todas las de **Finca**, las fijas **Sanidad** y **Otros**, y las **custom de palma** (lo que se registra en las tabs "Sanidad" y "Otros" y en el paso "Labores de Finca"). |
| No cambia | Plateo, Poda, Fertilización y Cosecha. |
| Modalidad | Da igual si la labor es `POR_PALMA` o `JORNAL_FIJO`. |
| Persona | Solo colaborador propio de **PRODUCCION**. El FIJO sigue en `0.00`; al operario de tercero le manda lo pactado con su contratista. |
| Cuándo | **Al guardar el jornal.** No se recalcula al liquidar la nómina ni al ponerle precio a la labor después. |

El caso típico: el operador elige "Otro" en Labores de Finca, escribe un nombre nuevo, el front crea la labor con `POST /operaciones/labores-finca` (nace con `precio_palma: null`) y guarda el jornal. Ese jornal ya vuelve con `valor_total: "58363.50"`.

## 2. Qué llega nuevo

### 2.1 `data.jornal_minimo` en el `wizard-init`

`GET /operaciones/wizard-init` y `GET /operaciones/{id}/wizard-init`:

```json
{
  "data": {
    "planilla": { ... },
    "jornal_minimo": { "valor": "58363.50", "anio": 2026 },
    "parametricas": { ... }
  }
}
```

| Campo | Qué es |
|---|---|
| `valor` | Texto con dos decimales. Lo que vale el jornal de una labor sin precio para esa planilla. `"0.00"` = la finca no tiene salario mínimo configurado y la regla no aplica (el jornal sigue en `$0`). |
| `anio` | Año de la planilla. `null` en creación cuando no se mandó `?fecha=`: en ese caso `valor` es el del año vigente de la finca. |

Vive en `data`, **no** en `parametricas`: depende de la fecha de la planilla, no del catálogo. Al cambiar la fecha en el Paso 1 ya se vuelve a pedir el bundle con `?fecha=`; el valor nuevo llega ahí.

### 2.2 El jornal guardado

`POST`/`PUT` de jornales, grupos y bulk responden igual que antes. En el caso nuevo:

```json
{
  "data": { "id": 512, "labor_id": 18, "cantidad_palmas": 100,
            "valor_unitario": "58363.50", "valor_total": "58363.50", "tipo_pago": "JORNAL_FIJO",
            "labor": { "id": 18, "nombre": "Otros", "tipo_pago": "POR_PALMA", "precio_palma": null } },
  "advertencias": [
    { "codigo": "JORNAL_MINIMO_APLICADO",
      "mensaje": "La labor 'Otros' no tiene tarifa configurada. Se liquidó al jornal mínimo del tenant." }
  ]
}
```

Dos cosas que antes no pasaban:

- `JORNAL_MINIMO_APLICADO` ahora también sale en Sanidad y Otros (antes solo en Finca).
- En una labor `POR_PALMA` sin precio, **el jornal** vuelve con `tipo_pago: "JORNAL_FIJO"` aunque **la labor** siga siendo `POR_PALMA`. Lo pagado fue un día, no palmas: el valor no se multiplica por `cantidad_palmas` ni se divide entre los miembros del grupo.

## 3. Qué ajustar

### 3.1 Tipo del bundle — `src/api/operaciones.ts`

Agregar a `WizardInitBundle`, junto a `en_vacaciones` y `novedades_vigentes`:

```ts
/**
 * 2026-12-30 — Lo que vale el jornal de una labor sin precio (Finca, Sanidad,
 * Otros, custom de palma) para un colaborador propio de PRODUCCION.
 * `valor` "0.00" = la finca no tiene salario mínimo: el piso no aplica.
 * Ausente en backends anteriores al cambio.
 */
jornal_minimo?: { valor: string; anio: number | null };
```

### 3.2 Seguir pintando el formulario con el `tipo_pago` de la labor

Al rehidratar la planilla, el wizard decide qué campos mostrar (palmas o no) con `obj.labor?.tipo_pago` (`NuevaPlanillaWizard.tsx`, `mapOtroBase` y el mapeo de Sanidad). **Dejarlo así.** No cambiarlo a `obj.tipo_pago`: en el caso nuevo el jornal dice `JORNAL_FIJO` y la labor `POR_PALMA`, y el formulario debe seguir pidiendo la cantidad de palmas.

`cantidad_palmas` sigue siendo obligatoria en una labor `POR_PALMA` aunque no tenga precio (422 `CALC_ERROR` si falta).

### 3.3 Texto de la advertencia — `src/app/utils/advertenciasOperaciones.ts`

Ya está mapeada y se muestra el `mensaje` del backend, así que funciona tal cual. Solo conviene quitar "del tenant" del texto de respaldo en `MENSAJES`, que el operador no entiende:

> La labor no tiene precio configurado. Se pagó el jornal mínimo del día.

### 3.4 Precios de labores — `src/app/components/configuracion/PreciosLaboresTab.tsx`

Hoy los campos de precio de Finca, de Sanidad / Otros y de las custom de palma tienen `placeholder="0"`. Con el campo vacío la labor **no** paga cero, así que el `0` engaña. Cambiar en esos tres grupos (no en Plateo, Poda ni en los rangos de abono):

- `placeholder`: `Jornal mínimo`.
- Texto de ayuda bajo el campo cuando está vacío o en `0`:

  > Sin precio: cada jornal se paga al salario mínimo del día.

El campo del trabajo (sublabor) conserva su `placeholder="Hereda de la labor"`: hereda la labor y, si la labor tampoco tiene precio, cae al jornal mínimo.

Esa pantalla no recibe el monto (`GET /configuracion/precios-labores/init` no trae `jornal_minimo`); el texto va sin cifra.

### 3.5 Vista previa del valor (solo si se agrega)

El wizard hoy no calcula valores: muestra el `valor_total` que devuelve el guardado, y eso ya llega correcto. `resolverPrecioPersonaLabor()` existe en `src/api/operaciones.ts` pero no se llama desde ninguna pantalla.

Si más adelante se pinta un valor **antes** de guardar, la regla es:

```ts
const { tipo_pago, precio_palma } = resolverPrecioPersonaLabor(labor, persona, overrides, actividad, actividadOverrides);
const sinPrecio   = !(Number(precio_palma) > 0);
const laborConPiso =
  labor.categoria === 'FINCA' ||
  labor.tipo === 'SANIDAD' || labor.tipo === 'OTROS' ||
  (labor.categoria === 'PALMA' && !labor.es_sistema && labor.tipo == null);
const minimo = Number(bundle.jornal_minimo?.valor ?? 0);

if (sinPrecio && laborConPiso && persona.tipo === 'colaborador' && modalidadPago !== 'FIJO' && minimo > 0) {
  return minimo;               // plano por persona: ni × palmas ni ÷ miembros
}
```

Para todo lo demás, el cálculo de siempre. El valor que vale es siempre el de la respuesta del guardado.

Ojo con el tipo: `LaborWizardItem.tipo` hoy no incluye `'OTROS'` en su unión, aunque el backend sí lo manda para la fija Otros. Hay que agregarlo para que la comparación de arriba compile.

## 4. Lo que no hay que hacer

- **No mandar precio al crear la labor de finca.** `POST /operaciones/labores-finca` sigue recibiendo solo `nombre` y la labor nace con `precio_palma: null`. El mínimo no se copia a la labor a propósito: quedaría congelado y al año siguiente pagaría por debajo del mínimo nuevo.
- **No calcular el mínimo en el front** a partir del salario mínimo de Constantes legales: el backend usa el del año de la planilla, que puede no ser el vigente. Usar `data.jornal_minimo.valor`.
- **No bloquear el guardado** por una labor sin precio. Nunca fue un error y ahora además tiene valor.
- **No tratar `JORNAL_MINIMO_APLICADO` como error.** Es un aviso ámbar; el jornal ya quedó guardado.

## 5. Importación de jornales (sin cambio de pantalla)

En `operaciones/importar/*`, una fila sin `valor_total` de una labor de estos grupos sin precio se liquida igual: al jornal mínimo del año de la fila. La advertencia `PRECIO_ACTUAL_APLICADO` puede traer `tipo_pago: "JORNAL_FIJO"` para una labor `POR_PALMA`, junto con `JORNAL_MINIMO_APLICADO`. Ambas ya tienen texto en `src/api/importarOperaciones.ts`.

## 6. Casos para probar

Finca con salario mínimo 1.750.905 (jornal mínimo 58.363,50), planilla de 2026, labor sin precio.

| Labor | Modalidad | Persona | `valor_total` | `tipo_pago` del jornal | Aviso |
|---|---|---|---|---|---|
| Finca creada con "Otro" | `JORNAL_FIJO` | Colaborador de producción | `58363.50` | `JORNAL_FIJO` | `JORNAL_MINIMO_APLICADO` |
| Otros | `JORNAL_FIJO` | Colaborador de producción | `58363.50` | `JORNAL_FIJO` | `JORNAL_MINIMO_APLICADO` |
| Sanidad, 100 palmas | `POR_PALMA` | Colaborador de producción | `58363.50` | `JORNAL_FIJO` | `JORNAL_MINIMO_APLICADO` |
| Otros, 90 palmas, grupo de 3 | `POR_PALMA` | 3 colaboradores de producción | `58363.50` cada uno | `JORNAL_FIJO` | `JORNAL_MINIMO_APLICADO` |
| Otros, trabajo nuevo creado en el wizard | cualquiera | Colaborador de producción | `58363.50` | `JORNAL_FIJO` | `JORNAL_MINIMO_APLICADO` |
| Otros, trabajo con precio 70.000 | `JORNAL_FIJO` | Colaborador de producción | `70000.00` | `JORNAL_FIJO` | — |
| Otros con precio 20.000 | `JORNAL_FIJO` | Colaborador de producción | `20000.00` (no sube al mínimo) | `JORNAL_FIJO` | — |
| Cualquiera de las anteriores | — | Colaborador FIJO | `0.00` | — | — |
| Finca / Otros | `JORNAL_FIJO` | Operario de tercero sin tarifa | `0.00` | `JORNAL_FIJO` | `SIN_TARIFA_TERCERO` |
| Sanidad | `POR_PALMA` | Operario de tercero sin precio | `null` | `POR_PALMA` | `SIN_PRECIO_LABOR` |
| Plateo | `POR_PALMA` | Colaborador de producción | `null` (igual que antes) | `POR_PALMA` | `SIN_PRECIO_LABOR` |
| Sanidad sin `cantidad_palmas` | `POR_PALMA` | — | 422 `CALC_ERROR` | — | — |

Planilla de 2025 con la finca en año vigente 2026: `data.jornal_minimo` = `{ "valor": "47450.00", "anio": 2025 }` y los jornales sin precio se guardan con ese valor.

Los jornales registrados antes de este cambio no se modifican.
