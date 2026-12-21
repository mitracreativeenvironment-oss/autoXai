export type ProviderType = 'openai-compatible' | 'gemini' | 'anthropic' | 'ollama';

export type ProviderCapability = 'text' | 'code' | 'vision' | 'video' | 'reasoning';

export type ProviderRole = 'orchestrator' | 'worker';

export const ALL_PROVIDER_CAPABILITIES: ProviderCapability[] = [
  'text',
  'code',
  'vision',
  'video',
  'reasoning',
];

export function inferDefaultCapabilities(
  type: ProviderType,
  modelName = '',
): ProviderCapability[] {
  const m = modelName.toLowerCase();
  const caps = new Set<ProviderCapability>(['text', 'code']);

  if (type === 'gemini') {
    caps.add('vision');
    caps.add('video');
    caps.add('reasoning');
    return Array.from(caps);
  }

  if (type === 'anthropic') {
    caps.add('vision');
    caps.add('reasoning');
    return Array.from(caps);
  }

  if (type === 'ollama') {
    if (/(llava|vision|vl\b|gemma3|minicpm-v|pixtral|moondream|bakllava)/.test(m)) {
      caps.add('vision');
    }
    if (/(qwen3|r1|deepseek-r|qwq|think|reason)/.test(m)) {
      caps.add('reasoning');
    }
    return Array.from(caps);
  }

  // openai-compatible
  if (/(gpt-4o|gpt-4\.1|gpt-5|claude|gemini|vision|vl\b|grok-2-vision|grok-3|grok-4|pixtral)/.test(m)) {
    caps.add('vision');
  }
  if (/(gemini)/.test(m)) {
    caps.add('video');
  }
  if (/(o1|o3|o4|r1|reason|think|claude|gemini|grok-3|grok-4|qwen3)/.test(m)) {
    caps.add('reasoning');
  }
  return Array.from(caps);
}

export function inferDefaultRole(type: ProviderType, modelName = ''): ProviderRole {
  if (type === 'ollama') {
    return 'worker';
  }
  const m = modelName.toLowerCase();
  if (/(mini|flash|haiku)/.test(m)) {
    return 'orchestrator';
  }
  return 'orchestrator';
}

export interface ProviderTestResult {
  ok: boolean;
  latencyMs: number;
  statusCode?: number;
  message: string;
  models: string[];
  testedAt: string;
}

export interface ProviderProfile {
  id: string;
  label: string;
  type: ProviderType;
  baseUrl: string;
  defaultModel: string;
  models: string[];
  enabled: boolean;
  priority: number;
  timeoutMs: number;
  customHeaders: Record<string, string>;
  capabilities: ProviderCapability[];
  role: ProviderRole;
  hasApiKey: boolean;
  apiKeyHint?: string;
  lastTest?: ProviderTestResult;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderInput {
  id?: string;
  label: string;
  type: ProviderType;
  baseUrl: string;
  apiKey?: string;
  clearApiKey?: boolean;
  defaultModel: string;
  models?: string[];
  enabled?: boolean;
  timeoutMs?: number;
  customHeaders?: Record<string, string>;
  capabilities?: ProviderCapability[];
  role?: ProviderRole;
}

export interface ProviderPreset {
  id: string;
  label: string;
  type: ProviderType;
  baseUrl: string;
  defaultModel: string;
  requiresApiKey: boolean;
  note: string;
  defaultCapabilities?: ProviderCapability[];
  defaultRole?: ProviderRole;
}

export interface DetectedConfigCandidate {
  candidateId: string;
  label: string;
  type: ProviderType;
  baseUrl: string;
  defaultModel: string;
  source: string;
  requiresApiKey: boolean;
  keyHint?: string;
  alreadyExists: boolean;
  models?: string[];
  providerId?: string;
  enabled?: boolean;
}

export interface FailoverEvent {
  id: string;
  timestamp: string;
  fromProviderId: string;
  fromLabel: string;
  fromModel: string;
  toProviderId?: string;
  toLabel?: string;
  toModel?: string;
  reason: string;
  statusCode?: number;
}

export interface ProviderCooldownInfo {
  providerId: string;
  untilTimestamp: number;
  reason: string;
  statusCode?: number;
}

export interface ProviderFailoverStats {
  providerId: string;
  label: string;
  successCount: number;
  failureCount: number;
  failoverOutCount: number;
  failoverInCount: number;
  totalLatencyMs: number;
  avgLatencyMs: number;
  lastUsedAt?: string;
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'xai-grok',
    label: 'xAI (Grok)',
    type: 'openai-compatible',
    baseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-3-mini',
    requiresApiKey: true,
    note: 'OpenAI-compatible native endpoint xAI',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    type: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    requiresApiKey: true,
    note: 'OpenAI Chat Completions API',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    type: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
    requiresApiKey: true,
    note: 'Aggregator multi-model OpenAI-compatible',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    type: 'openai-compatible',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    requiresApiKey: true,
    note: 'DeepSeek Chat Completions API',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    type: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    requiresApiKey: true,
    note: 'Adapter native Google Gemini API',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    type: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-sonnet-4-20250514',
    requiresApiKey: true,
    note: 'Adapter native Anthropic Messages API',
  },
  {
    id: 'ollama',
    label: 'Ollama (Lokal)',
    type: 'ollama',
    baseUrl: 'http://127.0.0.1:11434',
    defaultModel: 'qwen2.5-coder:7b',
    requiresApiKey: false,
    note: 'Adapter native Ollama lokal (tanpa API key)',
  },
  {
    id: 'custom-openai',
    label: 'Custom OpenAI-Compatible',
    type: 'openai-compatible',
    baseUrl: 'https://api.example.com/v1',
    defaultModel: '',
    requiresApiKey: true,
    note: 'Endpoint proxy atau self-hosted kompatibel OpenAI',
  },
];
