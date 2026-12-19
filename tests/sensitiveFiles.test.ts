import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSensitiveFilePath } from '../src/context/fileMentions';

test('isSensitiveFilePath blocks secrets, keys, and system folders', () => {
  assert.equal(isSensitiveFilePath('.env'), true);
  assert.equal(isSensitiveFilePath('.env.local'), true);
  assert.equal(isSensitiveFilePath('config/server.key'), true);
  assert.equal(isSensitiveFilePath('certs/prod.pem'), true);
  assert.equal(isSensitiveFilePath('id_ed25519'), true);
  assert.equal(isSensitiveFilePath('autoxai_ed25519'), true);
  assert.equal(isSensitiveFilePath('.git/config'), true);
  assert.equal(isSensitiveFilePath('.ssh/known_hosts'), true);
  assert.equal(isSensitiveFilePath('node_modules/pkg/index.js'), true);
});

test('isSensitiveFilePath allows normal source and doc files', () => {
  assert.equal(isSensitiveFilePath('src/extension.ts'), false);
  assert.equal(isSensitiveFilePath('README.md'), false);
  assert.equal(isSensitiveFilePath('.autoxai/github.json'), false);
  assert.equal(isSensitiveFilePath('.autoxai/skills/review/SKILL.md'), false);
});
