import { Children, useEffect, useRef, useState, type ReactNode, type CSSProperties } from 'react';
import { motion, AnimatePresence, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { Check, Lock, Eye, Users, X } from 'lucide-react';
import { member } from '@mock';
import type { MemberId, Visibility } from '@mock';

export const EASE = [0.2, 0.8, 0.2, 1] as const;

/* ---- motion helpers ---- */
export function Page({ children, className = '' }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={`page ${className}`} initial="h" animate="s" variants={{ h: {}, s: { transition: { staggerChildren: reduce ? 0 : 0.08, delayChildren: reduce ? 0 : 0.05 } } }}>
      {Children.toArray(children).map((c, i) => <Item key={i}>{c}</Item>)}
    </motion.div>
  );
}
export function Item({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={className} style={style} variants={{ h: { opacity: 0, y: reduce ? 0 : 16 }, s: { opacity: 1, y: 0, transition: { duration: reduce ? 0 : 0.5, ease: EASE } } }}>
      {children}
    </motion.div>
  );
}
/** Reveals when scrolled into view. */
export function InView({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={className} initial={{ opacity: reduce ? 1 : 0, y: reduce ? 0 : 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '0px 0px -60px 0px' }} transition={{ duration: 0.6, ease: EASE, delay }}>
      {children}
    </motion.div>
  );
}
/** Section header whose rule grows and title tracks as it scrolls through the viewport. */
export function ScrollHeading({ title, aside }: { title: ReactNode; aside?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 95%', 'start 55%'] });
  const scaleX = useTransform(scrollYProgress, [0, 1], [0.15, 1]);
  const x = useTransform(scrollYProgress, [0, 1], [reduce ? 0 : -10, 0]);
  const op = useTransform(scrollYProgress, [0, 1], [reduce ? 1 : 0.35, 1]);
  return (
    <div ref={ref} className="section-title" style={{ position: 'relative', borderBottom: 'none', paddingBottom: 12 }}>
      <motion.h2 style={{ x, opacity: op, fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: 24 }}>{title}</motion.h2>
      {aside}
      <motion.span style={{ scaleX: reduce ? 1 : scaleX, transformOrigin: 'left', position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, background: 'var(--line-strong)' }} />
    </div>
  );
}
export function Parallax({ children, speed = 40, className, style }: { children: ReactNode; speed?: number; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [reduce ? 0 : speed, reduce ? 0 : -speed]);
  return <div ref={ref} className={className} style={{ overflow: 'hidden', ...style }}><motion.div style={{ y, height: '115%', marginTop: '-7%' }}>{children}</motion.div></div>;
}

/* ---- atoms ---- */
export const Avatar = ({ id, size = '' }: { id: MemberId | string; size?: '' | 'sm' | 'lg' }) => {
  const m = member(id);
  return <span className={`avatar ${size}`} style={{ background: m?.color ?? 'var(--faint)' }} title={m?.name ?? String(id)}>{m?.initials ?? String(id)[0]?.toUpperCase()}</span>;
};
export const Avatars = ({ ids }: { ids: (MemberId | string)[] }) => <span className="avatars">{ids.map(i => <Avatar key={i} id={i} size="sm" />)}</span>;
export const Chip = ({ children, tone = '', onClick, on, title }: { children: ReactNode; tone?: string; onClick?: () => void; on?: boolean; title?: string }) =>
  onClick ? <button type="button" title={title} className={`chip btnlike ${tone} ${on ? 'on' : ''}`} onClick={onClick}>{children}</button> : <span className={`chip ${tone}`} title={title}>{children}</span>;
export const Vis = ({ v }: { v: Visibility }) => (
  <span className={`vis ${v}`}>{v === 'private' ? <Lock size={11} /> : v === 'summary' ? <Eye size={11} /> : <Users size={11} />}{v === 'private' ? 'Private' : v === 'summary' ? 'Shared summary' : 'Shared'}</span>
);
export const Bar = ({ pct, tone = '' }: { pct: number; tone?: string }) => <div className={`bar ${tone}`} role="progressbar" aria-valuenow={Math.round(pct)}><i style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></div>;
export const Ring = ({ pct, size = 112, stroke = 10, color = 'var(--rose)', label, sub }: { pct: number; size?: number; stroke?: number; color?: string; label?: ReactNode; sub?: string }) => {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <span className="ring-wrap" style={{ width: size, height: size }} role="img" aria-label={`${Math.round(pct)} percent`}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--soft)" strokeWidth={stroke} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - Math.min(100, pct) / 100) }} transition={{ duration: 0.9, ease: EASE }} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span className="ring-label" style={{ fontSize: size > 90 ? 26 : 14 }}>{label ?? `${Math.round(pct)}%`}{sub && <small style={{ display: 'block', fontFamily: 'var(--font-ui)', fontSize: 10, color: 'var(--mute)', textAlign: 'center' }}>{sub}</small>}</span>
    </span>
  );
};
export const CheckBox = ({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) => (
  <button type="button" role="checkbox" aria-checked={on} aria-label={label} className={`check ${on ? 'on' : ''}`} onClick={e => { e.stopPropagation(); onChange(); }}>
    {on && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 600, damping: 22 }} style={{ display: 'grid' }}><Check size={13} strokeWidth={3} /></motion.span>}
  </button>
);
export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void; label?: string }) {
  return <div className="seg" role="tablist" aria-label={label}>{options.map(o => <button key={o.id} type="button" role="tab" aria-selected={value === o.id} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>{o.label}</button>)}</div>;
}
export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return <div className="tabs" role="tablist">{options.map(o => <button key={o.id} type="button" role="tab" aria-selected={value === o.id} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>{o.label}</button>)}</div>;
}
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="f">{label}{children}</label>;
export const PageHead = ({ title, sub, children, eyebrow }: { title: ReactNode; sub?: ReactNode; children?: ReactNode; eyebrow?: ReactNode }) => (
  <div className="page-head">
    <div>{eyebrow && <div className="eyebrow" style={{ marginBottom: 8 }}>{eyebrow}</div>}<h1>{title}</h1>{sub && <p>{sub}</p>}</div>
    {children && <div className="hstack">{children}</div>}
  </div>
);
export const SectionTitle = ({ children, aside }: { children: ReactNode; aside?: ReactNode }) => <div className="section-title"><h2>{children}</h2>{aside}</div>;

/* ---- mandala empty state ---- */
export const Mandala = ({ size = 96 }: { size?: number }) => (
  <svg className="mandala" width={size} height={size} viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden>
    <circle cx="50" cy="50" r="4" /><circle cx="50" cy="50" r="14" /><circle cx="50" cy="50" r="30" strokeDasharray="2 3" /><circle cx="50" cy="50" r="46" />
    {Array.from({ length: 12 }, (_, i) => <ellipse key={i} cx="50" cy="29" rx="5" ry="11" transform={`rotate(${i * 30} 50 50)`} />)}
    {Array.from({ length: 12 }, (_, i) => <circle key={'d' + i} cx="50" cy="8" r="1.6" transform={`rotate(${i * 30 + 15} 50 50)`} />)}
  </svg>
);
export const Empty = ({ title, text, action }: { title: string; text: string; action?: ReactNode }) => <div className="empty"><Mandala /><h3>{title}</h3><p style={{ maxWidth: 380 }}>{text}</p>{action}</div>;
export const Skel = ({ w = '100%', h = 14, style }: { w?: number | string; h?: number; style?: CSSProperties }) => <div className="skel" style={{ width: w, height: h, ...style }} />;

/* ---- overlays ---- */
export function useEscape(onClose: () => void) {
  useEffect(() => { const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [onClose]);
}
export function Drawer({ open, onClose, title, children, wide, foot, label }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean; foot?: ReactNode; label?: string }) {
  const reduce = useReducedMotion();
  useEscape(() => open && onClose());
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="scrim no-print" key="s" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onClick={onClose} />
          <motion.aside className={`drawer no-print ${wide ? 'wide' : ''}`} key="d" role="dialog" aria-modal="true" aria-label={label ?? (typeof title === 'string' ? title : 'Panel')} initial={{ opacity: 0, x: reduce ? 0 : 32 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: reduce ? 0 : 32 }} transition={{ duration: 0.26, ease: EASE }}>
            <div className="drawer-head"><div className="grow h3" style={{ fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: 20 }}>{title}</div><button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X size={16} /></button></div>
            <div className="drawer-body">{children}</div>
            {foot && <div style={{ padding: '14px 24px', borderTop: '1px solid var(--line)', display: 'flex', gap: 8, justifyContent: 'flex-end' }}>{foot}</div>}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
export function Modal({ open, onClose, title, children, foot }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; foot?: ReactNode }) {
  useEscape(() => open && onClose());
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="scrim no-print" key="s" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onClick={onClose} />
          <motion.div className="modal no-print" key="m" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : 'Dialog'} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.2, ease: EASE }}>
            <div className="hstack" style={{ justifyContent: 'space-between', marginBottom: 16 }}><h2 className="h2">{title}</h2><button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X size={16} /></button></div>
            <div className="stack l">{children}</div>
            {foot && <div className="hstack" style={{ justifyContent: 'flex-end', marginTop: 20 }}>{foot}</div>}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
export function Popover({ open, onClose, children, align = 'right', style }: { open: boolean; onClose: () => void; children: ReactNode; align?: 'left' | 'right'; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const f = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest('[data-pop-trigger]')) onClose(); };
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', f); document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', f); document.removeEventListener('keydown', k); };
  }, [open, onClose]);
  if (!open) return null;
  return <div ref={ref} className="popover" style={{ top: 'calc(100% + 6px)', [align]: 0, ...style }}>{children}</div>;
}
export const useLoading = (ms = 650) => { const [l, setL] = useState(true); useEffect(() => { const t = setTimeout(() => setL(false), ms); return () => clearTimeout(t); }, [ms]); return l; };
