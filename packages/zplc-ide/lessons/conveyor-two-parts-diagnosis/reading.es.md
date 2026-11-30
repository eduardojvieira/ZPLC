## Dos piezas, una decisión

Dos sensores a lo largo de una línea ven la misma pieza en momentos distintos. El primer sensor ve que la pieza es, por ejemplo, demasiado alta. Un poco después la pieza llega al segundo sensor, donde la máquina debe actuar sobre ella, y el primer sensor ya no la ve. Si el programa solo mira las señales de este momento, la decisión se pierde en el camino.

El programa tiene que llevar lo que vio el primer sensor hasta el lugar donde se toma la decisión: necesita una **memoria** entre los dos sensores. Esa memoria pertenece a una pieza. Cuando llega la pieza siguiente, la memoria no debe seguir hablando de la anterior.

Para comprobar un programa así no se lo prueba con una sola pieza. Se escribe un **calendario**, una tabla de los cambios de cada entrada en sus instantes, se predicen las salidas a partir de él y se ejecuta el mismo calendario cada vez. Un calendario con dos piezas, una sobre la que hay que actuar y otra sobre la que no, muestra lo que una sola pieza no puede mostrar.

## Ejemplo resuelto

Una línea de botellas tiene un sensor óptico `TooTall` en la primera estación, un sensor `AtArm` que es TRUE mientras una botella está frente al brazo de rechazo, y un interruptor `ArmOut` que se cierra cuando el brazo llegó al final de su carrera. La salida `Arm` empuja una botella fuera de la línea. El brazo debe empujar una botella alta y ninguna otra.

```st
PROGRAM Sorter
VAR_INPUT
    TooTall AT %I0.0 : BOOL;
    AtArm AT %I0.1 : BOOL;
    ArmOut AT %I0.2 : BOOL;
END_VAR
VAR_OUTPUT
    Arm AT %Q0.0 : BOOL;
END_VAR
VAR
    Remembered : BOOL;
END_VAR
IF TooTall THEN
    Remembered := TRUE;
END_IF;
IF ArmOut THEN
    Remembered := FALSE;
END_IF;
Arm := Remembered AND AtArm;
END_PROGRAM
```

El calendario tiene dos botellas. Léalo antes de la ejecución y prediga `Arm`.

| Tiempo | Qué cambia                                                 |
| ------ | ---------------------------------------------------------- |
| 1 s    | `TooTall` pasa a ON: la primera botella es alta            |
| 1,2 s  | `TooTall` pasa a OFF                                       |
| 2 s    | `AtArm` pasa a ON: la primera botella está frente al brazo |
| 2,4 s  | `ArmOut` pasa a ON                                         |
| 2,6 s  | `AtArm` pasa a OFF                                         |
| 2,8 s  | `ArmOut` pasa a OFF                                        |
| 4 s    | `AtArm` pasa a ON: la segunda botella está frente al brazo |
| 4,6 s  | `AtArm` pasa a OFF                                         |

ZPLC ejecutó el programa con este calendario. `Arm` pasó a ON a los 2 s, cuando la primera botella llegó al brazo, y a OFF a los 2,4 s, cuando `ArmOut` se cerró. Siguió en OFF para la segunda botella, que `TooTall` nunca vio.

```timing
span: 7000
signals:
  - { name: TooTall, edges: [1000, 1200] }
  - { name: AtArm, edges: [2000, 2600, 4000, 4600] }
  - { name: ArmOut, edges: [2400, 2800] }
  - { name: Arm, edges: [2000, 2400] }
caption: 'El brazo actúa sobre la primera botella, que TooTall vio antes de que llegara al brazo, y no sobre la segunda'
```

La traza contiene solo las salidas. La memoria `Remembered` no está en ella. Lo que muestra la ejecución es lo que la memoria hizo hacer a `Arm`.

## Errores comunes

- Accionar el brazo con el primer sensor, como en `Arm := TooTall AND AtArm;`. En la ejecución las dos señales nunca son TRUE a la vez, porque `TooTall` terminó a los 1,2 s y `AtArm` empezó a los 2 s, y `Arm` nunca pasó a ON.
- No soltar nunca la memoria. Sin la instrucción `IF ArmOut`, `Arm` también pasó a ON de 4 s a 4,6 s, para la segunda botella, que no era alta.
- Leer la traza como si mostrara el programa. La traza muestra solo lo que hicieron las salidas en cada muestra. Para saber qué guardaba la memoria, hay que deducirlo del calendario. Con la primera botella sola, el programa sin borrado y el correcto pusieron `Arm` en ON a los 2 s. Solo se distinguieron en cuándo pasó a OFF, a los 2,6 s y a los 2,4 s. Solo la segunda botella muestra que uno de ellos empuja una botella que no debe.
- Predecir a partir de las entradas de un solo momento. Prediga a partir del calendario, en orden, y pregunte en cada cambio qué guarda la memoria.

## Compruébelo usted

```quiz
question: 'En la ejecución del clasificador, ¿por qué el brazo no empuja la segunda botella?'
options:
  - { text: 'La memoria se borró cuando ArmOut se cerró, y TooTall no vio la segunda botella', correct: true, feedback: 'Sí. Sin el borrado, la ejecución también mostró Arm en ON de 4 s a 4,6 s.' }
  - { text: 'AtArm estaba en OFF cuando llegó la segunda botella', feedback: 'AtArm estuvo en ON de 4 s a 4,6 s, como con la primera botella. La diferencia es la memoria.' }
  - { text: 'ArmOut seguía en ON', feedback: 'ArmOut pasó a OFF a los 2,8 s, mucho antes de la segunda botella.' }
```

```quiz
question: '¿Por qué Arm := TooTall AND AtArm; nunca mueve el brazo con este calendario?'
options:
  - { text: 'TooTall y AtArm nunca son TRUE a la vez', correct: true, feedback: 'Correcto. TooTall estuvo en ON de 1 s a 1,2 s y AtArm de 2 s a 2,6 s, así que el AND fue FALSE en todas las muestras.' }
  - { text: 'El AND necesita tres entradas', feedback: 'Un AND toma tantas como se escriban. El problema son los momentos en que las dos señales son TRUE.' }
  - { text: 'La primera botella no era alta', feedback: 'La primera botella era alta: TooTall pasó a ON a 1 s.' }
```

## Qué hará en la práctica

Una cinta tiene un clasificador con un sensor de metal y un desviador más adelante. El proyecto inicial copia el pulsador Start a la cinta, de modo que la cinta se detiene en cuanto se suelta Start, y nunca desvía. El calendario de la práctica tiene dos piezas: la primera es metálica y la segunda no. Antes de ejecutar, lea el calendario y escriba qué debe hacer `DiverterCommand` a los {{t:30}} ms y a los {{t:70}} ms. Después corrija el programa y pulse {{ui:learn.check}}. El escenario dura {{t:80}} ms.
