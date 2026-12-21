export type ChatRole = 'user' | 'assistant' | 'system';

export type ExecutionMode = 'single' | 'auto' | 'multi-agent';

export type AgentRoleId =
  | 'architect'
  | 'research'
  | 'creative'
  | 'producer'
  | 'ui_ux'
  | 'motion'
  | 'frontend'
  | 'backend'
  | 'api'
  | 'security'
  | 'bug_qa'
  | 'tester'
  | 'devops';

export interface AgentStepTrace {
  id: string;
  role: AgentRoleId;
  roleLabel: string;
  title: string;
  status: 'pending' | 'running' | 'done' | 'failed';
  providerLabel?: string;
  model?: string;
  output?: string;
  error?: string;
  durationMs?: number;
}

export type AllowedImageMimeType =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/gif';

export type AllowedVideoMimeType =
  | 'video/mp4'
  | 'video/webm'
  | 'video/quicktime';

export interface ChatImageAttachment {
  id: string;
  name: string;
  mimeType: AllowedImageMimeType;
  dataBase64: string;
  sizeBytes: number;
}

export interface ChatVideoAttachment {
  id: string;
  name: string;
  mimeType: AllowedVideoMimeType;
  filePath: string;
  sizeBytes: number;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  attachments?: ChatImageAttachment[];
  videos?: ChatVideoAttachment[];
  agentTrace?: AgentStepTrace[];
  createdAt: string;
  providerLabel?: string;
  model?: string;
  switchedFrom?: string;
  error?: string;
  streaming?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface ChatSnapshotPayload {
  sessions: Array<{
    id: string;
    title: string;
    messageCount: number;
    updatedAt: string;
  }>;
  activeSession: ChatSession | null;
  isGenerating: boolean;
}

export interface EditorSelectionContext {
  fileName: string;
  languageId: string;
  selectionText?: string;
  hasSelection: boolean;
  isSensitive?: boolean;
}
