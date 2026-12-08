import { useEffect, useState } from 'react';
import { toast } from 'sonner';

export function useMedia(q: string) {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => { const mq = window.matchMedia(q); const f = () => setM(mq.matches); f(); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); }, [q]);
  return m;
}
export const useIsMobile = () => useMedia('(max-width: 640px)');
export const useReducedMotion = () => useMedia('(prefers-reduced-motion: reduce)');

let webglCache: boolean | null = null;
export function hasWebGL() {
  if (webglCache !== null) return webglCache;
  try { const c = document.createElement('canvas'); webglCache = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { webglCache = false; }
  return webglCache;
}

/** Toast confirming an action, with an Undo button when `undo` is given. */
export function done(msg: string, undo?: () => void, desc?: string) {
  toast(msg, { description: desc, action: undo ? { label: 'Undo', onClick: () => { undo(); toast('Undone'); } } : undefined, duration: 4500 });
}

export async function copyText(t: string) {
  try { await navigator.clipboard.writeText(t); } catch { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch { /* ignore */ } a.remove(); }
}
