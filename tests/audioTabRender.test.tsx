import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToString } from 'react-dom/server';
import { AudioTab, type AudioTabProps } from '../src/webview/AudioTab';

const baseProps: AudioTabProps = {
  jobs: [],
  backend: {
    available: false,
    providerId: null,
    message: 'Belum ada backend audio',
  },
  preview: null,
  notice: null,
  pendingAudioPrompt: null,
  onDismissNotice: () => {},
  onLoadJobs: () => {},
  onGenerate: () => {},
  onCancel: () => {},
  onOpenJob: () => {},
  onOpenFolder: () => {},
  onPreview: () => {},
  onFromChat: () => {},
  onConsumePendingAudioPrompt: () => {},
};

test('AudioTab tidak crash saat belum ada job atau preview', () => {
  const html = renderToString(<AudioTab {...baseProps} />);
  assert.match(html, /Belum ada audio/);
});

test('AudioTab tidak crash saat job berhasil tanpa preview', () => {
  const html = renderToString(
    <AudioTab
      {...baseProps}
      jobs={[
        {
          id: 'job-1',
          jobRelativeDir: 'audio/job-1',
          prompt: 'lagu uji',
          createdAt: new Date().toISOString(),
          status: 'succeeded',
        },
      ]}
    />,
  );
  assert.match(html, /Hasil audio akan muncul di area ini setelah job selesai\./);
});