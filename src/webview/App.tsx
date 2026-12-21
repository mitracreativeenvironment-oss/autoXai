import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ChatSnapshotPayload,
  ChatVideoAttachment,
  EditorSelectionContext,
} from '../shared/chat';
import type { DiscoveredSshKey, GitHubSnapshotPayload } from '../shared/github';
import type {
  AppStatusPayload,
  AppTab,
  HostToWebviewMessage,
  ProvidersSnapshotPayload,
  AudioBackendStatus,
  AudioGenerateRequest,
  AudioJobPayload,
  VideoBackendStatus,
  VideoGenerateRequest,
  VideoJobPayload,
  WebviewToHostMessage,
} from '../shared/protocol';
import type {
  DetectedConfigCandidate,
  ProviderInput,
  ProviderTestResult,
} from '../shared/providers';
import type { SkillsSnapshotPayload, TaskMemorySnapshot } from '../shared/workspace';
import { ChatTab } from './ChatTab';
import { GitHubTab } from './GitHubTab';
import { MemoryTab } from './MemoryTab';
import { ProvidersTab } from './ProvidersTab';
import { SkillsTab } from './SkillsTab';
import { AudioTab } from './AudioTab';
import { VideoTab } from './VideoTab';

const vscode = acquireVsCodeApi();

function postToHost(message: WebviewToHostMessage): void {
  vscode.postMessage(message);
}

const NAV_TABS: Array<{ id: AppTab; label: string }> = [
  { id: 'chat', label: 'Chat' },
  { id: 'video', label: 'Video' },
  { id: 'audio', label: 'Audio' },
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
    stats: [],
  });
  const [chatSnapshot, setChatSnapshot] = useState<ChatSnapshotPayload>({
    sessions: [],
    activeSession: null,
    isGenerating: false,
  });
  const [editorContext, setEditorContext] = useState<EditorSelectionContext | null>(null);
  const [fileSuggestions, setFileSuggestions] = useState<string[]>([]);
  const [selectedVideo, setSelectedVideo] = useState<ChatVideoAttachment | null>(null);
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
  const [videoJobs, setVideoJobs] = useState<VideoJobPayload[]>([]);
  const [videoBackend, setVideoBackend] = useState<VideoBackendStatus>({
    available: false,
    providerId: null,
    message: 'Memuat status backend video...',
  });
  const [videoNotice, setVideoNotice] = useState<{
    level: 'info' | 'success' | 'error';
    message: string;
  } | null>(null);
  const [pendingVideoPrompt, setPendingVideoPrompt] = useState<string | null>(
    null,
  );
  const [videoPreview, setVideoPreview] = useState<{
    jobId: string;
    src: string;
    fileName: string;
    mimeType: string;
  } | null>(null);
  const [audioJobs, setAudioJobs] = useState<AudioJobPayload[]>([]);
  const [audioBackend, setAudioBackend] = useState<AudioBackendStatus>({
    available: false,
    providerId: null,
    message: 'Memuat status backend audio...',
  });
  const [audioNotice, setAudioNotice] = useState<{
    level: 'info' | 'success' | 'error';
    message: string;
  } | null>(null);
  const [pendingAudioPrompt, setPendingAudioPrompt] = useState<string | null>(
    null,
  );
  const [audioPreview, setAudioPreview] = useState<{
    jobId: string;
    src: string;
    fileName: string;
    mimeType: string;
  } | null>(null);
  const [memorySnapshot, setMemorySnapshot] = useState<TaskMemorySnapshot>({
    workspaceName: null,
    workspacePath: null,
    paused: false,
    memoryContent: '',
    activeTaskContent: '',
    pinnedNotes: [],
    lastUpdatedAt: null,
    lastScan: null,
    isSummarizing: false,
  });
  const [memoryNotice, setMemoryNotice] = useState<{
    level: 'info' | 'success' | 'error';
    message: string;
  } | null>(null);
  const [skillsSnapshot, setSkillsSnapshot] = useState<SkillsSnapshotPayload>({
    skills: [],
    activeSkillIds: [],
    suggestedSkillIds: [],
  });
  const [skillsNotice, setSkillsNotice] = useState<{
    level: 'info' | 'success' | 'error';
    message: string;
  } | null>(null);
  const [githubSnapshot, setGithubSnapshot] = useState<GitHubSnapshotPayload>({
    connections: [],
    workspaceRepoUrl: null,
    workspaceBranch: null,
    sshDirPath: '',
  });
  const [discoveredKeys, setDiscoveredKeys] = useState<DiscoveredSshKey[] | null>(null);
  const [selectedKeyPath, setSelectedKeyPath] = useState<string | null>(null);
  const [githubBusyId, setGithubBusyId] = useState<string | null>(null);
  const [githubBusyAction, setGithubBusyAction] = useState<string | null>(null);
  const [githubNotice, setGithubNotice] = useState<{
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
        case 'chat:fileSuggestions':
          setFileSuggestions(msg.files);
          return;
        case 'chat:selectedVideo':
          setSelectedVideo(msg.video);
          return;
        case 'chat:notice':
          setChatNotice({ level: msg.level, message: msg.message });
          return;
        case 'video:prompt':
          setPendingVideoPrompt(msg.prompt);
          setActiveTab('video');
          vscode.setState({ activeTab: 'video' });
          return;
        case 'video:jobs':
          setVideoJobs(msg.payload.jobs);
          setVideoBackend(msg.payload.backend);
          return;
        case 'video:progress':
          setVideoJobs((prev) =>
            prev.map((job) =>
              job.id === msg.jobId
                ? {
                    ...job,
                    note: msg.message,
                    updatedAt: new Date().toISOString(),
                  }
                : job,
            ),
          );
          return;
        case 'video:result':
          setVideoNotice({
            level:
              msg.job.status === 'succeeded'
                ? 'success'
                : msg.job.status === 'failed'
                  ? 'error'
                  : 'info',
            message:
              msg.job.status === 'succeeded'
                ? `Video selesai: ${msg.job.outputPath ?? msg.job.jobRelativeDir}`
                : msg.job.error ??
                  msg.job.note ??
                  `Job video berstatus ${msg.job.status}.`,
          });
          return;
        case 'video:previewResult':
          setVideoPreview({
            jobId: msg.jobId,
            src: msg.src,
            fileName: msg.fileName,
            mimeType: msg.mimeType,
          });
          return;
        case 'video:notice':
          setVideoNotice({ level: msg.level, message: msg.message });
          return;
        case 'audio:prompt':
          setPendingAudioPrompt(msg.prompt);
          setActiveTab('audio');
          vscode.setState({ activeTab: 'audio' });
          return;
        case 'audio:jobs':
          setAudioJobs(msg.payload.jobs);
          setAudioBackend(msg.payload.backend);
          return;
        case 'audio:progress':
          setAudioJobs((prev) =>
            prev.map((job) =>
              job.id === msg.jobId
                ? {
                    ...job,
                    note: msg.message,
                    updatedAt: new Date().toISOString(),
                  }
                : job,
            ),
          );
          return;
        case 'audio:result':
          setAudioNotice({
            level:
              msg.job.status === 'succeeded'
                ? 'success'
                : msg.job.status === 'failed'
                  ? 'error'
                  : 'info',
            message:
              msg.job.status === 'succeeded'
                ? `Audio selesai: ${msg.job.outputPath ?? msg.job.jobRelativeDir}`
                : msg.job.error ??
                  msg.job.note ??
                  `Job audio berstatus ${msg.job.status}.`,
          });
          return;
        case 'audio:previewResult':
          setAudioPreview({
            jobId: msg.jobId,
            src: msg.src,
            fileName: msg.fileName,
            mimeType: msg.mimeType,
          });
          return;
        case 'audio:notice':
          setAudioNotice({ level: msg.level, message: msg.message });
          return;
        case 'memory:snapshot':
          setMemorySnapshot(msg.payload);
          return;
        case 'memory:scanReport':
          setMemorySnapshot((prev) => ({ ...prev, lastScan: msg.report }));
          return;
        case 'memory:notice':
          setMemoryNotice({ level: msg.level, message: msg.message });
          return;
        case 'skills:snapshot':
          setSkillsSnapshot(msg.payload);
          return;
        case 'skills:notice':
          setSkillsNotice({ level: msg.level, message: msg.message });
          return;
        case 'github:snapshot':
          setGithubSnapshot(msg.payload);
          return;
        case 'github:discoveredKeys':
          setDiscoveredKeys(msg.keys);
          return;
        case 'github:selectedKeyPath':
          setSelectedKeyPath(msg.path);
          return;
        case 'github:busy':
          setGithubBusyId(msg.id);
          setGithubBusyAction(msg.action);
          return;
        case 'github:notice':
          setGithubNotice({ level: msg.level, message: msg.message });
          return;
        case 'chat:agentTrace':
          setChatSnapshot((prev) => {
            if (!prev.activeSession || prev.activeSession.id !== msg.sessionId) {
              return prev;
            }
            const nextMessages = prev.activeSession.messages.map((m) =>
              m.id === msg.messageId ? { ...m, agentTrace: msg.trace } : m,
            );
            return {
              ...prev,
              activeSession: { ...prev.activeSession, messages: nextMessages },
            };
          });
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
    } else if (tab === 'video') {
      postToHost({ type: 'video:load' });
    } else if (tab === 'audio') {
      postToHost({ type: 'audio:load' });
    } else if (tab === 'memory') {
      postToHost({ type: 'memory:load' });
    } else if (tab === 'skills') {
      postToHost({ type: 'skills:load' });
    } else if (tab === 'github') {
      postToHost({ type: 'github:load' });
    }
  }, []);

  const handleClearDraftTest = useCallback(() => setDraftTestResult(null), []);
  const handleDismissProviderNotice = useCallback(() => setProviderNotice(null), []);
  const handleDismissChatNotice = useCallback(() => setChatNotice(null), []);
  const handleClearFileSuggestions = useCallback(() => setFileSuggestions([]), []);
  const handleClearSelectedVideo = useCallback(() => setSelectedVideo(null), []);
  const handleDismissMemoryNotice = useCallback(() => setMemoryNotice(null), []);
  const handleDismissSkillsNotice = useCallback(() => setSkillsNotice(null), []);
  const handleDismissGitHubNotice = useCallback(() => setGithubNotice(null), []);
  const handleClearSelectedKeyPath = useCallback(() => setSelectedKeyPath(null), []);

  const handleLoadVideoJobs = useCallback(() => {
    postToHost({ type: 'video:load' });
  }, []);

  const handleGenerateVideo = useCallback((input: VideoGenerateRequest) => {
    postToHost({ type: 'video:generate', input });
  }, []);

  const handleCancelVideo = useCallback((jobId: string) => {
    postToHost({ type: 'video:cancel', jobId });
  }, []);

  const handleOpenVideoJob = useCallback((job: VideoJobPayload) => {
    postToHost({ type: 'video:open', jobId: job.id });
  }, []);

  const handleOpenVideoFolder = useCallback((job: VideoJobPayload) => {
    postToHost({ type: 'video:openFolder', jobId: job.id });
  }, []);

  const handlePreviewVideo = useCallback((job: VideoJobPayload) => {
    setVideoPreview(null);
    postToHost({ type: 'video:preview', jobId: job.id });
  }, []);

  const handleFromChat = useCallback(() => {
    postToHost({ type: 'video:fromChat' });
  }, []);

  const handleConsumePendingVideoPrompt = useCallback(() => {
    setPendingVideoPrompt(null);
  }, []);
  const handleLoadAudioJobs = useCallback(() => {
    postToHost({ type: 'audio:load' });
  }, []);

  const handleGenerateAudio = useCallback((input: AudioGenerateRequest) => {
    postToHost({ type: 'audio:generate', input });
  }, []);

  const handleCancelAudio = useCallback((jobId: string) => {
    postToHost({ type: 'audio:cancel', jobId });
  }, []);

  const handleOpenAudioJob = useCallback((job: AudioJobPayload) => {
    postToHost({ type: 'audio:open', jobId: job.id });
  }, []);

  const handleOpenAudioFolder = useCallback((job: AudioJobPayload) => {
    postToHost({ type: 'audio:openFolder', jobId: job.id });
  }, []);

  const handlePreviewAudio = useCallback((job: AudioJobPayload) => {
    setAudioPreview(null);
    postToHost({ type: 'audio:preview', jobId: job.id });
  }, []);

  const handleAudioFromChat = useCallback(() => {
    postToHost({ type: 'audio:fromChat' });
  }, []);

  const handleConsumePendingAudioPrompt = useCallback(() => {
    setPendingAudioPrompt(null);
  }, []);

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

  const handleScanSshDir = useCallback(() => {
    setDiscoveredKeys(null);
    postToHost({ type: 'github:scanSshDir' });
  }, []);

  const hasEnabledProvider = providersState.providers.some((p) => p.enabled);
  const hasVisionProvider = providersState.providers.some(
    (p) => p.enabled && p.capabilities.includes('vision'),
  );
  const hasVideoProvider = providersState.providers.some(
    (p) => p.enabled && p.capabilities.includes('video'),
  );
  const activeSkills = skillsSnapshot.skills
    .filter((s) => s.active)
    .map((s) => ({ id: s.id, name: s.name }));
  const suggestedSkills = skillsSnapshot.skills
    .filter((s) => skillsSnapshot.suggestedSkillIds.includes(s.id))
    .map((s) => ({ id: s.id, name: s.name }));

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
            fileSuggestions={fileSuggestions}
            hasProvider={hasEnabledProvider}
            hasVisionProvider={hasVisionProvider}
            hasVideoProvider={hasVideoProvider}
            selectedVideo={selectedVideo}
            onClearSelectedVideo={handleClearSelectedVideo}
            onPickVideo={() => postToHost({ type: 'chat:pickVideo' })}
            activeProviderLabel={status?.activeProviderLabel ?? null}
            activeModel={status?.activeModel ?? null}
            memoryActive={!memorySnapshot.paused}
            activeSkills={activeSkills}
            suggestedSkills={suggestedSkills}
            notice={chatNotice}
            onDismissNotice={handleDismissChatNotice}
            onNewSession={() => postToHost({ type: 'chat:newSession' })}
            onSelectSession={(sessionId) => postToHost({ type: 'chat:selectSession', sessionId })}
            onDeleteSession={(sessionId) => postToHost({ type: 'chat:deleteSession', sessionId })}
            onSend={(content, includeSelection, attachments, executionMode, videos) =>
              postToHost({
                type: 'chat:send',
                content,
                includeSelection,
                attachments,
                executionMode,
                videos: videos.length > 0 ? videos : undefined,
              })
            }
            onStop={() => postToHost({ type: 'chat:stop' })}
            onSearchFiles={(query) => postToHost({ type: 'chat:searchFiles', query })}
            onClearFileSuggestions={handleClearFileSuggestions}
            onCopyCode={(code) => postToHost({ type: 'chat:copyCode', code })}
            onInsertCode={(code) => postToHost({ type: 'chat:insertCode', code })}
            onReplaceCode={(code) => postToHost({ type: 'chat:replaceCode', code })}
            onOpenProviders={() => handleSelectTab('providers')}
            onOpenSkills={() => handleSelectTab('skills')}
            onToggleSkill={(id, active) =>
              postToHost({ type: 'skills:toggleActive', id, active })
            }
          />
        ) : activeTab === 'video' ? (
          <VideoTab
            jobs={videoJobs}
            backend={videoBackend}
            preview={videoPreview}
            notice={videoNotice}
            pendingVideoPrompt={pendingVideoPrompt}
            onDismissNotice={() => setVideoNotice(null)}
            onLoadJobs={handleLoadVideoJobs}
            onGenerate={handleGenerateVideo}
            onCancel={handleCancelVideo}
            onOpenJob={handleOpenVideoJob}
            onOpenFolder={handleOpenVideoFolder}
            onPreview={handlePreviewVideo}
            onFromChat={handleFromChat}
            onConsumePendingVideoPrompt={handleConsumePendingVideoPrompt}
          />
        ) : activeTab === 'audio' ? (
          <AudioTab
            jobs={audioJobs}
            backend={audioBackend}
            preview={audioPreview}
            notice={audioNotice}
            pendingAudioPrompt={pendingAudioPrompt}
            onDismissNotice={() => setAudioNotice(null)}
            onLoadJobs={handleLoadAudioJobs}
            onGenerate={handleGenerateAudio}
            onCancel={handleCancelAudio}
            onOpenJob={handleOpenAudioJob}
            onOpenFolder={handleOpenAudioFolder}
            onPreview={handlePreviewAudio}
            onFromChat={handleAudioFromChat}
            onConsumePendingAudioPrompt={handleConsumePendingAudioPrompt}
          />
        ) : activeTab === 'memory' ? (
          <MemoryTab
            snapshot={memorySnapshot}
            notice={memoryNotice}
            onDismissNotice={handleDismissMemoryNotice}
            onRescan={() => postToHost({ type: 'memory:rescan' })}
            onSave={(memoryContent, activeTaskContent) =>
              postToHost({ type: 'memory:save', memoryContent, activeTaskContent })
            }
            onSetPaused={(paused) => postToHost({ type: 'memory:setPaused', paused })}
            onAddPin={(note) => postToHost({ type: 'memory:addPin', note })}
            onRemovePin={(index) => postToHost({ type: 'memory:removePin', index })}
            onResetActiveTask={() => postToHost({ type: 'memory:resetActiveTask' })}
            onSummarizeChat={() => postToHost({ type: 'memory:summarizeChat' })}
            onOpenFile={(file) => postToHost({ type: 'memory:openFile', file })}
          />
        ) : activeTab === 'skills' ? (
          <SkillsTab
            snapshot={skillsSnapshot}
            hasWorkspace={Boolean(status?.workspacePath)}
            notice={skillsNotice}
            onDismissNotice={handleDismissSkillsNotice}
            onSave={(input) => postToHost({ type: 'skills:save', input })}
            onDelete={(id) => postToHost({ type: 'skills:delete', id })}
            onToggleActive={(id, active) =>
              postToHost({ type: 'skills:toggleActive', id, active })
            }
            onSetAllActive={(active) => postToHost({ type: 'skills:setAllActive', active })}
            onOpenFile={(id) => postToHost({ type: 'skills:openFile', id })}
            onRestoreDefaults={() => postToHost({ type: 'skills:restoreDefaults' })}
          />
        ) : activeTab === 'github' ? (
          <GitHubTab
            snapshot={githubSnapshot}
            discoveredKeys={discoveredKeys}
            selectedKeyPath={selectedKeyPath}
            busyId={githubBusyId}
            busyAction={githubBusyAction}
            notice={githubNotice}
            onDismissNotice={handleDismissGitHubNotice}
            onClearSelectedKeyPath={handleClearSelectedKeyPath}
            onGenerate={(input) => postToHost({ type: 'github:generate', input })}
            onImport={(input) => postToHost({ type: 'github:import', input })}
            onUpdate={(input) => postToHost({ type: 'github:update', input })}
            onDelete={(id) => postToHost({ type: 'github:delete', id })}
            onRotate={(id) => postToHost({ type: 'github:rotate', id })}
            onTest={(id) => postToHost({ type: 'github:test', id })}
            onCopyPublicKey={(id) => postToHost({ type: 'github:copyPublicKey', id })}
            onApplyToWorkspace={(id) => postToHost({ type: 'github:applyToWorkspace', id })}
            onScanSshDir={handleScanSshDir}
            onBrowsePrivateKey={() => postToHost({ type: 'github:browsePrivateKey' })}
            onGitAction={(id, action) => postToHost({ type: 'github:gitAction', id, action })}
            onOpenDeployKeysPage={(repoUrl) =>
              postToHost({ type: 'github:openDeployKeysPage', repoUrl })
            }
          />
        ) : (
          <ProvidersTab
            providers={providersState.providers}
            activeProviderId={providersState.activeProviderId}
            cooldowns={providersState.cooldowns}
            failoverEvents={providersState.failoverEvents}
            stats={providersState.stats}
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
            onResetStats={() => postToHost({ type: 'providers:resetStats' })}
            onBackupData={() =>
              postToHost({ type: 'runCommand', command: 'autoxai.backupData' })
            }
            onRestoreData={() =>
              postToHost({ type: 'runCommand', command: 'autoxai.restoreData' })
            }
          />
        )}
      </main>
    </div>
  );
}
