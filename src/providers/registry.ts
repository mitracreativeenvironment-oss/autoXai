import type { ProviderType } from '../shared/providers';
import { AnthropicAdapter } from './anthropicAdapter';
import { GeminiAdapter } from './geminiAdapter';
import { OllamaAdapter } from './ollamaAdapter';
import { OpenAiCompatibleAdapter } from './openaiCompatibleAdapter';
import type { ProviderAdapter } from './types';

const adapters: Record<ProviderType, ProviderAdapter> = {
  'openai-compatible': new OpenAiCompatibleAdapter(),
  gemini: new GeminiAdapter(),
  anthropic: new AnthropicAdapter(),
  ollama: new OllamaAdapter(),
};

export function getProviderAdapter(type: ProviderType): ProviderAdapter {
  return adapters[type];
}
