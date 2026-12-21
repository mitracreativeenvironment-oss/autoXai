import { posix } from 'node:path';
import type { MediaOutputService } from '../chat/mediaOutputService';
import type {
  MediaGenerateOptions,
  MediaGenerateResult,
  MediaJobContext,
  MediaProgress,
  MediaProvider,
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

    const jobContext: MediaJobContext = {
      jobRelativeDir: job.jobRelativeDir,
      jobUri: job.jobUri,
      manifestUri: job.manifestUri,
      kind: params.kind,
      prompt: params.prompt,
    };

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

    onProgress?.({
      stage: 'preparing',
      message: `Menyiapkan ${mediaLabel(params.kind)} dengan ${provider.id}...`,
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
      onProgress?.({
        stage: 'generating',
        message: `Menghasilkan ${mediaLabel(params.kind)}...`,
      });
      const artifact = await provider.generate(jobContext, mergedOptions, signal);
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