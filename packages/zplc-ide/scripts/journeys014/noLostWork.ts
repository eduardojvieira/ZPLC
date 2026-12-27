/**
 * Nobody loses work (external review 4, unit C), in the real window: the open project keeps its folder when another folder that holds
 * no project is chosen (R4-13), and a crash gives back the project settings that were not saved (R4-14). The scenes, the plant map and the
 * questions about outside changes are covered over the same store by `src/store/noLostWork.test.ts`.
 */
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { en } from '../../src/i18n/en';
import { translate } from '../../src/i18n/translate';
import { assert } from '../run-desktop-smoke';
import { button, css, type App } from '../journeyApp';
import { pressMod } from '../journeyKeys';
import { toolbar, type Journey } from '../journeys';
import { runFromPalette } from './support';

const ui = (key: keyof typeof en): string => translate('en', key);
const NAME = 'An hour of settings';
const nameField =
  `[...document.querySelectorAll('label')]` +
  `.find((label) => label.textContent.trim() === ${JSON.stringify(ui('settings.metadata.name'))})?.control`;
const nameShown = (app: App) => app.eval<string | null>(`${nameField}?.value ?? null`);

export const journeysNoLostWork: Journey[] = [
  {
    name: 'R4-14 The open project keeps its folder, and a crash gives back its unsaved settings',
    example: 'motor_start_stop',
    proves: [],
    partly: [],
    run: async (app, { project, root, crash }) => {
      const stored = () => JSON.parse(readFileSync(join(project, 'zplc.json'), 'utf8')).name as string;
      const copies = () => {
        try {
          return readdirSync(join(root, 'profile', 'recovery'), { recursive: true }).filter((name) => String(name).endsWith('.json'))
            .length;
        } catch {
          return 0;
        }
      };
      const openProject = async (target: App) => {
        target.answer(project);
        await target.click(button('Open project', 'contains'), 'the Open project button');
        await target.until('the workbench', async () => (await target.visible(toolbar)) || undefined);
      };
      const openSettings = async (target: App) => {
        await target.click(button(ui('toolbar.settings')), 'the Project settings button');
        await target.until('the name of the project', async () => (await nameShown(target)) !== null || undefined);
      };
      const before = stored();
      await openProject(app);

      // A folder with no project in it is refused, and the open project goes on in its own.
      const empty = join(root, 'not-a-project');
      mkdirSync(empty);
      app.answer(empty);
      await runFromPalette(app, 'file.open', ui('command.file.open'));
      await app.until('the refusal of the folder', async () => (await app.text()).includes('No zplc.json found') || undefined);

      await openSettings(app);
      await app.click(nameField, 'the name of the project');
      await pressMod(app, 'Ctrl+A');
      await app.type(NAME);
      await app.until('the settings among the recovery copies', () => copies() === 1 || undefined, 8_000);
      assert(stored() === before, 'zplc.json changed before any save.');

      const next = await crash();
      await openProject(next);
      await next.until('the offer after the crash', async () => (await next.visible(css('[data-recovery-file="zplc.json"]'))) || undefined);
      const focused = await next.eval<string | null>(`document.activeElement?.getAttribute('aria-label') ?? null`);
      assert(focused === 'Restore zplc.json', `The offer opened with the focus on ${focused}, not on Restore.`);
      await next.press('Enter');
      await next.until('the offer to close', async () => !(await next.visible(css('[data-recovery-offer]'))) || undefined);
      await openSettings(next);
      assert((await nameShown(next)) === NAME, `The settings did not come back: ${await nameShown(next)}`);
      assert(stored() === before, 'Restore wrote zplc.json before any save.');
      await pressMod(next, 'Ctrl+S');
      await next.until('the saved settings on disk', () => stored() === NAME || undefined);
      await next.until('no recovery copy after the save', () => copies() === 0 || undefined, 8_000);
    },
  },
];
