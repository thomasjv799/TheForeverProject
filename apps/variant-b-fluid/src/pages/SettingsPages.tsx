import { useState } from 'react';
import { Download } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, Switch, Avatar, Check, Ring, toast } from '../ui';
import { useStore, live } from '../store';
import { permissionModules, activityLog } from '../data/extra';
import { Chip, pctOf } from '../components';

const roleLabel = { owner: 'Owner', family_coordinator: 'Family coordinator', helper: 'Helper' } as const;
export function MembersPage() {
  const { theme, perms, settings, set } = useStore(); const [sel, setSel] = useState<M.MemberId>('susan'); const m = M.member(sel)!; const locked = m.role === 'owner';
  const toggle = (k: string, v: boolean) => set({ settings: { ...settings, [k]: v } });
  return (
    <Page title="Members & settings" eyebrow="Our space" testId="members-page">
      <GroupTitle>Members</GroupTitle>
      <Group testId="members">{M.members.map(x => <Row key={x.id} selected={sel === x.id} onClick={() => setSel(x.id)}><Avatar id={x.id} size={36} /><div className="grow"><div className="t">{x.name}</div><div className="s">{x.scope}</div></div><Chip tone={x.role === 'owner' ? 'rose' : x.role === 'helper' ? 'sage' : 'gold'}>{roleLabel[x.role]}</Chip></Row>)}</Group>
      <GroupTitle>Access for {m.short}</GroupTitle>
      <Group testId="permissions">{permissionModules.map(p => <Row key={p}><span className="grow">{p}</span><Switch label={`${m.short} ${p}`} on={perms[sel][p]} onChange={v => !locked && set({ perms: { ...perms, [sel]: { ...perms[sel], [p]: v } } })} /></Row>)}</Group>
      {locked && <div className="tiny" style={{ margin: '6px 16px' }}>Owners always have full access to Our space.</div>}
      <GroupTitle>Appearance</GroupTitle>
      <Group><Row><span className="grow">Theme</span><Segmented value={theme} onChange={v => set({ theme: v })} testId="theme-seg" options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} /></Row></Group>
      <GroupTitle>Notifications and privacy</GroupTitle>
      <Group>{[['notify', 'Push notifications'], ['digest', 'Daily digest'], ['email', 'Email summaries'], ['quiet', 'Quiet hours 10 PM to 7 AM'], ['privateDefault', 'New items in My space are private']].map(([k, l]) => <Row key={k}><span className="grow">{l}</span><Switch label={l} on={!!settings[k]} onChange={v => toggle(k, v)} /></Row>)}</Group>
      <GroupTitle>Wedding details</GroupTitle>
      <Group><Row><span className="grow">Wedding date</span><span className="sub">{M.fmtDate(live.workspace.weddingDate)}</span></Row><Row><span className="grow">Church</span><span className="sub">{live.workspace.church}</span></Row><Row><span className="grow">Place</span><span className="sub">{live.workspace.place}</span></Row><Row><span className="grow">Tradition</span><span className="sub">{live.workspace.tradition}</span></Row></Group>
      <GroupTitle>Activity log</GroupTitle>
      <Group>{activityLog.map(a => <Row key={a}><span className="sub">{a}</span></Row>)}</Group>
      <div style={{ marginTop: 16 }} className="hstack"><button className="btn gray press" onClick={() => { const blob = new Blob([JSON.stringify(useStore.getState(), null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'forever-export.json'; a.click(); toast('Exported'); }}><Download size={15} />Export data</button><button className="btn red press" onClick={() => { useStore.getState().reset(); toast('Demo data reset'); }}>Reset demo data</button></div>
    </Page>
  );
}

export function LifePage() {
  const h = M.homeSpace; const [setup, setSetup] = useState<Record<number, boolean>>({});
  return (
    <Page title="Life after the wedding" eyebrow={`Home space · ${h.month}`} testId="life-page" sub="The same app, after the big day.">
      <div className="desk-two" style={{ marginBottom: 14 }}>
        <section className="card" style={{ gridColumn: 'span 6' }}><h3>Household budget</h3><div className="hstack" style={{ gap: 16 }}><Ring size={96} pct={pctOf(h.spentThisMonth, h.householdBudget)} color="var(--sage)"><b>{pctOf(h.spentThisMonth, h.householdBudget)}%</b></Ring><div><div className="num" style={{ fontSize: 28 }}>{M.inr(h.spentThisMonth)}</div><div className="sub">of {M.inr(h.householdBudget)} this month</div></div></div></section>
        <section className="card" style={{ gridColumn: 'span 6' }}><h3>Savings goals</h3><div className="stack" style={{ gap: 10 }}>{h.savings.map(s => <div key={s.title}><div className="hstack tiny"><span className="grow" style={{ fontWeight: 600 }}>{s.title}</span>{M.lakh(s.current)} / {M.lakh(s.target)}</div><div className="bar" style={{ marginTop: 4 }}><i style={{ width: pctOf(s.current, s.target) + '%', background: 'var(--sage)' }} /></div></div>)}</div></section>
      </div>
      <GroupTitle>Bills due</GroupTitle><Group>{h.bills.map(b => <Row key={b.name}><div className="grow"><div className="t">{b.name}</div><div className="s">Due {M.fmtShort(b.due)}</div></div>{b.auto && <Chip tone="sage">Auto-pay</Chip>}<b>{M.inr(b.amount)}</b></Row>)}</Group>
      <GroupTitle>Dates to remember</GroupTitle><Group>{h.dates.map(d => <Row key={d.title}><div className="grow"><div className="t">{d.title}</div><div className="s">{d.who}</div></div><span className="sub">{M.fmtDate(d.date)}</span></Row>)}</Group>
      <GroupTitle>Home setup</GroupTitle><Group>{h.setup.map((s, i) => <Row key={s.item}><Check on={setup[i] ?? s.done} onChange={() => setSetup({ ...setup, [i]: !(setup[i] ?? s.done) })} /><span className="grow">{s.item}</span></Row>)}</Group>
    </Page>
  );
}
