import type * as vscode from 'vscode';
import type { MediaKind } from '../chat/mediaRequest';

export interface MediaJobContext {
  jobRelativeDir: string;
  jobUri: vscode.Uri;
  manifestUri: vscode.Uri;
  kind: MediaKind;
  prompt: string;
}

export interface MediaArtifact {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}

export interface MediaGenerateOptions {
  width: number;
  height: number;
  steps: number;
  cfg: number;
  seed: number;
  timeoutMs: number;
  durationSeconds?: number;
  fps?: number;
  sampleRate?: number;
  aspectRatio?: string;
  negativePrompt?: string;
}

export interface MediaStartResult {
  jobRelativeDir: string;
  jobId: string;
  status: 'running' | 'blocked_no_backend';
  message: string;
}

export interface MediaProvider {
  readonly id: string;
  readonly capabilities: MediaKind[];
  isReady(): Promise<boolean>;
  generate(
    job: MediaJobContext,
    options: MediaGenerateOptions,
    signal?: AbortSignal,
  ): Promise<MediaArtifact>;
}

export interface MediaGenerateResult {
  jobRelativeDir: string;
  outputPath?: string;
  mimeType?: string;
  providerId?: string;
  generated: boolean;
  status: 'succeeded' | 'blocked_no_backend' | 'failed';
  message: string;
}

export interface MediaProgress {
  stage: 'preparing' | 'generating' | 'saving' | 'done' | 'failed';
  message: string;
}