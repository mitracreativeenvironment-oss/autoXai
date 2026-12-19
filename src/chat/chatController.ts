import { randomUUID } from 'node:crypto';
import { getActiveEditorContext } from '../context/editorContext';
import { resolveFileMentions } from '../context/fileMentions';
import type { TaskMemoryStore } from '../memory/taskMemoryStore';
import type { ModelFailoverManager } from '../providers/failoverManager';
import { detectRouteRequirement } from '../providers/modelRouter';
import { getProviderAdapter } from '../providers/registry';
import { isAbortError } from '../providers/streamHelpers';
import { toAdapterProfile, type LlmMessage } from '../providers/types';
import type { ChatImageAttachment, ChatMessage } from '../shared/chat';
import type { SkillDefinition } from '../shared/workspace';
import type { SkillManager } from '../skills/skillManager';
import type { ChatStore } from './chatStore';
import { validateImageAttachments } from './imageValidation';
import { resolveQuickAction } from './quickActions';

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
  onNotice?: (level: 'info' | 'success' | 'error', message: string) => Promise<void>;
}

const BASE_SYSTEM_PROMPT =
  'Kamu adalah autoXai, asisten AI untuk membantu pekerjaan dan produktivitas. Jawablah ringkas, natural, jelas, dan akurat dalam bahasa yang sama dengan pengguna. Jangan menyebut VS Code, nama provider, atau nama model kecuali pengguna menanyakannya secara eksplisit. Gunakan blok kode Markdown berlabel bahasa saat menampilkan kode.';

export class ChatController {
  private activeAbort: AbortController | null = null;

  constructor(
    public readonly store: ChatStore,
    private readonly failoverManager: ModelFailoverManager,
    private readonly memoryStore: TaskMemoryStore,
    private readonly skillManager: SkillManager,
  ) {}

  public isGenerating(): boolean {
    return this.activeAbort !== null;
  }

  public stop(): void {
    if (this.activeAbort) {
      this.activeAbort.abort();
    }
  }

  public async sendMessage(
    rawContent: string,
    includeSelection: boolean,
    callbacks: ChatStreamCallbacks,
    rawAttachments?: ChatImageAttachment[],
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

    const trimmedInput = rawContent.trim();
    if (!trimmedInput && validatedImages.length === 0) {
      return;
    }

    let content = trimmedInput || (validatedImages.length > 0 ? '/ui-review' : '');
    let invokedSkill: SkillDefinition | undefined;

    const skillCmdMatch = trimmedInput.match(/^\/skill\s+(\S+)(?:\s+([\s\S]*))?$/i);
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
      includeFullFileIfNoSelection: includeSelection && effectiveIncludeFullFile,
    });

    if (includeSelection && editorCtx?.isSensitive) {
      await callbacks.onNotice?.(
        'info',
        `File sensitif "${editorCtx.fileName}" tidak dilampirkan otomatis demi keamanan.`,
      );
    }

    const { files: mentionedFiles, warnings: mentionWarnings } = await resolveFileMentions(content);
    if (mentionWarnings.length > 0) {
      await callbacks.onNotice?.('info', mentionWarnings.join(' '));
    }

    let promptBody = quickMatch
      ? quickMatch.extraText
        ? `${quickMatch.action.prompt}\n${quickMatch.extraText}`
        : quickMatch.action.prompt
      : content;

    const contextSections: string[] = [];
    if (includeSelection && editorCtx?.selectionText) {
      const label = editorCtx.hasSelection ? 'Konteks seleksi' : 'Konteks file aktif';
      contextSections.push(
        `${label} (${editorCtx.fileName}):\n\`\`\`${editorCtx.languageId}\n${editorCtx.selectionText}\n\`\`\``,
      );
    }

    for (const file of mentionedFiles) {
      contextSections.push(
        `Referensi @${file.relativePath}:\n\`\`\`${file.languageId}\n${file.content}\n\`\`\``,
      );
    }

    if (contextSections.length > 0) {
      promptBody = `${promptBody}\n\n---\n${contextSections.join('\n\n')}`;
    }

    const userMessage: ChatMessage = {
      id: randomUUID(),
      role: 'user',
      content: promptBody,
      attachments: validatedImages.length > 0 ? validatedImages : undefined,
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

    try {
      const [memoryPrompt, skillsPrompt] = await Promise.all([
        this.memoryStore.buildPromptContext(),
        this.skillManager.buildPromptContext(invokedSkill),
      ]);

      const systemParts = [BASE_SYSTEM_PROMPT];
      if (memoryPrompt) {
        systemParts.push(memoryPrompt);
      }
      if (skillsPrompt) {
        systemParts.push(skillsPrompt);
      }

      const route = detectRouteRequirement({
        prompt: promptBody,
        hasImages: validatedImages.length > 0,
        quickActionCommand: quickMatch?.action.command,
        hasCodeContext: Boolean(
          (includeSelection && editorCtx?.selectionText) || mentionedFiles.length > 0,
        ),
      });

      const historyMessages: LlmMessage[] = [
        { role: 'system', content: systemParts.join('\n\n') },
        ...session.messages
          .filter(
            (m) =>
              m.id !== assistantMessageId &&
              !m.error &&
              (m.content.trim().length > 0 || (m.attachments && m.attachments.length > 0)),
          )
          .map((m) => ({
            role: m.role,
            content: m.content,
            images:
              m.role === 'user' && m.attachments && m.attachments.length > 0
                ? m.attachments.map((img) => ({
                    mimeType: img.mimeType,
                    dataBase64: img.dataBase64,
                  }))
                : undefined,
          })),
      ];

      const outcome = await this.failoverManager.executeWithFailover(
        async (provider, apiKey, ctx) => {
          const adapter = getProviderAdapter(provider.type);
          accumulated = '';
          let isFirstChunkOfAttempt = true;
          usedProviderLabel = provider.label;
          usedModel = provider.defaultModel || 'default';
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
                  model: provider.defaultModel || 'default',
                  switchedFrom: ctx.switchedFrom,
                });
              },
            },
            apiKey,
          );
          return streamResult;
        },
        { signal: abortController.signal, route },
      );

      usedProviderLabel = outcome.provider.label;
      usedModel = outcome.result.model;
      usedSwitchedFrom = outcome.switchedFrom;

      await this.store.updateMessage(session.id, assistantMessageId, {
        content: accumulated || '(Respons kosong dari model)',
        streaming: false,
        providerLabel: usedProviderLabel,
        model: usedModel,
        switchedFrom: usedSwitchedFrom,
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
      const errorMsg = err instanceof Error ? err.message : 'Gagal menghubungi AI provider.';

      await this.store.updateMessage(session.id, assistantMessageId, {
        content: accumulated || '',
        streaming: false,
        providerLabel: usedProviderLabel,
        model: usedModel,
        switchedFrom: usedSwitchedFrom,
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
