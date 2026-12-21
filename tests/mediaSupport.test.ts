import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import {
  ensureMediaSupportPack,
  installMediaSupportPack,
  MEDIA_SUPPORT_DIR,
  openMediaSupportFolder,
} from '../src/media/mediaSupport';

const context = {
  extensionUri: vscode.Uri.file('/extension'),
} as unknown as vscode.ExtensionContext;

const files = (vscode as unknown as { __files: Map<string, Buffer> }).__files;
const openedLog = (vscode as unknown as { __opened: Array<{ uri?: { fsPath?: string } }> }).__opened;

function resetSandbox(): void {
  const mock = vscode as unknown as { __dirs: Set<string> };
  files.clear();
  mock.__dirs.clear();
  mock.__dirs.add('/workspace');
  openedLog.length = 0;
}

function destinationUri(relative: string): vscode.Uri {
  return vscode.Uri.joinPath(
    vscode.Uri.file('/workspace'),
    MEDIA_SUPPORT_DIR,
    ...relative.split('/'),
  );
}

async function writeDestination(relative: string, content: string): Promise<void> {
  await vscode.workspace.fs.writeFile(destinationUri(relative), Buffer.from(content));
}

function removeSource(relative: string): void {
  files.delete(`/extension/media/support/${relative}`);
}

function seedSupportSource(): void {
  resetSandbox();
  const put = (relative: string, content: string): void => {
    files.set(`/extension/media/support/${relative}`, Buffer.from(content));
  };

  put('README.md', '# media support test');
  put('setup-media.ps1', '# test script');
  put('workflows/image-basic.json', '{"ok":true}');
  put('workflows/audio-requirements.json', '{"ok":true}');
  put('workflows/video-requirements.json', '{"ok":true}');
}

describe('media support pack', () => {
  it('copies the support files into the first workspace folder', async () => {
    seedSupportSource();

    const result = await installMediaSupportPack(context);

    assert.equal(result.ok, true);
    assert.equal(result.copied.length, 5);
    assert.equal(result.skipped.length, 0);
    assert.ok(result.destination?.endsWith(MEDIA_SUPPORT_DIR));

    const copied = await vscode.workspace.fs.readFile(
      vscode.Uri.joinPath(
        vscode.Uri.file('/workspace'),
        MEDIA_SUPPORT_DIR,
        'README.md',
      ),
    );
    assert.equal(Buffer.from(copied).toString('utf8'), '# media support test');
  });

  it('preserves existing files until a forced refresh', async () => {
    seedSupportSource();

    const first = await installMediaSupportPack(context);
    assert.equal(first.ok, true);

    const second = await installMediaSupportPack(context);
    assert.equal(second.ok, true);
    assert.equal(second.copied.length, 0);
    assert.equal(second.skipped.length, 5);

    const third = await installMediaSupportPack(context, { force: true });
    assert.equal(third.ok, true);
    assert.equal(third.copied.length, 5);
    assert.equal(third.skipped.length, 0);
  });

  it('reports the exact missing files instead of claiming success', async () => {
    seedSupportSource();
    assert.equal((await installMediaSupportPack(context)).ok, true);

    removeSource('workflows/video-requirements.json');
    files.delete(
      '/workspace/.autoxai/media-support/workflows/video-requirements.json',
    );
    const result = await installMediaSupportPack(context);

    assert.equal(result.ok, false);
    assert.deepEqual(result.missing, ['workflows/video-requirements.json']);
    assert.equal(result.copied.length, 0);
    assert.equal(result.skipped.length, 4);
    assert.ok(
      result.error?.includes('/extension/media/support/workflows/video-requirements.json'),
      result.error,
    );
    assert.ok(result.error?.includes(MEDIA_SUPPORT_DIR), result.error);
  });

  it('replaces an empty destination file instead of skipping it', async () => {
    seedSupportSource();
    await writeDestination('README.md', '');

    const result = await installMediaSupportPack(context);

    assert.equal(result.ok, true);
    assert.ok(result.copied.includes('README.md'));
    const content = await vscode.workspace.fs.readFile(destinationUri('README.md'));
    assert.equal(Buffer.from(content).toString('utf8'), '# media support test');
  });

  it('names the missing source when the pack is incomplete in the extension', async () => {
    seedSupportSource();
    removeSource('setup-media.ps1');

    const result = await installMediaSupportPack(context);

    assert.equal(result.ok, false);
    assert.ok(result.error?.includes('/extension/media/support/setup-media.ps1'), result.error);
    assert.ok(result.error?.includes('setup-media.ps1'), result.error);
  });

  it('fills only missing files and keeps existing user edits', async () => {
    seedSupportSource();
    await writeDestination('README.md', 'edit user');

    const result = await ensureMediaSupportPack(context);

    assert.equal(result.ok, true);
    assert.ok(result.copied.includes('setup-media.ps1'));
    assert.ok(!result.copied.includes('README.md'));
    const readme = await vscode.workspace.fs.readFile(destinationUri('README.md'));
    assert.equal(Buffer.from(readme).toString('utf8'), 'edit user');
  });

  it('opens the support README when the pack is complete', async () => {
    seedSupportSource();
    const installed = await installMediaSupportPack(context);
    assert.equal(installed.ok, true);

    const opened = await openMediaSupportFolder();

    assert.equal(opened, true);
    const last = openedLog[openedLog.length - 1];
    assert.ok(last?.uri?.fsPath?.endsWith(`${MEDIA_SUPPORT_DIR}/README.md`));
  });
});