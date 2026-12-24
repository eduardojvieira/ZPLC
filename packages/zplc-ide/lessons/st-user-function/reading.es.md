## Una función devuelve un valor

Una `FUNCTION` es un trozo de programa con nombre. Recibe valores, calcula un valor y lo devuelve, y el programa la usa dentro de una expresión, como un número. Esta es una función completa:

```st
FUNCTION Twice : INT
VAR_INPUT X : INT; END_VAR
Twice := X * 2;
END_FUNCTION
```

La primera línea da el nombre y el tipo del valor que vuelve: `Twice` devuelve un `INT`. `VAR_INPUT` enumera lo que quien llama debe entregar. La función devuelve su valor asignándolo a **su propio nombre**, aquí `Twice := X * 2;`. ZPLC ejecutó `R := Twice(X := 4);` y `R` valió 8. La función puede estar encima o debajo del `PROGRAM` en el mismo archivo; ZPLC ejecutó ambas formas.

Una llamada puede dar las entradas por nombre, en cualquier orden, o por posición, en el orden de la declaración. Con una función `Sub3` que devuelve `A - B - C`, ZPLC ejecutó la llamada con `C := 1, A := 10, B := 2` y obtuvo 7, y la llamada `(1, 2, 3)` y obtuvo -4. Hay que dar todas las entradas que no tienen un valor inicial en su declaración: sin `C`, la compilación se rechazó con "Function 'Sub3' is called without its parameter 'C'".

## Qué hace la función con el valor

La función termina cuando se ejecutó su última instrucción, o antes, en una instrucción `RETURN;`. `RETURN` no lleva ningún valor: `RETURN X;` se rechaza con "Expected ; after RETURN, got IDENTIFIER 'X'". Una función que asignó su nombre y luego llegó a `RETURN;` dentro de un `IF` entregó a quien la llamó el valor que había asignado.

Si ninguna instrucción ejecutada asignó el nombre, la función devuelve 0, y ZPLC no avisa de nada. Una función que asignaba su nombre solo cuando `X > 10` devolvió 1 con `X := 20`, y en la llamada siguiente, con `X := 5`, devolvió 0, no el 1 de la llamada anterior.

Una función no puede leer una variable del programa que la llama: una función que leyó una variable del programa llamada `Shared` se rechazó con "Unknown identifier 'Shared'". Una entrada es una copia: una función que sumó 100 a su entrada dejó la variable de quien llamaba en 5.

## Una función no conserva nada

Las variables que una función declara con `VAR` empiezan de nuevo en cada llamada. No se conservan entre dos llamadas, y no se comparten con el programa. Una variable local declarada con un valor inicial parte de ese valor cada vez: una función con `VAR Count : INT := 10;` que sumaba 1 devolvió 11 en cada ciclo de escaneo de la ejecución.

Una función no puede conservar un valor propio de un ciclo de escaneo al siguiente. Un `FUNCTION_BLOCK` sí: conserva sus variables entre llamadas, un juego por cada instancia.

## Ejemplo resuelto

Un tanque tiene una válvula de entrada y una de salida, y un panel del operador envía a cada válvula la apertura que quiere, en porcentaje. Un panel puede enviar un número fuera de 0 a 100, y una válvula nunca debe recibirlo. La misma regla sirve para las dos válvulas, así que se escribe una vez, como función:

```st
FUNCTION Percent : INT
VAR_INPUT Request : INT; END_VAR
IF Request < 0 THEN
    Percent := 0;
ELSIF Request > 100 THEN
    Percent := 100;
ELSE
    Percent := Request;
END_IF;
END_FUNCTION

PROGRAM Valves
VAR_INPUT Pick1 AT %I0.0 : BOOL; Pick2 AT %I0.1 : BOOL; Pick3 AT %I0.2 : BOOL; END_VAR
VAR_OUTPUT InletFull AT %QX0.0 : BOOL; OutletShut AT %QX0.1 : BOOL; OutletFull AT %QX0.2 : BOOL; END_VAR
VAR AskInlet : INT; AskOutlet : INT; END_VAR
AskInlet := 0; AskOutlet := 0;
IF Pick1 THEN AskInlet := 130; AskOutlet := -20;
ELSIF Pick2 THEN AskInlet := 40; AskOutlet := 100;
ELSIF Pick3 THEN AskInlet := 101; AskOutlet := 50;
END_IF;
InletFull := Percent(Request := AskInlet) = 100;
OutletShut := Percent(Request := AskOutlet) = 0;
OutletFull := Percent(Request := AskOutlet) = 100;
END_PROGRAM
```

Tres interruptores representan el panel: cada uno fija un par de peticiones. Las llamadas están dentro de comparaciones, como números. ZPLC ejecutó este programa. Al principio ningún interruptor estaba activo, las dos peticiones valían 0 y `OutletShut` estaba en ON. Con `Pick1`, de {{t:100}} ms a {{t:300}} ms, las peticiones eran 130 y -20: `InletFull` pasó a ON y `OutletShut` siguió en ON, porque 130 pasó a 100 y -20 pasó a 0. Con `Pick2`, de {{t:300}} ms a {{t:500}} ms, las peticiones eran 40 y 100: `InletFull` pasó a OFF, `OutletFull` pasó a ON y `OutletShut` pasó a OFF. Con `Pick3`, de {{t:500}} ms a {{t:700}} ms, las peticiones eran 101 y 50: `InletFull` volvió a ON, porque 101 pasó a 100, y `OutletFull` pasó a OFF.

```timing
span: 800
signals:
  - { name: Pick1, edges: [100, 300] }
  - { name: Pick2, edges: [300, 500] }
  - { name: Pick3, edges: [500, 700] }
  - { name: InletFull, edges: [100, 300, 500, 700] }
  - { name: OutletFull, edges: [300, 500] }
  - { name: OutletShut, edges: [0, 300, 700] }
caption: Una sola función limita las peticiones de las dos válvulas
```

Un segundo programa muestra lo que una función no conserva. La función `Nth` suma 1 a una variable propia y la devuelve. `Counter` hace lo mismo, pero es un bloque de función, como los temporizadores y contadores que usted ya usó: el programa declara una instancia, `Tally`, la llama y lee su salida. Aquí solo léalo; la lección siguiente enseña a escribir uno.

```st
FUNCTION Nth : INT
VAR Count : INT; END_VAR
Count := Count + 1;
Nth := Count;
END_FUNCTION

FUNCTION_BLOCK Counter
VAR_OUTPUT Total : INT; END_VAR
VAR Count : INT; END_VAR
Count := Count + 1;
Total := Count;
END_FUNCTION_BLOCK

PROGRAM Keep
VAR_INPUT Go AT %I0.0 : BOOL; END_VAR
VAR_OUTPUT NthIsOne AT %QX0.0 : BOOL; CounterAtThree AT %QX0.1 : BOOL; END_VAR
VAR Tally : Counter; END_VAR
IF Go THEN
    NthIsOne := Nth() = 1;
    Tally();
    CounterAtThree := Tally.Total >= 3;
END_IF;
END_PROGRAM
```

El programa llama a los dos en cada ciclo de escaneo mientras `Go` es TRUE. ZPLC lo ejecutó con `Go` en TRUE desde los {{t:100}} ms hasta el final de la ejecución, a los {{t:400}} ms. Una lámpara que muestra si `Nth` devolvió 1 pasó a ON en la primera llamada y siguió en ON en cada ciclo de escaneo posterior: la función partía de 0 cada vez. Una lámpara que muestra si la cuenta del bloque llegó a 3 pasó a ON a los {{t:120}} ms, en la tercera llamada: el bloque conservó su cuenta de un ciclo de escaneo al siguiente.

```timing
span: 400
signals:
  - { name: Go, edges: [100] }
  - { name: NthIsOne, edges: [100] }
  - { name: CounterAtThree, edges: [120] }
caption: La función devuelve 1 en cada llamada; el bloque cuenta
```

## Errores comunes

- Escribir `RETURN Percent;`. Una función da su valor asignando su nombre, y `RETURN` no lleva nada.
- No asignar nunca el nombre de la función. Un resultado dejado en una variable local se pierde cuando la función termina, y la llamada devuelve 0 sin ningún aviso.
- Asignar el nombre solo en algunos caminos. Los caminos que no asignan nada devuelven 0, no el valor de la llamada anterior.
- Esperar que una variable local recuerde. Empieza de nuevo en cada llamada, así que un contador cuya cuenta vive en la función nunca cuenta.
- Escribir `Percent := 50;` en el programa. El nombre solo se puede asignar dentro de su propia función: ZPLC lo rechaza con "Unknown identifier".
- Leer dentro de la función una variable del programa. Pásela como entrada.
- Llamar a una función como instrucción y olvidar usar el valor. ZPLC lo compila, y el resultado simplemente se descarta.

## Compruebe lo aprendido

```quiz
question: 'Una función declara VAR N : INT; END_VAR, suma 1 a N y asigna N a su propio nombre. Un programa la llama en cada ciclo de escaneo. ¿Qué devuelve la llamada en el décimo ciclo de escaneo?'
options:
  - { text: '1', correct: true, feedback: 'Sí. N empieza de nuevo en cada llamada. En la ejecución, la lámpara que muestra un resultado de 1 siguió en ON en cada llamada.' }
  - { text: '10', feedback: 'Para eso la función tendría que conservar N entre llamadas, y una función no lo hace. Un bloque de función sí.' }
  - { text: '0', feedback: 'La función asigna su nombre, así que el valor es N después de la suma, que es 1.' }
```

```quiz
question: 'Una función asigna su propio nombre solo cuando X > 10. Se llama con X = 20 y devuelve 1. La llamada siguiente es con X = 5. ¿Qué devuelve?'
options:
  - { text: '0', correct: true, feedback: 'Correcto. Ninguna instrucción ejecutada asignó el nombre, así que la llamada devuelve 0. En la ejecución fue 0, sin ningún aviso de ZPLC.' }
  - { text: '1, el valor de la llamada anterior', feedback: 'Una función no conserva nada de una llamada a la siguiente. En la ejecución la segunda llamada devolvió 0.' }
  - { text: 'Nada: ZPLC rechaza compilarla', feedback: 'Se compila sin ningún aviso. En la ejecución devolvió 0.' }
```

```quiz
question: '¿Qué línea da su valor a la función Percent?'
options:
  - { text: 'Percent := Request;', correct: true, feedback: 'Sí. La función devuelve lo que contiene su propio nombre cuando termina.' }
  - { text: 'RETURN Percent;', feedback: 'RETURN no lleva ningún valor. ZPLC rechaza la línea con "Expected ; after RETURN".' }
  - { text: 'Result := Request; con Result una variable de la función', feedback: 'La función se compilaría, pero nada asignó su nombre, así que cada llamada devuelve 0.' }
```

## Qué hará en la práctica

Un horno tiene dos zonas, Bake y Dry, y cada zona tiene su propio rango de consignas. El proyecto inicial pasa cada petición tal como llega. Usted hará que cada consigna siga el rango de su zona, con una función propia que el programa llama, y luego pulsará {{ui:learn.check}}. El escenario recorre ocho pares de peticiones en {{t:900}} ms.
