// Resize ảnh trước khi gửi đi — ảnh điện thoại 4–5MB, base64 phình thêm 33%.

/** Cỡ gửi Gemini: đủ để mô tả, nhẹ để không đốt quota */
export const GEMINI_MAX_DIM = 1024;
export const GEMINI_JPEG_QUALITY = 0.85;

/** Cỡ gửi Pinterest: giữ nét cho pin, vẫn kìm payload base64 */
export const PIN_MAX_DIM = 2048;
export const PIN_JPEG_QUALITY = 0.9;

async function loadBitmap(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(blob);
    } catch {
      // rơi xuống đường <img> — vài định dạng/Safari cũ không decode được ở đây
    }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Không đọc được ảnh'));
    };
    img.src = url;
  });
}

/** Trả về base64 thuần (không có prefix data:) của ảnh đã resize + nén JPEG. */
export async function blobToResizedBase64(blob: Blob, maxDim: number, quality: number): Promise<string> {
  const bmp = await loadBitmap(blob);
  const w = bmp instanceof HTMLImageElement ? bmp.naturalWidth : bmp.width;
  const h = bmp instanceof HTMLImageElement ? bmp.naturalHeight : bmp.height;
  const scale = Math.min(1, maxDim / Math.max(w, h));

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas không khả dụng');
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

export function fileToResizedBase64(file: File): Promise<string> {
  return blobToResizedBase64(file, GEMINI_MAX_DIM, GEMINI_JPEG_QUALITY);
}
