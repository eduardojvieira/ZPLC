## Muchos estados de sí o no en un número

Un `BOOL` guarda un estado de sí o no. Un tablero con ocho lámparas tiene ocho de ellos, y un controlador que informa a un sistema de supervisión suele enviarlos como un solo número: una **palabra de estado**.

Una `WORD` tiene 16 bits, y cada bit vale 0 o 1. **El bit 0 es el de la derecha** y el bit 15 es el de la izquierda. Ocho lámparas pueden usar los bits 0 a 7 y dejar los otros ocho en 0.

Structured Text escribe una `WORD` en base 16: `16#00A5`. Cada dígito después de `16#` representa cuatro bits:

| Dígito | Bits | Dígito | Bits |
| ------ | ---- | ------ | ---- |
| 0      | 0000 | 8      | 1000 |
| 1      | 0001 | 9      | 1001 |
| 2      | 0010 | A      | 1010 |
| 3      | 0011 | B      | 1011 |
| 4      | 0100 | C      | 1100 |
| 5      | 0101 | D      | 1101 |
| 6      | 0110 | E      | 1110 |
| 7      | 0111 | F      | 1111 |

Así, `16#00A5` es `0000 0000 1010 0101`. Leyendo desde la derecha, los bits 0, 2, 5 y 7 valen 1 y todos los demás valen 0. ZPLC mostró la palabra bit por bit y dio exactamente esto. Una `WORD` va de `16#0000` a `16#FFFF`: la constante `16#12345` se rechaza con "The constant 74565 does not fit WORD (0 to 65535)".

## AND, OR, XOR y NOT trabajan bit por bit

Con dos valores `WORD`, `AND`, `OR` y `XOR` toman el bit de la misma posición de cada palabra y dan un bit. `AND` da 1 solo donde los dos bits son 1. `OR` da 1 donde al menos uno es 1. `XOR` da 1 donde los dos bits son distintos. `NOT` tiene una sola palabra y da la vuelta a cada uno de sus 16 bits. ZPLC ejecutó esto con `W` valiendo `16#00A5`:

| Línea           | Resultado |
| --------------- | --------- |
| `W AND 16#000F` | `16#0005` |
| `W OR 16#0002`  | `16#00A7` |
| `W XOR 16#00FF` | `16#005A` |
| `NOT W`         | `16#FF5A` |

## Una máscara elige un bit

Una **máscara** es una `WORD` con un 1 en cada bit que le interesa y un 0 en todos los demás. La máscara de un bit tiene un solo 1: `16#0001` es el bit 0, `16#0002` es el bit 1, `16#0004` es el bit 2, `16#0008` es el bit 3, `16#0010` es el bit 4, `16#0020` es el bit 5 y `16#0080` es el bit 7.

Con una máscara se hacen cuatro trabajos sobre un bit sin tocar los otros 15. ZPLC ejecutó cada uno con dos palabras que se distinguen solo en el bit 5: `16#0085` tiene el bit 5 en 0 y `16#00A5` lo tiene en 1.

| Trabajo         | Línea               | Con `16#0085` | Con `16#00A5` |
| --------------- | ------------------- | ------------- | ------------- |
| Leer el bit     | `W AND 16#0020`     | `16#0000`     | `16#0020`     |
| Activarlo       | `W OR 16#0020`      | `16#00A5`     | `16#00A5`     |
| Ponerlo en cero | `W AND NOT 16#0020` | `16#0085`     | `16#0085`     |
| Invertirlo      | `W XOR 16#0020`     | `16#00A5`     | `16#0085`     |

Para probar un bit, compare con 0 el resultado del `AND`. `(W AND 16#0020) <> 0` fue FALSE con `16#0085` y TRUE con `16#00A5`. Los paréntesis son necesarios, y también la comparación: `IF W AND 16#0020 THEN` y `IF W AND 16#0020 <> 0 THEN` se rechazan las dos con "Type mismatch: a condition is a BOOL and this is a WORD; compare it, for example x <> 0".

Para escribir un bit, no asigne una máscara a la palabra. `W := 16#0020;` es una palabra nueva: con `W` en `16#0085` dio `16#0020`, y se perdieron todos los demás bits. `W := W OR 16#0020;` dio `16#00A5`.

## SHL, SHR, ROL y ROR mueven los bits

`SHL(W, N)` mueve cada bit `N` lugares a la izquierda, hacia el bit 15, y rellena con 0 los lugares de la derecha. `SHR(W, N)` los mueve a la derecha y rellena con 0 los lugares de la izquierda. Un bit que sale de los 16 se pierde. ZPLC ejecutó esto:

| Línea              | Resultado |
| ------------------ | --------- |
| `SHL(16#00A5, 4)`  | `16#0A50` |
| `SHR(16#00A5, 4)`  | `16#000A` |
| `SHL(16#F00F, 4)`  | `16#00F0` |
| `SHR(16#F00F, 4)`  | `16#0F00` |
| `SHR(16#8001, 1)`  | `16#4000` |
| `SHL(16#8001, 16)` | `16#0000` |

En la tercera fila la `F` del extremo izquierdo salió de la palabra y entraron cuatro bits en 0 por la derecha. En la quinta fila el bit superior se rellenó con 0, no con una copia del bit que salió, y el 1 del bit 0 se perdió. Un desplazamiento nunca devuelve un bit perdido.

`ROL(W, N)` y `ROR(W, N)` rotan: los bits que salen por un extremo entran por el otro, así que no se pierde ninguno. `ROL` mueve los bits hacia la izquierda y `ROR` hacia la derecha. Admiten los mismos tipos que los desplazamientos, `BYTE`, `WORD` y `DWORD`, y el ancho del tipo decide por dónde dan la vuelta los bits. ZPLC ejecutó estas líneas:

| Línea                  | Resultado     |
| ---------------------- | ------------- |
| `ROL(WORD#16#8001, 1)` | `16#0003`     |
| `ROR(WORD#16#8001, 1)` | `16#C000`     |
| `ROL(WORD#16#F00F, 4)` | `16#00FF`     |
| `ROL(BYTE#16#81, 1)`   | `16#03`       |
| `ROR(DWORD#16#1, 1)`   | `16#80000000` |

En la primera fila el bit superior volvió a entrar por el bit 0, mientras que `SHL(WORD#16#8001, 1)` dio `16#0002` y lo perdió. Una rotación del ancho completo, `ROL(WORD#16#12AB, 16)`, devolvió la misma palabra, y `ROL` después de `ROR` por el mismo número de lugares devolvió la palabra de partida.

Desplazar un 1 da la máscara de cualquier bit: `SHL(WORD#1, 3)` dio `16#0008`.

## BOOL y WORD no se mezclan

Un `BOOL` no entra en una operación con `WORD` hasta que se convierte. `BOOL_TO_WORD(TRUE)` dio `16#0001`, `BOOL_TO_WORD(FALSE)` dio `16#0000`, y `SHL(BOOL_TO_WORD(TRUE), 3)` dio `16#0008`. La línea `R := W OR TRUE;` se rechaza: "the operator OR takes two BOOL or two bit strings, not a BOOL with a WORD".

ZPLC lee y escribe un bit por su número: `R.1 := TRUE;` en una palabra en `16#0000` dio `16#0002`. No acepta la forma `R.%X1 := TRUE;`: el compilador se detiene con "Expected member name after ., got IO_ADDRESS '%X1'". Un número de bit llega a un solo bit; una máscara puede llegar a varios bits en una operación.

## Ejemplo resuelto

El controlador de un horno informa su estado en una palabra de estado: el bit 0 es la puerta cerrada, el bit 1 es el ventilador, el bit 2 es la resistencia y el bit 7 es una alarma de sobretemperatura. Un banco de pruebas representa al controlador: `Pick1` da `16#0003`, `Pick2` da `16#0007` y `Pick3` da `16#0085`. Tres lámparas muestran los bits 1, 2 y 7.

```st
PROGRAM Kiln
VAR_INPUT Pick1 AT %I0.0 : BOOL; Pick2 AT %I0.1 : BOOL; Pick3 AT %I0.2 : BOOL; END_VAR
VAR_OUTPUT FanLamp AT %QX0.0 : BOOL; HeatLamp AT %QX0.1 : BOOL; AlarmLamp AT %QX0.2 : BOOL; END_VAR
VAR Status : WORD; END_VAR
Status := 16#0000;
IF Pick1 THEN Status := 16#0003;
ELSIF Pick2 THEN Status := 16#0007;
ELSIF Pick3 THEN Status := 16#0085;
END_IF;
FanLamp := (Status AND 16#0002) <> 0;
HeatLamp := (Status AND 16#0004) <> 0;
AlarmLamp := (Status AND 16#0080) <> 0;
END_PROGRAM
```

ZPLC ejecutó este programa con un interruptor a la vez. Con `Pick1`, desde los {{t:100}} ms hasta los {{t:300}} ms, el estado fue `16#0003`: solo `FanLamp` pasó a ON. Con `Pick2`, desde los {{t:300}} ms hasta los {{t:500}} ms, el estado fue `16#0007`: `FanLamp` siguió en ON y `HeatLamp` pasó a ON. Con `Pick3`, desde los {{t:500}} ms hasta los {{t:700}} ms, el estado fue `16#0085`: `FanLamp` pasó a OFF, `HeatLamp` siguió en ON y `AlarmLamp` pasó a ON. Cada lámpara cambió en el ciclo de escaneo en que cambió su interruptor.

```timing
span: 800
signals:
  - { name: Pick1, edges: [100, 300] }
  - { name: Pick2, edges: [300, 500] }
  - { name: Pick3, edges: [500, 700] }
  - { name: FanLamp, edges: [100, 500] }
  - { name: HeatLamp, edges: [300, 700] }
  - { name: AlarmLamp, edges: [500, 700] }
caption: Cada lámpara sigue un bit de la palabra de estado
```

Una comparación con la palabra entera muestra otra cosa. ZPLC comparó la palabra de `Pick2`, `16#0007`: `Status = 16#0004` fue FALSE aunque el bit de la resistencia valía 1, mientras que `(Status AND 16#0004) <> 0` fue TRUE. La máscara mira un bit e ignora los otros quince.

## Errores comunes

- Contar los bits desde la izquierda. El bit 0 es el de la derecha: `16#0001` es el bit 0 y `16#0008` es el bit 3.
- Poner un bit en cero con `AND` y la máscara. `W AND 16#0008` conserva solo el bit 3 y borra todos los demás: con `16#00AD` dio `16#0008`. Para poner el bit 3 en cero hace falta `AND NOT`.
- Activar un bit con `:=`. La asignación reemplaza la palabra entera.
- Usar una palabra como condición. `IF W AND 16#0008 THEN` se rechaza; compare el resultado con 0.
- Meter un `BOOL` en una operación con `WORD` sin convertirlo.
- Esperar que un desplazamiento devuelva los bits. Un bit que sale de la palabra se pierde.
- Escribir `R.%X1`. ZPLC lo rechaza.

## Compruébelo usted

```quiz
question: W vale 16#00AD. ¿Qué da W AND NOT 16#0008?
options:
  - { text: '16#00A5', correct: true, feedback: 'Sí. NOT 16#0008 tiene 0 en el bit 3 y 1 en todos los demás, así que AND pone el bit 3 en cero y conserva el resto. En la ejecución dio 16#00A5.' }
  - { text: '16#0008', feedback: 'Eso es W AND 16#0008, que conserva solo el bit 3. En la ejecución dio 16#0008.' }
  - { text: '16#00AD', feedback: 'Eso es W OR 16#0008, que deja el bit 3 en 1. En la ejecución dio 16#00AD.' }
```

```quiz
question: ¿Qué condición es TRUE cuando el bit 2 de Status vale 1?
options:
  - { text: '(Status AND 16#0004) <> 0', correct: true, feedback: 'Correcto. El AND conserva el bit 2 y borra los otros, y la comparación con 0 convierte el resultado en un BOOL. En el horno, Pick2 la hizo TRUE.' }
  - { text: 'Status AND 16#0004', feedback: 'Es una WORD, no un BOOL. ZPLC la rechaza en un IF con "a condition is a BOOL and this is a WORD".' }
  - { text: 'Status = 16#0004', feedback: 'Es TRUE solo cuando ningún otro bit vale 1. ZPLC comparó la palabra de Pick2, 16#0007, y esta comparación fue FALSE.' }
```

```quiz
question: ¿Qué da SHL(16#F00F, 4)?
options:
  - { text: '16#00F0', correct: true, feedback: 'Sí. La F del extremo izquierdo sale de la palabra y entran cuatro bits en 0 por la derecha. En la ejecución dio 16#00F0.' }
  - { text: '16#F0F0', feedback: 'Haría falta que los bits que salen por la izquierda volvieran por la derecha. SHL no lo hace: en la ejecución la F se perdió.' }
  - { text: '16#0F00', feedback: 'Eso es SHR(16#F00F, 4), que mueve los bits a la derecha. En la ejecución SHL dio 16#00F0.' }
```

## Qué hará en la práctica

Una sala de compresores tiene cuatro entradas de alarma y un pulsador Reset. El proyecto inicial declara las entradas, tres salidas y una `WORD` llamada `Register`, y no escribe nada. Usted escribirá el programa completo para que las alarmas se guarden en los bits de `Register` y las tres salidas las sigan, y después pulsará {{ui:learn.check}}. El escenario dura {{t:1300}} ms; pulsa las alarmas y el pulsador, y una vez dos alarmas a la vez.
