// Prepares a photo for upload. Redrawing it on a canvas shrinks it and removes hidden data such as GPS location.
export const MAIN = { edge: 1280, bytes: 560_000 };
export const THUMB = { edge: 320, bytes: 70_000 };

async function draw(file: File, edge: number): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bitmap) throw new Error('That file could not be read as a photo. Choose a JPEG, PNG or WebP image.');
  const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

const toBlob = (c: HTMLCanvasElement, q: number) =>
  new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Photo could not be prepared'))), 'image/jpeg', q));

/** Lowers quality, then size, until the photo fits the server's limit. */
export async function prepare(file: File, limit: { edge: number; bytes: number }): Promise<Blob> {
  let edge = limit.edge;
  for (let round = 0; round < 4; round++) {
    const canvas = await draw(file, edge);
    for (const q of [0.82, 0.7, 0.58, 0.46]) {
      const blob = await toBlob(canvas, q);
      if (blob.size <= limit.bytes) return blob;
    }
    edge = Math.round(edge * 0.75);
  }
  throw new Error('That photo is too detailed to shrink enough. Try a different one.');
}
