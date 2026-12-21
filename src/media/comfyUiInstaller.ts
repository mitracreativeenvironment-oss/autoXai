import * as childProcess from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export const COMFYUI_MARKER_FILE = 'install.json';
export const COMFYUI_REPO_DIR = 'ComfyUI';

export interface ComfyInstallState {
  root: string;
  installed: boolean;
  markerPath: string;
  comfyUiDir: string;
  info?: Record<string, unknown>;
}

export function defaultComfyRoot(): string {
  const home = process.env.USERPROFILE || os.homedir();
  return path.join(home, '.autoxai', 'comfyui');
}

export function inspectComfyInstall(root: string = defaultComfyRoot()): ComfyInstallState {
  const markerPath = path.join(root, COMFYUI_MARKER_FILE);
  const comfyUiDir = path.join(root, COMFYUI_REPO_DIR);

  let info: Record<string, unknown> | undefined;
  try {
    info = JSON.parse(fs.readFileSync(markerPath, 'utf8')) as Record<string, unknown>;
  } catch {
    info = undefined;
  }

  const installed = info?.ok === true && fs.existsSync(path.join(comfyUiDir, 'comfy'));
  return { root, installed, markerPath, comfyUiDir, info };
}

export function readFailureAt(root: string): number | undefined {
  try {
    const raw = JSON.parse(
      fs.readFileSync(path.join(root, 'error.json'), 'utf8'),
    ) as { at?: string };
    if (!raw.at) {
      return undefined;
    }
    const parsed = Date.parse(raw.at);
    return Number.isNaN(parsed) ? undefined : parsed;
  } catch {
    return undefined;
  }
}

export function buildInstallerArgs(scriptPath: string, root: string): string[] {
  return [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    scriptPath,
    '-InstallRoot',
    root,
  ];
}

export interface InstallComfyOptions {
  scriptPath: string;
  root?: string;
  timeoutMs?: number;
  onProgress?: (stream: string) => void;
}

export interface InstallComfyResult {
  ok: boolean;
  root: string;
  logPath: string;
  detail: string;
}

function powershellCommand(): string {
  return process.platform === 'win32' ? 'powershell.exe' : 'pwsh';
}

export function installComfyUI(options: InstallComfyOptions): Promise<InstallComfyResult> {
  const root = options.root ?? defaultComfyRoot();
  const logPath = path.join(root, 'install.log');
  const args = buildInstallerArgs(options.scriptPath, root);

  return new Promise<InstallComfyResult>((resolve) => {
    const child = childProcess.spawn(powershellCommand(), args, { windowsHide: true });
    let tail = '';

    const append = (chunk: Buffer): void => {
      tail = (tail + chunk.toString('utf8')).slice(-3000);
      options.onProgress?.(tail);
    };

    const timer = setTimeout(
      () => child.kill(),
      options.timeoutMs ?? 60 * 60 * 1000,
    );

    child.stdout.on('data', append);
    child.stderr.on('data', append);

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, root, logPath, detail: err.message });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      const ok = code === 0 && fs.existsSync(path.join(root, COMFYUI_MARKER_FILE));
      resolve({
        ok,
        root,
        logPath,
        detail: ok
          ? 'ComfyUI terpasang.'
          : tail.trim().split('\n').slice(-8).join('\n'),
      });
    });
  });
}