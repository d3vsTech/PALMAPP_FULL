# Entrega al front — Sección "Remisión" de la extractora: sticker, código y descripción (2026-12-28)

> Para el equipo de front. El formulario de Configuración → Extractoras ya tiene la sección **Remisión** (foto del sticker, código del sticker, descripción del artículo) y el campo **Teléfono fijo**. Desde hoy el backend los guarda y los devuelve. No hay endpoints nuevos: todo viaja en el crear y el editar de siempre. Lo único que cambia de forma es que, **cuando hay foto, la petición va en `multipart/form-data`**. Contrato completo: [API_PARAMETRICAS.md §16.1](API_PARAMETRICAS.md).

---

## 1. Nombres de los campos

Son los que el backend espera; si el formulario usa otros, hay que ajustarlos a estos.

| Campo del formulario | Llave | Tipo | Límite |
|---|---|---|---|
| Celular | `telefono` (ya existía) | texto | 30 |
| Teléfono fijo | `telefono_fijo` | texto | 30 |
| Subir foto | `sticker` | archivo PNG, JPG o WEBP | 4 MB |
| Código del sticker | `sticker_codigo` | texto, sin tildes ni `ñ` | 60 |
| Descripción del artículo | `descripcion_articulo` | texto | 150 |

`telefono_fijo` ya se enviaba, pero el backend lo descartaba: las extractoras creadas antes de hoy lo tienen vacío.

## 2. Cómo enviar

| Caso | Petición |
|---|---|
| Crear sin foto | `POST /extractoras` con JSON, como hoy. |
| Crear con foto | `POST /extractoras` con `multipart/form-data` y el archivo en `sticker`. |
| Editar sin tocar la foto | `PUT /extractoras/{id}` con JSON, como hoy. No enviar `sticker` ni `quitar_sticker`. |
| Editar con foto nueva | `POST /extractoras/{id}` con `multipart/form-data`, `_method=PUT` y el archivo en `sticker`. Reemplaza la anterior. |
| Quitar la foto | `PUT /extractoras/{id}` con `quitar_sticker: true`. |

Es el mismo patrón del logo en Info Empresa: un `PUT` real con `FormData` llega vacío al backend, por eso con archivo se usa `POST` + `_method=PUT`.

Tres cuidados al armar el `FormData`:

- **Para borrar un texto hay que enviarlo vacío (`''`)**, no omitirlo. El helper del logo salta los `null`; si aquí se hace lo mismo, borrar el código o la descripción junto con una foto nueva no tendría efecto.
- Los booleanos (`estado`, `quitar_sticker`) van como `1`/`0` o `true`/`false`.
- No enviar `sticker_path` ni `sticker_url`: son de salida y se ignoran.

## 3. Qué responde

Crear, editar, `GET /extractoras/{id}` y `GET /extractoras` traen, además de lo de antes:

```json
{
  "telefono_fijo": "+57 2 123 4567",
  "sticker_path": "tenants/5/extractoras/stickers/Jq3…Zk.png",
  "sticker_url": "https://back.palmapp.com.co/storage/tenants/5/extractoras/stickers/Jq3…Zk.png",
  "sticker_codigo": "5561151;0047;1",
  "descripcion_articulo": null
}
```

- **`sticker_url`** es lo que va en el `<img>` de la vista previa. Es `null` si no hay foto. Cada foto nueva cambia de nombre, así que la URL cambia y el navegador no muestra la anterior desde caché.
- **`descripcion_articulo: null`** significa "usar el texto por defecto" («Viaje de fruto de palma de aceite»). El backend guarda `null`, no el texto por defecto, para que el placeholder del campo siga funcionando.
- `GET /extractoras/select` (el dropdown del viaje) **no** cambia.

## 4. Errores de validación (422)

Llegan en `errors.{campo}`, como el resto del formulario:

| Campo | Mensaje |
|---|---|
| `sticker` | `El sticker debe ser una imagen.` |
| `sticker` | `El sticker debe ser PNG, JPG o WEBP.` |
| `sticker` | `El sticker no puede pesar más de 4 MB.` |
| `sticker` | `No se pudo subir el sticker. Verifica que no pese más de 4 MB.` |
| `sticker_codigo` | `El código del sticker solo admite letras sin tilde, números y símbolos.` |
| `sticker_codigo` | `El código del sticker no puede exceder los 60 caracteres.` |
| `descripcion_articulo` | `La descripción del artículo no puede exceder los 150 caracteres.` |
| `telefono_fijo` | `El teléfono fijo no puede exceder los 30 caracteres.` |

Conviene validar el peso y el tipo de la foto antes de enviar, para no subir 10 MB y recibir el error después.

## 5. Lo que todavía no hace el backend

La remisión PDF que genera el backend (`GET /viajes/{id}/remision`) **aún no imprime** el sticker, el código de barras ni la descripción del artículo. Estos datos por ahora se guardan y se devuelven; pintarlos en la remisión es un trabajo aparte.
