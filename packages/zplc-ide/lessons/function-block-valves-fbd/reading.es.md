## Su propio bloque en un diagrama

En la primera lección sobre bloques de función usted conoció los bloques en texto estructurado, donde una llamada se escribe por su nombre. Un diagrama de bloques de función usa los mismos bloques, pero dibuja la llamada: el bloque es una caja con sus puertos de entrada a la izquierda y sus puertos de salida a la derecha, y los cables entre cajas llevan los valores.

Un bloque que el proyecto declara aparece en la paleta del editor de diagramas, en la categoría **{{ui:fbd.group.project}}**. Sus puertos vienen de su declaración: la sección `VAR_INPUT` da los puertos de entrada y la sección `VAR_OUTPUT` da los de salida, cada uno con su nombre y su tipo. Para usar un bloque se lo coloca, se le da un **nombre de instancia** y se conectan sus puertos.

- La parte superior de la caja muestra el tipo del bloque, y el nombre de instancia se guarda con la caja en el archivo del diagrama. Cada instancia tiene su propia memoria, como en el texto: dos cajas del mismo bloque con dos nombres de instancia son dos máquinas separadas.
- Un puerto de salida puede alimentar varios puertos de entrada. Un pulsador que debe actuar sobre dos instancias se conecta una vez a cada una.
- Una salida del programa la escribe un bloque de salida, cuya entrada `IN` recibe el cable.

Qué cable va a qué puerto es cuestión de significado, no de posición. La declaración dice qué hace cada entrada, y un cable al puerto equivocado da un programa que se compila y hace lo que no debe.

## Ejemplo resuelto

Dos tanques tienen cada uno un interruptor de nivel alto y una lámpara de alarma. Una lámpara debe pasar a ON cuando su tanque está alto y seguir en ON después de que el nivel haya bajado, hasta que alguien pulse un único pulsador de reconocimiento, `Ack`, que debe borrar una lámpara solo cuando su nivel ya no esté alto. El proyecto declara el bloque `AlarmCtl` una sola vez:

```st
FUNCTION_BLOCK AlarmCtl
VAR_INPUT Fault : BOOL; Ack : BOOL; END_VAR
VAR_OUTPUT Lamp : BOOL; END_VAR
Lamp := Fault OR (Lamp AND NOT Ack);
END_FUNCTION_BLOCK
```

El diagrama tiene dos instancias, `TankA` y `TankB`, tres variables de entrada y dos bloques de salida. Sus conexiones son estas:

| Desde         | Hacia          | Qué lleva                           |
| ------------- | -------------- | ----------------------------------- |
| `LevelA`, OUT | `TankA`, Fault | TRUE mientras el tanque A está alto |
| `Ack`, OUT    | `TankA`, Ack   | el pulsador de reconocimiento       |
| `TankA`, Lamp | `LampA`, IN    | la lámpara de alarma del tanque A   |
| `LevelB`, OUT | `TankB`, Fault | TRUE mientras el tanque B está alto |
| `Ack`, OUT    | `TankB`, Ack   | el mismo pulsador de reconocimiento |
| `TankB`, Lamp | `LampB`, IN    | la lámpara de alarma del tanque B   |

ZPLC ejecutó este diagrama con un escenario. El tanque A estuvo alto de los {{t:10}} ms a los {{t:30}} ms: `LampA` pasó a ON a los {{t:10}} ms y siguió en ON después de que el nivel bajó. El tanque B subió a los {{t:40}} ms y `LampB` pasó a ON. `Ack` se pulsó a los {{t:60}} ms: `LampA` pasó a OFF, pero `LampB` siguió en ON, porque el tanque B seguía alto. El tanque B bajó a los {{t:80}} ms y `LampB` siguió en ON hasta que se pulsó `Ack` otra vez a los {{t:90}} ms.

```timing
span: 120
signals:
  - { name: LevelA, edges: [10, 30] }
  - { name: LevelB, edges: [40, 80] }
  - { name: Ack, edges: [60, 70, 90, 100] }
  - { name: LampA, edges: [10, 60] }
  - { name: LampB, edges: [40, 90] }
caption: Un pulsador, dos instancias, dos memorias
```

## Errores comunes

- Conectar un valor al puerto equivocado. Con los cables de `LevelA` y de `Ack` intercambiados en `TankA`, `LampA` no reaccionó al nivel a los {{t:10}} ms, pasó a ON a los {{t:60}} ms cuando solo se pulsó `Ack`, y no volvió a OFF.
- Dejar un bloque de salida sin cable. ZPLC rechaza el diagrama e informa `input 'IN' is not wired`, así que el programa no se ejecuta.
- Compartir una caja entre dos tanques porque su lógica es la misma. Una caja guarda una sola memoria, así que podría mantener la lámpara de un solo tanque. Cada tanque necesita su propia instancia.

## Compruébelo usted

```quiz
question: En el ejemplo resuelto, el tanque B sigue alto cuando se pulsa Ack. ¿Qué le pasa a LampB?
options:
  - { text: 'Sigue en ON', correct: true, feedback: 'Sí. En la ejecución Ack se pulsó a los 60 ms con el tanque B alto, y LampB siguió en ON. Pasó a OFF solo con la pulsación de los 90 ms, después de que bajó el nivel.' }
  - { text: 'Pasa a OFF, porque Ack está conectado a las dos instancias', feedback: 'La conexión es la misma para las dos, pero el bloque borra una lámpara solo mientras su entrada Fault está en FALSE.' }
  - { text: 'Pasa a OFF y vuelve a ON enseguida', feedback: 'LampB no cambió a los 60 ms. La entrada Fault de TankB estuvo en TRUE durante toda la pulsación.' }
```

```quiz
question: Un solo pulsador de reconocimiento debe actuar sobre los dos tanques. ¿Cómo se conecta?
options:
  - { text: 'Un puerto de salida de Ack va a la entrada Ack de cada instancia', correct: true, feedback: 'Correcto. Un puerto de salida puede alimentar varios puertos de entrada, y cada instancia conserva su propia memoria.' }
  - { text: 'El diagrama necesita una segunda variable Ack para el segundo tanque', feedback: 'No la necesita. En el ejemplo resuelto la misma variable alimenta a TankA y a TankB.' }
  - { text: 'Las dos instancias deben fundirse en una sola caja', feedback: 'Una caja guarda una sola memoria, así que solo podría mantener una lámpara.' }
```

## Qué hará en la práctica

Una planta tiene una válvula de llenado y una válvula de vaciado. El diagrama inicial conecta una instancia de un bloque llamado `ValveCtl` a la válvula de llenado, y una segunda instancia, `Drain`, está colocada pero sin conectar. Usted leerá la declaración de `ValveCtl` y decidirá qué debe recibir cada una de sus tres entradas para la válvula de vaciado, y cómo llega el resultado a la salida, y después pulsará {{ui:learn.check}}. El escenario dura {{t:120}} ms.
