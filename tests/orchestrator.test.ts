import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_MAX_WORKERS,
  parseOrchestratorPlan,
  resolveWorkerTarget,
  shouldUseMultiAgent,
} from '../src/agents/orchestrator';
import {
  toRawGitHubUrl,
  validatePublicHttpsUrl,
} from '../src/context/urlReader';
import type { ProviderProfile } from '../src/shared/providers';

function makeProvider(overrides: Partial<ProviderProfile>): ProviderProfile {
  return {
    id: overrides.id ?? 'p1',
    label: overrides.label ?? 'Provider',
    type: 'openai-compatible',
    baseUrl: 'https://example.com/v1',
    defaultModel: overrides.defaultModel ?? 'model-a',
    models: overrides.models ?? ['model-a'],
    enabled: true,
    priority: 0,
    timeoutMs: 30_000,
    customHeaders: {},
    capabilities: overrides.capabilities ?? ['text'],
    role: overrides.role ?? 'worker',
    hasApiKey: false,
    createdAt: '',
    updatedAt: '',
  };
}

test('validatePublicHttpsUrl allows public https and blocks SSRF/local URLs', () => {
  const valid = validatePublicHttpsUrl(
    'https://github.com/mitracreativeenvironment-oss/autoXai',
  );
  assert.equal(valid.hostname, 'github.com');

  assert.throws(() => validatePublicHttpsUrl('http://example.com'), /https/);
  assert.throws(() => validatePublicHttpsUrl('file:///etc/passwd'), /https/);
  assert.throws(() => validatePublicHttpsUrl('https://localhost:3000'), /SSRF/);
  assert.throws(() => validatePublicHttpsUrl('https://127.0.0.1/api'), /SSRF/);
  assert.throws(
    () => validatePublicHttpsUrl('https://192.168.1.10/admin'),
    /SSRF/,
  );
  assert.throws(
    () => validatePublicHttpsUrl('https://10.0.0.5/internal'),
    /SSRF/,
  );
  assert.throws(
    () => validatePublicHttpsUrl('https://169.254.169.254/latest/meta-data'),
    /SSRF/,
  );
});

test('toRawGitHubUrl converts GitHub blob URLs to raw.githubusercontent.com', () => {
  const raw = toRawGitHubUrl(
    new URL('https://github.com/owner/repo/blob/main/src/index.ts'),
  );
  assert.equal(
    raw,
    'https://raw.githubusercontent.com/owner/repo/main/src/index.ts',
  );

  const unchanged = toRawGitHubUrl(new URL('https://example.com/docs/guide'));
  assert.equal(unchanged, 'https://example.com/docs/guide');
});

test('parseOrchestratorPlan parses fenced JSON, filters invalid roles, and enforces budget guard', () => {
  const raw = [
    '```json',
    JSON.stringify([
      { role: 'invalid_role', title: 'Bad', instruction: 'skip' },
      {
        role: 'ui_ux',
        title: 'Cek UI',
        instruction: 'Periksa spacing',
        needsVision: true,
      },
      { role: 'frontend', title: 'Perbaiki UI', instruction: 'Ubah CSS' },
      { role: 'security', title: 'Audit', instruction: 'Cek XSS' },
      { role: 'bug_qa', title: 'QA', instruction: 'Cek bug' },
      { role: 'tester', title: 'Tester', instruction: 'Verifikasi akhir' },
    ]),
    '```',
  ].join('\n');

  const plan = parseOrchestratorPlan(raw, true);
  assert.equal(plan.length, DEFAULT_MAX_WORKERS);
  assert.equal(plan[0].role, 'ui_ux');
  assert.equal(plan[0].needsVision, true);
  assert.ok(!plan.some((p) => (p.role as string) === 'invalid_role'));
});

test('parseOrchestratorPlan falls back cleanly when output is not valid JSON', () => {
  const fallbackNoImg = parseOrchestratorPlan('Maaf saya bukan JSON', false);
  assert.equal(fallbackNoImg.length, 3);
  assert.equal(fallbackNoImg[0].role, 'architect');

  const fallbackImg = parseOrchestratorPlan('tidak valid', true);
  assert.equal(fallbackImg[0].role, 'ui_ux');
  assert.equal(fallbackImg[0].needsVision, true);
});

test('parseOrchestratorPlan keeps provider/model and resolveWorkerTarget selects explicitly', () => {
  const raw = JSON.stringify([
    {
      role: 'frontend',
      title: 'Perbaiki UI',
      instruction: 'Ubah CSS dan tata letak',
      providerId: 'p2',
      model: 'model-b',
    },
    {
      role: 'tester',
      title: 'Verifikasi',
      instruction: 'Jalankan skenario uji',
    },
  ]);

  const plan = parseOrchestratorPlan('```json\n' + raw + '\n```', false);
  assert.equal(plan.length, 2);
  assert.equal(plan[0].providerId, 'p2');
  assert.equal(plan[0].model, 'model-b');

  const p1 = makeProvider({
    id: 'p1',
    defaultModel: 'model-a',
    models: ['model-a', 'model-b'],
  });
  const p2 = makeProvider({
    id: 'p2',
    defaultModel: 'model-c',
    models: ['model-b', 'model-c'],
  });
  const p3 = makeProvider({
    id: 'p3',
    defaultModel: 'vision-1',
    models: ['vision-1'],
    capabilities: ['text', 'vision'],
  });
  const pImage = makeProvider({
    id: 'p-image',
    defaultModel: 'qwen-image-2.1',
    models: ['qwen-image-2.1'],
  });
  const pMixed = makeProvider({
    id: 'p-mixed',
    defaultModel: 'qwen-image-2.1',
    models: ['qwen-image-2.1', 'qwen3-8b'],
  });

  const explicit = resolveWorkerTarget([p1, p2, p3], plan[0], p1, new Map());
  assert.equal(explicit.provider.id, 'p2');
  assert.equal(explicit.model, 'model-b');

  const mixedImage = resolveWorkerTarget(
    [pMixed, p2, p3],
    { ...plan[0], providerId: 'p-mixed', model: 'qwen-image-2.1' },
    p2,
    new Map(),
  );
  assert.equal(mixedImage.provider.id, 'p-mixed');
  assert.equal(mixedImage.model, 'qwen3-8b');

  const imageOnlyFallback = resolveWorkerTarget(
    [pImage, p2, p3],
    { ...plan[0], providerId: 'p-image', model: 'qwen-image-2.1' },
    p2,
    new Map(),
  );
  assert.notEqual(imageOnlyFallback.provider.id, 'p-image');
  assert.notEqual(imageOnlyFallback.model, 'qwen-image-2.1');

  const invalidModel = resolveWorkerTarget(
    [p1, p2, p3],
    { ...plan[0], model: 'model-missing' },
    p1,
    new Map(),
  );
  assert.equal(invalidModel.provider.id, 'p2');
  assert.equal(invalidModel.model, 'model-c');

  const visionFallback = resolveWorkerTarget(
    [p1, p2, p3],
    { ...plan[0], needsVision: true, providerId: 'p1' },
    p1,
    new Map(),
  );
  assert.equal(visionFallback.provider.id, 'p3');
});

test('shouldUseMultiAgent respects mode, complexity, and single-provider fallback', () => {
  assert.equal(
    shouldUseMultiAgent({
      mode: 'multi-agent',
      prompt: 'buatkan app',
      hasImages: false,
      hasUrlRefs: false,
      enabledProviderCount: 1,
      isTeamCommand: true,
    }),
    false,
  );

  assert.equal(
    shouldUseMultiAgent({
      mode: 'auto',
      prompt: 'halo',
      hasImages: false,
      hasUrlRefs: false,
      enabledProviderCount: 3,
      isTeamCommand: false,
    }),
    false,
  );

  assert.equal(
    shouldUseMultiAgent({
      mode: 'auto',
      prompt: 'buat arsitektur dan audit keamanan end-to-end',
      hasImages: false,
      hasUrlRefs: false,
      enabledProviderCount: 2,
      isTeamCommand: false,
    }),
    true,
  );

  assert.equal(
    shouldUseMultiAgent({
      mode: 'single',
      prompt: 'buat arsitektur full-stack',
      hasImages: false,
      hasUrlRefs: false,
      enabledProviderCount: 3,
      isTeamCommand: false,
    }),
    false,
  );
});

test('shouldUseMultiAgent uses the orchestra for creative/non-coding prompts', () => {
  assert.equal(
    shouldUseMultiAgent({
      mode: 'auto',
      prompt: 'buatkan lagu pop akustik tentang kantor yang lelah',
      hasImages: false,
      hasUrlRefs: false,
      enabledProviderCount: 3,
      isTeamCommand: false,
    }),
    true,
  );
});

test('parseOrchestratorPlan falls back to creative roles for a song prompt', () => {
  const plan = parseOrchestratorPlan(
    'bukan JSON',
    false,
    'buat lagu pop akustik',
  );
  assert.deepEqual(
    plan.map((subtask) => subtask.role),
    ['creative', 'producer', 'tester'],
  );
});
