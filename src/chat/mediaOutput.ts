import { randomUUID } from 'node:crypto';
import { posix } from 'node:path';
import type { MediaKind } from './mediaRequest';

export const MEDIA_EXTENSIONS: Record<MediaKind, string> = {
  image: '.png',
  video: '.mp4',
  audio: '.mp3',
};

export const MEDIA_MIME_TYPES: Record<MediaKind, string> = {
  image: 'image/png',
  video: 'video/mp4',
  audio: 'audio/mpeg',
};

export interface MediaJobPlan {
  rootRelativeDir: string;
  dateRelativeDir: string;
  baseJobName: string;
  extension: string;
}

export interface MediaManifest {
  schema: 'autoxai-media-job/v1';
  id: string;
  createdAt: string;
  kind: MediaKind;
  prompt: string;
  status:
    | 'blocked_no_backend'
    | 'running'
    | 'succeeded'
    | 'failed'
    | 'canceled';
  jobDir: string;
  expectedOutputs: Array<{
    path: string;
    mimeType: string;
    note: string;
  }>;
  note: string;
  generatedAt?: string;
  updatedAt?: string;
  provider?: string;
  error?: string;
  outputs?: Array<{
    path: string;
    mimeType: string;
    bytes?: number;
    note?: string;
  }>;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function formatTime(date: Date): string {
  return `${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
}

function safeSegment(value: string, fallback: string): string {
  const cleaned = value
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/^\s+|\s+$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}

export function slugify(value: string, fallback: string): string {
  const normalized = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const slug = normalized
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return slug || fallback;
}

export function sanitizeRootName(rootName: string): string {
  const segments = rootName
    .split(/[\\/]+/)
    .map((segment) => safeSegment(segment, 'output'))
    .filter((segment) => segment && segment !== '.' && segment !== '..');
  return segments.length > 0 ? segments.join('/') : 'autoXai-outputs';
}

export function planMediaJob(params: {
  kind: MediaKind;
  prompt: string;
  now?: Date;
  rootName?: string;
  userLabel?: string;
}): MediaJobPlan {
  const now = params.now ?? new Date();
  const root = sanitizeRootName(params.rootName ?? 'autoXai-outputs');
  const date = formatDate(now);
  const time = formatTime(now);
  const slug = slugify(params.userLabel ?? params.prompt, params.kind);
  const baseJobName = `${time}_${params.kind}-${slug}`;

  return {
    rootRelativeDir: root,
    dateRelativeDir: posix.join(root, date),
    baseJobName,
    extension: MEDIA_EXTENSIONS[params.kind],
  };
}

export function buildMediaManifest(params: {
  jobRelativeDir: string;
  kind: MediaKind;
  prompt: string;
  now?: Date;
  requestId?: string;
}): MediaManifest {
  const now = params.now ?? new Date();
  const extension = MEDIA_EXTENSIONS[params.kind];

  return {
    schema: 'autoxai-media-job/v1',
    id: params.requestId ?? randomUUID(),
    createdAt: now.toISOString(),
    kind: params.kind,
    prompt: params.prompt,
    status: 'blocked_no_backend',
    jobDir: params.jobRelativeDir,
    expectedOutputs: [
      {
        path: `final${extension}`,
        mimeType: MEDIA_MIME_TYPES[params.kind],
        note: 'File final belum dibuat; belum ada backend generasi media terkonfigurasi.',
      },
    ],
    note:
      'Folder output disiapkan untuk job ini. Generasi media belum dijalankan karena belum ada backend/tool yang dikonfigurasi.',
  };
}

export function uniqueJobBaseName(baseJobName: string, existing: string[]): string {
  if (!existing.includes(baseJobName)) {
    return baseJobName;
  }
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${baseJobName}-${index}`;
    if (!existing.includes(candidate)) {
      return candidate;
    }
  }
  return `${baseJobName}-${Date.now()}`;
}