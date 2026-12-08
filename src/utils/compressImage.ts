export interface CompressImageOptions {
  maxDimension?: number;
  quality?: number;
  maxDataUrlLength?: number;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file as data URL'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('File read error'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image'));
    img.src = src;
  });
}

/**
 * Scales and compresses uploaded photos so multiple vehicle perspectives,
 * payment proofs, and license scans stay crisp while fitting cleanly under
 * Firestore per-document limits (< 220 KB per image) and large IndexedDB storage.
 */
export async function compressImageFile(
  file: File,
  options: CompressImageOptions = {},
): Promise<string> {
  const maxDimension = options.maxDimension ?? 880;
  const initialQuality = options.quality ?? 0.76;
  const maxDataUrlLength = options.maxDataUrlLength ?? 220_000;

  const rawDataUrl = await readFileAsDataUrl(file);

  if (file.type === 'image/svg+xml' || rawDataUrl.length < 75_000) {
    return rawDataUrl;
  }

  try {
    const img = await loadImage(rawDataUrl);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) return rawDataUrl;

    let dim = maxDimension;
    let quality = initialQuality;
    let best = rawDataUrl;

    for (let attempt = 0; attempt < 6; attempt++) {
      const scale = Math.min(1, dim / Math.max(width, height));
      const targetW = Math.max(1, Math.round(width * scale));
      const targetH = Math.max(1, Math.round(height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;

      const ctx = canvas.getContext('2d');
      if (!ctx) break;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const candidate = canvas.toDataURL('image/jpeg', quality);
      if (candidate && candidate !== 'data:,' && candidate.length < best.length) {
        best = candidate;
      }
      if (best.length <= maxDataUrlLength) {
        return best;
      }
      quality = Math.max(0.36, quality - 0.1);
      dim = Math.max(320, Math.round(dim * 0.78));
    }

    return best;
  } catch {
    return rawDataUrl;
  }
}
