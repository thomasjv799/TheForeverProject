import { useRef, useState } from 'react';
import { motion, useScroll, useSpring, useReducedMotion } from 'motion/react';
import { Heart, HelpCircle, ThumbsDown, Lock, Plus, Plane, Check, EyeOff } from 'lucide-react';
import { boards, memories, onThisDay, trip, functions, inr, fmtDate, fmtShort, member, workspace, daysUntil } from '@mock';
import type { ShoppingItem, Decision } from '@mock';
import { journeyPhotoTints } from '../data/extra';
import { useStore, uid } from '../store';
import { Page, PageHead, Chip, Bar, Seg, Avatar, Avatars, CheckBox, Modal, Field, ScrollHeading, InView, Parallax, Empty, Vis, Tabs } from '../components/ui';

/* ---------------- Shopping ---------------- */
const statuses: ShoppingItem['status'][] = ['idea', 'shortlisted', 'ordered', 'bought', 'altered'];
const lists = ['All', 'Outfits', 'Jewellery', 'Gifts', 'Trousseau', 'Return gifts'] as const;
export function Shopping() {
  const { shopping, viewer, say } = useStore();
  const [list, setList] = useState<(typeof lists)[number]>('All');
  const visible = shopping.filter(i => i.hiddenFrom !== viewer && (list === 'All' || i.list === list));
  const total = visible.reduce((a, i) => a + i.price, 0);
  return (
    <Page>
      <PageHead title="Shopping" sub="Outfits, jewellery, gifts and trousseau, from first idea to altered and ready."><div className="stat" style={{ alignItems: 'flex-end' }}><b style={{ fontSize: 24 }}>{inr(total)}</b><span>in this view</span></div></PageHead>
      <div className="hstack">{lists.map(l => <Chip key={l} on={list === l} onClick={() => setList(l)}>{l}</Chip>)}</div>
      <div className="grid4" data-testid="shopping-grid">
        {visible.map(i => { const f = functions.find(x => x.id === i.functionId); return (
          <div key={i.id} className="stack s">
            <div className="photo" style={{ aspectRatio: '4/5', background: i.tint }} />
            <b>{i.title}</b>
            <div className="small mute">For {member(i.forMember)?.short ?? i.forMember}{f ? ` · ${f.name}` : ''}</div>
            <div className="hstack" style={{ justifyContent: 'space-between' }}><span className="num">{inr(i.price)}</span>{i.hiddenFrom && <Chip tone="plum"><EyeOff size={11} /> Hidden from {member(i.hiddenFrom)?.short}</Chip>}</div>
            <select className="select" aria-label={`Status of ${i.title}`} value={i.status} onChange={e => { useStore.setState(s => ({ shopping: s.shopping.map(x => x.id === i.id ? { ...x, status: e.target.value as ShoppingItem['status'] } : x) })); say('Status updated'); }}>{statuses.map(s => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select>
            <div className="progress-dots">{statuses.map((s, k) => <i key={s} className={k <= statuses.indexOf(i.status) ? 'on' : ''} />)}</div>
          </div>); })}
      </div>
      {visible.length === 0 && <Empty title="Nothing on this list" text="Add an idea to start the list." />}
    </Page>
  );
}

/* ---------------- Inspiration ---------------- */
const rIcon = { heart: Heart, maybe: HelpCircle, no: ThumbsDown } as const;
export function Inspiration() {
  const { reactions, viewer } = useStore();
  const react = (id: string, v: 'heart' | 'maybe' | 'no') => useStore.setState(s => ({ reactions: { ...s.reactions, [id]: { ...s.reactions[id], [viewer]: s.reactions[id]?.[viewer] === v ? undefined : v } } }));
  const other = viewer === 'aarav' ? 'meera' : 'aarav';
  return (
    <Page>
      <PageHead title="Inspiration" sub="Boards for each function. React with a heart, a maybe or a no; images you both love get pinned to the event.">
        <Seg value={viewer} onChange={v => useStore.setState({ viewer: v })} label="Viewing as" options={[{ id: 'aarav', label: 'Viewing as Aarav' }, { id: 'meera', label: 'Viewing as Meera' }]} />
      </PageHead>
      {boards.map(b => {
        const locked = b.hiddenFrom === viewer;
        return (
          <section key={b.id} data-testid={`board-${b.id}`}>
            <ScrollHeading title={<span>{b.title}</span>} aside={b.hiddenFrom ? <Chip tone="plum"><Lock size={11} /> Hidden from {member(b.hiddenFrom)?.short}</Chip> : <Chip>{b.functionId ? functions.find(f => f.id === b.functionId)?.name : 'General'}</Chip>} />
            {locked ? (
              <div className="locked" data-testid="locked-board"><Lock size={22} /><b>Outfit reveal</b><span>Meera is keeping this board a surprise until {fmtDate(b.hiddenUntil ?? workspace.weddingDate)}.</span></div>
            ) : b.images.length === 0 ? <Empty title="A private board, still empty" text="Pin outfit ideas here. Aarav will not see them until the reveal." action={<button className="btn sm">Add an image</button>} /> : (
              <div className="masonry">
                {b.images.map(im => { const r = reactions[im.id] ?? {}; return (
                  <figure key={im.id} style={{ margin: 0 }} className="stack s">
                    <div className="photo" style={{ background: im.tint, aspectRatio: String(im.ratio) }} />
                    <figcaption className="hstack" style={{ justifyContent: 'space-between' }}><span className="small">{im.caption}</span>
                      <span className="hstack" style={{ gap: 2 }}>{(['heart', 'maybe', 'no'] as const).map(k => { const I = rIcon[k]; const on = r[viewer] === k; return <button key={k} className="icon-btn" style={{ width: 28, height: 28, borderRadius: 8, background: on ? 'var(--rose-soft)' : 'var(--surface)', color: on ? 'var(--rose)' : 'var(--mute)' }} aria-label={`${k} ${im.caption}`} aria-pressed={on} onClick={() => react(im.id, k)}><I size={13} fill={on && k === 'heart' ? 'currentColor' : 'none'} /></button>; })}</span></figcaption>
                    <div className="tiny mute">{member(other)?.short}: {r[other] ?? 'no reaction yet'}</div>
                  </figure>); })}
              </div>
            )}
          </section>
        );
      })}
    </Page>
  );
}

/* ---------------- Our Journey ---------------- */
export function Journey() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 70%', 'end 60%'] });
  const prog = useSpring(scrollYProgress, { stiffness: 120, damping: 24 });
  const [mems, setMems] = useState(memories); const [add, setAdd] = useState(false);
  const [f, setF] = useState({ title: '', place: '', story: '' });
  const days = Math.round((new Date(2026, 11, 8).getTime() - new Date(2022, 2, 12).getTime()) / 864e5);
  return (
    <div>
      <div className="page" style={{ gap: 48 }}>
        <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '24px 0 8px' }}>
          <div className="eyebrow">Our Journey</div>
          <h1 className="display" style={{ fontSize: 'clamp(44px, 8vw, 84px)' }}>{days.toLocaleString('en-IN')} days <span className="rose">together</span></h1>
          <p className="mute" style={{ maxWidth: 520 }}>From a spilled chai in Indiranagar to a wedding in Jaipur. Scroll slowly.</p>
          <button className="btn" onClick={() => setAdd(true)}><Plus size={14} /> Add memory</button>
        </div>
        <div ref={ref} className="journey" data-testid="journey">
          <motion.div aria-hidden style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 2, background: 'var(--rose)', scaleY: reduce ? 1 : prog, transformOrigin: 'top', zIndex: 1 }} />
          {mems.map((m, i) => (
            <div key={m.id} className={`j-item ${i % 2 ? 'flip' : ''}`}>
              <InView className="j-text"><div className="stack" style={{ justifyContent: 'center', height: '100%', textAlign: i % 2 ? 'left' : 'right', alignItems: i % 2 ? 'flex-start' : 'flex-end' }}><div className="eyebrow">{m.date} · {m.place}</div><h2 className="display" style={{ fontSize: 38 }}>{m.title}</h2><p className="mute" style={{ maxWidth: 380, lineHeight: 1.65 }}>{m.story}</p></div></InView>
              <InView className="j-photo" delay={0.1}><Parallax speed={30} className="photo" style={{ aspectRatio: '4/3', borderRadius: 16 }}><div style={{ width: '100%', height: '100%', background: m.tint, display: 'grid', placeItems: 'center' }}>{!m.hasPhoto && <span className="small mute">No photo yet</span>}</div></Parallax></InView>
            </div>
          ))}
        </div>
        <InView><div className="panel" style={{ maxWidth: 560, margin: '0 auto', textAlign: 'center' }}><div className="eyebrow">On this day · {onThisDay.year}</div><p className="display" style={{ fontSize: 24, marginTop: 8 }}>{onThisDay.text}</p></div></InView>
        <InView><div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '24px 0' }}><div className="eyebrow">Next chapter</div><h2 className="display" style={{ fontSize: 44 }}>14 Feb 2027</h2><div className="mute">Rambagh Palace, Jaipur</div></div></InView>
      </div>
      <Modal open={add} onClose={() => setAdd(false)} title="Add a memory" foot={<><button className="btn" onClick={() => setAdd(false)}>Cancel</button><button className="btn primary" onClick={() => { setMems(m => [...m, { id: uid('mm'), date: 'Dec 2026', place: f.place || 'Jaipur', title: f.title || 'A new memory', story: f.story, tint: journeyPhotoTints[m.length % 5], hasPhoto: false }]); setAdd(false); setF({ title: '', place: '', story: '' }); }}>Save memory</button></>}>
        <Field label="Title"><input className="input" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Place"><input className="input" value={f.place} onChange={e => setF({ ...f, place: e.target.value })} /></Field>
        <Field label="The story"><textarea className="textarea" value={f.story} onChange={e => setF({ ...f, story: e.target.value })} /></Field>
      </Modal>
    </div>
  );
}

/* ---------------- Honeymoon ---------------- */
export function Honeymoon() {
  const { packing, tripDocs } = useStore();
  const [tab, setTab] = useState<'mine' | 'partner' | 'shared'>('mine');
  const togglePack = (k: 'mine' | 'partner' | 'shared', i: number) => useStore.setState(s => ({ packing: { ...s.packing, [k]: s.packing[k].map((p, j) => j === i ? { ...p, packed: !p.packed } : p) } }));
  return (
    <Page>
      <PageHead eyebrow={`${fmtDate(trip.from)} to ${fmtDate(trip.to)}`} title={<>{trip.destination} <span className="mute">for two</span></>} sub={`${daysUntil(trip.from)} days after we leave the venue.`}><Chip tone="sage"><Plane size={12} /> {inr(trip.booked)} of {inr(trip.budget)} booked</Chip></PageHead>
      <Bar pct={(trip.booked / trip.budget) * 100} tone="sage" />
      <section className="split">
        <div><ScrollHeading title="Day by day" />
          <div className="rows">{trip.days.map(d => <div key={d.day} className="row" style={{ alignItems: 'flex-start' }}><div style={{ width: 90 }} className="small mute">{d.day}</div><div className="grow"><b>{d.title}</b>{d.items.map(i => <div key={i} className="small mute">{i}</div>)}</div></div>)}</div></div>
        <div className="stack l">
          <div><ScrollHeading title="Packing" />
            <Tabs value={tab} onChange={setTab} options={[{ id: 'mine', label: 'Mine' }, { id: 'partner', label: "Meera's" }, { id: 'shared', label: 'Shared' }]} />
            <div className="rows">{packing[tab].map((p, i) => <div key={p.item} className="row" style={{ minHeight: 42 }}><CheckBox on={p.packed} onChange={() => togglePack(tab, i)} label={p.item} /><span style={{ textDecoration: p.packed ? 'line-through' : 'none' }}>{p.item}</span></div>)}</div></div>
          <div><ScrollHeading title="Travel documents" />
            <div className="rows">{tripDocs.map((d, i) => <div key={d.name} className="row" style={{ minHeight: 42 }}><CheckBox on={d.done} onChange={() => useStore.setState(s => ({ tripDocs: s.tripDocs.map((x, j) => j === i ? { ...x, done: !x.done } : x) }))} label={d.name} /><span>{d.name}</span></div>)}</div></div>
        </div>
      </section>
    </Page>
  );
}

/* ---------------- Decisions ---------------- */
export function Decisions() {
  const { decisions, say } = useStore();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ q: '', opts: '', reason: '' });
  const save = () => {
    const options = f.opts.split(',').map(s => s.trim()).filter(Boolean);
    useStore.setState(s => ({ decisions: [{ id: uid('dc'), question: f.q || 'New decision', options: options.length ? options : ['Option A', 'Option B'], chosen: 0, decidedBy: ['aarav', 'meera'], date: '2026-12-08', reason: f.reason || 'Decided together.' } as Decision, ...s.decisions] }));
    setOpen(false); setF({ q: '', opts: '', reason: '' }); say('Decision logged');
  };
  return (
    <Page>
      <PageHead title="Decisions" sub="What we chose, what we passed on, and why. So nobody has to relitigate the caterer in January."><button className="btn primary" onClick={() => setOpen(true)}><Plus size={14} /> Log a decision</button></PageHead>
      <div className="grid2" style={{ gap: 40 }} data-testid="decisions">
        {decisions.map(d => (
          <article key={d.id} className="stack" style={{ borderTop: '1px solid var(--line-strong)', paddingTop: 16 }}>
            <div className="eyebrow">{fmtDate(d.date)}</div>
            <h2 className="display" style={{ fontSize: 26 }}>{d.question}</h2>
            <div className="hstack">{d.options.map((o, i) => <Chip key={o} tone={i === d.chosen ? 'sage' : ''}>{i === d.chosen && <Check size={11} />}{o}</Chip>)}</div>
            <p className="mute">{d.reason}</p>
            <div className="hstack small mute"><Avatars ids={d.decidedBy} /> Decided by {d.decidedBy.map(m => member(m)?.short).join(' & ')}{d.linked && <Chip tone="solid">{d.linked}</Chip>}</div>
          </article>
        ))}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Log a decision" foot={<><button className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
        <Field label="Question"><input className="input" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} /></Field>
        <Field label="Options (comma separated, chosen first)"><input className="input" value={f.opts} onChange={e => setF({ ...f, opts: e.target.value })} /></Field>
        <Field label="Why"><textarea className="textarea" value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} /></Field>
      </Modal>
    </Page>
  );
}
