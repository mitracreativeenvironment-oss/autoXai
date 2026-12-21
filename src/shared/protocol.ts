import type {
  AgentStepTrace,
  ChatImageAttachment,
  ChatSnapshotPayload,
  ChatVideoAttachment,
  EditorSelectionContext,
  ExecutionMode,
} from './chat';
import type {
  DiscoveredSshKey,
  GenerateDeployKeyInput,
  GitHubSnapshotPayload,
  ImportDeployKeyInput,
  UpdateDeployKeyInput,
} from './github';
import type {
  DetectedConfigCandidate,
  FailoverEvent,
  ProviderCooldownInfo,
  ProviderFailoverStats,
  ProviderInput,
  ProviderProfile,
  ProviderTestResult,
} from './providers';
import type {
  SkillInput,
  SkillsSnapshotPayload,
  TaskMemorySnapshot,
  WorkspaceScanReport,
} from './workspace';

export type AppTab = 'chat' | 'video' | 'audio' | 'providers' | 'memory' | 'skills' | 'github';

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

export type VideoJobStatus =
  | 'blocked_no_backend'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'canceled';

export interface VideoJobPayload {
  id: string;
  jobRelativeDir: string;
  prompt: string;
  createdAt: string;
  updatedAt?: string;
  status: VideoJobStatus;
  provider?: string;
  outputPath?: string;
  mimeType?: string;
  bytes?: number;
  error?: string;
  note?: string;
}

export interface VideoBackendStatus {
  available: boolean;
  providerId: string | null;
  message: string;
}

export interface VideoJobsPayload {
  jobs: VideoJobPayload[];
  backend: VideoBackendStatus;
}

export interface VideoGenerateRequest {
  prompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  durationSeconds: number;
  fps: number;
  seed: number;
}

export type AudioJobStatus =
  | 'blocked_no_backend'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'canceled';

export interface AudioJobPayload {
  id: string;
  jobRelativeDir: string;
  prompt: string;
  createdAt: string;
  updatedAt?: string;
  status: AudioJobStatus;
  provider?: string;
  outputPath?: string;
  mimeType?: string;
  bytes?: number;
  error?: string;
  note?: string;
}

export interface AudioBackendStatus {
  available: boolean;
  providerId: string | null;
  message: string;
}

export interface AudioJobsPayload {
  jobs: AudioJobPayload[];
  backend: AudioBackendStatus;
}

export interface AudioGenerateRequest {
  prompt: string;
  negativePrompt: string;
  durationSeconds: number;
  sampleRate: number;
  seed: number;
  steps: number;
  cfg: number;
}

export interface ProvidersSnapshotPayload {
  providers: ProviderProfile[];
  activeProviderId: string | null;
  cooldowns: ProviderCooldownInfo[];
  failoverEvents: FailoverEvent[];
  stats: ProviderFailoverStats[];
}

export type WebviewToHostMessage =
  | { type: 'ready' }
  | { type: 'requestStatus' }
  | {
      type: 'runCommand';
      command:
        | 'autoxai.rescanWorkspace'
        | 'autoxai.showQuickMenu'
        | 'autoxai.backupData'
        | 'autoxai.restoreData';
    }
  | { type: 'providers:load' }
  | { type: 'providers:save'; input: ProviderInput }
  | { type: 'providers:delete'; id: string }
  | { type: 'providers:setActive'; id: string }
  | { type: 'providers:toggleEnabled'; id: string; enabled: boolean }
  | { type: 'providers:movePriority'; id: string; direction: 'up' | 'down' }
  | { type: 'providers:testSaved'; id: string }
  | { type: 'providers:testDraft'; input: ProviderInput }
  | { type: 'providers:clearCooldowns' }
  | { type: 'providers:resetStats' }
  | { type: 'providers:detect' }
  | { type: 'providers:importDetected'; candidateId: string }
  | { type: 'chat:load' }
  | { type: 'chat:newSession' }
  | { type: 'chat:selectSession'; sessionId: string }
  | { type: 'chat:deleteSession'; sessionId: string }
  | {
      type: 'chat:send';
      content: string;
      includeSelection: boolean;
      attachments?: ChatImageAttachment[];
      videos?: ChatVideoAttachment[];
      executionMode?: ExecutionMode;
    }
  | { type: 'chat:pickVideo' }
  | { type: 'chat:searchFiles'; query: string }
  | { type: 'chat:stop' }
  | { type: 'chat:copyCode'; code: string }
  | { type: 'chat:insertCode'; code: string }
  | { type: 'chat:replaceCode'; code: string }
  | { type: 'memory:load' }
  | { type: 'memory:rescan' }
  | { type: 'memory:save'; memoryContent: string; activeTaskContent: string }
  | { type: 'memory:setPaused'; paused: boolean }
  | { type: 'memory:addPin'; note: string }
  | { type: 'memory:removePin'; index: number }
  | { type: 'memory:resetActiveTask' }
  | { type: 'memory:summarizeChat' }
  | { type: 'memory:openFile'; file: 'memory' | 'activeTask' | 'github' }
  | { type: 'skills:load' }
  | { type: 'skills:save'; input: SkillInput }
  | { type: 'skills:delete'; id: string }
  | { type: 'skills:toggleActive'; id: string; active: boolean }
  | { type: 'skills:setAllActive'; active: boolean }
  | { type: 'skills:openFile'; id: string }
  | { type: 'skills:restoreDefaults' }
  | { type: 'github:load' }
  | { type: 'github:generate'; input: GenerateDeployKeyInput }
  | { type: 'github:import'; input: ImportDeployKeyInput }
  | { type: 'github:update'; input: UpdateDeployKeyInput }
  | { type: 'github:delete'; id: string }
  | { type: 'github:rotate'; id: string }
  | { type: 'github:test'; id: string }
  | { type: 'github:copyPublicKey'; id: string }
  | { type: 'github:applyToWorkspace'; id: string }
  | { type: 'github:scanSshDir' }
  | { type: 'github:browsePrivateKey' }
  | { type: 'github:gitAction'; id: string; action: 'clone' | 'fetch' | 'pull' | 'push' }
    | { type: 'github:openDeployKeysPage'; repoUrl: string }
    | { type: 'video:load' }
    | { type: 'video:generate'; input: VideoGenerateRequest }
    | { type: 'video:cancel'; jobId: string }
    | { type: 'video:open'; jobId: string }
    | { type: 'video:openFolder'; jobId: string }
    | { type: 'video:preview'; jobId: string }
    | { type: 'video:fromChat' }
    | { type: 'audio:load' }
    | { type: 'audio:generate'; input: AudioGenerateRequest }
    | { type: 'audio:cancel'; jobId: string }
    | { type: 'audio:open'; jobId: string }
    | { type: 'audio:openFolder'; jobId: string }
    | { type: 'audio:preview'; jobId: string }
    | { type: 'audio:fromChat' };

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
  | {
      type: 'chat:agentTrace';
      sessionId: string;
      messageId: string;
      trace: AgentStepTrace[];
    }
  | { type: 'chat:editorContext'; context: EditorSelectionContext | null }
  | { type: 'chat:fileSuggestions'; files: string[] }
  | { type: 'chat:selectedVideo'; video: ChatVideoAttachment }
  | { type: 'chat:notice'; level: 'info' | 'success' | 'error'; message: string }
  | { type: 'memory:snapshot'; payload: TaskMemorySnapshot }
  | { type: 'memory:scanReport'; report: WorkspaceScanReport }
  | { type: 'memory:notice'; level: 'info' | 'success' | 'error'; message: string }
  | { type: 'skills:snapshot'; payload: SkillsSnapshotPayload }
  | { type: 'skills:notice'; level: 'info' | 'success' | 'error'; message: string }
  | { type: 'github:snapshot'; payload: GitHubSnapshotPayload }
  | { type: 'github:discoveredKeys'; keys: DiscoveredSshKey[] }
  | { type: 'github:selectedKeyPath'; path: string }
  | { type: 'github:busy'; id: string | null; action: string | null }
  | { type: 'github:notice'; level: 'info' | 'success' | 'error'; message: string }
  | { type: 'video:prompt'; prompt: string }
  | { type: 'video:jobs'; payload: VideoJobsPayload }
  | { type: 'video:progress'; jobId: string; message: string; stage?: string }
  | { type: 'video:result'; job: VideoJobPayload }
  | {
      type: 'video:previewResult';
      jobId: string;
      src: string;
      fileName: string;
      mimeType: string;
    }
  | { type: 'video:notice'; level: 'info' | 'success' | 'error'; message: string }
  | { type: 'audio:prompt'; prompt: string }
  | { type: 'audio:jobs'; payload: AudioJobsPayload }
  | { type: 'audio:progress'; jobId: string; message: string; stage?: string }
  | { type: 'audio:result'; job: AudioJobPayload }
  | {
      type: 'audio:previewResult';
      jobId: string;
      src: string;
      fileName: string;
      mimeType: string;
    }
  | { type: 'audio:notice'; level: 'info' | 'success' | 'error'; message: string };
