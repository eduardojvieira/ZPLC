// An animated WebP from still WebP frames (the plant in motion of the landing page, PUB-003). Chromium writes each frame as a
// still WebP (`Page.captureScreenshot` with `format: 'webp'`); this puts them, unchanged, in the frames of one animation that
// loops, as the container of https://developers.google.com/speed/webp/docs/riff_container describes. No encoder is involved.

/** A RIFF chunk: four-character code, then its payload. */
interface Chunk {
  code: string;
  data: Buffer;
}

function chunksOf(bytes: Buffer): Chunk[] {
  if (bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.toString('latin1', 8, 12) !== 'WEBP') throw new Error('not a WebP file');
  const found: Chunk[] = [];
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = bytes.readUInt32LE(at + 4);
    found.push({ code: bytes.toString('latin1', at, at + 4), data: bytes.subarray(at + 8, at + 8 + size) });
    at += 8 + size + (size % 2);
  }
  return found;
}

function chunk(code: string, data: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.write(code, 0, 'latin1');
  header.writeUInt32LE(data.length, 4);
  return Buffer.concat([header, data, Buffer.alloc(data.length % 2)]);
}

/** The width and height of a still frame and the chunks that hold its image (ALPH, then VP8 or VP8L). */
function frameOf(bytes: Uint8Array): { width: number; height: number; image: Chunk[] } {
  const chunks = chunksOf(Buffer.from(bytes));
  const extended = chunks.find(({ code }) => code === 'VP8X');
  const image = chunks.filter(({ code }) => code === 'ALPH' || code === 'VP8 ' || code === 'VP8L');
  if (extended) return { width: extended.data.readUIntLE(4, 3) + 1, height: extended.data.readUIntLE(7, 3) + 1, image };
  const lossy = image.find(({ code }) => code === 'VP8 ');
  if (lossy) return { width: lossy.data.readUInt16LE(6) & 0x3fff, height: lossy.data.readUInt16LE(8) & 0x3fff, image };
  const lossless = image.find(({ code }) => code === 'VP8L');
  if (!lossless) throw new Error('a WebP frame holds no image');
  const bits = lossless.data.readUInt32LE(1);
  return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, image };
}

/** One animation that loops forever, each frame shown for `duration` milliseconds, on the canvas of the first frame. */
export function animateWebp(frames: Uint8Array[], duration: number): Uint8Array {
  if (frames.length === 0) throw new Error('no frame to animate');
  const parsed = frames.map(frameOf);
  const { width, height } = parsed[0]!;
  if (parsed.some((frame) => frame.width !== width || frame.height !== height)) throw new Error(`every frame must be ${width}x${height}`);
  const canvas = Buffer.alloc(10);
  canvas[0] = 0x02 | (parsed.some(({ image }) => image.some(({ code }) => code === 'ALPH')) ? 0x10 : 0);
  canvas.writeUIntLE(width - 1, 4, 3);
  canvas.writeUIntLE(height - 1, 7, 3);
  const animation = Buffer.alloc(6); // background colour 0, loop count 0 (forever)
  const body = Buffer.concat([
    chunk('VP8X', canvas),
    chunk('ANIM', animation),
    ...parsed.map(({ image }) => {
      const header = Buffer.alloc(16); // x and y 0, then width and height minus one, the duration, and flags 0 (blend, no dispose)
      header.writeUIntLE(width - 1, 6, 3);
      header.writeUIntLE(height - 1, 9, 3);
      header.writeUIntLE(duration, 12, 3);
      return chunk('ANMF', Buffer.concat([header, ...image.map(({ code, data }) => chunk(code, data))]));
    }),
  ]);
  const riff = Buffer.alloc(12);
  riff.write('RIFF', 0, 'latin1');
  riff.writeUInt32LE(body.length + 4, 4);
  riff.write('WEBP', 8, 'latin1');
  return new Uint8Array(Buffer.concat([riff, body]));
}
