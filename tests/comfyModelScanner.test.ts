import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyModel,
  findSuitableModels,
  scanComfyModels,
} from '../src/media/comfyModelScanner';

function mockFetch(routes: Record<string, unknown>): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    );
    for (const [suffix, value] of Object.entries(routes)) {
      if (url.endsWith(suffix)) {
        return new Response(JSON.stringify(value), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
}

const routes: Record<string, unknown> = {
  '/system_stats': { devices: [{ name: 'RTX 4050', vram_total: 6300000000 }] },
  '/models/checkpoints': ['sd_xl_base_1.0.safetensors'],
  '/models/diffusion_models': ['wan2.1_t2v_1.3B_fp8.safetensors'],
  '/models/vae': ['vae_ftmae.safetensors'],
};

describe('scan ComfyUI model', () => {
  it('reads device info and model lists from ComfyUI endpoints', async () => {
    const scan = await scanComfyModels('http://127.0.0.1:8188', {
      fetchImpl: mockFetch(routes),
      timeoutMs: 1000,
    });

    assert.equal(scan.ok, true);
    assert.equal(scan.reachable, true);
    assert.equal(scan.gpuName, 'RTX 4050');
    assert.ok(scan.vramGb !== undefined && scan.vramGb > 5 && scan.vramGb < 6.5);
    assert.equal(scan.models.length, 3);
  });

  it('classifies image and video purposes and file formats', async () => {
    const scan = await scanComfyModels('http://127.0.0.1:8188', {
      fetchImpl: mockFetch(routes),
      timeoutMs: 1000,
    });

    const checkpoint = scan.models.find(
      (model) => model.name === 'sd_xl_base_1.0.safetensors',
    );
    assert.equal(checkpoint?.category, 'checkpoint');
    assert.equal(checkpoint?.format, 'safetensors');
    assert.deepEqual(checkpoint?.purposes, ['image']);

    const video = scan.models.find(
      (model) => model.name === 'wan2.1_t2v_1.3B_fp8.safetensors',
    );
    assert.equal(video?.category, 'diffusion');
    assert.deepEqual(video?.purposes, ['video']);
  });

  it('finds a suitable video model only when a workflow is configured', async () => {
    const scan = await scanComfyModels('http://127.0.0.1:8188', {
      fetchImpl: mockFetch(routes),
      timeoutMs: 1000,
    });

    assert.equal(
      findSuitableModels(scan, 'video', { workflowConfigured: false }).length,
      0,
    );
    assert.equal(
      findSuitableModels(scan, 'video', { workflowConfigured: true }).length,
      1,
    );
  });

  it('matches the configured image checkpoint and rejects a missing one', async () => {
    const scan = await scanComfyModels('http://127.0.0.1:8188', {
      fetchImpl: mockFetch(routes),
      timeoutMs: 1000,
    });

    assert.equal(
      findSuitableModels(scan, 'image', {
        configuredCheckpoint: 'sd_xl_base_1.0.safetensors',
      }).length,
      1,
    );
    assert.equal(
      findSuitableModels(scan, 'image', {
        configuredCheckpoint: 'missing.safetensors',
      }).length,
      0,
    );
  });

  it('reports unreachable servers without throwing', async () => {
    const scan = await scanComfyModels('http://127.0.0.1:8188', {
      fetchImpl: (async () => {
        throw new Error('ECONNREFUSED');
      }) as typeof fetch,
      timeoutMs: 1000,
    });

    assert.equal(scan.ok, false);
    assert.equal(scan.reachable, false);
    assert.ok(scan.error);
  });

  it('classifies formats and unknown purposes explicitly', () => {
    assert.equal(classifyModel('model.gguf', 'checkpoint').format, 'gguf');
    assert.equal(classifyModel('model.ckpt', 'checkpoint').format, 'ckpt');
    assert.equal(classifyModel('model.bin', 'vae').purposes.length, 0);
  });
});