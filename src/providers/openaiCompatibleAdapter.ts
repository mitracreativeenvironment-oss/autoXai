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
    ...profile.customHeaders,
  };
  if (contentType) {
    headers['Content-Type'] = contentType;
  }
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  return headers;
}

export class OpenAiCompatibleAdapter implements ProviderAdapter {
  public readonly type = 'openai-compatible' as const;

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
          message: 'API key belum diisi.',
          models: [],
          testedAt: new Date().toISOString(),
        };
      }
      const models = await this.listModels(profile, apiKey);
      const latencyMs = Date.now() - started;
      const countText =
        models.length > 0
          ? `${models.length} model ditemukan.`
          : 'Endpoint merespons (daftar model kosong).';
      return {
        ok: true,
        latencyMs,
        statusCode: 200,
        message: `Terhubung (${latencyMs} ms). ${countText}`,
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

    const { response, clear } = await fetchStreamWithTimeout(
      `${profile.baseUrl}/chat/completions`,
      {
        method: 'POST',
        headers: buildHeaders(profile, apiKey, 'application/json'),
        body: JSON.stringify({
          model,
          messages: options.messages,
          stream: true,
        }),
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
        throw new Error('Respons streaming kosong dari provider.');
      }

      await readSseDataLines(response.body, (data) => {
        if (data === '[DONE]') {
          return;
        }
        try {
          const parsed = JSON.parse(data) as {
            choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
          };
          const chunk =
            parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content ?? '';
          if (chunk) {
            options.onChunk(chunk);
          }
        } catch {
          // Ignore malformed keep-alive/partial comment payloads
        }
      });

      return { model };
    } finally {
      clear();
    }
  }
}
