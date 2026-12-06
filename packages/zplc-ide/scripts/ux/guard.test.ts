import { describe, expect, it } from 'bun:test';

import { ROUTES, COMMANDS, page, refusal } from './routes';

const simulate = { mode: 'simulate', modified: 0 };

describe('one allow-list for every command a capture runs (AGENTS.md rule 8)', () => {
  it('names the simulate-only commands and the command that only asks', () => {
    expect([...COMMANDS.simulate].sort()).toEqual(['build.compile', 'debug.pause', 'debug.run', 'debug.stop']);
    expect([...COMMANDS.asksOnly]).toEqual(['file.closeProject']);
  });

  it('lets the view commands through and refuses any command outside the list', () => {
    expect(refusal('view.plant', simulate, COMMANDS)).toBeNull();
    expect(refusal('project.plantMap', simulate, COMMANDS)).toBeNull();
    for (const command of ['online.deploy', 'online.connect', 'debug.forceValue', 'file.open', 'project.delete', 'build.downloadProgram'])
      expect(refusal(command, simulate, COMMANDS)).toContain('not in the allow-list');
  });

  it('runs, compiles for a run and steers a session only in the native simulation', () => {
    for (const command of COMMANDS.simulate) {
      expect(refusal(command, simulate, COMMANDS)).toBeNull();
      expect(refusal(command, { mode: 'hardware', modified: 0 }, COMMANDS)).toContain('only in the native simulation');
    }
  });

  it('asks the close guard only with two modified files, so that it asks and never closes', () => {
    expect(refusal('file.closeProject', { mode: 'simulate', modified: 2 }, COMMANDS)).toBeNull();
    expect(refusal('file.closeProject', { mode: 'simulate', modified: 1 }, COMMANDS)).toContain('two modified files');
  });

  it('no route script calls the command bus but through the guarded run', () => {
    for (const route of ROUTES) {
      const calls = (route.script ?? '').match(/runCommand\(/g)?.length ?? 0;
      const guarded = (route.script ?? '').match(/const run = async \(command\)/g)?.length ?? 0;
      expect({ surface: route.surface, state: route.state, unguarded: calls - guarded }).toEqual({
        surface: route.surface,
        state: route.state,
        unguarded: 0,
      });
    }
  });

  it('hands the page the guard as plain script, so that it parses there', () => {
    expect(() => new Function(`return ${page("return run('view.plant');")}`)).not.toThrow();
    expect(page('')).toContain('runs only in the native simulation');
  });
});
