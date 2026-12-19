export type GitHubAccessMode = 'read-only' | 'read-write';

export interface GitHubTestResult {
  ok: boolean;
  message: string;
  testedAt: string;
}

export interface GitHubConnectionProfile {
  id: string;
  label: string;
  repoUrl: string;
  privateKeyPath: string;
  publicKeyPath: string;
  publicKey: string;
  fingerprint: string;
  accessMode: GitHubAccessMode;
  managedByAutoxai: boolean;
  hasPassphrase: boolean;
  lastTest?: GitHubTestResult;
  createdAt: string;
  updatedAt: string;
}

export interface GenerateDeployKeyInput {
  label: string;
  repoUrl: string;
  accessMode: GitHubAccessMode;
  passphrase?: string;
}

export interface ImportDeployKeyInput {
  label: string;
  repoUrl: string;
  privateKeyPath: string;
  accessMode: GitHubAccessMode;
}

export interface UpdateDeployKeyInput {
  id: string;
  label: string;
  repoUrl: string;
  accessMode: GitHubAccessMode;
}

export interface DiscoveredSshKey {
  fileName: string;
  privateKeyPath: string;
  fingerprint: string | null;
  alreadyAdded: boolean;
}

export interface GitHubSnapshotPayload {
  connections: GitHubConnectionProfile[];
  workspaceRepoUrl: string | null;
  workspaceBranch: string | null;
  sshDirPath: string;
}
