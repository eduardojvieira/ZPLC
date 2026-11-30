## Una máquina que está en un estado a la vez

Muchas máquinas no reaccionan solo a sus entradas. Lo que hace la barrera de un estacionamiento cuando un conductor retira un boleto depende de dónde está el brazo: esperando, subiendo, abierto o bajando. Cada una de estas situaciones es un **estado**. En cada momento la máquina está en un solo estado, el estado decide qué hacen las salidas, y un evento, como el cierre de un interruptor, lleva a la máquina al estado siguiente.

Un programa puede guardar el estado en un entero y dar un número a cada estado. Una variable declarada en `VAR` conserva su valor de un ciclo de escaneo al siguiente, así que el número es la memoria de dónde está la máquina. Un `IF` con ramas `ELSIF`, como en la lección sobre `IF`, elige entonces en cada ciclo de escaneo la rama del estado actual:

```st
IF State = 0 THEN
    (* las salidas del estado 0 *)
    IF Event THEN State := 1; END_IF;
ELSIF State = 1 THEN
    (* las salidas del estado 1 *)
END_IF;
```

Cada rama hace dos trabajos. Escribe las salidas de su estado y comprueba si la máquina debe salir: para salir, asigna otro número a `State`. Solo se ejecuta la rama del estado actual, así que un evento que la rama no comprueba se ignora en ese estado.

El cambio surte efecto en el ciclo de escaneo siguiente. El ciclo de escaneo ya eligió su rama, de modo que las salidas del estado nuevo aparecen un ciclo de escaneo después.

El texto estructurado tiene una sentencia hecha para esta elección, `CASE`. Lee un entero y ejecuta la rama que lleva su número:

```st
CASE State OF
    0: (* las salidas del estado 0 *)
        IF Event THEN State := 1; END_IF;
    1: (* las salidas del estado 1 *)
ELSE
    (* cualquier otro número *)
END_CASE;
```

Cada rama empieza con su número y dos puntos, y termina donde empieza la rama siguiente. `ELSE` se ejecuta para un número que ninguna rama tiene. Como con `IF` y `ELSIF`, en cada ciclo de escaneo se ejecuta una rama como máximo, y un número nuevo cuenta desde el ciclo siguiente. Usted puede escribir una máquina de estados de cualquiera de las dos formas.

## Ejemplo resuelto

La barrera de un estacionamiento tiene cuatro entradas: `Ticket` es TRUE mientras un conductor retira un boleto, `ArmUp` y `ArmDown` son los finales de carrera del brazo, y `CarPast` es TRUE mientras el auto pasa. Tiene tres salidas: `Raise` y `Lower` accionan el motor, y `Beacon` es una luz que está encendida mientras el brazo se mueve. Nunca se debe ordenar al motor subir y bajar a la vez.

```st
PROGRAM Barrier
VAR_INPUT Ticket AT %I0.0 : BOOL; ArmUp AT %I0.1 : BOOL; ArmDown AT %I0.2 : BOOL; CarPast AT %I0.3 : BOOL; END_VAR
VAR_OUTPUT Raise AT %QX0.0 : BOOL; Lower AT %QX0.1 : BOOL; Beacon AT %QX0.2 : BOOL; END_VAR
VAR State : INT := 0; END_VAR
(* 0 esperando, 1 subiendo, 2 abierta, 3 bajando *)
IF State = 0 THEN
    Raise := FALSE; Lower := FALSE; Beacon := FALSE;
    IF Ticket THEN State := 1; END_IF;
ELSIF State = 1 THEN
    Raise := TRUE; Lower := FALSE; Beacon := TRUE;
    IF ArmUp THEN State := 2; END_IF;
ELSIF State = 2 THEN
    Raise := FALSE; Lower := FALSE; Beacon := FALSE;
    IF CarPast THEN State := 3; END_IF;
ELSE
    Raise := FALSE; Lower := TRUE; Beacon := TRUE;
    IF ArmDown THEN State := 0; END_IF;
END_IF;
END_PROGRAM
```

Cada rama escribe las tres salidas, así que ningún estado depende de lo que dejó encendido el estado anterior.

ZPLC ejecutó este programa con un escenario con un ciclo de escaneo de 0,1 s. El brazo está abajo al comienzo. Un conductor retira un boleto a los 5 s y mantiene el pulsador 1 s, y un segundo conductor pulsa el pulsador del boleto a los 8 s, mientras el brazo sube. El final de carrera superior se cierra a los 15 s y se abre de nuevo a los 23 s, el auto pasa de los 22 s a los 23 s, y el final de carrera inferior se cierra a los 33 s.

`Raise` y `Beacon` pasaron a ON a los 5,1 s, un ciclo de escaneo después del boleto. El segundo boleto de los 8 s no cambió nada. `Raise` pasó a OFF a los 15,1 s, un ciclo de escaneo después de `ArmUp`, y `Beacon` pasó a OFF con ella. A los 22,1 s, un ciclo de escaneo después de que el auto empezó a pasar, `Lower` y `Beacon` pasaron a ON, y a los 33,1 s, un ciclo de escaneo después de `ArmDown`, las dos pasaron a OFF. `Raise` y `Lower` nunca estuvieron en ON a la vez.

```timing
span: 40000
signals:
  - { name: Ticket, edges: [5000, 6000, 8000, 9000] }
  - { name: ArmUp, edges: [15000, 23000] }
  - { name: CarPast, edges: [22000, 23000] }
  - { name: ArmDown, edges: [0, 6000, 33000] }
  - { name: Raise, edges: [5100, 15100] }
  - { name: Lower, edges: [22100, 33100] }
  - { name: Beacon, edges: [5100, 15100, 22100, 33100] }
caption: Cada evento lleva a la barrera a su estado siguiente un ciclo de escaneo después
```

En una segunda ejecución el final de carrera superior nunca se cerró. `Raise` pasó a ON a los 5,1 s y siguió en ON hasta el final de la ejecución, y el auto que pasó a los 22 s no cambió nada.

## Errores comunes

- Esperar las salidas del estado nuevo en el mismo ciclo de escaneo que el evento. Aparecen en el ciclo de escaneo siguiente.
- Olvidar que un estado solo se abandona con lo que comprueba su propia rama. Si ese evento no llega nunca, la máquina se queda en el estado para siempre y sus salidas siguen como estaban.
- Esperar que un evento cuente en un estado cuya rama no lo comprueba. El segundo boleto del ejemplo se ignoró.
- Dejar una salida fuera de una rama. Una rama que no escribe una salida la deja como la dejó el estado anterior.
- Esperar que un estado dure por sí solo. Un número de estado no mide tiempo: un estado que debe durar un rato tiene que abandonarse con una condición que dependa del tiempo, y el programa debe proporcionarla.

> [!NOTE]
> Escribir las salidas de cada estado hace fácil leer la secuencia, pero no hace segura la máquina. Un escenario comprueba solo las situaciones que ejecuta.

## Compruébelo usted

```quiz
question: En la barrera, el brazo está subiendo y se pulsa otra vez el pulsador del boleto. ¿Qué hace el programa?
options:
  - { text: 'Nada: la rama del estado de subida no mira Ticket', correct: true, feedback: 'Sí. En la ejecución, el segundo boleto de los 8 s no cambió nada: Raise siguió en ON hasta los 15,1 s.' }
  - { text: 'Inicia una segunda subida del brazo', feedback: 'Hay una sola variable State, y ya contiene el estado de subida. Un segundo boleto no puede iniciar otra subida.' }
  - { text: 'Baja el brazo', feedback: 'Solo la rama del estado de bajada escribe Lower, y el programa llega a ella únicamente después de que el auto pasó.' }
```

```quiz
question: En la barrera, el final de carrera superior ArmUp nunca se cierra. ¿Qué hace Raise?
options:
  - { text: 'Sigue en ON, porque la máquina espera en el estado de subida', correct: true, feedback: 'Correcto. En la ejecución sin el final de carrera superior, Raise pasó a ON a los 5,1 s y siguió en ON hasta el final, y el auto que pasó a los 22 s no cambió nada.' }
  - { text: 'Pasa a OFF después de un rato', feedback: 'Nada en el programa mide tiempo, así que nada termina el estado por sí solo.' }
  - { text: 'Pasa a OFF cuando el auto pasa', feedback: 'El estado de subida comprueba solo ArmUp. Un auto que pasa se ignora hasta que la máquina llega al estado que comprueba CarPast.' }
```

## Qué hará en la práctica

Un cruce peatonal tiene cinco lámparas: roja, amarilla y verde para los vehículos, y WALK y STOP para los peatones. El proyecto inicial mantiene los vehículos en verde e ignora a los peatones. Usted hará que el cruce recorra su secuencia completa cuando la planta active PedRequest a los {{t:10}} ms, y después pulsará {{ui:learn.check}}. El escenario comprueba las lámparas a los {{t:0}}, {{t:20}}, {{t:40}}, {{t:60}}, {{t:90}} y {{t:110}} ms, y que WALK nunca se muestre con una lámpara verde.
