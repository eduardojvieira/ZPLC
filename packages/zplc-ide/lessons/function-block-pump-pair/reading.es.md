## Un bloque con memoria propia

Una máquina suele tener varias partes que se comportan igual: dos bombas, tres válvulas, cuatro puertas. Si la lógica se copia una vez por cada parte, un error encontrado en una copia hay que corregirlo en todas.

Un **bloque de función** es lógica escrita una sola vez, con un nombre, que un programa puede usar tantas veces como necesite. Tiene entradas que el programa le da, salidas que el programa lee y variables propias que conservan su valor de una llamada a la siguiente. Usted ya conoce algunos: el TON y el TP de las lecciones de temporizadores son bloques de función que trae ZPLC. En texto estructurado también puede escribir los suyos.

Hay dos cosas que conviene distinguir.

- La **declaración** es el plano. Enumera las entradas, las salidas y las variables del bloque y contiene su cuerpo. Se escribe una sola vez, entre `FUNCTION_BLOCK` y `END_FUNCTION_BLOCK`.
- Una **instancia** es una copia en funcionamiento del plano. Un programa la crea declarando una variable cuyo tipo es el bloque. El programa llama a la instancia por su nombre en cada ciclo de escaneo y le da valores para sus entradas. Cada instancia tiene sus propias salidas y sus propias variables.

El cuerpo se ejecuta cada vez que se llama a su instancia, y no se ejecuta si nadie la llama. El cuerpo no borra una salida al comenzar, así que una salida conserva el valor que tenía después de la llamada anterior, salvo que el cuerpo la escriba. El programa lee una salida con el nombre de la instancia, un punto y el nombre de la salida, por ejemplo `Switch1.On`.

## Ejemplo resuelto

Un pasillo tiene dos luces, cada una con su propio pulsador. Una pulsación debe encender su luz si está apagada y apagarla si está encendida, y un pulsador que queda pulsado debe contar como una sola pulsación. El bloque `Flip` hace esto para una luz. Cambia `On` cuando `Press` sube, y su variable `Last` recuerda el valor que tenía `Press` en la llamada anterior, para que un pulsador mantenido no vuelva a cambiarla. El programa declara dos instancias del bloque y llama a cada una con su propio pulsador.

```st
FUNCTION_BLOCK Flip
VAR_INPUT Press : BOOL; END_VAR
VAR_OUTPUT On : BOOL; END_VAR
VAR Last : BOOL; END_VAR
IF Press AND NOT Last THEN
    On := NOT On;
END_IF;
Last := Press;
END_FUNCTION_BLOCK

PROGRAM Lights
VAR_INPUT Button1 AT %I0.0 : BOOL; Button2 AT %I0.1 : BOOL; END_VAR
VAR_OUTPUT Lamp1 AT %Q0.0 : BOOL; Lamp2 AT %Q0.1 : BOOL; END_VAR
VAR Switch1 : Flip; Switch2 : Flip; END_VAR
Switch1(Press := Button1);
Switch2(Press := Button2);
Lamp1 := Switch1.On;
Lamp2 := Switch2.On;
END_PROGRAM
```

ZPLC ejecutó este programa con un escenario. `Button1` se pulsó a los {{t:10}} ms y `Lamp1` pasó a ON en ese ciclo de escaneo. `Button2` se pulsó a los {{t:30}} ms y `Lamp2` pasó a ON, mientras que `Lamp1` no cambió. `Button1` se pulsó otra vez a los {{t:60}} ms: `Lamp1` pasó a OFF y `Lamp2` siguió en ON. Por último, `Button2` bajó a los {{t:80}} ms y siguió pulsado hasta los {{t:100}} ms. `Lamp2` pasó a OFF a los {{t:80}} ms y siguió en OFF durante los {{t:20}} ms que el pulsador estuvo pulsado.

Las dos instancias salen del mismo plano, y cada una conservó su propio `On` y su propio `Last`.

```timing
span: 110
signals:
  - { name: Button1, edges: [10, 20, 60, 70] }
  - { name: Button2, edges: [30, 40, 80, 100] }
  - { name: Lamp1, edges: [10, 60] }
  - { name: Lamp2, edges: [30, 80] }
caption: Cada lámpara cambia solo con su propio pulsador, aunque las dos salen del bloque Flip
```

## Errores comunes

- Usar una sola instancia para dos máquinas. En una ejecución en la que las dos lámparas leían la instancia `Switch1`, `Lamp2` pasó a ON a los {{t:10}} ms, cuando solo se había pulsado `Button1`. Dos máquinas necesitan dos instancias.
- Olvidar recordar la entrada anterior. Sin `Last := Press;`, un pulsador mantenido cambia la lámpara en cada ciclo de escaneo. En una ejecución, `Lamp2` cambió a los {{t:80}} ms y otra vez a los {{t:90}} ms mientras `Button2` seguía pulsado.
- No llamar a la instancia. Una instancia declarada a la que nadie llama no hace nada. En una ejecución sin las dos llamadas, ambas lámparas siguieron en OFF.

## Compruébelo usted

```quiz
question: En el pasillo, Lamp2 está en ON y se vuelve a pulsar Button1. ¿Qué le pasa a Lamp2?
options:
  - { text: 'Nada: sigue en ON hasta que se pulse su propio pulsador', correct: true, feedback: 'Sí. En la ejecución Button1 se pulsó a los 60 ms y Lamp1 pasó a OFF, mientras que Lamp2 siguió en ON hasta que se pulsó Button2 a los 80 ms.' }
  - { text: 'Pasa a OFF también, porque las dos luces usan el mismo bloque', feedback: 'Usan el mismo plano, no la misma memoria. Cada instancia tiene su propio On y su propio Last.' }
  - { text: 'Cambia, porque hubo una pulsación', feedback: 'La pulsación llega solo a la entrada de Switch1. Switch2 solo ve Button2.' }
```

```quiz
question: ¿Dónde recuerda Flip que su pulsador ya estaba pulsado en el ciclo de escaneo anterior?
options:
  - { text: 'En su variable Last, que conserva su valor entre llamadas', correct: true, feedback: 'Sí. Las variables de un bloque pertenecen a la instancia y conservan su valor de una llamada a la siguiente.' }
  - { text: 'En el programa, que tiene que guardarlo para el bloque', feedback: 'El programa no lo guarda. La memoria está dentro de la instancia.' }
  - { text: 'En ningún sitio: el bloque empieza desde cero en cada llamada', feedback: 'Entonces un pulsador mantenido cambiaría la lámpara en cada ciclo de escaneo. En la ejecución sin Last := Press, Lamp2 cambió a los 80 ms y otra vez a los 90 ms.' }
```

## Qué hará en la práctica

Una estación de bombeo tiene dos bombas, cada una con su propio pulsador de arranque y de parada. El proyecto inicial ya declara dos instancias de un bloque llamado `Latch` y las llama, una por bomba, pero el cuerpo de `Latch` está vacío, así que ninguna bomba arranca nunca. Usted escribirá el cuerpo una sola vez y decidirá qué hace una bomba cuando el arranque y la parada llegan juntos, y después pulsará {{ui:learn.check}}. El escenario dura {{t:110}} ms.
