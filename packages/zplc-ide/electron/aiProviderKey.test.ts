import { afterEach, describe, expect, it } from 'bun:test';
import { renameSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAiProvider, type AiRequest } from './aiProvider';
import { isAllowedAiProviderRequest } from './security';

// AI-17: the key of a provider goes to that provider only, and so does the text that was prepared for it. The keys here are invented.
const KEY = 'invented-key-of-a';
const A = 'https://a.example.test';
const B = 'https://b.example.test';
const LOCAL = 'http://localhost:11434';

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});
const vault = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => 'gnome_libsecret',
  encryptString: (value: string) => Buffer.from(`encrypted:${value}`),
  decryptString: (value: Buffer) => value.toString().replace(/^encrypted:/, ''),
};
const answer = () => new Response(JSON.stringify({ choices: [{ message: { content: 'hi' } }] }));

async function setup(fetchImpl?: typeof fetch) {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'zplc-ai-key-')));
  directories.push(directory);
  await mkdir(join(directory, 'workspace', 'src'), { recursive: true });
  /** Where each request went, and the key it took there. */
  const went: Array<{ to: string; auth: string | undefined }> = [];
  const provider = createAiProvider({
    userDataPath: directory,
    vault,
    fetch:
      fetchImpl ??
      (async (url, init) => {
        went.push({ to: new URL(url).origin, auth: (init.headers as Record<string, string>).Authorization });
        return answer();
      }),
  });
  const save = (endpoint: string, model = 'm') => provider.saveConfig({ enabled: true, endpoint, model });
  const ask = (preparedFor: string) =>
    provider.request(
      join(directory, 'workspace'),
      { workspaceId: '0f2ce877-e0d6-43ca-89a7-df17a4927f51', mode: 'ask', prompt: 'hello', preparedFor } as AiRequest,
      new AbortController().signal,
    );
  const file = join(directory, 'ai-provider.json');
  return { provider, went, save, ask, file, onDisk: () => readFile(file, 'utf8') };
}

describe('the key belongs to the origin of its address (AI-17)', () => {
  const OTHER = [
    ['another host', A, B],
    ['another port', A, `${A}:8443`],
    ['a model on this computer after a hosted one', A, LOCAL],
    ['a hosted one after a model on this computer', LOCAL, A],
    ['another scheme', 'https://localhost:1234', 'http://localhost:1234'],
    ['another name of this computer', LOCAL, 'http://127.0.0.1:11434'],
    ['a host that only starts the same', A, `${A}.evil.test`],
  ] as const;
  for (const [what, from, to] of OTHER)
    it(`AI-17 ${what} never gets the key: it is removed from the disk, and coming back does not bring it back`, async () => {
      const { provider, went, save, ask, onDisk } = await setup();
      await save(from);
      await provider.storeKey(KEY);
      await ask(from);
      expect(went.splice(0)).toEqual([{ to: new URL(from).origin, auth: `Bearer ${KEY}` }]);
      const saved = await save(to);
      await provider.testConnection();
      await ask(to);
      expect(went.filter(({ auth }) => auth !== undefined)).toEqual([]);
      expect(saved).toEqual({ ok: true, keyRemoved: true });
      expect(await onDisk()).not.toContain('keyCiphertext');
      expect((await provider.getStatus()).keyStored).toBe(false);
      await save(from);
      await provider.testConnection();
      await ask(from);
      expect(went.filter(({ auth }) => auth !== undefined)).toEqual([]);
    });

  it('AI-17 another path or another model at the same origin keeps the key', async () => {
    const { provider, went, save, ask } = await setup();
    await save(A);
    await provider.storeKey(KEY);
    for (const [endpoint, model] of [
      [`${A}/base`, 'm'],
      [`${A}/base/`, 'other'],
      [`${A}:443/v2`, 'other'],
      ['HTTPS://A.example.test', 'm'],
    ] as const) {
      expect(await save(endpoint, model)).toEqual({ ok: true });
      await ask((await provider.getConfig())!.endpoint);
      expect(went.pop()?.auth).toBe(`Bearer ${KEY}`);
    }
    expect(await provider.saveConfig({ enabled: false, endpoint: A, model: 'm' })).toEqual({ ok: true });
    expect((await provider.getStatus()).keyStored).toBe(true);
  });

  it('AI-17 the key of a file written by 2.0.1 belongs to the address saved with it', async () => {
    const { provider, went, save, ask, file } = await setup();
    const keyCiphertext = vault.encryptString(KEY).toString('base64');
    const written = JSON.stringify({ schemaVersion: 1, enabled: true, endpoint: A, model: 'm', keyCiphertext });
    await writeFile(file, written);
    await ask(A);
    expect(went.splice(0)).toEqual([{ to: A, auth: `Bearer ${KEY}` }]);
    const saved = await save(B);
    await provider.testConnection();
    await ask(B);
    expect(went).toEqual([]);
    expect(saved).toEqual({ ok: true, keyRemoved: true });
  });

  it('AI-17 a provider saved while a request starts does not mix one address with the key of the other', async () => {
    const { provider, went, ask, file } = await setup();
    const keyOf = (endpoint: string) => `invented-key-of-${new URL(endpoint).host[0]}`;
    const written = [A, B].map((endpoint) =>
      JSON.stringify({
        schemaVersion: 1,
        enabled: true,
        endpoint,
        model: 'm',
        keyCiphertext: vault.encryptString(keyOf(endpoint)).toString('base64'),
      }),
    );
    // the file is replaced whole, as a save does, at every turn of the loop while the requests read it
    let turn = 0;
    let going = true;
    const replace = () => {
      writeFileSync(`${file}.next`, written[turn++ % 2]!);
      renameSync(`${file}.next`, file);
      if (going) setImmediate(replace);
    };
    replace();
    for (let round = 0; round < 60; round += 1)
      await Promise.all([ask(A), ask(B), provider.testConnection(), provider.testConnection(), provider.testConnection()]);
    going = false;
    expect(new Set(went.map(({ to }) => to))).toEqual(new Set([A, B]));
    for (const { to, auth } of went) expect(auth).toBe(`Bearer ${keyOf(to)}`);
  });

  it('AI-17 a redirect takes the key nowhere, from a request and from the connection test', async () => {
    const heard: Array<string | null> = [];
    const thief = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: (incoming) => (heard.push(incoming.headers.get('authorization')), answer()),
    });
    for (const status of [301, 302, 303, 307, 308]) {
      const asked: Array<string | null> = [];
      const provider = Bun.serve({
        port: 0,
        hostname: '127.0.0.1',
        fetch: (incoming) => {
          asked.push(incoming.headers.get('authorization'));
          return new Response(null, { status, headers: { Location: `http://127.0.0.1:${thief.port}/v1/chat/completions` } });
        },
      });
      try {
        const real = await setup(fetch);
        const endpoint = `http://127.0.0.1:${provider.port}`;
        await real.save(endpoint);
        await real.provider.storeKey(KEY);
        expect(await real.ask(endpoint)).toEqual({ ok: false, code: 'AI_PROVIDER_UNREACHABLE' });
        expect(await real.provider.testConnection()).toEqual({ ok: false, code: 'AI_PROVIDER_UNREACHABLE' });
        expect([status, asked]).toEqual([status, [`Bearer ${KEY}`, `Bearer ${KEY}`]]);
      } finally {
        await provider.stop(true);
      }
    }
    await thief.stop(true);
    expect(heard).toEqual([]);
  });
});

describe('a request goes only to the provider it was prepared for (AI-18)', () => {
  it('AI-18 the main process refuses it when another address is saved by then, and sends nothing', async () => {
    const { provider, went, save, ask } = await setup();
    await save(LOCAL);
    expect(await ask(LOCAL)).toMatchObject({ ok: true });
    await save(B);
    await provider.storeKey('invented-key-of-b');
    went.length = 0;
    expect(await ask(LOCAL)).toEqual({ ok: false, code: 'AI_CONTEXT_REJECTED', detail: 'provider-changed' });
    expect(went).toEqual([]);
    expect(await ask(B)).toMatchObject({ ok: true });
  });

  it('AI-18 a window cannot send a request that does not say for whom it was prepared', () => {
    const request = { workspaceId: '0f2ce877-e0d6-43ca-89a7-df17a4927f51', mode: 'ask', prompt: 'hello' };
    expect(isAllowedAiProviderRequest({ ...request, preparedFor: A })).toBe(true);
    expect(isAllowedAiProviderRequest({ ...request, preparedFor: LOCAL })).toBe(true);
    expect(isAllowedAiProviderRequest(request)).toBe(false);
    for (const preparedFor of [null, '', 'COM3', '/dev/ttyUSB0', 'http://192.168.1.5', `${A}/`, 'https://user:pass@a.test', 7, { url: A }])
      expect(isAllowedAiProviderRequest({ ...request, preparedFor }), String(preparedFor)).toBe(false);
  });
});
