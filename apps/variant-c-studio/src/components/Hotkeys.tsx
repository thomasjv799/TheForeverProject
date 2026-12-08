import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore, type QuickKind } from '../store';
import { ALL } from '../nav';

const N: Record<string, NonNullable<QuickKind>> = { t: 'task', e: 'expense', g: 'guest', n: 'note', m: 'memory', d: 'decision', v: 'vendor', s: 'shopping', r: 'research' };

export function Hotkeys() {
  const nav = useNavigate();
  const pending = useRef<{ k: string; t: number } | null>(null);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const st = useStore.getState();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); st.setUI({ cmdk: !st.cmdk }); return; }
      const el = e.target as HTMLElement;
      const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
      if (e.key === 'Escape') { st.setUI({ cmdk: false, help: false, ai: false, more: false, bell: false, newMenu: false, quick: null }); return; }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (st.cmdk || st.quick) return;
      const k = e.key;
      const p = pending.current; pending.current = null;
      if (p && Date.now() - p.t < 1300) {
        if (p.k === 'g') { const item = ALL.find(n => n.g === k); if (item) { e.preventDefault(); nav(item.to); return; } }
        if (p.k === 'n' && N[k]) { e.preventDefault(); st.setUI({ quick: N[k] }); return; }
      }
      if (k === 'g' || k === 'n') { pending.current = { k, t: Date.now() }; return; }
      if (k === '?') { e.preventDefault(); st.setUI({ help: !st.help }); return; }
      if (k === '[') { st.toggleCollapsed(); return; }
      if (k === '/') { const i = document.querySelector<HTMLInputElement>('[data-search]'); if (i) { e.preventDefault(); i.focus(); } else { e.preventDefault(); st.setUI({ cmdk: true }); } }
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [nav]);
  return null;
}
