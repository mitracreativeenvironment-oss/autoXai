import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import type { ChatController } from '../chat/chatController';
import { validateVideoFile } from '../chat/videoHandler';
import type { ApiConfigManager } from '../config/apiConfigManager';
import { normalizeBaseUrl } from '../config/apiConfigManager';
import {
  detectProviderConfigs,
  candidateToProviderInput,
  stripSecretFromCandidate,
  type InternalDetectedCandidate,
} from '../config/autoDetect';
import {
  getActiveEditorContext,
  insertCodeAtCursor,
  replaceActiveSelection,
} from '../context/editorContext';
import { searchWorkspaceFiles } from '../context/fileMentions';
import {
  getDeployKeysSettingsUrl,
  type GitHubDeployKeyManager,
} from '../github/deployKeyManager';
import type { TaskMemoryStore } from '../memory/taskMemoryStore';
import type { ModelFailoverManager } from '../providers/failoverManager';
import { getProviderAdapter } from '../providers/registry';
import { toAdapterProfile } from '../providers/types';
import { getAutoxaiPaths, type WorkspaceScanner } from '../scanner/workspaceScanner';
import type {
  AppStatusPayload,
  AppTab,
  HostToWebviewMessage,
  ProvidersSnapshotPayload,
  WebviewToHostMessage,
} from '../shared/protocol';
import type { ProviderInput } from '../shared/providers';
import type {
  GenerateDeployKeyInput,
  ImportDeployKeyInput,
  UpdateDeployKeyInput,
} from '../shared/github';
import type { SkillInput, WorkspaceScanReport } from '../shared/workspace';
import type { SkillManager } from '../skills/skillManager';
import type { MediaGenerationService } from '../media/mediaGenerationService';
import type { MediaOutputService } from '../chat/mediaOutputService';
import type { MediaManifest } from '../chat/mediaOutput';
import { detectMediaRequests } from '../chat/mediaRequest';
import type {
  AudioBackendStatus,
  AudioJobPayload,
  AudioJobsPayload,
  VideoBackendStatus,
  VideoJobPayload,
  VideoJobsPayload,
} from '../shared/protocol';

function toVideoJobPayload(manifest: MediaManifest): VideoJobPayload {
  const output = manifest.outputs?.[0];
  return {
    id: manifest.id,
    jobRelativeDir: manifest.jobDir,
    prompt: manifest.prompt,
    createdAt: manifest.createdAt,
    updatedAt: manifest.updatedAt,
    status: manifest.status,
    provider: manifest.provider,
    outputPath: output?.path,
    mimeType: output?.mimeType,
    bytes: output?.bytes,
    error: manifest.error,
    note: manifest.note,
  };
}

function toAudioJobPayload(manifest: MediaManifest): AudioJobPayload {
  const output = manifest.outputs?.[0];
  return {
    id: manifest.id,
    jobRelativeDir: manifest.jobDir,
    prompt: manifest.prompt,
    createdAt: manifest.createdAt,
    updatedAt: manifest.updatedAt,
    status: manifest.status,
    provider: manifest.provider,
    outputPath: output?.path,
    mimeType: output?.mimeType,
    bytes: output?.bytes,
    error: manifest.error,
    note: manifest.note,
  };
}

export class MainViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'autoxai.mainView';

  private view?: vscode.WebviewView;
  private pendingTab?: AppTab;
  private pendingVideoPrompt: string | null = null;
  private pendingAudioPrompt: string | null = null;
  private readonly videoAborts = new Map<string, AbortController>();
  private readonly audioAborts = new Map<string, AbortController>();
  private lastDetected: InternalDetectedCandidate[] = [];

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly configManager: ApiConfigManager,
    private readonly failoverManager: ModelFailoverManager,
    private readonly chatController: ChatController,
    private readonly workspaceScanner: WorkspaceScanner,
    private readonly memoryStore: TaskMemoryStore,
    private readonly skillManager: SkillManager,
    private readonly githubManager: GitHubDeployKeyManager,
    private readonly mediaGenerationService: MediaGenerationService,
    private readonly mediaOutputService: MediaOutputService,
  ) {}

  public resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, 'dist'),
        vscode.Uri.joinPath(this.context.extensionUri, 'media'),
        ...(vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri),
      ],
    };

    webviewView.webview.html = this.getHtmlForWebview(webviewView.webview);

    if (this.pendingVideoPrompt) {
      const prompt = this.pendingVideoPrompt;
      this.pendingVideoPrompt = null;
      void this.postMessage({ type: 'video:prompt', prompt });
    }
    if (this.pendingAudioPrompt) {
      const prompt = this.pendingAudioPrompt;
      this.pendingAudioPrompt = null;
      void this.postMessage({ type: 'audio:prompt', prompt });
    }

    const messageDisposable = webviewView.webview.onDidReceiveMessage(
      (message: WebviewToHostMessage) => {
        void this.handleMessage(message);
      },
    );

    const workspaceDisposable = vscode.workspace.onDidChangeWorkspaceFolders(() => {
      void this.pushStatus();
    });

    const configDisposable = vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('autoxai.media.video')) {
        void this.pushVideoSnapshot();
      }
      if (event.affectsConfiguration('autoxai.media.audio')) {
        void this.pushAudioSnapshot();
      }
      if (event.affectsConfiguration('autoxai')) {
        void this.pushStatus();
      }
    });

    const editorDisposable = vscode.window.onDidChangeActiveTextEditor(() => {
      void this.pushEditorContext();
      void this.pushSkillsSnapshot();
    });

    const selectionDisposable = vscode.window.onDidChangeTextEditorSelection(() => {
      void this.pushEditorContext();
    });

    webviewView.onDidDispose(() => {
      messageDisposable.dispose();
      workspaceDisposable.dispose();
      configDisposable.dispose();
      editorDisposable.dispose();
      selectionDisposable.dispose();
      if (this.view === webviewView) {
        this.view = undefined;
      }
    });
  }

  public async revealTab(tab: AppTab): Promise<void> {
    this.pendingTab = tab;
    await vscode.commands.executeCommand(`${MainViewProvider.viewType}.focus`);
    if (this.view) {
      await this.postMessage({ type: 'navigateTab', tab });
      this.pendingTab = undefined;
    }
  }

  public async runQuickChatAction(command: string): Promise<void> {
    await this.revealTab('chat');
    void this.chatController.sendMessage(command, true, {
      onSnapshot: () => this.pushChatSnapshot(),
      onDelta: (payload) => this.postMessage({ type: 'chat:delta', ...payload }),
      onDone: (payload) => this.postMessage({ type: 'chat:done', ...payload }),
      onNotice: (level, text) =>
        this.postMessage({ type: 'chat:notice', level, message: text }),
    });
  }

  public async openVideoPrompt(prompt: string): Promise<void> {
    this.pendingVideoPrompt = prompt;
    this.pendingTab = 'video';
    await vscode.commands.executeCommand(`${MainViewProvider.viewType}.focus`);
    if (this.view) {
      await this.postMessage({ type: 'video:prompt', prompt });
      this.pendingTab = undefined;
    }
  }

  public async pushVideoSnapshot(): Promise<void> {
    try {
      const manifests = await this.mediaOutputService.listJobs('video', 20);
      const backend = await this.mediaGenerationService.getBackendStatus('video');
      const payload: VideoJobsPayload = {
        jobs: manifests.map(toVideoJobPayload),
        backend,
      };
      await this.postMessage({ type: 'video:jobs', payload });
      return;
    } catch (err) {
      const backend: VideoBackendStatus = {
        available: false,
        providerId: null,
        message: `Gagal membaca riwayat video: ${
          err instanceof Error ? err.message : 'kesalahan tidak diketahui'
        }`,
      };
      await this.postMessage({ type: 'video:jobs', payload: { jobs: [], backend } });
    }
  }

  public async pushAudioSnapshot(): Promise<void> {
    try {
      const manifests = await this.mediaOutputService.listJobs('audio', 20);
      const backend = await this.mediaGenerationService.getBackendStatus('audio');
      const payload: AudioJobsPayload = {
        jobs: manifests.map(toAudioJobPayload),
        backend,
      };
      await this.postMessage({ type: 'audio:jobs', payload });
      return;
    } catch (err) {
      const backend: AudioBackendStatus = {
        available: false,
        providerId: null,
        message: `Gagal membaca riwayat audio: ${
          err instanceof Error ? err.message : 'kesalahan tidak diketahui'
        }`,
      };
      await this.postMessage({ type: 'audio:jobs', payload: { jobs: [], backend } });
    }
  }

  public async openAudioPrompt(prompt: string): Promise<void> {
    this.pendingAudioPrompt = prompt;
    this.pendingTab = 'audio';
    await vscode.commands.executeCommand(`${MainViewProvider.viewType}.focus`);
    if (this.view) {
      await this.postMessage({ type: 'audio:prompt', prompt });
      this.pendingTab = undefined;
    }
  }

  public async pushStatus(): Promise<void> {
    await this.postMessage({
      type: 'status',
      payload: this.buildStatusPayload(),
    });
  }

  public async pushProvidersSnapshot(): Promise<void> {
    const payload: ProvidersSnapshotPayload = {
      providers: this.configManager.list(),
      activeProviderId: this.configManager.getActiveProviderId(),
      cooldowns: this.failoverManager.getCooldowns(),
      failoverEvents: this.failoverManager.getEvents(),
      stats: this.failoverManager.getStats(),
    };
    await this.postMessage({ type: 'providers:snapshot', payload });
  }

  public async pushChatSnapshot(): Promise<void> {
    await this.postMessage({
      type: 'chat:snapshot',
      payload: this.chatController.store.getSnapshot(this.chatController.isGenerating()),
    });
  }

  public async pushEditorContext(): Promise<void> {
    await this.postMessage({
      type: 'chat:editorContext',
      context: getActiveEditorContext(),
    });
  }

  public async pushScanReport(report: WorkspaceScanReport): Promise<void> {
    await this.postMessage({ type: 'memory:scanReport', report });
  }

  public async pushMemorySnapshot(): Promise<void> {
    const payload = await this.memoryStore.readSnapshot(this.workspaceScanner.getLastReport());
    await this.postMessage({ type: 'memory:snapshot', payload });
  }

  public async pushSkillsSnapshot(): Promise<void> {
    const editorCtx = getActiveEditorContext();
    const payload = await this.skillManager.getSnapshot(editorCtx?.languageId);
    await this.postMessage({ type: 'skills:snapshot', payload });
  }

  public async pushGitHubSnapshot(): Promise<void> {
    const payload = await this.githubManager.getSnapshot();
    await this.postMessage({ type: 'github:snapshot', payload });
  }

  private async handleMessage(message: WebviewToHostMessage): Promise<void> {
    switch (message.type) {
      case 'ready':
      case 'requestStatus': {
        await this.pushStatus();
        await this.pushProvidersSnapshot();
        await this.pushChatSnapshot();
        await this.pushEditorContext();
        await this.pushMemorySnapshot();
        await this.pushSkillsSnapshot();
        await this.pushGitHubSnapshot();
        await this.pushVideoSnapshot();
        await this.pushAudioSnapshot();
        if (message.type === 'ready' && this.pendingTab) {
          await this.postMessage({ type: 'navigateTab', tab: this.pendingTab });
          this.pendingTab = undefined;
        }
        return;
      }
      case 'runCommand': {
        await vscode.commands.executeCommand(message.command);
        return;
      }
      case 'providers:load': {
        await this.pushProvidersSnapshot();
        return;
      }
      case 'providers:save': {
        await this.handleSaveProvider(message.input);
        return;
      }
      case 'providers:delete': {
        await this.handleDeleteProvider(message.id);
        return;
      }
      case 'providers:setActive': {
        await this.handleSetActive(message.id);
        return;
      }
      case 'providers:toggleEnabled': {
        await this.configManager.toggleEnabled(message.id, message.enabled);
        return;
      }
      case 'providers:movePriority': {
        await this.configManager.movePriority(message.id, message.direction);
        return;
      }
      case 'providers:testSaved': {
        await this.handleTestSaved(message.id);
        return;
      }
      case 'providers:testDraft': {
        await this.handleTestDraft(message.input);
        return;
      }
      case 'providers:clearCooldowns': {
        this.failoverManager.clearCooldowns();
        await this.postMessage({
          type: 'providers:notice',
          level: 'info',
          message: 'Semua status cooldown model telah direset.',
        });
        return;
      }
      case 'providers:resetStats': {
        await this.failoverManager.resetStats();
        await this.postMessage({
          type: 'providers:notice',
          level: 'info',
          message: 'Statistik failover & latensi telah direset.',
        });
        return;
      }
      case 'providers:detect': {
        await this.handleDetectConfigs();
        return;
      }
      case 'providers:importDetected': {
        await this.handleImportDetected(message.candidateId);
        return;
      }
      case 'chat:load': {
        await this.pushChatSnapshot();
        await this.pushEditorContext();
        return;
      }
      case 'chat:newSession': {
        if (this.chatController.isGenerating()) {
          this.chatController.stop();
        }
        await this.chatController.store.createSession();
        await this.pushChatSnapshot();
        return;
      }
      case 'chat:selectSession': {
        await this.chatController.store.selectSession(message.sessionId);
        await this.pushChatSnapshot();
        return;
      }
      case 'chat:deleteSession': {
        const confirm = await vscode.window.showWarningMessage(
          'Hapus riwayat percakapan ini?',
          { modal: true },
          'Hapus',
        );
        if (confirm === 'Hapus') {
          await this.chatController.store.deleteSession(message.sessionId);
          await this.pushChatSnapshot();
        }
        return;
      }
      case 'chat:send': {
        void this.chatController
          .sendMessage(
            message.content,
            message.includeSelection,
            {
              onSnapshot: () => this.pushChatSnapshot(),
              onDelta: (payload) => this.postMessage({ type: 'chat:delta', ...payload }),
              onDone: (payload) => this.postMessage({ type: 'chat:done', ...payload }),
              onNotice: (level, text) =>
                this.postMessage({ type: 'chat:notice', level, message: text }),
              onAgentTrace: (sessionId, messageId, trace) =>
                this.postMessage({ type: 'chat:agentTrace', sessionId, messageId, trace }),
            },
            message.attachments,
            message.executionMode,
            message.videos,
          )
          .catch(async (err) => {
            await this.postMessage({
              type: 'chat:notice',
              level: 'error',
              message: err instanceof Error ? err.message : 'Gagal mengirim pesan chat.',
            });
            await this.pushChatSnapshot();
          });
        return;
      }
      case 'chat:pickVideo': {
        const picked = await vscode.window.showOpenDialog({
          canSelectFiles: true,
          canSelectFolders: false,
          canSelectMany: false,
          filters: { Video: ['mp4', 'webm', 'mov'] },
          title: 'Pilih video pendek untuk dianalisis (maks. 20 MB)',
        });
        if (!picked?.[0]) {
          return;
        }
        try {
          const video = await validateVideoFile(picked[0].fsPath);
          await this.postMessage({ type: 'chat:selectedVideo', video });
        } catch (err) {
          await this.postMessage({
            type: 'chat:notice',
            level: 'error',
            message: err instanceof Error ? err.message : 'File video tidak valid.',
          });
        }
        return;
      }
      case 'chat:stop': {
        this.chatController.stop();
        return;
      }
      case 'video:load': {
        await this.pushVideoSnapshot();
        return;
      }
      case 'audio:load': {
        await this.pushAudioSnapshot();
        return;
      }
      case 'video:generate': {
        const controller = new AbortController();
        let currentJobId = '';
        try {
          const handle = await this.mediaGenerationService.start(
            { kind: 'video', prompt: message.input.prompt },
            {
              width: message.input.width,
              height: message.input.height,
              steps: 20,
              cfg: 6,
              seed: message.input.seed,
              timeoutMs: 300000,
              durationSeconds: message.input.durationSeconds,
              fps: message.input.fps,
              negativePrompt: message.input.negativePrompt,
            },
            controller.signal,
            (_result) => {
              if (currentJobId) {
                this.videoAborts.delete(currentJobId);
              }
              void this.pushVideoSnapshot();
            },
          );
          currentJobId = handle.jobId;
          this.videoAborts.set(handle.jobId, controller);
          await this.pushVideoSnapshot();
          if (handle.status !== 'running') {
            await this.postMessage({
              type: 'video:notice',
              level: 'error',
              message: handle.message,
            });
          }
        } catch (err) {
          this.videoAborts.delete(currentJobId);
          await this.postMessage({
            type: 'video:notice',
            level: 'error',
            message:
              err instanceof Error ? err.message : 'Gagal memulai video.',
          });
          await this.pushVideoSnapshot();
        }
        return;
      }
      case 'audio:generate': {
        const controller = new AbortController();
        let currentJobId = '';
        try {
          const handle = await this.mediaGenerationService.start(
            { kind: 'audio', prompt: message.input.prompt },
            {
              durationSeconds: message.input.durationSeconds,
              sampleRate: message.input.sampleRate,
              seed: message.input.seed,
              steps: message.input.steps,
              cfg: message.input.cfg,
              timeoutMs: 300000,
              negativePrompt: message.input.negativePrompt,
            },
            controller.signal,
            (_result) => {
              if (currentJobId) {
                this.audioAborts.delete(currentJobId);
              }
              void this.pushAudioSnapshot();
            },
          );
          currentJobId = handle.jobId;
          this.audioAborts.set(handle.jobId, controller);
          await this.pushAudioSnapshot();
          if (handle.status !== 'running') {
            await this.postMessage({
              type: 'audio:notice',
              level: 'error',
              message: handle.message,
            });
          }
        } catch (err) {
          this.audioAborts.delete(currentJobId);
          await this.postMessage({
            type: 'audio:notice',
            level: 'error',
            message:
              err instanceof Error ? err.message : 'Gagal memulai audio.',
          });
          await this.pushAudioSnapshot();
        }
        return;
      }
      case 'audio:cancel': {
        const controller = this.audioAborts.get(message.jobId);
        if (!controller) {
          await this.postMessage({
            type: 'audio:notice',
            level: 'info',
            message:
              'Job tidak aktif atau sudah selesai; tidak ada yang perlu dibatalkan.',
          });
          return;
        }
        controller.abort();
        await this.postMessage({
          type: 'audio:notice',
          level: 'info',
          message:
            'Permintaan cancel dikirim. Job berhenti bila provider/backend mendukung; tunggu statusnya berubah.',
        });
        await this.pushAudioSnapshot();
        return;
      }
      case 'audio:open': {
        await this.openAudioJob(message.jobId, false);
        return;
      }
      case 'audio:openFolder': {
        await this.openAudioJob(message.jobId, true);
        return;
      }
      case 'audio:preview': {
        const manifest = await this.findAudioManifest(message.jobId);
        const output = manifest?.outputs?.[0];
        if (!manifest || !output) {
          await this.postMessage({
            type: 'audio:notice',
            level: 'error',
            message: 'Job audio ini belum punya file output.',
          });
          return;
        }
        const folder = vscode.workspace.workspaceFolders?.[0];
        if (!folder) {
          await this.postMessage({
            type: 'audio:notice',
            level: 'error',
            message: 'Belum ada workspace folder untuk pratinjau audio.',
          });
          return;
        }
        const webview = this.view;
        if (!webview) {
          return;
        }
        const uri = vscode.Uri.joinPath(
          folder.uri,
          ...manifest.jobDir.split('/'),
          ...output.path.split('/'),
        );
        const src = webview.webview.asWebviewUri(uri).toString();
        await this.postMessage({
          type: 'audio:previewResult',
          jobId: message.jobId,
          src,
          fileName: output.path,
          mimeType: output.mimeType,
        });
        return;
      }
      case 'audio:fromChat': {
        const snapshot = this.chatController.store.getSnapshot(false);
        const messages = snapshot.activeSession?.messages ?? [];
        const latest = [...messages]
          .reverse()
          .find(
            (message) =>
              message.role === 'user' &&
              detectMediaRequests(message.content).some(
                (request) => request.kind === 'audio',
              ),
          );
        if (!latest) {
          await this.postMessage({
            type: 'audio:notice',
            level: 'error',
            message:
              'Belum ada pesan chat dengan permintaan audio. Kirim dulu permintaan audio di Chat, lalu coba lagi.',
          });
          return;
        }
        const request = detectMediaRequests(latest.content).find(
          (item) => item.kind === 'audio',
        );
        if (!request) {
          return;
        }
        await this.openAudioPrompt(request.prompt);
        return;
      }
      case 'video:cancel': {
        const controller = this.videoAborts.get(message.jobId);
        if (!controller) {
          await this.postMessage({
            type: 'video:notice',
            level: 'info',
            message: 'Job tidak aktif atau sudah selesai; tidak ada yang perlu dibatalkan.',
          });
          return;
        }
        controller.abort();
        await this.postMessage({
          type: 'video:notice',
          level: 'info',
          message:
            'Permintaan cancel dikirim. Job berhenti bila provider/backend mendukung; tunggu statusnya berubah.',
        });
        await this.pushVideoSnapshot();
        return;
      }
      case 'video:open': {
        await this.openVideoJob(message.jobId, false);
        return;
      }
      case 'video:openFolder': {
        await this.openVideoJob(message.jobId, true);
        return;
      }
      case 'video:preview': {
        const manifest = await this.findVideoManifest(message.jobId);
        const output = manifest?.outputs?.[0];
        if (!manifest || !output) {
          await this.postMessage({
            type: 'video:notice',
            level: 'error',
            message: 'Job video ini belum punya file output.',
          });
          return;
        }
        const folder = vscode.workspace.workspaceFolders?.[0];
        if (!folder) {
          await this.postMessage({
            type: 'video:notice',
            level: 'error',
            message: 'Belum ada workspace folder untuk pratinjau video.',
          });
          return;
        }
        const webview = this.view;
        if (!webview) {
          return;
        }
        const uri = vscode.Uri.joinPath(
          folder.uri,
          ...manifest.jobDir.split('/'),
          ...output.path.split('/'),
        );
        const src = webview.webview.asWebviewUri(uri).toString();
        await this.postMessage({
          type: 'video:previewResult',
          jobId: message.jobId,
          src,
          fileName: output.path,
          mimeType: output.mimeType,
        });
        return;
      }
      case 'video:fromChat': {
        const snapshot = this.chatController.store.getSnapshot(false);
        const messages = snapshot.activeSession?.messages ?? [];
        const latest = [...messages]
          .reverse()
          .find(
            (message) =>
              message.role === 'user' &&
              detectMediaRequests(message.content).some(
                (request) => request.kind === 'video',
              ),
          );
        if (!latest) {
          await this.postMessage({
            type: 'video:notice',
            level: 'error',
            message:
              'Belum ada pesan chat dengan permintaan video. Kirim dulu permintaan video di Chat, lalu coba lagi.',
          });
          return;
        }
        const request = detectMediaRequests(latest.content).find(
          (item) => item.kind === 'video',
        );
        if (!request) {
          return;
        }
        await this.openVideoPrompt(request.prompt);
        return;
      }
      case 'chat:searchFiles': {
        const files = await searchWorkspaceFiles(message.query);
        await this.postMessage({ type: 'chat:fileSuggestions', files });
        return;
      }
      case 'chat:copyCode': {
        await vscode.env.clipboard.writeText(message.code);
        await this.postMessage({
          type: 'chat:notice',
          level: 'success',
          message: 'Blok kode disalin ke clipboard.',
        });
        return;
      }
      case 'chat:insertCode': {
        const inserted = await insertCodeAtCursor(message.code);
        if (inserted) {
          await this.postMessage({
            type: 'chat:notice',
            level: 'success',
            message: 'Kode disisipkan ke posisi kursor.',
          });
        }
        return;
      }
      case 'chat:replaceCode': {
        const replaced = await replaceActiveSelection(message.code);
        if (replaced) {
          await this.postMessage({
            type: 'chat:notice',
            level: 'success',
            message: 'Seleksi kode berhasil diganti.',
          });
        }
        return;
      }
      case 'memory:load': {
        await this.pushMemorySnapshot();
        return;
      }
      case 'memory:rescan': {
        const report = await this.workspaceScanner.scan();
        await this.pushScanReport(report);
        await this.pushMemorySnapshot();
        await this.pushSkillsSnapshot();
        const detail =
          report.createdItems.length > 0
            ? `Dibuat otomatis: ${report.createdItems.join(', ')}.`
            : 'Semua file struktur .autoxai/ sudah tersedia.';
        await this.postMessage({
          type: 'memory:notice',
          level: 'success',
          message: `Scan selesai. ${detail}`,
        });
        return;
      }
      case 'memory:save': {
        try {
          await this.memoryStore.saveContents(message.memoryContent, message.activeTaskContent);
          await this.postMessage({
            type: 'memory:notice',
            level: 'success',
            message: 'Memori proyek berhasil disimpan.',
          });
        } catch (err) {
          await this.postMessage({
            type: 'memory:notice',
            level: 'error',
            message: err instanceof Error ? err.message : 'Gagal menyimpan memori.',
          });
        }
        return;
      }
      case 'memory:setPaused': {
        await this.memoryStore.setPaused(message.paused);
        await this.postMessage({
          type: 'memory:notice',
          level: 'info',
          message: message.paused
            ? 'Smart Memory dijeda (tidak disuntikkan / diperbarui).'
            : 'Smart Memory aktif kembali.',
        });
        return;
      }
      case 'memory:addPin': {
        await this.memoryStore.addPinnedNote(message.note);
        return;
      }
      case 'memory:removePin': {
        await this.memoryStore.removePinnedNote(message.index);
        return;
      }
      case 'memory:resetActiveTask': {
        const confirm = await vscode.window.showWarningMessage(
          'Reset isi active-task.md untuk proyek ini?',
          { modal: true },
          'Reset',
        );
        if (confirm === 'Reset') {
          await this.memoryStore.resetActiveTask();
          await this.postMessage({
            type: 'memory:notice',
            level: 'info',
            message: 'Memori pekerjaan aktif telah direset.',
          });
        }
        return;
      }
      case 'memory:summarizeChat': {
        await this.handleSummarizeChat();
        return;
      }
      case 'memory:openFile': {
        await this.handleOpenWorkspaceFile(message.file);
        return;
      }
      case 'skills:load': {
        await this.pushSkillsSnapshot();
        return;
      }
      case 'skills:save': {
        await this.handleSaveSkill(message.input);
        return;
      }
      case 'skills:delete': {
        await this.handleDeleteSkill(message.id);
        return;
      }
      case 'skills:toggleActive': {
        await this.skillManager.toggleActive(message.id, message.active);
        return;
      }
      case 'skills:setAllActive': {
        const count = await this.skillManager.setAllActive(message.active);
        await this.pushSkillsSnapshot();
        await this.postMessage({
          type: 'skills:notice',
          level: message.active ? 'success' : 'info',
          message: message.active
            ? `${count} skill diaktifkan. Saat chat, skill yang paling relevan dipilih otomatis agar tetap cepat & hemat token.`
            : 'Semua skill dinonaktifkan.',
        });
        return;
      }
      case 'skills:openFile': {
        const skill = (await this.skillManager.listSkills()).find((s) => s.id === message.id);
        if (skill) {
          const doc = await vscode.workspace.openTextDocument(skill.filePath);
          await vscode.window.showTextDocument(doc);
        }
        return;
      }
      case 'skills:restoreDefaults': {
        const added = await this.skillManager.seedDefaultSkills({ force: true });
        await this.pushSkillsSnapshot();
        await this.postMessage({
          type: 'skills:notice',
          level: added > 0 ? 'success' : 'info',
          message:
            added > 0
              ? `${added} skill dasar berhasil dipulihkan.`
              : 'Seluruh skill dasar sudah tersedia.',
        });
        return;
      }
      case 'github:load': {
        await this.pushGitHubSnapshot();
        return;
      }
      case 'github:generate': {
        await this.handleGitHubGenerate(message.input);
        return;
      }
      case 'github:import': {
        await this.handleGitHubImport(message.input);
        return;
      }
      case 'github:update': {
        await this.handleGitHubUpdate(message.input);
        return;
      }
      case 'github:delete': {
        await this.handleGitHubDelete(message.id);
        return;
      }
      case 'github:rotate': {
        await this.handleGitHubRotate(message.id);
        return;
      }
      case 'github:test': {
        await this.handleGitHubTest(message.id);
        return;
      }
      case 'github:copyPublicKey': {
        const profile = this.githubManager.get(message.id);
        if (profile?.publicKey) {
          await vscode.env.clipboard.writeText(profile.publicKey);
          await this.postMessage({
            type: 'github:notice',
            level: 'success',
            message: `Public key "${profile.label}" disalin ke clipboard.`,
          });
        }
        return;
      }
      case 'github:applyToWorkspace': {
        await this.handleGitHubApplyToWorkspace(message.id);
        return;
      }
      case 'github:scanSshDir': {
        const keys = await this.githubManager.scanSshDirectory();
        await this.postMessage({ type: 'github:discoveredKeys', keys });
        return;
      }
      case 'github:browsePrivateKey': {
        const picked = await vscode.window.showOpenDialog({
          canSelectFiles: true,
          canSelectFolders: false,
          canSelectMany: false,
          defaultUri: vscode.Uri.file(this.githubManager.sshDir),
          title: 'Pilih file private key Deploy Key SSH',
        });
        if (picked?.[0]) {
          await this.postMessage({
            type: 'github:selectedKeyPath',
            path: picked[0].fsPath,
          });
        }
        return;
      }
      case 'github:gitAction': {
        await this.handleGitHubGitAction(message.id, message.action);
        return;
      }
      case 'github:openDeployKeysPage': {
        const url = getDeployKeysSettingsUrl(message.repoUrl);
        if (url) {
          await vscode.env.openExternal(vscode.Uri.parse(url));
        }
        return;
      }
    }
  }

  private async handleGitHubGenerate(input: GenerateDeployKeyInput): Promise<void> {
    await this.postMessage({ type: 'github:busy', id: null, action: 'generate' });
    try {
      const profile = await this.githubManager.generate(input);
      if (profile.publicKey) {
        await vscode.env.clipboard.writeText(profile.publicKey);
      }
      await this.postMessage({
        type: 'github:notice',
        level: 'success',
        message: `Deploy key "${profile.label}" berhasil dibuat di ~/.ssh/ dan public key disalin ke clipboard.`,
      });
    } catch (err) {
      await this.postMessage({
        type: 'github:notice',
        level: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuat deploy key.',
      });
    } finally {
      await this.postMessage({ type: 'github:busy', id: null, action: null });
    }
  }

  private async handleGitHubImport(input: ImportDeployKeyInput): Promise<void> {
    try {
      const profile = await this.githubManager.importExisting(input);
      await this.postMessage({
        type: 'github:notice',
        level: 'success',
        message: `Deploy key "${profile.label}" berhasil diimpor (${profile.fingerprint}).`,
      });
    } catch (err) {
      await this.postMessage({
        type: 'github:notice',
        level: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengimpor deploy key.',
      });
    }
  }

  private async handleGitHubUpdate(input: UpdateDeployKeyInput): Promise<void> {
    try {
      const profile = await this.githubManager.update(input);
      await this.postMessage({
        type: 'github:notice',
        level: 'success',
        message: `Mapping "${profile.label}" berhasil diperbarui.`,
      });
    } catch (err) {
      await this.postMessage({
        type: 'github:notice',
        level: 'error',
        message: err instanceof Error ? err.message : 'Gagal memperbarui koneksi.',
      });
    }
  }

  private async handleGitHubDelete(id: string): Promise<void> {
    const profile = this.githubManager.get(id);
    if (!profile) {
      return;
    }
    const choices = profile.managedByAutoxai
      ? ['Hapus Mapping Saja', 'Hapus Mapping & File Kunci']
      : ['Putuskan Mapping'];
    const picked = await vscode.window.showWarningMessage(
      `Putuskan koneksi Deploy Key "${profile.label}"?`,
      { modal: true },
      ...choices,
    );
    if (!picked) {
      return;
    }
    const removeFiles = picked === 'Hapus Mapping & File Kunci';
    await this.githubManager.delete(id, removeFiles);
    await this.postMessage({
      type: 'github:notice',
      level: 'info',
      message: removeFiles
        ? `Koneksi & file kunci "${profile.label}" telah dihapus.`
        : `Mapping "${profile.label}" telah diputuskan (file kunci tetap di ~/.ssh/).`,
    });
  }

  private async handleGitHubRotate(id: string): Promise<void> {
    const profile = this.githubManager.get(id);
    if (!profile) {
      return;
    }
    const confirm = await vscode.window.showWarningMessage(
      `Rotasi Deploy Key "${profile.label}"? Pasangan kunci ed25519 baru akan dibuat. Kamu perlu mengganti public key di GitHub lalu uji koneksi.`,
      { modal: true },
      'Rotasi',
    );
    if (confirm !== 'Rotasi') {
      return;
    }
    await this.postMessage({ type: 'github:busy', id, action: 'rotate' });
    try {
      const { profile: updated } = await this.githubManager.rotate(id);
      if (updated.publicKey) {
        await vscode.env.clipboard.writeText(updated.publicKey);
      }
      await this.postMessage({
        type: 'github:notice',
        level: 'success',
        message: `Kunci baru "${updated.label}" dibuat (${updated.fingerprint}) dan public key disalin ke clipboard.`,
      });
    } catch (err) {
      await this.postMessage({
        type: 'github:notice',
        level: 'error',
        message: err instanceof Error ? err.message : 'Gagal merotasi kunci.',
      });
    } finally {
      await this.postMessage({ type: 'github:busy', id: null, action: null });
    }
  }

  private async handleGitHubTest(id: string): Promise<void> {
    await this.postMessage({ type: 'github:busy', id, action: 'test' });
    try {
      const result = await this.githubManager.testConnection(id);
      await this.postMessage({
        type: 'github:notice',
        level: result.ok ? 'success' : 'error',
        message: result.message,
      });
    } catch (err) {
      await this.postMessage({
        type: 'github:notice',
        level: 'error',
        message: err instanceof Error ? err.message : 'Uji koneksi gagal.',
      });
    } finally {
      await this.postMessage({ type: 'github:busy', id: null, action: null });
    }
  }

  private async handleGitHubApplyToWorkspace(id: string): Promise<void> {
    try {
      await this.githubManager.applyToCurrentWorkspace(id);
      const report = await this.workspaceScanner.scan();
      await this.pushScanReport(report);
      await this.postMessage({
        type: 'github:notice',
        level: 'success',
        message: 'Deploy Key berhasil diterapkan ke repo lokal (core.sshCommand & .autoxai/github.json).',
      });
    } catch (err) {
      await this.postMessage({
        type: 'github:notice',
        level: 'error',
        message: err instanceof Error ? err.message : 'Gagal menerapkan ke workspace.',
      });
    }
  }

  private async handleGitHubGitAction(
    id: string,
    action: 'clone' | 'fetch' | 'pull' | 'push',
  ): Promise<void> {
    const profile = this.githubManager.get(id);
    if (!profile) {
      return;
    }

    if (action === 'push') {
      if (profile.accessMode !== 'read-write') {
        await this.postMessage({
          type: 'github:notice',
          level: 'error',
          message: `Koneksi "${profile.label}" diatur sebagai read-only. Ubah ke read-write (dan centang Allow write access di GitHub) untuk push.`,
        });
        return;
      }
      const snapshot = await this.githubManager.getSnapshot();
      const confirm = await vscode.window.showWarningMessage(
        `Konfirmasi Push ke ${profile.repoUrl}${snapshot.workspaceBranch ? ` (branch: ${snapshot.workspaceBranch})` : ''} menggunakan Deploy Key "${profile.label}"?`,
        { modal: true },
        'Push',
      );
      if (confirm !== 'Push') {
        return;
      }
    }

    await this.postMessage({ type: 'github:busy', id, action });
    try {
      if (action === 'clone') {
        const picked = await vscode.window.showOpenDialog({
          canSelectFiles: false,
          canSelectFolders: true,
          canSelectMany: false,
          title: 'Pilih folder tujuan clone repositori',
        });
        if (!picked?.[0]) {
          return;
        }
        const dest = await this.githubManager.runGitClone(id, picked[0].fsPath);
        await this.postMessage({
          type: 'github:notice',
          level: 'success',
          message: `Repo berhasil di-clone ke ${dest}.`,
        });
        return;
      }

      const output =
        action === 'fetch'
          ? await this.githubManager.runGitFetch(id)
          : action === 'pull'
            ? await this.githubManager.runGitPull(id)
            : await this.githubManager.runGitPush(id);

      await this.postMessage({
        type: 'github:notice',
        level: 'success',
        message: `${action.toUpperCase()} berhasil: ${output.slice(0, 180)}`,
      });
    } catch (err) {
      await this.postMessage({
        type: 'github:notice',
        level: 'error',
        message: err instanceof Error ? err.message : `Operasi git ${action} gagal.`,
      });
    } finally {
      await this.postMessage({ type: 'github:busy', id: null, action: null });
    }
  }

  private async handleSummarizeChat(): Promise<void> {
    const activeSession = this.chatController.store.getActiveSession();
    if (!activeSession || activeSession.messages.length === 0) {
      await this.postMessage({
        type: 'memory:notice',
        level: 'error',
        message: 'Belum ada percakapan aktif di tab Chat untuk diringkas.',
      });
      return;
    }
    try {
      await this.memoryStore.summarizeSessionToMemory(activeSession, this.failoverManager);
      await this.postMessage({
        type: 'memory:notice',
        level: 'success',
        message: 'Percakapan berhasil diringkas ke memory.md.',
      });
    } catch (err) {
      await this.postMessage({
        type: 'memory:notice',
        level: 'error',
        message: err instanceof Error ? err.message : 'Gagal meringkas percakapan.',
      });
    }
  }

  private async handleOpenWorkspaceFile(file: 'memory' | 'activeTask' | 'github'): Promise<void> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      await this.postMessage({
        type: 'memory:notice',
        level: 'error',
        message: 'Buka folder workspace terlebih dahulu untuk membuka file .autoxai/.',
      });
      return;
    }
    const paths = getAutoxaiPaths(folder.uri.fsPath);
    const targetPath =
      file === 'memory'
        ? paths.memoryFile
        : file === 'activeTask'
          ? paths.activeTaskFile
          : paths.githubFile;
    try {
      const doc = await vscode.workspace.openTextDocument(targetPath);
      await vscode.window.showTextDocument(doc);
    } catch {
      await this.postMessage({
        type: 'memory:notice',
        level: 'error',
        message: 'File belum ditemukan. Coba klik Rescan terlebih dahulu.',
      });
    }
  }

  private async handleSaveSkill(input: SkillInput): Promise<void> {
    try {
      const saved = await this.skillManager.saveSkill(input);
      const report = await this.workspaceScanner.scan();
      await this.pushScanReport(report);
      await this.postMessage({
        type: 'skills:notice',
        level: 'success',
        message: `Skill "${saved.name}" berhasil disimpan.`,
      });
    } catch (err) {
      await this.postMessage({
        type: 'skills:notice',
        level: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan skill.',
      });
    }
  }

  private async handleDeleteSkill(id: string): Promise<void> {
    const target = (await this.skillManager.listSkills()).find((s) => s.id === id);
    if (!target) {
      return;
    }
    const confirm = await vscode.window.showWarningMessage(
      `Hapus skill "${target.name}" (${target.scope})?`,
      { modal: true },
      'Hapus',
    );
    if (confirm !== 'Hapus') {
      return;
    }
    await this.skillManager.deleteSkill(id);
    const report = await this.workspaceScanner.scan();
    await this.pushScanReport(report);
    await this.postMessage({
      type: 'skills:notice',
      level: 'info',
      message: `Skill "${target.name}" telah dihapus.`,
    });
  }

  private async handleSaveProvider(input: ProviderInput): Promise<void> {
    try {
      const saved = await this.configManager.save(input);
      this.failoverManager.clearCooldown(saved.id);
      await this.postMessage({
        type: 'providers:notice',
        level: 'success',
        message: input.id
          ? `Provider "${saved.label}" berhasil diperbarui.`
          : `Provider "${saved.label}" berhasil ditambahkan.`,
        savedProviderId: saved.id,
      });
    } catch (err) {
      await this.postMessage({
        type: 'providers:notice',
        level: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan provider.',
      });
    }
  }

  private async handleDeleteProvider(id: string): Promise<void> {
    const target = this.configManager.get(id);
    if (!target) {
      return;
    }
    const confirm = await vscode.window.showWarningMessage(
      `Hapus provider "${target.label}"? API key terkait juga akan dihapus dari SecretStorage.`,
      { modal: true },
      'Hapus',
    );
    if (confirm !== 'Hapus') {
      return;
    }
    await this.configManager.delete(id);
    this.failoverManager.clearCooldown(id);
    await this.postMessage({
      type: 'providers:notice',
      level: 'info',
      message: `Provider "${target.label}" telah dihapus.`,
    });
  }

  private async handleSetActive(id: string): Promise<void> {
    try {
      await this.configManager.setActive(id);
      const target = this.configManager.get(id);
      if (target) {
        await this.postMessage({
          type: 'providers:notice',
          level: 'success',
          message: `Provider aktif diganti ke "${target.label}".`,
        });
      }
    } catch (err) {
      await this.postMessage({
        type: 'providers:notice',
        level: 'error',
        message: err instanceof Error ? err.message : 'Gagal memilih provider aktif.',
      });
    }
  }

  private async handleTestSaved(id: string): Promise<void> {
    const target = this.configManager.get(id);
    if (!target) {
      return;
    }
    const apiKey = await this.configManager.getApiKey(id);
    const adapter = getProviderAdapter(target.type);
    const result = await adapter.testConnection(toAdapterProfile(target), apiKey);
    await this.configManager.recordTestResult(id, result);
    if (result.ok) {
      this.failoverManager.clearCooldown(id);
    }
    await this.postMessage({
      type: 'providers:testResult',
      target: 'saved',
      providerId: id,
      result,
    });
  }

  private async handleTestDraft(input: ProviderInput): Promise<void> {
    let baseUrl: string;
    try {
      baseUrl = normalizeBaseUrl(input.baseUrl);
    } catch (err) {
      await this.postMessage({
        type: 'providers:testResult',
        target: 'draft',
        result: {
          ok: false,
          latencyMs: 0,
          message: err instanceof Error ? err.message : 'Base URL tidak valid.',
          models: [],
          testedAt: new Date().toISOString(),
        },
      });
      return;
    }

    let apiKey = typeof input.apiKey === 'string' && input.apiKey.trim() ? input.apiKey.trim() : undefined;
    if (!apiKey && input.id && !input.clearApiKey) {
      apiKey = await this.configManager.getApiKey(input.id);
    }

    const adapter = getProviderAdapter(input.type);
    const result = await adapter.testConnection(
      {
        label: input.label.trim() || 'Draft Provider',
        type: input.type,
        baseUrl,
        defaultModel: input.defaultModel.trim(),
        timeoutMs: input.timeoutMs ?? 30_000,
        customHeaders: input.customHeaders ?? {},
      },
      apiKey,
    );

    await this.postMessage({
      type: 'providers:testResult',
      target: 'draft',
      providerId: input.id,
      result,
    });
  }

  private async handleDetectConfigs(): Promise<void> {
      this.lastDetected = await detectProviderConfigs(this.configManager.list(), (id) =>
        this.configManager.getApiKey(id),
      );
    await this.postMessage({
      type: 'providers:detected',
      candidates: this.lastDetected.map(stripSecretFromCandidate),
    });
  }

  private async handleImportDetected(candidateId: string): Promise<void> {
    const candidate = this.lastDetected.find((c) => c.candidateId === candidateId);
    if (!candidate) {
      await this.postMessage({
        type: 'providers:notice',
        level: 'error',
        message: 'Kandidat konfigurasi tidak ditemukan. Silakan deteksi ulang.',
      });
      return;
    }
    try {
          await this.configManager.save(candidateToProviderInput(candidate));
          this.lastDetected = await detectProviderConfigs(this.configManager.list(), (id) =>
            this.configManager.getApiKey(id),
          );
          await this.postMessage({
            type: 'providers:detected',
            candidates: this.lastDetected.map(stripSecretFromCandidate),
          });
          await this.postMessage({
            type: 'providers:notice',
            level: 'success',
            message: candidate.alreadyExists
              ? `Konfigurasi "${candidate.label}" berhasil diperbarui.`
              : `Konfigurasi "${candidate.label}" berhasil diimpor ke SecretStorage.`,
          });
    } catch (err) {
      await this.postMessage({
        type: 'providers:notice',
        level: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengimpor konfigurasi.',
      });
    }
  }

  private async findVideoManifest(
    jobId: string,
  ): Promise<MediaManifest | undefined> {
    const manifests = await this.mediaOutputService.listJobs('video', 100);
    return manifests.find((manifest) => manifest.id === jobId);
  }

  private async openVideoJob(jobId: string, openFolder: boolean): Promise<void> {
    const manifest = await this.findVideoManifest(jobId);
    if (!manifest) {
      await this.postMessage({
        type: 'video:notice',
        level: 'error',
        message: 'Job video tidak ditemukan.',
      });
      return;
    }

    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      await this.postMessage({
        type: 'video:notice',
        level: 'error',
        message: 'Belum ada workspace folder untuk membuka job.',
      });
      return;
    }

    const jobUri = vscode.Uri.joinPath(
      folder.uri,
      ...manifest.jobDir.split('/'),
    );
    if (openFolder) {
      await vscode.commands.executeCommand('vscode.open', jobUri);
      return;
    }

    const output = manifest.outputs?.[0];
    const target = output
      ? vscode.Uri.joinPath(jobUri, ...output.path.split('/'))
      : jobUri;
    await vscode.commands.executeCommand('vscode.open', target);
  }

  private async findAudioManifest(
    jobId: string,
  ): Promise<MediaManifest | undefined> {
    const manifests = await this.mediaOutputService.listJobs('audio', 100);
    return manifests.find((manifest) => manifest.id === jobId);
  }

  private async openAudioJob(jobId: string, openFolder: boolean): Promise<void> {
    const manifest = await this.findAudioManifest(jobId);
    if (!manifest) {
      await this.postMessage({
        type: 'audio:notice',
        level: 'error',
        message: 'Job audio tidak ditemukan.',
      });
      return;
    }

    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      await this.postMessage({
        type: 'audio:notice',
        level: 'error',
        message: 'Belum ada workspace folder untuk membuka job.',
      });
      return;
    }

    const jobUri = vscode.Uri.joinPath(
      folder.uri,
      ...manifest.jobDir.split('/'),
    );
    if (openFolder) {
      await vscode.commands.executeCommand('vscode.open', jobUri);
      return;
    }

    const output = manifest.outputs?.[0];
    const target = output
      ? vscode.Uri.joinPath(jobUri, ...output.path.split('/'))
      : jobUri;
    await vscode.commands.executeCommand('vscode.open', target);
  }

  private async postMessage(message: HostToWebviewMessage): Promise<void> {
    if (!this.view) {
      return;
    }
    await this.view.webview.postMessage(message);
  }

  private buildStatusPayload(): AppStatusPayload {
    const firstFolder = vscode.workspace.workspaceFolders?.[0];
    const config = vscode.workspace.getConfiguration('autoxai');
    const active = this.configManager.getActiveProvider();
    const pkgVersion =
      typeof this.context.extension.packageJSON?.version === 'string'
        ? this.context.extension.packageJSON.version
        : '0.1.0';

    return {
      version: pkgVersion,
      workspaceName: firstFolder?.name ?? null,
      workspacePath: firstFolder?.uri.fsPath ?? null,
      autoFailover: config.get<boolean>('autoFailover', true),
      autoCreateWorkspaceFolder: config.get<boolean>('autoCreateWorkspaceFolder', true),
      gitignoreMemory: config.get<boolean>('gitignoreMemory', true),
      activeProviderId: active?.id ?? null,
      activeProviderLabel: active?.label ?? null,
      activeModel: active?.defaultModel || null,
      isFallbackActive: this.failoverManager.isFallbackActive(),
    };
  }

  private getHtmlForWebview(webview: vscode.Webview): string {
    const nonce = randomBytes(16).toString('base64');
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview.js'),
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview.css'),
    );

    const csp = [
      "default-src 'none'",
      `style-src ${webview.cspSource}`,
      `script-src 'nonce-${nonce}'`,
      `img-src ${webview.cspSource} data:`,
      `font-src ${webview.cspSource}`,
    ].join('; ');

    return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link href="${styleUri}" rel="stylesheet" />
  <title>autoXai</title>
</head>
<body>
  <div id="root"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}
