---
slug: /release-notes
id: index
title: Notas de versión
sidebar_label: Notas de versión
description: Qué hay de nuevo en ZPLC 2.1.0 y 2.0.0, qué cambia al pasar desde la versión anterior, cómo pasar y los límites conocidos.
tags: [releases, changelog]
---

# Notas de la versión ZPLC 2.1.0

Esta parte describe ZPLC 2.1.0, la versión posterior a 2.0.1. Dice qué puede hacer ahora, qué cambió, los pasos para
pasar desde 2.0 y los límites conocidos. [Qué hay de nuevo en 2.1](/docs/release-notes/whats-new) recorre la misma
versión parte por parte, con las cifras del curso y de las escenas. El registro completo de cada cambio está en
`CHANGELOG.md` en el repositorio.

## Qué puede hacer ahora

- **Ejecutar su programa contra una planta.** Una planta es un modelo de una máquina pequeña (cintas, sensores, pulsadores,
  lámparas, empujadores, un tanque, manipuladores) que se abre como un documento junto al programa, en una vista 3D. Su
  programa lee sus sensores y maneja sus salidas, y ambos avanzan con un mismo reloj. Usted puede editar una escena:
  agregar componentes del catálogo, colocarlos y ajustarlos en el Inspector, conectar sus señales con sus variables en el
  mapa de la planta, y deshacer y rehacer esas ediciones desde el menú Edición. Un escenario puede ejecutarse sobre una
  escena de la planta, pulsar su panel y comprobar sus hechos: verdadero o falso, un conteo exacto o un rango.
- **Aprender con más lecciones y rutas.** Aprender tiene lecciones nuevas en texto estructurado y en escalera, una ruta
  nueva, _Texto estructurado desde cero_, que recorre 33 de sus lecciones, y rutas cuyas lecciones manejan una escena de la planta y se comprueban contra
  ella.
- **Escribir un diagrama desde cero.** En los editores de escalera, diagrama de bloques de función y diagrama funcional
  secuencial, un panel encima del diagrama, que se abre con **Variables**, enumera las variables del programa y declara
  una nueva mientras usted dibuja; en un diagrama funcional secuencial también edita las acciones de un paso y la
  prioridad de una transición.
- **Trabajar con la Guía y la actividad Planta.** Una lección abierta es la vista **Lección** de la barra lateral derecha,
  con sus etapas, sus pistas y **Comprobar**. La actividad Planta de la barra de actividades lista las señales de la planta
  abierta y los componentes de una escena mientras usted la edita, **Mostrar la planta** abre la planta junto al programa,
  y los problemas de una escena están en la pestaña **Problemas** bajo Planta.
- **Dejar que un agente de IA trabaje por MCP.** El instalador incluye ahora `zplc-mcp`. Un agente puede escribir archivos
  del proyecto que antes pasan una comprobación, depurar en una simulación privada con puntos de interrupción en cualquiera
  de los cinco lenguajes y leer una traza larga por partes; también lee la escena, el mapa de la planta, los escenarios, el
  objetivo de la lección abierta y los formatos de archivo. Un asistente y el servidor MCP siguen sin grabar firmware,
  desplegar, forzar, iniciar ni detener un programa, abrir un puerto serie en crudo ni ejecutar una shell.
- **Alimentar una placa desde la planta.** El menú **En línea** y un botón del documento de la planta funcionan con una placa
  conectada cuyo firmware ofrece E/S de planta, y solo cuando ZPLC sabe que la placa tiene la compilación abierta. El comando
  pregunta primero, nombra las entradas que siguen leyendo sus terminales y dice que solo se retienen los pines, no Modbus ni
  MQTT; la placa ejecuta el programa, la planta le da las
  entradas que enlaza su mapa de la planta y toma la imagen de salida de la placa. La barra de estado muestra el modo con
  su marca de réplica y el tiempo de respuesta, y a su lado el camino de vuelta a la planta y **Detener**. La disposición,
  el tema, el idioma y la densidad no terminan el modo; cerrar la pestaña de la planta, el proyecto o la ventana, y abrir
  otro proyecto o una lección, preguntan primero; un cambio de la escena, el mapa de la planta o el programa cargado,
  otra planta, una desconexión y una ventana minimizada lo terminan. Todo final deja el programa detenido, o en pausa
  después de una pausa, con las salidas seguras, y un mensaje lo dice. Mientras el enlace puede perder el pulso de sensor
  más corto de una escena, el documento de la planta y los detalles de la barra de estado lo dicen, y el modo sigue.
  Consulte los límites conocidos para la evidencia que tiene.

## Qué cambió

### Escalera y diagrama de bloques de función

- Un bloque de función en un peldaño de escalera conserva la alimentación del peldaño cuando usted guarda sus parámetros.
  En 2.0.1, guardar un parámetro como el preset de un temporizador dejaba el bloque desconectado, de modo que compilaba y
  nunca arrancaba. `SR` y `RS` ahora también toman la alimentación del peldaño.
- **Propiedades del elemento** edita cada pin de entrada y de salida de un bloque de función, y un contacto puede leer
  cualquier salida `BOOL` de una instancia de bloque, como `C1.QU`.
- Cada función del compilador es un bloque, incluidas las 240 conversiones de tipo, de modo que un `REAL` se convierte con
  un bloque como `REAL_TO_INT`. `MUX` acepta hasta ocho entradas.
- Un peldaño de escalera en ejecución muestra su energía como una línea verde continua y más gruesa, desde el riel
  izquierdo hasta el elemento que la corta, cada camino de una rama con la suya. Después de Detener, y en un peldaño que
  usted edita mientras el programa corre, los cables son neutros. En 2.0.1 los cables entre elementos quedaban grises, y
  un contacto abierto con energía a su izquierda se dibujaba como si condujera.
- Un `BYTE`, `WORD`, `DWORD` o `LWORD` de un archivo de escalera toma un valor inicial, comprobado contra su tipo; 2.0 lo
  rechazaba.
- Escalera, FBD y SFC tienen una tabla de las variables del programa, y una variable también se puede declarar mientras
  usted dibuja. Las acciones de un paso de SFC y la prioridad de una transición se editan en un panel.
- FBD dibuja cada pin y cable de un bloque. Una condición de SFC se muestra completa, o cortada con "…" y completa cuando
  usted la señala. En SFC las líneas entre pasos y transiciones son continuas, y cuando un panel se abre sobre un diagrama
  SFC o FBD el elemento seleccionado se muestra completo si alguna parte de él estaba a la vista.
- Escalera muestra completo el nombre de un contacto o de una bobina, en dos líneas cuando es largo, y las propiedades de
  un bloque de función dicen "Energía del peldaño" en lugar de `CONNECTED`; los archivos no cambian.
- El editor de escalera y las figuras de escalera de Aprender dibujan los nombres de las variables y cada texto de un
  bloque de función con el mínimo de texto de 11 px. Un nombre o un valor que un bloque, un contacto o una bobina corta
  termina en puntos suspensivos y se puede leer completo en su información emergente, que se abre cuando usted pasa el
  puntero por él o mueve el foco del teclado hasta él (Tab o las flechas); en un bloque de función un nombre largo
  conserva su inicio y su final (`Valve…ut1A`). Un bloque de función dibuja cada operando, y en depuración un bloque
  dibuja el nombre y el valor de cada salida uno al lado del otro, con su instancia y su tipo (`C1:CTUD`) arriba. Un
  número en vivo se escribe completo o en notación E (`1.2E7`).
- En los editores SFC y FBD, una tecla pulsada justo después de insertar un paso (S) o de mover el cursor ya no se
  pierde: S y luego F2 nombra el paso nuevo de inmediato.
- Algunos diagramas que compilaban en 2.0.1 dejan de compilar: un elemento de escalera al que no llega ningún cable en una
  rama dentro de otra rama, una variable local de FBD con una dirección, y un cable de FBD a una entrada que el bloque no
  lee. El mensaje nombra el elemento, la variable o el cable, y [Pasar desde 2.0](#pasar-desde-20) indica qué hacer.

### Texto estructurado

- Las formas de cadena que 2.0.1 compilaba en un programa que hacía otra cosa ahora detienen la compilación en su línea,
  con un mensaje que las nombra: `CONCAT` de un número, una función de cadena con un número equivocado de argumentos, `<`
  o `>` entre dos cadenas, entre otras. Esto corrige una falla que tenía 2.0.1; consulte
  [Pasar desde 2.0](#pasar-desde-20).
- La llamada a una función que no existe se informa como una función que no existe, con a lo sumo tres de los nombres
  válidos más cercanos, los estándar y los suyos. 2.0 la informaba como "it is not a string".
- `SEL` y `MUX` de dos cadenas, y el resultado `STRING` de un método, se pueden guardar en un `STRING`.
- `NOT` de un literal entero sin tipo toma el ancho de su contexto, como `AND`, `OR` y `XOR`: `NOT(1)` en un `DWORD` da
  `16#FFFFFFFE`, donde 2.0 daba 0.
- Un literal de 64 bits con tipo (`LWORD#`, `ULINT#`, `LINT#`) compila como entrada de `SHL`, `SHR`, `ROL`, `ROR`, `ABS`,
  `NEG` y de las conversiones de 64 bits.
- La compilación rechaza `+` y `-` con un `DATE`, y un `DATE` comparado o combinado con un `TIME`, un `TOD` o un `DT`.
  Antes, la mayoría de estos daba un valor equivocado: un día era 86400 ms. Unos pocos eran correctos, y
  [Pasar desde 2.0](#pasar-desde-20) indica qué escribir en su lugar.
- Con la aplicación en español, Problemas y el editor muestran en español los mensajes del compilador y de los diagramas,
  con los nombres del programa o del diagrama; la línea de comandos y la API de herramientas conservan sus mensajes en
  inglés.
- La compilación rechaza `SHL`, `SHR`, `ROL` y `ROR` de un `REAL`, un `LREAL` o un `BOOL`, y una cantidad que no sea
  entera. Antes, el resultado era incorrecto.
- Una cantidad de 64 bits desplaza y rota correctamente un valor de 32 bits o menos.

### Lista de instrucciones y placas

- La lista de instrucciones acepta `a: INT;` sin espacio antes de los dos puntos, un texto como valor inicial y números
  negativos.
- La Arduino Opta muestra los ajustes de Ethernet y no los de Wi-Fi: su firmware no tiene Wi-Fi.
- Dos programas distintos del mismo tamaño ya no dan archivos con el mismo CRC-32. Una placa o un simulador con 2.0.0
  o 2.0.1 detecta un programa cambiado que se compiló con 2.1, y no restaura los valores retentivos del anterior.

### Ejecución y depuración

- En una simulación, **Ejecutar** es una sola acción: guarda el proyecto (o pregunta primero, según la preferencia
  **Antes de ejecutar y compilar** en Preferencias), lo compila cuando la compilación está desactualizada e inicia el
  programa, sin **Conectar**; el selector de destino de la barra de comandos elige entre la simulación y la placa. En 2.0
  se compilaba, se conectaba y luego se ejecutaba.
- Con una planta, Ejecutar después de Detener empieza una ejecución nueva con los valores que tenían las variables del
  programa, `RETAIN` y las demás por igual, como en una placa, mientras la planta sigue desde donde estaba. ZPLC muestra un
  aviso con **Restablecer la planta** cuando la escena no está en su estado inicial. Ejecutar después de una falla empieza con
  un reinicio, así que las variables `RETAIN` vuelven a sus valores declarados. Avanzar un ciclo sobre una planta detenida
  o con falla prepara una ejecución nueva de la misma manera y ejecuta su primer ciclo.
- Una simulación pertenece al proyecto que la inició: abrir otro proyecto o una lección detiene el programa que el
  proyecto anterior dejó en ejecución, como lo hace Detener.
- En Windows, la simulación vuelve a cargar un programa después de la primera vez; en 2.0.1 una carga posterior podía
  fallar con "The native runtime could not load or store the program (PROGRAM_LOAD_FAILED)."
- **La pestaña Traza muestra su programa.** Cada ciclo tiene las salidas y las entradas del programa, hasta ocho de ellas,
  y el tiempo cuenta desde el inicio de la ejecución. En 2.0.1 la pestaña no tenía ninguna señal del programa, el tiempo
  era el reloj de la computadora, y un programa sano mostraba "9 halted" como su error.
- El editor y **Observación** leen un valor según su tipo. En 2.0.1 un temporizador o una estructura podía mostrar sus
  primeros bytes como un número, como `Clock=131072001`, y un `SINT` o un `USINT` podía tomar el byte de al lado. El
  editor muestra ahora las salidas de un temporizador u otro bloque, y **Observación** nombra un miembro que observar.
- **Buscar todas las referencias** e **Ir a la definición** funcionan en los cinco lenguajes, el mapeo de E/S y la tabla de
  observación, y Buscar lee también los diagramas.
- Liberar una variable forzada ya no deja un forzado obsoleto en la tabla de observación, y el panel de E/S en vivo muestra
  los mismos forzados que la tabla de observación. Editar en la tabla de observación un valor forzado desde el panel de
  E/S en vivo agregaba un segundo registro que quedaba después de la liberación; en una placa, dos nombres de una misma
  dirección podían hacer lo mismo, y liberar la fila obsoleta dejaba todos los forzados sin confirmar. Los bits que
  comparten un byte ahora se fuerzan y se liberan juntos, como hace el runtime. Con un valor forzado, la lista de
  observación se puede desplazar hasta su fila, y el mensaje de un valor que no se pudo escribir permanece en pantalla. En
  español la lista de observación dice "(forzado)" después de un valor forzado, y las pistas de sus cuadros **Forzar** y
  sus errores de forzado se leen en español.
- **Un forzado no puede caer en otro programa de la placa.** En 2.0.1, forzar una variable en una placa conectada usaba la
  dirección de la compilación abierta en ZPLC aunque la placa ejecutara otro programa, y **Observación** podía mostrar
  valores leídos con el mapa de esa compilación. ZPLC ahora rechaza un forzado por nombre salvo que sepa que la placa
  tiene la compilación del mapa de depuración, y dice por qué: la placa tiene otro programa, ZPLC todavía no sabe cuál
  tiene, o el firmware no lo dice. La casilla Forzar y la celda Valor se deshabilitan, y la ayuda de la casilla Forzar da el motivo y qué hacer; un
  forzado que la tabla muestra se puede liberar igualmente.
- **Se avisa cuando la placa libera un forzado.** En 2.0.1 un forzado que la placa liberaba podía quedarse en la tabla
  sin aviso. El aviso ahora suma los nombres, dice que desde ese momento los manejó el programa y permanece hasta que usted lo
  cierre o se conecte otra placa.
- **Un forzado tras ocho anteriores y un Detener se libera igualmente.** En 2.0.1, tras ocho forzados y un Detener, el
  siguiente forzado no tenía dueño en la placa y nunca se liberaba.
- **Los forzados pertenecen a una sesión con la placa.** Con un firmware que habla el enlace con tramas, si el enlace se
  pierde mientras la placa mantiene forzados,
  ZPLC no abre una sesión nueva sobre ellos: se rechazan un forzado, una escritura o la liberación de un solo forzado, y
  el mensaje dice que libere todos los forzados e inténtelo de nuevo, mientras **Detener**, **Restablecer**, **Cargar**
  y **Liberar todos los forzados** siguen funcionando.
- **La placa conserva el tiempo de inactividad de 30 s.** Con un firmware que habla el enlace con tramas, ZPLC mantiene
  viva su sesión mientras está conectado, también con la Terminal abierta o la ventana oculta. La placa suelta los forzados de una sesión
  tras 30 s sin actividad; tirar del cable nunca es una forma de liberar un forzado, y en una Raspberry Pi Pico con
  segunda alimentación la placa puede esperar esos 30 s. En 2.0.1 ZPLC abría una sesión nueva sobre forzados que la placa
  aún mantenía, y una sesión podía terminar bajo un forzado con la Terminal abierta.
- **Detener va primero.** En una placa conectada por el puerto serie, Detener no espera detrás de otro comando: ZPLC lo
  envía de inmediato y lo vuelve a enviar hasta que la placa lo confirma, por hasta 30 s. Después de 2 s sin confirmación,
  ZPLC dice que el programa puede seguir en ejecución. En 2.0.1 un Detener dañado se enviaba una vez y esperaba detrás de
  los demás comandos. Detener interrumpe una carga y dice si la placa conserva el programa que tenía o que eso no se sabe.
  Mientras Detener no termina, Ejecutar, un forzado o una escritura se rechazan con un mensaje y no se ejecutan después.
  Con el enlace con tramas, Detener también detiene la placa mientras otra computadora la tiene abierta; antes, ZPLC lo
  rechazaba porque estaba en uso.
- Un Detener reemplazado por otro ya no muestra un error, un Detener que la placa confirma borra una falla anterior de
  Detener, y el aviso de que ZPLC espera a Detener o Restablecer termina cuando termina el enlace. Después de cada línea
  en la Terminal, ZPLC lee una vez el estado de la placa sin mostrarlo allí, así que la barra de herramientas y Detener
  siguen lo que cambió la línea.
- En el enlace de shell de texto, un forzado, una liberación, una escritura, un punto de interrupción o una dirección
  Modbus llegan a la placa solo después de que la placa muestra la línea completa tal como se escribió. En 2.0.1 un
  carácter dañado del cable podía actuar sobre otra dirección o con otro valor, y ZPLC decía OK. Una línea que no llegó
  completa se vuelve a escribir; si aun así no llega, ZPLC dice que nada cambió y pide revisar el cable e intentarlo de
  nuevo. Cuando ZPLC se conecta o empieza una carga, limpia una línea que otro programa dejó escrita en el shell antes de
  escribir la suya; en 2.0.1 una línea nueva sin más podía ejecutar esa línea.
- En una placa, una liberación de forzado o una salida del modo E/S de planta que encuentra un ciclo ocupado se reintenta
  hasta que se completa, y un forzado cuenta como liberado solo cuando se liberó; una consola cuya salida no se lee ya
  no retiene el ciclo ni bloquea a la placa para que suelte sus forzados tras 30 s. El shell del ESP32-S3 puede recibir
  una línea completa del enlace con tramas.
- Una carga cuenta como buena solo cuando la placa dice que tiene todos los bytes; en 2.0.1 una carga que perdía bytes
  podía terminar como hecha. En una placa cuyo firmware lo informa, el diálogo de carga muestra el tamaño y la suma de
  comprobación del programa que la placa tiene, y si es la compilación que usted carga o un programa que se va a
  reemplazar; un firmware anterior a 2.1.0 dice que no lo informa.
- Después de una conexión nueva, **Ejecutar** inicia el programa que la placa ya tiene cuando es la compilación actual,
  sin una carga nueva. Si no lo es, ZPLC dice por qué y ofrece Cargar. Con firmware anterior a 2.1.0, cargue una vez
  después de cada conexión. ZPLC intenta tres veces el intercambio con un firmware que ofrece el enlace con tramas antes
  de volver al shell de texto.
- El estado de una placa ya no queda en **En ejecución** durante algunos segundos después de pausarse en un punto de
  interrupción.
- **`zplc-hil` detiene la placa o dice que no pudo.** Repite Detener y la liberación de forzados hasta que la placa
  los confirma, avisa en mayúsculas cuando el programa puede seguir en ejecución y detiene la placa ante SIGINT
  (Ctrl+C), SIGTERM y SIGHUP (no en Windows). Atiende el primer Ctrl+C en una terminal, limpia una línea dejada
  escrita antes de su primer comando, mantiene forzadas las entradas de un escenario en ejecuciones largas, anula una
  ejecución si cambiaron las entradas y rechaza firmware de otra placa, una imagen sucia u otro commit. En una placa
  rechaza un escenario con marcas de 100 ms o menos y más de 12 s. En Linux y macOS abre el puerto con Node, que tiene
  que estar instalado, porque Bun falla allí. En 2.0.1 fallaba en Linux al abrir un puerto, enviaba Detener una vez,
  podía perder entradas forzadas tras 30 s, aceptaba un registro de otra placa y no atendía el primer Ctrl+C.
- **Las herramientas de banco HIL son más seguras.** Compilan cada programa para la memoria de su placa, confirman una
  detención solo con un estado detenido conocido, bloquean el puerto serie y limitan sus escrituras, ligan la evidencia de
  planta a la placa y a un firmware limpio del commit, comprueban la carpeta de salida antes de una ejecución, cuentan
  solo respuestas de almacenamiento aceptadas y dicen cuando una ejecución no prueba nada, detienen un programa comparado
  al cerrar o matar la terminal, esperan la pérdida de enlace con el reloj de la placa y describen los LED del eco como
  que se encienden y parpadean. En 2.0.1 podían compilar un programa para otra memoria, tomar un estado en pausa o
  desconocido por detenido y compartir el puerto sin límite de escritura; la herramienta de banco de E/S de planta es
  nueva en 2.1.

### Firmware de la placa y red

- El firmware de las placas se compila con Zephyr 4.5.1, donde 2.0 usaba 4.4.2. Corrige caracteres perdidos en respuestas
  largas por el puerto USB de la Arduino Opta y la GIGA, y un guardado que podía escribirse en un lugar equivocado tras un
  reinicio en la Nucleo-H743ZI. Son correcciones de Zephyr, no medidas en una placa por este proyecto.
- En la Raspberry Pi Pico, la RP2040-Zero y la ESP32-S3, el firmware nota un hilo que desbordó su pila: las salidas pasan
  a estado seguro y la placa arranca de nuevo en STOP. Las placas STM32 detienen ese hilo antes de que escriba más allá
  del final, como en 2.0.1. Las placas con red tienen lugar para la respuesta a un nombre de host que es un alias sin
  dirección, y la ESP32-S3 también para la primera conexión TCP que llega y para el aprovisionamiento de Azure y AWS al
  arrancar.
- La ESP32-S3 tiene memoria para una sesión TLS; en 2.0.1 ninguna podía abrirse allí, y MQTT con TLS terminaba con un
  error en el primer paso. Se hicieron saludos completos en un núcleo emulado; no se hizo ninguna conexión desde una placa.
- Una placa no crea una credencial de Azure antes de conocer la hora, y vuelve a pedir la hora; en 2.0.1 creaba una que
  no expiraba. Una conexión TLS verificada comprueba las fechas del certificado, así que también necesita la hora: active
  el servidor de hora con `zplc ntp enable` (o `zplc ntp server <nombre>` en una planta sin salida a internet). La
  ESP32-S3 además lee certificados firmados con SHA-384.
- `zplc ntp sync` se rechaza mientras corre un programa, porque Detener esperaría al servidor de hora, y dice cuándo el
  servidor está apagado. En 2.0.1 respondía que la hora era -1.
- Después de `zplc config reset` y de un reinicio la placa ya no usa ni muestra la red Wi-Fi y su contraseña. En 2.0.1 la ESP32-S3 las seguía
  usando. Los datos viejos pueden seguir legibles en la memoria: vea los límites conocidos.
- Al apagar MQTT, con `zplc config set mqtt_enabled 0` o con `zplc config reset`, termina la sesión que está abierta. En 2.0.1 la placa
  seguía publicando, y aceptaba comandos, hasta que se reiniciaba o perdía la red. Si la última voluntad está activada,
  el broker la publica entonces, así que un host Sparkplug muestra la placa como desconectada.
- El arranque de los servicios corre debajo del ciclo de escaneo: mientras se abre una conexión en la nube, un programa
  que arranca conserva su ciclo y Detener responde. La memoria de la biblioteca criptográfica tiene un candado, que dos
  conexiones a la vez necesitan. Una placa que pierde su concesión de red ya no informa la dirección que tenía.
- La STM32F746G Discovery usa su generador de números aleatorios de hardware, así que puede guardar una clave y ofrecer
  sesiones autenticadas. Su puerto Modbus RTU (D0, D1 y D9) está en la referencia de placas; se compiló y no se nombró.
- En la Nucleo-H743ZI, un corte de energía mientras la placa guarda ya no termina sus guardados. En 2.0.1 un corte en
  medio de un registro dejaba lo guardado legible y rechazaba cada carga, ajuste y guardado de RETAIN posterior hasta que
  un programador borrara la flash. Se mostró en una flash simulada con los mismos bloques y sectores, no en una placa.

### La planta

- Una escena que usted editó y no guardó cuenta como trabajo sin guardar: al cerrar el proyecto o la ventana se ofrece
  guardarla, **Comprobar** de la lección pregunta primero, y la exportación del archivo del proyecto se niega hasta que
  se guarda.
- La calidad de la vista 3D es una preferencia: **Automática** mide su computadora y elige, y **Baja** sirve para una con poca
  capacidad gráfica.
- **Deshacer** y **Rehacer** del menú Edición actúan sobre la escena que usted edita, incluido un enlace del mapa de la
  planta.
- En un panel de planta estrecho, las filas de **E/S en vivo** se apilan con una celda por línea, cada una precedida por
  el nombre de su columna, de modo que **Asignar**, **Estado** y **Forzar** están a la vista sin desplazarse de lado. La
  repetición del laboratorio se divide en columnas según el ancho de su panel, la repetición de una ejecución muestra
  completo el nombre de su escenario, y los tipos de puerto y la pista de un monitor de bloque de función se leen con
  contraste suficiente.
- Un lector de pantalla nombra cada control del panel de E/S en vivo por la ruta completa de su entrada, como
  `Mixer.Big`, de modo que se distinguen entradas con el mismo nombre en dos programas.

### Aprender

- Las comprobaciones de algunas lecciones son más estrictas: ahora rechazan el error del que trata la lección y un programa
  que arranca una máquina por sí solo cuando se suelta una parada o se cierra una protección. **Comprobar** también
  rechaza más programas equivocados: una división por 4096 o un límite que falta en la lección de escalado analógico, y un
  bloque de lectura iniciado por la señal equivocada en la lección de Modbus. Cuando un número está mal, dice qué número
  vio. Una lección que usted aprobó sigue aprobada; si vuelve a pulsar **Comprobar**, es posible que su programa anterior
  no pase. **Continuar** se mantiene en su ruta de aprendizaje.
- La tarea de una lección está solo en la Guía, y ya no en los comentarios de su proyecto inicial. La simulación tiene un
  solo nombre en toda la interfaz.
- El curso tiene 113 lecciones en 20 módulos, donde 2.0 tenía 68 en 12, y cuatro rutas; 14 lecciones están en texto
  estructurado y en escalera. Los módulos 12 a 19 enseñan con plantas simuladas. La ruta de escalera tiene 26
  lecciones en lugar de 21; gana el temporizador de pulso TP y el contador CTUD, y cierra los módulos 4, 5 y 7 con tres
  programas escritos desde sus declaraciones. Aprender también tiene lecciones nuevas de texto estructurado para IF,
  ELSIF y ELSE, el temporizador de pulso TP, el contador CTUD, REAL, los bits de un WORD, una FUNCTION de usuario, ARRAY
  y FOR, WHILE y REPEAT, STRUCT, variables globales y RETAIN, y STRING. Las lecciones de un módulo siguen un orden en el
  que cada explicación va antes de la lección que la usa.
- La actividad Aprender muestra un **Índice del curso** que filtra las lecciones por título o id. **Practicar** y el
  comando **Disposición de la lección** colocan el programa, la planta y la Guía uno al lado del otro.
- Una lección abierta ya no está en la barra lateral izquierda: la Guía la tiene a la derecha, y la barra lateral izquierda
  se oculta mientras la lección está abierta allí, vuelve al salir de la lección salvo que usted la haya cambiado, y esa
  ocultación no se guarda como su elección.
- La [página Aprender](../learn/index.md#de-la-instalación-a-la-primera-lección-de-planta) indica el camino desde la
  instalación hasta la primera lección de planta, con un tiempo objetivo de unas 2 horas y 15 minutos.
- **Comprobar** publica su ejecución en la pestaña **Resultados de las pruebas**, con las señales registradas y las
  aserciones, sin salir de la Guía. Cuando una comprobación falla, la Guía nombra la pestaña **Resultados de las
  pruebas** y su sección de evidencia, y ofrece un botón para abrir **Resultados de las pruebas**.
- **Una comprobación fallida dice qué no hizo su programa.** La Guía trae el resultado a la vista y nombra, en palabras,
  qué se esperaba y cuándo. En 2.0.1 podía escribir "expected FirstBlink.Lamp = false; observed FirstBlink.Lamp = false",
  con la dirección de una muestra de traza después. Si usted cierra la Guía antes de que la comprobación termine, un aviso
  da el resultado, y la Guía lo muestra al abrirla de nuevo.
- Pulsar **Comprobar** mientras corren las pruebas o una compilación, o las pruebas mientras corre una comprobación, ya no
  falla: el segundo espera, lo dice y se puede cancelar. En 2.0.1 terminaba con "The check did not finish; try again." o sin
  resultado. Cuando no hay resultado, ZPLC dice por qué y qué hacer, y una comprobación puede tardar ahora 60 segundos en
  una computadora lenta, donde 2.0.1 la detenía a los 30.
- La etapa Reflexione se abre cuando la lección se aprueba o usted elige ver la solución.
- Con la opción de clase que oculta las soluciones activada, la última pista, la que más se acerca a la
  respuesta, también se oculta en la Guía.
- La lección de los bits de paso tiene un ejemplo resuelto que sigue un lavado de autos ciclo a ciclo.
- Los peldaños de escalera de una página de lectura y de su laboratorio de prueba caben en su columna: las celdas vacías
  se estrechan, de modo que la bobina queda a la vista sin desplazarse de lado.
- Las respuestas largas de un cuestionario se ajustan dentro de su recuadro, y la pista de un interruptor de encendido y
  apagado queda bajo su rótulo.
- La guía de la lección guarda en un archivo privado pequeño la última etapa que usted tuvo abierta (solo el id de la
  lección y la clave de la etapa), para que el asistente y `zplc://lesson/current` puedan leerla; permanece mientras la
  lección está abierta, también después de cerrar ZPLC, y se elimina al cerrar la lección o abrir otro proyecto. Las
  soluciones ocultas no cambian.

### El entorno de trabajo

- Las pestañas bajo el editor son menos: quedan Salida, Problemas, **Resultados de las pruebas**, Traza y Observación.
  Los enclavamientos están en la actividad **Pruebas**, que enumera las pruebas y las ejecuta; la revisión de un cambio y
  la planta son documentos del área del editor; la pestaña del agente es el **Asistente**, en la barra lateral derecha; y
  Terminal aparece para una placa, o cuando usted la abre.
- **Salida** conserva los errores, las advertencias, los éxitos y los pasos cuando las líneas de detalle son muchas.
  Antes, después de una carga fallida el motivo podía desaparecer.
- **Ir atrás** e **Ir adelante** vuelven a los lugares que usted visitó (`Alt+Izquierda` y `Alt+Derecha`; `Ctrl+-` y
  `Ctrl+Mayús+-` en macOS), el área del editor se puede dividir en dos grupos o maximizar un documento, y el navegador
  crea programas, bloques de función, funciones, tipos de datos, variables globales y tareas por su nombre, y los
  renombra, mueve, duplica y elimina ahí; 2.0 hacía esto solo con archivos, en el modo Archivos. **Restablecer la
  disposición** devuelve las regiones como al primer inicio y descarta un ancho de barra lateral guardado un momento antes.
- Renombrar o mover un archivo con cambios sin guardar, o una carpeta que contiene uno, ya no lo cierra ni pierde esos cambios.
  En 2.0 podía ocurrir cuando el explorador leía el proyecto en ese mismo momento.
- Abrir una declaración, un problema o un resultado de búsqueda justo después de escribir un archivo del proyecto lleva a su
  lugar. Antes, el archivo podía abrirse con el cursor en la línea 1.
- **Preferencias** es un documento propio, que se abre con o sin un proyecto.
- Un cambio hecho fuera de ZPLC en `zplc.json`, un escenario o un archivo de la planta se detecta sin reiniciar, y el aviso
  de un archivo cambiado ofrece **Qué cambió**, **Restaurar** y, con cambios sin guardar, **Comparar**.
- La paleta de comandos conserva lo que usted escribe cuando un archivo termina de abrirse detrás de ella, o cuando termina
  un **Ejecutar**, **Pausar** o **Conectar** iniciado con el teclado, y encuentra también archivos, objetos del PLC, puntos
  de E/S, lecciones, preferencias y escenas.
- En una barra lateral o un panel estrechos, un resultado de búsqueda muestra su línea completa en lugar de terminar en "…".
  Un nombre de proyecto largo a la cabeza de la vista Proyecto toma una línea propia y se ajusta en lugar de terminar en
  "...".
- ZPLC ya no lee todos los proyectos de ejemplo y el texto de todas las lecciones antes de mostrar su ventana: los
  ejemplos se cargan al abrir el primero, y las lecciones después de que aparece la ventana.
- Una barra lateral que estaba oculta al iniciar ZPLC se abre a 280 px. En 2.0 podía abrirse en su mínimo de 200 px.
- Con el movimiento reducido activado en el sistema, el Inspector se abre y permanece abierto.
- Las listas desplegables toman la altura de control de la densidad elegida.
- Con **Configuración del proyecto** activa, Guardar guarda `zplc.json` en lugar del programa que está detrás; **Guardar
  todo** también guarda los enlaces de un mapa de la planta editado fuera de la edición de una escena, y cerrar el proyecto
  o la ventana pregunta por ellos.
- `Ctrl+S` en un campo aplica primero lo que se escribió en él; un valor que el campo rechaza no se guarda, y se le
  indica cuál es el campo. `Ctrl+S` guarda con el foco en un campo del Inspector o de un formulario, y con un editor de
  configuración activo (tareas, E/S, el mapa de la planta) Guardar guarda esa configuración, no el programa.
- Un comando elegido en la paleta se ejecuta de inmediato, de modo que una tecla pulsada justo después ya no escribe en el
  editor que usted dejó.
- Las notificaciones aparecen en la barra de estado, debajo de la barra de comandos, y no tapan ningún control. En 2.0
  tapaban la esquina inferior derecha.
- Cuando la barra de herramientas falla, su error ocupa una fila y la barra de actividades queda en la ventana. Las
  respuestas sobre pestañas sin guardar están traducidas, una discrepancia de despliegue se lee mejor en el tema oscuro,
  y las direcciones de Observación se leen en el tema claro.
- Todos los diálogos tienen un mismo borde izquierdo para su título, campos, tablas y botones, y las respuestas que no
  caben en una fila pasan a una segunda. Cerrar una pestaña o el proyecto con cambios sin guardar pregunta **Cambios sin
  guardar antes de cerrar**, en el idioma de la interfaz, con **Cancelar**, **Descartar y cerrar** y la respuesta de
  guardar.
- El rótulo de un botón más ancho que su lugar, como **Comprobar los enclavamientos declarados** en Pruebas, se ajusta en
  lugar de salirse del panel, y un editor de escalera estrecho mueve **Ajustar a la vista** y **Agregar peldaño** debajo del
  nombre del programa.
- En el editor de **Comunicación** cada campo de MQTT y Modbus tiene una etiqueta visible, y la pestaña **Traza** vacía
  dice que **Avanzar un ciclo** recoge muestras de traza después de **Ejecutar** y luego **Pausar**.
- En español, el motivo por el que los puntos de interrupción no están activos en un proyecto con más de una tarea y la
  información emergente de un punto de interrupción están traducidos, una región que falla se nombra en español, la
  pantalla de bienvenida dice "usted", y una línea nueva única dice "1 nuevo".
- **Problemas** muestra las advertencias de una compilación, en inglés y en español, y un clic abre su lugar. Antes, solo
  la línea de comandos las mostraba. La comprobación en vivo del texto estructurado obedece la opción `warnings` del
  proyecto.
- Los proyectos nuevos guardan sus variables globales en `src/globals.st`, que **Compilar** lee. Antes estaban en
  `src/globals.gvl`, que ninguna compilación lee. Si un proyecto tiene un archivo `.gvl`, Compilar advierte que no lo lee y
  dice cómo mover sus variables. El proyecto compila como antes, y ZPLC no cambia el archivo.
- Después de un cierre inesperado, la oferta de restaurar archivos modificados muestra cuándo se guardó cada archivo en el
  idioma de la aplicación, y su línea completa se puede leer.

### Teclado y lector de pantalla

- Tab y Shift+Tab ya no salen de la página de lectura de una lección, ni de ningún diálogo, desde un grupo de opciones
  como las respuestas de un cuestionario: el foco da la vuelta dentro de él. Shift+Tab desde el título de una página de
  lectura va a **Practicar**, y el diálogo del puerto serie se abre con el foco en el puerto seleccionado.
- **Ctrl+Alt+C** (`Cmd+Option+C` en macOS) lleva el teclado a la barra de comandos, y una segunda pulsación lo devuelve a
  donde usted estaba.
- Después de **Ejecutar**, **Pausar** o **Conectar** con el teclado, una paleta de comandos o un diálogo abierto mientras
  la acción estaba en curso conserva el foco.
- Un lector de pantalla distingue las preguntas de autoevaluación de una página de lectura: cada una es un punto de
  referencia nombrado por su pregunta, y el bloque de título ya no es un encabezado sin nombre.

### El sitio de documentación

- La documentación tiene el diseño del resto del sitio: líneas más cortas, tablas y notas que se leen mejor en un teléfono,
  un diagrama cuyas palabras se pueden leer allí, y código que muestra `>=` y `<>` como los signos que usted escribe.
- En español, la barra de navegación muestra "ZPLC" completo a 1024 px, y el cuadro de búsqueda, la página de búsqueda,
  el nombre del modo de color, los títulos de las advertencias y el rótulo de los enlaces que abren una pestaña nueva se
  leen en español.

### IA y MCP

- El panel MCP escribe en la configuración de su cliente la ruta completa del `zplc-mcp` que incluye el instalador, el
  mismo ejecutable que la descarga separada, que se mantiene. Ese `zplc-mcp` encuentra el simulador instalado junto a él,
  de modo que un agente conectado desde **Conectar un agente de IA (MCP)** ejecuta escenarios y sesiones de depuración, y
  **Ejecutar la autocomprobación** dice que está listo, sin configurar `ZPLC_NATIVE_SIM_BIN`.
- `workspace_write` escribe programas, `zplc.json`, escenarios y archivos de la planta solo después de que pasan la
  comprobación que ejecuta `workspace_check_write`; ninguna herramienta borra ni renombra un archivo.
- Un agente de IA también lee la escena, el mapa de la planta, los escenarios, el objetivo y la última etapa abierta de
  la lección y los formatos de archivo: el servidor MCP tiene 26 herramientas y 26 recursos, donde 2.0 tenía 15 de cada
  uno.
- Seis herramientas `debug_*` ejecutan una sesión de depuración privada: un agente se detiene en un punto de interrupción
  en cualquiera de los cinco lenguajes, avanza paso a paso, fija entradas o acciones de la planta y lee por nombre
  variables, miembros de bloques de función, pasos SFC y hechos de la planta; dos sesiones como máximo, cada una detenida
  tras 300 s de inactividad o cuando el cliente se desconecta.
- `trace_get` responde los cambios, una ventana de muestras o un resumen por señal. Una traza completa de más de 512 KiB se
  rechaza con los modos que se deben usar en su lugar, y un archivo de traza de más de 16 MiB se rechaza antes de leerlo.
- `trace_get`, `simulation_start`, `simulation_step` y `runtime_snapshot` dicen por qué una ejecución quedó sin traza (el
  límite de tiempo, ningún simulador, un programa que no compila) y qué hacer después. Antes, la respuesta era un
  `MCP_INTERNAL_ERROR` a secas.
- Cada respuesta que lleva `execution` lleva también `audit`, y un escenario, una señal o un modo equivocado se responde
  con los valores válidos.
- El servidor MCP atiende también a los clientes de las revisiones de 2025 del protocolo, que empiezan con `initialize`; 2.0
  los rechazaba.
- El Asistente se abre con su contexto adjunto desde un problema, una prueba fallida, una lección o una selección, recuerda
  los últimos tres intercambios, convierte en enlaces los lugares que nombra su respuesta, y tiene un botón **Probar la
  conexión** para su proveedor.
- En una lección, el Asistente tiene la indicación de dar primero una pista y la solución solo cuando usted la pide con claridad,
  y nunca mientras la opción de clase oculta las soluciones.
- Cuando el proveedor de IA rechaza una solicitud, ZPLC dice por qué: la clave, un modelo que no conoce, un límite de
  solicitudes, un error del proveedor o una red que no llega a él. Un proveedor en su propia computadora no necesita clave.
- En macOS, ZPLC ya no abre el llavero del sistema al iniciar, salvo que haya un proveedor de IA activado.

## Pasar desde 2.0

Un proyecto de 2.0.1 se abre en 2.1 tal como está: lo que cambia está en la compilación, en `trace_get` y en el firmware
de la placa.

1. Compile el proyecto. Una forma de cadena que 2.0 compilaba en un programa que hacía otra cosa ahora detiene la
   compilación en su propia línea, y el mensaje dice qué escribir en su lugar. Por ejemplo, una tres cadenas con
   `CONCAT(CONCAT(a, b), c)` y ordene dos cadenas con `STRCMP(a, b) < 0`. Un `VAR_EXTERNAL` en un bloque de función o en un método debe
   nombrar ahora un `VAR_GLOBAL` del mismo tipo, y no puede llevar el nombre de una variable del bloque o del método. Un
   `REF_TO STRING` pasado a una función de cadena necesita `^`: escriba `LEN(p^)`. Un proyecto que usa `+` o `-` con un
   `DATE`, o que mezcla un `DATE` con un `TIME`, un `TOD` o un `DT`, deja de compilar:
   - Para los días entre dos fechas escriba `(UDINT_TO_DINT(d) - UDINT_TO_DINT(e)) / 86400`. Reemplaza a
     `TIME_TO_DINT(d - e) / 86400`, que era correcta en 2.0, y vale para fechas separadas por hasta 24855 días (68 años).
   - Para el día siguiente escriba `SEL(TRUE, d, UDINT_TO_DINT(d) + 86400)`. Reemplaza a `d + 86400`, que también era
     correcta.
   - En LD y FBD, coloque un bloque escrito en texto estructurado que lo haga.
   - Para una fecha con su hora use `DATE_AND_TIME` (`DT`). La diferencia de dos es un `TIME`, correcta hasta 49 días;
     después vuelve a empezar sin ningún mensaje.

   También deja de compilar un proyecto que desplaza o rota un `REAL`, un `LREAL` o un `BOOL`, o con una cantidad que no es
   entera: use `*` o `/`, o convierta antes el valor. En la lista de instrucciones, escriba sin comillas el valor inicial de
   un `INT`, un `BOOL` o un `TIME`: `n : INT := '5';` compilaba en 2.0 y ahora se rechaza.

   También dejan de compilar algunos programas de escalera y de diagrama de bloques de función. No le ocurre a ningún ejemplo,
   lección ni plantilla de archivo nuevo de 2.0.1.
   - **Escalera: "ningún cable llega a este elemento".** Un solo caso compilaba en 2.0.1: una rama paralela dentro de otra,
     con un elemento en la fila que agregó la rama interior, a la izquierda de la columna donde esa rama comienza. El editor
     de 2.0.1 dibujaba un cable en esa celda; 2.1 no dibuja ninguno.
     - Una **bobina** o un **bloque de función** en ese lugar recibía energía como lo dibujaba 2.0.1: desde el punto donde
       comienza la rama exterior, a través de los contactos que tuviera delante en su fila. Para conservar ese elemento,
       elimínelo de allí y póngalo en un peldaño propio, encima de este, con los contactos que llevan a la rama exterior y
       los que tenía delante en su fila. Si es un bloque de función, dé al nuevo el mismo nombre de instancia y escriba otra
       vez su preselección: la compilación no se detiene si faltan. 2.0.1 ignoraba la salida de un bloque de función en ese
       lugar para la salida del peldaño.
     - Un **contacto** o una **comparación** (un bloque de función como `GT`) en ese lugar se dibujaba sobre el cable, pero
       2.0.1 lo ignoraba para la salida del peldaño: calculaba la comparación, y su resultado no llegaba al peldaño. Elimínelo,
       y la salida es la que compilaba 2.0.1. Si el peldaño necesita ese contacto o esa comparación, elimínelo de allí,
       inserte una rama paralela alrededor del contacto que está encima y póngalo en la fila nueva. La salida entonces
       cambia: revise antes la máquina que acciona.
   - **FBD: "no lee la entrada".** Un cable va a una entrada que el bloque no tiene en el editor, como `IN3` de un `MAX`, en
     un archivo escrito a mano o por otro programa. El cable no hacía nada: `MAX` de 1, 2 y 9, con el 9 en `IN3`, daba 2.
     Quite el cable para conservar lo que hacía 2.0.1, o encadene dos bloques `MAX` para comparar tres valores. Si es un
     `NOT` con una segunda entrada, ponga un `NOT` nuevo en su lugar.
   - **FBD: "una variable local no lleva dirección".** Una variable local tiene una dirección, como `Motor` con `%QX0.0`,
     `%IX0.0` o `%MX0.0`. 2.0.1 compilaba el programa e ignoraba la dirección sin un mensaje: un `Motor` local en `%QX0.0`
     nunca movía la salida. El editor de 2.0.1 no tiene un campo para la dirección de una variable local, así que esto es un
     archivo escrito a mano o por otro programa. Quite la dirección, y el programa es el que compilaba 2.0.1. Si la variable
     tenía que leer una entrada o mover una salida, cambie su sección a Entrada o Salida; el programa entonces la lee o la
     mueve, así que revise antes la máquina.

   Si el proyecto tiene un archivo `src/globals.gvl` de un proyecto nuevo de 2.0.1, Compilar advierte que no lo lee:
   mueva su bloque `VAR_GLOBAL` a un archivo de texto estructurado de `src`, como `src/globals.st`
   ([Proyectos](../ide/projects.md)); ZPLC no cambia el archivo `.gvl`.

2. Anote los valores retentivos que necesita antes de grabar el firmware o cargar el programa. El primer arranque con el
   firmware nuevo y la primera carga de un programa compilado con 2.1 los descartan una vez cada uno, aunque el programa
   no haya cambiado. Para perderlos una sola vez, grabe el firmware y cargue la compilación nueva antes de iniciar el
   programa.
3. Grabe el firmware de la placa de 2.1.0, desde su imagen de versión o una compilación de este árbol
   ([Grabar el firmware](../guides/flash-firmware.md)). Los ajustes y los certificados de una placa que ejecutaba la
   2.0.1 se conservan. Después cargue la compilación nueva antes de iniciar el programa, como dice el paso 2.
4. Si la placa usa TLS verificado (MQTT, AWS o Azure), active el servidor de hora después de grabar: `zplc ntp enable`,
   también `zplc ntp server <nombre>` en una planta sin salida a internet, y después `zplc config save`, para que la placa
   lo conserve tras un reinicio. Una conexión TLS verificada comprueba las fechas del
   certificado y una placa no crea una credencial de Azure sin la hora; `zplc ntp sync` se rechaza mientras corre un
   programa. TLS está apagado en la Nucleo-H743ZI y la Arduino Opta hasta que su generador aleatorio tenga un registro en
   la placa.
5. Si un cliente MCP llama a `trace_get` solo con `scenarioId`, o lee `zplc://runtime/trace/{scenarioId}`, ahora recibe
   los cambios de la ejecución. Para obtener la traza completa como la respondía 2.0, llame a `trace_get` con
   `mode: "full"`. `mode: "full"` no acepta ninguna otra opción: una llamada que agrega `signals`, `watchSignals`,
   `limit`, `fromSample`, `fromMs`, `toMs` o `includeInputs` se rechaza con `MCP_INVALID_ARGUMENTS`.
6. Revise un programa que guarda `LEN`, `FIND`, `STRCMP`, `UPTIME` o `CYCLE_TIME` en un `REAL` o un `LREAL`, o que calcula
   con uno: el valor cambia y la compilación no da ningún error. El `INT` de `LEN`, `FIND` y `STRCMP` se convierte ahora
   como lo hace una variable `INT`, y el `DINT` de `UPTIME` y `CYCLE_TIME` como lo hace una variable `DINT`. En 2.0 el
   entero se guardaba como los bits de un `REAL`, así que `r := LEN(s)` daba un valor cercano a cero. Un programa que
   dependía de ese valor ya estaba mal.

La lista completa de cambios incompatibles, con qué escribir en lugar de cada forma, está bajo `Breaking changes` en
`CHANGELOG.md`.

## Límites conocidos

Cada límite dice el nivel de evidencia que tiene: host (pruebas en una computadora), QEMU, target, HIL (hardware en el
lazo) o manual.

- En FBD y en escalera la compilación rechaza `SEL` y `MUX` con entradas `STRING`; en texto estructurado sí seleccionan
  cadenas. Escriba un `IF` en texto estructurado. Evidencia: host.
- Un literal entero sin tipo tiene 32 bits, así que `ROL(16#8000, 1)` en un `WORD` da 0. Escriba `ROL(WORD#16#8000, 1)`
  para rotar dentro de 16 bits; lo mismo vale para `ROR`, `SHL` y `SHR`. Evidencia: host.
- Ninguna llamada puede leer un `VAR_OUTPUT` ni un `VAR_IN_OUT` de una `FUNCTION`; la compilación lo advierte en la
  declaración. Devuelva el valor como resultado, o use un `FUNCTION_BLOCK`. Queda para 2.2. Evidencia: host.
- Un `DATE` posterior al 19 de enero de 2038 se compara como anterior a uno de hasta ese día: `D#2040-01-01 > D#2037-01-01`
  es `FALSE`. `MAX`, `MIN` y `LIMIT` eligen mal por el mismo motivo, y ningún mensaje lo dice. `=` y `<>` son correctos, y
  también los días entre las dos fechas. La corrección está prevista para 2.2. Evidencia: host.
- ZPLC no envía a la placa la configuración de comunicación de un proyecto (Modbus, MQTT, Wi-Fi, nube), igual que en 2.0.1:
  una carga lleva el programa. Escríbala en la consola de la placa; vea [Conectividad](../runtime/connectivity.md). Una acción
  que la envíe está prevista para 2.2. Evidencia: host (leído en el código).
- Un escenario comprueba salidas BOOL y variables numéricas del programa, no textos; un texto le llega solo a través de la
  planta que maneja. Por el mismo motivo **Comprobar** de la lección `st-strings` lee solo `Fits` y `LineOk`: puede aprobar
  un programa que no arma el texto de la alarma. Compare su texto con la solución de referencia. Queda para 2.2. Evidencia:
  host (`lessonKnownLimits.test.ts`).
- En Windows el simulador no tiene los bloques Modbus ni MQTT, ni el bucle local (loopback), ni el enlace con el
  dispositivo, igual que en 2.0.1. Las lecciones que los necesitan (`modbus-coil-fbd`, `modbus-register-round-trip`,
  `mqtt-publish-subscribe`) lo dicen al abrirse y se ejecutan en Linux y macOS. Evidencia: host (leído en la configuración
  de compilación).
- La vista 3D de la planta no se ha comprobado en macOS: la máquina de pruebas alojada de macOS no tiene WebGL 2, y nadie la ha
  mirado todavía en una Mac. Evidencia: ninguna todavía.
- **Alimentar la placa desde la planta** está probado con una placa simulada, el simulador nativo (host) y las
  compilaciones para las placas (`cross-build`). La prueba en una placa física espera su registro de banco, y en Windows y macOS no está medido. Cada
  placa está en el nivel `cross-build`: compila, y ninguna placa tiene todavía un registro de hardware aprobado. Evidencia:
  host y `cross-build`; HIL pendiente.
- Detener, las cargas y las subidas por los enlaces serie, y las reglas de las herramientas de banco, están probados con
  la aplicación del firmware en una computadora; ninguna placa los ha probado todavía. Evidencia: host.
- El Asistente no lleva a cabo varios pasos por sí mismo; eso queda para 2.2. Un agente trabaja por el servidor MCP desde
  un cliente fuera de ZPLC. Evidencia: manual (una decisión de esta versión, no una medición).
- En español los proyectos iniciales conservan su nombre en inglés en la barra de título: el nombre de un proyecto es
  suyo una vez creado el proyecto, y ZPLC no lo traduce. Queda para 2.2. Evidencia: host (visto en capturas de
  pantalla, no medido).
- **Alimentar la placa desde la planta** necesita el enlace serie de la placa. No funciona por la red: el firmware no tiene un transporte
  de red para el enlace con ZPLC. Queda para una versión posterior. Evidencia: host (leído en el código). La prueba del enlace
  serie en una placa física está pendiente.
- En el modo de E/S de planta ZPLC lee los conteos de tardíos y rechazados de la placa y no los muestra; mostrarlos
  queda para 2.2. Consulte [qué puede ver mientras corre](../plant/io-mode.md#qué-puede-ver-mientras-corre). Evidencia:
  host (leído en el código); no se midió ninguna placa.
- **Buscar todas las referencias** no lee el mapa de la planta (`plant-map.json`): enumera los usos en los cinco lenguajes, el
  mapeo de E/S, la tabla de observación y los escenarios. Queda para 2.2. Evidencia: host (leído en el código).
- Un docente no puede fijar una ruta para una clase: ZPLC no tiene una lista de la clase. Diga a la clase qué ruta abrir
  en el inicio de Aprender y que elija **Continuar la ruta:**. Queda para 2.2. Evidencia: host (leído en el código).
- La vista del controlador no se abre en 2.1: ningún paso de la aplicación la muestra. Si vuelve se decide en 2.2.
  Evidencia: host (leído en el código; las capturas de pantalla no encuentran forma de abrirla).
- Con el destino Simulación, la Terminal dice "Use la conexión compartida de la barra de herramientas" junto a su propio
  **Conectar**, mientras que en simulación la barra de herramientas no tiene **Conectar**. Queda para 2.2. Evidencia:
  host (capturas de pantalla).
- Algunos nombres y lugares difieren para lo mismo: Red y Destino tienen una ruta de navegación y la del mapa de la
  planta no tiene ninguna, Configuración del proyecto dice **Guardar configuración** donde los editores dicen
  **Guardar la configuración**, y el inicio de Aprender ofrece **Continuar la ruta:** antes de aprobar ninguna lección.
  Queda para 2.2. Evidencia: host (capturas de pantalla).
- En las lecciones de planta, el documento bajo la vista 3D lista los controles de fallas y los de piezas antes de la
  línea de estado, así que en las lecciones de fallas ocupan más lugar que la planta. Queda para 2.2. Evidencia: host
  (capturas de pantalla de la aplicación empaquetada en Linux).
- En un peldaño de escalera, un bloque de función con más de tres salidas muestra dos de ellas y una marca como "+2" mientras
  corre, y una caja de función con cuatro operandos o más acorta sus nombres. **Propiedades del elemento** los tiene
  completos. Evidencia: host.
- **Observación** y el editor no muestran ningún valor para una enumeración que está dentro de un bloque de función o de
  una estructura; la fila de **Observación** lo dice. Una enumeración declarada en un programa o como global muestra su
  número. Evidencia: host.
- La vista inicial de la planta deja espacio alrededor de algunas escenas, y _Paletizado de tres ejes_ se abre descentrada.
  Mueva la cámara, o elija **Encuadrar la escena**. Queda para 2.2. Evidencia: host (capturas de pantalla).
- Después de `zplc config reset` y de un reinicio una placa deja de usar y de mostrar las claves del Wi-Fi, de MQTT y de
  Azure, y después de `zplc cert erase` ya no tiene el certificado ni la clave privada que usted cargó, pero los datos viejos
  pueden seguir legibles en su memoria para quien tenga la placa y un programador. Lo mismo vale para una clave que usted
  cambió por otra. El certificado y la clave que una placa recibió del aprovisionamiento de flota de AWS quedan enteros:
  ningún comando los quita. Antes de entregar una placa, cambie esas claves y revoque esos certificados: vea
  [Antes de entregar la placa a otra persona](../operations/shell.md#antes-de-entregar-la-placa-a-otra-persona). Vale para
  todas las placas. Borrar los datos viejos está previsto para la 2.2. Evidencia: host (una flash simulada); no se midió
  ninguna placa.
- En una ventana muy baja, una lista larga de archivos por recuperar puede ser más alta que la ventana, y el diálogo no se
  desplaza. Evidencia: host (leído en el código).
- En una lección en español el programa queda en inglés, incluidos sus nombres y comentarios. Es una decisión del curso.
  Evidencia: manual (una decisión del curso).
- No se miraron todos los estados de la interfaz: 119 estados de 55 superficies no tienen captura de pantalla, ni en un
  instalador ni en desarrollo: por ejemplo, un editor con un valor forzado o un despliegue en curso. Algunos necesitan una
  placa. Evidencia: ninguna sobre el aspecto de esos estados.

# Notas de la versión ZPLC 2.0.0

ZPLC 2.0 es una versión mayor nueva de la aplicación, el compilador y el runtime. Esta página dice qué puede hacer ahora,
qué deja de funcionar, los pasos para pasar desde 1.x y qué no se ha verificado. El registro técnico completo está en
`CHANGELOG.md` en el repositorio.

## Lo más destacado

- **Un curso dentro de la aplicación.** Aprender tiene 68 lecciones en español e inglés, una ruta de escalera que parte de
  cero y una modalidad de hardware para la Raspberry Pi Pico y la ESP32-S3-DevKitC-1.
- **Páginas de lectura con un laboratorio dentro.** Las lecciones de escalera abren una página sobre el banco de trabajo que
  puede probar sin salir de ella.
- **Cajas de función en escalera.** Las comparaciones, las operaciones matemáticas y otras funciones van en un peldaño con
  cables EN y ENO.
- **Un simulador que sigue al destino.** El mismo núcleo de planificación corre en su computadora y en el firmware.
- **Cinco lenguajes, un solo bytecode.** Texto estructurado, lista de instrucciones, escalera, diagrama de bloques de
  función y diagrama funcional secuencial se compilan a un único formato.
- **Documentación en la que puede confiar.** Los nombres de funciones, ajustes, comandos de shell, rutas de archivo, cifras y ejemplos de código del sitio los comprueba CI contra el
  repositorio, en español y en inglés.

## Qué cambió para usted

### Modo de lectura de Aprender y la ruta de escalera

Aprender ahora enseña en dos pasos. Una lección que tiene una **página de lectura** la abre primero, sobre el banco de trabajo: una explicación breve, dibujos de peldaños de escalera y un **laboratorio de prueba**.
**Practicar** cierra la página y abre la lección junto al editor, **Volver al curso** regresa al inicio de Aprender, y
**Volver a leer** en el panel de la lección trae la página de nuevo.

![La ruta de escalera del inicio de Aprender, con su primera lección lista para iniciar](/img/screens/learn-path-es.png)

La **ruta de escalera**, llamada _Diagrama de escalera desde cero_, es la primera ruta del inicio de Aprender. Es un curso
completo para quien nunca programó un PLC: qué es un PLC, el ciclo de escaneo, contactos y bobinas, serie y paralelo, set y
reset, temporizadores, flancos y contadores, secuencias, bloques de función, diagnóstico en el simulador y un proyecto
final, una estación de empaque. Cada lección de la ruta tiene una página de lectura.

![La página de lectura de la primera lección: una explicación, con el laboratorio más abajo](/img/screens/learn-reading-es.png)

El laboratorio es una simulación pequeña dentro de la página. No hace nada por sí solo: usted pulsa **Ejecutar**, luego
mantiene pulsado un botón o mueve un interruptor, y ve el flujo de energía por los peldaños, las lámparas y un diagrama de
tiempos. Corre con la compilación WebAssembly del mismo runtime que el simulador, así que es un resultado de host.

![El laboratorio de prueba de la primera lección, en marcha, con la luz del pórtico encendida](/img/screens/learn-lab-es.png)

Usted sigue practicando en el editor, donde **Comprobar** lo califica: ejecuta su programa guardado con el escenario de la
lección. Vea [Aprender](../learn/index.md) y el [esquema del curso](../learn/course-outline.md).

### Cajas de función en escalera

Un peldaño de escalera ahora puede contener funciones IEC como cajas con **EN** y **ENO**: comparaciones, operaciones
matemáticas y escalado, entre otras. EN es la energía que llega a la caja y ENO es la energía que sale de ella. Usted elige
una caja del grupo **Funciones** de la paleta, enlaza sus operandos a variables y ve cada operando, la salida y ambos cables
en vivo mientras monitorea. Varias cajas pueden escribir una misma variable. La [referencia de escalera](../reference/language-ld.md#cajas-de-función)
tiene la lista y las reglas.

![Un peldaño del proyecto de la lección de comparar y calcular, con cajas de función ADD y MOVE en el editor](/img/screens/ld-function-box-es.png)

### La aplicación

- **ZPLC guarda su trabajo y le dice qué pasó.** Conserva una copia de cada archivo modificado y se la ofrece de vuelta
  después de una falla, muestra cada resultado de compilación, guardado, carga y prueba como una notificación que abre sus
  detalles, puede cancelar una operación larga y recuerda las preferencias que usted fijó. Un proyecto se exporta a un único
  archivo y se importa de vuelta byte por byte.
- **El árbol del proyecto hace más.** Nueva carpeta, renombrar, mover y duplicar conservan las pestañas y los puntos de
  interrupción abiertos, un cambio hecho fuera de ZPLC se detecta, y una carpeta de bloques de biblioteca se ofrece a todos
  los editores.
- **Las placas se describen una sola vez.** `firmware/app/boards/boards.json` contiene los canales, las direcciones y los
  valores seguros de cada placa. El editor de asignación de E/S lo lee, y una variable en una dirección que la placa no tiene
  es un error de compilación.
- **Un asistente que propone y una persona que decide.** El asistente de IA opcional y el servidor MCP pueden leer su
  proyecto y proponer cambios en un conjunto de cambios candidato, que usted revisa y guarda. No pueden grabar, cargar,
  forzar un valor, iniciar ni detener un programa, abrir un puerto serie ni ejecutar una consola ([IA y MCP](../guides/ai-and-mcp.md)).
- **ZPLC le avisa de una versión más reciente.** Con la comprobación opcional activada, un aviso descartable nombra la
  versión. No se descarga ni se instala nada.

### El lenguaje y la simulación

- **El lenguaje es más correcto.** `LREAL` y los enteros de 64 bits funcionan, las estructuras, las enumeraciones y los
  arreglos conservan su ancho declarado, las cadenas ya no modifican sus argumentos, los temporizadores y contadores siguen
  IEC 61131-3, y una compilación indica a qué elemento de un archivo IL, de escalera, FBD o SFC se refiere un mensaje.
- **La simulación se acerca más al destino.** Corren tareas de intervalos distintos, cada una liberada en su propio
  intervalo, se cuenta un plazo incumplido, cualquier entrada del programa en ejecución puede fijarse o forzarse, y los
  valores `VAR RETAIN` se conservan de una ejecución a la siguiente.
- **La simulación recurre al motor del navegador.** Cuando el runtime nativo no puede iniciar, ZPLC ejecuta el mismo núcleo
  compilado a WebAssembly. La barra de estado dice **WASM fallback · degraded** y enumera lo que le falta.
- **Las pruebas de escenario dan la misma respuesta en todas partes.** La aplicación, la línea de comandos y el servidor MCP
  las ejecutan igual, y la pestaña **Enclavamientos** enumera qué pares de salidas se afirma que nunca están activas a la vez.
- **Un proyecto declara el valor seguro de una salida**, y la compilación lo lleva junto con el programa.

### Placas y versiones

- **Un controlador es seguro por defecto en una red de planta.** MQTT está desactivado hasta que un operador nombra un
  broker, TLS verifica el certificado, ningún comando imprime una credencial, y ningún mensaje de Modbus, MQTT o un servicio
  de nube puede iniciar ni detener el programa, fijar un forzado ni cargar un programa.
- **Una versión incluye el firmware de cada placa**, con su suma de verificación y el nivel de evidencia de su placa. En
  **Configuración del proyecto**, **Destino**, ZPLC muestra la imagen de su placa y los pasos para grabarla. ZPLC no graba:
  lo hace usted.
- **Los paquetes de Linux le permiten abrir el puerto serie de una placa**, mediante una regla udev para las placas cuyo
  identificador USB está registrado.
- **Las versiones las hace un canal que usted puede leer.** Un ensayo ejecuta todo y no publica nada, las notas dicen qué
  comprobación pasó cada archivo, y cada archivo tiene una suma de verificación y una atestación de compilación.
- **La documentación se reescribió.** Una página para cada tarea, un tutorial con una captura real de cada paso, guías de
  Modbus, MQTT y Sparkplug B, los bloques de nube, asignación de E/S, forzado de valores, valores retentivos, pruebas de
  escenario, archivos de proyecto, la línea de comandos, depuración, IA y MCP, y adaptación a otras placas. Las páginas de referencia se
  generan a partir del código fuente.

## Cambios incompatibles

- **Recompile todos los programas y vuelva a grabar todas las placas.** El contrato binario tiene un contador de borrador, y
  el cargador, el runtime, la consola del firmware y la aplicación rechazan un programa o una imagen de firmware de otro
  borrador, indicando ambos números.
- **Un `VAR_IN_OUT` de un bloque de función se pasa por referencia.** Un bloque llamado sin enlazarlo falla; recompile los
  programas que lo declaran.
- **Las tareas de evento e interrupción hacen fallar la compilación.** Una tarea con `trigger` `event` o `interrupt` es un
  error en su definición en `zplc.json`; use `cyclic`.
- **El broker MQTT predeterminado ya no existe.** Un controlador que dependía de `test.mosquitto.org` tiene MQTT
  desactivado hasta que su operador nombre un broker, y el transporte predeterminado es TLS en el puerto 8883 con el
  certificado verificado.
- **El archivo de placas se movió.** `supported-boards.v1.5.0.json` se reemplaza por `firmware/app/boards/boards.json`.
- **Un texto ya no se convierte en un número, un `BOOL` ni un tiempo**, y un índice constante de arreglo fuera de los
  límites es un error de compilación. Los programas que dependían de alguno de los dos ahora no compilan, indicando la línea.
- **Recompilar descarta los valores retentivos**, porque un programa que difiere en un byte tiene otra identidad. El runtime
  de 2.0.0 y 2.0.1 no advierte un programa cambiado cuyo código tiene el mismo tamaño
  ([Variables retentivas](../guides/retained-variables.md#3-qué-descarta-los-valores)).
- **No hay una versión alojada para navegador.** ZPLC es la aplicación de escritorio. El recurso de WebAssembly del
  simulador se mantiene.
- **Una falla se retiene tras 3 plazos incumplidos consecutivos en lugar de 1** en todos los runtimes
  (`CONFIG_ZPLC_DEADLINE_MISS_LIMIT`; fíjelo en 1 para el comportamiento anterior).

## Migración desde 1.x

1. Recompile todos los programas con esta versión y vuelva a grabar todas las placas con firmware de la misma versión.
2. Ejecute `zplc-cli migrate-preview` en un proyecto de versión 1 y lea la diferencia antes de aceptarla:
   [Migrar un proyecto v1](../ide/migration-v1-to-v2.md).
3. Nombre el broker MQTT de cada controlador que usaba el valor predeterminado anterior e instale su certificado de CA, o
   fije el transporte que necesite.
4. Cambie una tarea que usaba `event` o `interrupt` por una tarea cíclica.
5. Lea el archivo de placas desde `firmware/app/boards/boards.json` en cualquier herramienta suya que leía el archivo con
   versión.
6. El producto se llama ZPLC, y la aplicación guarda sus datos en una carpeta llamada `ZPLC`. En el primer inicio copia una
   sola vez la carpeta de las versiones candidatas (`ZPLC IDE`) y deja la carpeta antigua en su lugar. Quizá deba volver a
   escribir la clave guardada de un asistente de IA.
7. Los archivos de instalación se llaman `zplc-<versión>-<so>-<arquitectura>`: [Instalar ZPLC](../getting-started/install.md).

## Problemas conocidos

- **Ninguna placa se ha grabado, arrancado ni ejecutado.** Todas las placas están en el nivel `cross-build`, y nada está
  verificado en un dispositivo físico ([Compatibilidad de hardware](../reference/capabilities-evidence.md)). Los pasos de
  [Su primera placa](../tutorials/first-board.md) no se han ejecutado.
- **Ningún intercambio de comunicación se probó con un dispositivo, un broker o un servicio reales.** Los bloques Modbus,
  MQTT, Sparkplug B y de nube se probaron contra sustitutos y servidores de loopback, y ningún bloque de nube se verificó
  contra un servicio. El protocolo de enlace de los bloques de comunicación y la separación de las cuatro áreas de datos de
  Modbus no son definitivos.
- **Los valores retentivos** están demostrados solo en el host, `native_sim` y el simulador; todo perfil de placa incluido activa la persistencia, y ninguna placa se ha medido.
- **TLS está desactivado en la Nucleo-H743ZI y en la Arduino Opta** hasta que su generador de números aleatorios se verifique
  en la placa, así que allí MQTT corre sobre TCP sin cifrar.
- **El runtime del navegador está degradado.** Se ejecutó en un solo motor, su temporización es la del navegador, sus
  bloques de comunicación responden `STATUS` 10 y no tiene puerto serie ni pines ([Runtime del navegador](../runtime/browser-runtime.md)).
- **Los instaladores no están firmados.** Windows le pide confirmar el primer inicio y macOS necesita **Open Anyway**
  ([Instalar ZPLC](../getting-started/install.md)).
- **Ninguna ejecución alojada inició los instaladores.** El flujo de publicación instala o monta e inicia cada formato
  de instalador en su propio sistema antes de crear el borrador, pero todavía no lo ejecutó ninguna ejecución alojada.
- **No se midieron los tiempos en ninguna placa**, y ZPLC no es un PLC de seguridad.

## Límites de la evidencia

- La evidencia de host, de simulación, de compilación cruzada y de flujos de trabajo no establece resultados de banco,
  tiempos del destino, comportamiento eléctrico, calificación de placas ni certificación de seguridad.
- Los artefactos de Linux tienen suma de verificación y atestación; no están firmados.
- La IA y MCP no inician acciones de grabar, cargar, forzar, RUN/STOP, recuperación, puerto serie en bruto ni consola.
- Una afirmación de hardware necesita una prueba física trazable de la placa y del commit exacto: compilación, grabado,
  identidad y hash, carga, un escenario de referencia, reinicio y persistencia, salidas seguras y tiempos. Vea
  [Hardware en el lazo](../development/hardware-in-the-loop.md).

No deduzca equivalencia de funciones, rendimiento de tiempos ni seguridad física a partir de esta página ni de la presencia
de código fuente.

Lo que ZPLC no hace, y qué probar antes de que maneje una máquina: [Seguridad y limitaciones](../safety-and-limitations.md).
