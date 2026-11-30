## Cuentas que van en los dos sentidos

Algunas cuentas solo suben: las carreras de una prensa desde su última lubricación. Otras bajan: los snacks que quedan en una máquina expendedora, las etiquetas que quedan en un rollo. Y algunas van en los dos sentidos: los autos de un estacionamiento, las cajas de un estante que se llena y se vacía. La lección de contar un evento cada vez, con el flanco ascendente, sigue valiendo. Lo que cambia es el sentido, y lo que hace la máquina cuando la cuenta llega a sus extremos.

Todo contador guarda un número, el **valor actual**, que se escribe `CV`. Cada uno tiene también un **valor preestablecido**, que se escribe `PV`, que marca su otro extremo, y una o dos salidas que dicen cuándo la cuenta ha llegado a un extremo. En un peldaño un contador es un bloque, como el CTU de la lección del contador de pulsos: usted lo coloca, lo asocia a una instancia, alimenta una entrada con los contactos que lo preceden y fija los demás pines. Si leyó la lección de CTD y CTUD en ST, son los mismos bloques dibujados como peldaños.

## Contar hacia abajo: el CTD

El **CTD**, el contador descendente, tiene tres entradas y dos salidas. El bloque se llama en cada ciclo de escaneo y el peldaño siguiente lee su salida.

- **CD**, contar hacia abajo, un BOOL. Cada flanco ascendente de CD resta uno a CV.
- **LD**, carga, un BOOL. Mientras LD es TRUE, CV vale PV.
- **PV**, el valor preestablecido, un INT: el número que toma CV al cargarse.
- **Q**, un BOOL, TRUE mientras CV es cero o menos.
- **CV**, un INT: la cuenta actual.

Un CTD que nunca se cargó empieza con CV en cero, así que su Q es TRUE desde el primer ciclo de escaneo: dice «vacío» hasta que algo lo carga.

## Ejemplo resuelto

Una máquina expendedora tiene cuatro snacks. Un sensor en la bandeja, `Dropped`, es TRUE mientras cae un snack. Cuando el operador la reabastece, gira un interruptor de llave, `Refill`. La lámpara `SoldOut` está en ON cuando no queda ningún snack. En el peldaño, el contacto de `Dropped` alimenta `CD` del bloque `Stock`, `LD` está conectado a `Refill`, `PV` es cuatro y la bobina `SoldOut` toma `Q`.

```ld-figure
src: reading/snack-machine.ld.json
caption: Dropped alimenta CD del bloque CTD Stock, Refill lo carga con cuatro y Q maneja SoldOut
```

Pruébelo en el laboratorio: gire `Refill`, pulse `Dropped` cuatro veces y luego una más.

```ld-try
src: reading/snack-machine.ld.json
inputs:
  - { name: Dropped, kind: push }
  - { name: Refill, kind: push }
outputs: [SoldOut]
timing: [Dropped, Refill, SoldOut]
caption: Una recarga carga cuatro; la cuarta venta enciende SoldOut
```

ZPLC ejecutó este programa con un escenario de cinco señales en la bandeja y dos recargas. `SoldOut` estuvo en ON desde el primer ciclo de escaneo, porque nada había cargado el contador todavía. La primera recarga, a los {{t:100}} ms, cargó cuatro y `SoldOut` pasó a OFF de inmediato. Las ventas de los {{t:400}}, {{t:800}} y {{t:1200}} ms llevaron la cuenta a tres, dos y uno. La tercera señal del sensor duró {{t:300}} ms y contó una sola vez. La cuarta venta, a los {{t:1700}} ms, llevó CV a cero y `SoldOut` pasó a ON.

Después el escenario envió una quinta señal, a los {{t:2100}} ms, como si una mano hubiera pasado por la bandeja. CV pasó a menos uno y `SoldOut` siguió en ON: el contador no se detiene en cero, y `Q` es TRUE mientras CV es cero o menos. La segunda recarga, a los {{t:2500}} ms, cargó cuatro otra vez y `SoldOut` pasó a OFF.

```timing
span: 2800
signals:
  - { name: Refill, edges: [100, 200, 2500, 2600] }
  - { name: Dropped, edges: [400, 500, 800, 900, 1200, 1500, 1700, 1800, 2100, 2200] }
  - { name: SoldOut, edges: [0, 100, 1700, 2500] }
marks:
  - { from: 100, to: 1700, label: 'CV 4 → 0' }
  - { from: 2100, to: 2500, label: 'CV -1' }
caption: Una recarga carga cuatro, cuatro ventas llevan la cuenta a cero y una quinta señal la lleva por debajo de cero
```

## Contar en los dos sentidos: el CTUD

El **CTUD**, el contador ascendente y descendente, es un CTU y un CTD en un solo bloque, con un único CV y un único PV. Tiene cinco entradas y tres salidas.

- **CU**, contar hacia arriba, un BOOL. Cada flanco ascendente de CU suma uno a CV.
- **CD**, contar hacia abajo, un BOOL. Cada flanco ascendente de CD resta uno.
- **R**, reinicio, un BOOL. Mientras R es TRUE, CV vale cero.
- **LD**, carga, un BOOL. Mientras LD es TRUE, CV vale PV.
- **PV**, el valor preestablecido, un INT: el tope de la cuenta.
- **QU**, un BOOL, TRUE mientras CV está en PV o por encima.
- **QD**, un BOOL, TRUE mientras CV es cero o menos.
- **CV**, un INT: la cuenta actual.

En un estante de cajas, el contacto de `BoxIn` alimenta `CU` del bloque `Level`, `CD` está conectado a `BoxOut`, `R` a `ClearShelf`, `LD` es FALSE y `PV` es tres. La salida `QU` se escribe en la lámpara `ShelfFull` y `QD` en `ShelfEmpty`.

```ld-figure
src: reading/shelf.ld.json
caption: BoxIn alimenta CU y BoxOut alimenta CD del bloque CTUD Level; QU enciende ShelfFull y QD enciende ShelfEmpty
```

ZPLC ejecutó este programa y esto es lo que hicieron la cuenta y sus salidas:

| Lo que llegó          | CV  | QU  | QD  |
| --------------------- | --- | --- | --- |
| Todavía nada          | 0   | OFF | ON  |
| Dos flancos en CU     | 2   | OFF | OFF |
| Tres flancos en CU    | 3   | ON  | OFF |
| Cinco flancos en CU   | 5   | ON  | OFF |
| Luego dos flancos CD  | 3   | ON  | OFF |
| Luego uno más         | 2   | OFF | OFF |
| Luego dos más         | 0   | OFF | ON  |
| Luego dos más         | -2  | OFF | ON  |

La cuenta pasó de PV, hasta cinco, y bajó de cero, hasta menos dos. `QU` y `QD` siguen a la cuenta: ninguna de las dos la detiene. Pruébelo en el laboratorio.

```ld-try
src: reading/shelf.ld.json
inputs:
  - { name: BoxIn, kind: push }
  - { name: BoxOut, kind: push }
  - { name: ClearShelf, kind: push }
outputs: [ShelfFull, ShelfEmpty]
timing: [BoxIn, BoxOut, ShelfFull, ShelfEmpty]
caption: 'Pulse BoxIn cuatro veces y BoxOut cinco veces: el contador no se detiene en ningún extremo'
```

Qué más mostraron las ejecuciones:

- Un flanco ascendente de CU y uno de CD en el mismo ciclo de escaneo se anulan: CV se quedó en dos.
- Mientras R fue TRUE, CV valió cero y los flancos que llegaron a CU no se contaron. Una señal que ya estaba en TRUE cuando R cayó tampoco se contó: la entrada tiene que caer y volver a subir.
- Un TRUE en LD puso CV en PV, tres. Con R y LD en TRUE a la vez, CV valió cero: ganó R.
- Un bloque en un peldaño se llama en cada ciclo de escaneo, llegue o no la corriente al peldaño, así que un reinicio o una carga se ven aunque los contactos anteriores al bloque estén abiertos.

## Errores comunes

- Leer `Q` de un CTD como «hay existencias». Es TRUE cuando CV es cero o menos, que es también el estado antes de la primera carga.
- Olvidar cargar un CTD. Empieza en cero, así que dice «vacío» hasta que LD carga PV.
- Esperar que la cuenta se detenga en cero o en PV. En las ejecuciones llegó a menos dos y a cinco con PV en tres.
- Esperar que CU o CD ganen cuando los dos suben en el mismo ciclo de escaneo. Se anulan.
- Mantener LD o R y esperar que el contador cuente. Mientras uno de ellos es TRUE, ignora los flancos.

## Compruébelo usted

```quiz
question: Un CTD con PV en cuatro se ha cargado y después llegan cinco flancos ascendentes a CD. ¿Cuánto valen Q y CV?
options:
  - { text: 'Q es TRUE y CV es -1', correct: true, feedback: 'Sí. En la ejecución de la máquina expendedora la cuarta venta llevó CV a cero y la quinta a menos uno, con SoldOut todavía en ON.' }
  - { text: 'Q es TRUE y CV es 0', feedback: 'Un CTD no se detiene en cero. El quinto flanco restó uno más.' }
  - { text: 'Q es FALSE y CV es 4', feedback: 'CV llega a cuatro solo cuando el contador se carga. Los flancos lo bajan desde ahí.' }
```

```quiz
question: Un CTUD tiene CV = 2. En un ciclo de escaneo suben CU y CD a la vez. ¿Cuánto vale CV después de ese ciclo?
options:
  - { text: '2', correct: true, feedback: 'Correcto. En la ejecución los dos flancos se anularon y CV se quedó en dos.' }
  - { text: '3', feedback: 'El flanco de CD también cuenta, así que se suma uno y se resta uno.' }
  - { text: '1', feedback: 'El flanco de CU también cuenta, así que se resta uno y se suma uno.' }
```

```quiz
question: Un CTD nunca se ha cargado y su entrada CD no ha cambiado. ¿Cuánto vale su Q?
options:
  - { text: 'TRUE', correct: true, feedback: 'Sí. CV empieza en cero, y Q es TRUE mientras CV es cero o menos. En la ejecución de la máquina expendedora SoldOut estuvo en ON antes de la primera recarga.' }
  - { text: 'FALSE', feedback: 'Q es FALSE solo mientras CV está por encima de cero, y nada ha cargado todavía un valor.' }
  - { text: 'Depende de PV', feedback: 'PV se usa solo cuando se carga el contador. Hasta entonces CV vale cero.' }
```

## Qué hará en la práctica

Un estacionamiento tiene tres plazas, un sensor en la entrada, un sensor en la salida y un pulsador Clear que el encargado pulsa a la hora de cerrar. El proyecto inicial no tiene ningún peldaño. Usted hará que las lámparas Full y Empty muestren lo que hay dentro, decidirá qué pueden y qué no pueden cambiar las señales de los sensores, y después pulsará {{ui:learn.check}}. El escenario dura {{t:2900}} ms: envía señales en la entrada y en la salida, y pulsa Clear una vez.
