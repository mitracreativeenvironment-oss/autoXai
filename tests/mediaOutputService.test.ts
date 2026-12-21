import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { MediaOutputService } from '../src/chat/mediaOutputService';

describe('media output service', () => {
  it('creates a date/job folder with manifest and request without a final file', async () => {
    const previous = process.env.AUTO_XAI_OUTPUT_DIR;
    process.env.AUTO_XAI_OUTPUT_DIR = 'Media/Output';
    try {
      const service = new MediaOutputService();
      const job = await service.createBlockedJob({
        kind: 'video',
        prompt: 'video promosi 30 detik',
      });

      assert.match(
        job.jobRelativeDir,
        /^Media\/Output\/\d{4}-\d{2}-\d{2}\/.+-video-/,
      );

      const manifestBytes = await vscode.workspace.fs.readFile(
        vscode.Uri.joinPath(job.jobUri, 'manifest.json'),
      );
      const manifest = JSON.parse(Buffer.from(manifestBytes).toString('utf8'));
      assert.equal(manifest.status, 'blocked_no_backend');
      assert.equal(manifest.expectedOutputs[0].path, 'final.mp4');
      assert.equal(manifest.kind, 'video');

      await assert.rejects(
        vscode.workspace.fs.stat(vscode.Uri.joinPath(job.jobUri, 'final.mp4')),
      );
    } finally {
      if (previous === undefined) {
        delete process.env.AUTO_XAI_OUTPUT_DIR;
      } else {
        process.env.AUTO_XAI_OUTPUT_DIR = previous;
      }
    }
  });

  it('refuses to write outside a trusted workspace', async () => {
    const previous = vscode.workspace.isTrusted;
    vscode.workspace.isTrusted = false;
    try {
      const service = new MediaOutputService();
      await assert.rejects(
        service.createBlockedJob({ kind: 'image', prompt: 'gambar' }),
        /Workspace belum ditrust/i,
      );
    } finally {
      vscode.workspace.isTrusted = previous;
    }
  });
});