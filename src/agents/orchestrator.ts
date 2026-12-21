import { randomUUID } from 'node:crypto';
import type { ApiConfigManager } from '../config/apiConfigManager';
import type { ModelFailoverManager } from '../providers/failoverManager';
import { getProviderAdapter } from '../providers/registry';
import {
  isChatModel,
  providerChatModels,
  selectChatModelForProvider,
} from '../providers/modelSelector';
import { isAbortError } from '../providers/streamHelpers';
import {
  toAdapterProfile,
  type LlmImagePart,
  type LlmMessage,
} from '../providers/types';
import type {
  AgentRoleId,
  AgentStepTrace,
  ExecutionMode,
} from '../shared/chat';
import type { ProviderProfile } from '../shared/providers';
import {
  AGENT_ROLE_CATALOG,
  COORDINATION_PRIORITY_RULE,
  VALID_AGENT_ROLE_IDS,
  WORKER_HANDOFF_INSTRUCTION,
} from './roles';

export const DEFAULT_MAX_WORKERS = 4;
export const HARD_MAX_WORKERS = 5;

const CREATIVE_PROMPT_PATTERN =
  /(lirik|lagu|musik|music|song|lyric|chorus|verse|bridge|jingle|cerita|story|ide|konten|caption|artikel|namai|copywriting)/i;
const CODE_PROMPT_PATTERN =
  /(code|kode|program|repo|repository|file|bug|debug|refactor|test|implement|build|fix|audit|security|arsitektur|architecture)/i;

export function isCreativePrompt(prompt: string): boolean {
  return (
    CREATIVE_PROMPT_PATTERN.test(prompt) && !CODE_PROMPT_PATTERN.test(prompt)
  );
}

export interface PlannedSubtask {
  role: AgentRoleId;
  title: string;
  instruction: string;
  needsVision: boolean;
  providerId?: string;
  model?: string;
}

export function shouldUseMultiAgent(params: {
  mode: ExecutionMode;
  prompt: string;
  hasImages: boolean;
  hasUrlRefs: boolean;
  enabledProviderCount: number;
  isTeamCommand: boolean;
}): boolean {
  if (params.enabledProviderCount < 2) {
    return false;
  }
  if (params.isTeamCommand || params.mode === 'multi-agent') {
    return true;
  }
  if (params.mode === 'single') {
    return false;
  }
  // Auto mode: keep simple chats fast/cheap; activate orchestrator for complex or creative tasks
  const lower = params.prompt.toLowerCase();
  const isComplexKeywords =
    /(arsitektur|architecture|full[- ]?stack|end[- ]?to[- ]?end|audit keamanan|owasp|rencana lengkap|tim agent|semua bagian|bandingkan.*dan.*|migrasi besar)/.test(
      lower,
    );
  const isMultiDomain =
    params.hasImages &&
    /(fix|perbaiki|ubah|refactor|security|bug|code|kode)/.test(lower);
  const isResearchPlusBuild =
    params.hasUrlRefs &&
    /(implement|buat|terapkan|bandingkan|fix|audit)/.test(lower);
  return (
    isComplexKeywords ||
    isMultiDomain ||
    isResearchPlusBuild ||
    isCreativePrompt(params.prompt)
  );
}

export function parseOrchestratorPlan(
  rawText: string,
  hasImages: boolean,
  prompt = '',
): PlannedSubtask[] {
  const fallback = buildDefaultPlan(prompt, hasImages);
  const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : rawText.trim();

  const arrStart = candidate.indexOf('[');
  const arrEnd = candidate.lastIndexOf(']');
  if (arrStart === -1 || arrEnd <= arrStart) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(candidate.slice(arrStart, arrEnd + 1)) as Array<{
      role?: string;
      title?: string;
      instruction?: string;
      needsVision?: boolean;
      providerId?: string;
      model?: string;
    }>;
    if (!Array.isArray(parsed)) {
      return fallback;
    }

    const valid: PlannedSubtask[] = [];
    for (const item of parsed) {
      const role = item.role as AgentRoleId;
      if (!VALID_AGENT_ROLE_IDS.includes(role)) {
        continue;
      }
      const title = String(item.title ?? AGENT_ROLE_CATALOG[role].label)
        .trim()
        .slice(0, 80);
      const instruction = String(item.instruction ?? title)
        .trim()
        .slice(0, 600);
      if (!instruction) {
        continue;
      }
      const providerId =
        typeof item.providerId === 'string' && item.providerId.trim()
          ? item.providerId.trim().slice(0, 100)
          : undefined;
      const model =
        typeof item.model === 'string' && item.model.trim()
          ? item.model.trim().slice(0, 200)
          : undefined;
      valid.push({
        role,
        title: title || AGENT_ROLE_CATALOG[role].label,
        instruction,
        needsVision: Boolean(item.needsVision && hasImages),
        providerId,
        model,
      });
      if (valid.length >= HARD_MAX_WORKERS) {
        break;
      }
    }

    return valid.length >= 2 ? valid.slice(0, DEFAULT_MAX_WORKERS) : fallback;
  } catch {
    return fallback;
  }
}

function buildDefaultPlan(
  prompt: string,
  hasImages: boolean,
): PlannedSubtask[] {
  if (isCreativePrompt(prompt)) {
    return [
      {
        role: 'creative',
        title: 'Lirik & Struktur Lagu',
        instruction:
          'Buat lirik lengkap (verse, chorus, bridge) dan struktur lagu sesuai tema, bahasa, dan suasana.',
        needsVision: false,
      },
      {
        role: 'producer',
        title: 'Produksi & Arahan Audio',
        instruction:
          'Berikan progresi akor, kunci, BPM, instrumen, suasana vokal, dan prompt siap pakai untuk generator audio.',
        needsVision: false,
      },
      {
        role: 'tester',
        title: 'Kritis & Verifikasi Lagu',
        instruction:
          'Periksa koherensi lirik, kesesuaian bahasa/tema, dan kejelasan arahan produksi; beri revisi singkat jika perlu.',
        needsVision: false,
      },
    ];
  }

  if (hasImages) {
    return [
      {
        role: 'ui_ux',
        title: 'Analisis Tampilan dari Screenshot',
        instruction:
          'Periksa layout, spacing, alignment, kontras, dan kerapian tampilan.',
        needsVision: true,
      },
      {
        role: 'frontend',
        title: 'Rekomendasi Perbaikan Implementasi',
        instruction:
          'Susun perbaikan kode UI sesuai stack proyek untuk menyelesaikan masalah tampilan.',
        needsVision: false,
      },
      {
        role: 'tester',
        title: 'Verifikasi Kesesuaian Akhir',
        instruction:
          'Pastikan usulan perbaikan sudah menjawab seluruh permintaan dan beri langkah pengecekan.',
        needsVision: false,
      },
    ];
  }

  return [
    {
      role: 'architect',
      title: 'Rencana Teknis & Struktur',
      instruction:
        'Uraikan struktur, komponen utama, dan urutan pengerjaan paling aman.',
      needsVision: false,
    },
    {
      role: 'security',
      title: 'Pemeriksaan Risiko & Keamanan',
      instruction:
        'Identifikasi risiko keamanan, validasi input, dan perlindungan data/rahasia.',
      needsVision: false,
    },
    {
      role: 'bug_qa',
      title: 'Potensi Bug & Strategi Pengujian',
      instruction:
        'Sebutkan edge case utama, potensi bug, dan cara mengujinya.',
      needsVision: false,
    },
  ];
}

function providerHasChatModel(provider: ProviderProfile): boolean {
  return providerChatModels(provider).length > 0;
}

function selectChatModel(
  provider: ProviderProfile,
  preferredModel?: string,
): string {
  return selectChatModelForProvider(provider, preferredModel);
}

function pickBestWorkerProvider(
  providers: ProviderProfile[],
  role: AgentRoleId,
  needsVision: boolean,
  usageCount: Map<string, number>,
): ProviderProfile[] {
  const roleDef = AGENT_ROLE_CATALOG[role];
  const eligible = providers.filter(
    (p) =>
      p.enabled &&
      (needsVision ? p.capabilities.includes('vision') : true) &&
      providerHasChatModel(p),
  );

  if (eligible.length === 0) {
    return providers.filter(
      (p) =>
        p.enabled && p.capabilities.includes('text') && providerHasChatModel(p),
    );
  }

  return [...eligible].sort((a, b) => {
    const score = (p: ProviderProfile) => {
      let s = 0;
      if (p.role === 'worker') {
        s += 2;
      }
      for (let i = 0; i < roleDef.preferredCapabilities.length; i += 1) {
        if (p.capabilities.includes(roleDef.preferredCapabilities[i])) {
          s += roleDef.preferredCapabilities.length - i + 1;
        }
      }
      // Spread load across all active registered models
      s -= (usageCount.get(p.id) ?? 0) * 1.5;
      return s;
    };
    return score(b) - score(a);
  });
}

function buildPlannerCatalog(providers: ProviderProfile[]): string {
  if (providers.length === 0) {
    return '(belum ada provider aktif)';
  }
  return providers
    .map((provider) => {
      const allModels = [
        ...new Set(
          [...provider.models, provider.defaultModel]
            .map((model) => model.trim())
            .filter(Boolean),
        ),
      ];
      const chatModels = allModels.filter(isChatModel);
      const hidden = allModels.length - chatModels.length;
      const modelLabel =
        chatModels.length > 0
          ? chatModels.join(', ') +
            (hidden > 0 ? ` (+${hidden} non-chat disensor)` : '')
          : `(tanpa model chat; default ${provider.defaultModel})`;
      const capabilities =
        provider.capabilities.length > 0
          ? provider.capabilities.join(', ')
          : 'text';
      return `- providerId: ${provider.id} | ${provider.label} | role: ${provider.role} | capability: ${capabilities} | model: ${modelLabel}`;
    })
    .join('\n');
}

interface WorkerTarget {
  provider: ProviderProfile;
  model: string;
}

export function resolveWorkerTarget(
  enabled: ProviderProfile[],
  subtask: PlannedSubtask,
  plannerProvider: ProviderProfile,
  usageCount: Map<string, number>,
): WorkerTarget {
  const supports = (provider: ProviderProfile) =>
    subtask.needsVision
      ? provider.capabilities.includes('vision')
      : provider.capabilities.some(
          (capability) => capability === 'text' || capability === 'vision',
        );

  const requested = subtask.providerId
    ? enabled.find((provider) => provider.id === subtask.providerId)
    : undefined;

  if (requested && supports(requested) && providerHasChatModel(requested)) {
    return {
      provider: requested,
      model: selectChatModel(requested, subtask.model),
    };
  }

  const candidates = pickBestWorkerProvider(
    enabled,
    subtask.role,
    subtask.needsVision,
    usageCount,
  );
  const fallback =
    candidates.find((provider) => providerHasChatModel(provider)) ??
    candidates[0] ??
    plannerProvider;
  return {
    provider: fallback,
    model: selectChatModel(fallback, subtask.model),
  };
}

export interface RunMultiAgentParams {
  prompt: string;
  systemContext: string;
  images?: LlmImagePart[];
  signal: AbortSignal;
  onTrace: (trace: AgentStepTrace[]) => Promise<void>;
  onSynthChunk: (
    chunk: string,
    providerLabel: string,
    model: string,
    switchedFrom?: string,
  ) => Promise<void>;
}

export class MultiAgentOrchestrator {
  constructor(
    private readonly configManager: ApiConfigManager,
    private readonly failoverManager: ModelFailoverManager,
  ) {}

  public async run(params: RunMultiAgentParams): Promise<{
    answer: string;
    trace: AgentStepTrace[];
    providerLabel: string;
    model: string;
    switchedFrom?: string;
  }> {
    const enabled = this.configManager.list().filter((p) => p.enabled);
    const hasImages = Boolean(params.images && params.images.length > 0);
    const orchestratorCandidates = [...enabled].sort((a, b) => {
      const aScore =
        (a.role === 'orchestrator' ? 5 : 0) +
        (a.capabilities.includes('reasoning') ? 2 : 0);
      const bScore =
        (b.role === 'orchestrator' ? 5 : 0) +
        (b.capabilities.includes('reasoning') ? 2 : 0);
      return bScore - aScore || a.priority - b.priority;
    });
    const plannerProvider = orchestratorCandidates[0];

    // Phase 1: Planner breaks down complex request into focused subtasks (Budget Guard max 4)
    const plannerPrompt = [
      'Kamu adalah Orchestrator Planner. Pecah tugas berikut menjadi 2 sampai 4 sub-tugas paling relevan.',
      `Peran yang tersedia: ${VALID_AGENT_ROLE_IDS.join(', ')}.`,
      COORDINATION_PRIORITY_RULE,
      'Jawab HANYA dalam format JSON array valid tanpa teks tambahan.',
      '[{"role":"ui_ux","title":"...","instruction":"...","needsVision":false,"providerId":"...","model":"..."}]',
      'Untuk setiap sub-tugas, pilih providerId dan model dari daftar berikut bila sesuai. Jika tidak yakin, kosongkan keduanya agar autoXai memilih otomatis.',
      `Daftar provider/model aktif:\n${buildPlannerCatalog(enabled)}`,
      '',
      `Ada lampiran gambar/screenshot: ${hasImages ? 'YA' : 'TIDAK'}`,
      'Tugas pengguna:',
      params.prompt,
    ].join('\n');

    let planRaw = '';
    const planOutcome = await this.failoverManager.executeWithFailover(
      async (provider, apiKey) => {
        const adapter = getProviderAdapter(provider.type);
        planRaw = '';
        return adapter.streamChat(
          toAdapterProfile(provider),
          {
            messages: [
              {
                role: 'system',
                content:
                  'Balas hanya dengan JSON array valid berisi 2-4 sub-tugas.',
              },
              { role: 'user', content: plannerPrompt },
            ],
            signal: params.signal,
            onChunk: (chunk) => {
              planRaw += chunk;
            },
          },
          apiKey,
        );
      },
      {
        signal: params.signal,
        route: {
          required: [],
          preferred: ['reasoning', 'text'],
          reason: 'orchestrator planner',
        },
      },
    );

    const subtasks = parseOrchestratorPlan(planRaw, hasImages, params.prompt);
    const trace: AgentStepTrace[] = subtasks.map((st) => ({
      id: randomUUID(),
      role: st.role,
      roleLabel: AGENT_ROLE_CATALOG[st.role].label,
      title: st.title,
      status: 'pending',
    }));
    await params.onTrace(trace.map((t) => ({ ...t })));

    // Phase 2: Run specialized workers in parallel across registered active models
    const usageCount = new Map<string, number>();
    await Promise.allSettled(
      subtasks.map(async (st, idx) => {
        if (params.signal.aborted) {
          return;
        }
        const started = Date.now();
        const roleDef = AGENT_ROLE_CATALOG[st.role];
        const target = resolveWorkerTarget(
          enabled,
          st,
          plannerProvider,
          usageCount,
        );
        const preferredTarget = target.provider;
        const selectedModel = target.model;

        usageCount.set(
          preferredTarget.id,
          (usageCount.get(preferredTarget.id) ?? 0) + 1,
        );
        trace[idx] = {
          ...trace[idx],
          status: 'running',
          providerLabel: preferredTarget.label,
          model: selectedModel,
        };
        await params.onTrace(trace.map((t) => ({ ...t })));

        try {
          const apiKey = await this.configManager.getApiKey(preferredTarget.id);
          const adapter = getProviderAdapter(preferredTarget.type);
          let output = '';
          const result = await adapter.streamChat(
            toAdapterProfile(preferredTarget),
            {
              messages: [
                {
                  role: 'system',
                  content: [
                    `Kamu berperan sebagai **${roleDef.label}**.`,
                    `Fokus utama: ${roleDef.focus}`,
                    WORKER_HANDOFF_INSTRUCTION,
                    params.systemContext,
                  ]
                    .filter(Boolean)
                    .join('\n\n'),
                },
                {
                  role: 'user',
                  content: `Sub-tugas: ${st.title}\nInstruksi: ${st.instruction}\n\nPermintaan asli pengguna:\n${params.prompt}`,
                  images: st.needsVision ? params.images : undefined,
                },
              ],
              model: selectedModel,
              signal: params.signal,
              onChunk: (chunk) => {
                output += chunk;
              },
            },
            apiKey,
          );

          trace[idx] = {
            ...trace[idx],
            status: 'done',
            providerLabel: preferredTarget.label,
            model: result.model || selectedModel,
            output: output.trim(),
            durationMs: Date.now() - started,
          };
        } catch (err) {
          if (isAbortError(err) && params.signal.aborted) {
            trace[idx] = {
              ...trace[idx],
              status: 'failed',
              error: 'Dibatalkan oleh pengguna.',
              durationMs: Date.now() - started,
            };
          } else {
            trace[idx] = {
              ...trace[idx],
              status: 'failed',
              error:
                err instanceof Error ? err.message : 'Worker gagal merespons.',
              durationMs: Date.now() - started,
            };
          }
        }
        await params.onTrace(trace.map((t) => ({ ...t })));
      }),
    );

    if (params.signal.aborted) {
      const cancelErr = new Error('Permintaan dibatalkan oleh pengguna.');
      cancelErr.name = 'AbortError';
      throw cancelErr;
    }

    // Phase 3: Orchestrator Synthesizer merges worker outputs into one clean final response
    const handoffReport = trace
      .map((t) =>
        t.status === 'done'
          ? `### [${t.roleLabel}] ${t.title}\n${t.output || '(kosong)'}`
          : `### [${t.roleLabel}] ${t.title}\n_Gagal: ${t.error || 'tidak ada respons'}_`,
      )
      .join('\n\n---\n\n');

    const synthMessages: LlmMessage[] = [
      {
        role: 'system',
        content: [
          params.systemContext,
          COORDINATION_PRIORITY_RULE,
          'Gabungkan hasil seluruh peran spesialis di bawah menjadi SATU jawaban akhir yang rapi, koheren, dan langsung siap dipakai pengguna. Jangan sebut nama provider atau model kecuali pengguna memintanya. Jika ada aksi berisiko tinggi (hapus file, migrasi DB, git push, rotasi kunci), beri catatan konfirmasi singkat kepada pengguna.',
        ].join('\n\n'),
      },
      {
        role: 'user',
        content: `Permintaan asli pengguna:\n${params.prompt}\n\n---\n\nHasil Tim Spesialis:\n\n${handoffReport}`,
      },
    ];

    let answer = '';
    const synthOutcome = await this.failoverManager.executeWithFailover(
      async (provider, apiKey, ctx) => {
        const adapter = getProviderAdapter(provider.type);
        answer = '';
        return adapter.streamChat(
          toAdapterProfile(provider),
          {
            messages: synthMessages,
            signal: params.signal,
            onChunk: (chunk) => {
              answer += chunk;
              void params.onSynthChunk(
                chunk,
                provider.label,
                provider.defaultModel || 'default',
                ctx.switchedFrom,
              );
            },
          },
          apiKey,
        );
      },
      {
        signal: params.signal,
        route: {
          required: [],
          preferred: ['reasoning', 'text'],
          reason: 'orchestrator synthesizer',
        },
      },
    );

    return {
      answer: answer || '(Respons kosong dari orchestrator)',
      trace,
      providerLabel: synthOutcome.provider.label,
      model: synthOutcome.result.model || planOutcome.result.model,
      switchedFrom: synthOutcome.switchedFrom,
    };
  }
}
