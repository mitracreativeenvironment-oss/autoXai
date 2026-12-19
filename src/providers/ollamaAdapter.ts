import type { ProviderTestResult } from '../shared/providers';
import { classifyHttpError, classifyUnknownError, fetchWithTimeout } from './errors';
import { fetchStreamWithTimeout, readNdjsonLines } from './streamHelpers';
import type { AdapterProfile, ProviderAdapter, StreamChatOptions } from './types';

const MIN_OLLAMA_CHAT_TIMEOUT_MS = 180_000;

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

    const effectiveTimeoutMs = Math.max(profile.timeoutMs, MIN_OLLAMA_CHAT_TIMEOUT_MS);

    const formattedMessages = options.messages.map((m) => {
      if (!m.images || m.images.length === 0) {
        return { role: m.role, content: m.content };
      }
      return {
        role: m.role,
        content: m.content,
        images: m.images.map((img) => img.dataBase64),
      };
    });

    const { response, clear, resetTimeout, didTimeout } = await fetchStreamWithTimeout(
      `${profile.baseUrl}/api/chat`,
      {
        method: 'POST',
        headers: buildHeaders(profile, apiKey, 'application/json'),
        body: JSON.stringify({
          model,
          messages: formattedMessages,
          stream: true,
        }),
      },
      effectiveTimeoutMs,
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

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      let emitted = 0;
      let inThinkBlock = false;

      const emitThinking = (thinkingText: string) => {
        if (!inThinkBlock) {
          inThinkBlock = true;
          options.onChunk('<think>\n');
        }
        emitted += 1;
        options.onChunk(thinkingText);
      };

      const closeThinkIfOpen = () => {
        if (inThinkBlock) {
          inThinkBlock = false;
          options.onChunk('\n</think>\n\n');
        }
      };

      if (contentType.includes('application/json') && !contentType.includes('ndjson')) {
        const parsed = JSON.parse(await response.text()) as {
          message?: { content?: string; thinking?: string };
          error?: string;
        };
        if (parsed.error) {
          throw new Error(parsed.error);
        }
        if (parsed.message?.thinking) {
          emitThinking(parsed.message.thinking);
          closeThinkIfOpen();
        }
        if (parsed.message?.content) {
          emitted += 1;
          options.onChunk(parsed.message.content);
        }
      } else {
        await readNdjsonLines(
          response.body,
          (line) => {
            let parsed: {
              message?: { content?: string; thinking?: string };
              error?: string;
            };
            try {
              parsed = JSON.parse(line) as typeof parsed;
            } catch {
              return;
            }
            if (parsed.error) {
              throw new Error(parsed.error);
            }
            if (parsed.message?.thinking) {
              emitThinking(parsed.message.thinking);
            }
            if (parsed.message?.content) {
              closeThinkIfOpen();
              emitted += 1;
              options.onChunk(parsed.message.content);
            }
          },
          resetTimeout,
        );
        closeThinkIfOpen();
      }

      if (emitted === 0) {
        throw new Error(
          `Respons kosong dari Ollama (model: ${model}). Pastikan model sudah terpasang dengan \`ollama pull ${model}\`.`,
        );
      }

      return { model };
    } catch (err) {
      if (options.signal?.aborted && !didTimeout()) {
        throw err;
      }
      throw classifyUnknownError(err, effectiveTimeoutMs);
    } finally {
      clear();
    }
  }
}
