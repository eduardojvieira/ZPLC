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

  /** A file as 2.0.1 wrote it: the key alone, which says nothing of its provider. */
  const of201 = (endpoint: string) =>
    JSON.stringify({ schemaVersion: 1, enabled: true, endpoint, model: 'm', keyCiphertext: vault.encryptString(KEY).toString('base64') });
  const PLAIN = { configured: false, enabled: true, keyStored: false, vaultAvailable: true };

  it('AI-17 the key of a file written by 2.0.1 goes nowhere: it is removed, and asked for again until one is stored', async () => {
    const { provider, went, save, ask, file, onDisk } = await setup();
    await writeFile(file, of201(A));
    expect(await ask(A)).toEqual({ ok: false, code: 'AI_UNCONFIGURED' });
    expect(await provider.testConnection()).toEqual({ ok: false, code: 'AI_UNCONFIGURED' });
    expect(await provider.getStatus()).toEqual({ ...PLAIN, keyUntied: true });
    expect(await onDisk()).not.toContain(vault.encryptString(KEY).toString('base64'));
    // the reason is still there after a restart, and after another model is saved
    await save(A, 'other');
    expect(await createAiProvider({ userDataPath: join(file, '..'), vault }).getStatus()).toEqual({ ...PLAIN, keyUntied: true });
    expect(went).toEqual([]);
    expect(await provider.storeKey('invented-key-2', A)).toEqual({ ok: true });
    expect(await provider.getStatus()).toEqual({ ...PLAIN, configured: true, keyStored: true });
    await ask(A);
    expect(went).toEqual([{ to: A, auth: 'Bearer invented-key-2' }]);
  });

  it('AI-17 after a key of 2.0.1 is removed, another address or "Clear key" ends the reminder', async () => {
    for (const end of ['save', 'clear'] as const) {
      const { provider, save, file } = await setup();
      await writeFile(file, of201(A));
      await provider.getStatus();
      expect(end === 'save' ? await save(B) : await provider.clearKey()).toEqual({ ok: true });
      expect([end, await provider.getStatus()]).toEqual([end, PLAIN]);
    }
  });

  it('AI-17 a model on this computer goes on without the key of 2.0.1, and the status says that it was removed', async () => {
    const { provider, went, ask, file, onDisk } = await setup();
    await writeFile(file, of201(LOCAL));
    expect(await ask(LOCAL)).toMatchObject({ ok: true });
    expect(await provider.getStatus()).toEqual({ ...PLAIN, configured: true, keyUntied: true });
    expect(await onDisk()).not.toContain(vault.encryptString(KEY).toString('base64'));
    expect(await ask(LOCAL)).toMatchObject({ ok: true });
    expect(went.map(({ auth }) => auth)).toEqual([undefined, undefined]);
    expect(await provider.clearKey()).toEqual({ ok: true });
    expect(await provider.getStatus()).toEqual({ ...PLAIN, configured: true });
  });

  it('AI-17 with the key store of the system closed, the file stays as it is: nobody can say whose the key is', async () => {
    const { file, onDisk } = await setup();
    await writeFile(file, of201(A));
    const closed = createAiProvider({ userDataPath: join(file, '..'), vault: { ...vault, isEncryptionAvailable: () => false } });
    expect(await closed.getStatus()).toEqual({
      configured: false,
      enabled: true,
      keyStored: true,
      vaultAvailable: false,
      vaultReason: 'unavailable',
    });
    expect(await onDisk()).toBe(of201(A));
  });

  for (const to of [B, `${A}:8443`, LOCAL])
    it(`AI-17 a file whose address was changed by hand to ${to} does not take the key there`, async () => {
      const { provider, went, save, ask, file, onDisk } = await setup();
      await save(A);
      await provider.storeKey(KEY, A);
      await writeFile(file, JSON.stringify({ ...JSON.parse(await onDisk()), endpoint: to }));
      await provider.testConnection();
      await ask(to);
      expect(went.filter(({ auth }) => auth !== undefined)).toEqual([]);
      expect(await provider.getStatus()).toEqual({ ...PLAIN, configured: to === LOCAL, keyUntied: true });
      await save(to);
      await ask(to);
      expect(went.filter(({ auth }) => auth !== undefined)).toEqual([]);
    });

  it('AI-17 a provider saved while a request starts does not mix one address with the key of the other', async () => {
    const { provider, went, save, ask, file, onDisk } = await setup();
    const keyOf = (endpoint: string) => `invented-key-of-${new URL(endpoint).host[0]}`;
    const written: string[] = [];
    for (const endpoint of [A, B]) {
      await save(endpoint);
      await provider.storeKey(keyOf(endpoint), endpoint);
      written.push(await onDisk());
    }
    // the file is replaced whole, as a save does, at every turn of the loop while the requests read it
    let turn = 0;
    let going = true;
    const replace = () => {
      if (!going) return;
      writeFileSync(`${file}.next`, written[turn++ % 2]!);
      try {
        renameSync(`${file}.next`, file);
      } catch (error) {
        // Windows does not replace a file that a request has open at that moment: the next turn does
        if (process.platform !== 'win32' || (error as { code?: string }).code !== 'EPERM') throw error;
      }
      setImmediate(replace);
    };
    replace();
    for (let round = 0; round < 60; round += 1)
      await Promise.all([ask(A), ask(B), provider.testConnection(), provider.testConnection(), provider.testConnection()]);
    going = false;
    expect(new Set(went.map(({ to }) => to))).toEqual(new Set([A, B]));
    for (const { to, auth } of went) expect(auth).toBe(`Bearer ${keyOf(to)}`);
  });

  it('AI-17 a key typed for one address is not stored for the one that was saved meanwhile, and the stored key stays', async () => {
    const { provider, went, save, ask, onDisk } = await setup();
    await save(B);
    await provider.storeKey('invented-key-of-b', B);
    const before = await onDisk();
    expect(await provider.storeKey(KEY, A)).toEqual({ ok: false, code: 'AI_CONTEXT_REJECTED', detail: 'provider-changed' });
    expect(await onDisk()).toBe(before);
    await ask(B);
    expect(went).toEqual([{ to: B, auth: 'Bearer invented-key-of-b' }]);
    // another path is the same provider
    expect(await provider.storeKey('invented-key-of-b-2', `${B}/base`)).toEqual({ ok: true });
  });

  it('AI-17 a key and an address stored at the same time end as the address that was saved, without the key of the other', async () => {
    for (let round = 0; round < 30; round += 1) {
      const { provider, save, onDisk } = await setup();
      await save(A);
      const store = () => provider.storeKey(KEY, A);
      await Promise.all(round % 2 === 0 ? [store(), save(B)] : [save(B), store()]);
      expect([round, JSON.parse(await onDisk())]).toEqual([round, { schemaVersion: 1, enabled: true, endpoint: B, model: 'm' }]);
    }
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
