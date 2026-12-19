import { useEffect, useRef, useState } from 'react';
import type { ChatSnapshotPayload, EditorSelectionContext } from '../shared/chat';
import { MarkdownContent } from './MarkdownContent';

export interface ChatTabProps {
  snapshot: ChatSnapshotPayload;
  editorContext: EditorSelectionContext | null;
  hasProvider: boolean;
  activeProviderLabel: string | null;
  activeModel: string | null;
  notice: { level: 'info' | 'success' | 'error'; message: string } | null;
  onDismissNotice: () => void;
  onNewSession: () => void;
  onSelectSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onSend: (content: string, includeSelection: boolean) => void;
  onStop: () => void;
  onCopyCode: (code: string) => void;
  onInsertCode: (code: string) => void;
  onReplaceCode: (code: string) => void;
  onOpenProviders: () => void;
}

export function ChatTab({
  snapshot,
  editorContext,
  hasProvider,
  activeProviderLabel,
  activeModel,
  notice,
  onDismissNotice,
  onNewSession,
  onSelectSession,
  onDeleteSession,
  onSend,
  onStop,
  onCopyCode,
  onInsertCode,
  onReplaceCode,
  onOpenProviders,
}: ChatTabProps) {
  const [draft, setDraft] = useState('');
  const [includeSelection, setIncludeSelection] = useState(true);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const messages = snapshot.activeSession?.messages ?? [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, messages[messages.length - 1]?.content]);

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if (!trimmed || snapshot.isGenerating) {
      return;
    }
    onSend(trimmed, Boolean(includeSelection && editorContext?.hasSelection));
    setDraft('');
  };

  return (
    <div className="chat-tab">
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
              Mulai percakapan dengan <strong>autoXai</strong> untuk diskusi kode, debugging,
              refactoring, atau dokumentasi.
            </p>
            {activeProviderLabel && (
              <p className="muted-text">
                Provider aktif: <strong>{activeProviderLabel}</strong>
                {activeModel ? ` · ${activeModel}` : ''}
              </p>
            )}
          </div>
        ) : (
          messages.map((msg) => (
            <article key={msg.id} className={`chat-msg chat-msg-${msg.role}`}>
              <div className="msg-head">
                <strong className="msg-role">
                  {msg.role === 'user' ? 'Kamu' : 'autoXai'}
                </strong>
                {msg.role === 'assistant' && (msg.providerLabel || msg.model) && (
                  <span className="msg-meta">
                    {msg.providerLabel ?? ''}
                    {msg.model ? ` · ${msg.model}` : ''}
                  </span>
                )}
                {msg.switchedFrom && (
                  <span className="badge badge-warn">
                    Fallback dari {msg.switchedFrom}
                  </span>
                )}
              </div>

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
        {editorContext?.hasSelection && (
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
        )}

        <textarea
          className="composer-input"
          rows={3}
          placeholder="Tulis pertanyaan atau tugas... (Enter kirim, Shift+Enter baris baru)"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit();
            }
          }}
        />

        <div className="composer-footer">
          <span className="muted-text ellipsis">
            {activeProviderLabel
              ? `${activeProviderLabel}${activeModel ? ` · ${activeModel}` : ''}`
              : 'Belum ada provider'}
          </span>
          {snapshot.isGenerating ? (
            <button type="button" className="btn btn-small btn-danger" onClick={onStop}>
              Hentikan
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-small btn-primary"
              disabled={!draft.trim() || !hasProvider}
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
