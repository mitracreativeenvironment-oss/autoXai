export type AppTab = 'chat' | 'providers' | 'memory' | 'skills' | 'github';

export interface AppStatusPayload {
  version: string;
  workspaceName: string | null;
  workspacePath: string | null;
  autoFailover: boolean;
  autoCreateWorkspaceFolder: boolean;
  gitignoreMemory: boolean;
  activeProviderLabel: string | null;
  activeModel: string | null;
  isFallbackActive: boolean;
}

export type WebviewToHostMessage =
  | { type: 'ready' }
  | { type: 'requestStatus' }
  | { type: 'runCommand'; command: 'autoxai.rescanWorkspace' | 'autoxai.showQuickMenu' };

export type HostToWebviewMessage =
  | { type: 'status'; payload: AppStatusPayload }
  | { type: 'navigateTab'; tab: AppTab };
