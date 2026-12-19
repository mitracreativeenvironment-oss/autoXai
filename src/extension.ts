import * as vscode from 'vscode';
import { ApiConfigManager } from './config/apiConfigManager';
import { ChatController } from './chat/chatController';
import { ChatStore } from './chat/chatStore';
import { registerCommands } from './commands';
import { ModelFailoverManager } from './providers/failoverManager';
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

export function activate(context: vscode.ExtensionContext): void {
  const configManager = new ApiConfigManager(context);
  const failoverManager = new ModelFailoverManager(configManager);
  const chatStore = new ChatStore(context);
  const chatController = new ChatController(chatStore, failoverManager);
  const statusBar = new AutoXaiStatusBar();
  const mainViewProvider = new MainViewProvider(
    context,
    configManager,
    failoverManager,
    chatController,
  );

  const refreshAll = () => {
    syncStatusBar(statusBar, configManager, failoverManager);
    void mainViewProvider.pushStatus();
    void mainViewProvider.pushProvidersSnapshot();
  };

  syncStatusBar(statusBar, configManager, failoverManager);

  context.subscriptions.push(
    configManager,
    failoverManager,
    statusBar,
    configManager.onDidChange(refreshAll),
    failoverManager.onDidChange(refreshAll),
    vscode.window.registerWebviewViewProvider(MainViewProvider.viewType, mainViewProvider),
  );

  registerCommands(context, mainViewProvider, configManager, failoverManager);
}

export function deactivate(): void {
  // Resource cleanup handled automatically via context.subscriptions
}
