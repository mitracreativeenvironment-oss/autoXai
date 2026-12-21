import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { detectMediaRequests } from '../src/chat/mediaRequest';

describe('media request detection', () => {
  it('detects image, video, and audio requests', () => {
    assert.deepEqual(
      detectMediaRequests('buatkan gambar logo kantor'),
      [{ kind: 'image', prompt: 'buatkan gambar logo kantor' }],
    );
    assert.deepEqual(
      detectMediaRequests('buatkan video promosi 30 detik'),
      [{ kind: 'video', prompt: 'buatkan video promosi 30 detik' }],
    );
    assert.deepEqual(
      detectMediaRequests('nyanyi lagu tentang kantor'),
      [{ kind: 'audio', prompt: 'nyanyi lagu tentang kantor' }],
    );
  });

  it('supports explicit commands', () => {
    assert.deepEqual(
      detectMediaRequests('/video iklan produk'),
      [{ kind: 'video', prompt: 'iklan produk' }],
    );
    assert.deepEqual(
      detectMediaRequests('/lagu lirik dangdut'),
      [{ kind: 'audio', prompt: 'lirik dangdut' }],
    );
  });

  it('does not treat analysis of media as generation', () => {
    assert.deepEqual(detectMediaRequests('analisis video ini'), []);
    assert.deepEqual(detectMediaRequests('jelaskan gambar pada screenshot'), []);
  });

  it('returns multiple requests only when both generation nouns appear', () => {
    assert.equal(
      detectMediaRequests('buatkan gambar dan video iklan').length,
      2,
    );
  });
});