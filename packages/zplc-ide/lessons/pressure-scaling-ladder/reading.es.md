## Un programa entero a partir de un número

En la lección de escalado analógico faltaba un peldaño y usted lo agregó. Esta vez la página del programa está vacía salvo por sus variables: usted decide cada peldaño. La máquina es un tanque de aire. Un compresor lo llena, las herramientas de un taller consumen el aire y un transmisor de presión dice cuán lleno está. El programa tiene dos tareas: convertir las cuentas del transmisor en bar y usar ese número para arrancar y detener el compresor.

## Un cero que no es cero

Muchos transmisores envían una corriente de **4 mA a 20 mA**. El valor más bajo de la medición es 4 mA, no 0 mA, y esos 4 mA se llaman **cero vivo**. Un transmisor sano nunca envía menos de unos 4 mA, así que una corriente cercana a 0 mA indica un cable cortado o un transmisor sin alimentación, y el programa puede distinguir eso de un tanque vacío.

La tarjeta de entradas analógicas convierte la corriente en cuentas. En la tarjeta de la práctica, 0 mA se lee como 0 cuentas y 20 mA como 4000 cuentas, así que 4 mA se lee como 800 cuentas. La medición usa solo las cuentas de 800 a 4000. Su **rango**, la distancia entre la más baja y la más alta, es de 3200 cuentas, no de 4000.

## Escalado con desplazamiento

El escalado de la lección de escalado analógico empezaba en 0 cuentas. Con un cero vivo, el programa primero resta el cero y después escala lo que queda:

`valor = (cuentas - cuentas del cero) * rango del valor / rango de las cuentas + valor más bajo`

Cada operación es una caja propia: `SUB` para el cero, `MUL` para el rango del valor, `DIV` para el rango de las cuentas, y una `ADD` o una `SUB` cuando el valor más bajo de la medición no es cero. Las dos reglas de la aritmética de números enteros siguen valiendo: multiplique antes de dividir, porque una división descarta la parte menor que su divisor, y elija un `DINT` para el producto cuando puede pasar de 32767.

## Ejemplo resuelto

Un congelador tiene un transmisor de temperatura que envía 4 mA a -30,0 °C y 20 mA a +20,0 °C, en la misma tarjeta: de 800 a 4000 cuentas. El programa trabaja en décimas de grado, así que el rango del valor es de 500 décimas y su valor más bajo es -300 décimas. Una lámpara, `Warm`, debe encenderse a -18,0 °C y por encima.

```ld-figure
src: reading/freezer.ld.json
rung: 3
caption: De cuentas a décimas de grado, en cuatro cajas, el cero, los dos rangos y el valor más bajo
```

Calcule a mano 1312 cuentas. `Offset` es 1312 - 800 = 512. `Product` es 512 * 500 = 256 000, que ya no cabe en un `INT`. `Tenths` es 256 000 / 3200 = 80, y `Temp` es 80 - 300 = -220, es decir, -22,0 °C. A plena escala el producto es 3200 * 500 = 1 600 000, así que `Product` es un `DINT`.

En el bloque Pruébelo de abajo, dos pulsadores reemplazan al transmisor: cada pulsación de `Warmer` suma 64 cuentas, que son 1,0 °C, y cada pulsación de `Colder` resta 64 cuentas. El congelador empieza en 1312 cuentas. Pulse `Warmer` cuatro veces mientras mira la lámpara y después pulse `Colder` una vez.

```ld-try
src: reading/freezer.ld.json
inputs:
  - { name: Warmer, kind: push }
  - { name: Colder, kind: push }
outputs: [Warm]
caption: Cuatro pulsaciones de Warmer llevan el congelador de -22,0 °C a -18,0 °C
```

Después de cuatro pulsaciones las cuentas son 1568: 768 * 500 = 384 000, dividido por 3200 da 120, y 120 - 300 es -180, así que `Warm` se enciende. Una pulsación de `Colder` lleva las cuentas a 1504 y la temperatura a -19,0 °C, y la lámpara se apaga.

## Dos límites para una máquina

La lámpara del congelador tiene un solo límite, y eso es correcto para una lámpara: dice de qué lado del límite está la temperatura. Un motor es distinto. Un compresor que arranca por debajo de 7,0 bar y se detiene a 7,0 bar funciona un ciclo de escaneo, sube la presión por encima del límite, se detiene, deja que baje otra vez por debajo y vuelve a arrancar: arrancaría y se detendría muchas veces por segundo. Cada arranque desgasta el motor y su contactor.

Por eso una máquina que llena o calienta tiene **dos límites**: arranca en el inferior y se detiene en el superior, y entre ellos sigue haciendo lo que estaba haciendo. Una estufa ajustada para arrancar a 19 °C y detenerse a 21 °C calienta de 19 °C hasta 21 °C y después descansa mientras la habitación se enfría otra vez hasta 19 °C. La distancia entre los dos límites es cuánto funciona y cuánto descansa la máquina. El programa tiene que recordar, entre los dos límites, si la máquina está llenando o descansando, porque la presión sola no lo dice.

## Errores comunes

- Olvidar el cero vivo. Sin la `SUB`, 800 cuentas se leen como 2,5 bar en lugar de 0,0 bar, y cada límite se alcanza demasiado pronto.
- Dividir por la escala completa de la tarjeta, 4000 cuentas, en lugar del rango de la medición, 3200 cuentas.
- Dividir antes de multiplicar, lo que da 0 para cada cuenta por debajo del tope de la escala.
- Comparar un valor en décimas de bar con un límite escrito en bar, como 6 en lugar de 60.
- Arrancar y detener un motor en un solo límite. Arranca y se detiene en casi cada ciclo de escaneo.

> [!WARNING]
> Los límites de un compresor en el programa lo hacen trabajar bien. Lo que impide que un tanque reviente es una válvula de seguridad y un presostato cableados fuera del PLC, y eso nunca depende del programa.

## Compruébelo usted

```quiz
question: Un transmisor de 4 a 20 mA lee 800 cuentas a 4 mA y 4000 cuentas a 20 mA, para 0 a 100 por ciento. ¿Qué indica una lectura de 2400 cuentas?
options:
  - { text: '50 por ciento', correct: true, feedback: 'Correcto. 2400 - 800 es 1600, la mitad del rango de 3200 cuentas.' }
  - { text: '60 por ciento', feedback: 'Eso es 2400 de 4000: olvida el cero vivo de 800 cuentas.' }
  - { text: '75 por ciento', feedback: 'Las cuentas empiezan en 800, no en 0, y el rango es de 3200 cuentas.' }
```

```quiz
question: Una bomba debe mantener un tanque entre dos niveles. ¿Qué es lo correcto?
options:
  - { text: 'Arrancarla en el nivel inferior y detenerla en el nivel superior, y entre ellos dejarla como está', correct: true, feedback: 'Correcto. Entre los dos límites la bomba sigue haciendo lo que hacía, así que funciona y descansa en tramos largos.' }
  - { text: 'Hacerla funcionar mientras el nivel está por debajo de la mitad entre los dos niveles', feedback: 'Eso es un solo límite: la bomba arranca y se detiene alrededor de él en casi cada ciclo de escaneo.' }
  - { text: 'Detenerla en el nivel inferior y arrancarla en el nivel superior', feedback: 'Eso es al revés: la bomba se detendría cuando el tanque más la necesita.' }
```

```quiz
question: En el congelador, Product es Offset por 500. ¿Por qué es un DINT?
options:
  - { text: 'A plena escala vale 1 600 000, muy por encima de los 32767 que guarda un INT', correct: true, feedback: 'Correcto. Un INT daría la vuelta sin ningún error y la temperatura sería incorrecta.' }
  - { text: 'Porque la temperatura puede ser negativa', feedback: 'Un INT también guarda números negativos. El problema es el tamaño del producto.' }
  - { text: 'Porque DIV necesita un DINT', feedback: 'DIV también funciona con un INT. El producto tiene que caber en su variable.' }
```

## Qué hará en la práctica

Un tanque de aire, un compresor y un transmisor de 4 a 20 mA para 0,0 a 10,0 bar. El proyecto inicial tiene sus variables y ningún peldaño. Usted dibujará dos peldaños que reemplazan al tanque, el peldaño que convierte las cuentas en décimas de bar y los peldaños que hacen funcionar el compresor entre 6,0 y 8,0 bar mientras `Run` está en ON y encienden `LowAir` por debajo de 3,5 bar. Después pulse {{ui:learn.check}}. El escenario dura {{t:2800}} ms: pone `Run` en ON y más tarde en OFF.
