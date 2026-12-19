# Entrega al front — Registro tardío de la solicitud de vacaciones (2026-12-19)

> Desde Novedades ya se puede registrar una solicitud de vacaciones cuyo disfrute **empezó hasta 30 días atrás**. Hoy 19 de diciembre se admite desde el 19 de noviembre. Sirve para anotar, al armar la nómina, que un colaborador ya salió a vacaciones.
>
> Contrato completo: [API_NOVEDADES.md](./API_NOVEDADES.md) §3, §5.1 y §5.2 (v1.10). Sin endpoints nuevos. El backend está implementado y pendiente de despliegue: **mientras no se despliegue, la API sigue respondiendo 422 a cualquier fecha anterior a hoy.**

## 1. Qué cambió en la API

| Dónde | Antes | Ahora |
|---|---|---|
| `POST novedades/vacaciones` → `fecha_inicio` | ≥ hoy | ≥ hoy − 30 días |
| 422 `VACACIONES_SOLICITUD_RETROACTIVA` | inicio anterior a hoy | inicio anterior a hoy − 30 días. El cuerpo trae además `fecha_minima` y `dias_retroactivos_max` |
| Advertencias del 201 | `VACACIONES_SIN_AVISO_15_DIAS` cuando faltan menos de 15 días | Igual con inicio ≥ hoy. Con inicio anterior a hoy llega `VACACIONES_RETROACTIVAS {fecha_inicio, dias}` (`dias` = días de atraso) en su lugar |
| `PUT novedades/vacaciones/{id}` | no dejaba editar una solicitud cuyo inicio ya había pasado | la ventana de 30 días solo se exige si el `PUT` cambia `fecha_inicio`; sin cambiarla se editan días, observación y carta |
| `GET novedades/init` → `parametros` | — | `vacaciones: { dias_retroactivos_max: 30, fecha_inicio_minima: "2026-11-19" }` |

`fecha_inicio_minima` la calcula el servidor con su fecha (hoy − 30 días). Úsenla en vez de calcularla en el navegador, para que el reloj del equipo no desplace el límite.

## 2. Qué hay que cambiar en el front

Hoy el wizard rechaza la fecha pasada antes de llamar a la API, así que sin estos cambios el ajuste del backend no se ve.

1. **`src/app/pages/novedades/borrador.ts` (≈ línea 98), validación del paso 2 de Vacaciones.** Cambiar `b.fechaInicio < hoyIso()` por la comparación contra `init.parametros.vacaciones.fecha_inicio_minima`. Mensaje sugerido: "La solicitud puede empezar como máximo 30 días atrás (desde el {fecha_inicio_minima}). Un disfrute más antiguo se registra desde Liquidaciones." El "30" sale de `dias_retroactivos_max`.
2. **`src/app/pages/novedades/NuevaNovedadPage.tsx` (≈ línea 47), `mensajeError`.** El caso `VACACIONES_SOLICITUD_RETROACTIVA` tiene fijo "La solicitud no puede empezar antes de hoy…", que ya no es cierto. Mostrar `e.message` del backend (ya dice la fecha mínima) o armar el texto con `fecha_minima` del cuerpo.
3. **Selector de fecha de inicio** (`componentes/PasoDetalles.tsx` y `componentes/EditarSolicitudVacacionesForm.tsx`). Poner `min={fecha_inicio_minima}`. En el formulario de edición no aplicar ese `min` al valor que ya trae la solicitud: el backend acepta conservarlo.
4. **Tipos** (`src/api/novedades.ts`): agregar `parametros.vacaciones` a `InitNovedades`.
5. **Advertencia nueva.** `VACACIONES_RETROACTIVAS` llega en `advertencias[]` con `mensaje`; el `toast.warning` actual de `avisarAdvertencias` ya la muestra, no requiere código.

## 3. Lo que no cambia

- La solicitud nace PENDIENTE y se aprueba liquidándola desde Liquidaciones (`enlaces.liquidar`).
- Mientras siga PENDIENTE **bloquea liquidar y cerrar la nómina que cruza** (409 `NOVEDADES_PENDIENTES_EN_PERIODO` y `NOMINA_CON_NOVEDADES_PENDIENTES`). En el registro tardío este es el paso siguiente natural: registrar → liquidar la solicitud → liquidar la fila de nómina.
- Si algún día del rango está en una nómina ya **CERRADA** responde 409 `VACACION_EN_NOMINA_CERRADA {nominas[]}`, igual que antes. Con fechas pasadas este caso se vuelve frecuente; conviene que el mensaje nombre la nómina (`nominas[].etiqueta`).
- El inicio debe seguir siendo día hábil (422 `VACACIONES_INICIO_NO_HABIL`).

## 4. Cómo probar

| Caso (hoy = 19-dic-2026) | Resultado |
|---|---|
| Inicio 19-nov (jueves) | 201, advertencia `VACACIONES_RETROACTIVAS` con `dias: 30` |
| Inicio 18-nov | 422 `VACACIONES_SOLICITUD_RETROACTIVA`, `fecha_minima: "2026-11-19"` |
| Inicio 16-dic con la nómina de la primera quincena de diciembre abierta | 201; esa nómina responde 409 al liquidar la fila hasta que la solicitud se liquide o se rechace |
| Inicio dentro de una nómina cerrada | 409 `VACACION_EN_NOMINA_CERRADA` |
| Editar solo la observación de una solicitud con inicio de hace 40 días | 200 |
