## Varios valores del mismo tipo con un solo nombre

Un `ARRAY` (arreglo) guarda varios valores del mismo tipo con un solo nombre. Esta línea declara cinco valores `INT`:

```st
VAR Weights : ARRAY[1..5] OF INT; END_VAR
```

Cada valor es un **elemento**. Su lugar en el arreglo es su **índice**, que se escribe entre corchetes: `Weights[1]` es el primer elemento y `Weights[5]` es el último. Los dos números de `1..5` son los **límites**, y usted los elige. `ARRAY[0..4] OF INT` también guarda cinco elementos, de `[0]` a `[4]`, y los límites pueden ser negativos: ZPLC ejecutó un programa que escribió `[-2]` y `[2]` de un `ARRAY[-2..2]` y leyó de vuelta los mismos valores.

Un elemento que ninguna instrucción ha escrito vale 0. ZPLC leyó los elementos `[1]` y `[5]` de un `ARRAY[1..5] OF INT` en el primer ciclo de escaneo, antes de que ninguna instrucción los escribiera, y los dos valían 0.

## Un índice fuera de los límites

Los límites forman parte de la declaración, y ZPLC los comprueba. Cuando el índice es un número escrito en el programa, la compilación lo rechaza. Leer `Weights[6]` del arreglo anterior detuvo la compilación con `Array index 6 is outside the bounds 1..5 of 'Weights'`, y `Weights[0]` la detuvo del mismo modo.

Cuando el índice es una variable, la compilación no puede conocer su valor, así que acepta el programa. ZPLC compiló un programa que leía `Taken[I]` después de `FOR I := 1 TO 4`, con `I` en 5 y un `Taken` de cuatro elementos, y la ejecución del escenario falló con `RUNTIME_FAILED`.

## FOR repite un bloque una vez por cada valor de un contador

```st
FOR I := 1 TO 4 DO
    ...
END_FOR;
```

`I` es una variable `INT` que usted declara. El bucle le da el primer valor, ejecuta el bloque, suma 1, vuelve a ejecutar el bloque, y sigue así hasta que `I` pasaría del último valor. El bloque se ejecuta una vez por cada valor, así que `I` puede ser el índice de un elemento.

Después de la última vuelta, `I` queda un paso más allá del último valor. ZPLC ejecutó `FOR I := 1 TO 5` y `I` valía 6 después de `END_FOR`. Con `TO 4` valía 5, que está fuera de un arreglo de cuatro elementos.

`BY` fija el paso, y sin él el paso es 1. ZPLC ejecutó estos bucles con el contador `I`:

| Bucle                    | Lo que hizo                                                             |
| ------------------------ | ----------------------------------------------------------------------- |
| `FOR I := 1 TO 5 BY 2`   | tres vueltas, con `I` en 1, 3 y 5; la suma de los valores de `I` fue 9 |
| `FOR I := 5 TO 1 BY -1`  | cinco vueltas, la primera con `I` en 5 y la última en 1                 |
| `FOR I := 5 TO 1`        | ninguna vuelta, e `I` se quedó en 5                                     |

La última fila es un error fácil de cometer. Un bucle que cuenta hacia atrás necesita un paso negativo. Sin él, su primer valor ya está más allá del último y el bloque no se ejecuta nunca.

## Un bucle se ejecuta entero dentro de un ciclo de escaneo

El programa sale de un `FOR` solo después de su última vuelta, y solo entonces ejecuta la instrucción siguiente. Todas las vueltas pertenecen al ciclo de escaneo que las empezó. Una instrucción después de `END_FOR` ve el resultado de todas las vueltas, y una salida escrita después del bucle muestra ese resultado en el mismo ciclo.

## Ejemplo resuelto

Un estante tiene cuatro baldas, y cada una tiene un interruptor de presencia: `Sw1` a `Sw4` están en TRUE mientras hay un paquete en esa balda. La lámpara `Busy` debe estar en ON mientras dos o más baldas estén ocupadas, y la lámpara `Full` mientras lo estén las cuatro.

```st
PROGRAM Rack
VAR_INPUT Sw1 AT %I0.0 : BOOL; Sw2 AT %I0.1 : BOOL; Sw3 AT %I0.2 : BOOL; Sw4 AT %I0.3 : BOOL; END_VAR
VAR_OUTPUT Busy AT %QX0.0 : BOOL; Full AT %QX0.1 : BOOL; END_VAR
VAR Taken : ARRAY[1..4] OF BOOL; I : INT; Count : INT; END_VAR
Taken[1] := Sw1; Taken[2] := Sw2; Taken[3] := Sw3; Taken[4] := Sw4;
Count := 0;
FOR I := 1 TO 4 DO
    IF Taken[I] THEN
        Count := Count + 1;
    END_IF;
END_FOR;
Busy := Count >= 2;
Full := Count = 4;
END_PROGRAM
```

El programa copia los cuatro interruptores en el arreglo, cuenta los elementos que están en TRUE y escribe las dos lámparas a partir de la cuenta. ZPLC lo ejecutó con un escenario: `Sw1` está en TRUE desde los {{t:100}} ms hasta los {{t:400}} ms, `Sw3` desde los {{t:200}} ms hasta los {{t:400}} ms, `Sw2` desde los {{t:300}} ms hasta los {{t:400}} ms y `Sw4` desde los {{t:300}} ms hasta los {{t:500}} ms. `Busy` pasó a ON a los {{t:200}} ms, cuando se ocupó la segunda balda, y `Full` pasó a ON a los {{t:300}} ms, cuando se ocuparon la tercera y la cuarta en el mismo ciclo de escaneo. Las dos pasaron a OFF a los {{t:400}} ms. En los ciclos de {{t:200}} ms, {{t:300}} ms y {{t:400}} ms las lámparas ya mostraban el resultado de todo el bucle, sin ningún ciclo intermedio.

```timing
span: 600
signals:
  - { name: Sw1, edges: [100, 400] }
  - { name: Sw3, edges: [200, 400] }
  - { name: Sw2, edges: [300, 400] }
  - { name: Sw4, edges: [300, 500] }
  - { name: Busy, edges: [200, 400] }
  - { name: Full, edges: [300, 400] }
caption: Las dos lámparas siguen el número de baldas ocupadas
```

La línea `Count := 0;` está ahí porque una variable conserva su valor de un ciclo de escaneo al siguiente. ZPLC ejecutó el mismo estante sin esa línea. `Busy` pasó a ON a los {{t:110}} ms con una sola balda ocupada y no volvió a OFF nunca, y `Full` estuvo en ON solo desde los {{t:130}} ms hasta los {{t:140}} ms, porque `Count` siguió creciendo en cada ciclo de escaneo.

## Errores comunes

- Leer el elemento `[0]` de un arreglo que empieza en 1, o el elemento siguiente al último. Un número se rechaza al compilar el programa, y una variable hace fallar la ejecución.
- Usar el contador después del bucle. Vale un paso más allá del último valor, no el último.
- Escribir un bucle que cuenta hacia atrás sin `BY -1`. El bloque no se ejecuta nunca.
- Esperar que un bucle se reparta en varios ciclos de escaneo. Se ejecuta entero, y el ciclo sigue solo después de él.
- Dejar una variable que el bucle modifica como la dejó el ciclo anterior. Empieza el bucle con ese valor.

## Compruébelo usted

```quiz
question: ¿Qué valores toma I en FOR I := 1 TO 5 BY 2?
options:
  - { text: '1, 3 y 5', correct: true, feedback: 'Sí. En la ejecución el bloque se ejecutó tres veces, y la suma de los valores de I fue 9.' }
  - { text: '1, 2, 3, 4 y 5', feedback: 'Ese es el bucle sin BY. Con BY 2 el contador sube de 2 en 2, y la ejecución dio tres vueltas.' }
  - { text: '2 y 4', feedback: 'El contador empieza en el primer valor, 1, no un paso después.' }
```

```quiz
question: ¿Cuánto vale I después de FOR I := 1 TO 5 DO ... END_FOR;?
options:
  - { text: '6', correct: true, feedback: 'Correcto. El bucle suma 1 después de la última vuelta y entonces se detiene, y ZPLC mostró I en 6.' }
  - { text: '5', feedback: '5 es el valor de la última vuelta. Después del bucle el contador ha avanzado un paso más, y ZPLC mostró 6.' }
  - { text: '1', feedback: 'El contador no vuelve a su primer valor cuando termina el bucle. ZPLC mostró 6.' }
```

```quiz
question: Weights es un ARRAY[1..5] OF INT, y un programa lee Weights[6] con el número 6 escrito en la instrucción. ¿Cuándo lo rechaza ZPLC?
options:
  - { text: 'Al compilar el programa', correct: true, feedback: 'Sí. La compilación se detuvo con "Array index 6 is outside the bounds 1..5". Un índice variable es distinto: solo se detecta cuando el programa se ejecuta.' }
  - { text: 'Al ejecutar el programa, en el ciclo de escaneo que lo lee', feedback: 'Eso es lo que ocurre con un índice variable. Un número lo conoce la compilación, que lo rechazó.' }
  - { text: 'Nunca: la lectura da 0', feedback: 'ZPLC lo rechazó al compilar, y una variable que salió de los límites hizo fallar la ejecución.' }
```

## Qué hará en la práctica

Un banco carga los niveles de cinco tanques en un arreglo llamado `Levels`, y cinco interruptores eligen qué conjunto de cinco niveles carga. El proyecto inicial declara el arreglo y las variables `Largest` y `Sum`, y escribe las tres lámparas a partir de ellas. Usted escribirá las instrucciones que dan sus valores a `Largest` y `Sum`, y después pulsará {{ui:learn.check}}. El escenario dura {{t:900}} ms y el banco cambia sus niveles ocho veces.
