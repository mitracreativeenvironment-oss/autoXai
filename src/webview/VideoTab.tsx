import { useEffect, useState } from 'react';
import type {
  VideoBackendStatus,
  VideoGenerateRequest,
  VideoJobPayload,
} from '../shared/protocol';

export interface VideoTabProps {
  jobs: VideoJobPayload[];
  backend: VideoBackendStatus;
  preview: {
    jobId: string;
    src: string;
    fileName: string;
    mimeType: string;
  } | null;
  notice: { level: 'info' | 'success' | 'error'; message: string } | null;
  pendingVideoPrompt: string | null;
  onDismissNotice: () => void;
  onLoadJobs: () => void;
  onGenerate: (input: VideoGenerateRequest) => void;
  onCancel: (jobId: string) => void;
  onOpenJob: (job: VideoJobPayload) => void;
  onOpenFolder: (job: VideoJobPayload) => void;
  onPreview: (job: VideoJobPayload) => void;
  onFromChat: () => void;
  onConsumePendingVideoPrompt: () => void;
}

type PromptMode = 'chat' | 'direct';

const STATUS_LABELS: Record<VideoJobPayload['status'], string> = {
  running: 'Berjalan',
  succeeded: 'Selesai',
  failed: 'Gagal',
  canceled: 'Dibatalkan',
  blocked_no_backend: 'Belum ada backend',
};

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) {
    return '';
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function clampInt(value: number, fallback: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function VideoTab({
  jobs,
  backend,
  preview,
  notice,
  pendingVideoPrompt,
  onDismissNotice,
  onLoadJobs,
  onGenerate,
  onCancel,
  onOpenJob,
  onOpenFolder,
  onPreview,
  onFromChat,
  onConsumePendingVideoPrompt,
}: VideoTabProps) {
  const [mode, setMode] = useState<PromptMode>('direct');
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [durationSeconds, setDurationSeconds] = useState(5);
  const [width, setWidth] = useState(640);
  const [height, setHeight] = useState(360);
  const [fps, setFps] = useState(16);
  const [seed, setSeed] = useState(-1);
  const [advanced, setAdvanced] = useState(false);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [previewJobId, setPreviewJobId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedAt, setSubmittedAt] = useState<number | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const isRunning = jobs.some((job) => job.status === 'running');
  const selected =
    jobs.find((job) => job.id === selectedJobId) ?? jobs[0] ?? null;

  useEffect(() => {
    onLoadJobs();
    const timer = setInterval(() => {
      if (jobs.some((job) => job.status === 'running')) {
        onLoadJobs();
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [isRunning, onLoadJobs]);

  useEffect(() => {
    if (!pendingVideoPrompt) {
      return;
    }
    setPrompt(pendingVideoPrompt);
    setMode('chat');
    setLocalError(null);
    onConsumePendingVideoPrompt();
  }, [pendingVideoPrompt, onConsumePendingVideoPrompt]);

  useEffect(() => {
    if (!selected) {
      setSelectedJobId(null);
      return;
    }
    setSelectedJobId(selected.id);
    if (selected.status === 'succeeded') {
      if (previewJobId !== selected.id) {
        onPreview(selected);
      }
    } else {
      setPreviewJobId(null);
    }
  }, [selected, previewJobId, onPreview]);

  useEffect(() => {
    if (!submitting || submittedAt === null) {
      return;
    }
    const created = jobs.find(
      (job) => new Date(job.createdAt).getTime() >= submittedAt - 1000,
    );
    if (created) {
      setSelectedJobId(created.id);
      setSubmitting(false);
    }
  }, [jobs, submitting, submittedAt]);

  const handleGenerate = () => {
    const trimmed = prompt.trim();
    if (!trimmed) {
      setLocalError('Prompt video masih kosong.');
      return;
    }
    if (!backend.available) {
      setLocalError(backend.message);
      return;
    }

    setLocalError(null);
    setSubmittedAt(Date.now());
    setSubmitting(true);
    onGenerate({
      prompt: trimmed,
      negativePrompt: negativePrompt.trim(),
      width: clampInt(width, 640, 64, 1920),
      height: clampInt(height, 360, 64, 1080),
      durationSeconds: clampInt(durationSeconds, 5, 1, 60),
      fps: clampInt(fps, 16, 1, 60),
      seed: Number.isFinite(seed) ? Math.floor(seed) : -1,
    });
  };

  const handleSelectJob = (job: VideoJobPayload) => {
    setSelectedJobId(job.id);
    if (job.status === 'succeeded') {
      onPreview(job);
    } else {
      setPreviewJobId(null);
    }
  };

  return (
    <div className="video-tab">
      {notice && (
        <div className={`notice notice-${notice.level}`} role="status">
          <span>{notice.message}</span>
          <button
            type="button"
            className="icon-close"
            onClick={onDismissNotice}
            aria-label="Tutup pesan"
          >
            ×
          </button>
        </div>
      )}

      {localError && (
        <div className="notice notice-error" role="alert">
          <span>{localError}</span>
          <button
            type="button"
            className="icon-close"
            onClick={() => setLocalError(null)}
            aria-label="Tutup pesan"
          >
            ×
          </button>
        </div>
      )}

      <div className="video-studio">
        <section className="card video-preview-card">
          <div className="card-header">
            <h2 className="card-title">Preview / Player</h2>
            <span
              className={`phase-pill ${
                selected?.status === 'running'
                  ? 'badge-warn'
                  : selected?.status === 'succeeded'
                    ? 'badge-active'
                    : 'badge-muted'
              }`}
            >
              {selected ? STATUS_LABELS[selected.status] : 'Belum ada job'}
            </span>
          </div>

          {selected?.status === 'succeeded' &&
          preview?.jobId === selected.id &&
          preview.src ? (
            <video
              className="video-player"
              src={preview.src}
              controls
              preload="metadata"
              playsInline
            />
          ) : (
            <div className="video-preview-empty">
              <span className="video-preview-icon" aria-hidden="true">
                🎬
              </span>
              <strong>
                {selected?.status === 'running'
                  ? 'Menunggu video selesai...'
                  : selected?.status === 'failed'
                    ? 'Video tidak tersedia'
                    : selected?.status === 'canceled'
                      ? 'Video dibatalkan'
                      : selected?.status === 'blocked_no_backend'
                        ? 'Belum ada backend video'
                        : 'Belum ada video'}
              </strong>
              <span className="muted-text">
                {selected?.status === 'running'
                                  ? selected?.note ?? 'Proses sedang berjalan.'
                                  : selected?.error ?? selected?.note ??
                                    'Hasil video akan muncul di area ini setelah job selesai.'}
              </span>
            </div>
          )}

          <div className="video-preview-meta">
            <span>{selected?.outputPath ?? selected?.jobRelativeDir ?? '-'}</span>
            {selected?.bytes ? <span>{formatBytes(selected.bytes)}</span> : null}
            {selected?.mimeType ? <span>{selected.mimeType}</span> : null}
          </div>

          <div className="video-preview-actions">
            <button
              type="button"
              className="btn btn-small btn-secondary"
              disabled={!selected || selected.status !== 'succeeded'}
              onClick={() => selected && onOpenJob(selected)}
            >
              Buka Video
            </button>
            <button
              type="button"
              className="btn btn-small btn-secondary"
              disabled={!selected}
              onClick={() => selected && onOpenFolder(selected)}
            >
              Buka Folder
            </button>
            {selected?.status === 'running' && (
              <button
                type="button"
                className="btn btn-small btn-danger"
                onClick={() => onCancel(selected.id)}
              >
                Cancel
              </button>
            )}
          </div>
        </section>

        <section className="card video-panel">
          <div className="card-header">
            <h2 className="card-title">Prompt & Generate</h2>
            <span className="phase-pill badge-muted">
              {backend.available ? 'Backend siap' : 'Perlu perhatian'}
            </span>
          </div>

          <div className="video-mode-row" role="group" aria-label="Sumber prompt">
            <button
              type="button"
              className={`mini-btn ${mode === 'chat' ? 'active' : ''}`}
              aria-pressed={mode === 'chat'}
              onClick={() => setMode('chat')}
            >
              Dari Chat
            </button>
            <button
              type="button"
              className={`mini-btn ${mode === 'direct' ? 'active' : ''}`}
              aria-pressed={mode === 'direct'}
              onClick={() => setMode('direct')}
            >
              Prompt Video
            </button>
          </div>

          {mode === 'chat' ? (
            <div className="video-chat-prompt">
              <p className="muted-text">
                Prompt diambil dari pesan chat terbaru yang meminta video.
                Tekan tombol di bawah untuk memuat ulang prompt tersebut.
              </p>
              <div className="video-prompt-preview">
                {prompt || 'Belum ada prompt dari chat.'}
              </div>
              <button
                type="button"
                className="btn btn-small btn-secondary"
                onClick={onFromChat}
              >
                Ambil dari Chat
              </button>
            </div>
          ) : (
            <label className="field">
              <span>Prompt video</span>
              <textarea
                rows={4}
                value={prompt}
                placeholder="Mis. iklan 5 detik untuk produk lokal, gaya documentary, pencahayaan hangat"
                onChange={(event) => setPrompt(event.target.value)}
              />
            </label>
          )}

          <label className="field">
            <span>Negative prompt</span>
            <textarea
              rows={2}
              value={negativePrompt}
              placeholder="Mis. blurry, teks rusak, watermark, sudut tidak rata"
              onChange={(event) => setNegativePrompt(event.target.value)}
            />
          </label>

          <div className="video-field-row">
            <label className="field">
              <span>Durasi (detik)</span>
              <input
                type="number"
                min={1}
                max={60}
                value={durationSeconds}
                onChange={(event) =>
                  setDurationSeconds(Number(event.target.value))
                }
              />
            </label>
            <label className="field">
              <span>FPS</span>
              <input
                type="number"
                min={1}
                max={60}
                value={fps}
                onChange={(event) => setFps(Number(event.target.value))}
              />
            </label>
          </div>

          <button
            type="button"
            className="btn btn-small btn-secondary"
            onClick={() => setAdvanced((value) => !value)}
            aria-expanded={advanced}
          >
            {advanced ? 'Sembunyikan pengaturan lanjutan' : 'Pengaturan lanjutan'}
          </button>

          {advanced && (
            <div className="video-field-row">
              <label className="field">
                <span>Lebar</span>
                <input
                  type="number"
                  min={64}
                  max={1920}
                  value={width}
                  onChange={(event) => setWidth(Number(event.target.value))}
                />
              </label>
              <label className="field">
                <span>Tinggi</span>
                <input
                  type="number"
                  min={64}
                  max={1080}
                  value={height}
                  onChange={(event) => setHeight(Number(event.target.value))}
                />
              </label>
              <label className="field">
                <span>Seed</span>
                <input
                  type="number"
                  value={seed}
                  onChange={(event) => setSeed(Number(event.target.value))}
                />
              </label>
            </div>
          )}

          <div className="form-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!backend.available || submitting}
              onClick={handleGenerate}
            >
              {submitting ? 'Mengirim...' : 'Generate Video'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onLoadJobs}
            >
              Perbarui
            </button>
          </div>

          {!backend.available && (
            <div className="notice notice-error" role="status">
              <span>{backend.message}</span>
              <button
                type="button"
                className="mini-btn"
                onClick={onLoadJobs}
              >
                Periksa backend
              </button>
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Job Video Terbaru</h2>
          <button
            type="button"
            className="btn btn-small btn-secondary"
            onClick={onLoadJobs}
          >
            Perbarui
          </button>
        </div>
        {jobs.length === 0 ? (
          <p className="muted-text">
            Belum ada job video. Job akan muncul setelah Anda generate atau
            mengirim permintaan video di Chat.
          </p>
        ) : (
          <div className="video-job-list">
            {jobs.slice(0, 20).map((job) => (
              <button
                key={job.id}
                type="button"
                className={`video-job ${selected?.id === job.id ? 'active' : ''}`}
                onClick={() => handleSelectJob(job)}
              >
                <div className="video-job-head">
                  <span
                    className={`badge ${
                      job.status === 'succeeded'
                        ? 'badge-active'
                        : job.status === 'running'
                          ? 'badge-warn'
                          : 'badge-muted'
                    }`}
                  >
                    {STATUS_LABELS[job.status]}
                  </span>
                  <span className="muted-text">{formatDate(job.createdAt)}</span>
                </div>
                <div className="video-job-prompt">{job.prompt}</div>
                <div className="video-job-meta">
                  {job.outputPath ?? job.jobRelativeDir}
                  {job.bytes ? ` · ${formatBytes(job.bytes)}` : ''}
                </div>
                {job.error || job.note ? (
                  <div className="video-job-error">{job.error ?? job.note}</div>
                ) : null}
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}