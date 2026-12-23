import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload, Leaf, Eye, Plus, Trash2, Plane, Train, Bus, Car, BedDouble } from 'lucide-react';
import { guestSummary as mockSummary, todayISO } from '@mock';
import type { WeddingFunction } from '@mock';
import type { Guest, Hotel, RSVP } from '@mock';
import { csvImport } from '../data/extra';
import * as guestsApi from '@data/guestsApi';
import { usesApi } from '../data/source';
import { useFunctions } from '../components/shared';
import { NoGuestFunctions } from '../components/FunctionForm';
import { useStore, uid, mySides } from '../store';
import { useIsPartner } from '../people';
import { Page, PageHead, Chip, Drawer, Modal, Field, Empty, Seg } from '../components/ui';
import { Confirm, TagInput, Toggle2 } from '../components/forms';
import { dayMonth, download, hotelShort, toCsv } from '../lib';

/** The guest functions still to come: the RSVP columns. */
export const useGuestFns = () => { const fns = useFunctions(); return useMemo(() => fns.filter(f => f.guestEvent && f.status === 'upcoming'), [fns]); };
const shortFn = (id: string, name: string) => id === 'wedding' ? 'Wedding Mass' : name;
export const Rsvp = ({ v }: { v: RSVP }) => <span className={`rsvp ${v}`}>{v === 'yes' ? 'Yes' : v === 'no' ? 'No' : v === 'maybe' ? 'Maybe' : '…'}</span>;
const sideLabel = { bride: "Bride's", groom: "Groom's", friends: 'Friends' } as const;
const DIETS: Guest['diet'][] = ['Non-veg', 'Veg', 'Vegan', 'No beef', 'No pork'];
const MODE_ICON = { train: Train, flight: Plane, bus: Bus, car: Car } as const;

/** Smart one-line summaries shared by the list, cards and logistics. */
export const stayLine = (g: Guest, hotels: Hotel[]): { text: string; tone: '' | 'sage' | 'amber' } => {
  if (!g.accommodation.needed) return { text: 'Local · no room needed', tone: '' };
  const a = g.accommodation; const h = hotels.find(x => x.id === a.hotelId);
  return h && a.room ? { text: `Room ${a.room} · ${hotelShort(h.name)}`, tone: 'sage' } : { text: 'Needs room · not assigned', tone: 'amber' };
};
export const pickupLine = (g: Guest): string | null => {
  if (!g.pickup.needed) return null;
  const p = g.pickup;
  return `Pickup · ${[p.number || p.mode, dayMonth(p.date), p.time].filter(Boolean).join(' ')}`;
};
export const newGuest = (guestFns: WeddingFunction[]): Guest => ({ id: uid('g'), name: '', household: '', headcount: 1, side: mySides()[0] ?? 'bride', relation: '', parish: '', city: '', tags: [], diet: 'Non-veg', allergies: '', phone: '', rsvp: Object.fromEntries(guestFns.map(f => [f.id, 'pending' as RSVP])), accommodation: { needed: false }, pickup: { needed: false }, notes: '' });

/** Checked before saving: the API refuses a stay that ends before it starts. */
const leavesFirst = (a: Guest['accommodation']) => a.needed && !!a.checkIn && !!a.checkOut && a.checkOut < a.checkIn;
function GuestForm({ g, set }: { g: Guest; set: (g: Guest) => void }) {
  const guests = useStore(s => s.guests); const hotels = useStore(s => s.hotels); const guestFns = useGuestFns();
  const p = <K extends keyof Guest>(k: K, v: Guest[K]) => set({ ...g, [k]: v });
  const acc = g.accommodation; const pk = g.pickup;
  const hotel = acc.needed ? hotels.find(h => h.id === acc.hotelId) : undefined;
  const taken = new Set(guests.filter(x => x.id !== g.id && x.accommodation.needed && x.accommodation.hotelId === hotel?.id && x.accommodation.room).map(x => (x.accommodation as { room?: string }).room));
  const freeRooms = hotel ? hotel.rooms.filter(r => !taken.has(r) || r === (acc.needed ? acc.room : undefined)) : [];
  return (
    <form className="stack l" onSubmit={e => e.preventDefault()} aria-label="Edit guest">
      <div className="grid2" style={{ gap: 16 }}>
        <Field label="Name"><input className="input" aria-label="Guest name" value={g.name} onChange={e => p('name', e.target.value)} /></Field>
        <Field label="Household"><input className="input" aria-label="Household" value={g.household} onChange={e => p('household', e.target.value)} /></Field>
        <Field label="Headcount"><input className="input" type="number" min={1} aria-label="Headcount" value={g.headcount} onChange={e => p('headcount', Math.max(1, Number(e.target.value) || 1))} /></Field>
        <Field label="Side"><select className="select" style={{ width: '100%' }} aria-label="Side" value={g.side} onChange={e => p('side', e.target.value as Guest['side'])}>{([['bride', "Bride's side"], ['groom', "Groom's side"], ['friends', 'Friends']] as const).filter(([id]) => mySides().includes(id) || g.side === id).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></Field>
        <Field label="Relation"><input className="input" aria-label="Relation" value={g.relation} onChange={e => p('relation', e.target.value)} /></Field>
        <Field label="Parish"><input className="input" aria-label="Parish" value={g.parish ?? ''} onChange={e => p('parish', e.target.value)} /></Field>
        <Field label="City"><input className="input" aria-label="City" value={g.city} onChange={e => p('city', e.target.value)} /></Field>
        <Field label="Phone"><input className="input" aria-label="Phone" inputMode="tel" value={g.phone} onChange={e => p('phone', e.target.value)} /></Field>
      </div>
      <TagInput label="Tags" value={g.tags} onChange={v => p('tags', v)} suggestions={['VIP', 'Elder', 'Kids', 'Clergy', 'Helper']} />
      <div className="grid2" style={{ gap: 16 }}>
        <Field label="Diet"><select className="select" style={{ width: '100%' }} aria-label="Diet" value={g.diet} onChange={e => p('diet', e.target.value as Guest['diet'])}>{DIETS.map(d => <option key={d}>{d}</option>)}</select></Field>
        <Field label="Allergies"><input className="input" aria-label="Allergies" placeholder="e.g. peanuts" value={g.allergies ?? ''} onChange={e => p('allergies', e.target.value)} /></Field>
      </div>
      <div className="stack">
        <div className="eyebrow">RSVP per function</div>
        {guestFns.length === 0 && <NoGuestFunctions />}
        {guestFns.map(f => (
          <div key={f.id} className="hstack" style={{ justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 500 }}>{shortFn(f.id, f.name)}</span>
            <Seg value={(g.rsvp[f.id] ?? 'pending') as RSVP} label={`RSVP ${f.name}`} onChange={v => p('rsvp', { ...g.rsvp, [f.id]: v })} options={[{ id: 'yes', label: 'Yes' }, { id: 'maybe', label: 'Maybe' }, { id: 'no', label: 'No' }, { id: 'pending', label: 'Pending' }]} />
          </div>
        ))}
      </div>
      <div className="stack" data-testid="accommodation-section">
        <div className="eyebrow"><BedDouble size={14} style={{ verticalAlign: -2 }} /> Accommodation</div>
        <Toggle2 label="Accommodation" value={acc.needed ? 'needs' : 'local'} onChange={v => p('accommodation', v === 'needs' ? { needed: true } : { needed: false })} options={[{ id: 'local', label: 'Local, no room needed' }, { id: 'needs', label: 'Needs a room' }]} />
        {acc.needed && (
          <div className="grid3" style={{ gap: 12 }}>
            <Field label="Hotel"><select className="select" style={{ width: '100%' }} aria-label="Hotel" value={acc.hotelId ?? ''} onChange={e => p('accommodation', { needed: true, hotelId: e.target.value || undefined, room: undefined, nights: acc.nights })}><option value="">Not chosen</option>{hotels.map(h => <option key={h.id} value={h.id}>{hotelShort(h.name)}</option>)}</select></Field>
            <Field label="Room"><select className="select" style={{ width: '100%' }} aria-label="Room" disabled={!hotel} value={acc.room ?? ''} onChange={e => p('accommodation', { ...acc, room: e.target.value || undefined })}><option value="">Not assigned</option>{freeRooms.map(r => <option key={r} value={r}>{r}</option>)}</select></Field>
            {usesApi ? <>
              <Field label="Check-in"><input className="input" type="date" aria-label="Check-in" value={acc.checkIn ?? ''} onChange={e => p('accommodation', { ...acc, checkIn: e.target.value || undefined })} /></Field>
              <Field label="Check-out" error={leavesFirst(acc) && 'Check-out can’t be before check-in.'}><input className="input" type="date" aria-label="Check-out" min={acc.checkIn} value={acc.checkOut ?? ''} onChange={e => p('accommodation', { ...acc, checkOut: e.target.value || undefined })} /></Field>
            </> : <Field label="Nights"><input className="input" aria-label="Nights" placeholder="e.g. 11–14 Feb" value={acc.nights ?? ''} onChange={e => p('accommodation', { ...acc, nights: e.target.value })} /></Field>}
          </div>
        )}
      </div>
      <div className="stack" data-testid="pickup-section">
        <div className="eyebrow"><Car size={14} style={{ verticalAlign: -2 }} /> Pickup</div>
        <Toggle2 label="Pickup" value={pk.needed ? 'needs' : 'none'} onChange={v => p('pickup', v === 'needs' ? { needed: true, mode: 'train' } : { needed: false })} options={[{ id: 'none', label: 'No pickup' }, { id: 'needs', label: 'Needs pickup' }]} />
        {pk.needed && (
          <div className="grid2" style={{ gap: 12 }}>
            <Field label="Mode"><select className="select" style={{ width: '100%' }} aria-label="Pickup mode" value={pk.mode} onChange={e => p('pickup', { ...pk, mode: e.target.value as 'train' | 'flight' | 'bus' | 'car' })}><option value="train">Train</option><option value="flight">Flight</option><option value="bus">Bus</option><option value="car">Car</option></select></Field>
            <Field label={pk.mode === 'train' ? 'Train number' : pk.mode === 'flight' ? 'Flight number' : 'Reference (optional)'}><input className="input" aria-label={pk.mode === 'train' ? 'Train number' : pk.mode === 'flight' ? 'Flight number' : 'Reference'} value={pk.number ?? ''} onChange={e => p('pickup', { ...pk, number: e.target.value })} /></Field>
            <Field label="Date"><input className="input" type="date" aria-label="Pickup date" value={pk.date ?? ''} onChange={e => p('pickup', { ...pk, date: e.target.value })} /></Field>
            <Field label="Time"><input className="input" type={usesApi ? 'time' : 'text'} aria-label="Pickup time" placeholder="e.g. 3:10 AM" value={pk.time ?? ''} onChange={e => p('pickup', { ...pk, time: e.target.value })} /></Field>
            <div style={{ gridColumn: '1 / -1' }}><Field label={pk.mode === 'flight' ? 'Airport' : pk.mode === 'train' ? 'Station' : 'Pickup point'}><input className="input" aria-label="Station or airport" value={pk.at ?? ''} onChange={e => p('pickup', { ...pk, at: e.target.value })} /></Field></div>
          </div>
        )}
      </div>
      <Field label="Notes"><textarea className="textarea" aria-label="Notes" value={g.notes ?? ''} onChange={e => p('notes', e.target.value)} /></Field>
    </form>
  );
}

const RSVP_WORD: Record<RSVP, string> = { yes: 'Yes', no: 'No', maybe: 'Maybe', pending: 'Pending' };
/** The guests as CSV: the columns the import reads, then an RSVP per guest function (past ones too), room and pickup. */
export const guestsCsv = (guests: Guest[], functions: WeddingFunction[], hotels: Hotel[]) => {
  const fns = functions.filter(f => f.guestEvent);
  return toCsv([
    ['name', 'household', 'side', 'headcount', 'relation', 'parish', 'city', 'phone', 'tags', 'diet', 'allergies', 'notes', ...fns.map(f => `RSVP: ${f.name}`), 'stay', 'pickup'],
    ...guests.map(g => [g.name, g.household, g.side, g.headcount, g.relation, g.parish ?? '', g.city, g.phone, g.tags.join('; '), g.diet, g.allergies ?? '', g.notes ?? '',
      ...fns.map(f => { const r = g.rsvp[f.id]; return r ? RSVP_WORD[r] : 'Not invited'; }), stayLine(g, hotels).text, pickupLine(g) ?? 'No pickup']),
  ]);
};

/** What the City, Relation and Tag filters read from a guest: trimmed, and compared without case, so "Kochi " and "kochi" are one choice. */
const FACETS = {
  city: { any: 'Any city', none: 'No city', of: (g: Guest) => [g.city] },
  relation: { any: 'Any relation', none: 'No relation', of: (g: Guest) => [g.relation] },
  tag: { any: 'Any tag', none: 'No tags', of: (g: Guest) => g.tags },
} as const;
type Facet = keyof typeof FACETS;
const FACET_KEYS = Object.keys(FACETS) as Facet[];
const NO_FACETS: Record<Facet, string> = { city: '', relation: '', tag: '' };
/** A guest's choices in one filter, key to label; the key '-' is a guest with nothing filled in. */
const facetValues = (g: Guest, f: Facet) => {
  const named = FACETS[f].of(g).map(v => v?.trim()).filter(Boolean).map(v => [`=${v.toLowerCase()}`, v] as const);
  return new Map<string, string>(named.length ? named : [['-', FACETS[f].none]]);
};
/** The choices of one filter over all guests, with how many the other filters leave; the empty choice comes last. */
const facetOptions = (guests: Guest[], left: Guest[], f: Facet) => {
  const labels = new Map<string, string>(), counts = new Map<string, number>();
  for (const g of guests) facetValues(g, f).forEach((label, key) => { if (!labels.has(key)) labels.set(key, label); });
  for (const g of left) facetValues(g, f).forEach((_, key) => counts.set(key, (counts.get(key) ?? 0) + 1));
  return [...labels].map(([key, label]) => ({ key, label, n: counts.get(key) ?? 0 }))
    .sort((a, b) => Number(a.key === '-') - Number(b.key === '-') || a.label.localeCompare(b.label));
};

const NO_GUESTS = { invited: 0, confirmed: 0, declined: 0, pending: 0, bySide: { bride: 0, groom: 0, friends: 0 }, outOfTown: 0 };

export default function GuestsPage() {
  const { guests, hotels, functions, say, saveGuest, deleteGuest, tagGuests, inviteGuests } = useStore();
  const guestFns = useGuestFns();
  const isPartner = useIsPartner(), mayAdd = mySides().length > 0;
  const loaded = useStore(s => s.guestSummary);
  // Api mode shows the server's numbers only.
  const guestSummary = usesApi ? { ...NO_GUESTS, ...loaded, bySide: { ...NO_GUESTS.bySide, ...loaded?.bySide } } : mockSummary;
  const [side, setSide] = useState<'all' | Guest['side']>('all');
  const [rsvp, setRsvpF] = useState<'all' | RSVP>('all');
  const [q, setQ] = useState('');
  const [facets, setFacets] = useState(NO_FACETS);
  const [coord, setCoord] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [draft, setDraft] = useState<Guest | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [del, setDel] = useState(false);
  const [imp, setImp] = useState(false);
  const { rows, choices } = useMemo(() => {
    const base = guests.filter(g => (coord ? g.side === 'bride' : side === 'all' || g.side === side) && (rsvp === 'all' || Object.values(g.rsvp).includes(rsvp)) && (!q || (g.name + g.household + g.city + g.relation).toLowerCase().includes(q.toLowerCase())));
    const pick = (skip?: Facet) => base.filter(g => FACET_KEYS.every(f => f === skip || !facets[f] || facetValues(g, f).has(facets[f])));
    const seen = coord ? guests.filter(g => g.side === 'bride') : guests;
    return { rows: pick(), choices: FACET_KEYS.map(f => ({ f, options: facetOptions(seen, pick(f), f) })) };
  }, [guests, side, rsvp, q, coord, facets]);
  const filtered = side !== 'all' || rsvp !== 'all' || !!q || FACET_KEYS.some(f => facets[f]);
  const clearFilters = () => { setSide('all'); setRsvpF('all'); setQ(''); setFacets(NO_FACETS); };
  const toggle = (id: string) => setSel(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const open = (g: Guest) => { setDraft(JSON.parse(JSON.stringify(g))); setIsNew(false); };
  const add = () => { setDraft(newGuest(guestFns)); setIsNew(true); };
  const save = () => {
    if (!draft || leavesFirst(draft.accommodation)) return;
    const g = { ...draft, name: draft.name.trim() || 'New guest', household: draft.household.trim() || draft.name.trim() || 'New' };
    saveGuest(g, isNew).then(() => { say(isNew ? 'Guest added' : 'Guest saved'); setDraft(null); }, e => say(`Couldn't save: ${(e as Error).message}`));
  };
  const invite = (f: WeddingFunction) => {
    const picked = sel.length;
    inviteGuests(sel, f.id).then(n => {
      const already = picked - n;
      say(n === 0 ? `Already invited to ${f.name}: replies kept` : `Invited ${n} to ${f.name}${already ? ` · ${already} already invited` : ''}`);
    }, e => say(`Couldn't invite everyone: ${(e as Error).message}`));
  };
  // From all guests, not the rows shown: a selection outlives a change of filter.
  const exportCsv = () => {
    const picked = guests.filter(g => sel.includes(g.id));
    download(`guests-${todayISO()}.csv`, guestsCsv(picked, functions, hotels), 'text/csv;charset=utf-8');
    say(`Exported ${picked.length} ${picked.length === 1 ? 'guest' : 'guests'}`);
  };
  const people = guests.reduce((a, g) => a + g.headcount, 0), shown = rows.reduce((a, g) => a + g.headcount, 0);
  const StayPick = ({ g }: { g: Guest }) => { const st = stayLine(g, hotels); const pu = pickupLine(g); return (
    <div className="stack s" style={{ gap: 4 }}>
      <span className={`chip ${st.tone}`} data-testid="stay-chip" style={{ alignSelf: 'flex-start', whiteSpace: 'normal' }}>{st.text}</span>
      {pu && <span className="tiny mute" data-testid="pickup-line">{pu}</span>}
    </div>); };
  return (
    <Page>
      <PageHead title="Guests" sub={coord ? undefined : 'Every household, every function. Click a guest to edit anything: last-minute changes are expected.'}>
        {isPartner && <label className="chip btnlike" style={{ cursor: 'pointer' }}><input type="checkbox" checked={coord} onChange={e => { setCoord(e.target.checked); setSel([]); setFacets(NO_FACETS); }} aria-label="View as Family coordinator" /> View as Family coordinator</label>}
        {mayAdd && <button className="btn" onClick={() => setImp(true)}><Upload size={15} /> Import CSV</button>}
        <Link className="btn" to="/logistics">Logistics</Link>
        {mayAdd && <button className="btn primary" data-testid="add-guest" onClick={add}><Plus size={15} /> Add guest</button>}
      </PageHead>
      {coord && <div className="banner" role="status" data-testid="coord-banner"><Eye size={18} /><span>{usesApi ? <><b>You're viewing the bride's side.</b> A Family coordinator for that side sees only these guests, and not the budget.</> : <><b>You're viewing Tara's family side.</b> As Family coordinator (Susan) you see only the bride's side and cannot see the budget.</>}</span></div>}
      {!coord && (
        <div className="grid4" style={{ gap: 24 }}>
          <div className="stat"><b data-testid="guests-invited">{guestSummary.invited}</b><span>invited</span></div><div className="stat"><b className="sage">{guestSummary.confirmed}</b><span>confirmed</span></div><div className="stat"><b className="rose">{guestSummary.declined}</b><span>declined</span></div><div className="stat"><b>{guestSummary.pending}</b><span>pending</span></div>
        </div>
      )}
      <div className="hstack">
        {!coord && <Seg value={side} onChange={setSide} label="Side" options={[{ id: 'all', label: 'All' }, { id: 'bride', label: `Bride's ${guestSummary.bySide.bride}` }, { id: 'groom', label: `Groom's ${guestSummary.bySide.groom}` }, { id: 'friends', label: `Friends ${guestSummary.bySide.friends}` }]} />}
        <select className="select" aria-label="RSVP filter" value={rsvp} onChange={e => setRsvpF(e.target.value as 'all' | RSVP)}><option value="all">Any RSVP</option><option value="yes">Has a yes</option><option value="pending">Has pending</option><option value="maybe">Has maybe</option><option value="no">Has a no</option></select>
        {choices.map(({ f, options }) => (options.length > 1 || facets[f]) && (
          <select key={f} className="select" style={{ maxWidth: 200 }} aria-label={`${f[0].toUpperCase()}${f.slice(1)} filter`} value={facets[f]} onChange={e => { const v = e.target.value; setFacets(s => ({ ...s, [f]: v })); }}>
            <option value="">{FACETS[f].any}</option>{options.map(o => <option key={o.key} value={o.key}>{o.label} ({o.n})</option>)}
          </select>
        ))}
        <input className="input" style={{ width: 240 }} placeholder="Search guests" aria-label="Search guests" value={q} onChange={e => setQ(e.target.value)} />
        {filtered && <button className="btn sm ghost" onClick={clearFilters}>Clear filters</button>}
        <span className="spacer" /><span className="small mute" data-testid="guests-shown">{rows.length} households shown · {filtered || coord ? `${shown} of ${people} people` : `${people} people on the list`}</span>
      </div>
      {sel.length > 0 && (
        <div className="banner sage" role="toolbar" aria-label="Bulk actions" style={{ flexWrap: 'wrap' }}><b>{sel.length} selected</b>
          <select className="select" aria-label="Invite to function" defaultValue="" onChange={e => { const f = guestFns.find(x => x.id === e.target.value); e.target.value = ''; if (f) invite(f); }}><option value="">Invite to function…</option>{guestFns.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
          <button className="btn sm" onClick={() => void tagGuests(sel, 'VIP').then(ok => { if (ok) say('Tagged VIP'); })}>Tag VIP</button>
          <button className="btn sm" onClick={exportCsv}>Export</button><button className="btn sm ghost" onClick={() => setSel([])}>Clear</button>
        </div>
      )}
      {rows.length === 0 ? <Empty title="No guests match" text={mayAdd ? 'Adjust the filters, add a guest or import a CSV.' : 'The couple choose which side of the guest list you look after.'} action={mayAdd && <button className="btn sm" onClick={add}>Add a guest</button>} /> : (
        <>
          <div className="scroll-x hide-m"><table className="table" data-testid="guest-table"><thead><tr><th style={{ width: 36 }} /><th>Name</th><th>Side · City</th>{guestFns.map(f => <th key={f.id} style={{ textAlign: 'center', whiteSpace: 'normal', minWidth: 78 }}>{shortFn(f.id, f.name)}</th>)}<th>Stay &amp; pickup</th></tr></thead><tbody>
            {rows.map(r => (
              <tr key={r.id} className={`click ${sel.includes(r.id) ? 'sel' : ''}`} onClick={() => open(r)} data-testid="guest-row" data-guest={r.id}>
                <td onClick={e => e.stopPropagation()}><input type="checkbox" style={{ width: 20, height: 20 }} aria-label={`Select ${r.name}`} checked={sel.includes(r.id)} onChange={() => toggle(r.id)} /></td>
                <td><b>{r.name}</b> <span title={r.diet}><Leaf size={14} className={r.diet === 'Non-veg' ? 'rose' : 'sage'} style={{ verticalAlign: -2 }} /></span><div className="tiny mute">{r.household} · {r.headcount} {r.headcount > 1 ? 'people' : 'person'} · {r.relation}</div>{r.tags.length > 0 && <span className="hstack" style={{ gap: 4, marginTop: 4 }}>{r.tags.map(t => <Chip key={t} tone={t === 'VIP' ? 'gold' : ''}>{t}</Chip>)}</span>}</td>
                <td>{sideLabel[r.side]}<div className="tiny mute">{r.city}</div></td>
                {guestFns.map(f => <td key={f.id} style={{ textAlign: 'center' }}><Rsvp v={r.rsvp[f.id] ?? 'pending'} /></td>)}
                <td style={{ maxWidth: 230 }}><StayPick g={r} /></td>
              </tr>
            ))}
          </tbody></table></div>
          <div className="show-m stack" style={{ flexDirection: 'column' }} data-testid="guest-cards">
            {rows.map(r => <div key={r.id} style={{ display: 'flex', borderBottom: '1px solid var(--line)' }}><label style={{ padding: '14px 12px 14px 0', cursor: 'pointer' }}><input type="checkbox" style={{ width: 20, height: 20 }} aria-label={`Pick ${r.name}`} checked={sel.includes(r.id)} onChange={() => toggle(r.id)} /></label><button className="row click" style={{ border: 0, background: 'none', textAlign: 'left', flex: 1, minWidth: 0, alignItems: 'flex-start' }} onClick={() => open(r)}><div className="grow stack s"><b>{r.name}</b><div className="tiny mute">{r.household} · {r.city} · {sideLabel[r.side]}</div><div className="hstack" style={{ gap: 6 }}>{guestFns.map(f => <Rsvp key={f.id} v={r.rsvp[f.id] ?? 'pending'} />)}</div><StayPick g={r} /></div></button></div>)}
          </div>
        </>
      )}
      <Drawer open={!!draft} onClose={() => setDraft(null)} wide title={isNew ? 'Add a guest' : draft?.name || 'Guest'} label="Guest detail"
        foot={draft && <>{!isNew && <button type="button" className="btn danger" style={{ marginRight: 'auto' }} onClick={() => setDel(true)}><Trash2 size={15} /> Delete guest</button>}<button type="button" className="btn" onClick={() => setDraft(null)}>Cancel</button><button type="button" className="btn primary" data-testid="save-guest" onClick={save}>{isNew ? 'Add guest' : 'Save changes'}</button></>}>
        {draft && <GuestForm g={draft} set={setDraft} />}
      </Drawer>
      <Confirm open={del} title={`Delete ${draft?.name || 'this guest'}?`} text="They will be removed from the list, rooms and transport." onYes={() => { if (draft) { deleteGuest(draft.id); say('Guest deleted'); setDraft(null); } }} onClose={() => setDel(false)} yes="Delete guest" />
      {usesApi ? <ApiImportDialog open={imp} onClose={() => setImp(false)} /> : <ImportDialog open={imp} onClose={() => setImp(false)} />}
    </Page>
  );
}
function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { say } = useStore(); const guestFns = useGuestFns();
  const [choice, setChoice] = useState<Record<string, 'merge' | 'both' | 'skip'>>({});
  const dups = csvImport.incoming.filter(r => r.match); const fresh = csvImport.incoming.filter(r => !r.match);
  const commit = () => {
    const add = [...fresh, ...dups.filter(d => choice[d.name] === 'both')];
    useStore.setState(s => ({ guests: [...s.guests, ...add.map(r => ({ ...newGuest(guestFns), id: uid('g'), name: r.name, household: r.name.split(' ').pop() ?? '', side: 'friends' as const, relation: 'Imported', city: r.city, tags: ['Imported'], diet: 'Non-veg' as const, phone: r.phone }))] }));
    say(`Imported ${add.length} guests`); onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Import guests from CSV" foot={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={commit}>Import {fresh.length + dups.filter(d => choice[d.name] === 'both').length} guests</button></>}>
      <div className="hstack"><Chip tone="solid">{csvImport.fileName}</Chip><span className="small mute">{csvImport.incoming.length} rows · {fresh.length} new · {dups.length} possible duplicates · {csvImport.incoming.filter(r => !r.phone).length} missing a phone number</span></div>
      <div className="rows">
        {csvImport.incoming.map(r => (
          <div key={r.name} className="row"><div className="grow"><b>{r.name}</b><div className="tiny mute">{r.phone || 'No phone'} · {r.city}</div></div>
            {r.match ? <><Chip tone="gold">Duplicate</Chip><select className="select" style={{ width: 150 }} aria-label={`Resolve ${r.name}`} value={choice[r.name] ?? 'merge'} onChange={e => setChoice(c => ({ ...c, [r.name]: e.target.value as 'merge' }))}><option value="merge">Merge</option><option value="both">Keep both</option><option value="skip">Skip</option></select></> : <Chip tone={r.phone ? 'sage' : 'rose'}>{r.phone ? 'New' : 'Missing phone'}</Chip>}</div>
        ))}
      </div>
    </Modal>
  );
}

/** Api mode: pick a CSV, review what the server found, save the chosen rows. */
function ApiImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { say, loadGuests } = useStore();
  const [job, setJob] = useState<guestsApi.ImportJob | null>(null);
  const [file, setFile] = useState('');
  const [choice, setChoice] = useState<Record<number, guestsApi.ImportAction>>({});
  const [busy, setBusy] = useState(false);
  const close = () => { if (job) void guestsApi.discardImport(job.id).catch(() => undefined); setJob(null); setChoice({}); onClose(); };
  const read = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try { setJob(await guestsApi.startImport(await f.text())); setFile(f.name); setChoice({}); }
    catch (e) { say(`Couldn't read that file: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };
  const action = (r: guestsApi.ImportJob['rows'][number]): guestsApi.ImportAction => choice[r.row] ?? (r.duplicateOf ? 'merge' : 'create');
  const commit = async () => {
    if (!job) return;
    setBusy(true);
    try {
      const done = await guestsApi.commitImport(job.id, job.rows.map(r => ({ row: r.row, action: action(r) })));
      say(`Imported ${done.created} new, merged ${done.merged}`); setJob(null); setChoice({}); onClose(); void loadGuests();
    } catch (e) { say(`Couldn't import: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };
  const saving = job ? job.rows.filter(r => action(r) !== 'skip').length : 0;
  return (
    <Modal open={open} onClose={close} title="Import guests from CSV" foot={<><button className="btn" onClick={close}>Cancel</button>{job && <button className="btn primary" disabled={busy} onClick={commit}>Import {saving} guests</button>}</>}>
      {!job ? (
        <div className="stack">
          <p className="small mute">The first line names the columns: name (required), household, side, headcount, relation, parish, city, phone, tags (separated by ;), diet, allergies, notes. Nothing is saved until you review it.</p>
          <input type="file" accept=".csv,text/csv" aria-label="CSV file" disabled={busy} onChange={e => void read(e.target.files?.[0])} />
        </div>
      ) : (
        <>
          <div className="hstack"><Chip tone="solid">{file}</Chip><span className="small mute" data-testid="import-counts">{job.rows.length} rows · {job.newCount} new · {job.duplicateCount} possible duplicates · {job.missingPhoneCount} missing a phone number</span></div>
          {(job.errors ?? []).length > 0 && <div className="banner" role="status">{(job.errors ?? []).map(e => <div key={e.row} className="small">Row {e.row}: {e.message}</div>)}</div>}
          <div className="rows">
            {job.rows.map(r => (
              <div key={r.row} className="row" data-testid="import-row"><div className="grow"><b>{r.guest.name}</b><div className="tiny mute">{r.guest.phone || 'No phone'} · {r.guest.city ?? ''} · {r.householdName} · {r.side ? sideLabel[r.side] : ''}</div></div>
                {r.duplicateOf && <Chip tone="gold">Duplicate</Chip>}
                <select className="select" style={{ width: 150 }} aria-label={`Resolve ${r.guest.name}`} value={action(r)} onChange={e => setChoice(c => ({ ...c, [r.row]: e.target.value as guestsApi.ImportAction }))}>
                  {r.duplicateOf && <option value="merge">Merge</option>}<option value="create">{r.duplicateOf ? 'Keep both' : 'Add'}</option><option value="skip">Skip</option>
                </select>
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
