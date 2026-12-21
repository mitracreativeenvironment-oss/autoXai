import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as vscode from 'vscode';
import type {
  DetectedConfigCandidate,
  ProviderInput,
  ProviderProfile,
  ProviderType,
} from '../shared/providers';
import { buildKeyHint, normalizeBaseUrl } from './apiConfigManager';
import { getProviderAdapter } from '../providers/registry';
import { toAdapterProfile } from '../providers/types';

export interface InternalDetectedCandidate extends DetectedConfigCandidate {
  apiKey?: string;
}

interface EnvRule {
  envVars: string[];
  baseUrlEnvVars?: string[];
  label: string;
  type: ProviderType;
  baseUrl: string;
  defaultModel: string;
}

const ENV_RULES: EnvRule[] = [
  {
    envVars: ['XAI_API_KEY'],
    baseUrlEnvVars: ['XAI_BASE_URL'],
    label: 'xAI (Grok)',
    type: 'openai-compatible',
    baseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-3-mini',
  },
  {
    envVars: ['OPENAI_API_KEY'],
    baseUrlEnvVars: ['OPENAI_BASE_URL'],
    label: 'OpenAI',
    type: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
  },
  {
    envVars: ['OPENROUTER_API_KEY'],
    baseUrlEnvVars: ['OPENROUTER_BASE_URL'],
    label: 'OpenRouter',
    type: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
  },
  {
    envVars: ['DEEPSEEK_API_KEY'],
    baseUrlEnvVars: ['DEEPSEEK_BASE_URL'],
    label: 'DeepSeek',
    type: 'openai-compatible',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
  },
  {
    envVars: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    baseUrlEnvVars: ['GEMINI_BASE_URL', 'GOOGLE_GENAI_BASE_URL'],
    label: 'Google Gemini',
    type: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
  },
  {
    envVars: ['ANTHROPIC_API_KEY'],
    baseUrlEnvVars: ['ANTHROPIC_BASE_URL'],
    label: 'Anthropic Claude',
    type: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-3-5-sonnet-latest',
  },
];

function parseDotEnv(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim().replace(/^export\s+/, '');
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && value) {
      result[key] = value;
    }
  }
  return result;
}

async function readWorkspaceDotEnv(): Promise<Record<string, string>> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    return {};
  }
  try {
    const envPath = join(folder.uri.fsPath, '.env');
    const content = await readFile(envPath, 'utf8');
    return parseDotEnv(content);
  } catch {
    return {};
  }
}

interface ProbeResult {
  ok: boolean;
  models: string[];
  error?: string;
}

type ApiKeyResolver = (providerId: string) => Promise<string | undefined>;

function uniqueModels(models: Array<string | null | undefined>): string[] {
  const map = new Map<string, string>();
  for (const model of models) {
    const trimmed = model?.trim();
    if (trimmed) {
      map.set(trimmed, trimmed);
    }
  }
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
}

function withDefault(models: string[] | undefined, defaultModel: string): string[] {
  return uniqueModels([...(models ?? []), defaultModel]);
}

function mergeModels(existing: string[] | undefined, discovered: string[]): string[] {
  return uniqueModels([...(existing ?? []), ...discovered]);
}

function isLocalBaseUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname;
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host === 'host.docker.internal'
    );
  } catch {
    return false;
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function probeOllama(baseUrl: string): Promise<ProbeResult> {
  try {
    const response = await fetchWithTimeout(`${baseUrl}/api/tags`, { method: 'GET' }, 2500);
    if (!response.ok) {
      return { ok: false, models: [], error: `HTTP ${response.status}` };
    }
    const data = (await response.json()) as { models?: Array<{ name?: string }> };
    const models = uniqueModels((data.models ?? []).map((model) => model?.name));
    return {
      ok: models.length > 0,
      models,
      error: models.length === 0 ? 'Daftar model kosong' : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      models: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function probeOpenAICompatible(
  baseUrl: string,
  apiKey?: string,
  timeoutMs = 2500,
): Promise<ProbeResult> {
  try {
    const headers: Record<string, string> = {};
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    const response = await fetchWithTimeout(`${baseUrl}/models`, { method: 'GET', headers }, timeoutMs);
    if (!response.ok) {
      return { ok: false, models: [], error: `HTTP ${response.status}` };
    }
    const data = (await response.json()) as { data?: Array<{ id?: string }> };
    const models = uniqueModels((data.data ?? []).map((model) => model?.id));
    return {
      ok: models.length > 0,
      models,
      error: models.length === 0 ? 'Daftar model kosong' : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      models: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function syntheticProfile(
  label: string,
  type: ProviderType,
  baseUrl: string,
  defaultModel: string,
  timeoutMs: number,
): ProviderProfile {
  const now = new Date().toISOString();
  return {
    id: 'auto-detect',
    label,
    type,
    baseUrl,
    defaultModel,
    models: [defaultModel],
    enabled: true,
    priority: 0,
    timeoutMs,
    customHeaders: {},
    capabilities: [],
    role: 'worker',
    hasApiKey: false,
    createdAt: now,
    updatedAt: now,
  };
}

async function listModelsWithTimeout(
  profile: ProviderProfile,
  apiKey: string | undefined,
  timeoutMs: number,
): Promise<string[]> {
  const probeProfile = { ...toAdapterProfile(profile), timeoutMs };
  return getProviderAdapter(profile.type).listModels(probeProfile, apiKey);
}

async function refreshExistingProvider(
  provider: ProviderProfile,
  getApiKey?: ApiKeyResolver,
): Promise<{ models: string[]; ok: boolean; error?: string }> {
  try {
    const apiKey = provider.hasApiKey && getApiKey ? await getApiKey(provider.id) : undefined;
    const models = await listModelsWithTimeout(
      provider,
      apiKey,
      Math.min(provider.timeoutMs, 8000),
    );
    return {
      models: withDefault(mergeModels(provider.models, models), provider.defaultModel),
      ok: true,
    };
  } catch (err) {
    return {
      models: withDefault(provider.models, provider.defaultModel),
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function combineSource(...sources: string[]): string {
  const unique = sources.filter((source, index, all) => source && all.indexOf(source) === index);
  return unique.join(' + ');
}

function upsertCandidate(
  candidates: InternalDetectedCandidate[],
  candidate: InternalDetectedCandidate,
): void {
  const key = `${candidate.type}|${candidate.baseUrl.toLowerCase()}`;
  const existing = candidates.find(
    (item) => `${item.type}|${item.baseUrl.toLowerCase()}` === key,
  );
  if (!existing) {
    candidates.push(candidate);
    return;
  }

  existing.models = withDefault(
    mergeModels(existing.models, candidate.models ?? []),
    existing.defaultModel,
  );
  existing.defaultModel = existing.defaultModel || candidate.defaultModel;
  existing.providerId = existing.providerId ?? candidate.providerId;
  existing.enabled = existing.enabled ?? candidate.enabled;
  existing.alreadyExists = true;
  existing.source = combineSource(existing.source, candidate.source);
  existing.apiKey = existing.apiKey ?? candidate.apiKey;
  existing.keyHint = existing.keyHint ?? candidate.keyHint;
  existing.requiresApiKey = existing.requiresApiKey || candidate.requiresApiKey;
}

export function candidateToProviderInput(
  candidate: InternalDetectedCandidate,
): ProviderInput {
  const input: ProviderInput = {
    label: candidate.label,
    type: candidate.type,
    baseUrl: candidate.baseUrl,
    defaultModel: candidate.defaultModel,
    enabled: candidate.enabled ?? true,
  };
  if (candidate.models && candidate.models.length > 0) {
    input.models = candidate.models;
  }
  if (candidate.providerId) {
    input.id = candidate.providerId;
  } else if (candidate.apiKey) {
    input.apiKey = candidate.apiKey;
  }
  return input;
}

export async function detectProviderConfigs(
  existingProviders: ProviderProfile[],
  getApiKey?: ApiKeyResolver,
): Promise<InternalDetectedCandidate[]> {
  const dotEnv = await readWorkspaceDotEnv();
  const candidates: InternalDetectedCandidate[] = [];

  const hasExisting = (type: ProviderType, baseUrl: string) =>
    existingProviders.some(
      (p) => p.type === type && p.baseUrl.toLowerCase() === baseUrl.toLowerCase(),
    );

  const existingResults = await Promise.all(
    existingProviders.map(async (provider) => ({
      provider,
      result: await refreshExistingProvider(provider, getApiKey),
    })),
  );

  for (const { provider, result } of existingResults) {
    candidates.push({
      candidateId: `saved:${provider.id}`,
      label: provider.label,
      type: provider.type,
      baseUrl: provider.baseUrl,
      defaultModel: provider.defaultModel,
      source: `Provider tersimpan${provider.enabled ? '' : ' (nonaktif)'}${
        result.ok ? ' · model diperbarui' : ' · model tersimpan'
      }`,
      requiresApiKey: true,
      keyHint: provider.apiKeyHint,
      alreadyExists: true,
      providerId: provider.id,
      enabled: provider.enabled,
      models: result.models,
    });
  }

  for (const rule of ENV_RULES) {
    let foundKey: string | undefined;
    let source: string | undefined;
    let baseUrl = rule.baseUrl;

    const baseUrlEnv = rule.baseUrlEnvVars
      ?.map((envName) => process.env[envName]?.trim() || dotEnv[envName]?.trim())
      .find(Boolean);
    if (baseUrlEnv) {
      try {
        baseUrl = normalizeBaseUrl(baseUrlEnv);
      } catch {
        baseUrl = rule.baseUrl;
      }
    }

    for (const envName of rule.envVars) {
      const fromEnv = process.env[envName]?.trim();
      if (fromEnv) {
        foundKey = fromEnv;
        source = `Environment Variable (${envName})`;
        break;
      }
      const fromDotEnv = dotEnv[envName]?.trim();
      if (fromDotEnv) {
        foundKey = fromDotEnv;
        source = `Workspace .env (${envName})`;
        break;
      }
    }

    if (!foundKey || !source) {
      continue;
    }
    if (hasExisting(rule.type, baseUrl)) {
      continue;
    }

    let models: string[] = [];
    let modelNote = '';
    try {
      const profile = syntheticProfile(rule.label, rule.type, baseUrl, rule.defaultModel, 8000);
      models = await getProviderAdapter(rule.type).listModels(toAdapterProfile(profile), foundKey);
    } catch {
      modelNote = ' · daftar model belum diambil';
    }

    candidates.push({
      candidateId: `env:${rule.type}:${baseUrl}`,
      label: rule.label,
      type: rule.type,
      baseUrl,
      defaultModel: rule.defaultModel,
      source: `${source}${modelNote}`,
      requiresApiKey: true,
      keyHint: buildKeyHint(foundKey),
      alreadyExists: false,
      models: withDefault(models, rule.defaultModel),
      apiKey: foundKey,
    });
  }

  const localEndpoints: Array<{ label: string; baseUrl: string }> = [
    { label: 'LM Studio (Lokal)', baseUrl: 'http://127.0.0.1:1234/v1' },
    { label: 'llama.cpp (Lokal)', baseUrl: 'http://127.0.0.1:8080/v1' },
    { label: 'vLLM (Lokal)', baseUrl: 'http://127.0.0.1:8000/v1' },
  ];

  for (const endpoint of localEndpoints) {
    const probe = await probeOpenAICompatible(endpoint.baseUrl, undefined, 2000);
    if (!probe.ok) {
      continue;
    }
    upsertCandidate(candidates, {
      candidateId: `local:${endpoint.baseUrl}`,
      label: endpoint.label,
      type: 'openai-compatible',
      baseUrl: endpoint.baseUrl,
      defaultModel: probe.models[0],
      source: 'Server lokal terdeteksi',
      requiresApiKey: false,
      alreadyExists: false,
      models: probe.models,
    });
  }

  const customOpenAiBase =
    process.env.OPENAI_BASE_URL?.trim() || dotEnv.OPENAI_BASE_URL?.trim();
  if (customOpenAiBase) {
    try {
      const normalized = normalizeBaseUrl(customOpenAiBase);
      if (isLocalBaseUrl(normalized) && !hasExisting('openai-compatible', normalized)) {
        const key =
          process.env.OPENAI_API_KEY?.trim() || dotEnv.OPENAI_API_KEY?.trim() || undefined;
        const probe = await probeOpenAICompatible(normalized, key, 2500);
        if (probe.ok) {
          upsertCandidate(candidates, {
            candidateId: `local:${normalized}`,
        label: 'OpenAI-compatible (Lokal/Kustom)',
            type: 'openai-compatible',
            baseUrl: normalized,
            defaultModel: probe.models[0],
            source: 'Server lokal terdeteksi',
            requiresApiKey: false,
            alreadyExists: false,
            models: probe.models,
            ...(key ? { apiKey: key } : {}),
          });
        }
      }
    } catch {
      // Abaikan base URL env yang tidak valid.
    }
  }

  let ollamaUrl = 'http://127.0.0.1:11434';
  const rawHost = process.env.OLLAMA_HOST?.trim() || dotEnv.OLLAMA_HOST?.trim();
  if (rawHost) {
    try {
      const withScheme = /^https?:\/\//i.test(rawHost) ? rawHost : `http://${rawHost}`;
      ollamaUrl = normalizeBaseUrl(withScheme);
    } catch {
      ollamaUrl = 'http://127.0.0.1:11434';
    }
  }

  const ollamaProbe = await probeOllama(ollamaUrl);
  if (ollamaProbe.ok) {
    upsertCandidate(candidates, {
      candidateId: `ollama:${ollamaUrl}`,
      label: 'Ollama (Lokal)',
      type: 'ollama',
      baseUrl: ollamaUrl,
      defaultModel: ollamaProbe.models[0],
      source: 'Server lokal terdeteksi',
      requiresApiKey: false,
      alreadyExists: false,
      models: ollamaProbe.models,
    });
  }

  return candidates;
}

export function stripSecretFromCandidate(
  candidate: InternalDetectedCandidate,
): DetectedConfigCandidate {
  const { apiKey: _secret, ...safe } = candidate;
  return safe;
}
