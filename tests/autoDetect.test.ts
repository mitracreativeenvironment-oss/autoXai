import assert from 'node:assert/strict';
import { test } from 'node:test';
import { candidateToProviderInput, detectProviderConfigs } from '../src/config/autoDetect';
import type { ProviderProfile } from '../src/shared/providers';

function makeProvider(overrides: Partial<ProviderProfile>): ProviderProfile {
  return {
    id: overrides.id ?? 'lm',
    label: overrides.label ?? 'LM Studio',
    type: 'openai-compatible',
    baseUrl: overrides.baseUrl ?? 'http://127.0.0.1:1234/v1',
    defaultModel: overrides.defaultModel ?? 'old-model',
    models: overrides.models ?? ['old-model'],
    enabled: true,
    priority: 0,
    timeoutMs: 8000,
    customHeaders: {},
    capabilities: overrides.capabilities ?? ['text', 'code'],
    role: overrides.role ?? 'worker',
    hasApiKey: false,
    createdAt: '',
    updatedAt: '',
  };
}

test('autoDetect discovers a local OpenAI-compatible server and keeps every model', async () => {
  const envKeys = [
    'OPENAI_API_KEY',
    'OPENAI_BASE_URL',
    'OLLAMA_HOST',
    'OPENROUTER_API_KEY',
    'DEEPSEEK_API_KEY',
    'XAI_API_KEY',
    'GEMINI_API_KEY',
    'ANTHROPIC_API_KEY',
  ];
  const savedEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  for (const key of envKeys) {
    delete process.env[key];
  }

  const originalFetch = global.fetch;
  global.fetch = async (input) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (url.includes('127.0.0.1:1234/v1/models')) {
      return new Response(JSON.stringify({ data: [{ id: 'm1' }, { id: 'm2' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response('{}', { status: 404 });
  };

  try {
    const candidates = await detectProviderConfigs([], async () => undefined);
    const candidate = candidates.find(
      (item) => item.baseUrl === 'http://127.0.0.1:1234/v1',
    );

    assert.ok(candidate);
    assert.equal(candidate.alreadyExists, false);
    assert.equal(candidate.providerId, undefined);
    assert.deepEqual(candidate.models, ['m1', 'm2']);

    const input = candidateToProviderInput(candidate);
    assert.equal(input.id, undefined);
    assert.deepEqual(input.models, ['m1', 'm2']);
    assert.equal(input.apiKey, undefined);
  } finally {
    global.fetch = originalFetch;
    for (const key of envKeys) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  }
});

test('autoDetect refreshes saved provider models and probes local OpenAI-compatible endpoint', async () => {
  const envKeys = [
    'OPENAI_API_KEY',
    'OPENAI_BASE_URL',
    'OLLAMA_HOST',
    'OPENROUTER_API_KEY',
    'DEEPSEEK_API_KEY',
    'XAI_API_KEY',
    'GEMINI_API_KEY',
    'ANTHROPIC_API_KEY',
  ];
  const savedEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  for (const key of envKeys) {
    delete process.env[key];
  }

  const originalFetch = global.fetch;
  global.fetch = async (input) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (url.includes('127.0.0.1:1234/v1/models')) {
      return new Response(JSON.stringify({ data: [{ id: 'm1' }, { id: 'm2' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response('{}', { status: 404 });
  };

  try {
    const existing = makeProvider({});
    const candidates = await detectProviderConfigs([existing], async () => undefined);
    const candidate = candidates.find((item) => item.baseUrl === existing.baseUrl);

    assert.ok(candidate);
    assert.equal(candidate.alreadyExists, true);
    assert.equal(candidate.providerId, 'lm');
    assert.deepEqual(candidate.models, ['m1', 'm2', 'old-model']);

    const input = candidateToProviderInput(candidate);
    assert.equal(input.id, 'lm');
    assert.deepEqual(input.models, ['m1', 'm2', 'old-model']);
    assert.equal(input.apiKey, undefined);
  } finally {
    global.fetch = originalFetch;
    for (const key of envKeys) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  }
});