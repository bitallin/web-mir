/** Props atlas on a grass field, 1x and 3x, for art review. */
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { Raster, encodePng } from '../../content/assets/raster';
import { paintPropsAtlas, PROP_HEIGHT, PROP_WIDTH, PROP_COLUMNS } from '../../content/assets/paintProps';

const ROOT = resolve(import.meta.dirname, '..', '..');
const OUT = join(ROOT, 'docs', 'phase-reports', 'alpha-05', 'world-rework');

const atlas = paintPropsAtlas();

function onGrass(source: Raster, zoom: number): Raster {
  const out = new Raster(source.width * zoom, source.height * zoom);
  for (let y = 0; y < out.height; y += 1) {
    for (let x = 0; x < out.width; x += 1) {
      const sx = Math.floor(x / zoom);
      const sy = Math.floor(y / zoom);
      const i = (sy * source.width + sx) * 4;
      const a = (source.data[i + 3] ?? 0) / 255;
      const grass = ((sx + sy) % 2 === 0 ? 0x466135 : 0x415b31);
      const j = (y * out.width + x) * 4;
      out.data[j] = Math.round((source.data[i] ?? 0) * a + ((grass >> 16) & 0xff) * (1 - a));
      out.data[j + 1] = Math.round((source.data[i + 1] ?? 0) * a + ((grass >> 8) & 0xff) * (1 - a));
      out.data[j + 2] = Math.round((source.data[i + 2] ?? 0) * a + (grass & 0xff) * (1 - a));
      out.data[j + 3] = 255;
    }
  }
  return out;
}

writeFileSync(join(OUT, 'props-atlas.png'), encodePng(onGrass(atlas, 1)));
writeFileSync(join(OUT, 'props-atlas-3x.png'), encodePng(onGrass(atlas, 3)));
process.stdout.write(`props ${PROP_WIDTH}x${PROP_HEIGHT} x${PROP_COLUMNS} written\n`);
