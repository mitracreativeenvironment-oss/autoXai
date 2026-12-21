import * as vscode from 'vscode';
import { posix } from 'node:path';
import type { MediaArtifact } from '../media/mediaTypes';
import type { MediaKind } from './mediaRequest';
import {
  buildMediaManifest,
  planMediaJob,
  sanitizeRootName,
  uniqueJobBaseName,
  type MediaManifest,
} from './mediaOutput';

export interface MediaJob {
  jobRelativeDir: string;
  jobUri: vscode.Uri;
  manifestUri: vscode.Uri;
  manifest: MediaManifest;
}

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

  public async createJob(params: {
    kind: MediaKind;
    prompt: string;
    requestId?: string;
  }): Promise<MediaJob> {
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

    return { jobRelativeDir, jobUri, manifestUri, manifest };
  }

  public async createBlockedJob(params: {
    kind: MediaKind;
    prompt: string;
    requestId?: string;
  }): Promise<MediaJobResult> {
    const job = await this.createJob(params);
    return {
      jobRelativeDir: job.jobRelativeDir,
      jobUri: job.jobUri,
      manifestUri: job.manifestUri,
    };
  }

  public async readManifest(jobUri: vscode.Uri): Promise<MediaManifest> {
    const bytes = await vscode.workspace.fs.readFile(jobUri);
    return JSON.parse(Buffer.from(bytes).toString('utf8')) as MediaManifest;
  }

  public async listJobs(kind: MediaKind, limit = 20): Promise<MediaManifest[]> {
    const folder = await this.resolveRootFolder();
    const rootName =
      vscode.workspace.getConfiguration('autoxai').get<string>(
        'outputDir',
        'autoXai-outputs',
      ) ?? 'autoXai-outputs';
    const rootUri = vscode.Uri.joinPath(
      folder.uri,
      ...sanitizeRootName(rootName).split('/'),
    );

    let rootEntries: Array<[string, vscode.FileType]>;
    try {
      rootEntries = await vscode.workspace.fs.readDirectory(rootUri);
    } catch {
      return [];
    }

    const manifests: MediaManifest[] = [];
    for (const [dateName, dateType] of rootEntries) {
      if (dateType !== vscode.FileType.Directory) {
        continue;
      }
      const dateUri = vscode.Uri.joinPath(rootUri, dateName);
      let jobEntries: Array<[string, vscode.FileType]>;
      try {
        jobEntries = await vscode.workspace.fs.readDirectory(dateUri);
      } catch {
        continue;
      }
      for (const [jobName, jobType] of jobEntries) {
        if (jobType !== vscode.FileType.Directory) {
          continue;
        }
        try {
          const manifest = await this.readManifest(
            vscode.Uri.joinPath(dateUri, jobName, 'manifest.json'),
          );
          if (manifest.kind === kind) {
            manifests.push(manifest);
          }
        } catch {
          // Folder job yang manifest-nya rusak diabaikan saat daftar riwayat.
        }
      }
    }

    manifests.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    return manifests.slice(0, limit);
  }

  public async markRunning(job: MediaJob, message: string): Promise<void> {
    const manifest = await this.readManifest(job.manifestUri);
    const updated: MediaManifest = {
      ...manifest,
      status: 'running',
      updatedAt: new Date().toISOString(),
      note: message,
      error: undefined,
    };
    await this.writeManifest(job.manifestUri, updated);
    job.manifest = updated;
  }

  public async updateProgress(job: MediaJob, message: string): Promise<void> {
    const manifest = await this.readManifest(job.manifestUri);
    const updated: MediaManifest = {
      ...manifest,
      status: 'running',
      updatedAt: new Date().toISOString(),
      note: message,
      error: undefined,
    };
    await this.writeManifest(job.manifestUri, updated);
    job.manifest = updated;
  }

  public async markCanceled(job: MediaJob, message: string): Promise<void> {
    const manifest = await this.readManifest(job.manifestUri);
    const updated: MediaManifest = {
      ...manifest,
      status: 'canceled',
      updatedAt: new Date().toISOString(),
      note: message,
      error: undefined,
    };
    await this.writeManifest(job.manifestUri, updated);
    job.manifest = updated;
  }

  public async writeManifest(
    jobUri: vscode.Uri,
    manifest: MediaManifest,
  ): Promise<void> {
    await vscode.workspace.fs.writeFile(
      jobUri,
      Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'),
    );
  }

  public async writeArtifact(
    job: MediaJob,
    artifact: MediaArtifact,
  ): Promise<string> {
    const fileName = posix.basename(artifact.fileName) || 'final.png';
    const targetUri = vscode.Uri.joinPath(job.jobUri, fileName);
    await vscode.workspace.fs.writeFile(targetUri, artifact.bytes);
    const stat = await vscode.workspace.fs.stat(targetUri);
    if (stat.type !== vscode.FileType.File || stat.size <= 0) {
      throw new Error(`File output ${fileName} tidak valid atau kosong.`);
    }
    return fileName;
  }

  public async markSucceeded(
    job: MediaJob,
    artifact: MediaArtifact,
    providerId: string,
  ): Promise<void> {
    const manifest = await this.readManifest(job.manifestUri);
    const now = new Date().toISOString();
    const updated: MediaManifest = {
      ...manifest,
      status: 'succeeded',
      generatedAt: now,
      updatedAt: now,
      provider: providerId,
      error: undefined,
      outputs: [
        {
          path: artifact.fileName,
          mimeType: artifact.mimeType,
          bytes: artifact.bytes.length,
          note: 'File final berhasil ditulis dan diverifikasi.',
        },
      ],
    };
    await this.writeManifest(job.manifestUri, updated);
    job.manifest = updated;
  }

  public async markFailed(job: MediaJob, message: string): Promise<void> {
    const manifest = await this.readManifest(job.manifestUri);
    const updated: MediaManifest = {
      ...manifest,
      status: 'failed',
      updatedAt: new Date().toISOString(),
      error: message,
    };
    await this.writeManifest(job.manifestUri, updated);
    job.manifest = updated;
  }

  public async markBlocked(job: MediaJob, message: string): Promise<void> {
    const manifest = await this.readManifest(job.manifestUri);
    const updated: MediaManifest = {
      ...manifest,
      status: 'blocked_no_backend',
      updatedAt: new Date().toISOString(),
      note: message,
      error: undefined,
    };
    await this.writeManifest(job.manifestUri, updated);
    job.manifest = updated;
  }

  public async openJob(jobUri: vscode.Uri): Promise<void> {
    await vscode.commands.executeCommand('vscode.open', jobUri);
  }
}