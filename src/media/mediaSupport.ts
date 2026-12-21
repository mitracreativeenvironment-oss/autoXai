import * as vscode from 'vscode';

export const MEDIA_SUPPORT_DIR = '.autoxai/media-support';
export const MEDIA_SUPPORT_PACK_VERSION = 2;

export const MEDIA_SUPPORT_FILES = [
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
  missing: string[];
  destination?: string;
  error?: string;
}

function joinUri(base: vscode.Uri, ...parts: string[]): vscode.Uri {
  return vscode.Uri.joinPath(base, ...parts);
}

function targetUri(destination: vscode.Uri, relative: string): vscode.Uri {
  return joinUri(destination, ...relative.split('/'));
}

function parentUri(destination: vscode.Uri, relative: string): vscode.Uri {
  const parts = relative.split('/');
  return parts.length > 1 ? joinUri(destination, ...parts.slice(0, -1)) : destination;
}

/**
 * 'present' = file ada dan berisi data (ukuran tidak diketahui dianggap valid)
 * 'empty'   = file ada tapi 0 byte, belum layak jadi bagian paket
 * 'missing' = file tidak ada
 */
async function fileState(uri: vscode.Uri): Promise<'present' | 'empty' | 'missing'> {
  try {
    const stat = await vscode.workspace.fs.stat(uri);
    if (stat.type !== vscode.FileType.File) {
      return 'missing';
    }
    if (typeof stat.size === 'number' && stat.size === 0) {
      return 'empty';
    }
    return 'present';
  } catch {
    return 'missing';
  }
}

async function missingFiles(destination: vscode.Uri): Promise<string[]> {
  const missing: string[] = [];
  for (const relative of MEDIA_SUPPORT_FILES) {
    if ((await fileState(targetUri(destination, relative))) !== 'present') {
      missing.push(relative);
    }
  }
  return missing;
}

/**
 * Copies the small media support pack into the first workspace folder.
 * Existing, non-empty files are preserved unless `force` is true. Every file is
 * verified after writing, so a partial copy is reported as a failure with the
 * exact missing paths instead of leaving a folder that looks ready but is not.
 * This never installs ComfyUI, custom nodes, models, or credentials.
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
      missing: [...MEDIA_SUPPORT_FILES],
      error: 'Buka satu folder workspace dulu agar paket support media bisa disalin.',
    };
  }

  const destination = joinUri(folder.uri, MEDIA_SUPPORT_DIR);
  const copied: string[] = [];
  const skipped: string[] = [];

  try {
    for (const relative of MEDIA_SUPPORT_FILES) {
      const target = targetUri(destination, relative);
      const source = joinUri(
        context.extensionUri,
        'media',
        'support',
        ...relative.split('/'),
      );

      if (!options.force && (await fileState(target)) === 'present') {
        skipped.push(relative);
        continue;
      }

      await vscode.workspace.fs.createDirectory(parentUri(destination, relative));

      let bytes: Uint8Array;
      try {
        bytes = await vscode.workspace.fs.readFile(source);
      } catch (err) {
        const detail = err instanceof Error ? err.message : 'kesalahan tidak diketahui';
        throw new Error(
          `Gagal membaca sumber '${source.fsPath}' untuk '${relative}' (target: ${target.fsPath}): ${detail}`,
        );
      }

      await vscode.workspace.fs.writeFile(target, bytes);
      copied.push(relative);
    }
  } catch (err) {
    return {
      ok: false,
      copied,
      skipped,
      missing: await missingFiles(destination),
      destination: destination.fsPath,
      error: err instanceof Error ? err.message : 'kesalahan tidak diketahui',
    };
  }

  const missing = await missingFiles(destination);
  if (missing.length > 0) {
    return {
      ok: false,
      copied,
      skipped,
      missing,
      destination: destination.fsPath,
      error:
        `Paket support media tidak lengkap di ${destination.fsPath}. ` +
        `File yang belum tersedia: ${missing.join(', ')}. ` +
        `Jalankan "autoXai: Install/Refresh Media Support Pack" untuk memaksa salinan ulang.`,
    };
  }

  return {
    ok: true,
    copied,
    skipped,
    missing: [],
    destination: destination.fsPath,
  };
}

/** Copies only what is missing, so existing user files are never touched. */
export async function ensureMediaSupportPack(
  context: vscode.ExtensionContext,
): Promise<MediaSupportCopyResult> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    return {
      ok: false,
      copied: [],
      skipped: [],
      missing: [...MEDIA_SUPPORT_FILES],
      error: 'Buka satu folder workspace dulu agar paket support media bisa disalin.',
    };
  }

  const destination = joinUri(folder.uri, MEDIA_SUPPORT_DIR);
  if ((await missingFiles(destination)).length === 0) {
    return {
      ok: true,
      copied: [],
      skipped: [],
      missing: [],
      destination: destination.fsPath,
    };
  }

  return installMediaSupportPack(context);
}

export async function openMediaSupportFolder(): Promise<boolean> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    return false;
  }

  const destination = joinUri(folder.uri, MEDIA_SUPPORT_DIR);
  const readme = targetUri(destination, 'README.md');

  try {
    await vscode.workspace.fs.stat(readme);
    await vscode.commands.executeCommand('vscode.open', readme);
    return true;
  } catch {
    try {
      await vscode.workspace.fs.stat(destination);
      await vscode.commands.executeCommand('vscode.open', destination);
      return true;
    } catch {
      return false;
    }
  }
}