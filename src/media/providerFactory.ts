import * as vscode from 'vscode';
import { ComfyUiImageProvider } from './comfyUiImageProvider';
import { ComfyUiAudioProvider } from './comfyUiAudioProvider';
import { ComfyUiVideoProvider } from './comfyUiVideoProvider';
import type { MediaProvider } from './mediaTypes';

interface WorkflowReadResult {
  workflow: Record<string, unknown> | null;
  error?: string;
}

async function readWorkflow(
  kind: 'video' | 'audio',
  relativePath: string,
): Promise<WorkflowReadResult> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    return {
      workflow: null,
      error: `Belum ada workspace folder untuk membaca workflow ${kind}.`,
    };
  }

  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const segments = normalized.split('/').filter(
    (segment) => segment && segment !== '.',
  );
  if (segments.length === 0 || segments.includes('..')) {
    return {
      workflow: null,
      error: `Path workflow ${kind} harus relatif dan tidak boleh memuat "..".`,
    };
  }

  try {
    const bytes = await vscode.workspace.fs.readFile(
      vscode.Uri.joinPath(folder.uri, ...segments),
    );
    const parsed = JSON.parse(Buffer.from(bytes).toString('utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        workflow: null,
        error: `Workflow ${kind} harus berupa JSON object (bukan array atau primitif).`,
      };
    }
    return { workflow: parsed as Record<string, unknown> };
  } catch (err) {
    return {
      workflow: null,
      error: `Workflow ${kind} tidak dapat dibaca: ${
        err instanceof Error ? err.message : 'kesalahan tidak diketahui'
      }`,
    };
  }
}

export async function createMediaProviders(): Promise<MediaProvider[]> {
  const comfy = vscode.workspace.getConfiguration('autoxai.media.comfyui');
  const enabled = comfy.get<boolean>('enabled', true);
  if (!enabled) {
    return [];
  }

  const baseUrl = comfy.get<string>('baseUrl', 'http://127.0.0.1:8188');
  const checkpoint = comfy.get<string>('checkpoint', '');
  const providers: MediaProvider[] = [];

  if (checkpoint.trim()) {
    providers.push(new ComfyUiImageProvider({ baseUrl, checkpoint }));
  }

  const video = vscode.workspace.getConfiguration('autoxai.media.video');
  const videoEnabled = video.get<boolean>('enabled', true);
  const workflowPath = video.get<string>('workflowPath', '').trim();
  if (videoEnabled && workflowPath) {
    const read = await readWorkflow('video', workflowPath);
    providers.push(
      new ComfyUiVideoProvider({
        baseUrl,
        workflow: read.workflow,
        workflowError: read.error,
      }),
    );
  }

  const audio = vscode.workspace.getConfiguration('autoxai.media.audio');
  const audioEnabled = audio.get<boolean>('enabled', true);
  const audioWorkflowPath = audio.get<string>('workflowPath', '').trim();
  if (audioEnabled && audioWorkflowPath) {
    const read = await readWorkflow('audio', audioWorkflowPath);
    providers.push(
      new ComfyUiAudioProvider({
        baseUrl,
        workflow: read.workflow,
        workflowError: read.error,
      }),
    );
  }

  return providers;
}