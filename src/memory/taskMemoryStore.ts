import { mkdir, readFile, writeFile } from 'node:fs/promises';
import * as vscode from 'vscode';
import type { ChatSession } from '../shared/chat';
import type { TaskMemorySnapshot, WorkspaceScanReport } from '../shared/workspace';
import { getAutoxaiPaths } from '../scanner/workspaceScanner';
import type { ModelFailoverManager } from '../providers/failoverManager';
import { getProviderAdapter } from '../providers/registry';
import { toAdapterProfile } from '../providers/types';
import { sanitizeMemoryText, truncateForPrompt } from './privacy';

const PAUSED_KEY = 'autoxai.memory.paused.v1';
const PINNED_NOTES_KEY = 'autoxai.memory.pinnedNotes.v1';
const FALLBACK_MEMORY_KEY = 'autoxai.memory.fallbackMemory.v1';
const FALLBACK_ACTIVE_KEY = 'autoxai.memory.fallbackActiveTask.v1';
const LAST_UPDATED_KEY = 'autoxai.memory.lastUpdatedAt.v1';

const MAX_MEMORY_PROMPT_CHARS = 3500;
const MAX_ACTIVE_TASK_PROMPT_CHARS = 2500;

export class TaskMemoryStore implements vscode.Disposable {
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  public readonly onDidChange = this.changeEmitter.event;
  private isSummarizing = false;

  constructor(private readonly context: vscode.ExtensionContext) {}

  private get workspaceFolder(): vscode.WorkspaceFolder | undefined {
    return vscode.workspace.workspaceFolders?.[0];
  }

  private get storage(): vscode.Memento {
    return this.workspaceFolder ? this.context.workspaceState : this.context.globalState;
  }

  public isPaused(): boolean {
    return this.storage.get<boolean>(PAUSED_KEY, false);
  }

  public async setPaused(paused: boolean): Promise<void> {
    await this.storage.update(PAUSED_KEY, paused);
    this.changeEmitter.fire();
  }

  public getPinnedNotes(): string[] {
    const raw = this.storage.get<string[]>(PINNED_NOTES_KEY, []);
    return Array.isArray(raw) ? raw : [];
  }

  public async addPinnedNote(note: string): Promise<void> {
    const clean = sanitizeMemoryText(note.trim());
    if (!clean) {
      return;
    }
    const next = [...this.getPinnedNotes(), clean].slice(0, 30);
    await this.storage.update(PINNED_NOTES_KEY, next);
    await this.touchUpdated();
    this.changeEmitter.fire();
  }

  public async removePinnedNote(index: number): Promise<void> {
    const current = this.getPinnedNotes();
    if (index < 0 || index >= current.length) {
      return;
    }
    const next = current.filter((_, i) => i !== index);
    await this.storage.update(PINNED_NOTES_KEY, next);
    await this.touchUpdated();
    this.changeEmitter.fire();
  }

  public async readSnapshot(lastScan: WorkspaceScanReport | null): Promise<TaskMemorySnapshot> {
    const folder = this.workspaceFolder;
    const { memoryContent, activeTaskContent } = await this.readFiles();
    return {
      workspaceName: folder?.name ?? null,
      workspacePath: folder?.uri.fsPath ?? null,
      paused: this.isPaused(),
      memoryContent,
      activeTaskContent,
      pinnedNotes: this.getPinnedNotes(),
      lastUpdatedAt: this.storage.get<string | null>(LAST_UPDATED_KEY, null),
      lastScan,
      isSummarizing: this.isSummarizing,
    };
  }

  public async saveContents(memoryContent: string, activeTaskContent: string): Promise<void> {
    const cleanMemory = sanitizeMemoryText(memoryContent);
    const cleanActive = sanitizeMemoryText(activeTaskContent);
    const folder = this.workspaceFolder;

    if (folder) {
      const paths = getAutoxaiPaths(folder.uri.fsPath);
      await mkdir(paths.memoryDir, { recursive: true });
      await writeFile(paths.memoryFile, cleanMemory, 'utf8');
      await writeFile(paths.activeTaskFile, cleanActive, 'utf8');
    } else {
      await this.context.globalState.update(FALLBACK_MEMORY_KEY, cleanMemory);
      await this.context.globalState.update(FALLBACK_ACTIVE_KEY, cleanActive);
    }

    await this.touchUpdated();
    this.changeEmitter.fire();
  }

  public async resetActiveTask(): Promise<void> {
    const name = this.workspaceFolder?.name ?? 'Workspace';
    const template = [
      `# Pekerjaan Aktif — ${name}`,
      '',
      '- **Status:** Direset oleh pengguna',
      '- **Tujuan:** (Belum ada tugas aktif tercatat.)',
      `- **Diperbarui:** ${new Date().toISOString()}`,
      '',
      '## Progres & Catatan',
      '- Siap memulai pekerjaan baru.',
      '',
    ].join('\n');
    const { memoryContent } = await this.readFiles();
    await this.saveContents(memoryContent, template);
  }

  public async updateActiveTaskFromTurn(params: {
    taskTitle: string;
    userMessage: string;
    assistantSummary: string;
    activeFile: string | null;
  }): Promise<void> {
    if (this.isPaused()) {
      return;
    }
    const name = this.workspaceFolder?.name ?? 'Workspace';
    const shortUser = sanitizeMemoryText(params.userMessage.replace(/\s+/g, ' ').trim()).slice(
      0,
      240,
    );
    const shortAssistant = sanitizeMemoryText(
      params.assistantSummary.replace(/\s+/g, ' ').trim(),
    ).slice(0, 320);

    const lines = [
      `# Pekerjaan Aktif — ${name}`,
      '',
      `- **Tugas:** ${sanitizeMemoryText(params.taskTitle)}`,
      `- **File aktif terakhir:** ${params.activeFile ?? '-'}`,
      `- **Diperbarui:** ${new Date().toISOString()}`,
      '',
      '## Permintaan Terakhir',
      shortUser || '-',
      '',
      '## Ringkasan Respons Terakhir',
      shortAssistant || '-',
      '',
    ];

    const { memoryContent } = await this.readFiles();
    await this.saveContents(memoryContent, lines.join('\n'));
  }

  public async summarizeSessionToMemory(
    session: ChatSession,
    failoverManager: ModelFailoverManager,
  ): Promise<string> {
    if (this.isSummarizing) {
      throw new Error('Proses ringkasan memori sedang berjalan.');
    }
    if (session.messages.length === 0) {
      throw new Error('Belum ada percakapan untuk diringkas ke memori.');
    }

    this.isSummarizing = true;
    this.changeEmitter.fire();

    try {
      const { memoryContent, activeTaskContent } = await this.readFiles();
      const transcript = session.messages
        .filter((m) => !m.error && m.content.trim())
        .slice(-20)
        .map((m) => `${m.role === 'user' ? 'USER' : 'ASSISTANT'}: ${sanitizeMemoryText(m.content)}`)
        .join('\n\n');

      const prompt = [
        'Ringkas percakapan pekerjaan berikut menjadi catatan Markdown singkat dan padat untuk disimpan di `memory.md` proyek.',
        'Fokus hanya pada: (1) tujuan proyek/tugas, (2) keputusan teknis yang sudah diambil, (3) progres terakhir, dan (4) langkah berikutnya.',
        'Jangan sertakan rahasia, API key, token, atau teks basa-basi.',
        '',
        '## Memori Sebelumnya',
        truncateForPrompt(memoryContent, 2000),
        '',
        '## Percakapan Terbaru',
        truncateForPrompt(transcript, 6000),
      ].join('\n');

      let summarized = '';
      await failoverManager.executeWithFailover(async (provider, apiKey) => {
        const adapter = getProviderAdapter(provider.type);
        summarized = '';
        await adapter.streamChat(
          toAdapterProfile(provider),
          {
            messages: [
              {
                role: 'system',
                content:
                  'Kamu adalah asisten pencatat memori proyek. Hasilkan Markdown rapi dalam bahasa Indonesia tanpa kalimat pembuka/penutup.',
              },
              { role: 'user', content: prompt },
            ],
            onChunk: (chunk) => {
              summarized += chunk;
            },
          },
          apiKey,
        );
      });

      const cleanSummary = sanitizeMemoryText(summarized.trim());
      if (!cleanSummary) {
        throw new Error('Model tidak mengembalikan ringkasan memori.');
      }

      await this.saveContents(cleanSummary, activeTaskContent);
      return cleanSummary;
    } finally {
      this.isSummarizing = false;
      this.changeEmitter.fire();
    }
  }

  public async buildPromptContext(): Promise<string | null> {
    if (this.isPaused()) {
      return null;
    }
    const { memoryContent, activeTaskContent } = await this.readFiles();
    const pinned = this.getPinnedNotes();
    const parts: string[] = [];

    if (pinned.length > 0) {
      parts.push(
        `### Catatan Disematkan (Pinned)\n${pinned.map((n) => `- ${sanitizeMemoryText(n)}`).join('\n')}`,
      );
    }

    const cleanMem = sanitizeMemoryText(memoryContent).trim();
    if (cleanMem && !cleanMem.includes('Belum diisi — akan diperbarui otomatis atau manual.')) {
      parts.push(
        `### Memori Proyek (.autoxai/memory/memory.md)\n${truncateForPrompt(cleanMem, MAX_MEMORY_PROMPT_CHARS)}`,
      );
    }

    const cleanActive = sanitizeMemoryText(activeTaskContent).trim();
    if (cleanActive && !cleanActive.includes('(Belum ada tugas aktif tercatat.)')) {
      parts.push(
        `### Pekerjaan Aktif (.autoxai/memory/active-task.md)\n${truncateForPrompt(cleanActive, MAX_ACTIVE_TASK_PROMPT_CHARS)}`,
      );
    }

    if (parts.length === 0) {
      return null;
    }

    return `## Konteks Memori Pekerjaan (autoXai Smart Memory)\n${parts.join('\n\n')}`;
  }

  private async readFiles(): Promise<{ memoryContent: string; activeTaskContent: string }> {
    const folder = this.workspaceFolder;
    if (folder) {
      const paths = getAutoxaiPaths(folder.uri.fsPath);
      const [memoryContent, activeTaskContent] = await Promise.all([
        readFile(paths.memoryFile, 'utf8').catch(() => ''),
        readFile(paths.activeTaskFile, 'utf8').catch(() => ''),
      ]);
      return { memoryContent, activeTaskContent };
    }
    return {
      memoryContent: this.context.globalState.get<string>(FALLBACK_MEMORY_KEY, ''),
      activeTaskContent: this.context.globalState.get<string>(FALLBACK_ACTIVE_KEY, ''),
    };
  }

  private async touchUpdated(): Promise<void> {
    await this.storage.update(LAST_UPDATED_KEY, new Date().toISOString());
  }

  public dispose(): void {
    this.changeEmitter.dispose();
  }
}
