import * as vscode from 'vscode';
import type { ApiConfigManager } from '../config/apiConfigManager';
import { detectProviderConfigs } from '../config/autoDetect';
import type { ModelFailoverManager } from '../providers/failoverManager';
import { getProviderAdapter } from '../providers/registry';
import { toAdapterProfile } from '../providers/types';
import type { WorkspaceScanner } from '../scanner/workspaceScanner';
import type { AppTab } from '../shared/protocol';
import type { MainViewProvider } from '../ui/mainViewProvider';

interface QuickMenuItem extends vscode.QuickPickItem {
  action: { kind: 'tab'; tab: AppTab } | { kind: 'command'; command: string };
}

export function registerCommands(
  context: vscode.ExtensionContext,
  mainViewProvider: MainViewProvider,
  configManager: ApiConfigManager,
  failoverManager: ModelFailoverManager,
  workspaceScanner: WorkspaceScanner,
): void {
  const openPanel = vscode.commands.registerCommand('autoxai.openPanel', async () => {
    await mainViewProvider.revealTab('chat');
  });

  const switchProvider = vscode.commands.registerCommand('autoxai.switchProvider', async () => {
    const providers = configManager.list();
    if (providers.length === 0) {
      const action = await vscode.window.showInformationMessage(
        'autoXai: Belum ada provider AI tersimpan.',
        'Buka Tab Providers',
        'Quick Setup',
      );
      if (action === 'Buka Tab Providers') {
        await mainViewProvider.revealTab('providers');
      } else if (action === 'Quick Setup') {
        await vscode.commands.executeCommand('autoxai.quickSetup');
      }
      return;
    }

    const activeId = configManager.getActiveProviderId();
    const picks = providers.map((p) => ({
      label: `${p.id === activeId ? '$(check) ' : ''}${p.label}`,
      description: `${p.defaultModel || '(model belum diisi)'}${p.enabled ? '' : ' • nonaktif'}`,
      detail: `${p.type} · ${p.baseUrl}`,
      providerId: p.id,
    }));

    const selected = await vscode.window.showQuickPick(picks, {
      title: 'autoXai — Pilih Provider Aktif',
      placeHolder: 'Pilih provider utama untuk permintaan AI berikutnya',
    });

    if (!selected) {
      return;
    }
    await configManager.setActive(selected.providerId);
    failoverManager.clearCooldown(selected.providerId);
    void vscode.window.showInformationMessage(
      `autoXai: Provider aktif diubah ke ${selected.label.replace('$(check) ', '')}.`,
    );
  });

  const quickSetup = vscode.commands.registerCommand('autoxai.quickSetup', async () => {
    const candidates = await detectProviderConfigs(configManager.list());
    if (candidates.length === 0) {
      const open = await vscode.window.showInformationMessage(
        'autoXai: Tidak ditemukan API key di env var/.env maupun server Ollama lokal. Tambah provider secara manual?',
        'Buka Tab Providers',
      );
      if (open === 'Buka Tab Providers') {
        await mainViewProvider.revealTab('providers');
      }
      return;
    }

    const picks = candidates.map((c) => ({
      label: `${c.alreadyExists ? '$(check) ' : '$(add) '}${c.label}`,
      description: `${c.source}${c.alreadyExists ? ' (sudah ada)' : ''}`,
      detail: `${c.type} · ${c.baseUrl}${c.keyHint ? ` · key ${c.keyHint}` : ''}`,
      candidate: c,
    }));

    const chosen = await vscode.window.showQuickPick(picks, {
      title: 'autoXai — Quick Setup (Auto-Detect)',
      placeHolder: 'Pilih konfigurasi terdeteksi untuk diimpor ke SecretStorage',
    });

    if (!chosen) {
      return;
    }

    await configManager.save({
      label: chosen.candidate.label,
      type: chosen.candidate.type,
      baseUrl: chosen.candidate.baseUrl,
      apiKey: chosen.candidate.apiKey,
      defaultModel: chosen.candidate.defaultModel,
      enabled: true,
    });
    void vscode.window.showInformationMessage(
      `autoXai: "${chosen.candidate.label}" berhasil diimpor. Membuka tab Providers untuk verifikasi.`,
    );
    await mainViewProvider.revealTab('providers');
  });

  const testActiveProvider = vscode.commands.registerCommand(
    'autoxai.testActiveProvider',
    async () => {
      const active = configManager.getActiveProvider();
      if (!active) {
        void vscode.window.showWarningMessage(
          'autoXai: Belum ada provider aktif untuk diuji.',
        );
        return;
      }
      const apiKey = await configManager.getApiKey(active.id);
      const result = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `autoXai: Menguji koneksi ke ${active.label}...`,
        },
        async () => {
          const adapter = getProviderAdapter(active.type);
          const testResult = await adapter.testConnection(toAdapterProfile(active), apiKey);
          await configManager.recordTestResult(active.id, testResult);
          if (testResult.ok) {
            failoverManager.clearCooldown(active.id);
          }
          return testResult;
        },
      );

      if (result.ok) {
        void vscode.window.showInformationMessage(`autoXai (${active.label}): ${result.message}`);
      } else {
        void vscode.window.showErrorMessage(`autoXai (${active.label}): ${result.message}`);
      }
    },
  );

  const showQuickMenu = vscode.commands.registerCommand('autoxai.showQuickMenu', async () => {
    const active = configManager.getActiveProvider();
    const items: QuickMenuItem[] = [
      {
        label: '$(arrow-swap) Ganti Provider / Model Aktif',
        description: active ? `${active.label} · ${active.defaultModel || '-'}` : 'Belum ada',
        action: { kind: 'command', command: 'autoxai.switchProvider' },
      },
      {
        label: '$(pulse) Test Koneksi Provider Aktif',
        description: active ? active.label : 'Belum ada provider aktif',
        action: { kind: 'command', command: 'autoxai.testActiveProvider' },
      },
      {
        label: '$(wand) Quick Setup (Auto-Detect API)',
        description: 'Deteksi env var, .env, & Ollama lokal',
        action: { kind: 'command', command: 'autoxai.quickSetup' },
      },
      {
        label: '$(plug) Kelola Provider AI (CRUD)',
        description: 'Tab Providers',
        action: { kind: 'tab', tab: 'providers' },
      },
      {
        label: '$(comment-discussion) Buka AI Chat',
        description: 'Tab Chat',
        action: { kind: 'tab', tab: 'chat' },
      },
      {
        label: '$(database) Smart Memory',
        description: 'Memori pekerjaan & scan .autoxai/',
        action: { kind: 'tab', tab: 'memory' },
      },
      {
        label: '$(sparkle) Skill AI',
        description: 'Daftar & builder skill Markdown',
        action: { kind: 'tab', tab: 'skills' },
      },
      {
        label: '$(key) GitHub Deploy Key',
        description: 'Manajemen kunci SSH per-repo',
        action: { kind: 'tab', tab: 'github' },
      },
      {
        label: '$(refresh) Rescan Workspace',
        description: 'Pindai ulang folder .autoxai/',
        action: { kind: 'command', command: 'autoxai.rescanWorkspace' },
      },
    ];

    const selected = await vscode.window.showQuickPick(items, {
      title: 'autoXai — Menu Cepat',
      placeHolder: 'Pilih tindakan atau panel yang ingin dibuka',
    });

    if (!selected) {
      return;
    }

    if (selected.action.kind === 'tab') {
      await mainViewProvider.revealTab(selected.action.tab);
      return;
    }

    await vscode.commands.executeCommand(selected.action.command);
  });

  const rescanWorkspace = vscode.commands.registerCommand('autoxai.rescanWorkspace', async () => {
    const firstFolder = vscode.workspace.workspaceFolders?.[0];
    if (!firstFolder) {
      void vscode.window.showWarningMessage(
        'autoXai: Tidak ada folder workspace yang terbuka untuk dipindai.',
      );
      return;
    }
    const report = await workspaceScanner.scan();
    await mainViewProvider.pushScanReport(report);
    await mainViewProvider.pushMemorySnapshot();
    await mainViewProvider.pushSkillsSnapshot();
    await mainViewProvider.pushStatus();

    const detail =
      report.createdItems.length > 0
        ? `Dibuat otomatis: ${report.createdItems.join(', ')}.`
        : `Memory: ${report.memoryExists ? 'ada' : 'belum ada'}, Skill: ${report.skillCount}, GitHub config: ${report.githubConfigExists ? 'ada' : 'belum ada'}.`;

    void vscode.window.showInformationMessage(`autoXai: Scan "${firstFolder.name}" selesai. ${detail}`);
  });

  const explainSelection = vscode.commands.registerCommand(
    'autoxai.explainSelection',
    async () => {
      await mainViewProvider.runQuickChatAction('/explain');
    },
  );

  const refactorSelection = vscode.commands.registerCommand(
    'autoxai.refactorSelection',
    async () => {
      await mainViewProvider.runQuickChatAction('/refactor');
    },
  );

  const fixSelection = vscode.commands.registerCommand('autoxai.fixSelection', async () => {
    await mainViewProvider.runQuickChatAction('/fix');
  });

  const testSelection = vscode.commands.registerCommand('autoxai.testSelection', async () => {
    await mainViewProvider.runQuickChatAction('/test');
  });

  context.subscriptions.push(
    openPanel,
    switchProvider,
    quickSetup,
    testActiveProvider,
    showQuickMenu,
    rescanWorkspace,
    explainSelection,
    refactorSelection,
    fixSelection,
    testSelection,
  );
}
