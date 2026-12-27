import type { Translator } from '../i18n';

export type AiProviderMode = 'ask' | 'plan' | 'edit' | 'debug';

export type AiProviderStatusPresentation =
  | { kind: 'ready'; configured: boolean; enabled: boolean; keyStored: boolean; vaultAvailable: boolean; keyUntied?: true }
  | {
      kind: 'unavailable';
      configured: boolean;
      enabled: boolean;
      keyStored: boolean;
      vaultAvailable: boolean;
      vaultReason?: 'unavailable' | 'insecure-backend';
      /** The stored key did not say that it is of this provider, so ZPLC removed it: it has to be stored again. */
      keyUntied?: true;
    }
  | { kind: 'invalid' };

/**
 * `keyRemoved`: the saved address is of another provider, and the key that was stored for the one before is gone. `providerChanged`: a
 * key was not stored, because the provider it was typed for is not the stored one any more.
 */
export type AiProviderMutationPresentation =
  { kind: 'ok'; keyRemoved?: true } | { kind: 'error'; code: string; providerChanged?: true } | { kind: 'invalid' };

export const ERROR_CODES = new Set([
  'AI_UNCONFIGURED',
  'AI_VAULT_UNAVAILABLE',
  'AI_TIMEOUT',
  'AI_CANCELLED',
  'AI_PROVIDER_UNAVAILABLE',
  'AI_PROVIDER_AUTH',
  'AI_PROVIDER_MODEL',
  'AI_PROVIDER_RATE_LIMIT',
  'AI_PROVIDER_SERVER',
  'AI_PROVIDER_UNREACHABLE',
  'AI_RESPONSE_INVALID',
  'AI_RESPONSE_LIMIT',
  'AI_CONTEXT_REJECTED',
]);

/** What `aiProvider.ts` adds to a refusal of ZPLC and to an answer it could not use (AiErrorDetail); a test holds the two equal. */
const DETAIL_KEYS = {
  'secret-text': 'assistant.error.secretText',
  'secret-context': 'assistant.error.secretContext',
  'provider-changed': 'assistant.error.providerChanged',
  'no-program': 'assistant.error.noProgram',
  program: 'assistant.error.program',
  'too-large': 'assistant.error.tooLarge',
  tool: 'assistant.error.tool',
  empty: 'assistant.error.empty',
  cut: 'assistant.error.cut',
  several: 'assistant.error.several',
  path: 'assistant.error.path',
  change: 'assistant.error.change',
  credential: 'assistant.error.credential',
  action: 'assistant.error.action',
} as const;
export type ErrorDetail = keyof typeof DETAIL_KEYS;
export const isErrorDetail = (value: unknown): value is ErrorDetail => typeof value === 'string' && Object.hasOwn(DETAIL_KEYS, value);

const PROVIDER_ERROR_KEYS = {
  AI_UNCONFIGURED: 'assistant.error.unconfigured',
  AI_VAULT_UNAVAILABLE: 'assistant.test.vault',
  AI_TIMEOUT: 'assistant.error.timeout',
  AI_CANCELLED: 'assistant.error.cancelled',
  AI_PROVIDER_UNAVAILABLE: 'assistant.error.refused',
  AI_RESPONSE_INVALID: 'assistant.error.format',
  AI_RESPONSE_LIMIT: 'assistant.error.tooLong',
  AI_CONTEXT_REJECTED: 'assistant.error.notSent',
  AI_PROVIDER_AUTH: 'console.providerAuth',
  AI_PROVIDER_MODEL: 'console.providerModel',
  AI_PROVIDER_SERVER: 'console.providerServer',
  AI_PROVIDER_UNREACHABLE: 'console.providerUnreachable',
} as const;

/** One sentence with the cause and the next step for each failure; only a code of another version keeps the generic line. */
export function providerErrorText(translator: Translator, code: string, retryAfter?: number, detail?: ErrorDetail): string {
  if (detail) return translator.t(DETAIL_KEYS[detail]);
  if (code === 'AI_PROVIDER_RATE_LIMIT')
    return retryAfter
      ? translator.t('console.providerRateLimitSeconds', { seconds: retryAfter })
      : translator.t('console.providerRateLimit');
  return code in PROVIDER_ERROR_KEYS
    ? translator.t(PROVIDER_ERROR_KEYS[code as keyof typeof PROVIDER_ERROR_KEYS])
    : translator.t('console.providerRequestFailed', { code });
}

export function record(value: unknown): Record<string, unknown> | null {
  try {
    if (
      typeof value !== 'object' ||
      value === null ||
      Array.isArray(value) ||
      Object.getPrototypeOf(value) !== Object.prototype ||
      Object.getOwnPropertySymbols(value).length !== 0
    )
      return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    return Object.values(descriptors).every((descriptor) => 'value' in descriptor)
      ? Object.fromEntries(Object.entries(descriptors).map(([key, descriptor]) => [key, descriptor.value]))
      : null;
  } catch {
    return null;
  }
}

function exact(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  const item = record(value);
  return item && Object.keys(item).length === keys.length && keys.every((key) => Object.hasOwn(item, key)) ? item : null;
}

export function text(value: unknown, maximum: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maximum;
}

const STATUS_KEYS = new Set(['configured', 'enabled', 'keyStored', 'vaultAvailable', 'vaultReason', 'keyUntied']);
export function presentAiProviderStatus(value: unknown): AiProviderStatusPresentation {
  const item = record(value);
  if (
    !item ||
    !['configured', 'enabled', 'keyStored', 'vaultAvailable'].every((key) => typeof item[key] === 'boolean') ||
    !Object.keys(item).every((key) => STATUS_KEYS.has(key)) ||
    (item.keyUntied !== undefined && item.keyUntied !== true) ||
    (item.vaultReason !== undefined && item.vaultReason !== 'unavailable' && item.vaultReason !== 'insecure-backend')
  )
    return { kind: 'invalid' };
  const publicState = {
    configured: item.configured as boolean,
    enabled: item.enabled as boolean,
    keyStored: item.keyStored as boolean,
    vaultAvailable: item.vaultAvailable as boolean,
    ...(item.keyUntied === true ? { keyUntied: true as const } : {}),
  };
  // Without a vault a key can be neither stored nor read, so a configured, enabled endpoint with no key is offered and the request
  // goes out with none (AIX-006); an endpoint that needs one answers with its own auth error. A key stored with no vault stays unavailable.
  const needsNoVault = publicState.configured && publicState.enabled && !publicState.keyStored;
  return publicState.vaultAvailable || needsNoVault
    ? { kind: 'ready', ...publicState }
    : {
        kind: 'unavailable',
        ...publicState,
        ...(item.vaultReason ? { vaultReason: item.vaultReason as 'unavailable' | 'insecure-backend' } : {}),
      };
}

export function presentAiProviderConfig(value: unknown): { enabled: boolean; endpoint: string; model: string } | null {
  const item = exact(value, ['enabled', 'endpoint', 'model']);
  return item && typeof item.enabled === 'boolean' && text(item.endpoint, 1024) && text(item.model, 128)
    ? { enabled: item.enabled, endpoint: item.endpoint, model: item.model }
    : null;
}

export function presentAiProviderMutation(value: unknown): AiProviderMutationPresentation {
  const item = record(value);
  if (!item) return { kind: 'invalid' };
  if (item.ok === true && Object.keys(item).length === 1) return { kind: 'ok' };
  if (item.ok === true && Object.keys(item).length === 2 && item.keyRemoved === true) return { kind: 'ok', keyRemoved: true };
  if (item.ok !== false || typeof item.code !== 'string' || !ERROR_CODES.has(item.code)) return { kind: 'invalid' };
  if (Object.keys(item).length === 2) return { kind: 'error', code: item.code };
  return Object.keys(item).length === 3 && item.detail === 'provider-changed'
    ? { kind: 'error', code: item.code, providerChanged: true }
    : { kind: 'invalid' };
}

export type AiConnectionPresentation =
  { kind: 'ok'; latencyMs: number } | { kind: 'error'; code: string; retryAfter?: number } | { kind: 'invalid' };

/** The answer of the connection test (AIX-006): how long the probe took, or the code of what is wrong; anything else is not trusted. */
export function presentAiConnection(value: unknown): AiConnectionPresentation {
  const item = record(value);
  if (!item) return { kind: 'invalid' };
  const keys = Object.keys(item);
  if (item.ok === true && keys.length === 2 && Number.isFinite(item.latencyMs) && (item.latencyMs as number) >= 0)
    return { kind: 'ok', latencyMs: Math.round(item.latencyMs as number) };
  if (item.ok === false && typeof item.code === 'string' && ERROR_CODES.has(item.code)) {
    if (keys.length === 2) return { kind: 'error', code: item.code };
    if (keys.length === 3 && Number.isInteger(item.retryAfter) && (item.retryAfter as number) >= 1)
      return { kind: 'error', code: item.code, retryAfter: item.retryAfter as number };
  }
  return { kind: 'invalid' };
}

/**
 * What is wrong, in a sentence with the next step. `AI_CONTEXT_REJECTED` is the code of a refused endpoint (and of other refused input), so
 * the sentence names the rule instead of the code: https, or http to localhost, 127.0.0.1 or [::1] (AIX-006).
 */
export function connectionErrorText(translator: Translator, code: string, retryAfter?: number): string {
  switch (code) {
    case 'AI_CONTEXT_REJECTED':
      return translator.t('assistant.test.endpointNotAllowed');
    case 'AI_UNCONFIGURED':
      return translator.t('assistant.test.unconfigured');
    case 'AI_VAULT_UNAVAILABLE':
      return translator.t('assistant.test.vault');
    case 'AI_TIMEOUT':
      return translator.t('assistant.test.timeout');
    default:
      return providerErrorText(translator, code, retryAfter);
  }
}
