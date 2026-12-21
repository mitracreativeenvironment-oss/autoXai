import * as vscode from 'vscode';

export const MEDIA_SUPPORT_DIR = '.autoxai/media-support';
export const MEDIA_SUPPORT_PACK_VERSION = 1;

const SUPPORT_FILES = [
  'README.md',
  'setup-media.ps1',
  'workflows/image-basic.json',
  'workflows/audio-requirements.json',
  'workflows/video-requirements.json',
] as const;

export interface MediaSupportCopyResult {
  ok: boolean;
  copied: string[];
  skipped: string[];
  destination?: string;
  error?: string;
}

function joinUri(base: vscode.Uri, ...parts: string[]): vscode.Uri {
  return vscode.Uri.joinPath(base, ...parts);
}

/**
 * Copies the small media support pack into the first workspace folder.
 * Existing files are preserved unless `force` is true. This never installs
 * ComfyUI, custom nodes, models, or credentials.
 */
export async function installMediaSupportPack(
  context: vscode.ExtensionContext,
  options: { force?: boolean } = {},
): Promise<MediaSupportCopyResult> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    return {
      ok: false,
      copied: [],
      skipped: [],
      error: 'Buka satu folder workspace dulu agar paket support media bisa disalin.',
    };
  }

  const destination = joinUri(folder.uri, MEDIA_SUPPORT_DIR);
  const workflowsDir = joinUri(destination, 'workflows');
  const copied: string[] = [];
  const skipped: string[] = [];

  try {
    await vscode.workspace.fs.createDirectory(destination);
    await vscode.workspace.fs.createDirectory(workflowsDir);

    for (const relative of SUPPORT_FILES) {
      const target = joinUri(destination, ...relative.split('/'));
      try {
        await vscode.workspace.fs.stat(target);
        if (!options.force) {
          skipped.push(relative);
          continue;
        }
      } catch (err) {
        const code = (err as { code?: string }).code;
        if (code && code !== 'ENOENT') {
          throw err;
        }
      }

      const source = joinUri(
        context.extensionUri,
        'media',
        'support',
        ...relative.split('/'),
      );
      const bytes = await vscode.workspace.fs.readFile(source);
      await vscode.workspace.fs.writeFile(target, bytes);
      copied.push(relative);
    }

    return {
      ok: true,
      copied,
      skipped,
      destination: destination.fsPath,
    };
  } catch (err) {
    return {
      ok: false,
      copied,
      skipped,
      destination: destination.fsPath,
      error: err instanceof Error ? err.message : 'kesalahan tidak diketahui',
    };
  }
}

export async function openMediaSupportFolder(): Promise<boolean> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    return false;
  }

  const uri = joinUri(folder.uri, MEDIA_SUPPORT_DIR);
  try {
    await vscode.workspace.fs.stat(uri);
    await vscode.commands.executeCommand('vscode.open', uri);
    return true;
  } catch {
    return false;
  }
}