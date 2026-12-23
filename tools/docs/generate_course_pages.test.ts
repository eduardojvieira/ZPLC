import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';

import { LESSON_INDEX } from '../../packages/zplc-ide/src/generated/lessonIndex';
import { lessonNeedsComm } from '../../packages/zplc-ide/src/learn/commLimit';
import { courseOrder } from '../../packages/zplc-ide/src/learn/course';
import { alternativePairs } from '../../packages/zplc-ide/src/learn/lessonSiblings';
import { faceplateEn, faceplateEs } from '../../packages/zplc-ide/src/i18n/catalog/faceplate';
import { PAGES, outputs } from './generate_course_pages';
import { LANGS, LANG_DIR, ROOT } from './reference-lib';

describe('LRN-035 course pages: a page for every module and lesson, generated from the lesson packages', () => {
  it('has a page for every module and every lesson of the index, in both languages, and the plants page', () => {
    const paths = PAGES.map((page) => page.path);
    for (const module of LESSON_INDEX.course.modules) expect(paths).toContain(`learn/modules/module-${module.id}.md`);
    for (const lesson of LESSON_INDEX.lessons) expect(paths).toContain(`learn/lessons/${lesson.id}.md`);
    expect(paths).toContain('learn/plants.md');
    expect(outputs()).toHaveLength(PAGES.length * LANGS.length);
  });

  it('states the facts of the manifest on the lesson page and links the prerequisites and the module', () => {
    const lesson = LESSON_INDEX.lessons.find((entry) => entry.prerequisites.length > 0)!;
    const page = PAGES.find((entry) => entry.path === `learn/lessons/${lesson.id}.md`)!;
    const body = page.body('en');
    expect(body).toContain(`${lesson.estimatedMinutes} minutes`);
    expect(body).toContain(lesson.languages.join(', '));
    for (const id of lesson.prerequisites) expect(body).toContain(`(./${id}.md)`);
    expect(body).toContain(`(../modules/module-${lesson.module}.md)`);
  });

  it('SR-06 opens every lesson page by saying that the lesson runs in the application, with the download, before anything else', () => {
    for (const lesson of LESSON_INDEX.lessons) {
      const page = PAGES.find((entry) => entry.path === `learn/lessons/${lesson.id}.md`)!;
      const first = (lang: 'en' | 'es') => page.body(lang).split('\n\n')[0];
      expect([lesson.id, first('en')]).toEqual([
        lesson.id,
        expect.stringMatching(/opens in the ZPLC application.*\]\(\/download\).*\*\*Learn\*\*/),
      ]);
      expect([lesson.id, first('es')]).toEqual([
        lesson.id,
        expect.stringMatching(/se abre en la aplicación ZPLC.*\]\(\/download\).*\*\*Aprender\*\*/),
      ]);
    }
  });

  it('says whether the lesson opens on a reading page, so the Ladder path can be told from the other lessons', () => {
    const page = (id: string) => PAGES.find((entry) => entry.path === `learn/lessons/${id}.md`)!;
    // Every lesson has a reading page since 2026-12-05: each page is checked against its own package, not one of each kind.
    for (const lesson of LESSON_INDEX.lessons) {
      const read = 'reading' in lesson && Boolean(lesson.reading);
      const en = `- Reading page: ${read ? 'yes' : 'no'}`;
      const es = `- Página de lectura: ${read ? 'sí' : 'no'}`;
      expect([lesson.id, page(lesson.id).body('en')]).toEqual([lesson.id, expect.stringContaining(en)]);
      expect([lesson.id, page(lesson.id).body('es')]).toEqual([lesson.id, expect.stringContaining(es)]);
    }
  });

  it('says why a lesson is not in the simulation and what to do instead, as it says it for a board', () => {
    const only = LESSON_INDEX.lessons.filter((lesson) => lesson.unsupported.simulation);
    expect(only.map((lesson) => lesson.id)).toContain('verify-my-board');
    for (const lesson of only)
      for (const lang of LANGS) {
        const body = PAGES.find((entry) => entry.path === `learn/lessons/${lesson.id}.md`)!.body(lang);
        expect(body).toContain(lesson.unsupported.simulation!.reason[lang]);
        expect(body).toContain(lesson.unsupported.simulation!.instead[lang]);
      }
  });

  it('says on the page of a Modbus or MQTT lesson, and on no other, that Windows cannot check it', () => {
    const limit = { en: 'install.md#known-limit-on-windows', es: 'install.md#límite-conocido-en-windows' };
    for (const lesson of LESSON_INDEX.lessons) {
      const page = PAGES.find((entry) => entry.path === `learn/lessons/${lesson.id}.md`)!;
      const said = LANGS.map((lang) => page.body(lang).includes(limit[lang]));
      expect([lesson.id, ...said]).toEqual([lesson.id, lessonNeedsComm(lesson.id), lessonNeedsComm(lesson.id)]);
    }
    expect(LESSON_INDEX.lessons.some((lesson) => lessonNeedsComm(lesson.id))).toBe(true);
  });

  it('says on the module index how many lessons the course has, because a lesson in two languages is listed twice', () => {
    const pairs = alternativePairs(LESSON_INDEX).length;
    const lessons = LESSON_INDEX.lessons.length - pairs;
    const page = PAGES.find((entry) => entry.path === 'learn/modules/index.md')!;
    expect(page.body('en')).toContain(`The course has ${lessons} lessons, and ${pairs} of them come in two languages`);
    expect(page.body('es')).toContain(`El curso tiene ${lessons} lecciones, y ${pairs} de ellas vienen en dos lenguajes`);
  });

  it('writes the Spanish page from the Spanish text of the package, not the English one', () => {
    const lesson = LESSON_INDEX.lessons[0]!;
    const page = PAGES.find((entry) => entry.path === `learn/lessons/${lesson.id}.md`)!;
    const spanish = JSON.parse(readFileSync(`${ROOT}packages/zplc-ide/lessons/${lesson.id}/text.es.json`, 'utf8')) as { title: string };
    expect(page.title.es).toBe(spanish.title);
    expect(page.body('es')).toContain('minutos');
  });

  it('LRN-006 lists the lessons of a module in course order, the order Learn shows, and says why the module sits where it does', () => {
    for (const module of LESSON_INDEX.course.modules) {
      const page = PAGES.find((entry) => entry.path === `learn/modules/module-${module.id}.md`)!;
      for (const lang of LANGS) {
        const body = page.body(lang);
        expect(body).toContain(module.why[lang]);
        const listed = [...body.matchAll(/\(\.\.\/lessons\/([a-z0-9-]+)\.md\)/g)].map((match) => match[1]);
        expect([module.id, lang, listed]).toEqual([
          module.id,
          lang,
          courseOrder(LESSON_INDEX)
            .filter((lesson) => lesson.module === module.id)
            .map((lesson) => lesson.id),
        ]);
      }
    }
  });

  it('lists each plant with the lessons that use it', () => {
    const body = PAGES.find((entry) => entry.path === 'learn/plants.md')!.body('en');
    for (const lesson of LESSON_INDEX.lessons) if (lesson.plant) expect(body).toContain(`\`${lesson.plant}\``);
  });

  it('CRS-011 a scene lesson page links the page of its scene, and the target exists in both languages', () => {
    const lesson = LESSON_INDEX.lessons.find((entry) => entry.scene === 'belt-to-sensor')!;
    const page = PAGES.find((entry) => entry.path === `learn/lessons/${lesson.id}.md`)!;
    expect(page.body('en')).toContain('- Plant: [Belt to sensor](../../plant/scenes/belt-to-sensor.md)');
    expect(page.body('en')).not.toContain('- Plant: none');
    for (const lang of LANGS) expect(existsSync(`${ROOT}${LANG_DIR[lang]}/plant/scenes/belt-to-sensor.md`)).toBe(true);
  });

  it('CRS-011 the Spanish page links the Spanish scene page', () => {
    const lesson = LESSON_INDEX.lessons.find((entry) => entry.scene === 'buffer-release')!;
    const page = PAGES.find((entry) => entry.path === `learn/lessons/${lesson.id}.md`)!;
    expect(page.body('es')).toContain('- Planta: [Búfer y liberación](../../plant/scenes/buffer-release.md)');
  });

  it('PLT-013 the pages of the lessons that name no scene keep their Plant line as before', () => {
    const plain = LESSON_INDEX.lessons.filter((entry) => !entry.scene);
    expect(plain.length).toBeGreaterThan(60);
    for (const lesson of plain) {
      const body = PAGES.find((entry) => entry.path === `learn/lessons/${lesson.id}.md`)!.body('en');
      expect(body).toContain(`- Plant: ${lesson.plant ? `[\`${lesson.plant}\`](../plants.md)` : 'none'}`);
      expect(body).not.toContain('plant/scenes/');
    }
  });

  it('CRS-011 the plants page lists scenes and their lessons', () => {
    const body = PAGES.find((entry) => entry.path === 'learn/plants.md')!.body('en');
    expect(body).toContain('This page says which lesson uses each simulated machine');
    expect(body).toContain('## Scenes');
    for (const lesson of LESSON_INDEX.lessons.filter((entry) => entry.scene)) expect(body).toContain(`(./lessons/${lesson.id}.md)`);
    expect(body).toContain('[Belt to sensor](../plant/scenes/belt-to-sensor.md)');
    expect(PAGES.find((entry) => entry.path === 'learn/plants.md')!.body('es')).toContain('## Escenas');
  });

  it('keeps the committed pages in step with the packages (drift check), beside the sidebar and hidden from nobody (SR-07)', () => {
    for (const { file, content } of outputs()) {
      expect([file, readFileSync(`${ROOT}${file}`, 'utf8')]).toEqual([file, content]);
      expect(content).toContain('\ndisplayed_sidebar: docsSidebar\n');
      expect(content).not.toContain('unlisted');
    }
  });
});

describe(
  'LRN-035 stopgap, the faceplate leg: the faceplate page, in both languages, linked from Learn (the board kit pages are still to ' +
    'come)',
  () => {
    const page = (lang: 'en' | 'es') =>
      readFileSync(
        `${ROOT}${lang === 'en' ? 'docs/docs' : 'docs/i18n/es/docusaurus-plugin-content-docs/current'}/learn/faceplate.md`,
        'utf8',
      );
    const learn = (lang: 'en' | 'es') =>
      readFileSync(`${ROOT}${lang === 'en' ? 'docs/docs' : 'docs/i18n/es/docusaurus-plugin-content-docs/current'}/learn/index.md`, 'utf8');

    it(
      'LRN-035 stopgap: says what the faceplate lists, how each input is operated and when a change reaches the program, in the words ' +
        'Studio shows',
      () => {
        for (const [lang, catalog] of [
          ['en', faceplateEn],
          ['es', faceplateEs],
        ] as const) {
          // Markdown wraps lines, so the page is read with its whitespace folded.
          const text = page(lang).replace(/\s+/g, ' ');
          // The page quotes the faceplate as Studio labels it, so a renamed label shows here as a stale page.
          for (const key of [
            'faceplate.title',
            'faceplate.pending',
            'faceplate.applied',
            'faceplate.hold',
            'faceplate.set',
            'faceplate.noMap',
          ] as const)
            expect([lang, key, text.includes(catalog[key])]).toEqual([lang, key, true]);
          expect(text).toMatch(lang === 'en' ? /## When a change reaches the program/ : /## Cuándo llega un cambio al programa/);
          expect(learn(lang)).toContain('](./faceplate.md)');
        }
      },
    );
  },
);
