import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, Download, Lock, Sun, Moon, RotateCcw, Archive, Check } from 'lucide-react';
import { members, activity, member, homeSpace, inr, fmtDate, fmtShort } from '@mock';
import { AIChat } from '../components/AIChat';
import { useStore } from '../store';
import { Avatar, Bar, PageHeader, Pill, Switch, Seg, Ring } from '../components/ui';
import { done } from '../hooks';
import { download } from '../lib';

export function AIPage() {
  return (
    <div className="page" style={{ maxWidth: 780 }}>
      <PageHeader title="Ask Forever" sub={<span className="flex ai-c g6"><Sparkles size={13} color="var(--rose)" />Sees Our space only · never your private notes</span>} />
      <div className="card" style={{ height: 'calc(100vh - 230px)', minHeight: 420 }}><AIChat /></div>
    </div>
  );
}

const roleLabel = { partner: 'Partner', coordinator: 'Family coordinator', helper: 'Helper' };
const modules = ['Guests', 'Budget', 'Tasks', 'Vendors', 'Events'];

export function Settings() {
  const st = useStore();
  const [notif, setNotif] = useState({ email: true, digest: true, quiet: false });
  return (
    <div className="page">
      <PageHeader title="Members & settings" sub="Who can see what, and how the workspace looks." />
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="card"><div className="card-h"><span className="h3">Members and roles</span></div>
          {members.map(m => <div key={m.id} className="row-line" style={{ alignItems: 'flex-start' }}><Avatar id={m.id} size={32} /><div className="grow"><div className="med small">{m.name}</div><div className="tiny muted">{m.scope}</div>
            {m.role !== 'partner' && <div className="flex g12 wrap mt8">{modules.map(mod => <label key={mod} className="flex ai-c g6 small"><Switch on={!!st.perms[m.id]?.[mod]} label={`${m.short} can access ${mod}`} onChange={v => { st.setPerm(m.id, mod, v); done(`${m.short} ${v ? 'can now see' : 'can no longer see'} ${mod}`, () => st.setPerm(m.id, mod, !v)); }} />{mod}</label>)}</div>}</div><Pill kind={m.role === 'partner' ? 'sage' : 'gold'}>{roleLabel[m.role]}</Pill></div>)}</div>
        <div className="flex col g16">
          <div className="card"><div className="card-h"><span className="h3">Appearance</span></div><div className="flex ai-c jc-b"><span className="small">Theme</span><Seg value={st.theme} onChange={st.setTheme} options={[{ v: 'light', label: <><Sun size={13} />Light</> }, { v: 'dark', label: <><Moon size={13} />Dark</> }]} /></div>
            <div className="flex ai-c jc-b mt12"><span className="small">Dashboard layout</span><Seg value={st.dashLayout} onChange={st.setLayout} options={[{ v: 'editorial', label: 'Editorial' }, { v: 'command', label: 'Command' }, { v: 'couple', label: 'Couple' }]} /></div></div>
          <div className="card"><div className="card-h"><span className="h3">Notifications</span></div>{([['email', 'Email me about changes'], ['digest', 'Weekly digest on Sundays'], ['quiet', 'Quiet hours 10 PM to 7 AM']] as const).map(([k, l]) => <div key={k} className="row-line small"><span className="grow">{l}</span><Switch on={notif[k]} label={l} onChange={v => setNotif(n => ({ ...n, [k]: v }))} /></div>)}</div>
          <div className="card"><div className="card-h"><span className="h3">Data</span></div><div className="flex g8 wrap"><button className="btn" onClick={() => { download('forever-export.json', JSON.stringify({ tasks: st.tasks, budget: st.budget, guests: st.guests, vendors: st.vendors }, null, 2), 'application/json'); done('Export ready', undefined, 'forever-export.json'); }}><Download size={14} />Export data</button><button className="btn" onClick={() => { st.resetData(); done('Sample data restored'); }}><RotateCcw size={14} />Reset sample data</button><Link className="btn" to="/onboarding">Replay onboarding</Link></div></div>
        </div>
      </div>
      <div className="card mt16"><div className="card-h"><span className="h3">Activity log</span></div>{activity.map((a, i) => <div key={i} className="row-line small"><Avatar id={a.by} size={22} /><span className="grow"><b>{member(a.by)?.short}</b> {a.text}</span><span className="tiny muted">{a.ago}</span></div>)}</div>
    </div>
  );
}

export function HomeSpace() {
  const h = homeSpace;
  return (
    <div className="page">
      <PageHeader title="Life after the wedding" sub={`Home space · ${h.month}. The same app, evolved.`} />
      <div className="card mb16 flex ai-c g16 wrap" style={{ background: 'var(--gold-t)', border: 0 }} data-testid="archived"><Archive size={26} color="var(--gold)" /><div className="grow"><div className="disp" style={{ fontSize: 26 }}>The wedding, archived</div><div className="small ink2">30 Jan 2027 · 6 functions · 600 guests · every photo, decision and memory is kept in Our Journey.</div></div><Link className="btn" to="/journey">Open the archive</Link></div>
      <div className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card"><div className="card-h"><span className="h3">Household budget</span></div><div className="disp num" style={{ fontSize: 32 }}>{inr(h.spentThisMonth)}</div><div className="small muted mb8">of {inr(h.householdBudget)} this month</div><Bar pct={(h.spentThisMonth / h.householdBudget) * 100} color="var(--rose)" /></div>
        <div className="card"><div className="card-h"><span className="h3">Bills due</span></div>{h.bills.map(b => <div key={b.name} className="row-line small"><span className="grow">{b.name}{b.auto && <Pill kind="sage" style={{ marginLeft: 6 }}>auto</Pill>}</span><span className="muted">{fmtShort(b.due)}</span><b className="num">{inr(b.amount)}</b></div>)}</div>
        <div className="card"><div className="card-h"><span className="h3">Dates to remember</span></div>{h.dates.map(d => <div key={d.title} className="row-line small"><span className="grow">{d.title}</span><span className="muted">{fmtDate(d.date)}</span></div>)}</div>
        <div className="card" style={{ gridColumn: 'span 2' }}><div className="card-h"><span className="h3">Savings goals</span></div>{h.savings.map(s => <div key={s.title} className="mb12"><div className="flex jc-b small"><span className="med">{s.title}</span><span className="muted">{inr(s.current)} / {inr(s.target)}</span></div><Bar pct={(s.current / s.target) * 100} /></div>)}</div>
        <div className="card"><div className="card-h"><span className="h3">Home setup</span></div>{h.setup.map(s => <div key={s.item} className="row-line small"><span className={'check' + (s.done ? ' on' : '')}>{s.done && <Check size={12} />}</span><span>{s.item}</span></div>)}</div>
      </div>
    </div>
  );
}
void Lock; void Ring;
