import { useRef, useState } from 'react';
import Link from '@docusaurus/Link';
import styles from './LandingPage.module.css';
import { keepStandard, useLandingPageContent, withCode } from './content';
import { nextTab } from './tabs';

function Panel({ item, selected }) {
  return (
    <div
      role="tabpanel"
      id={`language-panel-${item.id}`}
      aria-labelledby={`language-tab-${item.id}`}
      hidden={!selected}
      className={styles.panel}
    >
      <figure className={styles.panelFigure}>
        {/* The editor captures showed the shell of 2.0, so they are out until the capture run retakes them from 2.1. */}
        {/* capture-pending: editors/st-en.png (PUB-003) */}
        {/* capture-pending: editors/st-en-dark.png (PUB-003) */}
        {/* capture-pending: editors/st-es.png (PUB-003) */}
        {/* capture-pending: editors/st-es-dark.png (PUB-003) */}
        {/* capture-pending: editors/il-en.png (PUB-003) */}
        {/* capture-pending: editors/il-en-dark.png (PUB-003) */}
        {/* capture-pending: editors/il-es.png (PUB-003) */}
        {/* capture-pending: editors/il-es-dark.png (PUB-003) */}
        {/* capture-pending: editors/ld-en.png (PUB-003) */}
        {/* capture-pending: editors/ld-en-dark.png (PUB-003) */}
        {/* capture-pending: editors/ld-es.png (PUB-003) */}
        {/* capture-pending: editors/ld-es-dark.png (PUB-003) */}
        {/* capture-pending: editors/fbd-en.png (PUB-003) */}
        {/* capture-pending: editors/fbd-en-dark.png (PUB-003) */}
        {/* capture-pending: editors/fbd-es.png (PUB-003) */}
        {/* capture-pending: editors/fbd-es-dark.png (PUB-003) */}
        {/* capture-pending: editors/sfc-en.png (PUB-003) */}
        {/* capture-pending: editors/sfc-en-dark.png (PUB-003) */}
        {/* capture-pending: editors/sfc-es.png (PUB-003) */}
        {/* capture-pending: editors/sfc-es-dark.png (PUB-003) */}
        <figcaption className={styles.panelCaption}>
          <p>{item.text}</p>
          <Link to={item.to}>{item.reference}</Link>
        </figcaption>
      </figure>
    </div>
  );
}

// The five languages: a tab per language with what its editor does (the editor captures are pending), then what every editor
// offers.
export default function Languages() {
  const { languages } = useLandingPageContent();
  const [active, setActive] = useState(0);
  const tabs = useRef([]);
  const items = languages.items;

  const onKeyDown = (event) => {
    const next = nextTab(event.key, active, items.length);
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  };

  return (
    <section className={styles.section} aria-labelledby="languages-title">
      <div className={styles.wrap}>
        <h2 id="languages-title" className={styles.sectionTitle}>
          {keepStandard(languages.title)}
        </h2>
        <p className={styles.sectionLead}>{withCode(languages.lead)}</p>

        <div className={styles.languageLayout}>
          <div role="tablist" aria-label={languages.tabsLabel} className={styles.tablist} onKeyDown={onKeyDown}>
            {items.map((item, index) => (
              <button
                key={item.id}
                ref={(element) => {
                  tabs.current[index] = element;
                }}
                type="button"
                role="tab"
                id={`language-tab-${item.id}`}
                aria-controls={`language-panel-${item.id}`}
                aria-selected={index === active}
                tabIndex={index === active ? 0 : -1}
                className={styles.tab}
                onClick={() => setActive(index)}
              >
                <span className={styles.tabCode}>{item.code}</span>
                <span className={styles.tabName}>{item.name}</span>
              </button>
            ))}
          </div>
          {items.map((item, index) => (
            <Panel key={item.id} item={item} selected={index === active} />
          ))}
        </div>

        <dl className={styles.editorFeatures}>
          {languages.features.map((feature) => (
            <div key={feature.title}>
              <dt>{feature.title}</dt>
              <dd>{feature.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
