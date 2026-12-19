import type { ProviderProfile, ProviderTestResult, ProviderType } from '../shared/providers';

export type ProviderErrorKind =
  | 'rate_limit'
  | 'quota'
  | 'server'
  | 'timeout'
  | 'network'
  | 'auth'
  | 'not_found'
  | 'bad_request'
  | 'unknown';

export interface ProviderRequestError extends Error {
  kind: ProviderErrorKind;
  statusCode?: number;
  retryable: boolean;
  cooldownMs: number;
}

export interface AdapterProfile {
  label: string;
  type: ProviderType;
  baseUrl: string;
  defaultModel: string;
  timeoutMs: number;
  customHeaders: Record<string, string>;
}

export interface LlmImagePart {
  mimeType: string;
  dataBase64: string;
}

export interface LlmVideoPart {
  mimeType: string;
  dataBase64: string;
}

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  images?: LlmImagePart[];
  videos?: LlmVideoPart[];
}

export interface StreamChatOptions {
  messages: LlmMessage[];
  model?: string;
  signal?: AbortSignal;
  onChunk: (text: string) => void;
}

export interface ProviderAdapter {
  readonly type: ProviderType;
  testConnection(profile: AdapterProfile, apiKey?: string): Promise<ProviderTestResult>;
  listModels(profile: AdapterProfile, apiKey?: string): Promise<string[]>;
  streamChat(
    profile: AdapterProfile,
    options: StreamChatOptions,
    apiKey?: string,
  ): Promise<{ model: string }>;
}

export function toAdapterProfile(profile: ProviderProfile): AdapterProfile {
  return {
    label: profile.label,
    type: profile.type,
    baseUrl: profile.baseUrl,
    defaultModel: profile.defaultModel,
    timeoutMs: profile.timeoutMs,
    customHeaders: profile.customHeaders,
  };
}
