---
description: Cree un diagrama funcional secuencial en el editor de ZPLC con pasos, transiciones y acciones con calificador, y evite los errores más comunes.
tags: [languages, sfc]
---

# Escribir un diagrama funcional secuencial

Esta guía muestra cómo crear un diagrama funcional secuencial (SFC) en el editor de ZPLC: cómo se combinan pasos, transiciones y acciones, qué hace cada calificador de acción, cómo recorre el diagrama un ciclo y qué diagramas rechaza la compilación. La lista completa de elementos, con la prueba de cada uno, está en la [referencia generada del diagrama funcional secuencial](../reference/language-sfc.md).

Un archivo SFC es un modelo de pasos, transiciones y acciones, no texto. La compilación lo valida y lo traduce a texto estructurado, que es una salida de solo lectura; después el compilador lo trata como cualquier otro programa ([Flujo del compilador](../ide/compiler.md)).

## Armar un diagrama

1. Abra un archivo SFC del proyecto, o cree uno con **Nuevo archivo**. Un diagrama nuevo empieza con un paso inicial llamado `Init`.
2. Inserte una transición después del paso seleccionado y luego un paso después de esa transición. Pulse un elemento de la paleta (Paso, Paso inicial, Transición), arrástrelo al lienzo o use las teclas: `T` inserta una transición debajo del paso seleccionado y `S` un paso debajo de la transición seleccionada, cada uno conectado al que lo precede.
3. Pulse `F2`, o haga doble clic, para nombrar un paso y escribir la condición de una transición. Las dos formas piden la condición con la misma lista, que empieza con la condición que la transición tiene. Una condición puede declarar su variable: [Declarar las variables](#declarar-las-variables).
4. Seleccione un paso y pulse `A`, o el botón con su nombre encima del diagrama, y dele las acciones que ejecuta: [Dar a un paso sus acciones](#dar-a-un-paso-sus-acciones).
5. Cuando de un paso salen varias transiciones, seleccione cada una, pulse `A` y dele una prioridad.
6. Compile el proyecto (`Ctrl+B`) y lea la pestaña Problemas. Un problema nombra el paso, la transición o la acción a la que se refiere, y al activarlo se selecciona ese elemento.

Cada acción también se puede hacer con el teclado; la [referencia de teclado](../reference/visual-editor-keyboard.md) lista las teclas.

## Declarar las variables

Las variables del programa están en un panel encima del diagrama. El botón **Variables** lo abre y lo cierra, y también la tecla `D`; en un programa que no declara nada está abierto.

- **Agregar variable** crea una fila con un nombre para reemplazar. Cada celda se aplica con Enter o al salir de ella, y Escape devuelve el valor anterior. Cada cambio es un paso de deshacer.
- La **sección** es Entrada, Salida o Local. El **tipo** es uno de los elementales, un bloque de función de la biblioteca o un tipo que el proyecto declara.
- Una variable de cualquier sección lleva **dirección** y **valor inicial**.
- Una variable no puede tener el nombre de un paso.
- La compilación juzga cada cambio antes de que el programa lo tome. Un nombre, un tipo, una dirección o un valor que ella rechazaría no se toma, y el panel dice cuál es y por qué. Una salida en la dirección de una entrada, o una entrada en la dirección de una salida, tampoco se toma. Dos variables que escriben la misma salida, y una dirección de otro tamaño que el tipo, se toman, y el panel lo advierte.
- Un nombre nuevo se cambia también en el diagrama. Los miembros de otros bloques, el texto entre comillas y los comentarios con la misma palabra quedan como están. El mapa de planta, las pruebas y la tabla de observación nombran la variable por su cuenta: cámbiela también allí.
- Al eliminar una variable que el diagrama usa, primero se dice en cuántos lugares. Esos lugares conservan el nombre, y la compilación los rechaza hasta que usted la declare de nuevo o los cambie.

También puede declarar mientras dibuja. Cuando una transición pide su variable, escriba un nombre nuevo y elija **Declarar _Start_ como BOOL**: el nombre se declara como Local, con el tipo del lugar que lo pide, y se asocia en el mismo paso de deshacer. Un nombre declarado que empieza con lo que usted escribió queda primero en la lista.

Las variables globales que declaran los archivos de texto estructurado del proyecto están en la misma lista. Una condición y el cuerpo de una acción las leen, y un cuerpo escribe las que no son constantes.

## Dar a un paso sus acciones

Seleccione un paso. El botón que está junto a **Variables** lleva su nombre y abre su lista de acciones.

1. **Agregar acción** agrega al paso una acción nueva, o una que otro paso ya ejecuta.
2. Elija su **calificador**. `L` y `D` muestran al lado un **tiempo**, que empieza en `T#1s`: escriba un número y su unidad, y `2s` pasa a ser `T#2s`. Los demás calificadores no llevan ninguno.
3. Escriba el **nombre** de la acción y su **cuerpo** en texto estructurado, como `Motor := TRUE;`. La compilación rechaza una acción con el cuerpo vacío. Lo que la compilación rechazaría en un cuerpo, como un `;` que falta o un nombre que nadie declaró, se dice debajo de él, y su texto se conserva.
4. Ordene las acciones con **Subir** y **Bajar**, y quite una con **Quitar del paso**. Una acción que ningún paso ejecuta queda en el programa y **Agregar acción** la ofrece, salvo que su cuerpo esté vacío.

El valor que un cuerpo escribe queda cuando la acción termina. Con `Motor := TRUE;` bajo `N`, `L` o `D`, el motor sigue encendido después de que la acción termina, porque nada lo vuelve a escribir. Para apagarlo al salir del paso, agregue al paso una segunda acción con el calificador `P0` y el cuerpo `Motor := FALSE;`. Para apagarlo después de un tiempo con el paso todavía activo, use una sola acción con `N` y una condición, como `Motor := Marcha.T < T#5s;`, y conserve la acción con `P0`. Una acción que es solo el nombre de una variable `BOOL`, como en otras herramientas, no está soportada.

Una acción es una sola cosa, sean cuantos sean los pasos que la ejecutan: si cambia su nombre o su cuerpo, cambia en todos, y el panel dice cuántos son.

Seleccione una transición para darle su **prioridad**. El número se muestra junto a la condición. Entre las transiciones que salen de un paso, primero se evalúa la del número más bajo. Una transición sin número cuenta con su lugar en el archivo, desde 0, así que dé un número a todas o a ninguna.

## Los elementos de la paleta

| Elemento     | Qué es                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------ |
| Paso inicial | El paso que está activo cuando arranca el programa.                                        |
| Paso         | Un estado de la máquina. Puede ejecutar acciones mientras está activo.                     |
| Transición   | La condición que lleva el diagrama de los pasos que la preceden a los pasos que la siguen. |

La condición de una transición es una expresión `BOOL` en texto estructurado. Dentro de una condición o del cuerpo de una acción, `Paso.X` es TRUE mientras el paso llamado `Paso` está activo, y `Paso.T` es el tiempo que lleva activo, que deja de contar a las 24 horas. Una `L`, una `D` o una condición que espera un tiempo mayor nunca lo ve cumplirse. Una divergencia de selección son varias transiciones que salen de un paso; una divergencia o convergencia simultánea es una transición que entra en varios pasos o sale de ellos.

## Calificadores de acción

| Calificador | La acción se ejecuta                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------------------- |
| `N`         | mientras el paso está activo                                                                             |
| `S`         | desde el primer ciclo del paso hasta que un paso con `R` la desactiva, también después de salir del paso |
| `R`         | ya no, una vez activo este paso: borra el estado que `S` guardó para la acción                           |
| `L`         | mientras el paso está activo, durante el tiempo indicado como máximo                                     |
| `D`         | mientras el paso está activo, una vez transcurrido el tiempo indicado                                    |
| `P`, `P1`   | durante un ciclo, cuando el paso se activa                                                               |
| `P0`        | durante un ciclo, cuando se sale del paso                                                                |

Los calificadores `SD`, `DS` y `SL` no se admiten: la compilación los rechaza con un mensaje.

## Cómo recorre el diagrama un ciclo

Un ciclo se ejecuta en este orden, de modo que una secuencia cruza como máximo una transición por ciclo y todo paso que se activó ejecuta sus acciones durante al menos un ciclo.

1. Se actualiza el tiempo `.T` de cada paso.
2. Las acciones se ejecutan con el estado con el que empezó el ciclo.
3. Todas las transiciones se evalúan con ese mismo estado. Entre las transiciones que salen de un paso, gana la primera que se cumple; su orden es el número de prioridad si lo tiene, y el orden del archivo en caso contrario.
4. Las transiciones que se dispararon se aplican juntas: todos los pasos que dejan quedan inactivos y después todos los pasos en que entran quedan activos.

Un diagrama de más de 14 pasos se compila y se ejecuta en el runtime nativo.

## Errores comunes

| Error                                                             | Qué ocurre                                                                                                 | Qué hacer                                                                 |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Dos pasos con el mismo nombre                                     | La compilación lo rechaza, porque `Paso.T` sería ambiguo.                                                  | Dé a cada paso un nombre distinto.                                        |
| Una variable con el nombre de un paso                             | La compilación lo rechaza por el mismo motivo.                                                             | Cambie el nombre de la variable o del paso.                               |
| `L` o `D` sin tiempo                                              | La compilación dice que el calificador necesita un tiempo, como `T#2s`.                                    | Escriba un literal `TIME`.                                                |
| Un tiempo en `N`, `S`, `R` o `P`                                  | La compilación dice que el calificador no admite tiempo.                                                   | Deje el tiempo vacío.                                                     |
| Un nombre de acción que no se resuelve                            | La compilación nombra el paso y la acción.                                                                 | Defina la acción, o corrija el nombre.                                    |
| Una condición de transición vacía                                 | La compilación la rechaza.                                                                                 | Escriba una expresión `BOOL`; `TRUE` se dispara siempre.                  |
| Una transición que no referencia un paso conocido                 | La compilación la rechaza y nombra la transición.                                                          | Vuelva a conectarla a pasos existentes.                                   |
| Dos transiciones salen de un paso y una no tiene prioridad        | Una advertencia, salvo que una condición sea la otra con NOT: el orden del archivo decide cuál va primero. | Dé una prioridad a las dos.                                               |
| Un cuerpo de acción en un lenguaje distinto de texto estructurado | Solo se admiten acciones en texto estructurado.                                                            | Escriba el cuerpo en texto estructurado.                                  |
| Un paso en el que no entra ninguna transición                     | Un punto de interrupción no tiene dónde detenerse.                                                         | Ponga el punto de interrupción en un paso en el que entre una transición. |

## Verlo en ejecución

Mientras un programa se ejecuta en la simulación, el editor muestra qué pasos están activos y durante cuánto tiempo, y de cada transición si su condición se cumple y si se disparó en este ciclo. Un punto de interrupción en un paso detiene la ejecución donde entra una transición, y uno en una transición, donde se dispara; `F9` lo alterna en el elemento seleccionado. Un estado que el mapa de depuración no da se muestra como no disponible, nunca como inactivo. Vea [Editores de texto y visuales](../ide/editors.md) para los detalles.

Nivel de evidencia: host. Los casos de conformidad de la referencia ejecutan pasos, calificadores, ramas y un diagrama de más de 14 pasos en el runtime nativo, y `packages/zplc-ide/src/transpiler/transpiler.test.ts` cubre la traducción y sus rechazos. No se usó ninguna placa.
