import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';

export const BACKUP_MAGIC = Buffer.from('AXBK', 'ascii');
export const BACKUP_FORMAT_VERSION = 1;
export const MIN_BACKUP_PASSPHRASE_LENGTH = 8;

const DOMAIN_CONTEXT = Buffer.from('autoXai::EncryptedBackup::v1', 'utf8');
const SALT_LENGTH = 32;
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const HEADER_LENGTH = BACKUP_MAGIC.length + 1 + SALT_LENGTH + IV_LENGTH + AUTH_TAG_LENGTH;

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  const domainSalt = Buffer.concat([DOMAIN_CONTEXT, salt]);
  return scryptSync(passphrase, domainSalt, 32, { N: 16384, r: 8, p: 1 });
}

export function encryptBackupPayload(payload: unknown, passphrase: string): Buffer {
  if (passphrase.length < MIN_BACKUP_PASSPHRASE_LENGTH) {
    throw new Error(
      `Passphrase backup minimal ${MIN_BACKUP_PASSPHRASE_LENGTH} karakter.`,
    );
  }

  const salt = randomBytes(SALT_LENGTH);
  const iv = randomBytes(IV_LENGTH);
  const key = deriveKey(passphrase, salt);

  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.concat([BACKUP_MAGIC, Buffer.from([BACKUP_FORMAT_VERSION])]));

  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([
    BACKUP_MAGIC,
    Buffer.from([BACKUP_FORMAT_VERSION]),
    salt,
    iv,
    authTag,
    ciphertext,
  ]);
}

export function decryptBackupPayload<T>(fileBytes: Buffer, passphrase: string): T {
  if (!passphrase) {
    throw new Error('Passphrase backup tidak boleh kosong.');
  }
  if (fileBytes.length < HEADER_LENGTH) {
    throw new Error('File backup tidak valid atau rusak (ukuran terlalu kecil).');
  }

  const magic = fileBytes.subarray(0, 4);
  if (!magic.equals(BACKUP_MAGIC)) {
    throw new Error('File ini bukan backup terenkripsi autoXai (.axbk).');
  }

  const version = fileBytes[4];
  if (version !== BACKUP_FORMAT_VERSION) {
    throw new Error(`Versi format backup (${version}) tidak didukung oleh versi autoXai ini.`);
  }

  const saltStart = 5;
  const ivStart = saltStart + SALT_LENGTH;
  const tagStart = ivStart + IV_LENGTH;
  const dataStart = tagStart + AUTH_TAG_LENGTH;

  const salt = fileBytes.subarray(saltStart, ivStart);
  const iv = fileBytes.subarray(ivStart, tagStart);
  const authTag = fileBytes.subarray(tagStart, dataStart);
  const ciphertext = fileBytes.subarray(dataStart);

  const key = deriveKey(passphrase, salt);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.concat([BACKUP_MAGIC, Buffer.from([version])]));
  decipher.setAuthTag(authTag);

  let plaintext: Buffer;
  try {
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error('Passphrase salah atau file backup telah diubah/rusak.');
  }

  try {
    return JSON.parse(plaintext.toString('utf8')) as T;
  } catch {
    throw new Error('Isi backup tidak dapat dibaca (JSON tidak valid).');
  }
}
