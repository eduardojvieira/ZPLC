## Una condición que debe cumplirse

Algunas salidas pueden estar en ON solo mientras otra condición está en TRUE. La hoja de una sierra puede girar solo mientras su protección está bajada. Una válvula de llenado puede abrirse solo mientras el tanque no está lleno. Un motor puede arrancar solo mientras hay presión de aire. Una condición así es un **permisivo**: permite la salida y nunca la enciende por sí solo. Cuando el permisivo está en FALSE, la salida debe estar en OFF, diga lo que diga la orden.

La orden y el permisivo son señales distintas con trabajos distintos. La orden dice «quiero que esté encendido». El permisivo dice «puede estar encendido». Una salida necesita las dos. Una regla del programa que impide una cosa si no se cumple otra se llama **enclavamiento**.

En lista de instrucciones un valor pasa de una línea a la siguiente, el **resultado actual**. `LD` carga una señal en él. `AND` lo mantiene en TRUE solo si la señal siguiente también está en TRUE, y `ANDN` lo mantiene en TRUE solo si la señal siguiente está en FALSE. `ST` copia el resultado actual en una salida y deja el resultado actual como estaba. Así, una línea que aplica un permisivo forma parte de la condición de cada `ST` escrito debajo de ella, y de ninguno escrito encima.

Importan dos momentos. El primero es cuando el permisivo pasa a FALSE con la máquina en marcha: la máquina debe detenerse de inmediato, no en su próximo arranque. El segundo es cuando el permisivo vuelve a TRUE: que la máquina vuelva a funcionar depende de si alguien sigue pidiéndolo. El diagrama de tiempos de abajo es de una ejecución del ejemplo resuelto; el tiempo avanza hacia la derecha y una línea está arriba mientras su señal está en ON.

```timing
span: 6000
signals:
  - { name: RunSwitch, edges: [1000, 5000] }
  - { name: GuardDown, edges: [0, 2500, 3500] }
  - { name: Extractor, edges: [1000, 5000] }
  - { name: Blade, edges: [1000, 2500, 3500, 5000] }
caption: El extractor sigue al interruptor; la hoja necesita además la protección bajada
```

## Ejemplo resuelto

Una sierra de banco tiene un extractor de polvo, `Extractor`, y un motor de la hoja, `Blade`. El operador enciende la sierra con `RunSwitch`. El extractor puede funcionar siempre que la sierra esté encendida. La hoja puede girar solo mientras la protección de la hoja está bajada, lo que el sensor `GuardDown` informa con TRUE. Los dos son de acción mantenida: siguen al interruptor mientras esté en ON.

```il
PROGRAM Saw
VAR_INPUT
    RunSwitch AT %I0.0 : BOOL;
    GuardDown AT %I0.1 : BOOL;
END_VAR
VAR_OUTPUT
    Extractor AT %Q0.0 : BOOL;
    Blade AT %Q0.1 : BOOL;
END_VAR

        LD    RunSwitch
        ST    Extractor
        AND   GuardDown
        ST    Blade
END_PROGRAM
```

Siga las líneas. `LD RunSwitch` convierte el interruptor en el resultado actual, y `ST Extractor` lo copia en el extractor. Después de esa línea el resultado actual sigue siendo el interruptor, así que `AND GuardDown` lo deja en TRUE solo mientras el interruptor está en ON y la protección está bajada, y `ST Blade` copia eso en la hoja.

ZPLC ejecutó este programa con un escenario en el que la protección está bajada desde el inicio, el operador enciende la sierra a 1 s, la protección se levanta a 2,5 s, vuelve a bajar a 3,5 s y el operador apaga la sierra a 5 s.

- `Extractor` y `Blade` pasaron a ON a 1 s, con el interruptor.
- `Blade` pasó a OFF a 2,5 s, cuando se levantó la protección, aunque el interruptor seguía en ON. Decidió el permisivo. `Extractor` siguió funcionando.
- `Blade` volvió a ON a 3,5 s, cuando la protección bajó, porque el interruptor nunca se había apagado.
- `Extractor` y `Blade` pasaron a OFF a 5 s, con el interruptor.

Para un interruptor de acción mantenida, volver a girar a 3,5 s es lo que el operador pidió. Una máquina que se arranca con un pulsador es distinta, y la práctica dice qué debe hacer esa máquina cuando su protección se cierra.

## Errores comunes

- Tratar el permisivo como una orden. Una protección bajada solo permite que la hoja gire; nunca debe hacerla girar.
- Leer la señal al revés. Un sensor que está en TRUE cuando algo anda mal necesita `ANDN`, que mantiene el resultado actual solo mientras el sensor está en FALSE; `AND` lo mantendría solo mientras el sensor marca el problema.
- Esperar que una línea alcance un `ST` que está encima. En la ejecución, `Extractor` ignoró la protección porque su `ST` estaba escrito antes de la línea `AND GuardDown`.
- Comprobar el permisivo solo en el momento de arrancar. Una protección abierta tiene que detener una máquina que ya está en marcha, no solo rechazar un arranque nuevo.
- Olvidar la confirmación. Una protección cerrada no significa que el motor esté girando: `Running` todavía tiene que esperar a que la planta informe `AtSpeed`.

> [!WARNING]
> Una protección que cuida a las personas se cablea y se supervisa con hardware hecho para ese trabajo. Esta lección muestra solo la lógica de un permisivo, y un programa nunca es lo único que hay entre una persona y una máquina.

## Compruébelo usted

```quiz
question: En la ejecución de la sierra el interruptor sigue en ON cuando la protección baja a 3,5 s. ¿Qué hace Blade a 3,5 s?
options:
  - { text: 'Vuelve a ON', correct: true, feedback: 'Sí. El resultado actual está otra vez en TRUE en la línea AND, y el interruptor nunca se apagó, así que la hoja gira.' }
  - { text: 'Sigue en OFF hasta que se apague el interruptor y se vuelva a encender', feedback: 'Este programa no recuerda que la protección se levantó. Blade sigue a RunSwitch AND GuardDown en cada ciclo de escaneo.' }
  - { text: 'Sigue en OFF, porque la protección se levantó a 2,5 s', feedback: 'La protección levantada solo apagó Blade mientras estuvo levantada. Cuando baja, la condición vuelve a estar en TRUE.' }
```

```quiz
question: En el programa de la sierra la protección se levanta a 2,5 s con el interruptor en ON. ¿Cuánto vale Extractor a 3 s?
options:
  - { text: 'ON', correct: true, feedback: 'Correcto. Extractor lo copia la línea ST que está encima de la línea AND, así que la protección no forma parte de su condición.' }
  - { text: 'OFF, porque la protección está levantada', feedback: 'La protección la lee una línea escrita después del ST de Extractor, así que Extractor nunca la ve.' }
  - { text: 'OFF, porque Blade está en OFF', feedback: 'Extractor se escribe antes que Blade y no depende de él.' }
```

## Qué hará en la práctica

El proyecto inicial retiene `Command` con una autorretención: `Start` o el propio `Command`, y no `Stop`. Después `Running` es `Command` junto con el `AtSpeed` de la planta. Cuando la protección se abre a los {{t:50}} ms el motor sigue funcionando, y se detiene solo con `Stop` a los {{t:120}} ms.

Usted hará que una protección abierta detenga el motor y que `Start` no haga nada mientras la protección esté abierta. La protección está cerrada al comienzo. `Start` a los {{t:10}} ms pasa `Command` a ON a los {{t:10}} ms y `Running` a ON a los {{t:30}} ms, cuando la planta informa `AtSpeed`. La protección se abre a los {{t:50}} ms: `Command` y `Running` pasan a OFF en ese ciclo de escaneo. `Start` a los {{t:60}} ms, con la protección abierta, no debe cambiar nada. La protección se cierra a los {{t:80}} ms y `Command` sigue en OFF, porque nadie está pulsando `Start`. Un nuevo `Start` a los {{t:90}} ms pasa `Command` a ON, y `Running` lo sigue a los {{t:110}} ms. `Stop` a los {{t:120}} ms pasa ambos a OFF.

Luego el escenario mantiene `Start` pulsado desde los {{t:140}} hasta los {{t:220}} ms. `Command` pasa a ON a los {{t:140}} ms, y la protección se abre a los {{t:170}} ms y se cierra a los {{t:190}} ms con `Start` todavía pulsado. `Command` debe seguir en OFF: un pulsador mantenido, o trabado, desde antes de que la protección se abriera no es una pulsación nueva. Lo que distingue los dos casos es el flanco ascendente del pulsador, no su nivel, y lo da un bloque `R_TRIG`. La pulsación nueva de los {{t:230}} ms pasa `Command` a ON.

Al final la protección se abre a los {{t:250}} ms, `Start` se pulsa a los {{t:260}} ms con la protección abierta y sigue pulsado, y la protección se cierra a los {{t:280}} ms. Esa pulsación llegó demasiado pronto, así que `Command` debe seguir en OFF. Por último, `Stop` se pulsa a los {{t:300}} ms y `Start` a los {{t:310}} ms, y `Stop` se suelta a los {{t:330}} ms con `Start` todavía pulsado: allí `Command` también debe seguir en OFF. El bloque tiene que ver todas las pulsaciones, también la que llega con la protección abierta o con `Stop` pulsado: llámelo en cada ciclo de escaneo. Después pulse {{ui:learn.check}}.
