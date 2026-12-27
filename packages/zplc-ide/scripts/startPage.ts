/**
 * What the packaged launch smoke looks for on the start page. PreferencesDocument.dom.test.tsx renders that page and finds each one, so
 * that a control that moves fails there and not first in a release run.
 */
export const START_PAGE = {
  title: 'ZPLC',
  preferencesEntry: 'button[data-welcome-preferences]',
  // SHL-012: the one theme control is in Preferences, which the entry opens with no project open
  themeControl: 'select[data-theme-control]',
} as const;
