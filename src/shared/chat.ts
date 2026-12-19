export type ChatRole = 'user' | 'assistant' | 'system';

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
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
