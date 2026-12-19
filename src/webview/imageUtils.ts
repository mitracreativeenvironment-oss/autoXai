import type { AllowedImageMimeType, ChatImageAttachment } from '../shared/chat';

const ALLOWED_TYPES: AllowedImageMimeType[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
];

const MAX_DIMENSION = 1600;
const COMPRESS_THRESHOLD_BYTES = 800 * 1024;
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024;

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    img.src = dataUrl;
  });
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

export async function fileToImageAttachment(file: File): Promise<ChatImageAttachment> {
  const mime = file.type as AllowedImageMimeType;
  if (!ALLOWED_TYPES.includes(mime)) {
    throw new Error('Format gambar tidak didukung. Gunakan PNG, JPEG, WebP, atau GIF.');
  }

  let dataUrl = await readAsDataUrl(file);
  let outputMime: AllowedImageMimeType = mime;

  if (mime !== 'image/gif' && file.size > COMPRESS_THRESHOLD_BYTES) {
    const img = await loadImage(dataUrl);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      outputMime = 'image/jpeg';
      dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    }
  }

  const base64Index = dataUrl.indexOf(',');
  const dataBase64 = base64Index >= 0 ? dataUrl.slice(base64Index + 1) : dataUrl;
  const sizeBytes = Math.floor((dataBase64.length * 3) / 4);

  if (sizeBytes > MAX_OUTPUT_BYTES) {
    throw new Error(`Ukuran "${file.name}" melebihi batas 4 MB setelah kompresi.`);
  }

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: file.name || `screenshot-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.${outputMime === 'image/png' ? 'png' : 'jpg'}`,
    mimeType: outputMime,
    dataBase64,
    sizeBytes,
  };
}
