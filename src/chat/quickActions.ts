export interface QuickActionDef {
  command: string;
  label: string;
  prompt: string;
}

export const QUICK_ACTIONS: QuickActionDef[] = [
  {
    command: '/explain',
    label: 'Explain',
    prompt:
      'Jelaskan cara kerja kode berikut secara jelas dan terstruktur (tujuan, alur utama, dan hal penting yang perlu diperhatikan):',
  },
  {
    command: '/refactor',
    label: 'Refactor',
    prompt:
      'Refactor kode berikut agar lebih bersih, modular, mudah dibaca, dan aman tanpa mengubah perilaku utamanya:',
  },
  {
    command: '/fix',
    label: 'Fix',
    prompt:
      'Identifikasi bug atau potensi masalah pada kode berikut, jelaskan penyebabnya, lalu berikan versi perbaikannya:',
  },
  {
    command: '/test',
    label: 'Test',
    prompt:
      'Buatkan unit test yang komprehensif dan mudah dirawat untuk kode berikut (mencakup kasus normal dan edge case):',
  },
  {
    command: '/doc',
    label: 'Doc',
    prompt:
      'Buatkan dokumentasi/komentar yang ringkas dan akurat untuk kode berikut sesuai konvensi bahasanya:',
  },
  {
    command: '/ui-review',
    label: 'UI Review',
    prompt:
      'Tinjau tampilan UI pada screenshot dan/atau kode berikut secara objektif (berlaku untuk Web, Android/Mobile, maupun Aplikasi Komputer/Desktop). Periksa: (1) alignment, spacing, dan kerapian layout, (2) tipografi, kontras, dan keterbacaan, (3) hierarki visual & responsivitas ukuran layar, (4) potensi masalah UX/aksesibilitas. Urutkan temuan dari yang paling penting dan berikan perbaikan kode konkret sesuai stack proyek:',
  },
  {
    command: '/research',
    label: 'Research',
    prompt:
      'Riset dan rangkum informasi yang relevan dengan tujuan proyek saat ini dari referensi URL/GitHub atau pengetahuan yang tersedia. Soroti poin praktis, batasan, risiko, dan rekomendasi penerapan langsung:',
  },
];

export function resolveQuickAction(input: string): {
  action: QuickActionDef;
  extraText: string;
} | null {
  const trimmed = input.trim();
  for (const action of QUICK_ACTIONS) {
    const regex = new RegExp(`^\\${action.command}(?:\\s+([\\s\\S]*))?$`, 'i');
    const match = trimmed.match(regex);
    if (match) {
      return {
        action,
        extraText: (match[1] ?? '').trim(),
      };
    }
  }
  return null;
}
