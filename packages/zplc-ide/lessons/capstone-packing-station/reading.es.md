## De una descripción a un programa

Una máquina real no llega como un programa. Llega como unos párrafos: qué hace la máquina, qué la detiene, qué puede pulsar una persona. Esa es la **descripción funcional**. Su trabajo es convertirla en un programa que pueda probar, y poder decir de qué frase de la descripción viene cada instrucción.

Esta lección no agrega ninguna instrucción nueva. Le da un método para usar las que ya conoce, en cuatro pasos.

1. **Haga la lista de las señales.** Subraye todo lo que la descripción dice que se puede detectar o pulsar (las entradas) y todo lo que dice que el programa conmuta (las salidas). Escríbalo en una tabla con su significado. Una señal que la descripción menciona y la tabla no tiene es un requisito que está por pasar por alto.
2. **Escriba una frase por cada comportamiento.** Dé a cada frase una causa y un efecto, con las palabras de la descripción: "Start enciende Fan". Cada frase se convierte en una instrucción o en unas pocas, y usted puede volver a ella.
3. **Haga la lista de las pruebas y escriba las de "no debe".** Lo que debe ocurrir es la mitad fácil. Anote también lo que nunca debe ocurrir: una cinta que arranca sola, una lámpara que sigue encendida, una falla que se borra demasiado pronto. Una descripción rara vez lo dice en voz alta, y un escenario que lo comprueba es lo que distingue a un programa que solo hace lo que se pide de uno correcto.
4. **Construya una frase a la vez.** Escriba las instrucciones de una frase, pulse {{ui:learn.check}}, lea la primera aserción fallida y pase a la siguiente. Si cambia cinco cosas a la vez, no puede decir cuál arregló una comprobación o la rompió.

## Ejemplo resuelto

Una cabina de pintura tiene un ventilador extractor y una pistola de pulverizado. Esta es su descripción.

- Start enciende el ventilador, y este sigue encendido al soltar Start. Stop lo apaga.
- Una puerta abierta apaga el ventilador. Cerrar la puerta no lo vuelve a encender: el ventilador necesita un nuevo Start, y un Start pulsado y soltado con la puerta abierta no hace nada.
- La pistola pulveriza mientras se acciona el gatillo, pero solo mientras el ventilador está encendido.

El paso 1 da la tabla de señales.

| Nombre   | Tipo    | Significado                                  |
| -------- | ------- | -------------------------------------------- |
| Start    | Entrada | TRUE mientras se pulsa el pulsador de inicio |
| Stop     | Entrada | TRUE mientras se pulsa el pulsador de paro   |
| DoorOpen | Entrada | TRUE mientras la puerta está abierta         |
| Trigger  | Entrada | TRUE mientras se acciona el gatillo          |
| Fan      | Salida  | El ventilador extractor                      |
| Gun      | Salida  | La válvula de la pistola                     |

El paso 2 da tres frases: Start enciende el ventilador y lo mantiene; Stop o una puerta abierta lo apagan, y la puerta gana sobre un Start que llega con ella; la pistola sigue al gatillo mientras el ventilador está encendido. El paso 3 da las pruebas. Lo que debe ocurrir: el ventilador funciona después de Start, y la pistola pulveriza mientras se acciona el gatillo y el ventilador está encendido. Lo que no debe ocurrir: el ventilador vuelve a encenderse solo al cerrar la puerta, el ventilador arranca con la puerta abierta, y la pistola pulveriza con el ventilador apagado.

El paso 4 es el programa, una frase a la vez. El ventilador es una memoria que Start enciende y que Stop o una puerta abierta apagan. Es un bloque RS, el biestable de la lección sobre set y reset en el que gana el reset, de modo que un Start que llega y termina con la puerta abierta no hace nada. Su entrada de set lee el flanco ascendente de Start, no su nivel: un dedo que sigue en el pulsador mientras la puerta se abre y se cierra no lo ha pulsado otra vez.

```st
PROGRAM Booth
VAR_INPUT
  Start AT %I0.0 : BOOL; Stop AT %I0.1 : BOOL; DoorOpen AT %I0.2 : BOOL; Trigger AT %I0.3 : BOOL;
END_VAR
VAR_OUTPUT Fan AT %Q0.0 : BOOL; Gun AT %Q0.1 : BOOL; END_VAR
VAR
  StartPress : R_TRIG;
  Run : RS;
END_VAR
StartPress(CLK := Start);
Run(S := StartPress.Q, R1 := Stop OR DoorOpen);
Fan := Run.Q1;
Gun := Trigger AND Fan;
END_PROGRAM
```

Un primer borrador de la última línea, `Gun := Trigger;`, pasa las pruebas de lo que debe ocurrir y falla una de las que no deben ocurrir: a los {{t:190}} ms se acciona el gatillo con el ventilador apagado, y la aserción espera Gun en OFF y la encuentra en ON. Esa aserción fallida señala la tercera frase, que es la que hay que releer.

ZPLC ejecutó el programa terminado con un escenario de {{t:640}} ms. Start a los {{t:20}} ms encendió Fan, y siguió en ON después de que Start cayó a los {{t:30}} ms. El gatillo de {{t:60}} a {{t:100}} ms dio a Gun el mismo tiempo en ON. Stop a los {{t:140}} ms apagó Fan, y el gatillo a los {{t:170}} ms no hizo nada a Gun. Un nuevo Start a los {{t:230}} ms encendió Fan otra vez. La puerta se abrió a los {{t:270}} ms y Fan pasó a OFF en ese ciclo de escaneo. La puerta se cerró a los {{t:350}} ms y Fan siguió en OFF hasta el Start de los {{t:390}} ms. Desde los {{t:500}} ms la puerta estuvo abierta otra vez, y un Start a los {{t:520}} ms no cambió nada.

```timing
span: 640
signals:
  - { name: Start, edges: [20, 30, 230, 240, 390, 400, 520, 530] }
  - { name: Stop, edges: [140, 150] }
  - { name: DoorOpen, edges: [270, 350, 500, 560] }
  - { name: Trigger, edges: [60, 100, 170, 200, 300, 330, 430, 470] }
  - { name: Fan, edges: [20, 140, 230, 270, 390, 500] }
  - { name: Gun, edges: [60, 100, 430, 470] }
caption: "Fan sigue a Start, Stop y la puerta; Gun sigue a Trigger solo mientras Fan está en ON"
```

## Errores comunes

- Escribir instrucciones antes de la tabla y de las frases. Se pierde el vínculo entre una instrucción y una frase, y una aserción fallida no dice qué frase hay que releer.
- Escribir solo las pruebas de lo que debe ocurrir. Una pistola que copia el gatillo las pasa todas.
- Cambiar una instrucción hasta que la aserción pase, sin releer la frase. La frase es la especificación, y la aserción es una prueba de ella.
- Construir todo el programa y pulsar {{ui:learn.check}} una sola vez. Entonces todas las comprobaciones fallidas llegan juntas, y cada una oculta a la siguiente.
- Darle a un resultado aprobado más valor del que tiene. Un escenario aprobado muestra que la lógica hizo lo que dice la descripción en esa ejecución. No dice nada sobre el cableado, sobre un sensor real ni sobre la seguridad.

## Compruébelo usted

```quiz
question: '¿Qué debe hacer el ventilador cuando la puerta de la cabina se abre con el ventilador en marcha y luego se cierra?'
options:
  - { text: 'Seguir apagado hasta un nuevo Start', correct: true, feedback: 'Sí. En la ejecución la puerta se cerró a los 350 ms y Fan siguió en OFF hasta el Start de los 390 ms.' }
  - { text: 'Volver a encenderse, porque Start se pulsó antes', feedback: 'Eso es un ventilador que arranca solo, y la descripción lo prohíbe. Hay que pulsar Start otra vez.' }
```

```quiz
question: '¿Cuál de estas pruebas pertenece a lo que NO debe ocurrir?'
options:
  - { text: 'La pistola no pulveriza con el ventilador apagado', correct: true, feedback: 'Comprueba que el programa no hace algo que la descripción excluye. Una pistola que copia el gatillo la falla.' }
  - { text: 'El ventilador funciona después de Start', feedback: 'Eso es lo que debe ocurrir.' }
  - { text: 'La pistola pulveriza mientras se acciona el gatillo y el ventilador está encendido', feedback: 'Eso también es lo que debe ocurrir.' }
```

## Qué hará en la práctica

Una estación de empaque tiene una cinta, un sensor de piezas y cinco entradas: Start, Stop, EStop, Part y Reset. El proyecto inicial mantiene la cinta encendida después de Start y deja que Stop la apague, y nada más. El objetivo es la descripción: cinco requisitos. Aplique los cuatro pasos. Haga la tabla de las cinco entradas y las tres salidas, escriba una frase por cada requisito, anote las pruebas de lo que no debe ocurrir, y luego construya un requisito a la vez, pulsando {{ui:learn.check}} después de cada uno. El escenario dura {{t:740}} ms.
