export type ModelCategory = 'checkpoint' | 'diffusion' | 'vae';
export type ModelFormat = 'safetensors' | 'gguf' | 'ckpt' | 'unknown';
export type ModelPurpose = 'image' | 'video';

export interface ComfyModelFile {
  name: string;
  category: ModelCategory;
  format: ModelFormat;
  purposes: ModelPurpose[];
}

export interface ComfyModelScan {
  ok: boolean;
  baseUrl: string;
  reachable: boolean;
  gpuName?: string;
  vramGb?: number;
  models: ComfyModelFile[];
  error?: string;
}

const VIDEO_PATTERN = /wan|i2v|t2v|video|latte|hunyuan|ltv|bridge/i;
const IMAGE_PATTERN =
  /sd[\s_-]?(xl|v|1[55]|2[1]|3[5])([\s_-]|\.|$)|sdxl|flux|pony|illustrious|noobai|animagine|kolors/i;

const MODEL_ENDPOINTS: Array<{ category: ModelCategory; path: string }> = [
  { category: 'checkpoint', path: '/models/checkpoints' },
  { category: 'diffusion', path: '/models/diffusion_models' },
  { category: 'vae', path: '/models/vae' },
];

export function classifyModel(name: string, category: ModelCategory): ComfyModelFile {
  const lower = name.toLowerCase();
  const purposes: ModelPurpose[] = [];
  if (VIDEO_PATTERN.test(lower)) {
    purposes.push('video');
  }
  if (IMAGE_PATTERN.test(lower)) {
    purposes.push('image');
  }

  const format: ModelFormat = lower.endsWith('.gguf')
    ? 'gguf'
    : lower.endsWith('.safetensors')
      ? 'safetensors'
      : lower.endsWith('.ckpt')
        ? 'ckpt'
        : 'unknown';

  return { name, category, format, purposes };
}

type FetchLike = typeof fetch;

async function fetchJson(
  fetchImpl: FetchLike,
  url: string,
  timeoutMs: number,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return (await response.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

export async function scanComfyModels(
  baseUrl: string,
  options: { fetchImpl?: FetchLike; timeoutMs?: number } = {},
): Promise<ComfyModelScan> {
  const base = baseUrl.replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 4000;
  const scan: ComfyModelScan = {
    ok: false,
    baseUrl,
    reachable: false,
    models: [],
  };

  try {
    const stats = (await fetchJson(
      fetchImpl,
      `${base}/system_stats`,
      timeoutMs,
    )) as { devices?: Array<{ name?: string; vram_total?: number }> };
    scan.reachable = true;
    const device = stats.devices?.[0];
    if (device?.name) {
      scan.gpuName = device.name;
    }
    if (typeof device?.vram_total === 'number' && device.vram_total > 0) {
      scan.vramGb = Math.round((device.vram_total / 1024 ** 3) * 10) / 10;
    }
  } catch {
    scan.reachable = false;
  }

  if (scan.reachable) {
    for (const endpoint of MODEL_ENDPOINTS) {
      try {
        const entries = await fetchJson(
          fetchImpl,
          `${base}${endpoint.path}`,
          timeoutMs,
        );
        if (!Array.isArray(entries)) {
          continue;
        }
        for (const entry of entries) {
          if (typeof entry === 'string') {
            scan.models.push(classifyModel(entry, endpoint.category));
          }
        }
      } catch {
        // endpoint tidak tersedia atau gagal; lewati saja
      }
    }
  }

  scan.ok = scan.reachable && scan.models.length > 0;
  if (!scan.ok) {
    scan.error = scan.reachable
      ? 'Belum ada model di ComfyUI.'
      : 'ComfyUI tidak merespons.';
  }
  return scan;
}

export interface SuitabilityOptions {
  configuredCheckpoint?: string;
  workflowConfigured?: boolean;
}

export function findSuitableModels(
  scan: ComfyModelScan,
  kind: ModelPurpose,
  options: SuitabilityOptions = {},
): ComfyModelFile[] {
  if (!scan.ok) {
    return [];
  }

  const pool = scan.models.filter(
    (model) =>
      model.purposes.includes(kind) &&
      (model.category === 'checkpoint' || model.category === 'diffusion'),
  );

  if (kind === 'image') {
    const wanted = options.configuredCheckpoint?.trim();
    if (wanted) {
      return pool.filter(
        (model) => model.name === wanted || model.name.endsWith(`/${wanted}`),
      );
    }
    return pool;
  }

  if (!options.workflowConfigured) {
    return [];
  }
  return pool;
}