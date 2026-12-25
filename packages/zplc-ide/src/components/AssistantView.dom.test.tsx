import { afterEach, describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

// AIX-003, AIX-004, AI-18, AI-20: one Assistant, with its name and its modes in the language of the interface, four ways in with the
// context attached, places that open on a click, and a bounded follow-up.
const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { useIDEStore } = await import('../store/useIDEStore');
const { AssistantView } = await import('./AssistantView');
const { diagnosticIntent, failureIntent, lessonIntent, openAssistantWith, selectionIntent, useAssistantEntry } =
  await import('../store/useAssistantEntry');
const { useAssistantProvider } = await import('../shell/useSelection');
const { useKeptValues } = await import('../store/useKept');
const { takeTurn } = await import('../ipc/workspaceTurn');

type Sent = Record<string, unknown>;
const sent: Sent[] = [];
const answers: unknown[] = [];
let status: Record<string, unknown> = { configured: true, enabled: true, keyStored: true, vaultAvailable: true };
const HOSTED = { endpoint: 'https://api.example.test', model: 'gpt-test' };
let provider = HOSTED;

function bridge() {
  sent.length = 0;
  (window as unknown as { electronAPI?: unknown }).electronAPI = {
    aiProvider: {
      getStatus: async () => status,
      getConfig: async () => ({ enabled: status.enabled, ...provider }),
      request: async (request: Sent) => {
        sent.push(request);
        return answers.shift() ?? { ok: true, answer: `answer ${sent.length}` };
      },
      cancel: async () => ({ requested: false }),
    },
    workspaceTests: undefined,
  };
}
const setStatus = (next: Record<string, unknown>) => {
  status = next;
};
function project(extra: Record<string, unknown> = {}) {
  dom.patchStore(useIDEStore, {
    isProjectOpen: true,
    projectSession: 7,
    workspaceScenarioLink: { projectSession: 7, workspaceId: '0f2ce877-e0d6-43ca-89a7-df17a4927f51' },
    activeFileId: null,
    fileTree: null,
    ...extra,
  } as never);
}
afterEach(() => {
  delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  useAssistantEntry.getState().take();
  useKeptValues.setState({ session: null, values: {} });
  useAssistantProvider.setState({ available: false, address: null });
  answers.length = 0;
  provider = HOSTED;
  status = { configured: true, enabled: true, keyStored: true, vaultAvailable: true };
});

async function render(locale: 'en' | 'es' = 'en') {
  bridge();
  project();
  const view = dom.render(<AssistantView />, { locale });
  await dom.settle();
  const send = () => view.getByRole('button', { name: dom.tFor(locale)('console.sendRequest') });
  await dom.waitFor(() => expect(view.getByRole('button', { name: dom.tFor(locale)('console.refreshStatus') })).toBeTruthy());
  const prompt = () => view.getByLabelText(dom.tFor(locale)('console.request')) as HTMLTextAreaElement;
  const ask = async (text: string) => {
    await view.user.clear(prompt());
    await view.user.type(prompt(), text);
    await dom.waitFor(() => expect((send() as HTMLButtonElement).disabled).toBe(false));
    await view.user.click(send());
    await dom.waitFor(() => expect(view.queryByText(new RegExp(`answer ${sent.length}$`))).toBeTruthy());
  };
  return { ...view, send, prompt, ask };
}

describe('one Assistant, named and worded in the interface language (AI-20)', () => {
  it('AI-20 says Assistant in English and Asistente in Spanish, and never Agent or Agente', async () => {
    const en = await render('en');
    expect(en.getByRole('heading', { name: 'Assistant' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\bagent\b/i);
    en.unmount();
    const es = await render('es');
    expect(es.getByRole('heading', { name: 'Asistente' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\bagente\b/i);
  });

  it('AI-20 shows the four modes in the interface language, each with a short tooltip', async () => {
    const en = await render('en');
    expect(en.getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Ask', 'Plan', 'Edit', 'Debug']);
    for (const mode of ['ask', 'plan', 'edit', 'debug'] as const) {
      await en.user.hover(en.getByRole('radio', { name: dom.t(`assistant.mode.${mode}`) }));
      expect(await en.findByText(dom.t(`assistant.mode.${mode}.tip`))).toBeTruthy();
      await en.user.unhover(en.getByRole('radio', { name: dom.t(`assistant.mode.${mode}`) }));
    }
    en.unmount();
    const es = await render('es');
    expect(es.getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Preguntar', 'Planificar', 'Editar', 'Depurar']);
  });
});

describe('the Assistant opened with a context (AIX-003)', () => {
  it('AIX-003 a problem selects debug, prefills the request, shows a removable chip and sends the diagnostic', async () => {
    const view = await render();
    dom.act(() =>
      openAssistantWith(diagnosticIntent({ message: 'Undeclared variable Run', file: 'src/Main.st', line: 14, code: 'E_UNDECLARED' })),
    );
    await dom.waitFor(() => expect(view.getByRole('radio', { name: 'Debug' }).getAttribute('aria-checked')).toBe('true'));
    expect(view.prompt().value.length).toBeGreaterThan(5);
    expect(document.activeElement).toBe(view.prompt());
    const chip = view.getByRole('group', { name: dom.t('assistant.chip.region') });
    expect(chip.textContent).toContain('E_UNDECLARED');
    await view.user.click(view.getByRole('button', { name: dom.t('assistant.chip.remove') }));
    expect(view.queryByRole('group', { name: dom.t('assistant.chip.region') })).toBeNull();
  });

  it('AIX-003 the attached diagnostic goes with the request, once, through the provider; a removed chip goes with nothing', async () => {
    const view = await render();
    dom.act(() =>
      openAssistantWith(diagnosticIntent({ message: 'Undeclared variable Run', file: 'src/Main.st', line: 14, code: 'E_UNDECLARED' })),
    );
    await dom.waitFor(() => expect(view.prompt().value.length).toBeGreaterThan(5));
    await view.user.click(view.send());
    await dom.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      mode: 'debug',
      locale: 'en',
      diagnostics: [{ code: 'E_UNDECLARED', message: 'Undeclared variable Run', path: 'src/Main.st', line: 14 }],
    });
    await view.user.click(view.getByRole('button', { name: dom.t('assistant.chip.remove') }));
    await view.ask('and now?');
    expect(sent[1]!.diagnostics ?? []).toEqual([]);
  });

  it('AIX-003 the lesson hint selects ask, attaches the lesson, and the Assistant never says a lesson is passed', async () => {
    const view = await render();
    dom.act(() => openAssistantWith(lessonIntent('ld-no-nc-contacts', 'No NC contacts')));
    await dom.waitFor(() => expect(view.getByRole('radio', { name: 'Ask' }).getAttribute('aria-checked')).toBe('true'));
    expect(view.getByText(dom.t('assistant.lessonStance'))).toBeTruthy();
    await view.user.click(view.send());
    await dom.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ mode: 'ask', lessonContext: { lessonId: 'ld-no-nc-contacts' } });
    expect(document.body.textContent).not.toMatch(/\b(you have passed|lesson passed|passed the lesson)\b/i);
  });
});

describe('an explanation that came with a change outside Edit (R4-30)', () => {
  it('R4-30 shows the explanation and says, in both languages, that Edit offers the change', async () => {
    for (const locale of ['en', 'es'] as const) {
      const view = await render(locale);
      answers.push({ ok: true, answer: 'The coil is never written.', withheld: 'edit-mode' });
      await view.user.type(view.prompt(), 'why?');
      await view.user.click(view.send());
      expect(await view.findByText('The coil is never written.')).toBeTruthy();
      const notice = view.getByText(dom.tFor(locale)('assistant.withheld.editMode', { mode: dom.tFor(locale)('assistant.mode.edit') }));
      expect(notice.textContent).toContain(dom.tFor(locale)('assistant.mode.edit'));
      expect(view.queryByRole('button', { name: dom.tFor(locale)('console.reviewProposedChange') })).toBeNull();
      // in a lesson whose solutions are hidden it says that instead (R4-29)
      answers.push({ ok: true, answer: 'Look at the stop contact.', withheld: 'solutions-hidden' });
      await view.user.click(view.send());
      expect(await view.findByText(dom.tFor(locale)('assistant.withheld.solutionsHidden'))).toBeTruthy();
      view.unmount();
    }
  });
});

describe('the privacy page says what the Assistant sends (R4-31)', () => {
  it('R4-31 no way in sends plant facts, a stage or a program signal, and the page says so in both languages', async () => {
    const view = await render();
    project({ debug: { ...useIDEStore.getState().debug, nativeTrace: [{ uptimeMs: 10, cycles: 1 }] } });
    const intents = [
      diagnosticIntent({ message: 'Undeclared', file: 'src/Main.st', line: 1 }),
      failureIntent({
        id: 'Belt',
        kind: 'at',
        atMs: 10,
        index: 0,
        checks: [{ signal: 'fact:count:EyeFar', expected: true, observed: false }],
      }),
      lessonIntent('ld-no-nc-contacts', 'Stop'),
      selectionIntent('src/Main.st', { startLine: 1, endLine: 1, text: 'PROGRAM Main' }),
    ];
    for (const [index, intent] of intents.entries()) {
      dom.act(() => openAssistantWith(intent));
      await dom.waitFor(() => expect((view.send() as HTMLButtonElement).disabled).toBe(false));
      await view.user.click(view.send());
      await dom.waitFor(() => expect(sent).toHaveLength(index + 1));
    }
    for (const request of sent) {
      expect(Object.keys(request)).not.toContain('facts');
      expect(JSON.stringify(request)).not.toContain('"stage"');
      for (const sample of (request.trace ?? []) as Array<{ signal: string }>) expect(sample.signal).toBe('runtime.cycles');
    }
    const docs = join(import.meta.dir, '../../../../docs');
    for (const [file, facts, stage, trace] of [
      ['docs/ide/ai-privacy.md', 'no screen of ZPLC sends any', 'ZPLC sends none', 'the count of scans as the only signal'],
      [
        'i18n/es/docusaurus-plugin-content-docs/current/ide/ai-privacy.md',
        'ninguna pantalla de ZPLC envía alguno',
        'ZPLC no envía ninguna',
        'la cantidad de ciclos como única señal',
      ],
    ] as const) {
      const lines = readFileSync(join(docs, file), 'utf8').split('\n');
      const row = (field: string) => lines.find((line) => line.startsWith(`| \`${field}\``));
      expect(row('facts'), file).toContain(facts);
      expect(row('lessonContext'), file).toContain(stage);
      expect(row('trace'), file).toContain(trace);
    }
  });
});

describe('places in an answer open on a click (AIX-004)', () => {
  it('AIX-004 a file and line of the answer is a button that opens that line; an unknown place stays text', async () => {
    const view = await render();
    const navigated: Array<[string, number, number]> = [];
    project({
      fileTree: {
        id: 'root',
        name: 'p',
        type: 'directory',
        path: '',
        children: [{ id: 'file:src/Main.st', name: 'Main.st', type: 'file', path: 'src/Main.st' }],
      },
      loadedFiles: new Map([['file:src/Main.st', { id: 'file:src/Main.st', path: 'src/Main.st', content: 'a\nb\nc\nd' }]]),
      navigateToCompilerDiagnostic: async (file: string, line: number, column: number) => {
        navigated.push([file, line, column]);
        return true;
      },
    });
    answers.push({ ok: true, answer: 'The fault is at src/Main.st:3 and also in src/Gone.st:1.' });
    await view.user.type(view.prompt(), 'where?');
    await view.user.click(view.send());
    const place = await view.findByRole('button', { name: 'src/Main.st:3' });
    await view.user.click(place);
    expect(navigated).toEqual([['src/Main.st', 3, 1]]);
    expect(view.queryByRole('button', { name: 'src/Gone.st:1' })).toBeNull();
    expect(view.getByText(/src\/Gone\.st:1/)).toBeTruthy();
  });
});

describe('a key-free endpoint without an OS vault (AIX-006, AI-17)', () => {
  const status = (vaultReason: string) => ({ configured: true, enabled: true, keyStored: false, vaultAvailable: false, vaultReason });

  it('AIX-006 is offered and sends, and the status line says there is no key vault, never that one is available', async () => {
    for (const [locale, line] of [
      ['en', 'Provider enabled · no key stored · no OS key vault, so a key cannot be stored.'],
      [
        'es',
        'Proveedor habilitado · sin clave almacenada · sin almacén de claves del sistema, por lo que no se puede almacenar una clave.',
      ],
    ] as const) {
      for (const reason of ['unavailable', 'insecure-backend']) {
        setStatus(status(reason));
        const view = await render(locale);
        await dom.waitFor(() => expect(view.getByText(line, { exact: true }), `${locale} ${reason}`).toBeTruthy());
        expect(view.container.textContent).not.toMatch(/vault available|almacén de claves disponible/);
        await view.ask('what is a scan?');
        expect(sent.at(-1)).toMatchObject({ mode: 'ask', prompt: 'what is a scan?' });
        view.unmount();
      }
    }
  }, 30_000);

  it('AIX-006 with a vault the status line is the one it always was', async () => {
    const view = await render('en');
    await dom.waitFor(() => expect(view.getByText('Provider enabled · key stored · vault available.', { exact: true })).toBeTruthy());
  });

  it('AIX-006 with a vault and no key the Spanish line is the one it always was', async () => {
    setStatus({ configured: true, enabled: true, keyStored: false, vaultAvailable: true });
    const view = await render('es');
    await dom.waitFor(() =>
      expect(view.getByText('Proveedor habilitado · clave no almacenada · almacén de claves disponible.', { exact: true })).toBeTruthy(),
    );
  });
});

describe('the follow-up turns (AI-18)', () => {
  it('AI-18 a plain first request carries no history, no selection and no attached context (existing behaviour)', async () => {
    const view = await render();
    await view.ask('what is a scan?');
    expect(Object.keys(sent[0]!).sort()).toEqual(['locale', 'mode', 'preparedFor', 'prompt', 'workspaceId']);
    expect(sent[0]).toMatchObject({ mode: 'ask', prompt: 'what is a scan?' });
  });

  it('AI-18 sends at most the last three exchanges, and New conversation starts again', async () => {
    const view = await render();
    for (let n = 1; n <= 5; n += 1) await view.ask(`question ${n}`);
    const history = sent[4]!.history as Array<{ role: string; text: string }>;
    expect(history.map((turn) => turn.text)).toEqual(['question 2', 'answer 2', 'question 3', 'answer 3', 'question 4', 'answer 4']);
    expect(history.map((turn) => turn.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user', 'assistant']);
    await view.user.click(view.getByRole('button', { name: dom.t('assistant.newConversation') }));
    await view.ask('fresh');
    expect(sent[5]!.history).toBeUndefined();
  });
});

/** A request that the test answers, or that the person cancels. */
const heldRequest = () => {
  let answer: (value: unknown) => void = () => undefined;
  const cancelled: string[] = [];
  const api = (window as unknown as { electronAPI: { aiProvider: Record<string, unknown> } }).electronAPI.aiProvider;
  api.request = (request: Sent) => {
    sent.push(request);
    return new Promise((resolve) => (answer = resolve));
  };
  api.cancel = async () => {
    cancelled.push('cancel');
    answer({ ok: false, code: 'CANCELLED' });
    return { requested: true };
  };
  return { answer: (text: string) => dom.act(async () => answer({ ok: true, answer: text })), cancelled };
};

describe('what was said to one provider is not sent to another (AI-18)', () => {
  const LOCAL = { endpoint: 'http://localhost:11434', model: 'llama' };
  /** The person saves another provider in Preferences: the form reads the provider again after a save. */
  const saveProvider = (next: typeof HOSTED) =>
    dom.act(async () => {
      provider = next;
      await useAssistantProvider.getState().refresh();
    });
  const said = (request: Sent | undefined) => ((request?.history ?? []) as Array<{ text: string }>).map((turn) => turn.text);

  for (const locale of ['en', 'es'] as const)
    it(`AI-18 the request to a new provider carries nothing said to the old one, and a line says so (${locale})`, async () => {
      provider = LOCAL;
      const view = await render(locale);
      const line = () => view.queryByText(dom.tFor(locale)('assistant.providerChanged')) !== null;
      await view.ask('secret recipe');
      expect(line()).toBe(false);
      await saveProvider(HOSTED);
      expect(line()).toBe(true);
      expect(view.queryByText('answer 1') === null).toBe(false); // the text stays on the screen
      await view.ask('and now?');
      expect(JSON.stringify(sent[1])).not.toContain('secret recipe');
      expect(JSON.stringify(sent[1])).not.toContain('answer 1');
      expect(sent[1]!.history).toBeUndefined();
      // the new provider remembers what was said to it, and only that
      await view.ask('third');
      expect(said(sent[2])).toEqual(['and now?', 'answer 2']);
      expect(line()).toBe(true);
    });

  it('AI-18 context attached for the old provider is not sent to the new one; context attached after is', async () => {
    provider = LOCAL;
    const view = await render();
    const problem = (code: string) => diagnosticIntent({ message: `Undeclared ${code}`, file: 'src/Main.st', line: 14, code });
    dom.act(() => openAssistantWith(problem('E_OLD')));
    await dom.waitFor(() => expect(view.prompt().value.length).toBeGreaterThan(5));
    await saveProvider(HOSTED);
    expect(view.queryByText(dom.t('assistant.providerChanged')) === null).toBe(false);
    await view.ask('what is a scan?');
    expect(JSON.stringify(sent[0])).not.toContain('E_OLD');
    dom.act(() => openAssistantWith(problem('E_NEW')));
    await dom.waitFor(() => expect(view.getByRole('group', { name: dom.t('assistant.chip.region') }).textContent).toContain('E_NEW'));
    expect(view.queryByText(dom.t('assistant.providerChanged')) === null).toBe(true);
    await view.ask('and this?');
    expect(JSON.stringify(sent[1]!.diagnostics)).toContain('E_NEW');
  });

  it('AI-18 another model of the same provider goes on with the conversation', async () => {
    const view = await render();
    await view.ask('question 1');
    await saveProvider({ ...HOSTED, model: 'gpt-other' });
    expect(view.queryByText(dom.t('assistant.providerChanged')) === null).toBe(true);
    await view.ask('question 2');
    expect(said(sent[1])).toEqual(['question 1', 'answer 1']);
  });

  it('AI-18 an answer of the old provider that arrives after the change is not sent to the new one', async () => {
    provider = LOCAL;
    const view = await render();
    const held = heldRequest();
    await view.user.type(view.prompt(), 'secret recipe');
    await view.user.click(view.send());
    await dom.waitFor(() => expect(sent).toHaveLength(1));
    await saveProvider(HOSTED);
    await held.answer('late answer');
    await view.user.clear(view.prompt());
    await view.user.type(view.prompt(), 'and now?');
    await view.user.click(view.send());
    await dom.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]!.history).toBeUndefined();
  });

  it('AI-18 a request says for which provider it was prepared, and its refusal says what to do', async () => {
    provider = { ...LOCAL, endpoint: 'http://localhost:11434/' };
    const view = await render();
    await view.ask('question 1');
    expect(sent[0]!.preparedFor).toBe('http://localhost:11434');
    answers.push({ ok: false, code: 'AI_CONTEXT_REJECTED', detail: 'provider-changed' });
    await view.user.click(view.send());
    expect(await view.findByText(dom.t('assistant.error.providerChanged'))).toBeTruthy();
    expect(sent[1]!.preparedFor).toBe('http://localhost:11434');
  });

  it('AI-18 nothing is sent when the provider cannot be read', async () => {
    const view = await render();
    await view.user.type(view.prompt(), 'question 1');
    await dom.waitFor(() => expect((view.send() as HTMLButtonElement).disabled).toBe(false));
    const api = (window as unknown as { electronAPI: { aiProvider: Record<string, unknown> } }).electronAPI.aiProvider;
    api.getConfig = async () => {
      throw new Error('down');
    };
    await view.user.click(view.send());
    await dom.waitFor(() => expect(view.queryByRole('button', { name: dom.t('console.cancelRequest') }) === null).toBe(true));
    expect(sent).toEqual([]);
  });

  it('AI-18 a change that this window did not hear of: nothing goes to the new provider until Send is pressed again', async () => {
    provider = LOCAL;
    const view = await render();
    await view.ask('secret recipe');
    provider = HOSTED;
    await view.user.clear(view.prompt());
    await view.user.type(view.prompt(), 'and now?');
    await view.user.click(view.send());
    expect(await view.findByText(dom.t('assistant.error.providerChanged'))).toBeTruthy();
    expect(sent).toHaveLength(1);
    expect(view.queryByText(dom.t('assistant.providerChanged')) === null).toBe(false);
    expect(view.prompt().value).toBe('and now?');
    await view.user.click(view.send());
    await dom.waitFor(() => expect(sent).toHaveLength(2));
    expect([sent[1]!.preparedFor, sent[1]!.prompt, sent[1]!.history]).toEqual([HOSTED.endpoint, 'and now?', undefined]);
  });

  for (const known of [true, false])
    it(`AI-18 Cancel pressed while the address is read sends nothing (${known ? 'known before' : 'not known before'})`, async () => {
      const view = await render();
      const api = (window as unknown as { electronAPI: { aiProvider: Record<string, unknown> } }).electronAPI.aiProvider;
      const read = api.getConfig as () => Promise<unknown>;
      await view.user.type(view.prompt(), 'secret recipe');
      if (!known) dom.act(() => useAssistantProvider.setState({ address: null }));
      let go: () => void = () => undefined;
      const held = new Promise<void>((resolve) => (go = resolve));
      api.getConfig = async () => (await held, read());
      await view.user.click(view.send());
      await view.user.click(await view.findByRole('button', { name: dom.t('console.cancelRequest') }));
      await dom.act(async () => go());
      expect(await view.findByText(dom.t('assistant.error.cancelled'))).toBeTruthy();
      expect(sent).toEqual([]);
      await view.user.click(view.send());
      await dom.waitFor(() => expect(sent).toHaveLength(1));
    });

  // The request waits for the end of a run, a build or a review of the same project: the provider is the one of the moment of the press.
  const WAYS = [
    ['a typed request', null],
    ['a problem', diagnosticIntent({ message: 'Undeclared E_OLD', file: 'src/Main.st', line: 14, code: 'E_OLD' })],
    ['a failed test', failureIntent({ id: 'E_OLD' })],
    ['a lesson', lessonIntent('ld-no-nc-contacts', 'E_OLD')],
    ['a selection', selectionIntent('src/Main.st', { startLine: 1, endLine: 1, text: 'E_OLD' })],
  ] as const;
  for (const locale of ['en', 'es'] as const)
    for (const [way, intent] of WAYS)
      for (const heard of [true, false])
        it(`AI-18 ${way} that waits while the provider changes is not sent (${locale}, ${heard ? 'heard' : 'not heard'})`, async () => {
          provider = LOCAL;
          const view = await render(locale);
          const tests = {};
          (window as unknown as { electronAPI: { workspaceTests: unknown } }).electronAPI.workspaceTests = tests;
          let end: () => void = () => undefined;
          const running = takeTurn(tests, 'run', () => new Promise<void>((resolve) => (end = resolve)));
          if (intent) dom.act(() => openAssistantWith(intent));
          await view.user.clear(view.prompt());
          await view.user.type(view.prompt(), 'secret recipe');
          await view.user.click(view.send());
          await dom.settle();
          expect(sent).toEqual([]);
          if (heard) await saveProvider(HOSTED);
          else provider = HOSTED;
          await dom.act(async () => {
            end();
            await running;
          });
          expect(await view.findByText(dom.tFor(locale)('assistant.error.providerChanged'))).toBeTruthy();
          expect(sent).toEqual([]);
          // the person reads it, and sends the text to the new one; what was attached for the old one stays out
          await view.user.click(view.send());
          await dom.waitFor(() => expect(sent).toHaveLength(1));
          expect([sent[0]!.preparedFor, sent[0]!.prompt]).toEqual([HOSTED.endpoint, 'secret recipe']);
          expect(JSON.stringify(sent[0])).not.toContain('E_OLD');
          expect(sent[0]!.lessonContext).toBeUndefined();
        });
});

describe('the Assistant made anew in the other sidebar (AI-18, UX-023)', () => {
  const again = async () => {
    const view = dom.render(<AssistantView />);
    await dom.settle();
    return view;
  };

  it('AI-18 the request, the mode, the answer and the conversation are there, and the next request follows it up', async () => {
    const first = await render();
    await first.user.click(first.getByRole('radio', { name: 'Plan' }));
    await first.ask('question 1');
    await first.user.clear(first.prompt());
    await first.user.type(first.prompt(), 'and then');
    first.unmount();
    const second = await again();
    expect(second.getByRole('radio', { name: 'Plan' }).getAttribute('aria-checked')).toBe('true');
    expect((second.getByLabelText(dom.t('console.request')) as HTMLTextAreaElement).value).toBe('and then');
    expect(second.queryByText('answer 1') === null).toBe(false);
    await dom.waitFor(() =>
      expect((second.getByRole('button', { name: dom.t('console.sendRequest') }) as HTMLButtonElement).disabled).toBe(false),
    );
    await second.user.click(second.getByRole('button', { name: dom.t('console.sendRequest') }));
    await dom.waitFor(() => expect(sent).toHaveLength(2));
    expect((sent[1]!.history as Array<{ text: string }>).map((turn) => turn.text)).toEqual(['question 1', 'answer 1']);
  });

  it('AI-18 an answer that arrives while the Assistant changes sidebar is shown and joins the conversation', async () => {
    const first = await render();
    const held = heldRequest();
    await first.user.type(first.prompt(), 'question 1');
    await first.user.click(first.send());
    await dom.waitFor(() => expect(sent).toHaveLength(1));
    first.unmount();
    // while neither sidebar shows it, or after the other one does
    await held.answer('late answer');
    const second = await again();
    expect(second.queryByText('late answer') === null).toBe(false);
    expect(second.queryByRole('button', { name: dom.t('assistant.newConversation') }) === null).toBe(false);
  });

  it('AI-18 a request on its way can be cancelled from the other sidebar', async () => {
    const first = await render();
    const held = heldRequest();
    await first.user.type(first.prompt(), 'question 1');
    await first.user.click(first.send());
    await dom.waitFor(() => expect(sent).toHaveLength(1));
    first.unmount();
    const second = await again();
    expect((second.getByLabelText(dom.t('console.request')) as HTMLTextAreaElement).disabled).toBe(true);
    await second.user.click(second.getByRole('button', { name: dom.t('console.cancelRequest') }));
    await dom.settle();
    expect(held.cancelled).toEqual(['cancel']);
    expect(second.queryByRole('button', { name: dom.t('console.cancelRequest') }) === null).toBe(true);
  });

  it('AIX-003 a place that asks for the Assistant while an answer is on its way does not let a second request start', async () => {
    const view = await render();
    const held = heldRequest();
    await view.user.type(view.prompt(), 'question 1');
    await view.user.click(view.send());
    await dom.waitFor(() => expect(sent).toHaveLength(1));
    dom.act(() => openAssistantWith(lessonIntent('ld-no-nc-contacts', 'No NC contacts')));
    await dom.waitFor(() => expect(view.queryByText(dom.t('assistant.lessonStance')) === null).toBe(false));
    expect((view.send() as HTMLButtonElement).disabled).toBe(true);
    expect(view.queryByRole('button', { name: dom.t('console.cancelRequest') }) === null).toBe(false);
    await held.answer('answer 1');
    expect(view.queryByText('answer 1') === null).toBe(false);
    // what the place asked is ready to send
    expect(view.prompt().value).toBe(dom.t('assistant.prompt.hint'));
    await dom.waitFor(() => expect((view.send() as HTMLButtonElement).disabled).toBe(false));
  });

  it('AI-18 another project starts empty, and an answer to the one before does not land in it', async () => {
    const first = await render();
    const held = heldRequest();
    await first.user.type(first.prompt(), 'question 1');
    await first.user.click(first.send());
    await dom.waitFor(() => expect(sent).toHaveLength(1));
    dom.act(() => useIDEStore.setState({ projectSession: 8 }));
    expect(first.prompt().value).toBe('');
    await first.user.type(first.prompt(), 'new project');
    await held.answer('late answer');
    await dom.settle();
    expect(first.prompt().value).toBe('new project');
    expect(first.queryByText('late answer') === null).toBe(true);
    expect(first.queryByRole('button', { name: dom.t('assistant.newConversation') }) === null).toBe(true);
  });
});
