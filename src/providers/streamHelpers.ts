import { classifyUnknownError } from './errors';

export function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

export async function fetchStreamWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<{ response: Response; clear: () => void; combinedSignal: AbortSignal }> {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const clear = () => {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  };

  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    return { response, clear, combinedSignal: controller.signal };
  } catch (err) {
    clear();
    if (externalSignal?.aborted && !timedOut) {
      const cancelErr = new Error('Permintaan dibatalkan oleh pengguna.');
      cancelErr.name = 'AbortError';
      throw cancelErr;
    }
    throw classifyUnknownError(err, timeoutMs);
  }
}

export async function readSseDataLines(
  body: ReadableStream<Uint8Array>,
  onData: (data: string) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(':')) {
          continue;
        }
        if (trimmed.startsWith('data:')) {
          const data = trimmed.slice(5).trim();
          if (data) {
            onData(data);
          }
        }
      }
    }

    const tail = buffer.trim();
    if (tail.startsWith('data:')) {
      const data = tail.slice(5).trim();
      if (data) {
        onData(data);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export async function readNdjsonLines(
  body: ReadableStream<Uint8Array>,
  onJsonLine: (line: string) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) {
          onJsonLine(trimmed);
        }
      }
    }

    const tail = buffer.trim();
    if (tail) {
      onJsonLine(tail);
    }
  } finally {
    reader.releaseLock();
  }
}
