import { useEffect, useRef, useState } from 'react';
import {
  ALL_PROVIDER_CAPABILITIES,
  PROVIDER_PRESETS,
  inferDefaultCapabilities,
  inferDefaultRole,
  type DetectedConfigCandidate,
  type FailoverEvent,
  type ProviderCapability,
  type ProviderCooldownInfo,
  type ProviderFailoverStats,
  type ProviderInput,
  type ProviderProfile,
  type ProviderRole,
  type ProviderTestResult,
  type ProviderType,
} from '../shared/providers';

export interface ProvidersTabProps {
  providers: ProviderProfile[];
  activeProviderId: string | null;
  cooldowns: ProviderCooldownInfo[];
  failoverEvents: FailoverEvent[];
  stats: ProviderFailoverStats[];
  detectedCandidates: DetectedConfigCandidate[] | null;
  testingProviderId: string | null;
  testingDraft: boolean;
  draftTestResult: ProviderTestResult | null;
  notice: { level: 'info' | 'success' | 'error'; message: string; savedProviderId?: string } | null;
  onDismissNotice: () => void;
  onClearDraftTest: () => void;
  onSave: (input: ProviderInput) => void;
  onDelete: (id: string) => void;
  onSetActive: (id: string) => void;
  onToggleEnabled: (id: string, enabled: boolean) => void;
  onMovePriority: (id: string, direction: 'up' | 'down') => void;
  onTestSaved: (id: string) => void;
  onTestDraft: (input: ProviderInput) => void;
  onDetect: () => void;
  onImportDetected: (candidateId: string) => void;
  onClearCooldowns: () => void;
  onResetStats: () => void;
  onBackupData: () => void;
  onRestoreData: () => void;
}

interface FormState {
  id?: string;
  presetId: string;
  label: string;
  type: ProviderType;
  baseUrl: string;
  apiKey: string;
  clearApiKey: boolean;
  hasExistingKey: boolean;
  existingKeyHint?: string;
  defaultModel: string;
  models: string[];
  enabled: boolean;
  timeoutSec: string;
  customHeadersText: string;
  capabilities: ProviderCapability[];
  role: ProviderRole;
}

function emptyForm(presetId = 'xai-grok'): FormState {
  const preset = PROVIDER_PRESETS.find((p) => p.id === presetId) ?? PROVIDER_PRESETS[0];
  return {
    presetId: preset.id,
    label: preset.id === 'custom-openai' ? '' : preset.label,
    type: preset.type,
    baseUrl: preset.baseUrl,
    apiKey: '',
    clearApiKey: false,
    hasExistingKey: false,
    defaultModel: preset.defaultModel,
    models: preset.defaultModel ? [preset.defaultModel] : [],
    enabled: true,
    timeoutSec: preset.type === 'ollama' ? '180' : '30',
    customHeadersText: '',
    capabilities:
      preset.defaultCapabilities ?? inferDefaultCapabilities(preset.type, preset.defaultModel),
    role: preset.defaultRole ?? inferDefaultRole(preset.type, preset.defaultModel),
  };
}

function formFromProfile(profile: ProviderProfile): FormState {
  const headerLines = Object.entries(profile.customHeaders)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
  return {
    id: profile.id,
    presetId: 'custom-openai',
    label: profile.label,
    type: profile.type,
    baseUrl: profile.baseUrl,
    apiKey: '',
    clearApiKey: false,
    hasExistingKey: profile.hasApiKey,
    existingKeyHint: profile.apiKeyHint,
    defaultModel: profile.defaultModel,
    models: profile.models,
    enabled: profile.enabled,
    timeoutSec: String(Math.round(profile.timeoutMs / 1000)),
    customHeadersText: headerLines,
    capabilities: profile.capabilities,
    role: profile.role,
  };
}

function parseHeadersText(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    const idx = line.indexOf(':');
    if (idx <= 0) {
      continue;
    }
    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1).trim();
    if (key && value) {
      result[key] = value;
    }
  }
  return result;
}

function toProviderInput(form: FormState): ProviderInput {
  const parsedSec = Number(form.timeoutSec);
  const timeoutMs = Number.isFinite(parsedSec) && parsedSec > 0 ? parsedSec * 1000 : 30_000;
  return {
    id: form.id,
    label: form.label,
    type: form.type,
    baseUrl: form.baseUrl,
    apiKey: form.apiKey.trim() ? form.apiKey.trim() : undefined,
    clearApiKey: form.clearApiKey,
    defaultModel: form.defaultModel,
    models: form.models,
    enabled: form.enabled,
    timeoutMs,
    customHeaders: parseHeadersText(form.customHeadersText),
    capabilities: form.capabilities.length > 0 ? form.capabilities : ['text'],
    role: form.role,
  };
}

const TYPE_LABELS: Record<ProviderType, string> = {
  'openai-compatible': 'OpenAI-Compatible',
  gemini: 'Gemini Native',
  anthropic: 'Anthropic Native',
  ollama: 'Ollama Lokal',
};

export function ProvidersTab({
  providers,
  activeProviderId,
  cooldowns,
  failoverEvents,
  stats,
  detectedCandidates,
  testingProviderId,
  testingDraft,
  draftTestResult,
  notice,
  onDismissNotice,
  onClearDraftTest,
  onSave,
  onDelete,
  onSetActive,
  onToggleEnabled,
  onMovePriority,
  onTestSaved,
  onTestDraft,
  onDetect,
  onImportDetected,
  onClearCooldowns,
  onResetStats,
  onBackupData,
  onRestoreData,
}: ProvidersTabProps) {
  const [form, setForm] = useState<FormState | null>(null);
  const [showDetected, setShowDetected] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const lastClosedSaveIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (
      notice?.level === 'success' &&
      notice.savedProviderId &&
      notice.savedProviderId !== lastClosedSaveIdRef.current
    ) {
      lastClosedSaveIdRef.current = notice.savedProviderId;
      setForm(null);
      onClearDraftTest();
    }
  }, [notice, onClearDraftTest]);

  useEffect(() => {
    if (!draftTestResult || !draftTestResult.ok || !form) {
      return;
    }
    if (draftTestResult.models.length === 0) {
      return;
    }
    setForm((prev) => {
      if (!prev) {
        return prev;
      }
      const merged = Array.from(new Set([...prev.models, ...draftTestResult.models]));
      return {
        ...prev,
        models: merged,
        defaultModel: prev.defaultModel || draftTestResult.models[0],
      };
    });
  }, [draftTestResult]);

  const cooldownMap = new Map(cooldowns.map((c) => [c.providerId, c]));

  const handleOpenCreate = () => {
    onClearDraftTest();
    onDismissNotice();
    setForm(emptyForm('xai-grok'));
  };

  const handleOpenEdit = (profile: ProviderProfile) => {
    onClearDraftTest();
    onDismissNotice();
    setForm(formFromProfile(profile));
  };

  const handlePresetChange = (presetId: string) => {
    onClearDraftTest();
    const preset = PROVIDER_PRESETS.find((p) => p.id === presetId);
    if (!preset) {
      return;
    }
    setForm((prev) =>
      prev
        ? {
            ...prev,
            presetId: preset.id,
            label: preset.id === 'custom-openai' ? prev.label : preset.label,
            type: preset.type,
            baseUrl: preset.baseUrl,
            defaultModel: preset.defaultModel,
            models: preset.defaultModel ? [preset.defaultModel] : [],
            timeoutSec: preset.type === 'ollama' ? '180' : prev.timeoutSec,
            capabilities:
              preset.defaultCapabilities ??
              inferDefaultCapabilities(preset.type, preset.defaultModel),
            role: preset.defaultRole ?? inferDefaultRole(preset.type, preset.defaultModel),
          }
        : emptyForm(presetId),
    );
  };

  const handleDetectClick = () => {
    setShowDetected(true);
    onDetect();
  };

  const isOllama = form?.type === 'ollama';

  return (
    <div className="providers-tab">
      <div className="toolbar">
        <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
          + Tambah Provider
        </button>
        <button type="button" className="btn btn-secondary" onClick={handleDetectClick}>
          Deteksi Otomatis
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

      {showDetected && (
        <section className="card compact-card">
          <div className="card-header">
            <h3 className="section-title no-margin">Quick Setup — Auto-Detect</h3>
            <button
              type="button"
              className="icon-close"
              onClick={() => setShowDetected(false)}
              aria-label="Tutup hasil deteksi"
            >
              ×
            </button>
          </div>
          {detectedCandidates === null ? (
                      <p className="muted-text">
                        Memindai provider tersimpan, env var/.env, Ollama, dan server lokal (LM Studio,
                        llama.cpp, vLLM)...
                      </p>
                    ) : detectedCandidates.length === 0 ? (
                      <p className="muted-text">
                        Tidak ditemukan provider/key atau server lokal. Tambah provider secara manual, atau
                        pastikan Ollama/LM Studio/llama.cpp berjalan.
                      </p>
                    ) : (
                      <div className="detected-list">
                        {detectedCandidates.map((c) => (
                          <div key={c.candidateId} className="detected-item">
                            <div className="detected-info">
                              <strong>{c.label}</strong>
                              {c.alreadyExists && <span className="badge badge-muted">sudah ada</span>}
                              {c.enabled === false && <span className="badge badge-muted">nonaktif</span>}
                              <span className="muted-text">{c.source}</span>
                              <span className="muted-text">
                                {c.baseUrl}
                                {c.keyHint
                                  ? ` · Key ${c.keyHint}`
                                  : c.requiresApiKey
                                    ? ' · Perlu API key'
                                    : ' · Tanpa key'}
                              </span>
                              {c.models && c.models.length > 0 && (
                                <span className="muted-text">
                                  {c.models.length} model · {c.models.slice(0, 3).join(', ')}
                                  {c.models.length > 3 ? ` +${c.models.length - 3}` : ''}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              className="btn btn-small btn-primary"
                              onClick={() => onImportDetected(c.candidateId)}
                            >
                              {c.alreadyExists
                                ? c.models && c.models.length > 0
                                  ? `Perbarui (${c.models.length} model)`
                                  : 'Impor Ulang'
                                : `Impor${c.models && c.models.length > 0 ? ` (${c.models.length} model)` : ''}`}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
        </section>
      )}

      {form && (
        <section className="card form-card">
          <div className="card-header">
            <h3 className="card-title">{form.id ? 'Edit Provider AI' : 'Tambah Provider AI'}</h3>
            <button
              type="button"
              className="icon-close"
              onClick={() => {
                setForm(null);
                onClearDraftTest();
              }}
              aria-label="Batal"
            >
              ×
            </button>
          </div>

          {!form.id && (
            <label className="field">
              <span>Preset</span>
              <select
                value={form.presetId}
                onChange={(e) => handlePresetChange(e.target.value)}
              >
                {PROVIDER_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="field">
            <span>Nama Provider</span>
            <input
              type="text"
              placeholder="Contoh: xAI Kerja"
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
            />
          </label>

          <label className="field">
            <span>Tipe Adapter</span>
            <select
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value as ProviderType })}
            >
              {(Object.keys(TYPE_LABELS) as ProviderType[]).map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Base URL</span>
            <input
              type="url"
              placeholder="https://api.x.ai/v1"
              value={form.baseUrl}
              onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
            />
          </label>

          <label className="field">
            <span>
              API Key {isOllama ? '(opsional untuk Ollama)' : '(disimpan di SecretStorage)'}
            </span>
            <input
              type="password"
              placeholder={
                form.hasExistingKey
                  ? `Tersimpan (${form.existingKeyHint ?? '••••'}) — kosongkan untuk mempertahankan`
                  : isOllama
                    ? 'Opsional'
                    : 'Masukkan API key...'
              }
              disabled={form.clearApiKey}
              value={form.apiKey}
              onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
            />
          </label>

          {form.id && form.hasExistingKey && (
            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={form.clearApiKey}
                onChange={(e) =>
                  setForm({ ...form, clearApiKey: e.target.checked, apiKey: '' })
                }
              />
              <span>Hapus API key tersimpan</span>
            </label>
          )}

          <label className="field">
            <span>Model Default</span>
            <input
              type="text"
              list="autoxai-model-options"
              placeholder="Contoh: grok-3-mini"
              value={form.defaultModel}
              onChange={(e) => setForm({ ...form, defaultModel: e.target.value })}
            />
            {form.models.length > 0 && (
              <select
                aria-label="Pilih dari daftar model tersedia"
                value={form.models.includes(form.defaultModel) ? form.defaultModel : ''}
                onChange={(e) => {
                  if (e.target.value) {
                    setForm({ ...form, defaultModel: e.target.value });
                  }
                }}
              >
                <option value="">-- Pilih cepat dari {form.models.length} model --</option>
                {form.models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}
            <datalist id="autoxai-model-options">
              {form.models.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </label>

          <label className="field">
            <span>Timeout (detik)</span>
            <input
              type="number"
              min={3}
              max={600}
              value={form.timeoutSec}
              onChange={(e) => setForm({ ...form, timeoutSec: e.target.value })}
            />
          </label>

          <label className="field">
            <span>Custom Headers (opsional, satu `Key: Value` per baris)</span>
            <textarea
              rows={2}
              placeholder="HTTP-Referer: https://example.com"
              value={form.customHeadersText}
              onChange={(e) => setForm({ ...form, customHeadersText: e.target.value })}
            />
          </label>

          <label className="field">
            <span>Peran Model (Multi-Agent)</span>
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as ProviderRole })}
            >
              <option value="orchestrator">Orchestrator (Koordinator)</option>
              <option value="worker">Worker (Spesialis)</option>
            </select>
          </label>

          <div className="field">
            <span>Kemampuan Model (Conditional Routing)</span>
            <div className="context-chip-row">
              {ALL_PROVIDER_CAPABILITIES.map((cap) => {
                const checked = form.capabilities.includes(cap);
                return (
                  <label key={cap} className="checkbox-field cap-checkbox">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? Array.from(new Set([...form.capabilities, cap]))
                          : form.capabilities.filter((c) => c !== cap);
                        setForm({ ...form, capabilities: next });
                      }}
                    />
                    <span>{cap}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
            />
            <span>Aktifkan dalam rantai auto pindah model (failover)</span>
          </label>

          {draftTestResult && (
            <div className={`test-result ${draftTestResult.ok ? 'test-ok' : 'test-fail'}`}>
              <strong>{draftTestResult.ok ? 'Berhasil' : 'Gagal'}</strong>
              <span> · {draftTestResult.message}</span>
            </div>
          )}

          <div className="form-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={testingDraft}
              onClick={() => onTestDraft(toProviderInput(form))}
            >
              {testingDraft ? 'Menguji...' : 'Test Koneksi'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onSave(toProviderInput(form))}
            >
              Simpan
            </button>
          </div>
        </section>
      )}

      {providers.length === 0 ? (
        <section className="card empty-card">
          <p className="card-summary">
            Belum ada provider AI tersimpan. Klik <strong>+ Tambah Provider</strong> atau{' '}
            <strong>Deteksi Otomatis</strong> untuk mulai.
          </p>
        </section>
      ) : (
        <section className="provider-list">
          {providers.map((p, index) => {
            const isActive = p.id === activeProviderId;
            const cooldown = cooldownMap.get(p.id);
            const cooldownSec = cooldown
              ? Math.max(1, Math.ceil((cooldown.untilTimestamp - Date.now()) / 1000))
              : 0;
            const isTesting = testingProviderId === p.id;

            return (
              <article
                key={p.id}
                className={`card provider-card ${isActive ? 'provider-active' : ''} ${
                  !p.enabled ? 'provider-disabled' : ''
                }`}
              >
                <div className="provider-head">
                  <div className="provider-title-row">
                    <span className="priority-tag">#{index + 1}</span>
                    <strong className="provider-name">{p.label}</strong>
                    {isActive && <span className="badge badge-active">Aktif</span>}
                    {cooldown && (
                      <span className="badge badge-warn" title={cooldown.reason}>
                        Cooldown {cooldownSec}d
                      </span>
                    )}
                    {!p.enabled && <span className="badge badge-muted">Nonaktif</span>}
                  </div>
                  <div className="reorder-btns">
                    <button
                      type="button"
                      className="mini-btn"
                      disabled={index === 0}
                      title="Naikkan prioritas fallback"
                      onClick={() => onMovePriority(p.id, 'up')}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      disabled={index === providers.length - 1}
                      title="Turunkan prioritas fallback"
                      onClick={() => onMovePriority(p.id, 'down')}
                    >
                      ↓
                    </button>
                  </div>
                </div>

                <div className="provider-meta">
                  <span>{TYPE_LABELS[p.type]}</span>
                  <span>·</span>
                  <span>{p.defaultModel || 'Model belum dipilih'}</span>
                </div>
                <div className="provider-meta">
                  <span className="ellipsis" title={p.baseUrl}>
                    {p.baseUrl}
                  </span>
                  <span>·</span>
                  <span>
                    {p.hasApiKey ? `Key ${p.apiKeyHint ?? 'tersimpan'}` : 'Tanpa key'}
                  </span>
                </div>

                <div className="context-chip-row">
                  <span className="badge badge-muted">{p.role}</span>
                  {p.capabilities.map((cap) => (
                    <span key={cap} className="badge cap-badge">
                      {cap}
                    </span>
                  ))}
                </div>

                {p.lastTest && (
                  <div
                    className={`test-result compact ${p.lastTest.ok ? 'test-ok' : 'test-fail'}`}
                  >
                    <span>
                      {p.lastTest.ok
                        ? `Terhubung · ${p.lastTest.latencyMs} ms`
                        : `Gagal${p.lastTest.statusCode ? ` (${p.lastTest.statusCode})` : ''} · ${p.lastTest.message}`}
                    </span>
                  </div>
                )}

                {p.lastTest?.ok &&
                  p.lastTest.models.length > 0 &&
                  p.defaultModel &&
                  !p.lastTest.models.includes(p.defaultModel) && (
                    <div className="test-result compact test-fail">
                      <span>
                        Model &quot;{p.defaultModel}&quot; tidak ada di daftar model API — klik
                        Edit untuk memilih model yang tersedia.
                      </span>
                    </div>
                  )}

                <div className="provider-actions">
                  {!isActive && (
                    <button
                      type="button"
                      className="btn btn-small btn-primary"
                      onClick={() => onSetActive(p.id)}
                    >
                      Pakai
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    disabled={isTesting}
                    onClick={() => onTestSaved(p.id)}
                  >
                    {isTesting ? 'Menguji...' : 'Test'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    onClick={() => handleOpenEdit(p)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    onClick={() => onToggleEnabled(p.id, !p.enabled)}
                  >
                    {p.enabled ? 'Jeda' : 'Aktifkan'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-danger"
                    onClick={() => onDelete(p.id)}
                  >
                    Hapus
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {stats.length > 0 && (
        <section className="card compact-card">
          <div className="card-header">
            <h3 className="section-title no-margin">Statistik Reliabilitas</h3>
            <button
              type="button"
              className="btn btn-small btn-secondary"
              onClick={onResetStats}
            >
              Reset
            </button>
          </div>
          <div className="stats-list">
            {stats.map((st) => (
              <div key={st.providerId} className="stats-row">
                <strong className="ellipsis">{st.label}</strong>
                <span className="muted-text">
                  ✓{st.successCount} · ✕{st.failureCount} · ⇄{st.failoverOutCount}
                  {st.avgLatencyMs > 0 ? ` · ${st.avgLatencyMs}ms` : ''}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {(cooldowns.length > 0 || failoverEvents.length > 0) && (
        <section className="card compact-card">
          <div className="card-header">
            <button
              type="button"
              className="link-btn"
              onClick={() => setShowLogs((prev) => !prev)}
            >
              {showLogs ? '▾' : '▸'} Log Failover ({failoverEvents.length})
            </button>
            {cooldowns.length > 0 && (
              <button
                type="button"
                className="btn btn-small btn-secondary"
                onClick={onClearCooldowns}
              >
                Reset Cooldown
              </button>
            )}
          </div>
          {showLogs && (
            <ul className="failover-log">
              {failoverEvents.map((ev) => (
                <li key={ev.id}>
                  <strong>{ev.fromLabel}</strong>
                  {ev.toLabel ? ` → ${ev.toLabel}` : ' (tidak ada cadangan)'}
                  <div className="muted-text">
                    {new Date(ev.timestamp).toLocaleTimeString()} · {ev.reason}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="card compact-card">
        <h3 className="section-title">Backup &amp; Restore Terenkripsi (.axbk)</h3>
        <p className="muted-text">
          Mencakup provider, API key, memory, skill, dan koneksi/key SSH GitHub (AES-256-GCM +
          passphrase) untuk dipindahkan ke perangkat lain.
        </p>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onBackupData}>
            Backup (.axbk)
          </button>
          <button type="button" className="btn btn-primary" onClick={onRestoreData}>
            Restore (.axbk)
          </button>
        </div>
      </section>
    </div>
  );
}
