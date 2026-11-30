## Cuentas que van en los dos sentidos

Algunas cuentas solo suben: los golpes de una prensa desde su último engrase. Otras bajan: los snacks que quedan en una máquina expendedora, las etiquetas que quedan en un rollo. Y algunas van en los dos sentidos: los autos de un estacionamiento, las cajas de un estante que se llena y se vacía. Lo aprendido sobre contar un suceso cada vez, con el flanco ascendente, sigue valiendo. Lo que cambia es el sentido, y lo que hace la máquina cuando la cuenta llega a sus extremos.

Todo contador guarda un número, el **valor actual**, que se escribe `CV`. Cada uno tiene también un **valor preestablecido**, que se escribe `PV`, que marca su otro extremo, y una o dos salidas que dicen cuándo la cuenta ha llegado a un extremo.

## Contar hacia abajo: el CTD

El **CTD**, el contador descendente, es un bloque de función como el CTU de la lección de contadores de pulsos. El ejemplo resuelto de esa lección ya usó un CTD; esta página vuelve sobre él y muestra qué pasa por debajo de cero. Se declara una instancia, se llama una vez en cada ciclo de escaneo y se leen sus salidas después de la llamada. Tiene tres entradas y dos salidas.

- **CD**, contar hacia abajo, un BOOL. Cada flanco ascendente de CD resta uno a CV.
- **LD**, carga, un BOOL. Mientras LD está en TRUE, CV vale PV.
- **PV**, el valor preestablecido, un INT: el número que toma CV cuando se carga.
- **Q**, un BOOL, en TRUE mientras CV está en cero o por debajo.
- **CV**, un INT: la cuenta ahora.

Un CTD que nunca se ha cargado empieza con CV en cero, así que su Q está en TRUE desde el primer ciclo de escaneo: dice "vacío" hasta que algo lo carga.

## Ejemplo resuelto

Una máquina expendedora guarda cuatro snacks. Un sensor de la bandeja, `Dropped`, está en TRUE mientras cae un snack. Cuando el operario repone la máquina gira un interruptor de llave, `Refill`. La lámpara `SoldOut` está en ON cuando no queda ningún snack.

```st
PROGRAM SnackMachine
VAR_INPUT Dropped AT %I0.0 : BOOL; Refill AT %I0.1 : BOOL; END_VAR
VAR_OUTPUT SoldOut AT %QX0.0 : BOOL; END_VAR
VAR
    Stock : CTD;
END_VAR
Stock(CD := Dropped, LD := Refill, PV := 4);
SoldOut := Stock.Q;
END_PROGRAM
```

ZPLC ejecutó este programa con un escenario de cinco señales en la bandeja y dos reposiciones. `SoldOut` estuvo en ON desde el primer ciclo de escaneo, porque nada había cargado todavía el contador. La primera reposición, a los {{t:100}} ms, cargó cuatro y `SoldOut` pasó a OFF de inmediato. Las ventas de los {{t:400}}, {{t:800}} y {{t:1200}} ms llevaron la cuenta a tres, dos y uno. La tercera señal del sensor duró {{t:300}} ms y contó una sola vez. La cuarta venta, a los {{t:1700}} ms, llevó CV a cero y `SoldOut` pasó a ON.

Después el escenario envió una quinta señal, a los {{t:2100}} ms, como si una mano hubiera pasado por la bandeja. CV pasó a menos uno y `SoldOut` siguió en ON: el contador no se detiene en cero, y `Q` está en TRUE mientras CV está en cero o por debajo. La segunda reposición, a los {{t:2500}} ms, cargó cuatro otra vez y `SoldOut` pasó a OFF.

```timing
span: 2800
signals:
  - { name: Refill, edges: [100, 200, 2500, 2600] }
  - { name: Dropped, edges: [400, 500, 800, 900, 1200, 1500, 1700, 1800, 2100, 2200] }
  - { name: SoldOut, edges: [0, 100, 1700, 2500] }
marks:
  - { from: 100, to: 1700, label: 'CV 4 → 0' }
  - { from: 2100, to: 2500, label: 'CV -1' }
caption: Una reposición carga cuatro, cuatro ventas llevan la cuenta a cero y una quinta señal la lleva por debajo de cero
```

## Contar en los dos sentidos: el CTUD

El **CTUD**, el contador ascendente y descendente, es un CTU y un CTD en un solo bloque, con un único CV y un único PV. Tiene cinco entradas y tres salidas.

- **CU**, contar hacia arriba, un BOOL. Cada flanco ascendente de CU suma uno a CV.
- **CD**, contar hacia abajo, un BOOL. Cada flanco ascendente de CD resta uno.
- **R**, puesta a cero, un BOOL. Mientras R está en TRUE, CV vale cero.
- **LD**, carga, un BOOL. Mientras LD está en TRUE, CV vale PV.
- **PV**, el valor preestablecido, un INT: el tope de la cuenta.
- **QU**, un BOOL, en TRUE mientras CV está en PV o por encima.
- **QD**, un BOOL, en TRUE mientras CV está en cero o por debajo.
- **CV**, un INT: la cuenta ahora.

Una llamada se escribe `Level(CU := Up, CD := Down, R := ToZero, LD := ToTop, PV := 8);` y va en el programa en cada ciclo de escaneo. ZPLC ejecutó un CTUD con PV en tres y esto fue lo que hicieron sus salidas:

| Qué llegó                 | CV  | QU  | QD  |
| ------------------------- | --- | --- | --- |
| Todavía nada              | 0   | OFF | ON  |
| Dos flancos en CU         | 2   | OFF | OFF |
| Tres flancos en CU        | 3   | ON  | OFF |
| Cinco flancos en CU       | 5   | ON  | OFF |
| Después dos flancos en CD | 3   | ON  | OFF |
| Después uno más           | 2   | OFF | OFF |
| Después dos más           | 0   | OFF | ON  |
| Después dos más           | -2  | OFF | ON  |

La cuenta pasó de PV, hasta cinco, y bajó de cero, hasta menos dos. `QU` y `QD` siguen a la cuenta: ninguna de las dos la detiene.

Qué más mostraron las ejecuciones:

- Un flanco ascendente de CU y un flanco ascendente de CD en el mismo ciclo de escaneo se anulan: CV siguió en dos.
- Mientras R estuvo en TRUE, CV valió cero y los flancos que llegaron a CU no se contaron. Una señal que ya estaba en TRUE cuando R cayó tampoco se contó: la entrada tiene que caer y volver a subir. Lo mismo valió para LD y CD.
- Con R y LD en TRUE a la vez, CV valió cero: ganó R.
- Una llamada que se omite no ve nada. Una señal que subió y cayó durante los ciclos de escaneo sin llamada se perdió, y un R pulsado en esos ciclos no hizo nada: QU siguió en ON.

## Errores comunes

- Leer `Q` de un CTD como "hay existencias". Está en TRUE cuando CV está en cero o por debajo, que es también el estado antes de la primera carga.
- Olvidar cargar un CTD. Empieza en cero, así que dice "vacío" hasta que LD carga PV.
- Esperar que la cuenta se detenga en cero o en PV. En las ejecuciones llegó a menos dos y a cinco con PV en tres.
- Esperar que gane CU o CD cuando suben en el mismo ciclo de escaneo. Se anulan.
- Llamar al contador solo cuando pasa algo, dentro de un IF. Una señal que llega y se va mientras no se llama al contador se pierde, y una puesta a cero no se ve.
- Mantener LD o R y esperar que el contador cuente. Mientras una de las dos está en TRUE ignora los flancos.

## Compruébelo usted

```quiz
question: Un CTD con PV en cuatro se ha cargado, y después llegan cinco flancos ascendentes a CD. ¿Cuánto valen Q y CV?
options:
  - { text: 'Q está en TRUE y CV vale -1', correct: true, feedback: 'Sí. En la ejecución de la máquina expendedora la cuarta venta llevó CV a cero y la quinta lo llevó a menos uno, con SoldOut todavía en ON.' }
  - { text: 'Q está en TRUE y CV vale 0', feedback: 'Un CTD no se detiene en cero. El quinto flanco restó uno más.' }
  - { text: 'Q está en FALSE y CV vale 4', feedback: 'CV llega a cuatro solo cuando se carga el contador. Los flancos lo bajan a partir de ahí.' }
```

```quiz
question: Un CTUD tiene CV = 2. En un ciclo de escaneo suben CU y CD a la vez. ¿Cuánto vale CV después de ese ciclo?
options:
  - { text: '2', correct: true, feedback: 'Correcto. En la ejecución los dos flancos se anularon y CV siguió en dos.' }
  - { text: '3', feedback: 'El flanco de CD también cuenta, así que se suma uno y se resta uno.' }
  - { text: '1', feedback: 'El flanco de CU también cuenta, así que se resta uno y se suma uno.' }
```

```quiz
question: Un CTD nunca se ha cargado y su entrada CD no ha cambiado. ¿Cuánto vale su Q?
options:
  - { text: 'TRUE', correct: true, feedback: 'Sí. CV empieza en cero, y Q está en TRUE mientras CV está en cero o por debajo. En la ejecución de la máquina expendedora SoldOut estuvo en ON antes de la primera reposición.' }
  - { text: 'FALSE', feedback: 'Q está en FALSE solo mientras CV está por encima de cero, y nada ha cargado todavía un valor.' }
  - { text: 'Depende de PV', feedback: 'PV se usa solo cuando se carga el contador. Hasta entonces CV vale cero.' }
```

## Qué hará en la práctica

Un estacionamiento tiene tres plazas, un sensor en la entrada, un sensor en la salida y un pulsador Clear que el encargado pulsa a la hora del cierre. El proyecto inicial no tiene ningún contador y no escribe nada. Usted hará que las lámparas Full y Empty muestren lo que hay dentro, decidirá qué pueden y qué no pueden cambiar las señales de los sensores, y después pulsará {{ui:learn.check}}. El escenario dura {{t:2900}} ms: da señales en la entrada y en la salida, y pulsa Clear una vez.
