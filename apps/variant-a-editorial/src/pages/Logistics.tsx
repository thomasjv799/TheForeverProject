import { Fragment, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Train, Plane, Car, Bus, Smartphone } from 'lucide-react';
import { fmtShort } from '@mock';
import type { Guest, Transport } from '@mock';
import { useStore } from '../store';
import { Page, PageHead, Chip, Seg, ScrollHeading, Empty } from '../components/ui';
import { useGuestFns } from './Guests';
import { NoGuestFunctions } from '../components/FunctionForm';
import { usesApi } from '../data/source';
import * as logisticsApi from '@data/logisticsApi';

const ICON = { train: Train, flight: Plane, bus: Bus, car: Car } as const;
const roomOf = (g: Guest) => (g.accommodation.needed ? g.accommodation : undefined);

export default function LogisticsPage() {
  const guests = useStore(s => s.guests); const hotels = useStore(s => s.hotels); const transport = useStore(s => s.transport);
  const say = useStore(s => s.say); const saveGuest = useStore(s => s.saveGuest);
  const [editing, setEditing] = useState<string | null>(null);
  const [tab, setTab] = useState<'rooms' | 'transport'>('rooms');
  const [pick, setPick] = useState<string | null>(null);
  const needRoom = guests.filter(g => g.accommodation.needed);
  const unassigned = needRoom.filter(g => { const a = roomOf(g); return !(a?.hotelId && a.room); });
  const pickups = guests.filter(g => g.pickup.needed);
  const dates = Array.from(new Set(pickups.map(g => (g.pickup.needed && g.pickup.date) || ''))).sort();
  const assignRoom = (hotelId: string, room: string) => {
    const g = guests.find(x => x.id === pick);
    if (!g) { say('Pick a guest from the list first'); return; }
    const a = roomOf(g);
    saveGuest({ ...g, accommodation: { ...a, needed: true, hotelId, room } }, false)
      .then(() => say(`Room ${room} assigned to ${g.name}`), e => say((e as Error).message));
    setPick(null);
  };
  return (
    <Page>
      <PageHead title="Guest logistics" sub="Rooms for guests who need one, and who is meeting whom at the station or airport. Everything here reads the guest list: edit a guest and it changes here.">
        <Seg value={tab} onChange={setTab} label="Logistics view" options={[{ id: 'rooms', label: 'Rooms' }, { id: 'transport', label: 'Transport' }]} />
        <Link to="/checkin" className="btn primary"><Smartphone size={15} /> Check-in mode</Link>
      </PageHead>
      {tab === 'rooms' && (
        <div className="split">
          <div className="stack l">
            {hotels.length === 0 && <Empty title="No hotels yet" text="Add the hotel where you blocked rooms, with its room numbers." />}
            <AddHotel />
            {hotels.map(h => {
              const occ = h.occupied ?? new Set(guests.flatMap(g => { const a = roomOf(g); return a?.hotelId === h.id && a.room ? [a.room] : []; })).size;
              return (
                <section key={h.id}>
                  <div className="section-title"><h2 style={{ fontSize: 24 }}>{h.name}</h2><span className="small mute">{occ} of {h.rooms.length} rooms taken · {h.totalRooms} blocked · {h.distance}</span></div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))', gap: 0, borderTop: '1px solid var(--line)', borderLeft: '1px solid var(--line)' }} data-testid="room-grid">
                    {h.rooms.map(r => {
                      const g = guests.find(x => { const a = roomOf(x); return a?.hotelId === h.id && a.room === r; });
                      return <button key={r} type="button" onClick={() => !g && assignRoom(h.id, r)} aria-label={`Room ${r} at ${h.name}: ${g ? g.name : 'free'}`} style={{ padding: '14px 12px', textAlign: 'left', border: 0, borderRight: '1px solid var(--line)', borderBottom: '1px solid var(--line)', background: g ? 'var(--sage-soft)' : pick ? 'var(--gold-soft)' : 'transparent', minHeight: 80 }}><div style={{ fontWeight: 600 }}>{r}</div><div className="small mute trunc">{g ? g.name : pick ? 'Tap to assign' : 'Free'}</div></button>;
                    })}
                  </div>
                </section>
              );
            })}
          </div>
          <div>
            <ScrollHeading title={`Needs a room · ${unassigned.length} unassigned`} />
            <p className="small mute" style={{ margin: '4px 0 8px' }}>Tap a guest, then tap a free room. {needRoom.length} guests need a room in total.</p>
            <div className="rows" data-testid="unassigned-list">{unassigned.map(g => <button key={g.id} className="row click" style={{ border: 0, borderBottom: '1px solid var(--line)', background: pick === g.id ? 'var(--gold-soft)' : 'none', textAlign: 'left', width: '100%' }} onClick={() => setPick(pick === g.id ? null : g.id)} aria-pressed={pick === g.id}><div className="grow"><b>{g.name}</b><div className="tiny mute">{g.city} · {g.headcount} {g.headcount > 1 ? 'people' : 'person'}{g.accommodation.needed && g.accommodation.nights ? ` · ${g.accommodation.nights}` : ''}</div></div>{pick === g.id && <Chip tone="gold">Selected</Chip>}</button>)}{unassigned.length === 0 && <Empty title="Everyone has a room" text="All guests who need a room are placed." />}</div>
          </div>
        </div>
      )}
      {tab === 'transport' && (
        <div className="stack l" data-testid="arrivals">
          {dates.map(d => {
            const list = pickups.filter(g => ((g.pickup.needed && g.pickup.date) || '') === d);
            return (
              <section key={d || 'none'}><div className="section-title"><h2 style={{ fontSize: 24 }}>{d ? `Arrivals · ${fmtShort(d)}` : 'Date to confirm'}</h2><span className="small mute">{list.length} {list.length === 1 ? 'pickup' : 'pickups'}</span></div>
                <div className="rows">{list.map(g => {
                  if (!g.pickup.needed) return null;
                  const p = g.pickup; const Icon = ICON[p.mode];
                  const tr = transport.find(t => t.guestId === g.id); const car = tr?.car; const driver = tr?.driver;
                  const status = tr?.status ?? 'unassigned';
                  return (
                    <Fragment key={g.id}><div className="row" data-testid="pickup-row"><span className="mute"><Icon size={20} /></span>
                      <div className="grow"><b>{g.name}</b> <span className="small mute">· {g.headcount} {g.headcount > 1 ? 'people' : 'person'}</span><div className="small mute">{[p.number, p.time, p.at].filter(Boolean).join(' · ') || 'Details to confirm'}</div></div>
                      <div className="small" style={{ minWidth: 140 }}>{car ? <><Car size={14} style={{ verticalAlign: -2 }} /> {car} · {driver}</> : <span className="mute">No car yet</span>}</div>
                      <Chip tone={status === 'en route' ? 'sage' : status === 'assigned' ? 'gold' : 'rose'}>{status}</Chip>
                      <button className="btn sm" onClick={() => setEditing(editing === g.id ? null : g.id)} aria-expanded={editing === g.id}>{car ? 'Edit car' : 'Assign car'}</button>
                    </div>
                    {editing === g.id && <CarForm t={tr ?? { guestId: g.id, car: '', driver: '', status: 'unassigned' }} name={g.name} onDone={() => setEditing(null)} />}</Fragment>
                  );
                })}</div></section>
            );
          })}
          {pickups.length === 0 && <Empty title="No pickups planned" text="Set a guest to “Needs pickup” in the Guests page and they appear here." />}
        </div>
      )}
    </Page>
  );
}

const STATUSES: Transport['status'][] = ['unassigned', 'assigned', 'en route', 'done'];

/** Car, driver and where the pickup stands. */
function CarForm({ t, name, onDone }: { t: Transport; name: string; onDone: () => void }) {
  const updatePickup = useStore(s => s.updatePickup); const say = useStore(s => s.say);
  const [car, setCar] = useState(t.car); const [driver, setDriver] = useState(t.driver);
  const [status, setStatus] = useState<Transport['status']>(t.status === 'unassigned' ? 'assigned' : t.status);
  const save = () => updatePickup({ guestId: t.guestId, car: car.trim(), driver: driver.trim(), status })
    .then(() => { say(`Pickup for ${name} saved`); onDone(); }, e => say((e as Error).message));
  return (
    <form className="hstack" style={{ flexWrap: 'wrap', gap: 8, padding: '8px 0 16px' }} aria-label={`Car for ${name}`} onSubmit={e => { e.preventDefault(); void save(); }}>
      <input className="input" aria-label="Car" placeholder="Car, e.g. Innova KL-07" value={car} onChange={e => setCar(e.target.value)} />
      <input className="input" aria-label="Driver" placeholder="Driver" value={driver} onChange={e => setDriver(e.target.value)} />
      <select className="select" aria-label="Pickup status" value={status} onChange={e => setStatus(e.target.value as Transport['status'])}>{STATUSES.map(s => <option key={s} value={s}>{s}</option>)}</select>
      <button className="btn primary sm" type="submit">Save</button>
      <button className="btn sm" type="button" onClick={onDone}>Cancel</button>
    </form>
  );
}

/** One line: name, room numbers, distance. */
function AddHotel() {
  const addHotel = useStore(s => s.addHotel); const say = useStore(s => s.say);
  const [open, setOpen] = useState(false); const [name, setName] = useState(''); const [rooms, setRooms] = useState(''); const [distance, setDistance] = useState(''); const [error, setError] = useState('');
  if (!open) return <div><button type="button" className="btn sm" onClick={() => setOpen(true)}>Add a hotel</button></div>;
  const save = () => {
    const list = rooms.split(/[,\s]+/).filter(Boolean);
    setError(name.trim() ? '' : 'Give the hotel a name.');
    if (!name.trim()) return;
    addHotel({ name: name.trim(), rooms: list, distance: distance.trim() })
      .then(() => { setOpen(false); setName(''); setRooms(''); setDistance(''); say(`${name.trim()} added`); }, e => setError((e as Error).message));
  };
  return (
    <form className="hstack" style={{ flexWrap: 'wrap', gap: 8 }} aria-label="Add a hotel" onSubmit={e => { e.preventDefault(); save(); }}>
      <input className="input" aria-label="Hotel name" placeholder="Hotel name" value={name} onChange={e => setName(e.target.value)} />
      <input className="input" aria-label="Room numbers" placeholder="Rooms, e.g. 101, 102, 103" value={rooms} onChange={e => setRooms(e.target.value)} />
      <input className="input" aria-label="Distance" placeholder="Distance from the church" value={distance} onChange={e => setDistance(e.target.value)} />
      <button className="btn primary sm" type="submit">Add hotel</button>
      <button className="btn sm" type="button" onClick={() => { setOpen(false); setError(''); }}>Cancel</button>
      {error && <p role="alert" className="small rose" style={{ margin: 0, flexBasis: '100%' }}>{error}</p>}
    </form>
  );
}

export function CheckIn() {
  return usesApi ? <ApiCheckIn /> : <MockCheckIn />;
}

/** The desk on the API: households coming to the function, one tap each. The
 * headcount is the whole function's, for the caterer. */
function ApiCheckIn() {
  const say = useStore(s => s.say); const guestFns = useGuestFns();
  const [q, setQ] = useState(''); const [picked, setPicked] = useState<string | null>(null);
  const [status, setStatus] = useState<logisticsApi.CheckinStatus | null>(null);
  const fid = picked ?? (guestFns.find(f => /wedding/i.test(f.name)) ?? guestFns[0])?.id ?? '';
  const load = useCallback(() => { if (fid) logisticsApi.loadCheckin(fid).then(setStatus, e => say((e as Error).message)); }, [fid, say]);
  useEffect(load, [load]);
  const toggle = (householdId: string, arrived: boolean) => {
    setStatus(s => s && { ...s, households: s.households?.map(h => h.householdId === householdId ? { ...h, arrived } : h) });
    logisticsApi.setArrived(fid, householdId, arrived).then(setStatus, e => { say((e as Error).message); load(); });
  };
  const list = (status?.households ?? []).filter(h => !q || (h.name ?? '').toLowerCase().includes(q.toLowerCase()));
  return (
    <Page>
      <PageHead title="Check-in" sub="For the ushers and the volunteers at the desk. Search a family, tap Arrived. The headcount updates live for the caterer."><Link className="btn" to="/logistics">Back to logistics</Link></PageHead>
      {guestFns.length === 0 ? <NoGuestFunctions /> : <>
      <div className="hstack">{guestFns.map(f => <Chip key={f.id} on={fid === f.id} onClick={() => setPicked(f.id)}>{f.name}</Chip>)}</div>
      <div className="panel" style={{ display: 'flex', gap: 40, alignItems: 'baseline' }} aria-live="polite"><div className="stat"><b data-testid="headcount">{status?.arrived ?? 0}</b><span>arrived</span></div><div className="stat"><b>{status?.expected ?? 0}</b><span>expected (confirmed)</span></div></div>
      <input className="input" style={{ fontSize: 20, padding: '16px 18px', minHeight: 56 }} placeholder="Search a family" aria-label="Search guest" value={q} onChange={e => setQ(e.target.value)} />
      <div className="rows">{list.map(h => (
        <div key={h.householdId} className="row" style={{ minHeight: 72 }}><div className="grow"><b style={{ fontSize: 18 }}>{h.name}</b><div className="small mute">{h.headcount} {h.headcount === 1 ? 'person' : 'people'}</div></div>
          <button type="button" role="switch" aria-checked={!!h.arrived} aria-label={`Arrived ${h.name}`} className={`btn ${h.arrived ? 'primary' : ''}`} style={h.arrived ? { background: 'var(--sage)', borderColor: 'var(--sage)', color: '#fff' } : undefined} onClick={() => toggle(h.householdId ?? '', !h.arrived)}>{h.arrived ? 'Arrived' : 'Mark arrived'}</button></div>
      ))}{status && list.length === 0 && <Empty title="No one found" text="Try another name or function." />}</div>
      </>}
    </Page>
  );
}

function MockCheckIn() {
  const guests = useStore(s => s.guests); const arrived = useStore(s => s.arrived); const guestFns = useGuestFns();
  const [q, setQ] = useState(''); const [picked, setPicked] = useState<string | null>(null);
  const fid = picked ?? guestFns.find(f => f.id === 'wedding')?.id ?? guestFns[0]?.id ?? '';
  const list = guests.filter(g => g.rsvp[fid] === 'yes' && (!q || (g.name + g.household).toLowerCase().includes(q.toLowerCase())));
  const expected = guests.filter(g => g.rsvp[fid] === 'yes').reduce((a, g) => a + g.headcount, 0);
  const here = guests.filter(g => arrived[g.id] && g.rsvp[fid] === 'yes').reduce((a, g) => a + g.headcount, 0);
  return (
    <Page>
      <PageHead title="Check-in" sub="For the ushers and the volunteers at the desk. Search a name, tap Arrived. The headcount updates live for the caterer."><Link className="btn" to="/logistics">Back to logistics</Link></PageHead>
      <div className="hstack">{guestFns.map(f => <Chip key={f.id} on={fid === f.id} onClick={() => setPicked(f.id)}>{f.id === 'wedding' ? 'Wedding Mass' : f.name}</Chip>)}</div>
      <div className="panel" style={{ display: 'flex', gap: 40, alignItems: 'baseline' }} aria-live="polite"><div className="stat"><b data-testid="headcount">{here}</b><span>arrived</span></div><div className="stat"><b>{expected}</b><span>expected (confirmed)</span></div></div>
      <input className="input" style={{ fontSize: 20, padding: '16px 18px', minHeight: 56 }} placeholder="Search a guest name" aria-label="Search guest" value={q} onChange={e => setQ(e.target.value)} />
      <div className="rows">{list.map(g => (
        <div key={g.id} className="row" style={{ minHeight: 72 }}><div className="grow"><b style={{ fontSize: 18 }}>{g.name}</b><div className="small mute">{g.household} · {g.headcount} {g.headcount > 1 ? 'people' : 'person'}</div></div>
          <button type="button" role="switch" aria-checked={!!arrived[g.id]} aria-label={`Arrived ${g.name}`} className={`btn ${arrived[g.id] ? 'primary' : ''}`} style={arrived[g.id] ? { background: 'var(--sage)', borderColor: 'var(--sage)', color: '#fff' } : undefined} onClick={() => useStore.setState(s => ({ arrived: { ...s.arrived, [g.id]: !s.arrived[g.id] } }))}>{arrived[g.id] ? 'Arrived' : 'Mark arrived'}</button></div>
      ))}{list.length === 0 && <Empty title="No guests found" text="Try another name or function." />}</div>
    </Page>
  );
}
