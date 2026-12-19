import { useEffect, useRef, useState } from 'react';
import type {
  ChatImageAttachment,
  ChatSnapshotPayload,
  ChatVideoAttachment,
  EditorSelectionContext,
  ExecutionMode,
} from '../shared/chat';
import { fileToImageAttachment } from './imageUtils';
import { MarkdownContent } from './MarkdownContent';

export interface ChatTabProps {
  snapshot: ChatSnapshotPayload;
  editorContext: EditorSelectionContext | null;
  fileSuggestions: string[];
  hasProvider: boolean;
  hasVisionProvider: boolean;
  hasVideoProvider: boolean;
  selectedVideo: ChatVideoAttachment | null;
  onClearSelectedVideo: () => void;
  onPickVideo: () => void;
  activeProviderLabel: string | null;
  activeModel: string | null;
  memoryActive: boolean;
  activeSkills: Array<{ id: string; name: string }>;
  suggestedSkills: Array<{ id: string; name: string }>;
  notice: { level: 'info' | 'success' | 'error'; message: string } | null;
  onDismissNotice: () => void;
  onNewSession: () => void;
  onSelectSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onSend: (
    content: string,
    includeSelection: boolean,
    attachments: ChatImageAttachment[],
    executionMode: ExecutionMode,
    videos: ChatVideoAttachment[],
  ) => void;
  onStop: () => void;
  onSearchFiles: (query: string) => void;
  onClearFileSuggestions: () => void;
  onCopyCode: (code: string) => void;
  onInsertCode: (code: string) => void;
  onReplaceCode: (code: string) => void;
  onOpenProviders: () => void;
  onOpenSkills: () => void;
  onToggleSkill: (id: string, active: boolean) => void;
}

const QUICK_ACTION_CHIPS = [
  '/explain',
  '/refactor',
  '/fix',
  '/test',
  '/doc',
  '/ui-review',
  '/research',
  '/team',
];
const MAX_ATTACHMENTS = 4;

function formatMb(sizeBytes: number): string {
  return `${Math.max(0.1, sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

const MODE_LABELS: Record<ExecutionMode, string> = {
  single: 'Single',
  auto: 'Auto',
  'multi-agent': 'Multi-Agent',
};

const TRACE_STATUS_LABELS: Record<'pending' | 'running' | 'done' | 'failed', string> = {
  pending: 'Menunggu',
  running: 'Berjalan',
  done: 'Selesai',
  failed: 'Gagal',
};

export function ChatTab({
  snapshot,
  editorContext,
  fileSuggestions,
  hasProvider,
  hasVisionProvider,
  hasVideoProvider,
  selectedVideo,
  onClearSelectedVideo,
  onPickVideo,
  activeProviderLabel,
  activeModel,
  memoryActive,
  activeSkills,
  suggestedSkills,
  notice,
  onDismissNotice,
  onNewSession,
  onSelectSession,
  onDeleteSession,
  onSend,
  onStop,
  onSearchFiles,
  onClearFileSuggestions,
  onCopyCode,
  onInsertCode,
  onReplaceCode,
  onOpenProviders,
  onOpenSkills,
  onToggleSkill,
}: ChatTabProps) {
  const [draft, setDraft] = useState('');
  const [includeSelection, setIncludeSelection] = useState(true);
  const [executionMode, setExecutionMode] = useState<ExecutionMode>('auto');
  const [attachments, setAttachments] = useState<ChatImageAttachment[]>([]);
  const [videos, setVideos] = useState<ChatVideoAttachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const messages = snapshot.activeSession?.messages ?? [];

  useEffect(() => {
    if (selectedVideo) {
      setVideos([selectedVideo]);
      onClearSelectedVideo();
    }
  }, [selectedVideo, onClearSelectedVideo]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, messages[messages.length - 1]?.content]);

  const addImageFiles = async (files: File[]) => {
    setAttachError(null);
    const remainingSlots = MAX_ATTACHMENTS - attachments.length;
    if (remainingSlots <= 0) {
      setAttachError(`Maksimal ${MAX_ATTACHMENTS} gambar/screenshot per pesan.`);
      return;
    }

    const toProcess = files.slice(0, remainingSlots);
    const next: ChatImageAttachment[] = [];
    for (const file of toProcess) {
      try {
        const attachment = await fileToImageAttachment(file);
        next.push(attachment);
      } catch (err) {
        setAttachError(err instanceof Error ? err.message : 'Gagal memuat gambar.');
      }
    }
    if (next.length > 0) {
      setAttachments((prev) => [...prev, ...next].slice(0, MAX_ATTACHMENTS));
    }
  };

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if ((!trimmed && attachments.length === 0 && videos.length === 0) || snapshot.isGenerating) {
      return;
    }
    const attachEditor = Boolean(includeSelection && !editorContext?.isSensitive);
    onSend(trimmed, attachEditor, attachments, executionMode, videos);
    onClearFileSuggestions();
    setDraft('');
    setAttachments([]);
    setVideos([]);
    setAttachError(null);
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    const atMatch = value.match(/(?:^|\s)@([A-Za-z0-9_./\\-]*)$/);
    if (atMatch) {
      onSearchFiles(atMatch[1]);
    } else if (fileSuggestions.length > 0) {
      onClearFileSuggestions();
    }
  };

  const handlePickFile = (relPath: string) => {
    setDraft((prev) => prev.replace(/(^|\s)@[A-Za-z0-9_./\\-]*$/, `$1@${relPath} `));
    onClearFileSuggestions();
  };

  const handleQuickAction = (cmd: string) => {
    if (snapshot.isGenerating || !hasProvider) {
      return;
    }
    if (cmd === '/team' || cmd === '/research') {
      setDraft((prev) => (prev.trim() ? prev : `${cmd} `));
      return;
    }
    onSend(
      cmd,
      Boolean(includeSelection && !editorContext?.isSensitive),
      attachments,
      executionMode,
      videos,
    );
    setAttachments([]);
    setVideos([]);
    setAttachError(null);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageFiles = items
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((f): f is File => f !== null);
    if (imageFiles.length > 0) {
      e.preventDefault();
      void addImageFiles(imageFiles);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const imageFiles = Array.from(e.dataTransfer?.files ?? []).filter((f) =>
      f.type.startsWith('image/'),
    );
    if (imageFiles.length > 0) {
      void addImageFiles(imageFiles);
    }
  };

  return (
    <div
      className={`chat-tab ${dragging ? 'chat-dragging' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <div className="chat-toolbar">
        <select
          className="session-select"
          aria-label="Pilih riwayat percakapan"
          value={snapshot.activeSession?.id ?? ''}
          onChange={(e) => {
            if (e.target.value) {
              onSelectSession(e.target.value);
            }
          }}
        >
          {snapshot.sessions.length === 0 ? (
            <option value="">Belum ada riwayat</option>
          ) : (
            snapshot.sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))
          )}
        </select>
        <button type="button" className="btn btn-small btn-primary" onClick={onNewSession}>
          + Baru
        </button>
        {snapshot.activeSession && (
          <button
            type="button"
            className="btn btn-small btn-danger"
            title="Hapus percakapan ini"
            onClick={() => onDeleteSession(snapshot.activeSession!.id)}
          >
            Hapus
          </button>
        )}
      </div>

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

      {attachError && (
        <div className="notice notice-error" role="status">
          <span>{attachError}</span>
          <button
            type="button"
            className="icon-close"
            onClick={() => setAttachError(null)}
            aria-label="Tutup pesan"
          >
            ×
          </button>
        </div>
      )}

      {!hasProvider && (
        <div className="card compact-card empty-provider-banner">
          <p className="muted-text">
            Belum ada provider AI aktif. Atur minimal 1 provider sebelum mulai chat.
          </p>
          <button
            type="button"
            className="btn btn-small btn-primary"
            onClick={onOpenProviders}
          >
            Buka Tab Providers
          </button>
        </div>
      )}

      <div className="chat-messages">
        {messages.length === 0 ? (
          <div className="card empty-card">
            <p className="card-summary">
              Mulai percakapan dengan <strong>autoXai</strong> untuk membantu pekerjaan, coding,
              review screenshot UI (<code>Ctrl+V</code> / drag &amp; drop), debugging, atau
              dokumentasi.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <article key={msg.id} className={`chat-msg chat-msg-${msg.role}`}>
              <div className="msg-head">
                <strong
                  className="msg-role"
                  title={
                    msg.role === 'assistant' && (msg.providerLabel || msg.model)
                      ? `${msg.providerLabel ?? ''}${msg.model ? ` · ${msg.model}` : ''}`
                      : undefined
                  }
                >
                  {msg.role === 'user' ? 'Kamu' : 'autoXai'}
                </strong>
                {msg.switchedFrom && (
                  <span className="badge badge-warn">
                    Fallback dari {msg.switchedFrom}
                  </span>
                )}
              </div>

              {msg.attachments && msg.attachments.length > 0 && (
                <div className="msg-attachments">
                  {msg.attachments.map((img) => (
                    <img
                      key={img.id}
                      src={`data:${img.mimeType};base64,${img.dataBase64}`}
                      alt={img.name}
                      title={img.name}
                      className="msg-thumb"
                    />
                  ))}
                </div>
              )}

              {msg.videos && msg.videos.length > 0 && (
                <div className="msg-attachments">
                  {msg.videos.map((vid) => (
                    <span key={vid.id} className="video-chip" title={vid.filePath}>
                      🎬 {vid.name} ({formatMb(vid.sizeBytes)})
                    </span>
                  ))}
                </div>
              )}

              {msg.agentTrace && msg.agentTrace.length > 0 && (
                <details
                  className="think-block agent-trace"
                  open={msg.agentTrace.some((t) => t.status === 'running')}
                >
                  <summary>
                    Proses Tim Agent ({msg.agentTrace.filter((t) => t.status === 'done').length}/
                    {msg.agentTrace.length} selesai)
                  </summary>
                  <div className="trace-list">
                    {msg.agentTrace.map((step) => (
                      <div key={step.id} className="trace-item">
                        <div className="trace-head">
                          <strong
                            title={
                              step.providerLabel
                                ? `${step.providerLabel}${step.model ? ` · ${step.model}` : ''}`
                                : undefined
                            }
                          >
                            {step.roleLabel}
                          </strong>
                          <span
                            className={`badge ${
                              step.status === 'done'
                                ? 'badge-active'
                                : step.status === 'failed'
                                  ? 'badge-warn'
                                  : 'badge-muted'
                            }`}
                          >
                            {TRACE_STATUS_LABELS[step.status]}
                            {step.durationMs ? ` · ${Math.round(step.durationMs / 1000)}d` : ''}
                          </span>
                        </div>
                        <div className="muted-text">{step.title}</div>
                        {step.error && <div className="trace-error">{step.error}</div>}
                        {step.output && (
                          <div className="trace-output">{step.output}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </details>
              )}

              {msg.content ? (
                msg.role === 'assistant' ? (
                  <MarkdownContent
                    content={msg.content}
                    onCopyCode={onCopyCode}
                    onInsertCode={onInsertCode}
                    onReplaceCode={onReplaceCode}
                  />
                ) : (
                  <p className="msg-user-text">{msg.content}</p>
                )
              ) : msg.streaming ? (
                <p className="muted-text">Menulis jawaban...</p>
              ) : null}

              {msg.error && (
                <div className="test-result compact test-fail">{msg.error}</div>
              )}
            </article>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      <div className="chat-composer">
        <div className="context-chip-row mode-row">
          {(['single', 'auto', 'multi-agent'] as ExecutionMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              className={`skill-chip ${executionMode === mode ? 'active' : ''}`}
              title={
                mode === 'single'
                  ? 'Selalu gunakan 1 model'
                  : mode === 'auto'
                    ? '1 model untuk chat ringan, orkestrator otomatis untuk tugas kompleks'
                    : 'Aktifkan 1 orkestrator + worker spesialis sesuai capability'
              }
              onClick={() => setExecutionMode(mode)}
            >
              {MODE_LABELS[mode]}
            </button>
          ))}
        </div>

        <div className="context-chip-row">
          <span className={`badge ${memoryActive ? 'badge-active' : 'badge-muted'}`}>
            {memoryActive ? 'Memory: Aktif' : 'Memory: Jeda'}
          </span>
          {attachments.length > 0 && (
            <span className={`badge ${hasVisionProvider ? 'badge-active' : 'badge-warn'}`}>
              {hasVisionProvider ? 'Route: Vision' : 'Belum ada provider Vision'}
            </span>
          )}
          {videos.length > 0 && (
            <span
              className={`badge ${
                hasVideoProvider
                  ? 'badge-active'
                  : hasVisionProvider
                    ? 'badge-muted'
                    : 'badge-warn'
              }`}
            >
              {hasVideoProvider
                ? 'Route: Video Native'
                : hasVisionProvider
                  ? 'Route: Ekstrak Frame (ffmpeg)'
                  : 'Butuh Video / Vision + ffmpeg'}
            </span>
          )}
          {activeSkills.slice(0, 5).map((skill) => (
            <button
              key={skill.id}
              type="button"
              className="skill-chip"
              title="Klik untuk menonaktifkan skill"
              onClick={() => onToggleSkill(skill.id, false)}
            >
              {skill.name} ×
            </button>
          ))}
          {activeSkills.length > 5 && (
            <button
              type="button"
              className="skill-chip"
              title={`${activeSkills.length} skill aktif (dipilih otomatis yang relevan saat chat). Klik untuk kelola.`}
              onClick={onOpenSkills}
            >
              +{activeSkills.length - 5} skill aktif
            </button>
          )}
          {suggestedSkills.map((skill) => (
            <button
              key={skill.id}
              type="button"
              className="skill-chip suggested"
              title="Klik untuk mengaktifkan skill yang disarankan"
              onClick={() => onToggleSkill(skill.id, true)}
            >
              + {skill.name}
            </button>
          ))}
        </div>

        <div className="context-chip-row">
          {QUICK_ACTION_CHIPS.map((cmd) => (
            <button
              key={cmd}
              type="button"
              className="skill-chip quick-chip"
              disabled={!hasProvider || snapshot.isGenerating}
              onClick={() => handleQuickAction(cmd)}
            >
              {cmd}
            </button>
          ))}
        </div>

        {(attachments.length > 0 || videos.length > 0) && (
          <div className="thumb-strip">
            {attachments.map((img) => (
              <div key={img.id} className="thumb-item">
                <img
                  src={`data:${img.mimeType};base64,${img.dataBase64}`}
                  alt={img.name}
                  className="composer-thumb"
                />
                <button
                  type="button"
                  className="thumb-remove"
                  title="Hapus gambar"
                  onClick={() =>
                    setAttachments((prev) => prev.filter((item) => item.id !== img.id))
                  }
                >
                  ×
                </button>
              </div>
            ))}
            {videos.map((vid) => (
              <div key={vid.id} className="video-chip" title={vid.filePath}>
                <span>
                  🎬 {vid.name} ({formatMb(vid.sizeBytes)})
                </span>
                <button
                  type="button"
                  className="icon-close"
                  title="Hapus video"
                  aria-label="Hapus video"
                  onClick={() =>
                    setVideos((prev) => prev.filter((item) => item.id !== vid.id))
                  }
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}

        {editorContext?.isSensitive ? (
          <span className="muted-text ellipsis">
            🔒 File sensitif ({editorContext.fileName}) tidak dilampirkan otomatis
          </span>
        ) : editorContext?.hasSelection ? (
          <label className="context-chip">
            <input
              type="checkbox"
              checked={includeSelection}
              onChange={(e) => setIncludeSelection(e.target.checked)}
            />
            <span className="ellipsis">
              Lampirkan seleksi: {editorContext.fileName}
            </span>
          </label>
        ) : null}

        {fileSuggestions.length > 0 && (
          <div className="file-suggestions">
            {fileSuggestions.map((file) => (
              <button
                key={file}
                type="button"
                className="file-suggestion-item"
                onClick={() => handlePickFile(file)}
              >
                @{file}
              </button>
            ))}
          </div>
        )}

        <textarea
          className="composer-input"
          rows={3}
          placeholder="Tanya sesuatu, tempel screenshot (Ctrl+V), @file, /skill, atau /ui-review..."
          value={draft}
          onPaste={handlePaste}
          onChange={(e) => handleDraftChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit();
            }
          }}
        />

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          hidden
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length > 0) {
              void addImageFiles(files);
            }
            e.target.value = '';
          }}
        />

        <div className="composer-footer">
          <div className="composer-left">
            <button
              type="button"
              className="btn btn-small btn-secondary"
              title="Lampirkan gambar atau screenshot (atau Ctrl+V / drag & drop)"
              disabled={snapshot.isGenerating || attachments.length >= MAX_ATTACHMENTS}
              onClick={() => fileInputRef.current?.click()}
            >
              📎 Gambar
            </button>
            <button
              type="button"
              className="btn btn-small btn-secondary"
              title="Lampirkan video pendek (MP4/WebM/MOV, maks. 20 MB) untuk dianalisis"
              disabled={snapshot.isGenerating}
              onClick={onPickVideo}
            >
              🎬 Video
            </button>
            <span
              className="muted-text ellipsis"
              title={
                activeProviderLabel
                  ? `${activeProviderLabel}${activeModel ? ` · ${activeModel}` : ''}`
                  : undefined
              }
            >
              {hasProvider ? 'Siap' : 'Belum ada provider'}
            </span>
          </div>
          {snapshot.isGenerating ? (
            <button type="button" className="btn btn-small btn-danger" onClick={onStop}>
              Hentikan
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-small btn-primary"
              disabled={
                (!draft.trim() && attachments.length === 0 && videos.length === 0) || !hasProvider
              }
              onClick={handleSubmit}
            >
              Kirim
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
