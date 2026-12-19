import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { promisify } from 'node:util';
import type {
  AllowedVideoMimeType,
  ChatImageAttachment,
  ChatVideoAttachment,
} from '../shared/chat';

const execFileAsync = promisify(execFile);

export const MAX_VIDEO_BYTES = 20 * 1024 * 1024;
export const MAX_VIDEOS_PER_MESSAGE = 1;
export const DEFAULT_MAX_VIDEO_FRAMES = 4;

export function inferVideoMimeType(filePath: string): AllowedVideoMimeType | null {
  const ext = extname(filePath).toLowerCase();
  if (ext === '.mp4') {
    return 'video/mp4';
  }
  if (ext === '.webm') {
    return 'video/webm';
  }
  if (ext === '.mov') {
    return 'video/quicktime';
  }
  return null;
}

export async function validateVideoFile(filePath: string): Promise<ChatVideoAttachment> {
  const trimmed = filePath.trim();
  if (!trimmed) {
    throw new Error('Path file video kosong.');
  }
  const mimeType = inferVideoMimeType(trimmed);
  if (!mimeType) {
    throw new Error('Format video tidak didukung. Gunakan MP4, WebM, atau MOV.');
  }

  let info;
  try {
    info = await stat(trimmed);
  } catch {
    throw new Error(`File video tidak ditemukan: ${basename(trimmed)}`);
  }
  if (!info.isFile()) {
    throw new Error('Path video harus berupa file.');
  }
  if (info.size > MAX_VIDEO_BYTES) {
    const mb = (info.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `Ukuran video "${basename(trimmed)}" (${mb} MB) melebihi batas 20 MB.`,
    );
  }

  return {
    id: randomUUID(),
    name: basename(trimmed),
    mimeType,
    filePath: trimmed,
    sizeBytes: info.size,
  };
}

export async function isFfmpegAvailable(): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 5_000 });
    return true;
  } catch {
    return false;
  }
}

export async function extractVideoKeyframes(
  videoPath: string,
  maxFrames = DEFAULT_MAX_VIDEO_FRAMES,
): Promise<ChatImageAttachment[]> {
  const tempDir = await mkdtemp(join(tmpdir(), 'autoxai-frames-'));
  try {
    const outPattern = join(tempDir, 'frame_%02d.jpg');
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-i',
        videoPath,
        '-vf',
        'fps=0.5,scale=1024:-1',
        '-frames:v',
        String(maxFrames),
        '-q:v',
        '4',
        outPattern,
      ],
      { timeout: 30_000 },
    );

    const files = (await readdir(tempDir))
      .filter((f) => f.toLowerCase().endsWith('.jpg'))
      .sort((a, b) => a.localeCompare(b))
      .slice(0, maxFrames);

    const frames: ChatImageAttachment[] = [];
    for (const fileName of files) {
      const buf = await readFile(join(tempDir, fileName));
      frames.push({
        id: randomUUID(),
        name: `${basename(videoPath)}-${fileName}`,
        mimeType: 'image/jpeg',
        dataBase64: buf.toString('base64'),
        sizeBytes: buf.length,
      });
    }
    if (frames.length === 0) {
      throw new Error('ffmpeg tidak menghasilkan frame dari video ini.');
    }
    return frames;
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
