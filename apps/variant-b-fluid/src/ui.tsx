import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useMotionValue, useTransform, animate } from 'motion/react';
import { create } from 'zustand';
import { Check as CheckIcon, Lock, Eye, X, Pencil as PencilIcon, Trash2 as TrashIcon } from 'lucide-react';
import { member } from '@mock';
import { project, rubber, springTo, VelocityTracker, reduced, clamp } from './physics';

export function useMedia(q: string) {
  const [m, setM] = useState(() => typeof matchMedia === 'function' && matchMedia(q).matches);
  useEffect(() => { const mq = matchMedia(q); const f = () => setM(mq.matches); f(); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); }, [q]);
  return m;
}
export const useIsMobile = () => useMedia('(max-width: 700px)');

export const cx = (...a: (string | false | undefined | null)[]) => a.filter(Boolean).join(' ');

/* ---------- Avatars ---------- */
export function Avatar({ id, size = 28 }: { id: string; size?: number }) {
  const m = member(id);
  return <span className="avatar" title={m?.name ?? id} style={{ width: size, height: size, fontSize: size * 0.42, background: m?.color ?? '#8A847C' }}>{m?.initials ?? id[0]?.toUpperCase()}</span>;
}
export const Avatars = ({ ids, size = 24 }: { ids: string[]; size?: number }) => <span className="avatars">{ids.map(i => <Avatar key={i} id={i} size={size} />)}</span>;

/* ---------- Sliding segmented control (shared layoutId thumb) ---------- */
/** Inside a sheet the Segmented thumb is a plain element: shared-layout thumbs can stall the sheet's exit animation. */
const InSheet = createContext(false);
export function Segmented<T extends string>({ value, onChange, options, full, testId }: { value: T; onChange: (v: T) => void; options: (T | { value: T; label: ReactNode })[]; full?: boolean; testId?: string }) {
  const id = useId(); const inSheet = useContext(InSheet);
  return (
    <div className={cx('seg', full && 'full')} role="tablist" data-testid={testId}>
      {options.map(o => {
        const v = typeof o === 'string' ? o : o.value; const label = typeof o === 'string' ? o : o.label; const on = v === value;
        return (
          <button key={v} role="tab" aria-selected={on} className={on ? 'on' : ''} onPointerDown={e => { if (e.pointerType === 'mouse' && e.button !== 0) return; if (!on) onChange(v); }} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') onChange(v); }}>
            {on && (inSheet ? <span className="thumb" /> : <motion.span layoutId={id} className="thumb" transition={{ type: 'spring', duration: 0.38, bounce: 0.14 }} />)}
            {label}
          </button>
        );
      })}
    </div>
  );
}

// motion SVG path typings clash with the SVG pathLength attribute
export const MCircle: any = motion.circle; // eslint-disable-line @typescript-eslint/no-explicit-any
export const MPath: any = motion.path; // eslint-disable-line @typescript-eslint/no-explicit-any

/* ---------- Activity-style rings ---------- */
export function Ring({ pct, color, size = 80, stroke = 10, delay = 0, children }: { pct: number; color: string; size?: number; stroke?: number; delay?: number; children?: ReactNode }) {
  return <Rings size={size} rings={[{ pct, color, stroke }]} delay={delay}>{children}</Rings>;
}
export function Rings({ rings, size = 120, delay = 0, children, label }: { rings: { pct: number; color: string; stroke?: number }[]; size?: number; delay?: number; children?: ReactNode; label?: string }) {
  const w = rings[0]?.stroke ?? Math.max(6, size / 9); const gap = 3;
  return (
    <div style={{ position: 'relative', width: size, height: size, flex: 'none' }} role="img" aria-label={label ?? rings.map(r => Math.round(r.pct) + '%').join(', ')}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)' }}>
        {rings.map((r, i) => {
          const sw = r.stroke ?? w; const rad = size / 2 - sw / 2 - i * (sw + gap); const p = clamp(r.pct, 0, 100) / 100;
          return (
            <g key={i}>
              <circle cx={size / 2} cy={size / 2} r={rad} fill="none" stroke={r.color} strokeOpacity={0.18} strokeWidth={sw} />
              {p > 0 && <MCircle cx={size / 2} cy={size / 2} r={rad} fill="none" stroke={r.color} strokeWidth={sw} strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: p }} transition={{ type: 'spring', duration: 1.1, bounce: 0, delay: delay + i * 0.08 }} />}
            </g>
          );
        })}
      </svg>
      {children && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>{children}</div>}
    </div>
  );
}

export const ActionsContext = createContext<ReactNode>(null);

/* ---------- Page with large title collapsing into translucent nav bar ---------- */
export function Page({ title, eyebrow, right, children, back, onBack, bare, testId, sub }: { title: string; eyebrow?: string; right?: ReactNode; children: ReactNode; back?: string; onBack?: () => void; bare?: boolean; testId?: string; sub?: ReactNode }) {
  const [on, setOn] = useState(false);
  const mobile = useIsMobile(); const actions = useContext(ActionsContext);
  return (
    <div className={cx('page', mobile && 'mobile')} data-testid={testId ?? 'page'} onScroll={e => { const v = (e.currentTarget as HTMLElement).scrollTop > 36; if (v !== on) setOn(v); }}>
      <div className={cx('navbar glass', on && 'on')}>
        <div className="slot">{(back || onBack) && <button className="btn gray sm press" onClick={onBack} aria-label="Back">‹ {back ?? 'Back'}</button>}</div>
        <div className="ctitle">{title}</div>
        <div className="grow" />
        <div className="slot">{right}{actions}</div>
      </div>
      <div className={bare ? '' : 'pagebody'} style={bare ? { paddingTop: 52 } : undefined}>
        <div className="titlebar">
          <div className="grow">{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1 className="large-title">{title}</h1>{sub && <div className="sub" style={{ marginTop: 4 }}>{sub}</div>}</div>
        </div>
        {children}
      </div>
    </div>
  );
}

export const GroupTitle = ({ children, right }: { children: ReactNode; right?: ReactNode }) => <div className="gtitle"><span className="grow">{children}</span>{right}</div>;
export const Group = ({ children, style, testId }: { children: ReactNode; style?: CSSProperties; testId?: string }) => <div className="group" style={style} data-testid={testId}>{children}</div>;
export function Row({ children, onClick, style, testId, selected }: { children: ReactNode; onClick?: () => void; style?: CSSProperties; testId?: string; selected?: boolean }) {
  const s = { ...style, ...(selected ? { background: 'var(--rose-t)' } : null) };
  return onClick ? <div role="button" tabIndex={0} className="row press-row" style={{ cursor: 'pointer', ...s }} onClick={onClick} onKeyDown={e => e.key === 'Enter' && onClick()} data-testid={testId}>{children}</div> : <div className="row" style={s} data-testid={testId}>{children}</div>;
}

export function Check({ on, onChange, size = 24, color }: { on: boolean; onChange?: () => void; size?: number; color?: string }) {
  return (
    <button className={cx('check press', on && 'on')} style={{ width: size, height: size, ...(on && color ? { background: color, borderColor: color } : null) }} role="checkbox" aria-checked={on} onClick={e => { e.stopPropagation(); onChange?.(); }} onPointerDown={e => e.stopPropagation()}>
      <AnimatePresence>{on && <motion.span key="c" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: 'spring', duration: 0.3, bounce: 0.3 }} style={{ display: 'grid' }}><CheckIcon size={size * 0.6} strokeWidth={3.2} /></motion.span>}</AnimatePresence>
    </button>
  );
}
export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button className={cx('switch', on && 'on')} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <motion.span className="knob" animate={{ x: on ? 20 : 0 }} transition={{ type: 'spring', duration: 0.3, bounce: 0.2 }} />
    </button>
  );
}
export function VisChip({ v }: { v: 'private' | 'summary' | 'shared' }) {
  const [icon, label, cls] = v === 'private' ? [<Lock size={11} key="i" />, 'Private', ''] : v === 'summary' ? [<Eye size={11} key="i" />, 'Summary', 'gold'] : [<span key="i" style={{ display: 'inline-flex' }}><i className="dot" style={{ width: 8, height: 8, background: 'var(--thomas)' }} /><i className="dot" style={{ width: 8, height: 8, background: 'var(--helena)', marginLeft: -3 }} /></span>, 'Shared', 'sage'];
  return <span className={cx('chip', cls)}>{icon}{label}</span>;
}

/* ---------- Toast ---------- */
const useToasts = create<{ msg: string; n: number; show: (m: string) => void }>(set => ({ msg: '', n: 0, show: m => set(s => ({ msg: m, n: s.n + 1 })) }));
export const toast = (m: string) => useToasts.getState().show(m);
export function Toaster() {
  const { msg, n } = useToasts(); const [vis, setVis] = useState(false);
  useEffect(() => { if (!n) return; setVis(true); const t = setTimeout(() => setVis(false), 2200); return () => clearTimeout(t); }, [n]);
  return createPortal(<AnimatePresence>{vis && <motion.div key={n} role="status" className="toast glass-strong" initial={{ opacity: 0, y: 20, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }}>{msg}</motion.div>}</AnimatePresence>, document.body);
}

/* ---------- Sheets (stacked: parent pushes back) ---------- */
const useSheets = create<{ ids: string[]; add: (i: string) => void; remove: (i: string) => void }>(set => ({ ids: [], add: i => set(s => ({ ids: [...s.ids, i] })), remove: i => set(s => ({ ids: s.ids.filter(x => x !== i) })) }));
export const useSheetDepth = () => useSheets(s => s.ids.length);

interface SheetProps { open: boolean; onClose: () => void; title: string; children: ReactNode; left?: ReactNode; right?: ReactNode; size?: 'md' | 'wide' | 'side'; testId?: string }
export function Sheet(p: SheetProps) {
  return createPortal(<AnimatePresence>{p.open && <SheetInner key="sheet" {...p} />}</AnimatePresence>, document.body);
}
function SheetInner({ onClose, title, children, left, right, size = 'md', testId }: SheetProps) {
  const id = useId(); const mobile = useIsMobile();
  const ids = useSheets(s => s.ids); const { add, remove } = useSheets.getState();
  useEffect(() => { add(id); return () => remove(id); }, [id]); // eslint-disable-line
  const idx = ids.indexOf(id); const covered = idx >= 0 && idx < ids.length - 1; const top = idx === ids.length - 1;
  const y = useMotionValue(0); const vt = useRef(new VelocityTracker()); const drag = useRef<{ y0: number } | null>(null);
  const ref = useRef<HTMLElement>(null);
  const dismiss = (v = 0) => { const h = ref.current?.offsetHeight ?? 700; springTo(y, h + 40, v, onClose); };
  useEffect(() => { if (!top) return; const f = (e: KeyboardEvent) => e.key === 'Escape' && (mobile ? dismiss() : onClose()); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }); // eslint-disable-line
  const dn = (e: React.PointerEvent) => { if (!mobile) return; if ((e.target as HTMLElement).closest('button')) return; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); y.stop(); drag.current = { y0: e.clientY - y.get() }; vt.current.reset(e.clientY); };
  const mv = (e: React.PointerEvent) => { if (!drag.current) return; const raw = e.clientY - drag.current.y0; y.set(raw < 0 ? -rubber(-raw, 600) : raw); vt.current.push(e.clientY); };
  const up = () => { if (!drag.current) return; drag.current = null; const v = vt.current.get(); const h = ref.current?.offsetHeight ?? 700; const proj = y.get() + project(v) * 0.35; if (proj > Math.min(h * 0.45, 260)) dismiss(v); else springTo(y, 0, v); };
  const kind = mobile ? '' : size === 'side' ? 'side' : 'dsk';
  const enter = mobile ? { initial: { y: '100%' }, animate: { y: 0, scale: covered ? 0.94 : 1, borderRadius: covered ? 22 : 0 }, exit: { y: '100%' } } : size === 'side' ? { initial: { x: '100%' }, animate: { x: 0, scale: covered ? 0.97 : 1 }, exit: { x: '100%' } } : { initial: { opacity: 0, scale: 0.95, y: 10 }, animate: { opacity: 1, scale: covered ? 0.96 : 1, y: 0 }, exit: { opacity: 0, scale: 0.97 } };
  return (
    <InSheet.Provider value={true}>
      <motion.div className="scrim" data-testid="scrim" initial={{ opacity: 0 }} animate={{ opacity: covered ? 0.4 : 1 }} exit={{ opacity: 0 }} onClick={() => (mobile ? dismiss() : onClose())} style={{ zIndex: 100 + idx * 2 }} />
      <div className={cx('sheetwrap', kind)} style={{ zIndex: 101 + idx * 2 }}>
        <motion.div className="enter" {...enter} transition={{ type: 'spring', duration: 0.45, bounce: 0 }} style={{ transformOrigin: '50% 0' }}>
          <motion.section ref={ref} className={cx('sheet glass-strong', size === 'wide' && 'wide')} role="dialog" aria-modal="true" aria-label={title} data-testid={testId ?? 'sheet'} style={{ y: mobile ? y : 0 }}>
            <div className="dragzone" onPointerDown={dn} onPointerMove={mv} onPointerUp={up} onPointerCancel={up} data-testid="sheet-grab">
              {mobile && <div className="grab"><i /></div>}
              <div className="shead">
                <div style={{ minWidth: 60 }}>{left}</div>
                <h2>{title}</h2>
                <div style={{ minWidth: 60, display: 'flex', justifyContent: 'flex-end' }}>{right ?? <button className="iconbtn press" aria-label="Close" onClick={() => (mobile ? dismiss() : onClose())}><X size={16} /></button>}</div>
              </div>
            </div>
            <div className="sbody">{children}</div>
          </motion.section>
        </motion.div>
      </div>
    </InSheet.Provider>
  );
}

/* ---------- Popover (translucent, spring from its anchor corner) ---------- */
export function Popover({ open, onClose, children, align = 'right', style, testId }: { open: boolean; onClose: () => void; children: ReactNode; align?: 'left' | 'right'; style?: CSSProperties; testId?: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 59 }} onClick={onClose} />
          <motion.div className="popover glass-strong" data-testid={testId} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ type: 'spring', duration: 0.32, bounce: 0.12 }} style={{ top: 'calc(100% + 6px)', [align]: 0, transformOrigin: `top ${align}`, ...(style as object) }}>{children}</motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

/* ---------- iOS Mail-style swipe row ---------- */
export interface SwipeAct { label: string; icon?: ReactNode; color: string; run: () => void }
export function SwipeRow({ children, leading = [], trailing = [], testId, onTap, disabled }: { children: ReactNode; leading?: SwipeAct[]; trailing?: SwipeAct[]; testId?: string; onTap?: () => void; disabled?: boolean }) {
  const x = useMotionValue(0); const AW = 82; const lw = leading.length * AW; const tw = trailing.length * AW;
  const st = useRef<{ x0: number; y0: number; b0: number; on: boolean; id: number } | null>(null); const vt = useRef(new VelocityTracker()); const moved = useRef(false); const open = useRef(0);
  const [w, setW] = useState(400); const ref = useRef<HTMLDivElement>(null);
  // Only reveal an action layer while the face is actually moved that way, so no colour bleeds at rest.
  const leadO = useTransform(x, v => (v > 0.5 ? 1 : 0)); const trailO = useTransform(x, v => (v < -0.5 ? 1 : 0));
  useLayoutEffect(() => { if (ref.current) setW(ref.current.offsetWidth); }, []);
  const dn = (e: React.PointerEvent) => { if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return; x.stop(); st.current = { x0: e.clientX, y0: e.clientY, b0: x.get(), on: false, id: e.pointerId }; vt.current.reset(e.clientX); moved.current = false; };
  const mv = (e: React.PointerEvent) => {
    const s = st.current; if (!s) return; const dx = e.clientX - s.x0, dy = e.clientY - s.y0;
    if (!s.on) { if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) { s.on = true; moved.current = true; (e.currentTarget as HTMLElement).setPointerCapture(s.id); } else if (Math.abs(dy) > 10) { st.current = null; return; } else return; }
    let v = s.b0 + dx; // 1:1 tracking, rubber-banding past the action bounds
    if (v > lw) v = lw + rubber(v - lw, w); if (v < -tw) v = -tw - rubber(-tw - v, w);
    if (!lw && v > 0) v = rubber(v, w); if (!tw && v < 0) v = -rubber(-v, w);
    x.set(v); vt.current.push(e.clientX);
  };
  const up = () => {
    const s = st.current; st.current = null; if (!s || !s.on) return;
    const v = vt.current.get(); const proj = x.get() + project(v) * 0.6;
    if (lw && proj > lw * 0.9 && leading[0]) { open.current = 0; springTo(x, 0, v); leading[0].run(); return; }
    if (tw && proj < -(tw + 90) && trailing.length) { const last = trailing[trailing.length - 1]; springTo(x, -w, v, () => { last.run(); x.set(0); }); return; }
    if (tw && proj < -tw * 0.45) { open.current = -tw; springTo(x, -tw, v); return; }
    open.current = 0; springTo(x, 0, v);
  };
  const clickCap = (e: React.MouseEvent) => { if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false; return; } if (open.current) { e.stopPropagation(); e.preventDefault(); open.current = 0; springTo(x, 0); } };
  const close = () => { open.current = 0; springTo(x, 0); };
  return (
    <div className="swipe" ref={ref} data-testid={testId}>
      {lw > 0 && <motion.div className="actions left" style={{ width: lw, opacity: leadO }}>{leading.map((a, i) => <button key={i} className="act" style={{ background: a.color, width: AW }} onClick={() => { a.run(); close(); }}>{a.icon}{a.label}</button>)}</motion.div>}
      {tw > 0 && <motion.div className="actions right" style={{ width: tw, opacity: trailO }}>{trailing.map((a, i) => <button key={i} className="act" style={{ background: a.color, width: AW }} onClick={() => { a.run(); close(); }}>{a.icon}{a.label}</button>)}</motion.div>}
      <motion.div className="face press-row" style={{ x }} onPointerDown={dn} onPointerMove={mv} onPointerUp={up} onPointerCancel={up} onClickCapture={clickCap} onClick={onTap}>{children}</motion.div>
    </div>
  );
}

/* ---------- Long-press context menu (400ms) + right-click ---------- */
export interface MenuItem { label: string; icon?: ReactNode; run: () => void; danger?: boolean }
export function WithContext({ menu, preview, children, style }: { menu: MenuItem[]; preview?: ReactNode; children: ReactNode; style?: CSSProperties }) {
  const [at, setAt] = useState<DOMRect | null>(null); const ref = useRef<HTMLDivElement>(null); const suppress = useRef(false);
  const openMenu = () => { if (ref.current) { suppress.current = true; setAt(ref.current.getBoundingClientRect()); } };
  const dn = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const sx = e.clientX, sy = e.clientY; const t = setTimeout(openMenu, 400);
    const cancel = () => { clearTimeout(t); window.removeEventListener('pointermove', m); window.removeEventListener('pointerup', cancel); window.removeEventListener('pointercancel', cancel); };
    const m = (ev: PointerEvent) => { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) cancel(); };
    window.addEventListener('pointermove', m); window.addEventListener('pointerup', cancel); window.addEventListener('pointercancel', cancel);
  };
  useEffect(() => { if (!at) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape') { setAt(null); suppress.current = false; } }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [at]);
  const H = typeof window !== 'undefined' ? window.innerHeight : 800;
  const below = at ? at.bottom + 12 + menu.length * 44 < H : true;
  return (
    <div ref={ref} style={style} onPointerDown={dn} onContextMenu={e => { e.preventDefault(); openMenu(); }} onClickCapture={e => { if (suppress.current) { e.stopPropagation(); e.preventDefault(); suppress.current = false; } }}>
      {children}
      {createPortal(
        <AnimatePresence>
          {at && (
            <>
              <motion.div key="s" className="scrim glass" data-testid="ctx-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ zIndex: 200, background: 'var(--scrim)' }} onClick={() => { setAt(null); suppress.current = false; }} onContextMenu={e => { e.preventDefault(); setAt(null); }} />
              <motion.div key="p" data-testid="ctx-preview" initial={{ scale: 1, opacity: 1 }} animate={{ scale: 1.04 }} exit={{ scale: 1, opacity: 0 }} transition={{ type: 'spring', duration: 0.4, bounce: 0.2 }} style={{ position: 'fixed', zIndex: 201, left: at.left, top: below ? at.top : at.top - 0, width: at.width, background: 'var(--surface)', borderRadius: 16, overflow: 'hidden', boxShadow: 'var(--shadow)', transformOrigin: 'center' }}>{preview ?? children}</motion.div>
              <motion.div key="m" className="menu glass-strong" data-testid="ctx-menu" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ type: 'spring', duration: 0.38, bounce: 0.15 }} style={{ position: 'fixed', zIndex: 202, left: clamp(at.left + 12, 8, window.innerWidth - 248), ...(below ? { top: at.bottom + 14 } : { bottom: H - at.top + 14 }), width: 236, borderRadius: 14, padding: 6, boxShadow: 'var(--shadow)', transformOrigin: below ? 'top left' : 'bottom left' }}>
                {menu.map((m, i) => <button key={i} className={m.danger ? 'danger' : ''} onClick={() => { setAt(null); suppress.current = false; m.run(); }}>{m.label}{m.icon}</button>)}
              </motion.div>
            </>
          )}
        </AnimatePresence>, document.body)}
    </div>
  );
}

/* ---------- Shared-element overlay (card expands into detail) ---------- */
export function SharedOverlay({ layoutId, onClose, children, color, label }: { layoutId: string; onClose: () => void; children: ReactNode; color?: string; label: string }) {
  const mobile = useIsMobile();
  useEffect(() => { const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [onClose]);
  return createPortal(
    <>
      <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} style={{ zIndex: 90 }} />
      <div style={{ position: 'fixed', inset: 0, zIndex: 91, display: 'grid', placeItems: mobile ? 'stretch' : 'center', pointerEvents: 'none', padding: mobile ? 0 : 28 }}>
        <motion.div layoutId={layoutId} role="dialog" aria-label={label} data-testid="shared-detail" className="glass-strong" transition={{ type: 'spring', duration: 0.5, bounce: 0.06 }} style={{ pointerEvents: 'auto', width: mobile ? '100%' : 'min(880px,100%)', maxHeight: mobile ? '100%' : '88vh', height: mobile ? '100%' : 'auto', borderRadius: mobile ? 0 : 26, overflow: 'hidden', background: 'var(--surface2)', boxShadow: 'var(--shadow)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ height: 6, background: color ?? 'var(--rose)', flex: 'none' }} />
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.12 } }} exit={{ opacity: 0, transition: { duration: 0.08 } }} style={{ overflowY: 'auto', flex: 1, position: 'relative', padding: mobile ? '20px 16px 40px' : '24px 28px 32px' }}>
            <button className="iconbtn press" aria-label="Close detail" data-testid="shared-close" onClick={onClose} style={{ position: 'absolute', top: 16, right: 16, zIndex: 3 }}><X size={16} /></button>
            {children}
          </motion.div>
        </motion.div>
      </div>
    </>, document.body);
}

/* ---------- Push navigation (mobile) / column (desktop) with interactive swipe-back edge gesture ---------- */
export function Split({ list, detail, hasDetail, onBack, empty }: { list: ReactNode; detail: ReactNode; hasDetail: boolean; onBack: () => void; empty?: ReactNode }) {
  const mobile = useIsMobile();
  const x = useMotionValue(0); const vt = useRef(new VelocityTracker()); const st = useRef<number | null>(null); const ref = useRef<HTMLDivElement>(null);
  if (!mobile) return (
    <div className="split"><div className="listcol">{hasDetail ? <ActionsContext.Provider value={null}>{list}</ActionsContext.Provider> : list}</div><div className="detailcol">{hasDetail ? detail : (empty ?? <div style={{ height: '100%', display: 'grid', placeItems: 'center', color: 'var(--ink3)', fontWeight: 600 }}>Select an item</div>)}</div></div>
  );
  const dn = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); if (e.clientX - r.left > 28) return; x.stop(); st.current = e.clientX; vt.current.reset(e.clientX); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); };
  const mv = (e: React.PointerEvent) => { if (st.current == null) return; x.set(Math.max(0, e.clientX - st.current)); vt.current.push(e.clientX); };
  const up = () => { if (st.current == null) return; st.current = null; const v = vt.current.get(); const w = ref.current?.offsetWidth ?? 390; const proj = x.get() + project(v) * 0.4; if (proj > w * 0.45) springTo(x, w, v, () => { onBack(); x.set(0); }); else springTo(x, 0, v); };
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <motion.div style={{ position: 'absolute', inset: 0 }} animate={{ x: hasDetail ? '-22%' : 0, opacity: hasDetail ? 0.6 : 1 }} transition={{ type: 'spring', duration: 0.45, bounce: 0 }}>{list}</motion.div>
      <AnimatePresence>
        {hasDetail && (
          <motion.div key="push" ref={ref} className="pushed" data-testid="pushed" initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', duration: 0.45, bounce: 0 }} onPointerDown={dn} onPointerMove={mv} onPointerUp={up} onPointerCancel={up}>
            <motion.div style={{ x, position: 'absolute', inset: 0, background: 'var(--bg)' }}>{detail}</motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- Editable text cell ---------- */
export function Cell({ value, onCommit, num, testId, placeholder, ariaLabel }: { value: string | number; onCommit: (v: string) => void; num?: boolean; testId?: string; placeholder?: string; ariaLabel?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (num && value !== '' ? Number(value).toLocaleString('en-IN') : String(value ?? ''));
  return <input className={cx('cell', num && 'r')} data-testid={testId} aria-label={ariaLabel} placeholder={placeholder} inputMode={num ? 'numeric' : 'text'} value={shown} onFocus={e => { setDraft(String(value ?? '')); requestAnimationFrame(() => e.target.select()); }} onChange={e => setDraft(e.target.value)} onBlur={() => { if (draft !== null && draft !== String(value)) onCommit(draft); setDraft(null); }} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setDraft(null); (e.target as HTMLInputElement).blur(); } }} />;
}

export const Empty = ({ children }: { children: ReactNode }) => <div style={{ padding: 28, textAlign: 'center', color: 'var(--ink3)', fontWeight: 600 }}>{children}</div>;
export function Field({ label, children }: { label: string; children: ReactNode }) { return <div style={{ marginBottom: 12 }}><label className="lbl">{label}</label>{children}</div>; }

/** springs a number display (count up) */
export function CountUp({ to, format = (n: number) => String(Math.round(n)) }: { to: number; format?: (n: number) => string }) {
  const [v, setV] = useState(reduced() ? to : 0);
  useEffect(() => { if (reduced()) { setV(to); return; } const c = animate(0, to, { type: 'spring', duration: 1.1, bounce: 0, onUpdate: setV }); return () => c.stop(); }, [to]);
  return <>{format(v)}</>;
}
export const useMemoList = useMemo;

/* ---------- Round 2 helpers ---------- */
export function useNow(ms = 1000) {
  const [n, setN] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return n;
}

/** Form sheet: Cancel / Save in the bar, optional destructive Delete at the foot. */
export function EditSheet({ open, onClose, title, onSave, canSave = true, onDelete, children, testId, size, saveLabel = 'Save', deleteLabel = 'Delete' }: { open: boolean; onClose: () => void; title: string; onSave: () => void; canSave?: boolean; onDelete?: () => void; children: ReactNode; testId?: string; size?: 'md' | 'wide' | 'side'; saveLabel?: string; deleteLabel?: string }) {
  return (
    <Sheet open={open} onClose={onClose} title={title} testId={testId ?? 'form-sheet'} size={size} left={<button className="link press" onClick={onClose}>Cancel</button>}
      right={<button className="btn sm press" data-testid="sheet-save" disabled={!canSave} onClick={onSave}>{saveLabel}</button>}>
      {children}
      {onDelete && <button className="btn red lg press" data-testid="sheet-delete" style={{ marginTop: 14 }} onClick={onDelete}>{deleteLabel}</button>}
    </Sheet>
  );
}

/** Real file input with preview. onPick receives the already-downscaled data URL. */
export function ImagePicker({ value, onPick, onClear, label = 'Add photo', testId, accept = 'image/*', height = 120 }: { value?: string; onPick: (file: File) => void; onClear?: () => void; label?: string; testId?: string; accept?: string; height?: number }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div>
      <input ref={ref} type="file" accept={accept} data-testid={testId} style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ''; }} />
      {value ? (
        <div style={{ position: 'relative' }}>
          <div className="photo-thumb" data-testid={testId ? testId + '-preview' : undefined} style={{ height, borderRadius: 14, backgroundImage: `url(${value})` }} />
          <div className="hstack" style={{ position: 'absolute', right: 8, bottom: 8, gap: 6 }}>
            <button type="button" className="btn sm gray press glass" onClick={() => ref.current?.click()}>Replace</button>
            {onClear && <button type="button" className="btn sm red press" style={{ background: 'rgba(255,255,255,.85)' }} onClick={onClear}>Remove</button>}
          </div>
        </div>
      ) : <button type="button" className="btn gray press" style={{ width: '100%', height: 44, borderRadius: 12 }} onClick={() => ref.current?.click()}>{label}</button>}
    </div>
  );
}

export function Stepper({ value, onChange, step = 250, min = 0, max = 100000, format, testId }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; format?: (v: number) => string; testId?: string }) {
  return (
    <div className="stepper" data-testid={testId}>
      <button type="button" aria-label="Decrease" data-testid={testId ? testId + '-minus' : undefined} onClick={() => onChange(Math.max(min, value - step))}>−</button>
      <b>{format ? format(value) : value}</b>
      <button type="button" aria-label="Increase" data-testid={testId ? testId + '-plus' : undefined} onClick={() => onChange(Math.min(max, value + step))}>+</button>
    </div>
  );
}

/** Row with swipe-left actions Edit + Delete and tap to edit (the standard pattern for every list). */
export function EditableRow({ children, onEdit, onDelete, testId, leading, extraTrailing }: { children: ReactNode; onEdit: () => void; onDelete: () => void; testId?: string; leading?: SwipeAct[]; extraTrailing?: SwipeAct[] }) {
  return (
    <SwipeRow testId={testId} onTap={onEdit} leading={leading}
      trailing={[...(extraTrailing ?? []), { label: 'Edit', icon: <PencilIcon size={20} />, color: '#8E6E34', run: onEdit }, { label: 'Delete', icon: <TrashIcon size={20} />, color: 'var(--red)', run: onDelete }]}>
      {children}
    </SwipeRow>
  );
}

/** Draft state for a form sheet: reset from the target (item or 'new') whenever it changes. */
export function useDraft<T extends { id: string }>(target: T | 'new' | null, blank: () => T) {
  const [f, setF] = useState<T>(() => blank());
  useEffect(() => { if (target === 'new') setF(blank()); else if (target) setF(structuredClone(target)); }, [target]); // eslint-disable-line
  return [f, (p: Partial<T>) => setF(x => ({ ...x, ...p })), target === 'new'] as const;
}
export const ChoiceChips = <T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) => (
  <div className="hstack wrap" style={{ gap: 6 }}>{options.map(o => <button key={o.value} type="button" className="chip press" aria-pressed={value === o.value} onClick={() => onChange(o.value)} style={{ padding: '7px 13px', fontSize: 13.5, ...(value === o.value ? { background: 'var(--rose)', color: '#fff' } : null) }}>{o.label}</button>)}</div>
);
