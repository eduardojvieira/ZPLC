/**
 * JRN-005, journey 4 of spec 014 (the Assistant): set the assistant up, have a failed plant scenario explained, accept a
 * reviewed change in a textual and in a graphical language, run it and save it. The model is a scripted loopback server
 * (`mockModel.ts`), so nothing here depends on a model, a key or a network: what is asserted is what Studio sends, what it
 * shows and what it writes.
 */
import { cpSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { translate } from '../../src/i18n/translate';
import { assert } from '../run-desktop-smoke';
import { button, css, NotRunnablePackaged, type App } from '../journeyApp';
import { pressMod } from '../journeyKeys';
import type { Journey } from '../journeys';
import { keysOf, persona, matchesTemplate, type Persona, type Ui } from './persona';
import { stepShot } from './stepCapture';
import { text } from './support';
import type { Wire } from './mcpClient';
import { isProbe, startMockModel, type MockModel, type MockRequest } from './mockModel';

/** The catalogue of the language the interface shows: the persona's, once the journey has one (ZPLC_JOURNEY_LOCALE). */
let ui: Ui = (key, values) => translate('en', key, values);
const PROJECTS = join(import.meta.dir, '..', '..', 'projects');
const assistant = () => `[role="region"][aria-label=${JSON.stringify(ui('assistant.region'))}]`;
const MODEL = 'mock-plc-1';

/** Types into the field of a label: focus it, select what it holds, then type as a person would. */
async function fill(app: App, label: string, value: string): Promise<void> {
  const found = await app.eval<boolean>(
    `(() => { const label = [...document.querySelectorAll('[data-assistant-settings] label')]` +
      `.find((item) => item.textContent?.trim() === ${JSON.stringify(label)}); const control = label?.control; ` +
      `if (!control) return false; control.focus(); control.select?.(); return true; })()`,
  );
  assert(found, `Preferences has no field named ${label}.`);
  await pressMod(app, 'Ctrl+A');
  await app.type(value);
}

/** The fields and bounds of a request, as `docs/docs/ide/ai-privacy.md` ("Every field of a request") states them. */
function assertRequest(request: MockRequest, expected: { mode: string; historyTurns: number; activeFile?: string; locale: string }): void {
  const { body } = request;
  const say = (problem: string) => `${problem} (request: ${request.raw.slice(0, 300)})`;
  assert(
    request.authorization === null && !request.headerNames.includes('authorization'),
    say('A key-free endpoint received an Authorization header.'),
  );
  assert(Buffer.byteLength(request.raw) <= 128 * 1024, say('A request is larger than 128 KiB.'));
  assert(Object.keys(body).sort().join() === 'messages,model,stream', say(`The body has fields ${Object.keys(body).join()}.`));
  assert(body.model === MODEL && body.stream === false, say('The model is not the one of Preferences, or the request streams.'));
  assert(!('tools' in body) && !('tool_choice' in body) && !('functions' in body), say('The request offers the model tools.'));
  const messages = body.messages as Array<{ role: string; content: string }>;
  assert(
    messages[0]?.role === 'system' && messages[0].content.includes('ZPLC Assistant'),
    say('The first message is not the system policy.'),
  );
  const history = messages.slice(1, -1);
  assert(history.length === expected.historyTurns, say(`History holds ${history.length} turns, not ${expected.historyTurns}.`));
  assert(history.length <= 6, say('History is longer than three exchanges.'));
  history.forEach((turn, index) => {
    assert(turn.role === (index % 2 === 0 ? 'user' : 'assistant'), say('History does not alternate user and assistant, oldest first.'));
    assert(turn.content.length > 0 && Buffer.byteLength(turn.content) <= 2048, say('A history turn is empty or longer than 2048 bytes.'));
  });
  const last = messages.at(-1)!;
  assert(last.role === 'user', say('The last message is not the person.'));
  const user = JSON.parse(last.content) as Record<string, Wire>;
  const allowed = ['mode', 'prompt', 'locale', 'selection', 'activeFile', 'project', 'context', 'trace'];
  assert(
    Object.keys(user).every((key) => allowed.includes(key)),
    say(`The request carries a field of its own: ${Object.keys(user).join()}.`),
  );
  assert(user.mode === expected.mode, say(`The mode is ${user.mode}, not ${expected.mode}.`));
  assert(user.locale === expected.locale, say(`The locale is ${user.locale}, not ${expected.locale}.`));
  assert(
    typeof user.prompt === 'string' && user.prompt.length > 0 && Buffer.byteLength(user.prompt) <= 4096,
    say('The prompt is empty or longer than 4 KiB.'),
  );
  if (expected.activeFile) {
    assert(user.activeFile?.path === expected.activeFile, say(`The open program sent is ${user.activeFile?.path}.`));
    assert(Object.keys(user.activeFile).sort().join() === 'language,path,source', say('The open program has fields of its own.'));
    assert(Buffer.byteLength(user.activeFile.source) <= 64 * 1024, say('The open program is larger than 64 KiB.'));
  }
  const programs: string[] = user.project?.programs ?? [];
  assert(programs.length <= 128, say('The project summary lists more than 128 programs.'));
  const context = user.context ?? {};
  assert(
    Object.keys(context).every((key) =>
      ['manifest', 'plant', 'scenarios', 'failedScenarios', 'facts', 'diagnostics', 'lesson'].includes(key),
    ),
    say(`The context carries a field of its own: ${Object.keys(context).join()}.`),
  );
  assert((context.failedScenarios ?? []).length <= 4, say('More than 4 failed scenarios.'));
  for (const scenario of context.failedScenarios ?? [])
    assert(scenario.assertions.length <= 8, say('More than 8 failed expectations in a scenario.'));
  assert((context.diagnostics ?? []).length <= 32, say('More than 32 diagnostics.'));
  assert(
    (user.trace ?? []).length <= 32 && (expected.mode === 'debug' || user.trace === undefined),
    say('The trace is longer than 32 samples, or not in Debug.'),
  );
  // nothing that must never leave: the key, the secret of the manifest, a path of the machine, the endpoint, a tool call
  for (const forbidden of ['Bearer ', 'api_key', 'apiKey', '/home/', 'tool_calls', 'function_call'])
    assert(!request.raw.includes(forbidden), say(`The request carries ${JSON.stringify(forbidden)}.`));
  assert(!request.raw.includes('127.0.0.1'), say('The request carries the provider endpoint.'));
}

/** Waits for the answer of the model to show in the Assistant view, and returns what the view says. */
async function answerShown(app: App, phrase: string): Promise<string> {
  return app
    .until(
      `the assistant to show "${phrase}"`,
      async () => ((await text(app, assistant())).includes(phrase) ? text(app, assistant()) : undefined),
      30_000,
    )
    .catch(async (error: Error) => {
      throw new Error(
        `${error.message}: the Assistant says ${JSON.stringify((await text(app, assistant())).replace(/\s+/g, ' ').slice(-700))}`,
      );
    });
}

async function sendRequest(app: App): Promise<void> {
  await app.until('Send request to be enabled', async () => (await app.clickable(button(ui('console.sendRequest')))) || undefined);
  await app.click(button(ui('console.sendRequest')), 'Send request');
}

async function setPrompt(app: App, prompt: string): Promise<void> {
  await app.eval(`document.querySelector(${JSON.stringify(`${assistant()} textarea`)}).focus()`);
  await pressMod(app, 'Ctrl+A');
  await app.type(prompt);
}

/** Opens the Assistant in the secondary sidebar from its command, and takes the mode with its button. */
/**
 * Runs in the page (injected as source): each notification that lies over a mode button of the Assistant (the element at the centre
 * of the button is inside it), with its kind, status, title, box and the buttons it covers.
 */
export function noticesOverModes(): Array<{
  kind: string;
  status: string;
  title: string;
  rect: Record<string, number>;
  covered: string[];
}> {
  const modes = [...document.querySelectorAll('[id^="agent-mode-"]')];
  return [...document.querySelectorAll('[data-notification]')]
    .map((notice) => {
      const b = notice.getBoundingClientRect();
      const covered = modes
        .filter((mode) => {
          const r = mode.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return hit !== null && notice.contains(hit);
        })
        .map((mode) => mode.id);
      return {
        kind: notice.getAttribute('data-notification') ?? '',
        status: notice.getAttribute('data-status') ?? '',
        title: notice.querySelector('p')?.textContent?.trim() ?? '',
        rect: { x: b.x, y: b.y, width: b.width, height: b.height },
        covered,
      };
    })
    .filter((notice) => notice.covered.length > 0);
}

/** How long the journey lets a notice that covers a mode button stand before a person closes it. */
const NOTICE_WAIT_MS = 25_000;

async function inMode(
  app: App,
  you: Persona,
  mode: 'ask' | 'edit' | 'debug',
  covered: (label: string, evidence: Record<string, unknown>) => Promise<void>,
): Promise<void> {
  if (!(await app.visible(css(assistant())))) await you.palette('view.agent', 'command.view.agent');
  await app.until('the Assistant view', async () => (await app.visible(css(assistant()))) || undefined);
  const choice = css(`#agent-mode-${mode}`);
  // a person closes a notice that lies over the button (seen in es: the notice of the failed test over Ask); the table says so
  const close = css('[data-notification] > div:first-child > button[aria-label]');
  if (!(await app.clickable(choice)) && (await app.clickable(close))) {
    // the evidence of the overlap (UXV-004): which notice, its key, its box, what it covers, and that it still does after 25 s
    const started = Date.now();
    while (Date.now() - started < NOTICE_WAIT_MS && !(await app.clickable(choice))) await Bun.sleep(500);
    const waited = Date.now() - started;
    if (await app.clickable(choice)) app.note(`a notice covered the ${mode} mode of the Assistant and went away after ${waited} ms`);
    else {
      const notices = (await app.eval<Awaited<ReturnType<typeof noticesOverModes>>>(`(${noticesOverModes.toString()})()`)).map(
        (notice) => ({ ...notice, keys: keysOf(notice.title, you.locale) }),
      );
      await covered(`a notice still over the ${mode} mode of the Assistant after ${waited} ms`, { notices, coveringForMs: waited });
      app.note(`a notice covered the ${mode} mode of the Assistant for ${waited} ms: closed`);
      await app.click(close, 'the close button of the notice');
    }
  }
  await app.click(choice, `the ${mode} mode`);
}

/** Reviews the proposal and waits for the review document to accept it, with its difference shown and nothing written. */
async function acceptedReview(app: App, you: Persona): Promise<void> {
  await app.click(button(ui('console.reviewProposedChange')), 'Review proposed change');
  // the reviewed change arrives as a notice and moves no region: the person opens the review document (SHL-004, SHL-010)
  await you.palette('view.changes', 'command.view.changes');
  await app
    .until(
      'the review of the change',
      async () =>
        (await text(app, `[aria-label=${JSON.stringify(ui('console.changeReviewResult'))}]`)).includes(
          ui('console.acceptedTheChangePassed'),
        )
          ? true
          : undefined,
      90_000,
    )
    .catch(async (error: Error) => {
      throw new Error(
        `${error.message}: the review says ` +
          `${JSON.stringify((await text(app, `[aria-label=${JSON.stringify(ui('console.changeReviewResult'))}]`)).slice(0, 600))}`,
      );
    });
  await app.until(
    'the difference',
    async () =>
      (await app.visible(css(`[aria-label=${JSON.stringify(ui('console.changeReviewResult'))}] .monaco-diff-editor`))) || undefined,
    30_000,
  );
}

export const journeysJrn005Assistant: Journey[] = [
  {
    name: 'JRN-005 Journey 4 the Assistant, on a scripted local model, explains a failed scenario and saves reviewed ST and LD changes',
    example: 'plant_belt_to_sensor_starter',
    proves: ['JRN-005'],
    partly: ['AIX-003', 'AIX-004', 'AIX-006'],
    run: async (app, { root, project }) => {
      const model: MockModel = startMockModel();
      try {
        const stProject = join(root, 'st-project');
        const ldProject = join(root, 'ld-project');
        cpSync(join(PROJECTS, 'first_blink_starter'), stProject, { recursive: true });
        cpSync(join(PROJECTS, 'ld_alarm_latch_starter'), ldProject, { recursive: true });
        const solutionSt = readFileSync(join(PROJECTS, 'first_blink', 'src', 'FirstBlink.st'), 'utf8');
        const solutionLd = readFileSync(join(PROJECTS, 'ld_alarm_latch', 'src', 'AlarmLatchLd.ld.json'), 'utf8');

        const you = persona(app, root);
        ui = you.ui;
        const shot = (step: number, label: string) => stepShot(app, 4, step, label);
        // the language first, on the Welcome screen: nothing on screen is then written in another language
        await you.speakChosenLanguage(() => shot(0, 'Preferences on the Welcome screen, the language of the run chosen'));
        await you.openFolder(project);
        await shot(1, 'the project open');
        const say = (english: string, spanish: string) => (you.locale === 'es' ? spanish : english);

        // 1. setup: no provider, so no Assistant; Preferences takes an endpoint on this computer and no key
        await you.palette('file.preferences', 'command.file.preferences');
        await app.until(
          'the Assistant section of Preferences',
          async () => (await app.visible(css('[data-assistant-settings]'))) || undefined,
        );
        await app.click(css('[data-assistant-settings] input[type="checkbox"]'), 'Enabled');
        await fill(app, ui('console.endpoint'), model.endpoint);
        await fill(app, ui('console.model'), MODEL);
        await app.click(button(ui('configEditor.save')), 'Save');
        await app.until('the configuration saved', async () =>
          (await text(app, '[data-assistant-settings]')).includes(ui('assistant.configSaved')) ? true : undefined,
        );
        await app.click(button(ui('assistant.test')), 'Test connection');
        await app.until('the connection test to answer', async () =>
          matchesTemplate(await text(app, '[data-assistant-settings]'), ui('assistant.test.ok')) ? true : undefined,
        );
        const probe = model.requests.find(isProbe);
        assert(probe !== undefined && probe.authorization === null, 'The connection test sent no probe, or sent a key.');
        assert(
          JSON.stringify(probe!.body.messages) === JSON.stringify([{ role: 'user', content: 'ping' }]) && probe!.body.max_tokens === 1,
          `The probe carried more than the word ping: ${probe!.raw}`,
        );
        const stored = readFileSync(join(root, 'profile', 'ai-provider.json'), 'utf8');
        assert(!stored.includes('keyCiphertext'), 'A key was stored for an endpoint that needs none.');
        assert(
          (await app.eval<string>(`document.querySelector('[data-assistant-settings] input[type="password"]').value`)) === '',
          'The key field holds text.',
        );
        // the Assistant is now offered
        await shot(3, 'the assistant set up in Preferences, its connection tested');
        await you.palette('view.agent', 'command.view.agent');
        await app.until('the Assistant view', async () => (await app.visible(css(assistant()))) || undefined);

        // 2. Debug with a failed plant scenario: run the tests, ask the Assistant from the failed test
        await shot(4, 'the Assistant offered');
        await you.runTests();
        await app.click(css('#console-tab-tests'), 'the Tests tab of the results panel');
        await app.until(
          'the failed scenario with its explain button',
          async () => (await app.visible(button(ui('assistant.explainFailure')))) || undefined,
          60_000,
        );
        await shot(5, 'the failed scenario in the test results, with Explain this failure');
        // the scripted model answers in the language of the request, as a model asked in Spanish does
        model.enqueue(
          say(
            'The belt never ran: BeltToSensor.Run stays FALSE, so the box from fact:count:EyeFar never reached the far sensor. ' +
              'Look at what turns Run on after the start button (StartButton.pressed).',
            'La cinta nunca arrancó: BeltToSensor.Run queda en FALSE, así que la caja de fact:count:EyeFar nunca llegó al sensor ' +
              'lejano. Revise qué activa Run después del pulsador de arranque (StartButton.pressed).',
          ),
        );
        await app.click(button(ui('assistant.explainFailure')), 'Explain this failure');
        await app.until(
          'the Assistant in Debug with the failed test attached',
          async () => (await app.visible(css(`${assistant()} [role="group"]`))) || undefined,
        );
        assert((await text(app, assistant())).includes('belt-to-sensor'), 'The chip does not name the failed scenario.');
        await sendRequest(app);
        const explained = await answerShown(app, say('The belt never ran', 'La cinta nunca arrancó'));
        assert(explained.includes('fact:count:EyeFar'), 'The visible answer is not the scripted one.');
        await shot(6, 'the Assistant explains the failed scenario in Debug');
        const debug = model.chatRequests().at(-1)!;
        assertRequest(debug, { mode: 'debug', historyTurns: 0, locale: you.locale });
        const failed = JSON.parse((debug.body.messages as Wire[]).at(-1).content).context.failedScenarios;
        assert(failed?.[0]?.id === 'belt-to-sensor', `The request does not carry the failed scenario: ${JSON.stringify(failed)}`);
        assert(
          JSON.stringify(failed).includes('fact:count:EyeFar'),
          `A failed expectation does not name its signal: ${JSON.stringify(failed)}`,
        );

        // 3. a follow-up in Ask keeps the earlier exchange
        await app
          .click(css(`${assistant()} [aria-label="${ui('assistant.chip.remove')}"]`), 'Remove the attached context')
          .catch((error: unknown) => {
            // the chip may be gone already; a packaged app's refusal must still end the journey as not runnable
            if (error instanceof NotRunnablePackaged) throw error;
          });
        await inMode(app, you, 'ask', (label, evidence) => stepShot(app, 4, '06-notice', label, undefined, evidence));
        model.enqueue(
          say(
            'Add a latch: Run := (Run OR Start) AND NOT EyeFar; and pulse Emit when Start rises.',
            'Agregue un enclavamiento: Run := (Run OR Start) AND NOT EyeFar; y dé un pulso a Emit cuando Start sube.',
          ),
        );
        await setPrompt(app, say('And what would turn the belt on?', '¿Y qué pondría en marcha la cinta?'));
        await sendRequest(app);
        await answerShown(app, say('Add a latch', 'Agregue un enclavamiento'));
        await shot(7, 'the follow-up answered in Ask');
        const follow = model.chatRequests().at(-1)!;
        assertRequest(follow, { mode: 'ask', historyTurns: 2, locale: you.locale });
        const turns = (follow.body.messages as Wire[]).slice(1, -1);
        assert(
          turns[1].content.includes(say('The belt never ran', 'La cinta nunca arrancó')),
          'The follow-up does not carry the earlier answer.',
        );

        // 4 and 5. Edit in a textual and in a graphical language, each in a project of its own (another project, another
        // conversation): the proposal is reviewed as a difference, saved by a person, and its scenario then passes.
        // These two projects have no plant scene: the review of a change set copies no scene.json yet (see the report of AIX-U14b).
        let next = 8;
        for (const step of [
          {
            folder: stProject,
            file: 'src/FirstBlink.st',
            solution: solutionSt,
            test: 'FirstBlink',
            answer: say('The program toggles the lamp every half second.', 'El programa conmuta la lámpara cada medio segundo.'),
          },
          {
            folder: ldProject,
            file: 'src/AlarmLatchLd.ld.json',
            solution: solutionLd,
            test: 'AlarmLatchLd',
            answer: say('The rungs latch the alarm until it is acknowledged.', 'Los peldaños enclavan la alarma hasta que se la reconoce.'),
          },
        ]) {
          await you.closeProject();
          await you.openFolder(step.folder);
          await you.openFileInEditor(step.file);
          await shot(next++, `${step.file} open in its editor`);
          const disk = () => readFileSync(join(step.folder, step.file), 'utf8');
          const before = disk();
          const after = String(next - 1).padStart(2, '0');
          await inMode(app, you, 'edit', (label, evidence) => stepShot(app, 4, `${after}-notice`, label, undefined, evidence));
          model.enqueue(JSON.stringify({ answer: step.answer, changes: [{ path: step.file, content: step.solution }] }));
          await setPrompt(app, say('Write the program of the goal in the comment.', 'Escriba el programa del objetivo del comentario.'));
          await sendRequest(app);
          await answerShown(app, step.answer);
          await shot(next++, `the Assistant proposes a change to ${step.file} in Edit`);
          assert(disk() === before, 'The answer wrote the file before anyone reviewed it.');
          assertRequest(model.chatRequests().at(-1)!, { mode: 'edit', historyTurns: 0, activeFile: step.file, locale: you.locale });
          await acceptedReview(app, you);
          await shot(next++, `the review of the change to ${step.file}, accepted, with its difference`);
          assert(disk() === before, 'Reviewing wrote the file.');
          await app.click(button(ui('console.saveReviewedChange')), 'Save reviewed change');
          await app.until(`${step.file} on disk`, () => (disk() !== before ? true : undefined));
          await you.runTests(step.test);
          await app.until(
            `${step.test} to pass`,
            async () => ((await text(app, '[data-test-row]')).includes(ui('u2Tests.status.passed')) ? true : undefined),
            60_000,
          );
          await shot(next++, `${step.test} passes after the reviewed change was saved`);
        }

        // the model was asked what the journey scripted and nothing else
        assert(model.chatRequests().length === 4, `The model received ${model.chatRequests().length} requests, not 4.`);
        assert(existsSync(join(root, 'profile', 'ai-provider.json')), 'The provider settings vanished.');
      } finally {
        model.stop();
      }
    },
  },
];
