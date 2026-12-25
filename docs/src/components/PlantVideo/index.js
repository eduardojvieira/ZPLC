// The simulated plant: a still picture, and over it the video of the recorded run once it is wanted (usePlantVideo.js). The still has
// the words for a person who does not see it; the video repeats it and has no sound, so it is left out for a screen reader.
import { AskFirst, Capture } from '../LandingPage/captures';

/** What a browser is offered, in this order: the codecs of tools/docs/video.ts, said so that it fetches only one it can play. */
const TYPES = ['video/webm; codecs="vp9"', 'video/mp4; codecs="avc1.64002a"'];

export default function PlantVideo({ run, alt, video, first = false }) {
  const { element, look, wanted, onFail, ...events } = video;
  const [width, height] = run.size.plant;
  // React gives the video the errors of its sources too: only that of the last one says that the browser plays none
  const fails = ({ target, currentTarget: player }) => (target === player || target === player.lastElementChild) && onFail();
  return (
    <>
      {first && <AskFirst sources={run.still} />}
      <Capture sources={run.still} alt={alt} width={width} height={height} first={first} />
      {wanted && (
        <video
          key={look}
          ref={element}
          muted
          playsInline
          disablePictureInPicture
          preload="auto"
          aria-hidden="true"
          onError={fails}
          {...events}
        >
          {run.videos.map((sources, index) => (
            <source key={TYPES[index]} src={sources[look]} type={TYPES[index]} />
          ))}
        </video>
      )}
    </>
  );
}
