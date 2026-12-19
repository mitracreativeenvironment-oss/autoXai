import { useEffect, useMemo, useState } from 'react';
import type {
  AppStatusPayload,
  AppTab,
  HostToWebviewMessage,
  WebviewToHostMessage,
} from '../shared/protocol';

const vscode = acquireVsCodeApi();

function postToHost(message: WebviewToHostMessage): void {
  vscode.postMessage(message);
}

interface TabDef {
  id: AppTab;
  label: string;
  phase: string;
  title: string;
  summary: string;
  highlights: string[];
}

const TABS: TabDef[] = [
  {
    id: 'chat',
    label: 'Chat',
    phase: 'Fase 3',
    title: 'AI Chat untuk Pekerjaan',
    summary:
      'Panel percakapan streaming terintegrasi langsung di sidebar VS Code dengan aksi cepat pada blok kode.',
    highlights: [
      'Streaming response real-time & integrasi auto-failover',
      'Tombol Copy, Insert ke Cursor, dan Replace Selection',
      'Riwayat percakapan lokal & konteks file/seleksi aktif',
    ],
  },
  {
    id: 'providers',
    label: 'Providers',
    phase: 'Fase 2',
    title: 'CRUD Provider AI & Test Koneksi',
    summary:
      'Kelola profil provider AI (OpenAI-compatible / xAI / Grok, Gemini, Anthropic, Ollama) dengan penyimpanan key aman.',
    highlights: [
      'Tambah, lihat, edit, aktif/nonaktif, dan hapus provider',
      'Tombol Test Koneksi API + latency (ms) & auto-fetch model',
      'Auto pindah model (fallback chain) otomatis dengan notifikasi',
    ],
  },
  {
    id: 'memory',
    label: 'Memory',
    phase: 'Fase 4',
    title: 'Smart Memory & Internal Scan',
    summary:
      'Menjaga konteks tugas aktif dan otomatis memindai serta menyiapkan folder .autoxai/ di setiap proyek.',
    highlights: [
      'Auto-update memori saat berganti pekerjaan atau proyek',
      'Auto-init .autoxai/memory/, skills/, dan github.json',
      'Default otomatis memasukkan .autoxai/memory/ ke .gitignore',
    ],
  },
  {
    id: 'skills',
    label: 'Skills',
    phase: 'Fase 4',
    title: 'Skill AI (Markdown)',
    summary:
      'Kumpulan instruksi dan alur kerja khusus berbasis SKILL.md / .autoxai/skills/*.md dengan YAML frontmatter.',
    highlights: [
      'Dukungan skill global dan skill khusus proyek',
      'Aktivasi manual lewat picker atau /skill <nama>',
      'Builder sederhana untuk membuat dan mengedit skill',
    ],
  },
  {
    id: 'github',
    label: 'GitHub',
    phase: 'Fase 5',
    title: 'Koneksi GitHub (Deploy Key Only)',
    summary:
      'Manajemen koneksi SSH Deploy Key per-repositori di ~/.ssh/autoxai_* tanpa PAT atau token OAuth.',
    highlights: [
      'Generate ed25519, impor, salin public key, rotasi, dan hapus',
      'Uji koneksi SSH & isolasi via core.sshCommand / GIT_SSH_COMMAND',
      'Dukung read/fetch/pull serta write/push dengan konfirmasi wajib',
    ],
  },
];

export function App() {
  const savedState = useMemo(() => vscode.getState<{ activeTab?: AppTab }>(), []);
  const [activeTab, setActiveTab] = useState<AppTab>(savedState?.activeTab ?? 'chat');
  const [status, setStatus] = useState<AppStatusPayload | null>(null);

  useEffect(() => {
    const onMessage = (event: MessageEvent<HostToWebviewMessage>) => {
      const msg = event.data;
      if (msg.type === 'status') {
        setStatus(msg.payload);
      } else if (msg.type === 'navigateTab') {
        setActiveTab(msg.tab);
        vscode.setState({ activeTab: msg.tab });
      }
    };

    window.addEventListener('message', onMessage);
    postToHost({ type: 'ready' });
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const handleSelectTab = (tab: AppTab) => {
    setActiveTab(tab);
    vscode.setState({ activeTab: tab });
  };

  const currentTab = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-title">autoXai</span>
          <span className="brand-version">v{status?.version ?? '0.1.0'}</span>
        </div>
        <span className={`conn-badge ${status ? 'conn-ok' : 'conn-wait'}`}>
          {status ? 'Host Terhubung' : 'Memuat...'}
        </span>
      </header>

      <nav className="tab-bar" role="tablist" aria-label="Menu autoXai">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => handleSelectTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <main className="content">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">{currentTab.title}</h2>
            <span className="phase-pill">{currentTab.phase}</span>
          </div>
          <p className="card-summary">{currentTab.summary}</p>
          <ul className="feature-list">
            {currentTab.highlights.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <section className="card status-card">
          <h3 className="section-title">Status Fondasi (Fase 1)</h3>
          <dl className="status-grid">
            <dt>Workspace</dt>
            <dd title={status?.workspacePath ?? ''}>
              {status?.workspaceName ?? 'Belum ada folder terbuka'}
            </dd>
            <dt>Provider Aktif</dt>
            <dd>{status?.activeProviderLabel ?? 'Belum dikonfigurasi'}</dd>
            <dt>Auto Failover</dt>
            <dd>{status?.autoFailover ? 'Aktif' : 'Nonaktif'}</dd>
            <dt>Auto .autoxai/</dt>
            <dd>{status?.autoCreateWorkspaceFolder ? 'Aktif' : 'Nonaktif'}</dd>
            <dt>Gitignore Memory</dt>
            <dd>{status?.gitignoreMemory ? 'Aktif' : 'Nonaktif'}</dd>
          </dl>

          <div className="action-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                postToHost({ type: 'runCommand', command: 'autoxai.showQuickMenu' })
              }
            >
              Menu Cepat
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                postToHost({ type: 'runCommand', command: 'autoxai.rescanWorkspace' })
              }
            >
              Rescan
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
