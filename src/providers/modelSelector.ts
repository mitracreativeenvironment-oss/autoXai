import { detectRouteRequirement, rankProvidersForRoute } from './modelRouter';
import type { ProviderProfile } from '../shared/providers';

const NON_CHAT_MODEL_PATTERN =
  /\b(?:image|images|diffusion|flux|wan|video|music|audio|tts|stt|whisper|suno|udio|elevenlabs|speech|asr|embedding|embed|clip|generate|generation)\b/i;
const VISION_MODEL_PATTERN =
  /\b(?:vision|visual|llava|gpt-4o|gpt-4\.1|qwen-?vl|instructable)\b/i;

export function isChatModel(model: string): boolean {
  const lower = model.toLowerCase();
  if (VISION_MODEL_PATTERN.test(lower)) {
    return true;
  }
  return !NON_CHAT_MODEL_PATTERN.test(lower);
}

export function providerChatModels(provider: ProviderProfile): string[] {
  const candidates = [...provider.models, provider.defaultModel];
  const unique = [
    ...new Set(candidates.map((model) => model.trim()).filter(Boolean)),
  ];
  return unique.filter((model) => isChatModel(model));
}

export interface ChatModelTarget {
  provider: ProviderProfile;
  model: string;
  reason: string;
}

export function selectChatModelForProvider(
  provider: ProviderProfile,
  preferredModel?: string,
): string {
  const chatModels = providerChatModels(provider);
  if (chatModels.length === 0) {
    return provider.defaultModel;
  }
  if (preferredModel && chatModels.includes(preferredModel)) {
    return preferredModel;
  }
  if (isChatModel(provider.defaultModel)) {
    return provider.defaultModel;
  }
  return chatModels[0];
}

export function resolveChatTarget(params: {
  providers: ProviderProfile[];
  prompt: string;
  hasImages?: boolean;
  hasVideos?: boolean;
  preferredModel?: string;
}): ChatModelTarget | null {
  try {
    const requirement = detectRouteRequirement({
      prompt: params.prompt,
      hasImages: Boolean(params.hasImages),
      hasVideos: Boolean(params.hasVideos),
    });
    const eligible = rankProvidersForRoute(
      params.providers,
      requirement,
    ).filter((provider) => providerChatModels(provider).length > 0);
    if (eligible.length === 0) {
      return null;
    }

    const provider = eligible[0];
    return {
      provider,
      model: selectChatModelForProvider(provider, params.preferredModel),
      reason: requirement.reason,
    };
  } catch {
    return null;
  }
}
