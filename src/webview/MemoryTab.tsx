import { useEffect, useState } from 'react';
import type { TaskMemorySnapshot } from '../shared/workspace';

export interface MemoryTabProps {
  snapshot: TaskMemorySnapshot;
  notice: { level: 'info' | 'success' | 'error'; message: string } | null;
  onDismissNotice: () => void;
  onRescan: () => void;
  onSave: (memoryContent: string, activeTaskContent: string) => void;
  onSetPaused: (paused: boolean) => void;
  onAddPin: (note: string) => void;
  onRemovePin: (index: number) => void;
  onResetActiveTask: () => void;
  onSummarizeChat: () => void;
  onOpenFile: (file: 'memory' | 'activeTask' | 'github') => void;
}

export function MemoryTab({
  snapshot,
  notice,
  onDismissNotice,
  onRescan,
  onSave,
  onSetPaused,
  onAddPin,
  onRemovePin,
  onResetActiveTask,
  onSummarizeChat,
  onOpenFile,
}: MemoryTabProps) {
  const [memoryDraft, setMemoryDraft] = useState(snapshot.memoryContent);
  const [activeTaskDraft, setActiveTaskDraft] = useState(snapshot.activeTaskContent);
  const [dirty, setDirty] = useState(false);
  const [pinDraft, setPinDraft] = useState('');

  useEffect(() => {
    if (!dirty) {
      setMemoryDraft(snapshot.memoryContent);
      setActiveTaskDraft(snapshot.activeTaskContent);
    }
  }, [snapshot.memoryContent, snapshot.activeTaskContent, dirty]);

  const scan = snapshot.lastScan;

  const handleAddPin = () => {
    const trimmed = pinDraft.trim();
    if (!trimmed) {
      return;
    }
    onAddPin(trimmed);
    setPinDraft('');
  };

  return (
    <div className="providers-tab">
      <div className="toolbar">
        <button type="button" className="btn btn-primary" onClick={onRescan}>
          Rescan .autoxai/
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => onSetPaused(!snapshot.paused)}
        >
          {snapshot.paused ? 'Lanjutkan Memori' : 'Jeda Memori'}
        </button>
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

      <section className="card compact-card">
        <div className="card-header">
          <h3 className="section-title no-margin">Hasil Internal Scan</h3>
          <span className={`badge ${snapshot.paused ? 'badge-warn' : 'badge-active'}`}>
            {snapshot.paused ? 'Dijeda' : 'Aktif'}
          </span>
        </div>
        <dl className="status-grid compact-grid">
          <dt>Proyek</dt>
          <dd>{snapshot.workspaceName ?? 'Tidak ada workspace'}</dd>
          <dt>Folder .autoxai/</dt>
          <dd>{scan?.autoxaiExists ? 'Tersedia' : 'Belum ada'}</dd>
          <dt>Memory Files</dt>
          <dd>
            {scan?.memoryExists && scan?.activeTaskExists ? 'Lengkap (2 file)' : 'Belum lengkap'}
          </dd>
          <dt>Skill Proyek</dt>
          <dd>{scan ? `${scan.skillCount} skill` : '-'}</dd>
          <dt>GitHub Metadata</dt>
          <dd>
            {scan?.github?.repoUrl
              ? scan.github.repoUrl.replace(/^git@github\.com:|^https:\/\/github\.com\//, '')
              : scan?.githubConfigExists
                ? 'Belum terhubung'
                : 'Belum ada'}
          </dd>
        </dl>
        {snapshot.workspacePath && (
          <div className="provider-actions">
            <button
              type="button"
              className="btn btn-small btn-secondary"
              onClick={() => onOpenFile('memory')}
            >
              Buka memory.md
            </button>
            <button
              type="button"
              className="btn btn-small btn-secondary"
              onClick={() => onOpenFile('activeTask')}
            >
              Buka active-task.md
            </button>
            <button
              type="button"
              className="btn btn-small btn-secondary"
              onClick={() => onOpenFile('github')}
            >
              Buka github.json
            </button>
          </div>
        )}
      </section>

      <section className="card compact-card">
        <h3 className="section-title">Catatan Disematkan (Pinned)</h3>
        <div className="pin-row">
          <input
            type="text"
            className="pin-input"
            placeholder="Tambah keputusan atau aturan penting..."
            value={pinDraft}
            onChange={(e) => setPinDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                handleAddPin();
              }
            }}
          />
          <button type="button" className="btn btn-small btn-primary" onClick={handleAddPin}>
            Pin
          </button>
        </div>
        {snapshot.pinnedNotes.length > 0 && (
          <ul className="pin-list">
            {snapshot.pinnedNotes.map((note, idx) => (
              <li key={`${idx}-${note.slice(0, 12)}`}>
                <span>{note}</span>
                <button
                  type="button"
                  className="icon-close"
                  title="Hapus pin"
                  onClick={() => onRemovePin(idx)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card form-card">
        <div className="card-header">
          <h3 className="section-title no-margin">Editor Memori Proyek</h3>
          <button
            type="button"
            className="btn btn-small btn-secondary"
            disabled={snapshot.isSummarizing}
            onClick={onSummarizeChat}
          >
            {snapshot.isSummarizing ? 'Meringkas...' : 'Ringkas Chat → Memori'}
          </button>
        </div>

        <label className="field">
          <span>memory.md (ringkasan & keputusan proyek)</span>
          <textarea
            rows={5}
            value={memoryDraft}
            onChange={(e) => {
              setMemoryDraft(e.target.value);
              setDirty(true);
            }}
          />
        </label>

        <label className="field">
          <span>active-task.md (pekerjaan yang sedang berlangsung)</span>
          <textarea
            rows={5}
            value={activeTaskDraft}
            onChange={(e) => {
              setActiveTaskDraft(e.target.value);
              setDirty(true);
            }}
          />
        </label>

        <div className="form-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setDirty(false);
              onResetActiveTask();
            }}
          >
            Reset Tugas Aktif
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onSave(memoryDraft, activeTaskDraft);
              setDirty(false);
            }}
          >
            Simpan Memori
          </button>
        </div>
      </section>
    </div>
  );
}
