## Un bloque que se repite mientras se cumple una condición

`WHILE` prueba primero su condición. Si la condición es TRUE ejecuta el bloque, vuelve a probar y sigue así hasta que la condición es FALSE. Entonces el programa continúa después de `END_WHILE`.

```st
WHILE Condicion DO
    ...
END_WHILE;
```

Como la prueba va primero, el bloque puede no ejecutarse ninguna vez. ZPLC ejecutó un `WHILE` cuya condición era FALSE desde el principio, y su bloque se ejecutó 0 veces.

El bucle no cambia nada por sí solo. Algo del bloque tiene que terminarlo, normalmente un contador que sube de uno en uno en cada vuelta hasta que la condición es FALSE. ZPLC ejecutó `WHILE I <= 5 DO I := I + 1; END_WHILE;` con `I` en 1, y `I` valía 6 después del bucle: el bucle sale con el contador un paso más allá del límite que probó.

## Un bloque que se ejecuta primero y se prueba después

`REPEAT` ejecuta su bloque y después prueba la condición que sigue a `UNTIL`. Repite el bloque mientras la condición es FALSE y sale cuando es TRUE.

```st
REPEAT
    ...
UNTIL Condicion
END_REPEAT;
```

La prueba va al final, así que el bloque se ejecuta siempre al menos una vez. ZPLC ejecutó un `REPEAT` cuya condición de `UNTIL` era TRUE desde el principio, y su bloque se ejecutó 1 vez. Note la diferencia de sentido: `WHILE` repite mientras su condición es TRUE, y `REPEAT` repite hasta que su condición es TRUE.

## Salir antes con EXIT

`EXIT` dentro de un bucle lo termina de inmediato, y el programa continúa después de `END_WHILE` o de `END_REPEAT`. Suele escribirse dentro de un `IF`, para el caso en que ya no hay nada más que mirar.

## Todo bucle debe terminar dentro de un ciclo de escaneo

El programa ejecuta un bucle entero, en el ciclo de escaneo que llegó a él. Entre una vuelta y otra no pasa nada más: las entradas no se vuelven a leer. Una instrucción después del bucle ve el resultado de todas las vueltas, y una salida escrita después del bucle muestra ese resultado en el mismo ciclo de escaneo.

Por eso un bucle que no termina no es un bucle que espera. Es un ciclo de escaneo que no acaba. ZPLC cuenta los pasos que el programa da en un ciclo de escaneo y detiene la ejecución cuando un ciclo da demasiados. ZPLC ejecutó `WHILE I < 8000 DO I := I + 1; END_WHILE;` con un `INT` que empieza en 0, y la ejecución siguió. Con 10000 en lugar de 8000 la ejecución se detuvo con `RUNTIME_FAILED`, con el mensaje propio del runtime `zplc_core_run_cycle failed`. Con una suma más en el bloque, 8000 vueltas también la detuvieron: el límite cuenta pasos, no vueltas. Un bucle que no puede terminar se detiene del mismo modo.

Hay dos formas habituales de escribir un bucle que no puede terminar:

- El bloque nunca cambia lo que mira la condición y ningún `EXIT` sale de él. ZPLC ejecutó `WHILE I > 0 DO I := I + 0; END_WHILE;` y la ejecución se detuvo con `RUNTIME_FAILED`.
- El bloque espera una entrada. Las entradas se leen una vez al empezar un ciclo de escaneo, así que ninguna entrada puede cambiar dentro de un bucle. ZPLC ejecutó `WHILE NOT Sel DO ... END_WHILE;` con un escenario que pone `Sel` en ON a los {{t:50}} ms. `Sel` estaba en OFF en el primer ciclo de escaneo, el bucle nunca terminó y la ejecución se detuvo con `RUNTIME_FAILED`. Para esperar una entrada, deje que el programa termine el ciclo de escaneo y mire la entrada en el siguiente.

Un bucle que termina también debe hacerlo en un número de vueltas que un ciclo de escaneo pueda permitirse. Un bucle sobre los elementos de un arreglo termina después de tantas vueltas como elementos tiene el arreglo, si su contador sube de uno en uno en cada vuelta.

## La condición de un bucle que recorre un arreglo

Un bucle que recorre un arreglo tiene dos motivos para detenerse: encontró lo que busca o llegó al último elemento. Escribir los dos en una sola condición tiene una trampa. ZPLC calcula los dos lados de `AND` y de `OR`, aunque el primero ya decida el resultado. ZPLC ejecutó `I <= 5 AND T[I]` con `I` en 6 y una `T` de cinco elementos: el primer lado era FALSE, pero la ejecución se detuvo con `RUNTIME_FAILED`. `I > 5 OR T[I]` también la detuvo, y `I <= 5 AND T[1]` se ejecutó sin problema. Una condición que lee un elemento no debe, por tanto, evaluarse con un índice fuera del arreglo.

## Ejemplo resuelto

Un camión recibe cinco cajas de una cinta, en el orden en que llegan, y puede cargar 100 kg. Toma una caja solo si el total con esa caja queda en 100 kg o menos, y se detiene en la primera caja que no cabe, aunque después venga otra más ligera. Dos interruptores eligen la carga: sin ninguno, las cajas son de 20 kg cada una; con `Heavy` son de 40, 30, 20, 40 y 10 kg; y con `Huge` son de 120, 10, 10, 10 y 10 kg. La lámpara `Left` está en ON cuando alguna caja se queda atrás, `Three` cuando hay exactamente tres cajas en el camión y `Empty` cuando no hay ninguna.

```st
PROGRAM Lorry
VAR_INPUT Heavy AT %I0.0 : BOOL; Huge AT %I0.1 : BOOL; END_VAR
VAR_OUTPUT Left AT %QX0.0 : BOOL; Three AT %QX0.1 : BOOL; Empty AT %QX0.2 : BOOL; END_VAR
VAR Weight : ARRAY[1..5] OF INT; Loaded : INT; Total : INT; END_VAR
IF Huge THEN
    Weight[1] := 120; Weight[2] := 10; Weight[3] := 10; Weight[4] := 10; Weight[5] := 10;
ELSIF Heavy THEN
    Weight[1] := 40; Weight[2] := 30; Weight[3] := 20; Weight[4] := 40; Weight[5] := 10;
ELSE
    Weight[1] := 20; Weight[2] := 20; Weight[3] := 20; Weight[4] := 20; Weight[5] := 20;
END_IF;
Loaded := 0;
Total := 0;
WHILE Loaded < 5 DO
    IF Total + Weight[Loaded + 1] > 100 THEN
        EXIT;
    END_IF;
    Total := Total + Weight[Loaded + 1];
    Loaded := Loaded + 1;
END_WHILE;
Left := Loaded < 5;
Three := Loaded = 3;
Empty := Loaded = 0;
END_PROGRAM
```

`Loaded` cuenta las cajas que hay en el camión, y la caja siguiente es `Weight[Loaded + 1]`. El bucle termina de una de dos maneras: hay cinco cajas en el camión, o `EXIT` lo deja en la primera caja que no cabe. La condición `Loaded < 5` mantiene `Loaded + 1` dentro del arreglo. Las dos variables se ponen en 0 antes del bucle, porque una variable conserva su valor del ciclo de escaneo anterior.

ZPLC lo ejecutó con un escenario: las cajas son de 20 kg cada una al empezar, `Heavy` está en ON de {{t:200}} ms a {{t:400}} ms y `Huge` de {{t:600}} ms a {{t:800}} ms. Con las cajas de 20 kg no hubo ninguna lámpara en ON. Con `Heavy`, `Left` y `Three` pasaron a ON a los {{t:200}} ms y a OFF a los {{t:400}} ms: se cargaron tres cajas, de 40, 30 y 20 kg, y la caja de 10 kg del final se quedó atrás, aunque habría cabido. Con `Huge`, `Left` y `Empty` pasaron a ON a los {{t:600}} ms y a OFF a los {{t:800}} ms. Cada lámpara cambió en la misma muestra que su interruptor, así que todo el bucle se había ejecutado en ese ciclo de escaneo.

```timing
span: 1000
signals:
  - { name: Heavy, edges: [200, 400] }
  - { name: Huge, edges: [600, 800] }
  - { name: Left, edges: [200, 400, 600, 800] }
  - { name: Three, edges: [200, 400] }
  - { name: Empty, edges: [600, 800] }
caption: El camión carga cajas hasta la primera que no cabe
```

El mismo camión con `REPEAT` se escribe así:

```st
Loaded := 0;
Total := 0;
REPEAT
    Total := Total + Weight[Loaded + 1];
    Loaded := Loaded + 1;
UNTIL Loaded = 5 OR Total > 100
END_REPEAT;
```

El bloque se ejecuta antes de probar nada, así que este camión carga la caja que pasa del límite y solo entonces se detiene. ZPLC lo ejecutó con el mismo escenario. Con `Heavy`, `Three` siguió en OFF, porque se cargó una cuarta caja. Con `Huge`, `Empty` siguió en OFF, porque se cargó la primera caja, de 120 kg. El programa no está mal para todos los casos, pero responde otra pregunta: comprueba el total después de cada caja y no antes.

## Errores comunes

- Escribir un bucle cuyo bloque ni cambia lo que mira su condición ni sale con `EXIT`. El ciclo de escaneo no termina nunca y la ejecución se detiene.
- Esperar una entrada dentro de un bucle. Las entradas no cambian hasta el ciclo de escaneo siguiente.
- Esperar que `REPEAT` pruebe antes que su bloque. Prueba después, así que su bloque se ejecuta al menos una vez, también cuando no debería ejecutarse.
- Leer un elemento de un arreglo en la condición del bucle con un índice que puede quedar fuera del arreglo. Se evalúan los dos lados de `AND`.
- Contar con el contador después del bucle. Cuando el límite termina el bucle, el contador queda un paso más allá.
- Dejar una variable que el bucle cambia tal como la dejó el ciclo de escaneo anterior. El bucle empieza con ese valor.

## Compruébelo usted

```quiz
question: Un bucle WHILE llega con su condición ya en FALSE. ¿Cuántas veces se ejecuta su bloque?
options:
  - { text: '0 veces', correct: true, feedback: 'Sí. WHILE prueba primero. En la ejecución el bloque se ejecutó 0 veces.' }
  - { text: 'Una vez, como REPEAT', feedback: 'Eso es REPEAT, que prueba después de su bloque. WHILE prueba antes, y el bloque se ejecutó 0 veces.' }
  - { text: 'Hasta el ciclo de escaneo siguiente', feedback: 'Un bucle no se reparte en varios ciclos de escaneo. Termina dentro del ciclo que llegó a él.' }
```

```quiz
question: Un bucle REPEAT llega con su condición de UNTIL ya en TRUE. ¿Cuántas veces se ejecuta su bloque?
options:
  - { text: '1 vez', correct: true, feedback: 'Correcto. REPEAT ejecuta su bloque y prueba después. En la ejecución el bloque se ejecutó 1 vez.' }
  - { text: '0 veces', feedback: 'Eso es WHILE. REPEAT prueba después de su bloque, así que el bloque se ejecuta una vez aunque la condición sea TRUE desde el principio.' }
  - { text: 'Hasta que la condición cambie', feedback: 'Una condición que ya es TRUE termina el bucle después de la primera vuelta.' }
```

```quiz
question: Un programa tiene WHILE NOT Sel DO ... END_WHILE; y Sel está en OFF en el ciclo de escaneo que llega a él. El escenario pone Sel en ON a los 50 ms. ¿Qué ocurrió?
options:
  - { text: 'El bucle nunca terminó y la ejecución se detuvo con RUNTIME_FAILED', correct: true, feedback: 'Sí. La entrada se lee una vez al empezar el ciclo de escaneo, así que no puede cambiar dentro del bucle. En la ejecución Sel estaba en OFF en el primer ciclo de escaneo, y la ejecución se detuvo.' }
  - { text: 'El bucle terminó a los 50 ms, cuando Sel pasó a ON', feedback: 'El tiempo no avanza dentro de un ciclo de escaneo. El bucle necesitaría que la entrada cambiara mientras el ciclo se ejecuta, y no cambia.' }
  - { text: 'El bucle se omitió porque la condición nunca fue TRUE', feedback: 'La condición era TRUE: Sel estaba en OFF, así que NOT Sel era TRUE, y el bucle se ejecutó sin fin.' }
```

## Lo que hará en la práctica

Una estantería tiene cinco huecos, y un interruptor de presencia dice si hay una tarima en cada uno. Seis lámparas muestran dónde va la próxima tarima: una lámpara por hueco y una que dice que la estantería está llena. El proyecto inicial copia los cinco interruptores en un arreglo y escribe las lámparas a partir de una variable llamada `Free`. Usted escribirá el bucle que le da su valor a `Free` en cada ciclo de escaneo y después pulsará {{ui:learn.check}}. El escenario dura {{t:1000}} ms y la estantería cambia nueve veces.
