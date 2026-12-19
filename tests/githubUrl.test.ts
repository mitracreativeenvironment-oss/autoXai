import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getDeployKeysSettingsUrl,
  normalizeGitHubSshUrl,
} from '../src/github/deployKeyManager';

test('normalizeGitHubSshUrl converts SSH, HTTPS, and owner/repo formats', () => {
  assert.equal(
    normalizeGitHubSshUrl('git@github.com:mitracreativeenvironment-oss/autoXai.git'),
    'git@github.com:mitracreativeenvironment-oss/autoXai.git',
  );
  assert.equal(
    normalizeGitHubSshUrl('https://github.com/mitracreativeenvironment-oss/autoXai.git'),
    'git@github.com:mitracreativeenvironment-oss/autoXai.git',
  );
  assert.equal(
    normalizeGitHubSshUrl('https://github.com/mitracreativeenvironment-oss/autoXai'),
    'git@github.com:mitracreativeenvironment-oss/autoXai.git',
  );
  assert.equal(
    normalizeGitHubSshUrl('mitracreativeenvironment-oss/autoXai'),
    'git@github.com:mitracreativeenvironment-oss/autoXai.git',
  );
});

test('normalizeGitHubSshUrl rejects non-GitHub or malformed URLs', () => {
  assert.throws(() => normalizeGitHubSshUrl(''));
  assert.throws(() => normalizeGitHubSshUrl('https://gitlab.com/user/repo.git'));
});

test('getDeployKeysSettingsUrl builds settings/keys URL', () => {
  assert.equal(
    getDeployKeysSettingsUrl('git@github.com:mitracreativeenvironment-oss/autoXai.git'),
    'https://github.com/mitracreativeenvironment-oss/autoXai/settings/keys',
  );
});
