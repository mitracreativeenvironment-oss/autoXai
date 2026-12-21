import { randomUUID } from 'node:crypto';
import type { MediaKind } from '../chat/mediaRequest';
import type {
  MediaArtifact,
  MediaGenerateOptions,
  MediaJobContext,
  MediaProvider,
} from './mediaTypes';

export interface ComfyUiImageConfig {
  baseUrl: string;
  checkpoint: string;
}

interface ComfyImage {
  filename: string;
  subfolder?: string;
  type?: string;
}

function withSlash(baseUrl: string): string {
  return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new Error('Permintaan dibatalkan.');
  }
}

async function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw new Error('Permintaan dibatalkan.');
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Permintaan dibatalkan.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function requestJson(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`ComfyUI HTTP ${response.status}: ${body.slice(0, 300)}`);
    }
    return (await response.json()) as unknown;
  } catch (err) {
    if (signal?.aborted) {
      throw new Error('Permintaan dibatalkan.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function requestBytes(
  url: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`ComfyUI HTTP ${response.status} saat mengambil gambar.`);
    }
    return new Uint8Array(await response.arrayBuffer());
  } catch (err) {
    if (signal?.aborted) {
      throw new Error('Permintaan dibatalkan.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

function collectImages(value: unknown, out: ComfyImage[] = []): ComfyImage[] {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectImages(item, out);
    }
    return out;
  }
  if (!value || typeof value !== 'object') {
    return out;
  }

  const record = value as Record<string, unknown>;
  if (Array.isArray(record.images)) {
    for (const item of record.images) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as { filename?: unknown }).filename === 'string'
      ) {
        const image = item as ComfyImage;
        out.push({
          filename: image.filename,
          subfolder: image.subfolder,
          type: image.type,
        });
      }
    }
  }

  for (const child of Object.values(record)) {
    collectImages(child, out);
  }
  return out;
}

function buildWorkflow(
  checkpoint: string,
  prompt: string,
  width: number,
  height: number,
  steps: number,
  cfg: number,
  seed: number,
): Record<string, unknown> {
  return {
    1: {
      class_type: 'CheckpointLoaderSimple',
      inputs: { ckpt_name: checkpoint },
    },
    2: {
      class_type: 'CLIPTextEncode',
      inputs: { text: prompt, clip: [1, 1] },
    },
    3: {
      class_type: 'CLIPTextEncode',
      inputs: { text: '', clip: [1, 1] },
    },
    4: {
      class_type: 'EmptyLatentImage',
      inputs: { width, height, batch_size: 1 },
    },
    5: {
      class_type: 'KSampler',
      inputs: {
        model: [1, 0],
        positive: [2, 0],
        negative: [3, 0],
        latent_image: [4, 0],
        seed,
        steps,
        cfg,
        sampler_name: 'euler',
        scheduler: 'normal',
        denoise: 1,
      },
    },
    6: {
      class_type: 'VAEDecode',
      inputs: { samples: [5, 0], vae: [1, 2] },
    },
    7: {
      class_type: 'SaveImage',
      inputs: { images: [6, 0], filename_prefix: 'autoxai' },
    },
  };
}

function clampInt(value: number, fallback: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}

export class ComfyUiImageProvider implements MediaProvider {
  public readonly id = 'comfyui-image';
  public readonly capabilities: MediaKind[] = ['image'];

  public constructor(private readonly config: ComfyUiImageConfig) {}

  public async isReady(): Promise<boolean> {
    try {
      await requestJson(
        `${withSlash(this.config.baseUrl)}system_stats`,
        { method: 'GET' },
        3000,
      );
      return true;
    } catch {
      return false;
    }
  }

  public async generate(
    job: MediaJobContext,
    options: MediaGenerateOptions,
    signal?: AbortSignal,
  ): Promise<MediaArtifact> {
    if (!this.config.checkpoint.trim()) {
      throw new Error(
        'Checkpoint ComfyUI belum diisi. Isi Settings autoXai.media.checkpoint dengan nama checkpoint di ComfyUI.',
      );
    }

    const width = clampInt(options.width, 512, 64, 2048);
    const height = clampInt(options.height, 512, 64, 2048);
    const steps = clampInt(options.steps, 20, 1, 150);
    const cfg = Number.isFinite(options.cfg) && options.cfg > 0 ? options.cfg : 7;
    const seed =
      options.seed >= 0
        ? Math.floor(options.seed)
        : Math.floor(Math.random() * 2 ** 31);
    const timeoutMs = Math.max(1000, options.timeoutMs);

    const workflow = buildWorkflow(
      this.config.checkpoint.trim(),
      job.prompt,
      width,
      height,
      steps,
      cfg,
      seed,
    );

    const submit = (await requestJson(
      `${withSlash(this.config.baseUrl)}prompt`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: workflow,
          client_id: `autoxai-${randomUUID()}`,
        }),
      },
      timeoutMs,
      signal,
    )) as { prompt_id?: unknown; error?: unknown; node_errors?: unknown };

    if (submit.error || submit.node_errors) {
      throw new Error(
        `ComfyUI menolak workflow: ${JSON.stringify(submit.error ?? submit.node_errors).slice(0, 500)}`,
      );
    }
    if (typeof submit.prompt_id !== 'string' || !submit.prompt_id) {
      throw new Error('ComfyUI tidak mengembalikan prompt_id.');
    }

    const promptId = submit.prompt_id;
    const deadline = Date.now() + timeoutMs;
    let images: ComfyImage[] = [];

    while (Date.now() < deadline) {
      throwIfAborted(signal);
      const remaining = Math.max(1000, deadline - Date.now());
      const history = (await requestJson(
        `${withSlash(this.config.baseUrl)}history/${encodeURIComponent(promptId)}`,
        { method: 'GET' },
        Math.min(remaining, 15000),
        signal,
      )) as unknown;
      images = collectImages(history);
      if (images.length > 0) {
        break;
      }
      await sleep(1000, signal);
    }

    if (images.length === 0) {
      throw new Error('Timeout menunggu ComfyUI menyelesaikan gambar.');
    }

    const output = images[0];
    const viewUrl = new URL(withSlash(this.config.baseUrl) + 'view');
    viewUrl.searchParams.set('filename', output.filename || 'autoxai.png');
    if (output.subfolder) {
      viewUrl.searchParams.set('subfolder', output.subfolder);
    }
    viewUrl.searchParams.set('type', output.type || 'output');

    const bytes = await requestBytes(
      viewUrl.toString(),
      Math.max(1000, deadline - Date.now()),
      signal,
    );
    if (bytes.length === 0) {
      throw new Error('ComfyUI mengembalikan gambar kosong.');
    }

    return {
      fileName: 'final.png',
      mimeType: 'image/png',
      bytes,
    };
  }
}