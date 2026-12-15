import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Upload, Eye, Search, UserPlus, X, Trash2, TriangleAlert, Plane, Train, Car, Bus, Bed, ExternalLink } from 'lucide-react';
import { fmtShort, type Guest, type RSVP } from '@mock';
import { functions, hotels, guestSummary, pendingRsvp } from '../data/live';
import { dupSummary, csvDupes, csvMissingPhone, generateImported } from '../data/extra';
import { useStore, uid } from '../store';
import { Cell, Drawer, Empty, Field, Modal, PageHeader, Pill, Rsvp, Seg, Vis, Check_ } from '../components/ui';
import { done } from '../hooks';
import { download } from '../lib';

const fns = () => functions.filter(f => f.guestEvent && f.status === 'upcoming');
const next: Record<RSVP, RSVP> = { pending: 'yes', yes: 'maybe', maybe: 'no', no: 'pending' };
const sideLabel = { bride: "Bride's", groom: "Groom's", friends: 'Friends' };
const diets: Guest['diet'][] = ['Non-veg', 'Veg', 'Vegan', 'No beef', 'No pork'];
const modeIcon = { flight: Plane, train: Train, car: Car, bus: Bus };
type Pick<T extends Guest['pickup']> = Extract<Guest['pickup'], { needed: true }> & T;

const stayText = (g: Guest) => { if (!g.accommodation.needed) return null; const a = g.accommodation; const h = hotels.find(x => x.id === a.hotelId); return h && a.room ? `${h.name.split(',')[0]} · ${a.room}` : null; };
function StayPill({ g }: { g: Guest }) {
  if (!g.accommodation.needed) return <span className="tiny muted">Local</span>;
  const t = stayText(g); return t ? <Pill kind="sage"><Bed size={10} />{t}</Pill> : <Pill kind="gold"><Bed size={10} />Needs a room</Pill>;
}
function PickupPill({ g }: { g: Guest }) {
  if (!g.pickup.needed) return <span className="tiny muted">–</span>;
  const p = g.pickup; const I = modeIcon[p.mode]; return <span className="tiny flex ai-c g4" data-testid="pickup-summary"><I size={12} />{[p.number, p.date && fmtShort(p.date), p.time].filter(Boolean).join(' · ') || p.mode}</span>;
}

function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { upsert, remove, guests } = useStore();
  const [step, setStep] = useState<'pick' | 'review'>('pick'); const [skip, setSkip] = useState<Record<number, boolean>>({ 0: true, 1: true, 2: true, 3: true });
  const close = () => { setStep('pick'); onClose(); };
  const doImport = () => {
    const n = dupSummary.fresh + csvDupes.filter((_, i) => !skip[i]).length;
    const rows = generateImported(n, guests.length); rows.forEach(r => upsert('guests', r, true));
    close(); done(`${n} guests imported`, () => rows.forEach(r => remove('guests', r.id, undefined, true)), `${csvDupes.filter((_, i) => skip[i]).length} duplicates skipped`);
  };
  return (
    <Modal open={open} onClose={close} title="Import guests from CSV" wide foot={step === 'pick' ? <><button className="btn" onClick={close}>Cancel</button><button className="btn primary" onClick={() => setStep('review')}>Use sample file</button></> : <><button className="btn" onClick={() => setStep('pick')}>Back</button><button className="btn primary" onClick={doImport}>Import {dupSummary.fresh + csvDupes.filter((_, i) => !skip[i]).length} guests</button></>}>
      {step === 'pick' ? (
        <div className="flex col g12"><div className="card" style={{ borderStyle: 'dashed', textAlign: 'center', padding: 36 }}><Upload size={26} color="var(--ink3)" /><div className="med mt8">Drop a CSV or contacts export</div><div className="small muted">guests_reception_v3.csv · 64 rows detected (sample)</div></div><div className="small muted">Columns matched: Name, Phone, City, Side, Relation. We review duplicates before anything is added.</div></div>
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
  const { upsert, remove } = useStore();
  const up = (p: Partial<Guest>) => upsert('guests', { ...g, ...p } as Guest);
  const txt = (label: string, key: 'name' | 'household' | 'relation' | 'parish' | 'city' | 'phone' | 'allergies' | 'notes', area?: boolean) => (
    <Field label={label}>{area ? <textarea className="textarea" rows={2} aria-label={label} value={g[key] ?? ''} onChange={e => up({ [key]: e.target.value })} /> : <input className="input" aria-label={label} value={g[key] ?? ''} onChange={e => up({ [key]: e.target.value })} />}</Field>
  );
  const acc = g.accommodation; const pk = g.pickup;
  const hotel = hotels.find(h => h.id === (acc.needed ? acc.hotelId : undefined));
  return (
    <div className="flex col g16" data-testid="guest-drawer">
      <div><div className="eyebrow">{sideLabel[g.side]} side · {g.relation || 'Guest'}</div><div className="h2 mt4">{g.name || 'New guest'}</div><div className="tiny muted">Changes save as you type.</div></div>
      <div className="grid g2" style={{ gap: 10 }}>
        <div style={{ gridColumn: '1 / -1' }}>{txt('Name', 'name')}</div>
        {txt('Household', 'household')}
        <Field label="Headcount"><input className="input" type="number" min={1} aria-label="Headcount" value={g.headcount} onChange={e => up({ headcount: Math.max(1, Number(e.target.value) || 1) })} /></Field>
        <Field label="Side"><select className="select" aria-label="Side" value={g.side} onChange={e => up({ side: e.target.value as Guest['side'] })}><option value="bride">Bride's side</option><option value="groom">Groom's side</option><option value="friends">Friends</option></select></Field>
        {txt('Relation', 'relation')}{txt('Parish', 'parish')}{txt('City', 'city')}{txt('Phone', 'phone')}
        <Field label="Tags (comma separated)"><input className="input" aria-label="Tags" defaultValue={g.tags.join(', ')} onBlur={e => up({ tags: e.target.value.split(',').map(t => t.trim()).filter(Boolean) })} /></Field>
      </div>
      <div className="grid g2" style={{ gap: 10 }}>
        <Field label="Diet"><select className="select" aria-label="Diet" value={g.diet} onChange={e => up({ diet: e.target.value as Guest['diet'] })}>{diets.map(d => <option key={d}>{d}</option>)}</select></Field>
        {txt('Allergies', 'allergies')}
      </div>
      <div><div className="eyebrow mb8">RSVP per event</div>{fns().map(f => <div key={f.id} className="row-line small"><span className="grow">{f.name}</span><select className="select" style={{ width: 120 }} aria-label={`RSVP ${f.name}`} value={g.rsvp[f.id] ?? 'pending'} onChange={e => up({ rsvp: { ...g.rsvp, [f.id]: e.target.value as RSVP } })}><option value="yes">Yes</option><option value="maybe">Maybe</option><option value="pending">Pending</option><option value="no">No</option></select></div>)}</div>
      <div><div className="flex jc-b ai-c mb8"><span className="eyebrow">Accommodation</span><Seg value={acc.needed ? 'room' : 'local'} onChange={v => up({ accommodation: v === 'room' ? { needed: true } : { needed: false } })} options={[{ v: 'local', label: 'Local, no room needed' }, { v: 'room', label: 'Needs a room' }]} /></div>
        {acc.needed && <div className="grid g2" style={{ gap: 10 }}>
          <Field label="Hotel"><select className="select" aria-label="Hotel" value={acc.hotelId ?? ''} onChange={e => up({ accommodation: { needed: true, hotelId: e.target.value || undefined, room: undefined, nights: acc.nights } })}><option value="">Not assigned</option>{hotels.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}</select></Field>
          <Field label="Free room"><select className="select" aria-label="Room" value={acc.room ?? ''} disabled={!hotel} onChange={e => up({ accommodation: { needed: true, hotelId: acc.hotelId, room: e.target.value || undefined, nights: acc.nights } })}><option value="">Not assigned</option>{hotel?.rooms.map(r => <option key={r}>{r}</option>)}</select></Field>
          <Field label="Nights"><input className="input" aria-label="Nights" placeholder="29–31 Jan" value={acc.nights ?? ''} onChange={e => up({ accommodation: { ...acc, needed: true, nights: e.target.value } })} /></Field></div>}
      </div>
      <div><div className="flex jc-b ai-c mb8"><span className="eyebrow">Pickup</span><Seg value={pk.needed ? 'yes' : 'no'} onChange={v => up({ pickup: v === 'yes' ? { needed: true, mode: 'train' } : { needed: false } })} options={[{ v: 'no', label: 'No pickup' }, { v: 'yes', label: 'Needs pickup' }]} /></div>
        {pk.needed && <div className="grid g2" style={{ gap: 10 }}>
          <Field label="Mode"><select className="select" aria-label="Pickup mode" value={pk.mode} onChange={e => up({ pickup: { ...pk, needed: true, mode: e.target.value as Pick<Guest['pickup']>['mode'] } })}><option value="train">Train</option><option value="flight">Flight</option><option value="bus">Bus</option><option value="car">Car</option></select></Field>
          <Field label={pk.mode === 'flight' ? 'Flight number' : pk.mode === 'train' ? 'Train number' : 'Number / name'}><input className="input" aria-label="Pickup number" value={pk.number ?? ''} onChange={e => up({ pickup: { ...pk, needed: true, number: e.target.value } })} /></Field>
          <Field label="Date"><input className="input" type="date" aria-label="Pickup date" value={pk.date ?? ''} onChange={e => up({ pickup: { ...pk, needed: true, date: e.target.value } })} /></Field>
          <Field label="Time"><input className="input" aria-label="Pickup time" placeholder="3:10 AM" value={pk.time ?? ''} onChange={e => up({ pickup: { ...pk, needed: true, time: e.target.value } })} /></Field>
          <div style={{ gridColumn: '1 / -1' }}><Field label={pk.mode === 'flight' ? 'Airport' : 'Station / stand'}><input className="input" aria-label="Pickup place" value={pk.at ?? ''} onChange={e => up({ pickup: { ...pk, needed: true, at: e.target.value } })} /></Field></div></div>}
      </div>
      {txt('Notes', 'notes', true)}
      <div className="flex jc-b"><span className="tiny muted flex ai-c g4"><Vis v="shared" /></span><button className="btn danger" onClick={() => { remove('guests', g.id, g.name || 'Guest'); close(); }}><Trash2 size={13} />Delete guest</button></div>
    </div>
  );
}

export function Guests() {
  const [sp] = useSearchParams();
  const { guests, upsert, remove, coordinatorPreview, setPreview } = useStore();
  const [q, setQ] = useState(sp.get('q') ?? ''); const [side, setSide] = useState('all'); const [rs, setRs] = useState('all'); const [flag, setFlag] = useState<'all' | 'room' | 'pickup'>('all');
  const [sel, setSel] = useState<Set<string>>(new Set()); const [open, setOpen] = useState<string | null>(null); const [imp, setImp] = useState(false);
  const rows = useMemo(() => guests.filter(g => (!coordinatorPreview || g.side === 'bride') && (side === 'all' || g.side === side) && (rs === 'all' || fns().some(f => g.rsvp[f.id] === rs)) && (flag === 'all' || (flag === 'room' ? g.accommodation.needed : g.pickup.needed)) && (g.name + g.household + g.city + g.relation + (g.parish ?? '')).toLowerCase().includes(q.toLowerCase())), [guests, coordinatorPreview, side, rs, flag, q, fns().length]);
  const up = (g: Guest, p: Partial<Guest>) => upsert('guests', { ...g, ...p } as Guest);
  const toggle = (id: string) => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allOn = rows.length > 0 && rows.every(r => sel.has(r.id));
  const heads = (f: (g: Guest) => boolean) => guests.filter(f).reduce((a, g) => a + g.headcount, 0);
  const addGuest = () => { const id = uid('q'); const g: Guest = { id, name: 'New guest', household: 'New household', headcount: 1, side: 'bride', relation: '', city: '', tags: [], diet: 'Non-veg', phone: '', rsvp: pendingRsvp(), accommodation: { needed: false }, pickup: { needed: false } }; upsert('guests', g, true); setOpen(id); done('Guest added · edit the details in the panel', () => { remove('guests', id, undefined, true); setOpen(null); }); };
  const bulk = (label: string, fn: () => void) => <button className="btn sm" onClick={fn}>{label}</button>;
  const openG = guests.find(g => g.id === open);
  return (
    <div className="page" style={{ maxWidth: 1700 }}>
      {coordinatorPreview && <div className="banner" data-testid="preview-banner"><Eye size={16} />You’re viewing Helena’s family side · previewing as Amma, Family coordinator<div className="grow" /><button className="btn sm" onClick={() => { setPreview(false); done('Preview ended'); }}>Exit preview</button></div>}
      <PageHeader title="Guests" sub={coordinatorPreview ? 'Only the bride’s side is visible to this role.' : `${guestSummary.invited} invited · ${guestSummary.confirmed} confirmed · ${guestSummary.declined} declined · ${guestSummary.pending} pending`}
        actions={<>{!coordinatorPreview && <button className="btn" onClick={() => { setPreview(true); done('Previewing as family coordinator'); }}><Eye size={14} />Coordinator preview</button>}{!coordinatorPreview && <button className="btn" onClick={() => setImp(true)}><Upload size={14} />Import CSV</button>}<button className="btn primary" onClick={addGuest}><UserPlus size={14} />Add guest</button></>} />
      {!coordinatorPreview && <div className="grid mb16" style={{ gap: 12, gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>{[['Bride’s side', heads(g => g.side === 'bride')], ['Groom’s side', heads(g => g.side === 'groom')], ['Friends', heads(g => g.side === 'friends')], ['Need a room', guests.filter(g => g.accommodation.needed).length], ['Need a pickup', guests.filter(g => g.pickup.needed).length]].map(([l, v]) => <div key={l as string} className="card" style={{ padding: 14 }}><div className="small muted">{l}</div><div className="disp num" style={{ fontSize: 28 }}>{v}</div></div>)}</div>}
      <div className="flex g8 wrap ai-c mb12">
        <div style={{ position: 'relative', width: 240 }}><Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--ink3)' }} /><input data-search className="input" style={{ paddingLeft: 30 }} placeholder="Search guests ( / )" aria-label="Search guests" value={q} onChange={e => setQ(e.target.value)} /></div>
        {!coordinatorPreview && <select className="select" style={{ width: 140 }} aria-label="Side" value={side} onChange={e => setSide(e.target.value)}><option value="all">All sides</option><option value="bride">Bride's</option><option value="groom">Groom's</option><option value="friends">Friends</option></select>}
        <select className="select" style={{ width: 150 }} aria-label="RSVP" value={rs} onChange={e => setRs(e.target.value)}><option value="all">Any RSVP</option><option value="yes">Has a yes</option><option value="pending">Has pending</option><option value="maybe">Has maybe</option><option value="no">Has a no</option></select>
        <button className={'chip' + (flag === 'room' ? ' on' : '')} onClick={() => setFlag(f => f === 'room' ? 'all' : 'room')}><Bed size={12} />Needs a room</button>
        <button className={'chip' + (flag === 'pickup' ? ' on' : '')} onClick={() => setFlag(f => f === 'pickup' ? 'all' : 'pickup')}><Plane size={12} />Needs pickup</button>
        <span className="small muted">{rows.length} of {guests.length} households</span>
        {sel.size > 0 && <div className="flex g8 ai-c" style={{ marginLeft: 'auto' }} data-testid="bulk-bar"><span className="small med">{sel.size} selected</span>{bulk('Tag VIP', () => { sel.forEach(id => { const g = guests.find(x => x.id === id); if (g && !g.tags.includes('VIP')) up(g, { tags: [...g.tags, 'VIP'] }); }); done(`${sel.size} tagged VIP`); setSel(new Set()); })}{bulk('Export', () => { download('guests.csv', 'name,household,side,city\n' + rows.filter(r => sel.has(r.id)).map(r => [r.name, r.household, r.side, r.city].join(',')).join('\n'), 'text/csv'); done('Exported CSV'); })}{bulk('Delete', () => { const ids = [...sel]; ids.forEach(id => remove('guests', id, undefined, true)); const removed = guests.filter(g => ids.includes(g.id)); done(`${ids.length} guests deleted`, () => removed.forEach(g => upsert('guests', g))); setSel(new Set()); })}<button className="btn ghost icon sm" aria-label="Clear selection" onClick={() => setSel(new Set())}><X size={14} /></button></div>}
      </div>
      {rows.length ? <div className="card flat" style={{ overflow: 'auto', maxHeight: 'calc(100vh - 360px)', minHeight: 260 }}>
        <table className="tbl gtbl" data-testid="guest-table"><thead><tr><th style={{ width: 30 }}><Check_ on={allOn} onChange={v => setSel(v ? new Set(rows.map(r => r.id)) : new Set())} label="Select all" /></th><th style={{ minWidth: 190 }}>Guest</th><th style={{ minWidth: 130 }}>Household</th><th style={{ width: 56 }}>Heads</th><th>Side</th><th className="hide-m" style={{ minWidth: 110 }}>Relation</th><th className="hide-m" style={{ minWidth: 110 }}>City</th><th className="hide-m">Diet</th><th>Stay</th><th>Pickup</th>{fns().map(f => <th key={f.id} title={f.name}>{f.id === 'madhuram' ? 'Madhuram' : f.id === 'wedding' ? 'Mass' : 'Reception'}</th>)}<th style={{ width: 70 }} /></tr></thead>
          <tbody>{rows.map(g => <tr key={g.id} className={sel.has(g.id) ? 'sel' : ''} data-testid="guest-row">
            <td><Check_ on={sel.has(g.id)} onChange={() => toggle(g.id)} label={'Select ' + g.name} /></td>
            <td><Cell value={g.name} bold ariaLabel={'Name of ' + g.name} onCommit={v => up(g, { name: v })} /></td>
            <td><Cell value={g.household} ariaLabel={'Household of ' + g.name} onCommit={v => up(g, { household: v })} /></td>
            <td><Cell value={g.headcount} ariaLabel={'Heads of ' + g.name} onCommit={v => up(g, { headcount: Math.max(1, Number(v) || 1) })} /></td>
            <td><select className="cell-sel" aria-label={'Side of ' + g.name} value={g.side} onChange={e => up(g, { side: e.target.value as Guest['side'] })}><option value="bride">Bride's</option><option value="groom">Groom's</option><option value="friends">Friends</option></select></td>
            <td className="hide-m"><Cell value={g.relation} ariaLabel={'Relation of ' + g.name} onCommit={v => up(g, { relation: v })} /></td>
            <td className="hide-m"><Cell value={g.city} ariaLabel={'City of ' + g.name} onCommit={v => up(g, { city: v })} /></td>
            <td className="hide-m"><select className="cell-sel" aria-label={'Diet of ' + g.name} value={g.diet} onChange={e => up(g, { diet: e.target.value as Guest['diet'] })}>{diets.map(d => <option key={d}>{d}</option>)}</select></td>
            <td style={{ cursor: 'pointer' }} onClick={() => setOpen(g.id)}><StayPill g={g} /></td>
            <td style={{ cursor: 'pointer' }} onClick={() => setOpen(g.id)}><PickupPill g={g} /></td>
            {fns().map(f => <td key={f.id}><Rsvp v={g.rsvp[f.id] ?? 'pending'} onClick={() => up(g, { rsvp: { ...g.rsvp, [f.id]: next[g.rsvp[f.id] ?? 'pending'] } })} /></td>)}
            <td><span className="flex g4"><button className="btn ghost icon sm" aria-label={'Open ' + g.name} title="Open details" onClick={() => setOpen(g.id)}><ExternalLink size={13} /></button><button className="btn ghost icon sm" aria-label={'Delete ' + g.name} title="Delete" onClick={() => remove('guests', g.id, g.name)}><Trash2 size={13} /></button></span></td></tr>)}</tbody></table></div> : <Empty sub="No guests match these filters." />}
      <div className="tiny muted mt12 flex ai-c g4"><Vis v="shared" />Edit any cell in place. Click an RSVP pill to cycle Pending, Yes, Maybe, No. Open a guest for every field, accommodation and pickup. Logistics reads this same list.</div>
      <Drawer open={!!open && !!openG} onClose={() => setOpen(null)}>{openG && <GuestDrawer g={openG} close={() => setOpen(null)} />}</Drawer>
      <ImportDialog open={imp} onClose={() => setImp(false)} />
    </div>
  );
}
