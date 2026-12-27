## Demostrar cuándo, no solo qué

Un programa puede dar la respuesta correcta en el momento equivocado: una válvula que se cierra demasiado pronto, una cinta que se detiene un instante y vuelve a arrancar. Para demostrar los tiempos, un escenario no mira el programa una sola vez. Lo ejecuta con un reloj virtual. En cada tick aplica los cambios de entrada de ese instante, ejecuta un ciclo de escaneo y registra las salidas. Cada registro es una **muestra**.

Una **aserción** es una pregunta sobre esas muestras, y cada clase pregunta algo distinto. Una pregunta que mira una sola muestra no puede ver lo que ocurre entre dos de ellas.

| Clase     | La pregunta que hace sobre las muestras                                                                                                                                                                                                            |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AT`      | En esta única muestra, ¿las salidas tienen estos valores?                                                                                                                                                                                          |
| `WITHIN`  | En alguna muestra de una ventana, ¿las salidas tienen estos valores? Una ventana de largo 0 es una sola muestra.                                                                                                                                   |
| `FOR`     | En todas las muestras de una ventana, ¿las salidas tienen estos valores?                                                                                                                                                                           |
| `UNTIL`   | Desde un instante, ¿las salidas tienen estos valores en todas las muestras anteriores a la primera muestra en que una entrada con nombre tiene un valor dado? La muestra de ese suceso no se comprueba, y si el suceso no llega la aserción falla. |
| `RISING`  | ¿Una salida pasa a ON entre dos muestras consecutivas, con la segunda dentro de la ventana?                                                                                                                                                        |
| `FALLING` | Lo mismo para pasar a OFF.                                                                                                                                                                                                                         |
| `NEVER`   | ¿No hay ninguna muestra, en toda la ejecución, en que las salidas tengan estos valores?                                                                                                                                                            |

El diagrama de tiempos siguiente es de una ejecución del ejemplo resuelto. La barra marca la ventana de su aserción `UNTIL`.

```timing
span: 6000
signals:
  - { name: Start, edges: [1000, 1100, 5000, 5100] }
  - { name: LevelHigh, edges: [4000] }
  - { name: Valve, edges: [1000, 4000] }
  - { name: FullLamp, edges: [4000] }
marks:
  - { from: 1000, to: 4000, label: 'UNTIL LevelHigh' }
caption: 'La válvula se abre con la pulsación de Start y se cierra en la misma muestra en que el nivel es alto'
```

## Ejemplo resuelto

Un tanque se llena por una válvula. `Start` es un pulsador, `LevelHigh` es un interruptor de nivel que es TRUE mientras el tanque está lleno, `Valve` es la válvula de llenado y `FullLamp` muestra un tanque lleno. La válvula debe abrirse con la pulsación de `Start`, seguir abierta hasta que el tanque esté lleno y no estar nunca abierta mientras el tanque está lleno.

```st
PROGRAM Tank
VAR_INPUT
    Start AT %I0.0 : BOOL;
    LevelHigh AT %I0.1 : BOOL;
END_VAR
VAR_OUTPUT
    Valve AT %Q0.0 : BOOL;
    FullLamp AT %Q0.1 : BOOL;
END_VAR
VAR
    Filling : BOOL;
END_VAR
IF Start THEN
    Filling := TRUE;
END_IF;
IF LevelHigh THEN
    Filling := FALSE;
END_IF;
Valve := Filling;
FullLamp := LevelHigh;
END_PROGRAM
```

En el escenario, `Start` se pulsa a 1 s y a 5 s, y `LevelHigh` pasa a ON a los 4 s. El escenario tiene siete aserciones, una de cada clase de la tabla, y la ejecución las pasó todas:

- `AT` a los 2 s: `Valve` está en ON.
- `WITHIN` desde 1 s, ventana de 0,1 s: `Valve` está en ON. La primera muestra que coincide es la de 1 s.
- `FOR` desde 1 s, largo 2 s: `Valve` está en ON en todas las muestras de 1 s a 3 s.
- `UNTIL` desde 1 s, hasta que `LevelHigh` esté en ON: `Valve` está en ON en todas las muestras desde 1 s hasta la anterior a 4 s. A los 4 s `Valve` ya está en OFF, y la aserción igualmente pasa, porque esa muestra es el suceso y no se comprueba.
- `RISING` desde 1 s, ventana de 0,1 s: `Valve` pasa a ON a 1 s.
- `FALLING` a los 4 s, ventana 0: `Valve` pasa a OFF a los 4 s.
- `NEVER` `Valve` en ON con `FullLamp` en ON: ninguna muestra tiene ambos. La segunda pulsación de `Start`, a los 5 s, con el tanque lleno, dejó `Valve` en OFF.

## Errores comunes

- Demostrar una duración con `AT`. Un segundo programa, en el que un temporizador cierra la válvula 2 s después de abrirla, pasó el `AT` de los 2 s y también el `WITHIN` y el `RISING`. El `FOR` falló a los 3 s, el `UNTIL` falló a los 3 s y el `FALLING` falló a los 4 s, porque la válvula ya se había cerrado.
- Poner una ventana donde el suceso no está. Un `WITHIN` desde 1,2 s con una ventana de 0,1 s pasó con el programa correcto, porque la válvula seguía en ON. Un `RISING` con la misma ventana falló: la válvula había pasado a ON a 1 s, antes de que empezara la ventana.
- Olvidar que `UNTIL` necesita su suceso. Ejecutado sin la subida de `LevelHigh`, el `UNTIL` falló a los 6 s, el final del escenario, aunque la válvula no hizo nada mal.
- Buscar las entradas o la memoria interna en una condición. Las condiciones de una aserción nombran salidas. Solo el `until` de un `UNTIL` nombra una entrada.

## Compruébelo usted

```quiz
question: 'Un programa cierra la válvula del tanque 2 s después de abrirla, antes de que el tanque esté lleno. ¿Cuál de estas aserciones del ejemplo resuelto lo detecta?'
options:
  - { text: 'FOR desde 1 s, largo 2 s', correct: true, feedback: 'Sí. En la ejecución defectuosa la válvula estaba en OFF en la muestra de 3 s, y el FOR cubre esa muestra: falló a los 3 s.' }
  - { text: 'AT a los 2 s', feedback: 'La ejecución defectuosa todavía tenía la válvula en ON a los 2 s, así que esta aserción pasó.' }
  - { text: 'RISING desde 1 s, ventana de 0,1 s', feedback: 'En la ejecución defectuosa la válvula sí pasó a ON a 1 s, así que esta aserción pasó. No dice nada sobre el cierre.' }
```

```quiz
question: 'En la ejecución correcta la válvula pasa a OFF a los 4 s, en la misma muestra en que LevelHigh pasa a ON. ¿Pasa la aserción UNTIL?'
options:
  - { text: 'Sí, porque la muestra del suceso no se comprueba', correct: true, feedback: 'Correcto. El UNTIL comprueba las muestras anteriores al suceso: desde 1 s hasta la anterior a 4 s la válvula estaba en ON.' }
  - { text: 'No, porque la válvula está en OFF a los 4 s', feedback: 'La muestra de 4 s es el suceso mismo. Solo las muestras anteriores tienen que coincidir.' }
  - { text: 'No, porque UNTIL exige que la válvula siga en ON después de LevelHigh', feedback: 'UNTIL no dice nada sobre lo que pasa después del suceso.' }
```

## Qué hará en la práctica

El proyecto inicial tiene las declaraciones de la cinta y dos copias: la cinta sigue a `Start` y la lámpara sigue al sensor de atasco. El escenario de la práctica tiene {{assertions}} aserciones de siete clases, y se leen igual que la tabla de arriba. Start se pulsa a los {{t:0}} ms. Un atasco aparece a los {{t:30}} ms y desaparece a los {{t:50}} ms. Reset se pulsa a los {{t:40}} ms, con el atasco presente, y a los {{t:60}} ms, cuando ya desapareció. Start se pulsa de nuevo a los {{t:80}} ms.

La segunda mitad pide una cosa más. Start se mantiene pulsado desde los {{t:110}} ms. Un atasco llega a los {{t:120}} ms y se va a los {{t:130}} ms, y Reset libera la falla a los {{t:140}} ms con Start todavía pulsado. La cinta debe seguir en OFF: ese Start es anterior al atasco. Vuelve a funcionar con la pulsación nueva de los {{t:180}} ms. Usted escribirá el programa que haga que la cinta y la lámpara de falla hagan lo que piden las aserciones, pulsará {{ui:learn.check}} y después hará coincidir cada aserción con la traza.
