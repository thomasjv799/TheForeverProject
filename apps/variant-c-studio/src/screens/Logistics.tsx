import { useCallback, useEffect, useMemo, useState } from 'react';
import { DndContext, DragOverlay, PointerSensor, KeyboardSensor, useSensor, useSensors, useDraggable, useDroppable, type DragEndEvent } from '@dnd-kit/core';
import { Hotel, Users, Search, Bus, X, Plane, Train, Car } from 'lucide-react';
import { fmtShort, type Guest, type Transport } from '@mock';
import { hotels, pickups as seedTransport, workspace, functionId, tables, type Table } from '../data/live';
import { roomCapacity } from '../data/extra';
import { useStore } from '../store';
import { Avatar, Bar, Empty, PageHeader, Pill, Seg, Tabs } from '../components/ui';
import { SeatingView } from '../components/SeatingView';
import { Kanban } from '../components/Kanban';
import { done } from '../hooks';
import { usesApi } from '../data/source';
import * as logisticsApi from '@data/logisticsApi';

type Tab = 'seating' | 'rooms' | 'transport' | 'checkin';
interface Household { id: string; name: string; heads: number; side: string; vip?: boolean }
/** Households are derived from the (editable) guest list, so seating always reflects edits made on the Guests page. */
function useHouseholds(): Household[] {
  const guests = useStore(s => s.guests);
  return useMemo(() => {
    const m = new Map<string, Household>();
    guests.filter(g => g.rsvp[functionId(/reception/i, 'reception')] !== 'no').forEach(g => { const h = m.get(g.household) ?? { id: g.household, name: g.household, heads: 0, side: g.side, vip: false }; h.heads += g.headcount; if (g.tags.includes('VIP')) h.vip = true; m.set(g.household, h); });
    return [...m.values()];
  }, [guests]);
}
const roomOf = (g: Guest) => (g.accommodation.needed && g.accommodation.hotelId && g.accommodation.room ? `${g.accommodation.hotelId}-${g.accommodation.room}` : undefined);

function HHChip({ h, selected, onClick }: { h: Household; selected?: boolean; onClick?: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: 'hh:' + h.id });
  return <div ref={setNodeRef} {...attributes} {...listeners} data-testid="hh-chip" data-hh={h.id} onClick={onClick} className="kcard" style={{ marginBottom: 0, padding: '6px 10px', display: 'inline-flex', gap: 8, alignItems: 'center', opacity: isDragging ? 0.4 : 1, borderColor: selected ? 'var(--gold)' : undefined, boxShadow: selected ? '0 0 0 2px var(--gold-t)' : undefined }}><span className="small med">{h.name}</span><span className="tiny muted">{h.heads}</span>{h.vip && <span className="tiny gold">VIP</span>}</div>;
}
/** Table `id`'s seats and its name ("Table 3"): the API's capacity per table, ten each in the mock. */
const capOf = (id: string) => tables.find(t => t.id === id)?.cap ?? 0;
const nameOf = (id: string) => `Table ${tables.find(t => t.id === id)?.n ?? ''}`;

function TableDrop({ t, heads, on, onClick }: { t: Table; heads: number; on: boolean; onClick: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'tbl:' + t.id });
  return <button ref={setNodeRef} data-testid="table-drop" data-table={t.id} onClick={onClick} className={'room-tile' + (isOver ? ' over' : '') + (heads >= t.cap ? ' full' : '')} style={{ textAlign: 'left', borderColor: on ? 'var(--gold)' : undefined, borderStyle: 'solid', minHeight: 54 }}><div className="flex jc-b"><b>Table {t.n}</b><span className="muted">{heads}/{t.cap}</span></div><div className="tiny muted">{t.label}</div><Bar pct={(heads / t.cap) * 100} color={heads >= t.cap ? 'var(--rose)' : undefined} /></button>;
}

function Seating() {
  const { seat, setSeat } = useStore(); const households = useHouseholds();
  const [selT, setSelT] = useState<string | null>(() => tables[0]?.id ?? null); const [selH, setSelH] = useState<string | null>(null); const [drag, setDrag] = useState<Household | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor));
  const fill = useMemo(() => { const f: Record<string, number> = {}; households.forEach(h => { const t = seat[h.id]; if (t) f[t] = (f[t] ?? 0) + h.heads; }); return f; }, [seat]);
  const unseated = households.filter(h => !seat[h.id]);
  const place = (h: Household, t: string) => {
    if ((fill[t] ?? 0) + h.heads > capOf(t)) { done(`${nameOf(t)} is full`, undefined, `${h.name} needs ${h.heads} seats, ${capOf(t) - (fill[t] ?? 0)} free`); return; }
    const prev = seat[h.id] ?? null; setSeat(h.id, t); setSelT(t); setSelH(null);
    done(`${h.name} seated at ${nameOf(t)}`, () => setSeat(h.id, prev));
  };
  const onEnd = (e: DragEndEvent) => { setDrag(null); const hid = String(e.active.id).slice(3); const h = households.find(x => x.id === hid); if (h && e.over && String(e.over.id).startsWith('tbl:')) place(h, String(e.over.id).slice(4)); };
  const onSelectTable = (id: string) => { const h = households.find(x => x.id === selH); if (h) place(h, id); else setSelT(id); };
  const atTable = households.filter(h => seat[h.id] === selT);
  const total = households.reduce((a, h) => a + h.heads, 0), seated = households.filter(h => seat[h.id]).reduce((a, h) => a + h.heads, 0);
  return (
    <DndContext sensors={sensors} onDragStart={e => setDrag(households.find(h => 'hh:' + h.id === String(e.active.id)) ?? null)} onDragEnd={onEnd} onDragCancel={() => setDrag(null)}>
      <div className="flex ai-c jc-b mb12 wrap g8"><div className="small muted">Reception · Assisi Auditorium · {seated} of {total} guests seated · {tables.length} tables of {tables[0]?.cap ?? 0} · head table and cake table fixed</div></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))' }}>
        <div style={{ gridColumn: 'span 2', minWidth: 0 }}><SeatingView fill={fill} selected={selT} onSelect={onSelectTable} />
          <div className="mt12 grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(130px,1fr))', gap: 8 }}>{tables.map(t => <TableDrop key={t.id} t={t} heads={fill[t.id] ?? 0} on={selT === t.id} onClick={() => onSelectTable(t.id)} />)}</div></div>
        <div className="flex col g12">
          <div className="card" data-testid="table-panel"><div className="card-h"><span className="h3">{selT ? `${nameOf(selT)} · ${tables.find(t => t.id === selT)?.label}` : 'Select a table'}</span><span className="tiny muted">{fill[selT ?? ''] ?? 0}/{selT ? capOf(selT) : 0} seats</span></div>
            {atTable.map(h => <div key={h.id} className="row-line small"><span className="grow">{h.name} <span className="muted">· {h.heads}</span></span><button className="btn ghost sm" onClick={() => { const t = seat[h.id]; setSeat(h.id, null); done(`${h.name} unseated`, () => setSeat(h.id, t)); }}><X size={12} />Unseat</button></div>)}
            {!atTable.length && <div className="small muted">Empty table. Drag a household here, or select one below and click the table.</div>}</div>
          <div className="card"><div className="card-h"><span className="h3">Unseated households</span><span className="tiny muted">{unseated.length}</span></div>
            <div className="flex wrap g6" data-testid="unseated">{unseated.map(h => <HHChip key={h.id} h={h} selected={selH === h.id} onClick={() => setSelH(s => s === h.id ? null : h.id)} />)}</div>
            {!unseated.length && <div className="small muted">Everyone has a seat.</div>}<div className="tiny muted mt8">Drag onto a table, or tap a household then tap a table.</div></div>
        </div>
      </div>
      <DragOverlay>{drag ? <div className="kcard ovl" style={{ marginBottom: 0 }}><b className="small">{drag.name}</b> <span className="tiny muted">{drag.heads}</span></div> : null}</DragOverlay>
    </DndContext>
  );
}

function GuestChip({ id, name, heads }: { id: string; name: string; heads: number }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: 'g:' + id });
  return <div ref={setNodeRef} {...attributes} {...listeners} data-testid="guest-chip" data-guest={id} className="kcard" style={{ marginBottom: 0, padding: '5px 9px', display: 'inline-flex', gap: 6, opacity: isDragging ? 0.4 : 1 }}><span className="small">{name}</span><span className="tiny muted">{heads}</span></div>;
}
// The API doesn't record how many a room sleeps, so api mode shows only who is in it.
const capOfRoom = (code: string) => (usesApi ? null : roomCapacity(code));
function RoomTile({ code, cap, used, children }: { code: string; cap: number | null; used: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'room:' + code });
  return <div ref={setNodeRef} data-testid="room" data-room={code} className={'room-tile' + (isOver ? ' over' : '') + (cap != null && used >= cap ? ' full' : '')}><div className="flex jc-b"><b>{code.split('-')[1]}</b><span className="tiny muted">{cap == null ? used : `${used}/${cap}`}</span></div><div className="flex col g4 mt4">{children}</div></div>;
}
function Rooms() {
  const { guests, upsert } = useStore();
  const [drag, setDrag] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor));
  const oot = guests.filter(g => g.accommodation.needed);
  const unassigned = oot.filter(g => !roomOf(g));
  const inRoom = (c: string) => oot.filter(g => roomOf(g) === c);
  const used = (c: string) => inRoom(c).reduce((a, g) => a + g.headcount, 0);
  const assign = (g: Guest, hotelId?: string, room?: string) => { const acc = g.accommodation.needed ? g.accommodation : { needed: true as const }; upsert('guests', { ...g, accommodation: { ...acc, needed: true, hotelId, room } }); };
  const onEnd = (e: DragEndEvent) => {
    setDrag(null); const gid = String(e.active.id).slice(2); const g = guests.find(x => x.id === gid); if (!g || !e.over) return; const over = String(e.over.id); const prev = roomOf(g);
    const back = () => { if (prev) { const [h, ...r] = prev.split('-'); assign(g, h, r.join('-')); } else assign(g, undefined, undefined); };
    if (over === 'pool') { assign(g, undefined, undefined); done(`${g.name} unassigned`, back); return; }
    const code = over.slice(5); const cap = capOfRoom(code); if (cap != null && used(code) + g.headcount > cap && prev !== code) { done(`Room ${code.split('-')[1]} is full`, undefined, `Sleeps ${cap}`); return; }
    const [h, ...r] = code.split('-'); assign(g, h, r.join('-')); done(`${g.name} → room ${r.join('-')}`, back);
  };
  const { setNodeRef: poolRef, isOver } = useDroppable({ id: 'pool' });
  const dg = guests.find(g => g.id === drag);
  return (
    <DndContext sensors={sensors} onDragStart={e => setDrag(String(e.active.id).slice(2))} onDragEnd={onEnd} onDragCancel={() => setDrag(null)}>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 280px' }}>
        <div className="flex col g16">{hotels.map(h => <div key={h.id} className="card"><div className="card-h"><span className="h3 flex ai-c g6"><Hotel size={15} />{h.name}</span><span className="tiny muted">{h.distance} · {h.rooms.length} of {h.totalRooms} rooms in this block</span></div>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(112px,1fr))', gap: 8 }}>{h.rooms.map(r => { const c = `${h.id}-${r}`; return <RoomTile key={c} code={c} cap={capOfRoom(c)} used={used(c)}>{inRoom(c).map(g => <GuestChip key={g.id} id={g.id} name={g.name.split(' ')[0] + ' ' + (g.name.split(' ')[1]?.[0] ?? '')} heads={g.headcount} />)}</RoomTile>; })}</div></div>)}</div>
        <div ref={poolRef} className="card" style={{ alignSelf: 'start', borderColor: isOver ? 'var(--accent)' : undefined }} data-testid="room-pool"><div className="card-h"><span className="h3">Needs a room</span><span className="tiny muted">{unassigned.length} households</span></div><div className="flex wrap g6">{unassigned.map(g => <GuestChip key={g.id} id={g.id} name={g.name} heads={g.headcount} />)}</div>{!unassigned.length && <div className="small muted">Every guest who needs a room has one.</div>}<div className="tiny muted mt12">Drag a guest onto a room. Drop back here to unassign. Guests marked “Local” on the Guests page are not listed.</div></div>
      </div>
      <DragOverlay>{dg ? <div className="kcard ovl" style={{ marginBottom: 0 }}>{dg.name}</div> : null}</DragOverlay>
    </DndContext>
  );
}

const ModeIcon = { flight: Plane, train: Train, car: Car, bus: Bus };
function Transport() {
  const { guests, transport, setTransport } = useStore();
  const base: Record<string, Transport['status']> = {}; seedTransport.forEach(t => { base[t.guestId] = t.status; });
  const arrivals = guests.filter(g => g.pickup.needed).map(g => ({ id: g.id, g, status: transport[g.id] ?? base[g.id] ?? 'unassigned' }));
  const car = (id: string) => seedTransport.find(t => t.guestId === id);
  return (
    <>
      <div className="small muted mb12">Pickups board · {arrivals.length} guests need a pickup. Drag a card between columns to change status.</div>
      <Kanban columns={[{ id: 'unassigned', title: 'Needs a car' }, { id: 'assigned', title: 'Car assigned' }, { id: 'en route', title: 'Pickup en route' }]} items={arrivals} colOf={a => a.status} onMove={(a, c) => { const prev = a.status; setTransport(a.id, c as 'assigned'); done(`${a.g.name} · ${c}`, () => setTransport(a.id, prev)); }} render={a => { const pk = a.g.pickup as Extract<Guest['pickup'], { needed: true }>; const I = ModeIcon[pk.mode]; const c = car(a.id); return <div><div className="small med">{a.g.name}</div><div className="tiny muted flex ai-c g4 mt4"><I size={12} />{[pk.number, pk.date && fmtShort(pk.date), pk.time, pk.at].filter(Boolean).join(' · ')}</div>{c?.car && <div className="tiny mt4"><Bus size={11} style={{ verticalAlign: -1 }} /> {c.car} · {c.driver}</div>}</div>; }} />
    </>
  );
}

/** Check-in: per household on the API (arrival is the household's, for the reception); per guest in the mock. */
const CheckIn = () => (usesApi ? <ApiCheckIn /> : <MockCheckIn />);

function ApiCheckIn() {
  const fid = functionId(/reception/i, '');
  const [status, setStatus] = useState<logisticsApi.CheckinStatus | null>(null); const [q, setQ] = useState('');
  const load = useCallback(() => { if (fid) logisticsApi.loadCheckin(fid).then(setStatus, e => done((e as Error).message)); }, [fid]);
  useEffect(load, [load]);
  const toggle = (householdId: string, arrived: boolean) => {
    setStatus(st => st && { ...st, households: st.households.map(h => (h.householdId === householdId ? { ...h, arrived } : h)) });
    logisticsApi.setArrived(fid, householdId, arrived).then(setStatus, e => { done((e as Error).message); load(); });
  };
  const list = (status?.households ?? []).filter(h => h.name.toLowerCase().includes(q.toLowerCase()));
  const here = status?.arrived ?? 0, expected = status?.expected ?? 0;
  if (!fid) return <Empty sub="Add a reception to the programme to check guests in." />;
  return (
    <div style={{ maxWidth: 560, margin: '0 auto' }}>
      <div className="card mb12" style={{ textAlign: 'center' }} data-testid="headcount"><div className="eyebrow">Live headcount for the caterer · Reception</div><div className="disp num" style={{ fontSize: 56, lineHeight: 1 }}>{here}<span className="muted" style={{ fontSize: 28 }}> / {expected}</span></div><Bar pct={expected ? (here / expected) * 100 : 0} /></div>
      <div style={{ position: 'relative' }} className="mb12"><Search size={16} style={{ position: 'absolute', left: 12, top: 15, color: 'var(--ink3)' }} /><input data-search className="input" style={{ height: 46, paddingLeft: 38, fontSize: 16 }} placeholder="Find a household" aria-label="Find a household" value={q} onChange={e => setQ(e.target.value)} /></div>
      {list.map(h => <div key={h.householdId} className="card flex ai-c g12 mb8" style={{ padding: 12 }} data-testid="checkin-household"><Avatar id="jerin" size={34} /><div className="grow"><div className="med">{h.name}</div><div className="tiny muted">{h.headcount} {h.headcount === 1 ? 'guest' : 'guests'}</div></div><button className={'btn' + (h.arrived ? ' rose' : '')} style={{ height: 40, minWidth: 96 }} aria-pressed={h.arrived} onClick={() => toggle(h.householdId, !h.arrived)}>{h.arrived ? 'Arrived' : 'Mark arrived'}</button></div>)}
      {!list.length && <Empty sub="No household by that name on the reception list." />}
    </div>
  );
}

function MockCheckIn() {
  const { guests, arrived, toggleArrived } = useStore();
  const [q, setQ] = useState('');
  const list = guests.filter(g => (g.rsvp[functionId(/reception/i, 'reception')] === 'yes' || g.rsvp[functionId(/reception/i, 'reception')] === 'maybe')).filter(g => g.name.toLowerCase().includes(q.toLowerCase()) || g.household.toLowerCase().includes(q.toLowerCase()));
  const expected = guests.filter(g => (g.rsvp[functionId(/reception/i, 'reception')] === 'yes' || g.rsvp[functionId(/reception/i, 'reception')] === 'maybe')).reduce((a, g) => a + g.headcount, 0);
  const inHeads = guests.filter(g => arrived[g.id]).reduce((a, g) => a + g.headcount, 0);
  return (
    <div style={{ maxWidth: 560, margin: '0 auto' }}>
      <div className="card mb12" style={{ textAlign: 'center' }} data-testid="headcount"><div className="eyebrow">Live headcount for the caterer · Reception</div><div className="disp num" style={{ fontSize: 56, lineHeight: 1 }}>{inHeads}<span className="muted" style={{ fontSize: 28 }}> / {expected}</span></div><Bar pct={(inHeads / expected) * 100} /></div>
      <div style={{ position: 'relative' }} className="mb12"><Search size={16} style={{ position: 'absolute', left: 12, top: 15, color: 'var(--ink3)' }} /><input data-search className="input" style={{ height: 46, paddingLeft: 38, fontSize: 16 }} placeholder="Find a guest or household" aria-label="Find a guest" value={q} onChange={e => setQ(e.target.value)} /></div>
      {list.map(g => <div key={g.id} className="card flex ai-c g12 mb8" style={{ padding: 12 }}><Avatar id="jerin" size={34} /><div className="grow"><div className="med">{g.name}</div><div className="tiny muted">{g.household} · {g.headcount} {g.headcount === 1 ? 'guest' : 'guests'} · {g.diet}</div></div><button className={'btn' + (arrived[g.id] ? ' rose' : '')} style={{ height: 40, minWidth: 96 }} aria-pressed={!!arrived[g.id]} onClick={() => toggleArrived(g.id)}>{arrived[g.id] ? 'Arrived' : 'Mark arrived'}</button></div>)}
      {!list.length && <Empty sub="No guest by that name on the reception list." />}
    </div>
  );
}

export function Logistics() {
  const [tab, setTab] = useState<Tab>('seating');
  return (
    <div className="page">
      <PageHeader title="Guest logistics" sub="Seating, rooms, pickups and check-in. Read from the same guest list you edit." actions={<Pill kind="outline"><Users size={11} />Reception · {workspace.receptionVenue}</Pill>} />
      <Tabs value={tab} onChange={setTab} options={[{ v: 'seating', label: 'Reception hall' }, { v: 'rooms', label: 'Hotel rooms' }, { v: 'transport', label: 'Pickups' }, { v: 'checkin', label: 'Check-in mode' }]} />
      {tab === 'seating' && <Seating />}{tab === 'rooms' && <Rooms />}{tab === 'transport' && <Transport />}{tab === 'checkin' && <CheckIn />}
    </div>
  );
}
