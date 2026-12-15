# Entrega front — Préstamos: 409 cuando la cuota ya no está pendiente (2026-12-15)

Aplica al front de **finca**, módulos Nómina (liquidar colaborador) y Préstamos (abonos). Contrato
en [API_PRESTAMOS.md](API_PRESTAMOS.md) §0 y §8.2, y [API_NOMINA.md](API_NOMINA.md) (tabla de
errores). Origen: auditoría del backend, hallazgo N4
([PLAN_CORRECCION_AUDITORIA_BACKEND.md](PLAN_CORRECCION_AUDITORIA_BACKEND.md), paso 2.1).

## Qué cambió en el backend

Si dos operaciones aplicaban la misma cuota de un préstamo casi al mismo tiempo (dos nóminas del
mismo colaborador, o una nómina y un abono directo), las dos pasaban: al colaborador se le
descontaba dos veces y el saldo del préstamo bajaba una sola. Ahora la segunda se rechaza y no
guarda nada.

No cambia ningún payload ni ninguna respuesta exitosa. Solo hay dos respuestas de error nuevas, y
solo aparecen en esa coincidencia.

| Endpoint | Código nuevo | Cuándo |
|---|---|---|
| `POST nomina-empleado/{id}/liquidar`, `PUT nomina-empleado/{id}/liquidacion` | 409 `CUOTA_YA_APLICADA` | Una cuota del payload (`prestamo_cuota_id`) fue aplicada o reprogramada por otra operación mientras se liquidaba. La fila queda como estaba |
| `POST prestamos/{id}/abonos` (sin `saldar`) | 409 `CUOTA_YA_APLICADA` | La cuota que se iba a abonar la aplicó otra operación en ese instante. No se registró el abono |
| Los tres anteriores | 409 `PRESTAMO_NO_VIGENTE` | El préstamo se pagó o canceló en ese instante. El mismo código sigue llegando con 422 en los casos de siempre |

```json
{
  "message": "La cuota #3 del préstamo #12 ya no está pendiente: otra operación la aplicó o la reprogramó. Recargue y vuelva a intentarlo.",
  "code": "CUOTA_YA_APLICADA",
  "prestamo_cuota_id": 87,
  "prestamo_id": 12
}
```

## Qué hacer en el front

1. **Liquidar colaborador:** tratar `CUOTA_YA_APLICADA` igual que ya se trata
   `PRESTAMO_CUOTA_NO_PENDIENTE` (ver
   [ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md](ENTREGA_FRONT_PRESTAMO_APLICADO_POR_DEFECTO.md)):
   mostrar `message` y recargar el preview. El preview nuevo ya no propone esa cuota.
2. **Abono directo:** ante un 409, mostrar `message`, cerrar el diálogo y recargar el préstamo y su
   historial. No reintentar solo: el abono siguiente caería sobre la cuota que sigue, y eso lo debe
   decidir el usuario al ver el historial actualizado.
3. Si el manejo de errores es por estado HTTP y no por `code`, revisar que el 409 de estos
   endpoints muestre `message` y no un error genérico.

Nada de esto es bloqueante: mientras el front no salga, el usuario ve el mensaje del 409 con el
manejo de errores que tenga hoy.

## Checklist

- [ ] `CUOTA_YA_APLICADA` al liquidar muestra `message` y recarga el preview.
- [ ] `CUOTA_YA_APLICADA` / `PRESTAMO_NO_VIGENTE` (409) al abonar muestra `message` y recarga el préstamo.
- [ ] El diálogo de abono no reintenta automáticamente tras un 409.
