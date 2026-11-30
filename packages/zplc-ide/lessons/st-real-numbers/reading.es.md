## Números con fracción

Un `INT` guarda un número entero. Una lectura de 21,4 grados no cabe en un `INT`, así que muchos sensores envían **décimas de grado**: 214 representa 21,4 grados. El programa trabaja entonces con números enteros, y una fracción aparece solo cuando divide.

Un `REAL` guarda un número con fracción, como 9,6 o 0,5. En Structured Text una constante `REAL` lleva un punto decimal: `10.0`.

## Dividir valores INT corta la fracción

Cuando los dos lados de una división son `INT`, la división es una división `INT`: da un número entero y descarta el resto, hacia cero. ZPLC ejecutó esto:

```st
96 / 10      (* 9 *)
-95 / 10     (* -9, no -10 *)
```

El tipo del resultado lo deciden los dos números que entran en la división, no la variable que lo recibe. Guardar `Tenths / 10` en una variable `REAL` no devuelve la fracción: la división se hace primero, da 9, y la variable guarda 9.

## INT_TO_REAL y REAL_TO_INT

Para conservar la fracción, convierta uno de los lados de la división en `REAL` antes de dividir:

```st
INT_TO_REAL(Tenths) / 10.0     (* 9.6 cuando Tenths vale 96 *)
```

`INT_TO_REAL` da el `REAL` con el mismo valor. Cuando una expresión mezcla un `INT` y un `REAL`, ZPLC también amplía el `INT` por sí mismo, pero la llamada muestra dónde empieza la fracción.

El camino de vuelta es `REAL_TO_INT`. **Redondea al número entero más cercano**. ZPLC nunca da este paso por sí mismo: una línea como `Whole := 40.7;` se rechaza con "Type mismatch: a value of type REAL cannot be used where INT is expected. IEC 61131-3 converts implicitly only to a wider type of the same kind; convert it explicitly, for example with REAL_TO_INT".

¿Qué hace con un número que cae exactamente a mitad de camino entre dos enteros? ZPLC ejecutó las dos formas con siete lecturas:

| Tenths | `Tenths / 10` (INT) | `REAL_TO_INT(INT_TO_REAL(Tenths) / 10.0)` |
| ------ | ------------------- | ----------------------------------------- |
| 96     | 9                   | 10                                        |
| 95     | 9                   | 10                                        |
| 105    | 10                  | 10                                        |
| 85     | 8                   | 8                                         |
| 75     | 7                   | 8                                         |
| -95    | -9                  | -10                                       |
| -85    | -8                  | -8                                        |

Una mitad no siempre sube. 9,5 pasó a 10, 10,5 también pasó a 10, 8,5 pasó a 8, 7,5 pasó a 8, y lo mismo ocurrió por debajo de cero: -9,5 pasó a -10 y -8,5 pasó a -8. En todas las ejecuciones una mitad fue al vecino **par**. `REAL_TO_INT` de 0,5, 1,5, 2,5 y 3,5 dio 0, 2, 2 y 4. La división `INT` nunca redondea: descarta la fracción.

## Ejemplo resuelto

Una caldera tiene un transmisor de presión que envía la presión como un `INT` en décimas de bar: 96 significa 9,6 bar. El programa tiene que trabajar con bares enteros. La lámpara `CutOn` pasa a ON cuando el valor en bares enteros es 10 o más, con la fracción descartada por una división `INT`, y `RoundedOn` hace lo mismo con el valor redondeado por `REAL_TO_INT`. Tres interruptores representan al transmisor: `Pick1` da 96, `Pick2` da 95 y `Pick3` da 105.

```st
PROGRAM Boiler
VAR_INPUT Pick1 AT %I0.0 : BOOL; Pick2 AT %I0.1 : BOOL; Pick3 AT %I0.2 : BOOL; END_VAR
VAR_OUTPUT CutOn AT %QX0.0 : BOOL; RoundedOn AT %QX0.1 : BOOL; END_VAR
VAR Tenths : INT; Cut : INT; Rounded : INT; END_VAR
Tenths := 0;
IF Pick1 THEN Tenths := 96;
ELSIF Pick2 THEN Tenths := 95;
ELSIF Pick3 THEN Tenths := 105;
END_IF;
Cut := Tenths / 10;
Rounded := REAL_TO_INT(INT_TO_REAL(Tenths) / 10.0);
CutOn := Cut >= 10;
RoundedOn := Rounded >= 10;
END_PROGRAM
```

ZPLC ejecutó este programa con un interruptor cada vez. Con `Pick1`, de {{t:100}} ms a {{t:300}} ms, la presión fue de 9,6 bar: `Cut` valió 9 y `CutOn` siguió en OFF, `Rounded` valió 10 y `RoundedOn` pasó a ON. Con `Pick2`, de {{t:300}} ms a {{t:500}} ms, la presión fue de 9,5 bar, exactamente a mitad de camino: `Cut` valió 9 y `Rounded` valió 10, así que otra vez solo `RoundedOn` estuvo en ON. Con `Pick3`, de {{t:500}} ms a {{t:700}} ms, la presión fue de 10,5 bar: `Cut` valió 10, así que `CutOn` pasó a ON, y `Rounded` también valió 10, no 11.

```timing
span: 800
signals:
  - { name: Pick1, edges: [100, 300] }
  - { name: Pick2, edges: [300, 500] }
  - { name: Pick3, edges: [500, 700] }
  - { name: CutOn, edges: [500, 700] }
  - { name: RoundedOn, edges: [100, 700] }
caption: Con 9,6 y 9,5 bar solo el valor redondeado llega a 10; con 10,5 bar llegan los dos
```

Las dos lámparas difieren porque `Cut` descarta la fracción en una división `INT` antes de que nada pueda redondearla, y `Rounded` la conserva hasta `REAL_TO_INT`.

## Errores comunes

- Esperar que una variable `REAL` rescate una división `INT`. `Ratio := Tenths / 10;` divide primero. Con 96 guarda 9, no 9,6.
- Convertir después de la división. `INT_TO_REAL(Tenths / 10)` es un `REAL` que ya perdió su fracción: con 96 da 9, y `REAL_TO_INT` de él vuelve a dar 9.
- Asignar un `REAL` a un `INT` sin `REAL_TO_INT`. El compilador lo rechaza.
- Esperar que `REAL_TO_INT` suba una mitad. En las ejecuciones una mitad fue al vecino par: 9,5 a 10, pero 10,5 a 10 y 8,5 a 8.
- Esperar que una división `INT` redondee. Descarta la fracción hacia cero: -9,5 dio -9.

## Compruébelo usted

```quiz
question: Tenths vale 96 y Whole es un INT. ¿Qué guarda la línea Whole := Tenths / 10;?
options:
  - { text: '9', correct: true, feedback: 'Sí. Los dos lados son INT, así que la división es una división INT y descarta el ,6. En la ejecución Cut valió 9.' }
  - { text: '10', feedback: 'Una división INT no redondea. En la ejecución Cut valió 9 y CutOn siguió en OFF.' }
  - { text: '9,6', feedback: 'Un INT no puede guardar una fracción, y la fracción ya se perdió antes de que la variable reciba nada.' }
```

```quiz
question: Rounded := REAL_TO_INT(INT_TO_REAL(Tenths) / 10.0); con Tenths en 85 (8,5 bar). ¿Qué guarda Rounded?
options:
  - { text: '8', correct: true, feedback: 'Correcto. Una mitad va al vecino par, así que 8,5 da 8. En las ejecuciones 9,5 dio 10 y 10,5 dio 10.' }
  - { text: '9', feedback: 'Una mitad no siempre sube. En las ejecuciones 8,5 dio 8 y 7,5 dio 8.' }
  - { text: 'Nada: el compilador rechaza la línea', feedback: 'La línea es correcta: INT_TO_REAL convierte la división en una división REAL y REAL_TO_INT es el camino explícito de vuelta.' }
```

```quiz
question: ¿Qué línea conserva la fracción de la división de Tenths entre 10?
options:
  - { text: 'INT_TO_REAL(Tenths) / 10.0', correct: true, feedback: 'Sí. Un lado es REAL antes de la división, así que la división es una división REAL. Con 96 da 9,6.' }
  - { text: 'INT_TO_REAL(Tenths / 10)', feedback: 'La división dentro del paréntesis sigue siendo una división INT y da 9. La conversión llega demasiado tarde.' }
  - { text: 'REAL_TO_INT(Tenths / 10)', feedback: 'Tenths / 10 es una división INT y da 9 antes de que REAL_TO_INT la vea, así que no queda fracción que redondear.' }
```

## Qué hará en la práctica

Una cámara frigorífica tiene tres sondas de temperatura que envían décimas de grado. El proyecto inicial divide la suma de las tres lecturas entre tres en `INT` y no hace caso de una sonda averiada. Usted hará que `Mean` sea el promedio de las sondas que funcionan, redondeado a la décima más cercana, y después pulsará {{ui:learn.check}}. El escenario recorre seis conjuntos de lecturas en {{t:800}} ms, algunos con lecturas negativas y algunos con una sonda averiada.
