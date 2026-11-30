## Una estructura agrupa las señales de una máquina

Una máquina llenadora tiene varios valores que van juntos: el nivel hasta el que llena y si tapa la botella. Guardados como variables sueltas, viajan por separado. Un `STRUCT` es un tipo que los agrupa bajo un solo nombre. Un tipo se declara una vez, y después cualquier cantidad de variables puede tenerlo:

```st
TYPE Product : STRUCT Level : INT; Cap : BOOL; END_STRUCT END_TYPE

VAR
    Small : Product := (Level := 40, Cap := TRUE);
    Active : Product;
END_VAR
```

Una variable del tipo guarda un valor por cada miembro. Los miembros se leen y se escriben con un punto: `Active.Level := 70;` escribe un miembro, y `Small.Cap` lee uno. `Small` se declaró con valores iniciales entre paréntesis; ZPLC ejecutó un programa que copió `Small` en `Active`, y después `Active.Level = 40` fue TRUE.

## Asignar una estructura completa

Una estructura completa puede estar a ambos lados de `:=`. `Active := Small;` copia cada miembro de `Small` en `Active`, tal como están cuando se ejecuta la instrucción. La copia es un valor aparte: cuando `Small.Level` cambia más tarde, `Active.Level` se queda donde estaba. En el programa de abajo, ZPLC mantuvo `Active.Level` en 90 mientras `Large.Level` valía 10.

Ambos lados deben tener el mismo tipo. `B := A;` con `A` de tipo `Reading` y `B` de otro tipo STRUCT con los mismos miembros se rechazó con "Cannot assign Reading to 'B' of type Other". Una estructura no se puede comparar ni usar como número: `X := A = B;` con `A` y `B` del mismo tipo STRUCT se rechazó con "'A' is Reading: use one of its members or elements, or assign the whole value to a variable of the same type". Compare los miembros uno por uno.

## Entregar una estructura a un bloque de función

Un bloque de función puede declarar una entrada de tipo estructura y recibir la estructura completa en una sola llamada: `Gauge(Spec := Active);`. El bloque lee `Spec.Level` como leería cualquier variable. La entrada es una copia. ZPLC ejecutó un bloque que escribió 0 en un miembro de su entrada; la estructura del programa conservó su valor. Una función se comportó igual.

Un bloque que debe cambiar la estructura de quien lo llama declara el parámetro en `VAR_IN_OUT`: en una prueba, un bloque con `VAR_IN_OUT Sig : Reading;` escribió 77 en `Sig.Amps` y el miembro de quien llamaba valió 77. Un bloque también puede devolver una estructura por `VAR_OUTPUT`: un bloque con `VAR_OUTPUT Out : Reading;` que escribió 12 en `Out.Amps` fue leído por el programa como `Block.Out.Amps = 12`. Un miembro del tipo equivocado se rechaza: `Gauge(Spec := Active.Level);` se rechazó con "Cannot assign INT to 'Gauge.Spec' of type Product".

## Ejemplo resuelto

Una máquina llenadora tiene dos productos. Un panel con dos interruptores elige el producto que ejecuta la máquina, y un tercer interruptor reajusta el grande. `Small` y `Large` guardan los ajustes de cada producto, `Active` guarda los ajustes que la máquina está usando, y la salida `Over` del bloque `Check` está en ON mientras un nivel es mayor que 80:

```st
TYPE Product : STRUCT Level : INT; Cap : BOOL; END_STRUCT END_TYPE

FUNCTION_BLOCK Check
VAR_INPUT Spec : Product; END_VAR
VAR_OUTPUT Over : BOOL; END_VAR
Over := Spec.Level > 80;
END_FUNCTION_BLOCK

PROGRAM Filler
VAR_INPUT PickSmall AT %I0.0 : BOOL; PickLarge AT %I0.1 : BOOL; Retune AT %I0.2 : BOOL; END_VAR
VAR_OUTPUT Level40 AT %QX0.0 : BOOL; Level90 AT %QX0.1 : BOOL; Capped AT %QX0.2 : BOOL; OverFull AT %QX0.3 : BOOL; LargeIs10 AT %QX0.4 : BOOL; END_VAR
VAR
    Small : Product := (Level := 40, Cap := TRUE);
    Large : Product := (Level := 90, Cap := FALSE);
    Active : Product;
    Gauge : Check;
END_VAR
IF PickSmall THEN
    Active := Small;
ELSIF PickLarge THEN
    Active := Large;
END_IF;
IF Retune THEN
    Large.Level := 10;
END_IF;
Gauge(Spec := Active);
Level40 := Active.Level = 40;
Level90 := Active.Level = 90;
Capped := Active.Cap;
OverFull := Gauge.Over;
LargeIs10 := Large.Level = 10;
END_PROGRAM
```

ZPLC ejecutó este programa. Con `PickSmall`, de {{t:100}} ms a {{t:200}} ms, `Active` recibió los ajustes de `Small`: `Level40` y `Capped` pasaron a ON. Con `PickLarge` a los {{t:200}} ms `Active` recibió los ajustes de `Large`: `Level40` y `Capped` pasaron a OFF, `Level90` pasó a ON, y `OverFull` pasó a ON, porque al bloque se le dio un nivel de 90. A los {{t:300}} ms ningún interruptor de elección estaba en ON y `Retune` escribió 10 en `Large.Level`: `LargeIs10` pasó a ON, y `Level90` y `OverFull` siguieron en ON, porque `Active` guardaba su propia copia del 90. A los {{t:400}} ms `PickLarge` volvió a ON y copió `Large` otra vez: `Level90` y `OverFull` pasaron a OFF.

```timing
span: 500
signals:
  - { name: PickSmall, edges: [100, 200] }
  - { name: PickLarge, edges: [200, 300, 400] }
  - { name: Retune, edges: [300, 400] }
  - { name: Level40, edges: [100, 200] }
  - { name: Level90, edges: [200, 400] }
  - { name: OverFull, edges: [200, 400] }
  - { name: LargeIs10, edges: [300] }
caption: Active conserva la copia que tomó, mientras Large se reajusta
```

La instrucción `Active := Large;` está dentro de un `IF` y se ejecuta en cada ciclo de escaneo en que `PickLarge` está en ON. Cada vez copia los miembros que `Large` guarda en ese momento.

## Errores comunes

- Esperar que una copia siga a su origen. La copia guarda los valores que tenía el origen cuando se ejecutó la asignación, y solo cambia cuando una instrucción escribe en ella.
- Asignar entre dos tipos de estructura, aunque tengan los mismos miembros. ZPLC lo rechaza con "Cannot assign Reading to 'B' of type Other".
- Comparar dos estructuras con `=`. Compare los miembros uno por uno.
- Leer un miembro que el tipo no tiene. `A.Current := 3;` se rechazó con "Unknown member 'Current' on struct 'Reading'".
- Esperar que un bloque cambie la estructura que recibió por `VAR_INPUT`. El bloque cambia su propia copia, y quien lo llama conserva su valor.
- Dar un miembro donde el bloque espera una estructura completa. ZPLC lo rechaza con "Cannot assign INT to 'Gauge.Spec' of type Product".

## Compruebe lo aprendido

```quiz
question: 'A y B son variables del mismo tipo STRUCT. Un programa ejecuta B := A; y después A.X := 99;. ¿Qué guarda B.X?'
options:
  - { text: 'El valor que tenía A.X cuando se ejecutó B := A;', correct: true, feedback: 'Sí. La asignación copió cada miembro. En la ejecución, Active conservó el 90 de Large mientras Large.Level valía 10.' }
  - { text: '99', feedback: 'Eso exigiría que B fuera la misma memoria que A. Una asignación de estructura completa copia; no enlaza las dos.' }
  - { text: '0', feedback: 'La copia guarda los valores que tenía A cuando se ejecutó la instrucción, no el valor inicial del tipo.' }
```

```quiz
question: 'Un bloque de función declara VAR_INPUT Sig : Reading; END_VAR y escribe 0 en Sig.Amps. ¿Qué ve en su propia estructura el programa que lo llamó?'
options:
  - { text: 'El valor que tenía antes de la llamada', correct: true, feedback: 'Sí. La entrada es una copia. En la ejecución, quien llamaba conservó su valor.' }
  - { text: '0', feedback: 'Eso es lo que mostraría un parámetro VAR_IN_OUT. Una entrada guarda una copia, y el bloque escribió en la copia.' }
  - { text: 'Nada: ZPLC se niega a compilarlo', feedback: 'Compila. El bloque escribe en su propia copia.' }
```

```quiz
question: '¿Qué línea copia la estructura Large en la estructura Active, cuando ambas tienen el tipo Product?'
options:
  - { text: 'Active := Large;', correct: true, feedback: 'Sí. Cada miembro de Large pasa a Active.' }
  - { text: 'Active.Level := Large;', feedback: 'Level guarda un INT y Large es una estructura completa. ZPLC rechaza la línea.' }
  - { text: 'Large := Active;', feedback: 'Compila, pero copia en sentido contrario: Large recibiría los miembros de Active.' }
```

## Qué hará en la práctica

Un motor tiene un bloque de protección que dispara por exceso de corriente, y una estructura que guarda sus lecturas. El proyecto inicial no muestra ningún disparo y no guarda ningún registro. Usted hará que la lámpara `Tripped` siga al motor, y conservará un registro de la lectura que tenía el motor cuando se disparó, y luego pulsará {{ui:learn.check}}. El escenario recorre tres disparos en {{t:1100}} ms.
