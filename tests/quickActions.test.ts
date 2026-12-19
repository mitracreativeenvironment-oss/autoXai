import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveQuickAction } from '../src/chat/quickActions';

test('resolveQuickAction parses supported slash commands', () => {
  const explain = resolveQuickAction('/explain fokus ke fungsi parse');
  assert.ok(explain);
  assert.equal(explain.action.command, '/explain');
  assert.equal(explain.extraText, 'fokus ke fungsi parse');

  const refactor = resolveQuickAction('/refactor');
  assert.ok(refactor);
  assert.equal(refactor.action.command, '/refactor');
  assert.equal(refactor.extraText, '');

  const fix = resolveQuickAction('/FIX error null');
  assert.ok(fix);
  assert.equal(fix.action.command, '/fix');

  const testCmd = resolveQuickAction('/test');
  assert.ok(testCmd);
  assert.equal(testCmd.action.command, '/test');

  const doc = resolveQuickAction('/doc');
  assert.ok(doc);
  assert.equal(doc.action.command, '/doc');

  const uiReview = resolveQuickAction('/ui-review cek spacing');
  assert.ok(uiReview);
  assert.equal(uiReview.action.command, '/ui-review');
  assert.equal(uiReview.extraText, 'cek spacing');
});

test('resolveQuickAction returns null for regular chat text', () => {
  assert.equal(resolveQuickAction('halo tolong jelaskan kode ini'), null);
  assert.equal(resolveQuickAction('/skill code-review'), null);
});
