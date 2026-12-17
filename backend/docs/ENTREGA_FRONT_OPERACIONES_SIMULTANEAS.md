# Entrega front — Respuestas nuevas cuando dos operaciones se cruzan (2026-12-17)

Aplica al front de **finca**, módulos Liquidaciones (períodos), Novedades (ausencias) y Nómina
(quitar colaboradores y contratistas). Contrato en [API_LIQUIDACIONES.md](API_LIQUIDACIONES.md) §0,
[API_NOVEDADES.md](API_NOVEDADES.md) §0 y [API_NOMINA.md](API_NOMINA.md) §0. Origen: auditoría del
backend, hallazgo N10 ([PLAN_CORRECCION_AUDITORIA_BACKEND.md](PLAN_CORRECCION_AUDITORIA_BACKEND.md),
paso 2.3).

## Qué cambió en el backend

Varias acciones comprobaban el estado (período en borrador, novedad pendiente, fila sin liquidar)
antes de empezar a escribir. Si otra persona cambiaba ese estado en ese instante —o el mismo
usuario hacía doble clic—, las dos operaciones pasaban: se podía borrar un período recién
confirmado, aprobar una novedad recién rechazada o quitar de la nómina a alguien recién liquidado.
Ahora la segunda operación espera a la primera y decide con lo que quedó.

No cambia ningún payload ni ninguna respuesta exitosa. Los códigos de siempre llegan en los mismos
casos. Lo nuevo son las respuestas de abajo, que solo aparecen en esa coincidencia.

## Respuestas nuevas

| Endpoint | Respuesta | Cuándo |
|---|---|---|
| `PUT novedades/ausencias/{id}` | 409 `NOVEDAD_DESACTUALIZADA` `{campo, estado_actual}` | Mientras se editaba, la novedad cambió de estado, colaborador, fechas u horario (la aprobaron, la rechazaron, se cerró la nómina u otra persona la editó). No se guardó nada |
| `POST liquidaciones/periodos/{id}/colaboradores` | 409 `LIQUIDACION_PERIODO_MODIFICADO` | Las fechas del período cambiaron mientras se agregaban colaboradores. No se agregó ninguno |
| `DELETE novedades/ausencias/{id}`, `POST …/aprobar`, `POST …/rechazar`, `PUT …`, `POST …/documento` (y sus rutas `ausencias/{id}` de la planilla) | 404 `NOVEDAD_NO_ENCONTRADA` | Otra operación eliminó la novedad en ese instante |
| `PUT` / `DELETE liquidaciones/periodos/{id}`, `POST` / `DELETE …/colaboradores` | 404 `LIQUIDACION_PERIODO_NO_ENCONTRADO` | Otra operación eliminó el período en ese instante |
| `DELETE liquidaciones/periodos/{id}/colaboradores/{fila}` | 404 `LIQUIDACION_FILA_NO_ENCONTRADA` | Otra operación ya quitó esa fila (doble clic). Antes la segunda respondía 200 |
| `DELETE nomina-empleado/{id}` | 404 `NOMINA_EMPLEADO_NO_ENCONTRADO` | Otra operación ya quitó a ese colaborador (doble clic). Antes la segunda respondía 200 |
| `POST nominas/{id}/empleados`, `POST nominas/{id}/terceros`, `DELETE nomina-empleado/{id}`, `DELETE nominas/{id}/terceros/{tercero}` | 404 `NOMINA_NO_ENCONTRADA` | La nómina se eliminó en ese instante |

```json
{
  "message": "La novedad cambió mientras se editaba (otra persona la modificó, la aprobó o la nómina se cerró): vuelva a cargarla e inténtelo de nuevo.",
  "code": "NOVEDAD_DESACTUALIZADA",
  "campo": "estado",
  "estado_actual": "APROBADA"
}
```

Los 409 que ya existían pueden llegar ahora también en la coincidencia, con el mismo cuerpo de
siempre: `LIQUIDACION_PERIODO_CERRADO`, `AUSENCIA_ESTADO_INVALIDO`, `AUSENCIA_LIQUIDADA`,
`NOVEDAD_EN_NOMINA_CERRADA`, `NOMINA_CERRADA`, `EMPLEADO_LIQUIDADO`,
`OPERARIO_LIQUIDADO_EN_TERCERO`.

## Qué hacer en el front

Nada es bloqueante: si el front ya muestra `message` ante cualquier 4xx, el usuario lee qué pasó.
Para que además la pantalla quede al día:

1. **409 `NOVEDAD_DESACTUALIZADA` y `LIQUIDACION_PERIODO_MODIFICADO`:** mostrar `message`, volver a
   pedir el detalle (`GET novedades/ausencias/{id}` o `GET liquidaciones/periodos/{id}`) y dejar el
   formulario abierto con los datos nuevos. No reintentar solo: lo que el usuario quería guardar
   puede no tener sentido sobre el estado nuevo.
2. **Los 404 de la tabla:** tratarlos como "ya no está": cerrar el diálogo o el detalle y recargar
   el listado. En el doble clic de quitar, el resultado es el que el usuario quería; basta un aviso
   discreto o ninguno.
3. **Recomendado:** deshabilitar el botón mientras la petición está en curso en aprobar, rechazar,
   eliminar, quitar y confirmar. Evita la mayoría de estos casos antes de que lleguen al backend.
