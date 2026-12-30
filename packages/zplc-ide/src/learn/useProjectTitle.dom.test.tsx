// ST-11: with a lesson open, the window is titled with the lesson, not with the identifier of its starter project.
import { describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { LESSON_INDEX } = await import('../generated/lessonIndex');
const { useIDEStore } = await import('../store/useIDEStore');
const { useLearnUi } = await import('./learnUi');
const { CommandBarCenter } = await import('../shell/CommandBarCenter');
const { PlaceBar } = await import('../components/PlaceBar');

const lesson = LESSON_INDEX.lessons.find((entry) => entry.id === 'plant-belt-to-sensor-ladder')!;
const file = { id: 'file:src/Main.st', path: 'src/Main.st', name: 'Main.st', language: 'ST', content: '' };

function open(session: number, locale: 'en' | 'es') {
  dom.patchStore(useIDEStore, {
    projectName: 'plant_belt_to_sensor_ladder_starter',
    projectSession: 7,
    loadedFiles: new Map([[file.id, file]]),
  } as never);
  dom.patchStore(useLearnUi, { workspace: { lessonId: lesson.id, session } });
  const view = dom.render(
    <>
      <CommandBarCenter />
      <PlaceBar viewId={file.id} />
    </>,
    { locale },
  );
  const shown = [document.querySelector('[data-project-name]')!, document.querySelector('[data-place-bar] button')!];
  const texts = shown.map((element) => element.textContent);
  view.unmount();
  return texts;
}

describe('the title of the open project (ST-11)', () => {
  it('is the title of the lesson, in the language of the application', () => {
    for (const locale of ['en', 'es'] as const) expect(open(7, locale)).toEqual([lesson.text[locale].title, lesson.text[locale].title]);
    expect(lesson.text.en.title).not.toBe(lesson.text.es.title);
  });

  it('is the name of the project once another project is open', () => {
    expect(open(6, 'en')).toEqual(['plant_belt_to_sensor_ladder_starter', 'plant_belt_to_sensor_ladder_starter']);
  });

  it('is whole under the pointer where a small window cuts it (UXV-004)', async () => {
    dom.patchStore(useIDEStore, { projectName: 'plant_belt_to_sensor_ladder_starter', projectSession: 7 } as never);
    dom.patchStore(useLearnUi, { workspace: { lessonId: lesson.id, session: 7 } });
    const { user } = dom.render(<CommandBarCenter />, { locale: 'es' });
    await user.hover(document.querySelector('[data-project-name]')!);
    expect((await dom.screen.findByRole('tooltip')).textContent).toBe(lesson.text.es.title);
  });
});
