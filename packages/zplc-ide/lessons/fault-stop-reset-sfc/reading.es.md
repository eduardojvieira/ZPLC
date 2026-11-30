## Un diagrama que se detiene ante una falla

Una máquina que encuentra una falla debe hacer tres cosas: detener lo que hace, avisar a alguien y quedarse detenida. En un diagrama, un **paso de falla** hace las dos primeras. Su acción apaga las salidas y enciende la alarma. Dos preguntas deciden cómo se comporta todo el diagrama. ¿Cómo entra en el paso de falla y cómo sale de él?

**Entrar.** Cada paso de trabajo tiene su propia transición al paso de falla, y la condición de esa transición es la señal de falla. Un paso de trabajo suele tener también una segunda transición, por ejemplo una que espera un temporizador. Cuando las dos condiciones están en TRUE en el mismo ciclo de escaneo, el diagrama toma solo una: la que tiene el número de **prioridad** más bajo. La prioridad 1 se mira antes que la prioridad 2, así que a una transición de falla que debe ganar se le da el número más bajo. La prioridad es un número guardado con la transición en el archivo del diagrama; Studio no lo muestra ni lo edita.

**Salir.** Un paso sigue activo hasta que se dispara una transición que sale de él. Un paso de falla del que no sale ninguna transición mantiene el diagrama en la falla para siempre, y su acción sigue ejecutándose.

## Ejemplo resuelto

Una llenadora de botellas tiene una válvula, `Valve`, y una sirena, `Siren`. Una pulsación de `Start` abre la válvula. La válvula se cierra sola a los tres segundos. Si una botella se desborda, la señal `Overflow` pasa a TRUE: la válvula debe cerrarse de inmediato y la sirena debe sonar hasta que un supervisor gire un selector de llave, `Key`.

Tres fases dan tres pasos: WAIT, el paso inicial, FILL y STOPPED. Cada acción escribe las dos salidas, así que cada paso dice el estado completo de la máquina.

| Paso    | Lo que escribe su acción          |
| ------- | --------------------------------- |
| WAIT    | `Valve := FALSE; Siren := FALSE;` |
| FILL    | `Valve := TRUE; Siren := FALSE;`  |
| STOPPED | `Valve := FALSE; Siren := TRUE;`  |

| Desde   | Hasta   | Condición                | Prioridad |
| ------- | ------- | ------------------------ | --------- |
| WAIT    | FILL    | `Start AND NOT Overflow` |           |
| FILL    | STOPPED | `Overflow`               | 1         |
| FILL    | WAIT    | `FILL.T >= T#3s`         | 2         |
| STOPPED | WAIT    | `Key`                    |           |

ZPLC ejecutó este diagrama con un escenario en el que el operador pulsa `Start` a 1 s, una botella se desborda a 2 s, el desborde termina a 3 s, el supervisor gira la llave a 4 s y el operador pulsa `Start` otra vez a 5 s.

```timing
span: 9000
signals:
  - { name: Start, edges: [1000, 1100, 5000, 5100] }
  - { name: Overflow, edges: [2000, 3000] }
  - { name: Key, edges: [4000, 4100] }
  - { name: Valve, edges: [1010, 2010, 5010, 8020] }
  - { name: Siren, edges: [2010, 4010] }
marks:
  - { from: 5010, to: 8020, label: 'T#3s' }
caption: El desborde detiene el llenado de inmediato, y solo la llave termina la parada
```

- `Valve` pasó a ON un ciclo de escaneo después de `Start`, a 1 s.
- `Valve` pasó a OFF y `Siren` pasó a ON un ciclo de escaneo después del desborde, a 2 s. La falla terminó a 3 s, pero `Siren` siguió en ON: nada en el diagrama lee el desborde una vez que está en STOPPED.
- `Siren` pasó a OFF un ciclo de escaneo después de la llave, a 4 s, y el diagrama volvió a WAIT.
- El segundo llenado duró sus tres segundos y la válvula se cerró sola, un poco después de 8 s.

Otras dos ejecuciones mostraron de qué depende el diagrama. Sin la transición que sale de STOPPED, `Siren` siguió en ON de 2 s hasta el final de la ejecución, y el segundo `Start` a 5 s no hizo nada. Y con el desborde subiendo en el mismo ciclo de escaneo en que `FILL.T >= T#3s` pasó a TRUE, el diagrama fue a STOPPED y la sirena sonó. Con las dos prioridades intercambiadas, la misma ejecución volvió a WAIT, la válvula se cerró como si nada hubiera pasado y la sirena nunca sonó.

La llave del supervisor es la salida de una parada en esta máquina. La práctica pregunta qué necesita una máquina distinta antes de poder salir de su paso de falla.

## Errores comunes

- Dibujar un paso de falla sin salida. El diagrama se queda en él para siempre, su acción sigue ejecutándose y no puede empezar ningún ciclo nuevo.
- Dar a la transición de falla un número de prioridad más alto que el del temporizador. Una falla que llega en el mismo ciclo de escaneo en que se agota un temporizador pierde entonces, y la máquina sigue como si nada hubiera pasado.
- Escribir una salida solo en el paso que la enciende. Cuando el paso termina su acción deja de ejecutarse, y la salida conserva su último valor. Haga que cada acción escriba todas las salidas que maneja la secuencia.
- Llegar al paso de falla desde solo algunos de los pasos de trabajo. Un paso sin transición hacia él no puede reaccionar a la falla.

> [!NOTE]
> Un diagrama muestra el orden de una máquina, no su protección. Una protección o una parada de emergencia se cablea para que detenga la máquina sea cual sea el paso activo.

## Compruébelo usted

```quiz
question: La llenadora está en FILL y Overflow pasa a TRUE. ¿Cuánto valen Valve y Siren un ciclo de escaneo después?
options:
  - { text: 'Valve en OFF y Siren en ON', correct: true, feedback: 'Sí. La transición a STOPPED se dispara, y la acción de STOPPED escribe las dos salidas.' }
  - { text: 'Valve sigue en ON hasta que pasen los tres segundos', feedback: 'El temporizador es solo la segunda salida de FILL. La transición del desborde se dispara en cuanto su condición está en TRUE.' }
  - { text: 'Valve en OFF y Siren sigue en OFF hasta que se gire la llave', feedback: 'La acción de STOPPED enciende la sirena en cuanto el paso está activo. La llave termina la parada; no inicia la sirena.' }
```

```quiz
question: Una llenadora no tiene ninguna transición que salga de STOPPED. Después de un desborde, el supervisor pulsa Start. ¿Qué hace Valve?
options:
  - { text: 'Sigue en OFF, porque STOPPED sigue siendo el paso activo', correct: true, feedback: 'Correcto. Solo una transición que salga de STOPPED puede terminarlo, y ninguna de ellas lee Start.' }
  - { text: 'Se abre, porque Start es la orden de llenar', feedback: 'Start lo lee la transición que sale de WAIT, y WAIT no está activo.' }
  - { text: 'Se abre cuando termina el desborde', feedback: 'Nada en el diagrama lee el desborde una vez que STOPPED está activo.' }
```

```quiz
question: Overflow pasa a TRUE en el mismo ciclo de escaneo en que FILL.T >= T#3s pasa a TRUE. La transición a STOPPED tiene prioridad 1 y la transición a WAIT tiene prioridad 2. ¿Qué paso está activo en el ciclo de escaneo siguiente?
options:
  - { text: 'STOPPED', correct: true, feedback: 'Sí. Las dos condiciones están en TRUE, y el diagrama toma la transición con el número de prioridad más bajo.' }
  - { text: 'WAIT', feedback: 'Esa es la transición con prioridad 2. La de prioridad 1 se mira primero.' }
  - { text: 'Los dos, y el diagrama espera un ciclo de escaneo', feedback: 'En una secuencia simple hay exactamente un paso activo a la vez, así que se dispara una sola transición.' }
```

## Qué hará en la práctica

El diagrama de la práctica ya tiene los pasos IDLE, FEEDING, PRESSING y FAULTED, sus acciones y las transiciones que recorren el ciclo. Una falla entra en FAULTED desde FEEDING y desde PRESSING, por delante de sus temporizadores. FAULTED no tiene salida, así que cuando llega una falla, `Alarm` queda en ON y no puede empezar ningún ciclo nuevo.

Usted hará que el diagrama salga de FAULTED. `Start` a los {{t:10}} ms pasa `Feeder` a ON a los {{t:20}} ms, y la prensa sigue a los {{t:60}} ms. Aparece una falla a los {{t:80}} ms, con la prensa en marcha: a los {{t:90}} ms `Feeder` y `Press` están en OFF y `Alarm` en ON. `Reset` a los {{t:110}} ms, con la falla todavía presente, no debe cambiar nada. La falla desaparece a los {{t:130}} ms y `Alarm` sigue en ON. `Reset` a los {{t:150}} ms pasa `Alarm` a OFF a los {{t:160}} ms, y un nuevo `Start` a los {{t:180}} ms ejecuta otra vez un ciclo completo: `Feeder` en ON a los {{t:190}} ms y `Press` en ON a los {{t:230}} ms. Después pulse {{ui:learn.check}}.
