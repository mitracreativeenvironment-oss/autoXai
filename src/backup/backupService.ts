import { chmod, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { ApiConfigManager } from '../config/apiConfigManager';
import type { GitHubDeployKeyManager } from '../github/deployKeyManager';
import type { TaskMemoryStore } from '../memory/taskMemoryStore';
import type { WorkspaceScanner } from '../scanner/workspaceScanner';
import type { GitHubConnectionProfile } from '../shared/github';
import type { ProviderProfile } from '../shared/providers';
import type { SkillScope } from '../shared/workspace';
import type { SkillManager } from '../skills/skillManager';
import { decryptBackupPayload, encryptBackupPayload } from './crypto';

export interface BackupPayloadV1 {
  format: 'autoxai-backup';
  version: 1;
  appVersion: string;
  createdAt: string;
  activeProviderId: string | null;
  providers: Array<{
    profile: ProviderProfile;
    apiKey?: string;
  }>;
  memory: {
    workspaceName: string | null;
    paused: boolean;
    memoryContent: string;
    activeTaskContent: string;
    pinnedNotes: string[];
  };
  skills: Array<{
    scope: SkillScope;
    name: string;
    description: string;
    tags: string[];
    body: string;
  }>;
  github: Array<{
    profile: GitHubConnectionProfile;
    passphrase?: string;
    privateKeyFileName: string;
    privateKeyContent?: string;
    publicKeyContent?: string;
  }>;
}

export interface BackupSummary {
  providersCount: number;
  apiKeysCount: number;
  skillsCount: number;
  githubCount: number;
  sshKeysCount: number;
  memoryIncluded: boolean;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

export interface BackupServiceDeps {
  appVersion: string;
  configManager: ApiConfigManager;
  memoryStore: TaskMemoryStore;
  skillManager: SkillManager;
  githubManager: GitHubDeployKeyManager;
  workspaceScanner: WorkspaceScanner;
}

export class BackupService {
  constructor(private readonly deps: BackupServiceDeps) {}

  public async exportToFile(targetPath: string, passphrase: string): Promise<BackupSummary> {
    const providerProfiles = this.deps.configManager.list();
    const providers: BackupPayloadV1['providers'] = [];
    let apiKeysCount = 0;
    for (const profile of providerProfiles) {
      const apiKey = await this.deps.configManager.getApiKey(profile.id);
      if (apiKey) {
        apiKeysCount += 1;
      }
      providers.push({ profile, apiKey });
    }

    const memSnapshot = await this.deps.memoryStore.readSnapshot(
      this.deps.workspaceScanner.getLastReport(),
    );

    const skillDefs = await this.deps.skillManager.listSkills();
    const skills: BackupPayloadV1['skills'] = skillDefs.map((s) => ({
      scope: s.scope,
      name: s.name,
      description: s.description,
      tags: s.tags,
      body: s.body,
    }));

    const ghProfiles = this.deps.githubManager.list();
    const github: BackupPayloadV1['github'] = [];
    let sshKeysCount = 0;
    for (const profile of ghProfiles) {
      const passphraseVal = await this.deps.githubManager.getPassphrase(profile.id);
      const privateKeyContent = await readFile(profile.privateKeyPath, 'utf8').catch(
        () => undefined,
      );
      const publicKeyContent = await readFile(profile.publicKeyPath, 'utf8').catch(
        () => undefined,
      );
      if (privateKeyContent) {
        sshKeysCount += 1;
      }
      github.push({
        profile,
        passphrase: passphraseVal,
        privateKeyFileName: basename(profile.privateKeyPath),
        privateKeyContent,
        publicKeyContent,
      });
    }

    const payload: BackupPayloadV1 = {
      format: 'autoxai-backup',
      version: 1,
      appVersion: this.deps.appVersion,
      createdAt: new Date().toISOString(),
      activeProviderId: this.deps.configManager.getActiveProviderId(),
      providers,
      memory: {
        workspaceName: memSnapshot.workspaceName,
        paused: memSnapshot.paused,
        memoryContent: memSnapshot.memoryContent,
        activeTaskContent: memSnapshot.activeTaskContent,
        pinnedNotes: memSnapshot.pinnedNotes,
      },
      skills,
      github,
    };

    const encrypted = encryptBackupPayload(payload, passphrase);
    await writeFile(targetPath, encrypted);
    if (process.platform !== 'win32') {
      await chmod(targetPath, 0o600).catch(() => undefined);
    }

    return {
      providersCount: providers.length,
      apiKeysCount,
      skillsCount: skills.length,
      githubCount: github.length,
      sshKeysCount,
      memoryIncluded: Boolean(
        memSnapshot.memoryContent.trim() ||
          memSnapshot.activeTaskContent.trim() ||
          memSnapshot.pinnedNotes.length > 0,
      ),
    };
  }

  public async restoreFromFile(sourcePath: string, passphrase: string): Promise<BackupSummary> {
    const fileBytes = await readFile(sourcePath);
    const payload = decryptBackupPayload<BackupPayloadV1>(fileBytes, passphrase);

    if (payload.format !== 'autoxai-backup' || payload.version !== 1) {
      throw new Error('Struktur backup autoXai tidak dikenali.');
    }

    let apiKeysCount = 0;
    for (const item of payload.providers ?? []) {
      await this.deps.configManager.restoreProvider(item.profile, item.apiKey);
      if (item.apiKey) {
        apiKeysCount += 1;
      }
    }

    if (payload.activeProviderId) {
      await this.deps.configManager.setActive(payload.activeProviderId).catch(() => undefined);
    }

    if (payload.memory) {
      await this.deps.memoryStore.saveContents(
        payload.memory.memoryContent ?? '',
        payload.memory.activeTaskContent ?? '',
      );
      await this.deps.memoryStore.setPaused(Boolean(payload.memory.paused));
      const existingPins = new Set(this.deps.memoryStore.getPinnedNotes());
      for (const note of payload.memory.pinnedNotes ?? []) {
        if (!existingPins.has(note)) {
          await this.deps.memoryStore.addPinnedNote(note);
        }
      }
    }

    let skillsCount = 0;
    for (const skill of payload.skills ?? []) {
      try {
        await this.deps.skillManager.saveSkill({
          scope: skill.scope,
          name: skill.name,
          description: skill.description,
          tags: skill.tags,
          body: skill.body,
        });
        skillsCount += 1;
      } catch {
        // Fallback to global scope when restoring workspace skills without open folder
        if (skill.scope === 'workspace') {
          await this.deps.skillManager.saveSkill({
            scope: 'global',
            name: skill.name,
            description: skill.description,
            tags: skill.tags,
            body: skill.body,
          });
          skillsCount += 1;
        }
      }
    }

    let sshKeysCount = 0;
    const sshDir = this.deps.githubManager.sshDir;
    await mkdir(sshDir, { recursive: true });

    for (const entry of payload.github ?? []) {
      let privateKeyPath = entry.profile.privateKeyPath;
      let publicKeyPath = entry.profile.publicKeyPath;

      if (entry.privateKeyContent) {
        const safeName = basename(entry.privateKeyFileName || `autoxai_${entry.profile.id}_ed25519`);
        let targetPrivate = join(sshDir, safeName);

        if (await fileExists(targetPrivate)) {
          const existingContent = await readFile(targetPrivate, 'utf8').catch(() => '');
          if (existingContent.trim() !== entry.privateKeyContent.trim()) {
            const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
            targetPrivate = join(sshDir, `autoxai_restored_${stamp}_${safeName}`);
          }
        }

        const targetPublic = `${targetPrivate}.pub`;
        await writeFile(targetPrivate, entry.privateKeyContent, 'utf8');
        if (process.platform !== 'win32') {
          await chmod(targetPrivate, 0o600).catch(() => undefined);
        }
        if (entry.publicKeyContent) {
          await writeFile(targetPublic, entry.publicKeyContent, 'utf8');
        }
        privateKeyPath = targetPrivate;
        publicKeyPath = targetPublic;
        sshKeysCount += 1;
      }

      await this.deps.githubManager.restoreConnection(
        {
          ...entry.profile,
          privateKeyPath,
          publicKeyPath,
        },
        entry.passphrase,
      );
    }

    return {
      providersCount: payload.providers?.length ?? 0,
      apiKeysCount,
      skillsCount,
      githubCount: payload.github?.length ?? 0,
      sshKeysCount,
      memoryIncluded: Boolean(payload.memory),
    };
  }
}
