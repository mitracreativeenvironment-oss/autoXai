import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isChatModel,
  providerChatModels,
  resolveChatTarget,
} from '../src/providers/modelSelector';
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
    hasApiKey: true,
    createdAt: '',
    updatedAt: '',
  };
}

test('isChatModel filters generation/media models but keeps vision chat models', () => {
  assert.equal(isChatModel('gpt-4o-mini'), true);
  assert.equal(isChatModel('gemini-2.5-pro'), true);
  assert.equal(isChatModel('qwen3-8b'), true);
  assert.equal(isChatModel('black-forest-labs-flux-1'), false);
  assert.equal(isChatModel('suno-v3.5'), false);
  assert.equal(isChatModel('whisper-1'), false);
  assert.equal(isChatModel('text-embedding-3-small'), false);
});

test('providerChatModels removes non-chat models and de-duplicates', () => {
  const provider = makeProvider({
    defaultModel: 'flux-1',
    models: ['flux-1', 'gpt-4o-mini', 'flux-1'],
  });
  assert.deepEqual(providerChatModels(provider), ['gpt-4o-mini']);
});

test('resolveChatTarget selects a chat model when the default is non-chat', () => {
  const provider = makeProvider({
    id: 'image-default',
    defaultModel: 'black-forest-labs-flux-1',
    models: ['black-forest-labs-flux-1', 'gpt-4o-mini'],
    capabilities: ['text'],
  });

  const target = resolveChatTarget({
    providers: [provider],
    prompt: 'halo',
  });

  assert.equal(target?.provider.id, 'image-default');
  assert.equal(target?.model, 'gpt-4o-mini');
});

test('resolveChatTarget prefers a reasoning provider for architecture/audit prompts', () => {
  const chatProvider = makeProvider({
    id: 'chat',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat'],
    capabilities: ['text', 'code'],
  });
  const reasonProvider = makeProvider({
    id: 'reason',
    defaultModel: 'deepseek-r1',
    models: ['deepseek-r1', 'deepseek-chat'],
    capabilities: ['text', 'reasoning', 'code'],
  });
  const imageProvider = makeProvider({
    id: 'image',
    defaultModel: 'black-forest-labs-flux-1',
    models: ['black-forest-labs-flux-1'],
    capabilities: ['text'],
  });

  const target = resolveChatTarget({
    providers: [imageProvider, chatProvider, reasonProvider],
    prompt: 'rencana arsitektur dan audit keamanan sistem',
  });

  assert.equal(target?.provider.id, 'reason');
  assert.equal(target?.model, 'deepseek-r1');
});

test('resolveChatTarget returns null when no provider has a chat model', () => {
  const imageProvider = makeProvider({
    id: 'image-only',
    defaultModel: 'black-forest-labs-flux-1',
    models: ['black-forest-labs-flux-1'],
    capabilities: ['text'],
  });

  assert.equal(
    resolveChatTarget({
      providers: [imageProvider],
      prompt: 'halo',
    }),
    null,
  );
});
