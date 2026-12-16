# Entrega front — Nómina: 409 al cerrar si una fila se liquidó con otras novedades (2026-12-16)

Aplica al front de **finca**, módulo Nómina (liquidar colaborador, paso 4 y cierre). Contrato en
[API_NOMINA.md](API_NOMINA.md) §3.6, §5.3 y §6.1 (paso 3-sexies). Origen: auditoría del backend,
hallazgo N2 ([PLAN_CORRECCION_AUDITORIA_BACKEND.md](PLAN_CORRECCION_AUDITORIA_BACKEND.md), paso 2.2).

## Qué cambió en el backend

Al cerrar una nómina, las horas extra y ausencias aprobadas del período quedan marcadas como
pagadas en esa nómina. Si alguna se aprobaba **después** de liquidar la fila del colaborador (una
ausencia que nace aprobada, o una planilla en borrador que se aprueba tarde y aprueba sus horas
extra), el cierre la marcaba igual: quedaba como pagada sin haber entrado al desprendible.

Ahora el cierre lo detecta y no cierra hasta que esas filas se vuelvan a liquidar.

No cambia ningún payload ni ninguna respuesta exitosa. Hay un código de error nuevo, que llega por
tres sitios:

| Dónde | Cómo llega |
|---|---|
| `POST nominas/{id}/cerrar` | 409 con el cuerpo de abajo |
| `POST nomina-empleado/{id}/liquidar`, `PUT nomina-empleado/{id}/liquidacion`, `POST nominas/{id}/terceros/{tercero}/liquidar` | 200 como siempre; el bloqueo viaja en `cierre_automatico { cerrada: false, code, message, detalle }` y `detalle` trae `nomina_empleado_ids[]` y `colaboradores[]` |
| `GET nominas/{id}/paso-4-checklist` | Una entrada en `data.bloqueos_cierre[]` con el mismo cuerpo |

```json
{
  "message": "1 colaborador(es) se liquidaron con horas extra o ausencias que ya no coinciden con las de hoy: Carlos Martínez (1 hora extra nueva y 1 ausencia modificada). Vuelva a liquidar esos colaboradores antes de cerrar; si no, esas novedades quedarían marcadas como pagadas sin haberse pagado.",
  "code": "NOVEDADES_DESACTUALIZADAS_EN_NOMINA",
  "nomina_empleado_ids": [431],
  "colaboradores": [
    {
      "nomina_empleado_id": 431,
      "empleado_id": 58,
      "nombre_completo": "Carlos Martínez",
      "documento": "1001",
      "liquidado_at": "2026-10-16T09:12:40-05:00",
      "resumen": "1 hora extra nueva y 1 ausencia modificada",
      "horas_extra": [
        { "id": 912, "cambio": "AGREGADA", "fecha": "2026-10-07", "codigo": "HED", "cantidad_horas": 2, "operacion_id": 377 }
      ],
      "ausencias": [
        {
          "id": 204, "cambio": "MODIFICADA", "numero": "NOV-2026-031", "tipo": "CALAMIDAD_DOMESTICA",
          "fecha_inicio": "2026-10-06", "fecha_fin": "2026-10-09", "origen": "NOVEDADES",
          "enlaces": { "detalle": "novedades/ausencias/204" }
        }
      ],
      "enlaces": { "reliquidar": "nomina-empleado/431/liquidar" }
    }
  ]
}
```

- `horas_extra[]` y `ausencias[]` traen **solo lo que cambió** desde que se liquidó la fila, no
  todas las novedades del colaborador.
- `cambio` vale `AGREGADA` (se aprobó después), `MODIFICADA` (se editó después) o `RETIRADA` (se
  rechazó o se borró después). Una `RETIRADA` solo trae `id` y `cambio`: ya no hay más que mostrar.
- `resumen` es la frase lista para mostrar junto al nombre.
- **No trae `forzable`.** Enviar `forzar: true` al cerrar no lo salta.

## Qué hacer en el front

1. **Cierre automático (tras liquidar la última fila):** si `cierre_automatico.code` es
   `NOVEDADES_DESACTUALIZADAS_EN_NOMINA`, mostrar `message` y ofrecer "Volver a liquidar" para cada
   fila de `detalle.nomina_empleado_ids`. Es el mismo manejo que ya existe para
   `VACACIONES_DESACTUALIZADAS_EN_NOMINA`, que trae la misma clave.
2. **Paso 4 (checklist):** pintar la entrada de `bloqueos_cierre[]` con la lista de colaboradores,
   su `resumen` y un botón "Volver a liquidar" que abra el editor de esa fila
   (`colaboradores[].enlaces.reliquidar`). Sin botón "Cerrar de todas formas".
3. **Botón Cerrar manual:** ante el 409, lo mismo que en el punto 2.
4. **Al volver a liquidar:** no hay que enviar nada distinto. El preview de la fila ya muestra las
   novedades de hoy; al guardar, la fila queda al día. Si era la última desactualizada, esa misma
   respuesta trae `cierre_automatico.cerrada: true`.
5. Si se quiere, enlazar cada ausencia con su detalle (`ausencias[].enlaces.detalle`) para que el
   liquidador vea qué se registró.

Nada de esto es bloqueante para desplegar el backend: mientras el front no salga, el usuario ve el
`message` del 409 con el manejo de errores que tenga hoy, y el mensaje ya dice a quién volver a
liquidar.

## Qué no cambia

- El preview y la respuesta de liquidar tienen la misma forma. La huella que guarda cada fila es
  interna y no viaja.
- Las nóminas ya cerradas no se tocan.
- Una fila liquidada antes de este despliegue no bloquea nunca por este motivo, aunque la nómina
  siga abierta. Para que quede protegida basta volver a liquidarla.

## Checklist

- [ ] `cierre_automatico.code = NOVEDADES_DESACTUALIZADAS_EN_NOMINA` muestra `message` y ofrece volver a liquidar las filas de `detalle.nomina_empleado_ids`.
- [ ] El paso 4 pinta el bloqueo con `colaboradores[].resumen` y el botón por colaborador.
- [ ] El 409 de `POST nominas/{id}/cerrar` con este código no ofrece "forzar".
- [ ] Tras volver a liquidar la última fila señalada, la pantalla refleja la nómina cerrada.
