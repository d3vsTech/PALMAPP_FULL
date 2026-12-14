# Entrega front — Conceptos de nómina: detalle para editar (2026-12-14)

Aplica al front de **finca**, Configuración → Conceptos de nómina, pantalla de editar un concepto
(`src/app/pages/configuracion/NuevoConceptoNomina.tsx`). Contrato completo en
[API_NOMINA.md](API_NOMINA.md) §8.3.

Las rutas de archivos son las del repo del front (`src/…`).

## Qué problema resuelve

Al abrir "Editar" sobre un concepto, la pantalla llama `GET /v1/tenant/nomina-conceptos/{id}`
(`nominaApi.conceptos.ver`). Esa ruta no existía en el backend: respondía **405 Method Not Allowed**,
salía el aviso "No se pudo cargar el concepto" y el formulario quedaba con los valores por defecto.

El backend ya tiene el endpoint.

## Compatibilidad

- **No hay cambio obligatorio en el front.** La respuesta tiene la forma que la pantalla ya espera
  (`{ data: NominaConcepto }`); con el backend desplegado, el formulario carga.
- Lo de "Ajustes recomendados" corrige fallos que ya estaban en la pantalla y que no se veían porque
  la carga nunca funcionaba.
- Sin migraciones. El listado, el select, crear, editar y eliminar no cambian.

## El endpoint

`GET /v1/tenant/nomina-conceptos/{id}`

Permiso: `nomina-conceptos.ver` **o** `nomina-conceptos.gestionar` (basta uno).

```json
{
  "data": {
    "id": 75, "tenant_id": 5, "codigo": "SALUD", "nombre": "Salud",
    "tipo": "APORTE_LEGAL", "subtipo": "SALUD",
    "operacion": "RESTA", "calculo": "PORCENTAJE",
    "valor_referencia": "4.0000", "base_calculo": "TOTAL_DEVENGADO",
    "aplica_a": "AMBOS", "es_obligatorio": true, "activo": true,
    "porcentaje_empleado": "4.00", "porcentaje_empresa": "8.50",
    "vigente_desde": "2022-12-31T05:00:00.000000Z", "vigente_hasta": null,
    "afecta_salario_minimo": false, "tipo_remuneracion": "REMUNERADO",
    "created_at": "2026-06-03T15:20:11.000000Z", "updated_at": "2026-06-03T15:20:11.000000Z",
    "en_uso": true,
    "eliminable": false
  }
}
```

Son los mismos campos de cada fila de `GET /nomina-conceptos`, más dos que solo vienen aquí:

| Campo | Qué dice |
|---|---|
| `en_uso` | Alguna nómina ya tiene este concepto. Es el caso en que `DELETE` responde 409 `CONCEPTO_EN_USO` |
| `eliminable` | `false` si está en uso o es obligatorio: el `DELETE` respondería 409 |

Detalles del formato:

- Los decimales llegan como **texto** (`"4.00"`, `"90000.0000"`), igual que en el listado.
- `vigente_desde` y `vigente_hasta` llegan como fecha-hora ISO. Para el `<input type="date">` se
  toman los primeros 10 caracteres; `aIso()` ya lo hace.
- No existe el campo `porcentaje` (el "legacy" del tipo): siempre llega `undefined`.

| Caso | Respuesta |
|---|---|
| El concepto no existe, es de otra finca o el id no es un número | 404 |
| El usuario no tiene ninguno de los dos permisos | 403 `PERMISSION_DENIED` |
| Sesión vencida o revocada | 401 (el interceptor de siempre) |

## Ajustes recomendados

### 1. Decidir "Porcentajes" o "Valor" por `calculo`, no por `tipo`

`esAporteODeduccionLegal(formData.tipo)` muestra el bloque de porcentajes para todo Aporte Legal y
Deducción Legal, y el de valor fijo para el resto. El tipo no determina cómo se calcula el concepto;
eso lo dice `calculo`, que hoy el formulario no lee. En el catálogo que trae cada finca hay cuatro
conceptos donde no coinciden:

| Concepto | `tipo` | `calculo` | Qué pasa hoy al editarlo |
|---|---|---|---|
| `EMBARGO` | `DEDUCCION_LEGAL` | `VALOR_FIJO` | Muestra porcentajes y no deja guardar: "Debes ingresar al menos un porcentaje" |
| `RETEFUENTE` | `DEDUCCION_LEGAL` | `FORMULA` | Igual que el anterior |
| `CUOTA_SINDICAL` | `DEDUCCION_VOLUNTARIA` | `PORCENTAJE` | Muestra el porcentaje como un valor en pesos |
| `BON_ANTIGUEDAD` | `BONIFICACION_FIJA` | `PORCENTAJE` | Igual que el anterior |

Qué hacer:

- Guardar `calculo` en el estado del formulario al cargar y usarlo, **al editar**, para elegir el
  bloque. `calculo` no se puede cambiar después de crear el concepto.
- Con `calculo = 'FORMULA'` no mostrar ninguno de los dos bloques ni exigir valor: ese concepto no
  tiene porcentaje ni monto que editar.
- Al crear, la regla actual puede seguir (el formulario deriva `calculo` del tipo).
- En `src/api/nomina.ts`, el tipo `NominaConcepto.calculo` admite solo `'PORCENTAJE' | 'VALOR_FIJO'`;
  falta `'FORMULA'`.

### 2. Si la carga falla, salir de la pantalla

Hoy el `catch` solo muestra el aviso y deja el formulario en modo edición con los valores por
defecto. Con un 404 (concepto borrado o enlace viejo) o un 403, lo coherente es avisar y volver a la
lista con `volverAConceptos(navigate)`.

### 3. Tipos

En `NominaConcepto` (`src/api/nomina.ts`) agregar como opcionales:

```ts
/** Solo en GET /nomina-conceptos/{id}. */
en_uso?: boolean;
eliminable?: boolean;
```

### 4. Opcional: usar `eliminable`

El botón de eliminar está en la lista (`ConceptosNominaTab.tsx`) y el listado **no** trae
`eliminable`, así que ahí todo sigue como hoy: se intenta y se muestra el 409. El campo sirve si se
agrega "Eliminar" a la pantalla de edición, o para mostrar ahí una nota del tipo "Este concepto ya
se usó en nóminas: no se puede eliminar".

## Campos de solo lectura al editar

El `PUT` ignora `codigo`, `tipo`, `subtipo`, `operacion` y `calculo`: se definen al crear. El
formulario ya deshabilita código y tipo, y no los envía. No hay nada que cambiar; queda anotado
para que no se habiliten por error.

## Cómo probar

1. Editar `SALUD`: cargan nombre, 4 % empleado, 8,5 % empresa y la vigencia.
2. Editar una bonificación de valor fijo (`AUX_ALIMENTACION`): carga el valor con separador de miles.
3. Editar `EMBARGO` y `CUOTA_SINDICAL`: con el ajuste 1, el primero muestra valor y el segundo
   porcentaje, y ambos dejan guardar.
4. Abrir `/configuracion/conceptos/editar?id=999999`: con el ajuste 2, avisa y vuelve a la lista.
5. Con un usuario sin permisos de conceptos: 403, mismo comportamiento que el punto anterior.

## Para tener en cuenta: el permiso de la ruta

En `src/app/routes.tsx` las rutas `configuracion/conceptos/nuevo` y `configuracion/conceptos/editar`
piden `configuracion.editar`. El backend, para conceptos, pide `nomina-conceptos.ver` o
`nomina-conceptos.gestionar` (es la excepción documentada en API_PARAMETRICAS, para que el rol
Contador gestione conceptos sin acceso al resto de Configuración). Un usuario con
`configuracion.editar` pero sin permisos de conceptos entra a la pantalla y recibe 403 al cargar; uno
con `nomina-conceptos.gestionar` pero sin `configuracion.editar` no llega a la pantalla. Conviene que
esas dos rutas usen los permisos de conceptos.
