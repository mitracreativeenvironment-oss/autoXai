import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import type {
  AppStatusPayload,
  AppTab,
  HostToWebviewMessage,
  WebviewToHostMessage,
} from '../shared/protocol';

export class MainViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'autoxai.mainView';

  private view?: vscode.WebviewView;
  private pendingTab?: AppTab;

  constructor(private readonly context: vscode.ExtensionContext) {}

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

    webviewView.onDidDispose(() => {
      messageDisposable.dispose();
      workspaceDisposable.dispose();
      configDisposable.dispose();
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

  private async handleMessage(message: WebviewToHostMessage): Promise<void> {
    switch (message.type) {
      case 'ready':
      case 'requestStatus': {
        await this.pushStatus();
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
      activeProviderLabel: null,
      activeModel: null,
      isFallbackActive: false,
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
