import { useLocation } from '@docusaurus/router';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import styles from './Languages.module.css';

/**
 * The languages of this page, for a phone: the navigation bar keeps them inside its menu there, and SR-23 wants them on the first screen.
 * Above 996 px the bar shows them and this list is hidden.
 */
export default function Languages({ label }) {
  const { i18n, siteConfig } = useDocusaurusContext();
  // the default language is at the root of the site and each other one below its code
  const folder = (locale) => (locale === i18n.defaultLocale ? '' : `${locale}/`);
  const page = useLocation().pathname.slice(siteConfig.baseUrl.length);
  const root = siteConfig.baseUrl.slice(0, siteConfig.baseUrl.length - folder(i18n.currentLocale).length);
  return (
    <nav className={styles.languages} aria-label={label}>
      {i18n.locales.map((locale) => (
        <a
          key={locale}
          href={`${root}${folder(locale)}${page}`}
          lang={locale}
          hrefLang={locale}
          aria-current={locale === i18n.currentLocale ? 'true' : undefined}
        >
          {i18n.localeConfigs[locale].label}
        </a>
      ))}
    </nav>
  );
}
