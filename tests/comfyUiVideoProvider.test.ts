import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { ComfyUiVideoProvider } from '../src/media/comfyUiVideoProvider';

function jsonResponse(value: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => value,
    text: async () => JSON.stringify(value),
  } as unknown as Response;
}

describe('ComfyUI video provider', () => {
  it('substitutes video placeholders and downloads the final MP4', async () => {
    const mp4 = new Uint8Array([0, 0x00, 0x00, 0x01, 0x49, 0x44, 0x33]);
    const calls: Array<{ url: string; body?: string }> = [];
    const originalFetch = global.fetch;

    global.fetch = (async (input, init) => {
      const url = String(input);
      if (url.endsWith('/system_stats')) {
        calls.push({ url });
        return jsonResponse({ system: { os: 'test' } });
      }
      if (url.includes('/prompt')) {
        calls.push({ url, body: String(init?.body ?? '') });
        return jsonResponse({ prompt_id: 'job-video-1' });
      }
      if (url.includes('/history/')) {
        calls.push({ url });
        return jsonResponse({
          'job-video-1': {
            outputs: {
              '9': {
                videos: [
                  {
                    filename: 'autoxai_00001_.mp4',
                    subfolder: '',
                    type: 'output',
                  },
                ],
              },
            },
          },
        });
      }
      if (url.includes('/view')) {
        calls.push({ url });
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () => mp4.buffer,
        } as unknown as Response;
      }
      throw new Error(`Unexpected request: ${url}`);
    }) as unknown as typeof fetch;

    try {
      const provider = new ComfyUiVideoProvider({
        baseUrl: 'http://127.0.0.1:8188',
        workflow: {
          '1': {
            class_type: 'KSampler',
            inputs: {
              text: '{{prompt}}',
              negative: '{{negative_prompt}}',
              seed: '{{seed}}',
              width: '{{width}}',
              height: '{{height}}',
              duration: '{{duration}}',
              fps: '{{fps}}',
            },
          },
        },
      });

      const artifact = await provider.generate(
        {
          jobRelativeDir: 'autoXai-outputs/2026-12-21/test-video',
          jobUri: vscode.Uri.file('/workspace/autoXai-outputs/test-video'),
          manifestUri: vscode.Uri.file(
            '/workspace/autoXai-outputs/test-video/manifest.json',
          ),
          kind: 'video',
          prompt: 'iklan 5 detik untuk produk lokal',
        },
        {
          width: 720,
          height: 480,
          durationSeconds: 5,
          fps: 24,
          seed: 42,
          timeoutMs: 30000,
          negativePrompt: 'blurry, watermark',
        },
      );

      assert.equal(artifact.fileName, 'final.mp4');
      assert.equal(artifact.mimeType, 'video/mp4');
      assert.deepStrictEqual(Array.from(artifact.bytes), Array.from(mp4));

      const promptCall = calls.find((call) => call.url.includes('/prompt'));
      assert.ok(promptCall);
      const body = JSON.parse(promptCall.body ?? '{}');
      assert.equal(
        body.prompt['1'].inputs.text,
        'iklan 5 detik untuk produk lokal',
      );
      assert.equal(body.prompt['1'].inputs.negative, 'blurry, watermark');
      assert.equal(body.prompt['1'].inputs.seed, '42');
      assert.equal(body.prompt['1'].inputs.width, '720');
      assert.equal(body.prompt['1'].inputs.height, '480');
      assert.equal(body.prompt['1'].inputs.duration, '5');
      assert.equal(body.prompt['1'].inputs.fps, '24');
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('reports not ready when ComfyUI is unreachable', async () => {
    const provider = new ComfyUiVideoProvider({
      baseUrl: 'http://127.0.0.1:8188',
      workflow: {},
    });
    const originalFetch = global.fetch;
    global.fetch = (async () => {
      throw new Error('connection refused');
    }) as unknown as typeof fetch;

    try {
      assert.equal(await provider.isReady(), false);
    } finally {
      global.fetch = originalFetch;
    }
  });
});