# Entrega al front — Liquidar sin descontar salud o pensión

**Fecha:** 2026-12-30 · **Backend:** listo, sin desplegar · **Referencia:** [API_NOMINA.md](./API_NOMINA.md) §5.1, §5.3, §9.4 y §11

## Qué cambió

En el editor de liquidación de un colaborador, quien tenga el permiso puede **quitar** el descuento de salud, el de pensión o el del fondo de solidaridad, uno por uno. Al quitarlo, ese descuento queda en $0 y el neto sube en ese valor.

La ley obliga a hacer esos descuentos. Por eso el backend exige permiso propio y deja registrado qué se quitó, cuánto, quién y cuándo, más el motivo si se escribe (es opcional). El front tiene que hacer visible esa seriedad: no es un botón más.

Sin tocar nada, todo sigue igual que hoy. No aplica a operarios de terceros.

## Trabajo en el front

| # | Pantalla | Qué hacer |
|---|---|---|
| 1 | Editor de liquidación → Deducciones | Botón para quitar o restablecer cada deducción legal |
| 2 | Editor de liquidación | Volver a pedir el preview con la lista elegida |
| 3 | Editor de liquidación | Ofrecer el campo de motivo (opcional) |
| 4 | Editor de liquidación | Mandar la lista y el motivo al liquidar; manejar 403 y 422 |
| 5 | Detalle de la nómina | Marcar las filas que tienen algo excluido |
| 6 | Ver liquidación (ya liquidada) | Mostrar qué no se descontó y por qué |
| 7 | Usuarios → Permisos | Etiqueta del permiso nuevo |

### 1. Botón por cada deducción legal

Hoy la tarjeta "Deducciones" de `LiquidarColaborador.tsx` recorre `preview.conceptos_legales` y pinta nombre y valor. Cada concepto trae ahora tres campos más:

```json
{ "concepto_id": 1, "codigo": "SALUD", "nombre": "Descuento Salud (4%)", "porcentaje": 4, "base": 875452.5,
  "valor": 0, "clave": "SALUD", "excluido": true, "valor_no_descontado": 35018.1 }
```

- `clave`: lo que hay que mandar de vuelta (`SALUD`, `PENSION` o `FSP`).
- `excluido`: `true` si esa deducción no se está descontando.
- `valor`: lo que se descuenta. Es `0` cuando está excluida.
- `valor_no_descontado`: lo que se dejó de descontar.

El bloque `preview.exclusion_deducciones_legales` dice si el usuario puede usar el control:

```json
"exclusion_deducciones_legales": {
  "disponibles": ["SALUD", "PENSION"],
  "excluidas": ["SALUD"],
  "guardadas": [],
  "cambia": true,
  "total_no_descontado": 35018.1,
  "motivo": null,
  "decidido_por": null,
  "decidido_at": null,
  "puede_excluir": true,
  "permiso": "nomina.excluir_deducciones"
}
```

Qué pintar:

- **Fila normal** (`excluido: false`): como hoy. Si `puede_excluir` es `true`, un botón de quitar al lado del valor (ícono de papelera o "Quitar").
- **Fila excluida** (`excluido: true`): el nombre tachado o atenuado, el valor en `$0` y debajo "No se descuenta — $35.018 que mandaba la ley". Si `puede_excluir` es `true`, un botón "Restablecer".
- Si `puede_excluir` es `false`: ningún botón. La fila excluida se sigue viendo como excluida.
- El bloque puede no venir en un backend anterior al cambio: sin él, la tarjeta se pinta como hoy.

El aviso `DEDUCCIONES_LEGALES_EXCLUIDAS` ya llega en `advertencias[]` con su `mensaje`; `AdvertenciasBanner` lo muestra sin cambios. Conviene agregarle un título, por ejemplo "Deducciones de ley sin descontar".

### 2. Volver a pedir el preview

Al quitar o restablecer, pedir de nuevo el preview con la lista completa de claves excluidas:

```
GET /nomina-empleado/{id}/preview?excluir_deducciones_legales=SALUD,PENSION
GET /nomina-empleado/{id}/preview?excluir_deducciones_legales=          ← ninguna: descontar todo
```

- **Mandar el parámetro solo después de que el usuario toque un botón.** Sin el parámetro, el backend devuelve lo que la fila tiene guardado, que es lo correcto al abrir el editor.
- El parámetro convive con `aplicar_complemento_smlv`: mandar los dos cuando apliquen.
- La lista vacía es una decisión válida ("descontar todo") y hay que mandarla así, con el parámetro presente y vacío, cuando el usuario restablece la última.

El backend recalcula deducciones y neto; el front no suma nada a mano.

### 3. Campo de motivo (opcional)

El backend **no exige** motivo: se puede liquidar sin él. Aun así conviene ofrecer el campo, porque es lo único que explica la decisión a quien revise después. `exclusion_deducciones_legales.cambia` dice cuándo mostrarlo:

- `cambia: true` y `excluidas` no vacío → mostrar un campo de texto **opcional**, "Motivo para no descontar" (hasta 500 caracteres).
- `cambia: false` con algo excluido → es una decisión ya guardada. Mostrar quién y cuándo (`decidido_por`, `decidido_at`) y el `motivo` si lo tiene (puede venir `null`), en modo lectura.
- `cambia: true` y `excluidas` vacío → se está restableciendo. No hace falta el campo.

Al cambiar la lista sin escribir motivo, el motivo de la lista anterior no se conserva.

Texto sugerido junto al campo:

> La ley obliga a descontar salud y pensión. Esta decisión queda registrada con su nombre y la fecha.

### 4. Liquidar

Agregar al body de `POST /nomina-empleado/{id}/liquidar`, **solo si el usuario tocó el control**:

```json
{
  "excluir_deducciones_legales": ["SALUD"],
  "motivo_exclusion_deducciones": "Pensionado: ya no cotiza a salud por la finca"
}
```

- Si el usuario no tocó nada, **no mandar** `excluir_deducciones_legales`: el backend conserva lo guardado.
- `motivo_exclusion_deducciones` es opcional: mandarlo solo si el usuario escribió algo.
- Para restablecer todo, mandar `"excluir_deducciones_legales": []`.

Errores nuevos:

| Respuesta | Cuándo | Qué mostrar |
|---|---|---|
| 403 `PERMISSION_DENIED` con `permiso: "nomina.excluir_deducciones"` | Cambia la lista sin tener el permiso (también en el preview) | "No tienes permiso para cambiar las deducciones de ley." |
| 422 en `motivo_exclusion_deducciones` | El motivo pasa de 500 caracteres | El mensaje del backend, junto al campo |
| 422 en `excluir_deducciones_legales.N` | Clave desconocida | No debería ocurrir si se usan las `clave` del preview |
| 422 `EXCLUSION_DEDUCCIONES_INVALIDA` | Clave desconocida en el preview | Ídem |

La respuesta de liquidar trae la fila con `deducciones_legales_excluidas`, `deducciones_excluidas_motivo`, `deducciones_excluidas_por` y `deducciones_excluidas_at`.

### 5. Detalle de la nómina

Cada fila de `GET /nominas/{id}` trae:

```json
"deducciones_legales_excluidas": [
  { "clave": "SALUD", "codigo": "SALUD", "concepto_id": 1, "nombre": "Descuento Salud (4%)",
    "porcentaje": 4, "base": 875452.5, "valor_no_descontado": 35018.1 }
],
"deducciones_excluidas_motivo": "Pensionado: ya no cotiza a salud por la finca",
"deducciones_excluidas_por": 12,
"deducciones_excluidas_at": "2026-12-30T15:04:00.000000Z",
"decisor_exclusion_deducciones": { "id": 12, "name": "Julián R." }
```

`deducciones_legales_excluidas` en `null` = se descontó todo. Cuando trae algo, poner una marca en la fila ("Sin salud", "Sin salud ni pensión") con el autor y el motivo, si lo hay (`deducciones_excluidas_motivo` puede venir `null`), al pasar el cursor. Quien revisa la nómina antes de cerrarla tiene que verlo sin abrir fila por fila.

### 6. Ver liquidación

`GET /nomina-empleado/{id}/desprendible` trae un bloque nuevo. `deducciones[]` sigue trayendo solo lo que sí se descontó:

```json
"deducciones_legales_excluidas": {
  "lineas": [ { "clave": "SALUD", "nombre": "Descuento Salud (4%)", "porcentaje": 4, "base": 875452.5, "valor_no_descontado": 35018.1 } ],
  "total_no_descontado": 35018.1,
  "motivo": "Pensionado: ya no cotiza a salud por la finca",
  "decidido_por": "Julián R.",
  "decidido_at": "2026-12-30T15:04:00+00:00"
}
```

`null` cuando no hay nada excluido. En `VerLiquidacion.tsx`, mostrarlo bajo las deducciones como nota: "No se descontó salud ($35.018). Motivo: … — Julián R., 30 dic 2026".

El PDF que recibe el colaborador no cambia y no menciona la exclusión: simplemente no trae esa línea.

### 7. Permiso nuevo

`nomina.excluir_deducciones` aparece en la lista de permisos disponibles después del deploy. Etiqueta sugerida: **"Nómina: liquidar sin descontar salud o pensión"**. Los administradores lo reciben con el seeder; a un usuario normal hay que marcárselo.

## Tipos sugeridos (`api/nomina.ts`)

```ts
type ClaveDeduccionLegal = 'SALUD' | 'PENSION' | 'FSP';

interface ConceptoLegalPreview {
  // …campos actuales
  clave?: ClaveDeduccionLegal | null;
  excluido?: boolean;
  valor_no_descontado?: number;
}

interface ExclusionDeduccionesLegales {
  disponibles: ClaveDeduccionLegal[];
  excluidas: ClaveDeduccionLegal[];
  guardadas: ClaveDeduccionLegal[];
  cambia: boolean;
  total_no_descontado: number;
  motivo: string | null;
  decidido_por: string | null;
  decidido_at: string | null;
  puede_excluir: boolean;
  permiso: string;
}

// PreviewLiquidacion
exclusion_deducciones_legales?: ExclusionDeduccionesLegales;

// LiquidarPayload
excluir_deducciones_legales?: ClaveDeduccionLegal[];
motivo_exclusion_deducciones?: string;
```

## Lo que no cambia

- Devengado, subsidio de transporte, complemento de salario mínimo y base de cotización: iguales con o sin exclusión.
- Préstamos, bonificaciones y deducciones voluntarias.
- El desprendible en PDF y el enlace de WhatsApp.
- Las nóminas ya liquidadas.

## Orden de salida

1. Backend: `php artisan migrate` y `php artisan db:seed --class=AddNominaExcluirDeduccionesPermissionSeeder`.
2. Front con los puntos 1 a 4. Los puntos 5 a 7 pueden salir después.

El backend puede salir antes que el front: sin el front nadie puede quitar nada y todo se calcula como hoy.
