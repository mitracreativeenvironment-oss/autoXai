import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import type { ChatController } from '../chat/chatController';
import type { ApiConfigManager } from '../config/apiConfigManager';
import { normalizeBaseUrl } from '../config/apiConfigManager';
import {
  detectProviderConfigs,
  stripSecretFromCandidate,
  type InternalDetectedCandidate,
} from '../config/autoDetect';
import {
  getActiveEditorContext,
  insertCodeAtCursor,
  replaceActiveSelection,
} from '../context/editorContext';
import type { ModelFailoverManager } from '../providers/failoverManager';
import { getProviderAdapter } from '../providers/registry';
import { toAdapterProfile } from '../providers/types';
import type {
  AppStatusPayload,
  AppTab,
  HostToWebviewMessage,
  ProvidersSnapshotPayload,
  WebviewToHostMessage,
} from '../shared/protocol';
import type { ProviderInput } from '../shared/providers';

export class MainViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'autoxai.mainView';

  private view?: vscode.WebviewView;
  private pendingTab?: AppTab;
  private lastDetected: InternalDetectedCandidate[] = [];

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly configManager: ApiConfigManager,
    private readonly failoverManager: ModelFailoverManager,
    private readonly chatController: ChatController,
  ) {}

  public resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, 'dist'),
        vscode.Uri.joinPath(this.context.extensionUri, 'media'),
      ],
    };

    webviewView.webview.html = this.getHtmlForWebview(webviewView.webview);

    const messageDisposable = webviewView.webview.onDidReceiveMessage(
      (message: WebviewToHostMessage) => {
        void this.handleMessage(message);
      },
    );

    const workspaceDisposable = vscode.workspace.onDidChangeWorkspaceFolders(() => {
      void this.pushStatus();
    });

    const configDisposable = vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('autoxai')) {
        void this.pushStatus();
      }
    });

    const editorDisposable = vscode.window.onDidChangeActiveTextEditor(() => {
      void this.pushEditorContext();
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

  private async handleMessage(message: WebviewToHostMessage): Promise<void> {
    switch (message.type) {
      case 'ready':
      case 'requestStatus': {
        await this.pushStatus();
        await this.pushProvidersSnapshot();
        await this.pushChatSnapshot();
        await this.pushEditorContext();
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
        void this.chatController.sendMessage(message.content, message.includeSelection, {
          onSnapshot: () => this.pushChatSnapshot(),
          onDelta: (payload) => this.postMessage({ type: 'chat:delta', ...payload }),
          onDone: (payload) => this.postMessage({ type: 'chat:done', ...payload }),
        });
        return;
      }
      case 'chat:stop': {
        this.chatController.stop();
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
    }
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
    this.lastDetected = await detectProviderConfigs(this.configManager.list());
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
      await this.configManager.save({
        label: candidate.label,
        type: candidate.type,
        baseUrl: candidate.baseUrl,
        apiKey: candidate.apiKey,
        defaultModel: candidate.defaultModel,
        enabled: true,
      });
      this.lastDetected = await detectProviderConfigs(this.configManager.list());
      await this.postMessage({
        type: 'providers:detected',
        candidates: this.lastDetected.map(stripSecretFromCandidate),
      });
      await this.postMessage({
        type: 'providers:notice',
        level: 'success',
        message: `Konfigurasi "${candidate.label}" berhasil diimpor ke SecretStorage.`,
      });
    } catch (err) {
      await this.postMessage({
        type: 'providers:notice',
        level: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengimpor konfigurasi.',
      });
    }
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
