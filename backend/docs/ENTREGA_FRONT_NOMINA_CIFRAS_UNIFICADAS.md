# Entrega al front — Nómina: una sola cifra para la fila pendiente

**Fecha:** 2026-12-30
**Endpoints:** `GET /api/v1/tenant/nominas/{id}/empleados-disponibles` · `GET /api/v1/tenant/nominas/{id}` · `GET /api/v1/tenant/nominas`
**Pantallas:** wizard de nómina (lista de colaboradores y paso 4) · detalle de la nómina · listado "Períodos de pago"
**Referencia del contrato:** `docs/API_NOMINA.md` §2.2, §2.4 y §3.1
**Reemplaza:** las secciones 4 y 5 de `ENTREGA_FRONT_DETALLE_NOMINA_PROYECCION.md`

---

## 1. El problema

El mismo colaborador salía con valores distintos según la pantalla. Caso real, FIJO al salario mínimo en una quincena en la que el sistema le reconoce 10 de 15 días:

| Pantalla | Campo | Mostraba |
|---|---|---|
| Wizard, lista de colaboradores | `salario_base` de `empleados-disponibles` | $875.452,50 |
| Detalle, columna "Salario base" | `empleados[].salario_base` | $875.452,50 |
| Wizard paso 4, "Total quincena" | `total_devengado` del preview | $583.635 |
| Detalle, "Neto proyectado" | `total_neto_propuesto` del preview | $619.975,87 |

Las dos primeras eran una estimación del backend que suponía la quincena completa. Las dos últimas salen del preview, que descuenta faltas, ausencias, vacaciones y días fuera de contrato. En el detalle quedaban en la misma fila una base de 15 días y un neto de 10.

## 2. Qué cambió en el backend

Las dos estimaciones se eliminaron. Ahora las tres pantallas leen el mismo cálculo: el preview de la fila.

| Endpoint | Campo | Antes | Ahora |
|---|---|---|---|
| `empleados-disponibles` | `empleados[].salario_base` | FIJO: período completo. PRODUCCION: jornales + cosecha | `salario_base` del preview de la fila que se crearía |
| `empleados-disponibles` | `empleados[].dias_trabajados`, `dias_periodo`, `origen` | no existían | nuevos |
| `GET /nominas/{id}` | `empleados[].salario_base` (fila pendiente) | FIJO: período completo. PRODUCCION: sin complemento | `salario_base` del preview de la fila |
| `GET /nominas/{id}` | `empleados[].proyeccion` | 6 campos | 14 campos (§3) |

Con el ejemplo de arriba, las cuatro celdas quedan así sin tocar el front: $583.635 · $583.635 · $583.635 · $619.975,87.

No se quitó ni se renombró ningún campo. Las filas liquidadas y los operarios de terceros no cambian.

## 3. El bloque `proyeccion` del detalle

```json
"salario_base": "583635.00",
"proyeccion": {
  "total_jornales": 0.00,
  "total_cosecha": 0.00,
  "total_dominicales": 0.00,
  "total_festivos": 0.00,
  "total_recargo_dominical": 0.00,
  "complemento_smlv": 0.00,
  "total_ganado": 583635.00,
  "dias_trabajados": 10,
  "dias_periodo": 15,
  "total_devengado": 583635.00,
  "subsidio_transporte": 83031.67,
  "total_deducciones_legales": 46690.80,
  "total_neto_propuesto": 619975.87,
  "origen": "PREVIEW"
}
```

| Campo | Tipo | Significado |
|---|---|---|
| `complemento_smlv` | number | Complemento a salario mínimo, con la decisión por defecto de la fila. Ya está dentro de `total_ganado` |
| `total_ganado` | number | Igual a `salario_base`. Es el `salario_base` del preview |
| `dias_trabajados` / `dias_periodo` | number \| null | "10 de 15 días" |
| `total_devengado` | number \| null | `total_ganado` + incapacidades y licencias + horas extra + recargos + vacaciones pagadas aquí |
| `subsidio_transporte` | number \| null | Auxilio de transporte del período. `0` si la ficha lo tiene en "No", supera el tope o no hay días |
| `total_deducciones_legales` | number \| null | Salud + pensión + FSP |
| `total_neto_propuesto` | number \| null | `total_devengado` + auxilio − deducciones legales. **No resta préstamos ni conceptos manuales** |
| `origen` | string | `PREVIEW` o `ESTIMADO` (§5) |

Los cinco primeros campos no cambian de significado.

## 4. Qué tiene que hacer el front

### 4.1 Detalle de la nómina (`NominaDetalle.tsx`)

1. **Columna "Salario base": nada.** Sigue leyendo `salario_base`.
2. **Columna "Neto proyectado": leer `proyeccion.total_neto_propuesto`** y dejar de pedir `GET /nomina-empleado/{id}/preview` fila por fila (`precargarNetosEnBatches`). El valor es el mismo y llega en la respuesta del detalle. Hasta que esto se haga el servidor calcula cada preview dos veces.
3. **Quitar el caché de una hora en `localStorage`** de esos netos. Es lo que dejaba la columna vieja cuando alguien aprobaba una planilla; al leer de `proyeccion` cada carga del detalle trae el valor del momento.
4. **Tooltip de "Salario base":** agregar `complemento_smlv` a las partes y, para el FIJO, mostrar `dias_trabajados` de `dias_periodo`. Hoy el tooltip del FIJO sale vacío y no explica por qué la cifra es menor que la quincena.
5. **Si `proyeccion.total_neto_propuesto` es `null`** (`origen: "ESTIMADO"`), pintar "—" en el neto.

### 4.2 Wizard (`NuevaNominaWizard.tsx`)

1. **Lista de colaboradores: nada obligatorio.** `salario_base` ya llega con el valor real. Opcional: mostrar `dias_trabajados` de `dias_periodo` cuando sean distintos.
2. **Un FIJO puede salir ahora en `0`** (la tabla pinta "—"). Es el colaborador que no aparece en ninguna planilla aprobada ni novedad del período: el editor ya lo liquidaba en cero, la lista decía la quincena completa. Si las planillas del período todavía no están aprobadas, esto le pasa a todos los FIJO; conviene una nota en la lista.
3. **Paso 4, rótulo "Total quincena":** hoy pinta `total_devengado`, que no trae auxilio ni deducciones. O se rotula "Devengado", o se pinta `total_neto_propuesto` (el wizard ya lo guarda) como "Neto a pagar".
4. **Paso 4, caché de 10 minutos en `sessionStorage`** (`wizard_previews_{id}`): mismo problema de cifra vieja. Se puede reemplazar por `GET /nominas/{id}` y leer `proyeccion`, igual que el detalle.

### 4.3 Nombre de la columna

En una fila pendiente, "Salario base" no es el salario del contrato: es lo ganado en el período. Si se quiere evitar la confusión, "Devengado del período" lo describe mejor. El salario del contrato está en la ficha del colaborador.

## 5. `origen: "ESTIMADO"`

Si el preview de una fila no se puede calcular (por ejemplo, la finca no tiene salario mínimo configurado), esa fila sale con la estimación anterior en `salario_base` / `total_ganado` y con `dias_trabajados`, `dias_periodo`, `total_devengado`, `subsidio_transporte`, `total_deducciones_legales` y `total_neto_propuesto` en `null`. No es un caso normal; el front solo necesita tolerar los `null`.

## 6. Listado "Períodos de pago" (`GET /nominas`)

El bloque `resumen` de cada nómina (devengado, deducciones, neto) también cambió: las filas pendientes suman lo que dice su preview, no una proyección aparte. El total del listado ahora coincide con la suma del detalle.

- **Nada que cambiar en el front.** Los campos son los mismos.
- **Los valores de las nóminas abiertas van a bajar o subir** respecto a lo que mostraban: bajan si hay fijos con días descontados, suben si hay complemento a salario mínimo.
- **`estimado: true` se conserva** mientras quede una fila pendiente, pero ya no significa "aproximado": significa que el total puede moverse (planillas por aprobar, préstamos, decisiones del liquidador). Si se quiere, el rótulo "Estimado" puede pasar a "Provisional" o "Sin liquidar".

## 7. Rendimiento

Los tres endpoints calculan ahora un preview completo por colaborador pendiente. Es más trabajo que antes, sobre todo en `empleados-disponibles`, que recorre a todos los colaboradores de la finca, y en el listado cuando hay varias nóminas abiertas. No se pudo medir en el ambiente de desarrollo. Si alguna pantalla tarda de forma notoria, avisar a backend con el número de colaboradores y el tiempo.

## 8. Cómo probarlo

1. Tomar un FIJO con una falta o una ausencia en el período. En la lista del wizard, en el detalle y en el editor de liquidación debe salir el mismo "salario base".
2. En el detalle, `proyeccion.total_neto_propuesto` debe ser igual al "Total Neto" del editor de esa fila antes de aplicar préstamos.
3. Un colaborador con la ficha en "Subsidio de transporte: No" debe traer `proyeccion.subsidio_transporte` en `0`.
4. Liquidar la fila y recargar: `proyeccion` pasa a `null` y `salario_base` no cambia de valor si no se tocó nada en el editor.
