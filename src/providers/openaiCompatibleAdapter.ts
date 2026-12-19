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

function extractOpenAiContent(payload: {
  error?: { message?: string } | string;
  choices?: Array<{
    delta?: { content?: string | Array<{ text?: string }> };
    message?: { content?: string | Array<{ text?: string }> };
    text?: string;
  }>;
}): string {
  if (payload.error) {
    const errMsg =
      typeof payload.error === 'string'
        ? payload.error
        : payload.error.message || JSON.stringify(payload.error);
    throw new Error(`Error dari provider: ${errMsg}`);
  }
  const choice = payload.choices?.[0];
  if (!choice) {
    return '';
  }
  const rawContent = choice.delta?.content ?? choice.message?.content ?? choice.text ?? '';
  if (typeof rawContent === 'string') {
    return rawContent;
  }
  if (Array.isArray(rawContent)) {
    return rawContent
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('');
  }
  return '';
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

    const formattedMessages = options.messages.map((m) => {
      if (!m.images || m.images.length === 0) {
        return { role: m.role, content: m.content };
      }
      return {
        role: m.role,
        content: [
          ...(m.content ? [{ type: 'text', text: m.content }] : []),
          ...m.images.map((img) => ({
            type: 'image_url',
            image_url: { url: `data:${img.mimeType};base64,${img.dataBase64}` },
          })),
        ],
      };
    });

    const { response, clear, resetTimeout, didTimeout } = await fetchStreamWithTimeout(
      `${profile.baseUrl}/chat/completions`,
      {
        method: 'POST',
        headers: buildHeaders(profile, apiKey, 'application/json'),
        body: JSON.stringify({
          model,
          messages: formattedMessages,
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

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      let emitted = 0;

      if (contentType.includes('application/json') && !contentType.includes('event-stream')) {
        const raw = await response.text();
        const parsed = JSON.parse(raw) as Parameters<typeof extractOpenAiContent>[0];
        const text = extractOpenAiContent(parsed);
        if (text) {
          emitted += 1;
          options.onChunk(text);
        }
      } else {
        await readSseDataLines(
          response.body,
          (data) => {
            if (data === '[DONE]') {
              return;
            }
            let parsed: Parameters<typeof extractOpenAiContent>[0];
            try {
              parsed = JSON.parse(data) as Parameters<typeof extractOpenAiContent>[0];
            } catch {
              return;
            }
            const chunk = extractOpenAiContent(parsed);
            if (chunk) {
              emitted += 1;
              options.onChunk(chunk);
            }
          },
          resetTimeout,
        );
      }

      if (emitted === 0) {
        throw new Error(
          `Respons kosong dari "${profile.label}" (model: ${model}, content-type: ${contentType || 'tidak diketahui'}). Pastikan model mendukung chat completions.`,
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
