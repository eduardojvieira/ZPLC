import { afterEach, describe, expect, it } from 'bun:test';
import { setupDom, stubMonaco, stubProjectLoader } from '../../test/dom';

// AIX-003, AIX-007: the editors ask the Assistant about the selection, and the palette opens the MCP connection panel.
const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { useIDEStore } = await import('../../store/useIDEStore');
const { usePreferencesDocument } = await import('../../store/usePreferencesDocument');
const { useAssistantEntry } = await import('../../store/useAssistantEntry');
const { useAssistantProvider, useSelection } = await import('../../shell/useSelection');
const { usePreferencesCommands } = await import('./preferences');
const { useAssistantCommands } = await import('./assistant');
const { runCommand, resetCommandsForTest } = await import('../bus');

function Host() {
  usePreferencesCommands();
  useAssistantCommands();
  return null;
}
afterEach(() => {
  resetCommandsForTest();
  useSelection.getState().clear();
  useAssistantEntry.getState().take();
  usePreferencesDocument.setState({ open: false, active: false, requests: 0, anchor: null });
});

describe('ai.connectMcp (AIX-007)', () => {
  it('AIX-007 opens Preferences at the MCP connection panel, with or without a project', async () => {
    dom.render(<Host />);
    await dom.act(async () => void runCommand('ai.connectMcp'));
    expect(usePreferencesDocument.getState()).toMatchObject({ open: true, active: true, anchor: 'mcp-connection' });
  });
});

describe('the first reading of the provider, when the window opens', () => {
  const opened = async (config: unknown) => {
    const asked: string[] = [];
    dom.patchStore(useAssistantProvider, { available: false });
    (window as unknown as { electronAPI?: unknown }).electronAPI = {
      aiProvider: {
        getConfig: async () => {
          asked.push('config');
          return config;
        },
        getStatus: async () => {
          asked.push('status');
          return { configured: true, enabled: true, keyStored: true, vaultAvailable: true };
        },
      },
    };
    try {
      const { unmount } = dom.render(<Host />);
      await dom.act(() => Bun.sleep(20));
      unmount();
      return { asked, available: useAssistantProvider.getState().available };
    } finally {
      delete (window as unknown as { electronAPI?: unknown }).electronAPI;
    }
  };
  const config = { enabled: true, endpoint: 'https://api.example.test', model: 'gpt-test' };

  // The status opens the key storage of the system. On macOS that can put a keychain question to the person and stop the whole
  // application until it is answered, so a person who set no provider up never meets it.
  it('IDE-030 does not open the key storage while no provider is configured and enabled', async () => {
    expect(await opened(null)).toEqual({ asked: ['config'], available: false });
    expect(await opened({ ...config, enabled: false })).toEqual({ asked: ['config'], available: false });
  });

  it('keeps the last answer when a provider is switched off while an older reading is still under way', async () => {
    let enabled = true;
    const provider = {
      getConfig: async () => ({ ...config, enabled }),
      getStatus: async () => {
        await Bun.sleep(20);
        return { configured: true, enabled: true, keyStored: true, vaultAvailable: true };
      },
    };
    (window as unknown as { electronAPI?: unknown }).electronAPI = { aiProvider: provider };
    try {
      const older = useAssistantProvider.getState().refresh();
      await Bun.sleep(5);
      enabled = false;
      await useAssistantProvider.getState().refresh();
      await older;
      expect(useAssistantProvider.getState().available).toBe(false);
    } finally {
      delete (window as unknown as { electronAPI?: unknown }).electronAPI;
    }
  });

  it('IDE-030 offers the Assistant when the provider is enabled and its status is ready', async () => {
    expect(await opened(config)).toMatchObject({ available: true });
  });
});

describe('ai.askAboutSelection (AIX-003)', () => {
  function open(path: string) {
    dom.patchStore(useIDEStore, {
      isProjectOpen: true,
      activeFileId: `file:${path}`,
      loadedFiles: new Map([[`file:${path}`, { id: `file:${path}`, path, content: '' }]]),
    } as never);
  }

  it('AIX-003 in a diagram it attaches the selected element, by its rung, block, step or transition', async () => {
    open('src/Lamp.ld.json');
    dom.render(<Host />);
    useSelection.getState().setElement({ file: 'src/Lamp.ld.json', element: 'rung:r1/cell:0,1', names: [] });
    await dom.act(async () => void runCommand('ai.askAboutSelection'));
    const pending = useAssistantEntry.getState().pending!;
    expect(pending.mode).toBe('ask');
    expect(pending.context.fields.selection).toEqual({ element: 'rung:r1' });
  });

  it('AIX-003 with no selection it still opens the Assistant on the open file, with nothing invented', async () => {
    open('src/Main.st');
    dom.render(<Host />);
    await dom.act(async () => void runCommand('ai.askAboutSelection'));
    const pending = useAssistantEntry.getState().pending!;
    expect(pending.mode).toBe('ask');
    expect(pending.context.fields.selection).toBeUndefined();
  });
});
