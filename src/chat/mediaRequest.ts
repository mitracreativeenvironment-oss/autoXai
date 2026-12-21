export type MediaKind = 'image' | 'video' | 'audio';

export interface MediaRequest {
  kind: MediaKind;
  prompt: string;
}

const GENERATION_VERB =
  /\b(buat|buatkan|generate|create|make|desain|gambarkan|render|produksi|nyanyi)\b/i;
const ANALYSIS_VERB =
  /\b(analisis|analisa|deskripsi|jelaskan|cek|tinjau|review|perbaiki|ubah|orek|ringkas|baca)\b/i;

const IMAGE_NOUN =
  /\b(gambar|ilustrasi|thumbnail|poster|logo|icon|ikon|foto|desain grafis|cover|meme|sketsa)\b/i;
const VIDEO_NOUN =
  /\b(video|film|klip|animasi|animasi 2d|motion|grafik bergerak)\b/i;
const AUDIO_NOUN =
  /\b(lagu|musik|audio|sonik|jingle|soundtrack|beat)\b/i;

const COMMANDS: Record<string, MediaKind> = {
  '/image': 'image',
  '/gambar': 'image',
  '/video': 'video',
  '/song': 'audio',
  '/lagu': 'audio',
  '/audio': 'audio',
};

function hasGenerationIntent(prompt: string): boolean {
  const generate = GENERATION_VERB.test(prompt);
  if (!generate) {
    return false;
  }
  // "analisis video" / "jelaskan gambar" bukan permintaan generate.
  if (ANALYSIS_VERB.test(prompt) && !/\b(buat|buatkan|generate|create|make)\b/i.test(prompt)) {
    return false;
  }
  return true;
}

function isLyricsOnly(prompt: string): boolean {
  return (
    /\b(tulis|buatkan|buat)\s+(lirik|lyric)\b/i.test(prompt) &&
    !/\b(nyanyi|musik|audio|beat|jingle|soundtrack)\b/i.test(prompt)
  );
}

export function detectMediaRequests(raw: string): MediaRequest[] {
  const trimmed = raw.trim();
  if (!trimmed) {
    return [];
  }

  const commandMatch = trimmed.match(/^(\/[a-z]+)\s*([\s\S]*)$/i);
  if (commandMatch) {
    const kind = COMMANDS[commandMatch[1].toLowerCase()];
    if (kind) {
      return [{ kind, prompt: commandMatch[2].trim() || trimmed }];
    }
  }

  if (!hasGenerationIntent(trimmed)) {
    return [];
  }

  const requests: MediaRequest[] = [];
  if (IMAGE_NOUN.test(trimmed)) {
    requests.push({ kind: 'image', prompt: trimmed });
  }
  if (VIDEO_NOUN.test(trimmed)) {
    requests.push({ kind: 'video', prompt: trimmed });
  }
  if (AUDIO_NOUN.test(trimmed) && !isLyricsOnly(trimmed)) {
    requests.push({ kind: 'audio', prompt: trimmed });
  }

  return requests;
}