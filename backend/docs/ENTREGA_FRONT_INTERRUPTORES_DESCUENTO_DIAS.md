# Entrega front — Interruptores de qué novedades descuentan días en liquidaciones (2026-12-21)

Aplica al front de **finca**, Configuración → Constantes legales: tarjetas **Cesantías**, **Primas de
servicios** y **Vacaciones**, sección "Política de cálculo" de cada una. Contrato en
[API_PARAMETRICAS.md](API_PARAMETRICAS.md) (`GET/PUT configuracion/constantes-legales`) y
[API_LIQUIDACIONES.md](API_LIQUIDACIONES.md) v1.18 y v1.19.

Esta entrega reemplaza los puntos 1 a 3 de
[ENTREGA_FRONT_PERMISO_NO_REMUNERADO_NO_DESCUENTA.md](ENTREGA_FRONT_PERMISO_NO_REMUNERADO_NO_DESCUENTA.md):
los textos de esos interruptores quedan como se indica aquí. Sus puntos 4 y 5 siguen vigentes.

## Qué cambió en el backend

Hoy la pantalla tiene un interruptor de "suspensiones" en Cesantías, otro en Primas y una nota fija
en Vacaciones. Eso ya no describe lo que hace el sistema. Ahora hay **seis interruptores**: dos
novedades por tres prestaciones.

| Novedad | Cesantías | Prima | Vacaciones |
|---|---|---|---|
| Suspensión disciplinaria | `liq_descontar_suspensiones` (ya existe, default `true`) | `liq_prima_descontar_suspensiones` (ya existe, default `false`) | **`liq_vacaciones_descontar_suspensiones`** (nuevo, default `true`) |
| Ausencia injustificada | **`liq_descontar_ausencias_injustificadas`** (nuevo, default `true`) | **`liq_prima_descontar_ausencias_injustificadas`** (nuevo, default `true`) | **`liq_vacaciones_descontar_ausencias_injustificadas`** (nuevo, default `true`) |

- Los cuatro nuevos son booleanos, viajan en el mismo `GET` y `PUT` que los demás y se pueden enviar
  sueltos (`sometimes`). Un valor que no sea booleano responde 422 en ese campo.
- Nacen en `true`, que es lo que el sistema hacía fijo: nada cambia hasta que la finca apague alguno.
- Los dos que ya existían ya **no** incluyen el permiso no remunerado: solo gobiernan la suspensión
  disciplinaria.
- El **permiso no remunerado no descuenta nunca** y no tiene interruptor.
- Los intereses de cesantías no tienen interruptor: se calculan sobre los días de vínculo.

## Qué hacer en el front

Las rutas son de la copia local del front; los números de línea pueden haberse movido.

### 1. Tipos y mapeo (`api/configuracion.ts` y `ConstantesLegalesTab.tsx`, ~112 y ~146)

Agregar los cuatro campos al tipo, al mapeo de lectura (con `?? true`) y al de escritura, igual que
`liq_descontar_suspensiones`.

### 2. Cada interruptor va en la tarjeta de su prestación

No se crea un bloque aparte: los dos interruptores de cada prestación van en la "Política de
cálculo" de **su** tarjeta, uno debajo del otro, con el mismo componente `FilaPolitica` que ya se
usa. Quedan así:

#### Tarjeta "Cesantías" (`ConstantesLegalesTab.tsx`, ~414)

| Orden | Título | Ayuda | Campo |
|---|---|---|---|
| 1 (ya existe: cambiar textos) | La suspensión disciplinaria descuenta días de cesantías | "Es una facultad del CST art. 53: se puede descontar, no es obligatorio. Se aplica igual todos los años. Los permisos no remunerados nunca descuentan." | `liq_descontar_suspensiones` |
| 2 (nuevo) | La ausencia injustificada descuenta días de cesantías | "El Ministerio del Trabajo conceptúa que estos días no cuentan para las cesantías. Es una orientación, no una obligación. Encendido por defecto." | `liq_descontar_ausencias_injustificadas` |

El selector "Días de la fórmula de intereses" y su ayuda quedan como están.

#### Tarjeta "Primas de servicios"

| Orden | Título | Ayuda | Campo |
|---|---|---|---|
| 1 (ya existe: cambiar textos) | La suspensión disciplinaria descuenta días de prima | "Apagado por defecto porque la Corte Suprema sostiene que el CST art. 53 no cubre la prima. Encendido paga menos a los de salario fijo. Los permisos no remunerados nunca descuentan." | `liq_prima_descontar_suspensiones` |
| 2 (nuevo) | La ausencia injustificada descuenta días de prima | "El Ministerio del Trabajo conceptúa que estos días no cuentan para la prima; es el punto más discutido. Encendido por defecto." | `liq_prima_descontar_ausencias_injustificadas` |

#### Tarjeta "Vacaciones" (~556)

Debajo de "El sábado cuenta como día hábil" y "Permitir vacaciones anticipadas":

| Orden | Título | Ayuda | Campo |
|---|---|---|---|
| 3 (nuevo) | La suspensión disciplinaria descuenta días de vacaciones | "Es una facultad del CST art. 53: se puede descontar, no es obligatorio. Encendido por defecto. Los permisos no remunerados nunca descuentan." | `liq_vacaciones_descontar_suspensiones` |
| 4 (nuevo) | La ausencia injustificada descuenta días de vacaciones | "El Ministerio del Trabajo conceptúa que estos días no cuentan para causar vacaciones. Es una orientación, no una obligación. Encendido por defecto." | `liq_vacaciones_descontar_ausencias_injustificadas` |

**Quitar** la nota fija del final de esa tarjeta: "En vacaciones las suspensiones siempre descuentan
días, por el CST art. 53. No hay parámetro para eso." Ya no es cierta.

### 3. Textos que hay que quitar o cambiar

- **Cesantías**, título "Suspensiones descuentan días de cesantías" y ayuda "Permisos no remunerados
  y suspensiones disciplinarias restan días… Solo cesantías: la prima tiene su propio interruptor."
  → los de la tabla de arriba. El título decía "suspensiones" a secas y la ayuda nombraba los
  permisos, que ya no descuentan.
- **Primas**, título "Suspensiones descuentan días de prima" y ayuda "Parámetro aparte del de
  cesantías…" → los de la tabla de arriba.
- **Vacaciones**, la nota fija ya mencionada.
- Los comentarios de `api/configuracion.ts` (~698 y ~703) que nombran los permisos no remunerados.

### 4. Nada más cambia

Los comprobantes y los previews no necesitan cambios: `metodo_liquidacion.texto` ya llega diciendo
qué descontó, y una novedad con su interruptor apagado llega con `efecto: "NO_DESCUENTA"` y
`regla: "POLITICA_TENANT_OFF"`.

## Orden de despliegue

Primero el backend, con su migración `2026_12_21_000002`. Mientras el front no salga, los cuatro
interruptores nuevos quedan en `true` y todo se comporta como hoy, salvo el permiso no remunerado,
que ya no descuenta.

## Checklist

- [ ] Los cuatro campos nuevos se leen y se guardan.
- [ ] Cesantías muestra dos interruptores: suspensión disciplinaria y ausencia injustificada.
- [ ] Primas de servicios muestra los mismos dos, con sus campos de prima.
- [ ] Vacaciones muestra los dos nuevos debajo de sábado hábil y vacaciones anticipadas.
- [ ] Apagar uno no mueve los otros cinco.
- [ ] No queda ningún texto que diga que los permisos no remunerados restan días.
- [ ] No queda la nota de "en vacaciones las suspensiones siempre descuentan".
