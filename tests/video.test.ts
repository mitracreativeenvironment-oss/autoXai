import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { inferVideoMimeType, validateVideoFile } from '../src/chat/videoHandler';
import { detectRouteRequirement, rankProvidersForRoute } from '../src/providers/modelRouter';
import type { ProviderProfile } from '../src/shared/providers';

function makeProvider(overrides: Partial<ProviderProfile>): ProviderProfile {
  return {
    id: overrides.id ?? 'p1',
    label: overrides.label ?? 'Provider',
    type: overrides.type ?? 'openai-compatible',
    baseUrl: overrides.baseUrl ?? 'https://example.com/v1',
    defaultModel: overrides.defaultModel ?? 'model-a',
    models: [],
    enabled: true,
    priority: 0,
    timeoutMs: 30_000,
    customHeaders: {},
    capabilities: overrides.capabilities ?? ['text'],
    role: overrides.role ?? 'worker',
    hasApiKey: true,
    createdAt: '',
    updatedAt: '',
  };
}

test('inferVideoMimeType recognizes supported extensions and rejects others', () => {
  assert.equal(inferVideoMimeType('demo.mp4'), 'video/mp4');
  assert.equal(inferVideoMimeType('clip.WEBM'), 'video/webm');
  assert.equal(inferVideoMimeType('screen.mov'), 'video/quicktime');
  assert.equal(inferVideoMimeType('movie.avi'), null);
  assert.equal(inferVideoMimeType('image.png'), null);
});

test('validateVideoFile rejects empty, invalid ext, missing file, and directory', async () => {
  await assert.rejects(() => validateVideoFile('   '), /kosong/i);
  await assert.rejects(() => validateVideoFile('video.avi'), /Format video tidak didukung/i);
  await assert.rejects(
    () => validateVideoFile(join(tmpdir(), 'autoxai-nonexistent-12345.mp4')),
    /tidak ditemukan/i,
  );

  const tempDir = await mkdtemp(join(tmpdir(), 'autoxai-vid-test-'));
  try {
    const validFile = join(tempDir, 'sample.mp4');
    await writeFile(validFile, Buffer.from('fake-mp4-bytes'));
    const attachment = await validateVideoFile(validFile);
    assert.equal(attachment.name, 'sample.mp4');
    assert.equal(attachment.mimeType, 'video/mp4');
    assert.equal(attachment.filePath, validFile);
    assert.equal(attachment.sizeBytes, 14);
    assert.ok(attachment.id);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('detectRouteRequirement requires video when hasVideos is true', () => {
  const req = detectRouteRequirement({
    prompt: 'cek alur video ini',
    hasImages: false,
    hasVideos: true,
  });
  assert.deepEqual(req.required, ['video']);
  assert.ok(req.preferred.includes('video'));
  assert.match(req.reason, /lampiran video/i);
});

test('rankProvidersForRoute strictly excludes non-video providers for video requests', () => {
  const visionOnly = makeProvider({
    id: 'vis',
    label: 'Vision Only',
    capabilities: ['text', 'code', 'vision'],
  });
  const geminiVideo = makeProvider({
    id: 'gem',
    label: 'Gemini Video',
    type: 'gemini',
    capabilities: ['text', 'code', 'vision', 'video'],
  });

  const req = detectRouteRequirement({
    prompt: 'analisis video',
    hasImages: false,
    hasVideos: true,
  });

  const ranked = rankProvidersForRoute([visionOnly, geminiVideo], req);
  assert.deepEqual(
    ranked.map((p) => p.id),
    ['gem'],
  );

  assert.throws(
    () => rankProvidersForRoute([visionOnly], req),
    /Tidak ada provider aktif yang mendukung kemampuan: video/,
  );
});
