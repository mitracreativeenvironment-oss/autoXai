import * as vscode from 'vscode';
import { posix } from 'node:path';
import type { MediaKind } from './mediaRequest';
import {
  buildMediaManifest,
  planMediaJob,
  uniqueJobBaseName,
} from './mediaOutput';

export interface MediaJobResult {
  jobRelativeDir: string;
  jobUri: vscode.Uri;
  manifestUri: vscode.Uri;
}

export class MediaOutputService {
  private async resolveRootFolder(): Promise<vscode.WorkspaceFolder> {
    if (!vscode.workspace.isTrusted) {
      throw new Error(
        'Workspace belum ditrust. Aktifkan Workspace Trust agar autoXai bisa menyiapkan folder output.',
      );
    }

    const activeEditor = vscode.window.activeTextEditor;
    if (activeEditor) {
      const folder = vscode.workspace.getWorkspaceFolder(activeEditor.document.uri);
      if (folder) {
        return folder;
      }
    }

    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
      throw new Error(
        'Belum ada workspace folder. Buka folder project dulu, lalu kirim perintah media lagi.',
      );
    }

    return folders[0];
  }

  private async ensureDirectory(uri: vscode.Uri): Promise<void> {
    try {
      await vscode.workspace.fs.stat(uri);
    } catch {
      await vscode.workspace.fs.createDirectory(uri);
    }
  }

  private async readDirectoryNames(uri: vscode.Uri): Promise<string[]> {
    try {
      const entries = await vscode.workspace.fs.readDirectory(uri);
      return entries
        .filter((entry) => entry[1] === vscode.FileType.Directory)
        .map((entry) => entry[0]);
    } catch {
      return [];
    }
  }

  private async writeText(uri: vscode.Uri, content: string): Promise<void> {
    const bytes = Buffer.from(content, 'utf8');
    await vscode.workspace.fs.writeFile(uri, bytes);
  }

  public async createBlockedJob(params: {
    kind: MediaKind;
    prompt: string;
    requestId?: string;
  }): Promise<MediaJobResult> {
    const folder = await this.resolveRootFolder();
    const rootName =
      vscode.workspace.getConfiguration('autoxai').get<string>(
        'outputDir',
        'autoXai-outputs',
      ) ?? 'autoXai-outputs';
    const now = new Date();
    const plan = planMediaJob({
      kind: params.kind,
      prompt: params.prompt,
      now,
      rootName,
    });

    let dateUri = folder.uri;
    for (const segment of plan.dateRelativeDir.split('/')) {
      dateUri = vscode.Uri.joinPath(dateUri, segment);
      await this.ensureDirectory(dateUri);
    }

    const existing = await this.readDirectoryNames(dateUri);
    const baseJobName = uniqueJobBaseName(plan.baseJobName, existing);
    const jobRelativeDir = posix.join(plan.dateRelativeDir, baseJobName);
    const jobUri = vscode.Uri.joinPath(folder.uri, ...jobRelativeDir.split('/'));
    await this.ensureDirectory(jobUri);

    const manifest = buildMediaManifest({
      jobRelativeDir,
      kind: params.kind,
      prompt: params.prompt,
      now,
      requestId: params.requestId,
    });

    const manifestUri = vscode.Uri.joinPath(jobUri, 'manifest.json');
    const requestUri = vscode.Uri.joinPath(jobUri, 'request.txt');
    await this.writeText(
      manifestUri,
      `${JSON.stringify(manifest, null, 2)}\n`,
    );
    await this.writeText(
      requestUri,
      [
        `Jenis: ${params.kind}`,
        `Dibuat: ${now.toISOString()}`,
        '',
        'Permintaan:',
        params.prompt,
        '',
        'Catatan:',
        manifest.note,
        '',
      ].join('\n'),
    );

    return { jobRelativeDir, jobUri, manifestUri };
  }

  public async openJob(jobUri: vscode.Uri): Promise<void> {
    await vscode.commands.executeCommand('vscode.open', jobUri);
  }
}