/**
 * The middle and the end of the command bar (UX-011): the title of the project, the entry to the command palette, and, in
 * the compact shell (UX-023), a menu that holds what the bar leaves out so that nothing is clipped at the 1024 pixel minimum.
 * The bar itself, with the build, connect and run controls, is the toolbar.
 */
import { Command, Ellipsis, PanelRight } from 'lucide-react';
import { useT } from '../i18n';
import { runCommand } from '../commands/bus';
import { commandById, type CommandId } from '../commands/registry';
import { shortcutText, withShortcut } from '../commands/shortcutLabels';
import { useProjectTitle } from '../learn/useProjectTitle';
import { useShellLayout } from '../store/useShellLayout';
import { IconButton, MenuButton, Tooltip } from '../ui';

/** What the bar shows only above the compact width, and the compact shell offers here instead. */
const OVERFLOW: readonly CommandId[] = [
  'project.settings',
  'view.themeLight',
  'view.themeDark',
  'view.themeHighContrast',
  'view.themeSystem',
  'help.shortcuts',
];

export function CommandBarCenter() {
  const { t } = useT();
  const projectTitle = useProjectTitle();
  const inspectorShown = useShellLayout((state) => state.secondaryVisible);
  return (
    <>
      <div className="flex min-w-0 flex-1 items-center justify-center px-2">
        <Tooltip content={projectTitle} placement="bottom" describes={false}>
          <span data-project-name data-tooltip={projectTitle ?? undefined} className="truncate text-sm text-[var(--color-surface-200)]">
            {projectTitle}
          </span>
        </Tooltip>
      </div>
      <IconButton
        label={withShortcut(t('commandBar.inspector'), 'view.toggleSecondarySidebar')}
        icon={<PanelRight size={16} />}
        aria-pressed={inspectorShown}
        data-toggle-inspector
        data-command="view.toggleSecondarySidebar"
        onClick={() => {
          runCommand('view.toggleSecondarySidebar');
        }}
      />
      <IconButton
        label={withShortcut(t('commandBar.palette'), 'view.commandPalette')}
        icon={<Command size={16} />}
        data-command="view.commandPalette"
        onClick={() => {
          runCommand('view.commandPalette');
        }}
      />
      <MenuButton
        label={t('commandBar.more')}
        data-command-exempt="opens a menu of the commands the bar leaves out"
        variant="ghost"
        size="sm"
        placement="bottom-end"
        className="hidden max-[1100px]:inline-flex"
        items={OVERFLOW.map((id, index) => ({
          id,
          command: id,
          label: t(commandById(id).titleKey),
          shortcut: shortcutText(id) ?? undefined,
          separatorBefore: index === 1 || id === 'help.shortcuts',
          onSelect: () => {
            runCommand(id);
          },
        }))}
      >
        <Ellipsis size={16} aria-hidden="true" />
      </MenuButton>
    </>
  );
}
