import * as vscode from 'vscode';
import type { AppTab } from '../shared/protocol';
import type { MainViewProvider } from '../ui/mainViewProvider';

interface QuickMenuItem extends vscode.QuickPickItem {
  action: { kind: 'tab'; tab: AppTab } | { kind: 'command'; command: string };
}

export function registerCommands(
  context: vscode.ExtensionContext,
  mainViewProvider: MainViewProvider,
): void {
  const openPanel = vscode.commands.registerCommand('autoxai.openPanel', async () => {
    await mainViewProvider.revealTab('chat');
  });

  const showQuickMenu = vscode.commands.registerCommand('autoxai.showQuickMenu', async () => {
    const items: QuickMenuItem[] = [
      {
        label: '$(comment-discussion) Buka AI Chat',
        description: 'Tab Chat',
        action: { kind: 'tab', tab: 'chat' },
      },
      {
        label: '$(plug) Kelola Provider AI',
        description: 'CRUD provider & test koneksi (Fase 2)',
        action: { kind: 'tab', tab: 'providers' },
      },
      {
        label: '$(database) Smart Memory',
        description: 'Memori pekerjaan aktif (Fase 4)',
        action: { kind: 'tab', tab: 'memory' },
      },
      {
        label: '$(sparkle) Skill AI',
        description: 'Daftar & builder skill Markdown (Fase 4)',
        action: { kind: 'tab', tab: 'skills' },
      },
      {
        label: '$(key) GitHub Deploy Key',
        description: 'Manajemen kunci SSH per-repo (Fase 5)',
        action: { kind: 'tab', tab: 'github' },
      },
      {
        label: '$(refresh) Rescan Workspace',
        description: 'Pindai folder .autoxai/ (Fase 4)',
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
    void vscode.window.showInformationMessage(
      `autoXai: Workspace "${firstFolder.name}" terdeteksi. Fitur internal scan otomatis (.autoxai/) akan aktif pada Fase 4.`,
    );
    await mainViewProvider.pushStatus();
  });

  context.subscriptions.push(openPanel, showQuickMenu, rescanWorkspace);
}
