import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Upload, Eye, Search, Leaf, MapPin, Tag, Mail, Download, UserPlus, X, Check, TriangleAlert } from 'lucide-react';
import { functions, guestSummary, type Guest, type RSVP } from '@mock';
import { dupSummary, csvDupes, csvMissingPhone, generateImported } from '../data/extra';
import { useStore } from '../store';
import { Drawer, Empty, Modal, PageHeader, Pill, Rsvp, Vis, Check_ } from '../components/ui';
import { done } from '../hooks';
import { download } from '../lib';

const fns = functions.filter(f => f.status === 'upcoming');
const next: Record<RSVP, RSVP> = { pending: 'yes', yes: 'maybe', maybe: 'no', no: 'pending' };
const sideLabel = { bride: "Bride's", groom: "Groom's", friends: 'Friends' };

function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { setGuests, guests } = useStore();
  const [step, setStep] = useState<'pick' | 'review'>('pick'); const [skip, setSkip] = useState<Record<number, boolean>>({ 0: true, 1: true, 2: true, 3: true });
  const close = () => { setStep('pick'); onClose(); };
  const doImport = () => {
    const n = dupSummary.fresh + csvDupes.filter((_, i) => !skip[i]).length;
    const rows = generateImported(n, guests.length); const ids = new Set(rows.map(r => r.id));
    setGuests(g => [...rows, ...g]); close(); done(`${n} guests imported`, () => setGuests(g => g.filter(x => !ids.has(x.id))), `${csvDupes.filter((_, i) => skip[i]).length} duplicates skipped`);
  };
  return (
    <Modal open={open} onClose={close} title="Import guests from CSV" wide foot={step === 'pick' ? <><button className="btn" onClick={close}>Cancel</button><button className="btn primary" onClick={() => setStep('review')}>Use sample file</button></> : <><button className="btn" onClick={() => setStep('pick')}>Back</button><button className="btn primary" onClick={doImport}>Import {dupSummary.fresh + csvDupes.filter((_, i) => !skip[i]).length} guests</button></>}>
      {step === 'pick' ? (
        <div className="flex col g12"><div className="card" style={{ borderStyle: 'dashed', textAlign: 'center', padding: 36 }}><Upload size={26} color="var(--ink3)" /><div className="med mt8">Drop a CSV or contacts export</div><div className="small muted">guests_sangeet_v3.csv · 64 rows detected (sample)</div></div><div className="small muted">Columns matched: Name, Phone, City, Side, Relation. We review duplicates before anything is added.</div></div>
      ) : (
        <div className="flex col g12">
          <div className="flex g8 wrap" data-testid="import-summary"><Pill kind="sage">{dupSummary.fresh} new</Pill><Pill kind="gold">{dupSummary.dupes} possible duplicates</Pill><Pill kind="rose">{dupSummary.missingPhone} missing phone</Pill></div>
          <div className="eyebrow">Possible duplicates · skipped by default</div>
          {csvDupes.map((d, i) => <div key={i} className="row-line small"><Check_ on={!!skip[i]} onChange={v => setSkip(s => ({ ...s, [i]: v }))} label={'Skip ' + d.incoming} /><div className="grow"><b>{d.incoming}</b> <span className="muted">matches {d.existing}</span><div className="tiny muted">{d.why}</div></div><span className="tiny">{skip[i] ? 'Skip' : 'Import anyway'}</span></div>)}
          <div className="eyebrow mt8">Missing phone</div><div className="small muted flex ai-c g6"><TriangleAlert size={13} color="var(--gold)" />{csvMissingPhone.join(', ')} will be imported without a phone number.</div>
        </div>
      )}
    </Modal>
  );
}

function GuestDrawer({ g, close }: { g: Guest; close: () => void }) {
  const { setGuests, roomAssign } = useStore();
  const setR = (fid: string) => setGuests(gs => gs.map(x => x.id === g.id ? { ...x, rsvp: { ...x.rsvp, [fid]: next[x.rsvp[fid]] } } : x));
  return (
    <div className="flex col g16" data-testid="guest-drawer">
      <div><div className="eyebrow">{sideLabel[g.side]} side · {g.relation}</div><div className="h2 mt4">{g.name}</div><div className="small muted">{g.household} household · {g.headcount} {g.headcount === 1 ? 'person' : 'people'}</div></div>
      <div className="small flex col g4"><span><MapPin size={12} style={{ verticalAlign: -1 }} /> {g.city || 'City unknown'}</span><span><Mail size={12} style={{ verticalAlign: -1 }} /> {g.phone || 'No phone yet'}</span><span><Leaf size={12} style={{ verticalAlign: -1 }} /> {g.diet}</span></div>
      <div className="flex g6 wrap">{g.tags.map(t => <Pill key={t} kind="outline">{t}</Pill>)}{g.outOfTown && <Pill kind="gold">Out of town</Pill>}</div>
      <div><div className="eyebrow mb8">RSVP by function · click to change</div>{fns.map(f => <div key={f.id} className="row-line small"><span className="grow">{f.name}</span><Rsvp v={g.rsvp[f.id] ?? 'pending'} onClick={() => setR(f.id)} /></div>)}</div>
      <div className="small"><div className="eyebrow mb8">Stay and travel</div>Room: <b>{roomAssign[g.id] ?? 'Not assigned'}</b>{g.arrival && <div className="muted mt4">Arrives {g.arrival.mode} {g.arrival.number} · {g.arrival.time} at {g.arrival.at}</div>}</div>
    </div>
  );
}

export function Guests() {
  const [sp] = useSearchParams();
  const { guests, setGuests, coordinatorPreview, setPreview } = useStore();
  const [q, setQ] = useState(sp.get('q') ?? ''); const [side, setSide] = useState('all'); const [rs, setRs] = useState('all');
  const [sel, setSel] = useState<Set<string>>(new Set()); const [open, setOpen] = useState<string | null>(null); const [imp, setImp] = useState(false);
  const rows = useMemo(() => guests.filter(g => (!coordinatorPreview || g.side === 'bride') && (side === 'all' || g.side === side) && (rs === 'all' || fns.some(f => g.rsvp[f.id] === rs)) && (g.name + g.household + g.city + g.relation).toLowerCase().includes(q.toLowerCase())), [guests, coordinatorPreview, side, rs, q]);
  const cycle = (g: Guest, fid: string) => setGuests(gs => gs.map(x => x.id === g.id ? { ...x, rsvp: { ...x.rsvp, [fid]: next[x.rsvp[fid] ?? 'pending'] } } : x));
  const toggle = (id: string) => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allOn = rows.length > 0 && rows.every(r => sel.has(r.id));
  const sideCount = (s: string) => guests.filter(g => g.side === s).reduce((a, g) => a + g.headcount, 0);
  const bulk = (label: string, fn: () => void) => <button className="btn sm" onClick={fn}>{label}</button>;
  return (
    <div className="page">
      {coordinatorPreview && <div className="banner" data-testid="preview-banner"><Eye size={16} />You’re viewing Meera’s family side · previewing as Sushma, Family coordinator<div className="grow" /><button className="btn sm" onClick={() => { setPreview(false); done('Preview ended'); }}>Exit preview</button></div>}
      <PageHeader title="Guests" sub={coordinatorPreview ? 'Only the bride’s side is visible to this role.' : `${guestSummary.invited} invited · ${guestSummary.confirmed} confirmed · ${guestSummary.declined} declined · ${guestSummary.pending} pending`}
        actions={<>{!coordinatorPreview && <button className="btn" onClick={() => { setPreview(true); done('Previewing as family coordinator'); }}><Eye size={14} />Coordinator preview</button>}{!coordinatorPreview && <button className="btn" onClick={() => setImp(true)}><Upload size={14} />Import CSV</button>}<button className="btn primary" onClick={() => useStore.getState().setUI({ quick: 'guest' })}><UserPlus size={14} />Add guest</button></>} />
      {!coordinatorPreview && <div className="grid g4c mb16" style={{ gap: 12 }}>{[['Bride’s side', sideCount('bride')], ['Groom’s side', sideCount('groom')], ['Friends', sideCount('friends')], ['Out of town', guests.filter(g => g.outOfTown).length]].map(([l, v]) => <div key={l as string} className="card" style={{ padding: 14 }}><div className="small muted">{l}</div><div className="disp num" style={{ fontSize: 28 }}>{v}</div></div>)}</div>}
      <div className="flex g8 wrap ai-c mb12">
        <div style={{ position: 'relative', width: 240 }}><Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--ink3)' }} /><input data-search className="input" style={{ paddingLeft: 30 }} placeholder="Search guests ( / )" aria-label="Search guests" value={q} onChange={e => setQ(e.target.value)} /></div>
        {!coordinatorPreview && <select className="select" style={{ width: 140 }} aria-label="Side" value={side} onChange={e => setSide(e.target.value)}><option value="all">All sides</option><option value="bride">Bride's</option><option value="groom">Groom's</option><option value="friends">Friends</option></select>}
        <select className="select" style={{ width: 150 }} aria-label="RSVP" value={rs} onChange={e => setRs(e.target.value)}><option value="all">Any RSVP</option><option value="yes">Has a yes</option><option value="pending">Has pending</option><option value="maybe">Has maybe</option><option value="no">Has a no</option></select>
        <span className="small muted">{rows.length} of {guests.length} households</span>
        {sel.size > 0 && <div className="flex g8 ai-c" style={{ marginLeft: 'auto' }} data-testid="bulk-bar"><span className="small med">{sel.size} selected</span>{bulk('Invite to function', () => { done(`${sel.size} invited to Sangeet`); setSel(new Set()); })}{bulk('Tag VIP', () => { const ids = sel; setGuests(gs => gs.map(g => ids.has(g.id) && !g.tags.includes('VIP') ? { ...g, tags: [...g.tags, 'VIP'] } : g)); done(`${sel.size} tagged VIP`); setSel(new Set()); })}{bulk('Export', () => { download('guests.csv', 'name,household,side,city\n' + rows.filter(r => sel.has(r.id)).map(r => [r.name, r.household, r.side, r.city].join(',')).join('\n'), 'text/csv'); done('Exported CSV'); })}<button className="btn ghost icon sm" aria-label="Clear selection" onClick={() => setSel(new Set())}><X size={14} /></button></div>}
      </div>
      {rows.length ? <div className="card flat" style={{ overflowX: 'auto', maxHeight: 'calc(100vh - 330px)', minHeight: 240 }}>
        <table className="tbl" data-testid="guest-table"><thead><tr><th style={{ width: 30 }}><Check_ on={allOn} onChange={v => setSel(v ? new Set(rows.map(r => r.id)) : new Set())} label="Select all" /></th><th>Guest</th><th>Side</th><th className="hide-m">Relation</th><th className="hide-m">City</th><th className="hide-m">Tags</th>{fns.map(f => <th key={f.id}>{f.name}</th>)}<th className="hide-m">Diet</th></tr></thead>
          <tbody>{rows.map(g => <tr key={g.id} className={sel.has(g.id) ? 'sel' : ''} style={{ cursor: 'pointer' }} onClick={() => setOpen(g.id)}>
            <td onClick={e => e.stopPropagation()}><Check_ on={sel.has(g.id)} onChange={() => toggle(g.id)} label={'Select ' + g.name} /></td>
            <td><div className="med">{g.name}</div><div className="tiny muted">{g.household} · {g.headcount}{g.outOfTown ? ' · out of town' : ''}</div></td>
            <td><Pill kind={g.side === 'bride' ? '' : ''} style={{ background: g.side === 'bride' ? 'var(--meera-t)' : g.side === 'groom' ? 'var(--aarav-t)' : 'var(--sunk)', color: g.side === 'bride' ? 'var(--meera)' : g.side === 'groom' ? 'var(--aarav)' : 'var(--ink2)' }}>{sideLabel[g.side]}</Pill></td>
            <td className="hide-m small">{g.relation}</td><td className="hide-m small">{g.city}</td><td className="hide-m">{g.tags.map(t => <Pill key={t} kind="outline" style={{ marginRight: 3 }}><Tag size={9} />{t}</Pill>)}</td>
            {fns.map(f => <td key={f.id} onClick={e => e.stopPropagation()}><Rsvp v={g.rsvp[f.id] ?? 'pending'} onClick={() => cycle(g, f.id)} /></td>)}
            <td className="hide-m small">{g.diet}</td></tr>)}</tbody></table></div> : <Empty sub="No guests match these filters." />}
      <div className="tiny muted mt12 flex ai-c g4"><Vis v="shared" />Click a RSVP pill to cycle Pending, Yes, Maybe, No. Click a row for the detail drawer.</div>
      <Drawer open={!!open} onClose={() => setOpen(null)}>{open && guests.find(g => g.id === open) && <GuestDrawer g={guests.find(g => g.id === open)!} close={() => setOpen(null)} />}</Drawer>
      <ImportDialog open={imp} onClose={() => setImp(false)} />
    </div>
  );
}
void Check; void Download;
