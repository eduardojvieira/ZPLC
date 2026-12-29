// The recorded run of the landing page without its program: the simulated plant in motion, for a page of the documentation. It plays
// once by itself, as there, and a button plays it again or stops it. Until the run is recorded it is nothing.
import { useTexts } from '../../texts';
import { useRun } from '../LandingPage/captures';
import PlantVideo from '../PlantVideo';
import { usePlantVideo } from '../PlantVideo/usePlantVideo';
import styles from './PlantMotion.module.css';

export default function PlantMotion() {
  const { motion, run: texts } = useTexts();
  const run = useRun();
  const { figure, playing, failed, play, stop, video } = usePlantVideo(run);
  if (!run) return null;
  const [width, height] = run.size.plant;
  return (
    <figure ref={figure} className={styles.motion}>
      <div className={styles.view} style={{ aspectRatio: `${width} / ${height}` }}>
        <PlantVideo run={run} alt={texts.plantAlt} video={video} />
      </div>
      <figcaption className={styles.say}>
        <span>{motion.caption}</span>
        {!failed && (
          <button type="button" className="button button--secondary button--sm" onClick={playing ? stop : play}>
            {playing ? texts.stop : motion.play}
          </button>
        )}
      </figcaption>
    </figure>
  );
}
