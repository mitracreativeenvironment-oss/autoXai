import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateImageAttachments } from '../src/chat/imageValidation';
import { detectRouteRequirement, rankProvidersForRoute } from '../src/providers/modelRouter';
import { inferDefaultCapabilities, type ProviderProfile } from '../src/shared/providers';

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

test('inferDefaultCapabilities classifies Ollama qwen3 vs vision models and Gemini', () => {
  const qwen3 = inferDefaultCapabilities('ollama', 'qwen3:8b');
  assert.ok(qwen3.includes('text'));
  assert.ok(qwen3.includes('code'));
  assert.ok(qwen3.includes('reasoning'));
  assert.ok(!qwen3.includes('vision'));

  const qwenVl = inferDefaultCapabilities('ollama', 'qwen2.5vl:7b');
  assert.ok(qwenVl.includes('vision'));

  const gemini = inferDefaultCapabilities('gemini', 'gemini-2.5-flash');
  assert.ok(gemini.includes('vision'));
  assert.ok(gemini.includes('video'));
});

test('detectRouteRequirement requires vision when images are attached', () => {
  const req = detectRouteRequirement({
    prompt: 'rapikan UI ini',
    hasImages: true,
    quickActionCommand: '/ui-review',
  });
  assert.deepEqual(req.required, ['vision']);
  assert.ok(req.preferred.includes('vision'));
});

test('rankProvidersForRoute strictly excludes non-vision models for image requests', () => {
  const textOnly = makeProvider({ id: 'ollama', label: 'Ollama qwen3', capabilities: ['text', 'code', 'reasoning'] });
  const visionModel = makeProvider({ id: 'vis', label: 'Vision Cloud', capabilities: ['text', 'code', 'vision'] });

  const req = detectRouteRequirement({ prompt: 'cek screenshot', hasImages: true });
  const ranked = rankProvidersForRoute([textOnly, visionModel], req);
  assert.deepEqual(
    ranked.map((p) => p.id),
    ['vis'],
  );

  assert.throws(
    () => rankProvidersForRoute([textOnly], req),
    /Tidak ada provider aktif yang mendukung kemampuan: vision/,
  );
});

test('rankProvidersForRoute prefers matching capability while keeping fallback order', () => {
  const chatOnly = makeProvider({ id: 'chat', capabilities: ['text'] });
  const coder = makeProvider({ id: 'coder', capabilities: ['text', 'code'] });

  const req = detectRouteRequirement({
    prompt: 'perbaiki fungsi ini',
    hasImages: false,
    quickActionCommand: '/fix',
  });
  const ranked = rankProvidersForRoute([chatOnly, coder], req);
  assert.deepEqual(
    ranked.map((p) => p.id),
    ['coder', 'chat'],
  );
});

test('validateImageAttachments accepts valid PNG and rejects invalid mime/size/count', () => {
  const valid = validateImageAttachments([
    {
      id: '1',
      name: 'shot.png',
      mimeType: 'image/png',
      dataBase64: 'iVBORw0KGgo=',
      sizeBytes: 8,
    },
  ]);
  assert.equal(valid.length, 1);

  assert.throws(() =>
    validateImageAttachments([
      {
        id: '1',
        name: 'bad.svg',
        mimeType: 'image/svg+xml' as 'image/png',
        dataBase64: 'AAAA',
        sizeBytes: 4,
      },
    ]),
  );

  assert.throws(() =>
    validateImageAttachments(
      Array.from({ length: 5 }, (_, i) => ({
        id: String(i),
        name: `img${i}.png`,
        mimeType: 'image/png' as const,
        dataBase64: 'AAAA',
        sizeBytes: 4,
      })),
    ),
  );
});
