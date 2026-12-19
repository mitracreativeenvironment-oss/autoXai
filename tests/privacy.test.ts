import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitizeMemoryText, truncateForPrompt } from '../src/memory/privacy';

test('sanitizeMemoryText redacts common API keys and tokens', () => {
  const raw = [
    'OPENAI_KEY=sk-1234567890abcdefghijklmnop',
    'XAI=xai-1234567890abcdef',
    'ANT=sk-ant-1234567890abcdef',
    'OR=sk-or-1234567890abcdef',
    'GOOGLE=AIzaSyA1234567890123456789012345',
    'GH=ghp_123456789012345678901234567890',
    'PASSPHRASE=supersecretpassword',
  ].join('\n');

  const cleaned = sanitizeMemoryText(raw);
  assert.doesNotMatch(cleaned, /sk-1234567890/);
  assert.doesNotMatch(cleaned, /xai-1234567890/);
  assert.doesNotMatch(cleaned, /sk-ant-1234567890/);
  assert.doesNotMatch(cleaned, /sk-or-1234567890/);
  assert.doesNotMatch(cleaned, /AIzaSyA1234567890/);
  assert.doesNotMatch(cleaned, /ghp_1234567890/);
  assert.doesNotMatch(cleaned, /supersecretpassword/);
});

test('sanitizeMemoryText redacts PEM private key blocks', () => {
  const raw =
    'header\n-----BEGIN OPENSSH PRIVATE KEY-----\nSECRETBYTES\n-----END OPENSSH PRIVATE KEY-----\nfooter';
  const cleaned = sanitizeMemoryText(raw);
  assert.ok(cleaned.includes('[REDACTED_PRIVATE_KEY]'));
  assert.ok(!cleaned.includes('SECRETBYTES'));
});

test('truncateForPrompt truncates long text cleanly', () => {
  const longText = 'a'.repeat(120);
  const result = truncateForPrompt(longText, 50);
  assert.ok(result.startsWith('a'.repeat(50)));
  assert.ok(result.includes('dipotong'));
});
