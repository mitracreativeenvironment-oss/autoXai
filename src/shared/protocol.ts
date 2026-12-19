import type { ChatSnapshotPayload, EditorSelectionContext } from './chat';
import type {
  DetectedConfigCandidate,
  FailoverEvent,
  ProviderCooldownInfo,
  ProviderInput,
  ProviderProfile,
  ProviderTestResult,
} from './providers';

export type AppTab = 'chat' | 'providers' | 'memory' | 'skills' | 'github';

export interface AppStatusPayload {
  version: string;
  workspaceName: string | null;
  workspacePath: string | null;
  autoFailover: boolean;
  autoCreateWorkspaceFolder: boolean;
  gitignoreMemory: boolean;
  activeProviderId: string | null;
  activeProviderLabel: string | null;
  activeModel: string | null;
  isFallbackActive: boolean;
}

export interface ProvidersSnapshotPayload {
  providers: ProviderProfile[];
  activeProviderId: string | null;
  cooldowns: ProviderCooldownInfo[];
  failoverEvents: FailoverEvent[];
}

export type WebviewToHostMessage =
  | { type: 'ready' }
  | { type: 'requestStatus' }
  | { type: 'runCommand'; command: 'autoxai.rescanWorkspace' | 'autoxai.showQuickMenu' }
  | { type: 'providers:load' }
  | { type: 'providers:save'; input: ProviderInput }
  | { type: 'providers:delete'; id: string }
  | { type: 'providers:setActive'; id: string }
  | { type: 'providers:toggleEnabled'; id: string; enabled: boolean }
  | { type: 'providers:movePriority'; id: string; direction: 'up' | 'down' }
  | { type: 'providers:testSaved'; id: string }
  | { type: 'providers:testDraft'; input: ProviderInput }
  | { type: 'providers:clearCooldowns' }
  | { type: 'providers:detect' }
  | { type: 'providers:importDetected'; candidateId: string }
  | { type: 'chat:load' }
  | { type: 'chat:newSession' }
  | { type: 'chat:selectSession'; sessionId: string }
  | { type: 'chat:deleteSession'; sessionId: string }
  | { type: 'chat:send'; content: string; includeSelection: boolean }
  | { type: 'chat:stop' }
  | { type: 'chat:copyCode'; code: string }
  | { type: 'chat:insertCode'; code: string }
  | { type: 'chat:replaceCode'; code: string };

export type HostToWebviewMessage =
  | { type: 'status'; payload: AppStatusPayload }
  | { type: 'navigateTab'; tab: AppTab }
  | { type: 'providers:snapshot'; payload: ProvidersSnapshotPayload }
  | {
      type: 'providers:testResult';
      target: 'saved' | 'draft';
      providerId?: string;
      result: ProviderTestResult;
    }
  | { type: 'providers:detected'; candidates: DetectedConfigCandidate[] }
  | {
      type: 'providers:notice';
      level: 'info' | 'success' | 'error';
      message: string;
      savedProviderId?: string;
    }
  | { type: 'chat:snapshot'; payload: ChatSnapshotPayload }
  | {
      type: 'chat:delta';
      sessionId: string;
      messageId: string;
      chunk: string;
      reset?: boolean;
      providerLabel: string;
      model: string;
      switchedFrom?: string;
    }
  | {
      type: 'chat:done';
      sessionId: string;
      messageId: string;
      providerLabel?: string;
      model?: string;
      switchedFrom?: string;
      error?: string;
      cancelled?: boolean;
    }
  | { type: 'chat:editorContext'; context: EditorSelectionContext | null }
  | { type: 'chat:notice'; level: 'info' | 'success' | 'error'; message: string };
