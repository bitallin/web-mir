/**
 * Pure transforms over ComfyUI API-format graphs.
 *
 * The graph files under `workflows/` are the exact graphs verified against the
 * deployed instance; this module only swaps the values that change per shot so
 * the committed JSON stays the single source of truth for the topology.
 */

export interface ComfyNode {
  class_type: string;
  inputs: Record<string, unknown>;
  _meta?: { title: string };
}

export type ComfyGraph = Record<string, ComfyNode>;

export interface Shot {
  prompt: string;
  negativePrompt?: string;
  seed: number;
  /** SaveImage prefix; ComfyUI appends its own counter, so it is not the file name. */
  prefix: string;
  /** Input name returned by the upload endpoint; only for reference-driven graphs. */
  referenceName?: string;
  /** Output size; omit to follow the encoder's square `resolution`. */
  width?: number;
  height?: number;
}

function findNode(graph: ComfyGraph, classType: string): [string, ComfyNode] {
  const entry = Object.entries(graph).find(([, node]) => node.class_type === classType);
  if (entry === undefined) {
    throw new Error(`workflow has no ${classType} node`);
  }
  return entry;
}

export function prepareShot(graph: ComfyGraph, shot: Shot): ComfyGraph {
  const next = structuredClone(graph);

  const [, encoder] = findNode(next, 'TextEncodeQwenImage21');
  encoder.inputs.prompt = shot.prompt;
  encoder.inputs.negative_prompt = shot.negativePrompt ?? '';

  const [, noise] = findNode(next, 'RandomNoise');
  noise.inputs.noise_seed = shot.seed;

  const [, save] = findNode(next, 'SaveImage');
  save.inputs.filename_prefix = shot.prefix;

  if (shot.referenceName !== undefined) {
    const [loadId, load] = findNode(next, 'LoadImage');
    load.inputs.image = shot.referenceName;
    // Reference images reach Qwen 2.1 through a V3 autogrow input. Its API
    // contract is a dotted key (`images.image_1`); nesting under `images` is
    // accepted by /prompt but the node then runs with no reference at all.
    encoder.inputs['images.image_1'] = [loadId, 0];
  }

  if (shot.width !== undefined && shot.height !== undefined) {
    // The encoder's latent is square (its `resolution`). Sprites need a
    // portrait frame, so swap in an explicit empty latent.
    const [, sampler] = findNode(next, 'SamplerCustomAdvanced');
    next['90'] = {
      class_type: 'EmptySD3LatentImage',
      inputs: { width: shot.width, height: shot.height, batch_size: 1 },
      _meta: { title: 'Output size' },
    };
    sampler.inputs.latent_image = ['90', 0];
  }

  return next;
}

/** Models named by a graph, for provenance sidecars. */
export function graphModels(graph: ComfyGraph): Record<string, string> {
  const models: Record<string, string> = {};
  for (const node of Object.values(graph)) {
    if (node.class_type === 'UNETLoader') {
      models.diffusion = String(node.inputs.unet_name);
    }
    if (node.class_type === 'CLIPLoader') {
      models.textEncoder = String(node.inputs.clip_name);
    }
    if (node.class_type === 'VAELoader') {
      models.vae = String(node.inputs.vae_name);
    }
  }
  return models;
}
