# Entrega front — Salario mínimo y auxilio por año (2026-12-14)

Aplica al front de **finca**: Configuración → Constantes legales, y el editor de liquidación de
Nómina. Contrato completo en [API_PARAMETRICAS.md](API_PARAMETRICAS.md) §14 y
[API_NOMINA.md](API_NOMINA.md) §5.1. Origen: auditoría del backend, hallazgo N5
([PLAN_CORRECCION_AUDITORIA_BACKEND.md](PLAN_CORRECCION_AUDITORIA_BACKEND.md), paso 2.5, §9).

**No hay cambios obligatorios.** Con el front actual todo sigue funcionando: el formulario de
constantes ya muestra el primer error de `errors` y el editor de liquidación ya pinta
`advertencias[]`. Lo de abajo es para que el usuario entienda qué pasa.

Las rutas de archivos son las del repo del front (`src/…`).

## Qué cambió en el backend

`salario_minimo_vigente` y `auxilio_transporte` son los del año `anio_vigente`. Hasta ahora todo se
calculaba con esos dos valores, fuera del año que fuera. Ahora:

- Lo que es **del año vigente** de la finca se calcula igual que antes.
- Lo que es **de otro año** se calcula con el salario mínimo y el auxilio legales de ese año:
  la nómina de diciembre liquidada en enero, las cesantías y sus intereses, una liquidación final
  con retiro en diciembre, la hora extra de una planilla de diciembre.

Con eso, en enero la finca puede subir sus constantes sin esperar a cerrar diciembre.

## A. Constantes legales: el año vigente ahora importa

`app/components/configuracion/ConstantesLegalesTab.tsx`

### Errores nuevos al guardar (422)

Solo salen cuando el **salario mínimo cambia**. Guardar el formulario sin tocarlo nunca los dispara.

| `code` | Cuándo |
|---|---|
| `ANIO_VIGENTE_VENCIDO` | Se sube el salario mínimo y el año vigente ya terminó (enero: se cambia el valor y se deja el año anterior) |
| `ANIO_VIGENTE_NO_COINCIDE` | El valor nuevo es el salario mínimo legal de otro año |

```json
{
  "message": "El año vigente es 2026 y ya terminó. Si el salario mínimo nuevo es el de 2027, cambie también el año vigente a 2027: lo de 2026 se sigue calculando con los valores legales de ese año.",
  "code": "ANIO_VIGENTE_VENCIDO",
  "errors": { "anio_vigente": ["El año vigente es 2026 y ya terminó. …"] },
  "anio_sugerido": 2027
}
```

El `handleSave` actual ya muestra ese mensaje en un toast. Mejoras sugeridas:

1. **Marcar el campo "Año vigente"** con el mensaje de `errors.anio_vigente[0]` en vez de solo el toast.
2. **Ofrecer el arreglo:** un botón "Cambiar el año a `{anio_sugerido}`" que ponga ese valor en el
   campo (sin guardar solo).
3. **Texto de ayuda bajo "Año vigente":** "Es el año del salario mínimo y el auxilio de transporte
   de abajo. Al empezar el año cambie los tres a la vez; lo del año anterior que falte por
   liquidar se calcula con los valores de ese año."

### Tipos

`src/api/configuracion.ts`: el error del `PUT` puede traer `anio_sugerido?: number` y los dos
`code` nuevos.

## B. Editor de liquidación: con qué valores se calculó

`app/pages/nomina/LiquidarColaborador.tsx`

`GET nomina-empleado/{id}/preview` trae un bloque nuevo (colaboradores propios; el preview de un
operario no lo tiene):

```json
"parametros_legales": {
  "anio": 2026,
  "anio_config": 2027,
  "salario_minimo": 1750905,
  "auxilio_transporte": 249095,
  "fuente": "TABLA_LEGAL"
}
```

| `fuente` | Significa | Aviso en `advertencias[]` |
|---|---|---|
| `TENANT_CONFIG` | La nómina es del año vigente de la finca (o la finca no tiene año): valores de la finca | — |
| `TABLA_LEGAL` | La nómina es de otro año: valores legales de ese año | `PARAMETROS_LEGALES_DE_OTRO_ANIO` |
| `TENANT_CONFIG_SIN_HISTORIAL` | Otro año del que no hay valores registrados: se usan los de la finca | `PARAMETROS_LEGALES_SIN_HISTORIAL` |

Los dos avisos traen `mensaje` y ya se pintan con el resto de `preview.advertencias`. Ninguno
bloquea.

Mejoras sugeridas:

1. **`PARAMETROS_LEGALES_SIN_HISTORIAL` con enlace** a Configuración → Constantes legales: es el
   aviso de enero, cuando la finca todavía no actualizó el año. Hasta que lo haga, las nóminas de
   enero se liquidan con los valores del año anterior (como pasaba siempre).
2. **Mostrar el salario mínimo usado** junto al complemento de salario mínimo, tomado de
   `parametros_legales.salario_minimo`, en vez de leer el de la configuración.

### Tipos

`src/api/nomina.ts`, en el tipo del preview:

```ts
parametros_legales?: {
  anio: number;
  anio_config: number | null;
  salario_minimo: number;
  auxilio_transporte: number;
  fuente: 'TENANT_CONFIG' | 'TABLA_LEGAL' | 'TENANT_CONFIG_SIN_HISTORIAL';
} | null;
```

## C. Lo que no cambia

- Los endpoints, los campos del formulario y los valores que devuelve `GET constantes-legales`.
- El cálculo de todo lo que es del año vigente de la finca.
- Nóminas y liquidaciones ya cerradas: conservan lo que guardaron.
- `NuevoColaboradorWizard.tsx` sigue proponiendo `salario_minimo_vigente` como salario base: es el
  del año vigente, que es el correcto para un contrato nuevo.

## D. Qué decirle a la finca

Al empezar el año: en Constantes legales cambie **año vigente, salario mínimo y auxilio de
transporte** en un solo guardado. No hace falta esperar a cerrar las nóminas de diciembre ni a
liquidar las cesantías: eso se sigue calculando con los valores del año anterior.
