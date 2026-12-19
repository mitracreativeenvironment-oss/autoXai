import { randomUUID } from 'node:crypto';
import type { ModelFailoverManager } from '../providers/failoverManager';
import { getProviderAdapter } from '../providers/registry';
import { isAbortError } from '../providers/streamHelpers';
import { toAdapterProfile, type LlmMessage } from '../providers/types';
import { getActiveEditorContext } from '../context/editorContext';
import type { ChatMessage } from '../shared/chat';
import type { ChatStore } from './chatStore';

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
}

const SYSTEM_PROMPT =
  'Kamu adalah autoXai, asisten AI coding & produktivitas kerja di dalam VS Code. Jawablah ringkas, jelas, dan akurat dalam bahasa yang sama dengan pengguna. Gunakan blok kode Markdown berlabel bahasa saat menampilkan kode.';

export class ChatController {
  private activeAbort: AbortController | null = null;

  constructor(
    public readonly store: ChatStore,
    private readonly failoverManager: ModelFailoverManager,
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
  ): Promise<void> {
    if (this.activeAbort) {
      return;
    }
    const content = rawContent.trim();
    if (!content) {
      return;
    }

    let session = this.store.getActiveSession();
    if (!session) {
      session = await this.store.createSession();
    }

    let composedUserContent = content;
    if (includeSelection) {
      const editorCtx = getActiveEditorContext();
      if (editorCtx?.selectionText) {
        composedUserContent = `${content}\n\n---\nKonteks seleksi (${editorCtx.fileName}):\n\`\`\`${editorCtx.languageId}\n${editorCtx.selectionText}\n\`\`\``;
      }
    }

    const userMessage: ChatMessage = {
      id: randomUUID(),
      role: 'user',
      content: composedUserContent,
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

    const historyMessages: LlmMessage[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      ...session.messages
        .filter((m) => m.id !== assistantMessageId && !m.error && m.content.trim().length > 0)
        .map((m) => ({
          role: m.role,
          content: m.content,
        })),
    ];

    let accumulated = '';
    let usedProviderLabel: string | undefined;
    let usedModel: string | undefined;
    let usedSwitchedFrom: string | undefined;

    try {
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
        { signal: abortController.signal },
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
    }
  }
}
