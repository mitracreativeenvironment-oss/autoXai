import { useEffect, useRef, useState } from 'react';
import type { ChatSnapshotPayload, EditorSelectionContext } from '../shared/chat';
import { MarkdownContent } from './MarkdownContent';

export interface ChatTabProps {
  snapshot: ChatSnapshotPayload;
  editorContext: EditorSelectionContext | null;
  fileSuggestions: string[];
  hasProvider: boolean;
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
  onSend: (content: string, includeSelection: boolean) => void;
  onStop: () => void;
  onSearchFiles: (query: string) => void;
  onClearFileSuggestions: () => void;
  onCopyCode: (code: string) => void;
  onInsertCode: (code: string) => void;
  onReplaceCode: (code: string) => void;
  onOpenProviders: () => void;
  onToggleSkill: (id: string, active: boolean) => void;
}

const QUICK_ACTION_CHIPS = ['/explain', '/refactor', '/fix', '/test', '/doc'];

export function ChatTab({
  snapshot,
  editorContext,
  fileSuggestions,
  hasProvider,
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
  onToggleSkill,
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
    const attachEditor = Boolean(includeSelection && !editorContext?.isSensitive);
    onSend(trimmed, attachEditor);
    onClearFileSuggestions();
    setDraft('');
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
    onSend(cmd, Boolean(includeSelection && !editorContext?.isSensitive));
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
        <div className="context-chip-row">
          <span className={`badge ${memoryActive ? 'badge-active' : 'badge-muted'}`}>
            {memoryActive ? 'Memory: Aktif' : 'Memory: Jeda'}
          </span>
          {activeSkills.map((skill) => (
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
          placeholder="Tanya sesuatu, ketik @file, /skill, atau /explain... (Enter kirim)"
          value={draft}
          onChange={(e) => handleDraftChange(e.target.value)}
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
