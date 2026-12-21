import { posix } from 'node:path';
import type { MediaOutputService } from '../chat/mediaOutputService';
import type {
  MediaGenerateOptions,
  MediaGenerateResult,
  MediaJobContext,
  MediaProgress,
  MediaProvider,
  MediaStartResult,
} from './mediaTypes';

const DEFAULT_OPTIONS: MediaGenerateOptions = {
  width: 512,
  height: 512,
  steps: 20,
  cfg: 7,
  seed: -1,
  timeoutMs: 120000,
};

function mediaLabel(kind: string): string {
  if (kind === 'image') {
    return 'gambar';
  }
  if (kind === 'video') {
    return 'video';
  }
  return 'lagu';
}

export class MediaGenerationService {
  private readonly defaultOptions: MediaGenerateOptions;

  public constructor(
    private readonly output: MediaOutputService,
    private readonly providers: MediaProvider[] = [],
    options: Partial<MediaGenerateOptions> = {},
  ) {
    this.defaultOptions = { ...DEFAULT_OPTIONS, ...options };
  }

  public async getBackendStatus(
    kind: MediaJobContext['kind'] = 'video',
  ): Promise<{
    available: boolean;
    providerId: string | null;
    message: string;
  }> {
    const provider = this.providers.find((item) =>
      item.capabilities.includes(kind),
    );
    if (!provider) {
      const label = mediaLabel(kind);
      const setting =
        kind === 'image'
          ? 'autoxai.media.comfyui.checkpoint'
          : kind === 'video'
            ? 'autoXai.media.video.workflowPath'
            : 'autoXai.media.audio.workflowPath';
      return {
        available: false,
        providerId: null,
        message: `Belum ada backend ${label} yang dikonfigurasi. Isi workflow ComfyUI di Settings ${setting}.`,
      };
    }

    try {
      if (await provider.isReady()) {
        return {
          available: true,
          providerId: provider.id,
          message: `Backend ${provider.id} siap.`,
        };
      }
    } catch {
      // Ditulis di bawah sebagai status tidak tersedia.
    }

    return {
      available: false,
      providerId: provider.id,
      message: `Backend ${provider.id} belum tersedia atau tidak merespons. Pastikan ComfyUI berjalan, lalu perbarui status.`,
    };
  }

  public async start(
    params: { kind: MediaJobContext['kind']; prompt: string },
    options: Partial<MediaGenerateOptions> = {},
    signal?: AbortSignal,
    onSettled?: (result: MediaGenerateResult) => void,
  ): Promise<MediaStartResult> {
    const mergedOptions: MediaGenerateOptions = {
      ...this.defaultOptions,
      ...options,
    };
    const label = mediaLabel(params.kind);
    const job = await this.output.createJob({
      kind: params.kind,
      prompt: params.prompt,
    });
    const provider = this.providers.find((item) =>
      item.capabilities.includes(params.kind),
    );

    if (!provider) {
      const message = `Belum ada backend ${label} yang dikonfigurasi. Folder job disimpan, tetapi file final belum dibuat.`;
      await this.output.markBlocked(job, message);
      return {
        jobRelativeDir: job.jobRelativeDir,
        jobId: job.manifest.id,
        status: 'blocked_no_backend',
        message,
      };
    }

    await this.output.markRunning(job, `Menyiapkan ${label}...`);
    void this.runJob(job, provider, mergedOptions, signal)
      .then((result) => {
        onSettled?.(result);
      })
      .catch(async (err) => {
        const message =
          err instanceof Error ? err.message : `Gagal menghasilkan ${label}.`;
        await this.output.markFailed(job, message);
        onSettled?.({
          jobRelativeDir: job.jobRelativeDir,
          generated: false,
          status: 'failed',
          message,
        });
      });

    return {
      jobRelativeDir: job.jobRelativeDir,
      jobId: job.manifest.id,
      status: 'running',
      message: `${label} sedang diproses.`,
    };
  }

  public async generate(params: {
    kind: MediaJobContext['kind'];
    prompt: string;
  }, options: Partial<MediaGenerateOptions> = {}, signal?: AbortSignal, onProgress?: (progress: MediaProgress) => void): Promise<MediaGenerateResult> {
    const mergedOptions: MediaGenerateOptions = {
      ...this.defaultOptions,
      ...options,
    };
    const job = await this.output.createJob({
      kind: params.kind,
      prompt: params.prompt,
    });
    const provider = this.providers.find((item) =>
      item.capabilities.includes(params.kind),
    );

    if (!provider) {
      const message = `Belum ada backend ${mediaLabel(params.kind)} yang dikonfigurasi. Folder job disimpan, tetapi file final belum dibuat.`;
      await this.output.markBlocked(job, message);
      return {
        jobRelativeDir: job.jobRelativeDir,
        generated: false,
        status: 'blocked_no_backend',
        message,
      };
    }

    return this.runJob(job, provider, mergedOptions, signal, onProgress);
  }

  private async runJob(
    job: Awaited<ReturnType<MediaOutputService['createJob']>>,
    provider: MediaProvider,
    options: MediaGenerateOptions,
    signal?: AbortSignal,
    onProgress?: (progress: MediaProgress) => void,
  ): Promise<MediaGenerateResult> {
    const jobContext: MediaJobContext = {
      jobRelativeDir: job.jobRelativeDir,
      jobUri: job.jobUri,
      manifestUri: job.manifestUri,
      kind: job.manifest.kind,
      prompt: job.manifest.prompt,
    };
    const label = mediaLabel(job.manifest.kind);

    onProgress?.({
      stage: 'preparing',
      message: `Menyiapkan ${label} dengan ${provider.id}...`,
    });

    let ready = false;
    try {
      ready = await provider.isReady();
    } catch {
      ready = false;
    }

    if (!ready) {
      const message = `Provider ${provider.id} belum tersedia atau tidak merespons. Pastikan layanan berjalan, lalu coba lagi.`;
      await this.output.markFailed(job, message);
      return {
        jobRelativeDir: job.jobRelativeDir,
        generated: false,
        status: 'failed',
        message,
      };
    }

    try {
      if (signal?.aborted) {
        throw new Error('Permintaan dibatalkan.');
      }
      onProgress?.({
        stage: 'generating',
        message: `Menghasilkan ${label}...`,
      });
      const artifact = await provider.generate(jobContext, options, signal);
      onProgress?.({
        stage: 'saving',
        message: 'Menyimpan file final ke workspace...',
      });
      await this.output.writeArtifact(job, artifact);
      await this.output.markSucceeded(job, artifact, provider.id);
      return {
        jobRelativeDir: job.jobRelativeDir,
        outputPath: posix.join(job.jobRelativeDir, artifact.fileName),
        mimeType: artifact.mimeType,
        providerId: provider.id,
        generated: true,
        status: 'succeeded',
        message: 'Media berhasil dibuat dan disimpan.',
      };
    } catch (err) {
      if (signal?.aborted) {
        await this.output.markCanceled(job, 'Permintaan dibatalkan.');
        return {
          jobRelativeDir: job.jobRelativeDir,
          generated: false,
          status: 'failed',
          message: 'Permintaan dibatalkan.',
        };
      }
      const message =
        err instanceof Error ? err.message : 'Gagal menghasilkan media.';
      await this.output.markFailed(job, message);
      return {
        jobRelativeDir: job.jobRelativeDir,
        generated: false,
        status: 'failed',
        message,
      };
    }
  }
}
