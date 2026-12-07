import type { BinaryFileData } from '../core/types';

const MAX_IMAGE_FILE_BYTES = 8 * 1024 * 1024;

export async function readImageFileAsAsset(
  file: File,
  maxDimension = 1024,
): Promise<BinaryFileData> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Wybrany plik nie jest obrazem.');
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    throw new Error('Obraz przekracza maksymalny rozmiar 8 MB.');
  }

  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Nie udało się odczytać pliku.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Nieprawidłowy plik graficzny.'));
    image.src = rawUrl;
  });

  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  let dataURL = rawUrl;
  if (ctx) {
    ctx.drawImage(img, 0, 0, width, height);
    dataURL = canvas.toDataURL('image/png');
  }

  return {
    id: `file_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    mimeType: 'image/png',
    dataURL,
    width,
    height,
    createdAt: Date.now(),
  };
}
