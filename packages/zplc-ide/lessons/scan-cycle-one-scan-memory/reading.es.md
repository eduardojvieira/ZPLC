## Un ciclo a la vez

Un PLC ejecuta su programa una y otra vez, en un bucle que se llama **ciclo de escaneo**. Cada ciclo tiene tres partes, siempre en el mismo orden:

1. Lee todas las entradas y guarda una copia de ellas para todo el ciclo.
2. Ejecuta el programa una vez, desde la primera instrucción hasta la última.
3. Escribe todas las salidas.

Después empieza el ciclo siguiente. Una entrada que cambia en medio de un ciclo solo se ve al comienzo del siguiente, y una salida toma el último valor que el programa le dio durante el ciclo.

## Las partes de un programa

Antes de escribir un programa propio, aquí hay uno pequeño con todas las partes que usan las lecciones.

```st
PROGRAM DoorLamp
VAR_INPUT DoorOpen AT %I0.0 : BOOL; END_VAR
VAR_OUTPUT Lamp AT %Q0.0 : BOOL; Quiet AT %Q0.1 : BOOL; END_VAR
VAR Late : BOOL := FALSE; END_VAR
(* la lámpara sigue a la puerta, un ciclo tarde *)
Lamp := Late;
Quiet := NOT Late AND NOT DoorOpen;
Late := DoorOpen;
END_PROGRAM
```

- **Declaraciones.** Todo nombre que usa el programa se declara primero, como un nombre, dos puntos, un tipo y un punto y coma. `BOOL` es el tipo de una señal que es TRUE o FALSE; ON y OFF dicen lo mismo de una entrada o de una salida. `VAR_INPUT` contiene lo que entra, `VAR_OUTPUT` lo que sale y `VAR` lo que el programa guarda para sí. `END_VAR` cierra cada grupo.
- **Un primer valor.** `:= FALSE` en una declaración es el valor que tiene la variable cuando el programa arranca.
- **Una dirección.** `AT %I0.0` une un nombre con un lugar: `%I` es una entrada, `%Q` una salida, y los números dicen cuál. Algunos programas escriben `%IX0.0` y `%QX0.0`; la X dice «un bit», y es el mismo lugar. Las declaraciones de su práctica ya tienen sus direcciones.
- **Instrucciones.** `Lamp := Late;` calcula el lado derecho y lo guarda en el nombre de la izquierda. Lea `:=` como «pasa a ser». Cada instrucción termina con un punto y coma.
- **AND y NOT.** `NOT` convierte TRUE en FALSE y FALSE en TRUE. `A AND B` es TRUE solo cuando los dos son TRUE, así que `A AND NOT B` es TRUE solo cuando A es TRUE y B es FALSE.
- **Comentarios.** El texto entre `(*` y `*)` es para las personas; el PLC lo salta.

## Una variable recuerda

Una variable declarada en `VAR` pertenece al programa, no a un cable. Conserva su valor desde el final de un ciclo hasta el comienzo del siguiente, hasta que una instrucción le da uno nuevo. Esa es la memoria de un programa.

Dentro de un ciclo las instrucciones se ejecutan de arriba abajo, así que el orden decide qué ve cada instrucción. Una instrucción que lee una variable antes de la línea que la actualiza ve el valor del ciclo anterior; una instrucción después de esa línea ve el valor nuevo. Si la actualización va al final, la variable es la entrada **un ciclo tarde**:

```st
Late := Memory;
Memory := Signal;
```

En cada ciclo la primera línea copia lo que Memory guardaba desde el ciclo anterior, y solo entonces la segunda línea guarda el Signal de este ciclo para el siguiente.

## Un pulso de un ciclo

Con el valor del ciclo anterior, un programa puede ver un cambio. Una señal que ahora es TRUE y en el ciclo anterior era FALSE acaba de encenderse: ese momento es su **flanco ascendente**. La prueba `Now AND NOT Before` es TRUE en un solo ciclo, el ciclo del flanco, porque en el ciclo siguiente Before también es TRUE. Un pulso de un ciclo como este permite que un programa haga algo una vez por pulsación en lugar de hacerlo en cada ciclo en que el pulsador sigue presionado.

## Ejemplo resuelto

Un tanque de agua tiene un interruptor de flotador, `Float`, que es TRUE mientras el agua está por encima de él. El panel del operador lleva un registro, y necesita un pulso, `Changed`, en cada ciclo en que el flotador acaba de moverse, hacia arriba o hacia abajo. Un solo flanco no basta: el registro quiere los dos. Un cambio es un ciclo en que el valor de ahora difiere del valor de antes, y eso es lo que indica XOR: TRUE cuando sus dos operandos son distintos.

```st
PROGRAM FloatLog
VAR_INPUT Float : BOOL; END_VAR
VAR_OUTPUT Changed : BOOL; END_VAR
VAR FloatBefore : BOOL := FALSE; END_VAR
Changed := Float XOR FloatBefore;
FloatBefore := Float;
END_PROGRAM
```

El diagrama muestra un ciclo cada diez milisegundos. FloatBefore se dibuja tal como la lee la primera instrucción, antes de que la última instrucción la actualice, así que sigue a Float un ciclo después. Changed es TRUE en los dos ciclos en que Float y FloatBefore difieren: cuando el agua sube por encima del interruptor y cuando vuelve a bajar.

```timing
span: 60
signals:
  - { name: Float, edges: [10, 40] }
  - { name: FloatBefore, edges: [20, 50] }
  - { name: Changed, edges: [10, 20, 40, 50] }
caption: FloatBefore es Float un ciclo tarde, y Changed dura un ciclo en cada cambio
```

Este programa tiene una memoria y una sola instrucción que la lee. La práctica pide más a su memoria: dos salidas que necesitan el valor del ciclo anterior, y un flanco en un solo sentido. Dónde va cada instrucción queda para usted.

## Errores comunes

- Actualizar la memoria antes de leerla. La memoria guarda entonces el valor de este ciclo, no el del anterior, y el flanco nunca se ve.
- Olvidar declarar la memoria en `VAR`. Toda variable que usa el programa se declara.
- Probar `Now AND Before` en lugar de `Now AND NOT Before`. Eso es TRUE en cada ciclo en que la señal sigue encendida, no solo en el primero.
- Esperar que el pulso dure tanto como la pulsación. Dura un ciclo, por mucho tiempo que se mantenga presionado el pulsador.

> [!NOTE]
> En el escenario de esta lección un ciclo dura diez milisegundos, así que un pulso de un ciclo es muy corto. Una persona no puede verlo en una lámpara, pero la traza y el escenario miran cada ciclo.

## Compruébelo usted

```quiz
question: El programa del flotador se escribe en el otro orden, FloatBefore := Float; y después Changed := Float XOR FloatBefore;. ¿Qué hace Changed cuando el agua sube por encima del interruptor?
options:
  - { text: 'Nada: sigue en FALSE', correct: true, feedback: 'Sí. FloatBefore ya guarda el Float de este ciclo cuando Changed lo lee, así que la prueba compara Float consigo misma.' }
  - { text: 'Es TRUE durante un ciclo', feedback: 'Para eso, Changed debe leer FloatBefore antes de que FloatBefore se actualice.' }
  - { text: 'Es TRUE mientras el agua está por encima del interruptor', feedback: 'Changed necesita que Float y FloatBefore sean distintas en el mismo ciclo, y este orden nunca lo da.' }
```

```quiz
question: Button se mantiene en TRUE durante cinco ciclos seguidos. ¿En cuántos de ellos es TRUE Button AND NOT Before?
options:
  - { text: 'En uno, el primero', correct: true, feedback: 'Correcto. Desde el segundo ciclo Before también es TRUE, así que la prueba es FALSE.' }
  - { text: 'En los cinco, en cada ciclo en que el pulsador sigue presionado', feedback: 'Eso es Button solo. NOT Before conserva únicamente el ciclo del cambio.' }
  - { text: 'En ninguno', feedback: 'En el primer ciclo Before todavía es FALSE, así que la prueba es TRUE una vez.' }
```

## Qué hará en la práctica

El proyecto inicial copia Button en Current y mantiene Delayed y RisingPulse en FALSE. Usted agregará una memoria propia para que Delayed muestre Button un ciclo tarde y RisingPulse sea TRUE solo en el ciclo en que Button se enciende: Button pasa a ON a los {{t:10}} ms y a OFF a los {{t:20}} ms, y una segunda pulsación dura dos ciclos, desde los {{t:40}} hasta los {{t:60}} ms. Después pulse {{ui:learn.check}}.
