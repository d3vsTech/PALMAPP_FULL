# Entrega al front — Detalle de nómina: dominicales y festivos en las filas pendientes

**Fecha:** 2026-12-02
**Endpoint:** `GET /api/v1/tenant/nominas/{id}`
**Pantalla:** tabla de colaboradores del detalle de la nómina (columnas Colaborador · Tipo · Salario base · Neto proyectado · Estado)
**Referencia del contrato:** `docs/API_NOMINA.md` §2.4

> **Actualizado el 2026-12-30.** Las secciones 4 y 5 quedaron reemplazadas por [ENTREGA_FRONT_NOMINA_CIFRAS_UNIFICADAS.md](./ENTREGA_FRONT_NOMINA_CIFRAS_UNIFICADAS.md): la proyección ya sale del preview de la fila, el FIJO descuenta días, incluye el complemento a salario mínimo y el bloque `proyeccion` trae el neto.

---

## 1. Qué cambió

En las filas con `estado: "PENDIENTE"`, la columna **Salario base** mostraba solo jornales + cosecha. Ahora incluye también el descanso remunerado del colaborador a destajo: dominicales, festivos y el recargo por descanso trabajado.

Son dos cambios en `data.empleados[]`:

| Campo | Antes | Ahora |
|---|---|---|
| `salario_base` (fila pendiente) | jornales + cosecha | jornales + cosecha + dominicales + festivos + recargo dominical |
| `proyeccion` | no existía | objeto con el desglose (fila pendiente) o `null` (fila liquidada) |

El cambio es aditivo: no se quitó ni se renombró ningún campo.

## 2. Qué tiene que hacer el front

1. **Columna "Salario base": nada.** Sigue leyendo `salario_base`; el valor ya llega con el descanso sumado.
2. **Opcional — mostrar el desglose.** Si se quiere un tooltip o una fila expandible con "de dónde sale" el valor, leer `proyeccion` (§3).
3. **No leer `total_dominicales` ni `total_festivos` de la raíz de la fila para una pendiente.** Esos campos son lo guardado en base de datos y valen `"0.00"` hasta que la fila se liquida. Para la fila pendiente el dato está en `proyeccion`.
4. **Tolerar `proyeccion: null`.** Es el valor normal en toda fila liquidada.

## 3. El bloque `proyeccion`

Fila pendiente de un colaborador a destajo (valores ilustrativos):

```json
{
  "id": 921,
  "salario_tipo": "VARIABLE",
  "estado": "PENDIENTE",
  "salario_base": "672727.90",
  "total_dominicales": "0.00",
  "total_festivos": "0.00",
  "proyeccion": {
    "total_jornales": 120000.00,
    "total_cosecha": 444727.90,
    "total_dominicales": 72000.00,
    "total_festivos": 36000.00,
    "total_recargo_dominical": 0.00,
    "total_ganado": 672727.90
  }
}
```

| Campo | Tipo | Significado |
|---|---|---|
| `total_jornales` | number | Jornales aprobados del rango |
| `total_cosecha` | number | Cosecha aprobada del rango |
| `total_dominicales` | number | Descanso dominical remunerado |
| `total_festivos` | number | Descanso remunerado de festivos |
| `total_recargo_dominical` | number | Recargo por haber trabajado un domingo o festivo |
| `total_ganado` | number | Suma de los cinco anteriores; es el mismo valor de `salario_base` |

Dos detalles de formato:

- Los campos de `proyeccion` llegan como **número**. `salario_base` y las demás columnas de la fila siguen llegando como **string** con dos decimales (`"672727.90"`), igual que siempre.
- `total_ganado` y `salario_base` son el mismo valor; no hay que sumarlos.

## 4. Qué trae cada tipo de fila

| Fila | `salario_base` | `proyeccion` |
|---|---|---|
| Pendiente · VARIABLE (destajo) | jornales + cosecha + descanso | con dominicales, festivos y recargo calculados |
| Pendiente · FIJO | salario del período (sin cambio) | `total_ganado` = ese salario; jornales, cosecha y los tres de descanso en `0` |
| Pendiente · operario de tercero | jornales + cosecha (sin cambio) | los tres de descanso en `0` |
| Liquidada (cualquiera) | lo guardado al liquidar | `null` |

Por qué el FIJO y el operario van en cero: el descanso del FIJO ya está dentro de su salario, y el acta del contratista no liquida dominicales.

## 5. Qué NO incluye la proyección

`salario_base` de una fila pendiente es una vista rápida de lo ganado, no la liquidación. Quedan por fuera:

- el complemento a salario mínimo (se decide por fila al liquidar),
- ausencias, incapacidades y vacaciones,
- horas extra y recargos nocturnos,
- auxilio de transporte y deducciones.

Todo eso sigue saliendo del preview de la fila (`API_NOMINA.md` §5.1). Los valores `total_dominicales`, `total_festivos` y `total_recargo_dominical` de `proyeccion` coinciden con los campos del mismo nombre de ese preview, así que el número de la tabla y el del editor de liquidación no se contradicen.

## 6. Efecto visible en la pantalla

- En los colaboradores **VARIABLE** pendientes, "Salario base" sube en el valor de sus dominicales y festivos. Los que no tengan descanso pagado en el período (por ejemplo, perdieron el dominical por una falta) quedan igual.
- **FIJO** y operarios: sin cambio.
- "Neto proyectado" no cambia: este ajuste no toca ese cálculo.
- El endpoint hace más trabajo por cada VARIABLE pendiente. Si la carga del detalle se nota más lenta en nóminas grandes, avisar a backend.

## 7. Cómo probarlo

1. Abrir una nómina en borrador con colaboradores a destajo que hayan trabajado la semana completa.
2. En una fila VARIABLE pendiente, verificar que `salario_base` = `proyeccion.total_ganado` y que es mayor que `total_jornales + total_cosecha` de la proyección cuando hay dominical o festivo en el rango.
3. Abrir el editor de liquidación de esa misma fila y comparar: `total_dominicales` y `total_festivos` del preview deben ser iguales a los de `proyeccion`.
4. Liquidar la fila y recargar el detalle: `proyeccion` pasa a `null` y `total_dominicales` / `total_festivos` de la raíz dejan de ser `"0.00"`.
