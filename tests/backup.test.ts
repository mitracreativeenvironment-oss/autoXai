import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BACKUP_MAGIC,
  decryptBackupPayload,
  encryptBackupPayload,
} from '../src/backup/crypto';

test('encryptBackupPayload and decryptBackupPayload round-trip cleanly', () => {
  const sample = {
    format: 'autoxai-backup',
    version: 1,
    secretApiKey: 'sk-super-secret-value-1234',
    nested: { sshKey: 'PRIVATE_KEY_DATA' },
  };
  const encrypted = encryptBackupPayload(sample, 'my-strong-pass');
  assert.ok(encrypted.subarray(0, 4).equals(BACKUP_MAGIC));
  assert.ok(!encrypted.toString('utf8').includes('sk-super-secret-value-1234'));

  const decrypted = decryptBackupPayload<typeof sample>(encrypted, 'my-strong-pass');
  assert.deepEqual(decrypted, sample);
});

test('decryptBackupPayload rejects wrong passphrase', () => {
  const encrypted = encryptBackupPayload({ ok: true }, 'correct-pass-123');
  assert.throws(() => decryptBackupPayload(encrypted, 'wrong-pass-456'), /Passphrase salah/);
});

test('decryptBackupPayload rejects tampered bytes and invalid magic header', () => {
  const encrypted = encryptBackupPayload({ ok: true }, 'correct-pass-123');
  const tampered = Buffer.from(encrypted);
  tampered[tampered.length - 1] ^= 0xff;
  assert.throws(() => decryptBackupPayload(tampered, 'correct-pass-123'), /diubah\/rusak/);

  const wrongMagic = Buffer.from(encrypted);
  wrongMagic.write('NOPE', 0, 'ascii');
  assert.throws(() => decryptBackupPayload(wrongMagic, 'correct-pass-123'), /bukan backup/);
});

test('encryptBackupPayload rejects short passphrase', () => {
  assert.throws(() => encryptBackupPayload({ ok: true }, 'short'), /minimal 8 karakter/);
});
