import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Folder, Lock, FileText, Upload, Check } from 'lucide-react';
import { registration, fmtDate } from '@mock';
import type { Doc } from '@mock';
import { useStore, uid } from '../store';
import { Page, PageHead, Seg, Chip, Vis, ScrollHeading, CheckBox, Empty } from '../components/ui';

const folders: Doc['folder'][] = ['Contracts', 'Receipts', 'IDs', 'Registration', 'Other'];

export default function DocumentsPage({ vault = false }: { vault?: boolean }) {
  const nav = useNavigate();
  const { docs, regSteps, regDocs, say } = useStore();
  const [folder, setFolder] = useState<Doc['folder'] | 'all'>('all');
  const list = docs.filter(d => (vault ? d.visibility === 'private' : d.visibility !== 'private') && (folder === 'all' || d.folder === folder));
  const upload = () => { const f = folder === 'all' ? 'Other' : folder; useStore.setState(s => ({ docs: [{ id: uid('d'), folder: f, name: `New document ${s.docs.length + 1}.pdf`, size: '120 KB', added: '2026-12-08', owner: 'aarav', visibility: vault ? 'private' : 'shared' }, ...s.docs] })); say('Uploaded (mock)'); };
  return (
    <Page>
      <PageHead title={vault ? 'Private vault' : 'Documents'} sub={vault ? 'Only you can see these. Meera sees nothing, not even the file names.' : 'Contracts, receipts and the paperwork for registering your marriage.'}>
        <Seg value={vault ? 'vault' : 'shared'} onChange={v => nav(v === 'vault' ? '/vault' : '/documents')} label="Vault" options={[{ id: 'shared', label: 'Shared' }, { id: 'vault', label: <span><Lock size={12} style={{ verticalAlign: -1 }} /> My private vault</span> }]} />
        <button className="btn primary" onClick={upload}><Upload size={14} /> Upload</button>
      </PageHead>
      <div className="hstack">{(['all', ...folders] as const).map(f => <Chip key={f} on={folder === f} onClick={() => setFolder(f)}><Folder size={12} /> {f === 'all' ? 'All' : f}</Chip>)}</div>
      <div className="rows" data-testid="doc-list">
        {list.map(d => <div key={d.id} className="row"><FileText size={18} className="mute" /><div className="grow"><b>{d.name}</b><div className="tiny mute">{d.folder} · {d.size} · added {fmtDate(d.added)}</div></div><Vis v={d.visibility} /></div>)}
        {list.length === 0 && <Empty title={vault ? 'Your vault is empty' : 'No documents here'} text="Upload a contract, receipt or ID to keep it in one place." action={<button className="btn sm" onClick={upload}>Upload a file</button>} />}
      </div>
      {!vault && (
        <section>
          <ScrollHeading title="Marriage registration" aside={<Chip tone="plum">{registration.route}</Chip>} />
          <div className="grid3" style={{ gap: 32 }}>
            <div><div className="eyebrow">Steps · {registration.office}</div><div className="rows">{regSteps.map((s, i) => <div key={s.name} className="row"><CheckBox on={s.done} label={s.name} onChange={() => useStore.setState(st => ({ regSteps: st.regSteps.map((x, j) => j === i ? { ...x, done: !x.done } : x) }))} /><div className="grow">{s.name}<div className="tiny mute">{fmtDate(s.date)}</div></div></div>)}</div></div>
            <div><div className="eyebrow">Documents needed</div><div className="rows">{regDocs.map((s, i) => <div key={s.name} className="row"><CheckBox on={s.uploaded} label={s.name} onChange={() => useStore.setState(st => ({ regDocs: st.regDocs.map((x, j) => j === i ? { ...x, uploaded: !x.uploaded } : x) }))} /><div className="grow">{s.name}</div>{s.uploaded ? <Chip tone="sage"><Check size={11} /> Uploaded</Chip> : <Chip>Missing</Chip>}</div>)}</div></div>
            <div><div className="eyebrow">Witnesses</div><div className="rows">{registration.witnesses.map(w => <div key={w} className="row">{w}</div>)}</div></div>
          </div>
        </section>
      )}
    </Page>
  );
}
