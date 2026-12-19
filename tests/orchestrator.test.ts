import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_MAX_WORKERS,
  parseOrchestratorPlan,
  shouldUseMultiAgent,
} from '../src/agents/orchestrator';
import { toRawGitHubUrl, validatePublicHttpsUrl } from '../src/context/urlReader';

test('validatePublicHttpsUrl allows public https and blocks SSRF/local URLs', () => {
  const valid = validatePublicHttpsUrl('https://github.com/mitracreativeenvironment-oss/autoXai');
  assert.equal(valid.hostname, 'github.com');

  assert.throws(() => validatePublicHttpsUrl('http://example.com'), /https/);
  assert.throws(() => validatePublicHttpsUrl('file:///etc/passwd'), /https/);
  assert.throws(() => validatePublicHttpsUrl('https://localhost:3000'), /SSRF/);
  assert.throws(() => validatePublicHttpsUrl('https://127.0.0.1/api'), /SSRF/);
  assert.throws(() => validatePublicHttpsUrl('https://192.168.1.10/admin'), /SSRF/);
  assert.throws(() => validatePublicHttpsUrl('https://10.0.0.5/internal'), /SSRF/);
  assert.throws(() => validatePublicHttpsUrl('https://169.254.169.254/latest/meta-data'), /SSRF/);
});

test('toRawGitHubUrl converts GitHub blob URLs to raw.githubusercontent.com', () => {
  const raw = toRawGitHubUrl(new URL('https://github.com/owner/repo/blob/main/src/index.ts'));
  assert.equal(raw, 'https://raw.githubusercontent.com/owner/repo/main/src/index.ts');

  const unchanged = toRawGitHubUrl(new URL('https://example.com/docs/guide'));
  assert.equal(unchanged, 'https://example.com/docs/guide');
});

test('parseOrchestratorPlan parses fenced JSON, filters invalid roles, and enforces budget guard', () => {
  const raw = [
    '```json',
    JSON.stringify([
      { role: 'invalid_role', title: 'Bad', instruction: 'skip' },
      { role: 'ui_ux', title: 'Cek UI', instruction: 'Periksa spacing', needsVision: true },
      { role: 'frontend', title: 'Perbaiki UI', instruction: 'Ubah CSS' },
      { role: 'security', title: 'Audit', instruction: 'Cek XSS' },
      { role: 'bug_qa', title: 'QA', instruction: 'Cek bug' },
      { role: 'tester', title: 'Tester', instruction: 'Verifikasi akhir' },
    ]),
    '```',
  ].join('\n');

  const plan = parseOrchestratorPlan(raw, true);
  assert.equal(plan.length, DEFAULT_MAX_WORKERS);
  assert.equal(plan[0].role, 'ui_ux');
  assert.equal(plan[0].needsVision, true);
  assert.ok(!plan.some((p) => (p.role as string) === 'invalid_role'));
});

test('parseOrchestratorPlan falls back cleanly when output is not valid JSON', () => {
  const fallbackNoImg = parseOrchestratorPlan('Maaf saya bukan JSON', false);
  assert.equal(fallbackNoImg.length, 3);
  assert.equal(fallbackNoImg[0].role, 'architect');

  const fallbackImg = parseOrchestratorPlan('tidak valid', true);
  assert.equal(fallbackImg[0].role, 'ui_ux');
  assert.equal(fallbackImg[0].needsVision, true);
});

test('shouldUseMultiAgent respects mode, complexity, and single-provider fallback', () => {
  assert.equal(
    shouldUseMultiAgent({
      mode: 'multi-agent',
      prompt: 'buatkan app',
      hasImages: false,
      hasUrlRefs: false,
      enabledProviderCount: 1,
      isTeamCommand: true,
    }),
    false,
  );

  assert.equal(
    shouldUseMultiAgent({
      mode: 'auto',
      prompt: 'halo',
      hasImages: false,
      hasUrlRefs: false,
      enabledProviderCount: 3,
      isTeamCommand: false,
    }),
    false,
  );

  assert.equal(
    shouldUseMultiAgent({
      mode: 'auto',
      prompt: 'buat arsitektur dan audit keamanan end-to-end',
      hasImages: false,
      hasUrlRefs: false,
      enabledProviderCount: 2,
      isTeamCommand: false,
    }),
    true,
  );

  assert.equal(
    shouldUseMultiAgent({
      mode: 'single',
      prompt: 'buat arsitektur full-stack',
      hasImages: false,
      hasUrlRefs: false,
      enabledProviderCount: 3,
      isTeamCommand: false,
    }),
    false,
  );
});
