import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { MediaOutputService } from '../src/chat/mediaOutputService';
import { MediaGenerationService } from '../src/media/mediaGenerationService';
import type {
  MediaArtifact,
  MediaGenerateOptions,
  MediaJobContext,
  MediaProvider,
} from '../src/media/mediaTypes';
import type { MediaKind } from '../src/chat/mediaRequest';

class FakeImageProvider implements MediaProvider {
  public readonly id = 'fake-image';
  public readonly capabilities: MediaKind[] = ['image'];

  public constructor(
    private readonly ready = true,
    private readonly fail = false,
  ) {}

  public async isReady(): Promise<boolean> {
    return this.ready;
  }

  public async generate(
    job: MediaJobContext,
    options: MediaGenerateOptions,
  ): Promise<MediaArtifact> {
    if (this.fail) {
      throw new Error('Gagal simulasi.');
    }
    return {
      fileName: 'final.png',
      mimeType: 'image/png',
      bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    };
  }
}

class FakeVideoProvider implements MediaProvider {
  public readonly id = 'fake-video';
  public readonly capabilities: MediaKind[] = ['video'];

  public async isReady(): Promise<boolean> {
    return true;
  }

  public async generate(
    job: MediaJobContext,
    _options: MediaGenerateOptions,
  ): Promise<MediaArtifact> {
    return {
      fileName: 'final.mp4',
      mimeType: 'video/mp4',
      bytes: Buffer.from(`fake-video:${job.prompt}`),
    };
  }
}

class FakeAudioProvider implements MediaProvider {
  public readonly id = 'fake-audio';
  public readonly capabilities: MediaKind[] = ['audio'];

  public async isReady(): Promise<boolean> {
    return true;
  }

  public async generate(
    job: MediaJobContext,
    _options: MediaGenerateOptions,
  ): Promise<MediaArtifact> {
    return {
      fileName: 'final.mp3',
      mimeType: 'audio/mpeg',
      bytes: Buffer.from(`fake-audio:${job.prompt}`),
    };
  }
}

function workspaceUri(parts: string[]): vscode.Uri {
  return vscode.Uri.joinPath(vscode.Uri.file('/workspace'), ...parts);
}

describe('media generation service', () => {
  it('blocks and records a job when no provider exists', async () => {
    const service = new MediaGenerationService(
      new MediaOutputService(),
      [],
    );
    const result = await service.generate({
      kind: 'image',
      prompt: 'gambar latar kantor',
    });

    assert.equal(result.generated, false);
    assert.equal(result.status, 'blocked_no_backend');
    assert.match(result.jobRelativeDir, /image-/);

    const manifest = JSON.parse(
      Buffer.from(
        await vscode.workspace.fs.readFile(
          workspaceUri(result.jobRelativeDir.split('/').concat(['manifest.json'])),
        ),
      ).toString('utf8'),
    );
    assert.equal(manifest.status, 'blocked_no_backend');
    assert.equal(manifest.expectedOutputs[0].path, 'final.png');
  });

  it('writes the final image and marks the manifest succeeded', async () => {
    const service = new MediaGenerationService(
      new MediaOutputService(),
      [new FakeImageProvider()],
    );
    const result = await service.generate({
      kind: 'image',
      prompt: 'gambar latar kantor',
    });

    assert.equal(result.generated, true);
    assert.equal(result.status, 'succeeded');
    assert.equal(result.providerId, 'fake-image');
    assert.match(result.outputPath ?? '', /\/final\.png$/);

    const manifest = JSON.parse(
      Buffer.from(
        await vscode.workspace.fs.readFile(
          workspaceUri(result.jobRelativeDir.split('/').concat(['manifest.json'])),
        ),
      ).toString('utf8'),
    );
    assert.equal(manifest.status, 'succeeded');
    assert.equal(manifest.provider, 'fake-image');
    assert.equal(manifest.outputs?.[0]?.path, 'final.png');
    assert.equal(manifest.outputs?.[0]?.bytes, 4);

    const finalBytes = await vscode.workspace.fs.readFile(
      workspaceUri(result.jobRelativeDir.split('/').concat(['final.png'])),
    );
    assert.equal(finalBytes.length, 4);
  });

  it('writes the final video and marks the manifest succeeded', async () => {
    const service = new MediaGenerationService(
      new MediaOutputService(),
      [new FakeVideoProvider()],
    );
    const result = await service.generate({
      kind: 'video',
      prompt: 'iklan 5 detik untuk produk lokal',
    });

    assert.equal(result.generated, true);
    assert.equal(result.status, 'succeeded');
    assert.equal(result.providerId, 'fake-video');
    assert.match(result.outputPath ?? '', /\/final\.mp4$/);

    const manifest = JSON.parse(
      Buffer.from(
        await vscode.workspace.fs.readFile(
          workspaceUri(result.jobRelativeDir.split('/').concat(['manifest.json'])),
        ),
      ).toString('utf8'),
    );
    assert.equal(manifest.status, 'succeeded');
    assert.equal(manifest.provider, 'fake-video');
    assert.equal(manifest.outputs?.[0]?.path, 'final.mp4');
    assert.equal(manifest.outputs?.[0]?.bytes, Buffer.byteLength(`fake-video:iklan 5 detik untuk produk lokal`));

    const finalBytes = await vscode.workspace.fs.readFile(
      workspaceUri(result.jobRelativeDir.split('/').concat(['final.mp4'])),
    );
    assert.equal(finalBytes.length, Buffer.byteLength(`fake-video:iklan 5 detik untuk produk lokal`));
  });

  it('writes the final audio and marks the manifest succeeded', async () => {
    const service = new MediaGenerationService(
      new MediaOutputService(),
      [new FakeAudioProvider()],
    );
    const result = await service.generate({
      kind: 'audio',
      prompt: 'tema lagu pengantar IKN 30 detik',
    });

    assert.equal(result.generated, true);
    assert.equal(result.status, 'succeeded');
    assert.equal(result.providerId, 'fake-audio');
    assert.match(result.outputPath ?? '', /\/final\.mp3$/);

    const manifest = JSON.parse(
      Buffer.from(
        await vscode.workspace.fs.readFile(
          workspaceUri(result.jobRelativeDir.split('/').concat(['manifest.json'])),
        ),
      ).toString('utf8'),
    );
    assert.equal(manifest.status, 'succeeded');
    assert.equal(manifest.provider, 'fake-audio');
    assert.equal(manifest.outputs?.[0]?.path, 'final.mp3');
    assert.equal(
      manifest.outputs?.[0]?.bytes,
      Buffer.byteLength('fake-audio:tema lagu pengantar IKN 30 detik'),
    );

    const finalBytes = await vscode.workspace.fs.readFile(
      workspaceUri(result.jobRelativeDir.split('/').concat(['final.mp3'])),
    );
    assert.equal(finalBytes.length, Buffer.byteLength('fake-audio:tema lagu pengantar IKN 30 detik'));
  });

  it('fails without writing a final file when the provider is unavailable', async () => {
    const service = new MediaGenerationService(
      new MediaOutputService(),
      [new FakeImageProvider(false)],
    );
    const result = await service.generate({
      kind: 'image',
      prompt: 'gambar latar kantor',
    });

    assert.equal(result.generated, false);
    assert.equal(result.status, 'failed');
    assert.match(result.message, /belum tersedia/i);

    const manifest = JSON.parse(
      Buffer.from(
        await vscode.workspace.fs.readFile(
          workspaceUri(result.jobRelativeDir.split('/').concat(['manifest.json'])),
        ),
      ).toString('utf8'),
    );
    assert.equal(manifest.status, 'failed');
    assert.equal(manifest.error, result.message);
  });

  it('fails without a final file when generation throws', async () => {
    const service = new MediaGenerationService(
      new MediaOutputService(),
      [new FakeImageProvider(true, true)],
    );
    const result = await service.generate({
      kind: 'image',
      prompt: 'gambar latar kantor',
    });

    assert.equal(result.generated, false);
    assert.equal(result.status, 'failed');
    assert.match(result.message, /Gagal simulasi/i);
  });
});