/**
 * Concept stage of the AI art pipeline: renders concept images through the
 * deployed ComfyUI and records their provenance.
 *
 * Concepts are reference art, not runtime assets — nothing under
 * `content/assets/concepts/` is consumed by the game. Formal sprites still come
 * from the Blender studio and the deterministic build (ADR-071).
 *
 * Usage:
 *   COMFYUI_URL=http://10.30.0.23:8783 pnpm art:concepts [--only <id>] [--force]
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ComfyClient } from './comfy/client';
import { graphModels, prepareShot, type ComfyGraph } from './comfy/graph';

const HERE = dirname(fileURLToPath(import.meta.url));
const CONCEPT_DIR = join(HERE, 'concepts');
const SPEC_FILE = join(HERE, 'concepts.json');
const MANIFEST = join(CONCEPT_DIR, 'manifest.json');
const WORKFLOW_DIR = join(HERE, 'comfy', 'workflows');

interface ConceptSpec {
  id: string;
  workflow: 't2i' | 'ref';
  prompt: string;
  seed: number;
  /** Concept id whose PNG is uploaded as the reference image. */
  reference?: string;
  /** Portrait/tall frames for sprite references; omit for the square default. */
  width?: number;
  height?: number;
  /** What this concept is for, in one line. */
  use: string;
}

interface SpecFile {
  concepts: ConceptSpec[];
}

interface ManifestEntry {
  id: string;
  file: string;
  workflow: string;
  prompt: string;
  seed: number;
  reference?: string;
  use: string;
  models: Record<string, string>;
  workflowSha256: string;
  promptId: string;
  durationMs: number;
  generatedAt: string;
  imageSha256: string;
  hasAlpha: boolean;
  bytes: number;
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function parseArgs(args: string[]): { only: string | undefined; force: boolean } {
  const onlyIndex = args.indexOf('--only');
  return {
    only: onlyIndex === -1 ? undefined : args[onlyIndex + 1],
    force: args.includes('--force'),
  };
}

function loadManifest(): ManifestEntry[] {
  if (!existsSync(MANIFEST)) {
    return [];
  }
  return JSON.parse(readFileSync(MANIFEST, 'utf8')) as ManifestEntry[];
}

async function main(args: string[]): Promise<void> {
  const baseUrl = process.env.COMFYUI_URL;
  if (baseUrl === undefined || baseUrl === '') {
    throw new Error('COMFYUI_URL is required, e.g. http://10.30.0.23:8783');
  }
  const { only, force } = parseArgs(args);
  const specs = (JSON.parse(readFileSync(SPEC_FILE, 'utf8')) as SpecFile).concepts;

  mkdirSync(CONCEPT_DIR, { recursive: true });
  const client = new ComfyClient(baseUrl);
  const health = await client.health();
  process.stdout.write(`ComfyUI ${health.comfyuiVersion} on ${health.version}\n`);

  const manifest = new Map(loadManifest().map((entry) => [entry.id, entry]));

  for (const spec of specs) {
    if (only !== undefined && spec.id !== only) {
      continue;
    }
    const target = join(CONCEPT_DIR, `${spec.id}.png`);
    if (existsSync(target) && !force) {
      process.stdout.write(`${spec.id}: exists, skipped\n`);
      continue;
    }

    const workflowFile = join(WORKFLOW_DIR, `qwen21-turbo-${spec.workflow}.json`);
    const workflowBytes = readFileSync(workflowFile);
    const graph = JSON.parse(workflowBytes.toString('utf8')) as ComfyGraph;

    let referenceName: string | undefined;
    if (spec.workflow === 'ref') {
      if (spec.reference === undefined) {
        throw new Error(`${spec.id}: ref workflow needs a reference concept id`);
      }
      const referencePath = join(CONCEPT_DIR, `${spec.reference}.png`);
      referenceName = await client.upload(referencePath, readFileSync(referencePath));
    }

    const prepared = prepareShot(graph, {
      prompt: spec.prompt,
      seed: spec.seed,
      prefix: `web-legend-${spec.id}`,
      ...(referenceName === undefined ? {} : { referenceName }),
      ...(spec.width === undefined || spec.height === undefined
        ? {}
        : { width: spec.width, height: spec.height }),
    });

    const outcome = await client.run(prepared);
    const image = outcome.images[0];
    if (image === undefined) {
      throw new Error(`${spec.id}: ComfyUI reported no image`);
    }
    const bytes = await client.download(image);
    writeFileSync(target, bytes);

    manifest.set(spec.id, {
      id: spec.id,
      file: `content/assets/concepts/${spec.id}.png`,
      workflow: spec.workflow,
      prompt: spec.prompt,
      seed: spec.seed,
      ...(spec.reference === undefined ? {} : { reference: spec.reference }),
      use: spec.use,
      models: graphModels(prepared),
      workflowSha256: sha256(workflowBytes),
      promptId: outcome.promptId,
      durationMs: outcome.durationMs,
      generatedAt: new Date().toISOString(),
      imageSha256: sha256(bytes),
      // PNG IHDR colour type 6 means an alpha channel survived the decode.
      hasAlpha: bytes[25] === 6,
      bytes: bytes.length,
    });
    process.stdout.write(
      `${spec.id}: ${(outcome.durationMs / 1000).toFixed(1)}s, ${String(bytes.length)} bytes\n`,
    );
  }

  const sorted = [...manifest.values()].sort((left, right) => left.id.localeCompare(right.id));
  writeFileSync(MANIFEST, `${JSON.stringify(sorted, null, 2)}\n`);
  process.stdout.write(`manifest: ${String(sorted.length)} concepts\n`);
}

await main(process.argv.slice(2));
