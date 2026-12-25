/** The declarations that a search list offers for a name nobody declared (LNG-032): "Declare Start as BOOL". */

import { declarationNamed, type VisualDocument } from '../../models/declarations';
import { findProjectGlobal, type ProjectGlobal } from '../../models/projectGlobals';
import { t } from '../../i18n';
import type { ProjectSourceFile } from '../../models/projectBlocks';
import type { PickerItem } from '../picker';
import { declarationRefusal } from './rules';

const PREFIX = 'declare:';

/**
 * One item for each type the build accepts the name with; none for a name that is taken, or that is no name. `project` are the files
 * of the open project: a name they use for something else is not offered.
 */
export function declareItems(
  document: VisualDocument,
  globals: readonly ProjectGlobal[],
  types: readonly string[],
  text: string,
  project: readonly ProjectSourceFile[],
): PickerItem[] {
  if (declarationNamed(document.model, text) || findProjectGlobal(globals, text)) return [];
  return types
    .filter((type) => declarationRefusal(document, undefined, 'local', { name: text, type }, project) === undefined)
    .map((type) => ({
      id: `${PREFIX}${type}:${text}`,
      label: t('declare.pick.declare', { name: text, type }),
      group: t('declare.pick.group'),
    }));
}

/** The name and the type of an item of `declareItems`, or undefined for any other. */
export function declarationOf(item: PickerItem): { name: string; type: string } | undefined {
  if (!item.id.startsWith(PREFIX)) return undefined;
  const [type, name] = item.id.slice(PREFIX.length).split(':') as [string, string];
  return { name, type };
}
