import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { isNever, markerOf, plan } from './capture';
import { conditionsFor, parseScreens } from './manifest';
import { sitePlan } from './site';

const surfaces = parseScreens(readFileSync(join(import.meta.dir, '..', '..', '..', '..', 'specs', '014-zplc-2-1-release-quality', 'screens.md'), 'utf8'));
const { reached, unreached, covered } = plan(surfaces);
const routed = (surface: string) => reached.filter((entry) => entry.surface.id === surface);

describe('the surfaces pass 1 left unreached (D-36)', () => {
  it('leaves unreached only what cannot be reached safely, each with its reason', () => {
    expect(unreached.map((entry) => entry.surface).sort()).toEqual([
      'dialog.serialPort',
      'editor.controller',
      'installer.dmg',
      'installer.nsis',
      'learn.lab',
      'shell.toast',
    ]);
    for (const entry of unreached) expect(entry.reason.length).toBeGreaterThan(20);
    for (const installer of ['installer.dmg', 'installer.nsis'])
      expect(unreached.find((entry) => entry.surface === installer)?.reason).toBe('taken on the installers in UXV-009 (Windows and macOS)');
  });

  it('records dialog.modal as covered by its instances, not as unreached', () => {
    expect(covered.map((entry) => entry.surface)).toEqual(['dialog.modal']);
    expect(covered[0]!.note).toContain('covered by its instances');
  });

  it.each([
    ['editor.fbInstance', ['offline']],
    ['learn.boardTrack', ['no board', 'a board']],
    ['dialog.deploy', ['ready', 'refused']],
    ['dialog.migration', ['normal']],
    ['dialog.unsaved', ['one file', 'many files']],
    ['dialog.importArchive', ['normal', 'error']],
    ['learn.result', ['failed']],
    ['plant.faceplate', ['live']],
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
    for (const id of ['plant.live', 'learn.result', 'shell.boundaryBadge']) expect(routed(id).every((entry) => entry.launch === 'lesson')).toBe(true);
    expect(routed('plant.faceplate')[0]!.launch).toBe('simulation');
    expect(routed('dialog.deploy').every((entry) => (entry.launch ?? 'main') === 'main' && Boolean(entry.after))).toBe(true);
    expect(routed('dialog.unsaved').every((entry) => entry.launch === 'unsaved')).toBe(true);
    expect(routed('shell.recovery')[0]!.launch).toBe('recovery');
    expect(routed('dialog.migration')[0]!.launch).toBe('migration');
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
