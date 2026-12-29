import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import en from './en';
import { over } from './over';

// SR-23 of specs/014-zplc-2-1-release-quality/site-redesign.md: the landing and the download page keep one file of texts for each
// language, found by its code. A new language enters with its file, and a text that it lacks is read from the English one. Nothing here
// or in the pages asks which language it is.
const files = require.context('./', false, /^\.\/[a-z]{2}(-[A-Z]{2})?\.js$/);

export function useTexts() {
  const { currentLocale } = useDocusaurusContext().i18n;
  const file = `./${currentLocale}.js`;
  return files.keys().includes(file) ? over(en, files(file).default) : en;
}
