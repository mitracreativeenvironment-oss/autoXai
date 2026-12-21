import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { ComfyUiImageProvider } from '../src/media/comfyUiImageProvider';

function jsonResponse(value: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => value,
    text: async () => JSON.stringify(value),
  } as unknown as Response;
}

function errorResponse(status: number, body: string): Response {
  return {
    ok: false,
    status,
    text: async () => body,
  } as unknown as Response;
}

describe('ComfyUI image provider', () => {
  it('reports not ready when ComfyUI is unreachable', async () => {
    const provider = new ComfyUiImageProvider({
      baseUrl: 'http://127.0.0.1:8188',
      checkpoint: 'model.safetensors',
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

  it('reports not ready on HTTP error', async () => {
    const provider = new ComfyUiImageProvider({
      baseUrl: 'http://127.0.0.1:8188',
      checkpoint: 'model.safetensors',
    });
    const originalFetch = global.fetch;
    global.fetch = async () => errorResponse(500, 'boom') as unknown as Promise<Response>;

    try {
      assert.equal(await provider.isReady(), false);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('submits a workflow and downloads the final PNG', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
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
        return jsonResponse({ prompt_id: 'job-1' });
      }
      if (url.includes('/history/')) {
        calls.push({ url });
        return jsonResponse({
          'job-1': {
            outputs: {
              '9': {
                images: [
                  {
                    filename: 'autoxai_00001_.png',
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
          arrayBuffer: async () => png.buffer,
        } as unknown as Response;
      }
      throw new Error(`Unexpected request: ${url}`);
    }) as unknown as typeof fetch;

    try {
      const provider = new ComfyUiImageProvider({
        baseUrl: 'http://127.0.0.1:8188',
        checkpoint: 'model.safetensors',
      });
      const artifact = await provider.generate(
        {
          jobRelativeDir: 'autoXai-outputs/2026-12-21/test-image',
          jobUri: vscode.Uri.file('/workspace/autoXai-outputs/test'),
          manifestUri: vscode.Uri.file('/workspace/autoXai-outputs/test/manifest.json'),
          kind: 'image',
          prompt: 'kantor modern',
        },
        {
          width: 512,
          height: 512,
          steps: 20,
          cfg: 7,
          seed: 42,
          timeoutMs: 30000,
        },
      );

      assert.equal(artifact.fileName, 'final.png');
      assert.equal(artifact.mimeType, 'image/png');
      assert.deepStrictEqual(Array.from(artifact.bytes), Array.from(png));

      const promptCall = calls.find((call) => call.url.includes('/prompt'));
      assert.ok(promptCall);
      const body = JSON.parse(promptCall.body ?? '{}');
      assert.equal(body.prompt['1'].inputs.ckpt_name, 'model.safetensors');
      assert.equal(body.prompt['2'].inputs.text, 'kantor modern');
      assert.equal(body.prompt['5'].inputs.seed, 42);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('refuses to run without a checkpoint', async () => {
    const provider = new ComfyUiImageProvider({
      baseUrl: 'http://127.0.0.1:8188',
      checkpoint: '',
    });
    const originalFetch = global.fetch;
    let called = false;
    global.fetch = (async () => {
      called = true;
      return jsonResponse({});
    }) as unknown as typeof fetch;

    try {
      await assert.rejects(
        provider.generate(
          {
            jobRelativeDir: 'autoXai-outputs/2026-12-21/test-image',
            jobUri: vscode.Uri.file('/workspace/autoXai-outputs/test'),
            manifestUri: vscode.Uri.file('/workspace/autoXai-outputs/test/manifest.json'),
            kind: 'image',
            prompt: 'kantor modern',
          },
          {
            width: 512,
            height: 512,
            steps: 20,
            cfg: 7,
            seed: 42,
            timeoutMs: 30000,
          },
        ),
        /Checkpoint ComfyUI belum diisi/i,
      );
      assert.equal(called, false);
    } finally {
      global.fetch = originalFetch;
    }
  });
});