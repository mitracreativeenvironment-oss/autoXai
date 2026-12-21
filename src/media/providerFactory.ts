import * as vscode from 'vscode';
import { ComfyUiImageProvider } from './comfyUiImageProvider';
import type { MediaProvider } from './mediaTypes';

export function createMediaProviders(): MediaProvider[] {
  const comfy = vscode.workspace.getConfiguration('autoxai.media.comfyui');
  const enabled = comfy.get<boolean>('enabled', true);
  if (!enabled) {
    return [];
  }

  const baseUrl = comfy.get<string>('baseUrl', 'http://127.0.0.1:8188');
  const checkpoint = comfy.get<string>('checkpoint', '');
  if (!checkpoint.trim()) {
    return [];
  }

  return [new ComfyUiImageProvider({ baseUrl, checkpoint })];
}