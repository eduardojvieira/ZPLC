// How the video of the simulated plant plays, on the landing page and in the documentation: once by itself, when it is in view and the
// page has loaded, unless the visitor asked for less motion or to save data, and never after they have used it. The video is fetched
// only then; until it is there, and when it does not load or the browser refuses to play it, the still picture below it stays.
import { useEffect, useRef, useState } from 'react';

const wantsStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData === true;

const lookNow = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

/** The look of the page, `light` or `dark`, as the attribute that the theme writes says it. */
function useLook() {
  const [look, setLook] = useState('light');
  useEffect(() => {
    const read = () => setLook(lookNow());
    read();
    const watcher = new MutationObserver(read);
    watcher.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    return () => watcher.disconnect();
  }, []);
  return look;
}

/**
 * `run` is the record of the run (run.json), and `onTime` hears the time of the simulation, in ms, for every picture while it plays.
 * `figure` goes on the element to be in view, and `video` on <PlantVideo>.
 */
export function usePlantVideo(run, onTime) {
  const figure = useRef(null);
  const element = useRef(null);
  const look = useLook();
  const [wanted, setWanted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  // used by the visitor: from then on nothing starts by itself
  const [used, setUsed] = useState(false);
  // where the video is to be, and whether it is to play there: kept for a video that is not here yet, such as that of the other look
  const place = useRef({ at: 0, play: false });
  // the time last asked of the video: some browsers answer with that of the frame, so what it says cannot tell if it is there
  const asked = useRef(undefined);
  const hear = useRef(onTime);
  hear.current = onTime;

  // the middle of the frame, so that rounding never shows the one before it
  const seconds = (at) => (at + 500 / run.fps) / 1000;
  const move = (at) => {
    asked.current = at;
    element.current.currentTime = seconds(at);
  };
  const put = () => {
    const video = element.current;
    // the video goes to one moment after another while the chart is dragged: `seeked` asks for the last one
    if (video.seeking) return;
    if (place.current.play)
      video.play().catch(() => {}); // refused by the browser, or left for another moment
    else if (asked.current !== place.current.at) move(place.current.at);
  };
  const go = (at, play) => {
    place.current = { at, play };
    const video = element.current;
    if (!video || video.readyState < HTMLMediaElement.HAVE_METADATA) {
      setWanted(true);
      return;
    }
    if (play) move(at);
    else video.pause();
    put();
  };

  useEffect(() => {
    if (used || !run || wantsStill()) return undefined;
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        watcher.disconnect();
        go(0, true);
      },
      { threshold: 0.5 },
    );
    const watch = () => watcher.observe(figure.current);
    if (document.readyState === 'complete') watch();
    else addEventListener('load', watch, { once: true });
    return () => {
      watcher.disconnect();
      removeEventListener('load', watch);
    };
    // the run is the same data at every render of the page
  }, [used]);

  useEffect(() => {
    if (!playing) return undefined;
    let next;
    const tell = () => {
      const video = element.current;
      // not the video of the other look, which has just come in and is still to be taken to its place
      if (video && !video.paused) {
        place.current.at = Math.min(run.end, video.currentTime * 1000);
        asked.current = undefined;
        hear.current?.(place.current.at);
      }
      next = requestAnimationFrame(tell);
    };
    next = requestAnimationFrame(tell);
    return () => cancelAnimationFrame(next);
  }, [playing]);

  const stopped = () => {
    place.current.play = false;
    setPlaying(false);
  };
  return {
    figure,
    playing,
    failed,
    used,
    /** From the first moment, by the word of the visitor. */
    play: () => {
      setUsed(true);
      go(0, true);
    },
    stop: () => {
      setUsed(true);
      element.current?.pause();
    },
    /** To a moment, in ms, and still there. */
    seek: (at) => {
      setUsed(true);
      go(at, false);
    },
    video: {
      element,
      look,
      wanted: wanted && !failed,
      onLoadedMetadata: () => {
        const { at } = place.current;
        if (at > 0) move(at);
        else {
          asked.current = at; // a video starts at its first frame
          put();
        }
      },
      onSeeked: put,
      onPlaying: () => setPlaying(true),
      // the video of the look that was left stops too, and says nothing of this one
      onPause: (event) => event.target === element.current && stopped(),
      onEnded: () => {
        hear.current?.(run.end);
        stopped();
      },
      onFail: () => {
        stopped();
        setFailed(true);
      },
    },
  };
}
