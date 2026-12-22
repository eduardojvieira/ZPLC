// The recorded run: the rungs, the simulated plant and the chart of its signals move together. It plays once by itself, when it is in
// view and its pictures are there, unless the visitor asked for less motion or to save data. Then it stops, and invites them to write a
// program of their own. A button plays it again or stops it, and the chart is a slider that goes to any moment.
import Link from '@docusaurus/Link';
import { useEffect, useRef, useState } from 'react';
import { useTexts } from '../../texts';
import { Capture } from './captures';
import { DOWNLOAD } from './links';
import { holdOf, isHigh, momentAt, PROGRAM_OF, RUNG_OF, SIGNALS } from './recordedRun';
import styles from './Run.module.css';

/** The trace of a signal: low at 22, high at 6, over the time of the run. */
function Wave({ stretches, end }) {
  const path = stretches.map(([from, to]) => `H${from} V6 H${Math.min(to, end)} V22`).join(' ');
  return (
    <svg className={styles.wave} viewBox={`0 0 ${end} 28`} preserveAspectRatio="none" aria-hidden="true">
      {stretches.map(([from, to]) => (
        <rect key={from} x={from} y="6" width={Math.min(to, end) - from} height="16" className={styles.high} />
      ))}
      <path d={`M0 22 ${path} H${end}`} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Fetches and decodes every picture of the look the page has, and keeps them, so that no picture of the run flickers. */
function fetchPictures(run, kept) {
  const look = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  if (kept.current?.look !== look) {
    const images = [...run.plant, ...run.program].map((sources) => Object.assign(new Image(), { src: sources[look] }));
    kept.current = { look, images, ready: Promise.all(images.map((image) => image.decode())) };
  }
  return kept.current.ready;
}

const wantsStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData === true;

export default function Run({ run }) {
  const { run: texts } = useTexts();
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  // true from the first time the visitor uses the run: only then does it play by their word, and speak to a screen reader
  const [asked, setAsked] = useState(false);
  const figure = useRef(null);
  const pictures = useRef(null);
  const last = run.frames.length - 1;

  useEffect(() => {
    if (!playing) return undefined;
    const timer = setTimeout(() => (frame < last ? setFrame(frame + 1) : setPlaying(false)), holdOf(run, frame));
    return () => clearTimeout(timer);
  }, [playing, frame, last, run]);

  // the one run that starts by itself: once for each visit of the page, and never after the visitor has touched it
  useEffect(() => {
    if (asked || wantsStill()) return undefined;
    let left = false;
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        watcher.disconnect();
        fetchPictures(run, pictures).then(
          () => !left && setPlaying(true),
          () => {}, // a picture that does not arrive leaves the page as it is
        );
      },
      { threshold: 0.5 },
    );
    const watch = () => watcher.observe(figure.current);
    if (document.readyState === 'complete') watch();
    else addEventListener('load', watch, { once: true });
    return () => {
      left = true;
      watcher.disconnect();
      removeEventListener('load', watch);
    };
    // `run` is the same data at every render of the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  const press = () => {
    setAsked(true);
    fetchPictures(run, pictures).catch(() => {});
    if (!playing) setFrame(0);
    setPlaying(!playing);
  };

  const at = run.frames[frame];
  const moment = momentAt(run, at);
  const [programWidth, programHeight] = run.size?.program ?? [];
  const [plantWidth, plantHeight] = run.size?.plant ?? [];
  const place = { '--at': at / run.end, '--rung': RUNG_OF[moment], '--ratio': programWidth / programHeight || 1 };
  return (
    <figure className={styles.run} aria-label={texts.label} ref={figure} style={place}>
      <div className={styles.program}>
        <p className={styles.tag}>{texts.program}</p>
        <div className={styles.rungs}>
          <Capture
            sources={run.program[PROGRAM_OF[moment]]}
            alt={texts.programAlt}
            width={programWidth}
            height={programHeight}
            className={styles.rungsPicture}
            eager
          />
        </div>
      </div>
      <div className={styles.plant}>
        <p className={styles.tag}>
          <b>{texts.plant}</b> <span>{texts.note}</span>
        </p>
        <div className={styles.view}>
          <Capture
            sources={run.plant[frame]}
            alt={texts.plantAlt}
            width={plantWidth}
            height={plantHeight}
            className={styles.plantPicture}
            eager
          />
        </div>
      </div>
      <figcaption className={styles.say}>
        <button type="button" className={`button ${styles.press}`} onClick={press}>
          <span className={playing ? styles.square : styles.cap} aria-hidden="true" />
          {playing ? texts.stop : frame === last ? texts.again : texts.play}
        </button>
        <p aria-live={asked ? 'polite' : 'off'}>
          {texts.moments[moment]}
          {frame === last && (
            <span className={styles.invite}>
              {' '}
              {texts.invite} <Link to={DOWNLOAD}>{texts.inviteLink}</Link>
            </span>
          )}
        </p>
      </figcaption>
      <div className={styles.chart}>
        {SIGNALS.map((name) => (
          <div key={name} className={styles.signal}>
            <span className={styles.name}>
              <code>{name}</code> <span>{texts.signals[name]}</span>
            </span>
            <span className={isHigh(run, name, at) ? styles.on : styles.off}>{isHigh(run, name, at) ? 'TRUE' : 'FALSE'}</span>
            <Wave stretches={run.signals[name]} end={run.end} />
          </div>
        ))}
        <input
          type="range"
          className={styles.slider}
          min="0"
          max={last}
          value={frame}
          aria-label={texts.slider}
          aria-valuetext={texts.moments[moment]}
          onChange={(event) => {
            setAsked(true);
            setPlaying(false);
            fetchPictures(run, pictures).catch(() => {});
            setFrame(Number(event.target.value));
          }}
        />
        <span className={styles.cursor} aria-hidden="true" />
      </div>
    </figure>
  );
}
