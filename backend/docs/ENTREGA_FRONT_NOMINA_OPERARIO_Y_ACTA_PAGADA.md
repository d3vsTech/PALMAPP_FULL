# Entrega front — Nómina: operarios sin desprendible y acta PAGADA (2026-12-14)

Aplica al front de **finca**, módulo Nómina. Contrato completo en [API_NOMINA.md](API_NOMINA.md)
§5.2, §6.5 y §7. Origen: auditoría del backend, hallazgos N1 y N3
([PLAN_CORRECCION_AUDITORIA_BACKEND.md](PLAN_CORRECCION_AUDITORIA_BACKEND.md), pasos 1.6 y 1.7).

Las rutas de archivos son las del repo del front (`src/…`).

## A. La fila de un operario de contratista no tiene desprendible

### Qué cambió en el backend

Un operario no tiene contrato laboral ni deducciones: lo que se le liquida se le paga al
contratista en su acta. Los endpoints que parten de su fila respondían **500**; ahora responden
**409 `DESPRENDIBLE_NO_APLICA_OPERARIO`** y dicen dónde está el documento equivalente.

| Endpoint | Antes | Ahora |
|---|---|---|
| `GET nomina-empleado/{id}/desprendible` | 500 | 409 |
| `GET nomina-empleado/{id}/desprendible/pdf` | 500 | 409 |
| `POST nomina-empleado/{id}/desprendible/whatsapp` | 200 con una URL que al abrirla daba 500 | 409, sin URL |
| `GET nomina-empleado/{id}/resumen-trabajo` | 500 | 409 |

```json
{
  "message": "Esta fila es de un operario de contratista: no tiene desprendible de pago. Su liquidación está en el acta del contratista.",
  "code": "DESPRENDIBLE_NO_APLICA_OPERARIO",
  "nomina_empleado_id": 46,
  "nomina_id": 12,
  "tercero_id": 2,
  "operario_id": 3,
  "enlaces": {
    "acta": "nominas/12/terceros/2",
    "acta_pdf": "nominas/12/terceros/2/acta/pdf",
    "detalle_operario": "nominas/12/terceros/2/operarios/3/detalle"
  }
}
```

### Qué debe ajustar el front

1. **Después de liquidar a un operario, no ir al desprendible (obligatorio).**
   `app/pages/nomina/LiquidarColaborador.tsx`, al final del guardado:

   ```ts
   navigate(`/nomina/${nominaId}/desprendible/${nominaEmpleadoId}`);
   ```

   Esa navegación se hace también cuando la fila es de un operario, y es la que hoy termina en
   error. Para un operario debe ir al acta de su contratista, que ya tiene ruta:

   ```ts
   if (esOperario) {
     navigate(`/nomina/${nominaId}/tercero/${preview.empleado.tercero.id}/liquidar`);
   } else {
     navigate(`/nomina/${nominaId}/desprendible/${nominaEmpleadoId}`);
   }
   ```

2. **`DesprendiblePago.tsx`: redirigir si llega el 409 (obligatorio).** Hoy muestra un toast de
   error y deja la pantalla vacía. Si alguien llega por URL directa o por un enlace viejo:

   ```ts
   .catch((err: ApiError) => {
     if (err.code === 'DESPRENDIBLE_NO_APLICA_OPERARIO') {
       // nomina_id y tercero_id vienen en el cuerpo del 409
       navigate(`/nomina/${err.nomina_id}/tercero/${err.tercero_id}/liquidar`, { replace: true });
       return;
     }
     toast.error(err.message ?? 'Error al cargar desprendible');
   })
   ```

   Si `ApiError` no expone los campos extra del cuerpo, hay que pasarlos (igual que ya se hace con
   `code`).

3. **Resumen de trabajo del operario (recomendado).** `LiquidarColaborador.tsx` pide
   `resumen-trabajo` también para operarios y traga el error en un `catch` vacío. Seguirá sin
   romper (ahora recibe 409 en vez de 500), pero el resumen nunca llega. El desglose real del
   operario es `GET nominas/{nomina}/terceros/{tercero}/operarios/{operario}/detalle`
   (`{ cosecha: [], jornales: [] }`, API_NOMINA §7.4). **No tiene la misma forma** que
   `resumen-trabajo`: si se quiere mostrar, hay que pintarlo aparte; si no, quitar la llamada.

4. **Botones de desprendible, PDF y WhatsApp.** No ofrecerlos en filas de operario. Una fila es de
   operario cuando `operario_id !== null` (en el preview, `empleado.tercero != null`). No usar
   `salario_tipo` de la fila para esto: en los listados un operario viene con `"VARIABLE"`, no con
   `null` (la documentación lo mostraba mal y ya se corrigió).

5. **Catálogo de códigos.** Agregar a `NominaErrorCodes` en `src/api/nomina.ts`:
   `DESPRENDIBLE_NO_APLICA_OPERARIO` y `ACTA_PAGADA_TOTAL_DIFIERE`.

## B. Acta de contratista PAGADA

### Qué cambió en el backend

| Situación | Antes | Ahora |
|---|---|---|
| Agregar o eliminar un descuento en un acta PAGADA (nómina abierta) | Se aceptaba y cambiaba el total después del giro | **409 `ACTA_TERCERO_YA_PAGADA`** |
| Registrar el pago | No se guardaba cuánto se giró | El acta guarda `monto_pagado` |
| Reliquidar un acta PAGADA (nómina abierta) | Recalculaba en silencio | Sigue permitido; si el total cambió, avisa con `ACTA_PAGADA_TOTAL_DIFIERE` |
| Registrar el pago con el body vacío | 500 | 200 |

Campos nuevos, en `GET terceros-actas` (cada fila) y dentro de `acta` en el detalle, liquidar,
descuentos y registrar-pago:

```json
"monto_pagado": 3661300.00,
"diferencia_con_pagado": 190000.00
```

- `monto_pagado`: lo que valía el acta cuando se registró el pago. No cambia más.
- `diferencia_con_pagado`: `total_a_transferir − monto_pagado`. `0` = el acta vale lo que se pagó.
  Positivo = falta girar. Negativo = se giró de más.
- Los dos son `null` en un acta sin pagar y en las pagadas antes de este cambio.

`POST …/liquidar` trae además `advertencias` (siempre presente, `[]` si no hay nada):

```json
"advertencias": [
  { "code": "ACTA_PAGADA_TOTAL_DIFIERE",
    "mensaje": "El acta ya está PAGADA por $3.661.300,00, pero su total ahora es $3.851.300,00: faltan $190.000,00 por girar al contratista.",
    "monto_pagado": 3661300.00, "total_a_transferir": 3851300.00, "diferencia": 190000.00 }
]
```

### Qué debe ajustar el front

1. **Descuentos: nada que cambiar.** `LiquidarTerceroDetalle.tsx` ya calcula
   `puedeEditar = !nominaCerrada && !estaPagada` y oculta agregar/eliminar descuento en un acta
   pagada. El 409 nuevo solo llega si dos personas trabajan a la vez sobre la misma acta; conviene
   manejarlo igual que en "Registrar pago" (ya se trata `ACTA_TERCERO_YA_PAGADA` ahí): mostrar el
   `message` y recargar el acta.

2. **Mostrar la advertencia al recalcular (obligatorio).** En `calcularActa`, después del
   `POST …/liquidar`, mostrar `advertencias[].mensaje` como aviso (no como error) y dejarlo visible:
   es dinero que quedó descuadrado con el contratista.

3. **Marcar el acta descuadrada (recomendado).** Cuando `acta.diferencia_con_pagado` no es `0` ni
   `null`, mostrar junto al estado "Pagado" el valor pagado y la diferencia
   ("Pagado $3.661.300 · faltan $190.000"), en el detalle y en la lista de contratistas
   (`LiquidarTerceros.tsx`). El PDF del acta ya lo imprime así.

4. **Tipos.** Agregar `monto_pagado: number | null` y `diferencia_con_pagado: number | null` a los
   tipos del acta y de la fila del listado en `src/api/nomina.ts`, y `advertencias` a la respuesta
   de liquidar.

5. **Advertir antes de pagar (recomendado).** Como después del pago ya no se pueden tocar los
   descuentos, el diálogo de "Registrar pago" puede decirlo: "Después de registrar el pago no se
   podrán agregar ni quitar descuentos."

## C. Sin cambios para el front

- **Bonificaciones (N7).** Si la finca había borrado el concepto `BONIFICACION` del catálogo, la
  bonificación escrita al liquidar se perdía sin aviso. Ahora el backend recrea el concepto. Mismo
  body, misma respuesta.
- **Horas extra (S9).** `POST operaciones/{id}/horas-extra` rechaza con 422 en `tipo_hora_extra_id`
  un tipo que no es de la finca. El front siempre envía tipos del catálogo de la finca.

## Despliegue

El backend trae **una migración** (`nomina_tercero.monto_pagado`). El front puede salir después:
nada de lo anterior rompe una pantalla que hoy funcione. Lo único urgente es el punto A.1, que
quita el error que ve el usuario al terminar de liquidar a un operario; con el backend nuevo y el
front viejo, esa pantalla muestra el mensaje del 409 en un toast en lugar de un error genérico.
