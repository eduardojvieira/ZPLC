/**
 * @file ProblemsPanel.tsx
 * @brief The Problems tab of the results panel (IDE-020): the latest build's diagnostics, errors first, then the plant's and the
 * live ones of the open file. Activating one of the build opens its exact location through `onActivate`.
 */

import { XCircle, AlertCircle, Info } from 'lucide-react';
import { runCommand } from '../commands/bus';
import { useT } from '../i18n';
import { Button } from '../ui';
import { findFileInTree } from '../utils/fileSystem';
import type { FileTreeNode } from '../types';
import { compilerMessageText } from '../langsvc/compilerMessageText';
import { CommandEmptyState } from './panelStates';
import { orderProblems } from './consoleAttention';
import { diagramProblem } from './elementPlace';
import { AskAssistantButton } from './agent/AskAssistantButton';
import { diagnosticIntent } from '../store/useAssistantEntry';
import { plantMapProblemText } from '../plant/ui/plantMapProblems';
import { activatePlantProblem, usePlantProblems } from '../plant/ui/plantProblems';

// The two lists have the shape the compiler reports; the panel reads what it shows.
type Problem = {
  type: string;
  message: string;
  file?: string;
  line?: number;
  column?: number;
  code?: string;
  errorCode?: string;
  element?: string;
};

export function ProblemsPanel({
  summary,
  live,
  buildMessages,
  checked,
  earlierBuild = false,
  fileTree,
  activeFilePath,
  onActivate,
}: {
  summary: string;
  live: Problem[];
  buildMessages: Problem[];
  checked: boolean;
  earlierBuild?: boolean;
  fileTree: FileTreeNode | null;
  activeFilePath?: string;
  onActivate: (message: Problem) => void;
}): React.ReactElement {
  const { t, locale } = useT();
  const plant = usePlantProblems();
  const buildState = checked ? t('panel.problems.empty.checked') : t('panel.problems.empty.unchecked');
  return (
    <div className="p-2 space-y-1">
      <div className="pb-1 text-xs tabular-nums text-[var(--color-surface-300)] border-b border-[var(--color-surface-700)]">{summary}</div>
      <section aria-label={t('console.latestBuildDiagnostics')} className="space-y-1">
        <div className="px-2 text-xs text-[var(--color-surface-300)]">{t('console.latestBuildDiagnostics')}</div>
        {earlierBuild && (
          <p role="status" className="px-2 py-1 text-xs text-[var(--color-surface-300)]">
            {t('panel.problems.earlierBuild')}
          </p>
        )}
        {/* with a problem of the live check below, the build says its own state here: "No problems found" would deny that problem */}
        {buildMessages.length === 0 && !earlierBuild && plant.length === 0 && live.length > 0 && (
          <p className="px-2 py-1 text-xs text-[var(--color-surface-300)]">{buildState}</p>
        )}
        {buildMessages.length === 0
          ? null
          : orderProblems(buildMessages).map((msg, idx) => {
              const node = msg.file && fileTree ? findFileInTree(fileTree, msg.file) : null;
              // a diagram has no lines: a finding of its translation has no position, and its element is found on activation
              const inDiagram = node?.type === 'file' && (node.language === 'LD' || node.language === 'FBD' || node.language === 'SFC');
              // the place of a finding in a diagram is its element; a line would be one of the Structured Text made from it (WE-12)
              const { message, place } = inDiagram
                ? diagramProblem(msg, locale)
                : { message: compilerMessageText(msg.message, locale, msg.code), place: undefined };
              // what is wrong with the tasks is in no source: it opens their editor
              const inTasks = msg.code === 'INVALID_TASK_CONFIGURATION' || /^tasks\[/.test(msg.file ?? '');
              const inSettings = !inTasks && msg.type === 'warning' && msg.file === 'zplc.json';
              const navigable = Boolean(node?.type === 'file' && node.path === msg.file && ((msg.line && msg.line >= 1) || inDiagram));
              const content = (
                <>
                  {msg.type === 'error' && <XCircle size={14} className="text-[var(--color-accent-red)] mt-0.5 flex-shrink-0" />}
                  {msg.type === 'warning' && <AlertCircle size={14} className="text-[var(--color-accent-yellow)] mt-0.5 flex-shrink-0" />}
                  {msg.type === 'info' && <Info size={14} className="text-[var(--color-accent-blue)] mt-0.5 flex-shrink-0" />}
                  <div className="flex-1">
                    <span className="sr-only">
                      {msg.type === 'info' ? t('console.info') : msg.type === 'warning' ? t('console.warning') : t('console.error')}:{' '}
                    </span>
                    <span className="whitespace-pre-line text-[var(--color-surface-100)]">{message}</span>{' '}
                    {msg.file && (
                      <span className="ml-2 text-[var(--color-surface-400)] text-xs">
                        {msg.file}
                        {place ? ` · ${place}` : null}
                        {!inDiagram && msg.line !== undefined && `:${msg.line}`}
                        {!inDiagram && msg.column !== undefined && `:${msg.column}`}
                      </span>
                    )}{' '}
                    {msg.code && (
                      <span data-diagnostic-code className="ml-2 font-mono text-[var(--color-surface-400)] text-xs">
                        {msg.code}
                      </span>
                    )}
                  </div>
                </>
              );
              const ask = (
                <AskAssistantButton
                  label={t('assistant.explainProblem')}
                  intent={() => diagnosticIntent(msg)}
                  className="shrink-0 self-center underline underline-offset-2"
                />
              );
              return navigable || inTasks || inSettings ? (
                <div key={idx} className="flex items-start gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      if (inTasks) runCommand('project.tasks');
                      else if (inSettings) runCommand('project.settings');
                      else void onActivate(msg);
                    }}
                    className="h-auto min-w-0 flex-1 items-start justify-start whitespace-normal py-1 text-left"
                  >
                    {content}
                  </Button>
                  {ask}
                </div>
              ) : (
                <div key={idx} className="flex items-start gap-1">
                  <div className="flex min-w-0 flex-1 items-start gap-2 rounded px-2 py-1">{content}</div>
                  {ask}
                </div>
              );
            })}
      </section>
      {/* The plant and the live check report on their own, at any moment: they come after the build's rows, so that a row a person is
          about to click does not move away under the pointer. */}
      {plant.length > 0 && (
        <section aria-label={t('panel.problems.plant')} className="space-y-1 pt-2 border-t border-[var(--color-surface-700)]">
          <div className="px-2 text-xs text-[var(--color-surface-300)]">{t('panel.problems.plant')}</div>
          {plant.map((entry, idx) => (
            <Button
              key={idx}
              variant="ghost"
              size="sm"
              onClick={() => activatePlantProblem(entry)}
              className="h-auto w-full min-w-0 items-start justify-start whitespace-normal py-1 text-left"
            >
              <AlertCircle size={14} className="text-[var(--color-accent-yellow)] mt-0.5 flex-shrink-0" />
              <span className="text-[var(--color-surface-100)]">
                {entry.kind === 'map' ? plantMapProblemText(entry.problem, t) : entry.message}
              </span>
              <span className="ml-2 text-[var(--color-surface-400)] text-xs">
                {t(entry.kind === 'map' ? 'configEditor.plantMap.title' : 'panel.problems.plant')}
              </span>
            </Button>
          ))}
        </section>
      )}
      {live.length > 0 && (
        <section
          aria-label={t('console.liveStructuredTextDiagnostics')}
          className="space-y-1 pt-2 border-t border-[var(--color-surface-700)]"
        >
          <div className="px-2 text-xs text-[var(--color-surface-300)]">{t('console.liveStDiagnosticsNot')}</div>
          {live.map((each, idx) => {
            const msg = { ...each, file: each.file ?? activeFilePath };
            const content = (
              <>
                {msg.type === 'error' ? (
                  <XCircle size={14} className="text-[var(--color-accent-red)] mt-0.5 flex-shrink-0" />
                ) : (
                  <AlertCircle size={14} className="text-[var(--color-accent-yellow)] mt-0.5 flex-shrink-0" />
                )}
                <div className="flex-1">
                  <span className="sr-only">{msg.type === 'warning' ? t('console.warning') : t('console.error')}: </span>
                  <span className="whitespace-pre-line text-[var(--color-surface-100)]">
                    {compilerMessageText(msg.message, locale, msg.errorCode)}
                  </span>{' '}
                  {msg.file && (
                    <span className="ml-2 text-[var(--color-surface-400)] text-xs">
                      {msg.file}
                      {msg.line !== undefined && `:${msg.line}`}
                      {msg.column !== undefined && `:${msg.column}`}
                    </span>
                  )}{' '}
                  {msg.errorCode && (
                    <span data-diagnostic-code className="ml-2 font-mono text-[var(--color-surface-400)] text-xs">
                      {msg.errorCode}
                    </span>
                  )}
                </div>
              </>
            );
            const node = msg.file && fileTree ? findFileInTree(fileTree, msg.file) : null;
            return (
              <div key={`${msg.code}-${idx}`} className="flex items-start gap-1">
                {node?.type === 'file' && msg.line !== undefined && msg.line >= 1 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void onActivate(msg)}
                    className="h-auto min-w-0 flex-1 items-start justify-start whitespace-normal py-1 text-left"
                  >
                    {content}
                  </Button>
                ) : (
                  <div className="flex min-w-0 flex-1 items-start gap-2 rounded px-2 py-1">{content}</div>
                )}
                <AskAssistantButton
                  className="shrink-0 self-center underline underline-offset-2"
                  label={t('assistant.explainProblem')}
                  intent={() => diagnosticIntent(msg)}
                />
              </div>
            );
          })}
        </section>
      )}
      {buildMessages.length === 0 && !earlierBuild && plant.length === 0 && live.length === 0 && (
        <CommandEmptyState title={t('panel.problems.empty.title')} description={buildState} actions={['build.compile']} region="problems" />
      )}
    </div>
  );
}
