import type { AgentRoleId } from '../shared/chat';
import type { ProviderCapability } from '../shared/providers';

export interface AgentRoleDefinition {
  id: AgentRoleId;
  label: string;
  focus: string;
  preferredCapabilities: ProviderCapability[];
}

export const AGENT_ROLE_CATALOG: Record<AgentRoleId, AgentRoleDefinition> = {
  architect: {
    id: 'architect',
    label: 'Arsitek & Skema Data',
    focus:
      'Struktur folder, arsitektur modul, skema database/model data, dan kontrak API lintas Web/Android/Desktop.',
    preferredCapabilities: ['reasoning', 'code'],
  },
  research: {
    id: 'research',
    label: 'Riset & Referensi',
    focus:
      'Merangkum referensi dokumentasi/URL/GitHub yang relevan dengan tujuan proyek saat ini.',
    preferredCapabilities: ['text', 'reasoning'],
  },
  creative: {
    id: 'creative',
    label: 'Kreatif & Lirik',
    focus:
      'Lirik, struktur lagu, ide konsep, nada/genre, dan prompt siap pakai untuk generator audio atau lagu.',
    preferredCapabilities: ['text', 'reasoning'],
  },
  producer: {
    id: 'producer',
    label: 'Produser & Produksi',
    focus:
      'Struktur lagu, progresi akor, BPM, instrumen, mix, arahan vokal, dan rencana produksi audio.',
    preferredCapabilities: ['text', 'reasoning'],
  },
  ui_ux: {
    id: 'ui_ux',
    label: 'Tampilan (UI/UX)',
    focus:
      'Design system, spacing, alignment, tipografi, kontras, hierarki visual, dan aksesibilitas (lintas Web/Android/Desktop).',
    preferredCapabilities: ['vision', 'code'],
  },
  motion: {
    id: 'motion',
    label: 'Animasi & Motion',
    focus:
      'Transisi halus, micro-interaction, animasi scroll/state, 3D/WebGL, performa 60fps, dan prefers-reduced-motion.',
    preferredCapabilities: ['code', 'vision'],
  },
  frontend: {
    id: 'frontend',
    label: 'Frontend / Implementasi',
    focus:
      'Implementasi komponen UI, state, navigasi, dan responsivitas (Web, Android/Mobile, atau Desktop).',
    preferredCapabilities: ['code'],
  },
  backend: {
    id: 'backend',
    label: 'Backend / Logic',
    focus:
      'Business logic, state/storage, service/API route, dan integrasi sistem/OS.',
    preferredCapabilities: ['code', 'reasoning'],
  },
  api: {
    id: 'api',
    label: 'API Koneksi / Integrasi',
    focus:
      'Integrasi REST/GraphQL/WebSocket/SSE, kontrak payload, retry, timeout, dan error handling.',
    preferredCapabilities: ['code'],
  },
  security: {
    id: 'security',
    label: 'Security / Keamanan',
    focus:
      'Audit OWASP, validasi input/path/MIME, perlindungan secret/key/token, enkripsi, dan pencegahan injection.',
    preferredCapabilities: ['reasoning', 'code'],
  },
  bug_qa: {
    id: 'bug_qa',
    label: 'Error, Bug & QA',
    focus:
      'Diagnosis root cause, reproduksi error, perbaikan bug, edge case, dan unit test.',
    preferredCapabilities: ['code', 'reasoning'],
  },
  tester: {
    id: 'tester',
    label: 'Tester / Verifikasi',
    focus:
      'Verifikasi menyeluruh seluruh hasil terhadap tujuan/permintaan pengguna dan beri status Sesuai / Perlu Revisi.',
    preferredCapabilities: ['reasoning', 'vision'],
  },
  devops: {
    id: 'devops',
    label: 'DevOps, Build & Rilis',
    focus:
      'Build, packaging (.vsix/APK/installer/deploy), versioning SemVer, tag/release, dan sinkronisasi dokumentasi.',
    preferredCapabilities: ['code', 'text'],
  },
};

export const VALID_AGENT_ROLE_IDS = Object.keys(
  AGENT_ROLE_CATALOG,
) as AgentRoleId[];

export const WORKER_HANDOFF_INSTRUCTION = [
  'Format handoff WAJIB ringkas & terstruktur:',
  '- **Ringkasan:** (1-2 kalimat inti)',
  '- **Perubahan / Usulan:** (poin konkret atau kode singkat)',
  '- **Risiko / Catatan:** (potensi masalah/asumsi penting)',
  '- **Cara Verifikasi:** (langkah singkat pemeriksaan)',
].join('\n');

export const COORDINATION_PRIORITY_RULE =
  'Urutan prioritas resolusi konflik antar peran: Security -> Kebenaran/Bug -> Performa & Aksesibilitas -> Tampilan & Animasi.';
