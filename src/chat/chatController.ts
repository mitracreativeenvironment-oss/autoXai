import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  shouldUseMultiAgent,
  type MultiAgentOrchestrator,
} from '../agents/orchestrator';
import type { ApiConfigManager } from '../config/apiConfigManager';
import { getActiveEditorContext } from '../context/editorContext';
import { resolveFileMentions } from '../context/fileMentions';
import { fetchUrlReferences } from '../context/urlReader';
import type { TaskMemoryStore } from '../memory/taskMemoryStore';
import type { ModelFailoverManager } from '../providers/failoverManager';
import { detectRouteRequirement } from '../providers/modelRouter';
import {
  resolveChatTarget,
  selectChatModelForProvider,
} from '../providers/modelSelector';
import { getProviderAdapter } from '../providers/registry';
import { isAbortError } from '../providers/streamHelpers';
import {
  toAdapterProfile,
  type LlmImagePart,
  type LlmMessage,
  type LlmVideoPart,
} from '../providers/types';
import type {
  AgentStepTrace,
  ChatImageAttachment,
  ChatMessage,
  ChatVideoAttachment,
  ExecutionMode,
} from '../shared/chat';
import type { SkillDefinition } from '../shared/workspace';
import type { SkillManager } from '../skills/skillManager';
import type { ChatStore } from './chatStore';
import { validateImageAttachments } from './imageValidation';
import { detectMediaRequests } from './mediaRequest';
import type { MediaOutputService } from './mediaOutputService';
import { resolveQuickAction } from './quickActions';
import {
  extractVideoKeyframes,
  isFfmpegAvailable,
  MAX_VIDEOS_PER_MESSAGE,
  validateVideoFile,
} from './videoHandler';

import type { MediaGenerationService } from '../media/mediaGenerationService';

export interface ChatStreamCallbacks {
  onSnapshot: () => Promise<void>;
  onDelta: (payload: {
    sessionId: string;
    messageId: string;
    chunk: string;
    reset?: boolean;
    providerLabel: string;
    model: string;
    switchedFrom?: string;
  }) => Promise<void>;
  onDone: (payload: {
    sessionId: string;
    messageId: string;
    providerLabel?: string;
    model?: string;
    switchedFrom?: string;
    error?: string;
    cancelled?: boolean;
  }) => Promise<void>;
  onNotice?: (
    level: 'info' | 'success' | 'error',
    message: string,
  ) => Promise<void>;
  onAgentTrace?: (
    sessionId: string,
    messageId: string,
    trace: AgentStepTrace[],
  ) => Promise<void>;
}

const BASE_SYSTEM_PROMPT =
  'Kamu adalah autoXai, asisten AI untuk membantu pekerjaan dan produktivitas. Jawablah ringkas, natural, jelas, dan akurat dalam bahasa yang sama dengan pengguna. Jangan menyebut VS Code, nama provider, atau nama model kecuali pengguna menanyakannya secara eksplisit. Gunakan blok kode Markdown berlabel bahasa saat menampilkan kode.';

export class ChatController {
  private activeAbort: AbortController | null = null;
  private videoRequestHandler?: (prompt: string) => void;
  private audioRequestHandler?: (prompt: string) => void;

  constructor(
    public readonly store: ChatStore,
    private readonly configManager: ApiConfigManager,
    private readonly failoverManager: ModelFailoverManager,
    private readonly memoryStore: TaskMemoryStore,
    private readonly skillManager: SkillManager,
    private readonly orchestrator: MultiAgentOrchestrator,
    private readonly mediaOutputService?: MediaOutputService,
    private readonly mediaGenerationService?: MediaGenerationService,
  ) {}

  public isGenerating(): boolean {
    return this.activeAbort !== null;
  }

  private async handleMediaRequest(
    rawContent: string,
    sessionId: string,
    assistantMessageId: string,
    callbacks: ChatStreamCallbacks,
  ): Promise<boolean> {
    const requests = detectMediaRequests(rawContent);
    if (requests.length === 0) {
      return false;
    }

    if (requests.length > 1) {
      const kinds = requests.map((request) => request.kind).join(', ');
      const content = `Permintaan ini memuat lebih dari satu jenis media (${kinds}). Pilih satu dulu dengan perintah /image, /video, /lagu, atau /song.`;
      await this.store.updateMessage(sessionId, assistantMessageId, {
        content,
        streaming: false,
        providerLabel: 'autoXai',
        model: 'media-router',
      });
      await callbacks.onDone({
        sessionId,
        messageId: assistantMessageId,
        providerLabel: 'autoXai',
        model: 'media-router',
      });
      await callbacks.onSnapshot();
      return true;
    }

    const request = requests[0];
    if (request.kind === 'video' && this.videoRequestHandler) {
      const content =
        'Prompt video sudah siap. Buka Tab Video untuk meninjau prompt, menyesuaikan durasi/resolusi, lalu generate. Chat tidak menunggu proses video.';
      await this.store.updateMessage(sessionId, assistantMessageId, {
        content,
        streaming: false,
        providerLabel: 'autoXai',
        model: 'video-tab',
      });
      await callbacks.onDone({
        sessionId,
        messageId: assistantMessageId,
        providerLabel: 'autoXai',
        model: 'video-tab',
      });
      await callbacks.onSnapshot();
      this.videoRequestHandler(request.prompt);
      return true;
    }

    if (request.kind === 'audio' && this.audioRequestHandler) {
      const content =
        'Prompt lagu sudah siap. Buka Tab Audio untuk meninjau prompt, menyesuaikan durasi/sample rate, lalu generate. Chat tidak menunggu proses audio.';
      await this.store.updateMessage(sessionId, assistantMessageId, {
        content,
        streaming: false,
        providerLabel: 'autoXai',
        model: 'audio-tab',
      });
      await callbacks.onDone({
        sessionId,
        messageId: assistantMessageId,
        providerLabel: 'autoXai',
        model: 'audio-tab',
      });
      await callbacks.onSnapshot();
      this.audioRequestHandler(request.prompt);
      return true;
    }

    if (!this.mediaOutputService) {
      const content =
        'Fitur penyiapan output media belum aktif di build ini. Saya bisa bantu menyusun prompt/rencana, tetapi belum bisa membuat folder/file.';
      await this.store.updateMessage(sessionId, assistantMessageId, {
        content,
        streaming: false,
        providerLabel: 'autoXai',
        model: 'media-output',
      });
      await callbacks.onDone({
        sessionId,
        messageId: assistantMessageId,
        providerLabel: 'autoXai',
        model: 'media-output',
      });
      await callbacks.onSnapshot();
      return true;
    }

    try {
      const label =
        request.kind === 'image'
          ? 'gambar'
          : request.kind === 'video'
            ? 'video'
            : 'lagu';

      if (this.mediaGenerationService) {
        const result = await this.mediaGenerationService.generate({
          kind: request.kind,
          prompt: request.prompt,
        });

        let content: string;
        if (result.status === 'succeeded') {
          content = [
            `Media ${label} berhasil dibuat:`,
            '',
            `\`${result.outputPath ?? 'hasil media'}\``,
            '',
            `Backend: ${result.providerId ?? 'autoXai'}`,
          ].join('\n');
        } else if (result.status === 'blocked_no_backend') {
          content = [
            `Saya siapkan folder output untuk permintaan ${label}:`,
            '',
            `\`${result.jobRelativeDir}\``,
            '',
            `Namun belum ada backend ${label} yang dikonfigurasi, sehingga file final belum dibuat. Saya tidak mengklaim file sudah ada.`,
          ].join('\n');
        } else {
          content = [
            `Permintaan ${label} gagal diproses.`,
            '',
            result.message || 'Penyebab tidak diketahui.',
          ].join('\n');
        }

        const model =
          result.status === 'succeeded'
            ? result.providerId ?? 'media-generator'
            : 'media-output';

        await this.store.updateMessage(sessionId, assistantMessageId, {
          content,
          streaming: false,
          providerLabel: 'autoXai',
          model,
        });
        await callbacks.onDone({
          sessionId,
          messageId: assistantMessageId,
          providerLabel: 'autoXai',
          model,
        });
        await callbacks.onSnapshot();
        return true;
      }

      const job = await this.mediaOutputService.createBlockedJob({
        kind: request.kind,
        prompt: request.prompt,
      });
      const extension =
        request.kind === 'image'
          ? '.png'
          : request.kind === 'video'
            ? '.mp4'
            : '.mp3';
      const content = [
        `Saya siapkan folder output untuk permintaan ${label}:`,
        '',
        `\`${job.jobRelativeDir}\``,
        '',
        `Namun autoXai belum terhubung ke backend generasi ${label}, sehingga file final${extension} belum dibuat. Saya tidak mengklaim file sudah ada.`,
        'Setelah backend tersedia, job ini memakai folder tersebut. Sementara itu, saya bisa bantu menyusun prompt/rencana.',
      ].join('\n');

      await this.store.updateMessage(sessionId, assistantMessageId, {
        content,
        streaming: false,
        providerLabel: 'autoXai',
        model: 'media-output',
      });
      await callbacks.onDone({
        sessionId,
        messageId: assistantMessageId,
        providerLabel: 'autoXai',
        model: 'media-output',
      });
      await callbacks.onSnapshot();
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Gagal menyiapkan folder output.';
      await this.store.updateMessage(sessionId, assistantMessageId, {
        content: `Gagal menyiapkan folder output: ${message}`,
        streaming: false,
        providerLabel: 'autoXai',
        model: 'media-output',
      });
      await callbacks.onDone({
        sessionId,
        messageId: assistantMessageId,
        providerLabel: 'autoXai',
        model: 'media-output',
        error: message,
      });
      await callbacks.onSnapshot();
      return true;
    }
  }

  public stop(): void {
    if (this.activeAbort) {
      this.activeAbort.abort();
    }
  }

  public setVideoRequestHandler(
    handler: ((prompt: string) => void) | undefined,
  ): void {
    this.videoRequestHandler = handler;
  }

  public setAudioRequestHandler(
    handler: ((prompt: string) => void) | undefined,
  ): void {
    this.audioRequestHandler = handler;
  }

  public async sendMessage(
    rawContent: string,
    includeSelection: boolean,
    callbacks: ChatStreamCallbacks,
    rawAttachments?: ChatImageAttachment[],
    executionMode: ExecutionMode = 'auto',
    rawVideos?: ChatVideoAttachment[],
  ): Promise<void> {
    if (this.activeAbort) {
      return;
    }

    let validatedImages: ChatImageAttachment[] = [];
    try {
      validatedImages = validateImageAttachments(rawAttachments);
    } catch (err) {
      await callbacks.onNotice?.(
        'error',
        err instanceof Error ? err.message : 'Lampiran gambar tidak valid.',
      );
      return;
    }

    let validatedVideos: ChatVideoAttachment[] = [];
    if (Array.isArray(rawVideos) && rawVideos.length > 0) {
      if (rawVideos.length > MAX_VIDEOS_PER_MESSAGE) {
        await callbacks.onNotice?.(
          'error',
          `Maksimal ${MAX_VIDEOS_PER_MESSAGE} video per pesan.`,
        );
        return;
      }
      try {
        const checked = await validateVideoFile(rawVideos[0].filePath);
        validatedVideos = [checked];
      } catch (err) {
        await callbacks.onNotice?.(
          'error',
          err instanceof Error ? err.message : 'Lampiran video tidak valid.',
        );
        return;
      }
    }

    const trimmedInput = rawContent.trim();
    if (
      !trimmedInput &&
      validatedImages.length === 0 &&
      validatedVideos.length === 0
    ) {
      return;
    }

    const enabledProvidersPrecheck = this.configManager
      .list()
      .filter((p) => p.enabled);
    const hasVideoProvider = enabledProvidersPrecheck.some((p) =>
      p.capabilities.includes('video'),
    );
    const hasVisionProvider = enabledProvidersPrecheck.some((p) =>
      p.capabilities.includes('vision'),
    );
    let useFfmpegFallback = false;

    if (validatedVideos.length > 0 && !hasVideoProvider) {
      const ffmpegAvailable = hasVisionProvider
        ? await isFfmpegAvailable()
        : false;
      if (!hasVisionProvider || !ffmpegAvailable) {
        await callbacks.onNotice?.(
          'error',
          'Belum ada provider dengan kemampuan video. Aktifkan provider video (mis. Gemini dengan centang "video" di tab Providers), atau pasang ffmpeg dan aktifkan provider "vision" untuk analisis via frame kunci.',
        );
        return;
      }
      useFfmpegFallback = true;
    }

    let content =
      trimmedInput ||
      (validatedVideos.length > 0
        ? 'Analisis video berikut sesuai konteks proyek (tampilan, alur, bug, atau poin penting yang terlihat).'
        : validatedImages.length > 0
          ? '/ui-review'
          : '');
    let invokedSkill: SkillDefinition | undefined;
    let isTeamCommand = false;

    const teamCmdMatch = content.match(/^\/team(?:\s+([\s\S]*))?$/i);
    if (teamCmdMatch) {
      isTeamCommand = true;
      const teamRemainder = (teamCmdMatch[1] ?? '').trim();
      if (!teamRemainder && validatedImages.length === 0) {
        await callbacks.onNotice?.(
          'info',
          'Tambahkan deskripsi tugas setelah /team (contoh: /team audit keamanan dan rapikan UI halaman login).',
        );
        return;
      }
      content = teamRemainder || '/ui-review';
    }

    const skillCmdMatch = trimmedInput.match(
      /^\/skill\s+(\S+)(?:\s+([\s\S]*))?$/i,
    );
    if (skillCmdMatch) {
      const targetName = skillCmdMatch[1];
      const remainder = (skillCmdMatch[2] ?? '').trim();
      const foundSkill = await this.skillManager.findBySlug(targetName);
      if (!foundSkill) {
        await callbacks.onNotice?.(
          'error',
          `Skill "${targetName}" tidak ditemukan. Cek tab Skills untuk melihat daftar skill.`,
        );
        return;
      }
      await this.skillManager.toggleActive(foundSkill.id, true);
      if (!remainder) {
        await callbacks.onNotice?.(
          'success',
          `Skill "${foundSkill.name}" diaktifkan untuk sesi ini.`,
        );
        return;
      }
      invokedSkill = foundSkill;
      content = remainder;
    }

    let session = this.store.getActiveSession();
    if (!session) {
      session = await this.store.createSession();
    }

    const quickMatch = resolveQuickAction(content);
    const effectiveIncludeFullFile = Boolean(quickMatch);
    const editorCtx = getActiveEditorContext({
      includeFullFileIfNoSelection:
        includeSelection && effectiveIncludeFullFile,
    });

    if (includeSelection && editorCtx?.isSensitive) {
      await callbacks.onNotice?.(
        'info',
        `File sensitif "${editorCtx.fileName}" tidak dilampirkan otomatis demi keamanan.`,
      );
    }

    const { files: mentionedFiles, warnings: mentionWarnings } =
      await resolveFileMentions(content);
    if (mentionWarnings.length > 0) {
      await callbacks.onNotice?.('info', mentionWarnings.join(' '));
    }

    const { refs: urlRefs, warnings: urlWarnings } =
      await fetchUrlReferences(content);
    if (urlWarnings.length > 0) {
      await callbacks.onNotice?.('info', urlWarnings.join(' '));
    }

    let promptBody = quickMatch
      ? quickMatch.extraText
        ? `${quickMatch.action.prompt}\n${quickMatch.extraText}`
        : quickMatch.action.prompt
      : content;

    const contextSections: string[] = [];
    if (includeSelection && editorCtx?.selectionText) {
      const label = editorCtx.hasSelection
        ? 'Konteks seleksi'
        : 'Konteks file aktif';
      contextSections.push(
        `${label} (${editorCtx.fileName}):\n\`\`\`${editorCtx.languageId}\n${editorCtx.selectionText}\n\`\`\``,
      );
    }

    for (const file of mentionedFiles) {
      contextSections.push(
        `Referensi @${file.relativePath}:\n\`\`\`${file.languageId}\n${file.content}\n\`\`\``,
      );
    }

    for (const ref of urlRefs) {
      contextSections.push(`Referensi URL (${ref.url}):\n${ref.content}`);
    }

    if (contextSections.length > 0) {
      promptBody = `${promptBody}\n\n---\n${contextSections.join('\n\n')}`;
    }

    const userMessage: ChatMessage = {
      id: randomUUID(),
      role: 'user',
      content: promptBody,
      attachments: validatedImages.length > 0 ? validatedImages : undefined,
      videos: validatedVideos.length > 0 ? validatedVideos : undefined,
      createdAt: new Date().toISOString(),
    };
    session = await this.store.appendMessage(session.id, userMessage);

    const assistantMessageId = randomUUID();
    const assistantMessage: ChatMessage = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
      streaming: true,
    };
    session = await this.store.appendMessage(session.id, assistantMessage);

    const abortController = new AbortController();
    this.activeAbort = abortController;
    await callbacks.onSnapshot();

    let accumulated = '';
    let usedProviderLabel: string | undefined;
    let usedModel: string | undefined;
    let usedSwitchedFrom: string | undefined;
    let finalAgentTrace: AgentStepTrace[] | undefined;

    try {
      if (
        await this.handleMediaRequest(
          trimmedInput,
          session.id,
          assistantMessageId,
          callbacks,
        )
      ) {
        return;
      }

      const [memoryPrompt, skillsPrompt] = await Promise.all([
        this.memoryStore.buildPromptContext(),
        this.skillManager.buildPromptContext(invokedSkill, content),
      ]);

      const systemParts = [BASE_SYSTEM_PROMPT];
      if (memoryPrompt) {
        systemParts.push(memoryPrompt);
      }
      if (skillsPrompt) {
        systemParts.push(skillsPrompt);
      }

      const enabledProviders = this.configManager
        .list()
        .filter((p) => p.enabled);
      const hasVideos = validatedVideos.length > 0;
      const useMultiAgent =
        !hasVideos &&
        shouldUseMultiAgent({
          mode: executionMode,
          prompt: content,
          hasImages: validatedImages.length > 0,
          hasUrlRefs: urlRefs.length > 0,
          enabledProviderCount: enabledProviders.length,
          isTeamCommand,
        });

      if (hasVideos && (isTeamCommand || executionMode === 'multi-agent')) {
        await callbacks.onNotice?.(
          'info',
          'Analisis video dijalankan langsung pada rute video/vision kondisional (1 model).',
        );
      } else if (
        (isTeamCommand || executionMode === 'multi-agent') &&
        enabledProviders.length < 2
      ) {
        await callbacks.onNotice?.(
          'info',
          'Mode Multi-Agent membutuhkan minimal 2 provider aktif — otomatis berjalan dengan 1 model.',
        );
      }

      if (useMultiAgent) {
        const teamOutcome = await this.orchestrator.run({
          prompt: promptBody,
          systemContext: systemParts.join('\n\n'),
          images:
            validatedImages.length > 0
              ? validatedImages.map((img) => ({
                  mimeType: img.mimeType,
                  dataBase64: img.dataBase64,
                }))
              : undefined,
          signal: abortController.signal,
          onTrace: async (trace) => {
            finalAgentTrace = trace;
            await callbacks.onAgentTrace?.(
              session.id,
              assistantMessageId,
              trace,
            );
          },
          onSynthChunk: async (chunk, providerLabel, model, switchedFrom) => {
            accumulated += chunk;
            usedProviderLabel = providerLabel;
            usedModel = model;
            usedSwitchedFrom = switchedFrom;
            await callbacks.onDelta({
              sessionId: session.id,
              messageId: assistantMessageId,
              chunk,
              providerLabel,
              model,
              switchedFrom,
            });
          },
        });

        usedProviderLabel = teamOutcome.providerLabel;
        usedModel = teamOutcome.model;
        usedSwitchedFrom = teamOutcome.switchedFrom;
        finalAgentTrace = teamOutcome.trace;
      } else {
        let currentTurnVideos: LlmVideoPart[] | undefined;
        let extractedFrameImages: LlmImagePart[] = [];

        if (validatedVideos.length > 0) {
          const video = validatedVideos[0];
          if (useFfmpegFallback) {
            const frames = await extractVideoKeyframes(video.filePath);
            extractedFrameImages = frames.map((f) => ({
              mimeType: f.mimeType,
              dataBase64: f.dataBase64,
            }));
            await callbacks.onNotice?.(
              'info',
              `Tidak ada provider video aktif — mengekstrak ${frames.length} frame kunci dengan ffmpeg untuk dianalisis provider vision.`,
            );
          } else {
            const buf = await readFile(video.filePath);
            currentTurnVideos = [
              {
                mimeType: video.mimeType,
                dataBase64: buf.toString('base64'),
              },
            ];
          }
        }

        const route = detectRouteRequirement({
          prompt: promptBody,
          hasImages:
            validatedImages.length > 0 || extractedFrameImages.length > 0,
          hasVideos: Boolean(currentTurnVideos && currentTurnVideos.length > 0),
          quickActionCommand: quickMatch?.action.command,
          hasCodeContext: Boolean(
            (includeSelection && editorCtx?.selectionText) ||
              mentionedFiles.length > 0,
          ),
        });

        const chatTarget = resolveChatTarget({
          providers: enabledProviders,
          prompt: promptBody,
          hasImages:
            validatedImages.length > 0 || extractedFrameImages.length > 0,
          hasVideos: Boolean(currentTurnVideos && currentTurnVideos.length > 0),
        });
        if (chatTarget) {
          route.preferredProviderId = chatTarget.provider.id;
        }

        const historyMessages: LlmMessage[] = [
          { role: 'system', content: systemParts.join('\n\n') },
          ...session.messages
            .filter(
              (m) =>
                m.id !== assistantMessageId &&
                !m.error &&
                (m.content.trim().length > 0 ||
                  (m.attachments && m.attachments.length > 0) ||
                  (m.videos && m.videos.length > 0)),
            )
            .map((m) => {
              const isCurrentUserMsg = m.id === userMessage.id;
              const baseImages: LlmImagePart[] =
                m.role === 'user' && m.attachments && m.attachments.length > 0
                  ? m.attachments.map((img) => ({
                      mimeType: img.mimeType,
                      dataBase64: img.dataBase64,
                    }))
                  : [];
              const mergedImages =
                isCurrentUserMsg && extractedFrameImages.length > 0
                  ? [...baseImages, ...extractedFrameImages]
                  : baseImages;

              return {
                role: m.role,
                content: m.content,
                images: mergedImages.length > 0 ? mergedImages : undefined,
                videos:
                  isCurrentUserMsg &&
                  currentTurnVideos &&
                  currentTurnVideos.length > 0
                    ? currentTurnVideos
                    : undefined,
              };
            }),
        ];

        const outcome = await this.failoverManager.executeWithFailover(
          async (provider, apiKey, ctx) => {
            const adapter = getProviderAdapter(provider.type);
            accumulated = '';
            let isFirstChunkOfAttempt = true;
            usedProviderLabel = chatTarget?.provider.label ?? provider.label;
            const model = selectChatModelForProvider(
              provider,
              chatTarget?.model,
            );
            usedModel = model;
            usedSwitchedFrom = ctx.switchedFrom;

            const streamResult = await adapter.streamChat(
              toAdapterProfile(provider),
              {
                messages: historyMessages,
                signal: abortController.signal,
                onChunk: (chunk) => {
                  accumulated += chunk;
                  const reset = isFirstChunkOfAttempt && ctx.switched;
                  isFirstChunkOfAttempt = false;
                  void callbacks.onDelta({
                    sessionId: session.id,
                    messageId: assistantMessageId,
                    chunk,
                    reset,
                    providerLabel: provider.label,
                    model,
                    switchedFrom: ctx.switchedFrom,
                  });
                },
              },
              apiKey,
            );
            return streamResult;
          },
          {
            signal: abortController.signal,
            route,
            preferredModel: chatTarget?.model,
          },
        );

        usedProviderLabel = outcome.provider.label;
        usedModel = outcome.result.model;
        usedSwitchedFrom = outcome.switchedFrom;
      }

      await this.store.updateMessage(session.id, assistantMessageId, {
        content: accumulated || '(Respons kosong dari model)',
        streaming: false,
        providerLabel: usedProviderLabel,
        model: usedModel,
        switchedFrom: usedSwitchedFrom,
        agentTrace: finalAgentTrace,
      });

      if (accumulated.trim()) {
        await this.memoryStore
          .updateActiveTaskFromTurn({
            taskTitle: session.title,
            userMessage: content,
            assistantSummary: accumulated,
            activeFile: editorCtx?.fileName ?? null,
          })
          .catch(() => undefined);
      }

      this.activeAbort = null;
      await callbacks.onDone({
        sessionId: session.id,
        messageId: assistantMessageId,
        providerLabel: usedProviderLabel,
        model: usedModel,
        switchedFrom: usedSwitchedFrom,
      });
      await callbacks.onSnapshot();
    } catch (err) {
      this.activeAbort = null;
      const cancelled = isAbortError(err) || abortController.signal.aborted;
      const errorMsg =
        err instanceof Error ? err.message : 'Gagal menghubungi AI provider.';

      await this.store.updateMessage(session.id, assistantMessageId, {
        content: accumulated || '',
        streaming: false,
        providerLabel: usedProviderLabel,
        model: usedModel,
        switchedFrom: usedSwitchedFrom,
        agentTrace: finalAgentTrace,
        error: cancelled ? undefined : errorMsg,
      });

      await callbacks.onDone({
        sessionId: session.id,
        messageId: assistantMessageId,
        providerLabel: usedProviderLabel,
        model: usedModel,
        switchedFrom: usedSwitchedFrom,
        error: cancelled ? undefined : errorMsg,
        cancelled,
      });
      await callbacks.onSnapshot();
    } finally {
      this.activeAbort = null;
    }
  }
}
