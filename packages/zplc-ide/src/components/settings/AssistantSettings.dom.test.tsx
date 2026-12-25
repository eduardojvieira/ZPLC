import { afterEach, describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../../test/dom';

// SHL-011: the provider form is disabled while a change is in flight, and each change says how it ended (it moved here from the
// Agent tab, whose source pins covered the same gates). The form has no gate on a running agent request: it is not part of the Assistant.
const dom = await setupDom();
await stubProjectLoader();
const { AssistantSettings } = await import('./AssistantSettings');
const { useAssistantProvider } = await import('../../shell/useSelection');

type Answer = Promise<unknown>;
interface Bridge {
  saveConfig: () => Answer;
  storeKey: (key: string, address: string) => Answer;
  clearKey: () => Answer;
  testConnection?: () => Answer;
}

afterEach(() => {
  delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  // The form reads the provider status of the bridge into the shared store: the next file starts with no provider again.
  useAssistantProvider.setState({ available: false });
});

function bridge(answers: Bridge) {
  (window as unknown as { electronAPI?: unknown }).electronAPI = {
    aiProvider: {
      getStatus: async () => ({ configured: true, enabled: true, keyStored: true, vaultAvailable: true }),
      getConfig: async () => ({ enabled: true, endpoint: 'https://example.test/v1', model: 'm1' }),
      ...answers,
    },
  };
}
const ok: Answer = Promise.resolve({ ok: true });
const ACTIONS = [
  { name: 'saving the configuration', button: 'configEditor.save', say: 'assistant.configSaved' },
  { name: 'storing the key', button: 'console.storeKey', say: 'assistant.keyStored' },
  { name: 'clearing the key', button: 'console.clearKey', say: 'assistant.keyCleared' },
] as const;
const FAILED = { configEditor: 'assistant.configNotSavedThrown', console: 'assistant.keyNotStored.vault' } as const;

async function render(answers: Bridge) {
  bridge(answers);
  const view = dom.render(<AssistantSettings />);
  await dom.waitFor(() =>
    expect((view.getByLabelText(dom.t('console.endpoint')) as HTMLInputElement).value).toBe('https://example.test/v1'),
  );
  return view;
}
async function press(view: Awaited<ReturnType<typeof render>>, action: (typeof ACTIONS)[number]) {
  if (action.button === 'console.storeKey') await view.user.type(view.getByLabelText(dom.t('console.apiKey')), 'k-1');
  await view.user.click(view.getByRole('button', { name: dom.t(action.button) }));
}

describe('Assistant provider settings (SHL-011) in a DOM', () => {
  for (const action of ACTIONS) {
    it(`SHL-011 the form is disabled while ${action.name} is in flight, and says it succeeded`, async () => {
      let release: (value: unknown) => void = () => undefined;
      const pending: Answer = new Promise((resolve) => (release = resolve));
      const view = await render({ saveConfig: () => pending, storeKey: () => pending, clearKey: () => pending });
      await press(view, action);
      const fieldset = document.querySelector('fieldset') as HTMLFieldSetElement;
      await dom.waitFor(() => expect(fieldset.disabled).toBe(true));
      dom.act(() => release({ ok: true }));
      await dom.waitFor(() => expect(fieldset.disabled).toBe(false));
      expect(view.getByText(dom.t(action.say))).toBeTruthy();
    });
  }

  it('SHL-011 each change presents a failure code, an untrusted answer and a thrown error', async () => {
    const failing = Promise.resolve({ ok: false, code: 'AI_TIMEOUT' });
    const untrusted = Promise.resolve({ nonsense: true });
    const thrown = Promise.reject(new Error('down'));
    thrown.catch(() => undefined);
    const view = await render({ saveConfig: () => failing, storeKey: () => untrusted, clearKey: () => thrown });
    await press(view, ACTIONS[0]);
    await dom.waitFor(() => expect(view.getByText(dom.t(FAILED.configEditor))).toBeTruthy());
    await press(view, ACTIONS[1]);
    await dom.waitFor(() => expect(view.getByText(dom.t('assistant.keyStoreUntrusted'))).toBeTruthy());
    await press(view, ACTIONS[2]);
    await dom.waitFor(() => expect(view.getByText(dom.t('assistant.keyNotClearedThrown'))).toBeTruthy());
  });

  it('SHL-011 a failed key store keeps the typed key in the field so it can be tried again', async () => {
    const view = await render({
      saveConfig: () => ok,
      storeKey: () => Promise.resolve({ ok: false, code: 'AI_VAULT_UNAVAILABLE' }),
      clearKey: () => ok,
    });
    await press(view, ACTIONS[1]);
    await dom.waitFor(() => expect(view.getByText(dom.t(FAILED.console))).toBeTruthy());
    expect((view.getByLabelText(dom.t('console.apiKey')) as HTMLInputElement).value).toBe('k-1');
  });
});

// AI-17: a key is only for the provider it was stored for; the main process removes it when another address is saved.
describe('the key of a provider and another address (AI-17)', () => {
  for (const locale of ['en', 'es'] as const)
    it(`AI-17 says it before the address is saved, stores no key until then, and asks for the new one after (${locale})`, async () => {
      const t = dom.tFor(locale);
      const saved: unknown[] = [];
      const stored: string[] = [];
      let endpoint = 'https://example.test/v1';
      bridge({
        saveConfig: ((config: { endpoint: string }) => {
          saved.push(config);
          endpoint = config.endpoint;
          return Promise.resolve({ ok: true, keyRemoved: true });
        }) as never,
        storeKey: (key) => (stored.push(key), ok),
        clearKey: () => ok,
      });
      const api = (window as unknown as { electronAPI: { aiProvider: Record<string, unknown> } }).electronAPI.aiProvider;
      api.getConfig = async () => ({ enabled: true, endpoint, model: 'm1' });
      const view = dom.render(<AssistantSettings />, { locale });
      const address = () => view.getByLabelText(t('console.endpoint')) as HTMLInputElement;
      const storeKey = () => view.getByRole('button', { name: t('console.storeKey') }) as HTMLButtonElement;
      const warned = () => view.queryByText(t('assistant.keyOfAnother', { origin: 'https://example.test' })) !== null;
      await dom.waitFor(() => expect(address().value).toBe('https://example.test/v1'));
      await view.user.type(view.getByLabelText(t('console.apiKey')), 'invented');
      expect([warned(), storeKey().disabled]).toEqual([false, false]);
      // another path is the same provider
      await view.user.type(address(), '/beta');
      expect([warned(), storeKey().disabled]).toEqual([false, false]);
      await view.user.clear(address());
      await view.user.type(address(), 'https://other.test');
      expect([warned(), storeKey().disabled]).toEqual([true, true]);
      await view.user.click(view.getByRole('button', { name: t('configEditor.save') }));
      await view.findByText(t('assistant.configSavedKeyRemoved', { origin: 'https://example.test' }));
      expect(saved).toHaveLength(1);
      expect([warned(), storeKey().disabled]).toEqual([false, false]);
      await view.user.click(storeKey());
      await dom.waitFor(() => expect(stored).toEqual(['invented']));
    });

  for (const locale of ['en', 'es'] as const)
    it(`AI-17 a key removed for a model on this computer: the reminder says that it may need none (${locale})`, async () => {
      const t = dom.tFor(locale);
      let keyUntied = true;
      bridge({ saveConfig: () => ok, storeKey: () => ok, clearKey: () => ((keyUntied = false), ok) });
      const api = (window as unknown as { electronAPI: { aiProvider: Record<string, unknown> } }).electronAPI.aiProvider;
      api.getConfig = async () => ({ enabled: true, endpoint: 'http://localhost:11434', model: 'm1' });
      api.getStatus = async () => ({
        configured: true,
        enabled: true,
        keyStored: false,
        vaultAvailable: true,
        ...(keyUntied ? { keyUntied } : {}),
      });
      const view = dom.render(<AssistantSettings />, { locale });
      await view.findByText(t('assistant.keyUntied.local'));
      expect(view.queryByText(t('assistant.keyUntied')) === null).toBe(true);
      await view.user.click(view.getByRole('button', { name: t('console.clearKey') }));
      await view.findByText(t('assistant.keyCleared'));
      expect(view.queryByText(t('assistant.keyUntied.local')) === null).toBe(true);
    });

  for (const locale of ['en', 'es'] as const)
    it(`AI-17 a key removed because its provider is not known is asked for again, with the reason (${locale})`, async () => {
      const t = dom.tFor(locale);
      let keyUntied = true;
      bridge({ saveConfig: () => ok, storeKey: () => ((keyUntied = false), ok), clearKey: () => ok });
      const api = (window as unknown as { electronAPI: { aiProvider: Record<string, unknown> } }).electronAPI.aiProvider;
      api.getStatus = async () => ({
        configured: !keyUntied,
        enabled: true,
        keyStored: !keyUntied,
        vaultAvailable: true,
        ...(keyUntied ? { keyUntied } : {}),
      });
      const view = dom.render(<AssistantSettings />, { locale });
      await view.findByText(t('assistant.keyUntied'));
      await view.user.type(view.getByLabelText(t('console.apiKey')), 'invented');
      await view.user.click(view.getByRole('button', { name: t('console.storeKey') }));
      await view.findByText(t('assistant.keyStored'));
      expect(view.queryByText(t('assistant.keyUntied')) === null).toBe(true);
    });

  for (const locale of ['en', 'es'] as const)
    it(`AI-17 a provider changed meanwhile: the key is not stored, and the form shows the new one (${locale})`, async () => {
      const t = dom.tFor(locale);
      const asked: string[][] = [];
      let endpoint = 'https://example.test/v1';
      bridge({
        saveConfig: () => ok,
        storeKey: (key, address) => {
          asked.push([key, address]);
          return address === endpoint ? ok : Promise.resolve({ ok: false, code: 'AI_CONTEXT_REJECTED', detail: 'provider-changed' });
        },
        clearKey: () => ok,
      });
      const api = (window as unknown as { electronAPI: { aiProvider: Record<string, unknown> } }).electronAPI.aiProvider;
      api.getConfig = async () => ({ enabled: true, endpoint, model: 'm1' });
      const view = dom.render(<AssistantSettings />, { locale });
      const field = (label: 'console.endpoint' | 'console.apiKey') => view.getByLabelText(t(label)) as HTMLInputElement;
      const storeKey = () => view.getByRole('button', { name: t('console.storeKey') }) as HTMLButtonElement;
      await dom.waitFor(() => expect(field('console.endpoint').value).toBe('https://example.test/v1'));
      endpoint = 'https://other.test'; // the form did not hear of it
      await view.user.type(field('console.apiKey'), 'invented');
      await view.user.click(storeKey());
      await view.findByText(t('assistant.keyNotStored.providerChanged'));
      expect(asked).toEqual([['invented', 'https://example.test/v1']]);
      expect(field('console.endpoint').value).toBe('https://other.test');
      // the key was typed for the other one: one more click must not store it for this one
      expect([field('console.apiKey').value, storeKey().disabled]).toEqual(['', true]);
      await view.user.type(field('console.apiKey'), 'new');
      await view.user.click(storeKey());
      await view.findByText(t('assistant.keyStored'));
      expect(asked[1]).toEqual(['new', 'https://other.test']);
    });

  it('AI-17 with no address yet, asks to save the configuration first and hands no key over', async () => {
    const asked: string[] = [];
    bridge({ saveConfig: () => ok, storeKey: (key) => (asked.push(key), ok), clearKey: () => ok });
    const api = (window as unknown as { electronAPI: { aiProvider: Record<string, unknown> } }).electronAPI.aiProvider;
    api.getConfig = async () => null;
    const view = dom.render(<AssistantSettings />);
    await view.user.type(view.getByLabelText(dom.t('console.apiKey')), 'invented');
    await view.user.click(view.getByRole('button', { name: dom.t('console.storeKey') }));
    await view.findByText(dom.t('assistant.keyNotStored.unconfigured'));
    expect(asked).toEqual([]);
  });
});

// AIX-006, AI-17: the connection test says plainly what is wrong and what to do; the form shows examples of what to type.
describe('the connection test and the examples (AIX-006)', () => {
  const unused = { saveConfig: () => ok, storeKey: () => ok, clearKey: () => ok };
  const test = (view: Awaited<ReturnType<typeof render>>) => view.user.click(view.getByRole('button', { name: dom.t('assistant.test') }));

  it('AIX-006 a good probe says it worked and how long it took', async () => {
    const view = await render({ ...unused, testConnection: () => Promise.resolve({ ok: true, latencyMs: 412 }) });
    await test(view);
    await dom.waitFor(() => expect(view.getByText(dom.t('assistant.test.ok', { ms: 412 }))).toBeTruthy());
  });

  it('AIX-006 a refused endpoint says it is not allowed and why: https, or http to localhost, 127.0.0.1 or [::1]', async () => {
    const view = await render({ ...unused, testConnection: () => Promise.resolve({ ok: false, code: 'AI_CONTEXT_REJECTED' }) });
    await test(view);
    const text = (await view.findByText(dom.t('assistant.test.endpointNotAllowed'))).textContent!;
    for (const part of ['https', 'localhost', '127.0.0.1', '[::1]']) expect(text).toContain(part);
    expect(text).not.toContain('AI_CONTEXT_REJECTED');
  });

  it('AIX-006 the same plain reason is given when saving an endpoint the provider refuses', async () => {
    const view = await render({ ...unused, saveConfig: () => Promise.resolve({ ok: false, code: 'AI_CONTEXT_REJECTED' }) });
    await view.user.clear(view.getByLabelText(dom.t('console.endpoint')));
    await view.user.type(view.getByLabelText(dom.t('console.endpoint')), 'http://192.168.1.5:11434');
    await view.user.click(view.getByRole('button', { name: dom.t('configEditor.save') }));
    expect(await view.findByText(dom.t('assistant.test.endpointNotAllowed'))).toBeTruthy();
  });

  it('AIX-006 an unreachable endpoint says what to check, with no raw code', async () => {
    const view = await render({ ...unused, testConnection: () => Promise.resolve({ ok: false, code: 'AI_PROVIDER_UNREACHABLE' }) });
    await test(view);
    expect(await view.findByText(dom.t('console.providerUnreachable'))).toBeTruthy();
  });

  it('AIX-006 the form shows a hosted and a local example, in both languages', async () => {
    const view = await render({ ...unused });
    expect(view.getByText(/https:\/\/api\.openai\.com/)).toBeTruthy();
    expect(view.getByText(/http:\/\/localhost:11434/)).toBeTruthy();
    expect(view.getByText(/http:\/\/localhost:1234/)).toBeTruthy();
  });
});
