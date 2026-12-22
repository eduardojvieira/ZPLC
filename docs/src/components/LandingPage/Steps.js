// The way of a first program, drawn as a sequential function chart: the initial step, with its double border, is the download; a
// transition ends every step; after step 3 the chart divides into two branches, and both join again and go back to step 0.
import Link from '@docusaurus/Link';
import useBrokenLinks from '@docusaurus/useBrokenLinks';
import boards from '../../data/boards.json';
import { useTexts } from '../../texts';
import { Capture, useCaptures } from './captures';
import { BOARD, DOWNLOAD, REPORT, SCENES } from './links';
import styles from './Steps.module.css';

function Transition({ children }) {
  return (
    <p className={styles.transition} data-transition="">
      {children}
    </p>
  );
}

/** A jump: the link ends in an arrow, with the place where the chart goes on. */
export function Jump({ to, children }) {
  return (
    <p className={styles.jump}>
      <Link to={to}>{children}</Link>
    </p>
  );
}

/** The steps one under another, the first with the number `from`. The download page shows those that are still to be done. */
export function Path({ steps, label, from = 0 }) {
  return (
    <ol className={styles.path} aria-label={label} start={from}>
      {steps.map(({ title, text, then }, index) => {
        const number = from + index;
        const name = (
          <span className={styles.name}>
            <strong>{title}</strong>
            <span>{text}</span>
          </span>
        );
        const box = (
          <span className={styles.number} aria-hidden="true">
            {number}
          </span>
        );
        return (
          <li key={title} data-step={number}>
            {number === 0 ? (
              <Link className={styles.initial} to={DOWNLOAD}>
                {box}
                {name}
              </Link>
            ) : (
              <div className={styles.step}>
                {box}
                {name}
              </div>
            )}
            {then && <Transition>{then}</Transition>}
          </li>
        );
      })}
    </ol>
  );
}

function Branch({ number, texts, children }) {
  return (
    <li className={styles.branch}>
      <Transition>{texts.when}</Transition>
      <div className={styles.box} data-step={number}>
        <h3>
          <span className={styles.number} aria-hidden="true">
            {number}
          </span>
          <span>{texts.title}</span>
        </h3>
        <p>{texts.text}</p>
        <p className={styles.links}>{children}</p>
      </div>
      <Transition>{texts.then}</Transition>
    </li>
  );
}

export default function Steps() {
  const { steps } = useTexts();
  // the download page links to this section: the check of broken anchors learns of it here
  useBrokenLinks().collectAnchor('steps');
  const picture = useCaptures().find((language, look) => `learn/lesson-checked-${language}${look === 'dark' ? '-dark' : ''}.png`);
  // capture-pending: learn/lesson-checked-en.png (PUB-003)
  // capture-pending: learn/lesson-checked-en-dark.png (PUB-003)
  // capture-pending: learn/lesson-checked-es.png (PUB-003)
  // capture-pending: learn/lesson-checked-es-dark.png (PUB-003)
  return (
    <section className={styles.section} aria-labelledby="steps">
      <div className={picture ? styles.withPicture : styles.withoutPicture}>
        <div className={styles.head}>
          <h2 id="steps">{steps.title}</h2>
          <p>{steps.lead}</p>
        </div>
        <Path steps={steps.path} label={steps.label} />
        {picture && (
          <figure className={styles.window}>
            <Capture sources={picture} alt={steps.pictureAlt} width={1440} height={900} />
            <figcaption>{steps.picture}</figcaption>
          </figure>
        )}
      </div>
      <div className={styles.line} data-line="divergence" />
      <ol className={styles.branches} aria-label={steps.choose} start={4}>
        <Branch number={4} texts={steps.plant}>
          <Link to={SCENES}>{steps.plant.link}</Link>
        </Branch>
        <Branch number={5} texts={steps.board}>
          <Link to={BOARD}>{steps.board.link}</Link>
          <Link to={REPORT}>{steps.board.report}</Link>
        </Branch>
      </ol>
      <div className={styles.line} data-line="convergence" />
      <div className={styles.end}>
        <Jump to={DOWNLOAD}>{steps.back}</Jump>
        <p className={styles.boards}>
          {steps.boards} <strong>{boards.map((board) => board.display_name).join(' · ')}</strong>
        </p>
      </div>
    </section>
  );
}
