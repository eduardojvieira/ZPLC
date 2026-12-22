import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { isNever, launchEnvironment, markerOf, packagedSettings, plan, runExitCode } from './capture';
import { packagedRefusal } from '../journeyApp';
import { conditionsFor, parseScreens } from './manifest';
import { sitePlan } from './site';

const surfaces = parseScreens(
  readFileSync(join(import.meta.dir, '..', '..', '..', '..', 'specs', '014-zplc-2-1-release-quality', 'screens.md'), 'utf8'),
);
const { reached, unreached, covered } = plan(surfaces);
const routed = (surface: string) => reached.filter((entry) => entry.surface.id === surface);

describe('the surfaces pass 1 left unreached (D-36)', () => {
  it('leaves unreached only what cannot be reached safely, each with its reason', () => {
    expect(unreached.map((entry) => entry.surface).sort()).toEqual([
      'dialog.serialPort',
      'editor.controller',
      'installer.dmg',
      'installer.nsis',
      'shell.toast',
    ]);
    for (const entry of unreached) expect(entry.reason.length).toBeGreaterThan(20);
    for (const installer of ['installer.dmg', 'installer.nsis'])
      expect(unreached.find((entry) => entry.surface === installer)?.reason).toBe('taken on the installers in UXV-009 (Windows and macOS)');
  });

  it('records dialog.modal as covered by its instances, not as unreached', () => {
    expect(covered.find((entry) => entry.surface === 'dialog.modal')?.note).toContain('covered by its instances');
  });

  it.each([
    ['editor.fbInstance', ['offline']],
    ['learn.boardTrack', ['no board', 'a board']],
    ['dialog.deploy', ['ready', 'refused', 'confirming', 'failed']],
    ['dialog.migration', ['normal']],
    ['dialog.unsaved', ['one file', 'many files']],
    ['dialog.importArchive', ['normal', 'error']],
    ['learn.result', ['failed']],
    ['learn.lab', ['replay']],
    ['plant.faceplate', ['live', 'an input set']],
    ['plant.live', ['live']],
    ['shell.boundaryBadge', ['simulation']],
    ['shell.notifications', ['one', 'many', 'error']],
    ['shell.recovery', ['offered']],
    ['shell.regionError', ['error']],
    ['shell.updateNotice', ['update available']],
  ])('%s is reached in the states %p, each with a marker', (surface, states) => {
    const entries = routed(surface);
    expect(entries.map((entry) => entry.state)).toEqual(states);
    for (const entry of entries) expect(entry.marker ?? markerOf(surface, 'en')).not.toBeNull();
    // a state of screens.md, so that the capture is named by it
    for (const state of states) expect(surfaces.find((s) => s.id === surface)!.states).toContain(state);
  });

  it('produces states pass 1 did not: running and paused, online values, recent projects, modified', () => {
    expect(routed('shell.commandBar').map((entry) => entry.state)).toEqual(['idle', 'running', 'paused']);
    expect(routed('editor.ld').map((entry) => entry.state)).toContain('online values');
    expect(routed('shell.welcome').map((entry) => entry.state)).toContain('with recent projects');
    expect(routed('editor.st').map((entry) => entry.state)).toContain('modified');
  });

  it('runs the simulator and the close guards in launches of their own; the deploy question is always answered No after', () => {
    for (const id of ['plant.live', 'learn.result', 'shell.boundaryBadge', 'learn.lab'])
      expect(routed(id).every((entry) => entry.launch === 'lesson')).toBe(true);
    expect(routed('plant.faceplate').every((entry) => entry.launch === 'lesson')).toBe(true);
    expect(routed('dialog.deploy').every((entry) => (entry.launch ?? 'main') === 'main' && Boolean(entry.after))).toBe(true);
    expect(routed('dialog.unsaved').every((entry) => entry.launch === 'unsaved')).toBe(true);
    expect(routed('shell.recovery')[0]!.launch).toBe('recovery');
    expect(routed('dialog.migration')[0]!.launch).toBe('migration');
  });

  it('opens a module of the Learn outline with a click on its row, once screens.md lists the state', () => {
    const learn = surfaces.find((surface) => surface.id === 'activity.learn')!;
    const expanded = routed('activity.learn').find((entry) => entry.state === 'a module expanded');
    if (learn.states.includes('a module expanded')) expect(expanded?.command).toBe('view.showLearn');
    else expect(covered.find((entry) => entry.surface === 'activity.learn')?.note).toContain('waits for that state in screens.md');
    // with the state listed, the route is planned
    const listed = plan([{ ...learn, states: [...learn.states, 'a module expanded'] }]).reached;
    expect(listed.find((entry) => entry.state === 'a module expanded')?.script).toContain('data-row^="module:"');
  });

  it('still refuses every command that acts: build, run, deploy, connect, close and force are not in the allowed set', () => {
    for (const command of ['build.compile', 'debug.run', 'debug.stop', 'online.deploy', 'online.connect', 'file.closeProject', 'file.open'])
      expect(isNever(command)).toBe(true);
  });

  it('captures the documentation site in every D-36 condition of a page, named by a state of screens.md', () => {
    const site = sitePlan(surfaces);
    for (const id of ['site.home', 'site.docs', 'site.download']) {
      const surface = surfaces.find((s) => s.id === id)!;
      const mine = site.filter((entry) => entry.surface === id);
      expect(mine.length).toBeGreaterThanOrEqual(conditionsFor(surface).length);
      for (const entry of mine) {
        expect(surface.states).toContain(entry.state);
        expect(entry.path.startsWith('/ZPLC/')).toBe(true);
        expect(entry.path.startsWith('/ZPLC/es/')).toBe(entry.condition.locale === 'es');
      }
      // every state of the surface is produced in some condition
      expect([...new Set(mine.map((entry) => entry.state))].sort()).toEqual([...surface.states].sort());
    }
    expect(site.find((entry) => entry.state === 'search')?.path).toContain('/search');
  });
});

describe('a capture on a packaged app (ZPLC_JOURNEY_EXECUTABLE)', () => {
  it('sets the condition through the stored preferences, with no module of the development server', () => {
    const script = packagedSettings({ language: 'en', density: 'comfortable', plantQuality: 'medium' }, 'light');
    expect(packagedRefusal({ expression: script })).toBeUndefined();
    expect(script).toContain('zplc-ide-settings');
    expect(script).toContain('zplc-ide-theme');
  });

  it('gives the update feed hook only to the development host, which alone reads it', () => {
    expect(launchEnvironment('/feed.json', false)).toEqual({ ZPLC_SMOKE_UPDATE_ANSWER_FILE: '/feed.json' });
    expect(launchEnvironment('/feed.json', true)).toEqual({});
  });
});

/**
 * A marker that reads only the window passed while a scrolling box 9 px tall hid the forced Watch row (F-092): an element shows
 * only where every box that clips it lets it show. The page is faked: the marker is one expression over `document` and layout.
 */
describe('a marker requires its element inside every box that clips it (F-092)', () => {
  const rect = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 200, width: 200, height });
  const node = (top: number, height: number, overflow: string, parentElement: unknown = null) => ({
    getBoundingClientRect: () => rect(top, height),
    style: { overflowX: overflow, overflowY: overflow, position: 'static', contain: 'none', transform: 'none', filter: 'none' },
    parentElement,
  });
  const shows = (listHeight: number) => {
    const root = node(0, 900, 'visible');
    const list = node(500, listHeight, 'auto', node(0, 900, 'hidden', root));
    const target = node(520, 60, 'visible', list);
    const document = { querySelector: () => target, documentElement: root };
    const getComputedStyle = (element: { style: unknown }) => element.style;
    const marker = markerOf('shell.status', 'en')!;
    return new Function('document', 'innerWidth', 'innerHeight', 'getComputedStyle', `return ${marker}`)(
      document,
      1440,
      900,
      getComputedStyle,
    ) as boolean;
  };

  it('F-092 fails an element in the window that its scrolling box clips', () => {
    expect(shows(9)).toBe(false);
  });

  it('F-092 still passes an element its scrolling box shows', () => {
    expect(shows(200)).toBe(true);
  });
});

describe('the exit code of a capture run (F-073)', () => {
  const run = { defects: 0, failedConditions: 0, failed: 0 };

  it('exits 0 when the run completed, whatever defects it measured: the defects are data in manifest.json', () => {
    expect(runExitCode({ ...run, defects: 12 })).toBe(0);
    expect(runExitCode(run)).toBe(0);
  });

  it('exits non-zero when the run failed: a condition that crashed or a planned picture it did not take', () => {
    expect(runExitCode({ ...run, failedConditions: 1 })).not.toBe(0);
    expect(runExitCode({ ...run, failed: 1 })).not.toBe(0);
  });
});
