// What the release adds, and what a person who already builds controllers looks for first, each with its page. Then the last word.
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import { useTexts } from '../../texts';
import styles from './Inside.module.css';
import { DOWNLOAD, LESSON, NEWS, REPOSITORY } from './links';

/** The page of each row, in the order of the texts. */
const NEWS_PAGES = ['/docs/plant', '/docs/learn', '/docs/guides/ai-and-mcp'];
const BUILD_PAGES = ['/docs/languages', '/docs/guides/simulate-and-debug', '/docs/guides/scenario-tests', '/docs/guides/port-to-a-board'];

function Sheet({ id, texts, pages, children }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{texts.title}</h2>
      <ul className={styles.rows}>
        {texts.rows.map((row, index) => (
          <li key={row.title}>
            <Link to={pages[index]}>{row.title}</Link>
            <span>{row.text}</span>
          </li>
        ))}
      </ul>
      {children}
    </section>
  );
}

export default function Inside() {
  const { inside, close, download, learn } = useTexts();
  const { releaseTag } = useDocusaurusContext().siteConfig.customFields;
  // PUB-005: major.minor of the release tag, as docusaurus.config.js computes the label of the docs
  const named = (text) => text.replace('{version}', releaseTag.replace(/^v/, '').split('.').slice(0, 2).join('.'));
  return (
    <>
      <div className={styles.sheets}>
        <Sheet id="news" texts={{ ...inside.news, title: named(inside.news.title) }} pages={NEWS_PAGES}>
          <p className={styles.more}>
            <Link to={NEWS}>{named(inside.news.link)}</Link>
          </p>
        </Sheet>
        <Sheet id="build" texts={inside.build} pages={BUILD_PAGES} />
      </div>
      <section className={styles.close} aria-labelledby="close">
        <div>
          <h2 id="close">{close.title}</h2>
          <p>{close.text}</p>
        </div>
        <div>
          <p className={styles.actions}>
            <Link className="button button--primary" to={DOWNLOAD}>
              {download}
            </Link>
            <Link className="button button--secondary" to={LESSON}>
              {learn}
            </Link>
          </p>
          <p className={styles.links}>
            <a href={REPOSITORY}>{close.links.source}</a>
            <Link to="/docs/contributing">{close.links.contributing}</Link>
            <a href={`${REPOSITORY}/discussions`}>{close.links.discussions}</a>
          </p>
        </div>
      </section>
    </>
  );
}
