import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Upload, Search, Check as CheckIcon, X as XIcon, HelpCircle, ChevronRight, Lock, Plus, Pencil, Trash2, BedDouble } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, SwipeRow, WithContext, Switch, Sheet, Split, useIsMobile, toast, Empty, EditSheet, Field, Stepper, useDraft, ChoiceChips } from '../ui';
import { useStore, newId, guestEvents, live } from '../store';
import { csvSample, DIETS, GUEST_TAGS } from '../data/extra';
import { Chip } from '../components';
import { stayLine, pickupLine, modeIcon, hotelOf } from '../guestfmt';

const rsvpColor: Record<M.RSVP, string> = { yes: 'var(--sage)', maybe: 'var(--gold)', no: 'var(--red)', pending: 'var(--ink3)' };
const sideName = { bride: "Bride's side", groom: "Groom's side", friends: 'Friends' } as const;
const blankGuest = (): M.Guest => ({ id: newId('g'), name: '', household: '', headcount: 1, side: 'bride', relation: '', parish: '', city: '', tags: [], diet: 'Non-veg', phone: '', rsvp: Object.fromEntries(guestEvents().map(f => [f.id, 'pending'])) as Record<string, M.RSVP>, accommodation: { needed: false }, pickup: { needed: false } });

export default function GuestsPage() {
  const { id } = useParams(); const nav = useNavigate(); const mobile = useIsMobile();
  const { guests, setRsvp, upsert, remove } = useStore();
  const [filter, setFilter] = useState<'all' | 'pending' | 'room' | 'pickup' | 'vip'>('all'); const [q, setQ] = useState(''); const [coord, setCoord] = useState(false); const [imp, setImp] = useState(false);
  const [target, setTarget] = useState<M.Guest | 'new' | null>(null);
  const base = coord ? guests.filter(g => g.side === 'bride') : guests;
  const list = base.filter(g => (!q || g.name.toLowerCase().includes(q.toLowerCase())) && (filter === 'all' || (filter === 'pending' && Object.values(g.rsvp).includes('pending')) || (filter === 'room' && g.accommodation.needed) || (filter === 'pickup' && g.pickup.needed) || (filter === 'vip' && g.tags.includes('VIP'))));
  const sel = guests.find(g => g.id === id);
  const sides = (['bride', 'groom', 'friends'] as const).filter(s => !coord || s === 'bride');
  const hc = (xs: M.Guest[]) => xs.reduce((a, g) => a + g.headcount, 0);
  const wy = guests.filter(g => g.rsvp.wedding === 'yes'); const wn = guests.filter(g => g.rsvp.wedding === 'no'); const wp = guests.filter(g => g.rsvp.wedding === 'pending' || g.rsvp.wedding === 'maybe');
  const del = (g: M.Guest) => { remove('guests', g.id); setTarget(null); if (id === g.id) nav('/guests'); toast(`${g.name} removed`); };
  const setAll = (g: M.Guest, r: M.RSVP) => { guestEvents().forEach(f => setRsvp(g.id, f.id, r)); toast(`${g.name}: ${r === 'yes' ? 'Yes to all' : r === 'no' ? 'No' : 'Maybe'}`); };
  const pane = (
    <Page title="Guests" eyebrow="Our space" testId="guests-list" right={<><button className="btn sm gray press" data-testid="import-open" onClick={() => setImp(true)}><Upload size={14} />Import</button><button className="btn sm press" data-testid="guest-add" onClick={() => setTarget('new')}><Plus size={14} />Guest</button></>}>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', gap: 8, marginBottom: 12 }} data-testid="guest-summary">
        {([['On the list', hc(guests), ''], ['Wedding: yes', hc(wy), 'var(--sage)'], ['Declined', hc(wn), 'var(--red)'], ['Pending', hc(wp), 'var(--gold)']] as const).map(([l, n, c]) => <div key={l} className="card" style={{ padding: 10, textAlign: 'center' }}><div className="num" style={{ fontSize: 20, color: c || undefined }}>{n}</div><div className="tiny">{l}</div></div>)}
      </div>
      <div className="tiny" style={{ margin: '0 4px 10px' }}>{guests.length} households listed here, out of {live.guestSummary.invited} invited overall.</div>
      <Group><Row><div className="grow"><div className="t">Preview as Family coordinator</div><div className="s">Amma sees only the bride's side</div></div><Switch label="Family coordinator preview" on={coord} onChange={setCoord} /></Row></Group>
      {coord && <div data-testid="coord-banner" className="card hstack" style={{ marginTop: 10, background: 'var(--gold-t)', padding: 12 }}><Lock size={16} /><span style={{ fontWeight: 600 }}>You're viewing Helena's family side</span></div>}
      <div className="hstack" style={{ margin: '14px 0', flexWrap: 'wrap' }}>
        <Segmented value={filter} onChange={setFilter} testId="guest-filter" options={[{ value: 'all', label: 'All' }, { value: 'pending', label: 'Pending' }, { value: 'room', label: 'Needs room' }, { value: 'pickup', label: 'Pickup' }, { value: 'vip', label: 'VIP' }]} />
        <div className="grow" style={{ position: 'relative', minWidth: 140 }}><Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--ink3)' }} /><input className="field" style={{ paddingLeft: 32 }} placeholder="Search guests" value={q} onChange={e => setQ(e.target.value)} /></div>
      </div>
      {sides.map(s => { const g = list.filter(x => x.side === s); if (!g.length) return null; return (
        <div key={s}><GroupTitle right={<span className="tiny">{hc(g)} people</span>}>{sideName[s]}</GroupTitle>
          <Group>{g.map(x => { const st = stayLine(x); const pk = pickupLine(x); return (
            <SwipeRow key={x.id} testId={'guest-row-' + x.id} onTap={() => nav('/guests/' + x.id)}
              leading={[{ label: 'Yes', icon: <CheckIcon size={20} />, color: 'var(--sage)', run: () => setAll(x, 'yes') }]}
              trailing={[{ label: 'Maybe', icon: <HelpCircle size={20} />, color: '#C98A2E', run: () => setAll(x, 'maybe') }, { label: 'No', icon: <XIcon size={20} />, color: '#8E6E34', run: () => setAll(x, 'no') }, { label: 'Delete', icon: <Trash2 size={20} />, color: 'var(--red)', run: () => del(x) }]}>
              <WithContext menu={[{ label: 'Open', run: () => nav('/guests/' + x.id) }, { label: 'Edit guest', run: () => setTarget(x), icon: <Pencil size={16} /> }, { label: 'Mark Wedding: Yes', run: () => setRsvp(x.id, 'wedding', 'yes') }, { label: 'Mark Wedding: No', run: () => setRsvp(x.id, 'wedding', 'no') }, { label: 'Delete guest', run: () => del(x), danger: true }]}>
                <div className="row" style={{ background: sel?.id === x.id ? 'var(--rose-t)' : 'var(--surface)', alignItems: 'flex-start' }}>
                  <div className="grow">
                    <div className="t">{x.name}{x.tags.includes('VIP') && <span className="chip gold" style={{ marginLeft: 6 }}>VIP</span>}</div>
                    <div className="s">{x.household} · {x.headcount} · {x.relation} · {x.city}</div>
                    <div className="hstack wrap" style={{ gap: 5, marginTop: 4 }}>
                      <span className={`chip ${st.needs ? (st.unassigned ? 'rose' : 'gold') : ''}`} data-testid={'stay-' + x.id}><BedDouble size={11} />{st.text}</span>
                      {pk.needs && <span className="chip sage" data-testid={'pickup-' + x.id}>{modeIcon(x.pickup.needed ? x.pickup.mode : 'car', 11)}{pk.text}</span>}
                      {x.diet !== 'Non-veg' && <span className="chip">{x.diet}</span>}{x.allergies && <span className="chip red">Allergy: {x.allergies}</span>}
                    </div>
                  </div>
                  <div className="hstack" style={{ gap: 3, marginTop: 4 }} aria-label="RSVP per event">{guestEvents().map(f => <i key={f.id} title={`${f.name}: ${x.rsvp[f.id]}`} className="dot" style={{ background: rsvpColor[x.rsvp[f.id] ?? 'pending'], width: 10, height: 10 }} />)}</div>
                  <button className="iconbtn plain press" data-testid={'guest-edit-' + x.id} aria-label={'Edit ' + x.name} onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); setTarget(x); }} style={{ width: 28, height: 28 }}><Pencil size={14} /></button>
                  <ChevronRight size={15} color="var(--ink3)" style={{ marginTop: 6 }} />
                </div>
              </WithContext>
            </SwipeRow>); })}</Group></div>); })}
      {list.length === 0 && <Empty>No guests match.</Empty>}
      <div className="tiny" style={{ textAlign: 'center', marginTop: 16 }}>Swipe right: Yes to all · swipe left: Maybe / No / Delete · long-press for more</div>
    </Page>
  );
  const detail = sel ? <GuestDetail g={sel} onBack={mobile ? () => nav('/guests') : undefined} onEdit={() => setTarget(sel)} /> : null;
  return <><Split list={pane} detail={detail} hasDetail={!!sel} onBack={() => nav('/guests')} /><ImportSheet open={imp} onClose={() => setImp(false)} />
    <GuestSheet target={target} onClose={() => setTarget(null)} onSave={g => { upsert('guests', g); toast(target === 'new' ? `${g.name} added` : 'Guest updated'); setTarget(null); }} onDelete={del} /></>;
}

function GuestDetail({ g, onBack, onEdit }: { g: M.Guest; onBack?: () => void; onEdit: () => void }) {
  const setRsvp = useStore(s => s.setRsvp); const st = stayLine(g); const pk = pickupLine(g);
  return (
    <Page title={g.name} eyebrow={`${g.relation} · ${sideName[g.side]}`} back={onBack ? 'Guests' : undefined} onBack={onBack} testId="guest-detail" right={<button className="btn sm tint press" data-testid="guest-detail-edit" onClick={onEdit}><Pencil size={13} />Edit</button>}>
      <div className="hstack wrap" style={{ marginBottom: 14 }}>{g.tags.map(t => <Chip key={t} tone="gold">{t}</Chip>)}<Chip>{g.diet}</Chip>{g.allergies && <Chip tone="red">Allergy: {g.allergies}</Chip>}{g.accommodation.needed && <Chip tone="rose">Needs a room</Chip>}</div>
      <Group><Row><span className="grow">Phone</span><span className="sub">{g.phone || '—'}</span></Row><Row><span className="grow">City</span><span className="sub">{g.city}</span></Row>{g.parish && <Row><span className="grow">Parish</span><span className="sub">{g.parish}</span></Row>}<Row><span className="grow">Household</span><span className="sub">{g.household} · {g.headcount} {g.headcount > 1 ? 'people' : 'person'}</span></Row></Group>
      <GroupTitle>RSVP per event</GroupTitle>
      <Group>{guestEvents().map(f => <Row key={f.id}><i className="dot" style={{ background: f.color }} /><span className="grow">{f.name}</span><Segmented value={g.rsvp[f.id] ?? 'pending'} onChange={v => setRsvp(g.id, f.id, v)} options={[{ value: 'yes', label: 'Yes' }, { value: 'maybe', label: '?' }, { value: 'no', label: 'No' }, { value: 'pending', label: '…' }]} /></Row>)}</Group>
      <GroupTitle>Stay and pickup</GroupTitle>
      <Group><Row><span className="grow">Stay</span><span className="sub">{st.text}</span></Row><Row><span className="grow">Pickup</span><span className="sub">{pk.text}</span></Row></Group>
      {g.notes && <><GroupTitle>Notes</GroupTitle><div className="card" style={{ padding: 14 }}>{g.notes}</div></>}
    </Page>
  );
}

function GuestSheet({ target, onClose, onSave, onDelete }: { target: M.Guest | 'new' | null; onClose: () => void; onSave: (g: M.Guest) => void; onDelete: (g: M.Guest) => void }) {
  const [f, p, isNew] = useDraft(target, blankGuest); const guests = useStore(s => s.guests); const [tag, setTag] = useState('');
  const acc = f.accommodation; const pk = f.pickup;
  const hotel = acc.needed ? hotelOf(acc.hotelId) : undefined;
  const occupied = (hid: string, room: string) => guests.some(g => g.id !== f.id && g.accommodation.needed && g.accommodation.hotelId === hid && g.accommodation.room === room);
  const freeRooms = hotel ? hotel.rooms.filter(r => !occupied(hotel.id, r) || (acc.needed && acc.room === r)) : [];
  const setAcc = (q: Partial<Extract<M.Guest['accommodation'], { needed: true }>>) => p({ accommodation: { needed: true, ...(acc.needed ? acc : {}), ...q } });
  const setPk = (q: Partial<Extract<M.Guest['pickup'], { needed: true }>>) => p({ pickup: { needed: true, mode: 'car', ...(pk.needed ? pk : {}), ...q } as M.Guest['pickup'] });
  const toggleTag = (t: string) => p({ tags: f.tags.includes(t) ? f.tags.filter(x => x !== t) : [...f.tags, t] });
  return (
    <EditSheet open={!!target} onClose={onClose} title={isNew ? 'New guest' : 'Edit guest'} testId="guest-sheet" size="wide" canSave={!!f.name.trim()} onSave={() => onSave({ ...f, name: f.name.trim(), household: f.household.trim() || f.name.trim() })} onDelete={isNew ? undefined : () => onDelete(f)} deleteLabel="Delete guest">
      <Field label="Name"><input className="field" data-testid="guest-name" value={f.name} onChange={e => p({ name: e.target.value })} /></Field>
      <div className="hstack"><div className="grow"><Field label="Household"><input className="field" data-testid="guest-household" value={f.household} onChange={e => p({ household: e.target.value })} /></Field></div><Field label="Headcount"><Stepper testId="guest-headcount" value={f.headcount} onChange={v => p({ headcount: v })} step={1} min={1} max={30} /></Field></div>
      <Field label="Side"><Segmented full value={f.side} onChange={v => p({ side: v })} testId="guest-side" options={[{ value: 'bride', label: "Bride's" }, { value: 'groom', label: "Groom's" }, { value: 'friends', label: 'Friends' }]} /></Field>
      <div className="hstack"><div className="grow"><Field label="Relation"><input className="field" data-testid="guest-relation" value={f.relation} onChange={e => p({ relation: e.target.value })} /></Field></div><div className="grow"><Field label="City"><input className="field" data-testid="guest-city" value={f.city} onChange={e => p({ city: e.target.value })} /></Field></div></div>
      <div className="hstack"><div className="grow"><Field label="Parish"><input className="field" value={f.parish ?? ''} onChange={e => p({ parish: e.target.value || undefined })} /></Field></div><div className="grow"><Field label="Phone"><input className="field" inputMode="tel" value={f.phone} onChange={e => p({ phone: e.target.value })} /></Field></div></div>
      <Field label="Tags"><div className="hstack wrap" style={{ gap: 6 }}>{[...new Set([...GUEST_TAGS, ...f.tags])].map(t => <button key={t} type="button" className="chip press" aria-pressed={f.tags.includes(t)} onClick={() => toggleTag(t)} style={f.tags.includes(t) ? { background: 'var(--rose)', color: '#fff' } : undefined}>{t}</button>)}
        <form className="hstack" style={{ gap: 4 }} onSubmit={e => { e.preventDefault(); if (tag.trim()) { toggleTag(tag.trim()); setTag(''); } }}><input className="field" style={{ width: 110, padding: '4px 10px', fontSize: 13 }} placeholder="New tag" value={tag} onChange={e => setTag(e.target.value)} /></form></div></Field>
      <div className="hstack"><div className="grow"><Field label="Diet"><select className="field" data-testid="guest-diet" value={f.diet} onChange={e => p({ diet: e.target.value as M.Guest['diet'] })}>{DIETS.map(d => <option key={d}>{d}</option>)}</select></Field></div><div className="grow"><Field label="Allergies"><input className="field" placeholder="None" value={f.allergies ?? ''} onChange={e => p({ allergies: e.target.value || undefined })} /></Field></div></div>
      <GroupTitle>RSVP per event</GroupTitle>
      <Group>{guestEvents().map(fn => <Row key={fn.id}><i className="dot" style={{ background: fn.color }} /><span className="grow">{fn.name}</span><Segmented value={f.rsvp[fn.id] ?? 'pending'} onChange={v => p({ rsvp: { ...f.rsvp, [fn.id]: v } })} testId={'rsvp-' + fn.id} options={[{ value: 'yes', label: 'Yes' }, { value: 'maybe', label: '?' }, { value: 'no', label: 'No' }, { value: 'pending', label: '…' }]} /></Row>)}</Group>
      <GroupTitle>Accommodation</GroupTitle>
      <Segmented full value={acc.needed ? 'room' : 'local'} testId="accom-toggle" onChange={v => (v === 'room' ? setAcc({}) : p({ accommodation: { needed: false } }))} options={[{ value: 'local', label: 'Local, no room needed' }, { value: 'room', label: 'Needs a room' }]} />
      {acc.needed && (
        <Group style={{ marginTop: 10 }}>
          <Row><span className="grow">Hotel</span><select className="field" style={{ width: 'auto', maxWidth: 230 }} data-testid="accom-hotel" value={acc.hotelId ?? ''} onChange={e => setAcc({ hotelId: e.target.value || undefined, room: undefined })}><option value="">Not chosen yet</option>{live.hotels.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}</select></Row>
          <Row><span className="grow">Free room</span><select className="field" style={{ width: 'auto' }} data-testid="accom-room" disabled={!hotel} value={acc.room ?? ''} onChange={e => setAcc({ room: e.target.value || undefined })}><option value="">{hotel ? 'Unassigned' : 'Pick a hotel first'}</option>{freeRooms.map(r => <option key={r} value={r}>{r}</option>)}</select></Row>
          <Row><span className="grow">Nights</span><input className="field" style={{ width: 150 }} data-testid="accom-nights" placeholder="28–31 Jan" value={acc.nights ?? ''} onChange={e => setAcc({ nights: e.target.value || undefined })} /></Row>
        </Group>)}
      <GroupTitle>Pickup</GroupTitle>
      <Segmented full value={pk.needed ? 'pickup' : 'none'} testId="pickup-toggle" onChange={v => (v === 'pickup' ? setPk({}) : p({ pickup: { needed: false } }))} options={[{ value: 'none', label: 'No pickup' }, { value: 'pickup', label: 'Needs pickup' }]} />
      {pk.needed && (
        <div style={{ marginTop: 10 }}>
          <Field label="Mode"><ChoiceChips value={pk.mode} onChange={v => setPk({ mode: v })} options={[{ value: 'train', label: 'Train' }, { value: 'flight', label: 'Flight' }, { value: 'bus', label: 'Bus' }, { value: 'car', label: 'Car' }]} /></Field>
          {(pk.mode === 'train' || pk.mode === 'flight') && <Field label={pk.mode === 'train' ? 'Train number' : 'Flight number'}><input className="field" data-testid="pickup-number" placeholder={pk.mode === 'train' ? '16316 Kochuveli Exp' : 'EK 530'} value={pk.number ?? ''} onChange={e => setPk({ number: e.target.value || undefined })} /></Field>}
          <div className="hstack"><div className="grow"><Field label="Date"><input className="field" type="date" data-testid="pickup-date" value={pk.date ?? ''} onChange={e => setPk({ date: e.target.value || undefined })} /></Field></div><div className="grow"><Field label="Time"><input className="field" data-testid="pickup-time" placeholder="3:10 AM" value={pk.time ?? ''} onChange={e => setPk({ time: e.target.value || undefined })} /></Field></div></div>
          <Field label={pk.mode === 'flight' ? 'Airport' : pk.mode === 'train' ? 'Station' : 'Pickup point'}><input className="field" data-testid="pickup-at" placeholder={pk.mode === 'flight' ? 'Kochi airport (COK)' : 'Alappuzha station'} value={pk.at ?? ''} onChange={e => setPk({ at: e.target.value || undefined })} /></Field>
        </div>)}
      <div style={{ height: 10 }} />
      <Field label="Notes"><textarea className="field" value={f.notes ?? ''} onChange={e => p({ notes: e.target.value || undefined })} /></Field>
    </EditSheet>
  );
}

function ImportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { guests, set } = useStore(); const [text, setText] = useState(csvSample); const [step, setStep] = useState<'paste' | 'review'>('paste'); const [skip, setSkip] = useState<Record<number, boolean>>({});
  const rows = useMemo(() => text.trim().split('\n').slice(1).map(l => l.split(',').map(s => s.trim())).filter(r => r.length >= 2).map(([name, household, headcount, side, city]) => ({ name, household, headcount: Number(headcount) || 1, side: (['bride', 'groom', 'friends'].includes(side) ? side : 'friends') as M.Side, city: city ?? '', dup: guests.find(g => g.name.toLowerCase() === name.toLowerCase()) })), [text, guests]);
  const go = () => { setStep('review'); const d: Record<number, boolean> = {}; rows.forEach((r, i) => { if (r.dup) d[i] = true; }); setSkip(d); };
  const done = () => {
    const add: M.Guest[] = rows.filter((_, i) => !skip[i]).map(r => ({ ...blankGuest(), id: newId('g'), name: r.name, household: r.household, headcount: r.headcount, side: r.side, relation: 'Imported', city: r.city }));
    set({ guests: [...guests, ...add] }); toast(`${add.length} guests imported`); setStep('paste'); onClose();
  };
  return (
    <Sheet open={open} onClose={() => { setStep('paste'); onClose(); }} title="Import guests" testId="import-sheet" size="wide" right={step === 'review' ? <button className="btn sm press" data-testid="import-confirm" onClick={done}>Import {rows.filter((_, i) => !skip[i]).length}</button> : <button className="btn sm press" data-testid="import-review" onClick={go}>Review</button>}>
      {step === 'paste' ? <><div className="sub" style={{ marginBottom: 8 }}>Paste CSV rows: Name, Household, Headcount, Side, City.</div><textarea className="field" style={{ minHeight: 170, fontFamily: 'ui-monospace, monospace', fontSize: 13 }} value={text} onChange={e => setText(e.target.value)} /></>
        : <><div className="sub" style={{ marginBottom: 8 }}>{rows.filter(r => r.dup).length} possible duplicates found. They are skipped by default.</div><Group testId="import-rows">{rows.map((r, i) => <Row key={i}><div className="grow"><div className="t">{r.name}</div><div className="s">{r.household} · {r.headcount} · {r.side} · {r.city}</div>{r.dup && <div className="s" style={{ color: 'var(--rose)', fontWeight: 600 }}>Duplicate of {r.dup.name} ({r.dup.city})</div>}</div><Segmented value={skip[i] ? 'skip' : 'add'} onChange={v => setSkip({ ...skip, [i]: v === 'skip' })} options={[{ value: 'add', label: r.dup ? 'Add anyway' : 'Add' }, { value: 'skip', label: 'Skip' }]} /></Row>)}</Group></>}
    </Sheet>
  );
}
