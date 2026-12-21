import * as vscode from 'vscode';
import { MultiAgentOrchestrator } from './agents/orchestrator';
import { BackupService } from './backup/backupService';
import { ChatController } from './chat/chatController';
import { ChatStore } from './chat/chatStore';
import { MediaOutputService } from './chat/mediaOutputService';
import {
  ensureMediaSupportPack,
  installMediaSupportPack,
  MEDIA_SUPPORT_PACK_VERSION,
  openMediaSupportFolder,
} from './media/mediaSupport';
import {
  defaultComfyRoot,
  inspectComfyInstall,
  installComfyUI as runComfyInstall,
  readFailureAt,
} from './media/comfyUiInstaller';
import {
  refreshComfyModelNotice,
  registerComfyAdminCommands,
} from './media/comfyAdmin';
import { createMediaProviders } from './media/providerFactory';
import { MediaGenerationService } from './media/mediaGenerationService';
import { registerCommands } from './commands';
import { ApiConfigManager } from './config/apiConfigManager';
import { GitHubDeployKeyManager } from './github/deployKeyManager';
import { TaskMemoryStore } from './memory/taskMemoryStore';
import { ModelFailoverManager } from './providers/failoverManager';
import { WorkspaceScanner } from './scanner/workspaceScanner';
import { SkillManager } from './skills/skillManager';
import { MainViewProvider } from './ui/mainViewProvider';
import { AutoXaiStatusBar } from './ui/statusBar';

function syncStatusBar(
  statusBar: AutoXaiStatusBar,
  configManager: ApiConfigManager,
  failoverManager: ModelFailoverManager,
): void {
  const active = configManager.getActiveProvider();
  statusBar.update({
    label: active?.label,
    model: active?.defaultModel || (active ? active.label : undefined),
    isFallback: failoverManager.isFallbackActive(),
    tooltipDetail: active?.lastTest
      ? `Uji terakhir: ${active.lastTest.ok ? 'Terhubung' : 'Gagal'} (${active.lastTest.latencyMs} ms)`
      : undefined,
  });
}

async function prepareMediaSupport(
  context: vscode.ExtensionContext,
): Promise<void> {
  const key = 'mediaSupportPackVersion';
  const installed = context.globalState.get<number>(key, 0);
  if (installed >= MEDIA_SUPPORT_PACK_VERSION) {
    return;
  }

  const result = await installMediaSupportPack(context);
  if (!result.ok) {
    if (!result.error?.includes('folder workspace')) {
      void vscode.window.showWarningMessage(
        `autoXai: Paket support media belum disiapkan: ${result.error}`,
      );
    }
    return;
  }

  await context.globalState.update(key, MEDIA_SUPPORT_PACK_VERSION);
  if (result.copied.length === 0) {
    return;
  }

  const action = await vscode.window.showInformationMessage(
    `autoXai: Paket support media disiapkan di ${result.destination}.`,
    'Buka Folder',
  );
  if (action === 'Buka Folder') {
    await openMediaSupportFolder();
  }
}

async function prepareComfyUI(
  context: vscode.ExtensionContext,
): Promise<void> {
  const config = vscode.workspace.getConfiguration('autoxai.media.comfyui');
  const root = defaultComfyRoot();
  const baseUrl = config.get('baseUrl', 'http://127.0.0.1:8188');

  if (!inspectComfyInstall(root).installed) {
      if (!config.get('autoInstall', true)) {
        return;
      }
      const failedAt = readFailureAt(root);
      if (failedAt !== undefined && Date.now() - failedAt < 6 * 60 * 60 * 1000) {
        return;
      }

    const scriptPath = vscode.Uri.joinPath(
      context.extensionUri,
      'scripts',
      'install-comfyui.ps1',
    ).fsPath;

    const result = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'autoXai: Menyiapkan ComfyUI...',
        cancellable: false,
      },
      async (progress) =>
        runComfyInstall({
          scriptPath,
          root,
          onProgress: (stream) => {
            const last = stream.trim().split('\n').filter(Boolean).pop();
            if (last) {
              progress.report({ message: last.slice(-120) });
            }
          },
        }),
    );

    if (!result.ok) {
      void vscode.window.showErrorMessage(
        `autoXai: ComfyUI gagal terpasang. Lihat log: ${result.logPath}. Jalankan Command Palette: autoXai: Install/Update ComfyUI.`,
      );
      return;
    }
  }

  await refreshComfyModelNotice(context, baseUrl);
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const configManager = new ApiConfigManager(context);
  const failoverManager = new ModelFailoverManager(configManager, context.globalState);
  const workspaceScanner = new WorkspaceScanner();
  const memoryStore = new TaskMemoryStore(context);
  const skillManager = new SkillManager(context);
  const githubManager = new GitHubDeployKeyManager(context);
  const appVersion =
    typeof context.extension.packageJSON?.version === 'string'
      ? context.extension.packageJSON.version
      : '1.0.0';
  const backupService = new BackupService({
    appVersion,
    configManager,
    memoryStore,
    skillManager,
    githubManager,
    workspaceScanner,
  });
  const chatStore = new ChatStore(context);
  const orchestrator = new MultiAgentOrchestrator(configManager, failoverManager);
  const mediaOutputService = new MediaOutputService();
  const mediaGenerationService = new MediaGenerationService(
    mediaOutputService,
    await createMediaProviders(),
  );
  const chatController = new ChatController(
    chatStore,
    configManager,
    failoverManager,
    memoryStore,
    skillManager,
    orchestrator,
    mediaOutputService,
    mediaGenerationService,
  );
  const statusBar = new AutoXaiStatusBar();
  const mainViewProvider = new MainViewProvider(
    context,
    configManager,
    failoverManager,
    chatController,
    workspaceScanner,
    memoryStore,
    skillManager,
    githubManager,
    mediaGenerationService,
    mediaOutputService,
  );
  chatController.setVideoRequestHandler((prompt) => {
    void mainViewProvider.openVideoPrompt(prompt);
  });
  chatController.setAudioRequestHandler((prompt) => {
    void mainViewProvider.openAudioPrompt(prompt);
  });

  const refreshAll = () => {
    syncStatusBar(statusBar, configManager, failoverManager);
    void mainViewProvider.pushStatus();
    void mainViewProvider.pushProvidersSnapshot();
    void mainViewProvider.pushMemorySnapshot();
    void mainViewProvider.pushSkillsSnapshot();
  };

  syncStatusBar(statusBar, configManager, failoverManager);

  const runInitialScan = async () => {
    const seededCount = await skillManager.seedDefaultSkills();
    if (seededCount > 0) {
      void vscode.window.showInformationMessage(
        `autoXai: ${seededCount} skill dasar berhasil disiapkan di Global Skills.`,
      );
    }
    const report = await workspaceScanner.scan();
    await mainViewProvider.pushScanReport(report);
    await mainViewProvider.pushMemorySnapshot();
    await mainViewProvider.pushSkillsSnapshot();
  };

  void runInitialScan();

  context.subscriptions.push(
    configManager,
    failoverManager,
    memoryStore,
    skillManager,
    githubManager,
    statusBar,
    configManager.onDidChange(refreshAll),
    failoverManager.onDidChange(refreshAll),
    memoryStore.onDidChange(() => {
      void mainViewProvider.pushMemorySnapshot();
    }),
    skillManager.onDidChange(() => {
      void mainViewProvider.pushSkillsSnapshot();
    }),
    githubManager.onDidChange(() => {
      void mainViewProvider.pushGitHubSnapshot();
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      void runInitialScan();
    }),
    vscode.window.registerWebviewViewProvider(MainViewProvider.viewType, mainViewProvider),
  );

  registerCommands(
      context,
      mainViewProvider,
      configManager,
      failoverManager,
      workspaceScanner,
      backupService,
    );

    void prepareMediaSupport(context);
    void prepareComfyUI(context);

    registerComfyAdminCommands(context, context.extensionUri);

    const openMediaSupport = vscode.commands.registerCommand(
          'autoxai.openMediaSupport',
          async () => {
            const result = await ensureMediaSupportPack(context);
            if (!result.ok) {
              void vscode.window.showErrorMessage(
                `autoXai: Paket support media tidak dapat disiapkan: ${result.error}`,
              );
              return;
            }
            if (!(await openMediaSupportFolder())) {
              void vscode.window.showErrorMessage(
                'autoXai: Buka satu folder workspace terlebih dahulu.',
              );
            }
          },
        );

    const installMediaSupport = vscode.commands.registerCommand(
      'autoxai.installMediaSupport',
      async () => {
        await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: 'autoXai: Menyiapkan paket support media...',
          },
          async () => {
            const result = await installMediaSupportPack(context, { force: true });
            if (!result.ok) {
              void vscode.window.showErrorMessage(
                `autoXai: Paket support media gagal disiapkan: ${result.error}`,
              );
              return;
            }
            await context.globalState.update(
              'mediaSupportPackVersion',
              MEDIA_SUPPORT_PACK_VERSION,
            );
            const action = await vscode.window.showInformationMessage(
              `autoXai: Paket support media diperbarui (${result.copied.length} file disalin, ${result.skipped.length} dilewati).`,
              'Buka Folder',
            );
            if (action === 'Buka Folder') {
              await openMediaSupportFolder();
            }
          },
        );
      },
    );

    context.subscriptions.push(openMediaSupport, installMediaSupport);
  }

export function deactivate(): void {
  // Resource cleanup handled automatically via context.subscriptions
}
