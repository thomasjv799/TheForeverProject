/** Image helpers. Photos are downscaled to ~1200px (longest side) and stored as JPEG data URLs
 *  when they fit under ~1 MB; larger results stay as in-memory object URLs (dropped on reload). */
const MAX_SIDE = 1200;
const MAX_CHARS = 1_000_000;

export interface Picked { url: string; persisted: boolean; name: string }

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
}

export async function pickImage(file: File): Promise<Picked> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('decode')); i.src = objectUrl; });
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
    const data = c.toDataURL('image/jpeg', 0.82);
    if (data.length < MAX_CHARS) { URL.revokeObjectURL(objectUrl); return { url: data, persisted: true, name: file.name }; }
    return { url: objectUrl, persisted: false, name: file.name };
  } catch {
    return { url: objectUrl, persisted: false, name: file.name };
  }
}

/** Non-image attachment (receipts, documents): small files become data URLs, larger ones object URLs. */
export async function pickFile(file: File): Promise<Picked> {
  if (file.type.startsWith('image/')) return pickImage(file);
  if (file.size < 600_000) { try { return { url: await readFileAsDataUrl(file), persisted: true, name: file.name }; } catch { /* fall through */ } }
  return { url: URL.createObjectURL(file), persisted: false, name: file.name };
}

export const prettySize = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`;
