import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import { CAPTURED, landingCaptures } from './captures';

// The text of the landing page, in English and in Spanish. Every claim here is backed by a file of the repository; the list
// is in docs/design/content-outline.md. tools/docs/check_capability_claims.ts and tools/ci/product-name.ts read this file.
// A span between backticks is a literal identifier and is set in code.

export const releasesUrl = 'https://github.com/eduardojvieira/ZPLC/releases';
const repositoryUrl = 'https://github.com/eduardojvieira/ZPLC';
const boardReportUrl = 'https://github.com/eduardojvieira/ZPLC/issues/new?template=board_report.yml';

const languageIds = ['st', 'il', 'ld', 'fbd', 'sfc'];

// The groups of the hardware abstraction layer (firmware/lib/zplc_core/include/zplc_hal.h, grouped as in
// docs/docs/runtime/port-interface.md), with the number of functions of each. The last group is optional: the portable core
// does not call it. The words of each terminal are in the locales below, in the same order.
const halGroups = [
  { key: 'clock', size: 2 },
  { key: 'io', size: 4 },
  { key: 'storage', size: 3 },
  { key: 'locks', size: 4 },
  { key: 'life', size: 3 },
  { key: 'network', size: 2, optional: true },
];

// The modules of the course (packages/zplc-ide/lessons/*/lesson.json: `module` and `level`; titles from
// docs/docs/learn/course-outline.md, shortened). Modules 0 to 3 are foundation, 4 to 7 intermediate, 8 to 19 advanced.
const moduleLevels = [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2];

// The links of the hero, in the order of its labels: the install of each system, the first lesson of the course (module 0)
// and the page of what the release adds.
const heroLinks = ['/download', '/docs/learn/lessons/first-blink-simulation', '/docs/release-notes/whats-new'];

/** The version a page names, major.minor of the release tag, as docusaurus.config.js computes the label of the docs (PUB-005). */
export function versionLabel(tag) {
  return tag.replace(/^v/, '').split('.').slice(0, 2).join('.');
}

// The simulated plants of the course (LESSON_PLANTS in packages/zplc-ide/src/learn/lessonPackage.ts) and the generated
// illustration of each (docs/static/img/generated/README.md).
const plantIds = [
  { id: 'G1', key: 'tank' },
  { id: 'G2', key: 'conveyor' },
  { id: 'G3', key: 'motor' },
  { id: 'G4', key: 'crossing' },
];

const landingPageContent = {
  en: {
    home: {
      metaTitle: 'ZPLC: an open IEC 61131-3 PLC for many microcontrollers',
      metaDescription:
        'ZPLC is an open IEC 61131-3 PLC. A portable C99 core and a small hardware layer carry one program to many ' +
        'microcontrollers. Five languages, a simulator and a debugger, and a free course that teaches PLC programming.',
    },
    // The terms of spec 014 section 2: what ZPLC is, its four legs, and the level of what is verified.
    hero: {
      title: 'From a first rung of Ladder to a board that controls a machine.',
      lead:
        'ZPLC is one free tool for the whole way: learn PLC programming, write the program, watch it run a simulated machine, ' +
        'then take it to a low-cost microcontroller. At every step it says what has been verified, and at what level.',
      legs: [
        {
          title: 'Learn',
          text: 'A course inside the application, in the five IEC 61131-3 languages, that checks every program you write.',
        },
        { title: 'Program', text: 'An editor for each of the five languages, the compiler, and an assistant that works on your project.' },
        {
          title: 'Simulate and check',
          text: 'A plant in 3D reacts to your program, and scenario tests grade it the same way on every run.',
        },
        {
          title: 'Take it to hardware',
          text:
            'The runtime builds for low-cost microcontrollers, and a connected board can drive the simulated plant. The board ' +
            'builds are cross-build only: no run on a physical board is recorded yet.',
        },
      ],
      whatsNew: {
        title: 'What {version} adds',
        items: [
          'A plant in 3D: 21 scenes of conveyors, sensors, lifts, manipulators and stations that react to your outputs. A lesson ' +
            'is graded from the plant model, never from pixels.',
          'Four paths through the course: Ladder diagram from zero (26 of the lessons), Structured Text from zero (33 of them), ' +
            'and Structured Text (23) and Ladder diagram (14) on the simulated plants.',
          'The Guide beside your program leads a lesson stage by stage, and when Check fails it offers to open the test results ' +
            'that say why.',
          'Over MCP, an AI agent can write project files that pass their check first, and debug in a simulation private to it. It ' +
            'still never forces a value, flashes, deploys, or starts or stops a program on a board.',
          'Feed the board from the plant: a connected board whose firmware offers plant I/O runs against the simulated plant. It ' +
            'is tested with a fake board, the simulator and the board builds; a run on a physical board is not recorded yet.',
          'The installer carries the MCP server, `zplc-mcp`.',
        ],
      },
      links: ['Install on Windows, macOS or Linux', 'Start the first lesson', "What's new in {version}"],
      plantAlt:
        'The first plant of the course in 3D: a belt conveyor with a part emitter, a start push button and an optical sensor at ' +
        'the far end, each labelled with the variable it is wired to.',
    },
    paths: {
      label: 'Two equal ways in',
      build: {
        title: 'Build a controller',
        text: 'Write a program, test it in the simulator, then compile the runtime for a board of your choice.',
        action: 'Download ZPLC',
        note: 'Installers for Windows, macOS and Linux.',
        more: 'Get started',
      },
      learn: {
        title: 'Learn PLC programming',
        text: 'Take 113 lessons in 20 modules, starting from zero, in the same application. Every lesson checks the program you write.',
        action: 'Start learning',
        note: 'The course is in English and Spanish.',
        more: 'For educators',
      },
    },
    portability: {
      title: 'One program, many microcontrollers',
      lead:
        'The core that executes your program is plain C99, and everything it needs from a chip sits behind one small hardware ' +
        'layer. Today the program has run in the simulator on your computer. The board builds are cross-build only: they compile ' +
        'and fit their memory budget, and nobody has run a program on a board yet.',
      wiring: {
        label: 'One program, one core, three targets',
        program: { name: 'Your program', text: 'ST · IL · LD · FBD · SFC' },
        runtime: { name: 'ZPLC runtime', text: 'The same portable C99 core for every target.' },
      },
      platforms: [
        {
          name: 'Zephyr RTOS',
          text: 'Seven board profiles on RP2040, STM32 and ESP32-S3 chips. Cross-build only: no program has run on any of them.',
          to: '/docs/reference/boards',
        },
        {
          name: 'FreeRTOS',
          text: 'A second RTOS port. It is shown on a simulator only, and a CI job runs the port conformance suite on it.',
          to: '/docs/runtime/port-interface',
        },
        {
          name: 'Your computer',
          text: 'The simulator inside the ZPLC application, for Windows, macOS and Linux. This is where programs run today.',
          to: '/docs/guides/simulate-and-debug',
        },
      ],
      port: {
        title: 'Bring a microcontroller of your own',
        text:
          'Porting means writing the 18 functions of the hardware layer: clock, inputs and outputs, storage, locks, log and ' +
          'life cycle, plus an optional network pair. The conformance suite then checks the instructions, the scheduler, the ' +
          'I/O and the storage on your port.',
      },
      links: [
        { label: 'Port to a board', to: '/docs/guides/port-to-a-board' },
        { label: 'Port interface', to: '/docs/runtime/port-interface' },
      ],
      strip: {
        title: 'The hardware layer (HAL)',
        count: '18 functions, 2 optional',
        groups: {
          clock: { label: 'Clock', terminals: ['tick', 'sleep'] },
          io: {
            label: 'Inputs and outputs',
            terminals: ['digital in', 'digital out', 'analog in', 'analog out'],
          },
          storage: { label: 'Storage', terminals: ['save', 'load', 'delete'] },
          locks: { label: 'Locks', terminals: ['create', 'lock', 'unlock', 'destroy'] },
          life: { label: 'Log and life cycle', terminals: ['log', 'start', 'shut down'] },
          network: { label: 'Network, optional', terminals: ['start network', 'IP address'] },
        },
      },
    },
    boards: {
      title: 'Seven boards, all at the cross-build level',
      lead:
        'Each board profile builds on every change and fits its flash and RAM budget. That is the whole evidence: not one of ' +
        'them has run a program on hardware yet. Two are the learner boards of the course. If you try one, tell the project.',
      artAlt: 'Illustration: generic microcontroller boards of different sizes on one DIN rail, wired to one terminal block.',
      columns: { board: 'Board', target: 'Zephyr target', network: 'Network' },
      learner: 'Course board',
      report: 'Tried a board? Report what happened, with the firmware image you built.',
      links: [
        { label: 'All boards', to: '/docs/reference/boards' },
        { label: 'Report your board', href: boardReportUrl },
      ],
    },
    languages: {
      title: 'Five languages, each with its own editor',
      lead:
        'IEC 61131-3 defines two text languages and three graphical ones. ZPLC gives each its editor, and all five compile to ' +
        'the same bytecode, so you pick the language that fits the job.',
      tabsLabel: 'IEC 61131-3 languages',
      // the text of each editor capture, in the order of the items; shown only once captures.js lists the capture
      alts: [
        'The Structured Text editor of ZPLC with the Blinky example.',
        'The Instruction List editor of ZPLC with the Blinky example.',
        'The Ladder Diagram editor of ZPLC with the Blinky example: four rungs and a toolbox of contacts and coils.',
        'The Function Block Diagram editor of ZPLC with the Blinky example: two timers and logic gates.',
        'The Sequential Function Chart editor of ZPLC with the Blinky example.',
      ],
      features: [
        {
          title: 'Completion and navigation',
          text: 'Structured Text offers completion, go to definition, find references and rename across the project.',
        },
        { title: 'Diagrams from the keyboard', text: 'You can place and wire rungs, blocks and steps without touching the mouse.' },
        { title: 'One command palette', text: 'Press Ctrl+Shift+P and search for any command of the application.' },
      ],
      items: [
        {
          code: 'ST',
          name: 'Structured Text',
          text: 'A text editor for the Pascal-like language. While the program runs, each variable shows its value beside its line.',
          reference: 'Structured Text reference',
        },
        {
          code: 'IL',
          name: 'Instruction List',
          text: 'The assembly-like language in the same text editor, with breakpoints on a line and values to watch and force.',
          reference: 'Instruction List reference',
        },
        {
          code: 'LD',
          name: 'Ladder Diagram',
          text: 'Build rungs from the toolbox or the keyboard. While the program runs, each rung shows the values that flow through it.',
          reference: 'Ladder Diagram reference',
        },
        {
          code: 'FBD',
          name: 'Function Block Diagram',
          text: 'Place blocks on a canvas and wire them, with the mouse or the keyboard. Online values appear on the wires while it runs.',
          reference: 'Function Block Diagram reference',
        },
        {
          code: 'SFC',
          name: 'Sequential Function Chart',
          text: 'Draw steps, transitions and actions, and edit them from the keyboard. The chart marks the active steps while it runs.',
          reference: 'Sequential Function Chart reference',
        },
      ],
    },
    debug: {
      title: 'Test it on your computer first',
      // the capture of the simulator, shown only once captures.js lists it
      shotAlt:
        'The ZPLC application running the first lesson of the plant path in the simulator: the program with its live values ' +
        'beside the plant in 3D.',
      caption: 'The first plant lesson in the simulator: live values on the code, and the plant moving beside it.',
      lead:
        'The simulator is the ZPLC runtime itself, compiled for your computer and bundled with the application. Run a program, ' +
        'stop it where you want, step through it and read every value. You need no board on the desk.',
      rungs: [
        {
          title: 'A breakpoint in any language',
          text:
            'Stop on a line of Structured Text or Instruction List, a ladder rung, a function block or a step of a chart, and read ' +
            'the values of that scan.',
          link: 'Simulate and debug',
          to: '/docs/guides/simulate-and-debug',
        },
        {
          title: 'One scan at a time',
          text: 'Pause between scans, step a single cycle, then resume from the point where the program stopped.',
          link: 'Pause, step and resume',
          to: '/docs/ide/features#pause-resume-step-and-stop',
          timing: true,
        },
        {
          title: 'Watch and force',
          text: 'Show a variable as decimal, hexadecimal, binary or time. A forced value stays marked as forced until you release ' + 'it.',
          link: 'Force a value',
          to: '/docs/guides/force-values',
        },
        {
          title: 'A faceplate for the inputs',
          text:
            'Each input of the program gets a switch, a push button or a slider under its own name. What you change reaches the ' +
            'program on the next scan.',
          link: 'Live I/O',
          to: '/docs/ide/features#live-io',
        },
        {
          title: 'Tests that replay a scenario',
          text: 'Write the inputs over time and the outputs you expect. Run them from the Tests activity, or with `zplc-cli` in a CI job.',
          link: 'Scenario tests',
          to: '/docs/guides/scenario-tests',
        },
      ],
      timing: {
        caption: 'One scan: read the inputs, run the tasks, write the outputs. Not to scale.',
        rows: ['Read inputs', 'Run tasks', 'Write outputs'],
      },
    },
    learn: {
      title: 'Learn PLC programming without buying a PLC',
      // the capture of a lesson, shown only once captures.js lists it
      captureAlt: 'The first lesson of Learn open beside the editor, after Check passed.',
      lead:
        'The course has 113 lessons in 20 modules, 14 of them in two languages (Structured Text or Ladder), in English and Spanish, and ' +
        'it needs no earlier knowledge. Begin with one of the two paths from zero, Ladder diagram or Structured Text; two more ' +
        'paths follow the lessons of modules 12 to 19 on the simulated plants. Each lesson of the Ladder path opens on a ' +
        'reading page over the main area of the workbench, with figures and Try it blocks that run live inside the page. When ' +
        'you are ready, you practise on a simulated machine, and ZPLC checks your program and says what to fix.',
      facts: [
        {
          title: 'Read, try, practise',
          text:
            'A reading page explains one idea and lets you try it in a small lab. Then Practice opens the lesson beside the ' +
            'editor, and Read again brings the page back.',
        },
        {
          title: 'Feedback on every attempt',
          text:
            'Check runs your saved program against the lesson scenario and lists each assertion that failed, with the time, the ' +
            'value expected and the value seen.',
        },
        {
          title: 'The simulator comes first',
          text:
            'All lessons but one run in the simulator, so you need no hardware. 34 of them add an optional track for a learner ' +
            'board, with a wiring diagram and a pin map.',
        },
        {
          title: 'Four machines to drive',
          text:
            'A tank, a conveyor, a motor and a pedestrian crossing react to your outputs, with faults you can trigger. From module ' +
            '12, the lessons drive the scenes of the plant in 3D.',
        },
        {
          title: 'Hints before the solution',
          text: 'There are two levels of hint. The solution appears only when you ask, and a teacher can hide it.',
        },
      ],
      courseTitle: 'The course, module by module',
      levels: ['Foundation', 'Intermediate', 'Advanced'],
      modules: [
        'Getting ready',
        'How a PLC thinks',
        'Boolean logic and latching',
        'Timers, edges and counters',
        'Data and analog scaling',
        'State machines and sequences',
        'Feedback, faults and interlocks',
        'Structuring programs',
        'Testing and diagnosis',
        'One logic in five languages',
        'Modbus and MQTT basics',
        'Capstone: a small machine',
        'First plants',
        'Timers and process control',
        'Flow control',
        'Manipulators and assembly',
        'Sorting',
        'Stations',
        'Safe and diagnosable machines',
        'Build your own scenes',
      ],
      plantsTitle: 'The machines your program drives',
      plants: {
        tank: { name: 'Tank', lesson: 'Tank level, faults, and reset', alt: 'Illustration of a tank with a pump and two level switches.' },
        conveyor: {
          name: 'Conveyor',
          lesson: 'Conveyor classification and safe jam',
          alt: 'Illustration of a belt conveyor with part sensors and a diverter.',
        },
        motor: { name: 'Motor', lesson: 'Command, feedback, and speed', alt: 'Illustration of an electric motor with a speed sensor.' },
        crossing: {
          name: 'Pedestrian crossing',
          lesson: 'Pedestrian crossing and safe states',
          alt: 'Illustration of a pedestrian crossing with signal lamps and a push button.',
        },
      },
      links: [
        { label: 'Start with Learn', to: '/docs/learn' },
        { label: 'For educators', to: '/docs/learn/educators' },
      ],
    },
    specs: {
      title: 'At a glance',
      rows: [
        {
          label: 'Languages',
          value: 'IEC 61131-3 Structured Text, Instruction List, Ladder Diagram, Function Block Diagram and Sequential Function Chart.',
        },
        { label: 'Runtime', value: 'A virtual machine in portable C99, with a scheduler and a process image.' },
        { label: 'Targets', value: 'Zephyr RTOS (cross-build only), FreeRTOS (a simulator only) and the simulator on your computer.' },
        { label: 'Boards', value: 'Seven board profiles on RP2040, STM32 and ESP32-S3 chips, all at the cross-build level.' },
        { label: 'Tasks', value: 'Up to 16 tasks in a program, each with its own interval and priority.' },
        {
          label: 'Library',
          value:
            '34 standard function blocks (timers, counters, edges, bistables, pulse generators, process control, buffers and ' +
            'communication) and 297 standard functions, 240 of them type conversions.',
        },
        { label: 'Communication', value: 'Function blocks for Modbus, MQTT with Sparkplug B, and Azure and AWS cloud services.' },
        { label: 'Debugging', value: 'Breakpoints, pause, one-cycle step, watch, force and the live I/O faceplate.' },
        { label: 'Testing', value: 'Scenario tests in the application, and in `zplc-cli` for a CI job.' },
        { label: 'Examples', value: '140 example projects, bundled on the Welcome screen.' },
        { label: 'Application', value: 'A desktop application for Windows, macOS and Linux, in English and Spanish.' },
        {
          label: 'AI assistants',
          value: 'An MCP server lets an assistant build and test a project. It never flashes, deploys, forces, starts or stops.',
        },
        { label: 'Licence', value: 'MIT, free and open source.' },
      ],
    },
    close: {
      title: 'Learn, program, simulate, then take it to a board',
      sourceTitle: 'Free and open source',
      source: 'ZPLC is MIT-licensed. The runtime, the compiler, the application, the course and this site live in one public repository.',
      sourceLinks: [
        { label: 'Repository', href: repositoryUrl },
        { label: 'Contributing', to: '/docs/contributing' },
        { label: 'Discussions', href: 'https://github.com/eduardojvieira/ZPLC/discussions' },
        { label: "What's new", to: '/docs/release-notes/whats-new' },
        { label: 'Release notes', to: '/docs/release-notes' },
      ],
    },
    // docs/src/pages/download.js
    download: {
      metaTitle: 'Download ZPLC',
      description: 'Installers of ZPLC for Windows, macOS and Linux.',
      title: 'Download ZPLC',
      versionLabel: 'Version',
      lead:
        'The desktop application for Windows, macOS and Linux: the editor of the five languages, the compiler, the ' +
        'simulator and the Learn course. Free and open source, under the MIT licence.',
      detectedLabel: 'For this computer',
      undetected: 'Choose your system in the list below.',
      macChooser: 'Not sure which Mac you have? Apple menu, About This Mac: a chip named Apple M is Apple silicon.',
      otherSystems: 'Other systems',
      notes: {
        windows:
          'The installer is not signed with a paid certificate, so SmartScreen asks before it runs: select More info, ' +
          'then Run anyway.',
        macos:
          'The app is signed only ad hoc, so macOS asks the first time you open it: choose Done, then Open Anyway in ' +
          'System Settings, Privacy & Security.',
        linux:
          'The .deb and the .rpm bring the libraries ZPLC needs and the rule for the serial ports of the boards. Use the ' +
          'AppImage only when neither fits your distribution.',
      },
      firstLaunch: { windows: 'First launch on Windows', macos: 'First launch on macOS', linux: 'Installing on Linux' },
      systems: {
        'win-x64': 'Windows, Intel or AMD',
        'win-arm64': 'Windows on ARM',
        'mac-arm64': 'macOS, Apple silicon',
        'mac-x64': 'macOS, Intel',
        'linux-x64': 'Linux, Intel or AMD',
        'linux-arm64': 'Linux on ARM',
      },
      formats: {
        setup: 'Installer',
        portable: 'Portable, without installing',
        dmg: 'Disk image',
        zip: 'Zip archive',
        deb: 'Debian, Ubuntu',
        rpm: 'Fedora',
        appimage: 'AppImage, any distribution',
      },
      all: { title: 'All installers', system: 'System', files: 'Files' },
      verify: {
        title: 'Check the file',
        text: 'Every file of the release is listed with its SHA-256 hash in',
        how: 'How to check a download',
        anchor: 'verify-the-download',
      },
      more: {
        title: 'Also in the release',
        text:
          'The command line tool and the MCP server for each system, the firmware images of the boards and the bill of ' +
          'materials are on the page of the release.',
        link: 'The release on GitHub',
      },
    },
  },
  es: {
    home: {
      metaTitle: 'ZPLC: un PLC abierto IEC 61131-3 para muchos microcontroladores',
      metaDescription:
        'ZPLC es un PLC abierto IEC 61131-3. Un núcleo portable en C99 y una pequeña capa de hardware llevan un mismo programa a ' +
        'muchos microcontroladores. Cinco lenguajes, un simulador y un depurador, y un curso gratuito que enseña a programar PLC.',
    },
    hero: {
      title: 'De un primer peldaño de escalera a una placa que controla una máquina.',
      lead:
        'ZPLC es una sola herramienta gratuita para todo el camino: aprenda a programar PLC, escriba el programa, véalo controlar ' +
        'una máquina simulada y llévelo después a un microcontrolador de bajo costo. En cada paso indica qué se ha verificado y a ' +
        'qué nivel.',
      legs: [
        {
          title: 'Aprender',
          text: 'Un curso dentro de la aplicación, en los cinco lenguajes IEC 61131-3, que comprueba cada programa que usted escribe.',
        },
        {
          title: 'Programar',
          text: 'Un editor para cada uno de los cinco lenguajes, el compilador y un asistente que trabaja en su proyecto.',
        },
        {
          title: 'Simular y comprobar',
          text: 'Una planta en 3D responde a su programa, y las pruebas de escenario lo califican igual en cada ejecución.',
        },
        {
          title: 'Llevarlo al hardware',
          text:
            'El runtime se compila para microcontroladores de bajo costo, y una placa conectada puede controlar la planta ' +
            'simulada. Las compilaciones para placa son solo de compilación cruzada: todavía no hay registrada ninguna ejecución ' +
            'en una placa física.',
        },
      ],
      whatsNew: {
        title: 'Lo que agrega {version}',
        items: [
          'Una planta en 3D: 21 escenas de cintas transportadoras, sensores, elevadores, manipuladores y estaciones que responden ' +
            'a sus salidas. Una lección se califica a partir del modelo de la planta, nunca a partir de los píxeles.',
          'Cuatro rutas por el curso: diagrama de escalera desde cero (26 de las lecciones), texto estructurado desde cero (33 de ' +
            'ellas), y texto estructurado (23) y diagrama de escalera (14) con las plantas simuladas.',
          'La guía junto a su programa lo acompaña por cada etapa de una lección y, cuando Comprobar falla, ofrece abrir los resultados ' +
            'de las pruebas que explican por qué.',
          'Por MCP, un agente de IA puede escribir archivos del proyecto que antes pasan su comprobación, y depurar en una ' +
            'simulación privada para él. Sigue sin forzar valores, grabar firmware, desplegar, ni arrancar ni detener un programa ' +
            'en una placa.',
          'Alimentar la placa desde la planta: una placa conectada cuyo firmware ofrece E/S de planta se ejecuta frente a la ' +
            'planta simulada. Está probado con una placa simulada, el simulador y las compilaciones para placa; todavía no hay ' +
            'registrada ninguna ejecución en una placa física.',
          'El instalador incluye el servidor MCP, `zplc-mcp`.',
        ],
      },
      links: ['Instalar en Windows, macOS o Linux', 'Empezar la primera lección', 'Novedades de {version}'],
      plantAlt:
        'La primera planta del curso en 3D: una cinta transportadora con un emisor de piezas, un pulsador de arranque y un ' +
        'sensor óptico al final, cada uno con el nombre de la variable a la que está cableado.',
    },
    paths: {
      label: 'Dos entradas, con el mismo peso',
      build: {
        title: 'Construya un controlador',
        text: 'Escriba un programa, pruébelo en el simulador y compile el runtime para la placa que elija.',
        action: 'Descargar ZPLC',
        note: 'Instaladores para Windows, macOS y Linux.',
        more: 'Primeros pasos',
      },
      learn: {
        title: 'Aprenda a programar PLC',
        text: 'Siga 113 lecciones en 20 módulos, desde cero, en la misma aplicación. Cada lección comprueba el programa que usted escribe.',
        action: 'Empezar a aprender',
        note: 'El curso está en inglés y en español.',
        more: 'Para docentes',
      },
    },
    portability: {
      title: 'Un programa, muchos microcontroladores',
      lead:
        'El núcleo que ejecuta su programa es C99 puro, y todo lo que necesita de un chip está detrás de una pequeña capa de ' +
        'hardware. Hoy el programa se ha ejecutado en el simulador de su computadora. Las compilaciones para placa son solo de ' +
        'compilación cruzada: compilan y caben en su presupuesto de memoria, y nadie ha ejecutado todavía un programa en una placa.',
      wiring: {
        label: 'Un programa, un núcleo, tres destinos',
        program: { name: 'Su programa', text: 'ST · IL · LD · FBD · SFC' },
        runtime: { name: 'Runtime de ZPLC', text: 'El mismo núcleo portable en C99 para cada destino.' },
      },
      platforms: [
        {
          name: 'Zephyr RTOS',
          text:
            'Siete perfiles de placa con chips RP2040, STM32 y ESP32-S3. Solo compilación cruzada: ningún programa se ha ejecutado ' +
            'en ellas.',
          to: '/docs/reference/boards',
        },
        {
          name: 'FreeRTOS',
          text:
            'Un segundo puerto a un RTOS. Se muestra solo en un simulador, y un trabajo de CI le aplica la suite de conformidad ' +
            'de puertos.',
          to: '/docs/runtime/port-interface',
        },
        {
          name: 'Su computadora',
          text: 'El simulador dentro de la aplicación ZPLC, para Windows, macOS y Linux. Aquí se ejecutan hoy los programas.',
          to: '/docs/guides/simulate-and-debug',
        },
      ],
      port: {
        title: 'Traiga un microcontrolador propio',
        text:
          'Portar significa escribir las 18 funciones del HAL: reloj, entradas y salidas, almacenamiento, cerrojos, registro y ciclo ' +
          'de vida, más un par de red opcional. Luego la suite de conformidad comprueba en su puerto las instrucciones, el ' +
          'planificador, la E/S y el almacenamiento.',
      },
      links: [
        { label: 'Portar a una placa', to: '/docs/guides/port-to-a-board' },
        { label: 'Interfaz de puerto', to: '/docs/runtime/port-interface' },
      ],
      strip: {
        title: 'La capa de hardware (el HAL)',
        count: '18 funciones, 2 opcionales',
        groups: {
          clock: { label: 'Reloj', terminals: ['tick', 'espera'] },
          io: {
            label: 'Entradas y salidas',
            terminals: ['entrada digital', 'salida digital', 'entrada analógica', 'salida analógica'],
          },
          storage: { label: 'Almacenamiento', terminals: ['guardar', 'cargar', 'borrar'] },
          locks: { label: 'Cerrojos', terminals: ['crear', 'bloquear', 'desbloquear', 'destruir'] },
          life: { label: 'Registro y ciclo de vida', terminals: ['registro', 'inicio', 'apagado'] },
          network: { label: 'Red, opcional', terminals: ['iniciar la red', 'dirección IP'] },
        },
      },
    },
    boards: {
      title: 'Siete placas, todas en el nivel de compilación cruzada',
      lead:
        'Cada perfil de placa se compila con cada cambio y cabe en su presupuesto de flash y RAM. Esa es toda la evidencia: ' +
        'ninguna ha ejecutado todavía un programa en hardware. Dos son las placas del estudiante del curso. Si prueba una, ' +
        'cuéntele al proyecto.',
      artAlt: 'Ilustración: placas de microcontrolador genéricas de distinto tamaño sobre un riel DIN, cableadas a un bloque de bornes.',
      columns: { board: 'Placa', target: 'Destino de Zephyr', network: 'Red' },
      learner: 'Placa del curso',
      report: '¿Probó una placa? Informe qué ocurrió, con la imagen de firmware que compiló.',
      links: [
        { label: 'Todas las placas', to: '/docs/reference/boards' },
        { label: 'Informar sobre su placa', href: boardReportUrl },
      ],
    },
    languages: {
      title: 'Cinco lenguajes, cada uno con su editor',
      lead:
        'IEC 61131-3 define dos lenguajes de texto y tres gráficos. ZPLC da a cada uno su editor, y los cinco se compilan al mismo ' +
        'código de bytes, de modo que usted elige el lenguaje que conviene al trabajo.',
      tabsLabel: 'Lenguajes IEC 61131-3',
      alts: [
        'El editor de texto estructurado de ZPLC con el ejemplo Blinky.',
        'El editor de lista de instrucciones de ZPLC con el ejemplo Blinky.',
        'El editor de diagrama de escalera de ZPLC con el ejemplo Blinky: cuatro peldaños y una caja de herramientas con ' +
          'contactos y bobinas.',
        'El editor de diagrama de bloques de función de ZPLC con el ejemplo Blinky: dos temporizadores y compuertas lógicas.',
        'El editor de diagrama funcional secuencial de ZPLC con el ejemplo Blinky.',
      ],
      features: [
        {
          title: 'Autocompletado y navegación',
          text: 'El texto estructurado ofrece autocompletado, ir a la definición, buscar referencias y renombrar en todo el proyecto.',
        },
        {
          title: 'Diagramas desde el teclado',
          text: 'Puede colocar y conectar peldaños, bloques y pasos sin tocar el ratón.',
        },
        {
          title: 'Una paleta de comandos',
          text: 'Pulse Ctrl+Shift+P y busque cualquier comando de la aplicación.',
        },
      ],
      items: [
        {
          code: 'ST',
          name: 'Texto estructurado',
          text:
            'Un editor de texto para el lenguaje de estilo Pascal. Mientras el programa se ejecuta, cada variable muestra su valor ' +
            'junto a su línea.',
          reference: 'Referencia de texto estructurado',
        },
        {
          code: 'IL',
          name: 'Lista de instrucciones',
          text:
            'El lenguaje de estilo ensamblador en el mismo editor de texto, con puntos de parada en una línea y valores para ' +
            'observar y forzar.',
          reference: 'Referencia de lista de instrucciones',
        },
        {
          code: 'LD',
          name: 'Diagrama de escalera',
          text:
            'Arme peldaños desde la caja de herramientas o el teclado. Mientras el programa se ejecuta, cada peldaño muestra los ' +
            'valores que pasan por él.',
          reference: 'Referencia de diagrama de escalera',
        },
        {
          code: 'FBD',
          name: 'Diagrama de bloques de función',
          text:
            'Coloque bloques en un lienzo y conéctelos, con el ratón o el teclado. Los valores en línea aparecen sobre los cables ' +
            'mientras se ejecuta.',
          reference: 'Referencia de diagrama de bloques de función',
        },
        {
          code: 'SFC',
          name: 'Diagrama funcional secuencial',
          text:
            'Dibuje pasos, transiciones y acciones, y edítelos desde el teclado. El diagrama marca los pasos activos mientras se ' +
            'ejecuta.',
          reference: 'Referencia de diagrama funcional secuencial',
        },
      ],
    },
    debug: {
      title: 'Pruébelo primero en su computadora',
      shotAlt:
        'La aplicación ZPLC con la primera lección de la ruta de la planta en el simulador: el programa con sus valores en vivo ' +
        'junto a la planta en 3D.',
      caption: 'La primera lección de la planta en el simulador: valores en vivo sobre el código y la planta en movimiento al lado.',
      lead:
        'El simulador es el propio runtime de ZPLC, compilado para su computadora e incluido con la aplicación. Ejecute un ' +
        'programa, deténgalo donde quiera, avance paso a paso y lea cada valor. No necesita ninguna placa sobre la mesa.',
      rungs: [
        {
          title: 'Un punto de parada en cualquier lenguaje',
          text:
            'Deténgase en una línea de texto estructurado o de lista de instrucciones, en un peldaño, en un bloque de función o en ' +
            'un paso de un diagrama, y lea los valores de ese ciclo.',
          link: 'Simular y depurar',
          to: '/docs/guides/simulate-and-debug',
        },
        {
          title: 'Un ciclo a la vez',
          text: 'Pause entre ciclos, avance un solo ciclo y reanude desde el punto donde se detuvo el programa.',
          link: 'Pausar, avanzar y reanudar',
          to: '/docs/ide/features#pausa-reanudación-paso-y-stop',
          timing: true,
        },
        {
          title: 'Observar y forzar',
          text:
            'Muestre una variable en decimal, hexadecimal, binario o como tiempo. Un valor forzado sigue marcado como forzado hasta ' +
            'que usted lo libere.',
          link: 'Forzar un valor',
          to: '/docs/guides/force-values',
        },
        {
          title: 'Un panel para las entradas',
          text:
            'Cada entrada del programa recibe un interruptor, un pulsador o un deslizador con su propio nombre. Lo que usted ' +
            'cambia llega al programa en el ciclo siguiente.',
          link: 'E/S en vivo',
          to: '/docs/ide/features#es-en-vivo',
        },
        {
          title: 'Pruebas que repiten un escenario',
          text:
            'Escriba las entradas en el tiempo y las salidas que espera. Ejecútelas desde la actividad Pruebas o con `zplc-cli` en un ' +
            'trabajo de CI.',
          link: 'Pruebas de escenario',
          to: '/docs/guides/scenario-tests',
        },
      ],
      timing: {
        caption: 'Un ciclo: leer las entradas, ejecutar las tareas, escribir las salidas. Sin escala.',
        rows: ['Leer entradas', 'Ejecutar tareas', 'Escribir salidas'],
      },
    },
    learn: {
      title: 'Aprenda a programar PLC sin comprar un PLC',
      captureAlt: 'La primera lección de Aprender abierta junto al editor, después de que Comprobar pasó.',
      lead:
        'El curso tiene 113 lecciones en 20 módulos, 14 de ellas en dos lenguajes (texto estructurado o escalera), en inglés y en ' +
        'español, y no exige conocimientos previos. Empiece por una de las dos rutas desde cero, diagrama de escalera o texto ' +
        'estructurado; otras dos rutas siguen las lecciones de los módulos 12 a 19 con las plantas simuladas. Cada lección de la ' +
        'ruta de diagrama de escalera abre con una página de lectura sobre el área principal del ' +
        'banco de trabajo, con figuras y bloques Pruébelo que se ejecutan dentro de la página. Cuando esté listo, practique ' +
        'con una máquina simulada, y ZPLC comprueba su programa y le dice qué corregir.',
      facts: [
        {
          title: 'Leer, probar, practicar',
          text:
            'Una página de lectura explica una idea y le deja probarla en un laboratorio pequeño. Luego Practicar abre la lección ' +
            'junto al editor, y Volver a leer devuelve la página.',
        },
        {
          title: 'Una respuesta en cada intento',
          text:
            'Comprobar ejecuta su programa guardado contra el escenario de la lección y enumera cada aserción que falló, con el ' +
            'instante, el valor esperado y el valor observado.',
        },
        {
          title: 'Primero el simulador',
          text:
            'Todas las lecciones menos una se ejecutan en el simulador, así que no necesita hardware. 34 de ellas añaden una ruta ' +
            'opcional para una placa del estudiante, con un diagrama de cableado y un mapa de pines.',
        },
        {
          title: 'Cuatro máquinas para controlar',
          text:
            'Un tanque, una cinta transportadora, un motor y un cruce peatonal responden a sus salidas, con fallas que usted puede ' +
            'provocar. Desde el módulo 12, las lecciones controlan las escenas de la planta en 3D.',
        },
        {
          title: 'Pistas antes de la solución',
          text: 'Hay dos niveles de pista. La solución aparece solo si usted la pide, y un docente puede ocultarla.',
        },
      ],
      courseTitle: 'El curso, módulo por módulo',
      levels: ['Base', 'Intermedio', 'Avanzado'],
      modules: [
        'Primeros pasos',
        'Cómo piensa un PLC',
        'Lógica booleana y retención',
        'Temporizadores, flancos y contadores',
        'Datos y escalado analógico',
        'Máquinas de estado y secuencias',
        'Realimentación, fallas y enclavamientos',
        'Estructura de programas',
        'Pruebas y diagnóstico',
        'Una lógica en cinco lenguajes',
        'Fundamentos de Modbus y MQTT',
        'Proyecto final: una máquina pequeña',
        'Primeras plantas',
        'Temporizadores y control de procesos',
        'Control de flujo',
        'Manipuladores y ensamblaje',
        'Clasificación',
        'Estaciones',
        'Máquinas seguras y diagnosticables',
        'Construya sus propias escenas',
      ],
      plantsTitle: 'Las máquinas que controla su programa',
      plants: {
        tank: {
          name: 'Tanque',
          lesson: 'Nivel de tanque, fallas y reset',
          alt: 'Ilustración de un tanque con una bomba y dos interruptores de nivel.',
        },
        conveyor: {
          name: 'Cinta transportadora',
          lesson: 'Cinta de clasificación y atasco seguro',
          alt: 'Ilustración de una cinta transportadora con sensores de pieza y un desviador.',
        },
        motor: {
          name: 'Motor',
          lesson: 'Orden, realimentación y velocidad',
          alt: 'Ilustración de un motor eléctrico con un sensor de velocidad.',
        },
        crossing: {
          name: 'Cruce peatonal',
          lesson: 'Cruce peatonal y estados seguros',
          alt: 'Ilustración de un cruce peatonal con lámparas de señal y un pulsador.',
        },
      },
      links: [
        { label: 'Empezar con Aprender', to: '/docs/learn' },
        { label: 'Para docentes', to: '/docs/learn/educators' },
      ],
    },
    specs: {
      title: 'De un vistazo',
      rows: [
        {
          label: 'Lenguajes',
          value:
            'IEC 61131-3: texto estructurado, lista de instrucciones, diagrama de escalera, diagrama de bloques de función y ' +
            'diagrama funcional secuencial.',
        },
        { label: 'Runtime', value: 'Una máquina virtual en C99 portable, con planificador e imagen de proceso.' },
        {
          label: 'Destinos',
          value: 'Zephyr RTOS (solo compilación cruzada), FreeRTOS (solo un simulador) y el simulador de su computadora.',
        },
        {
          label: 'Placas',
          value: 'Siete perfiles de placa con chips RP2040, STM32 y ESP32-S3, todos en el nivel de compilación cruzada.',
        },
        { label: 'Tareas', value: 'Hasta 16 tareas por programa, cada una con su intervalo y su prioridad.' },
        {
          label: 'Biblioteca',
          value:
            '34 bloques de función estándar (temporizadores, contadores, flancos, biestables, generadores de pulsos, control de ' +
            'procesos, búferes y comunicación) y 297 funciones estándar, 240 de ellas conversiones de tipo.',
        },
        {
          label: 'Comunicación',
          value: 'Bloques de función para Modbus, MQTT con Sparkplug B y los servicios en la nube de Azure y AWS.',
        },
        {
          label: 'Depuración',
          value: 'Puntos de parada, pausa, avance de un ciclo, observación, forzado y el panel de E/S en vivo.',
        },
        { label: 'Pruebas', value: 'Pruebas de escenario en la aplicación y en `zplc-cli` para un trabajo de CI.' },
        { label: 'Ejemplos', value: '140 proyectos de ejemplo, incluidos en la pantalla de bienvenida.' },
        { label: 'Aplicación', value: 'Una aplicación de escritorio para Windows, macOS y Linux, en inglés y en español.' },
        {
          label: 'Asistentes de IA',
          value:
            'Un servidor MCP permite que un asistente compile y pruebe un proyecto. Nunca graba, carga en el dispositivo, fuerza, ' +
            'inicia ni detiene.',
        },
        { label: 'Licencia', value: 'MIT, gratuito y de código abierto.' },
      ],
    },
    close: {
      title: 'Aprenda, programe, simule y después llévelo a una placa',
      sourceTitle: 'Gratuito y de código abierto',
      source:
        'ZPLC tiene licencia MIT. El runtime, el compilador, la aplicación, el curso y este sitio están en un solo repositorio ' +
        'público.',
      sourceLinks: [
        { label: 'Repositorio', href: repositoryUrl },
        { label: 'Contribuir', to: '/docs/contributing' },
        { label: 'Discusiones', href: 'https://github.com/eduardojvieira/ZPLC/discussions' },
        { label: 'Novedades', to: '/docs/release-notes/whats-new' },
        { label: 'Notas de la versión', to: '/docs/release-notes' },
      ],
    },
    download: {
      metaTitle: 'Descargar ZPLC',
      description: 'Instaladores de ZPLC para Windows, macOS y Linux.',
      title: 'Descargar ZPLC',
      versionLabel: 'Versión',
      lead:
        'La aplicación de escritorio para Windows, macOS y Linux: el editor de los cinco lenguajes, el compilador, el ' +
        'simulador y el curso Learn. Libre y de código abierto, con licencia MIT.',
      detectedLabel: 'Para este equipo',
      undetected: 'Elija su sistema en la lista de abajo.',
      macChooser: '¿No sabe qué Mac tiene? Menú Apple, Acerca de esta Mac: un chip llamado Apple M es Apple silicon.',
      otherSystems: 'Otros sistemas',
      notes: {
        windows:
          'El instalador no está firmado con un certificado de pago, así que SmartScreen pregunta antes de ejecutarlo: ' +
          'elija More info y luego Run anyway.',
        macos:
          'La aplicación está firmada solo ad hoc, así que macOS pregunta la primera vez que la abre: elija Done y luego ' +
          'Open Anyway en System Settings, Privacy & Security.',
        linux:
          'El .deb y el .rpm traen las bibliotecas que ZPLC necesita y la regla de los puertos serie de las placas. Use el ' +
          'AppImage solo cuando ningún paquete sirva en su distribución.',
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
        appimage: 'AppImage, cualquier distribución',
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
          'La herramienta de línea de comandos y el servidor MCP de cada sistema, las imágenes de firmware de las placas y ' +
          'la lista de materiales de software están en la página de la versión.',
        link: 'La versión en GitHub',
      },
    },
  },
};

/**
 * The content of one locale, with the data that both locales share and the captures that are taken (captures.js): a capture
 * still pending is undefined, and its section shows no picture.
 */
export function getLandingPageContent(locale, captured = CAPTURED) {
  const lang = locale in landingPageContent ? locale : 'en';
  const content = landingPageContent[lang];
  const shots = landingCaptures(lang, captured);
  const { strip } = content.portability;
  return {
    ...content,
    hero: {
      ...content.hero,
      links: content.hero.links.map((label, index) => ({ label, to: heroLinks[index] })),
      // the plant in motion (an animated WebP), once captures.js lists it; null while it is pending
      plantMotion: shots.plantInMotion ?? null,
      // a still of the first plant lesson (docs/static/img/landing/README.md), shown while plantMotion is null
      plantStill: `landing/plant-belt-to-sensor-${lang}.png`,
    },
    paths: {
      ...content.paths,
      build: { ...content.paths.build, to: '/download', moreTo: '/docs/getting-started' },
      learn: { ...content.paths.learn, to: '/docs/learn', moreTo: '/docs/learn/educators' },
    },
    portability: {
      ...content.portability,
      strip: {
        ...strip,
        groups: halGroups.map((group) => ({ ...group, ...strip.groups[group.key] })),
      },
    },
    languages: {
      ...content.languages,
      items: content.languages.items.map((item, index) => ({
        ...item,
        id: languageIds[index],
        to: `/docs/reference/language-${languageIds[index]}`,
        shot: shots.editor(languageIds[index]),
        alt: content.languages.alts[index],
      })),
    },
    learn: {
      ...content.learn,
      shot: shots.lessonChecked,
      modules: content.learn.modules.map((title, index) => ({ number: index, title, level: moduleLevels[index] })),
      plants: plantIds.map((plant) => ({ ...plant, ...content.learn.plants[plant.key] })),
    },
    debug: { ...content.debug, shot: shots.plantAtSpeed },
  };
}

export function useLandingPageContent(captured = CAPTURED) {
  const { i18n } = useDocusaurusContext();
  return getLandingPageContent(i18n.currentLocale, captured);
}

/** A string with spans between backticks, as text and `<code>` elements. */
export function withCode(text) {
  return text.split('`').map((part, index) => (index % 2 === 1 ? <code key={index}>{part}</code> : part));
}

/** A heading with the name of the standard kept on one line, so that "61131-3" never breaks at its hyphen. */
export function keepStandard(text) {
  return text.split(/(IEC 61131-3)/).map((part, index) =>
    index % 2 === 1 ? (
      <span key={index} className="nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}
