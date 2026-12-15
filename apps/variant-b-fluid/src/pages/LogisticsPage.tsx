import { useCallback, useEffect, useState } from 'react';
import { Search, BedDouble, Pencil } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, Rings, toast, Empty } from '../ui';
import { useStore, guestEvents, live } from '../store';
import { usesApi } from '../data/source';
import * as logisticsApi from '@data/logisticsApi';
import { Chip, pctOf } from '../components';
import { modeIcon, stayLine, pickupLine } from '../guestfmt';
import { useNavigate } from 'react-router-dom';

export default function LogisticsPage() {
  const [tab, setTab] = useState<'rooms' | 'transport' | 'checkin'>('rooms');
  return (
    <Page title="Guest logistics" eyebrow="Our space" testId="logistics-page" right={<Segmented value={tab} onChange={setTab} testId="logistics-tabs" options={[{ value: 'rooms', label: 'Rooms' }, { value: 'transport', label: 'Transport' }, { value: 'checkin', label: 'Check-in' }]} />}>
      {tab === 'rooms' && <Rooms />}{tab === 'transport' && <TransportBoard />}{tab === 'checkin' && <CheckIn />}
    </Page>
  );
}

/** Rooms read the same guest records the Guests page edits: accommodation.needed + hotelId + room. */
function Rooms() {
  const { guests, patchGuest } = useStore(); const [pick, setPick] = useState<string | null>(null); const nav = useNavigate();
  const needs = guests.filter(g => g.accommodation.needed);
  const unassigned = needs.filter(g => stayLine(g).unassigned);
  const occ = (hid: string, r: string) => needs.filter(g => g.accommodation.needed && g.accommodation.hotelId === hid && g.accommodation.room === r);
  const assign = (gid: string, hid: string, r: string) => { const g = guests.find(x => x.id === gid); if (!g || !g.accommodation.needed) return; patchGuest(gid, { accommodation: { ...g.accommodation, hotelId: hid, room: r } }); setPick(null); toast('Room assigned'); };
  return (
    <div className="stack">
      <div className="card hstack" data-testid="room-summary" style={{ gap: 14 }}><BedDouble size={22} color="var(--rose)" /><div className="grow"><b>{needs.length} {needs.length === 1 ? 'guest needs' : 'guests need'} a room</b><div className="sub">{needs.length - unassigned.length} assigned · {unassigned.length} waiting. Change who needs a room on the Guests page.</div></div></div>
      <div><GroupTitle>Unassigned · drag onto a room, or tap then tap a room</GroupTitle>
        <div className="hstack wrap" data-testid="unassigned">{unassigned.length === 0 ? <span className="sub">Everyone who needs a room has one.</span> : unassigned.map(g => <button key={g.id} draggable onDragStart={e => { e.dataTransfer.setData('text/plain', g.id); setPick(g.id); }} data-testid={'unassigned-' + g.id} className="chip press" onClick={() => setPick(pick === g.id ? null : g.id)} style={{ padding: '7px 12px', fontSize: 13.5, background: pick === g.id ? 'var(--rose)' : undefined, color: pick === g.id ? '#fff' : undefined }}>{g.name} · {g.headcount}{g.accommodation.needed && g.accommodation.nights ? ` · ${g.accommodation.nights}` : ''}</button>)}</div></div>
      {live.hotels.map(h => (
        <div key={h.id}><GroupTitle right={<span className="tiny">{h.rooms.filter(r => occ(h.id, r).length).length}/{h.rooms.length} shown rooms · {h.totalRooms} total · {h.distance}</span>}>{h.name}</GroupTitle>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(130px,1fr))', gap: 8 }}>
            {h.rooms.map(r => { const key = `${h.id}-${r}`; const o = occ(h.id, r); return (
              <button key={key} data-testid={'room-' + key} onClick={() => (pick ? assign(pick, h.id, r) : o[0] && nav('/guests/' + o[0].id))} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); assign(e.dataTransfer.getData('text/plain'), h.id, r); }} className="tile press" style={{ minHeight: 74, outline: pick && !o.length ? '2px dashed var(--rose)' : undefined }}>
                <div className="num" style={{ fontSize: 17 }}>{r}</div><div className="tiny" style={{ color: o.length ? 'var(--ink)' : 'var(--ink3)', fontWeight: o.length ? 600 : 400 }}>{o.length ? o.map(g => g.name.split(' ')[0]).join(', ') : 'Free'}</div></button>); })}
          </div></div>))}
      <div className="tiny">Hotel: {live.hotels.map(h => h.name).join(', ') || 'none yet'}. Rooms are the ones you track here; the hotel holds {live.hotels.reduce((a, h) => a + h.totalRooms, 0)} in total.</div>
    </div>
  );
}

function TransportBoard() {
  const { guests, transportAssign, set } = useStore(); const nav = useNavigate();
  // Api mode: the pickup's car and driver are the API's; mock mode keeps them beside the seed list.
  const assignCar = (guestId: string) => {
    const car = { car: 'Innova', driver: 'Ramesh' };
    if (!usesApi) { set({ transportAssign: { ...transportAssign, [guestId]: car } }); return; }
    const rest = live.transport.filter(x => x.guestId !== guestId);
    set({ transport: [...rest, { guestId, ...car, status: 'assigned' }] });
  };
  const arr = guests.filter(g => g.pickup.needed).sort((a, b) => ((a.pickup.needed && a.pickup.date) || '9999').localeCompare((b.pickup.needed && b.pickup.date) || '9999'));
  const days = [...new Set(arr.map(g => (g.pickup.needed && g.pickup.date) || ''))];
  return (
    <div data-testid="transport">
      <div className="card hstack" data-testid="pickup-summary" style={{ gap: 14, marginBottom: 6 }}><div className="grow"><b>{arr.length} {arr.length === 1 ? 'pickup' : 'pickups'}</b><div className="sub">Read from each guest's pickup details. Edit them on the Guests page.</div></div></div>
      {arr.length === 0 && <Empty>No pickups needed.</Empty>}
      {days.map(d => (
        <div key={d || 'tbc'}><GroupTitle>{d ? M.fmtShort(d) : 'Date to be confirmed'}</GroupTitle>
          <Group>{arr.filter(g => g.pickup.needed && (g.pickup.date || '') === d).map(g => { const p = g.pickup; if (!p.needed) return null; const t = live.transport.find(x => x.guestId === g.id); const mine = transportAssign[g.id]; const car = mine?.car ?? t?.car; const drv = mine?.driver ?? t?.driver; const st = mine ? 'assigned' : t?.status ?? 'unassigned'; return (
            <Row key={g.id} testId={'pickup-row-' + g.id}><span style={{ color: 'var(--rose)' }}>{modeIcon(p.mode, 16)}</span><div className="grow"><div className="t">{g.name} · {g.headcount}</div><div className="s">{pickupLine(g).text}</div></div>
              {st === 'unassigned' ? <button className="btn sm tint press" data-testid={'assign-car-' + g.id} onClick={() => { assignCar(g.id); toast('Car assigned'); }}>Assign car</button> : <span className="s" style={{ textAlign: 'right' }}>{car || 'Innova'} · {drv || 'Ramesh'}</span>}
              <Chip tone={st === 'en route' ? 'sage' : st === 'assigned' ? 'gold' : 'rose'}>{st}</Chip>
              <button className="iconbtn plain press" aria-label={'Edit ' + g.name} onClick={() => nav('/guests/' + g.id)} style={{ width: 28, height: 28 }}><Pencil size={13} /></button></Row>); })}</Group></div>))}
    </div>
  );
}

function CheckIn() { return usesApi ? <ApiCheckIn /> : <MockCheckIn />; }

/** The desk on the API: households expected at a function, marked arrived as they come in (shared by every device). */
function ApiCheckIn() {
  const fns = guestEvents(); const [picked, setPicked] = useState<string | null>(null); const [q, setQ] = useState('');
  const fid = picked ?? (fns.find(f => /wedding/i.test(f.name)) ?? fns[0])?.id ?? '';
  const [status, setStatus] = useState<logisticsApi.CheckinStatus | null>(null);
  const load = useCallback(() => { if (fid) logisticsApi.loadCheckin(fid).then(setStatus, e => toast((e as Error).message)); }, [fid]);
  useEffect(load, [load]);
  const toggle = (householdId: string, arrived: boolean) => {
    setStatus(s => s && { ...s, households: s.households.map(h => (h.householdId === householdId ? { ...h, arrived } : h)) });
    logisticsApi.setArrived(fid, householdId, arrived).then(setStatus, e => { toast((e as Error).message); load(); });
  };
  const homes = (status?.households ?? []).filter(h => h.name.toLowerCase().includes(q.toLowerCase()));
  const here = status?.arrived ?? 0, exp = status?.expected ?? 0;
  return (
    <div className="stack" data-testid="checkin">
      <div className="card hstack" style={{ gap: 16 }}><Rings size={92} rings={[{ pct: pctOf(here, exp), color: '#7A8B6F' }]}><span className="num" style={{ fontSize: 20 }} data-testid="headcount">{here}</span></Rings><div><div className="num" style={{ fontSize: 28 }}>{here} <span className="sub" style={{ fontWeight: 500 }}>of {exp} expected</span></div><div className="sub">Arrivals save for every device at the desk.</div></div></div>
      {fns.length > 1 && <Segmented value={fid} onChange={setPicked} options={fns.map(f => ({ value: f.id, label: f.name }))} />}
      <div style={{ position: 'relative' }}><Search size={18} style={{ position: 'absolute', left: 14, top: 15, color: 'var(--ink3)' }} /><input className="field" style={{ paddingLeft: 42, height: 48, fontSize: 17, borderRadius: 14 }} placeholder="Search a family" value={q} onChange={e => setQ(e.target.value)} /></div>
      {homes.length === 0 && <Empty>{fns.length ? 'No expected households match.' : 'No guest events yet.'}</Empty>}
      <div className="stack" style={{ gap: 10 }}>{homes.map(h => (
        <button key={h.householdId} className="card press hstack" data-testid={'arrive-' + h.householdId} aria-pressed={h.arrived} onClick={() => toggle(h.householdId, !h.arrived)} style={{ textAlign: 'left', padding: '14px 16px', background: h.arrived ? 'var(--sage-t)' : 'var(--surface)' }}>
          <div className="grow"><div style={{ fontSize: 18, fontWeight: 600 }}>{h.name}</div><div className="sub">{h.headcount} {h.headcount === 1 ? 'person' : 'people'}</div></div>
          <span className="chip" style={{ padding: '8px 16px', fontSize: 15, background: h.arrived ? 'var(--sage)' : 'var(--fill)', color: h.arrived ? '#fff' : 'var(--ink)' }}>{h.arrived ? 'Arrived' : 'Arrived?'}</span></button>))}</div>
    </div>
  );
}

function MockCheckIn() {
  const { guests, arrived, set } = useStore(); const [fn, setFn] = useState('wedding'); const nav = useNavigate(); const [q, setQ] = useState('');
  const exp = guests.filter(g => g.rsvp[fn] === 'yes'); const here = exp.filter(g => arrived[g.id]);
  const hc = (xs: M.Guest[]) => xs.reduce((a, g) => a + g.headcount, 0);
  const shown = exp.filter(g => g.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="stack" data-testid="checkin">
      <div className="card hstack" style={{ gap: 16 }}><Rings size={92} rings={[{ pct: pctOf(hc(here), hc(exp)), color: '#7A8B6F' }]}><span className="num" style={{ fontSize: 20 }} data-testid="headcount">{hc(here)}</span></Rings><div><div className="num" style={{ fontSize: 28 }}>{hc(here)} <span className="sub" style={{ fontWeight: 500, letterSpacing: 0 }}>of {hc(exp)} here</span></div><div className="sub">Live headcount for the caterer · {live.functions.find(f => f.id === fn)?.name}</div></div></div>
      <Segmented value={fn} onChange={setFn} options={guestEvents().map(f => ({ value: f.id, label: f.name }))} />
      <div style={{ position: 'relative' }}><Search size={18} style={{ position: 'absolute', left: 14, top: 15, color: 'var(--ink3)' }} /><input className="field" style={{ paddingLeft: 42, height: 48, fontSize: 17, borderRadius: 14 }} placeholder="Search guest name" value={q} onChange={e => setQ(e.target.value)} /></div>
      {shown.length === 0 && <Empty>No expected guests match.</Empty>}
      <div className="stack" style={{ gap: 10 }}>{shown.map(g => { const on = !!arrived[g.id]; return (
        <button key={g.id} className="card press hstack" data-testid={'arrive-' + g.id} aria-pressed={on} onClick={() => set({ arrived: { ...arrived, [g.id]: !on } })} style={{ textAlign: 'left', padding: '14px 16px', background: on ? 'var(--sage-t)' : 'var(--surface)' }}>
          <div className="grow"><div style={{ fontSize: 18, fontWeight: 600 }}>{g.name}</div><div className="sub">{g.headcount} {g.headcount > 1 ? 'guests' : 'guest'} · {g.diet}{g.allergies ? ` · allergy: ${g.allergies}` : ''}</div></div>
          <span className="chip" style={{ padding: '8px 16px', fontSize: 15, background: on ? 'var(--sage)' : 'var(--fill)', color: on ? '#fff' : 'var(--ink)' }}>{on ? 'Arrived' : 'Arrived?'}</span></button>); })}</div>
    </div>
  );
}
