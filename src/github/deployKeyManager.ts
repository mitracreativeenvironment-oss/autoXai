import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmod, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import * as vscode from 'vscode';
import { getAutoxaiPaths } from '../scanner/workspaceScanner';
import type {
  DiscoveredSshKey,
  GenerateDeployKeyInput,
  GitHubConnectionProfile,
  GitHubSnapshotPayload,
  GitHubTestResult,
  ImportDeployKeyInput,
  UpdateDeployKeyInput,
} from '../shared/github';
import type { WorkspaceGitHubMetadata } from '../shared/workspace';

const execFileAsync = promisify(execFile);

const CONNECTIONS_KEY = 'autoxai.githubConnections.v1';
const PASSPHRASE_PREFIX = 'autoxai.githubKeyPassphrase.';

function toKeySlug(raw: string): string {
  const slug = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || 'repo';
}

function toPosixPath(filePath: string): string {
  return filePath.replace(/\\/g, '/');
}

function formatKeyRefForMetadata(privateKeyPath: string): string {
  const home = toPosixPath(homedir());
  const normalized = toPosixPath(privateKeyPath);
  if (normalized.startsWith(`${home}/`)) {
    return `~/${normalized.slice(home.length + 1)}`;
  }
  return normalized;
}

export function normalizeGitHubSshUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('URL repositori GitHub tidak boleh kosong.');
  }

  const sshMatch = trimmed.match(/^git@github\.com:([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?$/i);
  if (sshMatch) {
    return `git@github.com:${sshMatch[1]}.git`;
  }

  const httpsMatch = trimmed.match(
    /^https?:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i,
  );
  if (httpsMatch) {
    return `git@github.com:${httpsMatch[1]}.git`;
  }

  const shortMatch = trimmed.match(/^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)$/);
  if (shortMatch) {
    return `git@github.com:${shortMatch[1]}.git`;
  }

  throw new Error(
    'Format URL tidak valid. Gunakan git@github.com:owner/repo.git, URL HTTPS GitHub, atau owner/repo.',
  );
}

export function getDeployKeysSettingsUrl(sshUrl: string): string | null {
  const match = sshUrl.match(/^git@github\.com:([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?$/i);
  if (!match) {
    return null;
  }
  return `https://github.com/${match[1]}/settings/keys`;
}

function buildSshCommand(privateKeyPath: string): string {
  const posixKey = toPosixPath(privateKeyPath);
  return `ssh -i "${posixKey}" -o IdentitiesOnly=yes -o BatchMode=yes`;
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function readFingerprint(keyPath: string): Promise<string> {
  const { stdout } = await execFileAsync('ssh-keygen', ['-l', '-E', 'sha256', '-f', keyPath]);
  const match = stdout.match(/(SHA256:\S+)/);
  if (!match) {
    throw new Error('Gagal membaca fingerprint SHA-256 kunci SSH.');
  }
  return match[1];
}

export class GitHubDeployKeyManager implements vscode.Disposable {
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  public readonly onDidChange = this.changeEmitter.event;

  constructor(private readonly context: vscode.ExtensionContext) {}

  public get sshDir(): string {
    return join(homedir(), '.ssh');
  }

  public list(): GitHubConnectionProfile[] {
    const raw = this.context.globalState.get<GitHubConnectionProfile[]>(CONNECTIONS_KEY, []);
    return Array.isArray(raw) ? raw : [];
  }

  public get(id: string): GitHubConnectionProfile | undefined {
    return this.list().find((c) => c.id === id);
  }

  public async getPassphrase(id: string): Promise<string | undefined> {
    const value = await this.context.secrets.get(`${PASSPHRASE_PREFIX}${id}`);
    return value && value.length > 0 ? value : undefined;
  }

  public async restoreConnection(
    profile: GitHubConnectionProfile,
    passphrase?: string,
  ): Promise<void> {
    const remaining = this.list().filter((c) => c.id !== profile.id);
    if (passphrase && passphrase.length > 0) {
      await this.context.secrets.store(`${PASSPHRASE_PREFIX}${profile.id}`, passphrase);
    }
    await this.writeAll([...remaining, { ...profile, hasPassphrase: Boolean(passphrase) }]);
    this.changeEmitter.fire();
  }

  public async getSnapshot(): Promise<GitHubSnapshotPayload> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    let workspaceRepoUrl: string | null = null;
    let workspaceBranch: string | null = null;

    if (folder) {
      try {
        const { stdout } = await execFileAsync('git', ['remote', 'get-url', 'origin'], {
          cwd: folder.uri.fsPath,
        });
        const trimmed = stdout.trim();
        if (trimmed) {
          workspaceRepoUrl = trimmed.includes('github.com')
            ? normalizeGitHubSshUrl(trimmed)
            : trimmed;
        }
      } catch {
        workspaceRepoUrl = null;
      }

      try {
        const { stdout } = await execFileAsync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
          cwd: folder.uri.fsPath,
        });
        workspaceBranch = stdout.trim() || null;
      } catch {
        workspaceBranch = null;
      }
    }

    return {
      connections: this.list(),
      workspaceRepoUrl,
      workspaceBranch,
      sshDirPath: this.sshDir,
    };
  }

  public async scanSshDirectory(): Promise<DiscoveredSshKey[]> {
    const existingPaths = new Set(this.list().map((c) => toPosixPath(c.privateKeyPath).toLowerCase()));
    const results: DiscoveredSshKey[] = [];

    let entries: string[];
    try {
      entries = await readdir(this.sshDir);
    } catch {
      return results;
    }

    for (const fileName of entries) {
      if (!fileName.startsWith('autoxai_') || fileName.endsWith('.pub')) {
        continue;
      }
      const privateKeyPath = join(this.sshDir, fileName);
      let fingerprint: string | null = null;
      try {
        fingerprint = await readFingerprint(privateKeyPath);
      } catch {
        fingerprint = null;
      }
      results.push({
        fileName,
        privateKeyPath,
        fingerprint,
        alreadyAdded: existingPaths.has(toPosixPath(privateKeyPath).toLowerCase()),
      });
    }

    return results.sort((a, b) => a.fileName.localeCompare(b.fileName));
  }

  public async generate(input: GenerateDeployKeyInput): Promise<GitHubConnectionProfile> {
    const label = input.label.trim();
    if (!label) {
      throw new Error('Label koneksi tidak boleh kosong.');
    }
    const repoUrl = normalizeGitHubSshUrl(input.repoUrl);
    await mkdir(this.sshDir, { recursive: true });

    const { privateKeyPath, publicKeyPath } = await this.allocateKeyPaths(label);
    const passphrase = input.passphrase ?? '';

    await execFileAsync('ssh-keygen', [
      '-t',
      'ed25519',
      '-C',
      `autoxai-${toKeySlug(label)}`,
      '-f',
      privateKeyPath,
      '-N',
      passphrase,
    ]);

    if (process.platform !== 'win32') {
      await chmod(privateKeyPath, 0o600).catch(() => undefined);
    }

    const publicKey = (await readFile(publicKeyPath, 'utf8')).trim();
    const fingerprint = await readFingerprint(publicKeyPath);
    const id = randomUUID();
    const hasPassphrase = passphrase.length > 0;

    if (hasPassphrase) {
      await this.context.secrets.store(`${PASSPHRASE_PREFIX}${id}`, passphrase);
    }

    const now = new Date().toISOString();
    const profile: GitHubConnectionProfile = {
      id,
      label,
      repoUrl,
      privateKeyPath,
      publicKeyPath,
      publicKey,
      fingerprint,
      accessMode: input.accessMode,
      managedByAutoxai: true,
      hasPassphrase,
      createdAt: now,
      updatedAt: now,
    };

    const next = [...this.list(), profile];
    await this.writeAll(next);
    this.changeEmitter.fire();
    return profile;
  }

  public async importExisting(input: ImportDeployKeyInput): Promise<GitHubConnectionProfile> {
    const label = input.label.trim();
    if (!label) {
      throw new Error('Label koneksi tidak boleh kosong.');
    }
    const repoUrl = normalizeGitHubSshUrl(input.repoUrl);
    const privateKeyPath = input.privateKeyPath.trim();
    if (!privateKeyPath || !(await fileExists(privateKeyPath))) {
      throw new Error('File private key tidak ditemukan.');
    }

    const publicKeyPath = `${privateKeyPath}.pub`;
    let publicKey = '';
    if (await fileExists(publicKeyPath)) {
      publicKey = (await readFile(publicKeyPath, 'utf8')).trim();
    } else {
      try {
        const { stdout } = await execFileAsync('ssh-keygen', ['-y', '-f', privateKeyPath]);
        publicKey = stdout.trim();
      } catch {
        publicKey = '';
      }
    }

    const fingerprint = await readFingerprint(
      (await fileExists(publicKeyPath)) ? publicKeyPath : privateKeyPath,
    );

    const id = randomUUID();
    const now = new Date().toISOString();
    const profile: GitHubConnectionProfile = {
      id,
      label,
      repoUrl,
      privateKeyPath,
      publicKeyPath,
      publicKey,
      fingerprint,
      accessMode: input.accessMode,
      managedByAutoxai: false,
      hasPassphrase: false,
      createdAt: now,
      updatedAt: now,
    };

    await this.writeAll([...this.list(), profile]);
    this.changeEmitter.fire();
    return profile;
  }

  public async update(input: UpdateDeployKeyInput): Promise<GitHubConnectionProfile> {
    const list = this.list();
    const index = list.findIndex((c) => c.id === input.id);
    if (index === -1) {
      throw new Error('Koneksi GitHub tidak ditemukan.');
    }
    const label = input.label.trim();
    if (!label) {
      throw new Error('Label koneksi tidak boleh kosong.');
    }
    const updated: GitHubConnectionProfile = {
      ...list[index],
      label,
      repoUrl: normalizeGitHubSshUrl(input.repoUrl),
      accessMode: input.accessMode,
      updatedAt: new Date().toISOString(),
    };
    list[index] = updated;
    await this.writeAll(list);
    await this.syncWorkspaceMetadataIfMatching(updated);
    this.changeEmitter.fire();
    return updated;
  }

  public async rotate(id: string): Promise<{ profile: GitHubConnectionProfile; oldKeyPath: string }> {
    const list = this.list();
    const index = list.findIndex((c) => c.id === id);
    if (index === -1) {
      throw new Error('Koneksi GitHub tidak ditemukan.');
    }
    const existing = list[index];
    await mkdir(this.sshDir, { recursive: true });
    const { privateKeyPath, publicKeyPath } = await this.allocateKeyPaths(existing.label);

    await execFileAsync('ssh-keygen', [
      '-t',
      'ed25519',
      '-C',
      `autoxai-${toKeySlug(existing.label)}`,
      '-f',
      privateKeyPath,
      '-N',
      '',
    ]);

    if (process.platform !== 'win32') {
      await chmod(privateKeyPath, 0o600).catch(() => undefined);
    }

    const publicKey = (await readFile(publicKeyPath, 'utf8')).trim();
    const fingerprint = await readFingerprint(publicKeyPath);

    await this.context.secrets.delete(`${PASSPHRASE_PREFIX}${id}`);

    const updated: GitHubConnectionProfile = {
      ...existing,
      privateKeyPath,
      publicKeyPath,
      publicKey,
      fingerprint,
      managedByAutoxai: true,
      hasPassphrase: false,
      lastTest: undefined,
      updatedAt: new Date().toISOString(),
    };

    list[index] = updated;
    await this.writeAll(list);
    await this.syncWorkspaceMetadataIfMatching(updated);
    this.changeEmitter.fire();
    return { profile: updated, oldKeyPath: existing.privateKeyPath };
  }

  public async delete(id: string, removeFilesFromDisk: boolean): Promise<boolean> {
    const list = this.list();
    const target = list.find((c) => c.id === id);
    if (!target) {
      return false;
    }

    await this.context.secrets.delete(`${PASSPHRASE_PREFIX}${id}`);
    await this.writeAll(list.filter((c) => c.id !== id));

    if (removeFilesFromDisk) {
      await rm(target.privateKeyPath, { force: true }).catch(() => undefined);
      await rm(target.publicKeyPath, { force: true }).catch(() => undefined);
    }

    this.changeEmitter.fire();
    return true;
  }

  public async testConnection(id: string): Promise<GitHubTestResult> {
    const profile = this.get(id);
    if (!profile) {
      throw new Error('Koneksi GitHub tidak ditemukan.');
    }

    let result: GitHubTestResult;
    try {
      await execFileAsync('git', ['ls-remote', profile.repoUrl], {
        env: {
          ...process.env,
          GIT_SSH_COMMAND: buildSshCommand(profile.privateKeyPath),
        },
        timeout: 20_000,
      });
      result = {
        ok: true,
        message: 'Terhubung ke GitHub via Deploy Key.',
        testedAt: new Date().toISOString(),
      };
    } catch (err) {
      const stderr =
        err && typeof err === 'object' && 'stderr' in err
          ? String((err as { stderr?: string }).stderr ?? '')
          : '';
      const raw = stderr.trim() || (err instanceof Error ? err.message : 'Koneksi gagal.');
      const friendly = raw.includes('Permission denied (publickey)')
        ? 'Akses ditolak (publickey). Pastikan public key sudah ditambahkan di Deploy Keys GitHub.'
        : raw.replace(/\s+/g, ' ').slice(0, 240);
      result = {
        ok: false,
        message: friendly,
        testedAt: new Date().toISOString(),
      };
    }

    const list = this.list();
    const idx = list.findIndex((c) => c.id === id);
    if (idx !== -1) {
      list[idx] = { ...list[idx], lastTest: result, updatedAt: new Date().toISOString() };
      await this.writeAll(list);
      await this.syncWorkspaceMetadataIfMatching(list[idx]);
    }
    this.changeEmitter.fire();
    return result;
  }

  public async applyToCurrentWorkspace(id: string): Promise<void> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      throw new Error('Tidak ada folder workspace terbuka.');
    }
    const profile = this.get(id);
    if (!profile) {
      throw new Error('Koneksi GitHub tidak ditemukan.');
    }

    const cwd = folder.uri.fsPath;
    if (!(await fileExists(join(cwd, '.git')))) {
      await execFileAsync('git', ['init', '-b', 'main'], { cwd });
    }

    const sshCmd = buildSshCommand(profile.privateKeyPath);
    await execFileAsync('git', ['config', '--local', 'core.sshCommand', sshCmd], { cwd });

    try {
      await execFileAsync('git', ['remote', 'set-url', 'origin', profile.repoUrl], { cwd });
    } catch {
      await execFileAsync('git', ['remote', 'add', 'origin', profile.repoUrl], { cwd });
    }

    await this.writeWorkspaceMetadata(cwd, profile);
    this.changeEmitter.fire();
  }

  public async runGitClone(id: string, targetParentDir: string): Promise<string> {
    const profile = this.get(id);
    if (!profile) {
      throw new Error('Koneksi GitHub tidak ditemukan.');
    }
    const repoNameMatch = profile.repoUrl.match(/\/([A-Za-z0-9_.-]+?)(?:\.git)?$/);
    const repoFolderName = repoNameMatch?.[1] ?? 'repo';
    const destPath = join(targetParentDir, repoFolderName);

    await execFileAsync('git', ['clone', profile.repoUrl, destPath], {
      env: {
        ...process.env,
        GIT_SSH_COMMAND: buildSshCommand(profile.privateKeyPath),
      },
      timeout: 120_000,
    });

    await execFileAsync(
      'git',
      ['config', '--local', 'core.sshCommand', buildSshCommand(profile.privateKeyPath)],
      { cwd: destPath },
    );

    return destPath;
  }

  public async runGitFetch(id: string): Promise<string> {
    const { profile, cwd, env } = await this.prepareWorkspaceGit(id);
    const { stdout, stderr } = await execFileAsync('git', ['fetch', 'origin'], { cwd, env, timeout: 60_000 });
    return (stdout || stderr || `Fetch selesai dari ${profile.repoUrl}`).trim();
  }

  public async runGitPull(id: string): Promise<string> {
    const { cwd, env } = await this.prepareWorkspaceGit(id);
    const { stdout, stderr } = await execFileAsync('git', ['pull', 'origin'], { cwd, env, timeout: 60_000 });
    return (stdout || stderr || 'Pull selesai.').trim();
  }

  public async runGitPush(id: string): Promise<string> {
    const { cwd, env } = await this.prepareWorkspaceGit(id);
    const { stdout, stderr } = await execFileAsync('git', ['push', 'origin', 'HEAD'], {
      cwd,
      env,
      timeout: 60_000,
    });
    return (stdout || stderr || 'Push selesai.').trim();
  }

  private async prepareWorkspaceGit(id: string): Promise<{
    profile: GitHubConnectionProfile;
    cwd: string;
    env: NodeJS.ProcessEnv;
  }> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      throw new Error('Tidak ada folder workspace terbuka.');
    }
    const profile = this.get(id);
    if (!profile) {
      throw new Error('Koneksi GitHub tidak ditemukan.');
    }
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_SSH_COMMAND: buildSshCommand(profile.privateKeyPath),
    };
    return { profile, cwd: folder.uri.fsPath, env };
  }

  private async allocateKeyPaths(
    label: string,
  ): Promise<{ privateKeyPath: string; publicKeyPath: string }> {
    const slug = toKeySlug(label);
    let candidate = join(this.sshDir, `autoxai_${slug}_ed25519`);
    if (await fileExists(candidate)) {
      const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
      candidate = join(this.sshDir, `autoxai_${slug}_${stamp}_ed25519`);
    }
    return { privateKeyPath: candidate, publicKeyPath: `${candidate}.pub` };
  }

  private async syncWorkspaceMetadataIfMatching(profile: GitHubConnectionProfile): Promise<void> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      return;
    }
    const paths = getAutoxaiPaths(folder.uri.fsPath);
    try {
      const raw = await readFile(paths.githubFile, 'utf8');
      const existing = JSON.parse(raw) as Partial<WorkspaceGitHubMetadata>;
      if (existing.repoUrl && existing.repoUrl.toLowerCase() === profile.repoUrl.toLowerCase()) {
        await this.writeWorkspaceMetadata(folder.uri.fsPath, profile);
      }
    } catch {
      // Skip if .autoxai/github.json does not exist
    }
  }

  private async writeWorkspaceMetadata(
    workspacePath: string,
    profile: GitHubConnectionProfile,
  ): Promise<void> {
    const paths = getAutoxaiPaths(workspacePath);
    await mkdir(paths.rootDir, { recursive: true });
    const metadata: WorkspaceGitHubMetadata = {
      repoUrl: profile.repoUrl,
      keyLabel: profile.label,
      keyPathRef: formatKeyRefForMetadata(profile.privateKeyPath),
      fingerprint: profile.fingerprint,
      accessMode: profile.accessMode,
      lastTestedAt: profile.lastTest?.testedAt ?? null,
    };
    await writeFile(paths.githubFile, `${JSON.stringify(metadata, null, 2)}\n`, 'utf8');
  }

  private async writeAll(list: GitHubConnectionProfile[]): Promise<void> {
    await this.context.globalState.update(CONNECTIONS_KEY, list);
  }

  public dispose(): void {
    this.changeEmitter.dispose();
  }
}
