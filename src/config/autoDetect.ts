import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as vscode from 'vscode';
import type {
  DetectedConfigCandidate,
  ProviderProfile,
  ProviderType,
} from '../shared/providers';
import { buildKeyHint, normalizeBaseUrl } from './apiConfigManager';

export interface InternalDetectedCandidate extends DetectedConfigCandidate {
  apiKey?: string;
}

interface EnvRule {
  envVars: string[];
  label: string;
  type: ProviderType;
  baseUrl: string;
  defaultModel: string;
}

const ENV_RULES: EnvRule[] = [
  {
    envVars: ['XAI_API_KEY'],
    label: 'xAI (Grok)',
    type: 'openai-compatible',
    baseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-3-mini',
  },
  {
    envVars: ['OPENAI_API_KEY'],
    label: 'OpenAI',
    type: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
  },
  {
    envVars: ['OPENROUTER_API_KEY'],
    label: 'OpenRouter',
    type: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
  },
  {
    envVars: ['DEEPSEEK_API_KEY'],
    label: 'DeepSeek',
    type: 'openai-compatible',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
  },
  {
    envVars: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    label: 'Google Gemini',
    type: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
  },
  {
    envVars: ['ANTHROPIC_API_KEY'],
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

async function probeOllama(baseUrl: string): Promise<{ ok: boolean; firstModel?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const response = await fetch(`${baseUrl}/api/tags`, { signal: controller.signal });
    if (!response.ok) {
      return { ok: false };
    }
    const data = (await response.json()) as { models?: Array<{ name?: string }> };
    const firstModel = data.models?.find((m) => typeof m.name === 'string')?.name;
    return { ok: true, firstModel };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function detectProviderConfigs(
  existingProviders: ProviderProfile[],
): Promise<InternalDetectedCandidate[]> {
  const dotEnv = await readWorkspaceDotEnv();
  const candidates: InternalDetectedCandidate[] = [];

  const hasExisting = (type: ProviderType, baseUrl: string) =>
    existingProviders.some(
      (p) => p.type === type && p.baseUrl.toLowerCase() === baseUrl.toLowerCase(),
    );

  for (const rule of ENV_RULES) {
    let foundKey: string | undefined;
    let source: string | undefined;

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

    if (foundKey && source) {
      candidates.push({
        candidateId: `env:${rule.type}:${rule.baseUrl}`,
        label: rule.label,
        type: rule.type,
        baseUrl: rule.baseUrl,
        defaultModel: rule.defaultModel,
        source,
        requiresApiKey: true,
        keyHint: buildKeyHint(foundKey),
        alreadyExists: hasExisting(rule.type, rule.baseUrl),
        apiKey: foundKey,
      });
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
    candidates.push({
      candidateId: `ollama:${ollamaUrl}`,
      label: 'Ollama (Lokal)',
      type: 'ollama',
      baseUrl: ollamaUrl,
      defaultModel: ollamaProbe.firstModel ?? 'qwen2.5-coder:7b',
      source: 'Server lokal terdeteksi',
      requiresApiKey: false,
      alreadyExists: hasExisting('ollama', ollamaUrl),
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
