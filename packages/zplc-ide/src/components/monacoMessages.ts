/**
 * Monaco's own words (its context menu, the find field, the notices) in Spanish when the interface is in Spanish. Monaco reads them
 * once, while its modules load, so this module comes before them; a change of language takes them at the next start of ZPLC.
 */
import 'monaco-editor/esm/nls.messages.es.js';
import { currentLocale } from '../i18n';

const words = globalThis as typeof globalThis & { _VSCODE_NLS_MESSAGES?: string[]; _VSCODE_NLS_LANGUAGE?: string };
if (currentLocale() !== 'es') {
  delete words._VSCODE_NLS_MESSAGES;
  delete words._VSCODE_NLS_LANGUAGE;
}
