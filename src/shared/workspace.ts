export interface WorkspaceGitHubMetadata {
  repoUrl: string | null;
  keyLabel: string | null;
  keyPathRef: string | null;
  fingerprint: string | null;
  accessMode: 'read-only' | 'read-write' | null;
  lastTestedAt: string | null;
}

export interface WorkspaceScanReport {
  workspaceName: string | null;
  workspacePath: string | null;
  autoxaiExists: boolean;
  createdItems: string[];
  memoryExists: boolean;
  activeTaskExists: boolean;
  skillCount: number;
  githubConfigExists: boolean;
  github: WorkspaceGitHubMetadata | null;
  gitignoreUpdated: boolean;
  scannedAt: string;
}

export interface TaskMemorySnapshot {
  workspaceName: string | null;
  workspacePath: string | null;
  paused: boolean;
  memoryContent: string;
  activeTaskContent: string;
  pinnedNotes: string[];
  lastUpdatedAt: string | null;
  lastScan: WorkspaceScanReport | null;
  isSummarizing: boolean;
}

export type SkillScope = 'global' | 'workspace';

export interface SkillDefinition {
  id: string;
  slug: string;
  name: string;
  description: string;
  tags: string[];
  body: string;
  scope: SkillScope;
  filePath: string;
  active: boolean;
}

export interface SkillInput {
  id?: string;
  scope: SkillScope;
  name: string;
  description: string;
  tags: string[];
  body: string;
}

export interface SkillsSnapshotPayload {
  skills: SkillDefinition[];
  activeSkillIds: string[];
  suggestedSkillIds: string[];
}
