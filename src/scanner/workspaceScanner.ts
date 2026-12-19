import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as vscode from 'vscode';
import type { WorkspaceGitHubMetadata, WorkspaceScanReport } from '../shared/workspace';

export interface AutoxaiPaths {
  rootDir: string;
  memoryDir: string;
  memoryFile: string;
  activeTaskFile: string;
  skillsDir: string;
  githubFile: string;
  gitignoreFile: string;
}

export function getAutoxaiPaths(workspacePath: string): AutoxaiPaths {
  const rootDir = join(workspacePath, '.autoxai');
  const memoryDir = join(rootDir, 'memory');
  return {
    rootDir,
    memoryDir,
    memoryFile: join(memoryDir, 'memory.md'),
    activeTaskFile: join(memoryDir, 'active-task.md'),
    skillsDir: join(rootDir, 'skills'),
    githubFile: join(rootDir, 'github.json'),
    gitignoreFile: join(workspacePath, '.gitignore'),
  };
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function buildStarterMemoryMd(workspaceName: string): string {
  return [
    `# Memori Proyek — ${workspaceName}`,
    '',
    'Ringkasan konteks, keputusan teknis, dan konvensi penting proyek ini.',
    '',
    '## Ringkasan Proyek',
    '- (Belum diisi — akan diperbarui otomatis atau manual.)',
    '',
    '## Keputusan Penting',
    '- (Belum ada catatan.)',
    '',
  ].join('\n');
}

function buildStarterActiveTaskMd(workspaceName: string): string {
  return [
    `# Pekerjaan Aktif — ${workspaceName}`,
    '',
    '- **Status:** Siap digunakan',
    '- **Tujuan:** (Belum ada tugas aktif tercatat.)',
    `- **Diperbarui:** ${new Date().toISOString()}`,
    '',
    '## Progres & Catatan',
    '- Mulai percakapan di tab Chat untuk memperbarui memori tugas aktif secara otomatis.',
    '',
  ].join('\n');
}

async function detectLocalGitMetadata(workspacePath: string): Promise<WorkspaceGitHubMetadata> {
  const empty: WorkspaceGitHubMetadata = {
    repoUrl: null,
    keyLabel: null,
    keyPathRef: null,
    fingerprint: null,
    accessMode: null,
    lastTestedAt: null,
  };
  try {
    const gitConfigPath = join(workspacePath, '.git', 'config');
    const content = await readFile(gitConfigPath, 'utf8');
    const remoteMatch = content.match(/\[remote\s+"origin"\][\s\S]*?url\s*=\s*(.+)/);
    const repoUrl = remoteMatch?.[1]?.trim() ?? null;
    const sshCmdMatch = content.match(/sshcommand\s*=\s*(.+)/i);
    const sshCmd = sshCmdMatch?.[1] ?? '';
    const keyPathMatch = sshCmd.match(/-i\s+("([^"]+)"|'([^']+)'|(\S+))/);
    const keyPathRef = keyPathMatch?.[2] ?? keyPathMatch?.[3] ?? keyPathMatch?.[4] ?? null;

    return {
      ...empty,
      repoUrl: repoUrl && repoUrl.includes('github.com') ? repoUrl : null,
      keyPathRef,
    };
  } catch {
    return empty;
  }
}

async function countSkillsInDir(skillsDir: string): Promise<number> {
  try {
    const entries = await readdir(skillsDir, { withFileTypes: true });
    let count = 0;
    for (const entry of entries) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        count += 1;
      } else if (entry.isDirectory()) {
        if (await exists(join(skillsDir, entry.name, 'SKILL.md'))) {
          count += 1;
        }
      }
    }
    return count;
  } catch {
    return 0;
  }
}

async function ensureGitignoreMemory(gitignorePath: string): Promise<boolean> {
  const entry = '.autoxai/memory/';
  let content = '';
  const hasFile = await exists(gitignorePath);
  if (hasFile) {
    content = await readFile(gitignorePath, 'utf8');
    const lines = content.split(/\r?\n/).map((line) => line.trim());
    if (lines.includes(entry) || lines.includes('.autoxai/memory') || lines.includes('.autoxai/')) {
      return false;
    }
  }
  const separator = content.length === 0 ? '' : content.endsWith('\n') ? '' : '\n';
  const nextContent = `${content}${separator}${entry}\n`;
  await writeFile(gitignorePath, nextContent, 'utf8');
  return true;
}

export async function readGitHubMetadata(
  githubFile: string,
): Promise<WorkspaceGitHubMetadata | null> {
  try {
    const raw = await readFile(githubFile, 'utf8');
    const parsed = JSON.parse(raw) as Partial<WorkspaceGitHubMetadata>;
    return {
      repoUrl: typeof parsed.repoUrl === 'string' ? parsed.repoUrl : null,
      keyLabel: typeof parsed.keyLabel === 'string' ? parsed.keyLabel : null,
      keyPathRef: typeof parsed.keyPathRef === 'string' ? parsed.keyPathRef : null,
      fingerprint: typeof parsed.fingerprint === 'string' ? parsed.fingerprint : null,
      accessMode:
        parsed.accessMode === 'read-only' || parsed.accessMode === 'read-write'
          ? parsed.accessMode
          : null,
      lastTestedAt: typeof parsed.lastTestedAt === 'string' ? parsed.lastTestedAt : null,
    };
  } catch {
    return null;
  }
}

export class WorkspaceScanner {
  private lastReport: WorkspaceScanReport | null = null;

  public getLastReport(): WorkspaceScanReport | null {
    return this.lastReport;
  }

  public async scan(): Promise<WorkspaceScanReport> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    const now = new Date().toISOString();

    if (!folder) {
      const report: WorkspaceScanReport = {
        workspaceName: null,
        workspacePath: null,
        autoxaiExists: false,
        createdItems: [],
        memoryExists: false,
        activeTaskExists: false,
        skillCount: 0,
        githubConfigExists: false,
        github: null,
        gitignoreUpdated: false,
        scannedAt: now,
      };
      this.lastReport = report;
      return report;
    }

    const config = vscode.workspace.getConfiguration('autoxai');
    const autoCreate = config.get<boolean>('autoCreateWorkspaceFolder', true);
    const gitignoreMemory = config.get<boolean>('gitignoreMemory', true);
    const workspaceName = folder.name;
    const workspacePath = folder.uri.fsPath;
    const paths = getAutoxaiPaths(workspacePath);
    const createdItems: string[] = [];

    let autoxaiExists = await exists(paths.rootDir);
    if (!autoxaiExists && autoCreate) {
      await mkdir(paths.rootDir, { recursive: true });
      createdItems.push('.autoxai/');
      autoxaiExists = true;
    }

    let memoryDirExists = await exists(paths.memoryDir);
    if (!memoryDirExists && autoCreate) {
      await mkdir(paths.memoryDir, { recursive: true });
      createdItems.push('.autoxai/memory/');
      memoryDirExists = true;
    }

    let memoryExists = await exists(paths.memoryFile);
    if (!memoryExists && autoCreate && memoryDirExists) {
      await writeFile(paths.memoryFile, buildStarterMemoryMd(workspaceName), 'utf8');
      createdItems.push('.autoxai/memory/memory.md');
      memoryExists = true;
    }

    let activeTaskExists = await exists(paths.activeTaskFile);
    if (!activeTaskExists && autoCreate && memoryDirExists) {
      await writeFile(paths.activeTaskFile, buildStarterActiveTaskMd(workspaceName), 'utf8');
      createdItems.push('.autoxai/memory/active-task.md');
      activeTaskExists = true;
    }

    let skillsDirExists = await exists(paths.skillsDir);
    if (!skillsDirExists && autoCreate) {
      await mkdir(paths.skillsDir, { recursive: true });
      createdItems.push('.autoxai/skills/');
      skillsDirExists = true;
    }

    let githubConfigExists = await exists(paths.githubFile);
    if (!githubConfigExists && autoCreate && autoxaiExists) {
      const detected = await detectLocalGitMetadata(workspacePath);
      await writeFile(paths.githubFile, `${JSON.stringify(detected, null, 2)}\n`, 'utf8');
      createdItems.push('.autoxai/github.json');
      githubConfigExists = true;
    }

    let gitignoreUpdated = false;
    if (gitignoreMemory && memoryDirExists) {
      try {
        gitignoreUpdated = await ensureGitignoreMemory(paths.gitignoreFile);
        if (gitignoreUpdated) {
          createdItems.push('.gitignore (.autoxai/memory/)');
        }
      } catch {
        gitignoreUpdated = false;
      }
    }

    const skillCount = skillsDirExists ? await countSkillsInDir(paths.skillsDir) : 0;
    const github = githubConfigExists ? await readGitHubMetadata(paths.githubFile) : null;

    const report: WorkspaceScanReport = {
      workspaceName,
      workspacePath,
      autoxaiExists,
      createdItems,
      memoryExists,
      activeTaskExists,
      skillCount,
      githubConfigExists,
      github,
      gitignoreUpdated,
      scannedAt: now,
    };

    this.lastReport = report;
    return report;
  }
}
