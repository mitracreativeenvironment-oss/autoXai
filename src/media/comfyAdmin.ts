import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import {
  defaultComfyRoot,
  installComfyUI as runComfyInstall,
} from './comfyUiInstaller';
import {
  findSuitableModels,
  scanComfyModels,
} from './comfyModelScanner';

const DEFAULT_BASE_URL = 'http://127.0.0.1:8188';
const NOTICE_KEY = 'comfyModelNoticeSignature';

interface ModelPick {
  label: string;
  directory: string;
}

async function offerModelActions(
  scan: Awaited<ReturnType<typeof scanComfyModels>>,
): Promise<void> {
  const imageCount = scan.models.filter((model) =>
    model.purposes.includes('image'),
  ).length;
  const videoCount = scan.models.filter((model) =>
    model.purposes.includes('video'),
  ).length;

  const summary = scan.gpuName
    ? `${scan.gpuName}${
        scan.vramGb ? ` (${scan.vramGb} GB VRAM)` : ''
      }`
    : 'ComfyUI';

  const action = await vscode.window.showInformationMessage(
    `autoXai: ${summary} — ${scan.models.length} model terdeteksi (gambar ${imageCount}, video ${videoCount}).`,
    'Koneksikan model',
    'Unduh model',
    'Nanti',
  );

  if (action === 'Koneksikan model') {
    await linkComfyModel();
  } else if (action === 'Unduh model') {
    await vscode.env.openExternal(
      vscode.Uri.parse(
        'https://huggingface.co/models?search=model&pipeline_tag=text-to-image',
      ),
    );
  }
}

export async function refreshComfyModelNotice(
  context: vscode.ExtensionContext,
  baseUrl: string,
): Promise<void> {
  const scan = await scanComfyModels(baseUrl);
  if (!scan.reachable) {
    return;
  }

  const videoWorkflow = String(
    vscode.workspace
      .getConfiguration('autoxai.media.video')
      .get('workflowPath', '') ?? '',
  ).trim();
  const checkpoint = String(
    vscode.workspace
      .getConfiguration('autoxai.media.comfyui')
      .get('checkpoint', '') ?? '',
  ).trim();

  const kind = videoWorkflow ? 'video' : checkpoint ? 'image' : undefined;
  if (!kind) {
    return;
  }

  const suitable =
    kind === 'video'
      ? findSuitableModels(scan, 'video', { workflowConfigured: true })
      : findSuitableModels(scan, 'image', { configuredCheckpoint: checkpoint });

  if (suitable.length > 0) {
    return;
  }

  const signature = [kind, baseUrl, ...scan.models.map((model) => model.name)]
    .sort()
    .join('|');
  if (context.globalState.get<string>(NOTICE_KEY) === signature) {
    return;
  }
  await context.globalState.update(NOTICE_KEY, signature);

  const action = await vscode.window.showInformationMessage(
    kind === 'video'
      ? 'autoXai: ComfyUI aktif, tapi belum ada model video yang cocok. Tambahkan model agar video bisa dibuat.'
      : 'autoXai: ComfyUI aktif, tapi checkpoint gambar yang dipakai tidak ada. Tambahkan model agar gambar bisa dibuat.',
    'Koneksikan model',
    'Unduh model',
    'Nanti',
  );

  if (action === 'Koneksikan model') {
    await linkComfyModel();
  } else if (action === 'Unduh model') {
    await vscode.env.openExternal(
      vscode.Uri.parse(
        kind === 'video'
          ? 'https://huggingface.co/models?search=wan&pipeline_tag=text-to-video'
          : 'https://huggingface.co/models?search=stable-diffusion&pipeline_tag=text-to-image',
      ),
    );
  }
}

async function linkComfyModel(): Promise<void> {
  const picked = await vscode.window.showOpenDialog({
    openLabel: 'Koneksikan',
    title: 'Pilih file model AI',
    canSelectFiles: true,
    canSelectFolders: false,
    canSelectMany: false,
  });
  if (!picked || picked.length === 0) {
    return;
  }

  const target = await vscode.window.showQuickPick<ModelPick>(
    [
      { label: 'Gambar — checkpoints', directory: 'checkpoints' },
      { label: 'Video — diffusion_models', directory: 'diffusion_models' },
    ],
    { placeHolder: 'Pilih folder model tujuan di ComfyUI' },
  );
  if (!target) {
    return;
  }

  const destinationDir = path.join(
    defaultComfyRoot(),
    'ComfyUI',
    'models',
    target.directory,
  );
  fs.mkdirSync(destinationDir, { recursive: true });
  const destination = path.join(destinationDir, path.basename(picked[0].fsPath));
  fs.copyFileSync(picked[0].fsPath, destination);

  const action = await vscode.window.showInformationMessage(
    `autoXai: Model disalin ke ${destination}. Jalankan ulang ComfyUI agar model terbaca.`,
    'Buka folder',
  );
  if (action === 'Buka folder') {
    await vscode.commands.executeCommand(
      'vscode.open',
      vscode.Uri.file(destinationDir),
    );
  }
}

async function installComfyUi(
  extensionUri: vscode.Uri,
): Promise<void> {
  const root = defaultComfyRoot();
  const scriptPath = vscode.Uri.joinPath(
    extensionUri,
    'scripts',
    'install-comfyui.ps1',
  ).fsPath;

  const result = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'autoXai: Menyiapkan ComfyUI...',
      cancellable: false,
    },
    async (progress) =>
      runComfyInstall({
        scriptPath,
        root,
        onProgress: (stream) => {
          const last = stream.trim().split('\n').filter(Boolean).pop();
          if (last) {
            progress.report({ message: last.slice(-120) });
          }
        },
      }),
  );

  if (!result.ok) {
    vscode.window.showErrorMessage(
      `autoXai: ComfyUI gagal terpasang. Lihat log: ${result.logPath}`,
    );
    return;
  }

  const baseUrl = vscode.workspace
    .getConfiguration('autoxai.media.comfyui')
    .get('baseUrl', DEFAULT_BASE_URL);
  const scan = await scanComfyModels(baseUrl);
  if (!scan.reachable) {
    vscode.window.showInformationMessage(
      'autoXai: ComfyUI terpasang, tetapi server belum aktif. Nyalakan ComfyUI, lalu jalankan Scan Model ComfyUI.',
    );
    return;
  }
  await offerModelActions(scan);
}

async function scanComfyModelsCommand(
  context: vscode.ExtensionContext,
): Promise<void> {
  const baseUrl = vscode.workspace
    .getConfiguration('autoxai.media.comfyui')
    .get('baseUrl', DEFAULT_BASE_URL);
  const scan = await scanComfyModels(baseUrl);

  if (!scan.reachable) {
    vscode.window.showErrorMessage(
      `autoXai: ComfyUI tidak merespons di ${baseUrl}. Nyalakan server, lalu coba lagi.`,
    );
    return;
  }

  await offerModelActions(scan);
  await refreshComfyModelNotice(context, baseUrl);
}

export function registerComfyAdminCommands(
  context: vscode.ExtensionContext,
  extensionUri: vscode.Uri,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('autoxai.installComfyUI', () =>
      installComfyUi(extensionUri),
    ),
    vscode.commands.registerCommand('autoxai.scanComfyModels', () =>
      scanComfyModelsCommand(context),
    ),
    vscode.commands.registerCommand('autoxai.linkComfyModel', () =>
      linkComfyModel(),
    ),
  );
}