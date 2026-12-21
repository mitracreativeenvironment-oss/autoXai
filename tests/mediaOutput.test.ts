import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildMediaManifest, planMediaJob, uniqueJobBaseName } from '../src/chat/mediaOutput';

describe('media output planning', () => {
  it('places image jobs under a relative date folder', () => {
    const plan = planMediaJob({
      kind: 'image',
      prompt: 'gambar logo kantor yang minimalis',
      now: new Date(2026, 11, 21, 9, 5, 3),
      rootName: 'autoXai-outputs',
    });

    assert.equal(plan.rootRelativeDir, 'autoXai-outputs');
    assert.equal(plan.dateRelativeDir, 'autoXai-outputs/2026-12-21');
    assert.equal(plan.extension, '.png');
    assert.ok(plan.baseJobName.startsWith('090503_image-'));
    assert.match(plan.baseJobName, /logo-kantor/);
  });

  it('keeps custom root folders relative and safe', () => {
    const plan = planMediaJob({
      kind: 'video',
      prompt: 'video promosi 30 detik',
      now: new Date(2026, 11, 21, 10, 0, 0),
      rootName: 'Media/Output',
    });

    assert.equal(plan.rootRelativeDir, 'Media/Output');
    assert.equal(plan.dateRelativeDir, 'Media/Output/2026-12-21');
    assert.equal(plan.extension, '.mp4');
  });

  it('sanitizes folder names without changing normal casing', () => {
    const plan = planMediaJob({
      kind: 'audio',
      prompt: 'lagu latihan',
      now: new Date(2026, 11, 21, 11, 0, 0),
      rootName: 'Media/<Lagu> Kantor',
    });

    assert.equal(plan.rootRelativeDir, 'Media/-Lagu- Kantor');
  });

  it('does not let a relative root escape the workspace', () => {
    const plan = planMediaJob({
      kind: 'image',
      prompt: 'gambar',
      now: new Date(2026, 11, 21, 12, 0, 0),
      rootName: '../outside',
    });

    assert.equal(plan.rootRelativeDir, 'outside');
  });

  it('builds a blocked manifest without pretending a file exists', () => {
    const manifest = buildMediaManifest({
      jobRelativeDir: 'autoXai-outputs/2026-12-21/090503_image-logo-kantor',
      kind: 'video',
      prompt: 'video promosi',
      now: new Date('2026-12-21T02:05:03.000Z'),
    });

    assert.equal(manifest.status, 'blocked_no_backend');
    assert.equal(manifest.expectedOutputs[0].path, 'final.mp4');
    assert.equal(manifest.expectedOutputs[0].mimeType, 'video/mp4');
    assert.equal(manifest.jobDir, 'autoXai-outputs/2026-12-21/090503_image-logo-kantor');
    assert.match(manifest.note, /belum ada backend/i);
  });

  it('adds a suffix when a job folder already exists', () => {
    assert.equal(uniqueJobBaseName('090503_image-logo', []), '090503_image-logo');
    assert.equal(
      uniqueJobBaseName('090503_image-logo', ['090503_image-logo']),
      '090503_image-logo-2',
    );
  });
});