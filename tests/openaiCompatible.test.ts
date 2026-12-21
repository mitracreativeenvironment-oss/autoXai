import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { OpenAiCompatibleAdapter } from '../src/providers/openaiCompatibleAdapter';
import type { AdapterProfile } from '../src/providers/types';

const profile: AdapterProfile = {
  label: 'LM Studio (Lokal)',
  type: 'openai-compatible',
  baseUrl: 'http://127.0.0.1:1234/v1',
  defaultModel: 'qwen3',
  timeoutMs: 2000,
  customHeaders: {},
};

describe('openai-compatible local endpoints', () => {
  it('tests a connection without an API key', async () => {
    const originalFetch = global.fetch;
    const calls: string[] = [];

    global.fetch = async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('/models')) {
        return new Response(
          JSON.stringify({ data: [{ id: 'qwen3-8b' }, { id: 'qwen3-8b' }] }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        );
      }
      return new Response('not found', { status: 404 });
    };

    try {
      const adapter = new OpenAiCompatibleAdapter();
      const result = await adapter.testConnection(profile, '');

      assert.equal(result.ok, true);
      assert.deepEqual(result.models, ['qwen3-8b']);
      assert.equal(calls.length, 1);
      assert.ok(calls[0].endsWith('/models'));
      assert.ok(!result.message.includes('API key belum diisi'));
    } finally {
      global.fetch = originalFetch;
    }
  });
});