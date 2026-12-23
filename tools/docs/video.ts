// The video of the run of the first screen of the site: ffmpeg makes it from the frames that capture-landing-run.ts took, and
// ffprobe says what came out, before the page may use it. Both are asked only by the capture (`--landing`), on the computer of the
// person who takes the captures: neither the site, the application nor the checks of the pages need them.
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';

import { FPS, type RunJson, type Size, type Theme, type Video, VIDEOS } from './landing-run';

/**
 * VP9 in WebM is what a browser gets first; H.264 in MP4 is for one that does not play it. BT.709 is said in the file, so that the
 * video has the colours of the still it covers. Nothing but the pictures goes into the file, so the same frames give the same bytes.
 */
const CODECS: Record<Video, { name: string; encoder: string; options: string[] }> = {
  webm: {
    name: 'vp9',
    encoder: 'libvpx-vp9',
    options: ['-crf', '32', '-b:v', '0', '-deadline', 'good', '-cpu-used', '1', '-row-mt', '1'],
  },
  mp4: {
    name: 'h264',
    encoder: 'libx264',
    options: ['-preset', 'veryslow', '-refs', '4', '-crf', '23', '-profile:v', 'high', '-level:v', '4.2', '-movflags', '+faststart'],
  },
};
/**
 * A key frame every half second: the page goes to any moment of the run while a person drags the chart, and a browser decodes 25 frames
 * at most to show it. One every fifth of a second makes the video heavier than its limit.
 */
const KEY_FRAMES = 25;

/** The highest H.264 level the page announces (`TYPES` of docs/src/components/PlantVideo): enough for this size at 50 frames a second. */
const H264_LEVEL = 42;

/** The most a video may weigh, in bytes: what the 24 pictures it took the place of weighed (owner, 2026-12-23). */
export const VIDEO_LIMIT: Record<Theme, number> = { light: 1_300_000, dark: 950_000 };

export function videoArguments(video: Video, frames: string, out: string): string[] {
  const { encoder, options } = CODECS[video];
  return [
    ...['-hide_banner', '-loglevel', 'error', '-y', '-framerate', String(FPS), '-i', frames],
    ...['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', encoder, ...options, '-g', String(KEY_FRAMES)],
    ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'],
    ...['-an', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact', out],
  ];
}

export interface VideoFacts {
  codec: string;
  size: Size;
  /** Frames a second, as the fraction ffprobe writes. */
  rate: string;
  level: number;
  frames: number;
  bytes: number;
}

/** Why the page cannot use a video with this run.json: the page takes the time of the run from the time of the video. */
export function videoProblems(video: Video, theme: Theme, facts: VideoFacts, { frames, fps, end, size }: RunJson): string[] {
  const last = ((frames - 1) * 1000) / fps;
  const refused: [boolean, string][] = [
    [facts.codec !== CODECS[video].name, `is ${facts.codec}, not ${CODECS[video].name}`],
    [video === 'mp4' && facts.level > H264_LEVEL, `is H.264 level ${facts.level}, above ${H264_LEVEL}`],
    [facts.size.join() !== size.plant.join(), `is ${facts.size.join('x')}, not ${size.plant.join('x')}`],
    [facts.rate !== `${fps}/1`, `shows ${facts.rate} frames a second, not ${fps}`],
    [facts.frames !== frames, `has ${facts.frames} frames, not ${frames}`],
    [last !== end, `ends at ${last} ms and the run at ${end} ms`],
    [facts.bytes > VIDEO_LIMIT[theme], `weighs ${facts.bytes} bytes, more than ${VIDEO_LIMIT[theme]}`],
  ];
  return refused.filter(([wrong]) => wrong).map(([, problem]) => problem);
}

const run = (tool: string, args: string[]) => execFileSync(tool, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** Fails before the run is driven, which takes minutes, when this computer cannot make the video of it. */
export function requireEncoders(): void {
  let known = '';
  try {
    known = run('ffmpeg', ['-hide_banner', '-encoders']);
    run('ffprobe', ['-version']);
  } catch {
    throw new Error('the run is recorded as a video: install ffmpeg, with ffprobe, on the computer that takes the captures');
  }
  const missing = VIDEOS.map((video) => CODECS[video].encoder).filter((encoder) => !known.includes(` ${encoder} `));
  if (missing.length > 0) throw new Error(`the ffmpeg of this computer has no ${missing.join(' and no ')}`);
}

/** Makes a video of the frames `<folder>/000.png` and on, and returns what is in the file. */
export function encode(video: Video, folder: string, out: string): VideoFacts {
  run('ffmpeg', videoArguments(video, `${folder}/%03d.png`, out));
  const shown = 'stream=codec_name,level,width,height,r_frame_rate,nb_read_frames';
  const { streams } = JSON.parse(run('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', shown, '-of', 'json', out])) as {
    streams: { codec_name: string; level: number; width: number; height: number; r_frame_rate: string; nb_read_frames: string }[];
  };
  const [stream, ...others] = streams;
  if (!stream || others.length > 0) throw new Error(`${out} has ${streams.length} streams, not one of pictures`);
  return {
    codec: stream.codec_name,
    size: [stream.width, stream.height],
    rate: stream.r_frame_rate,
    level: stream.level,
    frames: Number(stream.nb_read_frames),
    bytes: statSync(out).size,
  };
}
