import * as vscode from 'vscode';
import { registerCommands } from './commands';
import { MainViewProvider } from './ui/mainViewProvider';
import { AutoXaiStatusBar } from './ui/statusBar';

export function activate(context: vscode.ExtensionContext): void {
  const statusBar = new AutoXaiStatusBar();
  const mainViewProvider = new MainViewProvider(context);

  context.subscriptions.push(
    statusBar,
    vscode.window.registerWebviewViewProvider(MainViewProvider.viewType, mainViewProvider),
  );

  registerCommands(context, mainViewProvider);
}

export function deactivate(): void {
  // Resource cleanup handled automatically via context.subscriptions
}
