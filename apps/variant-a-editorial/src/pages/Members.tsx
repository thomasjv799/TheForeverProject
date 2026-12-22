import { useEffect } from 'react';
import { Wand2, Download, RotateCcw, Unplug } from 'lucide-react';
import type { Connection, MemberId } from '@mock';
import { insights, homeSpace, inr, fmtDate, member, fmtShort } from '@mock';
import { permissionModules, activityLog } from '../data/extra';
import { useStore } from '../store';
import { ActivityRow } from '../components/shared';
import { usesApi } from '../data/source';
import { Page, PageHead, Chip, Avatar, ScrollHeading, Seg, Bar, CheckBox } from '../components/ui';
import { useState } from 'react';

const roleLabel = { owner: 'Owner', family_coordinator: 'Family coordinator', helper: 'Helper' } as const;

const scopeLabel: Record<string, string> = { 'workspace:read': 'read', 'workspace:write': 'write', myspace: 'My space', 'files:write': 'files', 'workspace:delete': 'delete' };

function ConnectedApps() {
  const connections = useStore(s => s.connections);
  const revoke = useStore(s => s.revokeConnection);
  const url = `${usesApi ? location.origin : 'https://<your API>'}/mcp`;
  const day = (iso: string) => fmtDate(iso.slice(0, 10));
  return (
    <section><ScrollHeading title="Connected apps" />
      <p className="small mute" style={{ margin: '0 0 12px' }}>Apps like Claude Desktop that plan with you through MCP. They act as you, within your role, and their changes show as yours, “via” the app. Add one with the URL <code>{url}</code>.</p>
      {connections.length === 0
        ? <div className="small mute">No apps connected.</div>
        : <div className="rows">{connections.map((c: Connection) => <div key={c.id} className="row">
            <div className="grow"><b>{c.clientName}</b><div className="small mute">Connected {day(c.connectedAt)}{c.lastUsedAt ? ` · last used ${day(c.lastUsedAt)}` : ''} · {c.scopes.map(x => scopeLabel[x] ?? x).join(', ')}</div></div>
            <button className="btn" aria-label={`Disconnect ${c.clientName}`} onClick={() => void revoke(c.id)}><Unplug size={14} /> Disconnect</button>
          </div>)}</div>}
    </section>
  );
}

export default function MembersPage() {
  const { permissions, theme, viewer, say, activity, members, workspace, functions } = useStore();
  const details = [workspace.weddingDate ? fmtDate(workspace.weddingDate) : 'Wedding date not fixed yet', workspace.place,
    `${functions.length} ${functions.length === 1 ? 'function' : 'functions'}`, workspace.tradition].filter(Boolean).join(' · ');
  const log = usesApi ? activity : activityLog;
  const set = useStore(s => s.set);
  const [sel, setSel] = useState<MemberId>('amma');
  const [notif, setNotif] = useState({ email: true, digest: true, quiet: false });
  return (
    <Page>
      <PageHead title="Members & settings" sub="Who can see what. Owners see everything in Our space; family members see only their slice." />
      <section><ScrollHeading title="Members" />
        <div className="rows">{members.map(m => <div key={m.id} className="row"><Avatar id={m.id} size="lg" /><div className="grow"><b>{m.name}</b><div className="small mute">{m.scope}</div></div><Chip tone={m.role === 'owner' ? 'sage' : 'gold'}>{roleLabel[m.role]}</Chip></div>)}</div></section>
      {/* The role editor and "Viewing as" are design-only: nothing behind them is saved, so api mode leaves them out. */}
      {!usesApi && <section><ScrollHeading title="Role editor" aside={<Seg value={sel} onChange={setSel} options={members.filter(m => m.role !== 'owner').map(m => ({ id: m.id, label: m.short }))} />} />
        <div className="grid4" style={{ gap: 0 }}>{permissionModules.map(mod => <div key={mod} className="row" style={{ borderRight: '1px solid var(--line)', padding: '12px 16px' }}><span className="grow">{mod}</span>
          <button role="switch" aria-checked={permissions[sel][mod]} aria-label={`${member(sel)?.short} can access ${mod}`} onClick={() => set({ permissions: { ...permissions, [sel]: { ...permissions[sel], [mod]: !permissions[sel][mod] } } })} style={{ width: 46, height: 26, borderRadius: 13, border: 0, background: permissions[sel][mod] ? 'var(--sage)' : 'var(--line-strong)', position: 'relative', transition: 'background .2s' }}><span style={{ position: 'absolute', top: 3, left: permissions[sel][mod] ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'left .2s' }} /></button></div>)}</div>
      </section>}
      <ConnectedApps />
      <section className="split">
        <div><ScrollHeading title="Activity log" /><div className="rows">{log.map((a, i) => <ActivityRow key={i} a={a} />)}</div></div>
        <div className="stack l"><ScrollHeading title="Settings" />
          <div className="stack s"><span className="eyebrow">Theme</span><Seg value={theme} onChange={t => set({ theme: t })} label="Theme" options={[{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }]} /></div>
          <div className="stack s"><span className="eyebrow">Wedding details</span><div className="small" data-testid="wedding-details">{details}</div></div>
          {/* Nothing saves the notification settings, exports data or resets a real workspace, so api mode leaves them out (#48). */}
          {!usesApi && <div className="stack s"><span className="eyebrow">Notifications</span>{([['email', 'Email updates'], ['digest', 'Weekly digest'], ['quiet', 'Quiet hours 10 PM to 7 AM']] as const).map(([k, l]) => <label key={k} className="hstack" style={{ cursor: 'pointer' }}><input type="checkbox" checked={notif[k]} onChange={e => setNotif({ ...notif, [k]: e.target.checked })} /> {l}</label>)}</div>}
          <div className="stack s"><span className="eyebrow">My space</span><div className="small">New goals, habits and grooming items start Visible to your partner, read-only. Make any of them Private and your partner sees only that it counts towards your progress. Your journal is never shown, and family and helpers see none of My space.</div></div>
          {!usesApi && <div className="stack s"><span className="eyebrow">Viewing as (demo)</span><Seg value={viewer} onChange={v => set({ viewer: v })} options={[{ id: 'thomas', label: 'Thomas' }, { id: 'helena', label: 'Helena' }]} /></div>}
          {!usesApi && <div className="hstack"><button className="btn" onClick={() => say('Export started (mock)')}><Download size={14} /> Export data</button><button className="btn" onClick={() => { useStore.getState().resetAll(); say('Demo data reset'); }}><RotateCcw size={14} /> Reset demo data</button></div>}
        </div>
      </section>
    </Page>
  );
}

export function Assistant() {
  const set = useStore(s => s.set);
  useEffect(() => { set({ aiOpen: true }); }, [set]);
  return (
    <Page>
      <PageHead title="AI planning assistant" sub="Reads Our space only. Ask what is left, who has not replied, or how to split the work." ><button className="btn primary" onClick={() => set({ aiOpen: true })}><Wand2 size={14} /> Open assistant</button></PageHead>
      <section><ScrollHeading title="What it noticed today" />
        {insights.map((i, k) => <div key={k} className="insight"><Chip tone={i.severity === 'warn' ? 'rose' : 'sage'}>{i.scope}</Chip><span>{i.text}</span></div>)}</section>
    </Page>
  );
}

export function LifeAfter() {
  const hs = homeSpace; const setup = useStore(s => s.homeSetup);
  return (
    <Page>
      <PageHead eyebrow="A glimpse of June 2027" title="Life after the wedding" sub="The same workspace, grown up: a Home space for the household you are building. Concept screen."><Chip tone="plum">Concept</Chip></PageHead>
      <div className="grid3"><div className="stat"><b>{inr(hs.spentThisMonth)}</b><span>spent of {inr(hs.householdBudget)} this month</span><Bar pct={(hs.spentThisMonth / hs.householdBudget) * 100} tone="sage" /></div><div className="stat"><b>{hs.bills.length}</b><span>bills due soon</span></div><div className="stat"><b>{setup.filter(s => s.done).length}/{setup.length}</b><span>home setup done</span></div></div>
      <section className="grid2" style={{ gap: 48 }}>
        <div><ScrollHeading title="Bills" /><div className="rows">{hs.bills.map(b => <div key={b.name} className="row"><div className="grow"><b>{b.name}</b><div className="small mute">Due {fmtDate(b.due)}</div></div><span className="num">{inr(b.amount)}</span><Chip tone={b.auto ? 'sage' : 'gold'}>{b.auto ? 'Auto-pay' : 'Manual'}</Chip></div>)}</div></div>
        <div><ScrollHeading title="Savings goals" /><div className="stack">{hs.savings.map(s => <div key={s.title} className="stack s"><div className="hstack" style={{ justifyContent: 'space-between' }}><span>{s.title}</span><span className="small mute num">{inr(s.current)} / {inr(s.target)}</span></div><Bar pct={(s.current / s.target) * 100} /></div>)}</div></div>
      </section>
      <section className="grid2" style={{ gap: 48 }}>
        <div><ScrollHeading title="Dates to remember" /><div className="rows">{hs.dates.map(d => <div key={d.title} className="row"><div className="grow"><b>{d.title}</b><div className="small mute">{d.who}</div></div><span className="small">{fmtDate(d.date)}</span></div>)}</div></div>
        <div><ScrollHeading title="Home setup" /><div className="rows">{setup.map((s, i) => <div key={s.item} className="row"><CheckBox on={s.done} label={s.item} onChange={() => useStore.setState(st => ({ homeSetup: st.homeSetup.map((x, j) => j === i ? { ...x, done: !x.done } : x) }))} /><span>{s.item}</span></div>)}</div></div>
      </section>
    </Page>
  );
}
