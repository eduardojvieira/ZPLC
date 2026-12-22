// The first screen: what ZPLC is, the download, the way to learn, the way to a board, and one recorded run of the product.
import Link from '@docusaurus/Link';
import { useTexts } from '../../texts';
import { Capture, useCaptures } from './captures';
import styles from './Hero.module.css';
import Languages from './Languages';
import { BOARD, DOWNLOAD, LESSON } from './links';
import { PROGRAM_OF, readRun } from './recordedRun';
import Run from './Run';

const STATES = Object.values(PROGRAM_OF);

/** The run with the addresses of its pictures, or undefined while one of them is missing. */
function useRun() {
  const { find, run: record } = useCaptures();
  const run = readRun(record);
  if (!run) return undefined;
  const plant = run.frames.map((_, frame) => find((_language, look) => `landing/run/plant-${look}-${String(frame).padStart(2, '0')}.webp`));
  const program = STATES.map((state) => find((language, look) => `landing/run/program-${look}-${language}-${state}.webp`));
  return [...plant, ...program].every(Boolean) ? { ...run, plant, program } : undefined;
}

export default function Hero() {
  const { home, download, learn, languages } = useTexts();
  const run = useRun();
  const still = useCaptures().find((language) => `landing/plant-belt-to-sensor-${language}.png`);
  return (
    <section className={styles.hero}>
      <Languages label={languages} />
      <header className={styles.head}>
        <div>
          <h1>{home.title}</h1>
          <p className={styles.lead}>
            {/* the name of the standard stays on one line: "61131-3" would break at its hyphen */}
            {home.lead.split(/(IEC 61131-3)/).map((part, index) =>
              index % 2 ? (
                <span key={part} className={styles.standard}>
                  {part}
                </span>
              ) : (
                part
              ),
            )}
          </p>
        </div>
        <div className={styles.ways}>
          <p className={styles.actions}>
            <Link className="button button--primary" to={DOWNLOAD}>
              {download}
            </Link>
            <Link className="button button--secondary" to={LESSON}>
              {learn}
            </Link>
          </p>
          <p className={styles.board}>
            {home.board} <Link to={BOARD}>{home.boardLink}</Link>
          </p>
        </div>
      </header>
      {run && <Run run={run} />}
      {!run && still && <Capture sources={still} alt={home.stillAlt} width={1400} height={624} className={styles.still} eager />}
    </section>
  );
}
