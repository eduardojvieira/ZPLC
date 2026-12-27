## Una condición que debe cumplirse

Algunas salidas pueden estar en ON solo mientras otra condición está en TRUE. Un portón de garaje puede cerrarse solo mientras nada le bloquea el paso. Una válvula de llenado puede abrirse solo mientras el tanque no está lleno. Un motor puede arrancar solo mientras hay presión de aire. Una condición así es un **permisivo**: permite la salida y nunca la enciende por sí solo. Cuando el permisivo está en FALSE, la salida debe estar en OFF, diga lo que diga la orden.

La orden y el permisivo son señales distintas con trabajos distintos. La orden dice «quiero que esté encendido». El permisivo dice «puede estar encendido». Una salida necesita las dos. Una regla del programa que impide una cosa si no se cumple otra se llama **enclavamiento**.

En un diagrama de bloques de función la orden y el permisivo se encuentran en un bloque AND, cuya salida `OUT` está en TRUE solo mientras sus dos entradas están en TRUE. Algunos permisivos llegan al revés: un sensor que está en TRUE cuando algo anda mal, como un haz de luz interrumpido. Un bloque NOT lo convierte en una señal que está en TRUE cuando todo está bien.

Importan dos momentos. El primero es cuando el permisivo pasa a FALSE con la máquina en marcha: la máquina debe detenerse de inmediato, no en su próximo arranque. El segundo es cuando el permisivo vuelve a TRUE: que la máquina vuelva a funcionar depende de si alguien sigue pidiéndolo. El diagrama de tiempos de abajo es de una ejecución del ejemplo resuelto; el tiempo avanza hacia la derecha y una línea está arriba mientras su señal está en ON.

```timing
span: 6000
signals:
  - { name: CloseButton, edges: [1000, 5000] }
  - { name: BeamBroken, edges: [2500, 3500] }
  - { name: Closing, edges: [1000, 2500, 3500, 5000] }
caption: El portón se cierra solo mientras el pulsador está pulsado y el haz está libre
```

## Ejemplo resuelto

Un portón de garaje se cierra mientras su dueño mantiene pulsado un pulsador de pared, `CloseButton`. Un haz de luz a través de la abertura da `BeamBroken`, que está en TRUE mientras hay algo en el paso. La salida del motor es `Closing`. El pulsador es un mando de acción mantenida: el portón debe moverse mientras el pulsador siga pulsado.

El diagrama necesita dos bloques entre las entradas y la salida:

1. Un bloque NOT toma `BeamBroken`. Su `OUT` está en TRUE mientras el paso está libre.
2. Un bloque AND toma `CloseButton` en `IN1` y el `OUT` del bloque NOT en `IN2`. Su `OUT` va al bloque de salida `Closing`.

ZPLC ejecutó este diagrama con un escenario en el que el dueño acciona el pulsador a 1 s, algo interrumpe el haz a 2,5 s, el paso queda libre otra vez a 3,5 s y el dueño suelta el pulsador a 5 s.

- `Closing` pasó a ON a 1 s, con el pulsador.
- `Closing` pasó a OFF a 2,5 s, cuando se interrumpió el haz, aunque el pulsador seguía pulsado. Decidió el permisivo.
- `Closing` volvió a ON a 3,5 s, cuando el haz quedó libre, porque el pulsador nunca se había soltado.
- `Closing` pasó a OFF a 5 s, con el pulsador.

La misma ejecución con el pulsador conectado directamente a `Closing` dejó el portón cerrándose de 1 s a 5 s e ignoró el haz. Y con `BeamBroken` conectado al bloque AND sin el bloque NOT, el portón se cerró solo de 2,5 s a 3,5 s, mientras había algo en el paso.

Para un pulsador de acción mantenida, volver a moverse a 3,5 s es lo que el dueño pidió. Una máquina que se arranca con un pulsador es distinta, y la práctica dice qué debe hacer esa máquina cuando su protección se cierra.

## Errores comunes

- Tratar el permisivo como una orden. Un haz libre solo permite que el portón se cierre; nunca debe cerrarlo.
- Leer la señal al revés. `BeamBroken` está en TRUE cuando el haz está interrumpido, así que el permisivo es lo contrario. Conectada directamente al bloque AND, deja que el portón se cierre solo mientras hay algo en el paso.
- Comprobar el permisivo solo en el momento de arrancar. Una protección abierta tiene que detener una máquina que ya está en marcha, no solo rechazar un arranque nuevo.
- Olvidar la confirmación. Una protección cerrada no significa que el motor esté girando: `Running` todavía tiene que esperar a que la planta informe `AtSpeed`.

> [!WARNING]
> Una protección que cuida a las personas se cablea y se supervisa con hardware hecho para ese trabajo. Esta lección muestra solo la lógica de un permisivo, y un programa nunca es lo único que hay entre una persona y una máquina.

## Compruébelo usted

```quiz
question: En la ejecución del portón el pulsador sigue pulsado cuando el haz queda libre a 3,5 s. ¿Qué hace Closing a 3,5 s?
options:
  - { text: 'Vuelve a ON', correct: true, feedback: 'Sí. Las dos entradas del bloque AND están otra vez en TRUE y el pulsador nunca se soltó, así que el portón se cierra.' }
  - { text: 'Sigue en OFF hasta que se suelte el pulsador y se vuelva a pulsar', feedback: 'Este diagrama no recuerda que el haz se interrumpió. Closing sigue al pulsador y al haz libre en cada ciclo de escaneo.' }
  - { text: 'Sigue en OFF, porque el haz se interrumpió a 2,5 s', feedback: 'El haz interrumpido solo apagó Closing mientras estuvo interrumpido. Cuando queda libre, la condición vuelve a estar en TRUE.' }
```

```quiz
question: Un diagrama conecta CloseButton directamente a Closing y nunca lee el haz. El haz se interrumpe a 2,5 s con el pulsador pulsado. ¿Cuánto vale Closing a 3 s?
options:
  - { text: 'ON', correct: true, feedback: 'Correcto. Nada en esa conexión mira el haz, así que Closing sigue al pulsador de 1 s a 5 s.' }
  - { text: 'OFF, porque el haz está interrumpido', feedback: 'El haz no está conectado a nada. Un permisivo que el diagrama no lee no puede detener nada.' }
  - { text: 'OFF, porque el pulsador se pulsó antes de que el haz se interrumpiera', feedback: 'El orden de los dos sucesos no importa para una conexión. Closing copia el pulsador.' }
```

## Qué hará en la práctica

El proyecto inicial retiene `Command` con un bloque RS llamado `Hold`: `Start` lo activa y `Stop` lo reinicia. Un bloque AND da `Running` cuando `Command` y el `AtSpeed` de la planta están en TRUE. Cuando la protección se abre a los {{t:50}} ms el motor sigue funcionando, y se detiene solo con `Stop` a los {{t:120}} ms.

Usted hará que una protección abierta detenga el motor y que `Start` no haga nada mientras la protección esté abierta. La protección está cerrada al comienzo. `Start` a los {{t:10}} ms pasa `Command` a ON a los {{t:10}} ms y `Running` a ON a los {{t:30}} ms, cuando la planta informa `AtSpeed`. La protección se abre a los {{t:50}} ms: `Command` y `Running` pasan a OFF en ese ciclo de escaneo. `Start` a los {{t:60}} ms, con la protección abierta, no debe cambiar nada. La protección se cierra a los {{t:80}} ms y `Command` sigue en OFF, porque nadie está pulsando `Start`. Un nuevo `Start` a los {{t:90}} ms pasa `Command` a ON, y `Running` lo sigue a los {{t:110}} ms. `Stop` a los {{t:120}} ms pasa ambos a OFF.

Luego el escenario mantiene `Start` pulsado desde los {{t:140}} hasta los {{t:220}} ms. `Command` pasa a ON a los {{t:140}} ms, y la protección se abre a los {{t:170}} ms y se cierra a los {{t:190}} ms con `Start` todavía pulsado. `Command` debe seguir en OFF: un pulsador mantenido, o trabado, desde antes de que la protección se abriera no es una pulsación nueva. Lo que distingue los dos casos es el flanco ascendente del pulsador, no su nivel, y lo da un bloque `R_TRIG`. La pulsación nueva de los {{t:230}} ms pasa `Command` a ON.

Al final la protección se abre a los {{t:250}} ms, `Start` se pulsa a los {{t:260}} ms con la protección abierta y sigue pulsado, y la protección se cierra a los {{t:280}} ms. Esa pulsación llegó demasiado pronto, así que `Command` debe seguir en OFF. Por último, `Stop` se pulsa a los {{t:300}} ms y `Start` a los {{t:310}} ms, y `Stop` se suelta a los {{t:330}} ms con `Start` todavía pulsado: allí `Command` también debe seguir en OFF. El bloque tiene que ver el propio pulsador: conecte solo `Start` a su `CLK`, no `Start` combinado con la protección o con `Stop`. Después pulse {{ui:learn.check}}.
