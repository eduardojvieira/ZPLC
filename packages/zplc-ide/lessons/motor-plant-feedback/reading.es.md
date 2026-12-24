## Dos señales, no una

Un motor tiene dos lados en un programa. El programa lo **ordena** con una salida. El motor **responde** con una entrada, por ejemplo un interruptor de velocidad que se cierra cuando el eje gira lo bastante rápido. Son dos señales distintas, y no cambian en el mismo momento.

Cuando la orden pasa a ON, el motor necesita tiempo para alcanzar la velocidad, así que la respuesta llega después. Un programa que informa «en marcha» solo a partir de la orden dice «en marcha» mientras el motor todavía está arrancando, y lo dice aunque el motor nunca arranque. La palabra «en marcha» debe salir de la respuesta, porque la respuesta es lo que vuelve desde el motor.

Hay una segunda diferencia en cómo se pide la orden. Un selector se queda donde el operador lo deja, así que su señal está en TRUE mientras el operador quiere la máquina encendida. Un pulsador está en TRUE solo mientras un dedo lo mantiene. Lo que el operador pidió con un pulsador, la máquina tiene que seguir pidiéndolo cuando el dedo ya no está.

El diagrama de tiempos de abajo es de una ejecución del ejemplo resuelto. El tiempo avanza hacia la derecha; una línea está arriba mientras su señal está en ON. Observe el intervalo entre la orden y la respuesta.

```timing
span: 70
signals:
  - { name: OpenSwitch, edges: [20, 50] }
  - { name: LimitOpen, edges: [40, 60] }
  - { name: OpenMotor, edges: [20, 50] }
  - { name: GateOpenLamp, edges: [40, 50] }
caption: El motor recibe la orden a los 20 ms, el portón confirma a los 40 ms y la lámpara sigue a la confirmación
```

## Ejemplo resuelto

Un portón corredizo tiene un motor, `OpenMotor`, y un selector, `OpenSwitch`, que el operador gira a ABRIR y deja ahí. Un final de carrera, `LimitOpen`, se cierra cuando el portón está completamente abierto. Una lámpara, `GateOpenLamp`, debe decir que el portón **está** abierto, no que se está abriendo.

```st
PROGRAM Gate
VAR_INPUT OpenSwitch AT %I0.0 : BOOL; LimitOpen AT %I0.1 : BOOL; END_VAR
VAR_OUTPUT OpenMotor AT %Q0.0 : BOOL; GateOpenLamp AT %Q0.1 : BOOL; END_VAR
OpenMotor := OpenSwitch;
GateOpenLamp := OpenSwitch AND LimitOpen;
END_PROGRAM
```

El selector se queda donde se lo pone, así que el programa lo lee directamente. ZPLC ejecutó este programa con un escenario en el que el operador gira el selector a los {{t:20}} ms, el final de carrera se cierra a los {{t:40}} ms, el operador devuelve el selector a los {{t:50}} ms y el final de carrera se abre a los {{t:60}} ms.

- `OpenMotor` pasó a ON a los {{t:20}} ms y a OFF a los {{t:50}} ms, con el selector.
- `GateOpenLamp` pasó a ON a los {{t:40}} ms, cuando se cerró el final de carrera, y no a los {{t:20}} ms, cuando el motor recibió la orden.
- `GateOpenLamp` pasó a OFF a los {{t:50}} ms, con el selector, aunque `LimitOpen` siguió en ON otros {{t:10}} ms.

La misma ejecución con `GateOpenLamp := OpenSwitch;` puso la lámpara en ON a los {{t:20}} ms, {{t:20}} ms antes de que el portón estuviera abierto. Una lámpara que copia la orden solo repite lo que el programa ya sabe.

## Errores comunes

- Usar la orden como confirmación. La lámpara, o la salida «en marcha», pasa a ON en cuanto se ordena arrancar al motor, antes de que se haya movido.
- Usar solo la respuesta. Una entrada como un final de carrera o un interruptor de velocidad puede seguir en TRUE un momento después de que la orden pasó a OFF, y la salida que la informa dice entonces que el motor está en marcha cuando se le ordenó detenerse.
- Tratar un pulsador como un selector. Un pulsador está en TRUE solo mientras se lo mantiene pulsado, así que una orden copiada de él pasa a OFF cuando el dedo se levanta.
- Leer el nivel de un pulsador de arranque después de una parada. Si un dedo, o un pulsador trabado, todavía lo mantiene cuando se suelta la parada, el nivel arranca el motor otra vez por sí solo. Un pedido nuevo es un flanco ascendente, que lo da `R_TRIG`.

## Compruébelo usted

```quiz
question: En la ejecución del portón el operador devuelve el selector a los 50 ms, y LimitOpen sigue en TRUE hasta los 60 ms. ¿Qué hace GateOpenLamp a los 50 ms?
options:
  - { text: 'Está en OFF', correct: true, feedback: 'Sí. La lámpara necesita el selector además del final de carrera, y el selector volvió a los 50 ms.' }
  - { text: 'Está en ON, porque LimitOpen sigue en TRUE', feedback: 'LimitOpen sigue en TRUE, pero la lámpara también necesita OpenSwitch, y esa pasó a OFF a los 50 ms.' }
  - { text: 'Está en ON hasta que el motor se detiene', feedback: 'La lámpara no mira al motor. Sigue al selector y al final de carrera.' }
```

```quiz
question: Un programa de portón usa GateOpenLamp := OpenSwitch; en su lugar. ¿Cuándo pasa la lámpara a ON, comparado con el momento en que el portón llega al final de carrera?
options:
  - { text: 'Cuando se gira el selector, 20 ms antes de que el portón esté abierto', correct: true, feedback: 'Correcto. El selector gira a los 20 ms y el final de carrera se cierra a los 40 ms, así que la lámpara informa un portón abierto que todavía se está moviendo.' }
  - { text: 'Cuando se cierra el final de carrera, a los 40 ms', feedback: 'El final de carrera no está en esta expresión. La lámpara sigue solo al selector.' }
  - { text: 'Nunca, porque la lámpara necesita la confirmación', feedback: 'Nada en esta línea espera la confirmación. La lámpara pasa a ON en cuanto lo hace el selector.' }
```

## Qué hará en la práctica

La práctica tiene un motor que responde a su `Command` con `AtSpeed`, y un pulsador, `Start`. En el proyecto inicial `Command` está en ON durante un solo ciclo de escaneo, a los {{t:10}} ms, y pasa a OFF a los {{t:20}} ms cuando se suelta `Start`. El motor nunca alcanza la velocidad y `Running` nunca pasa a ON.

Usted hará que `Command` siga en ON desde la pulsación de `Start` a los {{t:10}} ms hasta `Stop` a los {{t:40}} ms. La planta informa `AtSpeed` a los {{t:30}} ms, dos ciclos de escaneo después de la orden, y `Running` debe pasar a ON entonces, no antes. A los {{t:40}} ms llega `Stop`: `Command` y `Running` pasan a OFF en ese ciclo de escaneo, aunque `AtSpeed` sigue en TRUE y no cae hasta los {{t:50}} ms.

Luego `Start` se pulsa a los {{t:70}} ms y sigue pulsado. `Stop` a los {{t:100}} ms debe detener el motor aunque `Start` siga pulsado, y cuando `Stop` se suelta a los {{t:110}} ms el motor debe seguir detenido. `Start` se suelta a los {{t:130}} ms, y solo la pulsación nueva de los {{t:140}} ms pasa `Command` a ON. Después pulse {{ui:learn.check}}.
