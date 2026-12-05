import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Paths from './Paths';
import styles from './LandingPage.module.css';
import { keepStandard, useLandingPageContent, versionLabel, withCode } from './content';

// The hero: always on the dark material of the application (Commissioning Spine). What ZPLC is (spec 014 section 2) set large
// across the page, its four legs, then the two ways in (build and learn, with equal weight) with what the release adds and the
// links to the install, the first lesson and the what's-new page, beside the plant. The version is the one of the release tag,
// never written by hand. The plant is a still until its capture in motion is taken (plantMotion, captures.js, PUB-003).
export default function Hero({ captured } = {}) {
  const { hero } = useLandingPageContent(captured);
  const { siteConfig } = useDocusaurusContext();
  const version = versionLabel(siteConfig.customFields.releaseTag);
  const withVersion = (text) => text.replaceAll('{version}', version);
  const logo = useBaseUrl('/img/logo.svg');
  const still = useBaseUrl(`/img/${hero.plantMotion ?? hero.plantStill}`);

  return (
    <header className={`${styles.hero} zplc-spine`}>
      <div className={styles.wrap}>
        <p className={styles.brand}>
          <img src={logo} alt="" width="36" height="36" />
          <span>ZPLC</span>
        </p>
        <h1 className={styles.heroTitle}>{hero.title}</h1>
        <p className={styles.heroLead}>{keepStandard(hero.lead)}</p>
        <dl className={styles.facts}>
          {hero.legs.map((leg) => (
            <div key={leg.title}>
              <dt>{leg.title}</dt>
              <dd>{keepStandard(leg.text)}</dd>
            </div>
          ))}
        </dl>
        <div className={styles.heroGrid}>
          <div className={styles.heroBody}>
            <Paths />
            <h2 className={styles.subTitle}>{withVersion(hero.whatsNew.title)}</h2>
            <ul>
              {hero.whatsNew.items.map((item) => (
                <li key={item}>{withCode(item)}</li>
              ))}
            </ul>
            <p className={styles.links}>
              {hero.links.map((link) => (
                <Link key={link.to} to={link.to}>
                  {withVersion(link.label)}
                </Link>
              ))}
            </p>
          </div>
          <img className={styles.heroArt} src={still} alt={hero.plantAlt} width="1400" height="624" fetchPriority="high" decoding="async" />
        </div>
      </div>
    </header>
  );
}
