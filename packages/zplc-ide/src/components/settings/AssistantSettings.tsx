/**
 * The assistant provider form, a section of Preferences (SHL-011): enabled, endpoint, model and the API key. The key is write-only:
 * it is typed into a password field, handed to the desktop bridge's `storeKey` and cleared from the field; nothing here reads it
 * back, renders it or logs it. The bridge and its storage are the ones the Agent tab used; only where the form sits has moved.
 */
import { useCallback, useEffect, useState } from 'react';
import { Button, Checkbox, TextField } from '../../ui';
import { useT } from '../../i18n';
import { aiEndpointOrigin, canonicalAiEndpoint, isLoopbackAiEndpoint } from '../../ai/providerEndpoint';
import { useAssistantProvider } from '../../shell/useSelection';
import {
  connectionErrorText,
  presentAiConnection,
  presentAiProviderConfig,
  presentAiProviderMutation,
  presentAiProviderStatus,
} from '../aiProviderPresentation';

export const ASSISTANT_SECTION_ID = 'assistant';

export function AssistantSettings() {
  const translator = useT();
  const { t } = translator;
  const aiProvider = window.electronAPI?.aiProvider;
  const refreshAvailability = useAssistantProvider((state) => state.refresh);
  const [config, setConfig] = useState({ enabled: false, endpoint: '', model: '' });
  /** The origin of the saved address: whose key a stored key is, and whose a key typed here would become (AI-17). */
  const [origin, setOrigin] = useState<string | null>(null);
  const otherProvider = origin !== null && aiEndpointOrigin(config.endpoint) !== origin;
  /** The stored key was removed because it did not say whose it was (a file of 2.0.1): the person has to store it once more. */
  const [keyUntied, setKeyUntied] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const read = useCallback(async () => {
    await Promise.resolve();
    if (!aiProvider) return;
    try {
      const next = presentAiProviderConfig(await aiProvider.getConfig());
      if (next) {
        setConfig(next);
        setOrigin(aiEndpointOrigin(next.endpoint));
        const status = presentAiProviderStatus(await aiProvider.getStatus());
        setKeyUntied(status.kind !== 'invalid' && status.keyUntied === true);
      }
    } catch {
      /* the form keeps what it shows; the next save says what happened */
    }
  }, [aiProvider]);
  useEffect(() => {
    const timer = window.setTimeout(() => void read(), 0);
    return () => window.clearTimeout(timer);
  }, [read]);

  /** One change of the provider's settings: runs it, says what happened, and reads the status again. */
  const mutate = async (
    act: () => Promise<unknown>,
    say: { ok: string; keyRemoved?: string; failed: (code: string) => string; untrusted: string; thrown: string },
    clearKey = false,
  ) => {
    setBusy(true);
    setMessage(null);
    try {
      const result = presentAiProviderMutation(await act());
      if (result.kind === 'error' && result.providerChanged) {
        // the key in the field is of the provider that was shown: it goes, so that it is not stored for the one that is shown now
        setKey('');
        await read();
        void refreshAvailability();
        setMessage(t('assistant.keyNotStored.providerChanged'));
        return;
      }
      if (result.kind !== 'ok') {
        setMessage(result.kind === 'error' ? say.failed(result.code) : say.untrusted);
        return;
      }
      if (clearKey) setKey('');
      await read();
      void refreshAvailability();
      setMessage((result.keyRemoved && say.keyRemoved) || say.ok);
    } catch {
      setMessage(say.thrown);
    } finally {
      setBusy(false);
    }
  };

  /** One minimal request to the saved provider, with no project data: how long it took, or what is wrong and what to do (AIX-006). */
  const testConnection = async () => {
    if (!aiProvider) return;
    setBusy(true);
    setMessage(t('assistant.test.running'));
    try {
      const result = presentAiConnection(await aiProvider.testConnection());
      setMessage(
        result.kind === 'ok'
          ? t('assistant.test.ok', { ms: result.latencyMs })
          : result.kind === 'error'
            ? connectionErrorText(translator, result.code, result.retryAfter)
            : t('assistant.test.unavailable'),
      );
    } catch {
      setMessage(t('assistant.test.unavailable'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      id={ASSISTANT_SECTION_ID}
      aria-labelledby="assistant-preferences-heading"
      data-assistant-settings
      className="mb-6 border border-[var(--color-surface-600)] bg-[var(--color-surface-800)] p-4"
    >
      <h2 id="assistant-preferences-heading" className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
        {t('preferences.assistant.heading')}
      </h2>
      <p className="mt-1 text-xs text-[var(--text-tertiary)]">{t('preferences.assistant.intro')}</p>
      <fieldset disabled={busy} className="mt-3 disabled:opacity-60">
        <div className="grid gap-2 sm:grid-cols-2">
          <Checkbox
            checked={config.enabled}
            onChange={(event) => setConfig((current) => ({ ...current, enabled: event.target.checked }))}
            label={t('console.enabled2')}
          />
          <TextField
            value={config.endpoint}
            onChange={(event) => setConfig((current) => ({ ...current, endpoint: event.target.value }))}
            className="mt-1 block w-full"
            label={t('console.endpoint')}
            placeholder={t('assistant.endpoint.placeholder')}
            hint={t('assistant.endpoint.examples')}
          />
          <TextField
            value={config.model}
            onChange={(event) => setConfig((current) => ({ ...current, model: event.target.value }))}
            className="mt-1 block w-full"
            label={t('console.model')}
          />
          <TextField
            type="password"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            autoComplete="new-password"
            className="mt-1 block w-full"
            label={t('console.apiKey')}
          />
        </div>
        {keyUntied && (
          <p role="status" className="mt-2 text-xs text-[var(--color-accent-yellow)]">
            {t(origin !== null && isLoopbackAiEndpoint(origin) ? 'assistant.keyUntied.local' : 'assistant.keyUntied')}
          </p>
        )}
        {otherProvider && (
          <p id="assistant-key-of-another" role="status" className="mt-2 text-xs text-[var(--color-accent-yellow)]">
            {t('assistant.keyOfAnother', { origin })}
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={!aiProvider}
            onClick={() => {
              if (!aiProvider) return;
              void mutate(() => aiProvider.saveConfig(config), {
                ok: t('assistant.configSaved'),
                keyRemoved: t('assistant.configSavedKeyRemoved', { origin: origin ?? '' }),
                // a refused endpoint says the rule, not the code (AIX-006)
                failed: (code) =>
                  code === 'AI_CONTEXT_REJECTED' && canonicalAiEndpoint(config.endpoint) === null
                    ? t('assistant.test.endpointNotAllowed')
                    : t(code === 'AI_CONTEXT_REJECTED' ? 'assistant.configNotSaved.model' : 'assistant.configNotSavedThrown'),
                untrusted: t('assistant.configUntrusted'),
                thrown: t('assistant.configNotSavedThrown'),
              });
            }}
          >
            {t('configEditor.save')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!aiProvider || !key || otherProvider}
            aria-describedby={otherProvider ? 'assistant-key-of-another' : undefined}
            onClick={() => {
              if (!aiProvider || !key || otherProvider) return;
              const address = canonicalAiEndpoint(config.endpoint);
              if (address === null) {
                setMessage(t('assistant.keyNotStored.unconfigured'));
                return;
              }
              void mutate(
                () => aiProvider.storeKey(key, address),
                {
                  ok: t('assistant.keyStored'),
                  failed: (code) =>
                    t(
                      code === 'AI_CONTEXT_REJECTED'
                        ? 'assistant.keyNotStored.form'
                        : code === 'AI_UNCONFIGURED'
                          ? 'assistant.keyNotStored.unconfigured'
                          : 'assistant.keyNotStored.vault',
                    ),
                  untrusted: t('assistant.keyStoreUntrusted'),
                  thrown: t('assistant.keyNotStoredThrown'),
                },
                true,
              );
            }}
          >
            {t('console.storeKey')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!aiProvider}
            onClick={() => {
              if (!aiProvider) return;
              void mutate(() => aiProvider.clearKey(), {
                ok: t('assistant.keyCleared'),
                failed: () => t('assistant.keyNotCleared'),
                untrusted: t('assistant.keyClearUntrusted'),
                thrown: t('assistant.keyNotClearedThrown'),
              });
            }}
          >
            {t('console.clearKey')}
          </Button>
          <Button variant="secondary" size="sm" disabled={!aiProvider} onClick={() => void testConnection()}>
            {t('assistant.test')}
          </Button>
        </div>
      </fieldset>
      {message && (
        <p role="status" className="mt-2 text-xs text-[var(--color-surface-300)]">
          {message}
        </p>
      )}
    </section>
  );
}
