/**
 * Research probe: send one image through the Qwen 2.1 reference workflow and
 * save the result. Used to measure whether guide-image repainting can become a
 * production stage; not part of the build.
 *
 * Usage: COMFYUI_URL=http://... pnpm exec tsx scripts/art/probe_repaint.ts in.png out.png "prompt" [seed] [w] [h]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ComfyClient } from '../../content/assets/comfy/client';
import { prepareShot, type ComfyGraph } from '../../content/assets/comfy/graph';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const WORKFLOW = join(
  HERE,
  '..',
  '..',
  'content',
  'assets',
  'comfy',
  'workflows',
  'qwen21-turbo-ref.json',
);

async function main(): Promise<void> {
  const [input, output, prompt, seedArg, wArg, hArg] = process.argv.slice(2);
  const baseUrl = process.env.COMFYUI_URL;
  if (
    baseUrl === undefined ||
    input === undefined ||
    output === undefined ||
    prompt === undefined
  ) {
    throw new Error(
      'usage: COMFYUI_URL=... probe_repaint.ts <in.png> <out.png> <prompt> [seed] [w] [h]',
    );
  }
  const client = new ComfyClient(baseUrl);
  const referenceName = await client.upload(input, readFileSync(input));
  const graph = JSON.parse(readFileSync(WORKFLOW, 'utf8')) as ComfyGraph;
  const prepared = prepareShot(graph, {
    prompt,
    seed: Number(seedArg ?? '7'),
    prefix: 'probe-repaint',
    referenceName,
    width: Number(wArg ?? '640'),
    height: Number(hArg ?? '768'),
  });
  const outcome = await client.run(prepared);
  const image = outcome.images[0];
  if (image === undefined) {
    throw new Error('no image');
  }
  writeFileSync(output, await client.download(image));
  process.stdout.write(`${output} ${(outcome.durationMs / 1000).toFixed(1)}s\n`);
}

await main();
