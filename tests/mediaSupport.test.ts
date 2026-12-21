import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import {
  installMediaSupportPack,
  MEDIA_SUPPORT_DIR,
} from '../src/media/mediaSupport';

const context = {
  extensionUri: vscode.Uri.file('/extension'),
} as unknown as vscode.ExtensionContext;

function seedSupportSource(): void {
  const files = (vscode as unknown as { __files: Map<string, Buffer> }).__files;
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
});