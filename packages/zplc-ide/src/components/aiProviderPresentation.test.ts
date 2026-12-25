import { describe, expect, it } from 'bun:test';
import type { AiErrorCode, AiErrorDetail } from '../../electron/aiProvider';
import { translatorFor } from '../i18n';
import {
  ERROR_CODES,
  isErrorDetail,
  presentAiProviderConfig,
  presentAiProviderMutation,
  presentAiProviderStatus,
  providerErrorText,
  type ErrorDetail,
} from './aiProviderPresentation';

// What the main process can answer: the type check fails here when it gains or loses one.
const HOST_CODES: Record<AiErrorCode, true> = {
  AI_UNCONFIGURED: true,
  AI_VAULT_UNAVAILABLE: true,
  AI_TIMEOUT: true,
  AI_CANCELLED: true,
  AI_PROVIDER_UNAVAILABLE: true,
  AI_PROVIDER_AUTH: true,
  AI_PROVIDER_MODEL: true,
  AI_PROVIDER_RATE_LIMIT: true,
  AI_PROVIDER_SERVER: true,
  AI_PROVIDER_UNREACHABLE: true,
  AI_RESPONSE_INVALID: true,
  AI_RESPONSE_LIMIT: true,
  AI_CONTEXT_REJECTED: true,
};
const HOST_DETAILS: Record<AiErrorDetail, true> = {
  'secret-text': true,
  'secret-context': true,
  'provider-changed': true,
  'no-program': true,
  program: true,
  'too-large': true,
  tool: true,
  empty: true,
  cut: true,
  several: true,
  path: true,
  change: true,
  credential: true,
  action: true,
};

describe('AI provider presenters (IDE-030)', () => {
  it('projects public configuration and status without keys or opaque storage fields', () => {
    expect(presentAiProviderStatus({ configured: true, enabled: true, keyStored: true, vaultAvailable: true })).toMatchObject({
      kind: 'ready',
    });
    expect(
      presentAiProviderStatus({
        configured: false,
        enabled: true,
        keyStored: false,
        vaultAvailable: false,
        vaultReason: 'insecure-backend',
      }),
    ).toMatchObject({ kind: 'unavailable' });
    expect(presentAiProviderConfig({ enabled: true, endpoint: 'https://example.test', model: 'gpt-test' })).toEqual({
      enabled: true,
      endpoint: 'https://example.test',
      model: 'gpt-test',
    });
    expect(presentAiProviderConfig({ enabled: true, endpoint: 'https://example.test', model: 'gpt-test', keyCiphertext: 'no' })).toBeNull();
  });

  it('AIX-006 a configured, enabled endpoint with no key is ready although the OS vault is unavailable', () => {
    const noVault = { vaultAvailable: false, vaultReason: 'unavailable' as const };
    expect(presentAiProviderStatus({ configured: true, enabled: true, keyStored: false, ...noVault })).toMatchObject({
      kind: 'ready',
      keyStored: false,
    });
    // nothing configured, or switched off: as before
    expect(presentAiProviderStatus({ configured: false, enabled: true, keyStored: false, ...noVault })).toMatchObject({
      kind: 'unavailable',
    });
    expect(presentAiProviderStatus({ configured: true, enabled: false, keyStored: false, ...noVault })).toMatchObject({
      kind: 'unavailable',
    });
    // a key stored with no vault cannot be read: as before
    expect(presentAiProviderStatus({ configured: true, enabled: true, keyStored: true, ...noVault })).toMatchObject({
      kind: 'unavailable',
    });
    // with a vault every state is ready, as before
    expect(presentAiProviderStatus({ configured: false, enabled: false, keyStored: false, vaultAvailable: true })).toMatchObject({
      kind: 'ready',
    });
  });

  it('AI-17 says that a key was removed because its provider is not known, and takes no other word for it', () => {
    const plain = { configured: false, enabled: true, keyStored: false, vaultAvailable: true };
    expect(presentAiProviderStatus({ ...plain, keyUntied: true })).toEqual({ kind: 'ready', ...plain, keyUntied: true });
    expect(presentAiProviderStatus({ ...plain, keyUntied: 'yes' })).toEqual({ kind: 'invalid' });
    expect(presentAiProviderMutation({ ok: false, code: 'AI_CONTEXT_REJECTED', detail: 'provider-changed' })).toEqual({
      kind: 'error',
      code: 'AI_CONTEXT_REJECTED',
      providerChanged: true,
    });
    expect(presentAiProviderMutation({ ok: false, code: 'AI_CONTEXT_REJECTED', detail: 'other' })).toEqual({ kind: 'invalid' });
  });

  it('presents provider mutations only from their exact public result', () => {
    expect(presentAiProviderMutation({ ok: true })).toEqual({ kind: 'ok' });
    expect(presentAiProviderMutation({ ok: false, code: 'AI_VAULT_UNAVAILABLE' })).toEqual({ kind: 'error', code: 'AI_VAULT_UNAVAILABLE' });
    expect(presentAiProviderMutation({ ok: true, secret: 'no' })).toEqual({ kind: 'invalid' });
  });
});

describe('a provider failure says its cause and the next step (AI-16)', () => {
  const en = translatorFor('en');
  const es = translatorFor('es');
  it('has one sentence per code, in English and Spanish', () => {
    expect(providerErrorText(en, 'AI_PROVIDER_AUTH')).toBe('The provider refused the key. Check the key in "Preferences" → "Assistant".');
    expect(providerErrorText(en, 'AI_PROVIDER_MODEL')).toBe(
      'The provider does not know this model. Choose another model in "Preferences" → "Assistant".',
    );
    expect(providerErrorText(en, 'AI_PROVIDER_SERVER')).toBe('The provider had an error. Try again later.');
    expect(providerErrorText(en, 'AI_PROVIDER_UNREACHABLE')).toBe(
      'The provider could not be reached. Check the network or the provider address.',
    );
    expect(providerErrorText(es, 'AI_PROVIDER_AUTH')).toContain('"Preferencias" → "Asistente"');
    expect(providerErrorText(es, 'AI_PROVIDER_MODEL')).toContain('"Preferencias" → "Asistente"');
  });
  it('says when to try again after a rate limit, or "in a minute" without a number', () => {
    expect(providerErrorText(en, 'AI_PROVIDER_RATE_LIMIT', 30)).toBe('The provider is limiting requests. Try again in 30 s.');
    expect(providerErrorText(en, 'AI_PROVIDER_RATE_LIMIT')).toBe('The provider is limiting requests. Try again in a minute.');
    expect(providerErrorText(es, 'AI_PROVIDER_RATE_LIMIT', 30)).toContain('30 s');
    expect(providerErrorText(es, 'AI_PROVIDER_RATE_LIMIT')).toContain('un minuto');
  });
  it('has words for every code and every detail, in both languages, and no code among them (AJ-11, WE-14)', () => {
    expect([...ERROR_CODES].sort()).toEqual(Object.keys(HOST_CODES).sort());
    const said = new Set<string>();
    for (const translator of [en, es]) {
      for (const code of ERROR_CODES) said.add(providerErrorText(translator, code));
      for (const detail of Object.keys(HOST_DETAILS)) {
        expect(isErrorDetail(detail), detail).toBe(true);
        said.add(providerErrorText(translator, 'AI_RESPONSE_INVALID', undefined, detail as ErrorDetail));
      }
    }
    expect(said.size).toBe(2 * (ERROR_CODES.size + Object.keys(HOST_DETAILS).length));
    for (const sentence of said) expect(sentence).not.toMatch(/AI_|\{/);
    expect(isErrorDetail('toString')).toBe(false);
  });
});
