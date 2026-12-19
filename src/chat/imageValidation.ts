import type { AllowedImageMimeType, ChatImageAttachment } from '../shared/chat';

export const ALLOWED_IMAGE_MIME_TYPES: AllowedImageMimeType[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
];

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_IMAGES_PER_MESSAGE = 4;

export function validateImageAttachments(
  attachments: ChatImageAttachment[] | undefined,
): ChatImageAttachment[] {
  if (!attachments || attachments.length === 0) {
    return [];
  }
  if (attachments.length > MAX_IMAGES_PER_MESSAGE) {
    throw new Error(`Maksimal ${MAX_IMAGES_PER_MESSAGE} gambar/screenshot per pesan.`);
  }

  const validated: ChatImageAttachment[] = [];
  for (const img of attachments) {
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(img.mimeType)) {
      throw new Error(
        `Format gambar tidak didukung (${img.mimeType}). Gunakan PNG, JPEG, WebP, atau GIF.`,
      );
    }
    const cleanBase64 = img.dataBase64.replace(/^data:[^;]+;base64,/, '').trim();
    if (!cleanBase64 || !/^[A-Za-z0-9+/=\s]+$/.test(cleanBase64)) {
      throw new Error(`Data gambar "${img.name}" tidak valid.`);
    }
    const estimatedBytes = Math.floor((cleanBase64.replace(/\s+/g, '').length * 3) / 4);
    if (estimatedBytes > MAX_IMAGE_BYTES) {
      throw new Error(
        `Ukuran gambar "${img.name}" melebihi batas 4 MB. Gunakan gambar lebih kecil atau kompres terlebih dahulu.`,
      );
    }
    validated.push({
      ...img,
      dataBase64: cleanBase64.replace(/\s+/g, ''),
      sizeBytes: estimatedBytes,
    });
  }
  return validated;
}
