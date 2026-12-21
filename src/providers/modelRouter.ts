import type { ProviderCapability, ProviderProfile } from '../shared/providers';

export interface RouteRequirement {
  required: ProviderCapability[];
  preferred: ProviderCapability[];
  reason: string;
  preferredProviderId?: string;
}

export function detectRouteRequirement(params: {
  prompt: string;
  hasImages: boolean;
  hasVideos?: boolean;
  quickActionCommand?: string;
  hasCodeContext?: boolean;
}): RouteRequirement {
  const required: ProviderCapability[] = [];
  const preferred: ProviderCapability[] = [];
  const reasons: string[] = [];

  if (params.hasVideos) {
    required.push('video');
    preferred.push('video');
    reasons.push('lampiran video');
  }

  if (params.hasImages) {
    required.push('vision');
    reasons.push('lampiran gambar/screenshot');
  }

  const cmd = params.quickActionCommand?.toLowerCase();
  if (cmd === '/ui-review') {
    preferred.push('vision', 'code');
    reasons.push('review tampilan UI');
  } else if (
    cmd &&
    ['/fix', '/refactor', '/test', '/doc', '/explain'].includes(cmd)
  ) {
    preferred.push('code');
    reasons.push(`tugas ${cmd}`);
  } else if (params.hasCodeContext || /```|@\S+\.\w+/.test(params.prompt)) {
    preferred.push('code');
    reasons.push('konteks kode');
  } else if (
    /(arsitektur|architecture|rencana|strategi|bandingkan|analisis mendalam|debug rumit)/i.test(
      params.prompt,
    )
  ) {
    preferred.push('reasoning');
    reasons.push('penalaran kompleks');
  } else {
    preferred.push('text');
    reasons.push('chat umum');
  }

  return {
    required: Array.from(new Set(required)),
    preferred: Array.from(new Set(preferred)),
    reason: reasons.join(' + '),
  };
}

export function rankProvidersForRoute(
  orderedEnabledProviders: ProviderProfile[],
  requirement: RouteRequirement,
): ProviderProfile[] {
  const eligible = orderedEnabledProviders.filter((provider) =>
    requirement.required.every((cap) => provider.capabilities.includes(cap)),
  );

  if (eligible.length === 0) {
    if (requirement.required.length > 0) {
      throw new Error(
        `Tidak ada provider aktif yang mendukung kemampuan: ${requirement.required.join(', ')}. Aktifkan centang "${requirement.required.join('/')}" pada provider yang mendukung di tab Providers.`,
      );
    }
    throw new Error(
      'Belum ada provider AI yang aktif. Tambahkan provider di tab Providers.',
    );
  }

  const preferredProvider = requirement.preferredProviderId
    ? orderedEnabledProviders.find(
        (provider) => provider.id === requirement.preferredProviderId,
      )
    : undefined;
  const rest = eligible.filter(
    (provider) => provider.id !== preferredProvider?.id,
  );

  const rank = (
    provider: ProviderProfile,
  ): { provider: ProviderProfile; score: number } => {
    let score = 0;
    for (let i = 0; i < requirement.preferred.length; i += 1) {
      if (provider.capabilities.includes(requirement.preferred[i])) {
        score += requirement.preferred.length - i;
      }
    }
    return { provider, score };
  };

  const rankedRest = rest
    .map(rank)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.provider);

  return preferredProvider && eligible.includes(preferredProvider)
    ? [preferredProvider, ...rankedRest]
    : rankedRest;
}
