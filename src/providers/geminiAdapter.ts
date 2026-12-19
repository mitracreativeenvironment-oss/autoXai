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
    headers['x-goog-api-key'] = apiKey;
  }
  return headers;
}

interface GeminiResponsePayload {
  error?: { message?: string };
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
}

function extractGeminiTexts(parsed: GeminiResponsePayload): string[] {
  if (parsed.error) {
    throw new Error(`Error dari Gemini: ${parsed.error.message || JSON.stringify(parsed.error)}`);
  }
  const parts = parsed.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) {
    return [];
  }
  return parts
    .map((part) => (typeof part.text === 'string' ? part.text : ''))
    .filter(Boolean);
}

export class GeminiAdapter implements ProviderAdapter {
  public readonly type = 'gemini' as const;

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
    const payload = (await response.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const names = Array.isArray(payload.models)
      ? payload.models
          .filter((m) => {
            if (!m.supportedGenerationMethods || m.supportedGenerationMethods.length === 0) {
              return true;
            }
            return m.supportedGenerationMethods.includes('generateContent');
          })
          .map((m) => (typeof m.name === 'string' ? m.name.replace(/^models\//, '').trim() : ''))
          .filter(Boolean)
      : [];
    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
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
          message: 'API key Gemini belum diisi.',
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
        message: `Terhubung ke Gemini (${latencyMs} ms). ${models.length} model ditemukan.`,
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
    const model = (options.model?.trim() || profile.defaultModel.trim()).replace(/^models\//, '');
    if (!model) {
      throw new Error(`Model default belum diatur untuk provider "${profile.label}".`);
    }

    const systemTexts = options.messages
      .filter((m) => m.role === 'system' && m.content.trim())
      .map((m) => m.content.trim());

    const contents = options.messages
      .filter((m) => m.role !== 'system')
      .map((m) => {
        const parts: Array<Record<string, unknown>> = [];
        if (m.content) {
          parts.push({ text: m.content });
        }
        if (m.images && m.images.length > 0) {
          for (const img of m.images) {
            parts.push({
              inlineData: {
                mimeType: img.mimeType,
                data: img.dataBase64,
              },
            });
          }
        }
        if (m.videos && m.videos.length > 0) {
          for (const vid of m.videos) {
            parts.push({
              inlineData: {
                mimeType: vid.mimeType,
                data: vid.dataBase64,
              },
            });
          }
        }
        return {
          role: m.role === 'assistant' ? 'model' : 'user',
          parts,
        };
      });

    const payload: Record<string, unknown> = { contents };
    if (systemTexts.length > 0) {
      payload.systemInstruction = {
        parts: [{ text: systemTexts.join('\n\n') }],
      };
    }

    const { response, clear, resetTimeout, didTimeout } = await fetchStreamWithTimeout(
      `${profile.baseUrl}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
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
        throw new Error('Respons streaming kosong dari Gemini.');
      }

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      let emitted = 0;

      if (contentType.includes('application/json') && !contentType.includes('event-stream')) {
        const parsed = JSON.parse(await response.text()) as
          | GeminiResponsePayload
          | GeminiResponsePayload[];
        const items = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of items) {
          for (const text of extractGeminiTexts(item)) {
            emitted += 1;
            options.onChunk(text);
          }
        }
      } else {
        await readSseDataLines(
          response.body,
          (data) => {
            let parsed: GeminiResponsePayload;
            try {
              parsed = JSON.parse(data) as GeminiResponsePayload;
            } catch {
              return;
            }
            for (const text of extractGeminiTexts(parsed)) {
              emitted += 1;
              options.onChunk(text);
            }
          },
          resetTimeout,
        );
      }

      if (emitted === 0) {
        throw new Error(
          `Respons kosong dari Gemini (model: ${model}, content-type: ${contentType || 'tidak diketahui'}).`,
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
