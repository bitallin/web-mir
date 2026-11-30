/**
 * Minimal PNG reader for the generated-asset build step. It supports the
 * subset Blender writes for sprite renders: 8-bit RGB/RGBA, non-interlaced,
 * filters 0-4. Keeping it dependency-free means the build step is
 * reproducible on a clean checkout with the same Node version.
 */
import { inflateSync } from 'node:zlib';

export type DecodedImage = {
  width: number;
  height: number;
  /** RGBA, 8 bits per channel, row-major. */
  data: Uint8Array;
};

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) {
    return a;
  }
  return pb <= pc ? b : c;
}

export function decodePng(buffer: Buffer): DecodedImage {
  if (!buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    throw new Error('not a PNG');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idat: Buffer[] = [];

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const bitDepth = data[8] ?? 0;
      colorType = data[9] ?? 0;
      if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
        throw new Error(`unsupported PNG (bit depth ${bitDepth}, colour type ${colorType})`);
      }
      if (data[12] !== 0) {
        throw new Error('interlaced PNG is not supported');
      }
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }

  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  const pixels = new Uint8Array(stride * height);
  let source = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[source] ?? 0;
    source += 1;
    const rowStart = y * stride;
    const previousStart = (y - 1) * stride;
    for (let x = 0; x < stride; x += 1) {
      const value = raw[source] ?? 0;
      source += 1;
      const left = x >= channels ? (pixels[rowStart + x - channels] ?? 0) : 0;
      const up = y > 0 ? (pixels[previousStart + x] ?? 0) : 0;
      const upLeft = y > 0 && x >= channels ? (pixels[previousStart + x - channels] ?? 0) : 0;
      let reconstructed = value;
      if (filter === 1) {
        reconstructed = value + left;
      } else if (filter === 2) {
        reconstructed = value + up;
      } else if (filter === 3) {
        reconstructed = value + Math.floor((left + up) / 2);
      } else if (filter === 4) {
        reconstructed = value + paeth(left, up, upLeft);
      }
      pixels[rowStart + x] = reconstructed & 0xff;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let index = 0; index < width * height; index += 1) {
    const from = index * channels;
    const to = index * 4;
    rgba[to] = pixels[from] ?? 0;
    rgba[to + 1] = pixels[from + 1] ?? 0;
    rgba[to + 2] = pixels[from + 2] ?? 0;
    rgba[to + 3] = channels === 4 ? (pixels[from + 3] ?? 0) : 255;
  }
  return { width, height, data: rgba };
}
