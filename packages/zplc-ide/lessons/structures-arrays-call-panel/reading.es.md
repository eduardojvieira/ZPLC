## Varias cosas iguales, un solo código

Una máquina suele tener varias cosas de un mismo tipo: cuatro plazas de estacionamiento, tres pulsadores de llamada, ocho válvulas. Cada una tiene los mismos pocos valores, por ejemplo un sensor y un estado. Dar a cada valor su propia variable y escribir las mismas instrucciones para cada cosa produce un programa largo, y cada cambio hay que hacerlo en todas las copias.

Usted ya conoce por separado las tres herramientas para esto: una **estructura** agrupa los valores de una cosa bajo un nombre, un **arreglo** contiene varios valores de un mismo tipo, y un **bucle FOR** trata sus elementos uno tras otro. Lo nuevo aquí es unirlas.

El tipo de los elementos de un arreglo puede ser una estructura. `TYPE Space : STRUCT Car : BOOL; Free : BOOL; END_STRUCT END_TYPE` declara una plaza de estacionamiento, y `Spaces : ARRAY[1..4] OF Space;` declara cuatro. Para llegar a un valor se dice primero qué elemento y después qué miembro: `Spaces[2].Car` es el miembro `Car` de la segunda plaza. Sin un miembro, `Spaces[2]` es la plaza entera, con sus dos valores.

Dentro del bucle el índice es el contador, así que `Spaces[i].Free` significa «el miembro `Free` de la plaza número `i`», y un solo conjunto de instrucciones sirve para todas las plazas. El bucle termina dentro del ciclo de escaneo que lo ejecuta.

## Ejemplo resuelto

Un estacionamiento pequeño tiene cuatro plazas, cada una con un sensor que está en ON mientras hay un auto en ella. Un letrero debe avisar cuando queda una sola plaza libre y cuando no queda ninguna. El programa copia cada sensor al miembro `Car` de su elemento de `Spaces`. En el bucle, una plaza está libre cuando no tiene auto, y el bucle cuenta las libres en `FreeCount`. La cuenta se pone en cero antes del bucle, porque tiene que empezar de nuevo en cada ciclo de escaneo.

```st
TYPE Space : STRUCT Car : BOOL; Free : BOOL; END_STRUCT END_TYPE

PROGRAM Lot
VAR_INPUT Car1 AT %I0.0 : BOOL; Car2 AT %I0.1 : BOOL; Car3 AT %I0.2 : BOOL; Car4 AT %I0.3 : BOOL; END_VAR
VAR_OUTPUT Last AT %Q0.0 : BOOL; Full AT %Q0.1 : BOOL; END_VAR
VAR Spaces : ARRAY[1..4] OF Space; i : INT; FreeCount : INT; END_VAR
Spaces[1].Car := Car1; Spaces[2].Car := Car2; Spaces[3].Car := Car3; Spaces[4].Car := Car4;
FreeCount := 0;
FOR i := 1 TO 4 DO
    Spaces[i].Free := NOT Spaces[i].Car;
    IF Spaces[i].Free THEN
        FreeCount := FreeCount + 1;
    END_IF;
END_FOR;
Last := FreeCount = 1;
Full := FreeCount = 0;
END_PROGRAM
```

ZPLC ejecutó este programa con un escenario. Los autos entraron a los {{t:10}}, {{t:30}}, {{t:50}} y {{t:70}} ms, uno por plaza. `Last` pasó a ON a los {{t:50}} ms, cuando entró el tercer auto y quedaba una plaza. A los {{t:70}} ms entró el cuarto auto: `Last` pasó a OFF y `Full` pasó a ON en el mismo ciclo de escaneo, así que el bucle había contado las cuatro plazas antes de que el ciclo terminara. El auto de la plaza 2 salió a los {{t:90}} ms: `Full` pasó a OFF y `Last` volvió a ON. El auto de la plaza 1 salió a los {{t:100}} ms y `Last` pasó a OFF, porque había dos plazas libres.

```timing
span: 110
signals:
  - { name: Car1, edges: [10, 100] }
  - { name: Car2, edges: [30, 90] }
  - { name: Car3, edges: [50] }
  - { name: Car4, edges: [70] }
  - { name: Last, edges: [50, 70, 90, 100] }
  - { name: Full, edges: [70, 90] }
caption: Un solo bucle cuenta las cuatro plazas en cada ciclo de escaneo, así que los letreros siguen a los autos al instante
```

## Errores comunes

- No empezar la cuenta de nuevo. En una ejecución sin la línea `FreeCount := 0;`, ni `Last` ni `Full` pasaron nunca a ON, porque la variable del programa conservaba el total de los ciclos de escaneo anteriores.
- Un bucle que se detiene un elemento antes. Con `FOR i := 1 TO 3 DO` la cuarta plaza nunca se contó, y `Full` pasó a ON a los {{t:50}} ms, con tres autos dentro y una plaza todavía libre.
- Olvidar copiar una entrada al arreglo. En una ejecución sin la copia de `Car4`, la plaza 4 parecía libre todo el tiempo: `Full` nunca pasó a ON, y `Last` siguió en ON de los {{t:50}} ms a los {{t:90}} ms.

## Compruébelo usted

```quiz
question: Hay tres autos dentro y entra el cuarto. ¿Qué muestran los letreros del estacionamiento en el mismo ciclo de escaneo?
options:
  - { text: 'Full está en ON y Last está en OFF', correct: true, feedback: 'Sí. En la ejecución el cuarto auto entró a los 70 ms, Full pasó a ON y Last pasó a OFF en ese ciclo de escaneo.' }
  - { text: 'Last sigue en ON hasta el ciclo de escaneo siguiente', feedback: 'El bucle cuenta las cuatro plazas antes de que termine el ciclo de escaneo, así que los dos letreros cambiaron juntos a los 70 ms.' }
  - { text: 'Los dos están en OFF', feedback: 'Sin plazas libres la cuenta es cero, que es la condición de Full.' }
```

```quiz
question: ¿Qué expresión dice si hay un auto en la plaza 3?
options:
  - { text: 'Spaces[3].Car', correct: true, feedback: 'Sí. El índice elige la tercera plaza, y el nombre del miembro elige uno de sus valores.' }
  - { text: 'Spaces.Car[3]', feedback: 'Spaces es el arreglo, y no tiene un miembro Car. Cada uno de sus elementos lo tiene, así que el índice va primero.' }
  - { text: 'Spaces[3]', feedback: 'Eso es la plaza entera, con Car y Free. Una condición necesita uno de los dos.' }
```

## Qué hará en la práctica

Una sala de hospital tiene tres pulsadores de llamada y un pulsador de reconocimiento. El proyecto inicial guarda los tres pulsadores en un arreglo de estructuras llamado `Calls` y no tiene ningún bucle. Usted escribirá un bucle que trate las tres llamadas con las mismas instrucciones. Decidirá cómo se conserva una llamada después de soltar su pulsador y cómo se calculan las dos salidas a partir de las tres llamadas, y después pulsará {{ui:learn.check}}. El escenario dura {{t:150}} ms, con cinco llamadas y dos reconocimientos.
