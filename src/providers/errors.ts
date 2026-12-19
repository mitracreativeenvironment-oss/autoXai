import type { ProviderErrorKind, ProviderRequestError } from './types';

function makeError(
  kind: ProviderErrorKind,
  message: string,
  options: { statusCode?: number; retryable: boolean; cooldownMs: number },
): ProviderRequestError {
  const err = new Error(message) as ProviderRequestError;
  err.name = 'ProviderRequestError';
  err.kind = kind;
  err.statusCode = options.statusCode;
  err.retryable = options.retryable;
  err.cooldownMs = options.cooldownMs;
  return err;
}

export function parseRetryAfterMs(headerValue: string | null): number | undefined {
  if (!headerValue) {
    return undefined;
  }
  const seconds = Number(headerValue.trim());
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, 10 * 60_000);
  }
  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) {
    const diff = dateMs - Date.now();
    if (diff > 0) {
      return Math.min(diff, 10 * 60_000);
    }
  }
  return undefined;
}

export function extractErrorMessage(rawBody: string, fallback: string): string {
  const trimmed = rawBody.trim();
  if (!trimmed) {
    return fallback;
  }
  try {
    const parsed = JSON.parse(trimmed) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error.trim().slice(0, 220);
    }
    if (
      parsed.error &&
      typeof parsed.error === 'object' &&
      typeof parsed.error.message === 'string' &&
      parsed.error.message.trim()
    ) {
      return parsed.error.message.trim().slice(0, 220);
    }
    if (typeof parsed.message === 'string' && parsed.message.trim()) {
      return parsed.message.trim().slice(0, 220);
    }
  } catch {
    // Plain-text body fallback below
  }
  return trimmed.replace(/\s+/g, ' ').slice(0, 220);
}

export function classifyHttpError(
  statusCode: number,
  rawBody: string,
  retryAfterHeader: string | null = null,
): ProviderRequestError {
  const detail = extractErrorMessage(rawBody, `HTTP ${statusCode}`);
  const lower = detail.toLowerCase();

  if (statusCode === 401 || statusCode === 403) {
    return makeError(
      'auth',
      `Autentikasi gagal (${statusCode}): periksa API key. ${detail}`,
      { statusCode, retryable: true, cooldownMs: 5 * 60_000 },
    );
  }

  if (
    statusCode === 402 ||
    lower.includes('insufficient_quota') ||
    lower.includes('credit balance') ||
    lower.includes('billing') ||
    lower.includes('quota')
  ) {
    return makeError('quota', `Kuota/saldo habis (${statusCode}): ${detail}`, {
      statusCode,
      retryable: true,
      cooldownMs: 5 * 60_000,
    });
  }

  if (statusCode === 429) {
    const retryAfter = parseRetryAfterMs(retryAfterHeader) ?? 60_000;
    return makeError('rate_limit', `Rate limit tercapai (429): ${detail}`, {
      statusCode,
      retryable: true,
      cooldownMs: retryAfter,
    });
  }

  if (statusCode === 404) {
    return makeError('not_found', `Endpoint atau model tidak ditemukan (404): ${detail}`, {
      statusCode,
      retryable: true,
      cooldownMs: 2 * 60_000,
    });
  }

  if (statusCode >= 500) {
    return makeError('server', `Gangguan server provider (${statusCode}): ${detail}`, {
      statusCode,
      retryable: true,
      cooldownMs: 30_000,
    });
  }

  if (statusCode === 400) {
    if (/(image|vision|multimodal|unsupported.*media|does not support.*image)/i.test(lower)) {
      return makeError(
        'bad_request',
        `Model ini tidak mendukung input gambar/vision (400): ${detail}`,
        { statusCode, retryable: true, cooldownMs: 0 },
      );
    }
    return makeError('bad_request', `Permintaan ditolak (400): ${detail}`, {
      statusCode,
      retryable: false,
      cooldownMs: 0,
    });
  }

  return makeError('unknown', `Error HTTP ${statusCode}: ${detail}`, {
    statusCode,
    retryable: statusCode >= 408,
    cooldownMs: 30_000,
  });
}

export function classifyUnknownError(err: unknown, timeoutMs: number): ProviderRequestError {
  if (err && typeof err === 'object' && (err as ProviderRequestError).name === 'ProviderRequestError') {
    return err as ProviderRequestError;
  }

  if (err instanceof Error && err.name === 'AbortError') {
    return makeError(
      'timeout',
      `Koneksi timeout setelah ${Math.round(timeoutMs / 1000)} detik.`,
      { retryable: true, cooldownMs: 30_000 },
    );
  }

  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();
  if (
    lower.includes('fetch failed') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('etimedout') ||
    lower.includes('network')
  ) {
    return makeError('network', `Gagal terhubung ke endpoint: ${message}`, {
      retryable: true,
      cooldownMs: 30_000,
    });
  }

  return makeError('unknown', message || 'Kesalahan tidak diketahui.', {
    retryable: true,
    cooldownMs: 30_000,
  });
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    throw classifyUnknownError(err, timeoutMs);
  } finally {
    clearTimeout(timer);
  }
}
