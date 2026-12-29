import { afterEach, describe, expect, it } from 'bun:test';
import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { useIDEStore } = await import('../store/useIDEStore');
const { useAppSettings } = await import('../store/useAppSettings');
const { useLearnUi } = await import('../learn/learnUi');
const { useLearnProgress } = await import('../learn/progressState');
const { LESSON_INDEX, lessonContentStatus, loadLessonContent, resetLessonContent, setLessonContentReader } =
  await import('../learn/lessonCatalog');
const { fullLessonContent, installFullLessonContent } = await import('../test/lessonContent');
const { isCommandBound } = await import('../commands/bus');
const { LearnPanel } = await import('./LearnPanel');
const { Guide } = await import('./guide/Guide');
const { LearnReadingView } = await import('./LearnReadingView');
const { LearnOutline } = await import('./learn/LearnOutline');

const lesson = LESSON_INDEX.lessons[0]!;

function prepare() {
  dom.patchStore(useAppSettings, {
    settings: { ...useAppSettings.getState().settings, unlockAllLessons: true, hideSolutions: false },
  } as never);
  dom.patchStore(useLearnProgress, { document: null, loaded: true, failed: false } as never);
  dom.patchStore(useLearnUi, {
    selected: lesson.id,
    stage: null,
    starting: false,
    workspace: null,
    homeOpen: false,
    reading: null,
  } as never);
  dom.patchStore(useIDEStore, { isProjectOpen: true, projectOpenError: null } as never);
}

afterEach(() => {
  resetLessonContent();
  installFullLessonContent();
});

async function failLoad() {
  resetLessonContent();
  await expect(
    loadLessonContent(async () => {
      throw new Error('private chunk details');
    }),
  ).rejects.toThrow('private chunk details');
  expect(lessonContentStatus()).toBe('error');
}

const surfaces = [
  { name: 'Learn panel', render: () => <LearnPanel /> },
  { name: 'Guide', render: () => <Guide /> },
  {
    name: 'reading page',
    render: () => {
      useLearnUi.setState({ reading: lesson.id });
      return <LearnReadingView />;
    },
  },
  { name: 'outline', render: () => <LearnOutline /> },
] as const;

describe('the lesson texts that could not load', () => {
  it('say so in words and offer a retry in the Learn panel, Guide, reading page and outline, in both languages', async () => {
    for (const locale of ['en', 'es'] as const) {
      const t = dom.tFor(locale);
      await failLoad();
      for (const surface of surfaces) {
        prepare();
        const view = dom.render(surface.render(), { locale });
        const error = document.querySelector('[data-lesson-content-error]');
        expect({ surface: surface.name, locale, text: error?.textContent }).toEqual({
          surface: surface.name,
          locale,
          text: expect.stringContaining(t('learn.content.failed')),
        });
        expect(document.querySelector('[data-lesson-content-retry]')?.textContent).toContain(t('learn.content.retry'));
        expect(document.body.textContent ?? '').not.toContain('private chunk details');
        view.unmount();
      }
    }
  });

  it('show the loading words while the chunk is on its way', async () => {
    let release!: (content: Awaited<ReturnType<typeof fullLessonContent>>) => void;
    const waiting = new Promise<Awaited<ReturnType<typeof fullLessonContent>>>((resolve) => {
      release = resolve;
    });
    prepare();
    resetLessonContent();
    const loading = loadLessonContent(() => waiting);
    expect(lessonContentStatus()).toBe('loading');
    for (const surface of surfaces) {
      prepare();
      const view = dom.render(surface.render());
      expect(document.querySelector('[data-lesson-content-loading]')?.textContent).toContain(dom.t('learn.content.loading'));
      expect(document.querySelector('[data-lesson-content-error]')).toBeNull();
      view.unmount();
    }
    release(fullLessonContent());
    await loading;
  });

  it('the Guide without texts keeps no stage and lists no Check; with them, both come', async () => {
    const calls: string[] = [];
    const lessonStage = {
      report: async (stage: { lessonId: string; stage: string }) => void calls.push([stage.lessonId, stage.stage].join(' ')),
      clear: async () => void calls.push('clear'),
    };
    const before = window.electronAPI;
    window.electronAPI = { ...before, lessonStage } as never;
    try {
      prepare();
      await failLoad();
      setLessonContentReader(async () => fullLessonContent());
      const view = dom.render(<Guide />);
      expect(calls).toEqual(['clear']);
      expect(isCommandBound('learn.check')).toBe(false);
      await view.user.click(dom.screen.getByRole('button', { name: dom.t('learn.content.retry') }));
      await dom.waitFor(() => expect(isCommandBound('learn.check')).toBe(true));
      expect(calls).toHaveLength(2);
      expect(calls[1]).toMatch(new RegExp(['^', lesson.id, ' [a-z-]+$'].join('')));
      view.unmount();
    } finally {
      window.electronAPI = before;
    }
  });

  it('a retry installs the texts and brings the lesson back', async () => {
    prepare();
    await failLoad();
    setLessonContentReader(async () => fullLessonContent());
    const view = dom.render(<LearnPanel />);
    await view.user.click(dom.screen.getByRole('button', { name: dom.t('learn.content.retry') }));
    await dom.waitFor(() => expect(lessonContentStatus()).toBe('ready'));
    await dom.waitFor(() => expect(dom.screen.getByText(lesson.text.en.stages[0]!.title)).toBeTruthy());
    expect(document.querySelector('[data-lesson-content-error]')).toBeNull();
  });
});
