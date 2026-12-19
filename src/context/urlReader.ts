import { sanitizeMemoryText } from '../memory/privacy';

const MAX_URL_RESPONSE_BYTES = 120_000;
const MAX_EXTRACTED_CHARS = 10_000;
const MAX_URLS_PER_PROMPT = 3;
const FETCH_TIMEOUT_MS = 12_000;

function isPrivateIpv4(host: string): boolean {
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) {
    return false;
  }
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (a === 10 || a === 127 || a === 0) {
    return true;
  }
  if (a === 169 && b === 254) {
    return true;
  }
  if (a === 172 && b >= 16 && b <= 31) {
    return true;
  }
  if (a === 192 && b === 168) {
    return true;
  }
  return false;
}

export function validatePublicHttpsUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`URL tidak valid: ${rawUrl}`);
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Demi keamanan, hanya URL publik https:// yang diizinkan.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    isPrivateIpv4(host)
  ) {
    throw new Error(`Host lokal/privat diblokir demi keamanan SSRF: ${host}`);
  }

  return parsed;
}

export function toRawGitHubUrl(url: URL): string {
  if (url.hostname.toLowerCase() === 'github.com') {
    const blobMatch = url.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
    if (blobMatch) {
      return `https://raw.githubusercontent.com/${blobMatch[1]}/${blobMatch[2]}/${blobMatch[3]}`;
    }
  }
  return url.toString();
}

function htmlToReadableText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<\/?(p|div|br|li|h[1-6]|tr|pre|code|section|article)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface FetchedUrlContext {
  url: string;
  content: string;
}

export async function fetchUrlReferences(input: string): Promise<{
  refs: FetchedUrlContext[];
  warnings: string[];
}> {
  const urlMatches = input.match(/https?:\/\/[^\s<>)"']+/gi);
  if (!urlMatches) {
    return { refs: [], warnings: [] };
  }

  const uniqueUrls = Array.from(
    new Set(urlMatches.map((u) => u.replace(/[.,;:!?)]+$/, ''))),
  ).slice(0, MAX_URLS_PER_PROMPT);

  const refs: FetchedUrlContext[] = [];
  const warnings: string[] = [];

  for (const raw of uniqueUrls) {
    let validUrl: URL;
    try {
      validUrl = validatePublicHttpsUrl(raw);
    } catch (err) {
      warnings.push(err instanceof Error ? err.message : `URL dilewati: ${raw}`);
      continue;
    }

    const fetchTarget = toRawGitHubUrl(validUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(fetchTarget, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          'User-Agent': 'autoXai/1.4.0 (+reference-reader)',
          Accept: 'text/plain, text/markdown, text/html, application/json;q=0.9',
        },
      });
      if (!response.ok) {
        warnings.push(`Gagal membaca ${raw} (HTTP ${response.status}).`);
        continue;
      }

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      if (
        !contentType.includes('text/') &&
        !contentType.includes('json') &&
        !contentType.includes('xml') &&
        contentType !== ''
      ) {
        warnings.push(`URL ${raw} dilewati (konten non-teks: ${contentType}).`);
        continue;
      }

      const buf = Buffer.from(await response.arrayBuffer());
      const sliced = buf.subarray(0, MAX_URL_RESPONSE_BYTES).toString('utf8');
      const readable = contentType.includes('html') ? htmlToReadableText(sliced) : sliced.trim();
      const sanitized = sanitizeMemoryText(readable).slice(0, MAX_EXTRACTED_CHARS);

      if (sanitized) {
        refs.push({
          url: raw,
          content: sanitized,
        });
      }
    } catch {
      warnings.push(`Tidak dapat mengambil isi dari ${raw} (timeout atau jaringan).`);
    } finally {
      clearTimeout(timer);
    }
  }

  return { refs, warnings };
}
