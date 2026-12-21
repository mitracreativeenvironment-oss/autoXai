import { useEffect, useState } from 'react';
import type {
  AudioBackendStatus,
  AudioGenerateRequest,
  AudioJobPayload,
} from '../shared/protocol';

export interface AudioTabProps {
  jobs: AudioJobPayload[];
  backend: AudioBackendStatus;
  preview: {
    jobId: string;
    src: string;
    fileName: string;
    mimeType: string;
  } | null;
  notice: { level: 'info' | 'success' | 'error'; message: string } | null;
  pendingAudioPrompt: string | null;
  onDismissNotice: () => void;
  onLoadJobs: () => void;
  onGenerate: (input: AudioGenerateRequest) => void;
  onCancel: (jobId: string) => void;
  onOpenJob: (job: AudioJobPayload) => void;
  onOpenFolder: (job: AudioJobPayload) => void;
  onPreview: (job: AudioJobPayload) => void;
  onFromChat: () => void;
  onConsumePendingAudioPrompt: () => void;
}

type PromptMode = 'chat' | 'direct';

const STATUS_LABELS: Record<AudioJobPayload['status'], string> = {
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

export function AudioTab({
  jobs,
  backend,
  preview,
  notice,
  pendingAudioPrompt,
  onDismissNotice,
  onLoadJobs,
  onGenerate,
  onCancel,
  onOpenJob,
  onOpenFolder,
  onPreview,
  onFromChat,
  onConsumePendingAudioPrompt,
}: AudioTabProps) {
  const [mode, setMode] = useState<PromptMode>('direct');
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [durationSeconds, setDurationSeconds] = useState(5);
  const [sampleRate, setSampleRate] = useState(44100);
  const [steps, setSteps] = useState(20);
  const [cfg, setCfg] = useState(7);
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
    if (!pendingAudioPrompt) {
      return;
    }
    setPrompt(pendingAudioPrompt);
    setMode('chat');
    setLocalError(null);
    onConsumePendingAudioPrompt();
  }, [pendingAudioPrompt, onConsumePendingAudioPrompt]);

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
      setLocalError('Prompt audio masih kosong.');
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
      durationSeconds: clampInt(durationSeconds, 30, 1, 60),
      sampleRate: clampInt(sampleRate, 44100, 8000, 48000),
      seed: Number.isFinite(seed) ? Math.floor(seed) : -1,
      steps: clampInt(steps, 20, 1, 100),
      cfg: clampInt(cfg, 7, 0, 30),
    });
  };

  const handleSelectJob = (job: AudioJobPayload) => {
    setSelectedJobId(job.id);
    if (job.status === 'succeeded') {
      onPreview(job);
    } else {
      setPreviewJobId(null);
    }
  };

  return (
    <div className="audio-tab">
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

      <div className="audio-studio">
        <section className="card audio-preview-card">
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
            <audio
              className="audio-player"
              src={preview.src}
              controls
              preload="metadata"
              
            />
          ) : (
            <div className="audio-preview-empty">
              <span className="audio-preview-icon" aria-hidden="true">
                🎶
              </span>
              <strong>
                {selected?.status === 'running'
                  ? 'Menunggu audio selesai...'
                  : selected?.status === 'failed'
                    ? 'Audio tidak tersedia'
                    : selected?.status === 'canceled'
                      ? 'Audio dibatalkan'
                      : selected?.status === 'blocked_no_backend'
                        ? 'Belum ada backend audio'
                        : 'Belum ada audio'}
              </strong>
              <span className="muted-text">
                {selected?.status === 'running'
                                  ? selected?.note ?? 'Proses sedang berjalan.'
                                  : selected?.error ?? selected?.note ??
                                    'Hasil audio akan muncul di area ini setelah job selesai.'}
              </span>
            </div>
          )}

          <div className="audio-preview-meta">
            <span>{selected?.outputPath ?? selected?.jobRelativeDir ?? '-'}</span>
            {selected?.bytes ? <span>{formatBytes(selected.bytes)}</span> : null}
            {selected?.mimeType ? <span>{selected.mimeType}</span> : null}
          </div>

          <div className="audio-preview-actions">
            <button
              type="button"
              className="btn btn-small btn-secondary"
              disabled={!selected || selected.status !== 'succeeded'}
              onClick={() => selected && onOpenJob(selected)}
            >
              Buka Audio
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

        <section className="card audio-panel">
          <div className="card-header">
            <h2 className="card-title">Prompt & Generate</h2>
            <span className="phase-pill badge-muted">
              {backend.available ? 'Backend siap' : 'Perlu perhatian'}
            </span>
          </div>

          <div className="audio-mode-row" role="group" aria-label="Sumber prompt">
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
              Prompt Audio
            </button>
          </div>

          {mode === 'chat' ? (
            <div className="audio-chat-prompt">
              <p className="muted-text">
                Prompt diambil dari pesan chat terbaru yang meminta audio.
                Tekan tombol di bawah untuk memuat ulang prompt tersebut.
              </p>
              <div className="audio-prompt-preview">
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
              <span>Prompt audio</span>
              <textarea
                rows={4}
                value={prompt}
                placeholder="Mis. tema lagu pengantar IKN 30 detik, gaya acoustic, instrumental"
                onChange={(event) => setPrompt(event.target.value)}
              />
            </label>
          )}

          <label className="field">
            <span>Negative prompt</span>
            <textarea
              rows={2}
              value={negativePrompt}
              placeholder="Mis. silence, distorsi, lirik rusak, noise"
              onChange={(event) => setNegativePrompt(event.target.value)}
            />
          </label>

          <div className="audio-field-row">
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
              <span>Sample rate (Hz)</span>
              <input
                type="number"
                min={8000}
                max={48000}
                value={sampleRate}
                onChange={(event) => setSampleRate(Number(event.target.value))}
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
            <div className="audio-field-row">
              <label className="field">
                <span>Steps</span>
              <input
                type="number"
                min={1}
                max={100}
                value={steps}
                onChange={(event) => setSteps(Number(event.target.value))}
              />
            </label>
            <label className="field">
              <span>CFG</span>
              <input
                type="number"
                min={0}
                max={30}
                value={cfg}
                onChange={(event) => setCfg(Number(event.target.value))}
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
              {submitting ? 'Mengirim...' : 'Generate Audio'}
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
          <h2 className="card-title">Job Audio Terbaru</h2>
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
            Belum ada job audio. Job akan muncul setelah Anda generate atau
            mengirim permintaan audio di Chat.
          </p>
        ) : (
          <div className="audio-job-list">
            {jobs.slice(0, 20).map((job) => (
              <button
                key={job.id}
                type="button"
                className={`audio-job ${selected?.id === job.id ? 'active' : ''}`}
                onClick={() => handleSelectJob(job)}
              >
                <div className="audio-job-head">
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
                <div className="audio-job-prompt">{job.prompt}</div>
                <div className="audio-job-meta">
                  {job.outputPath ?? job.jobRelativeDir}
                  {job.bytes ? ` · ${formatBytes(job.bytes)}` : ''}
                </div>
                {job.error || job.note ? (
                  <div className="audio-job-error">{job.error ?? job.note}</div>
                ) : null}
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}