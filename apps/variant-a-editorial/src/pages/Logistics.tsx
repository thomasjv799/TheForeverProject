import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Train, Plane, Car, Smartphone } from 'lucide-react';
import { hotels, transport, functions, fmtShort } from '@mock';
import type { Guest } from '@mock';
import { useStore } from '../store';
import { Page, PageHead, Chip, Seg, ScrollHeading, Empty } from '../components/ui';

export default function LogisticsPage() {
  const guests = useStore(s => s.guests); const roomAssign = useStore(s => s.roomAssign); const say = useStore(s => s.say);
  const [tab, setTab] = useState<'rooms' | 'transport'>('rooms');
  const [pick, setPick] = useState<string | null>(null);
  const [cars, setCars] = useState<Record<string, { car: string; driver: string }>>({});
  const roomOf = (g: Guest) => roomAssign[g.id] ?? g.room;
  const unassigned = guests.filter(g => g.outOfTown && !roomOf(g));
  const arrivals = guests.filter(g => g.arrival);
  const dates = Array.from(new Set(arrivals.map(g => g.arrival!.date)));
  const assignRoom = (roomKey: string) => {
    if (!pick) { say('Pick a guest from the list first'); return; }
    useStore.setState(s => ({ roomAssign: { ...s.roomAssign, [pick]: roomKey } })); say('Room assigned'); setPick(null);
  };
  return (
    <Page>
      <PageHead title="Guest logistics" sub="Rooms for out-of-town guests, and who is meeting whom at the station or airport.">
        <Seg value={tab} onChange={setTab} options={[{ id: 'rooms', label: 'Rooms' }, { id: 'transport', label: 'Transport' }]} />
        <Link to="/checkin" className="btn primary"><Smartphone size={14} /> Check-in mode</Link>
      </PageHead>
      {tab === 'rooms' && (
        <div className="split">
          <div className="stack l">
            {hotels.map(h => {
              const occ = guests.filter(g => (roomOf(g) ?? '').startsWith(h.id + '-')).length;
              return (
                <section key={h.id}>
                  <div className="section-title"><h2 style={{ fontSize: 22 }}>{h.name}</h2><span className="small mute">{occ} of {h.rooms.length} shown rooms taken · {h.totalRooms} blocked</span></div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))', gap: 0, borderTop: '1px solid var(--line)', borderLeft: '1px solid var(--line)' }} data-testid="room-grid">
                    {h.rooms.map(r => {
                      const key = `${h.id}-${r}`; const g = guests.find(x => roomOf(x) === key);
                      return <button key={key} type="button" onClick={() => !g && assignRoom(key)} aria-label={`Room ${key} ${g ? g.name : 'free'}`} style={{ padding: '12px 10px', textAlign: 'left', border: 0, borderRight: '1px solid var(--line)', borderBottom: '1px solid var(--line)', background: g ? 'var(--sage-soft)' : pick ? 'var(--gold-soft)' : 'transparent', minHeight: 70 }}><div className="small" style={{ fontWeight: 600 }}>{r}</div><div className="tiny mute trunc">{g ? g.name : pick ? 'Tap to assign' : 'Free'}</div></button>;
                    })}
                  </div>
                </section>
              );
            })}
          </div>
          <div>
            <ScrollHeading title={`Unassigned · ${unassigned.length}`} />
            <p className="small mute" style={{ marginBottom: 8 }}>Tap a guest, then tap a free room.</p>
            <div className="rows">{unassigned.map(g => <button key={g.id} className="row click" style={{ border: 0, borderBottom: '1px solid var(--line)', background: pick === g.id ? 'var(--gold-soft)' : 'none', textAlign: 'left', width: '100%' }} onClick={() => setPick(pick === g.id ? null : g.id)} aria-pressed={pick === g.id}><div className="grow"><b>{g.name}</b><div className="tiny mute">{g.city} · {g.headcount} {g.headcount > 1 ? 'people' : 'person'}</div></div>{pick === g.id && <Chip tone="gold">Selected</Chip>}</button>)}{unassigned.length === 0 && <Empty title="Everyone has a room" text="All out-of-town guests are placed." />}</div>
          </div>
        </div>
      )}
      {tab === 'transport' && (
        <div className="stack l" data-testid="arrivals">
          {dates.map(d => (
            <section key={d}><div className="section-title"><h2 style={{ fontSize: 22 }}>Arrivals · {fmtShort(d)}</h2><span className="small mute">{arrivals.filter(g => g.arrival!.date === d).length} guests</span></div>
              <div className="rows">{arrivals.filter(g => g.arrival!.date === d).sort((a, b) => a.id.localeCompare(b.id)).map(g => {
                const tr = transport.find(t => t.guestId === g.id); const local = cars[g.id]; const car = local?.car ?? tr?.car; const driver = local?.driver ?? tr?.driver;
                const status = local ? 'assigned' : tr?.status ?? 'unassigned';
                return (
                  <div key={g.id} className="row"><span className="mute">{g.arrival!.mode === 'train' ? <Train size={18} /> : <Plane size={18} />}</span>
                    <div className="grow"><b>{g.name}</b> <span className="small mute">· {g.headcount} {g.headcount > 1 ? 'people' : 'person'}</span><div className="small mute">{g.arrival!.number} · {g.arrival!.time} · {g.arrival!.at}</div></div>
                    <div className="small" style={{ minWidth: 120 }}>{car ? <><Car size={13} style={{ verticalAlign: -2 }} /> {car} · {driver}</> : <span className="mute">No car yet</span>}</div>
                    <Chip tone={status === 'en route' ? 'sage' : status === 'assigned' ? 'gold' : 'rose'}>{status}</Chip>
                    {status === 'unassigned' && <button className="btn sm" onClick={() => { setCars(c => ({ ...c, [g.id]: { car: 'Innova', driver: 'Ramesh' } })); say('Car assigned'); }}>Assign car</button>}
                  </div>
                );
              })}</div></section>
          ))}
        </div>
      )}
    </Page>
  );
}

export function CheckIn() {
  const guests = useStore(s => s.guests); const arrived = useStore(s => s.arrived);
  const [q, setQ] = useState(''); const [fid, setFid] = useState('wedding');
  const list = guests.filter(g => g.rsvp[fid] === 'yes' && (!q || (g.name + g.household).toLowerCase().includes(q.toLowerCase())));
  const expected = guests.filter(g => g.rsvp[fid] === 'yes').reduce((a, g) => a + g.headcount, 0);
  const here = guests.filter(g => arrived[g.id] && g.rsvp[fid] === 'yes').reduce((a, g) => a + g.headcount, 0);
  return (
    <Page>
      <PageHead title="Check-in" sub="For the volunteers at the desk. Search a name, tap Arrived. The headcount updates live for the caterer."><Link className="btn" to="/logistics">Back to logistics</Link></PageHead>
      <div className="hstack">{functions.filter(f => f.status === 'upcoming').map(f => <Chip key={f.id} on={fid === f.id} onClick={() => setFid(f.id)}>{f.name}</Chip>)}</div>
      <div className="panel" style={{ display: 'flex', gap: 32, alignItems: 'baseline' }} aria-live="polite"><div className="stat"><b data-testid="headcount">{here}</b><span>arrived</span></div><div className="stat"><b>{expected}</b><span>expected (confirmed)</span></div></div>
      <input className="input" style={{ fontSize: 18, padding: '14px 16px' }} placeholder="Search a guest name" aria-label="Search guest" value={q} onChange={e => setQ(e.target.value)} />
      <div className="rows">{list.map(g => (
        <div key={g.id} className="row" style={{ minHeight: 64 }}><div className="grow"><b style={{ fontSize: 16 }}>{g.name}</b><div className="small mute">{g.household} · {g.headcount} {g.headcount > 1 ? 'people' : 'person'}</div></div>
          <button type="button" role="switch" aria-checked={!!arrived[g.id]} aria-label={`Arrived ${g.name}`} className={`btn ${arrived[g.id] ? 'primary' : ''}`} style={arrived[g.id] ? { background: 'var(--sage)', borderColor: 'var(--sage)' } : undefined} onClick={() => useStore.setState(s => ({ arrived: { ...s.arrived, [g.id]: !s.arrived[g.id] } }))}>{arrived[g.id] ? 'Arrived' : 'Mark arrived'}</button></div>
      ))}{list.length === 0 && <Empty title="No guests found" text="Try another name or function." />}</div>
    </Page>
  );
}
