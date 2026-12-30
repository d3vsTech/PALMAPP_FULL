# Entrega al front — Subsidio de transporte por colaborador

**Fecha:** 2026-12-30 · **Backend:** listo, sin desplegar · **Referencia:** [API_NOMINA.md](./API_NOMINA.md) §9.3 y §5.1 · [API_COLABORADORES.md](./API_COLABORADORES.md) §3

## Qué cambió

El campo **"Subsidio de transporte"** (Sí / No) de la ficha del colaborador ya decide si la nómina se lo paga. Antes se guardaba pero la nómina lo ignoraba: le pagaba el subsidio a todo el que ganara hasta dos salarios mínimos.

- **Sí**: la nómina lo paga si además el colaborador está bajo el tope de dos salarios mínimos y tiene días con derecho en el período. Igual que hasta hoy.
- **No**: la nómina no lo paga. Es para quien vive en la finca o recibe el transporte de la empresa.

No cambia ningún endpoint ni ningún campo existente. El preview trae dos campos nuevos.

## Trabajo en el front

| # | Pantalla | Qué hacer | Prioridad |
|---|---|---|---|
| 1 | Nuevo colaborador | El campo debe nacer en **"Sí"** | **Obligatorio, antes del deploy del backend** |
| 2 | Nuevo / editar colaborador | Texto de ayuda bajo el campo | Recomendado |
| 3 | Editor de liquidación | Mostrar por qué el subsidio sale en $0 | Recomendado |

### 1. El formulario de alta nace en "No" — debe nacer en "Sí"

En `NuevoColaboradorWizard.tsx` el estado inicial del formulario trae `aplicaSubsidioTransporte: false`. Mientras la nómina ignoraba el campo no importaba; ahora, cada colaborador que se cree sin tocar ese campo queda **sin subsidio**.

Cambiar el valor inicial a `true`. Es el mismo valor por defecto del backend (`subsidio_transporte` omitido = `true`) y el que la edición ya asume cuando el dato no llega.

La regla general es que la mayoría lo recibe y el "No" es la excepción, así que el formulario debe obligar a elegir "No" a propósito, no al revés.

### 2. Texto de ayuda bajo el campo

Hoy el campo no dice qué consecuencia tiene. Sugerido, bajo el selector:

> Con "No", la nómina no le paga subsidio de transporte. Úselo solo si vive en la finca o la empresa le da el transporte.

### 3. Editor de liquidación: por qué el subsidio sale en $0

`GET /nomina-empleado/{id}/preview` devuelve dos campos nuevos junto a `subsidio_transporte`:

```json
{
  "subsidio_transporte": 0,
  "dias_auxilio_transporte": 15,
  "subsidio_transporte_estado": "NO_APLICA_COLABORADOR",
  "subsidio_transporte_mensaje": "No se paga: la ficha del colaborador tiene el subsidio de transporte en \"No\"."
}
```

| `subsidio_transporte_estado` | Significado |
|---|---|
| `APLICA` | Se paga. `subsidio_transporte_mensaje` llega en `null`. |
| `NO_APLICA_COLABORADOR` | La ficha del colaborador está en "No". |
| `NO_APLICA_TOPE` | Gana más de dos salarios mínimos. |
| `NO_APLICA_FINCA` | La finca no tiene auxilio de transporte configurado. |
| `SIN_DIAS` | No tiene días con derecho en el período. |

Hoy la línea se pinta como "Subsidio de transporte · 15 días — $0", que no explica nada. Sugerido:

- Si `subsidio_transporte_mensaje` no es `null`: ocultar el "· N días" y mostrar el mensaje en texto atenuado bajo la línea. El texto ya viene listo en español; no hace falta mapear el código.
- Si es `null`: dejar la línea como está.

Los dos campos pueden no venir en un backend anterior al cambio: tratarlos como opcionales.

Tipos sugeridos para `PreviewLiquidacion` en `api/nomina.ts`:

```ts
subsidio_transporte_estado?: 'APLICA' | 'NO_APLICA_COLABORADOR' | 'NO_APLICA_TOPE' | 'NO_APLICA_FINCA' | 'SIN_DIAS';
subsidio_transporte_mensaje?: string | null;
```

## Lo que no cambia

- El contrato de `POST/PUT /colaboradores`: `subsidio_transporte` sigue siendo boolean opcional.
- El desprendible, el detalle de la liquidación, el listado de nóminas y el historial del colaborador: leen el valor guardado, que ya viene correcto.
- Las nóminas ya liquidadas: conservan lo que pagaron. Cambiar la ficha no reliquida nada.

## Orden de salida

1. Revisar en producción quién quedó en "No" sin querer y corregir las fichas (`verificacion_subsidio_transporte_colaboradores.sql`, en la raíz del backend).
2. Publicar el front con el punto 1.
3. Desplegar el backend.

Si el backend sale antes que el punto 1, los colaboradores que se creen en ese intervalo quedan sin subsidio.
