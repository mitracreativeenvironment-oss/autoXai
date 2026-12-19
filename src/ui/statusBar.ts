import * as vscode from 'vscode';

export interface StatusBarState {
  label?: string;
  model?: string;
  isFallback?: boolean;
  tooltipDetail?: string;
}

export class AutoXaiStatusBar implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;

  constructor() {
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.item.command = 'autoxai.showQuickMenu';
    this.update({});
    this.item.show();
  }

  public update(state: StatusBarState): void {
    if (state.model) {
      const icon = state.isFallback ? '$(warning)' : '$(sparkle)';
      const fallbackTag = state.isFallback ? ' [fallback]' : '';
      this.item.text = `${icon} autoXai: ${state.model}${fallbackTag}`;
    } else {
      this.item.text = '$(sparkle) autoXai';
    }

    const lines = [
      'autoXai — AI Assistant & Auto API Manager',
      state.label ? `Provider: ${state.label}` : 'Provider: Belum dikonfigurasi (Fase 2)',
      state.model ? `Model: ${state.model}` : 'Model: -',
    ];
    if (state.isFallback) {
      lines.push('Status: Mode fallback aktif');
    }
    if (state.tooltipDetail) {
      lines.push(state.tooltipDetail);
    }
    lines.push('Klik untuk membuka menu cepat autoXai');

    this.item.tooltip = lines.join('\n');
    this.item.backgroundColor = state.isFallback
      ? new vscode.ThemeColor('statusBarItem.warningBackground')
      : undefined;
  }

  public dispose(): void {
    this.item.dispose();
  }
}
