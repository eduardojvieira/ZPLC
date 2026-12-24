## Dos marcas de nivel y una memoria

Un tanque o un pozo tiene una bomba y dos interruptores de nivel. Un interruptor avisa al programa que el nivel está bajo, el otro que está alto. La bomba arranca en una marca y se detiene en la otra.

Entre las dos marcas los interruptores solos no dicen qué debe hacer la bomba. La lectura «ni bajo ni alto» aparece mientras el nivel sube, cuando la bomba debe estar funcionando, y vuelve a aparecer después de que la bomba se detuvo, cuando debe seguir apagada. El programa tiene que recordar en cuál de los dos casos está.

Además, un interruptor de nivel cambia en cuanto el nivel se mueve. La señal de nivel bajo pasa a FALSE justo después de que arranca la bomba, porque el nivel ya superó la marca. Una bomba que sigue solo esa señal se detiene casi de inmediato, mucho antes de la marca alta.

Una falla es una segunda cosa que recordar. Una entrada de falla, como una falla de la bomba o una parada de emergencia, está en TRUE solo mientras dura la falla, pero la alarma que la informa debe seguir en ON después de que la entrada se haya ido, hasta que una persona la haya visto y haya pulsado Reset. La bomba debe seguir apagada mientras la alarma esté en ON.

El diagrama de tiempos de abajo es de una ejecución del ejemplo resuelto, con un pozo que se vacía en lugar de llenarse. El tiempo avanza hacia la derecha; una línea está arriba mientras su señal está en ON.

```timing
span: 100
signals:
  - { name: SumpWet, edges: [20, 90] }
  - { name: SumpHigh, edges: [40, 50] }
  - { name: DrainPump, edges: [40, 90] }
caption: La bomba de drenaje arranca en la marca alta y funciona hasta que no queda agua, aunque la marca alta se pierde a los 50 ms
```

## Ejemplo resuelto

Un pozo recoge agua que una bomba de drenaje, `DrainPump`, debe sacar. Un flotador `SumpHigh` está en TRUE mientras el agua está en el flotador alto o por encima. Un segundo flotador, `SumpWet`, está en TRUE mientras el agua está por encima del flotador bajo. La bomba arranca cuando el agua llega al flotador alto y funciona hasta que el agua queda por debajo del flotador bajo.

```st
PROGRAM Sump
VAR_INPUT SumpHigh AT %I0.0 : BOOL; SumpWet AT %I0.1 : BOOL; END_VAR
VAR_OUTPUT DrainPump AT %Q0.0 : BOOL; END_VAR
VAR Draining : SR; END_VAR
Draining(S1 := SumpHigh, R := NOT SumpWet);
DrainPump := Draining.Q1;
END_PROGRAM
```

ZPLC ejecutó este programa con un escenario en el que el agua pasa el flotador bajo subiendo a los {{t:20}} ms, llega al flotador alto a los {{t:40}} ms, queda por debajo del flotador alto a los {{t:50}} ms y por debajo del flotador bajo a los {{t:90}} ms.

- `DrainPump` pasó a ON a los {{t:40}} ms, cuando `SumpHigh` pasó a TRUE.
- `DrainPump` siguió en ON cuando `SumpHigh` pasó a FALSE a los {{t:50}} ms.
- `DrainPump` pasó a OFF a los {{t:90}} ms, cuando `SumpWet` pasó a FALSE.

A los {{t:30}} ms y a los {{t:70}} ms el pozo da las mismas dos lecturas: `SumpWet` en TRUE y `SumpHigh` en FALSE. La bomba está en OFF a los {{t:30}} ms y en ON a los {{t:70}} ms, porque el programa recuerda que arrancó a los {{t:40}} ms. La misma ejecución con `DrainPump := SumpHigh;` apagó la bomba a los {{t:50}} ms, {{t:40}} ms antes de que el agua bajara.

## Errores comunes

- Seguir solo el interruptor de nivel bajo. Pasa a FALSE en cuanto el nivel subió, así que la bomba se detiene mucho antes de la marca alta.
- Usar la marca de arranque como condición de marcha. En el ejemplo resuelto `SumpHigh` se pierde a los {{t:50}} ms, con el agua todavía por encima del flotador bajo, así que una bomba que solo la sigue se detiene demasiado pronto.
- Dejar que una alarma siga a su entrada de falla. La alarma pasa a OFF cuando lo hace la falla, y nadie la ve.
- Aceptar un Reset que llega demasiado pronto. La alarma solo puede liberarse con un Reset pulsado después de que la entrada de falla se haya normalizado.
- Hacer funcionar la bomba con la alarma en ON. Una bomba con una falla debe seguir apagada hasta que la falla se reponga.

## Compruébelo usted

```quiz
question: En la ejecución del pozo, SumpWet está en TRUE y SumpHigh en FALSE tanto a los 30 ms como a los 70 ms. ¿Cuánto vale DrainPump a los 70 ms?
options:
  - { text: 'ON', correct: true, feedback: 'Sí. La bomba arrancó a los 40 ms y el programa lo recuerda, así que las mismas lecturas dan ON a los 70 ms y OFF a los 30 ms.' }
  - { text: 'OFF, porque SumpHigh está en FALSE', feedback: 'Eso sería el programa que copia SumpHigh. Este recuerda que la bomba arrancó a los 40 ms.' }
  - { text: 'OFF, porque las lecturas son las mismas que a los 30 ms', feedback: 'Las lecturas son las mismas, pero la bomba no: arrancó a los 40 ms y nada la ha detenido todavía.' }
```

```quiz
question: En el escenario de la práctica PumpFault pasa a FALSE a los 90 ms y Reset se pulsa a los 100 ms. ¿Cuánto vale Alarm a los 90 ms?
options:
  - { text: 'ON, hasta que se pulse Reset', correct: true, feedback: 'Correcto. La entrada de falla se fue pero la alarma sigue informada, y pasa a OFF a los 100 ms con Reset.' }
  - { text: 'OFF, porque la falla se fue', feedback: 'Entonces nadie la vería. La alarma tiene que durar más que la entrada y esperar a Reset.' }
  - { text: 'OFF, porque Reset todavía no se pulsó', feedback: 'Que Reset no se haya pulsado es la razón por la que la alarma sigue en ON. Pasa a OFF solo cuando se pulsa Reset.' }
```

## Qué hará en la práctica

La práctica tiene un tanque cuyo nivel sube mientras `Pump` está en ON y baja despacio mientras está en OFF. El proyecto inicial detiene `Pump` demasiado pronto y nunca enciende `Alarm`. `AutoEnable` pasa a ON a los {{t:10}} ms y `Pump` pasa a ON con ella, pero pasa a OFF a los {{t:20}} ms, mucho antes del nivel alto; vuelve a pasar a ON un ciclo de escaneo a los {{t:40}} ms y otro a los {{t:100}} ms, cuando el nivel bajó. Cuando la bomba sigue funcionando, `LevelHigh` no llega hasta los {{t:70}} ms.

Usted hará que `Pump` funcione desde los {{t:10}} ms hasta los {{t:60}} ms y se detenga a los {{t:70}} ms, cuando llega `LevelHigh`. `PumpFault` pasa a ON a los {{t:80}} ms y `Alarm` debe pasar a ON con ella. `PumpFault` se va a los {{t:90}} ms y `Alarm` debe seguir en ON. `Reset` se pulsa a los {{t:100}} ms y `Alarm` pasa a OFF. `EStop` a los {{t:120}} ms se comporta igual: `Alarm` en ON a los {{t:120}} ms, todavía en ON a los {{t:130}} ms cuando se suelta `EStop`, y en OFF a los {{t:140}} ms cuando se pulsa `Reset`. Después de los {{t:70}} ms el nivel baja despacio, y `Pump` sigue en OFF hasta que `LevelLow` vuelve y la arranca otra vez.

La segunda falla llega a los {{t:370}} ms, con la bomba en marcha y con `Reset` pulsado desde los {{t:360}} ms. `Pump` debe detenerse y `Alarm` debe pasar a ON en ese ciclo de escaneo. `PumpFault` se va a los {{t:390}} ms con `Reset` todavía pulsado: no es una pulsación nueva, así que `Alarm` sigue en ON. `Reset` se suelta a los {{t:410}} ms, y la pulsación de los {{t:420}} ms pasa `Alarm` a OFF. `Pump` y `Alarm` nunca están en ON a la vez. A los {{t:530}} ms `AutoEnable` pasa a OFF, y `Pump` debe estar en OFF desde ese ciclo de escaneo, también si estaba llenando el tanque. Después pulse {{ui:learn.check}}.
