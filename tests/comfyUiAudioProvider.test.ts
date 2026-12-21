import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { ComfyUiAudioProvider } from '../src/media/comfyUiAudioProvider';

function jsonResponse(value: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => value,
    text: async () => JSON.stringify(value),
  } as unknown as Response;
}

describe('ComfyUI audio provider', () => {
  it('substitutes audio placeholders and downloads the final MP3', async () => {
    const mp3 = new Uint8Array([0xff, 0xfb, 0x90, 0x00]);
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
        return jsonResponse({ prompt_id: 'job-audio-1' });
      }
      if (url.includes('/history/')) {
        calls.push({ url });
        return jsonResponse({
          'job-audio-1': {
            outputs: {
              '9': {
                audio: [
                  {
                    filename: 'autoxai_00001_.mp3',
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
          arrayBuffer: async () => mp3.buffer,
        } as unknown as Response;
      }
      throw new Error(`Unexpected request: ${url}`);
    }) as unknown as typeof fetch;

    try {
      const provider = new ComfyUiAudioProvider({
        baseUrl: 'http://127.0.0.1:8188',
        workflow: {
          '1': {
            class_type: 'AudioGeneration',
            inputs: {
              text: '{{prompt}}',
              negative: '{{negative_prompt}}',
              seed: '{{seed}}',
              duration: '{{duration}}',
              sample_rate: '{{sample_rate}}',
              steps: '{{steps}}',
              cfg: '{{cfg}}',
            },
          },
        },
      });

      const artifact = await provider.generate(
        {
          jobRelativeDir: 'autoXai-outputs/2026-12-21/test-audio',
          jobUri: vscode.Uri.file('/workspace/autoXai-outputs/test-audio'),
          manifestUri: vscode.Uri.file(
            '/workspace/autoXai-outputs/test-audio/manifest.json',
          ),
          kind: 'audio',
          prompt: 'tema musik IKN 30 detik',
        },
        {
          durationSeconds: 30,
          sampleRate: 44100,
          steps: 30,
          cfg: 7,
          seed: 42,
          timeoutMs: 30000,
          negativePrompt: 'nagasi, silence',
        },
      );

      assert.equal(artifact.fileName, 'final.mp3');
      assert.equal(artifact.mimeType, 'audio/mpeg');
      assert.deepStrictEqual(Array.from(artifact.bytes), Array.from(mp3));

      const promptCall = calls.find((call) => call.url.includes('/prompt'));
      assert.ok(promptCall);
      const body = JSON.parse(promptCall.body ?? '{}');
      assert.equal(
        body.prompt['1'].inputs.text,
        'tema musik IKN 30 detik',
      );
      assert.equal(body.prompt['1'].inputs.negative, 'nagasi, silence');
      assert.equal(body.prompt['1'].inputs.seed, '42');
      assert.equal(body.prompt['1'].inputs.duration, '30');
      assert.equal(body.prompt['1'].inputs.sample_rate, '44100');
      assert.equal(body.prompt['1'].inputs.steps, '30');
      assert.equal(body.prompt['1'].inputs.cfg, '7');
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('reports not ready when ComfyUI is unreachable', async () => {
    const provider = new ComfyUiAudioProvider({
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
