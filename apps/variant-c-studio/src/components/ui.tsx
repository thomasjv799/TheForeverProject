import { useEffect, useRef, useState, type ReactNode, type CSSProperties } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Lock, Eye, Check, TriangleAlert, Lightbulb, Users2 } from 'lucide-react';
import { members, member, type MemberId, type Insight, type RSVP } from '@mock';
import { useIsMobile } from '../hooks';

export function Avatar({ id, size = 26, live }: { id: MemberId | string; size?: number; live?: boolean }) {
  const m = member(id);
  return <span className={'avatar' + (live ? ' live' : '')} title={m?.name ?? id} style={{ width: size, height: size, fontSize: size * 0.42, background: m?.color ?? 'var(--ink3)' }}>{m?.initials ?? String(id)[0]?.toUpperCase()}</span>;
}
export function AvatarStack({ ids, size = 24 }: { ids: (MemberId | string)[]; size?: number }) {
  return <span className="stack">{ids.map(i => <Avatar key={i} id={i} size={size} />)}</span>;
}
export const ownerLabel = (ids: string[]) => ids.map(i => member(i)?.short ?? i).join(' & ');

export function Ring({ pct, size = 64, stroke = 6, color = 'var(--sage)', children, track = 'var(--sunk)' }: { pct: number; size?: number; stroke?: number; color?: string; children?: ReactNode; track?: string }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <span className="ring-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, Math.max(0, pct)) / 100)} style={{ transition: 'stroke-dashoffset .6s' }} />
      </svg>
      {children !== undefined && <span className="ring-c">{children}</span>}
    </span>
  );
}

export function Bar({ pct, color }: { pct: number; color?: string }) { return <div className="progress"><i style={{ width: Math.min(100, pct) + '%', background: color }} /></div>; }

export function Pill({ children, kind = '', style }: { children: ReactNode; kind?: string; style?: CSSProperties }) { return <span className={'pill ' + kind} style={style}>{children}</span>; }

export function Vis({ v }: { v: 'private' | 'summary' | 'shared' }) {
  const I = v === 'private' ? Lock : v === 'summary' ? Eye : Users2;
  return <span className="vis" title={v === 'private' ? 'Private' : v === 'summary' ? 'Partner sees status only' : 'Shared'}><I size={12} />{v === 'private' ? 'Private' : v === 'summary' ? 'Status only' : 'Shared'}</span>;
}

export const rsvpLabel: Record<RSVP, string> = { yes: 'Yes', no: 'No', maybe: 'Maybe', pending: 'Pending' };
export function Rsvp({ v, onClick }: { v: RSVP; onClick?: () => void }) {
  return <button onClick={onClick} className={'pill ' + v} style={{ border: 0, cursor: onClick ? 'pointer' : 'default' }} title={onClick ? 'Click to cycle RSVP' : undefined}>{rsvpLabel[v]}</button>;
}

export function Kbd({ keys }: { keys: string[] }) { return <span className="flex g4">{keys.map((k, i) => <span key={i} className="kbd">{k}</span>)}</span>; }

export function InsightCard({ i }: { i: Insight }) {
  return <div className={'insight ' + i.severity}>{i.severity === 'warn' ? <TriangleAlert className="ic" size={16} color="var(--gold)" /> : <Lightbulb className="ic" size={16} color="var(--ink3)" />}<span>{i.text}</span></div>;
}

export function PageHeader({ title, sub, actions, chip }: { title: string; sub?: ReactNode; actions?: ReactNode; chip?: ReactNode }) {
  const mobile = useIsMobile();
  return (
    <div className="page-h">
      <div>{chip}{!mobile && <h1 className="h1">{title}</h1>}{sub && <div className="muted mt4" style={{ maxWidth: 640 }}>{sub}</div>}</div>
      <div className="flex g8 ai-c wrap">{actions}</div>
    </div>
  );
}

export function Empty({ title = 'Nothing here, and that’s fine', sub, action }: { title?: string; sub?: string; action?: ReactNode }) {
  return <div className="empty"><svg width="54" height="22" viewBox="0 0 54 22" style={{ marginBottom: 8 }}><circle cx="20" cy="11" r="9" fill="none" stroke="var(--gold)" strokeWidth="1.6" /><circle cx="34" cy="11" r="9" fill="none" stroke="var(--rose)" strokeWidth="1.6" /></svg><div className="disp">{title}</div>{sub && <div>{sub}</div>}{action && <div className="mt12">{action}</div>}</div>;
}

export function Modal({ open, onClose, title, children, wide, foot }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; wide?: boolean; foot?: ReactNode }) {
  useEffect(() => { if (!open) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; window.addEventListener('keydown', f, true); return () => window.removeEventListener('keydown', f, true); }, [open, onClose]);
  const mobile = useIsMobile();
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="overlay" style={mobile ? { alignItems: 'flex-end', padding: 0 } : undefined} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
          <motion.div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-label={typeof title === 'string' ? title : 'Dialog'} style={mobile ? { borderRadius: '22px 22px 0 0', width: '100%' } : undefined} initial={{ y: mobile ? 80 : 12, opacity: 0, scale: mobile ? 1 : 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: mobile ? 80 : 8, opacity: 0 }} transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}>
            <div className="flex jc-b ai-c mb12"><div className="h2">{title}</div><button className="btn ghost icon" onClick={onClose} aria-label="Close"><X size={16} /></button></div>
            {children}
            {foot && <div className="flex jc-e g8 mt16">{foot}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Drawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => { if (!open) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; window.addEventListener('keydown', f, true); return () => window.removeEventListener('keydown', f, true); }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && <>
        <motion.div className="overlay" style={{ zIndex: 65, background: 'rgba(20,18,16,.2)' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
        <motion.aside className="drawer" role="dialog" initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}>
          <div className="flex jc-e"><button className="btn ghost icon" onClick={onClose} aria-label="Close panel"><X size={16} /></button></div>
          {children}
        </motion.aside>
      </>}
    </AnimatePresence>
  );
}

export function Sheet({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: ReactNode; title?: string }) {
  return (
    <AnimatePresence>
      {open && <>
        <motion.div className="overlay" style={{ zIndex: 85, alignItems: 'flex-end' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
        <motion.div className="sheet" role="dialog" aria-label={title} initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 30, stiffness: 320 }} drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, i) => { if (i.offset.y > 90) onClose(); }}>
          <div className="grab" />{title && <div className="h2 mb12">{title}</div>}{children}
        </motion.div>
      </>}
    </AnimatePresence>
  );
}

export function Popover({ open, onClose, children, width = 340, align = 'right' }: { open: boolean; onClose: () => void; children: ReactNode; width?: number; align?: 'left' | 'right' }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return; const f = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest('[data-pop-trigger]')) onClose(); }; document.addEventListener('mousedown', f); return () => document.removeEventListener('mousedown', f); }, [open, onClose]);
  return <AnimatePresence>{open && <motion.div ref={ref} className="pop" style={{ width, [align]: 0 }} initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.14 }}>{children}</motion.div>}</AnimatePresence>;
}

export function Check_({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button role="checkbox" aria-checked={on} aria-label={label} className={'check' + (on ? ' on' : '')} onClick={e => { e.stopPropagation(); onChange(!on); }}>{on && <Check size={12} strokeWidth={3} />}</button>;
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} style={{ width: 36, height: 20, borderRadius: 20, border: 0, background: on ? 'var(--sage)' : 'var(--line2)', position: 'relative', transition: 'background .2s', flex: 'none' }}><span style={{ position: 'absolute', top: 2, left: on ? 18 : 2, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left .2s' }} /></button>;
}

export function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { v: T; label: ReactNode; title?: string }[] }) {
  return <div className="seg" role="tablist">{options.map(o => <button key={o.v} role="tab" aria-selected={value === o.v} title={o.title} className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)}>{o.label}</button>)}</div>;
}

export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { v: T; label: string }[] }) {
  return <div className="tabs" role="tablist">{options.map(o => <button key={o.v} role="tab" aria-selected={value === o.v} className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)}>{o.label}</button>)}</div>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) { return <div className="field"><label>{label}</label>{children}</div>; }

/** Controlled-on-blur text/number cell. */
export function Cell({ value, onCommit, num, align, placeholder, ariaLabel, bold }: { value: string | number; onCommit: (v: string) => void; num?: boolean; align?: 'right'; placeholder?: string; ariaLabel?: string; bold?: boolean }) {
  const [v, setV] = useState(String(value)); const [focus, setFocus] = useState(false);
  useEffect(() => setV(String(value)), [value]);
  const shown = num && !focus && v !== '' && !isNaN(Number(v)) ? '₹' + Number(v).toLocaleString('en-IN') : v;
  return <input className="cell-in num" aria-label={ariaLabel} placeholder={placeholder} inputMode={num ? 'numeric' : undefined} value={shown} style={{ textAlign: align, fontWeight: bold ? 600 : undefined }} onFocus={() => setFocus(true)} onChange={e => setV(e.target.value)} onBlur={() => { setFocus(false); if (v !== String(value)) onCommit(v); }} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setV(String(value)); (e.target as HTMLInputElement).blur(); } }} />;
}

export function MemberAvatars() { return <span className="stack">{members.map(m => <Avatar key={m.id} id={m.id} size={24} />)}</span>; }
