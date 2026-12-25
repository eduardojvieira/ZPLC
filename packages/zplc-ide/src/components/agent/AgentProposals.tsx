/**
 * The proposals of the assistant that are not a change set, as buttons (IDE-030): an editor action, or a display setting with its current
 * and its proposed value. Each is checked against the project and offered only when it can run; nothing runs until the person clicks it.
 */
import { useCallback, useEffect, useState } from 'react';
import { useT, type MessageKey } from '../../i18n';
import { translate } from '../../i18n/translate';
import type { AiProposal } from '../../ai/proposals';
import { useAppSettings } from '../../store/useAppSettings';
import { useIDEStore } from '../../store/useIDEStore';
import { Button } from '../../ui';
import { checkProposals, runProposal, type ProposalCheck } from './editorProposals';
import { liveDeps } from './liveDeps';

/** The values of the settings, as their controls in Preferences name them; a size is its number. */
const VALUE_KEYS: Readonly<Record<string, MessageKey>> = {
  light: 'theme.light',
  dark: 'theme.dark',
  'high-contrast': 'theme.highContrast',
  system: 'theme.system',
  auto: 'preferences.language.auto',
  en: 'preferences.language.en',
  es: 'preferences.language.es',
  comfortable: 'preferences.density.comfortable',
  compact: 'preferences.density.compact',
};

export function AgentProposals({ proposals }: { proposals: readonly AiProposal[] }) {
  const { t, locale } = useT();
  const settingValue = useCallback(
    (value: string | number): string => {
      const key = VALUE_KEYS[value];
      return key ? translate(locale, key) : String(value);
    },
    [locale],
  );
  const theme = useIDEStore((state) => state.theme);
  const settings = useAppSettings((state) => state.settings);
  const [checks, setChecks] = useState<ProposalCheck[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    void checkProposals(proposals, liveDeps()).then((next) => {
      if (current) setChecks(next);
    });
    return () => {
      current = false;
    };
  }, [proposals, theme, settings]);

  const label = useCallback(
    (proposal: AiProposal): string => {
      switch (proposal.type) {
        case 'openFile':
          return t('console.proposalOpenFile', { path: proposal.path });
        case 'goToLine':
          return t('console.proposalGoToLine', { line: proposal.line, path: proposal.path });
        case 'selectElement':
          return t('console.proposalSelectElement', { element: decodeURIComponent(proposal.element), path: proposal.path });
        case 'compile':
          return t('console.proposalCompile');
        case 'generateSt':
          return t('console.proposalGenerateSt');
        case 'startSimulation':
          return t('console.proposalStartSimulation');
        case 'setting': {
          const name =
            proposal.name === 'theme'
              ? t('console.settingTheme')
              : proposal.name === 'language'
                ? t('console.settingLanguage')
                : proposal.name === 'density'
                  ? t('console.settingDensity')
                  : proposal.name === 'editorFontSize'
                    ? t('console.settingFontSize')
                    : t('console.settingTabSize');
          return t('console.proposalSetting', { setting: name, value: settingValue(proposal.value) });
        }
      }
    },
    [t, settingValue],
  );
  const reason = (check: ProposalCheck): string =>
    check.state === 'missing-file'
      ? t('console.proposalWhyFile')
      : check.state === 'missing-line'
        ? t('console.proposalWhyLine')
        : check.state === 'missing-element'
          ? t('console.proposalWhyElement')
          : check.state === 'device-connected'
            ? t('console.proposalWhyConnected')
            : check.state === 'same'
              ? t('console.proposalWhySame')
              : t('console.proposalWhyProject');

  if (proposals.length === 0) return null;
  return (
    <section aria-label={t('console.proposedActions')} className="space-y-1 text-xs">
      <h3 className="font-medium text-[var(--color-surface-200)]">{t('console.proposedActions')}</h3>
      <ul className="space-y-1">
        {checks.map((check) => (
          <li key={JSON.stringify(check.proposal)} className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={check.state !== 'ready'}
              onClick={() => {
                void runProposal(check.proposal, liveDeps()).then((outcome) =>
                  setMessage(
                    outcome === 'ran'
                      ? t('console.proposalDone', { action: label(check.proposal) })
                      : t('console.proposalNotRun', { action: label(check.proposal) }),
                  ),
                );
              }}
            >
              {label(check.proposal)}
            </Button>
            {check.state === 'ready' && check.current !== undefined && (
              <span className="text-[var(--color-surface-400)]">{t('console.proposalNow', { value: settingValue(check.current) })}</span>
            )}
            {check.state !== 'ready' && <span className="text-[var(--color-accent-yellow)]">{reason(check)}</span>}
          </li>
        ))}
      </ul>
      {message && (
        <p role="status" className="text-[var(--color-surface-300)]">
          {message}
        </p>
      )}
    </section>
  );
}
