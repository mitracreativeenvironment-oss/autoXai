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
    Accept: contentType ? '*/*' : 'application/json',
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
      .map((m) => {
        if (!m.images || m.images.length === 0) {
          return {
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content,
          };
        }
        return {
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: [
            ...m.images.map((img) => ({
              type: 'image',
              source: {
                type: 'base64',
                media_type: img.mimeType,
                data: img.dataBase64,
              },
            })),
            ...(m.content ? [{ type: 'text', text: m.content }] : []),
          ],
        };
      });

    const payload: Record<string, unknown> = {
      model,
      max_tokens: 4096,
      messages,
      stream: true,
    };
    if (systemTexts.length > 0) {
      payload.system = systemTexts.join('\n\n');
    }

    const { response, clear, resetTimeout, didTimeout } = await fetchStreamWithTimeout(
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

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      let emitted = 0;

      if (contentType.includes('application/json') && !contentType.includes('event-stream')) {
        const parsed = JSON.parse(await response.text()) as {
          error?: { message?: string };
          content?: Array<{ type?: string; text?: string }>;
        };
        if (parsed.error) {
          throw new Error(`Error dari Anthropic: ${parsed.error.message || JSON.stringify(parsed.error)}`);
        }
        for (const block of parsed.content ?? []) {
          if (block.type === 'text' && block.text) {
            emitted += 1;
            options.onChunk(block.text);
          }
        }
      } else {
        await readSseDataLines(
          response.body,
          (data) => {
            let parsed: {
              type?: string;
              error?: { message?: string };
              delta?: { type?: string; text?: string };
            };
            try {
              parsed = JSON.parse(data) as typeof parsed;
            } catch {
              return;
            }
            if (parsed.type === 'error' || parsed.error) {
              throw new Error(
                `Error dari Anthropic: ${parsed.error?.message || JSON.stringify(parsed.error ?? parsed)}`,
              );
            }
            if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
              emitted += 1;
              options.onChunk(parsed.delta.text);
            }
          },
          resetTimeout,
        );
      }

      if (emitted === 0) {
        throw new Error(
          `Respons kosong dari Anthropic (model: ${model}, content-type: ${contentType || 'tidak diketahui'}).`,
        );
      }

      return { model };
    } catch (err) {
      if (options.signal?.aborted && !didTimeout()) {
        throw err;
      }
      throw classifyUnknownError(err, profile.timeoutMs);
    } finally {
      clear();
    }
  }
}
