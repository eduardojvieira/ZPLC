// Los textos en español de la página principal y de la página de descarga, con el trato de usted (./en.js, ./index.js).
export default {
  languages: 'Idioma',
  download: 'Descargar ZPLC',
  learn: 'Aprender en ZPLC',

  home: {
    metaTitle: 'ZPLC: programe un PLC y vea cómo obedece una máquina simulada',
    metaDescription:
      'ZPLC es un PLC libre y gratuito que empieza en su computadora: cinco lenguajes IEC 61131-3, una planta simulada en 3D y un ' +
      'curso desde cero, en una sola aplicación.',
    title: 'Programe un PLC y vea cómo obedece una máquina simulada.',
    lead:
      'ZPLC es un PLC libre y gratuito que empieza en su propia computadora: cinco lenguajes IEC 61131-3, una planta simulada en 3D y ' +
      'un curso desde cero.',
    board: 'El mismo programa se puede llevar a una placa suya, para probarlo.',
    boardLink: 'Su primera placa',
    stillAlt:
      'La primera máquina simulada del curso: una cinta transportadora con un pulsador de arranque, un sensor y un emisor de piezas.',
  },

  run: {
    label: 'Una ejecución de ZPLC, grabada en su simulador',
    program: 'El programa, en escalera',
    plant: 'La planta simulada',
    note: 'Una ejecución grabada en ZPLC',
    programAlt:
      'El editor de escalera de ZPLC con los cuatro peldaños del programa: Start activa Running, EyeFar lo borra, Run sigue a ' +
      'Running y Start pone una caja en la cinta. Cada contacto y cada bobina muestra su valor.',
    plantAlt: 'La planta simulada en 3D: una cinta transportadora con un pulsador de arranque en un extremo y un sensor en el otro.',
    play: 'Pulsar Start',
    again: 'Repetir',
    stop: 'Detener',
    slider: 'Momento de la ejecución',
    signals: { Start: 'pulsador', EyeFar: 'sensor', Run: 'cinta' },
    moments: {
      start: 'Al pulsar Start, el peldaño 1 activa Running y el 4 pone una caja en la cinta.',
      moving: 'Se suelta Start. Running sigue activo y el peldaño 3 mantiene la cinta en marcha.',
      stopped: 'La caja llega a EyeFar. El peldaño 2 borra Running y la cinta se detiene.',
    },
    invite: 'Ahora escriba uno suyo:',
    inviteLink: 'descargue ZPLC',
  },

  // el mismo video en una página de la documentación
  motion: {
    caption:
      'La planta de la primera lección de planta, movida por su programa en escalera. Una ejecución grabada en ZPLC, a velocidad real.',
    play: 'Reproducir',
  },

  steps: {
    title: 'Su primer programa, paso a paso',
    lead: 'No necesita placa ni experiencia.',
    label: 'Los pasos, como un diagrama funcional secuencial',
    path: [
      { title: 'Descargar ZPLC', text: 'Un instalador trae los editores, el simulador y el curso.', then: 'instalado' },
      {
        title: 'Abra la primera lección',
        text: 'Elija Aprender en la aplicación, lea una página y pulse Practicar. El programa se abre junto a la guía.',
        then: 'programa abierto',
      },
      {
        title: 'Cambie un número y ejecute',
        text: 'Una lámpara simulada parpadea, y cada línea muestra los valores de sus variables.',
        then: 'la lámpara parpadea',
      },
      {
        title: 'Pulse Comprobar',
        text: 'Repite la lección con su programa. Si un momento está mal, le dice cuándo y qué esperaba.',
      },
    ],
    pictureAlt:
      'ZPLC después de aprobar la primera lección con Comprobar: el programa a la izquierda y, a la derecha, la guía, que ' +
      'la da por aprobada.',
    picture: 'El paso 3, en la aplicación.',
    condition: 'Condición:',
    choose: 'Después, tome una de dos ramas',
    plant: {
      when: 'aprobada, sin placa',
      title: 'Ponga en marcha una planta en 3D',
      text: 'El curso sigue con cintas, elevadores, un tanque y un almacén, todo simulado.',
      link: 'Ver las 21 escenas',
      then: 'máquina en marcha',
    },
    board: {
      when: 'aprobada, con una placa',
      title: 'Pruébelo en su placa',
      text: 'Póngale el runtime, cargue su programa y cuéntenos cómo le fue. Lo que usted encuentre decide qué mejoramos.',
      link: 'Su primera placa',
      report: 'Enviar un informe',
      then: 'informe enviado',
    },
    back: 'Volver al paso 0, con un programa suyo',
    boards: 'El runtime se compila para siete placas. ¿Está la suya?',
  },

  machines: {
    title: '21 máquinas simuladas esperan un programa',
    lead: 'Elija una y lea su tarea y sus señales. El programa lo escribe usted, en cualquiera de los cinco lenguajes.',
    choose: 'Elija una máquina',
    all: 'Las 21 máquinas',
    tells: 'La máquina informa',
    takes: 'Usted ordena',
    alt: 'La planta simulada en 3D:',
    page: 'La página de esta máquina',
    names: {
      'colour-separation': 'Separación por color',
      'balanced-production-line': 'Línea de producción',
      'stacker-crane-warehouse': 'Almacén',
      'three-axis-palletizing': 'Paletizado',
      'tank-level-control': 'Nivel de un tanque',
    },
    tasks: {
      'colour-separation': 'Aparte las piezas rojas y deje seguir las azules.',
      'balanced-production-line': 'Haga tantas tapas como bases, con una máquina más rápida que la otra.',
      'stacker-crane-warehouse': 'Guarde cada caja en su lugar y traiga la que le pidan.',
      'three-axis-palletizing': 'Tome cada caja y colóquela en el palé, con tres ejes.',
      'tank-level-control': 'Mantenga el nivel en la consigna mientras cambia el desagüe.',
    },
  },

  inside: {
    news: {
      title: 'Nuevo en {version}',
      rows: [
        {
          title: 'Una planta en 3D',
          text: 'Cintas, sensores, elevadores y estaciones responden a su programa, y la lección se califica con el modelo de la planta.',
        },
        {
          title: 'Rutas por el curso',
          text: '113 lecciones en 20 módulos, con rutas en escalera y en texto estructurado, desde cero y con las plantas simuladas.',
        },
        {
          title: 'Agentes que comprueban antes',
          text: 'Por MCP, un asistente escribe archivos que pasan su comprobación y depura en una simulación propia.',
        },
      ],
      link: 'Novedades de {version}',
    },
    build: {
      title: 'Si usted ya construye controladores',
      rows: [
        {
          title: 'Cinco lenguajes, un proyecto',
          text: 'Escalera, texto estructurado, bloques de función, diagramas secuenciales y lista de instrucciones.',
        },
        {
          title: 'Deténgase donde quiera',
          text: 'Un punto de interrupción en una línea, un peldaño, un bloque o un paso, y los valores de ese ciclo.',
        },
        {
          title: 'Pruebas que repiten un escenario',
          text: 'Las entradas en el tiempo y las salidas que espera, en la aplicación o en un trabajo de CI.',
        },
        { title: 'Un microcontrolador propio', text: 'El núcleo es C99 portable. Un port son 18 funciones.' },
      ],
    },
  },

  close: {
    title: 'El próximo programa puede ser el suyo',
    text: 'ZPLC es libre y gratuito, con licencia MIT, para Windows, macOS y Linux.',
    links: { source: 'Código fuente', contributing: 'Cómo contribuir', discussions: 'Foro' },
  },

  downloadPage: {
    metaTitle: 'Descargar ZPLC',
    description: 'Instaladores de ZPLC para Windows, macOS y Linux.',
    title: 'Descargar ZPLC',
    versionLabel: 'Versión',
    lead: 'La aplicación de escritorio: los editores de los cinco lenguajes, el compilador, el simulador y el curso. Libre y gratuita.',
    detectedLabel: 'Para este equipo',
    undetected: 'Elija su sistema en la lista de abajo.',
    macChooser: '¿No sabe qué Mac tiene? Menú Apple, Acerca de esta Mac: un chip llamado Apple M es Apple silicon.',
    otherSystems: 'Otros sistemas',
    notes: {
      windows:
        'El instalador no está firmado con un certificado de pago, así que SmartScreen pregunta antes de ejecutarlo: elija More info y ' +
        'luego Run anyway. Donde Smart App Control está activado, Windows lo bloquea.',
      macos:
        'La aplicación está firmada solo ad hoc, así que macOS pregunta la primera vez que la abre: elija Done y luego Open Anyway en ' +
        'System Settings, Privacy & Security.',
      linux:
        'El .deb y el .rpm traen las bibliotecas que ZPLC necesita y la regla de los puertos serie de tres placas: Raspberry Pi Pico, ' +
        'RP2040-Zero y ESP32-S3-DevKitC-1. Use el AppImage solo cuando ningún paquete sirva en su distribución.',
    },
    firstLaunch: { windows: 'Primer inicio en Windows', macos: 'Primer inicio en macOS', linux: 'Instalar en Linux' },
    systems: {
      'win-x64': 'Windows, Intel o AMD',
      'win-arm64': 'Windows en ARM',
      'mac-arm64': 'macOS, Apple silicon',
      'mac-x64': 'macOS, Intel',
      'linux-x64': 'Linux, Intel o AMD',
      'linux-arm64': 'Linux en ARM',
    },
    formats: {
      setup: 'Instalador',
      portable: 'Portable, sin instalar',
      dmg: 'Imagen de disco',
      zip: 'Archivo zip',
      deb: 'Debian, Ubuntu',
      rpm: 'Fedora',
      appimage: 'AppImage, otras distribuciones',
    },
    after: {
      title: 'Cuando esté instalado',
      lead: 'No necesita placa ni experiencia.',
      label: 'Los pasos después de la descarga, como un diagrama funcional secuencial',
      then: 'aprobada',
      more: 'Después, tome una de dos ramas',
    },
    all: { title: 'Todos los instaladores', system: 'Sistema', files: 'Archivos' },
    verify: {
      title: 'Compruebe el archivo',
      text: 'Cada archivo de la versión figura con su hash SHA-256 en',
      how: 'Cómo comprobar una descarga',
      anchor: 'verificar-la-descarga',
    },
    more: {
      title: 'También en la versión',
      text:
        'La herramienta de línea de comandos y el servidor MCP de cada sistema, las imágenes de firmware de las placas y la lista de ' +
        'materiales de software están en la página de la versión.',
      link: 'La versión en GitHub',
    },
  },
};
