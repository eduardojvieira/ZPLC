## Un valor que pertenece al proyecto

Una variable que se declara con `VAR` dentro de un programa pertenece a ese programa. Una variable declarada dentro de un bloque de función pertenece a una instancia del bloque. Una instrucción de fuera no puede usar ninguna de las dos solo por su nombre.

A veces un valor debe verse desde varios lugares: una cuenta que el programa cambia y un bloque lee, o al revés. Para eso ST tiene la **variable global**. Se declara en un bloque `VAR_GLOBAL`, fuera de todo programa o bloque, y existe una sola vez en todo el proyecto:

```st
VAR_GLOBAL
    Starts : INT;
END_VAR
```

Una global puede estar en su propio archivo, como en esta lección, donde es `src/Globals.st`. ZPLC compiló un proyecto con este archivo y un segundo archivo con el programa, y el programa y el bloque del ejemplo de abajo usaron `Starts`. Una global conserva su valor de un ciclo de escaneo al siguiente, como las variables de un programa.

## Úsela en un bloque con VAR_EXTERNAL

Un bloque de función enumera la global que usa en un bloque `VAR_EXTERNAL`, con el mismo nombre y el mismo tipo que el `VAR_GLOBAL`:

```st
FUNCTION_BLOCK WearWatch
VAR_EXTERNAL Starts : INT; END_VAR
VAR_OUTPUT ServiceDue : BOOL; END_VAR
ServiceDue := Starts >= 3;
END_FUNCTION_BLOCK
```

`VAR_EXTERNAL` no crea ninguna variable. Dice: este nombre no es mío, es la global de ese nombre. El bloque puede leerla y también escribirla; una escritura del bloque es una escritura en la única variable que todos ven.

En un programa, ZPLC comprueba la línea. Un `VAR_EXTERNAL` con un nombre que ningún `VAR_GLOBAL` tiene se rechazó con `VAR_EXTERNAL 'Count' has no VAR_GLOBAL declaration`, y uno con otro tipo con `VAR_EXTERNAL 'Starts' is declared with another type than its VAR_GLOBAL`. En un bloque, ZPLC no comprueba la línea. Un nombre que ningún `VAR_GLOBAL` tiene se rechaza solo donde una instrucción del bloque lo usa, con `Unknown identifier 'Count'`; una línea que ninguna instrucción usa se compiló sin ningún mensaje. El tipo de la línea no tiene efecto: el nombre representa la global con el tipo de la global. En una ejecución, un bloque cuya línea decía `DINT` para la cuenta `Starts`, de tipo `INT`, se compiló sin ningún mensaje, y la cuenta pasó de 32767 a -32768, como hace un `INT`. Por eso compare usted mismo el nombre y el tipo de la línea con la global. En las ejecuciones de esta lección, un programa y un bloque que usaron la global sin ninguna línea `VAR_EXTERNAL` también se compilaron; la línea sigue siendo la forma de decirle al lector que el nombre no es local.

## Un valor, varios escritores

Una global puede escribirse desde cada lugar que la usa. Ese es su uso, y su riesgo: cuando el valor es incorrecto, cada instrucción que lo escribe es un lugar donde buscar. En cada ciclo de escaneo las instrucciones se ejecutan de arriba abajo, así que el orden de las escrituras y de las llamadas decide lo que cada lector ve en ese ciclo.

## Qué declara RETAIN

`RETAIN` es una palabra que se añade a una declaración: `VAR RETAIN` para una variable de un programa, o `VAR_GLOBAL RETAIN` para una global. No cambia lo que la variable contiene durante una ejecución. Cambia dónde la pone ZPLC: en la memoria retentiva. Ninguna ejecución de esta página muestra más que eso.

Para qué sirve `RETAIN`, conservar un valor tras un reinicio, no puede comprobarse aquí. Un escenario no tiene ningún evento de reinicio, así que {{ui:learn.check}} no puede calificarlo, y un aprobado no dice nada sobre lo que haría un reinicio. La página de la documentación sobre variables retentivas explica cuándo se guarda esa memoria, cuándo se restaura, qué la descarta, lo que se ha verificado y lo que no se ha medido en una placa.

## Ejemplo resuelto

Una estación de bombeo cuenta los arranques de una bomba, porque una bomba que arranca demasiado a menudo se desgasta. El programa cuenta cada arranque en una global, y un bloque enciende una lámpara de servicio a partir de esa cuenta. La global está en su propio archivo:

```st
VAR_GLOBAL
    Starts : INT;
END_VAR
```

El programa escribe la cuenta y llama al bloque:

```st
PROGRAM Pump
VAR_INPUT Run AT %I0.0 : BOOL; END_VAR
VAR_OUTPUT ServiceLamp AT %QX0.0 : BOOL; END_VAR
VAR Edge : R_TRIG; Watch : WearWatch; END_VAR
Edge(CLK := Run);
IF Edge.Q THEN
    Starts := Starts + 1;
END_IF;
Watch();
ServiceLamp := Watch.ServiceDue;
END_PROGRAM
```

ZPLC lo ejecutó con un escenario que activa `Run` cuatro veces, de {{t:100}} a {{t:200}} ms, de {{t:300}} a {{t:400}} ms, de {{t:500}} a {{t:600}} ms y de {{t:700}} a {{t:800}} ms. `ServiceLamp` estaba en OFF a los {{t:450}} ms, con dos arranques contados. Pasó a ON a los {{t:500}} ms, en el ciclo de escaneo del tercer arranque, y siguió en ON hasta el final de la ejecución, a los {{t:1000}} ms. Nada en el programa devuelve `Starts` a 0.

```timing
span: 1000
signals:
  - { name: Run, edges: [100, 200, 300, 400, 500, 600, 700, 800] }
  - { name: ServiceLamp, edges: [500] }
caption: La lámpara pasa a ON con el tercer arranque, leído por el bloque desde la global
```

El programa llama a `Watch()` después de la línea que suma un arranque. En una segunda ejecución la llamada iba antes de esa línea, y la lámpara pasó a ON a los {{t:510}} ms, un ciclo de escaneo más tarde, porque el bloque leyó `Starts` antes de que el programa lo cambiara.

## Errores comunes

- Declarar de nuevo el nombre dentro del bloque con `VAR`. El bloque tiene entonces una variable propia con el nombre de la global. En una ejecución, un `WearWatch` con su propio `Starts` se compiló sin ningún mensaje, y `ServiceLamp` siguió en OFF durante toda la ejecución, porque el bloque leía su propio `Starts`, que nada cambiaba. En un programa la misma repetición se rechazó con `Symbol 'Starts' already defined`.
- Contar dentro del bloque en una variable local y esperar que el programa la vea con el nombre de la global. Son dos variables.
- Escribir la global desde dos lugares que cuentan el mismo evento. La cuenta sube entonces dos veces por evento.
- Leer una global antes de la línea que la actualiza en el mismo ciclo de escaneo, y ver el valor anterior.
- Tomar un aprobado de {{ui:learn.check}} como prueba de que una variable `RETAIN` sobrevive a un reinicio. El escenario no puede reiniciar.

## Compruebe lo aprendido

```quiz
question: En la estación de bombeo, el bloque WearWatch se llama antes de la línea que suma un arranque. Llega el tercer arranque. ¿Cuándo pasa ServiceLamp a ON?
options:
  - { text: 'Un ciclo de escaneo más tarde que en el ejemplo', correct: true, feedback: 'Sí. El bloque lee Starts antes de que el programa lo cambie, así que la lámpara lo sigue en el ciclo siguiente. En la segunda ejecución pasó a ON a los 510 ms en lugar de a los 500 ms.' }
  - { text: 'En el mismo ciclo de escaneo, porque Starts es global', feedback: 'Una global es una sola variable, no un mensaje. El bloque ve el valor que Starts tiene en el momento en que el bloque se ejecuta.' }
  - { text: 'Nunca, porque un bloque no puede ver una global', feedback: 'El bloque sí ve la global. En este ciclo solo ve el valor anterior, y la lámpara pasa a ON en el siguiente.' }
```

```quiz
question: 'Un bloque declara VAR Starts : INT; END_VAR, y en el proyecto existe un VAR_GLOBAL Starts. El programa cuenta en la global. ¿Qué lee el bloque?'
options:
  - { text: 'Su propio Starts, que el programa nunca cambia', correct: true, feedback: 'Correcto. En la ejecución ServiceLamp siguió en OFF. Un nombre declarado dentro del bloque oculta la global del mismo nombre.' }
  - { text: 'La global, porque los nombres son iguales', feedback: 'Solo una línea VAR_EXTERNAL, o ninguna declaración, hace que el nombre represente la global. Un VAR declara una variable nueva.' }
  - { text: 'Nada: ZPLC se niega a compilarlo', feedback: 'En un programa ZPLC rechaza el nombre repetido, pero en un bloque se compiló sin ningún mensaje en la ejecución.' }
```

```quiz
question: 'Un proyecto declara VAR_GLOBAL RETAIN Total : INT; y el escenario de una lección se aprueba. ¿Qué muestra el aprobado sobre un reinicio?'
options:
  - { text: 'Nada: un escenario no tiene ningún evento de reinicio', correct: true, feedback: 'Correcto. Dentro de una ejecución una variable retentiva se comporta como cualquier otra, y {{ui:learn.check}} no puede reiniciar el programa.' }
  - { text: 'Que Total conserva su valor tras un reinicio', feedback: 'El escenario nunca reinicia el programa, así que no puede mostrar eso.' }
  - { text: 'Que Total se pierde tras un reinicio', feedback: 'El escenario nunca reinicia el programa, así que tampoco puede mostrar eso.' }
```

## Lo que hará en la práctica

Una estación de empaque cuenta las botellas que entran en una caja. La cuenta `Packed` es una global declarada en su propio archivo, y tres lámparas la siguen. El proyecto inicial tiene un bloque que cuenta las botellas y un programa que enciende las lámparas. Usted lo corregirá para que las lámparas sigan las botellas contadas desde el último borrado, y luego pulsará {{ui:learn.check}}. El escenario trae seis botellas, un borrado, una botella junto con un borrado y una botella más, en {{t:1200}} ms.
