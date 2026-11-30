## Para qué sirve

Imagine una estación de agua con diez bombas idénticas. Cada bomba necesita la misma lógica: arrancar con un pulsador, seguir funcionando al soltarlo, detenerse con un pulsador de paro y negarse a funcionar cuando la línea de succión está seca. Se podría copiar esa lógica diez veces y cambiar el nombre de las variables. Pero entonces un error encontrado en una copia hay que corregirlo en diez lugares, y alguien olvidará uno.

Los programas reales evitan esto con un **bloque de función**: lógica escrita una sola vez, con un nombre, que se puede usar tantas veces como haga falta. Esta página explica qué es un bloque de función, por qué necesita memoria y cómo llamar a uno propio desde un peldaño de escalera.

## La idea: una pequeña máquina con memoria propia

Un bloque de función es como una pequeña máquina con una etiqueta.

- Tiene **entradas**, que usted alimenta.
- Tiene **salidas**, que usted lee.
- Tiene un interior, que usted no toca, y que **recuerda** cosas entre ciclos de escaneo.

Usted ya conoce bloques de función. Un temporizador `TON` es uno: se le da una entrada y un valor preestablecido, entrega la salida `Q`, y por dentro recuerda cuánto tiempo lleva su entrada en ON. Un contador `CTU` es otro: por dentro recuerda la cuenta. Ninguno olvida entre ciclos de escaneo, algo que un peldaño simple sí hace.

El programa solo puede usar un bloque a través de sus entradas y salidas. Eso es una ventaja: quien usa el bloque no necesita saber cómo funciona por dentro.

## Declaración e instancia

Hay dos cosas distintas que conviene separar.

- La **declaración** es el plano de la máquina. Dice qué entradas, salidas y memoria tiene el bloque, y qué hace. Se escribe una sola vez.
- Una **instancia** es una máquina real construida con ese plano. Se crea declarando una variable cuyo tipo es el bloque.

Si la receta de un pastel es la declaración, cada pastel en el horno es una instancia. Dos pasteles de la misma receta no comparten la masa.

Lo mismo ocurre con los temporizadores. Si declara `DelayA : TON` y `DelayB : TON`, tiene dos instancias de un mismo bloque, y cada una lleva su propio tiempo. El ejemplo siguiente lo muestra.

```ld-figure
src: reading/two-delays.ld.json
caption: Dos instancias del mismo bloque. Cada peldaño llama a su propia instancia.
```

## Pruébelo

Mantenga pulsado `ButtonA`. A los dos segundos `LampA` pasa a ON. Ahora mantenga pulsado `ButtonB` un poco después. `LampB` tiene su propio reloj, así que pasa a ON dos segundos después de su propio pulsador, no después del primero.

```ld-try
src: reading/two-delays.ld.json
inputs:
  - { name: ButtonA, kind: push }
  - { name: ButtonB, kind: push }
outputs: [LampA, LampB]
timing: [ButtonA, LampA, ButtonB, LampB]
caption: Pulse ButtonA y, un momento después, ButtonB. Cada lámpara lleva su propio tiempo.
```

## Ejemplo resuelto

ZPLC permite que un proyecto declare sus propios bloques de función, en texto estructurado, en un archivo junto al programa de escalera. Un tanque de agua necesita una alarma que pase a ON cuando el nivel sube por encima de un límite alto y a OFF cuando baja de un límite bajo, y que conserve su estado entre los dos límites. Este bloque lo hace:

```st
FUNCTION_BLOCK Hysteresis
VAR_INPUT Level : INT; High : INT; Low : INT; END_VAR
VAR_OUTPUT Out : BOOL; END_VAR
IF Level > High THEN Out := TRUE; END_IF;
IF Level < Low THEN Out := FALSE; END_IF;
END_FUNCTION_BLOCK
```

Léalo como un plano. `Out` es una salida, y como el bloque se llama en cada ciclo de escaneo y `Out` no se reinicia al principio, **conserva su último valor** mientras no se cruce ningún límite. Esa es la memoria. Cada instancia tiene su propio `Out`.

ZPLC ejecutó un programa en texto estructurado que llama a este bloque con un límite alto de 80 y un límite bajo de 20. El nivel era 50 al empezar, subió a 90 a los {{t:10}} ms, volvió a 50 a los {{t:20}} ms, bajó a 10 a los {{t:30}} ms y volvió a 50 a los {{t:40}} ms. `Out` pasó a ON a los {{t:10}} ms, cuando el nivel superó 80, y siguió en ON cuando el nivel volvió a 50. Pasó a OFF a los {{t:30}} ms, cuando el nivel bajó de 20, y siguió en OFF cuando el nivel volvió a 50.

Cuando el proyecto tiene este archivo, el editor de escalera muestra `Hysteresis` en la sección **{{ui:editors.ld.functionBlocks}}** de su caja de herramientas, junto a `TON` y `CTU`. Usted declara una instancia, coloca el bloque en un peldaño y completa sus entradas.

## Cómo se coloca un bloque en un peldaño

En un peldaño, la energía que llega al bloque entra por una de sus entradas, marcada como conectada. Las demás entradas toman variables o constantes. Las salidas que se necesitan se escriben en variables. Un bloque cuya salida Run se quiere llevar a una bobina recibe una variable enlazada a esa salida.

Dos detalles importan:

- La condición del peldaño delante del bloque alimenta la entrada conectada. Si está en OFF, esa entrada está en OFF.
- El bloque se ejecuta en cada ciclo de escaneo, también cuando no le llega energía, y entonces su entrada conectada está en OFF. Por eso `LampA` pasa a OFF cuando se suelta `ButtonA`: el temporizador se llama con su entrada en OFF.

## Qué pasa con el tiempo

Cada instancia reacciona solo a sus propias entradas. Cuando se pulsa solo `ButtonA`, solo cuenta `DelayA`.

```timing
span: 6000
signals:
  - { name: ButtonA, edges: [500, 3500] }
  - { name: LampA, edges: [2500, 3500] }
  - { name: ButtonB, edges: [1500, 5500] }
  - { name: LampB, edges: [3500, 5500] }
marks:
  - { from: 500, to: 2500, label: DelayA }
  - { from: 1500, to: 3500, label: DelayB }
caption: DelayA y DelayB cuentan al mismo tiempo, cada una desde su propio pulsador.
```

## Errores comunes

> [!WARNING]
> El error más común es llamar a una instancia desde dos lugares. La segunda llamada cambia la memoria que fijó la primera, y las salidas de ambos lugares se enredan. Una instancia debe llamarse desde exactamente un lugar por ciclo de escaneo.

- Usar una instancia para dos máquinas. En una ejecución de una estación de bombeo cuyos dos peldaños llamaban a la misma instancia, la segunda bomba pasó a ON a los {{t:10}} ms, cuando solo se había pulsado el pulsador de la primera.
- Olvidar una entrada. Una entrada que no se completa queda en `FALSE`. En una ejecución de la estación de bombeo de la práctica con la entrada del permisivo omitida en el peldaño de la bomba 2, `Pump2` nunca pasó a ON.
- Declarar una instancia y no colocarla nunca en un peldaño. Nadie la llama, así que sus salidas nunca cambian.

> [!WARNING]
> Un bloque de función que arranca una bomba no hace segura a la bomba. Una parada de emergencia se cablea en hardware y nunca depende del programa del PLC, y ZPLC no hace ninguna afirmación de seguridad.

## Compruebe lo aprendido

```quiz
question: Un proyecto declara el bloque `Hysteresis` y dos instancias, `Tank1Level` y `Tank2Level`. El tanque 1 supera su límite alto. ¿Qué pasa con la salida de la segunda instancia?
options:
  - { text: 'Nada. Cada instancia tiene su propia memoria.', correct: true, feedback: 'Correcto. Una instancia es independiente de cualquier otra instancia del mismo bloque.' }
  - { text: 'También pasa a ON, porque comparten la declaración.', feedback: 'Comparten el plano, no la memoria. La declaración es solo una descripción.' }
```

```quiz
question: ¿Cuál de estas es la memoria de un bloque temporizador?
options:
  - { text: 'El tiempo que lleva su entrada en ON.', correct: true, feedback: 'Correcto. Se guarda dentro de la instancia y se conserva de un ciclo de escaneo al siguiente.' }
  - { text: 'El nombre del peldaño que lo llama.', feedback: 'El temporizador no sabe desde dónde se lo llama.' }
  - { text: 'El valor preestablecido.', feedback: 'El valor preestablecido es una entrada. Usted lo entrega en cada ciclo de escaneo.' }
```

## Qué hará en la práctica

En la práctica recibe una estación de bombeo. El proyecto declara un bloque, `PumpCtl`, en texto estructurado. La bomba 1 ya es un peldaño que llama a su propia instancia. Usted hará que la bomba 2 funcione como la bomba 1, con su propio pulsador de arranque, el mismo pulsador de paro y el mismo permisivo, y después pulsará {{ui:learn.check}}. Las dos bombas deben conservar su propio estado. El escenario dura {{t:120}} ms.
