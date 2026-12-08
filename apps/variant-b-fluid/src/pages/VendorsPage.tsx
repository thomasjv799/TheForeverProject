import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion, AnimatePresence, LayoutGroup } from 'motion/react';
import { Star, Phone, Instagram, User } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, SharedOverlay, Split, useIsMobile, Ring } from '../ui';
import { useStore } from '../store';
import { Chip, pctOf, fnName } from '../components';

const STATUS: { k: M.Vendor['status']; label: string; tone?: 'sage' | 'gold' | 'rose' | 'red' }[] = [
  { k: 'researching', label: 'Researching' }, { k: 'contacted', label: 'Contacted' }, { k: 'quote', label: 'Quote received', tone: 'gold' }, { k: 'booked', label: 'Booked', tone: 'sage' }, { k: 'rejected', label: 'Rejected', tone: 'red' },
];
const stars = (n: number) => <span style={{ color: 'var(--gold)', display: 'inline-flex' }}>{Array.from({ length: 5 }, (_, i) => <Star key={i} size={13} fill={i < n ? 'currentColor' : 'none'} />)}</span>;

export default function VendorsPage() {
  const { id } = useParams(); const nav = useNavigate(); const mobile = useIsMobile(); const vendors = useStore(s => s.vendors); const [view, setView] = useState<'board' | 'list'>('board');
  const sel = vendors.find(v => v.id === id);
  const cats = [...new Set(vendors.map(v => v.category))];
  const summary = (
    <>
      <GroupTitle>Summary by category</GroupTitle>
      <Group testId="vendor-summary">{cats.map(c => { const vs = vendors.filter(v => v.category === c && v.status !== 'rejected'); const q = vs.filter(v => v.status === 'booked').reduce((a, v) => a + (v.quote ?? 0), 0); const p = vs.reduce((a, v) => a + (v.paid ?? 0), 0); return (
        <Row key={c}><div className="grow"><div className="t">{c}</div><div className="s">{vs.length} vendor{vs.length === 1 ? '' : 's'} · {vs.filter(v => v.status === 'booked').length} booked</div></div><div style={{ textAlign: 'right' }}><div className="t num" style={{ fontSize: 15 }}>{q ? M.lakh(q) : 'None booked'}</div><div className="s">{q ? `paid ${M.lakh(p)} · balance ${M.lakh(q - p)}` : 'Decide next'}</div></div></Row>); })}</Group>
    </>
  );
  const boardPage = (
    <Page title="Vendors" eyebrow="Our space" testId="vendors-page" right={<Segmented value={view} onChange={setView} testId="vendor-view" options={[{ value: 'board', label: 'Board' }, { value: 'list', label: 'List' }]} />}>
      {view === 'board' ? (
        <LayoutGroup>
          <div className="scrollx" style={{ alignItems: 'flex-start', paddingLeft: 0, paddingRight: 0, margin: 0 }} data-testid="vendor-board">
            {STATUS.map(s => (
              <div key={s.k} style={{ width: 252, background: 'var(--fill)', borderRadius: 18, padding: 10 }}>
                <div className="hstack" style={{ padding: '2px 6px 8px', fontWeight: 600 }}><span className="grow">{s.label}</span><span className="chip">{vendors.filter(v => v.status === s.k).length}</span></div>
                <div className="stack" style={{ gap: 8 }}>{vendors.filter(v => v.status === s.k).map(v => (
                  <motion.button key={v.id} layoutId={'vd-' + v.id} className="press" data-testid={'vendor-card-' + v.id} onClick={() => nav('/vendors/' + v.id)} transition={{ type: 'spring', duration: 0.5, bounce: 0.06 }} style={{ background: 'var(--surface)', borderRadius: 14, padding: 12, textAlign: 'left', display: 'block' }}>
                    <div className="tiny" style={{ fontWeight: 600 }}>{v.category}</div><div style={{ fontWeight: 600, fontSize: 15.5 }}>{v.name}</div>
                    <div className="hstack" style={{ marginTop: 6 }}><span className="grow num" style={{ fontSize: 14 }}>{v.quote ? M.lakh(v.quote) : 'No quote'}</span>{stars(v.rating)}</div>
                  </motion.button>))}</div>
              </div>))}
          </div>
          {summary}
          <AnimatePresence>{sel && <SharedOverlay key={sel.id} layoutId={'vd-' + sel.id} label={sel.name} onClose={() => nav('/vendors')}><VendorDetail v={sel} /></SharedOverlay>}</AnimatePresence>
        </LayoutGroup>
      ) : <>{summary}<GroupTitle>All vendors</GroupTitle><Group>{vendors.map(v => <Row key={v.id} selected={id === v.id} onClick={() => nav('/vendors/' + v.id)}><div className="grow"><div className="t">{v.name}</div><div className="s">{v.category} · {v.nextStep}</div></div><Chip tone={STATUS.find(s => s.k === v.status)?.tone}>{STATUS.find(s => s.k === v.status)?.label}</Chip></Row>)}</Group></>}
    </Page>
  );
  if (view === 'board') return boardPage;
  const detail = sel ? <Page title={sel.name} eyebrow={sel.category} back={mobile ? 'Vendors' : undefined} onBack={mobile ? () => nav('/vendors') : undefined} testId="vendor-detail"><VendorDetail v={sel} /></Page> : null;
  return <Split list={boardPage} detail={detail} hasDetail={!!sel} onBack={() => nav('/vendors')} />;
}

function VendorDetail({ v }: { v: M.Vendor }) {
  const { vendors, set } = useStore(); const nav = useNavigate();
  const sched = M.upcomingPayments.filter(u => u.vendor === v.name); const same = vendors.filter(x => x.category === v.category && x.id !== v.id);
  const bal = (v.quote ?? 0) - (v.paid ?? 0);
  return (
    <div className="stack" data-testid="vendor-info">
      <div><div className="eyebrow">{v.category}</div><h2 className="large-title">{v.name}</h2><div style={{ marginTop: 6 }}>{stars(v.rating)}</div></div>
      <Segmented value={v.status} onChange={s => set({ vendors: vendors.map(x => (x.id === v.id ? { ...x, status: s } : x)) })} testId="vendor-status" options={STATUS.map(s => ({ value: s.k, label: s.label }))} />
      <div className="grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>{[['Quote', v.quote ? M.inr(v.quote) : '–'], ['Paid', v.paid ? M.inr(v.paid) : '₹0'], ['Balance', v.quote ? M.inr(bal) : '–']].map(([l, n]) => <div key={l} className="card" style={{ padding: 12 }}><div className="tiny">{l}</div><div className="num" style={{ fontSize: 17 }}>{n}</div></div>)}</div>
      <Group>
        {v.contact && <Row><User size={16} color="var(--ink2)" /><span className="grow">{v.contact}</span></Row>}{v.phone && <Row><Phone size={16} color="var(--ink2)" /><span className="grow">{v.phone}</span></Row>}{v.instagram && <Row><Instagram size={16} color="var(--ink2)" /><span className="grow link">{v.instagram}</span></Row>}
        <Row><span className="grow">Next step</span><span className="sub">{v.nextStep}</span></Row>
      </Group>
      {(v.inclusions || v.deliverables) && <Group>{v.inclusions && <Row><span className="grow">Inclusions</span><span className="sub" style={{ textAlign: 'right', maxWidth: '60%' }}>{v.inclusions}</span></Row>}{v.deliverables && <Row><span className="grow">Deliverables</span><span className="sub" style={{ textAlign: 'right', maxWidth: '60%' }}>{v.deliverables}</span></Row>}</Group>}
      {v.note && <div className="card" style={{ padding: 14 }}>{v.note}</div>}
      <div><GroupTitle>Payment schedule (linked to Budget)</GroupTitle><Group>{sched.length ? sched.map(u => <Row key={u.id}><div className="grow"><div className="t">{u.instalment}</div><div className="s">Due {M.fmtDate(u.due)}</div></div><b>{M.inr(u.amount)}</b></Row>) : <Row><span className="sub">No instalments scheduled.</span></Row>}{v.quote ? <Row><span className="grow">Paid so far</span><div style={{ width: 120 }} className="bar"><i style={{ width: pctOf(v.paid ?? 0, v.quote) + '%', background: 'var(--sage)' }} /></div></Row> : null}</Group></div>
      <div><GroupTitle>Linked events</GroupTitle><div className="hstack wrap">{v.functions.length ? v.functions.map(f => <button key={f} className="chip press" onClick={() => nav('/events/' + f)}>{fnName(f)}</button>) : <span className="sub">Not linked yet.</span>}</div></div>
      {same.length > 0 && <div><GroupTitle>Other {v.category.toLowerCase()} options</GroupTitle><Group>{same.map(x => <Row key={x.id} onClick={() => nav('/vendors/' + x.id)}><div className="grow"><div className="t">{x.name}</div><div className="s">{x.nextStep}</div></div><b className="num" style={{ fontSize: 15 }}>{x.quote ? M.lakh(x.quote) : '–'}</b></Row>)}</Group></div>}
    </div>
  );
}
