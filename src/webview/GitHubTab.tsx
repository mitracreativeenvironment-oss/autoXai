import { useEffect, useState } from 'react';
import type {
  DiscoveredSshKey,
  GenerateDeployKeyInput,
  GitHubAccessMode,
  GitHubConnectionProfile,
  GitHubSnapshotPayload,
  ImportDeployKeyInput,
  UpdateDeployKeyInput,
} from '../shared/github';

export interface GitHubTabProps {
  snapshot: GitHubSnapshotPayload;
  discoveredKeys: DiscoveredSshKey[] | null;
  selectedKeyPath: string | null;
  busyId: string | null;
  busyAction: string | null;
  notice: { level: 'info' | 'success' | 'error'; message: string } | null;
  onDismissNotice: () => void;
  onClearSelectedKeyPath: () => void;
  onGenerate: (input: GenerateDeployKeyInput) => void;
  onImport: (input: ImportDeployKeyInput) => void;
  onUpdate: (input: UpdateDeployKeyInput) => void;
  onDelete: (id: string) => void;
  onRotate: (id: string) => void;
  onTest: (id: string) => void;
  onCopyPublicKey: (id: string) => void;
  onApplyToWorkspace: (id: string) => void;
  onScanSshDir: () => void;
  onBrowsePrivateKey: () => void;
  onGitAction: (id: string, action: 'clone' | 'fetch' | 'pull' | 'push') => void;
  onOpenDeployKeysPage: (repoUrl: string) => void;
}

type FormMode =
  | { kind: 'generate' }
  | { kind: 'import' }
  | { kind: 'edit'; profile: GitHubConnectionProfile };

export function GitHubTab({
  snapshot,
  discoveredKeys,
  selectedKeyPath,
  busyId,
  busyAction,
  notice,
  onDismissNotice,
  onClearSelectedKeyPath,
  onGenerate,
  onImport,
  onUpdate,
  onDelete,
  onRotate,
  onTest,
  onCopyPublicKey,
  onApplyToWorkspace,
  onScanSshDir,
  onBrowsePrivateKey,
  onGitAction,
  onOpenDeployKeysPage,
}: GitHubTabProps) {
  const [formMode, setFormMode] = useState<FormMode | null>(null);
  const [label, setLabel] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [accessMode, setAccessMode] = useState<GitHubAccessMode>('read-write');
  const [passphrase, setPassphrase] = useState('');
  const [privateKeyPath, setPrivateKeyPath] = useState('');
  const [showScan, setShowScan] = useState(false);

  useEffect(() => {
    if (selectedKeyPath && formMode?.kind === 'import') {
      setPrivateKeyPath(selectedKeyPath);
      onClearSelectedKeyPath();
    }
  }, [selectedKeyPath, formMode, onClearSelectedKeyPath]);

  const openGenerate = () => {
    onDismissNotice();
    setLabel('');
    setRepoUrl(snapshot.workspaceRepoUrl ?? '');
    setAccessMode('read-write');
    setPassphrase('');
    setFormMode({ kind: 'generate' });
  };

  const openImport = (presetPath = '', presetLabel = '') => {
    onDismissNotice();
    setLabel(presetLabel);
    setRepoUrl(snapshot.workspaceRepoUrl ?? '');
    setAccessMode('read-write');
    setPrivateKeyPath(presetPath);
    setFormMode({ kind: 'import' });
  };

  const openEdit = (profile: GitHubConnectionProfile) => {
    onDismissNotice();
    setLabel(profile.label);
    setRepoUrl(profile.repoUrl);
    setAccessMode(profile.accessMode);
    setFormMode({ kind: 'edit', profile });
  };

  const handleSubmit = () => {
    if (!formMode) {
      return;
    }
    if (formMode.kind === 'generate') {
      onGenerate({ label, repoUrl, accessMode, passphrase: passphrase || undefined });
      setFormMode(null);
      return;
    }
    if (formMode.kind === 'import') {
      onImport({ label, repoUrl, privateKeyPath, accessMode });
      setFormMode(null);
      return;
    }
    onUpdate({ id: formMode.profile.id, label, repoUrl, accessMode });
    setFormMode(null);
  };

  const handleScanClick = () => {
    setShowScan(true);
    onScanSshDir();
  };

  return (
    <div className="providers-tab">
      <div className="toolbar">
        <button type="button" className="btn btn-primary" onClick={openGenerate}>
          + Buat Key
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => openImport()}>
          Impor Key
        </button>
      </div>
      <div className="toolbar">
        <button type="button" className="btn btn-small btn-secondary" onClick={handleScanClick}>
          Pindai ~/.ssh/autoxai_*
        </button>
        <span className="muted-text ellipsis">Deploy Key Only (tanpa PAT/OAuth)</span>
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

      {showScan && (
        <section className="card compact-card">
          <div className="card-header">
            <h3 className="section-title no-margin">Kunci Ditemukan di ~/.ssh/</h3>
            <button
              type="button"
              className="icon-close"
              onClick={() => setShowScan(false)}
              aria-label="Tutup"
            >
              ×
            </button>
          </div>
          {discoveredKeys === null ? (
            <p className="muted-text">Memindai direktori SSH...</p>
          ) : discoveredKeys.length === 0 ? (
            <p className="muted-text">Belum ada file kunci berawalan `autoxai_` di ~/.ssh/.</p>
          ) : (
            <div className="detected-list">
              {discoveredKeys.map((k) => (
                <div key={k.privateKeyPath} className="detected-item">
                  <div className="detected-info">
                    <strong>{k.fileName}</strong>
                    <span className="muted-text ellipsis">
                      {k.fingerprint ?? 'Fingerprint tidak terbaca'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-small btn-primary"
                    onClick={() =>
                      openImport(k.privateKeyPath, k.fileName.replace(/^autoxai_|_ed25519$/g, ''))
                    }
                  >
                    {k.alreadyAdded ? 'Pakai Lagi' : 'Impor'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {formMode && (
        <section className="card form-card">
          <div className="card-header">
            <h3 className="card-title">
              {formMode.kind === 'generate'
                ? 'Buat Deploy Key Baru (ed25519)'
                : formMode.kind === 'import'
                  ? 'Impor Deploy Key Lokal'
                  : 'Edit Mapping Repositori'}
            </h3>
            <button
              type="button"
              className="icon-close"
              onClick={() => setFormMode(null)}
              aria-label="Batal"
            >
              ×
            </button>
          </div>

          <label className="field">
            <span>Label Koneksi</span>
            <input
              type="text"
              placeholder="Contoh: Rumah / autoXai"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>

          <label className="field">
            <span>URL Repositori GitHub (SSH / HTTPS / owner/repo)</span>
            <input
              type="text"
              placeholder="git@github.com:owner/repo.git"
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
            />
          </label>

          {formMode.kind === 'import' && (
            <label className="field">
              <span>Path File Private Key</span>
              <div className="pin-row">
                <input
                  type="text"
                  placeholder="C:\Users\...\autoxai_ed25519"
                  value={privateKeyPath}
                  onChange={(e) => setPrivateKeyPath(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-small btn-secondary"
                  onClick={onBrowsePrivateKey}
                >
                  Pilih
                </button>
              </div>
            </label>
          )}

          <label className="field">
            <span>Mode Akses</span>
            <select
              value={accessMode}
              onChange={(e) => setAccessMode(e.target.value as GitHubAccessMode)}
            >
              <option value="read-write">Read / Write (Push dengan konfirmasi wajib)</option>
              <option value="read-only">Read-Only (Clone / Fetch / Pull saja)</option>
            </select>
          </label>

          {formMode.kind === 'generate' && (
            <label className="field">
              <span>Passphrase (opsional, disimpan di SecretStorage)</span>
              <input
                type="password"
                placeholder="Kosongkan untuk tanpa passphrase"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
              />
            </label>
          )}

          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setFormMode(null)}>
              Batal
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busyAction === 'generate'}
              onClick={handleSubmit}
            >
              {formMode.kind === 'generate'
                ? 'Buat Kunci'
                : formMode.kind === 'import'
                  ? 'Impor'
                  : 'Simpan'}
            </button>
          </div>
        </section>
      )}

      {snapshot.connections.length === 0 ? (
        <section className="card empty-card">
          <p className="card-summary">
            Belum ada koneksi Deploy Key GitHub tersimpan. Klik <strong>+ Buat Key</strong> untuk
            membuat kunci baru di <code>~/.ssh/autoxai_*</code> atau klik{' '}
            <strong>Pindai ~/.ssh/autoxai_*</strong> untuk mengimpor kunci yang sudah ada.
          </p>
        </section>
      ) : (
        <section className="provider-list">
          {snapshot.connections.map((conn) => {
            const isWorkspaceMatch =
              Boolean(snapshot.workspaceRepoUrl) &&
              snapshot.workspaceRepoUrl?.toLowerCase() === conn.repoUrl.toLowerCase();
            const isBusy = busyId === conn.id;

            return (
              <article
                key={conn.id}
                className={`card provider-card ${isWorkspaceMatch ? 'provider-active' : ''}`}
              >
                <div className="provider-head">
                  <div className="provider-title-row">
                    <strong className="provider-name">{conn.label}</strong>
                    {isWorkspaceMatch && <span className="badge badge-active">Repo Ini</span>}
                    <span
                      className={`badge ${
                        conn.accessMode === 'read-write' ? 'badge-warn' : 'badge-muted'
                      }`}
                    >
                      {conn.accessMode === 'read-write' ? 'Read/write' : 'Read-only'}
                    </span>
                  </div>
                </div>

                <div className="provider-meta">
                  <span className="ellipsis" title={conn.repoUrl}>
                    {conn.repoUrl}
                  </span>
                </div>
                <div className="provider-meta">
                  <span className="ellipsis" title={conn.fingerprint}>
                    {conn.fingerprint}
                  </span>
                </div>

                {conn.lastTest && (
                  <div
                    className={`test-result compact ${conn.lastTest.ok ? 'test-ok' : 'test-fail'}`}
                  >
                    <span>{conn.lastTest.message}</span>
                  </div>
                )}

                <div className="provider-actions">
                  <button
                    type="button"
                    className="btn btn-small btn-primary"
                    disabled={isBusy}
                    onClick={() => onTest(conn.id)}
                  >
                    {isBusy && busyAction === 'test' ? 'Menguji...' : 'Test'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    onClick={() => onCopyPublicKey(conn.id)}
                  >
                    Salin PubKey
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    onClick={() => onOpenDeployKeysPage(conn.repoUrl)}
                  >
                    GitHub Keys
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    onClick={() => onApplyToWorkspace(conn.id)}
                  >
                    Pakai di Repo
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    disabled={isBusy}
                    onClick={() => onRotate(conn.id)}
                  >
                    Rotasi
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    onClick={() => openEdit(conn)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-danger"
                    onClick={() => onDelete(conn.id)}
                  >
                    Hapus
                  </button>
                </div>

                <div className="provider-actions">
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    disabled={isBusy}
                    onClick={() => onGitAction(conn.id, 'clone')}
                  >
                    Clone
                  </button>
                  {isWorkspaceMatch && (
                    <>
                      <button
                        type="button"
                        className="btn btn-small btn-secondary"
                        disabled={isBusy}
                        onClick={() => onGitAction(conn.id, 'fetch')}
                      >
                        Fetch
                      </button>
                      <button
                        type="button"
                        className="btn btn-small btn-secondary"
                        disabled={isBusy}
                        onClick={() => onGitAction(conn.id, 'pull')}
                      >
                        Pull
                      </button>
                      <button
                        type="button"
                        className="btn btn-small btn-secondary"
                        disabled={isBusy}
                        onClick={() => onGitAction(conn.id, 'push')}
                      >
                        {isBusy && busyAction === 'push' ? 'Push...' : 'Push'}
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
