/**
 * Minimal ComfyUI HTTP client for the concept stage.
 *
 * The deployed ComfyUI is reachable over plain HTTP and exposes /prompt,
 * /history, /view and /upload/image. Talking to it directly keeps the workflow
 * files in this repository, which the ComfyUI MCP cannot reach: its CLI runs
 * on the ComfyUI host and only sees that host's filesystem.
 */
import { basename } from 'node:path';

import type { ComfyGraph } from './graph';

export interface ComfyImage {
  filename: string;
  subfolder: string;
  type: string;
  width?: number;
  height?: number;
}

export interface ComfyOutcome {
  promptId: string;
  images: ComfyImage[];
  durationMs: number;
}

interface HistoryEntry {
  status?: { status_str?: string; messages?: unknown[] };
  outputs?: Record<string, { images?: ComfyImage[] }>;
}

export class ComfyError extends Error {}

export class ComfyClient {
  constructor(
    private readonly baseUrl: string,
    private readonly pollMs = 1000,
    private readonly timeoutMs = 300_000,
  ) {}

  async health(): Promise<{ version: string; comfyuiVersion: string }> {
    const response = await fetch(new URL('/system_stats', this.baseUrl));
    if (!response.ok) {
      throw new ComfyError(`ComfyUI health check failed: ${String(response.status)}`);
    }
    const body = (await response.json()) as {
      system?: { comfyui_version?: string };
      devices?: { name?: string }[];
    };
    const device = body.devices?.[0]?.name ?? 'unknown device';
    return { version: device, comfyuiVersion: body.system?.comfyui_version ?? 'unknown' };
  }

  async upload(filePath: string, bytes: Uint8Array, name = basename(filePath)): Promise<string> {
    const form = new FormData();
    // Copy into an ArrayBuffer-backed view: Blob does not accept a view whose
    // buffer might be a SharedArrayBuffer.
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    form.append('image', new Blob([copy]), name);
    form.append('overwrite', 'true');
    form.append('type', 'input');
    const response = await fetch(new URL('/upload/image', this.baseUrl), {
      method: 'POST',
      body: form,
    });
    if (!response.ok) {
      throw new ComfyError(`upload failed: ${String(response.status)} ${await response.text()}`);
    }
    const body = (await response.json()) as { name: string; subfolder?: string };
    return body.subfolder === undefined || body.subfolder === ''
      ? body.name
      : `${body.subfolder}/${body.name}`;
  }

  async run(graph: ComfyGraph): Promise<ComfyOutcome> {
    const started = Date.now();
    const submitted = await fetch(new URL('/prompt', this.baseUrl), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: graph }),
    });
    const accepted = (await submitted.json()) as {
      prompt_id?: string;
      node_errors?: Record<string, unknown>;
      error?: unknown;
    };
    if (!submitted.ok || accepted.prompt_id === undefined) {
      throw new ComfyError(
        `ComfyUI rejected the workflow: ${JSON.stringify(accepted.node_errors ?? accepted.error)}`,
      );
    }
    const promptId = accepted.prompt_id;

    for (;;) {
      if (Date.now() - started > this.timeoutMs) {
        throw new ComfyError(`ComfyUI run ${promptId} exceeded ${String(this.timeoutMs)}ms`);
      }
      await new Promise((resolve) => setTimeout(resolve, this.pollMs));
      const response = await fetch(new URL(`/history/${promptId}`, this.baseUrl));
      const history = (await response.json()) as Record<string, HistoryEntry>;
      const entry = history[promptId];
      if (entry === undefined) {
        continue;
      }
      if (entry.status?.status_str === 'error') {
        throw new ComfyError(`ComfyUI run ${promptId} failed: ${JSON.stringify(entry.status)}`);
      }
      const images = Object.values(entry.outputs ?? {}).flatMap((output) => output.images ?? []);
      if (images.length > 0) {
        return { promptId, images, durationMs: Date.now() - started };
      }
    }
  }

  async download(image: ComfyImage): Promise<Uint8Array> {
    const url = new URL('/view', this.baseUrl);
    url.searchParams.set('filename', image.filename);
    url.searchParams.set('subfolder', image.subfolder);
    url.searchParams.set('type', image.type);
    const response = await fetch(url);
    if (!response.ok) {
      throw new ComfyError(`download failed: ${String(response.status)} ${image.filename}`);
    }
    return new Uint8Array(await response.arrayBuffer());
  }
}
