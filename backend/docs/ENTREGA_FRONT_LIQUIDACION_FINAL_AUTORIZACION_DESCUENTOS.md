# Entrega front — Liquidación final: la autorización de descuentos ya no tumba el preview (2026-12-21)

Aplica al front de **finca**, módulo Liquidaciones → Liquidación final (formulario de captura y
simulación) y a un texto de Configuración → Constantes legales. Contrato en
[API_LIQUIDACIONES.md](API_LIQUIDACIONES.md) v1.16, §11.6 a §11.8 y tabla de bloqueantes.

## Qué cambió en el backend

**1. El preview ya no responde 422 por la autorización.** Antes, si había un préstamo marcado para
descontar (el formulario los marca todos al abrir) y la casilla "El trabajador autorizó estos
descuentos por escrito" estaba sin marcar, `POST liquidaciones/finales/preview` respondía 422
`DEDUCCION_SIN_AUTORIZACION`. El resultado: la tarjeta "Conceptos de liquidación" abría con un
aviso rojo y sin ningún concepto.

Ahora el preview responde **200 con el cálculo completo**. El descuento sale aplicado y la falta de
autorización llega como bloqueante:

```json
{
  "data": {
    "conceptos": {
      "deducciones": [
        {
          "codigo": "PRESTAMO", "nombre": "Préstamo PRE-2 — TELEVISOR", "ref_id": 3, "valor": 483250,
          "norma": "CST arts. 59, 149 y 151 (autorización escrita)",
          "detalle": { "saldo_pendiente": 483250, "cuotas_pendientes": 5, "autorizacion_escrita": false },
          "advertencias": [
            { "code": "DEDUCCION_SIN_AUTORIZACION", "mensaje": "Falta la autorización escrita del trabajador para este descuento (CST arts. 59, 149 y 151)." }
          ]
        }
      ]
    },
    "prestamos": [ { "prestamo_id": 3, "descontar": true, "valor": 483250, "autorizacion_escrita": false } ],
    "bloqueantes": [
      {
        "code": "DEDUCCION_SIN_AUTORIZACION",
        "mensaje": "Falta la autorización escrita del trabajador para este descuento: Préstamo PRE-2 — TELEVISOR. El cálculo los muestra descontados, pero la liquidación no se puede guardar ni aprobar sin ella (CST arts. 59, 149 y 151).",
        "forzable": false,
        "deducciones": [
          { "codigo": "PRESTAMO", "prestamo_id": 3, "nombre": "Préstamo PRE-2 — TELEVISOR", "valor": 483250, "saldo_pendiente": 483250 }
        ]
      }
    ]
  }
}
```

Una deducción manual sin su propia casilla llega igual, con
`{ "codigo": "OTRA_DEDUCCION", "indice": 0, "nombre": "Dotación no devuelta", "valor": 80000 }` en
`deducciones[]`. `indice` es la posición en `deducciones.otras[]` del payload.

**2. Guardar y aprobar siguen rechazando.** `POST liquidaciones/finales`, `PUT …/{id}` y
`POST …/{id}/aprobar` responden 422 `DEDUCCION_SIN_AUTORIZACION` y no guardan nada. Los campos de
siempre (`prestamo_id`, `saldo_pendiente` o `indice`, `nombre`) más uno nuevo, `deducciones[]`, con
todos los descuentos sin autorización:

```json
{
  "message": "Descontar el saldo de \"Préstamo PRE-2 — TELEVISOR\" exige autorización escrita del trabajador (CST arts. 59, 149 y 151): envíe deducciones.autorizacion_escrita = true.",
  "code": "DEDUCCION_SIN_AUTORIZACION",
  "prestamo_id": 3,
  "saldo_pendiente": 483250,
  "deducciones": [ { "codigo": "PRESTAMO", "prestamo_id": 3, "nombre": "Préstamo PRE-2 — TELEVISOR", "valor": 483250, "saldo_pendiente": 483250 } ]
}
```

**3. En la simulación es solo un aviso.** Con `tipo: SIMULACION` el mismo objeto llega en
`advertencias[]` y no en `bloqueantes[]`, porque una simulación nunca se guarda.

**4. La cita legal cambió.** Donde decía "CST arts. 149-150" ahora dice **"CST arts. 59, 149 y 151"**
(`norma` de las filas, `metodo_liquidacion`, la declaración impresa de la liquidación final y la del
comprobante de préstamo). El art. 150 habla de cuotas sindicales, cooperativas, seguridad social y
sanciones; no trata de préstamos.

No cambia el payload, ni el `calculo_hash`, ni ningún endpoint.

## Qué hacer en el front

Las rutas son de la copia local del front; los números de línea pueden haberse movido.

1. **Mostrar el bloqueante junto a la casilla.** Hoy `bloqueantes[]` solo se pinta en el diálogo de
   aprobar (`DialogosLiquidacion.tsx`). En el formulario, si `preview.bloqueantes` trae
   `DEDUCCION_SIN_AUTORIZACION`, mostrar su `mensaje` en la tarjeta Deducciones, pegado a la casilla
   "El trabajador autorizó estos descuentos por escrito" (`PanelesCaptura.tsx`). El aviso rojo de
   "Conceptos de liquidación" desaparece solo: el preview ya no falla por esto.
2. **No dejar guardar mientras esté.** Deshabilitar "Guardar" con ese bloqueante en el preview, con
   una ayuda corta ("Confirma la autorización escrita o desmarca los préstamos"). Si no se
   deshabilita, el 422 del guardado debe seguir mostrando su mensaje.
3. **Deducciones manuales.** Cada una tiene su casilla "Hay autorización escrita de este descuento".
   Con `deducciones[].indice` se puede marcar cuál falta.
4. **Filas del preview.** Si las filas de deducción pintan `advertencias[]` como lo hace
   `BloqueConcepto` con los devengados, el aviso por fila sale sin más cambios. Si no, basta el
   mensaje del punto 1.
5. **Simulación.** Nada que bloquear: el aviso llega con las demás advertencias.
6. **Textos con la cita vieja.** Cambiar "149 y 150" por "59, 149 y 151" en:
   - `pages/liquidaciones/final/comunes.ts` (~89): "Descontar exige la autorización escrita del
     trabajador (CST arts. 59, 149 y 151)."
   - `pages/liquidaciones/final/PanelesCaptura.tsx` (~296): "Los artículos 59, 149 y 151 del Código
     Sustantivo del Trabajo lo exigen. Sin esta casilla el sistema no deja guardar." (antes decía
     "no deja descontar"; ahora el cálculo sí lo muestra).
   - `components/configuracion/ConstantesLegalesTab.tsx` (~585): "…CST arts. 59, 149 y 151; el
     sistema la pide antes de guardar."
7. **Tipos** (`api/liquidacionFinal.ts`): `bloqueantes[].deducciones?` y `deducciones?` en el error
   422, con `{ codigo, prestamo_id?, indice?, nombre, valor, saldo_pendiente? }`.

Nada de esto es bloqueante para desplegar el backend. Con el front actual, el usuario ve el cálculo
con los préstamos descontados y, si guarda sin marcar la casilla, recibe el mensaje del 422 que ya
maneja hoy. Lo único que pierde hasta que salga el front es el aviso antes de guardar.

## Checklist

- [ ] El formulario abre con los conceptos calculados aunque la casilla esté sin marcar.
- [ ] `DEDUCCION_SIN_AUTORIZACION` del preview se muestra junto a la casilla, con su `mensaje`.
- [ ] "Guardar" queda deshabilitado mientras el preview traiga ese bloqueante.
- [ ] El 422 al guardar o aprobar muestra `message`.
- [ ] La simulación muestra el aviso como advertencia y no bloquea nada.
- [ ] Los tres textos citan "CST arts. 59, 149 y 151".
