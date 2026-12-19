import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChatSnapshotPayload, EditorSelectionContext } from '../shared/chat';
import type {
  AppStatusPayload,
  AppTab,
  HostToWebviewMessage,
  ProvidersSnapshotPayload,
  WebviewToHostMessage,
} from '../shared/protocol';
import type {
  DetectedConfigCandidate,
  ProviderInput,
  ProviderTestResult,
} from '../shared/providers';
import { ChatTab } from './ChatTab';
import { ProvidersTab } from './ProvidersTab';

const vscode = acquireVsCodeApi();

function postToHost(message: WebviewToHostMessage): void {
  vscode.postMessage(message);
}

interface TabDef {
  id: Exclude<AppTab, 'providers' | 'chat'>;
  label: string;
  phase: string;
  title: string;
  summary: string;
  highlights: string[];
}

const INFO_TABS: TabDef[] = [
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

const NAV_TABS: Array<{ id: AppTab; label: string }> = [
  { id: 'chat', label: 'Chat' },
  { id: 'providers', label: 'Providers' },
  { id: 'memory', label: 'Memory' },
  { id: 'skills', label: 'Skills' },
  { id: 'github', label: 'GitHub' },
];

export function App() {
  const savedState = useMemo(() => vscode.getState<{ activeTab?: AppTab }>(), []);
  const [activeTab, setActiveTab] = useState<AppTab>(savedState?.activeTab ?? 'chat');
  const [status, setStatus] = useState<AppStatusPayload | null>(null);
  const [providersState, setProvidersState] = useState<ProvidersSnapshotPayload>({
    providers: [],
    activeProviderId: null,
    cooldowns: [],
    failoverEvents: [],
  });
  const [chatSnapshot, setChatSnapshot] = useState<ChatSnapshotPayload>({
    sessions: [],
    activeSession: null,
    isGenerating: false,
  });
  const [editorContext, setEditorContext] = useState<EditorSelectionContext | null>(null);
  const [detectedCandidates, setDetectedCandidates] = useState<DetectedConfigCandidate[] | null>(
    null,
  );
  const [testingProviderId, setTestingProviderId] = useState<string | null>(null);
  const [testingDraft, setTestingDraft] = useState(false);
  const [draftTestResult, setDraftTestResult] = useState<ProviderTestResult | null>(null);
  const [providerNotice, setProviderNotice] = useState<{
    level: 'info' | 'success' | 'error';
    message: string;
    savedProviderId?: string;
  } | null>(null);
  const [chatNotice, setChatNotice] = useState<{
    level: 'info' | 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    const onMessage = (event: MessageEvent<HostToWebviewMessage>) => {
      const msg = event.data;
      switch (msg.type) {
        case 'status':
          setStatus(msg.payload);
          return;
        case 'navigateTab':
          setActiveTab(msg.tab);
          vscode.setState({ activeTab: msg.tab });
          return;
        case 'providers:snapshot':
          setProvidersState(msg.payload);
          return;
        case 'providers:testResult':
          if (msg.target === 'draft') {
            setTestingDraft(false);
            setDraftTestResult(msg.result);
          } else {
            setTestingProviderId(null);
          }
          return;
        case 'providers:detected':
          setDetectedCandidates(msg.candidates);
          return;
        case 'providers:notice':
          setProviderNotice({
            level: msg.level,
            message: msg.message,
            savedProviderId: msg.savedProviderId,
          });
          return;
        case 'chat:snapshot':
          setChatSnapshot(msg.payload);
          return;
        case 'chat:editorContext':
          setEditorContext(msg.context);
          return;
        case 'chat:notice':
          setChatNotice({ level: msg.level, message: msg.message });
          return;
        case 'chat:delta':
          setChatSnapshot((prev) => {
            if (!prev.activeSession || prev.activeSession.id !== msg.sessionId) {
              return prev;
            }
            const nextMessages = prev.activeSession.messages.map((m) => {
              if (m.id !== msg.messageId) {
                return m;
              }
              return {
                ...m,
                content: msg.reset ? msg.chunk : m.content + msg.chunk,
                providerLabel: msg.providerLabel,
                model: msg.model,
                switchedFrom: msg.switchedFrom,
                streaming: true,
              };
            });
            return {
              ...prev,
              isGenerating: true,
              activeSession: { ...prev.activeSession, messages: nextMessages },
            };
          });
          return;
        case 'chat:done':
          setChatSnapshot((prev) => {
            if (!prev.activeSession || prev.activeSession.id !== msg.sessionId) {
              return { ...prev, isGenerating: false };
            }
            const nextMessages = prev.activeSession.messages.map((m) => {
              if (m.id !== msg.messageId) {
                return m;
              }
              return {
                ...m,
                providerLabel: msg.providerLabel ?? m.providerLabel,
                model: msg.model ?? m.model,
                switchedFrom: msg.switchedFrom ?? m.switchedFrom,
                error: msg.error,
                streaming: false,
              };
            });
            return {
              ...prev,
              isGenerating: false,
              activeSession: { ...prev.activeSession, messages: nextMessages },
            };
          });
          return;
      }
    };

    window.addEventListener('message', onMessage);
    postToHost({ type: 'ready' });
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const handleSelectTab = useCallback((tab: AppTab) => {
    setActiveTab(tab);
    vscode.setState({ activeTab: tab });
    if (tab === 'providers') {
      postToHost({ type: 'providers:load' });
    } else if (tab === 'chat') {
      postToHost({ type: 'chat:load' });
    }
  }, []);

  const handleClearDraftTest = useCallback(() => setDraftTestResult(null), []);
  const handleDismissProviderNotice = useCallback(() => setProviderNotice(null), []);
  const handleDismissChatNotice = useCallback(() => setChatNotice(null), []);

  const handleTestSaved = useCallback((id: string) => {
    setTestingProviderId(id);
    postToHost({ type: 'providers:testSaved', id });
  }, []);

  const handleTestDraft = useCallback((input: ProviderInput) => {
    setTestingDraft(true);
    setDraftTestResult(null);
    postToHost({ type: 'providers:testDraft', input });
  }, []);

  const handleDetect = useCallback(() => {
    setDetectedCandidates(null);
    postToHost({ type: 'providers:detect' });
  }, []);

  const hasEnabledProvider = providersState.providers.some((p) => p.enabled);
  const currentInfoTab = INFO_TABS.find((t) => t.id === activeTab) ?? INFO_TABS[0];

  return (
    <div className={`app ${activeTab === 'chat' ? 'app-chat' : ''}`}>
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
        {NAV_TABS.map((tab) => (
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

      <main className={`content ${activeTab === 'chat' ? 'content-chat' : ''}`}>
        {activeTab === 'chat' ? (
          <ChatTab
            snapshot={chatSnapshot}
            editorContext={editorContext}
            hasProvider={hasEnabledProvider}
            activeProviderLabel={status?.activeProviderLabel ?? null}
            activeModel={status?.activeModel ?? null}
            notice={chatNotice}
            onDismissNotice={handleDismissChatNotice}
            onNewSession={() => postToHost({ type: 'chat:newSession' })}
            onSelectSession={(sessionId) => postToHost({ type: 'chat:selectSession', sessionId })}
            onDeleteSession={(sessionId) => postToHost({ type: 'chat:deleteSession', sessionId })}
            onSend={(content, includeSelection) =>
              postToHost({ type: 'chat:send', content, includeSelection })
            }
            onStop={() => postToHost({ type: 'chat:stop' })}
            onCopyCode={(code) => postToHost({ type: 'chat:copyCode', code })}
            onInsertCode={(code) => postToHost({ type: 'chat:insertCode', code })}
            onReplaceCode={(code) => postToHost({ type: 'chat:replaceCode', code })}
            onOpenProviders={() => handleSelectTab('providers')}
          />
        ) : activeTab === 'providers' ? (
          <ProvidersTab
            providers={providersState.providers}
            activeProviderId={providersState.activeProviderId}
            cooldowns={providersState.cooldowns}
            failoverEvents={providersState.failoverEvents}
            detectedCandidates={detectedCandidates}
            testingProviderId={testingProviderId}
            testingDraft={testingDraft}
            draftTestResult={draftTestResult}
            notice={providerNotice}
            onDismissNotice={handleDismissProviderNotice}
            onClearDraftTest={handleClearDraftTest}
            onSave={(input) => postToHost({ type: 'providers:save', input })}
            onDelete={(id) => postToHost({ type: 'providers:delete', id })}
            onSetActive={(id) => postToHost({ type: 'providers:setActive', id })}
            onToggleEnabled={(id, enabled) =>
              postToHost({ type: 'providers:toggleEnabled', id, enabled })
            }
            onMovePriority={(id, direction) =>
              postToHost({ type: 'providers:movePriority', id, direction })
            }
            onTestSaved={handleTestSaved}
            onTestDraft={handleTestDraft}
            onDetect={handleDetect}
            onImportDetected={(candidateId) =>
              postToHost({ type: 'providers:importDetected', candidateId })
            }
            onClearCooldowns={() => postToHost({ type: 'providers:clearCooldowns' })}
          />
        ) : (
          <>
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">{currentInfoTab.title}</h2>
                <span className="phase-pill">{currentInfoTab.phase}</span>
              </div>
              <p className="card-summary">{currentInfoTab.summary}</p>
              <ul className="feature-list">
                {currentInfoTab.highlights.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>

            <section className="card status-card">
              <h3 className="section-title">Status Ekstensi</h3>
              <dl className="status-grid">
                <dt>Workspace</dt>
                <dd title={status?.workspacePath ?? ''}>
                  {status?.workspaceName ?? 'Belum ada folder terbuka'}
                </dd>
                <dt>Provider Aktif</dt>
                <dd>{status?.activeProviderLabel ?? 'Belum dikonfigurasi'}</dd>
                <dt>Model Aktif</dt>
                <dd>{status?.activeModel ?? '-'}</dd>
                <dt>Auto Failover</dt>
                <dd>
                  {status?.autoFailover
                    ? status.isFallbackActive
                      ? 'Aktif (Fallback)'
                      : 'Aktif'
                    : 'Nonaktif'}
                </dd>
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
                  onClick={() => handleSelectTab('providers')}
                >
                  Providers
                </button>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
