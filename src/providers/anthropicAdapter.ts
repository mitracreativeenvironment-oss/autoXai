import type { ProviderTestResult } from '../shared/providers';
import { classifyHttpError, classifyUnknownError, fetchWithTimeout } from './errors';
import { fetchStreamWithTimeout, readSseDataLines } from './streamHelpers';
import type { AdapterProfile, ProviderAdapter, StreamChatOptions } from './types';

function buildHeaders(
  profile: AdapterProfile,
  apiKey?: string,
  contentType?: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: contentType ? 'text/event-stream, application/json' : 'application/json',
    'anthropic-version': '2023-06-01',
    ...profile.customHeaders,
  };
  if (contentType) {
    headers['Content-Type'] = contentType;
  }
  if (apiKey) {
    headers['x-api-key'] = apiKey;
  }
  return headers;
}

export class AnthropicAdapter implements ProviderAdapter {
  public readonly type = 'anthropic' as const;

  public async listModels(profile: AdapterProfile, apiKey?: string): Promise<string[]> {
    const response = await fetchWithTimeout(
      `${profile.baseUrl}/models`,
      { method: 'GET', headers: buildHeaders(profile, apiKey) },
      profile.timeoutMs,
    );
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw classifyHttpError(response.status, body, response.headers.get('retry-after'));
    }
    const payload = (await response.json()) as { data?: Array<{ id?: string }> };
    const ids = Array.isArray(payload.data)
      ? payload.data
          .map((item) => (typeof item.id === 'string' ? item.id.trim() : ''))
          .filter(Boolean)
      : [];
    return Array.from(new Set(ids)).sort((a, b) => a.localeCompare(b));
  }

  public async testConnection(
    profile: AdapterProfile,
    apiKey?: string,
  ): Promise<ProviderTestResult> {
    const started = Date.now();
    try {
      if (!apiKey) {
        return {
          ok: false,
          latencyMs: 0,
          message: 'API key Anthropic belum diisi.',
          models: [],
          testedAt: new Date().toISOString(),
        };
      }
      const models = await this.listModels(profile, apiKey);
      const latencyMs = Date.now() - started;
      return {
        ok: true,
        latencyMs,
        statusCode: 200,
        message: `Terhubung ke Anthropic (${latencyMs} ms). ${models.length} model ditemukan.`,
        models,
        testedAt: new Date().toISOString(),
      };
    } catch (err) {
      const classified = classifyUnknownError(err, profile.timeoutMs);
      return {
        ok: false,
        latencyMs: Date.now() - started,
        statusCode: classified.statusCode,
        message: classified.message,
        models: [],
        testedAt: new Date().toISOString(),
      };
    }
  }

  public async streamChat(
    profile: AdapterProfile,
    options: StreamChatOptions,
    apiKey?: string,
  ): Promise<{ model: string }> {
    const model = options.model?.trim() || profile.defaultModel.trim();
    if (!model) {
      throw new Error(`Model default belum diatur untuk provider "${profile.label}".`);
    }

    const systemTexts = options.messages
      .filter((m) => m.role === 'system' && m.content.trim())
      .map((m) => m.content.trim());

    const messages = options.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      }));

    const payload: Record<string, unknown> = {
      model,
      max_tokens: 4096,
      messages,
      stream: true,
    };
    if (systemTexts.length > 0) {
      payload.system = systemTexts.join('\n\n');
    }

    const { response, clear } = await fetchStreamWithTimeout(
      `${profile.baseUrl}/messages`,
      {
        method: 'POST',
        headers: buildHeaders(profile, apiKey, 'application/json'),
        body: JSON.stringify(payload),
      },
      profile.timeoutMs,
      options.signal,
    );

    try {
      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw classifyHttpError(response.status, body, response.headers.get('retry-after'));
      }
      if (!response.body) {
        throw new Error('Respons streaming kosong dari Anthropic.');
      }

      await readSseDataLines(response.body, (data) => {
        try {
          const parsed = JSON.parse(data) as {
            type?: string;
            delta?: { type?: string; text?: string };
          };
          if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
            options.onChunk(parsed.delta.text);
          }
        } catch {
          // Ignore malformed chunk
        }
      });

      return { model };
    } finally {
      clear();
    }
  }
}
