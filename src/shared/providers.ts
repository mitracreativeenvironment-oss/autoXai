export type ProviderType = 'openai-compatible' | 'gemini' | 'anthropic' | 'ollama';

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
}

export interface ProviderPreset {
  id: string;
  label: string;
  type: ProviderType;
  baseUrl: string;
  defaultModel: string;
  requiresApiKey: boolean;
  note: string;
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
    defaultModel: 'claude-3-5-sonnet-latest',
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
