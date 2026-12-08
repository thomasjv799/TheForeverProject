import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Upload, Search, Check as CheckIcon, X as XIcon, HelpCircle, ChevronRight, Lock } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, SwipeRow, WithContext, Switch, Sheet, Split, useIsMobile, toast, Empty } from '../ui';
import { useStore, newId } from '../store';
import { csvSample } from '../data/extra';
import { RsvpPill, Chip } from '../components';

const rsvpColor: Record<M.RSVP, string> = { yes: 'var(--sage)', maybe: 'var(--gold)', no: 'var(--red)', pending: 'var(--ink3)' };
const fns = M.functions.filter(f => f.id !== 'roka');
const sideName = { bride: "Bride's side", groom: "Groom's side", friends: 'Friends' } as const;

export default function GuestsPage() {
  const { id } = useParams(); const nav = useNavigate(); const mobile = useIsMobile();
  const { guests, setRsvp } = useStore();
  const [filter, setFilter] = useState<'all' | 'pending' | 'out' | 'vip'>('all'); const [q, setQ] = useState(''); const [coord, setCoord] = useState(false); const [imp, setImp] = useState(false);
  const base = coord ? guests.filter(g => g.side === 'bride') : guests;
  const list = base.filter(g => (!q || g.name.toLowerCase().includes(q.toLowerCase())) && (filter === 'all' || (filter === 'pending' && Object.values(g.rsvp).includes('pending')) || (filter === 'out' && g.outOfTown) || (filter === 'vip' && g.tags.includes('VIP'))));
  const sel = guests.find(g => g.id === id);
  const sides = (['bride', 'groom', 'friends'] as const).filter(s => !coord || s === 'bride');
  const pane = (
    <Page title="Guests" eyebrow="Our space" testId="guests-list" right={<button className="btn sm press" data-testid="import-open" onClick={() => setImp(true)}><Upload size={14} />Import CSV</button>}>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', gap: 8, marginBottom: 12 }} data-testid="guest-summary">
        {[['Invited', M.guestSummary.invited, ''], ['Confirmed', M.guestSummary.confirmed, 'var(--sage)'], ['Declined', M.guestSummary.declined, 'var(--red)'], ['Pending', M.guestSummary.pending, 'var(--gold)']].map(([l, n, c]) => <div key={l as string} className="card" style={{ padding: 10, textAlign: 'center' }}><div className="num" style={{ fontSize: 20, color: (c as string) || undefined }}>{n}</div><div className="tiny">{l}</div></div>)}
      </div>
      <Group><Row><div className="grow"><div className="t">Preview as Family coordinator</div><div className="s">Sushma sees only the bride's side</div></div><Switch label="Family coordinator preview" on={coord} onChange={setCoord} /></Row></Group>
      {coord && <div data-testid="coord-banner" className="card hstack" style={{ marginTop: 10, background: 'var(--gold-t)', padding: 12 }}><Lock size={16} /><span style={{ fontWeight: 600 }}>You're viewing Meera's family side</span></div>}
      <div className="hstack" style={{ margin: '14px 0', flexWrap: 'wrap' }}>
        <Segmented value={filter} onChange={setFilter} testId="guest-filter" options={[{ value: 'all', label: 'All' }, { value: 'pending', label: 'Pending' }, { value: 'out', label: 'Out-of-town' }, { value: 'vip', label: 'VIP' }]} />
        <div className="grow" style={{ position: 'relative', minWidth: 140 }}><Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--ink3)' }} /><input className="field" style={{ paddingLeft: 32 }} placeholder="Search guests" value={q} onChange={e => setQ(e.target.value)} /></div>
      </div>
      {sides.map(s => { const g = list.filter(x => x.side === s); if (!g.length) return null; return (
        <div key={s}><GroupTitle right={<span className="tiny">{g.reduce((a, x) => a + x.headcount, 0)} people</span>}>{sideName[s]}</GroupTitle>
          <Group>{g.map(x => (
            <SwipeRow key={x.id} testId={'guest-row-' + x.id} onTap={() => nav('/guests/' + x.id)}
              leading={[{ label: 'Yes', icon: <CheckIcon size={20} />, color: 'var(--sage)', run: () => { fns.forEach(f => setRsvp(x.id, f.id, 'yes')); toast(`${x.name}: Yes to all`); } }]}
              trailing={[{ label: 'Maybe', icon: <HelpCircle size={20} />, color: '#C98A2E', run: () => { fns.forEach(f => setRsvp(x.id, f.id, 'maybe')); toast(`${x.name}: Maybe`); } }, { label: 'No', icon: <XIcon size={20} />, color: 'var(--red)', run: () => { fns.forEach(f => setRsvp(x.id, f.id, 'no')); toast(`${x.name}: No`); } }]}>
              <WithContext menu={[{ label: 'Open', run: () => nav('/guests/' + x.id) }, { label: 'Mark Wedding: Yes', run: () => setRsvp(x.id, 'wedding', 'yes') }, { label: 'Mark Wedding: No', run: () => setRsvp(x.id, 'wedding', 'no'), danger: true }]}>
                <div className="row" style={{ background: sel?.id === x.id ? 'var(--rose-t)' : 'var(--surface)' }}>
                  <div className="grow"><div className="t">{x.name}{x.tags.includes('VIP') && <span className="chip gold" style={{ marginLeft: 6 }}>VIP</span>}</div><div className="s">{x.household} · {x.headcount} · {x.relation} · {x.city}</div></div>
                  <div className="hstack" style={{ gap: 3 }} aria-label="RSVP per function">{fns.map(f => <i key={f.id} title={`${f.name}: ${x.rsvp[f.id]}`} className="dot" style={{ background: rsvpColor[x.rsvp[f.id] ?? 'pending'], width: 10, height: 10 }} />)}</div><ChevronRight size={15} color="var(--ink3)" />
                </div>
              </WithContext>
            </SwipeRow>))}</Group></div>); })}
      {list.length === 0 && <Empty>No guests match.</Empty>}
      <div className="tiny" style={{ textAlign: 'center', marginTop: 16 }}>Swipe right: Yes to all · swipe left: Maybe / No · long-press for more</div>
    </Page>
  );
  const detail = sel ? <GuestDetail g={sel} onBack={mobile ? () => nav('/guests') : undefined} /> : null;
  return <><Split list={pane} detail={detail} hasDetail={!!sel} onBack={() => nav('/guests')} /><ImportSheet open={imp} onClose={() => setImp(false)} /></>;
}

function GuestDetail({ g, onBack }: { g: M.Guest; onBack?: () => void }) {
  const setRsvp = useStore(s => s.setRsvp); const rooms = useStore(s => s.rooms);
  return (
    <Page title={g.name} eyebrow={`${g.relation} · ${sideName[g.side]}`} back={onBack ? 'Guests' : undefined} onBack={onBack} testId="guest-detail">
      <div className="hstack wrap" style={{ marginBottom: 14 }}>{g.tags.map(t => <Chip key={t} tone="gold">{t}</Chip>)}<Chip>{g.diet}</Chip>{g.outOfTown && <Chip tone="rose">Out-of-town</Chip>}</div>
      <Group><Row><span className="grow">Phone</span><span className="sub">{g.phone}</span></Row><Row><span className="grow">City</span><span className="sub">{g.city}</span></Row><Row><span className="grow">Household</span><span className="sub">{g.household} · {g.headcount} {g.headcount > 1 ? 'people' : 'person'}</span></Row></Group>
      <GroupTitle>RSVP per function</GroupTitle>
      <Group>{fns.map(f => <Row key={f.id}><i className="dot" style={{ background: f.color }} /><span className="grow">{f.name}</span><Segmented value={g.rsvp[f.id] ?? 'pending'} onChange={v => setRsvp(g.id, f.id, v)} options={[{ value: 'yes', label: 'Yes' }, { value: 'maybe', label: '?' }, { value: 'no', label: 'No' }, { value: 'pending', label: '…' }]} /></Row>)}</Group>
      <GroupTitle>Stay and travel</GroupTitle>
      <Group><Row><span className="grow">Room</span><span className="sub">{rooms[g.id] ?? g.room ?? 'Not assigned'}</span></Row>{g.arrival ? <Row><span className="grow">Arrival</span><span className="sub">{g.arrival.number} · {g.arrival.time} · {g.arrival.at}</span></Row> : <Row><span className="grow">Arrival</span><span className="sub">Local, no pickup</span></Row>}</Group>
    </Page>
  );
}

function ImportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { guests, set } = useStore(); const [text, setText] = useState(csvSample); const [step, setStep] = useState<'paste' | 'review'>('paste'); const [skip, setSkip] = useState<Record<number, boolean>>({});
  const rows = useMemo(() => text.trim().split('\n').slice(1).map(l => l.split(',').map(s => s.trim())).filter(r => r.length >= 2).map(([name, household, headcount, side, city]) => ({ name, household, headcount: Number(headcount) || 1, side: (['bride', 'groom', 'friends'].includes(side) ? side : 'friends') as M.Side, city: city ?? '', dup: guests.find(g => g.name.toLowerCase() === name.toLowerCase()) })), [text, guests]);
  const go = () => { setStep('review'); const d: Record<number, boolean> = {}; rows.forEach((r, i) => { if (r.dup) d[i] = true; }); setSkip(d); };
  const done = () => {
    const add = rows.filter((_, i) => !skip[i]).map(r => ({ id: newId('g'), name: r.name, household: r.household, headcount: r.headcount, side: r.side, relation: 'Imported', city: r.city, tags: [], diet: 'Veg' as const, outOfTown: false, phone: '', rsvp: { haldi: 'pending', mehendi: 'pending', sangeet: 'pending', wedding: 'pending', reception: 'pending' } as Record<string, M.RSVP> }));
    set({ guests: [...guests, ...add] }); toast(`${add.length} guests imported`); setStep('paste'); onClose();
  };
  return (
    <Sheet open={open} onClose={() => { setStep('paste'); onClose(); }} title="Import guests" testId="import-sheet" size="wide" right={step === 'review' ? <button className="btn sm press" data-testid="import-confirm" onClick={done}>Import {rows.filter((_, i) => !skip[i]).length}</button> : <button className="btn sm press" data-testid="import-review" onClick={go}>Review</button>}>
      {step === 'paste' ? <><div className="sub" style={{ marginBottom: 8 }}>Paste CSV rows: Name, Household, Headcount, Side, City.</div><textarea className="field" style={{ minHeight: 170, fontFamily: 'ui-monospace, monospace', fontSize: 13 }} value={text} onChange={e => setText(e.target.value)} /></>
        : <><div className="sub" style={{ marginBottom: 8 }}>{rows.filter(r => r.dup).length} possible duplicates found. They are skipped by default.</div><Group testId="import-rows">{rows.map((r, i) => <Row key={i}><div className="grow"><div className="t">{r.name}</div><div className="s">{r.household} · {r.headcount} · {r.side} · {r.city}</div>{r.dup && <div className="s" style={{ color: 'var(--rose)', fontWeight: 600 }}>Duplicate of {r.dup.name} ({r.dup.city})</div>}</div><Segmented value={skip[i] ? 'skip' : 'add'} onChange={v => setSkip({ ...skip, [i]: v === 'skip' })} options={[{ value: 'add', label: r.dup ? 'Add anyway' : 'Add' }, { value: 'skip', label: 'Skip' }]} /></Row>)}</Group></>}
    </Sheet>
  );
}
