import type { ProviderTestResult } from '../shared/providers';
import { classifyHttpError, classifyUnknownError, fetchWithTimeout } from './errors';
import { fetchStreamWithTimeout, readNdjsonLines } from './streamHelpers';
import type { AdapterProfile, ProviderAdapter, StreamChatOptions } from './types';

function buildHeaders(
  profile: AdapterProfile,
  apiKey?: string,
  contentType?: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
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

export class OllamaAdapter implements ProviderAdapter {
  public readonly type = 'ollama' as const;

  public async listModels(profile: AdapterProfile, apiKey?: string): Promise<string[]> {
    const response = await fetchWithTimeout(
      `${profile.baseUrl}/api/tags`,
      { method: 'GET', headers: buildHeaders(profile, apiKey) },
      profile.timeoutMs,
    );
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw classifyHttpError(response.status, body, response.headers.get('retry-after'));
    }
    const payload = (await response.json()) as { models?: Array<{ name?: string }> };
    const names = Array.isArray(payload.models)
      ? payload.models
          .map((item) => (typeof item.name === 'string' ? item.name.trim() : ''))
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
      const models = await this.listModels(profile, apiKey);
      const latencyMs = Date.now() - started;
      const modelInfo =
        models.length > 0
          ? `${models.length} model lokal tersedia.`
          : 'Server aktif, belum ada model terpasang (jalankan `ollama pull`).';
      return {
        ok: true,
        latencyMs,
        statusCode: 200,
        message: `Terhubung ke Ollama (${latencyMs} ms). ${modelInfo}`,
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
      throw new Error(`Model default belum diatur untuk provider Ollama "${profile.label}".`);
    }

    const { response, clear } = await fetchStreamWithTimeout(
      `${profile.baseUrl}/api/chat`,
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
        throw new Error('Respons streaming kosong dari Ollama.');
      }

      await readNdjsonLines(response.body, (line) => {
        try {
          const parsed = JSON.parse(line) as {
            message?: { content?: string };
            error?: string;
          };
          if (parsed.error) {
            throw new Error(parsed.error);
          }
          if (parsed.message?.content) {
            options.onChunk(parsed.message.content);
          }
        } catch (err) {
          if (err instanceof SyntaxError) {
            return;
          }
          throw err;
        }
      });

      return { model };
    } finally {
      clear();
    }
  }
}
