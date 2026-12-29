# Entrega al front — Descarga de la planilla de campo en blanco (2026-12-28)

> Para el equipo de front. El backend ya entrega el PDF **"PalmApp — Planilla de Campo · Registro de Viaje"** en blanco, para imprimir y llenar a mano en el punto de cargue. Es el primer paso de la lectura del reconteo con IA; por ahora solo hay que poner el botón de descarga. Subir la foto de la planilla llena y revisar la propuesta llega en una entrega posterior. Contrato: [API_VIAJES.md §16](API_VIAJES.md). Muestra del PDF: [ejemplos/planilla_campo_registro_viaje.pdf](ejemplos/planilla_campo_registro_viaje.pdf).

---

## 1. El endpoint

```
GET /api/v1/tenant/viajes/formato-conteo/pdf
GET /api/v1/tenant/viajes/formato-conteo/pdf?inline=1
```

| | |
|---|---|
| Permiso | `viajes.ver` |
| Parámetros | Solo `inline` (opcional). **No recibe ningún viaje.** |
| Respuesta | `200`, `Content-Type: application/pdf`, archivo `planilla_campo_registro_viaje.pdf` |
| Sin `inline` | `Content-Disposition: attachment` → descarga |
| Con `inline=1` | `Content-Disposition: inline` → se abre en una pestaña para imprimir |
| Errores | `403 PERMISSION_DENIED` sin el permiso · `500` con `message` si falla la generación |

Se consume igual que el PDF de la remisión de salida (`GET /viajes/{id}/remision/pdf`): con el token en la cabecera y la respuesta como `blob`.

## 2. Qué tener en cuenta

- **Es el mismo PDF siempre.** No cambia por viaje, por finca ni por día, y no trae nada diligenciado. No hace falta pedirlo cada vez que se abre un viaje; basta descargarlo al pulsar el botón.
- **No lleva remisión ni placa impresas.** Esos dos datos se escriben a mano en la hoja.
- Pesa unos 10 KB y es una sola página carta vertical.

## 3. Dónde poner el botón

Sugerencia; el lugar lo decide el diseño:

| Lugar | Botón | Llamada |
|---|---|---|
| Listado de Viajes, junto a "Nuevo viaje" | **Descargar planilla de campo** | sin `inline` |
| Paso "Conteo cosecha" del viaje | **Imprimir planilla de campo** | con `inline=1` |

Como la hoja no depende del viaje, lo normal es que la finca la imprima una vez y la fotocopie. Por eso conviene que el botón del listado sea el principal.

Mostrarlo solo a quien tenga `viajes.ver`.

## 4. Lo que todavía no existe

- Subir la foto de la planilla llena.
- La pantalla de revisión con la propuesta de la IA.
- Aceptar la propuesta y crear los detalles del viaje.

Mientras tanto, la planilla llena se sigue digitando en "Conteo cosecha" como hoy.
