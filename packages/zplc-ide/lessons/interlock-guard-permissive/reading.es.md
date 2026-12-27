## Una condición que debe cumplirse

Algunas salidas pueden estar en ON solo mientras otra condición está en TRUE. Una prensa puede moverse solo mientras su puerta está cerrada. Una válvula de llenado puede abrirse solo mientras el tanque no está lleno. Un motor puede arrancar solo mientras hay presión de aire. Una condición así es un **permisivo**: permite la salida y nunca la enciende por sí solo. Cuando el permisivo está en FALSE, la salida debe estar en OFF, diga lo que diga la orden.

La orden y el permisivo son señales distintas con trabajos distintos. La orden dice «quiero que esté encendido». El permisivo dice «puede estar encendido». Una salida necesita las dos. Una regla del programa que impide una cosa si no se cumple otra se llama **enclavamiento**.

Importan dos momentos. El primero es cuando el permisivo pasa a FALSE con la máquina en marcha: la máquina debe detenerse de inmediato, no en su próximo arranque. El segundo es cuando el permisivo vuelve a TRUE: que la máquina vuelva a funcionar depende de si alguien sigue pidiéndolo. El diagrama de tiempos de abajo es de una ejecución del ejemplo resuelto; el tiempo avanza hacia la derecha y una línea está arriba mientras su señal está en ON.

```timing
span: 110
signals:
  - { name: Pedal, edges: [20, 100] }
  - { name: DoorClosed, edges: [0, 50, 70] }
  - { name: Ram, edges: [20, 50, 70, 100] }
caption: El pistón sigue al pedal solo mientras la puerta está cerrada
```

## Ejemplo resuelto

Una prensa tiene un pistón, `Ram`, que se mueve solo mientras el operador mantiene pisado un pedal, `Pedal`, y solo mientras la puerta está cerrada, `DoorClosed`. El pedal es un mando de acción mantenida: el pistón debe moverse mientras el pie siga abajo.

```st
PROGRAM Press
VAR_INPUT Pedal AT %I0.0 : BOOL; DoorClosed AT %I0.1 : BOOL; END_VAR
VAR_OUTPUT Ram AT %Q0.0 : BOOL; END_VAR
Ram := Pedal AND DoorClosed;
END_PROGRAM
```

ZPLC ejecutó este programa con un escenario en el que la puerta está cerrada desde el inicio, el operador pisa el pedal a los {{t:20}} ms, la puerta se abre a los {{t:50}} ms, la puerta se cierra otra vez a los {{t:70}} ms y el operador levanta el pie a los {{t:100}} ms.

- `Ram` pasó a ON a los {{t:20}} ms, con el pedal.
- `Ram` pasó a OFF a los {{t:50}} ms, cuando se abrió la puerta, aunque el pedal seguía pisado. Decidió el permisivo.
- `Ram` volvió a ON a los {{t:70}} ms, cuando la puerta se cerró, porque el pedal nunca se había soltado.
- `Ram` pasó a OFF a los {{t:100}} ms, con el pedal.

La misma ejecución con `Ram := Pedal;` dejó el pistón en ON desde los {{t:20}} ms hasta los {{t:100}} ms e ignoró la puerta.

Para un pedal de acción mantenida, volver a moverse a los {{t:70}} ms es lo que el operador pidió. Una máquina que se arranca con un pulsador es distinta: cuando su protección se cierra debe esperar una pulsación nueva. Un pulsador mantenido, o trabado, desde antes de que la protección se abriera no es una pulsación nueva. Lo que distingue los dos casos es el flanco ascendente del pulsador, no su nivel: lo da `R_TRIG`, de la lección sobre flancos y contadores.

## Errores comunes

- Tratar el permisivo como una orden. Cerrar una puerta solo permite que la máquina funcione; nunca debe ponerla en marcha.
- Leer la señal al revés. `GuardClosed` está en TRUE cuando la protección está cerrada, así que un programa que hace funcionar el motor mientras está en FALSE lo hace funcionar con la protección abierta.
- Comprobar el permisivo solo en el momento de arrancar. Una protección abierta tiene que detener una máquina que ya está en marcha, no solo rechazar un arranque nuevo.
- Leer el nivel de un pulsador de arranque. Si el pulsador sigue pulsado cuando la protección se cierra, su nivel arranca la máquina de inmediato. Un arranque nuevo es un flanco ascendente.
- Llamar a `R_TRIG` solo mientras la protección está cerrada. Una instancia que no se llama no ve bajar el pulsador, y toma la pulsación vieja por una nueva cuando la protección se cierra. Llámela en cada ciclo de escaneo.
- Olvidar la confirmación. Una protección cerrada no significa que el motor esté girando: `Running` todavía tiene que esperar a que la planta informe `AtSpeed`.

> [!WARNING]
> Una protección que cuida a las personas se cablea y se supervisa con hardware hecho para ese trabajo. Esta lección muestra solo la lógica de un permisivo, y un programa nunca es lo único que hay entre una persona y una máquina.

## Compruébelo usted

```quiz
question: En la ejecución de la prensa el pedal sigue pisado cuando la puerta se cierra a los 70 ms. ¿Qué hace Ram a los 70 ms?
options:
  - { text: 'Vuelve a ON', correct: true, feedback: 'Sí. Las dos condiciones están otra vez en TRUE y el pedal nunca se soltó, así que el pistón se mueve.' }
  - { text: 'Sigue en OFF hasta que se suelte el pedal y se vuelva a pisar', feedback: 'Este programa no recuerda que la puerta se abrió. El pistón sigue a Pedal AND DoorClosed en cada ciclo de escaneo.' }
  - { text: 'Sigue en OFF, porque la puerta se abrió a los 50 ms', feedback: 'Que la puerta se abriera solo apagó el pistón mientras estuvo abierta. Cuando se cierra, la condición vuelve a estar en TRUE.' }
```

```quiz
question: Un programa de prensa usa Ram := Pedal; y no lee la puerta. La puerta se abre a los 50 ms con el pedal pisado. ¿Cuánto vale Ram a los 60 ms?
options:
  - { text: 'ON', correct: true, feedback: 'Correcto. Nada en esta línea mira la puerta, así que el pistón sigue al pedal desde los 20 ms hasta los 100 ms.' }
  - { text: 'OFF, porque la puerta está abierta', feedback: 'La puerta no está en esta expresión. Un permisivo que el programa no lee no puede detener nada.' }
  - { text: 'OFF, porque el pedal se pisó antes de que la puerta se abriera', feedback: 'El orden de los dos sucesos no importa para esta línea. Copia el pedal.' }
```

## Qué hará en la práctica

El proyecto inicial retiene `Command` una vez pulsado `Start` y lo suelta con `Stop`. Cuando la protección se abre a los {{t:50}} ms el motor sigue funcionando, y se detiene solo con `Stop` a los {{t:120}} ms.

Usted hará que una protección abierta detenga el motor y que `Start` no haga nada mientras la protección esté abierta. La protección está cerrada al comienzo. `Start` a los {{t:10}} ms pasa `Command` a ON a los {{t:10}} ms y `Running` a ON a los {{t:30}} ms, cuando la planta informa `AtSpeed`. La protección se abre a los {{t:50}} ms: `Command` y `Running` pasan a OFF en ese ciclo de escaneo. `Start` a los {{t:60}} ms, con la protección abierta, no debe cambiar nada. La protección se cierra a los {{t:80}} ms y `Command` sigue en OFF, porque nadie ha pulsado `Start`. Un nuevo `Start` a los {{t:90}} ms pasa `Command` a ON, y `Running` lo sigue a los {{t:110}} ms. `Stop` a los {{t:120}} ms pasa ambos a OFF.

Luego el escenario mantiene `Start` pulsado desde los {{t:140}} hasta los {{t:220}} ms. `Command` pasa a ON a los {{t:140}} ms, y la protección se abre a los {{t:170}} ms y se cierra a los {{t:190}} ms con `Start` todavía pulsado. `Command` debe seguir en OFF: nadie ha vuelto a pulsar `Start`. La pulsación nueva de los {{t:230}} ms lo pasa a ON. Al final la protección se abre a los {{t:250}} ms, `Start` se pulsa a los {{t:260}} ms con la protección abierta y sigue pulsado, y la protección se cierra a los {{t:280}} ms. Esa pulsación llegó demasiado pronto, así que `Command` debe seguir en OFF. Después pulse {{ui:learn.check}}.
