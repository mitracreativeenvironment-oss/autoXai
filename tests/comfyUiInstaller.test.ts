import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  buildInstallerArgs,
  defaultComfyRoot,
  inspectComfyInstall,
  readFailureAt,
} from '../src/media/comfyUiInstaller';

function tmpRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'autoxai-comfy-'));
}

describe('state instalasi ComfyUI', () => {
  it('reports not installed when marker or repo is missing', () => {
    const root = tmpRoot();
    const state = inspectComfyInstall(root);

    assert.equal(state.installed, false);
    assert.equal(state.root, root);
  });

  it('reports installed only when marker ok and ComfyUI/comfy exists', () => {
    const root = tmpRoot();
    fs.mkdirSync(path.join(root, 'ComfyUI', 'comfy'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'install.json'),
      JSON.stringify({ ok: true }),
    );

    assert.equal(inspectComfyInstall(root).installed, true);

    fs.rmSync(path.join(root, 'ComfyUI'), { recursive: true, force: true });
    assert.equal(inspectComfyInstall(root).installed, false);
  });

  it('rejects a marker without ok', () => {
    const root = tmpRoot();
    fs.mkdirSync(path.join(root, 'ComfyUI', 'comfy'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'install.json'),
      JSON.stringify({ ok: false }),
    );

    assert.equal(inspectComfyInstall(root).installed, false);
  });

  it('builds powershell arguments with the install root', () => {
    assert.deepEqual(
      buildInstallerArgs('C:/ext/scripts/install-comfyui.ps1', 'C:/users/x/.autoxai/comfyui'),
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        'C:/ext/scripts/install-comfyui.ps1',
        '-InstallRoot',
        'C:/users/x/.autoxai/comfyui',
      ],
    );
  });

  it('uses USERPROFILE for the default root', () => {
    const previous = process.env.USERPROFILE;
    process.env.USERPROFILE = 'C:/Users/TestUser';

    assert.equal(
      defaultComfyRoot(),
      path.join('C:/Users/TestUser', '.autoxai', 'comfyui'),
    );

    if (previous === undefined) {
      delete process.env.USERPROFILE;
    } else {
      process.env.USERPROFILE = previous;
    }
  });

  it('reads the last failure timestamp from error.json', () => {
    const root = tmpRoot();
    assert.equal(readFailureAt(root), undefined);

    const now = Date.now();
    fs.writeFileSync(
      path.join(root, 'error.json'),
      JSON.stringify({ ok: false, at: new Date(now).toISOString() }),
    );
    assert.equal(readFailureAt(root), now);

    fs.writeFileSync(
      path.join(root, 'error.json'),
      JSON.stringify({ ok: false, at: new Date(now - 86400000).toISOString() }),
    );
    assert.equal(readFailureAt(root), now - 86400000);
  });
});