# Entrega front — El permiso no remunerado ya no descuenta en liquidaciones (2026-12-21)

Aplica al front de **finca**, Configuración → Constantes legales y Configuración → Tipos de
novedades. Contrato en [API_LIQUIDACIONES.md](API_LIQUIDACIONES.md) v1.18 y
[API_PARAMETRICAS.md](API_PARAMETRICAS.md) (`liq_descontar_suspensiones`,
`liq_prima_descontar_suspensiones`).

## Qué cambió en el backend

Un permiso no remunerado aprobado descontaba días de cesantías, prima y vacaciones igual que una
suspensión disciplinaria. Desde hoy **no descuenta en ninguna prestación**, en todas las fincas y
con los parámetros como estén. Siguen descontando:

| Novedad | Cesantías | Prima | Vacaciones |
|---|---|---|---|
| Ausencia injustificada | Sí | Sí | Sí |
| Suspensión disciplinaria | Según `liq_descontar_suspensiones` | Según `liq_prima_descontar_suspensiones` | Siempre |
| Permiso no remunerado | **No** | **No** | **No** |

En la nómina nada cambia: el permiso sigue sin pagarse.

No hay campos nuevos ni endpoints nuevos. Lo que se nota en las respuestas:

- En `parametros.politica_tipos`, `PERMISO_NO_REMUNERADO` pasa de `DESCUENTA` a `NO_DESCUENTA`.
- En las fuentes de días, la ausencia sale con `efecto: "NO_DESCUENTA"` y
  `regla: "PERMISO_NO_REMUNERADO_NO_SE_DESCUENTA"`.
- La advertencia `DIAS_DESCONTADOS` deja de salir por un permiso.
- Lo ya liquidado no cambia: períodos confirmados, vacaciones liquidadas y liquidaciones aprobadas
  conservan sus días, y su comprobante sigue nombrando el permiso entre lo descontado.
- Una liquidación final en BORRADOR con un permiso en el tramo responde 409
  `LIQUIDACION_DESACTUALIZADA` al aprobar: hay que volver a guardarla. Ese 409 ya se maneja hoy.

## Qué hacer en el front

> Los puntos 1 a 3 quedaron reemplazados el mismo día por la cuadrícula de interruptores:
> ver [ENTREGA_FRONT_INTERRUPTORES_DESCUENTO_DIAS.md](ENTREGA_FRONT_INTERRUPTORES_DESCUENTO_DIAS.md).
> Los puntos 4 y 5 siguen vigentes.

Son solo textos. Las rutas son de la copia local del front; los números de línea pueden haberse
movido.

1. **`components/configuracion/ConstantesLegalesTab.tsx` (~418)**, ayuda del interruptor
   "Suspensiones descuentan días de cesantías". Hoy dice "Permisos no remunerados y suspensiones
   disciplinarias restan días…". Debe decir:
   "Las suspensiones disciplinarias restan días. Es una facultad del CST art. 53 y se aplica igual
   todos los años. Solo cesantías: la prima tiene su propio interruptor. Los permisos no remunerados
   no restan días en ninguna prestación."
2. **El mismo archivo (~561)**, nota de vacaciones. Hoy dice "En vacaciones las suspensiones siempre
   descuentan días, por el CST art. 53. No hay parámetro para eso." Debe decir:
   "En vacaciones las suspensiones disciplinarias siempre descuentan días, por el CST art. 53. No hay
   parámetro para eso. Los permisos no remunerados no descuentan."
3. **Ayuda del interruptor de la prima** en el mismo archivo: si nombra los permisos no remunerados,
   dejar solo las suspensiones disciplinarias.
4. **`api/configuracion.ts` (~698 y ~703)**: los comentarios de `liq_descontar_suspensiones` y
   `liq_prima_descontar_suspensiones` nombran los permisos; actualizarlos.
5. **`components/configuracion/AusenciasTab.tsx` (~93, `flagsDesdeTipoBase`)**: el comentario y el
   valor por defecto tratan el permiso no remunerado como "no acumula prestaciones". Ese indicador
   (`afecta_prestaciones`) es informativo, ningún cálculo lo usa, pero ahora contradice la regla:
   el permiso no remunerado **sí** acumula prestaciones. Sacarlo de ese grupo, junto a las licencias
   remuneradas. La ausencia injustificada y la suspensión se quedan como están.

Nada de esto bloquea el despliegue del backend: mientras el front no salga, los cálculos ya son los
nuevos y solo quedan desactualizados esos textos de ayuda.

## Checklist

- [ ] La ayuda de "Suspensiones descuentan días de cesantías" ya no nombra los permisos.
- [ ] La nota de vacaciones aclara que los permisos no remunerados no descuentan.
- [ ] La ayuda del interruptor de la prima no nombra los permisos.
- [ ] El indicador informativo de prestaciones del permiso no remunerado quedó en "sí acumula".
