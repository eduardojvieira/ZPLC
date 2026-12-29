# External review 4: words, Spanish (`WS-`)

Source `cb3536c07`. Paths are under `packages/zplc-ide/` unless they start with `packages/zplc-compiler/` or `docs/`.

## 1. Does every message say what happened and what to do, in Spanish as well as in English?

Not yet. The sentences of the catalog are in good Spanish: complete, in "usted", without voseo or tuteo and almost without spelling mistakes. Two things break the answer. First, the text that matters most when something goes wrong does not come from the catalog. The first mistake a Spanish learner types is answered in English in the notice, in Problems and in the live check, although the compiler already holds a Spanish sentence for each of its 67 error codes. The test results, the plant matrices, the code editor menus and the native dialogs also speak English. Second, the words are not one vocabulary. "Pieza" is a part of the scene, a workpiece and any item at once, "Reiniciar" is both Reset and Restart, and "enclavar" is both latch and interlock. Some sentences say something else than the English. The tests that guard the glossary do not read the places where most of the wrong words are.

## 2. Method, evidence level, and what was not checked

- **Read whole:** `src/i18n/es.ts` and the Spanish of all 59 files of `src/i18n/catalog/`, each beside its English (3,218 messages; 88 have no use in the code and are not reported). Also `lessons/course.json`, `lessons/kit.json`, the text of the 21 scenes, the board phrases, the editor key list and the 41 parts of the plant.
- **Lessons:** `text.es.json` of 61 of the 127 lessons, spread over all 20 modules; in 20 plant lessons the repeated scope, title and result lines were skipped. All 127 were searched by pattern for the terms, the register and the spelling.
- **Run:** the packaged application at 1366 by 768 in Spanish (Learn, one ST lesson from error to pass, one Ladder, one SFC and two plant lessons, the scene editor, project settings, preferences, palette). Also the translate function with real values, the Ladder translator, and completion and hover.
- **Level:** host only. No board was connected. The native dialogs, the macOS menu and the live crossing are "by reading".
- **Not checked:** the long readings, the documentation, the Terminal and board panels with a board, the Assistant's answers, the sound of a screen reader. Text fit was measured on the screens above, not on all.

Scripts, captures and raw results: `/home/claude/rev4/evidence/words-es/`. Run a script with `HOME=$(mktemp -d) bun <script>`, `python3 -I` for `comments.py`; `dump.ts`, `core.ts`, `lessons.ts` and `scan.py` come first, because the others read what they write in `/home/claude/rev4/words-es/`.

## 3. Findings

| Id | Severity | Finding | Measure and place | How to run it again |
|---|---|---|---|---|
| WS-01 | blocker | **Every compiler and diagram error is in English in the Spanish interface, on the first typo of the first lesson.** The notice reads "La compilación falló / Compilation of 'FirstBlink.st' failed: Expected ; after assignment, got END_PROGRAM 'END_PROGRAM'". A learner who does not read English cannot go on. Fix: in Spanish show the sentence the compiler already has for the code, and the English as detail. | 67 of 67 codes have `summary.es` in `packages/zplc-compiler/src/compiler/error-codes.ts:30`; only the documentation generator reads it. Shown at `src/components/ProblemsPanel.tsx:69` and `:133`. Ladder too: "Contact 'start' '' must reference a declared BOOL variable". The limit is stated only on a page for developers (`docs/docs/development/screen-reader-check.md:68`), not in the user pages. | `problems-es.png`; first lesson, type `Lamp := 5` before `END_PROGRAM`, build. `diag.ts` |
| WS-02 | visible | **The results of tests and lessons mix English into Spanish.** "FOR 620 to 900 ms: … · a 620 ms se esperaba…"; "Última comprobación: passed el 2026-12-23T14:23:31.103Z"; the four recorded plant matrices show "Belt command", "Fault lamp", "Jam sensor", CLEAR, DETECTED, WALK, YES. The lessons send the learner to those tables. Fix: put these words in the catalog and format the date. | `src/learn/gradeRecord.ts:30-46`; `src/components/guide/Guide.tsx:298`; `src/components/WorkspaceTestResult.tsx:391-393`, `:445-492`; `src/components/LabPanel.tsx:134`, `:181` receive raw states (tank and crossing by reading; the conveyor was run). The guard does not see text inside arrays. | `check-failed-es.txt`, `check-record-es.txt`, `conveyor-matrix-es.png` |
| WS-03 | visible | **The native dialogs are in English**, among them the only warning before a firmware build runs scripts from a folder ("Only continue if you trust it"), with the buttons "Cancel" and "Build locally". By reading. On macOS seven menu items have no label, so Electron's English is used. Fix: use the menu's translator, which the main process already has. | Five dialogs: `electron/main.ts:266`, `:583`; `electron/projectArchiveDialogs.ts:56`, `:69`, `:82`, and the filter at `:35`. Menu: `electron/appMenu.ts:111-124`. | Read the lines |
| WS-04 | visible | **The editors speak English.** The code editor's context menu ("Go to Definition", "Cut", "Paste", 11 entries); completion and hover ("Standard function"); step states ACTIVE, IDLE; the names of the diagram controls ("Zoom In", "Edge from step_idle to t_start"); the board list ("Select a board...", "Custom (enter manually)"); the settings of every plant part ("speedMps (m/s)", "allowReverse"); "Red: none"; and "Fijar el tema en dark". Fix: load Monaco's and React Flow's Spanish texts and give the rest keys. | `src/langsvc/assist.ts:214-233`; `src/editors/sfc/nodes/SFCStepNode.tsx:119`; `src/config/boardProfiles.ts:104-106`; `src/plant/editor/PartForm.tsx:64` (164 settings in 41 parts, 77 different names); `src/components/agent/AgentProposals.tsx:57`. | `monaco-menu-es.png`, `sfc-es.png`, `inspector-part-es.png`, `settings-es.txt`; `assist.ts`, `partlabels.ts` |
| WS-05 | visible | **The program the learner opens states the task in English.** The rung of the Spanish Ladder lesson is titled "Start / stop. The coil follows StartPB while it is pressed: add the seal-in contact on Motor under StartPB." The glossary keeps names and code in English; a task is neither. The project is called "… starter", a word the glossary replaces. Fix: take the task out of the comment, since the lesson states it. | English prose in the comments of 123 of 127 starting projects; in 74 it states the task or the goal; 25 of 39 Ladder starters show it over the rungs. "starter" in 126 of 127 project names. | `ladder-es.png`; `comments.py` |
| WS-06 | visible | **"Pieza" means three things, and "elemento" two.** In "Pieza que añadir" the list holds "Pieza" (workpiece) and "Emisor de piezas" (any item). The lesson that builds a scene says "coloque cuatro elementos"; on that panel "Agregar elemento" adds a box and "Añadir pieza" adds a part. Descriptions become false: a limit switch is "Una palanca mecánica delante de la pieza" (it is the front of the switch itself). Fix: "componente" for a part of the scene, "pieza" only for a workpiece, "objeto" for any item. | `src/i18n/catalog/plantEditor.ts:110-120`; `plantView.ts:323-327` ("emisor de elementos" against the part "Emisor de piezas"); 14 of 41 part descriptions use "la pieza" for the part's own position; `lessons/plant-build-belt-scene/text.es.json`. | `plant-sidebar-es.png`, `part-docs.txt` |
| WS-07 | visible | **Spanish that says something else than the English.** Eleven strings, in the table of section 4. The worst: "el soporte del tiempo de ejecución" (support of the execution time) for "runtime support"; "{key} debe ser verdadero o falso", when the file accepts only `true` or `false`; "la pista de hardware" (the hardware hint) for the hardware track; "Se guardó el proyecto antes", which reads as "it had been saved earlier". | `settingsSurface.ts:61`, `plantEditor.ts:102`, `studioFlow.ts:80`, `examples.ts:131`; `lessons/plant-estop-interlocks*/lesson.json`; `lessons/ld-edges`, `set-reset-alarm-latch-ladder`, `plant-colour-separation*`. | `show.py 'pista de hardware' L`; read the rest |
| WS-08 | visible | **A failed expectation is described with a sentence that has no meaning**: "Las señales deben cumplirse en un instante a los 750 ms", "… durante un tiempo a los 620 ms". Signals are not fulfilled; conditions are. It is the main line of each failed test. (The English "must hold at a time at 750 ms" is weak too.) | All nine `u2Tests.kind.*` with `u2Tests.expectation.at`, `src/i18n/catalog/u2Tests.ts:93`, `:108-116`. | `tests-es.txt`, `format.ts` |
| WS-09 | visible | **One screen names one result in several ways.** Passed is "Pasó", "Superado", "Superada", "CORRECTA" and "pasaron"; a signal is "verdadero", "true" and "TRUE" in the same results panel and lesson. The glossary asks for TRUE and FALSE as the program writes them. Fix: "Aprobada / Fallida" and TRUE / FALSE everywhere. | `u2Tests.status.*`, `console.passed`, `inspector.testStatus.*`, `lab.pass`, `u2Tests.value.*`, `signal.cue.*`; `src/learn/gradeRecord.ts:99`. | `tests-es.txt` |
| WS-10 | visible | **"Reiniciar" is Reset and Restart.** The palette offers "Reiniciar el runtime" (Reset, F8) and "Reiniciar la simulación" (Restart). On a board the button "Reiniciar" asks "¿Restablecer el PLC?". Alarms are "reiniciadas" too. Fix: "Restablecer" for Reset, "Reiniciar" for Restart. | `src/i18n/es.ts:223`, `:272`; `studioCommands.ts:39`; also `lab.reset` "Restablecer" against `plant.reset` "Reiniciar". 22 live messages use "reiniciar", 4 "restablecer". | `palette-es.txt` |
| WS-11 | visible | **"Enclavar" is used for latch and for interlock**, two ideas the course teaches apart. The Ladder path has "Enclavar una alarma…: bobinas SET y RESET" and, later, "Enclavamientos en diagrama de escalera". The Structured Text twin is titled "Retener una alarma", as the glossary asks. | `lessons/set-reset-alarm-latch-ladder/text.es.json` title; `src/i18n/catalog/examples.ts:181`, `:184`. | `terms.py`, "latch" |
| WS-12 | visible | **Placeholders make wrong sentences.** With 1: "1 tareas" on every build of a one-task project, "Tareas: 1 configuradas", "Referencias a Start: 1 usos en 1 archivos" (21 messages; English shares 20). Without article or gender: "Se insertó transición T(TRUE) después de Step1, conectado a él", "mantenga pulsado Pulsador de prueba (DI0) ahora", "active Protección cerrada". "Conservado a las 1:05". The cycle counter shows "1,012", which reads as a decimal. Fix: `.one` forms, articles in the names, the interface locale in `toLocaleString`. | `toolbarMsg.builtSavedWorkspaceLocally`, `project.configured`, `refs.header`; `src/editors/sfc/keyboard.ts:161-171`; `src/components/LearnBoardCheck.tsx:49-56`; `src/components/OperationalStatusBar.tsx:122`. | `format-output.txt`, `status-es.txt` |
| WS-13 | visible | **Data that no language test reads breaks the glossary.** "Una banda o una compuerta" in the course home, although the glossary says that "banda" is not the belt; "Learn nunca las inicia"; "La versión en Ladder"; "petición" for request; "un comando" where the table beside it says "Orden"; "cuadro" and "bloque" for "caja de función"; "preset" and "preselección"; "crudo" and "bruto" in twin lessons; "código inicial". Fix: run the same test over `course.json`, `lesson.json`, the scenes and the parts, with these words added. | `src/learn/lessonLanguage.test.ts` reads lesson texts and the catalog only. Counts per word in `terms.txt`: for example "petición" 20 texts, "cuadro" 6, "bruto" 15 against "crudo" 5. | `terms.py`; `learn-home-es.txt:1439` |
| WS-14 | visible | **A plant and its lesson use different names for the same thing on one screen.** Emergency stop: "paro" on the part and its button, "parada" in 5 lessons, one of them (timed tank) about that button. Also tarima / palé / paleta, cajón / caja, estante / estantería, mecanizado / maquinado, fusión / unión, contenedor / depósito / retirador, visualizador / pantalla / indicador numérico. The fault lesson says to choose "stuckOn"; the list offers "Sensor atascado en activo". The crossing lesson speaks of WALK; its live plant shows "CAMINAR". | Places and the word to keep in section 4. "Paro de emergencia" in 24 lesson texts, "parada de emergencia" in 22. | `terms.txt` |
| WS-15 | visible | **"Archivo" is both file and archive.** The build menu offers "Exportar archivo del proyecto…" (the zip) and "Exportar proyecto" (the JSON), which nobody can tell apart, and the first breaks into two lines. "Importar un archivo de proyecto" reads as "import a project file". The error messages already say "archivo comprimido". | `src/i18n/catalog/workbench.ts:271-277`; `command.file.export`; six `importArchive.*` keys. | `build-menu-es.png` |
| WS-16 | visible | **The locked stage has a name it does not have in a third of the lessons, and its button does not fit.** "Reflexione se abre cuando…", but in 41 of 127 lessons the stage is "Reflexionar" (and "Predecir", "Editar"…; 86 use "Prediga", "Edite"…). "6 · Bloqueada" needs 98 px where 81 fit, so it falls to a second row in every lesson not yet passed; the English fits. Fix: one form for all lessons, and only the lock icon in the button. | `src/i18n/catalog/u3Guide.ts:42`; `src/components/guide/GuideStages.tsx:46`. Row height 54 px in Spanish, 28 px in English at 1366 px. | `lesson1-practice-es.png` |
| WS-17 | later | **The interface has several words for one thing.** Bind: enlazar, asociar, asignar, vínculo (in Ladder, "F2 asigna", then "Asociar…"). Breakpoint: "punto de parada", "punto de interrupción". SFC: three names. Add: añadir (11), agregar (42). Host: "host", "equipo anfitrión" and "Los escenarios del equipo no admiten este proyecto", which reads as "the team's scenarios". Track and path are both "ruta", and path is also "camino". Full list in section 4. | Counts from the 3,130 live messages. | `dump.ts`, then search `pairs.txt` |
| WS-18 | later | **Literal wording a technician would not use**: "Hechos de la planta", "superó su presupuesto", "compilada desde la confirmación abc123" (commit), "califica el hardware", "no despliega". One accent mistake: "límitela" for "limítela". Decimals: comma in 38 texts, point in 4 ("3.5 kg", "3.3 V", "2.5 s" twice). "Guardar la configuración" runs 2 to 24 px out of its box when the editor is split at 1366 px. | `plantView.ts:264`, `moduleText.ts:506`, `settingsSurface.ts:67`, `toolchain.checksOnlyLocalFirmware`; `lessons/plant-tank-level-scaling-ladder`; `lessons/kit.json`, `plant-scenes/weight-sorting`. | `fit.ts`, `spell.ts` |

## 4. Strings and their correction

**WS-07, meaning**

| Place | Now | Corrected |
|---|---|---|
| `settings.communication.scopeBody` | … la placa elegida, el soporte del tiempo de ejecución y la evidencia de la versión. | … la placa elegida, la compatibilidad del runtime y la evidencia de la versión. |
| `studio.flow.savedFirst` | Se guardó el proyecto antes. Puede cambiarlo en las preferencias. | El proyecto se guardó antes de continuar. Puede cambiar este comportamiento en las preferencias. |
| `plantScene.mustBeBoolean` | {key} debe ser verdadero o falso | {key} debe ser true o false |
| `examples.batch_count_fbd.summary` | … enciende una lámpara hasta que el operador la borra. | … enciende una lámpara hasta que el operador pone la cuenta a cero. |
| `statusText.browserLimits` | El tiempo sigue la ventana de la aplicación. | Los tiempos dependen de que la ventana de la aplicación esté activa. |
| `plant.fault.stall` (menu of faults of a belt) | Detención | Motor bloqueado |
| `learnReading.try.error.compile` | No se pudo construir el programa… | No se pudo compilar el programa… |
| `plant-estop-interlocks`, `-ladder`, `lesson.json` | la pista de hardware llega con la ejecución HIL | la ruta de hardware llega con la ejecución HIL |
| `set-reset-alarm-latch-ladder`, stage 1 | Fault pulsa ON a los 10 ms. | Fault da un pulso en ON a los 10 ms. |
| `ld-edges`, stages 0 and 5 | Haga que BoxArrived pulse durante un ciclo… La llegada pulsa entonces… | Haga que BoxArrived dé un pulso de un ciclo… El pulso de llegada aparece entonces… |
| `plant-colour-separation`, `-ladder` (4 texts each) | mientras la placa la empuja | mientras el empujador la empuja ("placa" is the board everywhere else) |

**WS-08, expectations** (with the time the scenario gives; a window needs both ends)

| Now | Corrected |
|---|---|
| Las señales deben cumplirse en un instante a los {ms} ms | La condición debe cumplirse a los {ms} ms |
| Las señales deben cumplirse dentro de un tiempo / durante un tiempo | La condición debe cumplirse dentro del plazo / durante todo el intervalo |
| Las señales deben cumplirse en algún momento / siempre; nunca deben cumplirse | La condición debe cumplirse en algún momento / siempre; no debe cumplirse nunca |
| Las señales deben cumplirse hasta una condición | La condición debe mantenerse hasta que se cumpla la otra |
| La señal debe subir / bajar | Debe haber un flanco ascendente / descendente |

**WS-10 and WS-11**

| Place | Now | Corrected |
|---|---|---|
| `toolbar.reset.label`, `command.debug.reset` | Reiniciar el runtime | Restablecer el runtime |
| `toolbar.reset.title`, `plant.reset`, `plant.panel.resetPlant`, `learnReading.try.reset` | Reiniciar (la planta) | Restablecer (la planta) |
| `examples.tank_level.summary` | … enclavan una alarma hasta que se reinicie. | … activan una alarma que queda retenida hasta el reset. |
| `examples.motor_plant.summary` | … enclava una falla. | … deja retenida una falla. |
| `set-reset-alarm-latch-ladder`, title | Enclavar una alarma en escalera… | Retener una alarma en escalera… |

**WS-12, placeholders**

| Place | Now, with real values | Corrected |
|---|---|---|
| `project.configured` | Tareas: 1 configuradas | Tareas configuradas: 1 |
| `toolbarMsg.builtSavedWorkspaceLocally` | …, 1 tareas, … | …, 1 tarea, … (`toolbarMsg.tasks.one` exists) |
| `sfc.inserted` | Se insertó transición T(TRUE). | Se insertó la transición T(TRUE). |
| `sfc.inserted.after` | … después de Step1, conectado a él. | … después de Step1 y con un cable entre ambos. |
| `ld.selected`, `ld.elementDeleted`, `ld.bound`, `ld.inserted` | Se eliminó contacto normalmente abierto Start. | Elemento eliminado: contacto normalmente abierto Start. |
| `learn.hardware.step.press` | mantenga pulsado Pulsador de prueba (DI0) ahora | mantenga pulsado ahora: Pulsador de prueba (DI0) |
| `learn.hardware.step.on` | active Protección cerrada (DI1) ahora | active ahora: Protección cerrada (DI1) |
| `recovery.keptAt` | conservado a las 1:05 | conservado hoy, 1:05 |

**WS-13 and WS-14, the word to keep**

| Keep | Replace, and where |
|---|---|
| cinta | "una banda" in `course.json` modules.12.why and paths.2.summary |
| Aprender | "Learn nunca las inicia" (`learnHardware.ts:59`) |
| en diagrama de escalera | "en Ladder" in `plant-build-belt-scene-ladder` and `plant-change-scene-ladder`, `lesson.json` |
| solicitud | "petición" in `plant-warehouse`, `plant-merge-lines` and its Ladder twin, `st-user-function`, `plant.text.blocked.*` |
| orden | "un comando" in `plant-change-scene` and its twin (hint 2) |
| caja de función, caja de comparación | "cuadro" in `plant-tank-level-scaling-ladder`; "bloque" in `ld-compare-math`, `ld-analog-scaling`, `plant-timed-tank-ladder`, `plant-weight-sorting-ladder`, `plant-belt-transfer-ladder` |
| valor preestablecido | "preset" in `plant-counted-queue`; "preselección" in `plant-layer-palletizer` |
| valor crudo, cuentas | "bruto", "en bruto" in 5 lessons; `plantEditor.rawMin`, `rawMax` |
| proyecto inicial | "código inicial" in 4 tank lessons |
| contenido (payload) | "Carga útil del LWT" (`mqtt.lwtPayload`) |
| paro de emergencia | "parada de emergencia" in 5 lessons, some wiring labels and `examples.packing_station.summary`; the glossary has no row for it |
| tarima | "palé" in `st-while-repeat` and the scale; "paletas" in the inductive, capacitive and limit switch parts |
| cajón | "una caja" for the crate in `plant-scenes/lift-stacking` |
| estantería | "estante" in `plant.text.stored.*`, `plant.camera.rack` and the warehouse scene |
| centro de mecanizado | "centros de maquinado" in `plant-scenes/balanced-production-line` |
| fusión | "Unión de dos líneas", "zona de unión" in `plant-scenes/merge-lines` |
| contenedor | "depósito" in 4 lessons, "retiradores" in the two height scenes |
| indicador numérico | "visualizador" in 4 tank lessons, "pantalla" in one of them |
| torre de luces | "luz de columna" in `plant-timed-tank` |
| placa del estudiante | "placa de aprendizaje" in `settings.firmware.*`, "firmware de aprendizaje" |

**WS-17, the word to keep in the interface**

| Keep | Replace |
|---|---|
| enlazar | asociar (`ld.bind`, `ld.bound`, `fbd.bind.say`), asigna (`ld.arrowsMoveTheCursor`), Vínculo (`plant.activity.colBinding`), "no está conectada" (`testDiag.SCENE_BINDING_INVALID`) |
| punto de interrupción | punto de parada (`editor.menu.breakpoint`, `src/editors/keymap.ts:26` and the breakpoint actions) |
| diagrama funcional secuencial | "Diagrama de funciones secuenciales" (`newObject.language.SFC`), "gráfico de funciones secuenciales" (`search.scopeAll`) |
| agregar | añadir, 11 messages; in Ladder "Agregar peldaño" is answered by "Se añadió el peldaño" |
| eliminar | borrar (`editor.menu.deleteRung` against `ld.deleteRung` "Eliminar el peldaño") |
| simulación, or nothing | "escenarios del equipo", "equipo anfitrión", "escenario del host registrado" |
| runtime | "Entorno de ejecución" (`studio.status.detail.runtime`, `editor.readFault`) |
| área de trabajo | banco (`app.workbenchFailedTitle`), panel, entorno (`workbench.inspector.region`) |
| cargar | "no despliega" in two `toolchain.*` messages |
| trama | "frame" (`plantIo.exit.TIMEOUT`, `.PROTOCOL`, `plant.ioMode.grantMismatch`) |
| disposición | "diseño" for layout (`command.view.resetLayout`, `layout.reset.done`, `studio.document.maximised`) |
| la terminal; el shell; las fuentes | "el terminal" (3), "la shell" (`deploy.transfer.shell`), "los fuentes" (`refs.buildOlder`) |
| ciclos excedidos | "sobrepasos" (`studio.status.overruns`) |
| mapeo de E/S | "asignación de E/S" (`project.configureHardwareTargetI`, over a button that says "Mapeo de E/S") |
| Observación | "variables vigiladas" (`command.view.watch`, `panel.watch.empty.title`) |
| contacto de flanco ascendente (P) | "contacto de flanco positivo" (`keymap.ts`) and "de transición positiva" (`ld.kind.contact_p`) |
| ruta de aprendizaje (path); modalidad or another word for track | "Rutas" for Simulation and Hardware on the same page; "Este camino" above the button "Continuar la ruta" (`course.json` paths) |

## 5. What is good and must not be lost

- The register holds everywhere it was looked for: no voseo and no tuteo in 3,218 messages, 127 lessons, the scenes and the parts.
- Spelling: 3,351 different Spanish words checked, one mistake found.
- No key is missing in either language, and most sentences are written in Spanish and not carried over word by word ("El archivo sigue modificado. El panel de salida indica el motivo.").
- The lessons say the same as the English, with the same times and values, and name the buttons as the screen shows them, because the labels are inserted from the catalog.
- On the screens opened, Spanish text was not cut anywhere with the default layout.
