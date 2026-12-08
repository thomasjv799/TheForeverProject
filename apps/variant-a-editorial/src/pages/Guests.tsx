import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload, Leaf, MapPin, Eye, Plane } from 'lucide-react';
import { functions, guestSummary, guests as _guests } from '@mock';
import type { Guest, RSVP } from '@mock';
import { csvImport } from '../data/extra';
import { useStore, uid } from '../store';
import { Page, PageHead, Chip, Drawer, Modal, Field, Skel, Empty, Seg } from '../components/ui';

const fns = functions.filter(f => f.status === 'upcoming');
export const Rsvp = ({ v }: { v: RSVP }) => <span className={`rsvp ${v}`}>{v === 'yes' ? 'Yes' : v === 'no' ? 'No' : v === 'maybe' ? 'Maybe' : '…'}</span>;
const sideLabel = { bride: "Bride's", groom: "Groom's", friends: 'Friends' } as const;
let seen = false;

export default function GuestsPage() {
  const { guests, setRsvp, say } = useStore();
  const [loading, setLoading] = useState(!seen);
  useEffect(() => { if (!loading) return; const t = setTimeout(() => { seen = true; setLoading(false); }, 700); return () => clearTimeout(t); }, [loading]);
  const [side, setSide] = useState<'all' | Guest['side']>('all');
  const [rsvp, setRsvpF] = useState<'all' | RSVP>('all');
  const [q, setQ] = useState('');
  const [coord, setCoord] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [imp, setImp] = useState(false);
  const rows = useMemo(() => guests.filter(g => (coord ? g.side === 'bride' : side === 'all' || g.side === side) && (rsvp === 'all' || Object.values(g.rsvp).includes(rsvp)) && (!q || (g.name + g.household + g.city).toLowerCase().includes(q.toLowerCase()))), [guests, side, rsvp, q, coord]);
  const g = guests.find(x => x.id === open);
  const toggle = (id: string) => setSel(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  if (loading) return (
    <Page><div data-testid="guests-skeleton" aria-busy="true"><Skel w={240} h={44} /><div className="stack" style={{ marginTop: 28 }}>{Array.from({ length: 8 }, (_, i) => <Skel key={i} h={40} />)}</div></div></Page>
  );
  return (
    <Page>
      <PageHead title="Guests" sub={coord ? undefined : 'Every household, every function. Click a guest for contact, dietary needs and logistics.'}>
        <label className="chip btnlike" style={{ cursor: 'pointer' }}><input type="checkbox" checked={coord} onChange={e => { setCoord(e.target.checked); setSel([]); }} aria-label="View as Family coordinator" /> View as Family coordinator</label>
        <button className="btn" onClick={() => setImp(true)}><Upload size={14} /> Import CSV</button>
        <Link className="btn" to="/logistics">Logistics</Link>
      </PageHead>
      {coord && <div className="banner" role="status" data-testid="coord-banner"><Eye size={16} /><span><b>You're viewing Meera's family side.</b> As Family coordinator you see only the bride's side and cannot see the budget.</span></div>}
      {!coord && (
        <div className="grid4" style={{ gap: 24 }}>
          <div className="stat"><b>{guestSummary.invited}</b><span>invited</span></div><div className="stat"><b className="sage">{guestSummary.confirmed}</b><span>confirmed</span></div><div className="stat"><b className="rose">{guestSummary.declined}</b><span>declined</span></div><div className="stat"><b>{guestSummary.pending}</b><span>pending</span></div>
        </div>
      )}
      <div className="hstack">
        {!coord && <Seg value={side} onChange={setSide} label="Side" options={[{ id: 'all', label: 'All' }, { id: 'bride', label: `Bride's ${guestSummary.bySide.bride}` }, { id: 'groom', label: `Groom's ${guestSummary.bySide.groom}` }, { id: 'friends', label: `Friends ${guestSummary.bySide.friends}` }]} />}
        <select className="select" style={{ width: 'auto' }} aria-label="RSVP filter" value={rsvp} onChange={e => setRsvpF(e.target.value as 'all' | RSVP)}><option value="all">Any RSVP</option><option value="yes">Has a yes</option><option value="pending">Has pending</option><option value="maybe">Has maybe</option><option value="no">Has a no</option></select>
        <input className="input" style={{ width: 220 }} placeholder="Search guests" aria-label="Search guests" value={q} onChange={e => setQ(e.target.value)} />
        <span className="spacer" /><span className="small mute">{rows.length} households shown</span>
      </div>
      {sel.length > 0 && (
        <div className="banner sage" role="toolbar" aria-label="Bulk actions"><b>{sel.length} selected</b>
          <select className="select" style={{ width: 'auto' }} aria-label="Invite to function" defaultValue="" onChange={e => { if (e.target.value) { sel.forEach(id => setRsvp(id, e.target.value, 'pending')); say(`Invited ${sel.length} to ${e.target.value}`); e.target.value = ''; } }}><option value="">Invite to function…</option>{fns.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
          <button className="btn sm" onClick={() => { useStore.setState(s => ({ guests: s.guests.map(x => sel.includes(x.id) && !x.tags.includes('VIP') ? { ...x, tags: [...x.tags, 'VIP'] } : x) })); say('Tagged VIP'); }}>Tag VIP</button>
          <button className="btn sm" onClick={() => say('Exported CSV (mock)')}>Export</button><button className="btn sm ghost" onClick={() => setSel([])}>Clear</button>
        </div>
      )}
      {rows.length === 0 ? <Empty title="No guests match" text="Adjust the filters or import a CSV." /> : (
        <>
          <div className="scroll-x hide-m"><table className="table" data-testid="guest-table"><thead><tr><th style={{ width: 28 }} /><th>Name</th><th>Side</th><th>City</th><th>Tags</th>{fns.map(f => <th key={f.id} style={{ textAlign: 'center' }}>{f.name}</th>)}<th /></tr></thead><tbody>
            {rows.map(r => (
              <tr key={r.id} className={`click ${sel.includes(r.id) ? 'sel' : ''}`} onClick={() => setOpen(r.id)}>
                <td onClick={e => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${r.name}`} checked={sel.includes(r.id)} onChange={() => toggle(r.id)} /></td>
                <td><b>{r.name}</b><div className="tiny mute">{r.household} · {r.headcount} {r.headcount > 1 ? 'people' : 'person'} · {r.relation}</div></td>
                <td>{sideLabel[r.side]}</td><td>{r.city}</td>
                <td><span className="hstack" style={{ gap: 4 }}>{r.tags.map(t => <Chip key={t} tone={t === 'VIP' ? 'gold' : ''}>{t}</Chip>)}</span></td>
                {fns.map(f => <td key={f.id} style={{ textAlign: 'center' }}><Rsvp v={r.rsvp[f.id] ?? 'pending'} /></td>)}
                <td style={{ whiteSpace: 'nowrap' }}><span title={r.diet}><Leaf size={14} className={r.diet === 'Non-veg' ? 'rose' : 'sage'} /></span> {r.outOfTown && <span title="Out of town"><MapPin size={14} className="mute" /></span>}</td>
              </tr>
            ))}
          </tbody></table></div>
          <div className="show-m stack" style={{ flexDirection: 'column' }} data-testid="guest-cards">
            {rows.map(r => <button key={r.id} className="row click" style={{ border: 0, borderBottom: '1px solid var(--line)', background: 'none', textAlign: 'left', width: '100%', alignItems: 'flex-start' }} onClick={() => setOpen(r.id)}><div className="grow"><b>{r.name}</b><div className="tiny mute">{r.household} · {r.city} · {sideLabel[r.side]}</div><div className="hstack" style={{ gap: 4, marginTop: 6 }}>{fns.map(f => <Rsvp key={f.id} v={r.rsvp[f.id] ?? 'pending'} />)}</div></div></button>)}
          </div>
        </>
      )}
      <Drawer open={!!g} onClose={() => setOpen(null)} title={g?.name ?? ''} label="Guest detail">
        {g && (<>
          <div className="hstack"><Chip>{sideLabel[g.side]} side</Chip><Chip>{g.relation}</Chip>{g.tags.map(t => <Chip key={t} tone="gold">{t}</Chip>)}</div>
          <div className="stack s"><div className="eyebrow">Contact</div><div>{g.phone}</div><div className="mute">{g.city} · household {g.household} · {g.headcount} {g.headcount > 1 ? 'people' : 'person'}</div></div>
          <div><div className="eyebrow">RSVP per function</div><div className="rows">{fns.map(f => <div key={f.id} className="row"><span className="grow">{f.name}</span><select className="select" style={{ width: 120 }} aria-label={`RSVP ${f.name}`} value={g.rsvp[f.id] ?? 'pending'} onChange={e => { setRsvp(g.id, f.id, e.target.value as RSVP); say('RSVP updated'); }}><option value="yes">Yes</option><option value="maybe">Maybe</option><option value="pending">Pending</option><option value="no">No</option></select></div>)}</div></div>
          <div className="stack s"><div className="eyebrow">Dietary needs</div><div><Leaf size={14} style={{ verticalAlign: -2 }} className="sage" /> {g.diet}</div></div>
          <div className="stack s"><div className="eyebrow">Accommodation</div><div>{g.room ? `Room ${g.room}` : g.outOfTown ? 'Needs a room: not assigned yet' : 'Local, no room needed'}</div></div>
          <div className="stack s"><div className="eyebrow">Pickup</div><div>{g.arrival ? <><Plane size={14} style={{ verticalAlign: -2 }} /> {g.arrival.number} · {g.arrival.time} · {g.arrival.at}</> : 'No arrival details'}</div></div>
        </>)}
      </Drawer>
      <ImportDialog open={imp} onClose={() => setImp(false)} />
    </Page>
  );
}
function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { say } = useStore();
  const [choice, setChoice] = useState<Record<string, 'merge' | 'both' | 'skip'>>({});
  const dups = csvImport.incoming.filter(r => r.match); const fresh = csvImport.incoming.filter(r => !r.match);
  const commit = () => {
    const add = [...fresh, ...dups.filter(d => choice[d.name] === 'both')];
    useStore.setState(s => ({ guests: [...s.guests, ...add.map(r => ({ id: uid('g'), name: r.name, household: r.name.split(' ').pop() ?? '', headcount: 1, side: 'friends' as const, relation: 'Imported', city: r.city, tags: ['Imported'], diet: 'Veg' as const, outOfTown: false, phone: r.phone, rsvp: { haldi: 'pending', mehendi: 'pending', sangeet: 'pending', wedding: 'pending', reception: 'pending' } as Record<string, RSVP> }))] }));
    say(`Imported ${add.length} guests`); onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Import guests from CSV" foot={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={commit}>Import {fresh.length + dups.filter(d => choice[d.name] === 'both').length} guests</button></>}>
      <div className="hstack"><Chip tone="solid">{csvImport.fileName}</Chip><span className="small mute">{csvImport.incoming.length} rows · {fresh.length} new · {dups.length} possible duplicates · {csvImport.incoming.filter(r => !r.phone).length} missing a phone number</span></div>
      <div className="rows">
        {csvImport.incoming.map(r => (
          <div key={r.name} className="row"><div className="grow"><b>{r.name}</b><div className="tiny mute">{r.phone || 'No phone'} · {r.city}</div></div>
            {r.match ? <><Chip tone="gold">Duplicate</Chip><select className="select" style={{ width: 130 }} aria-label={`Resolve ${r.name}`} value={choice[r.name] ?? 'merge'} onChange={e => setChoice(c => ({ ...c, [r.name]: e.target.value as 'merge' }))}><option value="merge">Merge</option><option value="both">Keep both</option><option value="skip">Skip</option></select></> : <Chip tone={r.phone ? 'sage' : 'rose'}>{r.phone ? 'New' : 'Missing phone'}</Chip>}</div>
        ))}
      </div>
    </Modal>
  );
}
