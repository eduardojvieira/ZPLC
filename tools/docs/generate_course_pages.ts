// The course pages of the docs site, generated from the lesson packages (LRN-035).
//
//   bun tools/docs/generate_course_pages.ts           write a page for every module and lesson, and the plants page, in both languages
//   bun tools/docs/generate_course_pages.ts --check   exit 1 when a page is missing or stale
//
// The source is packages/zplc-ide/src/generated/lessonIndex.ts, itself generated from the packages under
// packages/zplc-ide/lessons (tools/ci/generate-lesson-index.ts --check holds it fresh). The pages are not items of the
// sidebar (there are over a hundred of them): they show it, and are reached from the course outline, which links the module index.
import { LESSON_INDEX } from '../../packages/zplc-ide/src/generated/lessonIndex.ts';
import { SCENE_INDEX } from '../../packages/zplc-ide/src/generated/sceneIndex.ts';
import { lessonNeedsComm } from '../../packages/zplc-ide/src/learn/commLimit.ts';
import { courseOrder } from '../../packages/zplc-ide/src/learn/course.ts';
import { alternativePairs } from '../../packages/zplc-ide/src/learn/lessonSiblings.ts';
import { code, outputsOf, prose, runGenerator, table, type L10n, type Lang, type ReferencePage } from './reference-lib';
import { wiringSection } from './generate_hardware_pages';

export const GENERATOR = 'tools/docs/generate_course_pages.ts';
type Lesson = (typeof LESSON_INDEX.lessons)[number];
type Module = (typeof LESSON_INDEX.course.modules)[number];

const LEVEL: Record<string, L10n> = {
  foundation: { en: 'Foundation', es: 'Fundamentos' },
  intermediate: { en: 'Intermediate', es: 'Intermedio' },
  advanced: { en: 'Advanced', es: 'Avanzado' },
};
const TRACK: Record<string, L10n> = { simulation: { en: 'Simulation', es: 'Simulación' }, hardware: { en: 'Hardware', es: 'Hardware' } };
const level = (id: string, lang: Lang) => LEVEL[id]?.[lang] ?? id;
// The order Learn shows (LRN-006): Kahn's order over modules, positions and prerequisites, not the `order` number alone.
const ORDERED = courseOrder(LESSON_INDEX);
const lessonsOf = (module: Module): Lesson[] => ORDERED.filter((lesson) => lesson.module === module.id);
const titleOf = (lesson: Lesson, lang: Lang) => lesson.text[lang].title;
const trackNames = (tracks: readonly string[], lang: Lang) => tracks.map((track) => TRACK[track]?.[lang] ?? track).join(', ');

const T = {
  facts: { en: 'Facts', es: 'Datos' },
  module: { en: 'Module', es: 'Módulo' },
  level: { en: 'Level', es: 'Nivel' },
  time: { en: 'Estimated time', es: 'Tiempo estimado' },
  minutes: { en: 'minutes', es: 'minutos' },
  languages: { en: 'Languages', es: 'Lenguajes' },
  tracks: { en: 'Tracks', es: 'Modalidades' },
  plant: { en: 'Plant', es: 'Planta' },
  reading: { en: 'Reading page', es: 'Página de lectura' },
  yes: { en: 'yes', es: 'sí' },
  no: { en: 'no', es: 'no' },
  none: { en: 'none', es: 'ninguna' },
  prerequisites: { en: 'Prerequisites', es: 'Requisitos previos' },
  objectives: { en: 'Objectives', es: 'Objetivos' },
  stages: { en: 'Stages', es: 'Etapas' },
  scope: { en: 'What the evidence covers', es: 'Qué cubre la evidencia' },
  hardware: { en: 'On a board', es: 'En una placa' },
  simulation: { en: 'In simulation', es: 'En simulación' },
  lessons: { en: 'Lessons', es: 'Lecciones' },
  requires: { en: 'Requires module', es: 'Requiere el módulo' },
  lesson: { en: 'Lesson', es: 'Lección' },
  modules: { en: 'Modules', es: 'Módulos' },
  used: { en: 'Used by', es: 'La usan' },
  scenes: { en: 'Scenes', es: 'Escenas' },
  scene: { en: 'Scene', es: 'Escena' },
  usedScene: { en: 'Used by', es: 'La usan' },
} satisfies Record<string, L10n>;

const sceneName = (id: string, lang: Lang) => SCENE_INDEX.find((scene) => scene.id === id)?.names[lang] ?? id;
/** The Plant fact of a lesson page: the scene a scene lesson runs on (CRS-011), else its 2.0 plant, else none. */
function plantFact(lesson: Lesson, lang: Lang): string {
  if (lesson.scene) return `[${prose(sceneName(lesson.scene, lang))}](../../plant/scenes/${lesson.scene}.md)`;
  return lesson.plant ? `[${code(lesson.plant)}](../plants.md)` : T.none[lang];
}

/** The first words of a lesson page (SR-06): a reader who comes from the site or a search engine must not take it for the lesson. */
const RUNS_IN_THE_APPLICATION: L10n = {
  en:
    'This lesson opens in the ZPLC application, not in the browser: [download ZPLC](/download), open it and choose **Learn**. This page ' +
    'says what the lesson is about.',
  es:
    'Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y ' +
    'elija **Aprender**. Esta página dice de qué trata la lección.',
};

/** A lesson that talks to the Modbus server or the MQTT broker of the simulation: the simulator of Windows has neither block. */
const NOT_ON_WINDOWS: L10n = {
  en:
    'On Windows you can read this lesson and write its program, but not check it: the simulator there has no Modbus or MQTT blocks ' +
    '([known limit](../../getting-started/install.md#known-limit-on-windows-simulator-communication)).',
  es:
    'En Windows puede leer esta lección y escribir su programa, pero no comprobarlo: el simulador de ese sistema no tiene los bloques ' +
    'Modbus ni MQTT ([límite conocido](../../getting-started/install.md#límite-conocido-en-windows-comunicación-del-simulador)).',
};

function lessonBody(lesson: Lesson, lang: Lang): string {
  const text = lesson.text[lang];
  const facts = [
    `- ${T.module[lang]}: [${lesson.module}](../modules/module-${lesson.module}.md)`,
    `- ${T.level[lang]}: ${level(lesson.level, lang)}`,
    `- ${T.time[lang]}: ${lesson.estimatedMinutes} ${T.minutes[lang]}`,
    `- ${T.languages[lang]}: ${lesson.languages.join(', ')}`,
    `- ${T.tracks[lang]}: ${trackNames(lesson.tracks, lang)}`,
    `- ${T.reading[lang]}: ${('reading' in lesson && lesson.reading ? T.yes : T.no)[lang]}`,
    `- ${T.plant[lang]}: ${plantFact(lesson, lang)}`,
    ...(lesson.prerequisites.length > 0
      ? [`- ${T.prerequisites[lang]}: ${lesson.prerequisites.map((id) => `[${id}](./${id}.md)`).join(', ')}`]
      : []),
  ];
  const { hardware, simulation } = lesson.unsupported;
  return [
    RUNS_IN_THE_APPLICATION[lang],
    prose(text.summary),
    ...(lessonNeedsComm(lesson.id) ? [NOT_ON_WINDOWS[lang]] : []),
    `## ${T.facts[lang]}`,
    facts.join('\n'),
    `## ${T.objectives[lang]}`,
    text.objectives.map((objective: string) => `- ${prose(objective)}`).join('\n'),
    `## ${T.stages[lang]}`,
    text.stages.map((stage: { title: string; checkpoint: string }, index: number) => `${index + 1}. **${prose(stage.title)}**`).join('\n'),
    `## ${T.scope[lang]}`,
    prose(text.scope),
    ...(simulation ? [`## ${T.simulation[lang]}`, `${prose(simulation.reason[lang])} ${prose(simulation.instead[lang])}`] : []),
    ...(hardware
      ? [`## ${T.hardware[lang]}`, `${prose(hardware.reason[lang])} ${prose(hardware.instead[lang])}`]
      : wiringSection(lesson, lang)),
  ].join('\n\n');
}

function moduleBody(module: Module, lang: Lang): string {
  const rows = lessonsOf(module).map((lesson) => [
    `[${prose(titleOf(lesson, lang))}](../lessons/${lesson.id}.md)`,
    code(lesson.id),
    lesson.languages.join(', '),
    String(lesson.estimatedMinutes),
  ]);
  return [
    prose(module.why[lang]),
    [
      `- ${T.level[lang]}: ${level(module.level, lang)}`,
      `- ${T.tracks[lang]}: ${trackNames(module.tracks, lang)}`,
      ...(module.requires === null ? [] : [`- ${T.requires[lang]}: [${module.requires}](./module-${module.requires}.md)`]),
    ].join('\n'),
    `## ${T.lessons[lang]}`,
    rows.length > 0 ? table([T.lesson[lang], 'Id', T.languages[lang], T.minutes[lang]], rows) : T.none[lang],
  ].join('\n\n');
}

function moduleIndexBody(lang: Lang): string {
  const pairs = alternativePairs(LESSON_INDEX).length;
  const lessons = LESSON_INDEX.lessons.length - pairs;
  const intro: L10n = {
    en:
      `The course has ${lessons} lessons, and ${pairs} of them come in two languages, Structured Text and Ladder: you take one of the ` +
      'two. A module lists both, so the table counts such a lesson twice.',
    es:
      `El curso tiene ${lessons} lecciones, y ${pairs} de ellas vienen en dos lenguajes, texto estructurado y escalera: usted toma una ` +
      'de las dos. Un módulo enumera ambas, así que la tabla cuenta dos veces esas lecciones.',
  };
  return [
    intro[lang],
    table(
      [T.module[lang], T.level[lang], T.lessons[lang]],
      LESSON_INDEX.course.modules.map((module) => [
        `[${module.id}: ${prose(module.title[lang])}](./module-${module.id}.md)`,
        level(module.level, lang),
        String(lessonsOf(module).length),
      ]),
    ),
  ].join('\n\n');
}

function plantsBody(lang: Lang): string {
  const plants = [...new Set(LESSON_INDEX.lessons.flatMap((lesson) => (lesson.plant ? [lesson.plant] : [])))].sort();
  const intro: L10n = {
    en:
      'This page says which lesson uses each simulated machine. A plant is one of four machines that a lesson connects to your ' +
      'program: the lesson maps the signals of the plant to the inputs and outputs of its starter project. ' +
      '[Live plants](../plant/live-plants.md) explains those four: how they run with your program, what they show and the faults you ' +
      'can cause.',
    es:
      'Esta página dice qué lección usa cada máquina simulada. Una planta es una de cuatro máquinas que una lección conecta a su ' +
      'programa: la lección asigna las señales de la planta a las entradas y salidas de su proyecto inicial. ' +
      '[Plantas en vivo](../plant/live-plants.md) explica esas cuatro: cómo corren con su programa, qué muestran y las fallas que ' +
      'usted puede provocar.',
  };
  const sceneIntro: L10n = {
    en:
      'A scene lesson runs your program on a scene of the plant simulation instead of a plant of the list above. Each scene has its ' +
      'own page.',
    es:
      'Una lección de escena corre su programa en una escena de la simulación de la planta, en lugar de una planta de la lista ' +
      'anterior. Cada escena tiene su propia página.',
  };
  const sceneIds = SCENE_INDEX.map((scene) => scene.id).filter((id) => LESSON_INDEX.lessons.some((lesson) => lesson.scene === id));
  return [
    intro[lang],
    table(
      [T.plant[lang], T.used[lang]],
      plants.map((plant) => [
        code(plant),
        LESSON_INDEX.lessons
          .filter((lesson) => lesson.plant === plant)
          .map((lesson) => `[${prose(titleOf(lesson, lang))}](./lessons/${lesson.id}.md)`)
          .join(', '),
      ]),
    ),
    `## ${T.scenes[lang]}`,
    sceneIntro[lang],
    table(
      [T.scene[lang], T.usedScene[lang]],
      sceneIds.map((id) => [
        `[${prose(sceneName(id, lang))}](../plant/scenes/${id}.md)`,
        LESSON_INDEX.lessons
          .filter((lesson) => lesson.scene === id)
          .map((lesson) => `[${prose(titleOf(lesson, lang))}](./lessons/${lesson.id}.md)`)
          .join(', '),
      ]),
    ),
  ].join('\n\n');
}

export const PAGES: ReferencePage[] = [
  ...LESSON_INDEX.course.modules.map((module): ReferencePage => ({
    path: `learn/modules/module-${module.id}.md`,
    title: { en: `Module ${module.id}: ${module.title.en}`, es: `Módulo ${module.id}: ${module.title.es}` },
    label: { en: `Module ${module.id}`, es: `Módulo ${module.id}` },
    description: {
      en: `The lessons of module ${module.id} of the course, generated from the lesson packages.`,
      es: `Las lecciones del módulo ${module.id} del curso, generadas de los paquetes de lecciones.`,
    },
    body: (lang) => moduleBody(module, lang),
  })),
  {
    path: 'learn/modules/index.md',
    title: { en: 'Course modules', es: 'Módulos del curso' },
    label: { en: 'Course modules', es: 'Módulos del curso' },
    description: {
      en: 'Every module of the course, generated from the lesson packages.',
      es: 'Todos los módulos del curso, generados de los paquetes de lecciones.',
    },
    body: moduleIndexBody,
  },
  ...LESSON_INDEX.lessons.map((lesson): ReferencePage => ({
    path: `learn/lessons/${lesson.id}.md`,
    title: { en: lesson.text.en.title, es: lesson.text.es.title },
    label: { en: lesson.id, es: lesson.id },
    description: {
      en: `The lesson ${lesson.id}: level, time, languages and objectives, generated from its package.`,
      es: `La lección ${lesson.id}: nivel, tiempo, lenguajes y objetivos, generados de su paquete.`,
    },
    body: (lang) => lessonBody(lesson, lang),
  })),
  {
    path: 'learn/plants.md',
    title: { en: 'Lesson plants', es: 'Plantas de las lecciones' },
    label: { en: 'Lesson plants', es: 'Plantas de las lecciones' },
    description: {
      en: 'The simulated plants that lessons connect to your program, generated from the lesson packages.',
      es: 'Las plantas simuladas que las lecciones conectan a su programa, generadas de los paquetes de lecciones.',
    },
    body: plantsBody,
  },
];

/** The pages as they must be on disk: beside the sidebar and not in it, because it holds the outline and the outline links them. */
export const outputs = () =>
  outputsOf(GENERATOR, PAGES).map((output) => ({
    ...output,
    content: output.content.replace('tags: [reference, generated]', 'tags: [learn, generated]\ndisplayed_sidebar: docsSidebar'),
  }));

if (import.meta.main) process.exit(runGenerator(GENERATOR, outputs(), process.argv.slice(2)));
