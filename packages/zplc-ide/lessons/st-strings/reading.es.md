## Un STRING guarda texto

Un `STRING` guarda texto. Un texto escrito en el programa, un literal, va entre comillas simples, como `'FAN-1'`; la lección de MQTT, anterior a esta, lo usó para un payload. Una variable declara cuántos caracteres puede guardar: `Tag : STRING[5];` guarda hasta 5. Un `STRING` declarado sin tamaño, `Note : STRING;`, guarda 80 caracteres. ZPLC ejecutó un programa que guardó un texto de 88 caracteres en una variable así, y `LEN` dio 80.

`LEN(S)` da el número de caracteres de `S`, como un `INT`. En una ejecución, `LEN('FAN-1')` fue 5 y `LEN('')` fue 0.

Un literal más largo que la variable en la que entra se rechaza al compilar el programa. `Tag := 'FAN-12';` con `Tag : STRING[5]` se rechazó con "String literal of 6 characters does not fit 'Tag' (STRING[5] holds 5)".

## Unir textos

`CONCAT(A, B)` da `A` seguido de `B`: `CONCAT('FAN-', '1')` es `'FAN-1'`. Toma dos textos. Para unir tres, ponga un `CONCAT` dentro del otro: `CONCAT(CONCAT(A, B), C)` dio `'ABC'` en una ejecución.

## Un texto que no cabe

Una variable conserva solo los caracteres que puede guardar. Cuando `CONCAT` da un texto más largo, se conservan los primeros caracteres y el resto se corta. La compilación no dice nada, y el programa no avisa. ZPLC ejecutó `Tag := CONCAT('FAN-', '12');` con `Tag : STRING[5]`: `LEN(Tag)` fue 5 y `Tag` guardó `'FAN-1'`.

## Un texto a través de un bloque de función

El pin de un bloque de función también puede ser un `STRING`. En una ejecución, un bloque con la salida `Name : STRING` dio al programa el texto `'COMPRESSOR'`, y una entrada de bloque que recibió ese texto lo conservó entero: su `LEN` fue 10. Una variable `Line : STRING[8]` que tomó el mismo texto guardó `'COMPRESS'`, y lo mismo una entrada `Line : STRING[8]` de un bloque que lo recibió: un pin tiene un tamaño como una variable, y el final del texto se corta de la misma manera.

## Comparar textos

Dos textos son iguales con `=` cuando tienen los mismos caracteres en el mismo orden, y distintos con `<>`. Las mayúsculas cuentan: en una ejecución, `'a' = 'A'` fue FALSE y `'FAN-1' <> 'FAN-7'` fue TRUE.

No ordene textos con `<`, `>`, `<=` ni `>=`: no están definidos sobre textos, y la compilación se detiene con "The operator < is not defined on STRING values: compare their order with STRCMP, which gives -1, 0 or 1, as in STRCMP(a, b) < 0". Para ordenar dos textos use `STRCMP(A, B)`, que dio -1 para `'A'` y `'B'`, 1 para `'B'` y `'A'`, y 0 para dos textos iguales.

## Un número no es un texto

ZPLC no tiene una función que convierta un número en texto. `Tag := N;` con `N : INT` se rechaza con "Cannot assign N to 'Tag' of type STRING[5]: it is not a string", e `INT_TO_STRING(42)` con "There is no function 'INT_TO_STRING'", seguido de los nombres más cercanos que sí existen.

`CONCAT` tampoco convierte un número en texto. Con `N : INT`, `CONCAT('FAN-', N)` se rechaza con "CONCAT argument 2 ('N') is an INT, not a STRING (parameter S2)". `CONCAT('A', 'B', 'C')` también se rechaza: `CONCAT` toma dos textos, y tres se unen con dos llamadas, `CONCAT(CONCAT('A', 'B'), 'C')`. Dé a `CONCAT` dos textos y nada más.

Una manera de obtener el texto de un dígito es buscarlo en los diez dígitos escritos como un texto. `MID(S, POS, N)` da `N` caracteres de `S` desde la posición `POS`, y el primer carácter está en la posición 1. En ZPLC la posición va antes que el número de caracteres, al revés que en IEC 61131-3. `MID('HELLO', 2, 3)` es `'ELL'`. Así, `MID('0123456789', D + 1, 1)` es el carácter del dígito `D`: para 7 es el de la posición 8, `'7'`. Da un carácter, para un dígito de 0 a 9.

## Ejemplo resuelto

Una planta de refrigeración tiene ventiladores numerados del 1 al 9, y una etiqueta para cada uno. Un interruptor, `Second`, elige entre el ventilador 1 y el 7. La etiqueta es `FAN-` seguido del dígito, y debe tener 5 caracteres. `Label` guarda hasta 6.

```st
PROGRAM FanTag
VAR_INPUT Second AT %I0.0 : BOOL; END_VAR
VAR_OUTPUT IsFan1 AT %QX0.0 : BOOL; IsFan7 AT %QX0.1 : BOOL; Len5 AT %QX0.2 : BOOL; END_VAR
VAR Unit : INT; Label : STRING[6]; END_VAR
IF Second THEN
    Unit := 7;
ELSE
    Unit := 1;
END_IF;
Label := CONCAT('FAN-', MID('0123456789', Unit + 1, 1));
IsFan1 := Label = 'FAN-1';
IsFan7 := Label = 'FAN-7';
Len5 := LEN(Label) = 5;
END_PROGRAM
```

ZPLC ejecutó este programa contra un escenario: `Second` estaba en OFF al principio, en ON de {{t:200}} ms a {{t:400}} ms, y en OFF otra vez después. `IsFan1` estaba en ON al principio, porque `Label` guardaba `'FAN-1'`. Cuando `Second` pasó a ON, `IsFan1` pasó a OFF e `IsFan7` pasó a ON en el mismo ciclo de escaneo. Cuando `Second` volvió a OFF, se intercambiaron de nuevo. `Len5` se mantuvo en ON durante toda la ejecución, porque las dos etiquetas tienen 5 caracteres.

```timing
span: 600
signals:
  - { name: Second, edges: [200, 400] }
  - { name: IsFan7, edges: [200, 400] }
caption: La etiqueta sigue al interruptor y se arma de nuevo en cada ciclo de escaneo
```

La etiqueta se arma de nuevo en cada ciclo de escaneo, porque la instrucción se ejecuta en cada ciclo. Por eso el texto cambió a los {{t:200}} ms sin ninguna otra instrucción.

## Errores comunes

- Esperar un error cuando un texto no cabe. No hay ninguno: el final del texto se corta y el programa sigue.
- Dar un número a `CONCAT`. No agrega los dígitos del número: la compilación se detiene.
- Dar tres textos a `CONCAT`. La compilación se detiene: únalos con dos llamadas, `CONCAT(CONCAT(A, B), C)`.
- Ordenar textos con `<`, `>`, `<=` o `>=`. Use `STRCMP`, y use `=` y `<>` para preguntar si dos textos son iguales.
- Olvidar que las posiciones empiezan en 1. Una búsqueda una posición antes da el dígito anterior, sin ningún error. `MID('0123456789', 0, 1)` dio `'0'`, igual que la posición 1.
- Buscar una posición más allá del final del texto. `MID('0123456789', 11, 1)` dio un texto vacío, con `LEN` 0, y ningún error.

## Compruebe lo aprendido

```quiz
question: "Una variable se declara Tag : STRING[5] y el programa ejecuta Tag := CONCAT('FAN-', '12');. ¿Qué guarda Tag?"
options:
  - { text: "'FAN-1'", correct: true, feedback: "Sí. La variable conserva sus primeros 5 caracteres y el resto se corta. En la ejecución, LEN(Tag) fue 5." }
  - { text: "'FAN-12', porque ZPLC alarga la variable", feedback: "Una variable conserva su tamaño declarado. La ejecución mostró LEN(Tag) = 5." }
  - { text: "Nada: ZPLC se niega a compilar el programa", feedback: "Compila. Un literal más largo que la variable se rechaza, pero aquí el texto largo se forma cuando el programa se ejecuta." }
```

```quiz
question: "N es un INT que guarda 7. ¿Tag := CONCAT('FAN-', N); pone FAN-7 en Tag?"
options:
  - { text: "No. CONCAT une dos textos, y N es un número", correct: true, feedback: "Correcto. CONCAT no convierte un número en sus dígitos: la compilación se detiene, porque N no es un texto." }
  - { text: "Sí. CONCAT convierte el número en sus dígitos", feedback: "CONCAT no convierte un número. ZPLC no tiene una función para eso." }
  - { text: "Sí, porque 7 tiene un solo dígito", feedback: "La cantidad de dígitos no importa: el dígito tiene que ser un texto, como el carácter que MID toma de '0123456789'." }
```

```quiz
question: "¿Cómo se pregunta si dos textos son iguales?"
options:
  - { text: "Con = (o <> para distintos). Las mayúsculas cuentan.", correct: true, feedback: "Sí. En la ejecución, 'a' = 'A' fue FALSE." }
  - { text: "Con < y >, que además dicen cuál va primero", feedback: "No están definidos sobre textos: la compilación se detiene con ellos. STRCMP ordena textos." }
  - { text: "Con LEN: dos textos son iguales cuando sus longitudes son iguales", feedback: "'FAN-1' y 'FAN-7' tienen la misma longitud y son textos distintos." }
```

## Lo que hará en la práctica

La línea de un panel guarda 8 caracteres. Seis interruptores eligen seis alarmas, y uno más, `Standby`, la misma alarma de una segunda máquina. El proyecto inicial trae dos bloques de función: un banco de pruebas, que da el nombre y el número de la máquina de la alarma, y una comprobación del panel, cuya salida dice si la línea es correcta. Los dos están en `src/Bench.st`, el banco de pruebas de la lección, que usted no edita. El programa declara la línea, las dos lámparas `Fits` y `LineOk` y una instancia de cada bloque, y no tiene ninguna instrucción. Usted escribirá el programa: las llamadas a los dos bloques, el texto de cada alarma en la línea, `Fits`, que dice si el texto completo cabe en ella, y `LineOk`, que muestra la salida de la comprobación del panel. Después pulsará {{ui:learn.check}}. El escenario lee solo las dos lámparas, `Fits` y `LineOk`: la comprobación del panel del banco de pruebas compara la línea con el texto de la alarma. La alarma cambia nueve veces en {{t:1000}} ms.
