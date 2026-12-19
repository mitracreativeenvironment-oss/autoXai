import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyHttpError, extractErrorMessage, parseRetryAfterMs } from '../src/providers/errors';

test('classifyHttpError distinguishes auth, quota, rate limit, server, and bad request', () => {
  const auth = classifyHttpError(401, JSON.stringify({ error: { message: 'Invalid key' } }));
  assert.equal(auth.kind, 'auth');
  assert.equal(auth.retryable, true);
  assert.ok(auth.cooldownMs > 0);

  const quota = classifyHttpError(429, JSON.stringify({ error: { message: 'insufficient_quota' } }));
  assert.equal(quota.kind, 'quota');
  assert.equal(quota.retryable, true);

  const rate = classifyHttpError(429, 'Too many requests', '15');
  assert.equal(rate.kind, 'rate_limit');
  assert.equal(rate.cooldownMs, 15_000);

  const server = classifyHttpError(503, 'Service Unavailable');
  assert.equal(server.kind, 'server');
  assert.equal(server.retryable, true);

  const badReq = classifyHttpError(400, 'Malformed request');
  assert.equal(badReq.kind, 'bad_request');
  assert.equal(badReq.retryable, false);
});

test('parseRetryAfterMs handles numeric seconds and ignores invalid values', () => {
  assert.equal(parseRetryAfterMs('30'), 30_000);
  assert.equal(parseRetryAfterMs('not-a-date'), undefined);
  assert.equal(parseRetryAfterMs(null), undefined);
});

test('extractErrorMessage reads nested JSON message or plain text', () => {
  assert.equal(extractErrorMessage('{"message":"Boom"}', 'fallback'), 'Boom');
  assert.equal(extractErrorMessage('plain error', 'fallback'), 'plain error');
  assert.equal(extractErrorMessage('', 'fallback'), 'fallback');
});
