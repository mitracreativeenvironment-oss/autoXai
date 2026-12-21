import * as vscode from 'vscode';
import type { BackupService } from '../backup/backupService';
import { MIN_BACKUP_PASSPHRASE_LENGTH } from '../backup/crypto';
import type { ApiConfigManager } from '../config/apiConfigManager';
import { detectProviderConfigs, candidateToProviderInput } from '../config/autoDetect';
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
  backupService: BackupService,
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
    const candidates = await detectProviderConfigs(configManager.list(), (id) =>
      configManager.getApiKey(id),
    );
    if (candidates.length === 0) {
      const open = await vscode.window.showInformationMessage(
        'autoXai: Tidak ditemukan provider/key di env var/.env maupun server Ollama/LM Studio lokal. Tambah provider secara manual?',
        'Buka Tab Providers',
      );
      if (open === 'Buka Tab Providers') {
        await mainViewProvider.revealTab('providers');
      }
      return;
    }

    const picks = candidates.map((c) => ({
          label: `${c.alreadyExists ? '$(check) ' : '$(add) '}${c.label}`,
          description: `${c.source}${c.alreadyExists ? ' (sudah ada)' : ''}${
            c.models && c.models.length > 0 ? ` · ${c.models.length} model` : ''
          }`,
          detail: `${c.type} · ${c.baseUrl}${
            c.models && c.models.length > 0 ? ` · ${c.models.length} model` : ''
          }${c.keyHint ? ` · key ${c.keyHint}` : ''}`,
          candidate: c,
        }));

    const chosen = await vscode.window.showQuickPick(picks, {
      title: 'autoXai — Quick Setup (Auto-Detect)',
      placeHolder: 'Pilih konfigurasi terdeteksi untuk diimpor ke SecretStorage',
    });

    if (!chosen) {
      return;
    }

    await configManager.save(candidateToProviderInput(chosen.candidate));
        void vscode.window.showInformationMessage(
          chosen.candidate.alreadyExists
            ? `autoXai: "${chosen.candidate.label}" diperbarui. Membuka tab Providers untuk verifikasi.`
            : `autoXai: "${chosen.candidate.label}" berhasil diimpor. Membuka tab Providers untuk verifikasi.`,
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
      {
        label: '$(cloud-download) Backup Data (.axbk)',
        description: 'Ekspor terenkripsi (provider, API key, memory, skill, GitHub key)',
        action: { kind: 'command', command: 'autoxai.backupData' },
      },
      {
        label: '$(cloud-upload) Restore Data (.axbk)',
        description: 'Pulihkan backup terenkripsi di perangkat lain',
        action: { kind: 'command', command: 'autoxai.restoreData' },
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

  const backupData = vscode.commands.registerCommand('autoxai.backupData', async () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const targetUri = await vscode.window.showSaveDialog({
      title: 'Simpan Backup Terenkripsi autoXai (.axbk)',
      defaultUri: vscode.Uri.file(`autoxai-backup-${dateStamp}.axbk`),
      filters: { 'autoXai Encrypted Backup': ['axbk'] },
    });
    if (!targetUri) {
      return;
    }

    const passphrase = await vscode.window.showInputBox({
      title: 'Passphrase Backup autoXai (1/2)',
      prompt: `Masukkan passphrase enkripsi (minimal ${MIN_BACKUP_PASSPHRASE_LENGTH} karakter). Simpan baik-baik untuk restore di perangkat lain.`,
      password: true,
      ignoreFocusOut: true,
      validateInput: (val) =>
        val.length < MIN_BACKUP_PASSPHRASE_LENGTH
          ? `Minimal ${MIN_BACKUP_PASSPHRASE_LENGTH} karakter.`
          : undefined,
    });
    if (!passphrase) {
      return;
    }

    const confirmPass = await vscode.window.showInputBox({
      title: 'Konfirmasi Passphrase Backup (2/2)',
      prompt: 'Ulangi passphrase backup yang sama.',
      password: true,
      ignoreFocusOut: true,
      validateInput: (val) => (val !== passphrase ? 'Passphrase tidak cocok.' : undefined),
    });
    if (!confirmPass) {
      return;
    }

    try {
      const summary = await backupService.exportToFile(targetUri.fsPath, passphrase);
      void vscode.window.showInformationMessage(
        `autoXai Backup berhasil! (${summary.providersCount} provider, ${summary.apiKeysCount} API key, ${summary.skillsCount} skill, ${summary.githubCount} koneksi GitHub, ${summary.sshKeysCount} SSH key${summary.memoryIncluded ? ', + memory' : ''})`,
      );
    } catch (err) {
      void vscode.window.showErrorMessage(
        `autoXai Backup gagal: ${err instanceof Error ? err.message : 'Kesalahan tidak diketahui.'}`,
      );
    }
  });

  const restoreData = vscode.commands.registerCommand('autoxai.restoreData', async () => {
    const picked = await vscode.window.showOpenDialog({
      title: 'Pilih File Backup Terenkripsi autoXai (.axbk)',
      canSelectFiles: true,
      canSelectFolders: false,
      canSelectMany: false,
      filters: { 'autoXai Encrypted Backup': ['axbk'] },
    });
    if (!picked?.[0]) {
      return;
    }

    const passphrase = await vscode.window.showInputBox({
      title: 'Passphrase Restore Backup autoXai',
      prompt: 'Masukkan passphrase saat file backup ini dibuat.',
      password: true,
      ignoreFocusOut: true,
    });
    if (!passphrase) {
      return;
    }

    const confirm = await vscode.window.showWarningMessage(
      'Pulihkan backup autoXai ini? Provider, API key, memory, skill, dan koneksi GitHub (termasuk key SSH ke ~/.ssh/) akan dipulihkan.',
      { modal: true },
      'Restore',
    );
    if (confirm !== 'Restore') {
      return;
    }

    try {
      const summary = await backupService.restoreFromFile(picked[0].fsPath, passphrase);
      const report = await workspaceScanner.scan();
      await mainViewProvider.pushScanReport(report);
      await mainViewProvider.pushProvidersSnapshot();
      await mainViewProvider.pushMemorySnapshot();
      await mainViewProvider.pushSkillsSnapshot();
      await mainViewProvider.pushGitHubSnapshot();
      await mainViewProvider.pushStatus();

      void vscode.window.showInformationMessage(
        `autoXai Restore berhasil! (${summary.providersCount} provider, ${summary.apiKeysCount} API key, ${summary.skillsCount} skill, ${summary.githubCount} koneksi GitHub, ${summary.sshKeysCount} SSH key${summary.memoryIncluded ? ', + memory' : ''})`,
      );
    } catch (err) {
      void vscode.window.showErrorMessage(
        `autoXai Restore gagal: ${err instanceof Error ? err.message : 'Passphrase salah atau file rusak.'}`,
      );
    }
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
    backupData,
    restoreData,
  );
}
