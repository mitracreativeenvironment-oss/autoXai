import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  SkillDefinition,
  SkillInput,
  SkillScope,
  SkillsSnapshotPayload,
} from '../shared/workspace';

export interface SkillsTabProps {
  snapshot: SkillsSnapshotPayload;
  hasWorkspace: boolean;
  notice: { level: 'info' | 'success' | 'error'; message: string } | null;
  onDismissNotice: () => void;
  onSave: (input: SkillInput) => void;
  onDelete: (id: string) => void;
  onToggleActive: (id: string, active: boolean) => void;
  onSetAllActive: (active: boolean) => void;
  onOpenFile: (id: string) => void;
  onRestoreDefaults: () => void;
}

type SkillFilter = 'all' | 'active' | 'workspace' | 'global';

const PAGE_SIZE = 40;

interface SkillFormState {
  id?: string;
  scope: SkillScope;
  name: string;
  description: string;
  tagsText: string;
  body: string;
}

function emptySkillForm(hasWorkspace: boolean): SkillFormState {
  return {
    scope: hasWorkspace ? 'workspace' : 'global',
    name: '',
    description: '',
    tagsText: '',
    body: '# Instruksi\nJelaskan langkah kerja, aturan, dan format jawaban yang diinginkan.',
  };
}

function fromSkill(skill: SkillDefinition): SkillFormState {
  return {
    id: skill.id,
    scope: skill.scope,
    name: skill.name,
    description: skill.description,
    tagsText: skill.tags.join(', '),
    body: skill.body,
  };
}

export function SkillsTab({
  snapshot,
  hasWorkspace,
  notice,
  onDismissNotice,
  onSave,
  onDelete,
  onToggleActive,
  onSetAllActive,
  onOpenFile,
  onRestoreDefaults,
}: SkillsTabProps) {
  const [form, setForm] = useState<SkillFormState | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SkillFilter>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const lastNoticeRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (notice?.level === 'success' && notice.message !== lastNoticeRef.current) {
      lastNoticeRef.current = notice.message;
      setForm(null);
    }
  }, [notice]);

  const suggestedSet = useMemo(
    () => new Set(snapshot.suggestedSkillIds),
    [snapshot.suggestedSkillIds],
  );

  const filteredSkills = useMemo(() => {
    const q = query.trim().toLowerCase();
    return snapshot.skills.filter((skill) => {
      if (filter === 'active' && !skill.active) {
        return false;
      }
      if (filter === 'workspace' && skill.scope !== 'workspace') {
        return false;
      }
      if (filter === 'global' && skill.scope !== 'global') {
        return false;
      }
      if (!q) {
        return true;
      }
      const hay = `${skill.name} ${skill.slug} ${skill.description} ${skill.tags.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [snapshot.skills, query, filter]);

  const displayedSkills = filteredSkills.slice(0, visibleCount);
  const activeCount = snapshot.skills.filter((s) => s.active).length;

  const handleSubmit = () => {
    if (!form) {
      return;
    }
    const tags = form.tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    onSave({
      id: form.id,
      scope: form.scope,
      name: form.name,
      description: form.description,
      tags,
      body: form.body,
    });
  };

  return (
    <div className="providers-tab">
      <div className="toolbar">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            onDismissNotice();
            setForm(emptySkillForm(hasWorkspace));
          }}
        >
          + Buat Skill Baru
        </button>
        <button type="button" className="btn btn-secondary" onClick={onRestoreDefaults}>
          Pulihkan Dasar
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

      {form && (
        <section className="card form-card">
          <div className="card-header">
            <h3 className="card-title">{form.id ? 'Edit Skill AI' : 'Skill Builder'}</h3>
            <button
              type="button"
              className="icon-close"
              onClick={() => setForm(null)}
              aria-label="Batal"
            >
              ×
            </button>
          </div>

          <label className="field">
            <span>Cakupan (Scope)</span>
            <select
              value={form.scope}
              disabled={Boolean(form.id)}
              onChange={(e) => setForm({ ...form, scope: e.target.value as SkillScope })}
            >
              <option value="workspace" disabled={!hasWorkspace}>
                Proyek (.autoxai/skills/)
              </option>
              <option value="global">Global (semua proyek)</option>
            </select>
          </label>

          <label className="field">
            <span>Nama Skill</span>
            <input
              type="text"
              placeholder="Contoh: code-review"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>

          <label className="field">
            <span>Deskripsi Singkat</span>
            <input
              type="text"
              placeholder="Meninjau bug, keamanan, dan kualitas kode"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </label>

          <label className="field">
            <span>Tags (opsional, pisahkan koma)</span>
            <input
              type="text"
              placeholder="typescript, review, security"
              value={form.tagsText}
              onChange={(e) => setForm({ ...form, tagsText: e.target.value })}
            />
          </label>

          <label className="field">
            <span>Isi Instruksi (Markdown)</span>
            <textarea
              rows={6}
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
            />
          </label>

          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setForm(null)}>
              Batal
            </button>
            <button type="button" className="btn btn-primary" onClick={handleSubmit}>
              Simpan SKILL.md
            </button>
          </div>
        </section>
      )}

      {snapshot.skills.length > 0 && (
        <section className="card compact-card">
          <input
            type="search"
            className="pin-input"
            style={{ width: '100%', marginBottom: 6 }}
            placeholder={`Cari dari ${snapshot.skills.length} skill (nama, deskripsi, tag)...`}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
          />
          <div className="context-chip-row">
            <button
              type="button"
              className={`skill-chip ${filter === 'all' ? 'active' : ''}`}
              onClick={() => {
                setFilter('all');
                setVisibleCount(PAGE_SIZE);
              }}
            >
              Semua ({snapshot.skills.length})
            </button>
            <button
              type="button"
              className={`skill-chip ${filter === 'active' ? 'active' : ''}`}
              onClick={() => {
                setFilter('active');
                setVisibleCount(PAGE_SIZE);
              }}
            >
              Aktif ({activeCount})
            </button>
            <button
              type="button"
              className={`skill-chip ${filter === 'workspace' ? 'active' : ''}`}
              onClick={() => {
                setFilter('workspace');
                setVisibleCount(PAGE_SIZE);
              }}
            >
              Proyek
            </button>
            <button
              type="button"
              className={`skill-chip ${filter === 'global' ? 'active' : ''}`}
              onClick={() => {
                setFilter('global');
                setVisibleCount(PAGE_SIZE);
              }}
            >
              Global
            </button>
          </div>
          <div className="context-chip-row" style={{ marginTop: 6 }}>
            <button
              type="button"
              className="btn btn-small btn-primary"
              disabled={activeCount === snapshot.skills.length}
              onClick={() => onSetAllActive(true)}
            >
              Aktifkan Semua ({snapshot.skills.length})
            </button>
            <button
              type="button"
              className="btn btn-small btn-secondary"
              disabled={activeCount === 0}
              onClick={() => onSetAllActive(false)}
            >
              Nonaktifkan Semua
            </button>
          </div>
          <p className="muted-text" style={{ marginTop: 6 }}>
            Menampilkan {displayedSkills.length} dari {filteredSkills.length} skill cocok
          </p>
        </section>
      )}

      {filteredSkills.length === 0 ? (
        <section className="card empty-card">
          <p className="card-summary">
            {snapshot.skills.length === 0 ? (
              <>
                Belum ada Skill AI. Klik <strong>+ Buat Skill Baru</strong> atau{' '}
                <strong>Pulihkan Dasar</strong> untuk memuat skill bawaan.
              </>
            ) : (
              'Tidak ada skill yang cocok dengan pencarian/filter.'
            )}
          </p>
        </section>
      ) : (
        <section className="provider-list">
          {displayedSkills.map((skill) => {
            const isSuggested = suggestedSet.has(skill.id);
            return (
              <article
                key={skill.id}
                className={`card provider-card ${skill.active ? 'provider-active' : ''}`}
              >
                <div className="provider-head">
                  <label className="checkbox-field skill-toggle">
                    <input
                      type="checkbox"
                      checked={skill.active}
                      onChange={(e) => onToggleActive(skill.id, e.target.checked)}
                    />
                    <strong className="provider-name">{skill.name}</strong>
                  </label>
                  <div className="badge-row">
                    {isSuggested && <span className="badge badge-warn">Disarankan</span>}
                    <span className="badge badge-muted">
                      {skill.scope === 'workspace' ? 'Proyek' : 'Global'}
                    </span>
                  </div>
                </div>

                <p className="muted-text">{skill.description}</p>
                <div className="provider-meta">
                  <code className="inline-code">/skill {skill.slug}</code>
                  {skill.tags.length > 0 && <span>· {skill.tags.join(', ')}</span>}
                </div>

                <div className="provider-actions">
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    onClick={() => {
                      onDismissNotice();
                      setForm(fromSkill(skill));
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    onClick={() => onOpenFile(skill.id)}
                  >
                    Buka File
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-danger"
                    onClick={() => onDelete(skill.id)}
                  >
                    Hapus
                  </button>
                </div>
              </article>
            );
          })}

          {filteredSkills.length > displayedSkills.length && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
            >
              Tampilkan lebih banyak ({filteredSkills.length - displayedSkills.length} tersisa)
            </button>
          )}
        </section>
      )}
    </div>
  );
}
