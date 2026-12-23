// The recorded run: the rungs, the video of the simulated plant and the chart of its signals. The video is the clock: the program, the
// text and the chart show what the simulation held at the time of its picture. It plays once by itself (usePlantVideo.js). Then it
// stops, and invites the visitor to write a program of their own. A button plays it again or stops it, and the chart is a slider that
// takes the video to any moment.
import Link from '@docusaurus/Link';
import { useEffect, useRef, useState } from 'react';
import { useTexts } from '../../texts';
import PlantVideo from '../PlantVideo';
import { usePlantVideo } from '../PlantVideo/usePlantVideo';
import { Capture } from './captures';
import { DOWNLOAD } from './links';
import { changeAt, isHigh, momentAt, PROGRAM_OF, READ_MS, RUNG_OF, SIGNALS } from './recordedRun';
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

/** How far an arrow key takes the chart, in ms; dragging it goes from one picture of the video to the next. */
const KEY_MS = 200;
const KEYS = { ArrowLeft: -KEY_MS, ArrowDown: -KEY_MS, ArrowRight: KEY_MS, ArrowUp: KEY_MS };

/** The moment whose text is on the page: the one of the run, except that while it plays a text stays until it can be read. */
function useRead(moment, playing) {
  const [read, setRead] = useState(moment);
  const since = useRef(0);
  useEffect(() => {
    if (playing) since.current = performance.now();
  }, [playing]);
  useEffect(() => {
    if (read === moment) return undefined;
    const show = () => {
      since.current = performance.now();
      setRead(moment);
    };
    if (!playing) return show();
    const timer = setTimeout(show, READ_MS - (performance.now() - since.current));
    return () => clearTimeout(timer);
  }, [read, moment, playing]);
  return read;
}

export default function Run({ run }) {
  const { run: texts } = useTexts();
  // the last change of a signal: all that is drawn again while the run plays, but for the cursor, which moves with every picture
  const [change, setChange] = useState(0);
  const slider = useRef(null);
  const show = (at) => {
    figure.current.style.setProperty('--at', at / run.end);
    if (slider.current) slider.current.value = at;
    setChange(changeAt(run, at));
  };
  const { figure, playing, failed, used, play, stop, seek, video } = usePlantVideo(run, show);
  const goTo = (at) => {
    seek(at);
    show(at);
  };
  const start = () => {
    show(0);
    play();
  };
  // the pictures of the program come with the video and are kept, so that none of them is late when its signal changes
  const kept = useRef(undefined);
  useEffect(() => {
    if (video.wanted) kept.current = run.program.map((sources) => Object.assign(new Image(), { src: sources[video.look] }));
  }, [video.wanted, video.look]);
  // a video that breaks while it plays leaves the still, which is the first moment
  useEffect(() => {
    if (failed) show(0);
  }, [failed]);

  const moment = momentAt(run, change);
  const read = useRead(moment, playing);
  const [programWidth, programHeight] = run.size.program;
  const place = { '--rung': RUNG_OF[read], '--ratio': programWidth / programHeight };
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
          <PlantVideo run={run} alt={texts.plantAlt} video={video} />
        </div>
      </div>
      <figcaption className={styles.say}>
        {/* without its video the run is the still of its first moment: there is nothing to press */}
        {!failed && (
          <button type="button" className={`button ${styles.press}`} onClick={playing ? stop : start}>
            <span className={playing ? styles.square : styles.cap} aria-hidden="true" />
            {playing ? texts.stop : read === 'stopped' ? texts.again : texts.play}
          </button>
        )}
        <p aria-live={used ? 'polite' : 'off'}>
          {texts.moments[read]}
          {read === 'stopped' && (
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
            <span className={isHigh(run, name, change) ? styles.on : styles.off}>{isHigh(run, name, change) ? 'TRUE' : 'FALSE'}</span>
            <Wave stretches={run.signals[name]} end={run.end} />
          </div>
        ))}
        {!failed && (
          <input
            ref={slider}
            type="range"
            className={styles.slider}
            min="0"
            max={run.end}
            step={1000 / run.fps}
            defaultValue="0"
            aria-label={texts.slider}
            aria-valuetext={texts.moments[moment]}
            onChange={(event) => goTo(Number(event.target.value))}
            onKeyDown={(event) => {
              const way = KEYS[event.key];
              if (!way) return;
              event.preventDefault();
              goTo(Math.min(run.end, Math.max(0, Number(event.target.value) + way)));
            }}
          />
        )}
        <span className={styles.cursor} aria-hidden="true" />
      </div>
    </figure>
  );
}
