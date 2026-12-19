import { randomUUID } from 'node:crypto';
import * as vscode from 'vscode';
import type { ChatMessage, ChatSession, ChatSnapshotPayload } from '../shared/chat';

const SESSIONS_KEY = 'autoxai.chat.sessions.v1';
const ACTIVE_SESSION_KEY = 'autoxai.chat.activeSessionId.v1';
const MAX_SESSIONS = 40;

function makeTitleFromText(text: string): string {
  const single = text.replace(/\s+/g, ' ').trim();
  if (!single) {
    return 'Percakapan Baru';
  }
  return single.length > 48 ? `${single.slice(0, 48)}...` : single;
}

export class ChatStore {
  constructor(private readonly context: vscode.ExtensionContext) {}

  private get storage(): vscode.Memento {
    return vscode.workspace.workspaceFolders?.length
      ? this.context.workspaceState
      : this.context.globalState;
  }

  public listSessions(): ChatSession[] {
    const raw = this.storage.get<ChatSession[]>(SESSIONS_KEY, []);
    return Array.isArray(raw)
      ? raw.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      : [];
  }

  public getActiveSession(): ChatSession | null {
    const sessions = this.listSessions();
    const activeId = this.storage.get<string | null>(ACTIVE_SESSION_KEY, null);
    if (activeId) {
      const found = sessions.find((s) => s.id === activeId);
      if (found) {
        return found;
      }
    }
    return sessions[0] ?? null;
  }

  public getSnapshot(isGenerating: boolean): ChatSnapshotPayload {
    const sessions = this.listSessions();
    const activeSession = this.getActiveSession();
    return {
      sessions: sessions.map((s) => ({
        id: s.id,
        title: s.title,
        messageCount: s.messages.length,
        updatedAt: s.updatedAt,
      })),
      activeSession,
      isGenerating,
    };
  }

  public async createSession(): Promise<ChatSession> {
    const now = new Date().toISOString();
    const session: ChatSession = {
      id: randomUUID(),
      title: 'Percakapan Baru',
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    const next = [session, ...this.listSessions()].slice(0, MAX_SESSIONS);
    await this.storage.update(SESSIONS_KEY, next);
    await this.storage.update(ACTIVE_SESSION_KEY, session.id);
    return session;
  }

  public async selectSession(sessionId: string): Promise<ChatSession | null> {
    const found = this.listSessions().find((s) => s.id === sessionId);
    if (!found) {
      return null;
    }
    await this.storage.update(ACTIVE_SESSION_KEY, found.id);
    return found;
  }

  public async deleteSession(sessionId: string): Promise<boolean> {
    const sessions = this.listSessions();
    const remaining = sessions.filter((s) => s.id !== sessionId);
    if (remaining.length === sessions.length) {
      return false;
    }
    await this.storage.update(SESSIONS_KEY, remaining);
    const activeId = this.storage.get<string | null>(ACTIVE_SESSION_KEY, null);
    if (activeId === sessionId) {
      await this.storage.update(ACTIVE_SESSION_KEY, remaining[0]?.id ?? null);
    }
    return true;
  }

  public async appendMessage(sessionId: string, message: ChatMessage): Promise<ChatSession> {
    const sessions = this.listSessions();
    const idx = sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) {
      throw new Error('Sesi chat tidak ditemukan.');
    }
    const existing = sessions[idx];
    const isFirstUserMsg =
      message.role === 'user' && !existing.messages.some((m) => m.role === 'user');
    const updated: ChatSession = {
      ...existing,
      title: isFirstUserMsg ? makeTitleFromText(message.content) : existing.title,
      messages: [...existing.messages, message],
      updatedAt: new Date().toISOString(),
    };
    sessions[idx] = updated;
    await this.storage.update(SESSIONS_KEY, sessions);
    return updated;
  }

  public async updateMessage(
    sessionId: string,
    messageId: string,
    patch: Partial<ChatMessage>,
  ): Promise<void> {
    const sessions = this.listSessions();
    const idx = sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) {
      return;
    }
    const session = sessions[idx];
    const msgIdx = session.messages.findIndex((m) => m.id === messageId);
    if (msgIdx === -1) {
      return;
    }
    const updatedMessages = [...session.messages];
    updatedMessages[msgIdx] = { ...updatedMessages[msgIdx], ...patch };
    sessions[idx] = {
      ...session,
      messages: updatedMessages,
      updatedAt: new Date().toISOString(),
    };
    await this.storage.update(SESSIONS_KEY, sessions);
  }
}
