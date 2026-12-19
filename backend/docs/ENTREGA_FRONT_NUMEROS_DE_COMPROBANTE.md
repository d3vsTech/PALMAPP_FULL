# Entrega al front — Números de comprobante por empresa (2026-12-19)

> El número que muestran los comprobantes ya no sale del `id` de la fila. El `id` es global entre empresas, así que la primera vacación de una finca podía salir como `VAC-50`. Ahora cada finca lleva su propia cuenta por tipo de documento.
>
> El backend está implementado y pendiente de despliegue (tres migraciones `2026_12_19_00000{1,2,3}`). **Hasta que se despliegue, la API sigue devolviendo los números de siempre.**

## 1. Qué cambió

| Documento | Campo | Antes | Ahora |
|---|---|---|---|
| Comprobante de vacaciones | `numero_comprobante` | `VAC-{id}` | `VAC-{n}` |
| Liquidación final | `numero_comprobante` | `LIQ-{id}` | `LIQ-{n}` |
| Cesantías / intereses / prima | `numero_comprobante` | `CES-{periodo_id}-{fila_id}` | `CES-{n}` / `INT-{n}` / `PRI-{n}` |
| Préstamo / adelanto | `numero_comprobante` | `PRE-{id}` | `PRE-{n}` |
| Pago al contratista | `acta.numero_comprobante` | `COMP-N{nomina_id}-ET{acta_id}` | `COMP-{n}` |

`n` cuenta los documentos de ese tipo dentro de la empresa. Dos empresas tienen cada una su `VAC-1`.

Los documentos que ya existían **se renumeran** al desplegar, en el orden en que se crearon. Un comprobante impreso o enviado antes conserva en el papel el número anterior.

## 2. Lo único que hay que cambiar

**`src/app/pages/nomina/PrestamoDetalle.tsx` (≈ línea 138).** El nombre del archivo que se descarga se arma en el navegador con el id:

```ts
a.download = `comprobante_prestamo_${doc}_PRE-${prestamoId}.pdf`;
```

Después del despliegue ese nombre dirá un número distinto del que trae el PDF por dentro. Usar el número que da la API:

```ts
a.download = `comprobante_prestamo_${doc}_${prestamo.numero_comprobante}.pdf`;
```

`numero_comprobante` viene ahora en **todas** las respuestas que devuelven un préstamo (`GET prestamos`, `GET prestamos/{id}`, crear, editar, reprogramar, soporte). También sirve el `filename` de `GET prestamos/{id}/comprobante`, que ya trae el nombre completo.

## 3. Lo que conviene revisar

- **Tipos.** Agregar `numero_comprobante: string` al tipo del préstamo en `src/api/prestamos.ts` y corregir el comentario `PRE-{id}` (≈ línea 538). Lo mismo con el comentario `VAC-{id}` de `src/api/vacaciones.ts` y `VacacionesHistorico.tsx`.
- **Listado y detalle de préstamos.** Si en algún sitio se muestra "Préstamo #12" armado con el `id`, mostrar `numero_comprobante`. El `id` sigue siendo el de las rutas.
- **Aviso al pagar una liquidación final.** `POST liquidaciones/finales/{id}/pago` y `DELETE …/pago` devuelven `prestamos[]` con `numero_comprobante` en cada entrada (pedido del front del 2026-12-19). El toast "Préstamo #3 saldado" pasa a usar ese campo; `prestamo_id` sigue ahí para navegar.
- **Nada que parsear.** Ningún número debe leerse para sacar un id: el número ya no lo contiene. Para navegar se usan `id`, `vacacion_id`, `fila_id`, `liquidacion_id`, como hasta hoy. En la copia revisada del front no se encontró ningún sitio que lo haga.

## 4. Lo que no cambia

- Rutas, ids y forma de las respuestas. Solo se agrega `numero_comprobante` al préstamo.
- Los demás nombres de archivo que arma el front (`vacaciones_{documento}_{numero_comprobante}.pdf`) ya usan el campo de la API y quedan bien sin tocar nada.
- El soporte de novedad (`NOV-AAAA-NNN`) y la remisión de viaje ya eran por empresa.

## 5. Cómo probar

| Caso | Resultado |
|---|---|
| Finca recién creada registra su primera vacación, préstamo o liquidación final | `VAC-1`, `PRE-1`, `LIQ-1` |
| Descargar el comprobante de un préstamo | el nombre del archivo y el número impreso coinciden |
| Abrir el desprendible de una nómina cerrada que citaba una vacación | cita el mismo número que muestra hoy el comprobante de esa vacación |
| Desprendible de cesantías o prima | `CES-{n}` / `PRI-{n}`, sin el número del período |
| Comprobante de pago al contratista | `COMP-{n}`; el pie dice el período de la nómina, no "Nómina #id" |
