import type { ReactNode } from 'react';
import { Trash2, Clock, Check as CheckIcon, Eye, Pencil } from 'lucide-react';
import * as M from '@mock';
import { SwipeRow, WithContext, Check, Avatars, cx } from './ui';
import { useStore, live } from './store';
import { TODAY, daysUntil, urgency } from './data/source';

export const T0 = TODAY;
export const fnName = (id?: string) => live.functions.find(f => f.id === id)?.name;
export const fnColor = (id?: string) => live.functions.find(f => f.id === id)?.color ?? '#8A847C';
export const urgencyColor = (iso: string) => { const u = urgency(iso); return u === 'now' ? 'var(--rose)' : u === 'soon' ? 'var(--gold)' : u === 'later' ? 'var(--sage)' : 'var(--ink3)'; };
export const relDue = (iso: string) => { const d = daysUntil(iso); return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d === -1 ? 'Yesterday' : d < 0 ? `${-d} days late` : d < 7 ? M.fmtShort(iso).split(' ')[0] : M.fmtShort(iso).replace(/^\w+ /, ''); };
export const pctOf = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
export const byId = <T extends { id: string }>(xs: T[], id?: string) => xs.find(x => x.id === id);

export function TaskRow({ t, onOpen, selected, compact }: { t: M.Task; onOpen?: () => void; selected?: boolean; compact?: boolean }) {
  const { toggleTask, deleteTask, snoozeTask, patchTask } = useStore();
  const done = t.status === 'done'; const late = !done && daysUntil(t.due) < 0;
  const menu = [
    { label: 'Open', run: () => onOpen?.(), icon: <Eye size={16} /> },
    { label: done ? 'Mark to do' : 'Mark done', run: () => toggleTask(t.id), icon: <CheckIcon size={16} /> },
    { label: 'Mark as doing', run: () => patchTask(t.id, { status: 'doing' }), icon: <Pencil size={16} /> },
    { label: 'Snooze a day', run: () => snoozeTask(t.id, 1), icon: <Clock size={16} /> },
    { label: 'Delete', run: () => deleteTask(t.id), icon: <Trash2 size={16} />, danger: true },
  ];
  const body = (
    <div className="row" style={{ background: selected ? 'var(--rose-t)' : 'var(--surface)', cursor: 'pointer', padding: compact ? '9px 14px' : undefined }}>
      <Check on={done} onChange={() => toggleTask(t.id)} />
      <div className="grow">
        <div className="t" style={{ textDecoration: done ? 'line-through' : 'none', color: done ? 'var(--ink3)' : 'var(--ink)' }}>{t.title}</div>
        <div className="s hstack" style={{ gap: 6, marginTop: 2 }}>
          {t.functionId && <span className="hstack" style={{ gap: 4 }}><i className="dot" style={{ width: 7, height: 7, background: fnColor(t.functionId) }} />{fnName(t.functionId)}</span>}
          <span style={{ color: late ? 'var(--red)' : undefined, fontWeight: late ? 600 : 400 }}>{done ? 'Done' : relDue(t.due)}</span>
          {t.comments.length > 0 && <span>· {t.comments.length} comments</span>}
        </div>
      </div>
      {t.priority === 'high' && !done && <i className="dot" style={{ background: 'var(--rose)' }} title="High priority" />}
      <Avatars ids={t.owners} size={22} />
    </div>
  );
  return (
    <SwipeRow testId={'task-row-' + t.id} onTap={onOpen}
      leading={[{ label: done ? 'Undo' : 'Complete', icon: <CheckIcon size={20} />, color: 'var(--sage)', run: () => toggleTask(t.id) }]}
      trailing={[{ label: 'Snooze', icon: <Clock size={20} />, color: '#C98A2E', run: () => snoozeTask(t.id, 1) }, { label: 'Delete', icon: <Trash2 size={20} />, color: 'var(--red)', run: () => deleteTask(t.id) }]}>
      <WithContext menu={menu} preview={body}>{body}</WithContext>
    </SwipeRow>
  );
}

export function Widget({ title, right, children, style, testId }: { title: ReactNode; right?: ReactNode; children: ReactNode; style?: React.CSSProperties; testId?: string }) {
  return <section className="card" style={style} data-testid={testId}><h3><span className="grow">{title}</span>{right}</h3>{children}</section>;
}
export const Chip = ({ children, tone }: { children: ReactNode; tone?: 'rose' | 'sage' | 'gold' | 'red' }) => <span className={cx('chip', tone)}>{children}</span>;

export const sumSpent = (c: M.BudgetCategory) => c.items.reduce((a, i) => a + i.payments.reduce((x, p) => x + p.spent, 0), 0);
export const sumAmount = (c: M.BudgetCategory) => c.items.reduce((a, i) => a + i.amount, 0);

export function RsvpPill({ r }: { r: M.RSVP }) {
  const m = { yes: ['Yes', 'sage'], no: ['No', 'red'], maybe: ['Maybe', 'gold'], pending: ['Pending', ''] }[r] as [string, 'sage' | 'red' | 'gold' | ''];
  return <span className={cx('chip', m[1])}>{m[0]}</span>;
}

/** Today's challenge progress for the viewer (rules done / total incl. water). */
export function useChalToday() {
  const { chalRules, chalLog } = useStore();
  const today = chalLog.find(l => l.status === 'today') ?? chalLog[0];
  const checks = chalRules.filter(r => r.kind === 'check');
  const done = checks.filter(r => today?.done[r.id]).length + (today && today.waterMl >= live.chalStats.waterTargetMl ? 1 : 0);
  return { today, done, total: chalRules.length };
}
