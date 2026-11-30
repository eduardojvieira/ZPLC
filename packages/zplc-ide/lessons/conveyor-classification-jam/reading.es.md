## Una parada que debe mantenerse

Algunas señales duran solo un instante. Un sensor ve una botella rota durante una décima de segundo, y luego todo termina. Cuando una señal así significa que algo salió mal, la máquina tiene que hacer dos cosas: detenerse de inmediato y recordar. Si la parada se limitara a copiar el sensor, la máquina arrancaría de nuevo en cuanto el sensor se soltara, antes de que nadie hubiera mirado qué pasó.

El remedio es una **memoria de falla**: una variable que el suceso pone en ON y que sigue en ON cuando el suceso ya terminó. Las salidas siguen a la memoria, no al sensor. Una persona termina la falla a propósito, con un pulsador.

El diagrama de tiempos siguiente es de una ejecución del ejemplo resuelto. El sensor está en ON durante una décima de segundo, y la lámpara sigue en ON más de tres segundos.

```timing
span: 8000
signals:
  - { name: Run, edges: [1000, 4000, 7000] }
  - { name: Splash, edges: [3000, 3100] }
  - { name: CoverClosed, edges: [0, 4000, 6000] }
  - { name: Ack, edges: [5000, 5200, 6200, 6400] }
  - { name: BreakLamp, edges: [3000, 6200] }
  - { name: Pump, edges: [1000, 3000, 7000] }
caption: 'La lámpara se enciende con la salpicadura y se apaga solo con un Ack dado con la tapa cerrada'
```

## Ejemplo resuelto

Una lavadora de botellas tiene cuatro entradas. `Run` es un selector que el operador pone en ON. `Splash` es TRUE mientras un sensor ve una botella rota, y es un pulso corto. `CoverClosed` es TRUE mientras la tapa está cerrada. `Ack` es un pulsador. La bomba debe funcionar mientras `Run` está en ON y detenerse de inmediato cuando se rompe una botella. Debe seguir detenida, con `BreakLamp` en ON, hasta que el operador pulse `Ack` con la tapa cerrada.

```st
PROGRAM Washer
VAR_INPUT
    Run AT %I0.0 : BOOL;
    Splash AT %I0.1 : BOOL;
    Ack AT %I0.2 : BOOL;
    CoverClosed AT %I0.3 : BOOL;
END_VAR
VAR_OUTPUT
    Pump AT %Q0.0 : BOOL;
    BreakLamp AT %Q0.1 : BOOL;
END_VAR
VAR
    Broken : BOOL;
END_VAR
IF Splash THEN
    Broken := TRUE;
END_IF;
IF Ack AND CoverClosed THEN
    Broken := FALSE;
END_IF;
Pump := Run AND NOT Broken;
BreakLamp := Broken;
END_PROGRAM
```

ZPLC ejecutó este programa con un escenario de 8 s. `Run` pasa a ON a 1 s y `Pump` lo sigue en el mismo ciclo de escaneo. A los 3 s `Splash` está en ON durante 0,1 s: `Pump` pasa a OFF y `BreakLamp` pasa a ON en ese ciclo de escaneo, y `BreakLamp` sigue en ON después de que `Splash` cae a los 3,1 s. A los 4 s el operador pone `Run` en OFF y abre la tapa. La primera pulsación de `Ack`, a los 5 s, no cambia nada, porque la tapa sigue abierta. A los 6 s se cierra la tapa, y la pulsación de `Ack` a los 6,2 s pone `BreakLamp` en OFF. `Run` pasa a ON otra vez a los 7 s y `Pump` lo sigue.

El sensor de salpicaduras da solo un pulso corto, así que cuando alguien pulsa `Ack` ya terminó hace mucho.

## Errores comunes

- Copiar el sensor a la lámpara, como en `BreakLamp := Splash;`. En la ejecución la lámpara se encendería durante 0,1 s, de 3 s a 3,1 s, y nadie la vería.
- Detener la bomba con el sensor y sin memoria, como en `Pump := Run AND NOT Splash;`. En la ejecución la bomba se detiene a los 3 s y vuelve a ON a los 3,1 s, en cuanto termina el pulso.
- Esperar que cualquier pulsación del pulsador termine la falla. En el ejemplo `Ack` cuenta solo con la tapa cerrada, y la pulsación de los 5 s no hizo nada.
- Escribir la memoria y no leerla nunca. Una variable que ninguna salida sigue no detiene nada.

## Compruébelo usted

```quiz
question: 'En la ejecución de la lavadora, Splash está en ON solo 0,1 s. ¿Por qué BreakLamp sigue en ON a los 5 s?'
options:
  - { text: 'La salpicadura puso la memoria en ON y nada la ha borrado todavía', correct: true, feedback: 'Sí. La memoria se puso en ON a los 3 s y se borró solo a los 6,2 s, con la pulsación de Ack con la tapa cerrada.' }
  - { text: 'Splash sigue en ON hasta que el operador pulsa Ack', feedback: 'En la ejecución Splash cayó a los 3,1 s. La lámpara sigue a la memoria, no al sensor.' }
  - { text: 'BreakLamp sigue a Run', feedback: 'Run se puso en OFF a los 4 s y la lámpara siguió en ON. La lámpara sigue a la memoria.' }
```

```quiz
question: 'El operador pulsa Ack a los 5 s con la tapa abierta. ¿Qué muestra la ejecución?'
options:
  - { text: 'Nada cambia: BreakLamp sigue en ON y Pump sigue en OFF', correct: true, feedback: 'Correcto. La memoria se borra solo cuando Ack y CoverClosed son TRUE a la vez, y la tapa seguía abierta.' }
  - { text: 'BreakLamp pasa a OFF', feedback: 'Pasó a OFF solo a los 6,2 s, con la tapa cerrada.' }
  - { text: 'Pump arranca de nuevo', feedback: 'Pump necesita Run en ON y la memoria borrada. A los 5 s Run estaba en OFF y la memoria seguía en ON.' }
```

## Qué hará en la práctica

Una cinta clasificadora tiene pulsadores de Start, Stop y Reset, tres sensores de pieza y un sensor de atasco. El proyecto inicial ya clasifica: una pieza metálica detectada en el clasificador hace que el desviador actúe cuando la pieza llega a él. Su cinta ignora el atasco: a los {{t:50}} ms la planta informa un atasco, `FaultLamp` se enciende y la cinta sigue en marcha. Usted hará que el atasco detenga la cinta y decidirá qué puede y qué no puede hacer Reset, y después pulsará {{ui:learn.check}}. El escenario dura {{t:80}} ms, y el atasco permanece de {{t:50}} ms hasta el final.
