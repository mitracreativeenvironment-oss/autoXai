import { randomUUID } from 'node:crypto';
import type { MediaKind } from '../chat/mediaRequest';
import type {
  MediaArtifact,
  MediaGenerateOptions,
  MediaJobContext,
  MediaProvider,
} from './mediaTypes';

export interface ComfyUiVideoConfig {
  baseUrl: string;
  workflow: Record<string, unknown> | null;
  workflowError?: string;
}

interface ComfyOutputFile {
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
      throw new Error(`ComfyUI HTTP ${response.status} saat mengambil video.`);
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

function collectByKeys(
  value: unknown,
  keys: string[],
  out: ComfyOutputFile[] = [],
): ComfyOutputFile[] {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectByKeys(item, keys, out);
    }
    return out;
  }
  if (!value || typeof value !== 'object') {
    return out;
  }

  const record = value as Record<string, unknown>;
  for (const key of keys) {
    const candidate = record[key];
    if (!Array.isArray(candidate)) {
      continue;
    }
    for (const item of candidate) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as { filename?: unknown }).filename === 'string'
      ) {
        const file = item as ComfyOutputFile;
        const alreadySaved = out.some(
          (existing) =>
            existing.filename === file.filename &&
            (existing.subfolder ?? '') === (file.subfolder ?? ''),
        );
        if (!alreadySaved) {
          out.push(file);
        }
      }
    }
  }

  for (const child of Object.values(record)) {
    collectByKeys(child, keys, out);
  }
  return out;
}

function collectVideoOutputs(history: unknown): ComfyOutputFile[] {
  const videos: ComfyOutputFile[] = [];
  collectByKeys(history, ['videos'], videos);
  if (videos.length > 0) {
    return videos;
  }

  const images: ComfyOutputFile[] = [];
  collectByKeys(history, ['images', 'files'], images);
  return images.filter((file) =>
    /\.(mp4|webm|mov|mkv)$/i.test(file.filename),
  );
}

function substituteWorkflow(
  value: unknown,
  variables: Record<string, string | number>,
): unknown {
  if (typeof value === 'string') {
    let result = value;
    for (const [key, replacement] of Object.entries(variables)) {
      result = result.split(`{{${key}}}`).join(String(replacement));
    }
    return result;
  }
  if (Array.isArray(value)) {
    return value.map((item) => substituteWorkflow(item, variables));
  }
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(
      value as Record<string, unknown>,
    )) {
      output[key] = substituteWorkflow(child, variables);
    }
    return output;
  }
  return value;
}

function clampInt(
  value: number,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}

function clampDimension(value: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  const rounded = Math.round(value / 16) * 16;
  return Math.min(1920, Math.max(64, rounded));
}

function outputNaming(filename: string): { fileName: string; mimeType: string } {
  const extension = filename.split('.').pop()?.toLowerCase() ?? 'mp4';
  if (extension === 'webm') {
    return { fileName: 'final.webm', mimeType: 'video/webm' };
  }
  if (extension === 'mov') {
    return { fileName: 'final.mov', mimeType: 'video/quicktime' };
  }
  if (extension === 'mkv') {
    return { fileName: 'final.mkv', mimeType: 'video/x-matroska' };
  }
  return { fileName: 'final.mp4', mimeType: 'video/mp4' };
}

export class ComfyUiVideoProvider implements MediaProvider {
  public readonly id = 'comfyui-video';
  public readonly capabilities: MediaKind[] = ['video'];

  public constructor(private readonly config: ComfyUiVideoConfig) {}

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
    if (!this.config.workflow) {
      throw new Error(
        this.config.workflowError ??
          'Workflow video ComfyUI belum dikonfigurasi. Isi Settings autoXai.media.video.workflowPath dengan file API workflow JSON.',
      );
    }

    const width = clampDimension(options.width, 640);
    const height = clampDimension(options.height, 360);
    const durationSeconds = clampInt(options.durationSeconds ?? 5, 5, 1, 60);
    const fps = clampInt(options.fps ?? 16, 16, 1, 60);
    const seed =
      options.seed >= 0
        ? Math.floor(options.seed)
        : Math.floor(Math.random() * 2 ** 31);
    const timeoutMs = Math.max(1000, options.timeoutMs);

    const workflow = substituteWorkflow(this.config.workflow, {
      prompt: job.prompt,
      negative_prompt: options.negativePrompt ?? '',
      seed,
      width,
      height,
      duration: durationSeconds,
      fps,
      aspect_ratio: `${width}:${height}`,
    }) as Record<string, unknown>;

    const submit = (await requestJson(
      `${withSlash(this.config.baseUrl)}prompt`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: workflow,
          client_id: `autoxai-video-${randomUUID()}`,
        }),
      },
      timeoutMs,
      signal,
    )) as { prompt_id?: unknown; error?: unknown; node_errors?: unknown };

    if (submit.error || submit.node_errors) {
      throw new Error(
        `ComfyUI menolak workflow video: ${JSON.stringify(
          submit.error ?? submit.node_errors,
        ).slice(0, 500)}`,
      );
    }
    if (typeof submit.prompt_id !== 'string' || !submit.prompt_id) {
      throw new Error('ComfyUI tidak mengembalikan prompt_id untuk video.');
    }

    const promptId = submit.prompt_id;
    const deadline = Date.now() + timeoutMs;
    let outputs: ComfyOutputFile[] = [];

    while (Date.now() < deadline) {
      throwIfAborted(signal);
      const remaining = Math.max(1000, deadline - Date.now());
      const history = (await requestJson(
        `${withSlash(this.config.baseUrl)}history/${encodeURIComponent(promptId)}`,
        { method: 'GET' },
        Math.min(remaining, 15000),
        signal,
      )) as unknown;
      outputs = collectVideoOutputs(history);
      if (outputs.length > 0) {
        break;
      }
      await sleep(1000, signal);
    }

    if (outputs.length === 0) {
      throw new Error('Timeout menunggu ComfyUI menyelesaikan video.');
    }

    const output = outputs[0];
    const viewUrl = new URL(withSlash(this.config.baseUrl) + 'view');
    viewUrl.searchParams.set('filename', output.filename || 'output.mp4');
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
      throw new Error('ComfyUI mengembalikan video kosong.');
    }

    const named = outputNaming(output.filename || 'output.mp4');
    return {
      fileName: named.fileName,
      mimeType: named.mimeType,
      bytes,
    };
  }
}