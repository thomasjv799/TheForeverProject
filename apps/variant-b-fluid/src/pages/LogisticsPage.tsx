import { useState } from 'react';
import { Train, Plane, Car, Search } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, Rings, Switch, toast, Empty } from '../ui';
import { useStore } from '../store';
import { Chip, pctOf } from '../components';

export default function LogisticsPage() {
  const [tab, setTab] = useState<'rooms' | 'transport' | 'checkin'>('rooms');
  return (
    <Page title="Guest logistics" eyebrow="Our space" testId="logistics-page" right={<Segmented value={tab} onChange={setTab} testId="logistics-tabs" options={[{ value: 'rooms', label: 'Rooms' }, { value: 'transport', label: 'Transport' }, { value: 'checkin', label: 'Check-in' }]} />}>
      {tab === 'rooms' && <Rooms />}{tab === 'transport' && <TransportBoard />}{tab === 'checkin' && <CheckIn />}
    </Page>
  );
}

function Rooms() {
  const { guests, rooms, set } = useStore(); const [pick, setPick] = useState<string | null>(null);
  const roomOf = (g: M.Guest) => rooms[g.id] ?? g.room; const unassigned = guests.filter(g => g.outOfTown && !roomOf(g));
  const assign = (gid: string, key: string) => { set({ rooms: { ...rooms, [gid]: key } }); setPick(null); toast('Room assigned'); };
  return (
    <div className="stack">
      <div><GroupTitle>Unassigned · drag onto a room, or tap then tap a room</GroupTitle>
        <div className="hstack wrap" data-testid="unassigned">{unassigned.length === 0 ? <span className="sub">Everyone has a room.</span> : unassigned.map(g => <button key={g.id} draggable onDragStart={e => { e.dataTransfer.setData('text/plain', g.id); setPick(g.id); }} data-testid={'unassigned-' + g.id} className="chip press" onClick={() => setPick(pick === g.id ? null : g.id)} style={{ padding: '7px 12px', fontSize: 13.5, background: pick === g.id ? 'var(--rose)' : undefined, color: pick === g.id ? '#fff' : undefined }}>{g.name} · {g.headcount}</button>)}</div></div>
      {M.hotels.map(h => (
        <div key={h.id}><GroupTitle right={<span className="tiny">{h.rooms.filter(r => guests.some(g => roomOf(g) === `${h.id}-${r}`)).length}/{h.rooms.length} shown rooms · {h.totalRooms} total</span>}>{h.name}</GroupTitle>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(130px,1fr))', gap: 8 }}>
            {h.rooms.map(r => { const key = `${h.id}-${r}`; const occ = guests.filter(g => roomOf(g) === key); return (
              <button key={key} data-testid={'room-' + key} onClick={() => pick && assign(pick, key)} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); assign(e.dataTransfer.getData('text/plain'), key); }} className="tile press" style={{ minHeight: 74, outline: pick && !occ.length ? '2px dashed var(--rose)' : undefined }}>
                <div className="num" style={{ fontSize: 17 }}>{r}</div><div className="tiny" style={{ color: occ.length ? 'var(--ink)' : 'var(--ink3)', fontWeight: occ.length ? 600 : 400 }}>{occ.length ? occ.map(g => g.name.split(' ')[0]).join(', ') : 'Free'}</div></button>); })}
          </div></div>))}
    </div>
  );
}

function TransportBoard() {
  const guests = useStore(s => s.guests); const [assigned, setAssigned] = useState<Record<string, boolean>>({});
  const arr = guests.filter(g => g.arrival).sort((a, b) => a.arrival!.date.localeCompare(b.arrival!.date));
  const days = [...new Set(arr.map(g => g.arrival!.date))];
  const Icon = (m: string) => (m === 'train' ? <Train size={16} /> : m === 'flight' ? <Plane size={16} /> : <Car size={16} />);
  return (
    <div data-testid="transport">{days.map(d => (
      <div key={d}><GroupTitle>{M.fmtShort(d)}</GroupTitle>
        <Group>{arr.filter(g => g.arrival!.date === d).map(g => { const t = M.transport.find(x => x.guestId === g.id); const done = assigned[g.id]; const st = done ? 'assigned' : t?.status ?? 'unassigned'; return (
          <Row key={g.id}><span style={{ color: 'var(--rose)' }}>{Icon(g.arrival!.mode)}</span><div className="grow"><div className="t">{g.name} · {g.headcount}</div><div className="s">{g.arrival!.number} · {g.arrival!.time} · {g.arrival!.at}</div></div>
            {st === 'unassigned' ? <button className="btn sm tint press" onClick={() => { setAssigned({ ...assigned, [g.id]: true }); toast('Car assigned'); }}>Assign car</button> : <span className="s" style={{ textAlign: 'right' }}>{t?.car || 'Innova'} · {t?.driver || 'Ramesh'}</span>}
            <Chip tone={st === 'en route' ? 'sage' : st === 'assigned' ? 'gold' : 'rose'}>{st}</Chip></Row>); })}</Group></div>))}</div>
  );
}

function CheckIn() {
  const { guests, arrived, set } = useStore(); const [fn, setFn] = useState('wedding'); const [q, setQ] = useState('');
  const exp = guests.filter(g => g.rsvp[fn] === 'yes'); const here = exp.filter(g => arrived[g.id]);
  const hc = (xs: M.Guest[]) => xs.reduce((a, g) => a + g.headcount, 0);
  const shown = exp.filter(g => g.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="stack" data-testid="checkin">
      <div className="card hstack" style={{ gap: 16 }}><Rings size={92} rings={[{ pct: pctOf(hc(here), hc(exp)), color: '#7A8B6F' }]}><span className="num" style={{ fontSize: 20 }} data-testid="headcount">{hc(here)}</span></Rings><div><div className="num" style={{ fontSize: 28 }}>{hc(here)} <span className="sub" style={{ fontWeight: 500, letterSpacing: 0 }}>of {hc(exp)} here</span></div><div className="sub">Live headcount for the caterer · {M.functions.find(f => f.id === fn)?.name}</div></div></div>
      <Segmented value={fn} onChange={setFn} options={M.functions.filter(f => f.id !== 'roka').map(f => ({ value: f.id, label: f.name }))} />
      <div style={{ position: 'relative' }}><Search size={18} style={{ position: 'absolute', left: 14, top: 15, color: 'var(--ink3)' }} /><input className="field" style={{ paddingLeft: 42, height: 48, fontSize: 17, borderRadius: 14 }} placeholder="Search guest name" value={q} onChange={e => setQ(e.target.value)} /></div>
      {shown.length === 0 && <Empty>No expected guests match.</Empty>}
      <div className="stack" style={{ gap: 10 }}>{shown.map(g => { const on = !!arrived[g.id]; return (
        <button key={g.id} className="card press hstack" data-testid={'arrive-' + g.id} aria-pressed={on} onClick={() => set({ arrived: { ...arrived, [g.id]: !on } })} style={{ textAlign: 'left', padding: '14px 16px', background: on ? 'var(--sage-t)' : 'var(--surface)' }}>
          <div className="grow"><div style={{ fontSize: 18, fontWeight: 600 }}>{g.name}</div><div className="sub">{g.headcount} {g.headcount > 1 ? 'guests' : 'guest'} · {g.diet}</div></div>
          <span className="chip" style={{ padding: '8px 16px', fontSize: 15, background: on ? 'var(--sage)' : 'var(--fill)', color: on ? '#fff' : 'var(--ink)' }}>{on ? 'Arrived' : 'Arrived?'}</span></button>); })}</div>
    </div>
  );
}
