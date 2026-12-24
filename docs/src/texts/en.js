// The English texts of the landing and the download page. Every language has one file like this one, and a text that a language lacks
// is read from here (./index.js). The file that backs each claim is in docs/design/content-outline.md; the pages carry no notice about
// evidence and claim nothing in its place (SR-04 of specs/014-zplc-2-1-release-quality/site-redesign.md).
export default {
  languages: 'Language',
  download: 'Download ZPLC',
  learn: 'Learn in ZPLC',

  home: {
    metaTitle: 'ZPLC: program a PLC and watch a simulated machine obey',
    metaDescription:
      'ZPLC is a free, open-source PLC that starts on your computer: five IEC 61131-3 languages, a simulated plant in 3D and a ' +
      'course from zero, inside one application.',
    title: 'Program a PLC and watch a simulated machine obey.',
    lead:
      'ZPLC is a free, open-source PLC that starts on your own computer: five IEC 61131-3 languages, a simulated plant in 3D and a ' +
      'course from zero.',
    board: 'The same program can go to a board of yours, to try it.',
    boardLink: 'Your first board',
    // shown in the place of the run while its pictures do not exist
    stillAlt: 'The first simulated machine of the course: a belt conveyor with a start button, a sensor and an item emitter.',
  },

  run: {
    label: 'A run of ZPLC, recorded in its simulator',
    program: 'The program, in Ladder',
    plant: 'The simulated plant',
    note: 'A run recorded in ZPLC',
    programAlt:
      'The Ladder editor of ZPLC with the four rungs of the program: Start sets Running, EyeFar clears it, Run follows Running, and ' +
      'Start puts a box on the belt. Each contact and coil shows its value.',
    plantAlt: 'The simulated plant in 3D: a belt conveyor with a start button at one end and a sensor at the other.',
    play: 'Press Start',
    again: 'Run it again',
    stop: 'Stop',
    slider: 'Moment of the run',
    signals: { Start: 'button', EyeFar: 'sensor', Run: 'belt' },
    moments: {
      start: 'When Start is pressed, rung 1 sets Running and rung 4 puts a box on the belt.',
      moving: 'Start is released. Running stays true, so rung 3 keeps the belt moving.',
      stopped: 'The box reaches EyeFar. Rung 2 clears Running, and the belt stops.',
    },
    invite: 'Now write one of your own:',
    inviteLink: 'download ZPLC',
  },

  // the same video in a page of the documentation
  motion: {
    caption: 'The plant of the first plant lesson, moved by its program in Ladder. A run recorded in ZPLC, at real speed.',
    play: 'Play',
  },

  steps: {
    title: 'Your first program, step by step',
    lead: 'You need no board and no experience.',
    label: 'The steps, as a sequential function chart',
    path: [
      { title: 'Download ZPLC', text: 'One installer brings the editors, the simulator and the course.', then: 'installed' },
      {
        title: 'Open the first lesson',
        text: 'Choose Learn in the application, read one page and press Practice. The program opens beside the guide.',
        then: 'program open',
      },
      {
        title: 'Change one number and run',
        text: 'A simulated lamp blinks, and each line shows the values of its variables.',
        then: 'lamp blinks',
      },
      {
        title: 'Press Check',
        text: 'It replays the lesson against your program. If a moment is wrong, it says when, and what it expected.',
      },
    ],
    pictureAlt:
      'ZPLC after Check passed the first lesson: the program on the left, and on the right the guide, which says that it is passed.',
    picture: 'Step 3, in the application.',
    // said before each transition to a person who does not see its bar
    condition: 'Condition:',
    choose: 'Then take one of two branches',
    plant: {
      when: 'passed, no board needed',
      title: 'Run a plant in 3D',
      text: 'The course goes on to belts, lifts, a tank and a warehouse, all simulated.',
      link: 'See the 21 scenes',
      then: 'machine runs',
    },
    board: {
      when: 'passed, a board at hand',
      title: 'Try it on your board',
      text: 'Put the runtime on it, load your program and tell us how it went. What you find decides what we improve next.',
      link: 'Your first board',
      report: 'Send a report',
      then: 'report sent',
    },
    back: 'Back to step 0, with a program of your own',
    boards: 'The runtime builds for seven boards. Is yours one of them?',
  },

  machines: {
    title: '21 simulated machines are waiting for a program',
    lead: 'Choose one and read its task and its signals. The program is yours to write, in any of the five languages.',
    choose: 'Choose a machine',
    all: 'All 21 machines',
    tells: 'It tells you',
    takes: 'You command',
    alt: 'The simulated plant in 3D:',
    page: 'The page of this machine',
    names: {
      'colour-separation': 'Colour separation',
      'balanced-production-line': 'Production line',
      'stacker-crane-warehouse': 'Warehouse',
      'three-axis-palletizing': 'Palletizing',
      'tank-level-control': 'Tank level',
    },
    tasks: {
      'colour-separation': 'Send the red pieces aside and let the blue ones go straight on.',
      'balanced-production-line': 'Make as many lids as bases, with one machine faster than the other.',
      'stacker-crane-warehouse': 'Store each box in its bay, and bring back the one that is asked for.',
      'three-axis-palletizing': 'Pick each box and place it on the pallet, on three axes.',
      'tank-level-control': 'Hold the level at the set point while the drain changes.',
    },
  },

  inside: {
    news: {
      title: 'New in {version}',
      rows: [
        {
          title: 'A plant in 3D',
          text: 'Belts, sensors, lifts and stations answer to your program, and a lesson is graded from their model.',
        },
        {
          title: 'Paths through the course',
          text: '113 lessons in 20 modules, with paths in Ladder and in Structured Text, from zero and on the simulated plants.',
        },
        {
          title: 'Agents that check first',
          text: 'Over MCP, an assistant writes files that pass their check and debugs in a simulation of its own.',
        },
      ],
      link: "What's new in {version}",
    },
    build: {
      title: 'If you already build controllers',
      rows: [
        { title: 'Five languages, one project', text: 'Ladder, Structured Text, function blocks, sequential charts and Instruction List.' },
        { title: 'Stop where you want', text: 'A breakpoint on a line, a rung, a block or a step, and the values of that scan.' },
        { title: 'Tests that replay a scenario', text: 'Inputs over time and the outputs you expect, in the application or in a CI job.' },
        { title: 'A microcontroller of your own', text: 'The core is portable C99. A port is 18 functions.' },
      ],
    },
  },

  close: {
    title: 'Your program can be the next one to run',
    text: 'ZPLC is free and open source, under the MIT licence, for Windows, macOS and Linux.',
    links: { source: 'Source code', contributing: 'Contributing', discussions: 'Discussions' },
  },

  downloadPage: {
    metaTitle: 'Download ZPLC',
    description: 'Installers of ZPLC for Windows, macOS and Linux.',
    title: 'Download ZPLC',
    versionLabel: 'Version',
    lead: 'The desktop application: the editors of the five languages, the compiler, the simulator and the course. Free and open source.',
    detectedLabel: 'For this computer',
    undetected: 'Choose your system in the list below.',
    macChooser: 'Not sure which Mac you have? Apple menu, About This Mac: a chip named Apple M is Apple silicon.',
    otherSystems: 'Other systems',
    notes: {
      windows:
        'The installer is not signed with a paid certificate, so SmartScreen asks before it runs: select More info, then Run anyway. ' +
        'Where Smart App Control is on, Windows blocks it.',
      macos:
        'The app is signed only ad hoc, so macOS asks the first time you open it: choose Done, then Open Anyway in System Settings, ' +
        'Privacy & Security.',
      linux:
        'The .deb and the .rpm bring the libraries ZPLC needs and the rule for the serial ports of three boards: Raspberry Pi Pico, ' +
        'RP2040-Zero and ESP32-S3-DevKitC-1. Use the AppImage only when neither fits your distribution.',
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
      appimage: 'AppImage, other distributions',
    },
    after: {
      title: 'Once it is installed',
      lead: 'You need no board and no experience.',
      label: 'The steps after the download, as a sequential function chart',
      then: 'passed',
      more: 'Then take one of two branches',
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
        'The command line tool and the MCP server for each system, the firmware images of the boards and the bill of materials are on ' +
        'the page of the release.',
      link: 'The release on GitHub',
    },
  },
};
